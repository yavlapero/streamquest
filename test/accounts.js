// Профили и баллы целиком: поддельный Twitch, вход стримера и зрителей, турнир, начисления, профиль.
import { spawn } from 'node:child_process';
import http from 'node:http';
import WebSocket from 'ws';

const PORT = 8133, TW = 8199, B = `http://localhost:${PORT}`;
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv;
const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill(); process.exit(1); };
setTimeout(() => fail('таймаут'), 120000);

// поддельный Twitch: authorize сразу возвращает код, token и helix/users отдают профиль
let nextLogin = 'vlad';
const fake = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/oauth2/authorize') {
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.searchParams.set('code', 'code-' + nextLogin); back.searchParams.set('state', u.searchParams.get('state'));
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  if (u.pathname === '/oauth2/token') {
    let b = ''; req.on('data', d => (b += d)); req.on('end', () => {
      const p = new URLSearchParams(b);
      if (p.get('client_secret') !== 'secret') { res.writeHead(400); return res.end('{}'); }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ access_token: 'tok-' + p.get('code').slice(5) }));
    }); return;
  }
  if (u.pathname === '/helix/users') {
    const login = String(req.headers.authorization || '').replace('Bearer tok-', '');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ data: [{ id: 'tw-' + login, login, display_name: login[0].toUpperCase() + login.slice(1), profile_image_url: `https://static-cdn.jtvnw.net/jtv_user_pictures/${login}.png` }] }));
  }
  res.writeHead(404); res.end();
});
await new Promise(r => fake.listen(TW, r));

srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1', TWITCH_CLIENT_ID: 'test', TWITCH_CLIENT_SECRET: 'secret', TWITCH_ID_BASE: `http://localhost:${TW}`, TWITCH_API_BASE: `http://localhost:${TW}`, DATABASE_URL: '' }, stdio: ['ignore', 'inherit', 'inherit'] });
for (let i = 0; i < 50; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }

const cookieOf = r => (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]);
async function login(name, next = '/me') {
  nextLogin = name;
  const r1 = await fetch(`${B}/auth/twitch?next=${encodeURIComponent(next)}`, { redirect: 'manual' });
  const st = cookieOf(r1).find(c => c.startsWith('sq_st='));
  const r2 = await fetch(r1.headers.get('location'), { redirect: 'manual' });
  const r3 = await fetch(r2.headers.get('location'), { redirect: 'manual', headers: { Cookie: st } });
  const s = cookieOf(r3).find(c => c.startsWith('sq_s='));
  if (r3.status !== 302 || !s) fail(`${name} не вошёл: ${r3.status}`);
  if (r3.headers.get('location') !== next) fail('после входа не туда: ' + r3.headers.get('location'));
  return s;
}

function client(cookie, origin) {
  const headers = {}; if (cookie) headers.Cookie = cookie; if (origin) headers.Origin = origin;
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers });
  const c = { ws, msgs: [], last: null, you: null, hello: null, send: o => ws.readyState === 1 && ws.send(JSON.stringify(o)) };
  ws.on('message', d => {
    const m = JSON.parse(d); c.msgs.push(m);
    if (m.t === 'hello') c.hello = m;
    if (m.t === 'state') { c.last = m; c.you = m.you; }
    if (m.t === 'you') c.you = m.you;
    if ((m.t === 'state' || m.t === 'you') && c.play) auto(c);
  });
  return new Promise(r => ws.on('open', () => setTimeout(() => r(c), 50)));
}
function auto(c) {
  const v = c.you?.match?.v; if (!v || v.over) return;
  if (v.phase === 'place' && !v.ready) return c.send({ t: 'g', a: { k: 'ready' } });
  if (v.phase === 'battle' && v.turn === 'me') { const f = [...v.theirs.shot].map((s, i) => (s === '0' ? i : -1)).filter(i => i >= 0); setTimeout(() => c.send({ t: 'g', a: { k: 'fire', i: f[Math.floor(Math.random() * f.length)] } }), 3); }
}
const me = async cookie => (await fetch(B + '/api/me', { headers: { Cookie: cookie } })).json();

// 1) стримеру вход не нужен
const g0 = await client();
if (!g0.hello?.acc || g0.hello.user) fail('hello без входа неверный');

// 2) подделанная кука и чужой сайт не дают пользователя
const kS = await login('kometa', '/');
const forged = kS.replace(/.$/, c => (c === 'A' ? 'B' : 'A'));
if ((await client(forged)).hello.user) fail('поддельная кука прошла');
if ((await client(kS, 'https://evil.example')).hello.user) fail('чужой сайт подключился от имени стримера');

if ((await client(kS)).hello.user?.name !== 'Kometa') fail('настоящая кука не узнана');

// 3) стример без входа создаёт турнир, зрители входят через Twitch, один гость
const host = g0;
host.send({ t: 'create', name: 'kometa', game: 'sea' }); await wait(150);
const cr = host.msgs.find(m => m.t === 'created') || fail('турнир не создан');
host.send({ t: 'host', room: cr.room, key: cr.key }); await wait(100);
if (!host.last.pub.acc) fail('баллы не включены в турнире');

const vS = await login('vlad', `/p/${cr.room}?join=1`), mS = await login('mira', `/p/${cr.room}?join=1`);
const a = await client(vS), b = await client(mS), gst = await client();
a.send({ t: 'join', room: cr.room }); b.send({ t: 'join', room: cr.room }); gst.send({ t: 'join', room: cr.room, nick: 'gost' });
await wait(200);
const ja = a.msgs.find(m => m.t === 'joined');
if (ja?.nick !== 'Vlad') fail('ник не из Twitch: ' + ja?.nick);
// повторный вход тем же профилем с другого устройства = тот же игрок
const a2 = await client(vS); a2.send({ t: 'join', room: cr.room }); await wait(150);
if (a2.msgs.find(m => m.t === 'joined')?.id !== ja.id) fail('второе устройство создало второго игрока');
a2.ws.close();
// гость вошёл через Twitch и остался тем же игроком
const zS = await login('zoya', `/p/${cr.room}?join=1`);
const z = await client(); z.send({ t: 'join', room: cr.room, nick: 'zoya_guest' }); await wait(120);
const zt = z.msgs.find(m => m.t === 'joined'); z.ws.close(); await wait(50);
const z2 = await client(zS); z2.send({ t: 'join', room: cr.room, token: zt.token }); await wait(150);
const zj = z2.msgs.find(m => m.t === 'joined');
if (zj?.id !== zt.id || zj.nick !== 'Zoya') fail('гость не превратился в профиль: ' + JSON.stringify(zj));
const pl = host.last.pub.players;
console.log('игроки:', pl.map(p => p.nick + (p.tw ? '(tw)' : '')).join(', '));

host.send({ t: 'bots', n: 5 }); await wait(100);
for (const c of [a, b, gst, z2]) { c.play = true; auto(c); }
host.send({ t: 'start' }); await wait(200);
while (host.last.pub.phase === 'running') await wait(100);
host.send({ t: 'final' }); await wait(100);
host.play = true; auto(host);
while (host.last.pub.phase === 'final') await wait(100);
await wait(800); // начисления пишутся в базу асинхронно

const p = host.last.pub, nm = id => p.players.find(x => x.id === id)?.nick || id;
console.log('чемпион:', nm(p.champion), '| финал:', p.winner === 'host' ? 'стример' : nm(p.winner));
console.log('больше всех баллов:', p.top.map(t => `${t.name} ${t.pts}`).join(', '));
if (p.top.some(t => ['gost'].includes(t.name) || !['Vlad', 'Mira', 'Zoya'].includes(t.name))) fail('в топе гость или бот');

// баллы сходятся с журналом, гость ничего не получил
const P = p.points;
for (const [cookie, who, c] of [[vS, 'Vlad', a], [mS, 'Mira', b], [zS, 'Zoya', z2]]) {
  const d = (await me(cookie)).data;
  const sum = d.history.reduce((s, h) => s + h.delta, 0);
  const got = c.you.pts?.got;
  console.log(`${who}: в профиле ${d.user.balance}, в журнале ${sum}, за турнир ${got}, статус ${c.you.st} | ${d.history.map(h => `${h.reason} +${h.delta} (${h.channel})`).join(', ')}`);
  if (d.user.balance !== sum || sum !== got) fail(`${who}: баланс, журнал и турнир не сходятся`);
  if (d.history.some(h => h.channel !== 'kometa') || d.where[0]?.channel !== 'kometa') fail(`${who}: не записано, у какого стримера заработано`);
  if (c.you.pts.bal !== sum) fail(`${who}: на экране другой баланс`);
  if (sum < P.play) fail(`${who}: нет даже баллов за участие`);
  if (c.you.st === 'won' && sum < P.play + P.champ + P.final + P.beat) fail('победитель стримера недополучил');
}
const kd = (await me(kS)).data;
if (kd.user.balance !== 0 || kd.history.length) fail('баллы у того, кто не играл: ' + JSON.stringify(kd));
if ((await (await fetch(B + '/api/me')).json()).user) fail('профиль без куки');

// выход стирает куку
const out = await fetch(B + '/auth/out?next=/', { redirect: 'manual', headers: { Cookie: vS } });
if (!cookieOf(out).some(c => c === 'sq_s=')) fail('выход не стёр куку');
// чужой next после входа не уводит на другой сайт
const r = await fetch(`${B}/auth/twitch?next=${encodeURIComponent('//evil.example')}`, { redirect: 'manual' });
nextLogin = 'x'; const r2 = await fetch(r.headers.get('location'), { redirect: 'manual' });
const r3 = await fetch(r2.headers.get('location'), { redirect: 'manual', headers: { Cookie: cookieOf(r).find(c => c.startsWith('sq_st=')) } });
if (r3.headers.get('location') !== '/') fail('открытый редирект: ' + r3.headers.get('location'));

// полная цепочка: двое живых, победитель выигрывает отбор, стример пропадает в финале → победа над стримером
const before = { V: (await me(vS)).data.user.balance, M: (await me(mS)).data.user.balance };
const h2 = await client();
h2.send({ t: 'create', name: 'mira_stream', game: 'sea' }); await wait(150);
const cr2 = h2.msgs.find(m => m.t === 'created');
h2.send({ t: 'host', room: cr2.room, key: cr2.key });
const a3 = await client(vS), b3 = await client(mS);
a3.send({ t: 'join', room: cr2.room }); b3.send({ t: 'join', room: cr2.room }); await wait(150);
a3.play = b3.play = true;
h2.send({ t: 'start' }); await wait(150);
while (h2.last.pub.phase === 'running') await wait(100);
h2.send({ t: 'final' }); await wait(150);
h2.ws.close(); // стример ушёл: через 3 с (тестовый режим) победа чемпиону
const cw = [a3, b3].find(c => c.you.st === 'match') || fail('чемпион не в финале');
const t0 = Date.now(); while (cw.you.st === 'match' && Date.now() - t0 < 10000) await wait(100);
await wait(600);
const champ = cw === a3 ? 'V' : 'M', loser = champ === 'V' ? 'M' : 'V';
const after = { V: (await me(vS)).data.user.balance, M: (await me(mS)).data.user.balance };
const gotC = after[champ] - before[champ], gotL = after[loser] - before[loser];
const want = P.play + P.win + P.champ + P.final + P.beat;
console.log(`цепочка: чемпион +${gotC} (ждали ${want}), проигравший +${gotL} (ждали ${P.play}), статус чемпиона ${cw.you.st}`);
if (cw.you.st !== 'won' || gotC !== want || gotL !== P.play) fail('цепочка баллов посчитана неверно');

// рейтинг и публичный профиль
const champLogin = champ === 'V' ? 'vlad' : 'mira', champCookie = champ === 'V' ? vS : mS;
const top = await (await fetch(`${B}/api/top?p=month`, { headers: { Cookie: champCookie } })).json();
console.log('рейтинг за месяц:', top.rows.map(r => `${r.name} ${r.pts}`).join(', '), '| я:', JSON.stringify(top.me));
if (top.rows[0].login !== champLogin || top.me.place !== 1 || top.rows.some((r, i) => i && r.pts > top.rows[i - 1].pts)) fail('рейтинг неверный');
if ((await (await fetch(`${B}/api/top?p=evil`)).json()).p !== 'month') fail('неизвестный период не сброшен на месяц');
if ((await (await fetch(`${B}/api/top?p=year`)).json()).rows.length !== top.rows.length) fail('годовой рейтинг не совпал с месячным в первый день');
const pub = await (await fetch(`${B}/api/u/${champLogin}`)).json();
console.log('публичный профиль:', JSON.stringify(pub.stats), JSON.stringify(pub.periods));
if (pub.stats.beat !== 1 || pub.stats.champs < 1 || pub.periods.month.place !== 1 || pub.user.id !== undefined) fail('публичный профиль неверный');
for (const bad of ['nobody', '..%2Fetc', 'a'.repeat(30)]) if ((await fetch(`${B}/api/u/${bad}`)).status !== 404) fail('несуществующий профиль не 404: ' + bad);
for (const pg of ['/top', '/top?p=half', `/u/${champLogin}`, '/me']) if ((await fetch(B + pg)).status !== 200) fail('страница не открылась: ' + pg);

// дневной лимит: больше 300 за сутки не начисляется
const { openStore, DAY_CAP } = await import('../store.js');
const st = await openStore(null);
const u = await st.user({ id: 'cap', login: 'cap', name: 'Cap' });
const t = await st.startTour({ channel: 'x', code: 'AAAAA', game: 'sea', humans: 2 });
await st.award('x', t, [{ user: u.id, delta: 250, why: 'a' }]);
const [c1] = await st.award('x', t, [{ user: u.id, delta: 100, why: 'b' }]);
const [c2] = await st.award('x', t, [{ user: u.id, delta: 10, why: 'c' }]);
console.log(`лимит: после 250+100+10 баланс ${c2.balance}, вторая начислила ${c1.given}, третья ${c2.given}`);
if (c1.balance !== DAY_CAP || c1.given !== 50 || !c1.capped || c2.given !== 0 || c2.balance !== DAY_CAP) fail('дневной лимит не работает');

console.log('ВСЁ ОК'); srv.kill(); fake.close(); process.exit(0);
