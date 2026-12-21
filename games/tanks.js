// Танки на одну кнопку, до трёх в бою. Держишь — едешь вперёд. Отпустил — выстрел, и танк крутится в другую сторону.
// Сервер считает физику 30 раз в секунду, игрокам 15 раз в секунду уходит снимок.
import { randomInt } from 'node:crypto';

export const T = { W: 100, H: 100, R: 3.4, SPEED: 24, ROT: 2.7, BS: 52, BR: 0.9, LIFE: 3.2, BOUNCE: 3, RELOAD: 0.55, MAXB: 3, HP: 3 };
const DT = 1 / 30;
const FAST = !!process.env.SQ_FAST;
const START_MS = FAST ? 200 : 3500;     // отсчёт перед боем
const LIMIT_MS = FAST ? 15000 : 75000;  // потом побеждает тот, у кого больше жизней
const COLORS = ['#ff4d3d', '#2f8cff', '#ffd23d'];

// арены: прямоугольники стен внутри поля 100×100
const ARENAS = [
  [[42, 20, 16, 6], [42, 74, 16, 6], [20, 42, 6, 16], [74, 42, 6, 16], [46, 46, 8, 8]],
  [[26, 26, 9, 9], [65, 26, 9, 9], [26, 65, 9, 9], [65, 65, 9, 9]],
  [[30, 44, 40, 6], [47, 18, 6, 18], [47, 58, 6, 22]],
  [[20, 30, 22, 5], [58, 30, 22, 5], [20, 65, 22, 5], [58, 65, 22, 5], [47, 40, 6, 20]],
];
const SPAWN = { 2: [[12, 12], [88, 88]], 3: [[12, 12], [88, 12], [50, 90]] };

const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const inRect = (x, y, r, w) => x > w[0] - r && x < w[0] + w[2] + r && y > w[1] - r && y < w[1] + w[3] + r;
const solid = (st, x, y, r = 0) => x < r || y < r || x > T.W - r || y > T.H - r || st.walls.some(w => inRect(x, y, r, w));

// выталкиваем круг танка из стен и за края поля
function pushOut(st, t) {
  for (const w of st.walls) {
    const cx = Math.max(w[0], Math.min(t.x, w[0] + w[2])), cy = Math.max(w[1], Math.min(t.y, w[1] + w[3]));
    const dx = t.x - cx, dy = t.y - cy, d = Math.hypot(dx, dy);
    if (d < T.R) {
      if (d > 1e-6) { t.x = cx + dx / d * T.R; t.y = cy + dy / d * T.R; }
      else { t.x -= Math.cos(t.a) * T.R; t.y -= Math.sin(t.a) * T.R; }
    }
  }
  t.x = Math.max(T.R, Math.min(T.W - T.R, t.x));
  t.y = Math.max(T.R, Math.min(T.H - T.R, t.y));
}

function sight(st, x0, y0, x1, y1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let k = 1; k < n; k++) if (solid(st, x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)) return false;
  return true;
}

function fire(st, t, a) {
  if (Number.isFinite(a) && Math.abs(wrap(a - t.a)) < 0.8) t.a = wrap(a); // доверяем углу с экрана игрока, но в пределах разумного
  if (t.rl > 0 || st.bullets.filter(b => b.o === t.i).length >= T.MAXB) return;
  const x = t.x + Math.cos(t.a) * (T.R + T.BR + 0.4), y = t.y + Math.sin(t.a) * (T.R + T.BR + 0.4);
  t.rl = T.RELOAD;
  st.shots[t.i]++;
  st.ev.push(['f', t.i]);
  if (solid(st, x, y, T.BR)) { st.ev.push(['w', +x.toFixed(1), +y.toFixed(1)]); return; }
  st.bullets.push({ x, y, vx: Math.cos(t.a) * T.BS, vy: Math.sin(t.a) * T.BS, o: t.i, life: T.LIFE, bn: 0, age: 0 });
}

function press(st, t, down, a) {
  if (!t.alive) return;
  if (down) { t.hold = true; return; }
  if (!t.hold) return;
  t.hold = false;
  t.dir = -t.dir;
  if (st.on) fire(st, t, a);
}

// бот: ждёт, пока ствол повернётся на цель, и коротко жмёт. Если цель далеко, подъезжает
function bot(st, t, now) {
  const b = t.bot;
  if (now < b.next) return;
  if (t.hold) { if (now >= b.until) { press(st, t, false); b.next = now + 120 + randomInt(260); } return; }
  const foes = st.tanks.filter(o => o.alive && o !== t);
  if (!foes.length) return;
  const f = foes.reduce((p, o) => (Math.hypot(o.x - t.x, o.y - t.y) < Math.hypot(p.x - t.x, p.y - t.y) ? o : p));
  const dist = Math.hypot(f.x - t.x, f.y - t.y), want = Math.atan2(f.y - t.y, f.x - t.x);
  const diff = Math.abs(wrap(want + b.err - t.a));
  const clear = sight(st, t.x, t.y, f.x, f.y);
  if (diff < 0.14 && clear && t.rl <= 0) { t.hold = true; b.until = now + 40; b.err = (Math.random() - 0.5) * b.skill * 0.9; return; }
  if (diff < 0.3 && (dist > 42 || !clear) && Math.random() < 0.08) { t.hold = true; b.until = now + 300 + randomInt(500); return; }
  if (Math.random() < 0.006) { t.hold = true; b.until = now + 250 + randomInt(400); }
}

function step(st, now) {
  for (const t of st.tanks) {
    if (!t.alive) continue;
    if (t.bot && st.on) bot(st, t, now);
    if (!t.bot && !st.online(t.id) && t.hold) t.hold = false;
    t.rl = Math.max(0, t.rl - DT);
    if (!st.on) continue;
    if (t.hold) { t.x += Math.cos(t.a) * T.SPEED * DT; t.y += Math.sin(t.a) * T.SPEED * DT; pushOut(st, t); }
    else t.a = wrap(t.a + t.dir * T.ROT * DT);
  }
  // танки не проходят друг сквозь друга
  for (let i = 0; i < st.tanks.length; i++) for (let j = i + 1; j < st.tanks.length; j++) {
    const p = st.tanks[i], q = st.tanks[j];
    if (!p.alive || !q.alive) continue;
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
    if (d < 2 * T.R && d > 1e-6) { const k = (2 * T.R - d) / 2 / d; p.x -= dx * k; p.y -= dy * k; q.x += dx * k; q.y += dy * k; pushOut(st, p); pushOut(st, q); }
  }
  let changed = false;
  const h = DT / 2;
  for (const b of st.bullets) {
    for (let s = 0; s < 2 && !b.dead; s++) {
      b.x += b.vx * h;
      if (solid(st, b.x, b.y, T.BR)) { b.x -= b.vx * h; b.vx = -b.vx; b.bn++; }
      b.y += b.vy * h;
      if (solid(st, b.x, b.y, T.BR)) { b.y -= b.vy * h; b.vy = -b.vy; b.bn++; }
      b.life -= h; b.age += h;
      if (b.bn > T.BOUNCE || b.life <= 0) { b.dead = true; st.ev.push(['w', +b.x.toFixed(1), +b.y.toFixed(1)]); break; }
      for (const t of st.tanks) {
        if (!t.alive || (t.i === b.o && b.age < 0.25 && !b.bn)) continue;
        if (Math.hypot(t.x - b.x, t.y - b.y) < T.R + T.BR) {
          b.dead = true; t.hp--; changed = true;
          st.hits[b.o]++;
          st.ev.push(['h', t.i, +b.x.toFixed(1), +b.y.toFixed(1)]);
          if (t.hp <= 0) kill(st, t, now, b.o);
          break;
        }
      }
    }
  }
  st.bullets = st.bullets.filter(b => !b.dead);
  return changed;
}

function kill(st, t, now, by) {
  t.alive = false; t.hold = false; t.hp = 0; t.died = now;
  st.ev.push(['d', t.i]);
  const killer = by != null && by !== t.i ? st.tanks[by] : null;
  st.msg[t.id] = killer ? `Тебя подбил ${st.nick(killer.id)}` : by === t.i ? 'Подбил сам себя рикошетом' : 'Танк уничтожен';
  if (killer) st.msg[killer.id] = `Ты подбил ${st.nick(t.id)}`;
}

function finish(st, now, why) {
  const alive = st.tanks.filter(t => t.alive);
  let w;
  if (alive.length === 1) w = alive[0];
  else {
    // время вышло: больше жизней, потом больше попаданий. Все подбиты разом: последний подбитый
    const pool = alive.length ? alive : [...st.tanks].sort((a, b) => b.died - a.died).slice(0, 1);
    const key = t => t.hp * 1000 + st.hits[t.i], top = Math.max(...pool.map(key));
    const best = pool.filter(t => key(t) === top);
    w = best[randomInt(best.length)];
  }
  st.over = true; st.winner = w.id; st.on = false;
  for (const t of st.tanks) st.msg[t.id] = t === w
    ? (why === 'time' ? 'Время вышло, у тебя больше всех жизней. Победа!' : why === 'forfeit' ? 'Соперники пропали, победа засчитана' : 'Последний на поле. Победа!')
    : (why === 'time' ? `Время вышло. Победил ${st.nick(w.id)}` : st.msg[t.id] || `Победил ${st.nick(w.id)}`);
}

export default {
  id: 'tanks', name: 'Танки', group: 3, realtime: true,
  rules: 'До трёх танков на поле, одна кнопка. Держишь, едешь вперёд. Отпустил, выстрел, и танк крутится в другую сторону. Снаряды отскакивают от стен. Три попадания, и танк выбыл.',

  create(ids, ctx, now) {
    const sp = SPAWN[ids.length] || SPAWN[3];
    const st = { ids, nick: ctx.nick, skill: ctx.skill, online: ctx.online, walls: ARENAS[randomInt(ARENAS.length)], t0: now + START_MS, on: false, bullets: [], ev: [], msg: {}, shots: [], hits: [], over: false, winner: null, last: now };
    st.tanks = ids.map((id, i) => {
      const [x, y] = sp[i];
      const sk = ctx.skill(id);
      st.shots.push(0); st.hits.push(0);
      st.msg[id] = 'Держи кнопку, чтобы ехать. Отпусти, чтобы выстрелить';
      return { i, id, x, y, a: Math.atan2(50 - y, 50 - x) + (Math.random() - 0.5), dir: randomInt(2) ? 1 : -1, hold: false, hp: T.HP, alive: true, rl: 0, died: 0, bot: sk == null ? null : { skill: sk, next: 0, until: 0, err: 0 } };
    });
    return st;
  },

  act(st, id, m) {
    if (st.over || m.k !== 'in') return false;
    const t = st.tanks.find(x => x.id === id);
    if (t) press(st, t, !!m.d, Number(m.a));
    return false; // ввод не меняет турнир, его видно в снимках
  },

  waiting() { return []; },
  auto() { return false; },

  tick(st, now) {
    if (st.over) return false;
    let changed = false;
    if (!st.on && now >= st.t0) { st.on = true; changed = true; }
    while (now - st.last >= DT * 1000) { st.last += DT * 1000; if (step(st, now)) changed = true; }
    const alive = st.tanks.filter(t => t.alive).length;
    if (alive <= 1) { finish(st, now, 'kill'); return true; }
    if (st.on && now >= st.t0 + LIMIT_MS) { finish(st, now, 'time'); return true; }
    return changed;
  },

  forfeit(st, id, now) {
    const t = st.tanks.find(x => x.id === id);
    if (!t || !t.alive || st.over) return false;
    kill(st, t, now, null);
    st.msg[id] = 'Ты пропал слишком надолго, танк снят с боя';
    if (st.tanks.filter(x => x.alive).length <= 1) finish(st, now, 'forfeit');
    return true;
  },

  // снимок для живой картинки
  rt(st, now) {
    const s = {
      T: now - st.t0,
      k: st.tanks.map(t => [Math.round(t.x * 10), Math.round(t.y * 10), Math.round(t.a * 1000), t.hold ? 1 : 0, t.dir, t.hp, t.alive ? 1 : 0, t.rl > 0 ? 0 : 1]),
      b: st.bullets.map(b => [Math.round(b.x * 10), Math.round(b.y * 10), Math.round(b.vx * 10), Math.round(b.vy * 10), b.o]),
      e: st.ev,
    };
    st.ev = [];
    return s;
  },

  view(st, id, now) {
    const me = id ? st.tanks.findIndex(t => t.id === id) : -1;
    return {
      walls: st.walls, consts: T, colors: COLORS.slice(0, st.tanks.length), ids: st.ids,
      hp: st.tanks.map(t => t.hp), alive: st.tanks.map(t => t.alive),
      startIn: Math.max(0, st.t0 - now), limitIn: Math.max(0, st.t0 + LIMIT_MS - now),
      over: st.over, winner: st.winner, me, msg: id ? st.msg[id] || '' : '', win: !!id && st.winner === id,
      snap: { T: now - st.t0, k: st.tanks.map(t => [Math.round(t.x * 10), Math.round(t.y * 10), Math.round(t.a * 1000), t.hold ? 1 : 0, t.dir, t.hp, t.alive ? 1 : 0, 1]), b: [], e: [] },
    };
  },

  score(st) { return Object.fromEntries(st.tanks.map(t => [t.id, t.hp])); },
  summary(st, id) { const t = st.tanks.find(x => x.id === id); return t ? `${st.hits[t.i]} попаданий из ${st.shots[t.i]} выстрелов` : ''; },
};
