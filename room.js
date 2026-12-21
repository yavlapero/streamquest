// Турнир: лобби, сетка на выбывание, матчи, финал со стримером.
// Сервер хранит флоты и решает всё сам: клиенту уходит только то, что ему положено видеть.
import { randomInt } from 'node:crypto';
import { fleet, fire, pick, freeCells, SHIPS, shotStr, tally } from './game.js';

const AB = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ab = 'abcdefghijkmnpqrstuvwxyz23456789';
export const rid = (n, a = ab) => Array.from({ length: n }, () => a[randomInt(a.length)]).join('');

export const PLACE_MS = 12000;   // на расстановку
export const TURN_MS = 15000;    // на выстрел
const FAST = !!process.env.SQ_FAST; // ускоренный режим только для тестов
const OFFLINE_TURN_MS = FAST ? 500 : 4000;   // если игрок отвалился, его ход проходит быстро
const FORFEIT_MS = FAST ? 3000 : 45000;      // столько ждём вернувшегося, потом засчитываем поражение
const BOT_MS = FAST ? [15, 15] : [650, 650]; // пауза бота перед выстрелом
export const MAX_PLAYERS = 64;

const BOT_NICKS = ['night_owl', 'kira.exe', 'борщ77', 'mira', 'kot_v_kedah', 'seryoga_gg', 'lampa', 'zefir', 'pixel_ded', 'rina', 'moroz', 'jokerok', 'полтергейст', 'syrnik', 'fox_on_fire', 'tapok', 'gvozd', 'buba', 'limon4ik', 'darkhleb', 'oduvan', 'shum', 'anna_k', 'vasya2k', 'tihiy', 'moon_cat', 'kolobok', 'sputnik', 'ezhik', 'barsik', 'pelmen', 'tuman'];

const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const roundName = n => ({ 1: 'Финал зрителей', 2: 'Полуфинал', 4: '1/4 финала', 8: '1/8 финала', 16: '1/16 финала', 32: '1/32 финала' })[n] || 'Раунд';
export const cleanNick = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);

export class Room {
  constructor(name) {
    this.code = rid(5, AB);
    this.key = rid(24);
    this.name = cleanNick(name) || 'стример';
    this.players = new Map();
    this.tokens = new Map();
    this.conns = new Set();
    this.matches = new Map();
    this.host = { id: 'host', nick: this.name, conns: 0, online: false, lastSeen: Date.now(), m: null };
    this.touched = Date.now();
    this.dirty = false;
    this.clear();
  }

  clear() {
    for (const m of this.matches?.values() || []) clearTimeout(m.bt);
    this.matches = new Map();
    this.phase = 'lobby'; // lobby → running → champ → final → done
    this.rounds = null;
    this.champion = null;
    this.final = null;
    this.winner = null;
    this.host.m = null;
  }

  who(id) { return id === 'host' ? this.host : this.players.get(id); }
  nick(id) { return id === 'host' ? this.name : this.players.get(id)?.nick || 'игрок'; }
  live(p) { return !!p && (p.bot || p.online); }

  changed() {
    this.touched = Date.now();
    if (this.dirty) return;
    this.dirty = true;
    setImmediate(() => this.flush());
  }

  // ---------- подключения ----------
  attach(conn, role, pid) {
    conn.room = this; conn.role = role; conn.pid = pid;
    this.conns.add(conn);
    const p = role === 'host' ? this.host : role === 'player' ? this.players.get(pid) : null;
    if (p) { p.conns++; p.online = true; p.lastSeen = Date.now(); }
    this.changed();
  }

  detach(conn) {
    if (!this.conns.delete(conn)) return;
    const p = conn.role === 'host' ? this.host : conn.role === 'player' ? this.players.get(conn.pid) : null;
    if (p && --p.conns <= 0) {
      p.conns = 0; p.online = false; p.lastSeen = Date.now();
      const m = this.matches.get(p.m);
      if (m && m.phase === 'battle' && m.turn === p.id) m.deadline = Math.min(m.deadline, Date.now() + OFFLINE_TURN_MS);
    }
    conn.room = null;
    this.changed();
  }

  join(conn, nick, token) {
    let p = token && this.players.get(this.tokens.get(token));
    if (!p) {
      nick = cleanNick(nick);
      if (!nick) return 'Напиши ник';
      if (this.players.size >= MAX_PLAYERS) return 'Мест нет: в турнире уже 64 игрока';
      const taken = n => n.toLowerCase() === this.name.toLowerCase() || [...this.players.values()].some(x => x.nick.toLowerCase() === n.toLowerCase());
      const base = nick; let k = 2;
      while (taken(nick)) nick = `${base.slice(0, 13)}_${k++}`;
      p = { id: rid(8), token: rid(20), nick, bot: false, conns: 0, online: false, lastSeen: Date.now(), inB: false, out: false, m: null };
      this.players.set(p.id, p);
      this.tokens.set(p.token, p.id);
    }
    this.attach(conn, 'player', p.id);
    return { id: p.id, token: p.token, nick: p.nick };
  }

  // ---------- действия стримера ----------
  addBots(n) {
    if (this.phase !== 'lobby') return 'Ботов можно добавить только до старта';
    const used = new Set([...this.players.values()].map(p => p.nick));
    const free = shuffle(BOT_NICKS.filter(x => !used.has(x)));
    n = Math.max(1, Math.min(n | 0, MAX_PLAYERS - this.players.size, free.length));
    for (let i = 0; i < n; i++) {
      const p = { id: rid(8), token: null, nick: free[i], bot: true, skill: 0.18 + Math.random() * 0.3, conns: 0, online: true, lastSeen: Date.now(), inB: false, out: false, m: null };
      this.players.set(p.id, p);
    }
    this.changed();
  }

  removeBots() {
    if (this.phase !== 'lobby') return 'Ботов можно убрать только до старта';
    for (const [id, p] of this.players) if (p.bot) this.players.delete(id);
    this.changed();
  }

  kick(id) {
    if (this.phase !== 'lobby') return 'Убрать игрока можно только до старта';
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (p.token) this.tokens.delete(p.token);
    for (const c of this.conns) if (c.pid === id) { c.send({ t: 'kicked' }); c.role = 'watch'; c.pid = null; }
    this.changed();
  }

  start() {
    if (this.phase !== 'lobby') return 'Турнир уже идёт';
    const pl = [...this.players.values()].filter(p => this.live(p));
    if (pl.length < 2) return 'Нужно хотя бы 2 игрока. Позови зрителей или добавь тестовых ботов';
    for (const p of this.players.values()) { p.inB = false; p.out = false; p.m = null; }
    const ids = shuffle(pl.map(p => { p.inB = true; return p.id; }));
    let size = 2; while (size < ids.length) size *= 2;
    const byes = size - ids.length, pairs = [];
    for (let k = 0; k < size / 2; k++) pairs.push(k < byes ? [ids.pop(), 'BYE'] : [ids.pop(), ids.pop()]);
    const p0 = shuffle(pairs);
    this.rounds = [];
    for (let r = 0, n = size / 2; n >= 1; r++, n /= 2)
      this.rounds.push(Array.from({ length: n }, (_, j) => ({ a: r ? null : p0[j][0], b: r ? null : p0[j][1], w: null, m: null, r, j })));
    this.phase = 'running';
    for (const node of this.rounds[0]) this.tryStart(node);
    this.changed();
  }

  startFinal() {
    if (this.phase !== 'champ') return 'Финал можно начать, когда отбор закончится';
    const m = this.newMatch(this.champion, 'host', { final: true });
    this.final = { m: m.id };
    this.phase = 'final';
    this.changed();
  }

  noFinal() {
    if (this.phase !== 'champ') return;
    this.winner = this.champion;
    this.phase = 'done';
    this.changed();
  }

  reset() {
    this.clear();
    const now = Date.now();
    for (const [id, p] of this.players) {
      if (!p.bot && !p.online && now - p.lastSeen > 60000) { this.players.delete(id); if (p.token) this.tokens.delete(p.token); continue; }
      p.inB = false; p.out = false; p.m = null;
    }
    this.changed();
  }

  // ---------- сетка ----------
  tryStart(node) {
    if (node.w || node.m || !node.a || !node.b) return;
    if (node.b === 'BYE') { node.w = node.a; return this.advance(node); }
    this.newMatch(node.a, node.b, { node, round: this.rounds[node.r].length });
  }

  advance(node) {
    if (node.r === this.rounds.length - 1) { this.champion = node.w; this.phase = 'champ'; return; }
    const parent = this.rounds[node.r + 1][node.j >> 1];
    parent[node.j & 1 ? 'b' : 'a'] = node.w;
    this.tryStart(parent);
  }

  // ---------- матч ----------
  newMatch(a, b, { node = null, round = 0, final = false }) {
    const m = { id: rid(8), a, b, node, round, final, boards: { [a]: fleet(), [b]: fleet() }, ready: {}, phase: 'place', turn: null, deadline: Date.now() + PLACE_MS, msg: {}, last: {}, moves: {}, winner: null, bt: null };
    for (const id of [a, b]) {
      const p = this.who(id);
      p.m = m.id;
      if (p.bot) m.ready[id] = true;
      m.msg[id] = 'Расставь флот: перемешай или жми «Готов»';
    }
    this.matches.set(m.id, m);
    if (node) node.m = m.id;
    return m;
  }

  other(m, id) { return id === m.a ? m.b : m.a; }

  shuffleFleet(actor) {
    const m = this.matches.get(this.who(actor)?.m);
    if (!m || m.phase !== 'place' || m.ready[actor]) return;
    m.boards[actor] = fleet();
    this.changed();
  }

  ready(actor) {
    const m = this.matches.get(this.who(actor)?.m);
    if (!m || m.phase !== 'place') return;
    m.ready[actor] = true;
    m.msg[actor] = `Готов. Ждём ${this.nick(this.other(m, actor))}`;
    if (m.ready[m.a] && m.ready[m.b]) this.battle(m);
    this.changed();
  }

  battle(m) {
    m.phase = 'battle';
    m.turn = randomInt(2) ? m.a : m.b;
    const o = this.other(m, m.turn);
    m.msg[m.turn] = 'Ты стреляешь первым';
    m.msg[o] = `Первым стреляет ${this.nick(m.turn)}`;
    this.setDeadline(m);
    this.changed();
  }

  setDeadline(m) {
    m.deadline = Date.now() + (this.live(this.who(m.turn)) ? TURN_MS : OFFLINE_TURN_MS);
    clearTimeout(m.bt);
    const p = this.who(m.turn);
    if (p?.bot) {
      const target = this.other(m, p.id);
      m.bt = setTimeout(() => { if (m.phase === 'battle' && m.turn === p.id) this.shoot(p.id, pick(m.boards[target], p.skill)); }, BOT_MS[0] + Math.random() * BOT_MS[1]);
    }
  }

  shoot(actor, i, auto = false) {
    const m = this.matches.get(this.who(actor)?.m);
    if (!m || m.phase !== 'battle' || m.turn !== actor) return;
    const opp = this.other(m, actor), b = m.boards[opp], r = fire(b, i);
    if (!r) return;
    m.moves[actor] = (m.moves[actor] || 0) + 1;
    m.last[opp] = i;
    if (b.alive === 0) return this.end(m, actor);
    const me = this.nick(actor), they = this.nick(opp), pre = auto ? 'Время вышло, выстрел наугад. ' : '';
    if (r === 'miss') {
      m.turn = opp;
      m.msg[actor] = `${pre}Мимо. Ходит ${they}`;
      m.msg[opp] = `${me} промахнулся. Твой ход`;
    } else {
      m.msg[actor] = pre + (r === 'hit' ? 'Ранил! Стреляй ещё' : 'Убил! Стреляй ещё');
      m.msg[opp] = r === 'hit' ? `${me} ранил твой корабль` : `${me} потопил твой корабль`;
    }
    this.setDeadline(m);
    this.changed();
  }

  end(m, wid, how = 'win') {
    m.phase = 'over'; m.winner = wid; clearTimeout(m.bt);
    const lid = this.other(m, wid);
    m.msg[wid] = how === 'forfeit' ? 'Соперник пропал, победа засчитана' : 'Победа!';
    m.msg[lid] = how === 'forfeit' ? 'Ты пропал слишком надолго, засчитано поражение' : 'Поражение';
    if (m.final) { this.winner = wid; this.phase = 'done'; }
    else {
      const lp = this.who(lid); if (lp) lp.out = true;
      m.node.w = wid;
      this.advance(m.node);
    }
    this.changed();
  }

  tick(now) {
    for (const m of this.matches.values()) {
      if (m.phase === 'over') continue;
      if (m.phase === 'place') {
        if (now >= m.deadline) this.battle(m);
        continue;
      }
      const gone = [m.a, m.b].find(id => { const p = this.who(id); return p && !p.bot && !p.online && now - p.lastSeen > FORFEIT_MS; });
      if (gone) { this.end(m, this.other(m, gone), 'forfeit'); continue; }
      if (now >= m.deadline) {
        const free = freeCells(m.boards[this.other(m, m.turn)]);
        this.shoot(m.turn, free[randomInt(free.length)], true);
      }
    }
  }

  // ---------- что видят клиенты ----------
  stats() {
    const left = [...this.players.values()].filter(p => p.inB && !p.out).length;
    const live = [...this.matches.values()].filter(m => !m.final && m.phase !== 'over').length;
    const ri = this.rounds ? this.rounds.findIndex(r => r.some(n => !n.w)) : -1;
    return { left, live, round: ri >= 0 ? roundName(this.rounds[ri].length) : null, roundsLeft: ri >= 0 ? this.rounds.length - ri : 0, total: this.rounds ? this.rounds.length : 0 };
  }

  pub() {
    let fin = null;
    const fm = this.final && this.matches.get(this.final.m);
    if (fm) fin = { a: this.champion, sa: SHIPS - fm.boards.host.alive, sb: SHIPS - fm.boards[this.champion].alive, phase: fm.phase };
    return {
      code: this.code, name: this.name, phase: this.phase,
      players: [...this.players.values()].map(p => ({ id: p.id, nick: p.nick, on: this.live(p), bot: !!p.bot, inB: p.inB, out: p.out })),
      host: this.host.online,
      rounds: this.rounds && this.rounds.map(r => ({ name: roundName(r.length), n: r.map(x => ({ a: x.a, b: x.b, w: x.w, live: !!x.m && this.matches.get(x.m)?.phase !== 'over' })) })),
      champion: this.champion, final: fin, winner: this.winner, ships: SHIPS, stats: this.stats(),
    };
  }

  mview(m, id) {
    const opp = this.other(m, id), mine = m.boards[id], th = m.boards[opp];
    return {
      id: m.id, opp: this.nick(opp), oppBot: !!this.who(opp)?.bot, final: m.final, round: m.final ? 'Финал со стримером' : roundName(m.round),
      phase: m.phase, turn: m.turn === id ? 'me' : 'opp', left: Math.max(0, Math.ceil((m.deadline - Date.now()) / 1000)),
      ready: !!m.ready[id], oppReady: !!m.ready[opp], msg: m.msg[id] || '', last: m.last[id] ?? -1,
      mine: { ships: mine.ships.map(s => s.cells), shot: shotStr(mine), tally: tally(mine) },
      theirs: { shot: shotStr(th), tally: tally(th) },
      win: m.winner === id, moves: m.moves[id] || 0,
    };
  }

  status(p) {
    const m = this.matches.get(p.m);
    if (m && m.phase !== 'over') return 'match';
    if (this.phase === 'lobby') return 'lobby';
    if (!p.inB) return 'late';
    if (p.out) return 'out';
    if (this.winner === p.id) return 'won';
    if (this.champion === p.id) return this.phase === 'done' ? 'lostfinal' : 'champ';
    return 'wait';
  }

  you(conn) {
    if (conn.role === 'host') {
      const m = this.matches.get(this.host.m);
      return { role: 'host', match: m ? this.mview(m, 'host') : null };
    }
    if (conn.role !== 'player') return { role: 'watch' };
    const p = this.players.get(conn.pid);
    if (!p) return { role: 'watch' };
    const m = this.matches.get(p.m);
    return { role: 'player', id: p.id, nick: p.nick, st: this.status(p), match: m ? this.mview(m, p.id) : null };
  }

  flush() {
    this.dirty = false;
    const pub = JSON.stringify(this.pub());
    for (const c of this.conns) c.raw(`{"t":"state","pub":${pub},"you":${JSON.stringify(this.you(c))}}`);
  }
}
