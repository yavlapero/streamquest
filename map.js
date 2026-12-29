// Карта: поход, общие ворота, хроника, озеро и пещера. Бой пересчитывает сервер, поэтому прислать «я победил» нельзя.
import { LEVELS, BOSSES, TICK, MAX_LOG, replay, starsFor } from './games/trek.js';
export const MAP_SCHEMA = `
create table if not exists trek (
  user_id int not null references users(id),
  level smallint not null,
  stars smallint not null,
  at timestamptz not null default now(),
  primary key (user_id, level)
);
create table if not exists trek_runs (
  nonce text primary key,
  user_id int not null references users(id),
  level smallint not null,
  gate smallint,
  at timestamptz not null default now()
);
create index if not exists trek_runs_user on trek_runs (user_id, at);
create index if not exists trek_runs_at on trek_runs (at);
create table if not exists gates (n smallint primary key, total int not null default 0, goal int, opened_at timestamptz);
create table if not exists gate_help (gate smallint not null, user_id int not null references users(id), wins int not null default 0, primary key (gate, user_id));
create table if not exists lake (user_id int primary key references users(id), until timestamptz, casts int not null default 0, cave smallint not null default 0, cave_day date);
create table if not exists items (user_id int not null references users(id), key text not null, n int not null default 0, at timestamptz not null default now(), primary key (user_id, key));
create table if not exists chronicle (key text primary key, user_id int references users(id), data jsonb not null default '{}', at timestamptz not null default now());
`;
export const PER_DAY = 5, GATE = 1, FISH_MIN = Number(process.env.SQ_FISH_MIN ?? 60), TICKET_DAYS = 30;
// находки: w это вес улова в озере
export const ITEMS = [
  { key: 'key', tier: 3, icon: 'key', title: 'Ключ', hint: 'Его выронил босс. Сундук, к которому он подходит, стоит за воротами.' },
  { key: 'plotva', tier: 1, icon: 'fish', w: 26, title: 'Плотва', hint: 'Мелочь, а приятно.' },
  { key: 'okun', tier: 1, icon: 'perch', w: 24, title: 'Окунь', hint: 'Колючий и всем недоволен.' },
  { key: 'boot', tier: 1, icon: 'boot', w: 16, title: 'Старый ботинок', hint: 'Левый. Правый кто-то уже выловил.' },
  { key: 'pike', tier: 2, icon: 'pike', w: 15, title: 'Щука', hint: 'Смотрит так, будто желание загадывать ей.' },
  { key: 'lamp', tier: 2, icon: 'lamp', w: 11, title: 'Рыба-фонарь', hint: 'Светится, когда рядом эфир.' },
  { key: 'cast', tier: 3, icon: 'caster', w: 5, title: 'Рыба-стример', hint: 'Говорит без остановки, но под водой не слышно.' },
  { key: 'gold', tier: 4, icon: 'fish', w: 2, title: 'Золотая рыбка', hint: 'Желаний не исполняет. Зато такая почти ни у кого не живёт.' },
  { key: 'watcher', tier: 4, icon: 'watcher', w: 1, secret: true, title: 'Та, что смотрит', hint: 'Она не клюнула. Она сама решила выйти.' },
  { key: 'stone', tier: 3, icon: 'stone', secret: true, title: 'Камешек из пещеры', hint: 'Тёплый. Кто-то держал его в руке и отдал тебе.' },
];
const FISH = ITEMS.filter(i => i.w), SUM = FISH.reduce((a, i) => a + i.w, 0);
export function catchFish(r) { let x = r * SUM; for (const f of FISH) if ((x -= f.w) < 0) return f.key; return FISH[0].key; }
const today = "(now() at time zone 'UTC')::date";

export function mapStore(db, one, minAgeDays) {
  const rows = async (s, p) => (await db.q(s, p)).rows;
  const add = (q, user, key) => q('insert into items (user_id, key, n, caught) values ($1, $2, 1, 1) on conflict (user_id, key) do update set caught = coalesce(items.caught, items.n) + 1, n = items.n + 1', [user, key]);
  // ворота открываются один раз и навсегда
  const tryOpen = async (q, goal, user) => {
    const g = (await q(`update gates set opened_at = now(), goal = $2 where n = $1 and opened_at is null and total >= $2 and total > 0 returning total`, [GATE, goal])).rows[0];
    if (g) await q("insert into chronicle (key, user_id, data) values ($1, $2, $3) on conflict do nothing", ['gate:' + GATE, user, JSON.stringify({ total: g.total })]);
    return !!g;
  };
  return {
    trekWin: (user, level, hp, nonce, goal, admin) => db.tx(async q => {
      const u = (await q(`select twitch_created > now() - ($2 || ' days')::interval as young from users where id = $1 and not deleted for update`, [user, String(minAgeDays)])).rows[0];
      if (!u) return { error: 'Войди ещё раз' };
      const best = (await q('select coalesce(max(level), 0)::int as n from trek where user_id = $1', [user])).rows[0].n;
      if (level > best + 1) return { error: 'Сначала пройди тех, кто стоит раньше' };
      if (!(await q('insert into trek_runs (nonce, user_id, level) values ($1, $2, $3) on conflict do nothing returning 1 as x', [nonce, user, level])).rows[0]) return { error: 'Этот бой уже засчитан' };
      const stars = starsFor(hp), fresh = level > best, out = { stars, fresh, key: false, first: false, counted: false, opened: false };
      await q('insert into trek (user_id, level, stars) values ($1, $2, $3) on conflict (user_id, level) do update set stars = greatest(trek.stars, $3)', [user, level, stars]);
      if (fresh && BOSSES.includes(level)) { await add(q, user, 'key'); out.key = true; }
      if (fresh && !admin && (level === 1 || BOSSES.includes(level))) out.first = !!(await q("insert into chronicle (key, user_id) values ($1, $2) on conflict do nothing returning 1 as x", ['first:' + level, user])).rows[0];
      await q('insert into gates (n) values ($1) on conflict do nothing', [GATE]);
      const g = (await q('select total, opened_at from gates where n = $1 for update', [GATE])).rows[0];
      const used = (await q(`select count(*)::int as n from trek_runs where user_id = $1 and gate is not null and (at at time zone 'UTC')::date = ${today}`, [user])).rows[0].n;
      if (u.young) out.why = 'young'; else if (g.opened_at) out.why = 'open'; else if (used >= PER_DAY) out.why = 'day';
      else {
        await q('update gates set total = total + 1 where n = $1', [GATE]); await q('update trek_runs set gate = $2 where nonce = $1', [nonce, GATE]);
        await q('insert into gate_help (gate, user_id, wins) values ($1, $2, 1) on conflict (gate, user_id) do update set wins = gate_help.wins + 1', [GATE, user]);
        out.counted = true; out.opened = await tryOpen(q, goal, admin ? null : user);
      }
      return out;
    }),
    gateCheck: goal => db.tx(q => tryOpen(q, goal, null)),
    gate: async () => {
      const g = await one('select total, goal, opened_at from gates where n = $1', [GATE]) || { total: 0, goal: null, opened_at: null };
      return { ...g, people: (await one('select count(*)::int as n from gate_help where gate = $1', [GATE])).n };
    },
    mapWorld: async () => ({
      chron: await rows(`select c.key, c.at, c.data, u.name, u.login, u.deleted from chronicle c left join users u on u.id = c.user_id order by c.at`),
      helpers: await rows('select u.name, u.login, h.wins from gate_help h join users u on u.id = h.user_id where h.gate = $1 and not u.deleted order by h.wins desc, u.id limit 60', [GATE]),
      camp: await rows(`select u.name, u.login, x.level from (select distinct on (user_id) user_id, level, at from trek_runs where at > now() - interval '7 days' order by user_id, at desc) x join users u on u.id = x.user_id where not u.deleted order by x.at desc limit 7`),
    }),
    mapMe: async user => {
      const l = await one(`select until, until <= now() as ready, casts, cave, cave_day = ${today} as cave_today from lake where user_id = $1`, [user]) || {};
      return { stars: Object.fromEntries((await rows('select level, stars from trek where user_id = $1', [user])).map(r => [r.level, r.stars])),
        items: Object.fromEntries((await rows('select key, n from items where user_id = $1', [user])).map(r => [r.key, r.n])),
        today: (await one(`select count(*)::int as n from trek_runs where user_id = $1 and gate is not null and (at at time zone 'UTC')::date = ${today}`, [user])).n,
        swaps: (await one("select count(*)::int as n from swaps where user_id = $1 and state in ('done', 'late') and not seen", [user])).n,
        help: (await one('select wins from gate_help where gate = $1 and user_id = $2', [GATE, user]))?.wins || 0,
        lake: l.until ? { left: l.ready ? 0 : Math.max(1, new Date(l.until) - Date.now()) } : null, cave: l.cave || 0, caveToday: !!l.cave_today };
    },
    // закинуть удочку или вытащить улов
    fish: (user, r) => db.tx(async q => {
      await q('insert into lake (user_id) values ($1) on conflict do nothing', [user]);
      const l = (await q('select until, until <= now() as ready from lake where user_id = $1 for update', [user])).rows[0];
      if (!l.until) { await q("update lake set until = now() + ($2 || ' minutes')::interval, casts = casts + 1 where user_id = $1", [user, String(FISH_MIN)]); return { cast: true }; }
      if (!l.ready) return { wait: true };
      const key = catchFish(r); await add(q, user, key); await q('update lake set until = null where user_id = $1', [user]);
      return { got: key, n: (await q('select n from items where user_id = $1 and key = $2', [user, key])).rows[0].n };
    }),
    // пещера отвечает раз в день, на третий раз отдаёт камешек
    cave: user => db.tx(async q => {
      await q('insert into lake (user_id) values ($1) on conflict do nothing', [user]);
      const l = (await q(`select cave, cave_day = ${today} as t from lake where user_id = $1 for update`, [user])).rows[0];
      if (l.t || l.cave >= 3) return { n: l.cave, again: true };
      await q(`update lake set cave = cave + 1, cave_day = ${today} where user_id = $1`, [user]);
      if (l.cave + 1 === 3) await add(q, user, 'stone');
      return { n: l.cave + 1, gift: l.cave + 1 === 3 };
    }),
  };
}

const CAVE = ['Внутри кто-то дышит. Услышал тебя и замолчал.', 'Кто-то выложил у входа два камешка. По одному за каждый твой приход.', 'Темнота отодвинулась. На земле лежит третий камешек, ещё тёплый.', 'Тихо. Похоже, на сегодня это всё.', 'В пещере пусто. Но следы свежие.'];

export function makeMap({ store, on, auth, isAdmin, wss, json, readBody, ipOf, goal, say }) {
  let cache = null; const hits = new Map(); setInterval(() => hits.clear(), 60000).unref();
  const shape = (g, w) => ({ gate: { total: g.total, goal: g.goal || goal(), opened: g.opened_at, people: g.people, helpers: w.helpers },
    chron: w.chron.map(c => ({ key: c.key, at: c.at, name: c.deleted ? null : c.name, login: c.deleted ? null : c.login, total: c.data?.total })), camp: w.camp });
  const world = async () => { if (!on) return shape({ total: 0, people: 0 }, { helpers: [], chron: [], camp: [] }); if (!cache || Date.now() - cache.at > 5000) cache = { at: Date.now(), v: shape(await store.gate(), await store.mapWorld()) }; return cache.v; };
  const tell = o => { const s = JSON.stringify({ t: 'trek', ...o }); for (const ws of wss().clients) if (ws._conn?.map) ws._conn.raw(s); };
  const opened = async () => { cache = null; const w = await world(); say('gate', `Ворота открыты! Помогали: ${w.gate.people}`); tell({ gate: w.gate, open: true }); };
  const sign = (n, seed, at) => auth.sign(`trek|${n}|${seed}|${at}`);

  async function api(req, res, url) {
    const s = on ? auth.session(req) : null, p = url.pathname;
    if (req.method === 'GET') {
      if (p === '/api/trek') return json(res, 200, { ...(await world()), perDay: PER_DAY, acc: auth.on, me: s ? { name: s.name, login: s.login, ...(await store.mapMe(s.id)) } : null });
      if (p === '/api/trek/ticket') {
        const n = Number(url.searchParams.get('n')); if (!LEVELS[n - 1]) return json(res, 400, { error: 'Битый запрос' });
        const seed = Math.floor(Math.random() * 2 ** 31), at = Date.now(); return json(res, 200, { n, seed, at, sig: sign(n, seed, at) });
      }
      return json(res, 404, { error: 'нет' });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Нужен POST' });
    let same = false; try { same = !!req.headers.origin && new URL(req.headers.origin).host === req.headers.host; } catch {}
    if (!same) return json(res, 403, { error: 'Запрос не с этого сайта' });
    if (!s) return json(res, 401, { error: 'Войди через Twitch' });
    const ip = ipOf(req), h = (hits.get(ip) || 0) + 1; hits.set(ip, h); if (h > 60) return json(res, 429, { error: 'Слишком часто. Подожди минуту' });
    if (p === '/api/trek/fish') { const r = await store.fish(s.id, Math.random()); return json(res, 200, { ...r, me: await store.mapMe(s.id) }); }
    if (p === '/api/trek/cave') { const r = await store.cave(s.id); return json(res, 200, { ...r, text: CAVE[r.again ? (r.n >= 3 ? 4 : 3) : r.n - 1], me: await store.mapMe(s.id) }); }
    if (p === '/api/trek/win') {
      let b; try { b = JSON.parse((await readBody(req, 24576)).toString()); } catch { return json(res, 400, { error: 'Битый запрос' }); }
      const { n, seed, at, sig, log } = b || {}, bad = e => json(res, 400, { error: e });
      if (!LEVELS[n - 1] || !Number.isInteger(seed) || !Number.isInteger(at) || typeof sig !== 'string' || sig !== sign(n, seed, at) || !Array.isArray(log) || log.length > MAX_LOG) return bad('Битый запрос');
      const age = Date.now() - at; if (age > TICKET_DAYS * 864e5) return bad('Этот бой был слишком давно');
      const r = replay(n, seed, log); if (!r.win) return bad('Сервер пересчитал бой, и победа не сошлась');
      if (age < r.ticks * TICK * 0.85) return bad('Слишком быстро для настоящего боя'); // бой длиной 20 секунд нельзя прислать через секунду
      const w = await store.trekWin(s.id, n, r.hp, `${seed}.${at}`, goal(), isAdmin(s)); if (w.error) return json(res, 409, w);
      cache = null; const wd = await world(); if (w.opened) await opened(); else if (w.counted) tell({ gate: wd.gate, who: s.name, n });
      if (w.fresh && LEVELS[n - 1].boss) say('win', `${s.name} победил на карте: ${LEVELS[n - 1].name}`);
      return json(res, 200, { ...w, ...wd, me: await store.mapMe(s.id) });
    }
    return json(res, 404, { error: 'нет' });
  }
  return { api, recheck: async () => { if (on && await store.gateCheck(goal())) await opened(); else { cache = null; if (on) tell({ gate: (await world()).gate }); } } };
}
