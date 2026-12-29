// Семнадцать мини-игр похода. Поле 160×108 точек, земля на высоте 92, такт 1/30 секунды.
// Управление одно на всех: влево, вправо и одна кнопка. Синусов тут нет нарочно: у разных браузеров они чуть расходятся,
// а сервер должен получить точно такой же бой. Рисует всё public/g-mini.js.
const ri = (s, a, b) => a + Math.floor(s.rnd() * (b - a)), cl = (v, a, b) => Math.max(a, Math.min(b, v));
export const tri = t => { const u = ((t % 1) + 1) % 1; return u < 0.5 ? u * 4 - 1 : 3 - u * 4; };
const fx = (s, k, x, y) => { s.fx.push({ k, n: s.t, x, y }); if (s.fx.length > 14) s.fx.shift(); };
const end = (s, win) => { if (!s.over) { s.over = true; s.win = win; } };
function hurt(s) { if (s.inv > 0 || s.over) return false; s.lives--; s.inv = 34; s.miss++; fx(s, 'hurt', s.x, 92 - s.y); if (s.lives <= 0) end(s, false); return true; }
function gain(s, x = s.x, y = 60) { s.score++; fx(s, 'gain', x, y); if (s.score >= s.need) end(s, true); }
const walk = (s, v, a = 8, b = 152) => { s.x = cl(s.x + s.d * v, a, b); if (s.d) s.face = s.d; };
const jump = (s, v) => { if (s.y === 0 && !s.vy) { s.vy = v; fx(s, 'jump', s.x, 92); } };
const fly = (s, g) => { if (s.vy || s.y > 0) { s.y += s.vy; s.vy -= g; if (s.y <= 0) { s.y = 0; s.vy = 0; } } };
const mode = (s, m, len) => { s.m = m; s.m0 = s.t; s.mt = s.t + len; };
const COL = i => 16 + i * 32; // пять полос
const cols = (s, k) => { const a = [0, 1, 2, 3, 4], out = []; while (out.length < k) out.push(a.splice(ri(s, 0, a.length), 1)[0]); return out; };

export const GAMES = {
  // лови рыбу, башмаки пропускай
  catch: { need: 14, sec: 45, init(s) { s.x = 18; s.it = []; s.nx = 0; }, step(s) {
    walk(s, 2.7); if (s.t >= s.nx) { s.it.push({ x: ri(s, 14, 147), y: 22, k: s.rnd() < 0.24 ? 'boot' : 'fish', v: 1.1 + s.t / 1300 }); s.nx = s.t + Math.max(15, 27 - Math.floor(s.t / 90)); }
    s.it = s.it.filter(i => { i.y += i.v; if (i.y > 52 && i.y < 63 && Math.abs(i.x - s.x) < (i.k === 'fish' ? 13 : 8)) { if (i.k === 'fish') gain(s, i.x, 48); else hurt(s); return false; } return i.y < 92; });
  } },
  // иди, пока сторож отвернулся
  sneak: { need: 3, sec: 50, init(s) { s.x = 12; mode(s, 'away', 40); }, step(s) {
    if (s.t >= s.mt) { if (s.m === 'away') mode(s, 'warn', 14); else if (s.m === 'warn') mode(s, 'look', ri(s, 28, 52)); else mode(s, 'away', ri(s, 34, 82)); }
    if (s.m === 'look' && s.d && s.t - s.m0 > 4) { if (hurt(s)) s.x = Math.max(12, s.x - 22); } else if (!s.inv || s.m !== 'look') walk(s, 0.62, 12, 150);
    if (s.score < 3 && s.x >= [56, 100, 142][s.score]) gain(s, s.x, 56);
  } },
  // прыгай через заборы, стадо бежит следом
  run: { need: 15, sec: 50, init(s) { s.x = 34; s.it = []; s.nx = 20; s.v = 2.1; }, step(s) {
    s.v = 2.1 + s.t / 950; fly(s, 0.36); if (s.t >= s.nx) { const l = s.rnd() < 0.35; s.it.push({ x: 172, k: l ? 'log' : 'fence', w: l ? 13 : 5, h: l ? 9 : 12 }); s.nx = s.t + Math.round(ri(s, 38, 66) * 2.1 / s.v) + 6; }
    s.it = s.it.filter(i => { i.x -= s.v; if (!i.hit && Math.abs(i.x - 34) < i.w / 2 + 3 && s.y < i.h - 2) { i.hit = true; hurt(s); } if (!i.ok && i.x < 22) { i.ok = true; if (!i.hit) gain(s, 34, 60); } return i.x > -12; });
  }, act(s) { jump(s, 4.4); } },
  // коси, когда коса над высокой травой
  mow: { need: 10, sec: 45, init(s) { s.z = 60; s.ph = 0; s.lock = 0; }, step(s) { s.ph += 1 / 74 + s.score / 1500; s.pos = 50 + tri(s.ph) * 48; s.w = 30 - s.score * 1.4; if (s.lock) s.lock--; }, act(s) {
    if (s.lock) return; s.lock = 10; if (Math.abs(s.pos - s.z) <= s.w / 2 + 1) { gain(s, 30 + s.z, 70); let z = s.z; while (Math.abs(z - s.z) < 18) z = ri(s, 16, 85); s.z = z; } else hurt(s);
  } },
  // складывай мешки ровно
  stack: { need: 11, sec: 45, init(s) { s.st = [{ x: 80, w: 44 }]; s.c = { x: 30, w: 44, v: 1.7 }; }, step(s) { const c = s.c; c.x += c.v; if (c.x > 150 - c.w / 2 && c.v > 0 || c.x < 10 + c.w / 2 && c.v < 0) c.v = -c.v; }, act(s) {
    const a = s.st[s.st.length - 1], c = s.c, dx = c.x - a.x, near = Math.abs(dx) < 2.2, l = near ? a.x - a.w / 2 : Math.max(a.x - a.w / 2, c.x - c.w / 2), r = near ? a.x + a.w / 2 : Math.min(a.x + a.w / 2, c.x + c.w / 2);
    let w = r - l, x = (l + r) / 2; if (w < 4) { if (hurt(s)) a.w = Math.max(a.w, 24); w = a.w; } else { s.st.push({ x, w }); gain(s, x, 50); if (near) fx(s, 'nice', x, 50); }
    const sp = 1.7 + s.score * 0.2, side = s.score % 2 ? 1 : -1; s.c = { x: side > 0 ? 150 - w / 2 : 10 + w / 2, w, v: -side * sp };
  } },
  // коррида: перепрыгни быка, он врежется в забор, тогда бей
  bull: { need: 5, sec: 60, init(s) { s.x = 40; s.b = { x: 130, dir: -1 }; mode(s, 'wait', 24); }, step(s) {
    const b = s.b; walk(s, 2.5); fly(s, 0.42); if (s.m !== 'dash' && s.m !== 'dizzy') b.dir = s.x < b.x ? -1 : 1;
    if (s.m === 'dash') { b.x += b.dir * (4 + s.score * 0.45); if (Math.abs(b.x - s.x) < 12 && s.y < 15) hurt(s); if (b.x < 16 || b.x > 144) { b.x = cl(b.x, 16, 144); fx(s, 'bump', b.x, 80); mode(s, 'dizzy', 60 - s.score * 3); } }
    else if (s.t >= s.mt) { if (s.m === 'wait') mode(s, 'scrape', 28 - s.score * 3); else if (s.m === 'scrape') mode(s, 'dash', 999); else mode(s, 'wait', 16); }
  }, act(s) { if (s.m === 'dizzy' && Math.abs(s.b.x - s.x) < 24 && s.y < 6) { s.hit = s.t; gain(s, s.b.x, 56); mode(s, 'wait', 26); } else jump(s, 5); } },
  // запомни, какие грибы загорались
  simon: { need: 4, sec: 60, init(s) { s.len = 3; this.deal(s, 10); }, deal(s, wait) { s.q = Array.from({ length: s.len }, () => ri(s, 0, 3)); this.show(s, wait); }, show(s, wait) { s.i = 0; s.lit = -1; mode(s, 'show', wait + s.len * 18); s.m0 = s.t + wait; }, step(s) {
    if (s.m === 'show') { const k = s.t - s.m0, i = Math.floor(k / 18); s.lit = k >= 0 && k % 18 < 12 && i < s.len ? s.q[i] : -1; if (s.t >= s.mt) { s.m = 'play'; s.lit = -1; } } else if (s.off && s.t >= s.off) { s.lit = -1; s.off = 0; }
  }, pick(s, i) { if (s.m !== 'play') return; s.lit = i; s.off = s.t + 8; if (s.q[s.i] !== i) { hurt(s); s.inv = 0; if (!s.over) this.show(s, 26); return; } if (++s.i >= s.len) { gain(s, 80, 50); s.len++; if (!s.over) this.deal(s, 26); } } },
  // стреляй вверх по мишеням, сов не трогай
  shoot: { need: 14, sec: 45, init(s) { s.it = []; s.ar = []; s.nx = 0; s.lock = 0; s.bad = 0; }, step(s) {
    walk(s, 2.4); if (s.lock) s.lock--; if (s.t >= s.nx) { const r = s.rnd() < 0.5 ? 1 : -1; s.it.push({ x: r > 0 ? -8 : 168, y: [34, 46, 58][ri(s, 0, 3)], v: r * (0.9 + s.rnd() * 1.1), k: s.rnd() < 0.32 ? 'owl' : 'mark' }); s.nx = s.t + ri(s, 20, 34); }
    for (const i of s.it) i.x += i.v; for (const a of s.ar) { a.y -= 4.6; for (const i of s.it) if (!i.dead && !a.dead && Math.abs(i.x - a.x) < 8 && Math.abs(i.y - a.y) < 6) { i.dead = a.dead = true; if (i.k === 'mark') gain(s, i.x, i.y); else hurt(s); } if (a.y < 22 && !a.dead) { a.dead = true; if (++s.bad % 4 === 0) hurt(s); } }
    s.it = s.it.filter(i => !i.dead && i.x > -12 && i.x < 172); s.ar = s.ar.filter(a => !a.dead);
  }, act(s) { if (s.lock) return; s.lock = 11; s.shot = s.t; s.ar.push({ x: s.x + 2, y: 62 }); } },
  // руби с той стороны, где нет веток
  chop: { need: 50, sec: 50, init(s) { s.side = -1; s.tr = [0, 0]; while (s.tr.length < 7) this.grow(s); s.e = 100; }, grow(s) { const p = s.tr[s.tr.length - 1]; let b = s.rnd() < 0.62 ? (s.rnd() < 0.5 ? -1 : 1) : 0; if (p && b && b !== p) b = 0; s.tr.push(b); }, step(s) {
    s.e -= 0.55 + s.score * 0.009; if (s.e <= 0) { s.inv = 0; hurt(s); s.e = 60; }
  }, pick(s, i) { if (i === 1) return; const p = i ? 1 : -1; s.side = p; s.cut = s.t; const bad = () => { s.tr[0] = 0; s.inv = 0; s.x = 80 + p * 18; hurt(s); }; if (s.tr[0] === p) return bad(); s.tr.shift(); this.grow(s); if (s.tr[0] === p) return bad(); s.e = Math.min(100, s.e + 9); gain(s, 80, 70); } },
  // корни лезут из земли, потом раскрывается цветок
  roots: { need: 5, sec: 60, init(s) { s.wave = 0; this.warn(s, 30); }, warn(s, len) { s.c = cols(s, s.score > 2 ? 3 : 2); const me = cl(Math.floor(s.x / 32), 0, 4); if (!s.c.includes(me)) s.c[0] = me; mode(s, 'warn', len); }, step(s) {
    walk(s, 2.5); if (s.m === 'up' && s.t - s.m0 > 1 && s.c.some(c => Math.abs(s.x - COL(c)) < 15)) hurt(s); if (s.t < s.mt) return;
    if (s.m === 'warn') mode(s, 'up', 12); else if (s.m === 'up') { if (++s.wave >= 3) { s.wave = 0; s.h = ri(s, 0, 5); mode(s, 'open', 58 - s.score * 4); } else this.warn(s, 34 - s.score * 2); } else this.warn(s, 34 - s.score * 2);
  }, act(s) { if (s.m === 'open' && Math.abs(s.x - COL(s.h)) < 17) { s.hit = s.t; gain(s, COL(s.h), 66); if (!s.over) this.warn(s, 30); } } },
  // с кочки на кочку через болото
  hop: { need: 3, sec: 60, init(s) { s.row = 0; s.ln = [1, 2, 3, 4, 5].map(r => ({ v: (r % 2 ? 1 : -1) * (0.45 + s.rnd() * 0.5), w: 34 - r * 2, off: ri(s, 0, 60) })); }, pads: (s, r) => { const l = s.ln[r - 1]; return [0, 1, 2, 3].map(i => ((l.off + i * 56) % 224 + 224) % 224 - 32); }, step(s) {
    for (const l of s.ln) l.off += l.v * (1 + s.score * 0.25); if (s.row) s.x += s.ln[s.row - 1].v * (1 + s.score * 0.25); s.x += s.d * 1.5; if (s.d) s.face = s.d;
    if (!s.row) { s.x = cl(s.x, 8, 152); return; } if (s.x < 3 || s.x > 157 || !this.pads(s, s.row).some(p => Math.abs(p - s.x) < s.ln[s.row - 1].w / 2 + 2)) { fx(s, 'splash', s.x, 92 - s.row * 11); s.inv = 0; hurt(s); s.row = 0; s.x = 80; }
  }, act(s) { if (s.t - (s.hp || -9) < 7) return; s.hp = s.t; s.row++; if (s.row > 5) { gain(s, s.x, 36); s.row = 0; s.x = 80; } } },
  // бей кикимору, уток не трогай
  whack: { need: 16, sec: 45, init(s) { s.u = null; s.nx = 16; s.lock = 0; }, step(s) {
    if (s.lock) s.lock--; if (s.u && s.t >= s.u.to) { s.u = null; s.nx = s.t + ri(s, 8, 20); } if (!s.u && s.t >= s.nx) { let h = ri(s, 0, 3); if (h === s.lh) h = (h + 1) % 3; s.lh = h; s.u = { h, k: s.rnd() < 0.24 ? 'duck' : 'kik', at: s.t, to: s.t + Math.max(18, 33 - s.score) }; }
  }, pick(s, i) { if (s.lock) return; s.lock = 6; s.x = 34 + i * 46; s.bat = { i, t: s.t }; const u = s.u; if (u && u.h === i && u.k === 'kik') { gain(s, s.x, 60); s.u = null; s.nx = s.t + ri(s, 8, 20); } else hurt(s); } },
  // вода прибывает, прыгай выше
  climb: { need: 10, sec: 60, init(s) { s.py = 0; s.vy = 5.2; s.top = 0; s.wy = -46; s.pl = [{ x: 80, y: 0, w: 60 }]; this.grow(s); }, grow(s) { let l = s.pl[s.pl.length - 1]; while (l.y < s.top + 150) { const y = l.y + ri(s, 17, 28); l = { x: ri(s, 16, 145), y, w: Math.max(19, 34 - y / 45), v: y > 220 && s.rnd() < 0.35 ? (s.rnd() < 0.5 ? 0.6 : -0.6) : 0 }; s.pl.push(l); } }, step(s) {
    s.x += s.d * 2.8; if (s.d) s.face = s.d; if (s.x < -4) s.x = 164; if (s.x > 164) s.x = -4; for (const p of s.pl) if (p.v) { p.x += p.v; if (p.x < 14 || p.x > 146) p.v = -p.v; }
    const was = s.py; s.py += s.vy; s.vy -= 0.3; if (s.vy < 0) for (const p of s.pl) if (was >= p.y && s.py <= p.y && Math.abs(p.x - s.x) < p.w / 2 + 4) { s.py = p.y; s.vy = 5.2; fx(s, 'jump', s.x, 0); break; }
    s.wy += 0.39 + s.py / 2400; if (s.py < s.wy) { s.inv = 0; hurt(s); s.py = s.wy; s.vy = 8.6; } s.top = Math.max(s.top, s.py); s.pl = s.pl.filter(p => p.y > s.wy - 20); this.grow(s); while (!s.over && s.top >= (s.score + 1) * 62) gain(s, s.x, 40);
  } },
  // три колеи, на каких-то камни
  cart: { need: 30, sec: 50, init(s) { s.lane = 1; s.x = 80; s.it = []; s.nx = 6; s.free = 1; }, step(s) {
    if (s.t >= s.nx) { s.free = cl(s.free + ri(s, -1, 2), 0, 2); const b = [0, 1, 2].map(i => i !== s.free && s.rnd() < 0.78); if (!b.some(Boolean)) b[(s.free + 1) % 3] = true; s.it.push({ y: 24, b }); s.nx = s.t + Math.max(15, 29 - Math.floor(s.score * 0.6)); }
    s.it = s.it.filter(i => { i.y += 2 + s.score * 0.065; if (!i.ok && i.y >= 80) { i.ok = true; if (i.b[s.lane]) { i.hit = true; hurt(s); } else gain(s, s.x, 64); } return i.y < 112; });
  }, pick(s, i) { if (i === 1) return; s.lane = cl(s.lane + (i ? 1 : -1), 0, 2); s.x = 48 + s.lane * 32; } },
  // твоя же тень повторяет всё с опозданием
  ghost: { need: 12, sec: 60, init(s) { s.hi = []; s.x = 30; s.gem = { x: 80, y: 6 }; }, floor: (x, y) => (y >= 25 && (x > 18 && x < 62 || x > 98 && x < 142) ? 26 : 0), ghosts: s => Array.from({ length: 1 + Math.floor(s.score / 6) }, (_, k) => s.hi[s.hi.length - 1 - 56 * (k + 1)]).filter(Boolean), step(s) {
    walk(s, 2.3); const fl = this.floor(s.x, s.y); if (s.vy || s.y > fl) { const was = s.y; s.y += s.vy; s.vy -= 0.38; const f2 = this.floor(s.x, was); if (s.vy < 0 && s.y <= f2) { s.y = f2; s.vy = 0; } }
    s.hi.push([s.x, s.y, s.face]); if (s.hi.length > 240) s.hi.shift(); if (!s.inv) for (const g of this.ghosts(s)) if (Math.abs(g[0] - s.x) < 6 && Math.abs(g[1] - s.y) < 12) { hurt(s); s.hi = []; break; }
    if (Math.abs(s.gem.x - s.x) < 9 && Math.abs(s.gem.y - s.y - 6) < 13) { gain(s, s.gem.x, 86 - s.gem.y); let x; do x = ri(s, 14, 147); while (Math.abs(x - s.x) < 42); s.gem = { x, y: this.floor(x, 30) ? 34 : 6 }; }
  }, act(s) { if (!s.vy && s.y === this.floor(s.x, s.y)) { s.vy = 5; fx(s, 'jump', s.x, 92 - s.y); } } },
  // отбей удар с той стороны, откуда бьют. Обман не трогай
  duel: { need: 10, sec: 60, init(s) { mode(s, 'wait', 40); }, next(s) { s.a = -1; mode(s, 'wait', ri(s, 24, 66)); }, step(s) {
    if (s.t < s.mt) return; if (s.m === 'wait') { s.a = ri(s, 0, 3); s.fake = s.rnd() < 0.27; mode(s, 'hit', s.fake ? 24 : Math.max(18, 34 - s.score * 2)); } else { if (!s.fake) { s.inv = 0; hurt(s); } this.next(s); }
  }, pick(s, i) { s.par = { i, t: s.t }; if (s.m === 'hit' && !s.fake && i === s.a) { gain(s, 80, 56); this.next(s); } else if (!s.inv) { hurt(s); this.next(s); } } },
  // всё, чему научила дорога
  final: { need: 6, sec: 75, init(s) { s.x = 40; s.wave = 0; s.w = []; s.r = []; this.next(s, 24); }, next(s, len) { mode(s, 'rest', len); }, step(s) {
    if (s.kb) { s.kb--; s.x = cl(s.x - 5, 8, 124); } else walk(s, 2.5, 8, 124); fly(s, 0.42); const q = s.score;
    s.w = s.w.filter(w => { if (s.t < w.at) return true; w.x -= 2.7 + q * 0.16; if (Math.abs(w.x - s.x) < 7 && s.y < 9) hurt(s); return w.x > -8; }); s.r = s.r.filter(r => { if (s.t < r.at) return true; r.y += 4.2; if (r.y > 74 && r.y < 94 && Math.abs(r.x - s.x) < 10) hurt(s); return r.y < 94; });
    if (s.m === 'up' && s.t - s.m0 > 1 && s.c.some(c => Math.abs(s.x - COL(c)) < 15)) hurt(s); if (s.t < s.mt) return;
    if (s.m === 'warn') return mode(s, 'up', 12); if (s.m !== 'rest') { if (s.m !== 'open' && ++s.wave >= 3) { s.wave = 0; return mode(s, 'open', 62 - q * 3); } return this.next(s, 14); }
    const k = ri(s, 0, 3); if (k === 0) { s.w.push({ x: 128, at: s.t + 16 }); if (q > 1) s.w.push({ x: 128, at: s.t + 44 }); mode(s, 'wave', q > 1 ? 88 : 62); } else if (k === 1) { for (let i = 0; i < 3 + (q > 2); i++) s.r.push({ x: i ? ri(s, 10, 123) : cl(s.x, 10, 122), y: 20, at: s.t + 22 + i * 9 }); mode(s, 'rain', 66); } else { s.c = [cl(Math.floor(s.x / 32), 0, 3)]; const o = ri(s, 0, 4); if (o !== s.c[0]) s.c.push(o); mode(s, 'warn', 30 - q); }
  }, act(s) { if (s.m === 'open' && s.x > 104 && s.y < 6) { s.hit = s.t; gain(s, 134, 56); s.wave = 0; s.kb = 10; this.next(s, 26); } else jump(s, 5); } },
};

export function create(g, rnd) { const G = GAMES[g], s = { mini: true, g, rnd, n: 0, t: 0, over: false, win: false, lives: 3, miss: 0, inv: 0, score: 0, need: G.need, max: G.sec * 30, x: 80, y: 0, vy: 0, d: 0, face: 1, fx: [] }; G.init(s); return s; }
export function step(s) { s.t++; s.ox = s.x; s.oy = s.y; if (s.inv) s.inv--; GAMES[s.g].step(s); if (s.t >= s.max) end(s, false); }
// 0 отпустил, 1 влево, 2 вправо, 5 кнопка
export function press(s, c, live) { if (c <= 2) s.d = c === 1 ? -1 : c === 2 ? 1 : 0; if (!live || !c || s.over) return; const G = GAMES[s.g]; if (G.pick) G.pick(s, c === 1 ? 0 : c === 2 ? 2 : 1); else if (c === 5) G.act?.(s); }
