// StreamQuest: один процесс отдаёт страницы и держит турниры в памяти.
import { buildDocs } from './docs.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Room, setStore, setNews } from './room.js';
import { ICONS } from './quest.js';
import { clanApi } from './clans.js';
import { openStore } from './store.js';
import { makePult } from './pult.js';
import { makeMap } from './map.js';
import { swapApi } from './swap.js';
import { makeAuth } from './auth.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const MAX_ROOMS = 300;
const ROOM_TTL_MS = 6 * 3600 * 1000;
const rooms = new Map();
const chanRooms = new Map();   // канал стримера (логин Twitch) → код его турнира
const chanWait = new Map();    // зрители на странице канала, пока турнира нет: логин → соединения
const SLUG = /^[a-z0-9_]{1,25}$/;
// лимиты по адресу: один человек не займёт весь сервер турнирами или соединениями
const ipOf = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';
const perIp = new Map(); // адрес → { ws: открытых соединений, made: [время создания турниров] }
const ipRec = ip => { let r = perIp.get(ip); if (!r) { r = { ws: 0, made: [] }; perIp.set(ip, r); } return r; };
const MAX_WS_PER_IP = Number(process.env.SQ_MAX_WS_IP) || 40, MAX_CREATE_PER_IP = 12;

// профили и баллы: Postgres по DATABASE_URL, иначе временная база в памяти.
// База поднимается фоном: порт открываем сразу, иначе слабый сервер Render не дождётся запуска.
// Без базы и без входа через Twitch база не нужна вовсе: баллы получают только вошедшие
const env = process.env;
const needStore = !!env.DATABASE_URL || !!(env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET) || env.SQ_DEV_LOGIN === '1';
const storeReady = !needStore ? Promise.resolve(null) : openStore(env.DATABASE_URL)
  .catch(e => { console.error('База недоступна, работаю с временной базой в памяти:', e.message); return openStore(null); })
  .then(s => { console.log(s.kind === 'memory' ? 'База: временная в памяти, профили и баллы живут до перезапуска' : 'База: Postgres подключён'); return s; })
  .catch(e => { console.error('База не поднялась:', e.message); return null; });
// любой вызов store.* ждёт, пока база поднимется
const store = new Proxy({}, { get: (_, k) => async (...a) => { const s = await storeReady; if (!s) throw new Error('база не настроена'); return s[k](...a); } });
const auth = makeAuth(store);
const SUPPORT = /^https:\/\/[^\s"'<>]+$/.test(env.SUPPORT_URL || '') ? env.SUPPORT_URL : null; // куда писать за помощью

const jsonOut = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(o)); };
const json = jsonOut;

// ---------- метрики сервера: /api/metrics?key=METRICS_KEY ----------
const loop = monitorEventLoopDelay({ resolution: 20 }); loop.enable();
const stat = { msgIn: 0, msgOut: 0, bytesOut: 0, started: Date.now(), tickMax: 0, tickSum: 0, ticks: 0 };
function metrics() {
  let players = 0, matches = 0;
  for (const r of rooms.values()) { players += r.players.size; matches += r.matches?.size || 0; }
  const m = process.memoryUsage(), up = (Date.now() - stat.started) / 1000;
  const out = { up: Math.round(up), conns: wss.clients.size, rooms: rooms.size, players, matches,
    loopP99ms: +(loop.percentile(99) / 1e6).toFixed(1), loopMaxMs: +(loop.max / 1e6).toFixed(1),
    tickAvgMs: stat.ticks ? +(stat.tickSum / stat.ticks).toFixed(2) : 0, tickMaxMs: +stat.tickMax.toFixed(1),
    msgInPerS: +(stat.msgIn / up).toFixed(1), msgOutPerS: +(stat.msgOut / up).toFixed(1), mbOut: +(stat.bytesOut / 1048576).toFixed(1),
    rssMb: Math.round(m.rss / 1048576), heapMb: Math.round(m.heapUsed / 1048576), ipTracked: perIp.size, chanWaiting: chanWait.size };
  return out;
}

// кубок, сезон и лимитированные трофеи канала. Общая часть одна на всех зрителей, держим её 10 секунд
const chanCache = new Map();
async function chanInfo(slug, uid) {
  let c = chanCache.get(slug);
  if (!c || Date.now() - c.at > 10000) {
    const season = await store.season(uid, 7);
    c = { at: Date.now(), v: { season: season && { n: season.n, endsAt: season.endsAt }, top: season ? season.top : await store.channelTop(uid, 7), cup: await store.cup(uid), hall: await store.hall(uid) } };
    if (chanCache.size > 500) chanCache.clear();
    chanCache.set(slug, c);
  }
  return c.v;
}
// все, кто сейчас на странице канала: и в турнире, и в ожидании, и сцена OBS
const chanConns = slug => [...(liveRoom(slug)?.conns || []), ...(chanWait.get(slug) || [])];
// пропуска и трофеи: самому зрителю карточка, остальным короткая новость. Много событий разом сжимаем в одну строку
function spread(slug, list) {
  if (!slug || !list.length) return;
  chanCache.delete(slug);
  const r = liveRoom(slug);
  for (const x of list) if (x.via && r?.cup && r.cup.id === x.cup) r.passes.set(x.user, x.no);
  const loud = [...list].sort((a, b) => (b.trophy?.tier || 3) - (a.trophy?.tier || 3));
  const pubEv = x => ({ name: x.name, ...(x.trophy ? { trophy: x.trophy } : { no: x.no, slots: x.slots, title: x.title, via: x.via }) });
  const all = JSON.stringify({ t: 'news', list: loud.slice(0, 3).map(pubEv), more: Math.max(0, loud.length - 3) });
  for (const c of chanConns(slug)) {
    const mine = c.user ? list.filter(x => x.user === c.user.id) : [];
    if (mine.length) c.send({ t: 'mine', list: mine.map(pubEv) }); else c.raw(all);
  }
}
setNews(spread);

// рейтинг и публичные профили. Рейтинг кэшируем на минуту, чтобы не дёргать базу на каждый заход
const topCache = new Map();
async function api(req, res, url) {
  if (!needStore) return url.pathname === '/api/top' ? json(res, 200, { p: 'month', acc: false, rows: [], me: null }) : json(res, 404, { error: 'профили выключены' });
  if (url.pathname === '/api/top') {
    const p = ['month', 'half', 'year'].includes(url.searchParams.get('p')) ? url.searchParams.get('p') : 'month';
    let c = topCache.get(p);
    if (!c || Date.now() - c.at > 60000) { c = { at: Date.now(), rows: await store.leaders(p, 100) }; topCache.set(p, c); }
    const s = auth.session(req);
    return json(res, 200, { p, acc: auth.on, rows: c.rows, me: s ? { login: s.login, name: s.name, ...(await store.rank(s.id, p)) } : null });
  }
  if (url.pathname.startsWith('/api/chan/')) {
    const slug = url.pathname.slice(10).toLowerCase();
    const brand = SLUG.test(slug) ? await store.channelBySlug(slug) : null;
    if (!brand) return json(res, 404, { error: 'нет такого канала' });
    const r = liveRoom(slug), s = auth.session(req), pub = await chanInfo(slug, brand.uid);
    return json(res, 200, { brand, room: r ? r.code : null, acc: auth.on, ...pub, me: s ? { login: s.login, cup: pub.cup ? await store.cupMe(pub.cup.id, s.id) : null } : null });
  }
  const login = url.pathname.slice(7).toLowerCase();
  const prof = SLUG.test(login) ? await store.publicProfile(login) : null;
  return prof ? json(res, 200, prof) : json(res, 404, { error: 'нет такого зрителя' });
}
setStore(needStore ? store : null, auth.on);
console.log(auth.on ? 'Вход через Twitch включён' : 'Вход через Twitch выключен: нет TWITCH_CLIENT_ID и TWITCH_CLIENT_SECRET');

// ---------- студия стримера: оформление канала ----------
const IMG_MAX = 3 * 1024 * 1024;
const KINDS = new Set(['banner', 'bg', 'logo', 'item']);
const uploads = new Map(); // сколько картинок залил стример за 10 минут
function sniff(b) {
  if (b.length > 8 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
// тело запроса с лимитом. Лишнее дочитываем и выбрасываем, чтобы браузер получил понятный ответ 413, а не обрыв
function readBody(req, max) {
  return new Promise((ok, no) => {
    if (Number(req.headers['content-length']) > max * 4) { req.destroy(); return no(new Error('big')); }
    const parts = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > max * 4) req.destroy(); else if (n <= max) parts.push(d); });
    req.on('end', () => (n > max ? no(new Error('big')) : ok(Buffer.concat(parts))));
    req.on('error', no);
    req.on('close', () => { if (n > max) no(new Error('big')); });
  });
}
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const liveRoom = slug => { const r = rooms.get(chanRooms.get(slug)); return r || null; };
const owned = s => { const r = liveRoom(s.login); return r && r.owner === s.id ? r : null; };
// объявили, поправили или отменили большой турнир: открытые страницы канала перечитают его
function cupChanged(slug) { chanCache.delete(slug); for (const c of chanConns(slug)) c.send({ t: 'cup' }); }
// новое оформление сразу видно в идущем турнире
async function rebrand(s) {
  const r = owned(s);
  if (r) { r.brand = await store.channel(s.id); r.name = clean(r.brand.name, 16) || r.name; r.changed(); }
}

async function studio(req, res, url) {
  // ответ до чтения тела: тело всё равно дочитываем, иначе браузер получит обрыв соединения
  const json = (r, code, o) => {
    if (req.method === 'GET' || req.readableEnded) return send(code, o);
    if (Number(req.headers['content-length']) > IMG_MAX * 4) { send(code, o); return void req.destroy(); }
    req.resume(); req.once('end', () => send(code, o));
  };
  const send = (code, o) => jsonOut(res, code, o);
  const s = auth.session(req);
  if (!needStore) return json(res, 503, { error: 'Студия не работает без базы' });
  if (!s) return json(res, 401, { error: 'Войди через Twitch' });
  if (req.method === 'GET') {
    const r = owned(s);
    return json(res, 200, { user: s, brand: await store.channel(s.id), room: r ? { code: r.code, key: r.key, phase: r.phase, game: r.game } : null, support: SUPPORT,
      tix: { linked: !!(await store.token(s.id)), on: auth.twitch },
      cup: await store.cup(s.id),
      items: await store.items(s.id, true), orders: await store.orders(s.id), done: (await store.orders(s.id, false)).filter(o => o.status !== 'new').slice(0, 20) });
  }
  // запись только со своих страниц: чужой сайт не может менять оформление от имени стримера
  const o = req.headers.origin;
  let same = false; try { same = !!o && new URL(o).host === req.headers.host; } catch {}
  if (!same) return json(res, 403, { error: 'Запрос не с этого сайта' });
  if (url.pathname === '/api/studio/img') {
    const kind = url.searchParams.get('kind');
    if (!KINDS.has(kind)) return json(res, 400, { error: 'Не тот вид картинки' });
    const u = uploads.get(s.id) || { n: 0, at: Date.now() };
    if (Date.now() - u.at > 600e3) { u.n = 0; u.at = Date.now(); }
    if (++u.n > 40) return json(res, 429, { error: 'Слишком много загрузок, подожди 10 минут' });
    uploads.set(s.id, u);
    let b;
    try { b = await readBody(req, IMG_MAX); } catch { return json(res, 413, { error: 'Картинка больше 3 МБ' }); }
    const mime = sniff(b);
    if (!mime) return json(res, 415, { error: 'Нужна картинка PNG, JPEG или WebP' });
    const id = await store.saveImage(s.id, kind, mime, b);
    if (kind === 'item') return json(res, 200, { id, url: `/img/${id}` });
    await rebrand(s);
    return json(res, 200, { id, brand: await store.channel(s.id) });
  }
  let body;
  try { body = JSON.parse((await readBody(req, 8192)).toString() || '{}'); } catch { return json(res, 400, { error: 'Битый запрос' }); }
  if (!body || typeof body !== 'object') return json(res, 400, { error: 'Битый запрос' });
  if (url.pathname === '/api/studio/drop') {
    await store.dropImage(s.id, Number(body.id));
    await rebrand(s);
    return json(res, 200, { brand: await store.channel(s.id) });
  }
  const n = (v, lo, hi, d) => (v !== null && v !== '' && Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);
  if (url.pathname === '/api/studio/item') {
    const title = clean(body.title, 40);
    if (!title) return json(res, 400, { error: 'Напиши название' });
    const price = Math.round(Number(body.price));
    if (!(price >= 1 && price <= 100000)) return json(res, 400, { error: 'Цена от 1 до 100 000 баллов' });
    const id = await store.saveItem(s.id, { id: n(body.id, 1, 1e9, null), title, descr: clean(body.descr, 140), price, stock: n(body.stock, 0, 100000, null), ask: clean(body.ask, 60) || null, imageId: n(body.imageId, 1, 1e9, null), active: body.active !== false });
    if (!id) return json(res, 400, { error: body.id ? 'Товар не найден' : 'В лавке уже 24 товара' });
    return json(res, 200, { id, items: await store.items(s.id, true) });
  }
  if (url.pathname === '/api/studio/cup') {
    const title = clean(body.title, 40), at = new Date(body.startsAt), ahead = at - Date.now(), days = ahead / 864e5;
    if (!title) return json(res, 400, { error: 'Напиши название турнира' });
    if (!(ahead > 0 && days <= 120)) return json(res, 400, { error: 'Дата должна быть в будущем, не дальше 120 дней' });
    const f = { title, prize: clean(body.prize, 140), startsAt: at.toISOString() };
    const old = n(body.id, 1, 1e9, null);
    if (old) { if (!(await store.saveCup(s.id, { id: old, ...f }))) return json(res, 409, { error: 'Этот турнир уже закончен или отменён' }); }
    else {
      const minutes = body.hours ? Math.round(Number(body.hours) * 60) : null, points = body.points ? Math.round(Number(body.points)) : null, win = body.win === true;
      if (minutes == null && points == null && !win) return json(res, 400, { error: 'Выбери хотя бы один способ получить пропуск' });
      if (minutes != null && !(minutes >= 1 && minutes <= 30000)) return json(res, 400, { error: 'Часов на стриме: от 1 до 500' });
      if (minutes != null && minutes > days * 1440) return json(res, 400, { error: 'До даты турнира столько часов не наберётся, даже если эфир идёт круглые сутки' });
      if (minutes != null && !(await store.token(s.id))) return json(res, 400, { error: 'Чтобы считать часы, сначала подключи доступ к чату' });
      if (points != null && !(points >= 10 && points <= 300 * Math.max(1, Math.floor(days)))) return json(res, 400, { error: 'Столько баллов до даты не набрать: в сутки зритель получает не больше 300' });
      const id = await store.saveCup(s.id, { ...f, icon: ICONS.includes(body.icon) ? body.icon : 'cup', slots: [8, 16, 32, 64].includes(Number(body.slots)) ? Number(body.slots) : 32, minutes, points, win });
      if (!id) return json(res, 409, { error: 'Большой турнир у тебя уже есть. Проведи его или отмени' });
    }
    cupChanged(s.login);
    return json(res, 200, { cup: await store.cup(s.id) });
  }
  if (url.pathname === '/api/studio/cup/cancel') {
    const r = owned(s);
    if (r?.cup && r.phase !== 'lobby' && !r.cup.done) return json(res, 409, { error: 'Этот турнир уже идёт' });
    const ok = await store.cancelCup(s.id, n(body.id, 1, 1e9, 0));
    if (ok && r?.cup) r.unCup();
    cupChanged(s.login);
    return json(res, ok ? 200 : 409, { cup: await store.cup(s.id), error: ok ? undefined : 'Уже закрыт' });
  }
  if (url.pathname === '/api/studio/tickets') {
    const linked = !!(await store.token(s.id));
    const mode = body.mode === 'points' && linked ? 'points' : 'off';
    const min = [15, 30, 45, 60].includes(Number(body.min)) ? Number(body.min) : 30;
    if (body.unlink) await store.dropToken(s.id);
    await store.setTickets(s.id, body.unlink ? 'off' : mode, min);
    await rebrand(s);
    return json(res, 200, { brand: await store.channel(s.id), tix: { linked: !body.unlink && linked, on: auth.twitch } });
  }
  if (url.pathname === '/api/studio/item/del') {
    await store.dropItem(s.id, n(body.id, 1, 1e9, 0));
    return json(res, 200, { items: await store.items(s.id, true) });
  }
  if (url.pathname === '/api/studio/order') {
    const ok = await store.resolve(s.id, n(body.id, 1, 1e9, 0), body.action === 'refund' ? 'refund' : 'done');
    return json(res, ok ? 200 : 409, { ok, orders: await store.orders(s.id), error: ok ? undefined : 'Заявка уже закрыта' });
  }
  if (url.pathname === '/api/studio') {
    await store.saveChannel(s.id, {
      title: clean(body.title, 60), sub: clean(body.sub, 140),
      accent: /^#[0-9a-f]{6}$/i.test(body.accent) ? body.accent.toLowerCase() : '',
      bannerPos: n(body.bannerPos, 0, 100, 50), bgDim: n(body.bgDim, 30, 95, 70), lang: ['ru', 'en', 'es'].includes(body.lang) ? body.lang : null,
    });
    await rebrand(s);
    return json(res, 200, { brand: await store.channel(s.id) });
  }
  return json(res, 404, { error: 'Нет такого адреса' });
}

// ---------- надеть трофей ----------
async function wear(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Нужен POST' });
  let same = false; try { same = !!req.headers.origin && new URL(req.headers.origin).host === req.headers.host; } catch {}
  if (!same) return json(res, 403, { error: 'Запрос не с этого сайта' });
  const s = auth.session(req);
  if (!needStore || !s) return json(res, 401, { error: 'Войди через Twitch' });
  let body;
  try { body = JSON.parse((await readBody(req, 1024)).toString() || '{}'); } catch { return json(res, 400, { error: 'Битый запрос' }); }
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id < 0 || id > 2e9) return json(res, 400, { error: 'Битый запрос' });
  if (!(await store.wear(s.id, id))) return json(res, 404, { error: 'Такого трофея у тебя нет' });
  for (const r of rooms.values()) if ([...r.players.values()].some(p => p.uid === s.id)) r.loadBadge(s.id);
  return json(res, 200, { worn: id });
}

// ---------- кланы и оформление зрителя ----------
// модераторы: логины Twitch через запятую в ADMINS
const ADMINS = new Set(String(env.ADMINS || 'vladosrichardos').toLowerCase().split(',').map(x => x.trim()).filter(Boolean));
const isAdmin = s => !!s && ADMINS.has(s.login);
auth.extra(async s => ({ notices: await store.notices(s.id), ...(isAdmin(s) ? { mod: await store.modCount() + await store.messageCount() } : {}) }));
const pult = makePult({ store, on: needStore, auth, isAdmin, admins: [...ADMINS], rooms, wss: () => wss, json: jsonOut, readBody });
const map = makeMap({ store, on: needStore, auth, isAdmin, wss: () => wss, json: jsonOut, readBody, ipOf, goal: () => pult.gate(), say: pult.say });
pult.onLaunch(() => map.recheck());
const swap = swapApi({ store, on: needStore, auth, json: jsonOut, readBody, ipOf });
// страницы пульта лежат отдельно от public: чужой человек получает обычную страницу «не найдено»
const PULT = Object.fromEntries(['pult.html', 'pult-ui.js', 'pult.webmanifest'].map(f => ['/' + f.replace('.html', ''), [fs.readFileSync(path.join(DIR, 'admin', f)), f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/manifest+json']]));
const clanRoutes = clanApi({ store, auth, admin: isAdmin, ipOf, gone: id => { auth.ban(id); for (const ws of wss.clients) if (ws._conn?.user?.id === id) ws.close(); for (const r of rooms.values()) { if (r.owner === id) rooms.delete(r.code); for (const p of r.players.values()) if (p.uid === id) { p.uid = null; p.avatar = null; } } }, json: jsonOut, readBody, clean, refresh: ids => { for (const r of rooms.values()) for (const p of r.players.values()) if (ids.includes(p.uid)) r.loadBadge(p.uid); } });

// ---------- лавка для зрителя ----------
const buying = new Set(); // защита от двойного клика: одна покупка за раз на зрителя
async function shop(req, res, url) {
  const m = url.pathname.match(/^\/api\/shop\/([a-z0-9_]{1,25})(\/buy)?$/);
  if (!needStore || !m) return json(res, 404, { error: 'Нет такой лавки' });
  const brand = await store.channelBySlug(m[1]);
  if (!brand) return json(res, 404, { error: 'Нет такой лавки' });
  const s = auth.session(req);
  if (!m[2]) {
    if (req.method !== 'GET') return json(res, 405, { error: 'Только чтение' });
    return json(res, 200, { owner: brand.slug, items: await store.items(brand.uid), acc: auth.on,
      tix: brand.tickets !== 'off' ? { mode: brand.tickets, min: brand.ticketMin } : null,
      me: s ? { login: s.login, here: await store.spendable(s.id, brand.uid), orders: await store.myOrders(s.id, brand.uid), tix: await store.ticketInfo(s.id, brand.uid) } : null });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Нужен POST' });
  const o = req.headers.origin;
  let same = false; try { same = !!o && new URL(o).host === req.headers.host; } catch {}
  if (!same) return json(res, 403, { error: 'Запрос не с этого сайта' });
  if (!s) return json(res, 401, { error: 'Войди через Twitch' });
  let body;
  try { body = JSON.parse((await readBody(req, 4096)).toString() || '{}'); } catch { return json(res, 400, { error: 'Битый запрос' }); }
  if (buying.has(s.id)) return json(res, 429, { error: 'Покупка уже идёт' });
  buying.add(s.id);
  try {
    const r = await store.buy(s.id, brand.uid, brand.slug, Number(body.item) || 0, clean(body.note, 80));
    if (r.error) return json(res, 400, r);
    // стример видит заявку сразу, если у него открыта панель
    const room = liveRoom(brand.slug);
    if (room && room.owner === brand.uid) for (const c of room.conns) if (c.role === 'host') c.send({ t: 'order' });
    return json(res, 200, { ok: true, here: r.left, items: await store.items(brand.uid), orders: await store.myOrders(s.id, brand.uid) });
  } finally { buying.delete(s.id); }
}

// ---------- страницы ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
// файлы читаем один раз: держим и сжатую копию, и метку версии, чтобы браузер не качал заново то, что у него уже есть
const files = new Map();
const addFile = (f, src, body = Buffer.from(src)) => files.set(f, { body, gz: /\.(js|css|html|svg|txt)$/.test(f) ? zlib.gzipSync(body, { level: 9 }) : null, tag: '"' + crypto.createHash('sha1').update(body).digest('base64url').slice(0, 16) + '"' });
for (const f of fs.readdirSync(path.join(DIR, 'public'))) {
  const full = path.join(DIR, 'public', f);
  if (fs.statSync(full).isFile()) addFile(f, fs.readFileSync(full));
}
// бой на главной: те же правила, что в турнире, но считает их браузер посетителя
addFile('fight-demo.js', fs.readFileSync(path.join(DIR, 'games', 'fight.js'), 'utf8').replace(/^import \{ randomInt \}.*$/m, 'const randomInt = (a, b) => (b == null ? Math.floor(Math.random() * a) : a + Math.floor(Math.random() * (b - a)));').replace('!!process.env.SQ_FAST', 'false'));
addFile('trek.js', fs.readFileSync(path.join(DIR, 'games', 'trek.js'), 'utf8').replace("'./fight.js'", "'/fight-demo.js'").replace("'./mini.js'", "'/mini.js'"));
addFile('mini.js', fs.readFileSync(path.join(DIR, 'games', 'mini.js'), 'utf8'));
for (const [p, b] of Object.entries(buildDocs(path.join(DIR, 'docs'), files.get('doc.html').body.toString(), env))) addFile(p.slice(1) + '.html', b);
function sendFile(req, res, f, type) {
  const x = files.get(f);
  if (req.headers['if-none-match'] === x.tag) { res.writeHead(304, { ETag: x.tag, 'Cache-Control': 'no-cache' }); return res.end(); }
  const gz = x.gz && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  send(res, 200, gz ? x.gz : x.body, type, { 'Cache-Control': f.endsWith('.woff2') ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: x.tag, Vary: 'Accept-Encoding', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) });
}
const ROUTES = [[/^\/$/, 'index.html'], [/^\/me$/, 'me.html'], [/^\/bag$/, 'bag.html'], [/^\/map$/, 'map.html'], [/^\/swap$/, 'swap.html'], [/^\/kingdom$/, 'kingdom.html'], [/^\/top$/, 'top.html'], [/^\/studio$/, 'studio.html'], [/^\/mod$/, 'mod.html'], [/^\/help$/, 'help.html'], [/^\/rules$/, 'rules.html'], [/^\/privacy$/, 'privacy.html'], [/^\/contact$/, 'contact.html'], [/^\/clans$/, 'clan.html'], [/^\/clan\/[A-Za-z0-9]{2,4}$/, 'clan.html'], [/^\/u\/[a-z0-9_]{1,25}$/, 'u.html'],
  [/^\/h\/[A-Z0-9]{5}$/, 'host.html'], [/^\/p\/[A-Z0-9]{5}$/, 'play.html'], [/^\/o\/[A-Z0-9]{5}$/, 'overlay.html'],
  [/^\/c\/[a-z0-9_]{1,25}$/, 'play.html'], [/^\/c\/[a-z0-9_]{1,25}\/obs$/, 'overlay.html']];

function origin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim() === 'https' ? 'https' : 'http';
  const host = String(req.headers.host || 'localhost').replace(/[^a-zA-Z0-9.:-]/g, '');
  return `${proto}://${host}`;
}

function send(res, code, body, type, extra = {}) {
  const page = type.startsWith('text/html') ? { 'Content-Security-Policy': "frame-ancestors 'self'", 'X-Frame-Options': 'SAMEORIGIN' } : {};
  res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', ...page, ...extra });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (p.startsWith('/api/shop/')) return shop(req, res, url).catch(e => { console.error('лавка:', e.message); json(res, 500, { error: 'Ошибка сервера' }); });
  if (p === '/api/look' || p === '/api/mod' || p === '/api/report' || p === '/api/contact' || p === '/api/export' || p === '/api/forget' || p === '/api/clans' || p.startsWith('/api/clan/')) return needStore ? clanRoutes(req, res, url).catch(e => { console.error('кланы:', e.message); json(res, 500, { error: 'Ошибка сервера' }); }) : json(res, 404, { error: 'профили выключены' });
  if (p === '/api/found' || p === '/api/pult' || p === '/api/pult/live') return needStore ? pult.api(req, res, url).catch(e => { console.error('пульт:', e.message); json(res, 500, { error: 'Ошибка сервера' }); }) : json(res, 404, { error: 'нет' });
  if (p === '/api/bag') { const s = needStore && auth.session(req); if (!s) return json(res, 401, { error: 'Войди через Twitch' }); return store.bag(s.id).then(d => json(res, 200, d)).catch(e => { console.error('инвентарь:', e.message); json(res, 500, { error: 'Ошибка сервера' }); }); }
  if (p === '/api/swap' || p.startsWith('/api/swap/')) return swap(req, res, url).catch(e => { console.error('обмен:', e.message); json(res, 500, { error: 'Ошибка сервера' }); });
  if (p === '/api/trek' || p.startsWith('/api/trek/')) return map.api(req, res, url).catch(e => { console.error('карта:', e.message); json(res, 500, { error: 'Ошибка сервера' }); });
  if (p === '/api/wear') return wear(req, res).catch(e => { console.error('трофей:', e.message); json(res, 500, { error: 'Ошибка сервера' }); });
  if (p.startsWith('/api/studio')) return studio(req, res, url).catch(e => { console.error('студия:', e.message); json(res, 500, { error: 'Ошибка сервера' }); });
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
  if (p === '/world.js') return send(res, 200, pult.script(), TYPES['.js'], { 'Cache-Control': 'no-store' });
  if (PULT[p] && isAdmin(auth.session(req))) return send(res, 200, PULT[p][0], PULT[p][1], { 'Cache-Control': 'private, no-store' });
  if (p === '/healthz') return send(res, 200, 'ok', 'text/plain');
  if (p === '/api/metrics') {
    const k = env.METRICS_KEY, got = url.searchParams.get('key') || '';
    if (!k || got.length !== k.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(k))) return json(res, 404, { error: 'нет' });
    return json(res, 200, metrics());
  }
  if (p === '/api/stats') {
    const k = env.METRICS_KEY, got = url.searchParams.get('key') || '';
    if (!needStore || !k || got.length !== k.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(k))) return json(res, 404, { error: 'нет' });
    return json(res, 200, await store.stats().catch(e => ({ error: e.message })));
  }
  if (p === '/api/top' || p.startsWith('/api/u/') || p.startsWith('/api/chan/')) return api(req, res, url).catch(e => { console.error('api:', e.message); send(res, 500, '{}', 'application/json'); });
  if (p.startsWith('/auth/') || p === '/api/me') { try { if (await auth.handle(req, res, url, origin(req))) return; } catch (e) { console.error(e); return send(res, 500, 'Ошибка', 'text/plain'); } }
  const img = p.match(/^\/img\/(\d{1,9})$/);
  if (img) {
    const r = needStore ? await store.image(Number(img[1])).catch(() => null) : null;
    if (!r) return send(res, 404, 'Нет картинки', 'text/plain');
    return send(res, 200, r.data, r.mime, { 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" });
  }
  const qr = p.match(/^\/qr\/([A-Z0-9]{5})\.svg$/) || p.match(/^\/qr\/c\/([a-z0-9_]{1,25})\.svg$/);
  if (qr) {
    const target = p.startsWith('/qr/c/') ? `/c/${qr[1]}` : `/p/${qr[1]}`;
    const svg = await QRCode.toString(origin(req) + target, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } });
    return send(res, 200, svg, TYPES['.svg'], { 'Cache-Control': 'public, max-age=3600' });
  }
  if (p === '/faq') { res.writeHead(302, { Location: '/help' }); return res.end(); }
  if (p === '/robots.txt') return send(res, 200, `User-agent: *\nDisallow: /api/\nDisallow: /auth/\nDisallow: /h/\nDisallow: /o/\nDisallow: /mod\nSitemap: ${origin(req)}/sitemap.xml\n`, TYPES['.txt']);
  if (p === '/sitemap.xml') return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/kingdom', '/top', '/clans', '/help', '/rules', '/privacy', '/contact'].map(x => `<url><loc>${origin(req)}${x}</loc></url>`).join('')}</urlset>`, TYPES['.xml']);
  if (p === '/.well-known/security.txt') return send(res, 200, `Contact: ${origin(req)}/contact?topic=question\nExpires: ${new Date(Date.now() + 180 * 864e5).toISOString()}\nPreferred-Languages: ru, en, es\n`, TYPES['.txt']);
  const ch = p.match(/^\/c\/([a-z0-9_]{1,25})$/);
  if (ch && needStore) return chanPage(req, res, ch[1]).catch(() => sendFile(req, res, 'play.html', TYPES['.html']));
  for (const [re, f] of ROUTES) if (re.test(p)) return sendFile(req, res, f, TYPES['.html']);
  const f = p.slice(1);
  if (files.has(f) && !f.endsWith('.html')) return sendFile(req, res, f, TYPES[path.extname(f)] || 'application/octet-stream');
  return send(res, 404, files.get('404.html')?.body || 'Не найдено', TYPES['.html']);
});

// страница канала с превью для Discord, Telegram и ВК: ник, заголовок, баннер
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
async function chanPage(req, res, slug) {
  const b = await store.channelBySlug(slug);
  if (!b) return sendFile(req, res, 'play.html', TYPES['.html']);
  const L = b.lang, tx = (ru, en, es) => (L === 'en' ? en : L === 'es' ? es : ru);
  const o = origin(req), title = tx(`Турнир у ${b.name} · StreamQuest`, `${b.name}'s tournament · StreamQuest`, `Torneo de ${b.name} · StreamQuest`), cup = (await chanInfo(slug, b.uid).catch(() => null))?.cup,
    desc = cup?.status === 'open' ? `${cup.title}: ${tx(`идёт отбор, занято ${cup.taken} из ${cup.slots} мест`, `qualifying now, ${cup.taken} of ${cup.slots} places taken`, `clasificación abierta, ${cup.taken} de ${cup.slots} plazas`)}${cup.prize ? tx('. Приз: ', '. Prize: ', '. Premio: ') + cup.prize : ''}` : b.sub || b.title || tx('Отбор на телефоне, победитель играет со стримером в эфире', 'Qualify on your phone, the winner plays the streamer live', 'Clasifícate desde el móvil, quien gane juega con el streamer en directo');
  const img = o + (b.banner || '/og.png');
  const meta = `<title>${esc(title)}</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="StreamQuest">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}"><meta property="og:url" content="${esc(o + '/c/' + slug)}">
<meta name="twitter:card" content="summary_large_image"><meta name="description" content="${esc(desc)}">`;
  const html = files.get('play.html').body.toString().replace(/<title>[^<]*<\/title>/, meta);
  send(res, 200, html, TYPES['.html'], { 'Cache-Control': 'no-cache' });
}

// ---------- живая связь ----------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });

function unwait(conn) {
  if (!conn.waiting) return;
  chanWait.get(conn.waiting)?.delete(conn);
  conn.waiting = null;
}
// турнира на канале пока нет: держим зрителя на странице канала и зовём, когда стример его запустит
async function waitChan(conn, slug) {
  conn.room?.detach(conn);
  unwait(conn);
  const brand = needStore ? await store.channelBySlug(slug).catch(() => null) : null;
  if (!brand) return conn.send({ t: 'nochan' });
  conn.waiting = slug;
  if (!chanWait.has(slug)) chanWait.set(slug, new Set());
  chanWait.get(slug).add(conn);
  conn.send({ t: 'offline', brand });
}
function wakeChan(slug) {
  for (const c of chanWait.get(slug) || []) { c.waiting = null; c.send({ t: 'chanroom' }); }
  chanWait.delete(slug);
}

// стример из студии: один канал, один турнир. Повторное создание возвращает его же турнир
async function createOwned(conn, m) {
  const u = conn.user;
  let r = liveRoom(u.login);
  const cup = m.cup ? await store.cup(u.id) : null;
  if (m.cup && cup?.status !== 'open') return conn.send({ t: 'err', e: 'Большой турнир не найден. Создай его в студии' });
  const passes = cup ? await store.passes(cup.id) : null;
  r = liveRoom(u.login); // пока ходили в базу, турнир мог появиться
  if (r && r.owner === u.id) {
    if (cup && r.phase === 'done') r.reset();
    if (cup) { const e = r.setCup(cup, passes); if (e) return conn.send({ t: 'err', e }); void morePasses(r); }
    if (r.phase === 'lobby' && typeof m.game === 'string') r.setGame(m.game);
    return conn.send({ t: 'created', room: r.code, key: r.key });
  }
  if (rooms.size >= MAX_ROOMS) return conn.send({ t: 'err', e: 'Сервер переполнен, попробуй позже' });
  const brand = await store.channel(u.id);
  if (liveRoom(u.login)) return createOwned(conn, m); // второй клик успел раньше
  r = new Room(brand?.name || u.name, m.game);
  r.owner = u.id; r.brand = brand;
  if (cup) r.setCup(cup, passes);
  rooms.set(r.code, r);
  chanRooms.set(u.login, r.code);
  wakeChan(u.login);
  conn.send({ t: 'created', room: r.code, key: r.key });
  if (cup) morePasses(r);
}
// пропуск мог прийти, пока комната создавалась: добираем
async function morePasses(r) { for (const p of await store.passes(r.cup.id).catch(() => [])) r.passes?.set(p.user_id, p.pass_no); }

wss.on('connection', (ws, req) => {
  const ip = ipOf(req), rec = ipRec(ip);
  // свой компьютер без прокси (запуск у себя и тесты) лимитами не ограничиваем
  const local = !req.headers['x-forwarded-for'] && /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ip);
  if (!local && rec.ws >= MAX_WS_PER_IP) { ws.close(1013, 'too many'); return; }
  rec.ws++;
  ws.on('close', () => { rec.ws--; if (!rec.ws && !rec.made.length) perIp.delete(ip); });
  const conn = {
    ws, room: null, role: null, pid: null, spec: false, fresh: false, alive: true, budget: 30, waiting: null,
    raw: s => { if (ws.readyState === 1) { stat.msgOut++; stat.bytesOut += s.length; ws.send(s); } },
    send: o => conn.raw(JSON.stringify(o)),
  };
  ws._conn = conn;
  conn.user = auth.wsUser(req);
  conn.send({ t: 'hello', acc: auth.on, user: conn.user });
  const err = e => conn.send({ t: 'err', e });

  ws.on('error', () => {}); // слишком длинное или битое сообщение просто закрывает соединение
  ws.on('pong', () => { conn.alive = true; });
  ws.on('message', data => { try { onMsg(data); } catch (e) { console.error('сообщение:', e.message); } });
  const onMsg = data => {
    conn.alive = true; stat.msgIn++;
    if (--conn.budget < 0) return; // не больше ~30 сообщений в секунду
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    const code = typeof m.room === 'string' ? m.room.toUpperCase() : '';

    switch (m.t) {
      case 'ping': return;
      case 'map': conn.map = true; return; // открыта страница карты: шлём ей общий счёт
      case 'create': {
        const now = Date.now();
        rec.made = rec.made.filter(t => now - t < 600e3);
        if (!local && rec.made.length >= MAX_CREATE_PER_IP) return err('Слишком много турниров с одного адреса, подожди 10 минут');
        rec.made.push(now);
        if (m.chan && conn.user && needStore) return void createOwned(conn, m).catch(e => { console.error('турнир канала:', e.message); err('Не получилось создать турнир, попробуй ещё раз'); });
        if (rooms.size >= MAX_ROOMS) return err('Сервер переполнен, попробуй позже');
        const r = new Room(m.name, m.game);
        rooms.set(r.code, r);
        return conn.send({ t: 'created', room: r.code, key: r.key });
      }
      case 'host': case 'join': case 'watch': {
        let r;
        if (typeof m.chan === 'string') {
          const slug = m.chan.toLowerCase();
          if (!SLUG.test(slug)) return conn.send({ t: 'nochan' });
          r = liveRoom(slug);
          if (!r) { if (m.t !== 'host') void waitChan(conn, slug); else conn.send({ t: 'noroom' }); return; }
        } else r = rooms.get(code);
        unwait(conn);
        if (!r) return conn.send({ t: 'noroom' });
        conn.room?.detach(conn);
        if (m.t === 'host') {
          // свою комнату стример открывает и без ключа, если вошёл через Twitch
          if (m.key !== r.key && !(conn.user && r.owner && conn.user.id === r.owner)) return err('Неверная ссылка стримера');
          r.attach(conn, 'host', 'host');
        } else if (m.t === 'join') {
          const res = r.join(conn, m.nick, typeof m.token === 'string' ? m.token : null);
          if (typeof res === 'string') { r.attach(conn, 'watch', null); return err(res); }
          conn.send({ t: 'joined', ...res });
        } else { r.attach(conn, 'watch', null); conn.spec = !!m.spec; }
        return;
      }
    }

    const r = conn.room;
    if (!r) return;
    if (m.t === 'look') return r.look(conn, m.m);
    const actor = conn.role === 'host' ? 'host' : conn.role === 'player' ? conn.pid : null;
    if (!actor) return;
    let e;
    switch (m.t) {
      case 'g': r.act(actor, m.a); break;
      case 'fan': if (actor !== 'host') e = r.fan(actor, m.id); break;
      case 'leave': if (actor !== 'host' && r.phase === 'lobby') { r.kick(actor); } break;
      default:
        if (conn.role !== 'host') return;
        if (m.t === 'start') e = r.start();
        else if (m.t === 'bots') e = r.addBots(m.n);
        else if (m.t === 'unbots') e = r.removeBots();
        else if (m.t === 'kick') e = r.kick(m.id);
        else if (m.t === 'guests') e = r.setGuests(m.on);
        else if (m.t === 'uncup') e = r.unCup();
        else if (m.t === 'final') e = r.startFinal();
        else if (m.t === 'nofinal') e = r.noFinal();
        else if (m.t === 'reset') e = r.reset();
        else if (m.t === 'game') e = r.setGame(m.id);
    }
    if (typeof e === 'string') err(e);
  };
  ws.on('close', () => { unwait(conn); conn.room?.detach(conn); });
});

// такт сервера: таймеры ходов, боты, физика танков (30 раз в секунду)
setInterval(() => {
  const now = Date.now(), t0 = performance.now();
  for (const r of rooms.values()) { try { r.tick(now); } catch (e) { console.error('такт турнира', r.code, e.message); } }
  const dt = performance.now() - t0; stat.ticks++; stat.tickSum += dt; if (dt > stat.tickMax) stat.tickMax = dt;
}, 33);
// пинги: отвалившиеся соединения закрываем, старые пустые турниры убираем
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws._conn.alive) { ws.terminate(); continue; }
    ws._conn.alive = false;
    ws.ping();
  }
  const now = Date.now();
  for (const [code, r] of rooms) if (r.conns.size === 0 && now - r.touched > ROOM_TTL_MS) rooms.delete(code);
  for (const [slug, code] of chanRooms) if (!rooms.has(code)) chanRooms.delete(slug);
}, 25000);

// ---------- билеты: раз в минуту смотрим, кто сидит в чатах каналов с билетами ----------
// Одна минута засчитывается аккаунту только на одном канале: сидишь у двоих, копится у того, к кому пришёл раньше
const watchAt = new Map(); // twitch id → id канала, где сейчас копится
let watching = false;
async function watchTick() {
  if (!needStore || !auth.twitch || watching) return;
  watching = true;
  try { await watchRun(); } finally { watching = false; }
}
async function watchRun() {
  let chans;
  try { chans = await store.ticketChannels(); } catch { return; }
  const seen = new Map(); // id канала → Set(twitch id)
  for (const c of chans) {
    try { const ids = await auth.chatters(c.id, c.twitch_id); if (ids) seen.set(c.id, new Set(ids)); }
    catch (e) { console.error('билеты, канал', c.login, e.message); }
  }
  const credit = new Map();
  const all = new Set([...seen.values()].flatMap(x => [...x]));
  for (const tw of [...watchAt.keys()]) if (!all.has(tw)) watchAt.delete(tw);
  for (const tw of all) {
    let ch = watchAt.get(tw);
    if (!ch || !seen.get(ch)?.has(tw)) { ch = [...seen.keys()].find(k => seen.get(k).has(tw)); watchAt.set(tw, ch); }
    if (!credit.has(ch)) credit.set(ch, []);
    credit.get(ch).push(tw);
  }
  for (const c of chans) {
    const tws = credit.get(c.id); if (!tws?.length) continue;
    try { const us = (await store.usersByTwitch(tws)).map(u => u.id).filter(id => id !== c.id); if (us.length) spread(c.login, await store.addMinutes(c.id, us, c.ticket_min)); }
    catch (e) { console.error('билеты, начисление', c.login, e.message); }
  }
}
const WATCH_MS = Number(env.SQ_WATCH_MS) || 60000;
setInterval(() => void watchTick().catch(e => console.error('билеты:', e.message)), WATCH_MS);

// итоги сезонов: раз в несколько минут закрываем те, что закончились, и раздаём трофеи за места
let closing = false;
async function seasonsTick() {
  if (!needStore || closing) return;
  closing = true;
  try { for (const x of await store.closeSeasons()) spread(x.slug, x.list); await store.closeClanMonth(); } finally { closing = false; }
}
setInterval(() => void seasonsTick().catch(e => console.error('сезоны:', e.message)), Number(env.SQ_SEASON_TICK) || 300000);

// раз в сутки убираем то, что обещали не хранить. Удалённые аккаунты не пускаем по старой куке
if (needStore) {
  store.erased().then(l => l.forEach(id => auth.ban(id))).catch(() => {});
  const tidy = () => store.tidy().then(l => l.forEach(id => auth.ban(id))).catch(e => console.error('tidy:', e.message));
  setTimeout(tidy, 120000); setInterval(tidy, 864e5);
}

// лимит сообщений обновляется раз в секунду
setInterval(() => { for (const ws of wss.clients) ws._conn.budget = 30; }, 1000);

// выкладка новой версии: Render шлёт SIGTERM. Предупреждаем всех, что турнир прервётся, и закрываемся
process.on('SIGTERM', () => {
  for (const ws of wss.clients) ws._conn?.send({ t: 'err', e: 'Сервер обновляется. Через минуту обнови страницу, турнир придётся начать заново' });
  setTimeout(() => process.exit(0), 1500);
});

server.listen(PORT, () => console.log(`StreamQuest слушает порт ${PORT}`));
