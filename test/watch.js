// Болельщики: вылетевший и опоздавший смотрят любой матч без секретов, выбор любимчика один, угадавший получает баллы.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
const PORT = 8139, B = `http://localhost:${PORT}`, wait = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1', SQ_DEV_LOGIN: '1', DATABASE_URL: '' }, stdio: ['ignore', 'ignore', 'inherit'] });
const fail = m => { console.error('ПРОВАЛ:', m); srv.kill(); process.exit(1); }, ok = (c, m) => { if (!c) fail(m); };
setTimeout(() => fail('таймаут'), 120000);
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }
const login = async n => (await fetch(`${B}/auth/dev?name=${n}&next=/`, { redirect: 'manual' })).headers.getSetCookie().map(c => c.split(';')[0]).find(c => c.startsWith('sq_s='));
// play=false: игрок ничего не делает, за него ходит таймер
async function cli(name, play = true) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers: { Origin: B, ...(name ? { Cookie: await login(name) } : {}) } });
  const c = { name, msgs: [], looks: [], rt: 0, send: o => ws.send(JSON.stringify(o)), pts: 0 };
  ws.on('message', d => {
    const m = JSON.parse(d); c.msgs.push(m);
    if (m.t === 'state') { c.pub = m.pub; c.you = m.you; } if (m.t === 'you') c.you = m.you;
    if (m.t === 'look') c.looks.push(m.match); if (m.t === 'rt') c.rt++;
    const v = c.you?.match?.v; if (!v || v.over || !play || c.hold) return;
    if (v.phase === 'place' && !v.ready) c.send({ t: 'g', a: { k: 'ready' } });
    if (v.phase === 'battle' && v.turn === 'me') { const i = v.theirs.shot.indexOf('0'); if (i >= 0) c.send({ t: 'g', a: { k: 'fire', i } }); }
  });
  await new Promise(r => ws.on('open', r)); return c;
}
async function until(f, ms, w) { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return; await wait(60); } fail('не дождался: ' + w); }
const host = await cli('boss'); host.send({ t: 'create', chan: 1, game: 'sea' });
await until(() => host.msgs.some(m => m.t === 'created'), 5000, 'турнир');
host.send({ t: 'host', room: host.msgs.find(m => m.t === 'created').room });
const P = []; for (const n of ['a1', 'b2', 'c3', 'd4', 'e5']) { const c = await cli(n); c.send({ t: 'join', chan: 'boss' }); P.push(c); }
await until(() => host.pub?.players.length === 5, 4000, 'пятеро');
for (const p of P) p.hold = true;
host.send({ t: 'start' }); await until(() => host.pub.phase === 'running', 3000, 'старт');
const late = await cli('late'), guest = await cli(null); late.send({ t: 'join', chan: 'boss' }); guest.send({ t: 'watch', chan: 'boss' });
await until(() => late.you?.st === 'late' && guest.pub, 3000, 'опоздавший');
const lives = late.pub.rounds.flatMap(r => r.n.filter(n => n.m));
ok(lives.length >= 1, 'нет идущих матчей');
for (const c of [late, guest]) c.send({ t: 'look', m: lives[0].m });
await until(() => late.looks.length && guest.looks.length, 3000, 'показ матча');
const raw = JSON.stringify(late.looks);
ok(!raw.includes('ships') && !raw.includes('hand') && late.looks[0].v.boards, 'болельщику виден секрет: ' + raw.slice(0, 300));
// играющий подсматривать не может
const busy = P.find(p => p.you.st === 'match'); busy.send({ t: 'look', m: lives[0].m }); await wait(300);
ok(!busy.looks.length, 'игрок в матче подсмотрел чужой');
for (const v of [null, 5, {}, 'нет такого', '__proto__']) late.send({ t: 'look', m: v });
late.send({ t: 'look', m: lives[0].m });
console.log('матч видят опоздавший и гость, корабли скрыты, играющий подсмотреть не может');
// болеть: сам в игре нельзя, выбор один
busy.send({ t: 'fan', id: P[0].you.id }); await wait(200);
ok(busy.msgs.some(m => m.t === 'err' && m.e.includes('сам ещё в игре')), 'играющий выбрал любимчика');
const second = await cli('late2'), third = await cli('late3'); for (const c of [second, third]) c.send({ t: 'join', chan: 'boss' });
await until(() => second.you?.st === 'late' && third.you?.st === 'late', 3000, 'ещё двое');
const F = [late, second, third], fans = ['a1', 'b2', 'c3'].map(n => P.find(p => p.name === n));
F.forEach((f, i) => f.send({ t: 'fan', id: fans[i].you.id }));
await until(() => F.every(f => f.you.fan), 3000, 'выбор');
late.send({ t: 'fan', id: fans[1].you.id }); await wait(200);
ok(late.you.fan === fans[0].you.id, 'выбор поменялся');
ok(host.pub.players.find(p => p.id === fans[0].you.id).f === 1, 'игрок не видит, что за него болеют');
for (const p of P) { p.hold = false; p.send({ t: 'g', a: { k: 'ready' } }); }
const n0 = late.looks.length;
await until(() => late.looks.length > n0 + 3 && late.looks.at(-1).id === lives[0].m, 30000, 'ходы в показе');
await until(() => ['champ', 'done'].includes(host.pub.phase), 90000, 'отбор'); await wait(600);
const champ = host.pub.champion;
for (const f of F) { const got = f.you.pts?.got || 0, win = f.you.fan === champ; ok(got === (win ? 10 : 0), `${f.name}: баллов ${got}, угадал ${win}`); }
console.log('болеть можно за одного, угадавший победителя получил 10 баллов, остальные 0');
// танки: живая картинка идёт и болельщику
host.send({ t: 'reset' }); await wait(200); host.send({ t: 'game', id: 'tanks' }); host.send({ t: 'start' });
await until(() => host.pub.phase === 'running', 3000, 'танки');
guest.send({ t: 'look', m: host.pub.rounds.flatMap(r => r.n).find(n => n.m).m }); const r0 = guest.rt; await wait(1500);
ok(guest.rt - r0 > 10, 'танки болельщику не идут: ' + (guest.rt - r0));
guest.send({ t: 'look', m: null }); await wait(200); const r1 = guest.rt; await wait(500);
ok(guest.rt === r1, 'показ не выключился');
console.log('танки идут болельщику живьём и выключаются'); console.log('ВСЁ ОК'); srv.kill(); process.exit(0);
