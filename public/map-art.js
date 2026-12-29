// Карта первой земли. Рисуется кодом один раз на холсте 820×230, поверх живут вода, огонь, мельница и туман.
(() => {
  const W = 820, H = 230, SKYH = 56;
  const YS = [168, 142, 164, 134, 118, 104, 110, 130, 150, 128, 110, 132, 160, 180, 162, 138, 122, 144, 170, 150];
  const NODES = YS.map((y, i) => ({ x: Math.round(34 + i * 33.8), y })), GATE = { x: 718, y: 142 };
  const SPOTS = { lake: { x: 232, y: 190 }, fire: { x: 372, y: 200 }, cave: { x: 640, y: 92 }, gate: { x: 724, y: 118 }, sign: { x: 60, y: 118 }, swap: { x: 160, y: 208 } };
  const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  const PAL = {
    beach: ['#d3ab68', '#e0bd7e', '#eccf95'], meadow: ['#559a3c', '#66b047', '#7cc456'], forest: ['#2b6a3b', '#357d43', '#43934d'], swamp: ['#3a5f49', '#466f51', '#567f59'], rocks: ['#6e6a84', '#807b96', '#9590a9'], fog: ['#443f66', '#4e4873', '#5a5382'],
    sea: ['#2468a8', '#2e7cbd', '#3c92d0'], lake: ['#2a78b8', '#358ccc', '#48a2dc'], pool: ['#274f4f', '#2f5d58', '#386b60'], path: ['#b98f55', '#cda668', '#dfbd80'],
  };
  const hx = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; }, RGB = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, v.map(hx)]));
  const h2 = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const sm = t => t * t * (3 - 2 * t);
  function noise(x, y, s) { x /= s; y /= s; const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; }
  // дорога: плавная линия через всех соперников до ворот
  function road() {
    const p = [{ x: -10, y: 176 }, ...NODES, GATE, { x: 760, y: 140 }, { x: 830, y: 150 }], out = [];
    for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
      for (let t = 0; t < 1; t += 0.04) { const q = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); out.push({ x: q('x'), y: q('y'), seg: i - 1 + t }); } }
    return out;
  }
  const ROAD = road();
  let base = null;
  function paint() {
    if (base) return base; base = document.createElement('canvas'); base.width = W; base.height = H; const c = base.getContext('2d');
    const img = c.createImageData(W, H), D = img.data, mask = new Float32Array(W * H).fill(99);
    for (const p of ROAD) for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) { const X = Math.round(p.x) + x, Y = Math.round(p.y) + y; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const d = Math.hypot(x, y * 1.35); if (d < mask[Y * W + X]) mask[Y * W + X] = d; }
    const water = new Uint8Array(W * H);
    for (let y = SKYH; y < H; y++) for (let x = 0; x < W; x++) {
      const n = noise(x, y, 17) * 0.6 + noise(x + 90, y + 40, 6) * 0.4, wob = x + (noise(x, y, 26) - 0.5) * 52, m = mask[y * W + x] + (h2(x, y) - 0.5) * 1.6;
      let z = wob < 140 ? 'beach' : wob < 292 ? 'meadow' : wob < 436 ? 'forest' : wob < 570 ? 'swamp' : wob < 742 ? 'rocks' : 'fog';
      const seaY = 214 - Math.max(0, 46 - x) * 0.42 + Math.sin(x / 13) * 3 + Math.max(0, x - 96) * 0.7, lk = Math.hypot((x - 232) / 45, (y - 190) / 23) + (noise(x, y, 9) - 0.5) * 0.28;
      if (z === 'beach' && y > seaY) z = 'sea'; else if (lk < 1) z = 'lake'; else if (z === 'swamp' && m > 9 && noise(x, y * 1.7, 15) > 0.66) z = 'pool';
      const wet = z === 'sea' || z === 'lake' || z === 'pool'; if (wet) water[y * W + x] = z === 'pool' ? 2 : 1; else if (m < 5) z = 'path';
      const v = (z === 'path' ? 0.2 + n * 0.5 + (m < 3 ? 0.25 : -0.1) : n) + (BAYER[y & 3][x & 3] / 16 - 0.5) * 0.22, k = v < 0.42 ? 0 : v < 0.6 ? 1 : 2, col = RGB[z][k], i = (y * W + x) * 4;
      D[i] = col[0]; D[i + 1] = col[1]; D[i + 2] = col[2]; D[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    const R = (k, x, y, w, h) => { c.fillStyle = k; c.fillRect(Math.round(x), Math.round(y), w, h); };
    // кромка воды: светлая пена и тень берега
    for (let y = SKYH + 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const a = water[y * W + x]; if (!a) { if (water[(y + 1) * W + x]) R(a === 2 ? '#2a4438' : '#a8843f', x, y, 1, 1); continue; } if (!water[(y - 1) * W + x]) R(a === 2 ? '#5f8f78' : '#d6f0ff', x, y, 1, a === 2 ? 1 : 2); }
    // небо над землёй берёт цвета сайта
    const cs = getComputedStyle(document.documentElement), S = n => cs.getPropertyValue('--s' + n).trim() || '#2a1b57';
    [1, 2, 3, 4, 5, 6].forEach((n, i) => R(S(n), 0, i < 3 ? i * 9 : 27 + (i - 3) * 8, W, 12)); for (let i = 0; i < 70; i++) R(i % 4 ? '#cbd2ff' : '#ffffff', h2(i, 1) * W, h2(i, 2) * 30, 1, 1);
    R('#fff4d6', 302, 7, 12, 14); R('#fff4d6', 301, 9, 14, 10); R(S(1), 298, 6, 9, 10);
    const ridge = (col, y0, amp, s, seed) => { c.fillStyle = col; for (let x = 0; x < W; x++) { const h = noise(x + seed, 3, s) * amp + noise(x + seed, 9, s / 3) * amp * 0.3; const y = Math.round(y0 - h); c.fillRect(x, y, 1, Math.max(0, SKYH + 1 - y)); } };
    ridge(PX.mix(S(5), S(3), 0.45), 56, 34, 46, 0); ridge(PX.mix(S(3), '#6a5ac0', 0.3), 58, 20, 30, 500);
    for (let x = 0; x < W; x += 5) { const h = 5 + h2(x, 5) * 7, k = x < 150 ? '#2f7f9f' : x < 300 ? '#3f8a45' : x < 440 ? '#235a35' : x < 570 ? '#35564a' : x < 740 ? '#5a5478' : '#38335a'; if (x > 150 || h2(x, 8) > 0.6) R(k, x, 58 - h, 6, h + 1); }
    R(PAL.sea[1], 0, 52, 128, 5); R('#9fd4f2', 0, 52, 128, 1);

    const O = []; const put = (y, f) => O.push([y, f]), sh = (x, y, w) => { c.fillStyle = 'rgba(10,14,30,.28)'; c.fillRect(Math.round(x - w / 2), Math.round(y - 1), w, 3); };
    const far = (x, y, r) => mask[Math.round(y) * W + Math.round(x)] > r && !water[Math.round(y) * W + Math.round(x)] && NODES.every(n => Math.hypot(n.x - x, (n.y - y + 4) * 1.2) > 19) && Object.values(SPOTS).every(n => Math.hypot(n.x - x, n.y - y) > 26);
    const pine = (x, y, d) => { const [a, b, e] = d ? ['#1f4d33', '#2a6340', '#3c7d4d'] : ['#2a6b3f', '#38864b', '#54a65c']; sh(x, y, 13); R('#4a2f1c', x - 1, y - 5, 3, 5); for (let k = 0; k < 4; k++) { const w = 13 - k * 3, yy = y - 9 - k * 5; R(a, x - (w >> 1), yy, w, 5); R(b, x - (w >> 1), yy, Math.ceil(w * 0.6), 4); R(e, x - (w >> 1) + 1, yy, 2, 2); } R(b, x, y - 26, 1, 2); };
    const tree = (x, y, k = '#4f9c3a') => { const a = PX.mix(k, '#0a2030', 0.35), e = PX.mix(k, '#fff6b0', 0.35); sh(x, y, 15); R('#5b3a22', x - 1, y - 7, 3, 7); R(a, x - 7, y - 17, 15, 9); R(a, x - 5, y - 20, 11, 14); R(k, x - 6, y - 17, 11, 7); R(k, x - 4, y - 20, 8, 11); R(e, x - 4, y - 18, 4, 2); R(e, x - 5, y - 15, 2, 2); };
    const rock = (x, y, s = 1) => { sh(x, y, 12 * s); R('#55506e', x - 6 * s, y - 6 * s, 12 * s, 6 * s); R('#7f7a97', x - 5 * s, y - 8 * s, 8 * s, 7 * s); R('#aba6c2', x - 4 * s, y - 8 * s, 4 * s, 2 * s); };
    const crag = (x, y, h) => { sh(x, y, 22); for (let k = 0; k < h; k++) { const w = 4 + k * 18 / h; R('#5d5878', x - w / 2, y - h + k, Math.ceil(w), 1); R('#8781a2', x - w / 2, y - h + k, Math.ceil(w * 0.45), 1); } R('#e9e6fa', x - 3, y - h, 5, 4); R('#e9e6fa', x - 4, y - h + 3, 3, 3); };
    const palm = (x, y) => { sh(x, y, 10); for (let k = 0; k < 16; k++) R(k % 3 ? '#9a6a3a' : '#7a4f2a', x + Math.round(k * k / 60), y - k - 1, 3, 1); const a = x + 5, b = y - 18; for (const [i, j, w] of [[-9, 0, 9], [-7, -3, 7], [1, -3, 8], [2, 0, 9], [-5, 3, 4], [4, 3, 4]]) { R('#2f8f4f', a + i, b + j, w, 2); R('#6fc75a', a + i, b + j, w - 3, 1); } R('#7a4f2a', a - 1, b + 2, 3, 2); };
    const house = (x, y, roof) => { sh(x, y, 26); R('#efe1c4', x - 10, y - 13, 20, 13); R('#d2bd98', x + 4, y - 13, 6, 13); R('#5b3421', x - 3, y - 8, 5, 8); R('#ffd97a', x + 4, y - 9, 4, 4); for (let k = 0; k < 8; k++) R(k < 2 ? PX.mix(roof, '#ffffff', 0.25) : roof, x - 5 - k, y - 21 + k, 10 + k * 2, 1); };
    for (let i = 0; i < 900; i++) {
      const x = 6 + h2(i, 31) * (W - 90), y = 66 + h2(i, 47) * (H - 74), t = h2(i, 77); if (!far(x, y, 9)) continue; const Z = x < 132 ? 0 : x < 296 ? 1 : x < 438 ? 2 : x < 566 ? 3 : 4;
      const near = O.some(o => o[2] && Math.abs(o[2] - x) < (Z === 2 ? 11 : 17) && Math.abs(o[0] - y) < (Z === 2 ? 7 : 11)); if (near) { if (t > 0.5 && Z < 3) R(['#fff1c9', '#ffd1e8', '#fff'][i % 3], x, y, 1, 1); continue; }
      let f = null;
      if (Z === 0) f = t < 0.06 ? () => palm(x, y) : t < 0.1 ? () => rock(x, y, 0.6) : null; else if (Z === 1) f = t < 0.2 ? () => tree(x, y, t < 0.1 ? '#5fb03f' : '#f0a63c') : null; else if (Z === 2) f = t < 0.9 ? () => (t < 0.7 ? pine(x, y, t < 0.3) : tree(x, y, '#3f8f3f')) : null;
      else if (Z === 3) f = t < 0.16 ? () => { sh(x, y, 9); R('#4a3b30', x - 1, y - 16, 3, 16); R('#4a3b30', x - 6, y - 13, 6, 2); R('#4a3b30', x + 1, y - 10, 6, 2); R('#6b8f4a', x - 6, y - 11, 1, 5); R('#6b8f4a', x + 5, y - 8, 1, 4); } : t < 0.5 ? () => { for (const k of [0, 3, 6]) { R('#7fa05a', x + k, y - 8 - k % 4, 1, 8 + k % 4); R('#7a5230', x + k, y - 11 - k % 4, 1, 3); } } : null;
      else f = t < 0.3 ? () => crag(x, y, 22 + Math.round(t * 60)) : t < 0.55 ? () => rock(x, y) : null;
      if (f) O.push([y, f, x]); else if (t > 0.6 && Z === 1) { R(['#fff', '#ffd83d', '#ff9ec4'][i % 3], x, y, 2, 2); R('#3f7f2f', x, y + 2, 1, 2); }
    }
    // постройки
    put(100, () => house(84, 100, '#c8553d')); put(112, () => house(112, 112, '#3f86b8')); put(206, () => { R('#7a4f2a', 96, 203, 34, 4); R('#5b3421', 100, 207, 2, 8); R('#5b3421', 124, 207, 2, 8); });
    put(222, () => { R('#5b3421', 30, 214, 26, 6); R('#8a5a34', 28, 212, 30, 3); R('#5b3421', 42, 190, 2, 22); R('#fff6e4', 45, 192, 10, 14); R('#e5484d', 45, 198, 10, 2); });
    put(94, () => { sh(176, 94, 20); for (let k = 0; k < 24; k++) { const w = 9 + k * 7 / 24; R('#f0e6d2', 176 - w / 2, 70 + k, w, 1); R('#cdbb9a', 176 + w / 4, 70 + k, w / 4, 1); } R('#a8434a', 170, 65, 12, 5); R('#5b3421', 173, 86, 5, 8); });
    put(210, () => { sh(160, 210, 30); R('#5b3421', 146, 192, 2, 18); R('#5b3421', 173, 192, 2, 18); R('#1a0c24', 148, 194, 25, 9); R('#8a5a34', 145, 202, 31, 8); R('#b57a48', 145, 202, 31, 2); for (let k = 0; k < 9; k++) { R(k % 2 ? '#f6e3c0' : '#c8452e', 142 + k * 4, 186, 4, 7); R(k % 2 ? '#d8c39c' : '#9c2f1c', 142 + k * 4, 192, 4, 2); } R('#c8452e', 146, 183, 29, 3); R('#5fcde4', 151, 199, 3, 3); R('#ffd83d', 166, 199, 3, 3); }); // палатка менялы
    put(98, () => { for (let y = 0; y < 4; y++) { R('#c9952e', 252, 82 + y * 5, 34, 3); R('#f0c04a', 252, 81 + y * 5, 34, 2); } });
    put(209, () => { R('#5b3421', 252, 205, 22, 3); R('#5b3421', 270, 208, 2, 5); R('#7a4f2a', 252, 203, 22, 2); }); // мостки на озере
    put(118, () => { R('#5b3421', 59, 104, 3, 14); R('#d8b36a', 50, 102, 22, 8); R('#8a5a34', 53, 104, 14, 1); R('#8a5a34', 53, 107, 10, 1); });
    put(205, () => { for (const [x, y] of [[354, 206], [386, 208]]) { R('#4a2f1c', x, y, 14, 5); R('#7a5230', x, y, 14, 2); } R('#55506e', 364, 203, 18, 4); });
    put(95, () => { for (let k = 0; k < 40; k++) { const w = 16 + Math.sin(k / 40 * 1.57) * 42; R('#5d5878', 640 - w / 2, 56 + k, w, 1); R('#8781a2', 640 - w / 2, 56 + k, w * 0.35, 1); } R('#e9e6fa', 632, 55, 14, 3); R('#0a0714', 631, 78, 18, 17); R('#0a0714', 633, 74, 14, 5); });
    // стена
    put(134, () => { for (let y = 60; y < H; y += 1) { if (y > 124 && y < 156) continue; const x = 712 + Math.round(Math.sin(y / 30) * 3); R('#4f4a6a', x, y, 16, 1); R(y % 8 < 1 ? '#6b6588' : '#8a84a8', x, y, 7, 1); } for (let y = 60; y < H; y += 12) if (y < 118 || y > 156) R('#a6a0c4', 710, y, 6, 5); });
    O.sort((a, b) => a[0] - b[0]); for (const o of O) o[1]();
    return base;
  }

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // живой слой. st: { open, fishing, camp, chest, seen }
  function live(c, t, st = {}) {
    c.drawImage(paint(), 0, 0); const R = (k, x, y, w, h) => { c.fillStyle = k; c.fillRect(Math.round(x), Math.round(y), w, h); }, f = Math.floor(t / 160);
    for (let i = 0; i < 26; i++) { const p = (f + i * 7) % 24; if (p < 8) { const sea = i < 12, x = sea ? 6 + h2(i, 3) * 74 : 200 + h2(i, 4) * 62, y = sea ? 206 + h2(i, 5) * 20 : 180 + h2(i, 6) * 20; if (!sea || x < 86) R('#cfeeff', x + p / 2, y, p < 4 ? 3 : 5, 1); } }
    // мельница
    const a = t / 1400; for (let k = 0; k < 4; k++) { const q = a + k * 1.5708; for (let r = 2; r < 17; r++) R(r > 6 ? '#fff1d6' : '#5b3421', 176 + Math.cos(q) * r, 70 + Math.sin(q) * r, 2, 2); }
    for (let i = 0; i < 4; i++) { const u = (t / 2600 + i / 4) % 1; c.globalAlpha = 0.6 * (1 - u); R('#fff', 90 + u * 8, 80 - u * 26, 3 + u * 3, 3); } c.globalAlpha = 1;
    if (f % 34 > 3) { R('#ffd83d', 158, 197, 2, 1); R('#ffd83d', 162, 197, 2, 1); } // глаза менялы
    // костёр и те, кто был здесь недавно
    const fl = f % 3; R('#ff7a1a', 369, 192 - fl, 8, 11 + fl); R('#ffb800', 370, 195 - (f % 2), 6, 8); R('#fff0a8', 372, 199, 3, 4); for (let i = 0; i < 3; i++) R('#ffd83d', 370 + (f * 3 + i * 5) % 9, 186 - (f + i * 4) % 14, 1, 1);
    (st.camp || []).slice(0, 6).forEach((p, i) => { const x = [342, 352, 384, 396, 332, 408][i], y = [184, 200, 200, 184, 202, 202][i]; c.drawImage(PX.sheet(p.name).c, (f + i) % 5 === 0 ? 16 : 0, 0, 16, 24, x - 4, y - 14, 16, 24); });
    // поплавок
    if (st.fishing) { const b = Math.sin(t / 500) > 0 ? 1 : 0; R('#e9e9f0', 236, 190 + b, 2, 1); R('#e5484d', 235, 191 + b, 4, 3); if (st.fishing === 'ready') { R('#fff', 230 - f % 3, 194, 14 + f % 3 * 2, 1); R('#ffd83d', 236, 178 + b * 2, 3, 6); R('#ffd83d', 236, 186 + b * 2, 3, 2); } }
    // глаза в пещере
    if (f % 40 > 6 && f % 40 !== 22) { R('#ffd83d', 636, 84, 2, 1); R('#ffd83d', 642, 84, 2, 1); }
    // светлячки на болоте, птицы над лугом
    for (let i = 0; i < 12; i++) if (Math.sin(t / 600 + i * 2) > 0.1) R('#e8ff9a', 448 + h2(i, 11) * 110 + Math.sin(t / 900 + i) * 5, 84 + h2(i, 12) * 120 + Math.cos(t / 700 + i) * 4, 1, 1);
    for (let i = 0; i < 3; i++) { const x = (t / 60 + i * 300) % (W + 40) - 20, y = 24 + i * 7, w = (f + i) % 2; R('#1a1440', x, y, 1, 1); R('#1a1440', x - 2, y - w, 2, 1); R('#1a1440', x + 1, y - w, 2, 1); }
    // ворота
    const y0 = 106; R('#4f4a6a', 704, y0 - 6, 11, 50); R('#8a84a8', 704, y0 - 6, 5, 50); R('#4f4a6a', 733, y0 - 6, 11, 50); R('#8a84a8', 733, y0 - 6, 5, 50); for (const x of [702, 708, 732, 738]) R('#a6a0c4', x, y0 - 11, 4, 6); R('#6b6588', 713, y0 - 2, 22, 8); R('#a6a0c4', 713, y0 - 2, 22, 2);
    if (st.open) { R('#fff6d0', 715, y0 + 6, 18, 38); R('#ffe08a', 717, y0 + 10, 14, 34); R('#6d4122', 709, y0 + 8, 6, 38); R('#6d4122', 733, y0 + 8, 6, 38); }
    else { R('#6d4122', 715, y0 + 6, 18, 38); for (const x of [718, 723, 728]) R('#4a2a14', x, y0 + 6, 1, 38); for (const y of [12, 24, 36]) R('#c98a0a', 715, y0 + y, 18, 2); R('#ffb800', 721, y0 + 25, 6, 7); R('#241203', 723, y0 + 27, 2, 3); }
    // туман за воротами: сколько бы ни смотрел, видно только силуэты
    if (st.chest !== false) { const g = f % 26 < 3; R('#1d1838', 770, 146, 20, 14); R('#1d1838', 772, 142, 16, 5); R('#3a3166', 770, 151, 20, 1); if (g) { R('#ffd83d', 779, 150, 2, 4); R('#ffd83d', 777, 152, 6, 1); } }
    for (let i = 0; i < 46; i++) { const u = h2(i, 21), x = 744 + u * 84 + Math.sin(t / 2600 + i) * 7, y = 60 + h2(i, 22) * 168, w = 26 + h2(i, 23) * 26; c.globalAlpha = (st.open ? 0.12 : 0.3) + h2(i, 24) * 0.12; R(i % 3 ? '#8f86c4' : '#c9c2ee', x - w / 3, y, w, 7); R(i % 3 ? '#8f86c4' : '#c9c2ee', x - w / 3 + 5, y - 3, w - 10, 13); }
    c.globalAlpha = 1;
  }
  // вписать карту в холст: рисуется, пока видно
  function run(cv, state) {
    cv.width = W; cv.height = H; const c = cv.getContext('2d'); let on = false, last = -999;
    const go = n => { if (!on) return; if (n - last > 95) { last = n; live(c, n, state()); } requestAnimationFrame(go); };
    live(c, 400, state()); if (calm) return { redraw: () => live(c, 400, state()) };
    new IntersectionObserver(e => { const v = e[0].isIntersecting; if (v && !on) { on = true; requestAnimationFrame(go); } else on = v; }).observe(cv);
    return { redraw: () => live(c, performance.now(), state()) };
  }
  addEventListener('world', () => { base = null; });
  window.SQMAP = { W, H, NODES, GATE, SPOTS, ROAD, run, live };
})();
