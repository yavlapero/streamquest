// Подкидной дурак один на один: 36 карт, козырь снизу колоды.
// Карта — число 0..35: масть = c / 9 (0 ♠, 1 ♣, 2 ♦, 3 ♥), достоинство = c % 9 (0 шестёрка … 8 туз).
import { randomInt } from 'node:crypto';

const TURN_MS = 20000;
const S = c => Math.floor(c / 9), R = c => c % 9;
const RN = ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'], SN = ['♠', '♣', '♦', '♥'];
export const cardName = c => RN[R(c)] + SN[S(c)];
export const beats = (d, a, t) => (S(d) === S(a) && R(d) > R(a)) || (S(d) === t && S(a) !== t);
const weight = (c, t) => R(c) + (S(c) === t ? 9 : 0); // чем меньше, тем дешевле отдать
const other = (st, id) => (id === st.ids[0] ? st.ids[1] : st.ids[0]);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const unbeaten = st => st.table.filter(p => p.d == null);
const actor = st => (st.over ? null : st.phase === 'take' ? st.att : unbeaten(st).length ? st.def : st.att);
const limit = st => Math.min(6, st.startDef);

// какие карты атакующий может подкинуть прямо сейчас
function throws(st) {
  const h = st.hands[st.att];
  if (!st.table.length) return [...h];
  if (st.table.length >= limit(st)) return [];
  if (st.phase !== 'take' && st.hands[st.def].length === 0) return [];
  const ranks = new Set(st.table.flatMap(p => (p.d == null ? [R(p.a)] : [R(p.a), R(p.d)])));
  return h.filter(c => ranks.has(R(c)));
}
// какими картами защитник может побить хоть что-то
const defends = st => st.hands[st.def].filter(c => unbeaten(st).some(p => beats(c, p.a, st.trump)));

function sortHand(st, id) { st.hands[id].sort((x, y) => weight(x, st.trump) - weight(y, st.trump) || S(x) - S(y)); }

function refill(st) {
  for (const id of [st.att, st.def]) {
    while (st.hands[id].length < 6 && st.deck.length) st.hands[id].push(st.deck.pop());
    sortHand(st, id);
  }
}

function newBout(st, now) {
  st.table = [];
  st.phase = 'play';
  st.startDef = st.hands[st.def].length;
  st.deadline = now + TURN_MS;
  checkOver(st);
}

function checkOver(st) {
  if (st.deck.length) return;
  const [a, b] = st.ids, ea = !st.hands[a].length, eb = !st.hands[b].length;
  if (!ea && !eb) return;
  // оба без карт: проходит тот, кто отбился последним
  st.over = true; st.phase = 'over';
  st.winner = ea && eb ? st.lastDef : ea ? a : b;
  const l = other(st, st.winner);
  st.ev[st.winner] = ea && eb ? 'Карты кончились у обоих. Ты отбился последним, победа!' : 'Ты скинул все карты. Победа!';
  st.ev[l] = ea && eb ? `Карты кончились у обоих, ${st.nick(st.winner)} отбился последним` : `${st.nick(st.winner)} скинул все карты. Ты дурак`;
}

function bito(st, now) {
  st.out += st.table.length * 2;
  st.lastDef = st.def;
  const was = st.def;
  refill(st);
  [st.att, st.def] = [st.def, st.att];
  st.ev[was] = 'Отбился! Теперь ходишь ты';
  st.ev[st.def] = `${st.nick(was)} отбился. Бито`;
  newBout(st, now);
}

function takeAll(st, now) {
  const n = st.table.reduce((s, p) => s + (p.d == null ? 1 : 2), 0);
  for (const p of st.table) { st.hands[st.def].push(p.a); if (p.d != null) st.hands[st.def].push(p.d); }
  st.ev[st.def] = `Ты забрал ${n} карт`;
  st.ev[st.att] = `${st.nick(st.def)} забрал ${n} карт. Ходишь снова`;
  refill(st);
  newBout(st, now);
}

// после каждого действия: если атакующему нечего подкинуть, ход закрывается сам
function settle(st, now) {
  if (st.over) return;
  if (st.phase === 'take' && !throws(st).length) return takeAll(st, now);
  if (st.phase === 'play' && st.table.length && !unbeaten(st).length && !throws(st).length) return bito(st, now);
  st.deadline = now + TURN_MS;
}

function play(st, id, c, on, now) {
  if (actor(st) !== id || !Number.isInteger(c)) return false;
  const h = st.hands[id], k = h.indexOf(c);
  if (k < 0) return false;
  if (id === st.att) {
    if (!throws(st).includes(c)) return false;
    h.splice(k, 1);
    st.table.push({ a: c, d: null });
    st.ev[id] = ''; st.ev[st.def] = `${st.nick(id)} ${st.table.length > 1 ? 'подкинул' : 'зашёл с'} ${cardName(c)}`;
  } else {
    const ub = unbeaten(st);
    const pair = Number.isInteger(on) ? st.table[on] : ub.find(p => beats(c, p.a, st.trump));
    if (!pair || pair.d != null || !beats(c, pair.a, st.trump)) return false;
    h.splice(k, 1);
    pair.d = c;
    st.ev[id] = ''; st.ev[st.att] = `${st.nick(id)} побил ${cardName(pair.a)} картой ${cardName(c)}`;
  }
  st.moves[id] = (st.moves[id] || 0) + 1;
  settle(st, now);
  return true;
}

function take(st, id, now) {
  if (actor(st) !== id || id !== st.def || st.phase !== 'play') return false;
  st.phase = 'take';
  st.ev[id] = 'Берёшь. Соперник может подкинуть ещё';
  st.ev[st.att] = `${st.nick(id)} берёт`;
  settle(st, now);
  return true;
}

function close(st, id, now) {
  if (actor(st) !== id || id !== st.att || !st.table.length) return false;
  if (st.phase === 'take') takeAll(st, now);
  else if (!unbeaten(st).length) bito(st, now);
  else return false;
  return true;
}

// ход бота. skill — доля случайных решений
function botMove(st, id, now) {
  const err = Math.random() < st.skill(id), t = st.trump, deck = st.deck.length;
  if (id === st.att) {
    const th = throws(st).sort((x, y) => weight(x, t) - weight(y, t));
    if (!st.table.length) return play(st, id, err ? th[randomInt(th.length)] : th[0], null, now);
    const ok = th.filter(c => st.phase === 'take' ? S(c) !== t || !deck : (S(c) !== t && R(c) < 5) || !deck);
    if (ok.length && !err) return play(st, id, ok[0], null, now);
    return close(st, id, now);
  }
  const p = unbeaten(st)[0];
  const cand = st.hands[id].filter(c => beats(c, p.a, t)).sort((x, y) => weight(x, t) - weight(y, t));
  if (!cand.length) return take(st, id, now);
  const c = cand[0], costly = S(c) === t && S(p.a) !== t && R(c) >= 6 && deck > 6;
  if ((costly && !err) || (err && Math.random() < 0.3)) return take(st, id, now);
  return play(st, id, c, st.table.indexOf(p), now);
}

function hint(st, id) {
  if (st.over) return st.ev[id];
  const a = actor(st), ev = st.ev[id] ? st.ev[id] + '. ' : '';
  if (a !== id) {
    const n = st.nick(a);
    if (st.phase === 'take') return ev + `${n} может подкинуть ещё`;
    if (a === st.def) return ev + `${n} отбивается`;
    return ev + (st.table.length ? `${n} решает: подкинуть или бито` : `Ходит ${n}`);
  }
  if (st.phase === 'take') return ev + 'Подкинь ещё или жми «Пусть берёт»';
  if (id === st.def) return ev + 'Побей карту или возьми';
  return ev + (st.table.length ? 'Подкинь того же достоинства или жми «Бито»' : 'Твой ход: заходи с любой карты');
}

export default {
  id: 'durak', name: 'Дурак', group: 2,
  rules: 'Подкидной один на один, 36 карт. Кто первым скинет все карты, проходит дальше.',

  create(ids, ctx, now) {
    const deck = shuffle([...Array(36).keys()]);
    const st = { ids, nick: ctx.nick, skill: ctx.skill, deck, trumpCard: deck[0], trump: S(deck[0]), hands: {}, table: [], att: null, def: null, phase: 'play', startDef: 6, deadline: now + TURN_MS, ev: {}, out: 0, moves: {}, over: false, winner: null, lastDef: ids[1] };
    for (const id of ids) { st.hands[id] = []; st.ev[id] = ''; }
    for (let k = 0; k < 6; k++) for (const id of ids) st.hands[id].push(deck.pop());
    ids.forEach(id => sortHand(st, id));
    // первым ходит тот, у кого младший козырь
    const low = id => Math.min(99, ...st.hands[id].filter(c => S(c) === st.trump).map(R));
    st.att = low(ids[0]) === low(ids[1]) ? ids[randomInt(2)] : low(ids[0]) < low(ids[1]) ? ids[0] : ids[1];
    st.def = other(st, st.att);
    st.ev[st.att] = 'У тебя младший козырь, ты ходишь первым';
    st.ev[st.def] = `Первым ходит ${st.nick(st.att)}`;
    return st;
  },

  act(st, id, m, now) {
    if (st.over) return false;
    if (m.k === 'card') return play(st, id, m.c, m.on, now);
    if (m.k === 'take') return take(st, id, now);
    if (m.k === 'close') return close(st, id, now);
    return false;
  },

  waiting(st) { const a = actor(st); return a ? [a] : []; },

  auto(st, id, now, why) {
    if (actor(st) !== id) return false;
    if (why === 'bot') return botMove(st, id, now);
    return this.timeout(st, id, now);
  },

  // вышло время: атакующий заходит младшей картой или закрывает ход, защитник берёт
  timeout(st, id, now) {
    if (id === st.def && st.phase === 'play') return take(st, id, now);
    if (!st.table.length) return play(st, id, st.hands[id][0], null, now);
    return close(st, id, now);
  },

  tick(st, now) {
    if (st.over || now < st.deadline) return false;
    return this.timeout(st, actor(st), now);
  },

  forfeit(st, id) {
    if (st.over) return false;
    st.over = true; st.phase = 'over'; st.winner = other(st, id);
    st.ev[st.winner] = 'Соперник пропал, победа засчитана';
    st.ev[id] = 'Ты пропал слишком надолго, засчитано поражение';
    return true;
  },

  view(st, id, now) {
    const a = actor(st), left = Math.max(0, Math.ceil((st.deadline - now) / 1000));
    const base = { phase: st.phase, left, deck: st.deck.length, trumpCard: st.trumpCard, trump: st.trump, table: st.table.map(p => [p.a, p.d ?? -1]), out: st.out, over: st.over, att: st.att, def: st.def, actor: a, winner: st.winner };
    if (!id) return { ...base, ids: st.ids, n: Object.fromEntries(st.ids.map(x => [x, st.hands[x].length])) };
    const opp = other(st, id), mine = a === id;
    return {
      ...base, me: id, opp, oppN: st.hands[opp].length, hand: [...st.hands[id]],
      role: id === st.att ? 'att' : 'def', act: mine,
      play: !mine ? [] : id === st.att ? throws(st) : st.phase === 'play' ? defends(st) : [],
      canTake: mine && id === st.def && st.phase === 'play',
      canClose: mine && id === st.att && st.table.length > 0,
      closeText: st.phase === 'take' ? 'Пусть берёт' : 'Бито',
      msg: hint(st, id), win: st.winner === id,
    };
  },

  score(st) { return Object.fromEntries(st.ids.map(id => [id, st.hands[id].length])); },
  summary(st, id) { return st.moves[id] ? `${st.moves[id]} карт сыграно` : ''; },
};
