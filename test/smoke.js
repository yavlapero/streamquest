// Прогон целого турнира без браузера: стример, 7 ботов, 2 живых игрока стреляют наугад.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const PORT = 8123;
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1' }, stdio: 'inherit' });
const wait = ms => new Promise(r => setTimeout(r, ms));
const fail = m => { console.error('ПРОВАЛ:', m); srv.kill(); process.exit(1); };
setTimeout(() => fail('турнир не закончился за 90 секунд'), 90000);
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/healthz`)).ok) break; } catch {} await wait(150); }

function client(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const c = { ws, last: null, msgs: [], send: o => ws.send(JSON.stringify(o)) };
  ws.on('message', d => { const m = JSON.parse(d); c.msgs.push(m); if (m.t === 'state') c.last = m; if (m.t === 'you' && c.last) c.last = { ...c.last, you: m.you }; c.on?.(m); });
  return new Promise(r => ws.on('open', () => r(c)));
}
// живой игрок: жмёт «Готов» и стреляет в случайную свободную клетку, когда его ход
function autoplay(c, id) {
  c.on = m => {
    if (m.t !== 'state' && m.t !== 'you') return;
    const v = m.you.match?.v;
    if (!v || v.over) return;
    if (v.phase === 'place' && !v.ready) return c.send({ t: 'g', a: { k: 'ready' } });
    if (v.phase === 'battle' && v.turn === 'me') {
      const free = [...v.theirs.shot].map((s, i) => (s === '0' ? i : -1)).filter(i => i >= 0);
      setTimeout(() => c.send({ t: 'g', a: { k: 'fire', i: free[Math.floor(Math.random() * free.length)] } }), 5);
    }
  };
}

const host = await client('host');
host.send({ t: 'create', name: 'kometa' });
await wait(200);
const cr = host.msgs.find(m => m.t === 'created') || fail('турнир не создался');
host.send({ t: 'host', room: cr.room, key: cr.key });
host.send({ t: 'host', room: cr.room, key: 'неверный' });
await wait(100);
if (!host.msgs.some(m => m.t === 'err')) fail('чужой ключ стримера прошёл');
host.send({ t: 'host', room: cr.room, key: cr.key });

const a = await client('a'), b = await client('b');
a.send({ t: 'join', room: cr.room, nick: 'vlad' });
b.send({ t: 'join', room: cr.room, nick: 'vlad' }); // тот же ник: сервер должен переименовать
await wait(200);
const ja = a.msgs.find(m => m.t === 'joined'), jb = b.msgs.find(m => m.t === 'joined');
if (!ja || !jb) fail('игроки не вошли');
if (ja.nick === jb.nick) fail('одинаковые ники');
console.log('ники:', ja.nick, jb.nick);

// переподключение по токену сохраняет игрока
a.ws.close(); await wait(100);
const a2 = await client('a2');
a2.send({ t: 'join', room: cr.room, token: ja.token });
await wait(150);
if (a2.last?.you?.id !== ja.id) fail('переподключение не вернуло игрока');

// чужие команды стримера от игрока игнорируются
a2.send({ t: 'start' }); await wait(100);
if (host.last.pub.phase !== 'lobby') fail('игрок смог запустить турнир');

host.send({ t: 'bots', n: 7 }); await wait(100);
if (host.last.pub.players.length !== 9) fail('ботов не 7: ' + host.last.pub.players.length);
autoplay(a2, ja.id); autoplay(b, jb.id);
host.send({ t: 'start' }); await wait(150);
const p0 = host.last.pub;
if (p0.phase !== 'running') fail('турнир не стартовал');
console.log('сетка:', p0.rounds.map(r => `${r.name} ${r.n.length}`).join(', '));

// ни один игрок не видит чужой флот
const v = (a2.last.you.match || b.last.you.match)?.v;
if (v && JSON.stringify(v.theirs).includes('ships')) fail('флот соперника утёк');

while (host.last.pub.phase === 'running') await wait(100);
const ch = host.last.pub.champion, nm = host.last.pub.players.find(p => p.id === ch)?.nick;
console.log('отбор выиграл:', nm, '| фаза:', host.last.pub.phase);
host.send({ t: 'final' }); await wait(100);
if (host.last.pub.phase !== 'final') fail('финал не начался');
autoplay(host, 'host');
host.on({ t: 'state', ...host.last });
while (host.last.pub.phase === 'final') await wait(100);
const p = host.last.pub;
console.log('финал:', p.winner === 'host' ? 'стример отбился' : 'победил ' + nm, `| потоплено ${p.final.score[ch]}:${p.final.score.host}`);
if (p.phase !== 'done' || !p.winner) fail('нет победителя');

host.send({ t: 'reset' }); await wait(150);
if (host.last.pub.phase !== 'lobby' || host.last.pub.players.length < 9) fail('сброс сломал лобби');
console.log('ВСЁ ОК');
srv.kill(); process.exit(0);
