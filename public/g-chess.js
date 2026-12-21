// Шахматы: доска, часы, ход тапом «фигура → клетка». Экран игрока и вид для сцены OBS.
(() => {
  const { el, frame } = SQ;
  const F8 = 'abcdefgh';

  // фигуры свои, простые силуэты в одном стиле
  if (!document.getElementById('cp-k')) {
    const d = document.createElement('div');
    const base = '<path d="M12.5 37v-3.5h20V37z"/>';
    d.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
      <symbol id="cp-p" viewBox="0 0 45 45"><circle cx="22.5" cy="13.5" r="5"/><path d="M16 31.5c0-5.5 3-9.2 6.5-11.2 3.5 2 6.5 5.7 6.5 11.2z"/>${base}</symbol>
      <symbol id="cp-r" viewBox="0 0 45 45">${base}<path d="M15 33.5l1.6-15h11.8l1.6 15z"/><path d="M13 18.5v-7.5h4v3h3.5v-3h4v3H28v-3h4v7.5z"/></symbol>
      <symbol id="cp-n" viewBox="0 0 45 45">${base}<path d="M16 33.5c0-4 1-6.5 4-9.5-2.5.5-5 1.5-7 3.5-1.6-.6-2.4-2.4-1.6-4L18 12.5l.5-4.5 2.5 2.5h1c6.5 0 10.5 5.5 10.5 13v10z"/><circle cx="18.6" cy="16.8" r="1.3" style="fill:var(--dt);stroke:none"/></symbol>
      <symbol id="cp-b" viewBox="0 0 45 45">${base}<path d="M16.5 31.5h12l-1-3h-10z"/><path d="M22.5 10c-5.5 4-8 8.5-7 12.5.8 3.3 3.4 5.5 7 5.5s6.2-2.2 7-5.5c1-4-1.5-8.5-7-12.5z"/><circle cx="22.5" cy="8.2" r="2.2"/><path d="M22.5 15.5v6M19.5 18.5h6" style="fill:none;stroke:var(--dt)"/></symbol>
      <symbol id="cp-q" viewBox="0 0 45 45">${base}<path d="M13.5 31.5 11 15.5l6 8 2.2-11 3.3 10.5 3.3-10.5 2.2 11 6-8-2.5 16z"/><circle cx="11" cy="14" r="2"/><circle cx="19.2" cy="11" r="2"/><circle cx="25.8" cy="11" r="2"/><circle cx="34" cy="14" r="2"/></symbol>
      <symbol id="cp-k" viewBox="0 0 45 45">${base}<path d="M13.5 31.5c-2.5-6-1-11.5 4.5-12.5 2.4-.4 3.8.9 4.5 2.5.7-1.6 2.1-2.9 4.5-2.5 5.5 1 7 6.5 4.5 12.5z"/><path d="M21.2 5h2.6v3h3v2.6h-3V18h-2.6v-7.4h-3V8h3z"/></symbol>
    </svg>`;
    document.body.append(d.firstElementChild);
  }
  const NAME = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };

  function parse(fen) {
    const b = {};
    fen.split(' ')[0].split('/').forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) { f += +ch; continue; }
        b[F8[f] + (8 - r)] = { c: ch === ch.toUpperCase() ? 'w' : 'b', t: ch.toLowerCase() };
        f++;
      }
    });
    return b;
  }

  const clockText = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  function board(box, onTap) {
    box.className = 'board';
    box.replaceChildren(...Array.from({ length: 64 }, () => { const b = el(onTap ? 'button' : 'span', 'sq'); if (onTap) b.type = 'button'; return b; }));
    if (onTap) box.onclick = e => { const b = e.target.closest('[data-sq]'); if (b) onTap(b.dataset.sq); };
  }

  function paint(box, v, flip, { sel = null, dots = [] } = {}) {
    const P = parse(v.fen), dset = new Set(dots), last = new Set(v.last || []);
    let kingSq = null;
    if (v.check) for (const [s, p] of Object.entries(P)) if (p.t === 'k' && p.c === v.turn) kingSq = s;
    [...box.children].forEach((c, i) => {
      const r = Math.floor(i / 8), f = i % 8;
      const sq = flip ? F8[7 - f] + (r + 1) : F8[f] + (8 - r);
      const dark = (r + f) % 2 === 1, p = P[sq];
      c.dataset.sq = sq;
      c.className = 'sq' + (dark ? ' dq' : '') + (last.has(sq) ? ' last' : '') + (sq === sel ? ' sel' : '') + (dset.has(sq) ? (p ? ' cap' : ' dot') : '') + (sq === kingSq ? ' chk' : '');
      let html = p ? `<svg class="pc ${p.c}" aria-hidden="true"><use href="#cp-${p.t}"/></svg>` : '';
      if (f === 0) html += `<i class="rk">${sq[1]}</i>`;
      if (r === 7) html += `<i class="fl">${sq[0]}</i>`;
      if (c.dataset.h !== html) { c.innerHTML = html; c.dataset.h = html; }
      if (c.tagName === 'BUTTON') c.setAttribute('aria-label', sq + (p ? `, ${p.c === 'w' ? 'белая' : 'чёрная'} ${NAME[p.t]}` : ''));
    });
  }

  // часы тикают у того, чей ход
  function clocks(get) {
    let v = null, at = 0;
    const iv = setInterval(() => v && draw(), 200);
    function draw() {
      const run = v.over ? 0 : Date.now() - at;
      for (const c of ['w', 'b']) {
        const ms = Math.max(0, v.clock[c] - (c === v.turn ? run : 0)), e = get(c);
        if (!e) continue;
        e.textContent = clockText(ms);
        e.classList.toggle('run', c === v.turn && !v.over);
        e.classList.toggle('low', ms < 20000);
      }
    }
    return { set(nv) { v = nv; at = Date.now(); draw(); }, destroy() { clearInterval(iv); } };
  }

  function player(root, g) {
    root.className = 'g ch';
    const F = frame(root, `
      <div class="ch-p"><span data-k="on"></span><b class="clk" data-k="oc"></b></div>
      <div data-k="bd"></div>
      <div class="ch-p"><span data-k="mn"></span><b class="clk" data-k="mc"></b></div>
      <p class="lbl">Нажми на фигуру, потом на клетку. Пешка доходит до края и становится ферзём.</p>`);
    const k = F.k;
    let v = null, sel = null, my = 'w', lastMe = false;
    const C = clocks(c => (c === my ? k('mc') : k('oc')));
    const dests = from => v.moves.filter(m => m.startsWith(from)).map(m => m.slice(2, 4));
    board(k('bd'), sq => {
      if (!v || !v.me) return;
      const P = parse(v.fen);
      if (sel && dests(sel).includes(sq)) {
        const m = v.moves.find(x => x.startsWith(sel + sq));
        g({ k: 'move', m: m.length > 4 ? sel + sq + 'q' : m });
        sel = null; draw(); return;
      }
      sel = P[sq]?.c === my && dests(sq).length && sel !== sq ? sq : null;
      draw();
    });
    function draw() { paint(k('bd'), v, my === 'b', { sel, dots: sel ? dests(sel) : [] }); }
    return {
      update(M) {
        v = M.v; my = v.color;
        if (!v.me) sel = null;
        F.head(M);
        F.msg(v.msg, v.me);
        F.timer(v.firstLeft != null && !v.over ? Math.ceil(v.firstLeft / 1000) : null, s => (v.me ? `первый ход · ${s} с` : `ждём первый ход · ${s} с`));
        k('on').textContent = `${M.names[v.opp]} · ${my === 'w' ? 'чёрные' : 'белые'}`;
        k('mn').textContent = `ты · ${my === 'w' ? 'белые' : 'чёрные'}`;
        C.set(v);
        draw();
        if (v.me && !lastMe) navigator.vibrate?.(40);
        lastMe = v.me;
      },
      destroy() { F.destroy(); C.destroy(); },
    };
  }

  // зритель: стример снизу
  function spectator(root) {
    root.className = 'spec ch ch-spec';
    root.innerHTML = `<div class="board"></div><div class="ch-side"><div class="ch-pl" data-c="top"><span></span><b class="clk"></b></div><p class="ch-st"></p><div class="ch-pl" data-c="bot"><span></span><b class="clk"></b></div></div>`;
    const bd = root.querySelector('.board');
    board(bd, null);
    let flip = false;
    const pl = n => root.querySelector(`[data-c="${n}"]`);
    const C = clocks(c => ((c === 'b') !== flip ? pl('top') : pl('bot')).querySelector('.clk'));
    return {
      update(M) {
        const v = M.v;
        flip = v.black === 'host';
        paint(bd, v, flip);
        const top = flip ? v.white : v.black, bot = flip ? v.black : v.white;
        pl('top').querySelector('span').textContent = `${M.names[top]} · ${flip ? 'белые' : 'чёрные'}`;
        pl('bot').querySelector('span').textContent = `${M.names[bot]} · ${flip ? 'чёрные' : 'белые'}`;
        root.querySelector('.ch-st').textContent = v.over ? '' : v.check ? 'Шах!' : v.n ? `Ход ${Math.floor(v.n / 2) + 1}` : 'Партия начинается';
        C.set(v);
      },
      destroy() { C.destroy(); },
    };
  }

  SQ.games.chess = (root, g, opts) => (opts.spec ? spectator(root) : player(root, g));
})();
