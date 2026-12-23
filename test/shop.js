// Лавка стримера: баллы зарабатываются у стримера и тратятся только у него, покупки, тираж, двойной клик, возврат.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const PORT = 8136, B = `http://localhost:${PORT}`, ORIGIN = B;
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv;
const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill(); process.exit(1); };
const ok = (c, m) => { if (!c) fail(m); };
setTimeout(() => fail('таймаут'), 150000);
srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1', SQ_DEV_LOGIN: '1', DATABASE_URL: '' }, stdio: ['ignore', 'inherit', 'inherit'] });
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }

async function login(name) {
  const r = await fetch(`${B}/auth/dev?name=${name}&next=/`, { redirect: 'manual' });
  const c = (r.headers.getSetCookie?.() || []).map(x => x.split(';')[0]).find(x => x.startsWith('sq_s='));
  ok(c, name + ' не вошёл'); return c;
}
const api = (path, cookie, opt = {}) => fetch(B + path, { ...opt, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(opt.headers || {}) } });
const post = (path, cookie, body, origin = ORIGIN) => api(path, cookie, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) } });
const J = async r => ({ status: r.status, ...(await r.json()) });

// игрок через живую связь: готов сразу, стреляет по порядку
function player(cookie, msg) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers: { Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) } });
  const c = { msgs: [], you: null, pub: null, send: o => ws.send(JSON.stringify(o)), close: () => ws.close() };
  ws.on('message', d => {
    const m = JSON.parse(d); c.msgs.push(m);
    if (m.t === 'state') { c.pub = m.pub; c.you = m.you; }
    if (m.t === 'you') c.you = m.you;
    const v = c.you?.match?.v;
    if (!v || v.over) return;
    if (v.phase === 'place' && !v.ready) c.send({ t: 'g', a: { k: 'ready' } });
    if (v.phase === 'battle' && v.turn === 'me') { const i = v.theirs.shot.indexOf('0'); if (i >= 0) c.send({ t: 'g', a: { k: 'fire', i } }); }
  });
  return new Promise(r => ws.on('open', () => { if (msg) c.send(msg); r(c); }));
}
async function until(f, ms = 60000, what = '') { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return; await wait(200); } fail('не дождался: ' + what); }

const gena = await login('gena'), vova = await login('vova'), lena = await login('lena'), ivan = await login('ivan');

// 1) турнир на канале gena: vova и lena играют, баллы пишутся каналу gena
const host = await player(gena, { t: 'create', chan: 1, game: 'sea' });
await until(() => host.msgs.some(m => m.t === 'created'), 5000, 'турнир создан');
const room = host.msgs.find(m => m.t === 'created').room;
host.send({ t: 'host', room });
const v1 = await player(vova, { t: 'join', chan: 'gena' }), l1 = await player(lena, { t: 'join', chan: 'gena' });
await until(() => host.pub?.players?.length === 2, 5000, 'двое в лобби');
host.send({ t: 'start' });
await until(() => host.pub?.phase === 'champ' || host.pub?.phase === 'done', 90000, 'отбор');
await wait(500);
let sv = await J(await api('/api/shop/gena', vova)), sl = await J(await api('/api/shop/gena', lena));
const win = sv.me.here > sl.me.here ? [vova, 'vova', sv.me.here] : [lena, 'lena', sl.me.here], lose = win[0] === vova ? [lena, 'lena', sl.me.here] : [vova, 'vova', sv.me.here];
ok(win[2] === 75 && lose[2] === 10, `баллы на канале не те: ${win[2]} и ${lose[2]}`);
console.log(`турнир на канале: ${win[1]} заработал ${win[2]}, ${lose[1]} ${lose[2]}`);

// 2) баллы с быстрого турнира, где стример назвался gena, в лавку gena не идут
const fake = await player(ivan, { t: 'create', name: 'gena', game: 'sea' });
await until(() => fake.msgs.some(m => m.t === 'created'), 5000, 'фейковый турнир');
const fr = fake.msgs.find(m => m.t === 'created');
fake.send({ t: 'host', room: fr.room, key: fr.key });
const v2 = await player(vova, { t: 'join', room: fr.room }), l2 = await player(lena, { t: 'join', room: fr.room });
await until(() => fake.pub?.players?.length === 2, 5000, 'двое в фейке');
fake.send({ t: 'start' });
await until(() => fake.pub?.phase === 'champ' || fake.pub?.phase === 'done', 90000, 'фейковый отбор');
await wait(500);
sv = await J(await api('/api/shop/gena', win[0]));
ok(sv.me.here === win[2], 'баллы с чужого турнира с тем же ником попали в лавку: ' + sv.me.here);
const me = await J(await api('/api/me', win[0]));
console.log('баллы с турнира под ником gena в лавку настоящего gena не попали');

// 3) товары
ok((await post('/api/studio/item', gena, { title: '', price: 10 })).status === 400, 'товар без названия');
ok((await post('/api/studio/item', gena, { title: 'x', price: 0 })).status === 400, 'товар за 0');
let r = await J(await post('/api/studio/item', gena, { title: 'Роль в Discord', descr: 'Выдам роль', price: 50, ask: 'Ник в Discord' }));
const role = r.id;
r = await J(await post('/api/studio/item', gena, { title: 'Катка со мной', price: 1000 }));
const big = r.id;
r = await J(await post('/api/studio/item', gena, { title: 'Стикер', price: 5, stock: 1 }));
const one = r.id;
r = await J(await post('/api/studio/item', gena, { title: 'Скрытый', price: 1, active: false }));
ok(r.items.length === 4, 'в студии не 4 товара');
let shop = await J(await api('/api/shop/gena'));
ok(shop.items.length === 3 && !shop.items.some(i => i.title === 'Скрытый') && shop.me === null, 'витрина показывает не то');
ok((await post('/api/studio/item', ivan, { id: role, title: 'взлом', price: 1 })).status === 400, 'чужой товар правится');
console.log('товары: проверка полей, скрытый товар не виден, чужой товар не правится');

// 4) покупки
ok((await post('/api/shop/gena/buy', win[0], { item: role, note: 'x' }, null)).status === 403, 'покупка без Origin');
ok((await post('/api/shop/gena/buy', win[0], { item: role, note: 'x' }, 'https://evil.example')).status === 403, 'покупка с чужого сайта');
ok((await post('/api/shop/gena/buy', null, { item: role, note: 'x' })).status === 401, 'покупка без входа');
ok((await J(await post('/api/shop/gena/buy', win[0], { item: role }))).error === 'Ответь на вопрос стримера', 'купил без ответа на вопрос');
ok((await J(await post('/api/shop/gena/buy', win[0], { item: big }))).error === 'Не хватает 925 баллов', 'купил без денег');
ok((await J(await post('/api/shop/gena/buy', gena, { item: role, note: 'я' }))).error === 'Свой товар купить нельзя', 'стример купил у себя');
host.msgs.length = 0;
r = await J(await post('/api/shop/gena/buy', win[0], { item: role, note: 'vova#1234' }));
ok(r.ok && r.here === win[2] - 50 && r.orders[0].status === 'new', 'покупка не прошла: ' + JSON.stringify(r));
await until(() => host.msgs.some(m => m.t === 'order'), 3000, 'панель не узнала о заявке');
ok((await J(await api('/api/me', win[0]))).data.user.balance === me.data.user.balance - 50, 'общий баланс не уменьшился');
r = await J(await post('/api/shop/gena/buy', lose[0], { item: one }));
ok(r.ok, 'стикер не купился');
ok((await J(await post('/api/shop/gena/buy', win[0], { item: one }))).error === 'Закончилось', 'тираж не сработал');
// двойной клик: на 25 баллов два товара по 20 одновременно, пройти должен один
const twenty = (await J(await post('/api/studio/item', gena, { title: 'Привет', price: 20 }))).id;
const both = await Promise.all([post('/api/shop/gena/buy', win[0], { item: twenty }), post('/api/shop/gena/buy', win[0], { item: twenty })].map(p => p.then(J)));
ok(both.filter(x => x.ok).length === 1, 'двойной клик купил дважды: ' + JSON.stringify(both.map(x => x.error || 'ok')));
shop = await J(await api('/api/shop/gena', win[0]));
ok(shop.me.here === win[2] - 70, 'остаток не тот: ' + shop.me.here);
console.log('покупки: вопрос стримеру, нехватка, тираж, свой товар, двойной клик, чужой сайт');

// 5) заявки и возврат
let st = await J(await api('/api/studio', gena));
ok(st.orders.length === 3 && st.orders[0].note === 'vova#1234', 'заявок не 3: ' + st.orders.length);
const roleOrder = st.orders.find(o => o.title === 'Роль в Discord'), hiOrder = st.orders.find(o => o.title === 'Привет');
ok((await post('/api/studio/order', ivan, { id: roleOrder.id, action: 'done' })).status === 409, 'чужой закрыл заявку');
ok((await J(await post('/api/studio/order', gena, { id: roleOrder.id, action: 'done' }))).ok, 'не закрылась');
ok((await post('/api/studio/order', gena, { id: roleOrder.id, action: 'refund' })).status === 409, 'закрытую вернули');
const before = (await J(await api('/api/top?p=month'))).rows.find(x => x.login === win[1])?.pts;
ok((await J(await post('/api/studio/order', gena, { id: hiOrder.id, action: 'refund' }))).ok, 'возврат не прошёл');
shop = await J(await api('/api/shop/gena', win[0]));
ok(shop.me.here === win[2] - 50 && shop.me.orders.find(o => o.title === 'Привет').status === 'refund', 'возврат не вернул баллы');
await wait(100);
const after = (await J(await api(`/api/u/${win[1]}`))).periods.month.pts;
ok(after === before || before === undefined, `возврат попал в рейтинг: ${before} → ${after}`);
console.log('заявки: закрыть, вернуть баллы, чужой не трогает, возврат не считается заработком');

for (const c of [host, v1, l1, fake, v2, l2]) c.close();
srv.kill();
console.log('ВСЁ ОК');
process.exit(0);
