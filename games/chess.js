// Шахматы на время: правила считает chess.js, часы и бот наши.
import { randomInt } from 'node:crypto';
import { Chess } from 'chess.js';

const CLOCK_MS = 3 * 60000;   // по 3 минуты на партию
const INC_MS = 2000;          // плюс 2 секунды за ход
const FIRST_MS = 25000;       // на первый ход каждому, иначе поражение
const VAL = { p: 100, n: 310, b: 330, r: 500, q: 900, k: 0 };
const other = (st, id) => (id === st.ids[0] ? st.ids[1] : st.ids[0]);
const side = (st, id) => (id === st.white ? 'w' : 'b');
const idOf = (st, c) => (c === 'w' ? st.white : other(st, st.white));

// оценка с точки зрения белых: материал плюс немного за центр
function evalBoard(ch) {
  let s = 0;
  const b = ch.board();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = b[r][f]; if (!p) continue;
    let v = VAL[p.type];
    if (p.type !== 'k' && p.type !== 'r') v += 12 - 3 * (Math.abs(3.5 - r) + Math.abs(3.5 - f));
    if (p.type === 'p') v += (p.color === 'w' ? 6 - r : r - 1) * 6;
    s += p.color === 'w' ? v : -v;
  }
  return s;
}

// бот: перебирает свои ходы и для каждого смотрит самый болезненный ответный удар соперника.
// Это дёшево и не даёт зевать фигуры. skill — шанс сыграть не лучший ход.
// Внутренний генератор chess.js (_moves) в 13 раз быстрее публичного: публичный считает нотацию каждого хода
const sq = i => 'abcdefgh'[i & 15] + (8 - (i >> 4));
function botPick(ch, skill) {
  const sign = ch.turn() === 'w' ? 1 : -1;
  const scored = ch._moves({ legal: true }).map(m => {
    ch._makeMove(m);
    const opp = ch._moves({ legal: true });
    let s;
    if (!opp.length) s = ch.inCheck() ? 1e6 : 0;
    else {
      let worst = 0;
      for (const o of opp) { const loss = (o.captured ? VAL[o.captured] : 0) + (o.promotion ? VAL[o.promotion] - 100 : 0); if (loss > worst) worst = loss; }
      s = sign * evalBoard(ch) - worst * 0.9 + (ch.inCheck() ? 15 : 0);
    }
    ch._undoMove();
    return { m: sq(m.from) + sq(m.to) + (m.promotion || ''), s: s + Math.random() * 8 };
  });
  scored.sort((a, b) => b.s - a.s);
  const k = Math.random() < skill ? Math.min(scored.length, 4) : 1;
  return scored[randomInt(k)].m;
}

function finish(st, wid, reason, now) {
  const c = st.ch.turn();
  st.clock[c] = Math.max(0, st.clock[c] - (now - st.since));
  st.since = now;
  st.over = true; st.winner = wid; st.reason = reason;
  const lid = other(st, wid), wn = st.nick(wid);
  const T = {
    mate: ['Мат! Победа', `${wn} поставил мат`],
    time: ['У соперника кончилось время. Победа', 'Твоё время вышло'],
    first: ['Соперник не сделал первый ход. Победа', 'Ты не сделал первый ход вовремя'],
    draw: ['Ничья, но у тебя больше времени на часах. Проходишь ты', `Ничья, у ${wn} больше времени на часах`],
    forfeit: ['Соперник пропал, победа засчитана', 'Ты пропал слишком надолго, засчитано поражение'],
  }[reason];
  st.msg[wid] = T[0]; st.msg[lid] = T[1];
}

function deadline(st) {
  const c = st.ch.turn(), lim = st.since + st.clock[c];
  return st.moved[c] ? lim : Math.min(lim, st.since + FIRST_MS);
}

function move(st, id, mv, now) {
  if (st.over || side(st, id) !== st.ch.turn()) return false;
  let r;
  try { r = st.ch.move(typeof mv === 'string' ? { from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] || 'q' } : mv); } catch { return false; }
  if (!r) return false;
  const c = r.color;
  st.clock[c] = st.clock[c] - (now - st.since) + INC_MS;
  st.moved[c] = true;
  st.since = now;
  st.last = [r.from, r.to];
  st.n++;
  const opp = other(st, id), san = r.san;
  st.msg[id] = st.ch.isCheck() ? `${san}, шах!` : `Ты сыграл ${san}`;
  st.msg[opp] = st.ch.isCheck() ? `${st.nick(id)}: ${san}, тебе шах` : `${st.nick(id)}: ${san}. Твой ход`;
  if (st.ch.isCheckmate()) finish(st, id, 'mate', now);
  else if (st.ch.isDraw() || st.ch.isStalemate() || st.ch.isGameOver()) {
    const wc = st.clock.w >= st.clock.b ? 'w' : 'b';
    finish(st, idOf(st, wc), 'draw', now);
  }
  return true;
}

export default {
  id: 'chess', name: 'Шахматы', group: 2,
  rules: 'Блиц: по 3 минуты на партию и +2 секунды за ход. При ничьей проходит тот, у кого больше времени.',

  create(ids, ctx, now) {
    const white = ids[randomInt(2)];
    const st = { ids, nick: ctx.nick, skill: ctx.skill, white, ch: new Chess(), clock: { w: CLOCK_MS, b: CLOCK_MS }, since: now, moved: {}, last: null, n: 0, msg: {}, over: false, winner: null, reason: null };
    st.msg[white] = 'Ты играешь белыми, твой ход';
    st.msg[other(st, white)] = `Ты играешь чёрными. Ходит ${st.nick(white)}`;
    return st;
  },

  act(st, id, m, now) { return m.k === 'move' && typeof m.m === 'string' && m.m.length <= 5 ? move(st, id, m.m, now) : false; },

  waiting(st) { return st.over ? [] : [idOf(st, st.ch.turn())]; },

  // ушедшему со связи ход за него не делаем: идут его часы
  auto(st, id, now, why) {
    if (why !== 'bot' || st.over || idOf(st, st.ch.turn()) !== id) return false;
    return move(st, id, botPick(st.ch, st.skill(id)), now);
  },

  tick(st, now) {
    if (st.over || now < deadline(st)) return false;
    const c = st.ch.turn(), loser = idOf(st, c);
    finish(st, other(st, loser), st.moved[c] ? 'time' : 'first', now);
    return true;
  },

  forfeit(st, id, now) { if (st.over) return false; finish(st, other(st, id), 'forfeit', now); return true; },

  view(st, id, now) {
    const t = st.ch.turn(), run = st.over ? 0 : now - st.since;
    const clock = { w: Math.max(0, st.clock.w - (t === 'w' ? run : 0)), b: Math.max(0, st.clock.b - (t === 'b' ? run : 0)) };
    const firstLeft = !st.over && !st.moved[t] ? Math.max(0, st.since + FIRST_MS - now) : null;
    const base = { fen: st.ch.fen(), turn: t, last: st.last, check: st.ch.isCheck(), clock, firstLeft, n: st.n, over: st.over, winner: st.winner, reason: st.reason, white: st.white, black: other(st, st.white) };
    if (!id) return base;
    const me = side(st, id), mine = !st.over && t === me;
    return { ...base, color: me, me: mine, opp: other(st, id), moves: mine ? st.ch.moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || '')) : [], msg: st.msg[id] || '', win: st.winner === id };
  },

  score(st) {
    let w = 0, b = 0;
    for (const row of st.ch.board()) for (const p of row) if (p) { if (p.color === 'w') w += VAL[p.type]; else b += VAL[p.type]; }
    return { [st.white]: Math.round(w / 100), [other(st, st.white)]: Math.round(b / 100) };
  },
  summary(st) { return st.n ? `партия за ${Math.ceil(st.n / 2)} ходов` : ''; },
};
