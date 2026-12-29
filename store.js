// Хранилище профилей зрителей и баллов. Баллы общие на профиль, в истории видно, у какого стримера заработаны. В проде Postgres (Neon) по DATABASE_URL.
// Без DATABASE_URL поднимаем Postgres прямо в памяти процесса (PGlite): всё работает, но после перезапуска пусто.
import { CLAN_SCHEMA, clanStore } from './clans.js';
import { MOD_SCHEMA, modStore } from './mod.js';
import { SITE_SCHEMA, siteStore } from './site.js';
import { BAG_SCHEMA, bagStore } from './bag.js';
import { MAP_SCHEMA, mapStore } from './map.js';
import { SWAP_SCHEMA, swapStore } from './swap.js';
import { PULT_SCHEMA, pultStore } from './pult.js';
import { QUEST_SCHEMA, questStore, BADGE_COLS, BADGE_JOIN, withBadge } from './quest.js';
const SCHEMA = `
create table if not exists users (
  id serial primary key,
  twitch_id text unique not null,
  login text not null,
  name text not null,
  avatar text,
  balance int not null default 0,
  earned int not null default 0,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create table if not exists tournaments (
  id serial primary key,
  channel text not null,
  code text not null,
  game text not null,
  humans int not null,
  winner_id int references users(id),
  beat_streamer boolean,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create table if not exists ledger (
  id serial primary key,
  user_id int not null references users(id),
  tournament_id int references tournaments(id),
  channel text not null,
  delta int not null,
  reason text not null,
  created_at timestamptz not null default now()
);
create index if not exists ledger_user on ledger (user_id, id desc);
create index if not exists ledger_day on ledger (user_id, created_at);
alter table ledger add column if not exists kind text;
create index if not exists ledger_time on ledger (created_at);
create table if not exists images (
  id serial primary key,
  user_id int not null references users(id),
  kind text not null,
  mime text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
create table if not exists channels (
  user_id int primary key references users(id),
  title text,
  sub text,
  accent text,
  banner_id int,
  banner_pos int not null default 50,
  bg_id int,
  bg_dim int not null default 70,
  logos int[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table ledger add column if not exists chan_uid int;
create index if not exists ledger_chan on ledger (user_id, chan_uid);
create table if not exists shop_items (
  id serial primary key,
  owner int not null references users(id),
  title text not null,
  descr text not null default '',
  price int not null,
  stock int,
  ask text,
  image_id int,
  active boolean not null default true,
  deleted boolean not null default false,
  sold int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists shop_orders (
  id serial primary key,
  item_id int not null references shop_items(id),
  owner int not null references users(id),
  buyer int not null references users(id),
  title text not null,
  price int not null,
  note text,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists orders_owner on shop_orders (owner, status);
create table if not exists twitch_tokens (
  user_id int primary key references users(id),
  access text not null,
  refresh text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table users add column if not exists twitch_created timestamptz;
alter table tournaments add column if not exists owner int;
alter table channels add column if not exists tickets text not null default 'off';
alter table channels add column if not exists lang text not null default 'ru';
alter table channels add column if not exists ticket_min int not null default 30;
create table if not exists watch (
  user_id int not null references users(id),
  chan_uid int not null references users(id),
  minutes int not null default 0,
  tickets int not null default 0,
  total int not null default 0,
  primary key (user_id, chan_uid)
);
`;

async function connect(url) {
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url, max: 4, idleTimeoutMillis: 30000, connectionTimeoutMillis: 15000 });
    pool.on('error', e => console.error('база:', e.message));
    return {
      kind: 'postgres',
      q: (s, p) => pool.query(s, p),
      exec: s => pool.query(s),
      async tx(fn) {
        const c = await pool.connect();
        try { await c.query('begin'); const r = await fn((s, p) => c.query(s, p)); await c.query('commit'); return r; }
        catch (e) { await c.query('rollback').catch(() => {}); throw e; }
        finally { c.release(); }
      },
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  return { kind: 'memory', q: (s, p) => db.query(s, p), exec: s => db.exec(s), tx: fn => db.transaction(t => fn((s, p) => t.query(s, p))) };
}

const itemOf = r => ({ id: r.id, title: r.title, descr: r.descr, price: r.price, stock: r.stock, left: r.stock == null ? null : Math.max(0, r.stock - r.sold), sold: r.sold, ask: r.ask || '', image: r.image_id ? `/img/${r.image_id}` : null, imageId: r.image_id, active: r.active });

// что видят зрители: только ссылки на картинки и тексты, без внутренних полей
function brandOf(c) {
  const img = id => (id ? `/img/${id}` : null);
  return {
    uid: c.id, slug: c.login, name: c.name, avatar: c.avatar,
    title: c.title || '', sub: c.sub || '', accent: c.accent || '',
    banner: img(c.banner_id), bannerPos: c.banner_pos ?? 50,
    bg: img(c.bg_id), bgDim: c.bg_dim ?? 70,
    logos: (c.logos || []).map(img),
    lang: c.lang || 'ru', tickets: c.tickets || 'off', ticketMin: c.ticket_min || 30,
  };
}

export const MIN_AGE_DAYS = Number(process.env.SQ_MIN_ACCOUNT_DAYS ?? 7); // свежим аккаунтам Twitch баллы и билеты не идут
export const DAY_CAP = 300; // баллов в сутки на одного зрителя
export const PERIODS = { month: '30 days', half: '182 days', year: '365 days' }; // вкладки рейтинга

export async function openStore(url) {
  const db = await connect(url);
  await db.exec(SCHEMA);
  await db.exec(MAP_SCHEMA);
  await db.exec(SWAP_SCHEMA);
  await db.exec(QUEST_SCHEMA);
  await db.exec(CLAN_SCHEMA);
  await db.exec(MOD_SCHEMA);
  await db.exec(SITE_SCHEMA);
  await db.exec(PULT_SCHEMA);
  await db.exec(BAG_SCHEMA);
  const one = async (s, p) => (await db.q(s, p)).rows[0];

  const quest = questStore(db, one, MIN_AGE_DAYS);
  const mod = modStore(db, one, MIN_AGE_DAYS);

  const clans = clanStore(db, one, quest, mod, MIN_AGE_DAYS);

  return {
    ...quest,
    ...clans,
    ...mod,
    ...siteStore(db, one),
    ...bagStore(db, one, quest, clans),
    ...mapStore(db, one, MIN_AGE_DAYS),
    ...swapStore(db, one, MIN_AGE_DAYS),
    ...pultStore(db, one, MIN_AGE_DAYS, quest.make, quest.give),
    kind: db.kind,
    raw: db.kind === 'memory' ? s => db.exec(s) : undefined, // только для тестов на временной базе

    // вход через Twitch: создаём или обновляем профиль
    user: tw => one(
      `insert into users (twitch_id, login, name, avatar, twitch_created) values ($1, $2, $3, $4, $5)
       on conflict (twitch_id) do update set login = excluded.login, name = excluded.name, avatar = excluded.avatar, twitch_created = coalesce(excluded.twitch_created, users.twitch_created), seen_at = now()
       returning id, login, name, avatar`, [tw.id, tw.login, tw.name, tw.avatar || null, tw.created || null]),

    startTour: async t => {
      if (t.owner && t.humans >= 2) await quest.openSeason(t.owner);
      return (await one('insert into tournaments (channel, code, game, humans, owner) values ($1, $2, $3, $4, $5) returning id', [t.channel, t.code, t.game, t.humans, t.owner || null])).id;
    },

    finishTour: (id, t) => db.q('update tournaments set winner_id = $2, beat_streamer = $3, finished_at = now() where id = $1', [id, t.winner, t.beat]),

    // начисление пачкой и атомарно. Больше DAY_CAP за сутки одному зрителю не даём: так не накрутить вторым аккаунтом
    award: (channel, tour, rows, chanUid = null) => db.tx(async q => {
      const out = new Map();
      for (const r of rows) {
        const young = (await q(`select twitch_created > now() - ($2 || ' days')::interval as y from users where id = $1`, [r.user, String(MIN_AGE_DAYS)])).rows[0]?.y;
        if (young) { const o = out.get(r.user) || { user: r.user, balance: 0, given: 0, capped: false, young: true }; o.young = true; o.balance = (await q('select balance from users where id = $1', [r.user])).rows[0].balance; out.set(r.user, o); continue; }
        const today = (await q(`select coalesce(sum(delta), 0)::int as s from ledger where user_id = $1 and delta > 0 and kind is distinct from 'refund' and created_at > now() - interval '24 hours'`, [r.user])).rows[0].s;
        const delta = Math.max(0, Math.min(r.delta, DAY_CAP - today));
        if (delta > 0) await q('insert into ledger (user_id, tournament_id, channel, delta, reason, kind, chan_uid, clan_id) values ($1, $2, $3, $4, $5, $6, $7, (select clan_id from clan_members where user_id = $1))', [r.user, tour, channel, delta, r.why, r.kind || null, chanUid]);
        const b = (await q('update users set balance = balance + $2, earned = earned + $2 where id = $1 returning balance', [r.user, delta])).rows[0].balance;
        const o = out.get(r.user) || { user: r.user, balance: 0, given: 0, capped: false };
        o.balance = b; o.given += delta; o.capped ||= delta < r.delta;
        out.set(r.user, o);
      }
      return [...out.values()];
    }),

    // рейтинг: сколько заработано за период (траты на рейтинг не влияют)
    leaders: async (period, n = 100) => (await db.q(
      `select x.pts, x.tours, u.login, u.name, u.avatar${BADGE_COLS} from (select user_id, sum(delta)::int as pts, count(distinct tournament_id)::int as tours, max(id) as last
         from ledger where delta > 0 and kind is distinct from 'refund' and created_at > now() - $1::interval group by user_id order by pts desc, last limit $2) x
       join users u on u.id = x.user_id${BADGE_JOIN} order by x.pts desc, x.last`, [PERIODS[period] || PERIODS.month, n])).rows.map(withBadge),

    rank: async (user, period) => one(
      `with t as (select user_id, sum(delta)::int as pts, max(id) as last from ledger where delta > 0 and kind is distinct from 'refund' and created_at > now() - $1::interval group by user_id)
       select pts, (select count(*)::int from t x where x.pts > t.pts or (x.pts = t.pts and x.last < t.last)) + 1 as place from t where user_id = $2`,
      [PERIODS[period] || PERIODS.month, user]),

    // публичный профиль: только итоги, без истории по каналам
    publicProfile: async login => {
      const u = await one('select id, login, name, avatar, created_at from users where login = $1 and not deleted', [login]);
      if (!u) return null;
      const st = await one(`select count(distinct tournament_id)::int as tours, count(*) filter (where kind = 'win')::int as wins,
          count(*) filter (where kind = 'champ')::int as champs, count(*) filter (where kind = 'beat')::int as beat from ledger where user_id = $1`, [u.id]);
      const periods = {};
      for (const p of Object.keys(PERIODS)) periods[p] = (await one(
        `with t as (select user_id, sum(delta)::int as pts, max(id) as last from ledger where delta > 0 and kind is distinct from 'refund' and created_at > now() - $1::interval group by user_id)
         select pts, (select count(*)::int from t x where x.pts > t.pts or (x.pts = t.pts and x.last < t.last)) + 1 as place from t where user_id = $2`,
        [PERIODS[p], u.id])) || { pts: 0, place: null };
      return { user: { login: u.login, name: u.name, avatar: u.avatar, since: u.created_at }, stats: st, periods, trophies: await quest.trophies(u.id), worn: await quest.worn(u.id), look: await clans.lookOf(u.id), clan: await clans.clanOf(u.id) };
    },

    balance: async user => (await one('select balance from users where id = $1', [user]))?.balance ?? 0,

    // оформление канала стримера. Картинки лежат в базе, отдаются по /img/<id>
    channel: async user => {
      const c = await one(`select u.id, u.login, u.name, u.avatar, c.title, c.sub, c.accent, c.banner_id, c.banner_pos, c.bg_id, c.bg_dim, c.logos, c.tickets, c.ticket_min, c.lang
        from users u left join channels c on c.user_id = u.id where u.id = $1`, [user]);
      return c ? brandOf(c) : null;
    },
    channelBySlug: async slug => {
      const c = await one(`select u.id, u.login, u.name, u.avatar, c.title, c.sub, c.accent, c.banner_id, c.banner_pos, c.bg_id, c.bg_dim, c.logos, c.tickets, c.ticket_min, c.lang
        from users u left join channels c on c.user_id = u.id where u.login = $1 and not u.deleted`, [slug]);
      return c ? brandOf(c) : null;
    },
    saveChannel: (user, f) => db.q(
      `insert into channels (user_id, title, sub, accent, banner_pos, bg_dim, lang) values ($1, $2, $3, $4, $5, $6, coalesce($7, 'ru'))
       on conflict (user_id) do update set title = excluded.title, sub = excluded.sub, accent = excluded.accent, banner_pos = excluded.banner_pos, bg_dim = excluded.bg_dim, lang = coalesce($7, channels.lang), updated_at = now()`,
      [user, f.title, f.sub, f.accent, f.bannerPos, f.bgDim, f.lang || null]),
    // новая картинка заменяет старую того же вида. Логотипов до 4, лишние и удалённые стираем
    saveImage: (user, kind, mime, data) => db.tx(async q => {
      await q('insert into channels (user_id) values ($1) on conflict (user_id) do nothing', [user]);
      const id = (await q('insert into images (user_id, kind, mime, data) values ($1, $2, $3, $4) returning id', [user, kind, mime, data])).rows[0].id;
      const cur = (await q('select banner_id, bg_id, logos from channels where user_id = $1', [user])).rows[0];
      let drop = [];
      if (kind === 'banner') { drop = [cur.banner_id]; await q('update channels set banner_id = $2, updated_at = now() where user_id = $1', [user, id]); }
      else if (kind === 'bg') { drop = [cur.bg_id]; await q('update channels set bg_id = $2, updated_at = now() where user_id = $1', [user, id]); }
      else if (kind === 'item') { /* картинка товара лавки: к товару её привязывает saveItem */ }
      else {
        const logos = [...(cur.logos || []), id];
        drop = logos.slice(0, -4);
        await q('update channels set logos = $2, updated_at = now() where user_id = $1', [user, logos.slice(-4)]);
      }
      drop = drop.filter(Boolean);
      if (drop.length) await q('delete from images where user_id = $1 and id = any($2::int[])', [user, drop]);
      return id;
    }),
    dropImage: (user, id) => db.tx(async q => {
      const cur = (await q('select banner_id, bg_id, logos from channels where user_id = $1', [user])).rows[0];
      if (!cur) return false;
      if (cur.banner_id === id) await q('update channels set banner_id = null where user_id = $1', [user]);
      else if (cur.bg_id === id) await q('update channels set bg_id = null where user_id = $1', [user]);
      else if ((cur.logos || []).includes(id)) await q('update channels set logos = array_remove(logos, $2) where user_id = $1', [user, id]);
      else return false;
      await q('delete from images where user_id = $1 and id = $2', [user, id]);
      return true;
    }),
    // ---------- статистика продукта (цели квартала) ----------
    stats: async () => {
      const q1 = async (sql, p = []) => (await db.q(sql, p)).rows;
      const [t] = await q1(`select
          (select count(*)::int from tournaments where owner is not null and humans >= 5 and started_at > now() - interval '7 days') as live_week,
          (select count(distinct owner)::int from tournaments where owner is not null and humans >= 2) as streamers,
          (select count(*)::int from (select owner from tournaments where owner is not null and humans >= 2 group by owner having count(distinct started_at::date) >= 3) x) as streamers_repeat,
          (select count(*)::int from users) as profiles,
          (select count(distinct user_id)::int from ledger where delta > 0 and tournament_id is not null) as players,
          (select count(*)::int from (select user_id from ledger where tournament_id is not null group by user_id having count(distinct tournament_id) >= 2) x) as players_repeat,
          (select count(*)::int from shop_orders) as orders,
          (select coalesce(sum(total), 0)::int from watch) as watch_minutes,
          (select count(*)::int from cups) as cups, (select count(*)::int from cups where status = 'done') as cups_done,
          (select count(*)::int from cup_progress where pass_no is not null) as passes, (select count(*)::int from trophy_own) as trophies,
          (select count(*)::int from clans where not deleted) as clans, (select count(*)::int from clan_members) as clan_members`);
      const weeks = await q1(`select to_char(date_trunc('week', started_at), 'YYYY-MM-DD') as week, count(*) filter (where humans >= 5)::int as live, count(*)::int as all,
          round(avg(humans), 1)::float as avg_humans from tournaments where started_at > now() - interval '8 weeks' group by 1 order by 1`);
      return { ...t, repeat_share: t.players ? +(t.players_repeat / t.players).toFixed(2) : 0, weeks };
    },

    // ---------- билеты за просмотр ----------
    saveToken: (user, t) => db.q(
      `insert into twitch_tokens (user_id, access, refresh, expires_at) values ($1, $2, $3, now() + ($4 || ' seconds')::interval)
       on conflict (user_id) do update set access = excluded.access, refresh = excluded.refresh, expires_at = excluded.expires_at, updated_at = now()`,
      [user, t.access, t.refresh, String(Math.max(60, Number(t.expires) || 3600))]),
    token: user => one('select access, refresh, expires_at from twitch_tokens where user_id = $1', [user]),
    dropToken: user => db.q('delete from twitch_tokens where user_id = $1', [user]),
    setTickets: (user, mode, min) => db.q(
      `insert into channels (user_id, tickets, ticket_min) values ($1, $2, $3) on conflict (user_id) do update set tickets = excluded.tickets, ticket_min = excluded.ticket_min, updated_at = now()`, [user, mode, min]),
    // каналы, где билеты включены и стример дал доступ к списку чата
    ticketChannels: async () => (await db.q(
      `select u.id, u.login, u.twitch_id, case when coalesce(c.tickets, 'off') <> 'off' then c.ticket_min end as ticket_min from twitch_tokens t join users u on u.id = t.user_id left join channels c on c.user_id = u.id
       where coalesce(c.tickets, 'off') <> 'off' or exists (select 1 from cups k where k.owner = u.id and k.status = 'open' and k.need_minutes is not null)`)).rows,
    usersByTwitch: async ids => (ids.length ? (await db.q(`select id, twitch_id from users where twitch_id = any($1::text[]) and (twitch_created is null or twitch_created <= now() - ($2 || ' days')::interval)`, [ids, String(MIN_AGE_DAYS)])).rows : []),
    ticketInfo: async (user, chan) => (await one('select minutes, tickets, total from watch where user_id = $1 and chan_uid = $2', [user, chan])) || { minutes: 0, tickets: 0, total: 0 },
    useTicket: async (user, chan) => !!(await one('update watch set tickets = tickets - 1 where user_id = $1 and chan_uid = $2 and tickets > 0 returning tickets', [user, chan])),

    // топ канала: кто больше всех заработал в турнирах этого стримера за 30 дней
    channelTop: async (owner, n = 7) => (await db.q(
      `select x.pts, u.login, u.name, u.avatar${BADGE_COLS} from (select user_id, sum(delta)::int as pts, max(id) as last from ledger
         where chan_uid = $1 and delta > 0 and kind is distinct from 'refund' and created_at > now() - interval '30 days' group by user_id order by pts desc, last limit $2) x
       join users u on u.id = x.user_id${BADGE_JOIN} order by x.pts desc, x.last`, [owner, n])).rows.map(withBadge),

    // ---------- лавка стримера ----------
    // тратить у стримера можно только баллы, заработанные у него же (и не больше общего баланса)
    spendable: async (user, owner) => {
      const r = await one(`select u.balance, coalesce((select sum(delta) from ledger where user_id = u.id and chan_uid = $2), 0)::int as here from users u where u.id = $1`, [user, owner]);
      return r ? Math.max(0, Math.min(r.balance, r.here)) : 0;
    },
    items: async (owner, all = false) => (await db.q(
      `select id, title, descr, price, stock, ask, image_id, active, sold from shop_items where owner = $1 and not deleted ${all ? '' : 'and active'} order by price asc, id asc`, [owner])).rows.map(itemOf),
    saveItem: (owner, f) => db.tx(async q => {
      if (f.imageId && !(await q("select 1 from images where id = $1 and user_id = $2 and kind = 'item'", [f.imageId, owner])).rows.length) f.imageId = null;
      if (f.id) {
        const cur = (await q('select image_id from shop_items where id = $1 and owner = $2 and not deleted', [f.id, owner])).rows[0];
        if (!cur) return null;
        await q('update shop_items set title = $3, descr = $4, price = $5, stock = $6, ask = $7, image_id = $8, active = $9 where id = $1 and owner = $2',
          [f.id, owner, f.title, f.descr, f.price, f.stock, f.ask, f.imageId, f.active]);
        if (cur.image_id && cur.image_id !== f.imageId) await q('delete from images where id = $1 and user_id = $2', [cur.image_id, owner]);
        return f.id;
      }
      const n = (await q('select count(*)::int as n from shop_items where owner = $1 and not deleted', [owner])).rows[0].n;
      if (n >= 24) return null;
      return (await q('insert into shop_items (owner, title, descr, price, stock, ask, image_id, active) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id',
        [owner, f.title, f.descr, f.price, f.stock, f.ask, f.imageId, f.active])).rows[0].id;
    }),
    dropItem: (owner, id) => db.q('update shop_items set deleted = true, active = false where id = $1 and owner = $2', [id, owner]),
    // покупка: одна транзакция, иначе два быстрых клика купят дважды на один баланс
    buy: (user, owner, slug, itemId, note) => db.tx(async q => {
      const it = (await q('select * from shop_items where id = $1 and owner = $2 for update', [itemId, owner])).rows[0];
      if (!it || !it.active || it.deleted) return { error: 'Этого товара уже нет' };
      if (it.owner === user) return { error: 'Свой товар купить нельзя' };
      if (it.stock != null && it.sold >= it.stock) return { error: 'Закончилось' };
      if (it.ask && !note) return { error: 'Ответь на вопрос стримера' };
      const u = (await q('select balance from users where id = $1 for update', [user])).rows[0];
      const here = (await q('select coalesce(sum(delta), 0)::int as s from ledger where user_id = $1 and chan_uid = $2', [user, owner])).rows[0].s;
      const can = Math.max(0, Math.min(u.balance, here));
      if (can < it.price) return { error: `Не хватает ${it.price - can} баллов` };
      await q("insert into ledger (user_id, channel, delta, reason, kind, chan_uid) values ($1, $2, $3, $4, 'spend', $5)", [user, slug, -it.price, 'Лавка: ' + it.title, owner]);
      await q('update users set balance = balance - $2 where id = $1', [user, it.price]);
      await q('update shop_items set sold = sold + 1 where id = $1', [it.id]);
      const id = (await q('insert into shop_orders (item_id, owner, buyer, title, price, note) values ($1, $2, $3, $4, $5, $6) returning id', [it.id, owner, user, it.title, it.price, it.ask ? note : null])).rows[0].id;
      return { order: id, left: can - it.price };
    }),
    orders: async (owner, open = true) => (await db.q(
      `select o.id, o.title, o.price, o.note, o.status, o.created_at, u.login, u.name, u.avatar from shop_orders o join users u on u.id = o.buyer
       where o.owner = $1 ${open ? "and o.status = 'new'" : ''} order by o.id ${open ? 'asc' : 'desc'} limit 100`, [owner])).rows,
    myOrders: async (user, owner) => (await db.q(
      `select id, title, price, status, created_at from shop_orders where buyer = $1 and owner = $2 order by id desc limit 10`, [user, owner])).rows,
    // стример закрывает заявку: выполнено или вернуть баллы
    resolve: (owner, id, action) => db.tx(async q => {
      const o = (await q("select * from shop_orders where id = $1 and owner = $2 and status = 'new' for update", [id, owner])).rows[0];
      if (!o) return false;
      if (action === 'refund') {
        await q("insert into ledger (user_id, channel, delta, reason, kind, chan_uid) values ($1, (select login from users where id = $2), $3, $4, 'refund', $2)", [o.buyer, owner, o.price, 'Возврат: ' + o.title]);
        await q('update users set balance = balance + $2 where id = $1', [o.buyer, o.price]);
        await q('update shop_items set sold = greatest(sold - 1, 0) where id = $1', [o.item_id]);
      }
      await q('update shop_orders set status = $2, done_at = now() where id = $1', [id, action === 'refund' ? 'refund' : 'done']);
      return true;
    }),

    image: async id => {
      const r = await one('select mime, data from images where id = $1', [id]);
      return r ? { mime: r.mime, data: Buffer.from(r.data) } : null;
    },

    profile: async user => {
      const me = await one('select id, login, name, avatar, balance, earned, created_at from users where id = $1', [user]);
      if (!me) return null;
      const stats = await one(`select count(distinct tournament_id)::int as tours, count(distinct channel)::int as channels,
          count(*) filter (where reason = 'Обыграл стримера')::int as beat from ledger where user_id = $1`, [user]);
      const where = (await db.q(`select channel, sum(delta)::int as pts from ledger where user_id = $1 group by channel order by pts desc limit 10`, [user])).rows;
      const history = (await db.q(`select delta, reason, channel, created_at from ledger where user_id = $1 order by id desc limit 40`, [user])).rows;
      const today = (await one(`select coalesce(sum(delta), 0)::int as s from ledger where user_id = $1 and delta > 0 and kind is distinct from 'refund' and created_at > now() - interval '24 hours'`, [user])).s;
      return { user: me, stats, where, history, today, cap: DAY_CAP, trophies: await quest.trophies(user), worn: await quest.worn(user), look: await clans.lookOf(user, true), clan: await clans.clanOf(user, true), chase: await clans.chase(user) };
    },
  };
}
