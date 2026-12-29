// Обменный пункт: предмет на предмет, без баллов и денег. Выставленное сразу уходит из сумки и лежит под прилавком,
// поэтому пообещать одно и то же двоим нельзя. Меняла торгует сам, чтобы обмен работал и без других игроков.
import { ITEMS } from './map.js';
export const SWAP_SCHEMA = `
alter table items add column if not exists caught int;
create table if not exists swaps (
  id serial primary key,
  user_id int not null references users(id),
  give text not null, give_n smallint not null,
  want text not null, want_n smallint not null,
  state text not null default 'open',
  taker int references users(id),
  seen boolean not null default false,
  at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists swaps_open on swaps (state, id);
create index if not exists swaps_user on swaps (user_id, state);
create index if not exists swaps_taker on swaps (taker, done_at);
create table if not exists swap_dealer (user_id int not null references users(id), day date not null, slot smallint not null, primary key (user_id, day, slot));
`;
export const SWAP = { open: 5, perDay: 10, pair: 3, days: 7, max: 9, boss: 4 };
// меняется только то, что водится в озере: ключи, камешек, трофеи и достижения можно лишь заслужить
export const GOODS = ITEMS.filter(i => i.w), good = k => GOODS.find(i => i.key === k);
const today = "(now() at time zone 'UTC')::date";
export const dayNo = (t = Date.now()) => Math.floor(t / 864e5);

// три предложения менялы на день: одинаковые для всех, завтра будут другие
export function dealerDeals(day) {
  let a = (day * 2654435761) >>> 0; const rnd = n => { a = (Math.imul(a ^ (a >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return (a >>> 8) % n; };
  const T = t => GOODS.filter(i => i.tier === t && !i.secret).map(i => i.key), one = l => l[rnd(l.length)], low = T(1), mid = T(2), x = one(low);
  return [{ give: x, giveN: 2, get: one(low.filter(k => k !== x)), getN: 1 }, { give: one(low), giveN: 4, get: one(mid), getN: 1 }, { give: one(mid), giveN: 3, get: one(T(3)), getN: 1 }];
}

export function swapStore(db, one, minAgeDays) {
  const rows = async (s, p) => (await db.q(s, p)).rows;
  const put = (q, user, key, n) => q('insert into items (user_id, key, n, caught) values ($1, $2, $3, 0) on conflict (user_id, key) do update set caught = coalesce(items.caught, items.n), n = items.n + $3', [user, key, n]);
  const pull = async (q, user, key, n) => !!(await q('update items set caught = coalesce(caught, n), n = n - $3 where user_id = $1 and key = $2 and n >= $3 returning 1 as x', [user, key, n])).rows[0];
  // блокируем людей всегда в одном порядке, чтобы два встречных обмена не ждали друг друга
  const lock = async (q, ids) => (await q(`select id, twitch_created > now() - ($2 || ' days')::interval as young, exists (select 1 from trek where user_id = users.id and level >= $3) as boss from users where id = any($1::int[]) and not deleted order by id for update`, [ids, String(minAgeDays), SWAP.boss])).rows;
  const why = u => (!u ? 'gone' : u.young ? 'young' : !u.boss ? 'boss' : '');
  const TXT = { gone: 'Войди ещё раз', young: 'Аккаунту Twitch должно быть больше недели', boss: 'Обмен с людьми откроется, когда победишь Боцмана на карте' };
  const knows = async (q, user, key) => !good(key).secret || !!(await q('select 1 as x from items where user_id = $1 and key = $2', [user, key])).rows[0];
  const left = async (q, user) => SWAP.perDay - (await q(`select count(*)::int as n from swaps where taker = $1 and state = 'done' and (done_at at time zone 'UTC')::date = ${today}`, [user])).rows[0].n;
  return {
    swapPost: (user, f) => db.tx(async q => {
      const w = why((await lock(q, [user]))[0]); if (w) return { error: TXT[w] };
      if (!(await knows(q, user, f.want))) return { error: 'Такой находки ты ещё не видел' };
      if ((await q("select count(*)::int as n from swaps where user_id = $1 and state = 'open'", [user])).rows[0].n >= SWAP.open) return { error: `На прилавке уже ${SWAP.open} твоих предложений. Сними одно` };
      if (!(await pull(q, user, f.give, f.giveN))) return { error: 'У тебя столько нет' };
      return { id: (await q('insert into swaps (user_id, give, give_n, want, want_n) values ($1, $2, $3, $4, $5) returning id', [user, f.give, f.giveN, f.want, f.wantN])).rows[0].id };
    }),
    swapTake: (user, id) => db.tx(async q => {
      const s = (await q("select * from swaps where id = $1 and state = 'open' for update", [id])).rows[0]; if (!s) return { error: 'Этот обмен уже забрали или сняли' };
      if (s.user_id === user) return { error: 'Это твоё предложение' };
      const l = await lock(q, [user, s.user_id]), w = why(l.find(u => u.id === user)); if (w) return { error: TXT[w] };
      if (!l.some(u => u.id === s.user_id)) return { error: 'Этот обмен уже забрали или сняли' };
      if (await left(q, user) <= 0) return { error: `Не больше ${SWAP.perDay} обменов в сутки. Приходи завтра` };
      const pair = (await q(`select count(*)::int as n from swaps where state = 'done' and (done_at at time zone 'UTC')::date = ${today} and ((user_id = $1 and taker = $2) or (user_id = $2 and taker = $1))`, [user, s.user_id])).rows[0].n;
      if (pair >= SWAP.pair) return { error: 'С этим игроком на сегодня хватит. Поменяйся с кем-нибудь ещё' };
      if (!(await pull(q, user, s.want, s.want_n))) return { error: 'У тебя столько нет' };
      await put(q, s.user_id, s.want, s.want_n); await put(q, user, s.give, s.give_n);
      await q("update swaps set state = 'done', taker = $2, done_at = now() where id = $1", [id, user]);
      return { got: s.give, n: s.give_n, to: s.user_id };
    }),
    swapCancel: (user, id) => db.tx(async q => {
      const s = (await q("update swaps set state = 'off', done_at = now() where id = $1 and user_id = $2 and state = 'open' returning give, give_n", [id, user])).rows[0];
      if (!s) return { error: 'Этот обмен уже забрали или сняли' }; await put(q, user, s.give, s.give_n); return { ok: true };
    }),
    // неделю никто не взял: вещь возвращается хозяину
    swapSweep: () => db.tx(async q => { const l = (await q(`update swaps set state = 'late', done_at = now() where state = 'open' and at < now() - interval '${SWAP.days} days' returning user_id, give, give_n`)).rows; for (const s of l.sort((a, b) => a.user_id - b.user_id)) await put(q, s.user_id, s.give, s.give_n); return l.length; }),
    swapDealer: (user, slot, day) => db.tx(async q => {
      const d = dealerDeals(day)[slot]; if (!d || !(await lock(q, [user]))[0]) return { error: TXT.gone };
      const dt = new Date(day * 864e5).toISOString().slice(0, 10); if ((await q('select 1 as x from swap_dealer where user_id = $1 and day = $2::date and slot = $3', [user, dt, slot])).rows[0]) return { error: 'Сегодня вы уже поменялись. Завтра он принесёт другое' };
      if (!(await pull(q, user, d.give, d.giveN))) return { error: 'У тебя столько нет' };
      await q('insert into swap_dealer (user_id, day, slot) values ($1, $2::date, $3)', [user, dt, slot]);
      await put(q, user, d.get, d.getN); return { got: d.get, n: d.getN };
    }),
    swapList: async () => ({
      open: await rows("select s.id, s.user_id, u.name, u.login, s.give, s.give_n, s.want, s.want_n, s.at from swaps s join users u on u.id = s.user_id where s.state = 'open' and not u.deleted order by s.id desc limit 120"),
      done: await rows("select s.id, u.name, u.login, t.name as t_name, t.login as t_login, s.give, s.give_n, s.want, s.want_n, s.done_at as at from swaps s join users u on u.id = s.user_id join users t on t.id = s.taker where s.state = 'done' order by s.done_at desc limit 8"),
    }),
    swapMe: async (user, day) => {
      const u = await one(`select twitch_created > now() - ($2 || ' days')::interval as young, exists (select 1 from trek where user_id = $1 and level >= $3) as boss from users where id = $1`, [user, String(minAgeDays), SWAP.boss]);
      const fresh = await rows("update swaps set seen = true where user_id = $1 and state in ('done', 'late') and not seen returning state, give, give_n, want, want_n, (select name from users where id = taker) as name", [user]);
      return { why: why(u), items: Object.fromEntries((await rows('select key, n from items where user_id = $1', [user])).map(r => [r.key, r.n])), left: Math.max(0, await left(db.q, user)), dealt: (await rows('select slot from swap_dealer where user_id = $1 and day = $2::date', [user, new Date(day * 864e5).toISOString().slice(0, 10)])).map(r => r.slot), fresh };
    },
  };
}

export function swapApi({ store, on, auth, json, readBody, ipOf }) {
  const hits = new Map(); setInterval(() => hits.clear(), 60000).unref();
  let cache = null, swept = 0;
  const list = async () => { if (Date.now() - swept > 600000) { swept = Date.now(); await store.swapSweep(); } if (!cache || Date.now() - cache.at > 3000) cache = { at: Date.now(), v: await store.swapList() }; return cache.v; };
  return async function api(req, res, url) {
    const p = url.pathname, s = on ? auth.session(req) : null, day = dayNo();
    if (req.method === 'GET') {
      if (p !== '/api/swap') return json(res, 404, { error: 'нет' });
      const me = s ? await store.swapMe(s.id, day) : null, L = on ? await list() : { open: [], done: [] };
      // секретную находку называем только тем, кто её уже держал
      const seen = k => !good(k).secret || (me && k in me.items), hide = k => (seen(k) ? k : 'secret');
      const deals = r => ({ id: r.id, name: r.name, login: r.login, give: hide(r.give), giveN: r.give_n, want: hide(r.want), wantN: r.want_n, at: r.at });
      return json(res, 200, { acc: auth.on, rules: SWAP, goods: GOODS.filter(g => seen(g.key)).map(({ w, secret, ...g }) => g), dealer: dealerDeals(day), next: (day + 1) * 864e5 - Date.now(),
        open: L.open.map(r => ({ ...deals(r), mine: r.user_id === s?.id })), done: L.done.map(r => ({ ...deals(r), tName: r.t_name, tLogin: r.t_login })),
        me: me && { name: s.name, login: s.login, why: me.why, left: me.left, dealt: me.dealt, items: Object.fromEntries(Object.entries(me.items).filter(([k]) => good(k))), fresh: me.fresh.map(f => ({ late: f.state === 'late', name: f.name, give: f.give, giveN: f.give_n, want: f.want, wantN: f.want_n })) } });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Нужен POST' });
    let same = false; try { same = !!req.headers.origin && new URL(req.headers.origin).host === req.headers.host; } catch {}
    if (!same) return json(res, 403, { error: 'Запрос не с этого сайта' });
    if (!s) return json(res, 401, { error: 'Войди через Twitch' });
    const ip = ipOf(req), h = (hits.get(ip) || 0) + 1; hits.set(ip, h); if (h > 40) return json(res, 429, { error: 'Слишком часто. Подожди минуту' });
    let b; try { b = JSON.parse((await readBody(req, 2048)).toString()); } catch { return json(res, 400, { error: 'Битый запрос' }); }
    const int = (v, a, z) => Number.isInteger(v) && v >= a && v <= z, bad = () => json(res, 400, { error: 'Битый запрос' }); let r;
    if (p === '/api/swap/post') { if (!b || !good(b.give) || !good(b.want) || b.give === b.want || !int(b.giveN, 1, SWAP.max) || !int(b.wantN, 1, SWAP.max)) return bad(); r = await store.swapPost(s.id, b); }
    else if (p === '/api/swap/take') { if (!int(b?.id, 1, 2 ** 31 - 1)) return bad(); r = await store.swapTake(s.id, b.id); }
    else if (p === '/api/swap/cancel') { if (!int(b?.id, 1, 2 ** 31 - 1)) return bad(); r = await store.swapCancel(s.id, b.id); }
    else if (p === '/api/swap/dealer') { if (!int(b?.slot, 0, 2)) return bad(); if (b.day !== undefined && b.day !== day) return json(res, 409, { error: 'Меняла уже принёс новое. Обнови страницу' }); r = await store.swapDealer(s.id, b.slot, day); }
    else return json(res, 404, { error: 'нет' });
    cache = null; const { to, ...out } = r; return json(res, r.error ? 409 : 200, out);
  };
}
