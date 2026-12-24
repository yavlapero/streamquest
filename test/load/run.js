// Нагрузка: ROOMS турниров по PLAYERS зрителей играют морской бой, раз в 5 секунд снимаем метрики сервера.
// node test/load/run.js [rooms] [players] [game]
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
const ROOMS = +process.argv[2] || 50, PL = +process.argv[3] || 20, GAME = process.argv[4] || 'sea';
const PORT = 8170, B = `http://localhost:${PORT}`, KEY = 'loadtest';
const wait = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATABASE_URL: '', METRICS_KEY: KEY }, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }
let lat = [], sent = new Map();
function client(onMsg) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const c = { send: o => ws.readyState === 1 && ws.send(JSON.stringify(o)), ws };
  ws.on('message', d => onMsg(JSON.parse(d), c));
  ws.on('error', () => {});
  return new Promise(r => ws.on('open', () => r(c)));
}
const rooms = [];
for (let r = 0; r < ROOMS; r++) {
  let created;
  const host = await client((m, c) => { if (m.t === 'created') created = m; });
  host.send({ t: 'create', name: 'load' + r, game: GAME });
  while (!created) await wait(5);
  host.send({ t: 'host', room: created.room, key: created.key });
  for (let p = 0; p < PL; p++) {
    let you = null;
    await client((m, c) => {
      if (m.t === 'state') you = m.you; if (m.t === 'you') you = m.you;
      const v = you?.match?.v; if (!v || v.over) return;
      if (GAME === 'sea') {
        if (v.phase === 'place' && !v.ready) c.send({ t: 'g', a: { k: 'ready' } });
        if (v.phase === 'battle' && v.turn === 'me' && !c.wait) {
          c.wait = true; const t0 = Date.now();
          setTimeout(() => { const f = [...v.theirs.shot].map((s, i) => s === '0' ? i : -1).filter(i => i >= 0); c.send({ t: 'g', a: { k: 'fire', i: f[Math.floor(Math.random() * f.length)] } }); c.t0 = Date.now(); setTimeout(() => (c.wait = false), 50); }, 400 + Math.random() * 800);
        }
      }
    }).then(c => c.send({ t: 'join', room: created.room, nick: `p${r}_${p}` }));
  }
  rooms.push({ host, code: created.room });
}
console.log(`подключено: ${ROOMS} турниров × ${PL} = ${ROOMS * PL} зрителей`);
await wait(1500);
for (const r of rooms) r.host.send({ t: 'start' });
const t0 = Date.now();
for (let i = 0; i < 8; i++) {
  await wait(5000);
  const m = await (await fetch(`${B}/api/metrics?key=${KEY}`)).json();
  const t = Date.now(); const ping = await fetch(B + '/healthz').then(() => Date.now() - t);
  console.log(`${Math.round((Date.now() - t0) / 1000)}с · соед ${m.conns} · матчей ${m.matches} · цикл p99 ${m.loopP99ms} мс max ${m.loopMaxMs} · такт ср ${m.tickAvgMs} max ${m.tickMaxMs} мс · вход ${m.msgInPerS}/с выход ${m.msgOutPerS}/с · ${m.mbOut} МБ · память ${m.rssMb} МБ · http ${ping} мс`);
}
srv.kill(); process.exit(0);
