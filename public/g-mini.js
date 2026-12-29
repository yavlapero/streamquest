// Экран мини-игр похода: рисует состояние из games/mini.js. Поле то же, что у драки: 160×108, видно с 16-й строки, земля на 92-й.
(() => {
  const { el, fighter, field } = SQ, W = 160, H = 108, GY = 92, COL = i => 16 + i * 32, RED = '#ff4d3d', YEL = '#fbf236', LEAD = 75;
  // кнопки: lr влево и вправо, a одно действие, lra всё вместе, three три места
  const PAD = { catch: ['lr'], sneak: ['lr'], run: ['a', 'Прыжок'], mow: ['a', 'Коси'], stack: ['a', 'Клади'], bull: ['lra', 'Прыжок и удар'], simon: ['three', 'cap'], shoot: ['lra', 'Стреляй'], chop: ['lr'], roots: ['lra', 'Удар'], hop: ['lra', 'Вперёд'], whack: ['three', '◀▼▶'], climb: ['lr'], cart: ['lr'], ghost: ['lra', 'Прыжок'], duel: ['three', '◀▲▶'], final: ['lra', 'Прыжок и удар'] };
  const CAPS = ['#ff5a4d', '#ffcf3a', '#3f9bff'], SIDES = ['Слева', 'По центру', 'Справа'];
  const KEY = { ArrowLeft: 1, KeyA: 1, ArrowRight: 2, KeyD: 2 }, ACT = /^(Space|Enter|Arrow(Up|Down)|Key[WSJKZX])$/;
  const cl = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, u) => a + (b - a) * u;

  // ---------- сцены: r прямоугольник, me боец игрока, foe соперник, o всё остальное ----------
  const sheep = (r, x, y, k) => { r('#fff', x, y - 9, 13, 7); r('#dfe3ee', x, y - 4, 13, 2); r('#2a2438', x + 11, y - 9, 5, 5); r('#2a2438', x + 2 + (k ? 1 : 0), y - 2, 2, 2); r('#2a2438', x + 9 - (k ? 1 : 0), y - 2, 2, 2); };
  const crystal = (r, x, y, n) => { const b = Math.round(Math.sin(n / 200)); r('#5fcde4', x - 3, y - 5 + b, 7, 8); r('#5fcde4', x - 1, y - 8 + b, 3, 14); r('#dff8ff', x - 1, y - 5 + b, 2, 5); };
  const fish = (r, x, y, n) => { const w = Math.floor(n / 90) % 2; r('#5fcde4', x - 5, y - 2, 9, 5); r('#dff8ff', x - 4, y + 1, 7, 1); r('#2f7fc0', x + 4, y - 3 + w, 3, 3); r('#2f7fc0', x + 4, y + 1 - w, 3, 3); r('#111', x - 3, y - 1, 1, 1); };
  const S = {
    catch(s, o) { const { r, me, foe, n } = o; r('#8a5a34', 0, 34, W, 3); for (let x = 6; x < W; x += 24) r('#5b3421', x, 37, 3, 5); foe(146, 6, -1, o.sad ? 'win' : 'idle', 0.9);
      for (const i of s.it) { const y = i.y - i.v * (1 - o.f) + 6; if (i.k === 'fish') fish(r, i.x, y, n); else { r('#7a4a2b', i.x - 4, y - 5, 5, 8); r('#7a4a2b', i.x - 4, y, 9, 4); r('#2a1d14', i.x - 4, y + 4, 9, 1); } }
      me(o.x, 0, s.face, 'win', 1); const x = Math.round(o.x); r('#e0b050', x - 13, 54, 26, 2); r('#c98a4b', x - 11, 56, 22, 5); r('#8a5a34', x - 9, 61, 18, 1); },
    sneak(s, o) { const { r, me, foe, n, c } = o; r('rgba(10,14,50,.42)', 0, 0, W, H); r('#5b3421', 142, 84, 26, 9); r('#7a4a2b', 140, 82, 28, 3); r('#fff1e0', 152, 54, 10, 24); r('#5b3421', 150, 50, 2, 34);
      const look = s.m === 'look'; if (look) { c.fillStyle = 'rgba(255,240,130,.34)'; c.beginPath(); c.moveTo(108, 52); c.lineTo(-6, 72); c.lineTo(-6, 100); c.lineTo(126, 100); c.fill(); }
      foe(116, 14, look ? -1 : 1, look ? 'block' : 'idle', 1.1); r('#3a3f58', look ? 101 : 126, 52, 5, 7); r(look ? '#fff0a8' : '#c98a0a', look ? 102 : 127, 53, 3, 5);
      if (s.m === 'warn') { r('#fff', 108, 21, 14, 13); r(RED, 114, 23, 3, 6); r(RED, 114, 31, 3, 2); } if (look) { r(RED, 108, 21, 14, 13); r('#fff', 114, 23, 3, 6); r('#fff', 114, 31, 3, 2); }
      [56, 100].forEach((x, i) => { r('#8a5a34', x - 5, 95, 11, 9); r('#5b3421', x - 5, 98, 11, 1); r(s.score > i ? '#7cdb2f' : '#fff', x, 84, 1, 11); r(s.score > i ? '#7cdb2f' : '#fff', x + 1, 84, 7, 5); });
      me(o.x, 0, 1, s.d && !(look && s.inv) ? 'fwd' : 'idle', 1); },
    run(s, o) { const { r, me, foe, n, c } = o, off = Math.round(s.t * 0.5 + 0) % W; c.drawImage(field(1), -off, 0); c.drawImage(field(1), W - off, 0); const g = Math.round(s.t * s.v) % 24; for (let x = -g; x < W; x += 24) { r('#559a3c', x, 96, 9, 2); r('#8fdc6a', x + 12, 102, 7, 1); } r('#c9a05e', 0, 92, W, 2);
      foe(3, 0, 1, 'fwd', 0.9); sheep(r, 2 - 6, 97 - Math.abs(Math.round(Math.sin(n / 90) * 3)), g > 12); sheep(r, 9, 104 - Math.abs(Math.round(Math.sin(n / 80 + 1) * 3)), g < 12);
      for (const i of s.it) { const x = Math.round(i.x + s.v * (1 - o.f)); if (i.k === 'log') { r('#8a5a34', x - 8, 83, 16, 10); r('#5b3421', x - 8, 90, 16, 3); r('#e0b050', x + 5, 85, 4, 6); } else { r('#fff', x - 3, 78, 3, 15); r('#fff', x + 2, 78, 3, 15); r('#dfe3ee', x - 6, 81, 14, 2); r('#dfe3ee', x - 6, 86, 14, 2); } }
      me(34, o.y, 1, s.y > 0 ? 'jab' : 'fwd', 1); },
    mow(s, o) { const { r, me, foe, n } = o, z = 30 + s.z, p = 30 + s.pos, sw = s.lock > 4; foe(150, 8, -1, 'idle', 0.9);
      for (let x = 30; x < 130; x += 2) { const on = Math.abs(x + 1 - z) <= s.w / 2, h = (on ? 20 : 7) + (x * 7) % 4 + Math.round(Math.sin(n / 300 + x)); r(on ? '#ffd83d' : '#4c9a36', x, GY + 2 - h, 1, h); if (on) r('#fff0a8', x, GY + 1 - h, 2, 3); }
      r('#2b1b57', 29, 98, 102, 5); r('#ffd83d', z - s.w / 2, 98, s.w, 5); r('#fff', p - 1, 95, 3, 10);
      me(p, 10, 1, sw ? 'heavy' : 'idle', 1, 0.5); r('#8a5a34', p + 6, 60, 2, 24); r('#dfe6f6', sw ? p + 6 : p + 4, sw ? 82 : 58, 14, 3); r('#dfe6f6', sw ? p + 17 : p + 15, sw ? 80 : 60, 3, 3); },
    stack(s, o) { const { r, me, foe } = o, h = 8, cam = (o.v.cam = lerp(o.v.cam || 0, Math.max(0, s.st.length - 5) * h, 0.12)); foe(12, 6, 1, o.sad ? 'dizzy' : 'idle', 0.9); me(148, 0, -1, o.glad ? 'win' : 'idle', 1);
      const sack = (x, w, y, k) => { r('#8a6b3f', x - w / 2, y - h, w, h); r(k ? '#e9cf9a' : '#dcbd82', x - w / 2 + 1, y - h + 1, w - 2, h - 2); r('#b08c52', x - 2, y - h + 2, 4, 1); r('#b08c52', x - 1, y - h + 3, 2, 3); };
      r('#5b3421', 50, GY + 1 + cam, 60, 4); s.st.forEach((q, i) => sack(q.x, q.w, GY + 1 - i * h + cam, i % 2)); const y = GY - 5 - s.st.length * h + cam, cx = s.c.x - s.c.v * (1 - o.f); r('#dfe3ee', cx, 0, 1, y - h); r('#3a3f58', cx - 5, y - h - 3, 11, 3); sack(cx, s.c.w, y, 1); },
    bull(s, o) { const { r, me, n, L } = o, b = s.b, bx = Math.round(b.x - (s.m === 'dash' ? b.dir * 4 * (1 - o.f) : 0)), d = b.dir; r('#c9843f', 0, 80, W, 28); r('#a8652c', 0, 80, W, 2); for (let i = 0; i < 22; i++) r('#b8763a', (i * 53) % W, 84 + (i * 7) % 22, 5, 1);
      for (const x of [0, 152]) { r('#8a2a2a', x, 62, 8, 32); r('#fff', x, 66, 8, 2); r('#5b1c1c', x, 92, 8, 2); }
      const X = (a, w) => (d > 0 ? bx + a : bx - a - w), run = s.m === 'dash' ? Math.floor(n / 60) % 2 * 3 : 0, sc = s.m === 'scrape' ? Math.floor(n / 70) % 2 * 3 : 0, hy = s.m === 'scrape' || s.m === 'dash' ? 4 : s.m === 'dizzy' ? 6 : 0, col = s.hit && s.t - s.hit < 5 ? '#fff' : L.skin.b;
      r('rgba(0,0,0,.3)', bx - 17, 91, 34, 2); for (const [a, k] of [[-13, run], [-6, -run], [4, run], [10, -run - sc]]) r('#3a1a14', X(a + k, 4), 84, 4, 8); r(col, X(-16, 28), 68, 28, 17); r('#8a4b2f', X(-14, 22), 66, 22, 4); r('#3a1a14', X(-19, 3), 70 + Math.round(Math.sin(n / 120) * 2), 3, 9);
      r('#8a4b2f', X(10, 13), 66 + hy, 13, 13); r('#e8b284', X(19, 6), 73 + hy, 6, 5); r(s.m === 'dash' || s.m === 'scrape' ? RED : '#fff', X(16, 3), 69 + hy, 3, 2); r('#f2f0ea', X(9, 3), 58 + hy, 3, 8); r('#f2f0ea', X(18, 3), 58 + hy, 3, 8); r('#ffd83d', X(22, 2), 78 + hy, 2, 2);
      if (s.m === 'dizzy') { for (let k = 0; k < 4; k++) r(YEL, X(15, 2) + Math.cos(n / 130 + k * 1.6) * 11, 56 + Math.sin(n / 130 + k * 1.6) * 3, 2, 2); o.arrow(bx, 46); } if (s.m === 'scrape') for (let k = 0; k < 3; k++) r('#f3d9a8', X(-22 - k * 4, 3), 88 - (n / 40 + k * 3) % 8, 3, 3);
      me(o.x, o.y, s.face, s.hit && s.t - s.hit < 9 ? 'heavy' : s.y > 0 ? 'jab' : s.d ? 'fwd' : 'idle', 1, 0.5); },
    simon(s, o) { const { r, me, foe, n } = o; foe(147, 4, -1, s.m === 'show' ? 'jab' : 'idle', 1, 0.11); me(12, 0, 1, s.m === 'show' ? 'idle' : 'fwd', 1);
      [44, 80, 116].forEach((x, i) => { const on = s.lit === i, y = on ? 4 : 0; if (on) { r('rgba(255,255,255,.28)', x - 21, 38, 42, 58); } r('#f3e6cf', x - 5, 70 - y, 10, 24 + y); r('#d8c39c', x + 2, 70 - y, 3, 24 + y); r(on ? '#fff' : CAPS[i], x - 16, 60 - y, 32, 11); r(on ? '#fff' : CAPS[i], x - 11, 52 - y, 22, 9); const k = on ? CAPS[i] : '#fff'; r(k, x - 9, 58 - y, 4, 4); r(k, x + 2, 54 - y, 4, 3); r(k, x + 8, 63 - y, 4, 4); });
      for (let i = 0; i < s.len; i++) r(s.m === 'play' && i < s.i ? '#7cdb2f' : 'rgba(255,255,255,.55)', 80 - s.len * 4 + i * 8, 99, 5, 5); },
    shoot(s, o) { const { r, me, foe, n } = o; foe(150, 8, -1, 'idle', 0.9);
      for (const i of s.it) { const x = Math.round(i.x - i.v * (1 - o.f)), y = i.y; if (i.k === 'mark') { r('#fff', x - 7, y - 5, 14, 11); r('#fff', x - 5, y - 7, 10, 15); r(RED, x - 5, y - 4, 10, 9); r('#fff', x - 3, y - 2, 6, 5); r(RED, x - 1, y - 1, 3, 3); r('#5b3421', x, y - 14, 1, 7); } else { const w = Math.floor(n / 110) % 2 * 3; r('#8a6b4a', x - 5, y - 6, 10, 12); r('#5b4630', x - 11, y - 3 - w, 6, 5); r('#5b4630', x + 5, y - 3 - w, 6, 5); r(YEL, x - 4, y - 4, 3, 3); r(YEL, x + 1, y - 4, 3, 3); r('#111', x - 3, y - 3, 1, 1); r('#111', x + 2, y - 3, 1, 1); r('#ff9a3d', x - 1, y - 1, 2, 2); } }
      for (const a of s.ar) { const y = a.y + 4.6 * (1 - o.f); r('#fff1e0', a.x, y, 1, 11); r('#dfe6f6', a.x - 1, y - 2, 3, 3); }
      me(o.x, 0, s.face, s.shot && s.t - s.shot < 6 ? 'win' : s.d ? 'fwd' : 'idle', 1); const x = Math.round(o.x); r('#8a5a34', x - 6, 57, 16, 2); r('#8a5a34', x - 8, 59, 3, 3); r('#8a5a34', x + 9, 59, 3, 3); for (let i = 0; i < 4 - s.bad % 4; i++) { r('#fff1e0', 6 + i * 6, 96, 1, 8); r('#dfe6f6', 5 + i * 6, 95, 3, 2); } },
    chop(s, o) { const { r, me, foe, n } = o, k = s.cut != null ? cl(1 - (s.t - s.cut + o.f) / 4, 0, 1) : 0; foe(148, 6, -1, o.sad ? 'win' : 'idle', 0.9); r('#5b3421', 68, 80, 24, 14); r('#3b2114', 64, 90, 32, 4);
      s.tr.forEach((b, i) => { const y = 64 - i * 16 - k * 16; r(i % 2 ? '#8a5a34' : '#94623a', 71, y, 18, 16); r('#6b4226', 71, y, 3, 16); r('#5b3421', 78, y + 5, 6, 1); if (b) { const x = b > 0 ? 89 : 51; r('#6b4226', x, y + 6, 20, 5); r('#3f8f4a', b > 0 ? 101 : 45, y, 14, 14); r('#5fae45', b > 0 ? 103 : 47, y + 2, 7, 6); } });
      const p = s.side; me(80 + p * 24, 0, -p, s.cut != null && s.t - s.cut < 5 ? 'heavy' : 'idle', 1, 0.5); if (s.cut != null && s.t - s.cut < 5) r('#dfe6f6', 80 + p * 9 - 3, 72, 6, 7);
      r('#111', 34, 97, 92, 7); r(s.e > 35 ? '#7cdb2f' : RED, 35, 98, 90 * s.e / 100, 5); },
    roots(s, o) { const { r, me, foe, n } = o; foe(80, 16, s.x < 80 ? -1 : 1, s.m === 'warn' ? 'heavy' : s.m === 'open' ? 'dizzy' : 'idle', 1.25, 0.3);
      if (s.m === 'warn') for (const c of s.c) { const j = Math.floor(n / 50) % 2; r('rgba(255,77,61,.35)', COL(c) - 15, 92, 30, 16); r('#3b2114', COL(c) - 12 + j, 94, 9, 2); r('#3b2114', COL(c) + 2 - j, 97, 11, 2); r('#c98a4b', COL(c) - 6, 89 - (n / 30) % 8, 2, 2); r('#c98a4b', COL(c) + 6, 90 - (n / 24 + 4) % 9, 2, 2); }
      if (s.m === 'up') { const h = Math.min(1, (s.t - s.m0 + o.f) / 3) * 46; for (const c of s.c) for (const [a, w, k] of [[-11, 6, 0.8], [-3, 8, 1], [7, 5, 0.7]]) { r('#5b3421', COL(c) + a, 96 - h * k, w, h * k); r('#8a5a34', COL(c) + a + 1, 98 - h * k, 2, h * k - 3); r('#fff1e0', COL(c) + a + w / 2 - 1, 93 - h * k, 2, 4); } }
      if (s.m === 'open') { const x = COL(s.h); r('#2f7239', x - 1, 72, 3, 22); for (const [a, b] of [[-9, 0], [9, 0], [0, -8], [0, 8], [-6, -6], [6, -6], [-6, 6], [6, 6]]) r('#ff6fb0', x + a - 3, 68 + b - 3, 7, 7); r(YEL, x - 4, 64, 9, 9); o.arrow(x, 46); }
      me(o.x, 0, s.face, s.hit && s.t - s.hit < 8 ? 'heavy' : s.d ? 'fwd' : 'idle', 1, 0.5); },
    hop(s, o) { const { r, me, foe, n, c } = o, Y = k => 92 - k * 11, sp = 1 + s.score * 0.25; r('#2f5f52', 0, 31, W, 56); for (let i = 0; i < 26; i++) r('#3f7a68', (i * 47 + Math.floor(n / 90)) % W, 34 + (i * 11) % 50, 8, 1); r('#4f7f5a', 0, 16, W, 16); r('#3c6348', 0, 30, W, 2); r('#4f7f5a', 0, 86, W, 22); r('#6fa07a', 0, 86, W, 1); for (let i = 0; i < 12; i++) { r('#d92b45', 8 + i * 13, 22 + (i % 3) * 3, 3, 3); r('#d92b45', 13 + i * 13, 25 - (i % 2) * 3, 3, 3); }
      const pads = k => { const l = s.ln[k - 1]; return [0, 1, 2, 3].map(i => ((l.off - l.v * sp * (1 - o.f) + i * 56) % 224 + 224) % 224 - 32); }; for (let k = 5; k > 0; k--) for (const p of pads(k)) { const w = s.ln[k - 1].w; r('#24382c', p - w / 2, Y(k) - 1, w, 5); r('#7cb342', p - w / 2 + 1, Y(k) - 3, w - 2, 5); r('#a5d65c', p - w / 2 + 4, Y(k) - 3, w - 10, 1); }
      foe(148, -10, -1, o.glad ? 'win' : 'idle', 0.7); const u = s.hp != null ? cl((s.t - s.hp + o.f) / 5, 0, 1) : 1; me(o.x, 92 - Y(s.row) - (1 - u) * 11 + Math.sin(u * 3.14) * 7, s.face, u < 1 ? 'jab' : s.d ? 'fwd' : 'idle', 0.62); },
    whack(s, o) { const { r, foe, n, c, L } = o; for (let i = 0; i < 3; i++) { const x = 34 + i * 46; r('#1c2a22', x - 17, 86, 34, 9); r('#101a14', x - 13, 88, 26, 5); }
      if (s.u) { const x = 34 + s.u.h * 46, a = s.t - s.u.at + o.f, up = cl(Math.min(a / 4, (s.u.to - s.t) / 3), 0, 1); c.save(); c.beginPath(); c.rect(x - 20, 0, 40, 91); c.clip(); if (s.u.k === 'kik') foe(x, -34 + up * 38, s.u.h > 1 ? -1 : 1, 'win', 1.2); else { const y = 92 - up * 24; r('#ffd83d', x - 7, y + 8, 16, 18); r('#ffd83d', x - 6, y, 11, 11); r('#ff8a2a', x + 5, y + 5, 6, 3); r('#111', x + 1, y + 3, 2, 2); } c.restore(); }
      for (let i = 0; i < 3; i++) { const x = 34 + i * 46; r('#6b4a2b', x - 18, 91, 36, 7); r('#8a6540', x - 16, 91, 32, 2); }
      const b = s.bat, x = b ? 34 + b.i * 46 : 80, k = b ? cl((s.t - b.t + o.f) / 3, 0, 1) : 9, dn = b && s.t - b.t < 7; r('#8a5a34', x + 14, dn ? 56 + k * 12 : 34, 4, 26); r('#c9b48a', x - 6, dn ? 50 + k * 14 : 28, 26, 13); r('#8a6b3f', x - 6, dn ? 50 + k * 14 : 28, 3, 13); },
    climb(s, o) { const { r, me, foe, n, v } = o, py = lerp(s.oy0 ?? s.py, s.py, o.f); v.cam = lerp(v.cam ?? 0, Math.max(0, s.top - 26), 0.1); const Y = y => GY - 6 - (y - v.cam); r('rgba(20,40,34,.45)', 0, 0, W, H); for (let i = 0; i < 9; i++) { r('#24382c', (i * 37) % W, 0, 5, H); r('#2f5f3a', (i * 37) % W + 4, ((i * 31 + v.cam * 0.6) % 120) - 8, 8, 3); }
      for (const p of s.pl) { const y = Y(p.y); if (y > -6 && y < H + 6) { r('#5b3421', p.x - p.w / 2, y, p.w, 5); r(p.v ? '#5fcde4' : '#7cb342', p.x - p.w / 2 - 1, y - 2, p.w + 2, 3); } }
      const wy = Y(s.wy); foe(cl(s.x, 20, 140), GY - wy - 26, s.face, s.py - s.wy < 40 ? 'win' : 'idle', 1.4); r('rgba(47,111,90,.82)', 0, wy, W, H); r('#8fdcb0', 0, wy, W, 2); for (let i = 0; i < 8; i++) r('#8fdcb0', (i * 29 + n / 40) % W, wy + 6 + (i * 5) % 20, 7, 1);
      me(o.x, GY - Y(py), s.face, s.vy > 1 ? 'win' : 'jab', 0.8); },
    cart(s, o) { const { r, me, foe, n, v } = o; r('#2a2438', 0, 0, W, H); for (let i = 0; i < 30; i++) r('#3a3350', (i * 61) % W, (i * 23) % 70, 14, 5); const K = y => 0.32 + 0.68 * (y - 24) / 56, X = (l, y) => 80 + (l - 1) * 32 * K(y); r('#3b3350', 0, 30, W, 78);
      const sc = (s.t * (2 + s.score * 0.065)) % 12; for (let y = 24 + sc; y < H; y += 12) for (let l = 0; l < 3; l++) r('#6b4a2b', X(l, y) - 11 * K(y), y, 22 * K(y), 2 * K(y) + 1); for (let l = 0; l < 3; l++) for (let y = 28; y < H; y += 2) { r('#a8b4d8', X(l, y) - 7 * K(y), y, 1.4, 2); r('#a8b4d8', X(l, y) + 6 * K(y), y, 1.4, 2); }
      foe(80, 58, 1, 'heavy', 0.6, (n % 900) / 1000); const rows = s.it.filter(i => !i.hit).sort((a, b) => a.y - b.y); const row = i => i.b.forEach((b, l) => { if (!b) return; const y = i.y, k = K(y), x = X(l, y); r('#6b7689', x - 11 * k, y - 16 * k, 22 * k, 17 * k); r('#94a0b4', x - 9 * k, y - 16 * k, 13 * k, 6 * k); r('#4b5366', x - 11 * k, y - 3 * k, 22 * k, 4 * k); });
      rows.filter(i => i.y < 86).forEach(row); v.lx = lerp(v.lx ?? s.x, s.x, 0.35); const x = v.lx; me(x, 6, 1, 'idle', 0.9); r('#8a5a34', x - 13, 76, 26, 13); r('#c98a4b', x - 13, 76, 26, 3); r('#5b3421', x - 13, 82, 26, 1); r('#22264a', x - 11, 88, 6, 5); r('#22264a', x + 5, 88, 6, 5); rows.filter(i => i.y >= 86).forEach(row); },
    ghost(s, o) { const { r, me, foe, n, c } = o; for (const x of [18, 98]) { r('#6b7689', x, 66, 44, 6); r('#a8b4d8', x, 66, 44, 2); r('#4b4f5c', x + 4, 72, 36, 2); } crystal(r, s.gem.x, 86 - s.gem.y, n);
      const k = 1 + Math.floor(s.score / 6); for (let i = k; i > 0; i--) { const g = s.hi[s.hi.length - 1 - 56 * i], p = s.hi[s.hi.length - 2 - 56 * i] || g; if (!g) continue; c.globalAlpha = 0.62; foe(lerp(p[0], g[0], o.f), lerp(p[1], g[1], o.f), g[2], g[1] !== p[1] ? 'jab' : g[0] !== p[0] ? 'fwd' : 'idle', 1); c.globalAlpha = 1; }
      me(o.x, o.y, s.face, s.vy ? 'jab' : s.d ? 'fwd' : 'idle', 1); },
    duel(s, o) { const { r, me, foe, n, c } = o; foe(80, 20, 1, s.m === 'hit' ? (s.fake ? 'back' : 'heavy') : 'idle', 1.25, 0.3); me(80, 0, s.a === 0 ? -1 : 1, s.par && s.t - s.par.t < 8 ? 'block' : 'idle', 1);
      if (s.m === 'hit') { const u = cl((s.t - s.m0 + o.f) / (s.mt - s.m0), 0, 1), a = s.a, g = s.fake, k = Math.round((1 - u) * 34) + 13, col = g ? 'rgba(150,170,255,.38)' : '#f4f7ff', ed = g ? 'rgba(150,170,255,.38)' : RED;
        if (a === 1) { r(col, 77, 48 - k - 6, 6, 30); r(ed, 77, 48 - k + 22, 6, 4); r(g ? col : '#c98a0a', 71, 48 - k - 8, 18, 3); } else { const L = a === 0, x = L ? 80 - k - 34 : 80 + k + 4; r(col, x, 72, 30, 6); r(ed, L ? x + 28 : x - 2, 72, 4, 6); r(g ? col : '#c98a0a', L ? x - 2 : x + 29, 66, 3, 18); } if (!g) { c.fillStyle = `rgba(255,77,61,${0.12 + u * 0.22})`; if (a === 0) c.fillRect(0, 0, 26, H); if (a === 2) c.fillRect(W - 26, 0, 26, H); if (a === 1) c.fillRect(0, 0, W, 30); } }
      if (s.par && s.t - s.par.t < 8) { const a = s.par.i; if (a === 1) r('#5fcde4', 68, 52, 24, 3); else r('#5fcde4', a ? 94 : 63, 62, 3, 26); } },
    final(s, o) { const { r, me, foe, n } = o, op = s.m === 'open'; if (s.m === 'warn' || s.m === 'up') for (const c of s.c) { if (s.m === 'warn') { r('rgba(255,216,61,.22)', COL(c) - 14, 0, 28, H); r(YEL, COL(c) - 1, 0, 2, H); } else { r('rgba(255,240,168,.85)', COL(c) - 14, 0, 28, H); r('#fff', COL(c) - 7, 0, 14, H); } }
      foe(144, 2, -1, op ? 'dizzy' : s.m === 'wave' || s.m === 'warn' ? 'heavy' : 'idle', 1.7, ((s.t - s.m0) / 30) % 0.9); if (op) { r('#c98a0a', 118, 90, 26, 5); r('#ffdf6b', 118, 90, 26, 1); o.arrow(138, 28); } else { r('#8a5f00', 119, 46, 13, 46); r('#ffb800', 121, 48, 9, 42); r('#fff0a8', 124, 62, 3, 12); }
      for (const w of s.w) if (s.t >= w.at) { const x = w.x + 2.7 * (1 - o.f); r('#ff7a1a', x - 4, 80, 8, 13); r(YEL, x - 2, 75, 5, 16); r('#fff', x - 1, 82, 2, 9); }
      for (const q of s.r) { const y = q.y - (s.t >= q.at ? 4.2 * (1 - o.f) : 0); r('rgba(0,0,0,.4)', q.x - 7, 93, 14, 3); if (s.t < q.at) r(RED, q.x - 1, 94, 2, 1); r('#6b7689', q.x - 6, y - 6, 12, 12); r('#a8b4d8', q.x - 5, y - 6, 7, 4); }
      me(o.x, o.y, s.face, s.hit && s.t - s.hit < 9 ? 'heavy' : s.kb ? 'hurt' : s.y > 0 ? 'jab' : s.d ? 'fwd' : 'idle', 1, 0.5); },
  };

  // ---------- экран ----------
  SQ.games.mini = (root, act, { s, L, land, frac }) => {
    const [mode, word] = PAD[s.g], three = mode === 'three'; root.className = 'g fg mini';
    root.innerHTML = `<div class="g-head"><b></b></div><p class="fg-tip"></p><div class="fg-st"><div class="fg-hud mi-hud"><div class="mi-l" role="img"></div><b class="fg-t disp"></b><div class="mi-s"><b></b><div class="fg-hp"><i></i></div></div></div><canvas width="${W}" height="90" aria-label="Поле игры"></canvas><div class="fg-big disp" aria-live="polite"></div></div><div class="fg-pad mi-pad ${mode}"></div>`;
    const q = x => root.querySelector(x), cv = q('canvas'), c = cv.getContext('2d'), big = q('.fg-big'), pad = q('.fg-pad'), hearts = q('.mi-l'), sc = q('.mi-s b'), bar = q('.mi-s i'), tm = q('.fg-t');
    q('.g-head b').textContent = L.kind; q('.fg-tip').textContent = L.tip; c.imageSmoothingEnabled = false;
    let look = 0; try { look = parseInt(localStorage.getItem('sq-fighter'), 10) || 0; } catch {}
    const held = [], v = {}; let sent = 0, raf = 0, bt = 0, seen = 0, shake = 0, hurtT = -1e9, gainT = -1e9, parts = [], sig = '', last = '';
    const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const say = (t, ms) => { big.textContent = t; big.classList.remove('pop'); void big.offsetWidth; big.classList.add('pop'); clearTimeout(bt); if (ms) bt = setTimeout(() => { big.textContent = ''; last = ''; }, ms); };
    const dir = () => { const d = held[held.length - 1] || 0; if (d !== sent) { sent = d; act(d); } };
    const down = k => { if (k === 5) return act(5); if (!held.includes(k)) held.push(k); dir(); }, up = k => { const i = held.indexOf(k); if (i >= 0) held.splice(i, 1); dir(); };
    const mk = (k, t, cls) => { const b = el('button', cls, t); b.type = 'button'; const on = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} b.classList.add('on'); down(k); }, off = () => { b.classList.remove('on'); if (k !== 5) up(k); }; b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off); pad.append(b); return b; };
    if (three) [1, 5, 2].forEach((k, i) => { const b = mk(k, word === 'cap' ? '●' : word[i], word === 'cap' ? 'cap' : ''); b.setAttribute('aria-label', SIDES[i]); if (word === 'cap') b.style.setProperty('--f', CAPS[i]); });
    else { if (mode !== 'a') { mk(1, '◀').setAttribute('aria-label', 'Влево'); mk(2, '▶').setAttribute('aria-label', 'Вправо'); } if (mode !== 'lr') mk(5, word, 'he'); }
    // по самому полю тоже можно нажимать: одно действие или место, куда ткнул
    const tap = e => { if (mode === 'a') { e.preventDefault(); down(5); } else if (three) { e.preventDefault(); const b = cv.getBoundingClientRect(), i = Math.floor((e.clientX - b.left) / b.width * 3), k = [1, 5, 2][cl(i, 0, 2)]; down(k); if (k !== 5) up(k); } }; cv.addEventListener('pointerdown', tap);
    const kd = e => { if (e.repeat && (KEY[e.code] || ACT.test(e.code))) return e.preventDefault(); if (KEY[e.code] && mode !== 'a') { e.preventDefault(); down(KEY[e.code]); } else if (ACT.test(e.code) && mode !== 'lr' && !(e.target?.closest?.('.end,.quit') && /Space|Enter/.test(e.code))) { e.preventDefault(); down(5); } }, ku = e => { if (KEY[e.code]) up(KEY[e.code]); }, bl = () => { held.length = 0; dir(); };
    addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', bl); root.addEventListener('contextmenu', e => e.preventDefault());

    const r = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
    const man = (x, y, d, sk, st, t, n, o) => { c.save(); c.translate(0, -Math.round(y)); fighter(c, x, d, sk, st, t, n, o); c.restore(); };
    const burst = (x, y, cols, k) => { if (calm) k = 3; for (let i = 0; i < k; i++) parts.push({ x, y, vx: (Math.random() - 0.5) * 110, vy: -Math.random() * 90, t0: performance.now(), c: cols[i % cols.length], life: 420 }); };
    function events(n) {
      for (const e of s.fx) { if (e.n < seen || e.done) continue; e.done = 1;
        if (e.k === 'gain') { gainT = n; burst(e.x, e.y, [YEL, '#fff', '#7cdb2f'], 8); parts.push({ x: e.x, y: e.y - 6, vx: 0, vy: -26, t0: n, c: YEL, life: 650, txt: '+1' }); }
        if (e.k === 'hurt') { hurtT = n; shake = 5; navigator.vibrate?.(70); burst(e.x, e.y - 18, [RED, '#fff'], 9); }
        if (e.k === 'nice') say('Ровно!', 500); if (e.k === 'splash') burst(e.x, e.y, ['#8fdcb0', '#dff8ff'], 12); if (e.k === 'bump') { shake = 6; burst(e.x, e.y, ['#fff', '#c9843f'], 12); } if (e.k === 'jump') burst(e.x, 91, ['rgba(255,255,255,.7)'], 3); }
    }
    function draw(n) {
      raf = requestAnimationFrame(draw); const f = s.over ? 1 : cl(frac(), 0, 1), left = LEAD - s.n; events(n); if (s.py != null && v.pt !== s.t) { s.oy0 = v.p ?? s.py; v.p = s.py; v.pt = s.t; }
      shake *= 0.86; const sx = shake > 0.4 && !calm ? Math.round((Math.random() - 0.5) * shake) : 0; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.setTransform(1, 0, 0, 1, sx, -16); c.drawImage(field(land), 0, 0);
      const jx = Math.abs(s.x - (s.ox ?? s.x)) > 14 ? s.x : lerp(s.ox ?? s.x, s.x, f), o = { r, c, n, f, L, v, x: jx, y: lerp(s.oy ?? s.y, s.y, f), glad: n - gainT < 500, sad: n - hurtT < 700,
        me(x, y, d, st, z = 1, t = 0) { if (s.over) st = s.win ? 'win' : 'dizzy'; else if (n - hurtT < 260) st = 'hurt'; else if (s.inv && Math.floor(n / 70) % 2) return; man(x, y, d, look, st, t, n, { z, air: y > 2 && s.g !== 'hop' && !(s.g === 'ghost' && y === 26) }); r(YEL, x - 2, GY - y - 46 * z + Math.sin(n / 200), 5, 1); r(YEL, x - 1, GY - y - 46 * z + 1 + Math.sin(n / 200), 3, 1); },
        foe(x, y, d, st, z = 1, t = 0) { man(x, y, d, L.skin, s.over ? (s.win ? 'dizzy' : 'win') : st, t, n, { z, big: L.boss }); }, arrow(x, y) { const k = Math.round(Math.abs(Math.sin(n / 160)) * 4); r(YEL, x - 5, y + k, 11, 3); r(YEL, x - 3, y + 3 + k, 7, 2); r(YEL, x - 1, y + 5 + k, 3, 2); } };
      S[s.g](s, o); if (n - hurtT < 90) r('rgba(255,60,50,.3)', 0, 0, W, H);
      parts = parts.filter(p => n - p.t0 < p.life); for (const p of parts) { const u = (n - p.t0) / 1000; if (p.txt) { c.fillStyle = p.c; c.font = 'bold 9px monospace'; c.textAlign = 'center'; c.fillText(p.txt, Math.round(p.x), Math.round(p.y + p.vy * u)); } else r(p.c, p.x + p.vx * u, p.y + p.vy * u + 170 * u * u, 2, 2); }
      const cnt = left > 0 ? String(Math.ceil(left / 25)) : s.over ? 'end' : s.n - LEAD < 18 ? 'go' : ''; if (cnt !== last && cnt) { last = cnt; if (cnt === 'end') say(s.win ? 'Победа!' : 'Поражение', 0); else if (cnt === 'go') say('Начали!', 600); else say(cnt, 0); }
      const now = `${s.lives}|${s.score}|${Math.ceil((s.max - s.t) / 30)}`; if (now !== sig) { sig = now; hearts.replaceChildren(...[1, 2, 3].map(i => el('i', i <= s.lives ? 'on' : ''))); hearts.setAttribute('aria-label', `Жизни: ${s.lives}`); sc.textContent = `${s.score} / ${s.need}`; bar.style.width = 100 * s.score / s.need + '%'; const t = Math.max(0, Math.ceil((s.max - s.t) / 30)); tm.textContent = t; tm.classList.toggle('hot', t <= 10); if (s.over) for (const b of pad.children) b.disabled = true; }
    }
    raf = requestAnimationFrame(draw);
    return { destroy() { cancelAnimationFrame(raf); clearTimeout(bt); removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', bl); } };
  };
})();
