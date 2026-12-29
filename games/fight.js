// Пиксельный файтинг, 1 на 1 до двух раундов. Камень-ножницы-бумага в реальном времени:
// быстрый удар сбивает замах сильного, сильный пробивает блок, блок наказывает быстрый.
// Сервер считает бой 30 раз в секунду, игрокам 15 раз в секунду уходит снимок.
import { randomInt } from 'node:crypto';

const DT = 1 / 30, FAST = !!process.env.SQ_FAST;
const START_MS = FAST ? 200 : 4000, PAUSE_MS = FAST ? 150 : 2600, LIMIT_MS = FAST ? 7000 : 40000;
export const F = { W: 100, PAD: 6, GAP: 9, HP: 100, WINS: 2, SPEED: 30, BACK: 24, LOOKS: 6, RAGE: 100, TIRED: 1.6 };
// замах, момент удара, конец; дальность, урон, отталкивание, на сколько сбивает
export const MOVES = {
  jab: { hit: 0.11, end: 0.3, range: 16, dmg: 7, push: 3, hurt: 0.24 },
  heavy: { hit: 0.46, end: 0.86, range: 20, dmg: 17, push: 13, hurt: 0.42 },
  rage: { hit: 0.32, end: 0.9, range: 24, dmg: 28, push: 20, hurt: 0.6 },
};
// порядок важен: клиент получает номер состояния
export const STATES = ['idle', 'fwd', 'back', 'jab', 'heavy', 'rage', 'block', 'hurt', 'dizzy', 'ko', 'win'];
const FREE = new Set(['idle', 'fwd', 'back', 'block']);

const go = (f, s, dur = 0) => { f.s = s; f.t = 0; f.dur = dur; f.done = false; };
const other = (st, f) => st.f[1 - f.i];
// случай: в турнире настоящий, в походе из зерна, чтобы сервер мог пересчитать бой и получить то же самое
const rint = (st, a, b) => (st.rnd ? (b == null ? Math.floor(st.rnd() * a) : a + Math.floor(st.rnd() * (b - a))) : randomInt(...(b == null ? [a] : [a, b])));
const chance = st => (st.rnd ? st.rnd() : Math.random());
// особенности бойца: здоровье, сила, скорость, привычка. В турнире у всех поровну
const SAME = { hp: 100, dmg: 1, spd: 1, rage: 1, heal: 0, lazy: 0, style: '' };

function reset(st) {
  st.f.forEach((f, i) => { f.x = i ? 68 : 32; f.hp = f.m.hp; f.tired = 0; f.buf = null; go(f, 'idle'); });
}

function strike(st, a, b) {
  const m = MOVES[a.s], dist = Math.abs(a.x - b.x), dir = a.x < b.x ? 1 : -1;
  if (dist > m.range || b.s === 'ko') { st.ev.push(['m', a.i]); return false; }
  const blocked = b.s === 'block';
  if (blocked && a.s === 'jab') { // блок наказывает быстрый удар
    a.rage = Math.max(0, a.rage - 4); b.rage = Math.min(F.RAGE, b.rage + 8);
    go(a, 'dizzy', 0.55); a.x -= dir * 3; st.ev.push(['b', b.i]); return false;
  }
  const dmg = Math.round(m.dmg * (blocked ? 0.75 : 1) * a.m.dmg);
  b.hp = Math.max(0, b.hp - dmg); b.hitAt = st.last; st.hits[a.i]++; st.dmg[a.i] += dmg;
  if (a.s === 'rage') a.rage = 0; else a.rage = Math.min(F.RAGE, a.rage + dmg * 0.7 * a.m.rage);
  b.rage = Math.min(F.RAGE, b.rage + dmg * 1.5 * b.m.rage);
  b.x += dir * m.push; b.buf = null;
  go(b, blocked ? 'dizzy' : 'hurt', blocked ? 0.5 : m.hurt);
  st.ev.push([blocked ? 'x' : 'h', b.i, dmg, a.s === 'jab' ? 0 : a.s === 'heavy' ? 1 : 2]);
  return true;
}

// бот смотрит, что делает соперник, и отвечает с ошибками: чем слабее, тем чаще наугад
function bot(st, f, now) {
  const b = f.bot; if (now < b.next) return;
  const o = other(st, f), d = Math.abs(f.x - o.x), k = b.skill, r = chance(st);
  b.next = now + 90 + rint(st, 260);
  f.in = 0;
  if (f.m.lazy && chance(st) < f.m.lazy) { if (d > 19 && r < 0.6) f.in = 1; b.next += 160; return; } // зевает: на карте первые соперники неторопливые
  if (f.m.style && habit(st, f, o, d, r, now)) return;
  if (d > 19) { f.in = r < 0.86 ? 1 : 0; if (d < 26 && r > 0.93) f.buf = { h: 1, t: 0 }; return; } // 1: к сопернику
  if (o.s === 'heavy' || o.s === 'rage') { if (r < 0.5 + k * 0.8) f.buf = { h: 0, t: 0 }; else f.in = 2; b.next = now + 100; return; }
  if (o.s === 'jab' && r < 0.12 + k * 0.7) { f.in = 4; b.next = now + 320; return; }
  if (o.s === 'dizzy' && r < 0.4 + k) { f.buf = { h: 1, t: 0 }; return; }
  if (o.s === 'block') { if (r < 0.2 + k) f.buf = { h: 1, t: 0 }; return; }
  if (r < 0.34) f.buf = { h: 0, t: 0 }; else if (r < 0.5) f.buf = { h: 1, t: 0 }; else if (r < 0.68) { f.in = 4; b.next = now + 260 + rint(st, 420); } else if (r < 0.8) f.in = 2;
}

// привычки соперников на карте: у каждого своя, и против каждой есть приём
function habit(st, f, o, d, r, now) {
  const b = f.bot, hit = h => { f.buf = { h, t: 0 }; return true; }, near = d <= 19;
  switch (f.m.style) {
    case 'heavy': if (!near) { f.in = 1; return true; } if (r < 0.62) return hit(1); f.in = r < 0.8 ? 2 : 0; return true; // только замахи
    case 'jab': if (!near) { f.in = 1; return true; } if (r < 0.8) { b.next = now + 60 + rint(st, 120); return hit(0); } return true; // сыплет быстрыми
    case 'wall': if (!near) { f.in = r < 0.75 ? 1 : 4; return true; } if (o.s === 'dizzy') return hit(1); if (r < 0.72) { f.in = 4; b.next = now + 380 + rint(st, 420); return true; } return hit(r < 0.86 ? 0 : 1); // сидит в блоке
    case 'back': if (d < 15 && r < 0.6) { f.in = 2; b.next = now + 260; return true; } if (near && r > 0.55) return hit(1); return false; // отходит и бьёт в ответ
    case 'rush': if (!near) { f.in = 1; b.next = now + 60; return true; } return hit(r < 0.45 ? 0 : 1); // прёт вперёд
    case 'echo': if (!near) { f.in = 1; return true; } if (r < 0.75 && b.saw != null) return hit(b.saw); return false; // повторяет твой последний удар
  }
  return false;
}

function step(st, now) {
  let changed = false;
  st.odd = !st.odd;
  for (const f of st.odd ? [st.f[1], st.f[0]] : st.f) {
    if (f.bot) bot(st, f, now); else if (!st.online(f.id)) { f.in = 0; f.buf = null; }
    f.t += DT;
    if (f.m.heal && f.s !== 'ko' && now - f.hitAt > 1500) f.hp = Math.min(f.m.hp, f.hp + f.m.heal * DT);
    if (f.buf && (f.buf.t += DT) > 0.2) f.buf = null; // нажал чуть раньше времени: удар запомнился
    if (f.dur && f.t >= f.dur) go(f, 'idle');
    if (MOVES[f.s] && f.t >= MOVES[f.s].end) go(f, 'idle');
    f.tired = Math.max(0, f.tired - DT * (f.s === 'block' ? 0 : 0.8));
    if (!FREE.has(f.s)) continue;
    if (f.buf) { const s = f.buf.h ? (f.rage >= F.RAGE ? 'rage' : 'heavy') : 'jab'; f.buf = null; go(f, s); const o = other(st, f); if (o.bot) o.bot.saw = s === 'jab' ? 0 : 1; if (s === 'rage') st.ev.push(['r', f.i]); continue; }
    // за блоком нельзя сидеть вечно: устал, руки опустились
    if (f.in === 4 && !f.lock) {
      if (f.s !== 'block') go(f, 'block');
      f.tired += DT; if (f.tired >= F.TIRED) { f.lock = true; go(f, 'idle'); }
      continue;
    }
    if (f.lock && f.tired <= 0.5) f.lock = false;
    const dir = f.x < other(st, f).x ? 1 : -1, w = f.in === 1 ? 'fwd' : f.in === 2 ? 'back' : 'idle';
    if (f.s !== w) go(f, w);
    if (w === 'fwd') f.x += dir * F.SPEED * f.m.spd * DT; if (w === 'back') f.x -= dir * F.BACK * f.m.spd * DT;
  }
  const [a, b] = st.f;
  // рывок сильных ударов вперёд
  for (const f of st.f) if ((f.s === 'heavy' || f.s === 'rage') && f.t > MOVES[f.s].hit - 0.14 && f.t < MOVES[f.s].hit) f.x += (f.x < other(st, f).x ? 1 : -1) * (f.s === 'rage' ? 75 : 34) * DT;
  // удары в один такт засчитываются обоим
  const ready = st.f.filter(f => MOVES[f.s] && !f.done && f.t >= MOVES[f.s].hit).map(f => [f, f.s]);
  for (const [f] of ready) f.done = true;
  if (ready.length === 2) { // оба ударили одновременно: сильный важнее быстрого, равные достают друг друга
    const [[p, ps], [q, qs]] = rint(st, 2) ? ready : [ready[1], ready[0]], rank = { jab: 0, heavy: 1, rage: 2 };
    if (rank[ps] !== rank[qs]) changed = strike(st, rank[ps] > rank[qs] ? p : q, rank[ps] > rank[qs] ? q : p) || changed;
    else { if (strike(st, p, q)) changed = true; q.s = qs; q.t = MOVES[qs].hit; if (strike(st, q, p)) changed = true; go(q, 'hurt', MOVES[ps].hurt); if (p.hp <= 0 && q.hp <= 0) (rint(st, 2) ? p : q).hp = 1; }
  } else if (ready.length && strike(st, ready[0][0], other(st, ready[0][0]))) changed = true;
  // не проходят друг сквозь друга и не уходят за край
  const left = a.x < b.x ? a : b, right = left === a ? b : a, over = F.GAP - (right.x - left.x);
  if (over > 0) { left.x -= over / 2; right.x += over / 2; }
  for (const f of st.f) f.x = Math.max(F.PAD, Math.min(F.W - F.PAD, f.x));
  if (right.x - left.x < F.GAP) { if (left.x <= F.PAD) right.x = left.x + F.GAP; else left.x = right.x - F.GAP; }
  return changed;
}

function endRound(st, now, why) {
  const [a, b] = st.f; let w;
  const [pa, pb] = [a.hp / a.m.hp, b.hp / b.m.hp];
  if (pa !== pb) w = pa > pb ? a : b;
  else if (st.dmg[0] !== st.dmg[1]) w = st.dmg[0] > st.dmg[1] ? a : b;
  else w = st.f[rint(st, 2)];
  const l = other(st, w);
  w.wins++; st.on = false; st.why = why;
  go(w, 'win'); if (l.hp <= 0) go(l, 'ko'); else go(l, 'dizzy', 9);
  st.ev.push(['k', l.i]);
  if (w.wins >= st.need) return finish(st, w, why);
  for (const f of st.f) st.msg[f.id] = f === w ? 'Раунд твой!' : `Раунд за ${st.nick(w.id)}`;
  st.round++; st.t0 = now + PAUSE_MS;
}

function finish(st, w, why) {
  const l = other(st, w);
  st.over = true; st.on = false; st.winner = w.id;
  st.msg[w.id] = why === 'forfeit' ? 'Соперник пропал, победа засчитана' : why === 'time' ? 'Время вышло, у тебя больше здоровья. Победа!' : 'Нокаут! Победа';
  st.msg[l.id] = why === 'forfeit' ? 'Ты пропал слишком надолго, засчитано поражение' : why === 'time' ? `Время вышло, у ${st.nick(w.id)} больше здоровья` : `${st.nick(w.id)} отправил тебя в нокаут`;
}

const shot = (st, now) => ({
  T: Math.round(now - st.t0), on: st.on ? 1 : 0,
  f: st.f.map(f => [Math.round(f.x * 10), Math.ceil(f.hp), Math.round(f.rage), STATES.indexOf(f.s), Math.round(f.t * 100), f.look, f.lock ? 1 : 0]),
});

export default {
  id: 'fight', name: 'Файтинг', group: 2, realtime: true,
  rules: 'Бой один на один до двух раундов. Быстрый удар сбивает замах сильного, сильный пробивает блок, блок останавливает быстрый. Накопил ярость: следующий сильный удар станет сокрушительным.',

  create(ids, ctx, now) {
    const st = { ids, nick: ctx.nick, online: ctx.online, t0: now + START_MS, on: false, round: 1, ev: [], msg: {}, hits: [0, 0], dmg: [0, 0], over: false, winner: null, last: now, why: '', rnd: ctx.rnd || null, need: ctx.wins || F.WINS, limit: ctx.limit || LIMIT_MS };
    st.f = ids.map((id, i) => { const sk = ctx.skill(id); st.msg[id] = 'Выбери бойца. Бой вот-вот начнётся'; return { i, id, m: { ...SAME, ...(ctx.mod?.(id) || {}) }, hitAt: 0, look: rint(st, F.LOOKS), wins: 0, rage: 0, in: 0, lock: false, bot: sk == null ? null : { skill: sk, next: 0 } }; });
    if (st.f[0].look === st.f[1].look) st.f[1].look = (st.f[1].look + 1) % F.LOOKS;
    reset(st);
    return st;
  },

  act(st, id, m) {
    const f = st.f.find(x => x.id === id);
    if (!f || st.over) return false;
    if (m.k === 'mv') { f.in = [1, 2, 4].includes(m.d) ? m.d : 0; return false; }
    if (m.k === 'hit') { if (st.on) f.buf = { h: m.h ? 1 : 0, t: 0 }; return false; }
    // бойца меняют только до первого раунда
    if (m.k === 'look' && !st.on && st.round === 1 && Number.isInteger(m.c) && m.c >= 0 && m.c < F.LOOKS) { f.look = m.c; return true; }
    return false;
  },

  waiting() { return []; },
  auto() { return false; },

  tick(st, now) {
    if (st.over) return false;
    let changed = false;
    if (!st.on && now >= st.t0) {
      if (st.round > 1 || st.f.some(f => f.s === 'win')) { const rage = st.f.map(f => f.rage); reset(st); st.f.forEach((f, i) => (f.rage = rage[i])); }
      st.on = true; st.last = now; changed = true; st.dmg = [0, 0];
      for (const f of st.f) { f.buf = null; st.msg[f.id] = st.need > 1 ? `Раунд ${st.round}. Бей!` : 'Бей!'; }
    }
    if (!st.on) { st.last = now; return changed; }
    while (st.on && now - st.last >= DT * 1000) {
      st.last += DT * 1000;
      if (step(st, now)) changed = true;
      if (st.f.some(f => f.hp <= 0)) { endRound(st, now, 'ko'); return true; }
    }
    if (st.on && now >= st.t0 + st.limit) { endRound(st, now, 'time'); return true; }
    return changed;
  },

  forfeit(st, id) {
    const f = st.f.find(x => x.id === id);
    if (!f || st.over) return false;
    finish(st, other(st, f), 'forfeit'); return true;
  },

  rt(st, now) { const s = { ...shot(st, now), e: st.ev }; st.ev = []; return s; },

  view(st, id, now) {
    const me = id ? st.f.findIndex(f => f.id === id) : -1;
    return { ids: st.ids, me, c: { W: F.W, PAD: F.PAD, GAP: F.GAP, SPEED: F.SPEED, BACK: F.BACK, HP: F.HP, WINS: st.need, LOOKS: F.LOOKS }, round: st.round, wins: st.f.map(f => f.wins), hp: st.f.map(f => Math.ceil(f.hp)), max: st.f.map(f => f.m.hp), looks: st.f.map(f => f.look),
      startIn: st.on ? 0 : Math.max(0, st.t0 - now), limitIn: Math.max(0, st.t0 + st.limit - now), canLook: !st.on && st.round === 1 && !st.over,
      over: st.over, winner: st.winner, msg: id ? st.msg[id] || '' : '', win: !!id && st.winner === id, snap: { ...shot(st, now), e: [] } };
  },

  score(st) { return Object.fromEntries(st.f.map(f => [f.id, f.wins])); },
  summary(st, id) { const f = st.f.find(x => x.id === id); return f ? `Раунды ${f.wins}:${other(st, f).wins}, попаданий ${st.hits[f.i]}` : ''; },
};
