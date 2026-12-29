// Пиксельный файтинг: бойцы рисуются кодом на маленьком холсте 160×90 и растягиваются без сглаживания.
// Свои шаги и удары показываем сразу, итог удара решает сервер.
(() => {
  const { el, frame } = SQ;
  const W = 160, H = 108, VH = 90, OY = -16, GY = 92, ST = ['idle', 'fwd', 'back', 'jab', 'heavy', 'rage', 'block', 'hurt', 'dizzy', 'ko', 'win'];
  const END = { jab: 0.3, heavy: 0.86, rage: 0.9 }, HIT = { jab: 0.11, heavy: 0.46, rage: 0.32 };
  // шесть своих бойцов: кожа, тело, штаны, акцент, голова
  const LOOKS = [
    { n: 'Сварщик', s: '#d9a066', b: '#df7126', p: '#5b3a29', a: '#323c39', h: 'weld' }, { n: 'Рокер', s: '#eec39a', b: '#222034', p: '#3f3f74', a: '#ff4fa0', h: 'punk' },
    { n: 'Лис', s: '#df7126', b: '#306082', p: '#45283c', a: '#fff1e0', h: 'fox' }, { n: 'Космонавт', s: '#cbdbfc', b: '#dfe6ee', p: '#9badb7', a: '#5fcde4', h: 'astro' },
    { n: 'Повар', s: '#eec39a', b: '#f4f4f4', p: '#4b692f', a: '#d95763', h: 'chef' }, { n: 'Робот', s: '#9badb7', b: '#6abe30', p: '#4b4f5c', a: '#fbf236', h: 'robo' },
  ];
  const SIDE = ['#ff4d3d', '#2f8cff'];
  const lerp = (a, b, u) => a + (b - a) * Math.max(0, Math.min(1, u));

  // один боец. x — середина ног, d — куда смотрит, s — поза, t — сколько секунд в позе
  function fighter(c, x, d, look, s, t, now, o = {}) {
    const L = typeof look === 'object' && look ? look : LOOKS[look] || LOOKS[0], z = o.z || 1, R = (col, px, py, w, h) => { c.fillStyle = o.flash ? '#fff' : col; const a = Math.round(x + (d > 0 ? px : -px - w) * z), b = Math.round(GY + py * z); c.fillRect(a, b, z === 1 ? Math.round(w) : Math.round(x + (d > 0 ? px + w : -px) * z) - a, z === 1 ? Math.round(h) : Math.round(GY + (py + h) * z) - b); };
    let lean = 0, dy = 0, legA = 0, legB = 0, fA = [7, -19], fB = [3, -17], head = 0, kick = 0;
    const br = Math.sin(now / 260 + (d > 0 ? 0 : 2));
    if (s === 'idle') { dy = br > 0 ? 0 : 1; fA = [8, -20 + dy]; fB = [4, -18 + dy]; }
    if (s === 'fwd' || s === 'back') { const k = Math.sin(now / 70) * 4; legA = k; legB = -k; dy = Math.abs(k) > 2 ? 0 : 1; lean = s === 'fwd' ? 1 : -1; }
    if (s === 'jab') { const u = t < HIT.jab ? t / HIT.jab : 1 - (t - HIT.jab) / (END.jab - HIT.jab); fA = [lerp(6, 17, u), -20]; lean = 2 * u; legA = 2; }
    if (s === 'heavy' || s === 'rage') {
      const h = HIT[s], w = t < h - 0.1; if (w) { const u = t / (h - 0.1); lean = -3 * u; fB = [lerp(3, -9, u), lerp(-17, -23, u)]; fA = [5, -21]; dy = 2 * u; legB = -3 * u; }
      else { const u = t < h + 0.12 ? 1 : 1 - (t - h - 0.12) / (END[s] - h - 0.12); lean = 5 * u; kick = s === 'heavy' ? u : 0; fB = [lerp(3, 20, u), lerp(-17, s === 'rage' ? -25 : -17, u)]; legA = 4 * u; legB = -4 * u; }
    }
    if (s === 'block') { lean = -2; dy = 2; fA = [7, -24]; fB = [6, -17]; legB = -3; }
    if (s === 'hurt') { lean = -5; head = -2; fA = [2, -14]; fB = [-4, -16]; legA = 2; legB = -4; }
    if (s === 'dizzy') { lean = Math.sin(now / 90) * 2; dy = 3; head = Math.cos(now / 90) * 2; fA = [5, -9]; fB = [-3, -9]; }
    if (s === 'win') { const j = Math.abs(Math.sin(now / 150)) * 4; dy = -j; fA = [6, -34]; fB = [-6, -34]; }
    if (!o.air) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(Math.round(x - 9 * z), GY - 1, Math.round(18 * z), 2); }
    if (s === 'ko') { // лежит на спине
      const u = Math.min(1, t / 0.35), y = -4 - Math.sin(u * 3.14) * 10;
      R(L.p, 2, y, 11, 4); R(L.a, 12, y, 3, 4); R(L.b, -9, y - 2, 12, 6); R(L.s, -16, y - 2, 7, 6); R('#222', -14, y - 1, 1, 2); return;
    }
    if (s === 'rage' || o.rage) for (let k = 0; k < 5; k++) { const a = now / 90 + k * 2.1; R(k % 2 ? '#fbf236' : '#ff7a1a', Math.sin(a) * 11 - 1, -6 - ((now / 14 + k * 9) % 34), 2, 3); }
    // ноги
    R(L.p, -5 + legB, -10 + dy, 4, 10 - dy); R('#1a1a22', -5 + legB, -2, 6, 2);
    if (kick > 0.05) { R(L.p, 1, -13, 4 + 12 * kick, 4); R('#1a1a22', 5 + 12 * kick, -14, 3, 6); } else { R(L.p, 1 + legA, -10 + dy, 4, 10 - dy); R('#1a1a22', 1 + legA, -2, 6, 2); }
    if (L.h === 'fox') { R(L.s, -11 + lean, -15 + dy + br, 6, 3); R(L.a, -13 + lean, -16 + dy + br, 3, 3); }
    // дальняя рука, тело, ближняя рука
    const arm = (f, col) => { const sx = lean + (f === fB ? -2 : 3), sy = -20 + dy, n = 3; for (let k = 0; k < n; k++) R(col, lerp(sx, f[0] - 2, k / n), lerp(sy, f[1] + dy, k / n), 4, 3); R(L.h === 'robo' || L.h === 'astro' ? L.a : L.s, f[0] - 1, f[1] + dy - 1, 5, 5); };
    arm(fB, L.p);
    R(L.b, -5 + lean * 0.6, -23 + dy, 11, 8); R(L.b, -4 + lean * 0.3, -16 + dy, 9, 7); R(L.a, -4 + lean * 0.3, -11 + dy, 9, 2);
    if (L.h === 'punk') R('#fff', 1 + lean, -21 + dy, 2, 2); if (L.h === 'chef') R(L.a, 0 + lean, -23 + dy, 5, 2); if (L.h === 'robo') R(L.a, 1 + lean, -20 + dy, 3, 3);
    // голова
    const hx = -3 + lean + head, hy = -32 + dy;
    R(L.s, hx, hy, 9, 9);
    if (L.h === 'weld') { R(L.a, hx + 1, hy - 1, 9, 10); R('#5fcde4', hx + 5, hy + 2, 5, 3); }
    if (L.h === 'punk') { R(L.a, hx + 2, hy - 5, 3, 5); R(L.a, hx, hy - 3, 2, 3); R(L.a, hx + 5, hy - 3, 2, 3); }
    if (L.h === 'fox') { R(L.s, hx, hy - 4, 3, 4); R(L.s, hx + 6, hy - 4, 3, 4); R(L.a, hx + 6, hy + 5, 6, 3); R('#222', hx + 11, hy + 5, 2, 2); }
    if (L.h === 'astro') { R('#fff', hx - 2, hy - 2, 13, 12); R('#1d2b53', hx + 2, hy + 1, 9, 6); R(L.a, hx + 8, hy + 2, 2, 2); }
    if (L.h === 'chef') { R('#fff', hx - 1, hy - 6, 11, 5); R('#fff', hx, hy - 2, 9, 2); R('#663931', hx + 5, hy + 6, 5, 2); }
    if (L.h === 'robo') { R('#6b7280', hx - 1, hy - 1, 11, 10); R(L.a, hx + 5, hy + 2, 3, 3); R('#6b7280', hx + 4, hy - 4, 1, 3); R('#ff4d3d', hx + 3, hy - 6, 3, 2); }
    // соперники с карты
    const h = L.h;
    if (h === 'cap') { R('#f4f4f8', hx - 1, hy - 3, 11, 3); R(L.b, hx - 1, hy - 1, 11, 2); R(L.a, hx + 6, hy - 1, 3, 1); if (o.big) R('#3b2a1c', hx + 3, hy + 6, 7, 3); }
    if (h === 'straw') { R('#e0b050', hx - 4, hy, 17, 2); R('#f7d982', hx - 1, hy - 4, 11, 4); R(L.a, hx - 1, hy - 1, 11, 1); }
    if (h === 'hood') { R(L.b, hx - 2, hy - 2, 12, 4); R(L.b, hx - 2, hy - 2, 3, 13); R('rgba(0,0,0,.35)', hx + 1, hy + 2, 8, 2); }
    if (h === 'horn') { R('#2a1d1a', hx - 1, hy - 1, 11, 3); R(L.a, hx - 4, hy - 4, 3, 4); R(L.a, hx - 3, hy - 1, 4, 2); R(L.a, hx + 10, hy - 4, 3, 4); R(L.a, hx + 8, hy - 1, 4, 2); R('#e8b284', hx + 7, hy + 5, 5, 4); R('#ffd83d', hx + 11, hy + 8, 2, 2); }
    if (h === 'shroom') { R(L.a, hx - 4, hy - 4, 17, 5); R(L.a, hx - 2, hy - 6, 13, 2); R('#fff', hx, hy - 4, 2, 2); R('#fff', hx + 6, hy - 5, 2, 2); R('#fff', hx + 10, hy - 2, 2, 1); }
    if (h === 'beard') { R(L.a, hx - 1, hy - 2, 11, 3); R(L.a, hx, hy + 5, 10, 5); R(L.a, hx + 2, hy + 10, 6, 2); }
    if (h === 'leaf') { R('#3b2a1c', hx - 3, hy - 8, 2, 7); R('#3b2a1c', hx - 6, hy - 7, 3, 2); R('#3b2a1c', hx + 9, hy - 8, 2, 7); R('#3b2a1c', hx + 11, hy - 6, 3, 2); R(L.a, hx - 2, hy - 2, 13, 4); R(L.a, hx - 3, hy + 1, 2, 7); R(L.a, hx + 1, hy + 7, 9, 4); }
    if (h === 'scarf') { R(L.a, hx - 1, hy - 2, 11, 4); R(L.b, hx + 1, hy - 1, 2, 1); R(L.b, hx + 5, hy, 2, 1); R(L.a, hx - 4, hy + 2, 4, 3); }
    if (h === 'weed') { for (let k = 0; k < 5; k++) R(k % 2 ? L.a : L.b, hx - 2 + k * 2, hy - 3, 2, 4 + (k * 5) % 7); R(L.b, hx - 3, hy, 2, 12); }
    if (h === 'frog') { R(L.s, hx - 2, hy + 1, 14, 9); R(L.s, hx, hy - 4, 4, 5); R(L.s, hx + 7, hy - 4, 4, 5); R(L.a, hx + 1, hy - 3, 3, 3); R(L.a, hx + 8, hy - 3, 3, 3); R('#222', hx + 2, hy - 2, 1, 2); R('#222', hx + 9, hy - 2, 1, 2); R('#24382c', hx + 2, hy + 6, 10, 1); }
    if (h === 'helm') { R('#c3cddc', hx - 1, hy - 2, 11, 7); R('#6b7689', hx + 3, hy + 2, 7, 2); R(L.a, hx + 1, hy - 7, 3, 5); R(L.a, hx - 3, hy - 6, 4, 3); }
    if (h === 'gate') { R('#ffb800', hx - 2, hy - 2, 13, 5); R('#ffb800', hx - 2, hy + 3, 3, 7); R('#ffdf6b', hx - 2, hy - 2, 13, 1); R('#ffb800', hx + 3, hy - 6, 3, 4); R(L.a, hx + 3, hy + 4, 2, 2); R(L.a, hx + 7, hy + 4, 2, 2); }
    if (!['weld', 'astro', 'robo', 'frog', 'gate'].includes(h)) R('#222', hx + 6, hy + 3, 1, 2);
    arm(fA, L.b);
    if (s === 'dizzy') for (let k = 0; k < 3; k++) R('#fbf236', hx + 3 + Math.cos(now / 130 + k * 2.1) * 9, hy - 5 + Math.sin(now / 130 + k * 2.1) * 2, 2, 2);
    if (s === 'block') { c.fillStyle = 'rgba(95,205,228,.5)'; c.fillRect(Math.round(x + (d > 0 ? 11 : -13) * z), Math.round(GY - 32 * z), 2, Math.round(28 * z)); }
  }

  // места на карте: берег, луг, лес, болото, скалы
  const LAND = [
    { sky: ['#6fc3f0', '#93d6f5', '#b8e6f7', '#ffe9c4'], far: '#4aa0d8', mid: '#2f7fc0', g: '#e8c98a', g2: '#d3b06e' }, { sky: ['#7ec8f2', '#a5dcf5', '#cdeef5', '#f3f6d8'], far: '#7fbf8a', mid: '#5fae45', g: '#6fbf4f', g2: '#559a3c' },
    { sky: ['#2f6f6a', '#3f8a78', '#5fa882', '#8fc58a'], far: '#2a5f4f', mid: '#1f4a3a', g: '#3f8f4a', g2: '#2f7239' }, { sky: ['#3a3f58', '#4f5f6a', '#6b8074', '#93a07c'], far: '#3f5a50', mid: '#2f463e', g: '#4f7f5a', g2: '#3c6348' }, { sky: ['#5a4a8a', '#8a5f9a', '#c97f92', '#f3b58a'], far: '#6e5f92', mid: '#4f4670', g: '#8f8aa0', g2: '#726d88' }];
  const lands = {};
  function field(n) {
    if (lands[n]) return lands[n]; const L = LAND[n] || LAND[0], cv = lands[n] = el('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), r = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); }; let seed = 11 + n * 97; const rnd = k => (seed = (seed * 16807) % 2147483647) % k;
    L.sky.forEach((k, i) => r(k, 0, i * 16, W, 17)); if (n < 2) for (let i = 0; i < 4; i++) { const x = rnd(W), y = 20 + rnd(18); r('#fff', x, y, 18, 3); r('#fff', x + 4, y - 2, 9, 2); }
    if (n === 0) { r(L.far, 0, 56, W, 24); for (let i = 0; i < 40; i++) r(i % 3 ? L.mid : '#cfeefa', rnd(W), 58 + rnd(20), 6, 1); r('#5b3421', 118, 62, 26, 5); r('#fff1e0', 130, 40, 2, 22); r('#fff', 132, 42, 10, 16); }
    if (n === 1) { for (let x = 0; x < W; x++) { const y = 62 + Math.round(Math.sin(x / 23) * 5); r(L.far, x, y, 1, 30); } r('#e9e0cc', 116, 44, 12, 26); r('#a8434a', 114, 40, 16, 5); for (const [a, b] of [[-12, -12], [12, 12], [-12, 12], [12, -12]]) for (let k = 2; k < 12; k++) r('#6b4a2b', 121 + Math.round(a * k / 12), 44 + Math.round(b * k / 12), 2, 2); }
    if (n === 2) for (const [col, y0, step] of [[L.far, 34, 13], [L.mid, 44, 17]]) for (let x = -6; x < W; x += step) { const h = y0 - rnd(12); for (let k = 0; k < 5; k++) r(col, x + 6 - k * 2, h + k * 7, 4 + k * 4, 8); r('#2a1d14', x + 6, h + 34, 4, 20); }
    if (n === 3) { r(L.far, 0, 58, W, 24); for (let i = 0; i < 16; i++) { const x = rnd(W), h = 10 + rnd(16); r(L.mid, x, 78 - h, 2, h); r('#7a5a34', x - 1, 76 - h, 4, 5); } r('#f3f0c0', 24, 26, 9, 9); r('rgba(200,220,190,.22)', 0, 66, W, 5); r('rgba(200,220,190,.16)', 0, 54, W, 4); }
    if (n === 4) for (const [col, y0, step] of [[L.far, 24, 34], [L.mid, 42, 27]]) for (let x = -20; x < W; x += step) { const h = y0 + rnd(12); for (let k = 0; k < 60; k++) r(col, x + 18 - (k >> 1), h + k, 2 + k, 1); if (y0 < 30) { r('#efeaff', x + 16, h, 5, 5); r('#efeaff', x + 14, h + 4, 9, 2); } }
    r(L.g2, 0, 78, W, 2); r(L.g, 0, 80, W, 28); for (let i = 0; i < 90; i++) r(i % 4 ? L.g2 : PX.mix(L.g, '#ffffff', 0.25), rnd(W), 82 + rnd(26), n === 1 || n === 2 ? 1 : 3, n === 1 || n === 2 ? 3 : 1);
    return cv;
  }

  // крыша ночью: город, вывеска, толпа. Рисуем один раз
  let bgc = null;
  function back() {
    if (bgc) return bgc;
    bgc = el('canvas'); bgc.width = W; bgc.height = H; const c = bgc.getContext('2d'), r = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    ['#12102a', '#1a1440', '#2a1b57', '#45246b', '#6b2f74', '#94406f'].forEach((col, i) => r(col, 0, i * 12, W, 12));
    let seed = 7; const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
    for (let i = 0; i < 26; i++) r('#cbdbfc', rnd(W), rnd(34), 1, 1);
    for (const [col, base, hh] of [['#241a45', 30, 22], ['#171232', 42, 18]]) for (let x = -4; x < W;) { const w = 12 + rnd(14), y = base + rnd(hh); r(col, x, y, w, H); for (let wy = y + 3; wy < 74; wy += 5) for (let wx = x + 2; wx < x + w - 2; wx += 4) if (rnd(10) < 3) r(rnd(3) ? '#fbc15e' : '#5fcde4', wx, wy, 2, 2); x += w + 1; }
    r('#0d0b1d', 0, 74, W, 6); r('#3b3350', 0, 79, W, H); r('#5a4d78', 0, 79, W, 1); r('#2c2540', 0, 96, W, 12);
    for (let x = 0; x < W; x += 16) r('#2c2540', x + 7, 80, 1, 28);
    return bgc;
  }

  const HOLD = { ArrowLeft: 'L', KeyA: 'L', ArrowRight: 'R', KeyD: 'R', ArrowDown: 'B', KeyS: 'B', KeyL: 'B' }, TAP = { KeyJ: 0, KeyZ: 0, KeyK: 1, KeyX: 1 };

  function make(root, g, spec, o = {}) {
    const hud = '<div class="fg-hud"><div class="fg-p"><span></span><div class="fg-hp"><i></i></div><div class="fg-ra"><i></i></div><em></em></div><b class="fg-t disp"></b><div class="fg-p r"><span></span><div class="fg-hp"><i></i></div><div class="fg-ra"><i></i></div><em></em></div></div>';
    const stage = `<div class="fg-st">${hud}<canvas width="${W}" height="${VH}" aria-label="Поле боя"></canvas><div class="fg-big disp" aria-live="polite"></div></div>`;
    let F = null, pads = {};
    root.className = spec ? 'spec fg fg-spec' : 'g fg';
    if (spec) root.innerHTML = stage;
    else F = frame(root, `${stage}<div class="fg-looks" data-k="looks" hidden></div>
      <div class="fg-pad" data-k="pad"><button type="button" data-b="L" aria-label="Влево">◀</button><button type="button" data-b="R" aria-label="Вправо">▶</button>
      <button type="button" class="bl" data-b="B">Блок</button><button type="button" class="ja" data-h="0">Быстрый</button><button type="button" class="he" data-h="1">Сильный</button></div>
      <p class="fg-tip" data-k="tip">Быстрый сбивает замах. Сильный пробивает блок. Блок ловит быстрый.</p>`);
    const q = s => root.querySelector(s), cv = q('canvas'), ctx = cv.getContext('2d'), big = q('.fg-big'), ps = [...root.querySelectorAll('.fg-p')], tm = q('.fg-t');
    ctx.imageSmoothingEnabled = false;
    let V = null, M0 = null, snap = null, at = 0, X = [32, 68], fx = [], shake = 0, freeze = 0, hitAt = [0, 0], held = {}, sent = -1, pred = null, raf = 0, prev = performance.now(), lookSig = '', bigT = 0, crowd = 0, end = 0;

    const me = () => (V && !spec ? V.me : -1);
    const live = () => V && !V.over && snap?.on;
    function say(t, ms = 700) { big.textContent = t; big.classList.remove('pop'); void big.offsetWidth; big.classList.add('pop'); clearTimeout(bigT); if (ms) bigT = setTimeout(() => { big.textContent = ''; }, ms); }
    // влево и вправо переводим в «к сопернику» и «от него»: стороны на экране могут поменяться
    function dirBits() {
      const i = me(); if (i < 0) return 0;
      if (held.B) return 4;
      const right = X[i] < X[1 - i], w = held.L && !held.R ? -1 : held.R && !held.L ? 1 : 0;
      return !w ? 0 : (w > 0) === right ? 1 : 2;
    }
    const push = () => { const d = dirBits(); if (d !== sent) { sent = d; g({ k: 'mv', d }); } };
    function hit(h) { if (!live() || me() < 0) return; g({ k: 'hit', h }); const f = snap.f[me()]; if (['idle', 'fwd', 'back', 'block'].includes(f.s)) pred = { s: h ? (f.rage >= 100 ? 'rage' : 'heavy') : 'jab', t0: performance.now() }; }

    if (!spec) {
      for (const b of root.querySelectorAll('[data-b]')) {
        const k = b.dataset.b, on = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} held[k] = 1; b.classList.add('on'); push(); }, off = () => { held[k] = 0; b.classList.remove('on'); push(); };
        b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off);
      }
      for (const b of root.querySelectorAll('[data-h]')) b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 110); hit(+b.dataset.h); });
      root.addEventListener('contextmenu', e => e.preventDefault());
    }
    const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '');
    const kd = e => { if (typing(e) || e.repeat) return; if (HOLD[e.code]) { e.preventDefault(); held[HOLD[e.code]] = 1; push(); } else if (e.code in TAP) hit(TAP[e.code]); };
    const ku = e => { if (HOLD[e.code]) { held[HOLD[e.code]] = 0; push(); } };
    const blur = () => { held = {}; push(); };
    if (!spec) { addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', blur); }

    function setSnap(s) {
      const d = { T: s.T, on: !!s.on, f: s.f.map(a => ({ x: a[0] / 10, hp: a[1], rage: a[2], s: ST[a[3]], t: a[4] / 100, look: a[5], lock: !!a[6] })) };
      const fresh = snap && d.on && !snap.on;
      snap = d; at = performance.now();
      if (fresh) say(V.c.WINS > 1 ? `Раунд ${V.round}` : 'Бой!', 900);
      for (const e of s.e || []) {
        const f = d.f[e[1]], x = f.x / 100 * W;
        if (e[0] === 'h' || e[0] === 'x') {
          hitAt[e[1]] = at; freeze = at + (e[3] ? 90 : 45); shake = e[3] ? (e[3] > 1 ? 6 : 4) : 1.5; crowd = at;
          for (let n = 0; n < (e[3] ? 16 : 7); n++) fx.push({ x, y: GY - 20 - Math.random() * 10, vx: (Math.random() - 0.5) * 130, vy: -Math.random() * 90, t0: at, life: 380, c: n % 3 ? '#fbf236' : '#fff' });
          fx.push({ n: String(e[2]), x, y: GY - 42, vx: 0, vy: -22, t0: at, life: 650, c: e[3] ? '#fbf236' : '#fff' });
          if (e[0] === 'x') say('Блок пробит!'); else if (e[3] > 1) say('Сокрушительный!');
          if (e[1] === me()) navigator.vibrate?.(e[3] ? 130 : 45);
        }
        if (e[0] === 'b') { say('Заблокировал!', 500); for (let n = 0; n < 6; n++) fx.push({ x: x + (Math.random() - 0.5) * 8, y: GY - 22, vx: (Math.random() - 0.5) * 70, vy: -40 * Math.random(), t0: at, life: 260, c: '#5fcde4' }); }
        if (e[0] === 'k') { say('Нокаут!', 1300); shake = 7; crowd = at + 800; }
      }
      paint();
    }
    function paint() {
      if (!V || !snap) return;
      ps.forEach((p, i) => {
        const f = snap.f[i]; p.children[0].textContent = (M0.names[V.ids[i]] || '—') + (i === me() ? ' (ты)' : '');
        const mx = V.max?.[i] || 100, pc = Math.min(100, 100 * f.hp / mx); p.querySelector('.fg-hp i').style.width = pc + '%'; p.classList.toggle('low', pc <= 25); p.querySelector('.fg-ra i').style.width = f.rage + '%'; p.classList.toggle('full', f.rage >= 100);
        p.querySelector('em').hidden = V.c.WINS < 2; p.querySelector('em').textContent = '●'.repeat(V.wins[i]) + '○'.repeat(Math.max(0, V.c.WINS - V.wins[i])); p.querySelector('em').setAttribute('aria-label', `Раунды: ${V.wins[i]}`);
      });
      if (!spec && me() >= 0) root.querySelector('.he').classList.toggle('fire', snap.f[me()].rage >= 100);
    }

    function draw(now) {
      raf = requestAnimationFrame(draw);
      if (!V || !snap) return;
      const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
      tm.textContent = V.over ? '' : snap.on ? String(Math.max(0, Math.ceil((end - now) / 1000))) : '';
      if (now < freeze) return; // стоп-кадр в момент удара
      const age = Math.min(0.2, (now - at) / 1000);
      snap.f.forEach((f, i) => {
        let x = f.x; const d = f.x < snap.f[1 - i].x ? 1 : -1;
        if (i === me() && live()) { // свой шаг сразу, потом мягко к серверу
          const b = dirBits(), can = ['idle', 'fwd', 'back'].includes(f.s) && !pred;
          if (can && b === 1 && Math.abs(X[0] - X[1]) > V.c.GAP) X[i] += d * V.c.SPEED * dt; if (can && b === 2) X[i] -= d * V.c.BACK * dt;
          X[i] = Math.max(V.c.PAD, Math.min(V.c.W - V.c.PAD, X[i])); const gap = Math.abs(X[i] - x); X[i] += (x - X[i]) * (gap > 9 ? 0.5 : can && b ? 0.05 : 0.18);
        } else { if (f.s === 'fwd') x += d * V.c.SPEED * age; if (f.s === 'back') x -= d * V.c.BACK * age; X[i] += (x - X[i]) * 0.35; }
      });
      shake *= 0.86; const sx = shake > 0.4 ? Math.round((Math.random() - 0.5) * shake) : 0, sy = shake > 0.4 ? Math.round((Math.random() - 0.5) * shake) : 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.setTransform(1, 0, 0, 1, sx, sy + OY);
      if (o.tilt) { ctx.translate(W / 2, GY); ctx.rotate(o.tilt() * 0.07); ctx.scale(1.08, 1.08); ctx.translate(-W / 2, -GY); }
      ctx.drawImage(V.land == null ? back() : field(V.land), 0, 0);
      if (o.tilt) { ctx.fillStyle = '#8a5a34'; ctx.fillRect(-20, 78, W + 40, 50); ctx.fillStyle = '#6b4226'; for (let k = 0; k < 6; k++) ctx.fillRect(-20, 80 + k * 6, W + 40, 1); ctx.fillStyle = '#5b3421'; ctx.fillRect(-20, 70, W + 40, 3); for (let k = 0; k < 11; k++) ctx.fillRect(k * 18 - 10, 70, 3, 9); ctx.fillRect(78, -10, 5, 90); ctx.fillStyle = '#fff1e0'; ctx.fillRect(52, 18, 26, 34); ctx.fillRect(83, 24, 22, 26); }
      if (V.land == null) {
      // болельщики за ограждением подпрыгивают после удачных ударов
      for (let k = 0; k < 24; k++) { const j = now < crowd + 500 ? Math.abs(Math.sin(now / 70 + k)) * 4 : Math.sin(now / 500 + k * 1.7) > 0.7 ? 1 : 0; ctx.fillStyle = k % 5 === 0 ? '#4a3a72' : '#221b3d'; ctx.fillRect(k * 8 + 1, 69 - j, 5, 5); ctx.fillRect(k * 8, 73 - j, 7, 7 + j); }
      ctx.fillStyle = '#5a4d78'; ctx.fillRect(0, 78, W, 2); }
      if (pred && now - pred.t0 > 340) pred = null;
      const order = ['jab', 'heavy', 'rage'].includes(snap.f[0].s) ? [1, 0] : [0, 1];
      for (const i of order) {
        const f = snap.f[i], d = X[i] < X[1 - i] ? 1 : -1; let s = f.s, t = f.t + age;
        if (i === me() && pred) { if (s === pred.s || !['idle', 'fwd', 'back', 'block'].includes(s)) pred = null; else { s = pred.s; t = (now - pred.t0) / 1000; } }
        const px = X[i] / 100 * W, big = V.big?.[i];
        fighter(ctx, px, d, V.skins?.[i] || f.look, s, t, now, { flash: now - hitAt[i] < 90, big, z: big ? 1.5 : 1, rage: f.rage >= 100 && !['ko', 'dizzy'].includes(s) });
        if (i === me()) { ctx.fillStyle = '#fbf236'; const ax = Math.round(X[i] / 100 * W), ay = GY - 48 + Math.round(Math.sin(now / 200)); ctx.fillRect(ax - 2, ay, 5, 1); ctx.fillRect(ax - 1, ay + 1, 3, 1); ctx.fillRect(ax, ay + 2, 1, 1); }
      }
      if (o.dark) { // темно: видно себя, чужие глаза и всё целиком, когда сверкает
        const w = now % 2900, on = !V.over && !(w < 240 || (w > 330 && w < 450)), mx = X[me()] / 100 * W, ox = X[1 - me()] / 100 * W, od = X[1 - me()] < X[me()] ? 1 : -1;
        if (on) { const gr = ctx.createRadialGradient(mx, GY - 18, 6, mx, GY - 18, 30); gr.addColorStop(0, 'rgba(4,3,14,0)'); gr.addColorStop(1, 'rgba(4,3,14,.97)'); ctx.fillStyle = gr; ctx.fillRect(-10, 0, W + 20, H); if (snap.f[1 - me()].s !== 'ko') { ctx.fillStyle = ['heavy', 'rage'].includes(snap.f[1 - me()].s) ? '#ff4d3d' : '#ff9ad0'; ctx.fillRect(Math.round(ox + od * 2), GY - 29, 2, 2); ctx.fillRect(Math.round(ox + od * 6), GY - 29, 2, 2); } }
        else if (w < 90) { ctx.fillStyle = 'rgba(230,240,255,.45)'; ctx.fillRect(-10, 0, W + 20, H); }
      }
      fx = fx.filter(p => now - p.t0 < p.life);
      for (const p of fx) { const u = (now - p.t0) / 1000, x = Math.round(p.x + p.vx * u), y = Math.round(p.y + p.vy * u + (p.n ? 0 : 160 * u * u)); ctx.fillStyle = p.c; if (p.n) { ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.fillText(p.n, x, y); } else ctx.fillRect(x, y, 2, 2); }
    }
    raf = requestAnimationFrame(draw);

    function looks() {
      const box = F.k('looks'), show = V.canLook && me() >= 0; box.hidden = !show; F.k('pad').classList.toggle('dim', show);
      const sig = show + ':' + V.looks[me()]; if (!show || sig === lookSig) return; lookSig = sig;
      box.replaceChildren(...LOOKS.slice(0, V.c.LOOKS).map((L, i) => { const b = el('button'), c = el('canvas'); b.type = 'button'; c.width = 34; c.height = 44; const x = c.getContext('2d'); x.translate(16, 44 - GY - 2); fighter(x, 0, 1, i, 'idle', 0, 0); b.append(c); b.setAttribute('aria-label', L.n); b.title = L.n; b.setAttribute('aria-pressed', String(i === V.looks[me()])); b.onclick = () => { try { localStorage.setItem('sq-fighter', i); } catch {} g({ k: 'look', c: i }); }; return b; }));
    }
    let asked = false;
    return {
      update(M) {
        M0 = M; V = M.v; end = performance.now() + V.limitIn;
        if (!asked && V.canLook && me() >= 0) { asked = true; let c = NaN; try { c = parseInt(localStorage.getItem('sq-fighter'), 10); } catch {} if (c >= 0 && c < LOOKS.length && c !== V.looks[me()]) g({ k: 'look', c }); }
        if (V.snap && (!snap || V.snap.T > snap.T || V.snap.on !== (snap.on ? 1 : 0))) setSnap(V.snap); else { snap.f.forEach((f, i) => { f.look = V.looks[i]; }); paint(); }
        if (V.over) say(spec || me() < 0 ? `${M.names[V.winner]} побеждает` : V.win ? 'Победа!' : 'Поражение', 0);
        if (F) { F.head(M); F.msg(V.msg, false); F.timer(V.over ? null : V.startIn > 0 ? Math.ceil(V.startIn / 1000) : null, s => `бой через ${s} с`); looks(); for (const b of root.querySelectorAll('.fg-pad button')) b.disabled = V.over; if (V.over) { held = {}; } }
      },
      rt(s) { if (V) setSnap(s); },
      destroy() { cancelAnimationFrame(raf); clearTimeout(bigT); F?.destroy(); removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', blur); },
    };
  }
  // портрет бойца для карты: по пояс, шапка целиком
  SQ.mug = (skin, big) => { const c = el('canvas'); c.width = 30; c.height = 30; const x = c.getContext('2d'); x.translate(14, -GY + 43); fighter(x, 0, 1, skin, 'idle', 0, 400, { big }); return c; };
  SQ.games.fight = (root, g, opts) => make(root, g, !!opts.spec, opts);
  Object.assign(SQ, { fighter, field, looks: LOOKS });
})();
