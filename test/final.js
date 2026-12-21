// Два живых игрока без ботов: победитель выходит в финал к стримеру. Плюс проверка ухода со связи.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
const PORT = 8125;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1' }, stdio: 'inherit' });
const wait = ms => new Promise(r => setTimeout(r, ms));
const fail = m => { console.error('ПРОВАЛ:', m); srv.kill(); process.exit(1); };
setTimeout(() => fail('таймаут'), 60000);
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/healthz`)).ok) break; } catch {} await wait(150); }
function client() {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const c = { ws, msgs: [], last: null, play: true, send: o => ws.readyState === 1 && ws.send(JSON.stringify(o)) };
  ws.on('message', d => { const m = JSON.parse(d); c.msgs.push(m); if (m.t === 'state' || (m.t === 'you' && c.last)) { c.last = m.t === 'state' ? m : { ...c.last, you: m.you }; if (c.play) auto(c, c.last); } });
  return new Promise(r => ws.on('open', () => r(c)));
}
function auto(c, m) {
  const v = m.you?.match?.v; if (!v || v.over) return;
  if (v.phase === 'place' && !v.ready) return c.send({ t: 'g', a: { k: 'ready' } });
  if (v.phase === 'battle' && v.turn === 'me') { const f = [...v.theirs.shot].map((s, i) => s === '0' ? i : -1).filter(i => i >= 0); setTimeout(() => c.send({ t: 'g', a: { k: 'fire', i: f[Math.floor(Math.random() * f.length)] } }), 3); }
}
const st = c => c.last?.you?.st;

// 1) честный финал с живым чемпионом
let h = await client(); h.send({ t: 'create', name: 'kometa' }); await wait(150);
let cr = h.msgs.find(m => m.t === 'created'); h.send({ t: 'host', room: cr.room, key: cr.key });
let a = await client(), b = await client();
a.send({ t: 'join', room: cr.room, nick: 'vlad' }); b.send({ t: 'join', room: cr.room, nick: 'mira' }); await wait(150);
h.send({ t: 'start' }); await wait(150);
while (h.last.pub.phase === 'running') await wait(50);
const champ = st(a) === 'champ' ? a : b, loser = champ === a ? b : a;
console.log('статусы после отбора:', st(champ), st(loser));
if (st(champ) !== 'champ' || st(loser) !== 'out') fail('неверные статусы после отбора');
h.send({ t: 'final' }); await wait(80);
if (st(champ) !== 'match' || !champ.last.you.match.final) fail('чемпион не попал в финал');
while (h.last.pub.phase === 'final') await wait(50);
console.log('после финала:', st(champ), '| победил', h.last.pub.winner === 'host' ? 'стример' : 'зритель');
if (!['won', 'lostfinal'].includes(st(champ))) fail('нет итога у чемпиона');

// 2) игрок пропал посреди боя: через 3 с (в тестовом режиме) победа сопернику
h = await client(); h.send({ t: 'create', name: 'kometa' }); await wait(150);
cr = h.msgs.find(m => m.t === 'created'); h.send({ t: 'host', room: cr.room, key: cr.key });
a = await client(); b = await client();
a.send({ t: 'join', room: cr.room, nick: 'vlad' }); b.send({ t: 'join', room: cr.room, nick: 'mira' }); await wait(150);
a.play = false; b.play = false;
h.send({ t: 'start' }); await wait(150);
a.send({ t: 'g', a: { k: 'ready' } }); b.send({ t: 'g', a: { k: 'ready' } }); await wait(100);
a.ws.close();
const t0 = Date.now();
while (h.last.pub.phase === 'running') await wait(100);
await wait(100);
console.log(`ушедший проиграл через ${((Date.now() - t0) / 1000).toFixed(1)} с, статус оставшегося: ${st(b)}`);
if (st(b) !== 'champ') fail('оставшийся не выиграл по неявке');

// 3) мусорные сообщения не роняют сервер
const z = await client();
for (const junk of ['{', '[]', 'null', '{"t":"g","a":{"k":"fire","i":"x"}}', '{"t":"g","a":null}', '{"t":"g","a":{"k":"in","d":1,"a":"NaN"}}', '{"t":"game","id":"__proto__"}', '{"t":"join","room":123}', JSON.stringify({ t: 'create', name: 'x', game: 'toString' }), JSON.stringify({ t: 'create', name: 'x'.repeat(5000) })]) z.ws.send(junk);
await wait(300);
const ok = await fetch(`http://localhost:${PORT}/healthz`).then(r => r.text());
if (ok !== 'ok') fail('сервер упал на мусоре');
console.log('ВСЁ ОК'); srv.kill(); process.exit(0);
