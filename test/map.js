// Карта: победу считает сервер, подделать и отправить дважды нельзя, ворота открываются вместе и один раз, хроника помнит первых, озеро и пещера работают.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { LEVELS, BOSSES, replay } from '../games/trek.js';
import { openStore } from '../store.js';
import { ITEMS, catchFish } from '../map.js';
import { human } from './lib/fighter.js';
import { player } from './lib/mini.js';
const play = (n, seed, e, lag) => (LEVELS[n - 1].game ? player : human)(n, seed, e, lag);
let srv; const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill('SIGKILL'); process.exit(1); }, ok = (c, m) => { if (!c) fail(m); }, wait = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => fail('таймаут'), 240000);

// 1. бой у игрока и пересчёт на сервере сходятся, а сложность растёт
ok(LEVELS.length === 20 && BOSSES.join() === '4,8,12,16,20', 'состав земли'); let easy = 0, hard = 0;
ok(new Set(LEVELS.map(l => l.kind)).size === 20 && new Set(LEVELS.map(l => l.game || l.name)).size === 20, 'уровни повторяются');
const wins = Array(21).fill(0); for (let n = 1; n <= 20; n++) for (let i = 0; i < 30; i++) for (const weak of [0, 1]) { const o = weak ? play(n, i * 77 + n, 0.4, 9) : play(n, i * 77 + n, 0.15, 6), r = replay(n, i * 77 + n, o.log); ok(r.win === o.win && r.hp === o.hp && r.ticks === o.ticks, `уровень ${n}/${i} не сошёлся`); if (!weak) wins[n] += o.win; if (weak && n < 4) easy += o.win; if (weak && n === 20) hard += o.win; }
for (let n = 1; n <= 20; n++) ok(wins[n] >= 12, `уровень ${n} почти непроходим: ${wins[n]}/30`);
ok(easy >= 72 && hard <= 9, `сложность: ${easy}/90 и ${hard}/30`);
for (const log of [null, [1], [1, 'x'], [-1, 5], [1e9, 5], Array(5000).fill(1)]) ok(!replay(1, 5, log).win && !replay(2, 5, log).win, 'мусор вместо записи победил');
let w = 0; for (let n = 1; n <= 20; n++) for (let i = 0; i < 30; i++) w += replay(n, i, []).win; ok(!w, 'победа без единого нажатия');

// 2. база: порядок, лимит в день, ворота, хроника, находки
const s = await openStore(null), mk = (n, created = '2019-01-01') => s.user({ id: 'x' + n, login: n, name: n, created }).then(u => u.id);
const [a, b, y, boss] = [await mk('anna'), await mk('boris'), await mk('new', new Date().toISOString()), await mk('boss')]; let k = 0; const win = (u, n, hp = 80, goal = 9, admin = false, non = 'n' + k++) => s.trekWin(u, n, hp, non, goal, admin);
ok((await win(a, 3)).error, 'перепрыгнул соперников'); let r = await win(boss, 1, 80, 9, true); ok(r.counted && !r.first, 'создатель занял первое место в хронике');
r = await win(a, 1, 20); ok(r.stars === 1 && r.fresh && r.first && r.counted, 'первая победа: ' + JSON.stringify(r)); r = await win(a, 1, 99); ok(r.stars === 3 && !r.fresh && !r.first, 'переигровка');
ok((await win(a, 1, 50)).stars === 2 && (await s.mapMe(a)).stars[1] === 3, 'звёзды уменьшились'); ok((await win(a, 1, 50, 9, false, 'n1')).error, 'один бой засчитан дважды');
await win(a, 2); r = await win(a, 3); ok(r.counted, 'пятый бой дня'); r = await win(a, 4); ok(!r.counted && r.why === 'day' && r.key && r.first, 'лимит, ключ, первый: ' + JSON.stringify(r)); ok(!(await win(a, 4)).key, 'второй ключ за того же босса');
r = await win(y, 1); ok(!r.counted && r.why === 'young', 'свежий аккаунт двигает ворота'); ok((await s.gate()).total === 6, 'счёт ворот: ' + (await s.gate()).total);
r = await win(b, 1); ok(!r.first, 'два первых'); r = await win(b, 2); ok(!r.opened, 'рано'); const both = await Promise.all([win(b, 3), win(boss, 2, 80, 9, true)]); ok(both.filter(x => x.opened).length === 1, 'ворота открылись не один раз');
r = await win(b, 4); ok(!r.counted && r.why === 'open' && !r.first, 'после открытия счёт идёт дальше'); const g = await s.gate(), wd = await s.mapWorld(); ok(g.opened_at && g.goal === 9 && g.people === 3 && wd.helpers[0].name === 'anna' && wd.chron.some(c => c.key === 'gate:1'), 'хроника ворот');
let bag = await s.bag(a); ok(bag.achs.find(x => x.key === 'gate').got && bag.achs.find(x => x.key === 'boss1').got && bag.items.find(x => x.key === 'key').n === 1, 'инвентарь'); ok(!(await s.bag(y)).achs.find(x => x.key === 'gate').got, 'чужая заслуга');
ok(bag.items.filter(x => x.secret && !x.got).every(x => !x.title && !x.icon && !/watcher|stone/.test(x.key)), 'секретная находка выдала себя');
ok((await s.fish(a, 0)).cast && (await s.fish(a, 0)).wait, 'удочка'); ok((await s.mapMe(a)).lake.left > 0, 'время до улова');
const seen = {}; for (let i = 0; i < 20000; i++) { const f = catchFish(Math.random()); seen[f] = (seen[f] || 0) + 1; } ok(ITEMS.filter(i => i.w).every(i => Math.abs(seen[i.key] / 200 - i.w) < 1.6), 'шансы улова: ' + JSON.stringify(seen));
r = await s.cave(a); ok(r.n === 1 && !r.gift && (await s.cave(a)).again, 'пещера отвечает раз в день');
const ex = await s.exportMe(a); ok(ex.map.length === 4 && ex.items.length === 1 && ex.chronicle.length === 2, 'выгрузка'); await s.erase(a); const w2 = await s.mapWorld(); ok(w2.chron.find(c => c.key === 'first:1').deleted && !w2.helpers.some(h => h.name === 'anna') && !w2.camp.some(h => h.name === 'anna'), 'следы удалённого');

// 3. через сервер
const PORT = 8173, B = `http://localhost:${PORT}`;
srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_DEV_LOGIN: '1', ADMINS: 'boss', DATABASE_URL: '', SQ_FISH_MIN: '0' }, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 80; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }
const login = async n => (await fetch(`${B}/auth/dev?name=${n}`, { redirect: 'manual' })).headers.getSetCookie().find(c => c.startsWith('sq_s=')).split(';')[0];
const J = async (p, ck, body, origin = B) => { const x = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { ...(ck ? { Cookie: ck } : {}), ...(body ? { 'Content-Type': 'application/json', Origin: origin } : {}) }, body: body && JSON.stringify(body) }); return { st: x.status, j: await x.json().catch(() => null) }; };
const vi = await login('viktor'), an = await login('anna'), bs = await login('boss');
for (const f of ['/map', '/trek.js', '/fight-demo.js']) ok((await fetch(B + f)).status === 200, 'нет ' + f);
ok(!/node:|process\./.test(await (await fetch(B + '/trek.js')).text() + await (await fetch(B + '/fight-demo.js')).text()), 'в браузер ушёл серверный код');
const inbox = [], ws = new WebSocket(`ws://localhost:${PORT}/ws`); ws.on('message', d => inbox.push(JSON.parse(d))); await new Promise(z => ws.on('open', z)); ws.send('{"t":"map"}');
const fight = async (n, ck, forge = {}) => { const t = (await J('/api/trek/ticket?n=' + n, ck)).j; let o = play(n, t.seed, 0.1, 5); for (let i = 0; !o.win && i < 40; i++) { Object.assign(t, (await J('/api/trek/ticket?n=' + n, ck)).j); o = play(n, t.seed, 0.1, 5); } return { ...t, log: o.log, ticks: o.ticks, ...forge }; };
await J('/api/pult', bs, { do: 'launch', world: { gate: 2 } });
const f1 = await fight(1, vi); ok((await J('/api/trek/win', vi, f1)).j.error.includes('Слишком быстро'), 'победа быстрее самого боя'); await wait(f1.ticks * 30);
ok((await J('/api/trek/win', null, f1)).st === 401 && (await J('/api/trek/win', vi, f1, 'http://evil.test')).st === 403, 'чужой вход');
for (const bad of [{ seed: f1.seed + 1 }, { n: 20 }, { log: [] }, { sig: 'x' }, { at: f1.at - 60000 }]) ok((await J('/api/trek/win', vi, { ...f1, ...bad })).st === 400, 'подделка прошла: ' + JSON.stringify(bad));
let q = await J('/api/trek/win', vi, f1); ok(q.st === 200 && q.j.counted && q.j.gate.total === 1 && q.j.chron.length === 1, 'победа не засчитана: ' + JSON.stringify(q.j)); ok((await J('/api/trek/win', vi, f1)).st === 409 && (await J('/api/trek/win', an, f1)).st === 409, 'запись использована дважды');
await wait(100); ok(inbox.some(m => m.t === 'trek' && m.who === 'viktor' && m.gate.total === 1), 'открытая карта не узнала');
const f2 = await fight(1, an); await wait(f2.ticks * 30); q = await J('/api/trek/win', an, f2); ok(q.j.opened && q.j.gate.opened, 'ворота не открылись'); await wait(100); ok(inbox.some(m => m.open), 'про открытие никто не узнал');
q = await J('/api/trek/fish', vi, {}); ok(q.j.cast, 'удочка'); q = await J('/api/trek/fish', vi, {}); ok(ITEMS.some(i => i.key === q.j.got) && q.j.me.items[q.j.got] === 1, 'улов'); ok((await J('/api/trek/cave', vi, {})).j.text.includes('дышит'), 'пещера');
ok((await J('/api/trek')).j.me === null && (await J('/api/pult', bs)).j.gate.total === 2, 'гость и пульт');
console.log('пересчёт боя, ворота, хроника, находки и защита от подделок работают\nВСЁ ОК'); srv.kill('SIGKILL'); process.exit(0);
