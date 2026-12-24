// Билеты за просмотр: доступ к чату стримера, минута идёт только одному каналу, эфир выключен, обновление токена,
// режим «баллы только с билетом».
import { spawn } from 'node:child_process';
import http from 'node:http';
import WebSocket from 'ws';

const PORT = 8137, TW = 8197, B = `http://localhost:${PORT}`, ORIGIN = B;
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv;
const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill(); process.exit(1); };
const ok = (c, m) => { if (!c) fail(m); };
setTimeout(() => fail('таймаут'), 150000);

// поддельный Twitch: эфиры, чаты, токены
const live = new Set(), chats = new Map(), tokens = new Map(); // токен → логин
let nextLogin = 'gena', refreshes = 0, scopes = [];
const fake = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), J = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/oauth2/authorize') {
    scopes.push(u.searchParams.get('scope') || '');
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.searchParams.set('code', `${nextLogin}|${u.searchParams.get('scope') || ''}`); back.searchParams.set('state', u.searchParams.get('state'));
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  if (u.pathname === '/oauth2/token') {
    let b = ''; req.on('data', d => (b += d)); req.on('end', () => {
      const p = new URLSearchParams(b);
      if (p.get('grant_type') === 'refresh_token') {
        refreshes++;
        const login = p.get('refresh_token').replace('ref-', '');
        const t = `acc2-${login}`; tokens.set(t, login);
        return J(200, { access_token: t, refresh_token: `ref-${login}`, expires_in: 3600 });
      }
      const [login, scope] = p.get('code').split('|');
      const t = `acc-${login}`; tokens.set(t, login);
      J(200, { access_token: t, refresh_token: `ref-${login}`, expires_in: scope ? 30 : 3600, scope: scope ? scope.split(' ') : [] });
    });
    return;
  }
  const login = tokens.get(String(req.headers.authorization || '').replace('Bearer ', ''));
  if (u.pathname === '/helix/users') return login ? J(200, { data: [{ id: 'tw-' + login, login, display_name: login, profile_image_url: null, created_at: login === 'baby' ? new Date().toISOString() : '2019-05-01T00:00:00Z' }] }) : J(401, {});
  // первый токен стримера «протух»: сервер должен обновить его сам
  if (!login || String(req.headers.authorization).includes('acc-') && u.pathname !== '/helix/users') return J(401, {});
  if (u.pathname === '/helix/streams') return J(200, { data: live.has(u.searchParams.get('user_id')) ? [{ type: 'live' }] : [] });
  if (u.pathname === '/helix/chat/chatters') {
    if (u.searchParams.get('moderator_id') !== 'tw-' + login) return J(403, {});
    return J(200, { data: (chats.get(u.searchParams.get('broadcaster_id')) || []).map(l => ({ user_id: 'tw-' + l, user_login: l })), pagination: {} });
  }
  J(404, {});
});
await new Promise(r => fake.listen(TW, r));
srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1', SQ_WATCH_MS: '250', TWITCH_CLIENT_ID: 'test', TWITCH_CLIENT_SECRET: 'secret', TWITCH_ID_BASE: `http://localhost:${TW}`, TWITCH_API_BASE: `http://localhost:${TW}`, DATABASE_URL: '' }, stdio: ['ignore', 'inherit', 'inherit'] });
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }

const cookieOf = r => (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]);
async function login(name, tickets = false) {
  nextLogin = name;
  const r1 = await fetch(`${B}/auth/twitch?next=/studio${tickets ? '&mode=tickets' : ''}`, { redirect: 'manual' });
  const st = cookieOf(r1).find(c => c.startsWith('sq_st='));
  const r2 = await fetch(r1.headers.get('location'), { redirect: 'manual' });
  const r3 = await fetch(r2.headers.get('location'), { redirect: 'manual', headers: { Cookie: st } });
  const s = cookieOf(r3).find(c => c.startsWith('sq_s=')); ok(s, name + ' не вошёл'); return s;
}
const api = (path, cookie, opt = {}) => fetch(B + path, { ...opt, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(opt.headers || {}) } });
const post = (path, cookie, body) => api(path, cookie, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Origin: ORIGIN } });
const J = async r => r.json();
const tix = async (who, chan) => (await J(await api(`/api/shop/${chan}`, who))).me.tix;
async function until(f, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return; await wait(150); } fail('не дождался: ' + what); }

// 1) обычный вход не просит доступа к чату и не хранит токен, вход стримера для билетов просит
const vova = await login('vova'), kira = await login('kira'), baby = await login('baby');
ok(scopes.every(s => s === ''), 'обычный вход просил права');
const gena = await login('gena', true), lena = await login('lena', true);
ok(scopes.slice(-2).every(s => s === 'moderator:read:chatters'), 'вход для билетов не просил право на чат');
ok((await J(await api('/api/studio', gena))).tix.linked && !(await J(await api('/api/studio', vova))).tix.linked, 'токен не сохранился или сохранился зря');
ok((await J(await post('/api/studio/tickets', vova, { mode: 'points', min: 15 }))).brand.tickets === 'off', 'без доступа к чату режим включился');
for (const s of [gena, lena]) ok((await J(await post('/api/studio/tickets', s, { mode: 'points', min: 15 }))).brand.tickets === 'points', 'режим не включился');
console.log('доступ к чату просим только у стримера, который включает билеты');

// 2) vova сидит у обоих: минуты идут только gena, к которому он пришёл первым
chats.set('tw-gena', ['vova', 'kira', 'gena', 'baby']); chats.set('tw-lena', ['vova']);
live.add('tw-gena'); live.add('tw-lena');
await until(async () => (await tix(vova, 'gena')).tickets >= 1, 20000, 'билет у gena');
ok(refreshes >= 2, 'просроченный токен не обновился');
ok((await tix(vova, 'lena')).total === 0, 'минуты vova пошли и lena: ' + JSON.stringify(await tix(vova, 'lena')));
ok((await tix(kira, 'gena')).tickets >= 1, 'kira не получила билет');
ok((await tix(baby, 'gena')).total === 0, 'аккаунт-однодневка копит билеты');
const g = await J(await api('/api/shop/gena', gena));
ok(g.me.tix.total === 0, 'стример копит билеты сам у себя');
console.log('зритель у двух стримеров: минуты только у одного; просроченный токен обновился сам');

// 3) ушёл из чата gena: минуты пошли lena. Эфир выключен: минуты не идут
chats.set('tw-gena', ['kira']);
await until(async () => (await tix(vova, 'lena')).total >= 2, 10000, 'минуты у lena');
live.delete('tw-lena'); live.delete('tw-gena');
await wait(600);
const a = (await tix(vova, 'lena')).total, k1 = (await tix(kira, 'gena')).total;
await wait(1200);
ok((await tix(vova, 'lena')).total === a && (await tix(kira, 'gena')).total === k1, 'минуты идут без эфира');
console.log('ушёл из чата — минуты пошли другому каналу; без эфира не копится');

// 4) турнир «баллы только с билетом»: у vova билет есть, у petr нет
const petr = await login('petr');
function player(cookie, msg) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers: { Origin: ORIGIN, Cookie: cookie } });
  const c = { msgs: [], you: null, pub: null, send: o => ws.send(JSON.stringify(o)), close: () => ws.close() };
  ws.on('message', d => {
    const m = JSON.parse(d); c.msgs.push(m);
    if (m.t === 'state') { c.pub = m.pub; c.you = m.you; }
    if (m.t === 'you') c.you = m.you;
    const v = c.you?.match?.v; if (!v || v.over) return;
    if (v.phase === 'place' && !v.ready) c.send({ t: 'g', a: { k: 'ready' } });
    if (v.phase === 'battle' && v.turn === 'me') { const i = v.theirs.shot.indexOf('0'); if (i >= 0) c.send({ t: 'g', a: { k: 'fire', i } }); }
  });
  return new Promise(r => ws.on('open', () => { if (msg) c.send(msg); r(c); }));
}
const before = (await tix(vova, 'gena')).tickets;
const host = await player(gena, { t: 'create', chan: 1, game: 'sea' });
await until(() => host.msgs.some(m => m.t === 'created'), 5000, 'турнир');
host.send({ t: 'host', room: host.msgs.find(m => m.t === 'created').room });
const pv = await player(vova, { t: 'join', chan: 'gena' }), pp = await player(petr, { t: 'join', chan: 'gena' });
await until(() => host.pub?.players?.length === 2, 5000, 'двое');
host.send({ t: 'start' });
await until(() => host.pub?.phase === 'champ' || host.pub?.phase === 'done', 90000, 'отбор');
await wait(600);
const sv = await J(await api('/api/shop/gena', vova)), sp = await J(await api('/api/shop/gena', petr));
ok(sv.me.here > 0 && sp.me.here === 0, `баллы: у vova ${sv.me.here}, у petr ${sp.me.here}`);
ok(sv.me.tix.tickets === before - 1, 'билет не списался');
ok(pp.you?.pts?.last?.why?.startsWith('Без билета'), 'petr не узнал, почему без баллов: ' + JSON.stringify(pp.you?.pts));
console.log('турнир: с билетом баллы пришли и билет списался, без билета баллов нет и игрок видит почему');

// 5) режим «только с Twitch»: гость не входит; аккаунт-однодневка играет, но баллов не получает
host.send({ t: 'reset' }); await wait(300);
host.send({ t: 'guests', on: false });
await until(() => host.pub?.guests === false, 3000, 'режим только с Twitch');
const guest = await new Promise(r => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`); const c = { msgs: [] }; ws.on('message', d => c.msgs.push(JSON.parse(d))); ws.on('open', () => { ws.send(JSON.stringify({ t: 'join', chan: 'gena', nick: 'fake1' })); r(c); }); });
await until(() => guest.msgs.some(m => m.t === 'err'), 3000, 'отказ гостю');
ok(guest.msgs.find(m => m.t === 'err').e.includes('только с аккаунтом Twitch'), 'гость вошёл в режиме только с Twitch');
console.log('режим «только с Twitch» не пускает гостей, аккаунт-однодневка не копит билеты');

// 6) отключить доступ: токен стёрт, билеты выключены
const un = await J(await post('/api/studio/tickets', gena, { unlink: true }));
ok(!un.tix.linked && un.brand.tickets === 'off', 'доступ не отключился');
for (const c of [host, pv, pp]) c.close();
srv.kill(); fake.close();
console.log('ВСЁ ОК');
process.exit(0);
