// Пульт создателя: одно «состояние мира» на весь сайт. Черновик меняется на пульте, запуск меняет его у всех открытых страниц сразу.
// Сцену OBS и страницу стримера пульт не трогает: StreamQuest не мешает эфиру.
import { GAMES, OFF } from './games/index.js';
import { rude, hasLink } from './mod.js';
export const PULT_SCHEMA = `
create table if not exists world_log (
  id serial primary key,
  state jsonb not null,
  title text not null default '',
  by_user int references users(id),
  seen int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists ideas (
  id serial primary key,
  text text not null,
  status smallint not null default 0,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
`;
export const SKY = { night: 'Ночь', sunset: 'Закат', dawn: 'Рассвет', storm: 'Гроза', void: 'Пустота' }, FALL = { none: 'Ясно', snow: 'Снег', rain: 'Дождь', embers: 'Искры', confetti: 'Конфетти' };
const IDS = Object.keys(GAMES);
export const DEFAULT = { sky: 'night', fall: 'none', board: { ru: '', en: '', es: '' }, boss: { name: '', power: 1 }, off: [], stranger: 0, gate: 30, ref: 0 };
const pick = (v, list, d) => (list.includes(v) ? v : d);
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

export function cleanWorld(b, old = DEFAULT) {
  const w = b && typeof b === 'object' ? b : {}, bd = w.board && typeof w.board === 'object' ? w.board : {}, bs = w.boss && typeof w.boss === 'object' ? w.boss : {};
  const off = [...new Set(Array.isArray(w.off) ? w.off : [])].filter(x => IDS.includes(x));
  return { sky: pick(w.sky, Object.keys(SKY), 'night'), fall: pick(w.fall, Object.keys(FALL), 'none'), board: { ru: line(bd.ru, 90), en: line(bd.en, 90), es: line(bd.es, 90) },
    boss: { name: line(bs.name, 16), power: pick(bs.power, [0, 1, 2], 1) }, off: off.length < IDS.length ? off : off.slice(1), // хотя бы одна игра остаётся всегда
    stranger: Math.max(0, Math.min(500, Math.round(Number(w.stranger) || 0))), gate: Math.max(1, Math.min(100000, Math.round(Number(w.gate) || 30))), ref: old.ref || 0 };
}
// что поменялось, словами: это подпись запуска в журнале
export function diffWorld(a, b) {
  const out = [];
  if (a.sky !== b.sky) out.push(`небо «${SKY[b.sky]}»`);
  if (a.fall !== b.fall) out.push(b.fall === 'none' ? 'погода ясная' : FALL[b.fall].toLowerCase());
  if (JSON.stringify(a.board) !== JSON.stringify(b.board)) out.push(b.board.ru || b.board.en || b.board.es ? `табло: ${b.board.ru || b.board.en || b.board.es}` : 'табло погашено');
  if (JSON.stringify(a.boss) !== JSON.stringify(b.boss)) out.push(`босс ${b.boss.name || 'Стример'}, ${['лёгкий', 'обычный', 'злой'][b.boss.power]}`);
  for (const g of IDS) if (a.off.includes(g) !== b.off.includes(g)) out.push(`${GAMES[g].name}: ${b.off.includes(g) ? 'закрыта' : 'открыта'}`);
  if (a.stranger !== b.stranger) out.push(b.stranger ? `незнакомец на трибуне, трофеев ${b.stranger}` : 'незнакомец ушёл');
  if ((a.gate || 30) !== b.gate) out.push(`ворота на карте: ${b.gate} побед`);
  return out.join(', ');
}

export function pultStore(db, one, minAgeDays, make, give) {
  const rows = async (s, p) => (await db.q(s, p)).rows;
  return {
    world: async () => (await one('select state from world_log order by id desc limit 1'))?.state || null,
    saveWorld: (user, w, title, seen) => one('insert into world_log (state, title, by_user, seen) values ($1, $2, $3, $4) returning id', [JSON.stringify(w), title.slice(0, 300), user, seen]),
    worldLog: () => rows('select id, state, title, seen, created_at from world_log order by id desc limit 20'),
    launchSeen: (id, n) => db.q('update world_log set seen = $2 where id = $1', [id, n]),
    launches: async () => (await one('select count(*)::int as n from world_log')).n,
    ideas: () => rows('select id, text, status, created_at, done_at from ideas order by status = 2, id desc limit 200'),
    addIdea: text => db.q('insert into ideas (text) values ($1)', [text]),
    setIdea: (id, status) => db.q('update ideas set status = $2::int, done_at = case when $2::int = 2 then now() end where id = $1', [id, status]),
    dropIdea: id => db.q('delete from ideas where id = $1', [id]),
    // трофей незнакомца: один на аккаунт в серии, номера кончаются
    found: (owner, ref, supply, user) => db.tx(async q => {
      if ((await q(`select twitch_created > now() - ($2 || ' days')::interval as y from users where id = $1`, [user, String(minAgeDays)])).rows[0]?.y) return 'young';
      return give(q, await make(q, owner, 'found', ref, 'Заметил незнакомца', 'eye', supply), user, 0);
    }),
    foundCount: async (owner, ref) => (await one("select count(*)::int as n from trophy_own o join trophies t on t.id = o.trophy_id where t.owner = $1 and t.kind = 'found' and t.ref = $2", [owner, ref])).n,
    // дорога: только настоящие чужие люди, свои аккаунты и боты не считаются
    road: admins => one(`with own as (select id from users where login = any($1::text[])), t as (select owner, humans, started_at::date as d from tournaments where humans >= 2)
      select (select count(*)::int from users where not deleted and id not in (select id from own)) as people,
        (select coalesce(max(humans), 0)::int from tournaments) as crowd,
        (select count(distinct owner)::int from t where owner is not null and owner not in (select id from own)) as streamers,
        (select coalesce(max(n), 0)::int from (select count(distinct d) as n from t where owner is not null and owner not in (select id from own) group by owner) x) as back`, [admins]),
  };
}

const ROAD = [['people', 1, 'Чужой человек вошёл через Twitch'], ['crowd', 5, 'Пятеро живых людей в одном турнире'], ['streamers', 1, 'Чужой стример провёл турнир'], ['back', 2, 'Он вернулся в другой день и провёл ещё один'], ['streamers', 3, 'Три стримера'], ['people', 100, 'Сто зрителей с профилем'], ['streamers', 10, 'Десять стримеров']];

export function makePult({ store, on, auth, isAdmin, admins, rooms, wss, json, readBody }) {
  let world = structuredClone(DEFAULT), owner = null, wild = 0, after = () => {}; // owner: от чьего имени выпущены трофеи незнакомца, wild: сколько их осталось
  const feed = [], seen = new Map();
  const say = (k, text) => { feed.unshift({ k, text, at: Date.now() }); feed.length = Math.min(feed.length, 60); };
  const open = () => ({ sky: world.sky, fall: world.fall, board: world.board, boss: world.boss, off: world.off, stranger: world.stranger > 0 && wild > 0 });
  const tell = now => { const s = JSON.stringify({ t: 'world', w: open(), now }); let n = 0; for (const ws of wss().clients) if (ws._conn && !ws._conn.room) { ws._conn.raw(s); if (!isAdmin(ws._conn.user)) n++; } return n; };
  const shut = () => { OFF.clear(); for (const g of world.off) OFF.add(g); };
  const count = async () => { wild = world.stranger && owner ? Math.max(0, world.stranger - await store.foundCount(owner, world.ref)) : 0; };
  if (on) (async () => { const w = await store.world(); if (w) { owner = w.owner ?? null; world = cleanWorld(w, w); shut(); await count(); } })().catch(e => console.error('пульт:', e.message));

  // журнал событий: раз в 3 секунды смотрим, что изменилось в турнирах
  setInterval(() => {
    for (const r of rooms.values()) {
      const was = seen.get(r.code), humans = [...r.players.values()].filter(p => !p.bot), now = { ph: r.phase, n: humans.length };
      if (!was) say('new', `${r.name} открыл лобби, игра: ${GAMES[r.game].name}`);
      else {
        if (now.n > was.n) say('in', `${humans.slice(was.n).map(p => p.nick).join(', ')} в лобби у ${r.name}`);
        if (now.ph !== was.ph) { if (was.ph === 'lobby') say('go', `У ${r.name} начался турнир, живых игроков: ${now.n}`); if (now.ph === 'champ') say('win', `${r.players.get(r.champion)?.nick || 'Кто-то'} прошёл отбор у ${r.name}`); if (now.ph === 'done') say('end', `Турнир у ${r.name} закончен`); }
      }
      seen.set(r.code, now);
    }
    for (const c of seen.keys()) if (!rooms.has(c)) seen.delete(c);
  }, 3000).unref();

  const live = () => {
    let home = 0, wait = 0, mine = 0;
    for (const ws of wss().clients) { const c = ws._conn; if (!c) continue; if (isAdmin(c.user)) { mine++; continue; } if (c.waiting) wait++; else if (!c.room) home++; }
    return { home, wait, mine, rooms: [...rooms.values()].sort((a, b) => b.touched - a.touched).slice(0, 20).map(r => ({ code: r.code, name: r.name, slug: r.brand?.slug || null, game: GAMES[r.game].name, phase: r.phase, watch: r.conns.size,
      players: [...r.players.values()].slice(0, 24).map(p => ({ id: p.id, nick: p.nick, out: !!p.out, bot: !!p.bot, win: p.id === r.champion })), more: Math.max(0, r.players.size - 24) })), feed: feed.slice(0, 25) };
  };
  const full = async () => {
    const [gate, log, ideas, n, road, mod, mail] = await Promise.all([store.gate(), store.worldLog(), store.ideas(), store.launches(), store.road(admins), store.modCount(), store.messageCount()]);
    return { world, wild, gate, log: log.map(l => ({ ...l, state: cleanWorld(l.state, l.state) })), n, ideas, mod, mail, road: ROAD.map(([k, need, text]) => ({ text, need, have: Math.min(need, road[k]), ok: road[k] >= need })), games: IDS.map(id => ({ id, name: GAMES[id].name })), sky: SKY, fall: FALL, live: live() };
  };

  async function api(req, res, url) {
    const s = auth.session(req), p = url.pathname;
    if (req.method === 'POST') { let same = false; try { same = !!req.headers.origin && new URL(req.headers.origin).host === req.headers.host; } catch {} if (!same) return json(res, 403, { error: 'Запрос не с этого сайта' }); }
    // зритель нашёл незнакомца
    if (p === '/api/found') {
      if (req.method !== 'POST') return json(res, 405, { error: 'Нужен POST' });
      if (!s) return json(res, 401, { error: 'Войди через Twitch' });
      if (!world.stranger || !owner || wild <= 0) return json(res, 410, { error: 'Он уже ушёл' });
      const r = await store.found(owner, world.ref, world.stranger, s.id);
      if (r === 'young') return json(res, 403, { error: 'Аккаунту Twitch меньше недели, трофей пока не дадим' });
      if (!r) { await count(); return json(res, 409, { error: 'Вы уже знакомы' }); }
      await count(); say('found', `${r.name} нашёл незнакомца, №${r.trophy.no} из ${r.trophy.supply}`); if (!wild) tell(false);
      return json(res, 200, { trophy: r.trophy });
    }
    if (!isAdmin(s)) return json(res, 404, { error: 'нет' });
    if (req.method === 'GET') return json(res, 200, p === '/api/pult/live' ? { ...live(), wild } : await full());
    if (req.method !== 'POST') return json(res, 405, { error: 'Нужен POST' });
    let b; try { b = JSON.parse((await readBody(req, 8192)).toString() || '{}'); } catch { return json(res, 400, { error: 'Битый запрос' }); }
    if (b.do === 'launch') {
      const w = cleanWorld(b.world, world), txt = [w.board.ru, w.board.en, w.board.es, w.boss.name];
      if (txt.some(t => t && (rude(t) || hasLink(t)))) return json(res, 400, { error: 'На табло и в имени босса нельзя мат, ссылки и телефоны' });
      const title = diffWorld(world, w); if (!title) return json(res, 400, { error: 'Ничего не изменилось' });
      if (w.stranger && w.stranger !== world.stranger) w.ref = (world.ref || 0) + 1; // новый выход незнакомца: новая серия трофеев
      const own = w.stranger ? (w.ref !== world.ref ? s.id : owner) : owner;
      await store.saveWorld(s.id, { ...w, owner: own }, title, 0).then(async r => { world = w; owner = own; shut(); await count(); const n = tell(true); say('launch', title); if (n) await store.launchSeen(r.id, n); b.n = n; });
      await after();
      return json(res, 200, { seen: b.n, ...(await full()) });
    }
    if (b.do === 'idea') { const t = line(b.text, 300); if (t) await store.addIdea(t); }
    else if (b.do === 'move') await store.setIdea(Number(b.id) || 0, pick(b.status, [0, 1, 2], 0));
    else if (b.do === 'drop') await store.dropIdea(Number(b.id) || 0);
    else return json(res, 400, { error: 'Битый запрос' });
    return json(res, 200, await full());
  }
  return { api, say, gate: () => world.gate, onLaunch: f => { after = f; }, script: () => `window.WORLD=${JSON.stringify(open()).replace(/</g, '\\u003c')};document.documentElement.dataset.sky=WORLD.sky;` };
}
