// Студия стримера: вход, оформление, картинки, защита от чужих сайтов, постоянная ссылка канала.
import { spawn } from 'node:child_process';
import http from 'node:http';
import WebSocket from 'ws';

const PORT = 8135, TW = 8198, B = `http://localhost:${PORT}`, ORIGIN = B;
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv;
const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill(); process.exit(1); };
const ok = (c, m) => { if (!c) fail(m); };
setTimeout(() => fail('таймаут'), 90000);

// поддельный Twitch
let nextLogin = 'gena';
const fake = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/oauth2/authorize') {
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.searchParams.set('code', 'code-' + nextLogin); back.searchParams.set('state', u.searchParams.get('state'));
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  if (u.pathname === '/oauth2/token') {
    let b = ''; req.on('data', d => (b += d)); req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ access_token: 'tok-' + new URLSearchParams(b).get('code').slice(5) })); });
    return;
  }
  if (u.pathname === '/helix/users') {
    const login = String(req.headers.authorization || '').replace('Bearer tok-', '');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ data: [{ id: 'tw-' + login, login, display_name: login[0].toUpperCase() + login.slice(1), profile_image_url: null }] }));
  }
  res.writeHead(404); res.end();
});
await new Promise(r => fake.listen(TW, r));
srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1', TWITCH_CLIENT_ID: 'test', TWITCH_CLIENT_SECRET: 'secret', TWITCH_ID_BASE: `http://localhost:${TW}`, TWITCH_API_BASE: `http://localhost:${TW}`, DATABASE_URL: '', SUPPORT_URL: 'https://t.me/streamquest_help' }, stdio: ['ignore', 'inherit', 'inherit'] });
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }

const cookieOf = r => (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]);
async function login(name) {
  nextLogin = name;
  const r1 = await fetch(`${B}/auth/twitch?next=/studio`, { redirect: 'manual' });
  const st = cookieOf(r1).find(c => c.startsWith('sq_st='));
  const r2 = await fetch(r1.headers.get('location'), { redirect: 'manual' });
  const r3 = await fetch(r2.headers.get('location'), { redirect: 'manual', headers: { Cookie: st } });
  const s = cookieOf(r3).find(c => c.startsWith('sq_s='));
  ok(s, name + ' не вошёл');
  return s;
}
function client(cookie) {
  const headers = { Origin: ORIGIN }; if (cookie) headers.Cookie = cookie;
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers });
  const c = { msgs: [], send: o => ws.send(JSON.stringify(o)), close: () => ws.close() };
  c.next = (t, ms = 3000) => new Promise((res, rej) => {
    const seen = c.msgs.findIndex(m => m.t === t);
    if (seen >= 0) return res(c.msgs.splice(seen, 1)[0]);
    const h = setTimeout(() => rej(new Error('не дождался ' + t)), ms);
    c.want = { t, res: m => { clearTimeout(h); res(m); } };
  });
  ws.on('message', d => { const m = JSON.parse(d); if (c.want && c.want.t === m.t) { const w = c.want; c.want = null; w.res(m); } else c.msgs.push(m); });
  return new Promise(r => ws.on('open', () => r(c)));
}
const api = (path, cookie, opt = {}) => fetch(B + path, { ...opt, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(opt.headers || {}) } });
const post = (path, cookie, body, origin = ORIGIN, type = 'application/json') => api(path, cookie, { method: 'POST', body: typeof body === 'string' || body instanceof Buffer ? body : JSON.stringify(body), headers: { 'Content-Type': type, ...(origin ? { Origin: origin } : {}) } });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

// 1) без входа студии нет
ok((await api('/api/studio')).status === 401, 'студия без входа открылась');
const gena = await login('gena');
let j = await (await api('/api/studio', gena)).json();
ok(j.user.login === 'gena' && j.brand.slug === 'gena' && j.room === null && j.support === 'https://t.me/streamquest_help', 'студия отдала не то: ' + JSON.stringify(j));
console.log('студия открылась, канал gena, турнира нет');

// 2) запись только со своего сайта
ok((await post('/api/studio', gena, { title: 'взлом' }, null)).status === 403, 'запись без Origin прошла');
ok((await post('/api/studio', gena, { title: 'взлом' }, 'https://evil.example')).status === 403, 'запись с чужого сайта прошла');
j = await (await post('/api/studio', gena, { title: '<b>Кто сыграет со мной?</b> ' + 'x'.repeat(80), sub: 'Победитель получает роль', accent: '#FF4655', bannerPos: 140, bgDim: 10 })).json();
ok(j.brand.title.length === 60 && !j.brand.title.includes('<'), 'заголовок не почищен: ' + j.brand.title);
ok(j.brand.accent === '#ff4655' && j.brand.bannerPos === 100 && j.brand.bgDim === 30, 'цифры не зажаты: ' + JSON.stringify(j.brand));
j = await (await post('/api/studio', gena, { title: 'Кто сыграет со мной?', sub: 'Победитель получает роль', accent: 'red', bannerPos: 40, bgDim: 70 })).json();
ok(j.brand.accent === '', 'кривой цвет сохранился');
console.log('тексты чистятся, цвет и ползунки проверяются, чужой сайт не пишет');

// 3) картинки
ok((await post('/api/studio/img?kind=banner', gena, '<svg xmlns="http://www.w3.org/2000/svg"/>', ORIGIN, 'image/svg+xml')).status === 415, 'SVG принят');
ok((await post('/api/studio/img?kind=hack', gena, PNG, ORIGIN, 'image/png')).status === 400, 'неизвестный вид картинки принят');
ok((await post('/api/studio/img?kind=banner', gena, Buffer.alloc(3.2 * 1024 * 1024, 1), ORIGIN, 'image/png')).status === 413, 'большая картинка принята');
ok((await post('/api/studio/img?kind=banner', gena, PNG, 'https://evil.example', 'image/png')).status === 403, 'картинка с чужого сайта принята');
j = await (await post('/api/studio/img?kind=banner', gena, PNG, ORIGIN, 'image/png')).json();
const b1 = j.brand.banner;
ok(/^\/img\/\d+$/.test(b1), 'баннер не сохранился');
let r = await api(b1);
ok(r.status === 200 && r.headers.get('content-type') === 'image/png' && /immutable/.test(r.headers.get('cache-control')) && r.headers.get('content-security-policy') === "default-src 'none'", 'картинка отдаётся не так');
j = await (await post('/api/studio/img?kind=banner', gena, PNG, ORIGIN, 'image/png')).json();
ok(j.brand.banner !== b1 && (await api(b1)).status === 404, 'старый баннер не удалился');
for (let i = 0; i < 5; i++) j = await (await post('/api/studio/img?kind=logo', gena, PNG, ORIGIN, 'image/png')).json();
ok(j.brand.logos.length === 4, 'логотипов не 4: ' + j.brand.logos.length);
const lg = j.brand.logos[1];
j = await (await post('/api/studio/drop', gena, { id: Number(lg.split('/').pop()) })).json();
ok(j.brand.logos.length === 3 && !j.brand.logos.includes(lg) && (await api(lg)).status === 404, 'логотип не убрался');
j = await (await post('/api/studio/img?kind=bg', gena, PNG, ORIGIN, 'image/png')).json();
ok(j.brand.bg && j.brand.bgDim === 70, 'фон не сохранился');
console.log('картинки: только PNG/JPEG/WebP до 3 МБ, замена стирает старую, логотипов максимум 4');

// 4) чужой не может менять чужое
const ivan = await login('ivan');
ok((await (await post('/api/studio/drop', ivan, { id: Number(j.brand.bg.split('/').pop()) })).json()).brand.slug === 'ivan', 'drop ответил не про ivan');
ok((await api(j.brand.bg)).status === 200, 'ivan стёр фон gena');

// 5) постоянная ссылка канала: зритель ждёт, стример запускает, зритель попадает в лобби
for (const p of ['/c/gena', '/c/gena/obs', '/studio']) ok((await api(p)).status === 200, p + ' не открылся');
r = await api('/qr/c/gena.svg');
ok(r.status === 200 && (await r.text()).includes('<svg'), 'QR канала не отдаётся');
ok((await (await api('/api/chan/gena')).json()).room === null, 'у канала турнир до запуска');
ok((await api('/api/chan/nobody')).status === 404, 'несуществующий канал найден');
const viewer = await client();
viewer.send({ t: 'watch', chan: 'nobody' });
await viewer.next('nochan');
viewer.send({ t: 'watch', chan: 'gena' });
const off = await viewer.next('offline');
ok(off.brand.title === 'Кто сыграет со мной?' && off.brand.logos.length === 3, 'страница без турнира без оформления');
const host = await client(gena);
host.send({ t: 'create', chan: 1, game: 'durak' });
const cr = await host.next('created');
await viewer.next('chanroom');
viewer.send({ t: 'watch', chan: 'gena' });
let st = await viewer.next('state');
ok(st.pub.code === cr.room && st.pub.game === 'durak' && st.pub.brand?.title === 'Кто сыграет со мной?' && st.pub.name === 'Gena', 'зритель не попал в турнир канала: ' + JSON.stringify(st.pub).slice(0, 200));
ok((await (await api('/api/chan/gena')).json()).room === cr.room, 'api канала не видит турнир');
host.send({ t: 'create', chan: 1, game: 'chess' });
const cr2 = await host.next('created');
ok(cr2.room === cr.room && cr2.key === cr.key, 'второй запуск создал новый турнир');
j = await (await api('/api/studio', gena)).json();
ok(j.room?.code === cr.room && j.room.key === cr.key && j.room.game === 'chess', 'студия не видит свой турнир');
console.log('канал: зритель ждал на /c/gena и сам попал в лобби, повторный запуск отдаёт тот же турнир');

// 6) панель: свой турнир без ключа, чужой нельзя
const iv = await client(ivan);
iv.send({ t: 'host', room: cr.room });
ok((await iv.next('err')).e === 'Неверная ссылка стримера', 'ivan открыл чужую панель');
const own = await client(gena);
own.send({ t: 'host', room: cr.room });
st = await own.next('state');
ok(st.you.role === 'host', 'стример не открыл свою панель без ключа');

// 7) правка в студии сразу видна в идущем турнире
viewer.msgs.length = 0;
await post('/api/studio', gena, { title: 'Финал в 22:00', sub: '', accent: '#00e08a', bannerPos: 50, bgDim: 70 });
for (let i = 0; i < 20; i++) { st = viewer.msgs.filter(m => m.t === 'state').pop(); if (st?.pub.brand.title === 'Финал в 22:00') break; await wait(100); }
ok(st?.pub.brand.title === 'Финал в 22:00' && st.pub.brand.accent === '#00e08a', 'зритель не увидел новое оформление');
console.log('правка заголовка и цвета сразу пришла зрителю в идущем турнире');

// 8) вход зрителя по ссылке канала
const pl = await client();
pl.send({ t: 'join', chan: 'gena', nick: 'zritel' });
const jn = await pl.next('joined');
ok(jn.nick === 'zritel', 'зритель не вошёл по ссылке канала');

for (const c of [viewer, host, iv, own, pl]) c.close();
srv.kill(); fake.close();
console.log('ВСЁ ОК');
process.exit(0);
