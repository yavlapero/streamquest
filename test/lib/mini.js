// Условный игрок для мини-игр похода: решает с задержкой lag тактов и с вероятностью e ошибается или зевает.
import * as T from '../../games/trek.js';
import { GAMES } from '../../games/mini.js';
const to = (s, x, r = 3) => (x < s.x - r ? 1 : x > s.x + r ? 2 : 0), COL = i => 16 + i * 32;
const BOT = {
  catch(s) { const f = s.it.filter(i => i.k === 'fish' && i.y < 60 && Math.abs(i.x - s.x) / 2.7 < (60 - i.y) / i.v + 3).sort((a, b) => b.y - a.y)[0], b = s.it.find(i => i.k === 'boot' && i.y > 30 && i.y < 63 && Math.abs(i.x - s.x) < 16); if (b) return { d: b.x > s.x ? (s.x < 24 ? 2 : 1) : (s.x > 136 ? 1 : 2) }; return { d: f ? to(s, f.x) : 0 }; },
  sneak: s => ({ d: s.m === 'away' ? 2 : 0 }),
  run: s => ({ a: s.y === 0 && s.it.some(i => !i.ok && i.x - 34 < i.w / 2 + 3 + s.v * 10 && i.x > 34) }),
  mow: s => ({ a: !s.lock && Math.abs(s.pos - s.z) < s.w / 3 }),
  stack: s => ({ a: Math.abs(s.c.x - s.st[s.st.length - 1].x) < Math.max(3, Math.abs(s.c.v)) }),
  bull(s) { const b = s.b; if (s.m === 'dizzy') return Math.abs(b.x - s.x) < 18 ? { d: 0, a: s.y === 0 } : { d: to(s, b.x) }; if (s.m === 'dash') return { d: 0, a: s.y === 0 && Math.abs(b.x - s.x) < 46 && (b.x < s.x) === (b.dir > 0) }; return { d: to(s, b.x > 80 ? 44 : 116, 6) }; },
  simon: s => (s.m === 'play' && !s.off ? { p: s.q[s.i] } : {}),
  shoot(s) { const m = s.it.filter(i => i.k === 'mark').map(i => ({ i, x: i.x + i.v * (62 - i.y) / 4.6 })).filter(o => o.x > 10 && o.x < 150).sort((a, b) => Math.abs(a.x - s.x) - Math.abs(b.x - s.x))[0]; if (!m) return { d: 0 }; const owl = s.it.some(i => i.k === 'owl' && Math.abs(i.x + i.v * (62 - i.y) / 4.6 - s.x) < 12); return { d: to(s, m.x - 2, 4), a: Math.abs(m.x - 2 - s.x) < 5 && !owl && !s.lock }; },
  chop: s => ({ p: s.tr[0] === s.side || s.tr[1] === s.side ? (s.side > 0 ? 0 : 2) : (s.side > 0 ? 2 : 0) }),
  roots(s) { if (s.m === 'open') return Math.abs(s.x - COL(s.h)) < 12 ? { d: 0, a: true } : { d: to(s, COL(s.h)) }; const safe = [0, 1, 2, 3, 4].filter(i => !s.c.includes(i)).sort((a, b) => Math.abs(COL(a) - s.x) - Math.abs(COL(b) - s.x))[0]; return { d: to(s, COL(safe)) }; },
  hop(s) { const G = GAMES.hop; if (s.row === 5) return { a: true }; const l = s.ln[s.row], near = G.pads(s, s.row + 1).some(p => Math.abs(p - s.x) < l.w / 2 - 5); return { d: s.row ? to(s, 80, 26) : 0, a: near }; },
  whack: s => (s.u && s.u.k === 'kik' && !s.lock && (!s.bat || s.bat.t < s.u.at) ? { p: s.u.h } : {}),
  climb(s) { const up = s.vy > 0 ? s.py + s.vy * s.vy / 0.6 : s.py, p = s.pl.filter(q => q.y < up - 3 && q.y > s.py - 50 && Math.abs(q.x - s.x) < 74).sort((a, b) => b.y - a.y)[0]; return { d: p ? to(s, p.x, 5) : 0 }; },
  cart(s) { const r = s.it.filter(i => !i.ok).sort((a, b) => b.y - a.y)[0]; if (!r || !r.b[s.lane]) return {}; const L = [0, 1, 2].filter(i => !r.b[i]).sort((a, b) => Math.abs(a - s.lane) - Math.abs(b - s.lane))[0]; return { p: L < s.lane ? 0 : 2 }; },
  ghost(s) { // прикидывает вперёд: след тени известен
    const G = GAMES.ghost, want = to(s, s.gem.x, 4), up = !s.vy && s.y === G.floor(s.x, s.y), high = s.gem.y > 20 && Math.abs(s.gem.x - s.x) < 34 && Math.abs(s.gem.x - s.x) > 6;
    for (const [d, a] of high ? [[want, 1], [want, 0], [0, 1], [0, 0], [3 - want, 0]] : [[want, 0], [want, 1], [0, 1], [0, 0], [3 - want, 0], [3 - want, 1]]) { if (a && !up) continue; let x = s.x, y = s.y, v = a ? 5 : s.vy, bad = false;
      for (let k = 1; k < 24 && !bad; k++) { x = Math.max(8, Math.min(152, x + (d === 1 ? -2.3 : d === 2 ? 2.3 : 0))); y += v; v -= 0.38; const f = G.floor(x, y - v); if (v < 0 && y <= f) { y = f; v = 0; } for (let g = 1; g <= 1 + Math.floor(s.score / 6); g++) { const h = s.hi[s.hi.length - 1 - 56 * g + k]; if (h && Math.abs(h[0] - x) < 9 && Math.abs(h[1] - y) < 15) bad = true; } }
      if (!bad) return { d, a: !!a }; }
    return { d: 0, a: up }; },
  duel: s => (s.m === 'hit' && !s.fake ? { p: s.a } : {}),
  final(s) { if (s.m === 'open') return s.x > 112 ? { d: 0, a: s.y === 0 } : { d: 2 }; const w = s.w.some(q => s.t >= q.at - 3 && q.x - s.x < 24 && q.x > s.x - 4), r = s.r.find(q => s.t >= q.at - 14 && Math.abs(q.x - s.x) < 15); let d = 0; if (s.m === 'warn' || s.m === 'up') { const f = [0, 1, 2, 3].filter(i => !s.c.includes(i)).sort((a, b) => Math.abs(COL(a) - s.x) - Math.abs(COL(b) - s.x))[0]; d = to(s, COL(f)); } else if (r) d = r.x > s.x ? (s.x < 22 ? 2 : 1) : (s.x > 112 ? 1 : 2); return { d, a: w && s.y === 0 }; },
};
// что видно заранее, к тому человек готовится: там не задержка, а неточность
const AHEAD = new Set(['run', 'mow', 'stack', 'bull', 'hop', 'ghost', 'final', 'shoot']);
export function player(n, seed, e = 0.1, lag = 7) {
  const s = T.begin(n, seed), log = [], q = [], bot = BOT[s.g]; let at = 0, d = 0, hold = 0, idle = 0, wait = 1, r = seed * 13 + 5;
  const R = () => { r = (r * 48271) % 2147483647; return r / 2147483647; }, press = c => { log.push(s.n - at, c); at = s.n; T.press(s, c); }; R(); R();
  while (!s.over && s.n < T.MAX_TICKS) {
    if (s.n > T.LEAD) {
      const w = { ...bot(s) }; if (R() < e / 12) idle = 9; if (idle > 0) { idle--; w.a = false; w.p = undefined; w.d = d; }
      q.push(w); const o = AHEAD.has(s.g) ? (q.length > wait ? q.splice(0, q.length - wait)[0] : {}) : q.length > lag ? q.shift() : {}; if (hold) hold--;
      if (o.d !== undefined && o.d !== d) { d = o.d; press(d); }
      if (!hold && (o.a || o.p !== undefined)) { const p = o.p === undefined ? 1 : R() < e / 5 ? Math.floor(R() * 3) : o.p; press(p === 0 ? 1 : p === 2 ? 2 : 5); if (GAMES[s.g].pick && p !== 1) press(0); hold = s.g === 'chop' ? 3 : lag + 3; q.length = 0; wait = Math.floor(R() * (1 + e * 14)); }
    }
    T.tick(s);
  }
  return { ...T.outcome(s), log, score: s.score, need: s.need, lives: s.lives };
}
