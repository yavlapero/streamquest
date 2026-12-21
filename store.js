// Хранилище профилей зрителей и баллов. Баллы общие на профиль, в истории видно, у какого стримера заработаны. В проде Postgres (Neon) по DATABASE_URL.
// Без DATABASE_URL поднимаем Postgres прямо в памяти процесса (PGlite): всё работает, но после перезапуска пусто.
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

export const DAY_CAP = 300; // баллов в сутки на одного зрителя
export const PERIODS = { month: '30 days', half: '182 days', year: '365 days' }; // вкладки рейтинга

export async function openStore(url) {
  const db = await connect(url);
  await db.exec(SCHEMA);
  const one = async (s, p) => (await db.q(s, p)).rows[0];

  return {
    kind: db.kind,

    // вход через Twitch: создаём или обновляем профиль
    user: tw => one(
      `insert into users (twitch_id, login, name, avatar) values ($1, $2, $3, $4)
       on conflict (twitch_id) do update set login = excluded.login, name = excluded.name, avatar = excluded.avatar, seen_at = now()
       returning id, login, name, avatar`, [tw.id, tw.login, tw.name, tw.avatar || null]),

    startTour: async t => (await one('insert into tournaments (channel, code, game, humans) values ($1, $2, $3, $4) returning id', [t.channel, t.code, t.game, t.humans])).id,

    finishTour: (id, t) => db.q('update tournaments set winner_id = $2, beat_streamer = $3, finished_at = now() where id = $1', [id, t.winner, t.beat]),

    // начисление пачкой и атомарно. Больше DAY_CAP за сутки одному зрителю не даём: так не накрутить вторым аккаунтом
    award: (channel, tour, rows) => db.tx(async q => {
      const out = new Map();
      for (const r of rows) {
        const today = (await q(`select coalesce(sum(delta), 0)::int as s from ledger where user_id = $1 and delta > 0 and created_at > now() - interval '24 hours'`, [r.user])).rows[0].s;
        const delta = Math.max(0, Math.min(r.delta, DAY_CAP - today));
        if (delta > 0) await q('insert into ledger (user_id, tournament_id, channel, delta, reason, kind) values ($1, $2, $3, $4, $5, $6)', [r.user, tour, channel, delta, r.why, r.kind || null]);
        const b = (await q('update users set balance = balance + $2, earned = earned + $2 where id = $1 returning balance', [r.user, delta])).rows[0].balance;
        const o = out.get(r.user) || { user: r.user, balance: 0, given: 0, capped: false };
        o.balance = b; o.given += delta; o.capped ||= delta < r.delta;
        out.set(r.user, o);
      }
      return [...out.values()];
    }),

    // рейтинг: сколько заработано за период (траты на рейтинг не влияют)
    leaders: async (period, n = 100) => (await db.q(
      `select u.login, u.name, u.avatar, sum(l.delta)::int as pts, count(distinct l.tournament_id)::int as tours
       from ledger l join users u on u.id = l.user_id
       where l.delta > 0 and l.created_at > now() - $1::interval
       group by u.id order by pts desc, max(l.id) asc limit $2`, [PERIODS[period] || PERIODS.month, n])).rows,

    rank: async (user, period) => one(
      `with t as (select user_id, sum(delta)::int as pts, max(id) as last from ledger where delta > 0 and created_at > now() - $1::interval group by user_id)
       select pts, (select count(*)::int from t x where x.pts > t.pts or (x.pts = t.pts and x.last < t.last)) + 1 as place from t where user_id = $2`,
      [PERIODS[period] || PERIODS.month, user]),

    // публичный профиль: только итоги, без истории по каналам
    publicProfile: async login => {
      const u = await one('select id, login, name, avatar, created_at from users where login = $1', [login]);
      if (!u) return null;
      const st = await one(`select count(distinct tournament_id)::int as tours, count(*) filter (where kind = 'win')::int as wins,
          count(*) filter (where kind = 'champ')::int as champs, count(*) filter (where kind = 'beat')::int as beat from ledger where user_id = $1`, [u.id]);
      const periods = {};
      for (const p of Object.keys(PERIODS)) periods[p] = (await one(
        `with t as (select user_id, sum(delta)::int as pts, max(id) as last from ledger where delta > 0 and created_at > now() - $1::interval group by user_id)
         select pts, (select count(*)::int from t x where x.pts > t.pts or (x.pts = t.pts and x.last < t.last)) + 1 as place from t where user_id = $2`,
        [PERIODS[p], u.id])) || { pts: 0, place: null };
      return { user: { login: u.login, name: u.name, avatar: u.avatar, since: u.created_at }, stats: st, periods };
    },

    balance: async user => (await one('select balance from users where id = $1', [user]))?.balance ?? 0,

    profile: async user => {
      const me = await one('select id, login, name, avatar, balance, earned, created_at from users where id = $1', [user]);
      if (!me) return null;
      const stats = await one(`select count(distinct tournament_id)::int as tours, count(distinct channel)::int as channels,
          count(*) filter (where reason = 'Обыграл стримера')::int as beat from ledger where user_id = $1`, [user]);
      const where = (await db.q(`select channel, sum(delta)::int as pts from ledger where user_id = $1 group by channel order by pts desc limit 10`, [user])).rows;
      const history = (await db.q(`select delta, reason, channel, created_at from ledger where user_id = $1 order by id desc limit 40`, [user])).rows;
      const today = (await one(`select coalesce(sum(delta), 0)::int as s from ledger where user_id = $1 and delta > 0 and created_at > now() - interval '24 hours'`, [user])).s;
      return { user: me, stats, where, history, today, cap: DAY_CAP };
    },
  };
}
