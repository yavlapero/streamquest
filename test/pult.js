// Пульт: чужой его не видит, запуск доходит до открытых страниц и переживает проверку, закрытая игра не создаётся, незнакомец даёт трофей один раз, эфир не трогаем.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import WebSocket from 'ws';
import { cleanWorld, diffWorld, DEFAULT } from '../pult.js';
let srv; const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill('SIGKILL'); process.exit(1); }, ok = (c, m) => { if (!c) fail(m); }, wait = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => fail('таймаут'), 90000);
const bad = cleanWorld({ sky: 'x', fall: 7, board: { ru: 'а'.repeat(500) + '\u202e' }, boss: { name: {}, power: 9 }, off: ['sea', 'durak', 'chess', 'tanks', 'fight', 'zzz'], stranger: 1e9 });
ok(bad.sky === 'night' && bad.fall === 'none' && bad.board.ru.length === 90 && bad.boss.power === 1 && bad.off.length === 4 && bad.stranger === 500, 'мусор прошёл: ' + JSON.stringify(bad));
ok(cleanWorld(null).sky === 'night' && diffWorld(DEFAULT, cleanWorld({})) === '', 'пустой мир отличается от начального');
for (const f of ['overlay', 'host']) ok(!fs.readFileSync(`public/${f}.html`, 'utf8').includes('world.js'), 'пульт влияет на ' + f);
ok(!fs.readdirSync('public').some(f => /^pult.*\.(html|js)$/.test(f)), 'пульт лежит в открытой папке');

const PORT = 8172, B = `http://localhost:${PORT}`;
srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_DEV_LOGIN: '1', ADMINS: 'boss', DATABASE_URL: '' }, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 80; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }
const login = async n => (await fetch(`${B}/auth/dev?name=${n}`, { redirect: 'manual' })).headers.getSetCookie().find(c => c.startsWith('sq_s=')).split(';')[0];
const J = async (p, ck, body, origin = B) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { ...(ck ? { Cookie: ck } : {}), ...(body ? { 'Content-Type': 'application/json', Origin: origin } : {}) }, body: body && JSON.stringify(body) }); return { st: r.status, j: await r.json().catch(() => null) }; };
const boss = await login('boss'), vi = await login('viktor'), an = await login('anna'), ig = await login('igor');
for (const p of ['/pult', '/pult-ui.js', '/pult.webmanifest', '/api/pult', '/api/pult/live']) for (const ck of [null, vi]) ok((await fetch(B + p, { headers: ck ? { Cookie: ck } : {} })).status === 404, 'чужой видит ' + p);
ok((await fetch(B + '/pult', { headers: { Cookie: boss } })).status === 200, 'хозяин не вошёл');
ok((await J('/api/pult', vi, { do: 'launch', world: { sky: 'void' } })).st === 404, 'чужой запустил');
ok((await J('/api/pult', boss, { do: 'launch', world: { sky: 'void' } }, 'http://evil.test')).st === 403, 'запуск с чужого сайта');

const inbox = []; const ws = new WebSocket(`ws://localhost:${PORT}/ws`); ws.on('message', d => inbox.push(JSON.parse(d))); await new Promise(r => ws.on('open', r));
const W = { sky: 'sunset', fall: 'snow', board: { ru: 'Финал в 21:00', en: '', es: '' }, boss: { name: 'Зубарь', power: 2 }, off: ['sea'], stranger: 2 };
let r = await J('/api/pult', boss, { do: 'launch', world: W }); await wait(200);
ok(r.st === 200 && r.j.seen === 1 && r.j.n === 1 && r.j.log[0].seen === 1, 'запуск не удался: ' + JSON.stringify(r.j).slice(0, 200));
const m = inbox.find(x => x.t === 'world'); ok(m?.w.sky === 'sunset' && m.w.stranger === true && m.now, 'открытая страница не узнала');
ok((await (await fetch(B + '/world.js')).text()).includes('sunset'), 'новый посетитель видит старое');
ok((await J('/api/pult', boss, { do: 'launch', world: W })).st === 400, 'пустой запуск прошёл');
for (const t of ['заходи на casino.com', 'иди нахуй']) ok((await J('/api/pult', boss, { do: 'launch', world: { ...W, board: { ru: t } } })).st === 400, 'на табло прошло: ' + t);
ws.send(JSON.stringify({ t: 'create', name: 'x', game: 'sea' })); await wait(200);
const made = inbox.find(x => x.t === 'created'); const hs = new WebSocket(`ws://localhost:${PORT}/ws`), hi = []; hs.on('message', d => hi.push(JSON.parse(d))); await new Promise(z => hs.on('open', z));
hs.send(JSON.stringify({ t: 'host', room: made.room, key: made.key })); await wait(300);
let pub = hi.find(x => x.pub)?.pub; ok(pub && pub.game !== 'sea' && !pub.games.some(g => g.id === 'sea'), 'закрытая игра доступна');
hs.send(JSON.stringify({ t: 'game', id: 'sea' })); await wait(200); ok(hi.some(x => x.t === 'err' && /закрыта/.test(x.e)), 'закрытую игру поставили в лобби');
// стример в своей панели не получает «мир»
hi.length = 0; await J('/api/pult', boss, { do: 'launch', world: { ...W, fall: 'rain' } }); await wait(200); ok(!hi.some(x => x.t === 'world'), 'пульт дошёл до панели стримера');

ok((await J('/api/found', null, {})).st === 401, 'трофей без входа');
r = await J('/api/found', vi, {}); ok(r.st === 200 && r.j.trophy.no === 1 && r.j.trophy.supply === 2, 'первый не получил: ' + JSON.stringify(r.j));
ok((await J('/api/found', vi, {})).st === 409, 'второй трофей тому же');
ok((await J('/api/found', an, {})).j.trophy.no === 2, 'номер второго'); ok((await J('/api/found', ig, {})).st === 410, 'трофеев больше обещанного');
ok((await (await fetch(B + '/world.js')).text()).includes('"stranger":false'), 'незнакомец остался после последнего трофея');
r = await J('/api/u/viktor'); ok(r.j.trophies.some(t => t.kind === 'found' && t.tier === 3), 'трофея нет в профиле');
await J('/api/pult', boss, { do: 'launch', world: { ...W, stranger: 0 } }); await J('/api/pult', boss, { do: 'launch', world: { ...W, stranger: 10 } });
ok((await J('/api/found', vi, {})).j.trophy?.no === 1, 'новая серия не началась');

await J('/api/pult', boss, { do: 'idea', text: 'Дождь из уток' }); r = await J('/api/pult', boss); const id = r.j.ideas[0].id; ok(r.j.ideas[0].text === 'Дождь из уток', 'задумка');
r = await J('/api/pult', boss, { do: 'move', id, status: 2 }); ok(r.j.ideas[0].status === 2, 'статус'); r = await J('/api/pult', boss, { do: 'drop', id }); ok(!r.j.ideas.length, 'не убралась');
ok(r.j.road[0].ok && !r.j.road[1].ok, 'дорога считает не то: ' + JSON.stringify(r.j.road));
ok((await J('/api/pult/live', boss)).j.feed.some(f => f.k === 'found'), 'лента пустая');
console.log('доступ, запуск, закрытие игр, незнакомец, задумки и дорога работают\nВСЁ ОК'); srv.kill('SIGKILL'); process.exit(0);
