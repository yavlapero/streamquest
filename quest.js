// Долгая игра вокруг канала: большой турнир с отбором (кубок), пропуска, сезоны и трофеи с номерами.
// Правило честности: стример не может назначить редкость сам. Она считается от числа живых соперников.
export const QUEST_SCHEMA = `
create table if not exists cups (
  id serial primary key,
  owner int not null references users(id),
  title text not null,
  prize text not null default '',
  icon text not null default 'cup',
  starts_at timestamptz not null,
  slots int not null default 32,
  need_minutes int,
  need_points int,
  need_win boolean not null default false,
  status text not null default 'open',
  winner int references users(id),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create unique index if not exists cups_one on cups (owner) where status = 'open';
create table if not exists cup_progress (
  cup_id int not null references cups(id),
  user_id int not null references users(id),
  minutes int not null default 0,
  pass_no int,
  pass_via text,
  pass_at timestamptz,
  primary key (cup_id, user_id)
);
create unique index if not exists cup_pass on cup_progress (cup_id, pass_no) where pass_no is not null;
create table if not exists seasons (
  id serial primary key,
  owner int not null references users(id),
  n int not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  closed boolean not null default false,
  unique (owner, n)
);
create index if not exists seasons_open on seasons (ends_at) where not closed;
create table if not exists trophies (
  id serial primary key,
  owner int not null references users(id),
  kind text not null,
  ref int not null default 0,
  title text not null,
  icon text not null,
  supply int not null,
  created_at timestamptz not null default now(),
  unique (owner, kind, ref)
);
create table if not exists trophy_own (
  id serial primary key,
  trophy_id int not null references trophies(id),
  user_id int not null references users(id),
  no int not null,
  pool int not null default 0,
  got_at timestamptz not null default now(),
  unique (trophy_id, user_id),
  unique (trophy_id, no)
);
create index if not exists trophy_user on trophy_own (user_id);
alter table users add column if not exists wear int;
create index if not exists ledger_chan_time on ledger (chan_uid, created_at);
`;

export const SEASON_MS = Number(process.env.SQ_SEASON_MS) || 14 * 864e5; // сезон канала: две недели
export const SEASON_MIN = 5;      // меньше людей в сезоне: трофеи за места не выдаём
export const CUP_WIN_MIN = 4;     // победа в отборочном турнире даёт пропуск, если играло хотя бы столько людей
export const LIMIT = { pioneer: 30, beat: 10 }; // лимитированные трофеи каждого канала
export const ICONS = ['cup', 'crown', 'sword', 'star', 'flame', 'skull', 'bolt', 'diamond', 'shield', 'eye', 'paw', 'moon', 'snow'];

// редкость 1..4: обычный, редкий, эпический, легендарный. pool = сколько аккаунтов Twitch реально играло
export function tierOf(kind, no, pool) {
  if (kind === 'cup') return pool >= 32 ? 4 : pool >= 16 ? 3 : pool >= 4 ? 2 : 1;
  if (kind === 'season') return Math.max(1, (pool >= 100 ? 4 : pool >= 30 ? 3 : 2) - (no > 1 ? 1 : 0));
  if (kind === 'clan') return pool >= 20 ? 4 : pool >= 8 ? 3 : 2;
  if (kind === 'beat') return pool >= 16 ? 3 : pool >= 4 ? 2 : 1;
  if (kind === 'found') return 3;
  return 1;
}

// значок у ника: подставляется в запросы, где уже есть таблица users u
export const BADGE_COLS = `, bo.id as b_id, bo.no as b_no, bo.pool as b_pool, bt.kind as b_kind, bt.icon as b_icon, bt.title as b_title, bt.supply as b_supply, bw.name as b_chan, kc.tag as k_tag, kc.color as k_color`;
export const BADGE_JOIN = ` left join trophy_own bo on bo.id = u.wear left join trophies bt on bt.id = bo.trophy_id left join users bw on bw.id = bt.owner left join clan_members km on km.user_id = u.id left join clans kc on kc.id = km.clan_id`;
export const badgeOf = r => (r?.b_id ? { i: r.b_icon, t: tierOf(r.b_kind, r.b_no, r.b_pool), n: `${r.b_title} №${r.b_no} из ${r.b_supply}${r.b_kind === 'clan' || r.b_kind === 'found' ? '' : `, канал ${r.b_chan}`}` } : null);
export const withBadge = r => { const { b_id, b_no, b_pool, b_kind, b_icon, b_title, b_supply, b_chan, k_tag, k_color, ...u } = r; const badge = badgeOf(r); if (badge) u.badge = badge; if (k_tag) u.clan = { t: k_tag, c: k_color }; return u; };

const trophyOf = r => ({ id: r.id, kind: r.kind, title: r.title, icon: r.icon, no: r.no, supply: r.supply, pool: r.pool, tier: tierOf(r.kind, r.no, r.pool), chan: r.chan, slug: r.slug, at: r.got_at });

export function questStore(db, one, minAgeDays) {
  const grown = `(twitch_created is null or twitch_created <= now() - interval '${Number(minAgeDays) || 0} days')`;

  // ---------- трофеи ----------
  async function make(q, owner, kind, ref, title, icon, supply) {
    await q('insert into trophies (owner, kind, ref, title, icon, supply) values ($1, $2, $3, $4, $5, $6) on conflict (owner, kind, ref) do nothing', [owner, kind, ref, title, icon, supply]);
    return (await q('select t.*, u.name as chan, u.login as slug from trophies t join users u on u.id = t.owner where t.owner = $1 and t.kind = $2 and t.ref = $3 for update of t', [owner, kind, ref])).rows[0];
  }
  // no не задан: следующий свободный номер. Кончились номера или трофей уже есть: null
  async function give(q, t, user, pool, no = null) {
    if (no == null) {
      const n = (await q('select count(*)::int as n from trophy_own where trophy_id = $1', [t.id])).rows[0].n;
      if (n >= t.supply) return null;
      no = n + 1;
    }
    const r = (await q('insert into trophy_own (trophy_id, user_id, no, pool) values ($1, $2, $3, $4) on conflict (trophy_id, user_id) do nothing returning id, got_at', [t.id, user, no, pool])).rows[0];
    if (!r) return null;
    const u = (await q('update users set wear = coalesce(wear, $2) where id = $1 returning name', [user, r.id])).rows[0];
    return { user, name: u.name, trophy: trophyOf({ ...t, id: r.id, no, pool, got_at: r.got_at }) };
  }
  const nameOf = async (q, id) => (await q('select name from users where id = $1', [id])).rows[0]?.name || 'стример';

  // ---------- пропуска ----------
  // строка кубка заблокирована, поэтому мест никогда не раздадим больше, чем есть
  const grant = (cupId, users, via) => (users.length ? db.tx(async q => {
    const c = (await q("select * from cups where id = $1 and status = 'open' for update", [cupId])).rows[0];
    if (!c) return [];
    let n = (await q('select count(*)::int as n from cup_progress where cup_id = $1 and pass_no is not null', [cupId])).rows[0].n;
    const out = [];
    for (const u of users) {
      if (n >= c.slots) break;
      if (u === c.owner) continue;
      const who = (await q(`select name from users where id = $1 and ${grown}`, [u])).rows[0];
      if (!who) continue;
      const r = (await q(`insert into cup_progress (cup_id, user_id, pass_no, pass_via, pass_at) values ($1, $2, $3, $4, now())
        on conflict (cup_id, user_id) do update set pass_no = excluded.pass_no, pass_via = excluded.pass_via, pass_at = now() where cup_progress.pass_no is null returning pass_no`, [cupId, u, n + 1, via])).rows[0];
      if (!r) continue;
      n++; out.push({ user: u, name: who.name, no: r.pass_no, via, cup: c.id, title: c.title, slots: c.slots });
    }
    return out;
  }) : Promise.resolve([]));

  const openCup = owner => one("select * from cups where owner = $1 and status = 'open'", [owner]);
  const earned = `coalesce(sum(delta) filter (where delta > 0 and kind is distinct from 'refund'), 0)::int`;

  return {
    make, give,
    // ---------- кубок ----------
    saveCup: (owner, f) => db.tx(async q => {
      if (f.id) return (await q("update cups set title = $3, prize = $4, starts_at = $5 where id = $1 and owner = $2 and status = 'open' returning id", [f.id, owner, f.title, f.prize, f.startsAt])).rows[0]?.id || null;
      return (await q(`insert into cups (owner, title, prize, icon, starts_at, slots, need_minutes, need_points, need_win) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        on conflict (owner) where status = 'open' do nothing returning id`, [owner, f.title, f.prize, f.icon, f.startsAt, f.slots, f.minutes, f.points, f.win])).rows[0]?.id || null;
    }),
    cancelCup: async (owner, id) => !!(await one("update cups set status = 'cancelled', done_at = now() where id = $1 and owner = $2 and status = 'open' returning id", [id, owner])),
    // открытый кубок канала, а если его нет, то законченный за последние 3 дня: пусть все видят победителя
    cup: async owner => {
      const c = await one(`select c.*, w.name as w_name, w.login as w_login, w.avatar as w_avatar from cups c left join users w on w.id = c.winner
        where c.owner = $1 and (c.status = 'open' or (c.status = 'done' and c.done_at > now() - interval '3 days')) order by (c.status = 'open') desc, c.id desc limit 1`, [owner]);
      if (!c) return null;
      const list = (await db.q(`select u.login, u.name, u.avatar, p.pass_no as no, p.pass_via as via${BADGE_COLS} from cup_progress p join users u on u.id = p.user_id${BADGE_JOIN}
        where p.cup_id = $1 and p.pass_no is not null order by p.pass_no`, [c.id])).rows.map(withBadge);
      return { id: c.id, title: c.title, prize: c.prize, icon: c.icon, startsAt: c.starts_at, slots: c.slots, minutes: c.need_minutes, points: c.need_points, win: c.need_win, status: c.status, made: c.created_at,
        taken: list.length, list, winner: c.w_login ? { name: c.w_name, login: c.w_login, avatar: c.w_avatar } : null };
    },
    cupMe: async (cupId, user) => {
      const c = await one('select owner, created_at from cups where id = $1', [cupId]);
      if (!c) return null;
      const p = await one('select minutes, pass_no from cup_progress where cup_id = $1 and user_id = $2', [cupId, user]);
      const l = await one(`select ${earned} as pts from ledger where user_id = $1 and chan_uid = $2 and created_at >= $3`, [user, c.owner, c.created_at]);
      return { minutes: p?.minutes || 0, no: p?.pass_no || null, points: l.pts, owner: c.owner === user };
    },
    passes: async cupId => (await db.q('select user_id, pass_no from cup_progress where cup_id = $1 and pass_no is not null', [cupId])).rows,
    // набрал баллы с момента объявления кубка
    passPoints: async (owner, users) => {
      const c = await openCup(owner);
      if (!c?.need_points || !users.length) return [];
      const r = (await db.q(`select user_id from ledger where chan_uid = $1 and user_id = any($2::int[]) and created_at >= $3 group by user_id having ${earned} >= $4`, [owner, users, c.created_at, c.need_points])).rows;
      return grant(c.id, r.map(x => x.user_id), 'points');
    },
    passWin: async (owner, user) => { const c = await openCup(owner); return c?.need_win ? grant(c.id, [user], 'win') : []; },
    // итог кубка: один победитель, памятный трофей каждому, кто дошёл до сетки
    finishCup: (cupId, winner, played) => db.tx(async q => {
      const c = (await q("update cups set status = 'done', winner = $2, done_at = now() where id = $1 and status = 'open' returning *", [cupId, winner])).rows[0];
      if (!c) return [];
      const out = [], pool = played.length;
      out.push(await give(q, await make(q, c.owner, 'cup', c.id, c.title, c.icon, 1), winner, pool, 1));
      const t = await make(q, c.owner, 'cup_in', c.id, `Участник: ${c.title}`, c.icon, c.slots);
      const nos = (await q('select user_id, pass_no from cup_progress where cup_id = $1 and pass_no is not null and user_id = any($2::int[]) order by pass_no', [cupId, played])).rows;
      for (const p of nos) out.push(await give(q, t, p.user_id, pool, p.pass_no));
      return out.filter(Boolean);
    }),

    // ---------- минуты просмотра ----------
    // одним запросом на канал: тысячи зрителей в чате не превращаются в тысячи запросов.
    // perTicket = null: билеты у канала выключены, идут только часы для кубка
    addMinutes: async (chan, users, perTicket) => {
      if (!users.length) return [];
      await db.q(`insert into watch (user_id, chan_uid, minutes, total) select x, $2, case when $3::int is null then 0 else 1 end, 1 from unnest($1::int[]) x
        on conflict (user_id, chan_uid) do update set total = watch.total + 1,
          minutes = case when $3::int is null then watch.minutes when watch.minutes + 1 >= $3::int then 0 else watch.minutes + 1 end,
          tickets = case when $3::int is not null and watch.minutes + 1 >= $3::int then least(watch.tickets + 1, 5) else watch.tickets end`, [users, chan, perTicket]);
      const c = await openCup(chan);
      if (!c?.need_minutes) return [];
      await db.q(`insert into cup_progress (cup_id, user_id, minutes) select $2, x, 1 from unnest($1::int[]) x on conflict (cup_id, user_id) do update set minutes = cup_progress.minutes + 1`, [users, c.id]);
      // мест может не хватить на всех, кто дошёл в одну минуту: первыми идут те, кто дольше с каналом
      const r = (await db.q(`select p.user_id from cup_progress p join watch w on w.user_id = p.user_id and w.chan_uid = $2
        where p.cup_id = $1 and p.pass_no is null and p.minutes >= $3 order by w.total desc, p.user_id limit $4`, [c.id, chan, c.need_minutes, c.slots])).rows;
      return grant(c.id, r.map(x => x.user_id), 'hours');
    },

    // ---------- сезоны ----------
    // сезон начинается сам с первого живого турнира и длится SEASON_MS. Следующий начнётся с первого турнира после его конца
    openSeason: owner => db.q(`insert into seasons (owner, n, ends_at) select $1, coalesce((select max(n) from seasons where owner = $1), 0) + 1, now() + ($2 || ' milliseconds')::interval
      where not exists (select 1 from seasons where owner = $1 and ends_at > now()) on conflict (owner, n) do nothing`, [owner, String(SEASON_MS)]),
    season: async (owner, n = 7) => {
      const s = await one('select id, n, starts_at, ends_at from seasons where owner = $1 and ends_at > now() order by n desc limit 1', [owner]);
      if (!s) return null;
      const top = (await db.q(`select x.pts, u.login, u.name, u.avatar${BADGE_COLS} from (select user_id, sum(delta)::int as pts, max(id) as last from ledger
          where chan_uid = $1 and delta > 0 and kind is distinct from 'refund' and created_at >= $2 and created_at < $3 group by user_id order by pts desc, last limit $4) x
        join users u on u.id = x.user_id${BADGE_JOIN} order by x.pts desc, x.last`, [owner, s.starts_at, s.ends_at, n])).rows.map(withBadge);
      return { n: s.n, endsAt: s.ends_at, top };
    },
    closeSeasons: async () => {
      const due = (await db.q('select id from seasons where not closed and ends_at <= now() order by ends_at limit 50')).rows, all = [];
      for (const { id } of due) {
        const got = await db.tx(async q => {
          const s = (await q('update seasons set closed = true where id = $1 and not closed returning *', [id])).rows[0];
          if (!s) return null;
          const rows = (await q(`select user_id, sum(delta)::int as pts, max(id) as last from ledger where chan_uid = $1 and delta > 0 and kind is distinct from 'refund'
            and created_at >= $2 and created_at < $3 group by user_id order by pts desc, last`, [s.owner, s.starts_at, s.ends_at])).rows;
          if (rows.length < SEASON_MIN) return null;
          const t = await make(q, s.owner, 'season', s.n, `Сезон ${s.n}`, 'crown', 3), out = [];
          for (let i = 0; i < 3; i++) out.push(await give(q, t, rows[i].user_id, rows.length, i + 1));
          return { slug: t.slug, list: out.filter(Boolean) };
        });
        if (got) all.push(got);
      }
      return all;
    },

    // ---------- лимитированные трофеи канала ----------
    pioneers: (owner, users) => db.tx(async q => {
      const t = await make(q, owner, 'pioneer', 0, 'Первопроходец', 'star', LIMIT.pioneer), out = [];
      for (const u of users) out.push(await give(q, t, u, 0));
      return out.filter(Boolean);
    }),
    beatTrophy: (owner, user, pool) => db.tx(async q => {
      const g = await give(q, await make(q, owner, 'beat', 0, `Гроза ${await nameOf(q, owner)}`, 'skull', LIMIT.beat), user, pool);
      return g ? [g] : [];
    }),
    // сколько лимитированных ещё не разобрали
    hall: async owner => {
      const r = (await db.q(`select t.kind, count(o.id)::int as n from trophies t left join trophy_own o on o.trophy_id = t.id where t.owner = $1 and t.kind in ('pioneer', 'beat') group by t.kind`, [owner])).rows;
      const left = k => LIMIT[k] - (r.find(x => x.kind === k)?.n || 0);
      return { pioneer: { left: left('pioneer'), supply: LIMIT.pioneer }, beat: { left: left('beat'), supply: LIMIT.beat } };
    },
    // трофей месяца для десятки клана. Хозяин записи: глава клана, на карточке вместо канала пишем «клан»
    clanTrophy: async (q, c, place) => {
      const t = await make(q, c.leader, 'clan', c.ym, `Клан ${c.tag}, ${place} место`, c.icon, c.users.length), out = [];
      for (let i = 0; i < c.users.length; i++) out.push(await give(q, t, c.users[i], c.pool, i + 1));
      return out.filter(Boolean);
    },
    trophies: async user => (await db.q(`select o.id, o.no, o.pool, o.got_at, t.kind, t.title, t.icon, t.supply, c.name as chan, c.login as slug from trophy_own o join trophies t on t.id = o.trophy_id join users c on c.id = t.owner
      where o.user_id = $1 order by o.id desc limit 200`, [user])).rows.map(trophyOf).sort((a, b) => b.tier - a.tier || a.no / a.supply - b.no / b.supply),
    // надеть можно только свой трофей. 0 значит «ничего не показывать»
    wear: async (user, id) => !!(await one('update users set wear = $2 where id = $1 and ($2 = 0 or exists (select 1 from trophy_own where id = $2 and user_id = $1)) returning id', [user, id])),
    worn: async user => (await one('select wear from users where id = $1', [user]))?.wear || 0,
    badge: async user => badgeOf(await one(`select u.id${BADGE_COLS} from users u${BADGE_JOIN} where u.id = $1`, [user])),
  };
}
