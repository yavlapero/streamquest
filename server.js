// StreamQuest: один процесс отдаёт страницы и держит турниры в памяти.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Room, setStore } from './room.js';
import { openStore } from './store.js';
import { makeAuth } from './auth.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const MAX_ROOMS = 300;
const ROOM_TTL_MS = 6 * 3600 * 1000;
const rooms = new Map();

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

// рейтинг и публичные профили. Рейтинг кэшируем на минуту, чтобы не дёргать базу на каждый заход
const topCache = new Map();
async function api(req, res, url) {
  const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (!needStore) return url.pathname === '/api/top' ? json(200, { p: 'month', acc: false, rows: [], me: null }) : json(404, { error: 'профили выключены' });
  if (url.pathname === '/api/top') {
    const p = ['month', 'half', 'year'].includes(url.searchParams.get('p')) ? url.searchParams.get('p') : 'month';
    let c = topCache.get(p);
    if (!c || Date.now() - c.at > 60000) { c = { at: Date.now(), rows: await store.leaders(p, 100) }; topCache.set(p, c); }
    const s = auth.session(req);
    return json(200, { p, acc: auth.on, rows: c.rows, me: s ? { login: s.login, name: s.name, ...(await store.rank(s.id, p)) } : null });
  }
  const login = url.pathname.slice(7).toLowerCase();
  const prof = /^[a-z0-9_]{1,25}$/.test(login) ? await store.publicProfile(login) : null;
  return prof ? json(200, prof) : json(404, { error: 'нет такого зрителя' });
}
setStore(needStore ? store : null, auth.on);
console.log(auth.on ? 'Вход через Twitch включён' : 'Вход через Twitch выключен: нет TWITCH_CLIENT_ID и TWITCH_CLIENT_SECRET');

// ---------- страницы ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const files = new Map();
for (const f of fs.readdirSync(path.join(DIR, 'public'))) files.set(f, fs.readFileSync(path.join(DIR, 'public', f)));
const ROUTES = [[/^\/$/, 'index.html'], [/^\/me$/, 'me.html'], [/^\/top$/, 'top.html'], [/^\/u\/[a-z0-9_]{1,25}$/, 'u.html'], [/^\/h\/[A-Z0-9]{5}$/, 'host.html'], [/^\/p\/[A-Z0-9]{5}$/, 'play.html'], [/^\/o\/[A-Z0-9]{5}$/, 'overlay.html']];

function origin(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim() === 'https' ? 'https' : 'http';
  const host = String(req.headers.host || 'localhost').replace(/[^a-zA-Z0-9.:-]/g, '');
  return `${proto}://${host}`;
}

function send(res, code, body, type, extra = {}) {
  res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...extra });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
  if (p === '/healthz') return send(res, 200, 'ok', 'text/plain');
  if (p === '/api/top' || p.startsWith('/api/u/')) return api(req, res, url).catch(e => { console.error('api:', e.message); send(res, 500, '{}', 'application/json'); });
  if (p.startsWith('/auth/') || p === '/api/me') { try { if (await auth.handle(req, res, url, origin(req))) return; } catch (e) { console.error(e); return send(res, 500, 'Ошибка', 'text/plain'); } }
  const qr = p.match(/^\/qr\/([A-Z0-9]{5})\.svg$/);
  if (qr) {
    const svg = await QRCode.toString(`${origin(req)}/p/${qr[1]}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } });
    return send(res, 200, svg, TYPES['.svg'], { 'Cache-Control': 'public, max-age=3600' });
  }
  for (const [re, f] of ROUTES) if (re.test(p)) return send(res, 200, files.get(f), TYPES['.html'], { 'Cache-Control': 'no-cache' });
  const f = p.slice(1);
  if (files.has(f) && !f.endsWith('.html')) return send(res, 200, files.get(f), TYPES[path.extname(f)] || 'application/octet-stream', { 'Cache-Control': 'no-cache' });
  return send(res, 404, files.get('404.html') || 'Не найдено', TYPES['.html']);
});

// ---------- живая связь ----------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });

wss.on('connection', (ws, req) => {
  const conn = {
    ws, room: null, role: null, pid: null, spec: false, fresh: false, alive: true, budget: 30,
    raw: s => { if (ws.readyState === 1) ws.send(s); },
    send: o => conn.raw(JSON.stringify(o)),
  };
  ws._conn = conn;
  conn.user = auth.wsUser(req);
  conn.send({ t: 'hello', acc: auth.on, user: conn.user });
  const err = e => conn.send({ t: 'err', e });

  ws.on('error', () => {}); // слишком длинное или битое сообщение просто закрывает соединение
  ws.on('pong', () => { conn.alive = true; });
  ws.on('message', data => {
    conn.alive = true;
    if (--conn.budget < 0) return; // не больше ~30 сообщений в секунду
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    const code = typeof m.room === 'string' ? m.room.toUpperCase() : '';

    switch (m.t) {
      case 'ping': return;
      case 'create': {
        if (rooms.size >= MAX_ROOMS) return err('Сервер переполнен, попробуй позже');
        const r = new Room(m.name, m.game);
        rooms.set(r.code, r);
        return conn.send({ t: 'created', room: r.code, key: r.key });
      }
      case 'host': case 'join': case 'watch': {
        const r = rooms.get(code);
        if (!r) return conn.send({ t: 'noroom' });
        conn.room?.detach(conn);
        if (m.t === 'host') {
          if (m.key !== r.key) return err('Неверная ссылка стримера');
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
    const actor = conn.role === 'host' ? 'host' : conn.role === 'player' ? conn.pid : null;
    if (!actor) return;
    let e;
    switch (m.t) {
      case 'g': r.act(actor, m.a); break;
      case 'leave': if (actor !== 'host' && r.phase === 'lobby') { r.kick(actor); } break;
      default:
        if (conn.role !== 'host') return;
        if (m.t === 'start') e = r.start();
        else if (m.t === 'bots') e = r.addBots(m.n);
        else if (m.t === 'unbots') e = r.removeBots();
        else if (m.t === 'kick') e = r.kick(m.id);
        else if (m.t === 'final') e = r.startFinal();
        else if (m.t === 'nofinal') e = r.noFinal();
        else if (m.t === 'reset') e = r.reset();
        else if (m.t === 'game') e = r.setGame(m.id);
    }
    if (typeof e === 'string') err(e);
  });
  ws.on('close', () => conn.room?.detach(conn));
});

// такт сервера: таймеры ходов, боты, физика танков (30 раз в секунду)
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) r.tick(now);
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
}, 25000);

// лимит сообщений обновляется раз в секунду
setInterval(() => { for (const ws of wss.clients) ws._conn.budget = 30; }, 1000);

server.listen(PORT, () => console.log(`StreamQuest слушает порт ${PORT}`));
