// Условный игрок для проверок: видит соперника с задержкой в четверть секунды и иногда ошибается.
import * as T from '../../games/trek.js';
export function human(n, seed, e = 0.3, lag = 8) {
  const st = T.begin(n, seed), q = [], log = []; let r = seed * 31 + 7, mv = -1, next = 0, at = 0, jabs = 0, heavies = 0, last = '';
  const R = () => { r = (r * 48271) % 2147483647; return r / 2147483647; };
  const press = c => { if (c < 5) { if (mv === c) return; mv = c; } log.push(st.n - at, c); at = st.n; T.press(st, c); };
  while (!st.over && st.n < T.MAX_TICKS) {
    const [m, o] = st.f, d = Math.abs(o.x - m.x); q.push(o.s); const s = q.length > lag ? q[q.length - 1 - lag] : 'idle';
    if (s !== last) { if (s === 'jab') jabs++; if (s === 'heavy') heavies++; last = s; }
    if (st.on && st.n >= next) {
      next = st.n + 5 + Math.floor(R() * 7); const x = R();
      if (R() < e) press([0, 1, 2, 4, 5, 6][Math.floor(R() * 6)]); else if (d > 17) press(1); else if (s === 'heavy' || s === 'rage') press(5); else if (s === 'dizzy' || s === 'block' || m.rage >= 100) { press(0); press(6); }
      else if (s === 'jab' || x < jabs / (jabs + heavies + 1) * 0.6) { press(4); next = st.n + 12 + Math.floor(R() * 8); } else press(x < 0.8 ? 5 : 6);
    }
    T.tick(st);
  }
  return { ...T.outcome(st), log };
}
