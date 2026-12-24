// Каждая игра целиком: стример, 7 ботов и 2 живых игрока, которые ходят наугад, плюс финал со стримером.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const PORT = 8131;
const only = process.argv[2];
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1' }, stdio: 'inherit' });
const wait = ms => new Promise(r => setTimeout(r, ms));
const fail = m => { console.error('ПРОВАЛ:', m); srv.kill(); process.exit(1); };
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/healthz`)).ok) break; } catch {} await wait(150); }

function client() {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const c = { ws, last: null, you: null, msgs: [], rt: 0, send: o => ws.readyState === 1 && ws.send(JSON.stringify(o)) };
  ws.on('message', d => {
    const m = JSON.parse(d); c.msgs.push(m);
    if (m.t === 'state') { c.last = m; c.you = m.you; }
    if (m.t === 'you') c.you = m.you;
    if (m.t === 'rt') c.rt++;
    if (m.t === 'state' || m.t === 'you') c.on?.(c.you);
  });
  return new Promise(r => ws.on('open', () => r(c)));
}
const g = a => ({ t: 'g', a });
const pickR = a => a[Math.floor(Math.random() * a.length)];

// «живой» игрок: делает любой разрешённый ход
function autoplay(c) {
  let tk = null;
  c.on = you => {
    const M = you?.match; if (!M || M.done) { clearInterval(tk); tk = null; return; }
    const v = M.v;
    if (M.game === 'sea') {
      if (v.phase === 'place' && !v.ready) return c.send(g({ k: 'ready' }));
      if (v.phase === 'battle' && v.turn === 'me') { const f = [...v.theirs.shot].map((s, i) => (s === '0' ? i : -1)).filter(i => i >= 0); setTimeout(() => c.send(g({ k: 'fire', i: pickR(f) })), 3); }
    } else if (M.game === 'durak') {
      if (!v.act) return;
      setTimeout(() => { if (v.play.length && Math.random() < 0.85) c.send(g({ k: 'card', c: pickR(v.play) })); else if (v.canTake) c.send(g({ k: 'take' })); else if (v.canClose) c.send(g({ k: 'close' })); else if (v.play.length) c.send(g({ k: 'card', c: v.play[0] })); }, 3);
    } else if (M.game === 'chess') {
      if (v.me && v.moves.length) setTimeout(() => c.send(g({ k: 'move', m: pickR(v.moves) })), 3);
    } else if (M.game === 'fight') {
      if (!tk) { c.send(g({ k: 'look', c: 3 })); tk = setInterval(() => { c.send(g(Math.random() < 0.5 ? { k: 'mv', d: pickR([1, 1, 1, 0, 2, 4]) } : { k: 'hit', h: Math.random() < 0.4 ? 1 : 0 })); }, 90); }
    } else if (M.game === 'tanks') {
      if (!tk) { let d = 0; tk = setInterval(() => { d = 1 - d; c.send(g({ k: 'in', d, a: 0 })); }, 120 + Math.random() * 200); }
    }
  };
}

async function run(game) {
  const t0 = Date.now();
  const host = await client();
  host.send({ t: 'create', name: 'kometa', game });
  await wait(150);
  const cr = host.msgs.find(m => m.t === 'created') || fail('турнир не создался');
  host.send({ t: 'host', room: cr.room, key: cr.key });
  const spec = await client(); spec.send({ t: 'watch', room: cr.room, spec: 1 });
  const a = await client(), b = await client();
  a.send({ t: 'join', room: cr.room, nick: 'vlad' }); b.send({ t: 'join', room: cr.room, nick: 'mira' });
  await wait(150);
  if (host.last.pub.game !== game) fail(`игра ${host.last.pub.game} вместо ${game}`);
  host.send({ t: 'bots', n: 7 }); await wait(100);
  autoplay(a); autoplay(b);
  host.send({ t: 'start' }); await wait(150);
  const p0 = host.last.pub;
  if (p0.phase !== 'running') fail(game + ': турнир не стартовал');
  const plan = p0.rounds.map(r => `${r.name}: ${r.n.map(n => n.p.length).join('+')}`).join(' | ');
  // соперник не должен видеть чужие карты, флот, и т. п.
  const mv = a.you.match;
  if (mv) {
    const s = JSON.stringify(mv.v);
    if (game === 'sea' && s.includes('"theirs":{"ships"')) fail('флот соперника утёк');
    if (game === 'durak' && mv.v.oppHand) fail('карты соперника утекли');
  }
  const lim = Date.now() + 240000;
  while (host.last.pub.phase === 'running') { if (Date.now() > lim) fail(game + ': отбор завис'); await wait(100); }
  const champ = host.last.pub.champion, nm = host.last.pub.players.find(p => p.id === champ)?.nick;
  host.send({ t: 'final' }); await wait(100);
  if (host.last.pub.phase !== 'final') fail(game + ': финал не начался');
  autoplay(host); host.on(host.you);
  while (host.last.pub.phase === 'final') { if (Date.now() > lim) fail(game + ': финал завис'); await wait(100); }
  const p = host.last.pub;
  if (p.phase !== 'done' || !p.winner) fail(game + ': нет победителя');
  if ((game === 'tanks' || game === 'fight') && spec.rt < 5) fail('сцена OBS не получает картинку финала танков');
  console.log(`${game.padEnd(6)} ${((Date.now() - t0) / 1000).toFixed(1)} с | ${plan} | отбор: ${nm} | финал: ${p.winner === 'host' ? 'стример' : nm} | статус a: ${a.you.st}`);
  host.send({ t: 'reset' }); await wait(150);
  if (host.last.pub.phase !== 'lobby') fail('сброс не вернул лобби');
  for (const c of [host, spec, a, b]) c.ws.close();
}

for (const game of only ? [only] : ['sea', 'durak', 'chess', 'tanks', 'fight']) await run(game);
console.log('ВСЁ ОК'); srv.kill(); process.exit(0);
