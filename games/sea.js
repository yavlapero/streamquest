// Морской бой как игра турнира: расстановка, потом стрельба по очереди.
import { randomInt } from 'node:crypto';
import { fleet, fire, pick, freeCells, SHIPS, shotStr, tally } from './sea-rules.js';

const PLACE_MS = 12000; // на расстановку
const TURN_MS = 15000;  // на выстрел

const other = (st, id) => (id === st.ids[0] ? st.ids[1] : st.ids[0]);

function battle(st, now) {
  st.phase = 'battle';
  st.turn = st.ids[randomInt(2)];
  const o = other(st, st.turn);
  st.msg[st.turn] = 'Ты стреляешь первым';
  st.msg[o] = `Первым стреляет ${st.nick(st.turn)}`;
  st.deadline = now + TURN_MS;
}

function end(st, wid, how) {
  const lid = other(st, wid);
  st.over = true; st.winner = wid; st.phase = 'over';
  st.msg[wid] = how === 'forfeit' ? 'Соперник пропал, победа засчитана' : 'Победа!';
  st.msg[lid] = how === 'forfeit' ? 'Ты пропал слишком надолго, засчитано поражение' : 'Поражение';
}

function shoot(st, id, i, now, auto) {
  if (st.phase !== 'battle' || st.turn !== id) return false;
  const opp = other(st, id), b = st.boards[opp], r = fire(b, i);
  if (!r) return false;
  st.moves[id] = (st.moves[id] || 0) + 1;
  st.last[opp] = i;
  if (b.alive === 0) { end(st, id, 'win'); return true; }
  const me = st.nick(id), they = st.nick(opp), pre = auto ? 'Время вышло, выстрел наугад. ' : '';
  if (r === 'miss') {
    st.turn = opp;
    st.msg[id] = `${pre}Мимо. Ходит ${they}`;
    st.msg[opp] = `${me} промахнулся. Твой ход`;
  } else {
    st.msg[id] = pre + (r === 'hit' ? 'Ранил! Стреляй ещё' : 'Убил! Стреляй ещё');
    st.msg[opp] = r === 'hit' ? `${me} ранил твой корабль` : `${me} потопил твой корабль`;
  }
  st.deadline = now + TURN_MS;
  return true;
}

const randomShot = (st, id, now) => { const free = freeCells(st.boards[other(st, id)]); return shoot(st, id, free[randomInt(free.length)], now, true); };

export default {
  id: 'sea', name: 'Морской бой', group: 2,
  rules: 'Поле 8×8, корабли 4, 3, 2, 2, 1, 1. Попал, стреляешь ещё. Кто первым потопит весь флот, проходит дальше.',

  create(ids, ctx, now) {
    const st = { ids, nick: ctx.nick, skill: ctx.skill, boards: {}, ready: {}, phase: 'place', turn: null, deadline: now + PLACE_MS, msg: {}, last: {}, moves: {}, over: false, winner: null };
    for (const id of ids) { st.boards[id] = fleet(); st.msg[id] = 'Расставь флот: перемешай или жми «Готов»'; }
    return st;
  },

  act(st, id, m, now) {
    if (st.over) return false;
    if (m.k === 'shuffle') {
      if (st.phase !== 'place' || st.ready[id]) return false;
      st.boards[id] = fleet();
      return true;
    }
    if (m.k === 'ready') {
      if (st.phase !== 'place' || st.ready[id]) return false;
      st.ready[id] = true;
      st.msg[id] = `Готов. Ждём ${st.nick(other(st, id))}`;
      if (st.ids.every(x => st.ready[x])) battle(st, now);
      return true;
    }
    if (m.k === 'fire') return shoot(st, id, m.i, now, false);
    return false;
  },

  waiting(st) {
    if (st.over) return [];
    if (st.phase === 'place') return st.ids.filter(x => !st.ready[x]);
    return [st.turn];
  },

  auto(st, id, now, why) {
    if (st.phase === 'place') return this.act(st, id, { k: 'ready' }, now);
    if (st.phase !== 'battle' || st.turn !== id) return false;
    if (why === 'bot') return shoot(st, id, pick(st.boards[other(st, id)], st.skill(id)), now, false);
    return randomShot(st, id, now);
  },

  tick(st, now) {
    if (st.over || now < st.deadline) return false;
    if (st.phase === 'place') { battle(st, now); return true; }
    return randomShot(st, st.turn, now);
  },

  forfeit(st, id) { if (st.over) return false; end(st, other(st, id), 'forfeit'); return true; },

  view(st, id, now) {
    const left = Math.max(0, Math.ceil((st.deadline - now) / 1000));
    if (!id) { // зритель: корабли не видны никому, иначе чат подскажет чемпиону
      const [a, b] = st.ids;
      return { phase: st.phase, left, turn: st.turn, a, b, over: st.over, winner: st.winner,
        boards: { [a]: { shot: shotStr(st.boards[a]), tally: tally(st.boards[a]) }, [b]: { shot: shotStr(st.boards[b]), tally: tally(st.boards[b]) } } };
    }
    const opp = other(st, id), mine = st.boards[id], th = st.boards[opp];
    return {
      phase: st.phase, turn: st.turn === id ? 'me' : 'opp', left,
      ready: !!st.ready[id], oppReady: !!st.ready[opp], msg: st.msg[id] || '', last: st.last[id] ?? -1,
      mine: { ships: mine.ships.map(s => s.cells), shot: shotStr(mine), tally: tally(mine) },
      theirs: { shot: shotStr(th), tally: tally(th) },
      win: st.winner === id, over: st.over,
    };
  },

  // счёт для сцены и итогов: сколько кораблей потопил каждый
  score(st) { return Object.fromEntries(st.ids.map(id => [id, SHIPS - st.boards[other(st, id)].alive])); },
  summary(st, id) { const n = st.moves[id] || 0; return n ? `${n} выстрелов` : ''; },
};
