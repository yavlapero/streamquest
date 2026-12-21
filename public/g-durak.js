// Дурак: рука, стол, колода с козырем. Экран игрока и вид для сцены OBS.
(() => {
  const { el, frame } = SQ;
  const RN = ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'], RF = ['шестёрка', 'семёрка', 'восьмёрка', 'девятка', 'десятка', 'валет', 'дама', 'король', 'туз'];
  const SN = ['пик', 'треф', 'бубен', 'червей'], SN1 = ['пики', 'трефы', 'бубны', 'червы'];
  const S = c => Math.floor(c / 9), R = c => c % 9;
  const beats = (d, a, t) => (S(d) === S(a) && R(d) > R(a)) || (S(d) === t && S(a) !== t);

  // масти рисуем своими значками, а не символами шрифта: на айфоне ♥ иногда превращается в эмодзи
  if (!document.getElementById('su0')) {
    const d = document.createElement('div');
    d.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
      <symbol id="su0" viewBox="0 0 20 20"><path d="M10 1.5C6.2 5.8 2 8.4 2 11.9c0 2.2 1.7 3.8 3.8 3.8 1.4 0 2.6-.7 3.3-1.8L8 18.5h4l-1.1-4.6c.7 1.1 1.9 1.8 3.3 1.8 2.1 0 3.8-1.6 3.8-3.8 0-3.5-4.2-6.1-8-10.4z"/></symbol>
      <symbol id="su1" viewBox="0 0 20 20"><circle cx="10" cy="5.6" r="3.7"/><circle cx="5.5" cy="11.3" r="3.7"/><circle cx="14.5" cy="11.3" r="3.7"/><path d="M8.7 9h2.6l1.3 9.5H7.4z"/></symbol>
      <symbol id="su2" viewBox="0 0 20 20"><path d="M10 1.2 17 10l-7 8.8L3 10z"/></symbol>
      <symbol id="su3" viewBox="0 0 20 20"><path d="M10 18.2C4.2 13.8 1.5 10.7 1.5 7c0-2.6 2-4.5 4.4-4.5 1.8 0 3.2 1 4.1 2.6.9-1.6 2.3-2.6 4.1-2.6 2.4 0 4.4 1.9 4.4 4.5 0 3.7-2.7 6.8-8.5 11.2z"/></symbol>
    </svg>`;
    document.body.append(d.firstElementChild);
  }

  function card(c, tag = 'span') {
    const e = el(tag, 'pk' + (S(c) >= 2 ? ' red' : ''));
    e.innerHTML = `<b>${RN[R(c)]}</b><svg class="s1" aria-hidden="true"><use href="#su${S(c)}"/></svg><svg class="s2" aria-hidden="true"><use href="#su${S(c)}"/></svg>`;
    e.dataset.c = c;
    e.setAttribute(tag === 'button' ? 'aria-label' : 'title', `${RF[R(c)]} ${SN[S(c)]}`);
    if (tag === 'button') e.type = 'button';
    return e;
  }
  const back = () => el('span', 'pk back');

  function backs(box, n) {
    const shown = Math.min(n, 12);
    box.replaceChildren(...Array.from({ length: shown }, back));
    box.dataset.n = n;
  }

  function deck(box, v) {
    box.replaceChildren();
    if (v.deck > 0) {
      const t = card(v.trumpCard); t.classList.add('trump');
      box.append(t);
      if (v.deck > 1) box.append(back());
    } else {
      const t = el('span', 'pk ghost' + (v.trump >= 2 ? ' red' : ''));
      t.innerHTML = `<svg class="s2" aria-hidden="true"><use href="#su${v.trump}"/></svg>`;
      box.append(t);
    }
    box.append(el('i', '', v.deck ? `в колоде ${v.deck}` : 'колода пуста'));
    box.setAttribute('aria-label', `Козырь ${SN1[v.trump]}, в колоде ${v.deck}`);
  }

  function table(box, v, pick) {
    box.replaceChildren(...v.table.map(([a, d], i) => {
      const p = el(pick?.includes(i) ? 'button' : 'div', 'pair' + (d < 0 ? ' open' : '') + (pick?.includes(i) ? ' tgt' : ''));
      if (p.tagName === 'BUTTON') { p.type = 'button'; p.dataset.on = i; p.setAttribute('aria-label', `Побить ${RF[R(a)]} ${SN[S(a)]}`); }
      p.append(card(a));
      if (d >= 0) { const dc = card(d); dc.classList.add('def'); p.append(dc); }
      return p;
    }));
    if (!v.table.length) box.append(el('p', 'empty', 'Стол пуст'));
  }

  function player(root, g) {
    root.className = 'g dk';
    const F = frame(root, `
      <div class="dk-opp"><span data-k="on"></span><div class="backs" data-k="ob"></div></div>
      <div class="dk-mid"><div class="deck" data-k="deck"></div><div class="tbl" data-k="tbl"></div></div>
      <p class="lbl" data-k="trump"></p>
      <div class="hand" data-k="hand"></div>
      <div class="row2"><button class="pb ghost" type="button" data-k="take">Беру</button><button class="pb" type="button" data-k="close">Бито</button></div>`);
    const k = F.k;
    let v = null, sel = null, lastAct = false;
    k('take').onclick = () => g({ k: 'take' });
    k('close').onclick = () => g({ k: 'close' });
    const targets = c => v.table.map(([a, d], i) => (d < 0 && beats(c, a, v.trump) ? i : -1)).filter(i => i >= 0);
    k('hand').onclick = e => {
      const b = e.target.closest('button[data-c]');
      if (!b || b.disabled || !v?.act) return;
      const c = +b.dataset.c;
      if (v.role === 'att') return g({ k: 'card', c });
      const t = targets(c);
      if (t.length === 1) { sel = null; return g({ k: 'card', c, on: t[0] }); }
      sel = sel === c ? null : c;
      draw();
    };
    k('tbl').onclick = e => {
      const p = e.target.closest('button[data-on]');
      if (p && sel != null) { g({ k: 'card', c: sel, on: +p.dataset.on }); sel = null; }
    };
    function draw() {
      root.classList.toggle('act', !!v.act);
      if (sel != null && !(v.act && v.role === 'def' && v.hand.includes(sel))) sel = null;
      k('on').textContent = `${v.oppName} · ${v.oppN} ${v.oppN === 1 ? 'карта' : v.oppN < 5 && v.oppN > 1 ? 'карты' : 'карт'}`;
      backs(k('ob'), v.oppN);
      deck(k('deck'), v);
      table(k('tbl'), v, sel != null ? targets(sel) : null);
      k('trump').textContent = `Козырь: ${SN1[v.trump]}. ${v.role === 'att' ? 'Ты атакуешь' : 'Ты отбиваешься'}${v.out ? `, в бито ${v.out}` : ''}`;
      const play = new Set(v.play);
      k('hand').replaceChildren(...v.hand.map(c => {
        const b = card(c, 'button');
        const ok = v.act && play.has(c);
        b.disabled = !ok;
        if (ok) b.classList.add('ok');
        if (c === sel) b.classList.add('sel');
        if (S(c) === v.trump) b.classList.add('tr');
        return b;
      }));
      k('take').hidden = !v.canTake;
      k('close').hidden = !v.canClose;
      k('close').textContent = v.closeText;
      k('take').parentElement.hidden = !v.canTake && !v.canClose;
    }
    return {
      update(M) {
        v = { ...M.v, oppName: M.names[M.v.opp] };
        F.head(M);
        F.msg(sel != null && v.act ? 'Выбери, какую карту на столе бить' : v.msg, v.act);
        F.timer(v.over ? null : v.left, s => (v.act ? `твой ход · ${s} с` : `${s} с`));
        draw();
        if (v.act && !lastAct) navigator.vibrate?.(50);
        lastAct = v.act;
      },
      destroy() { F.destroy(); },
    };
  }

  // зритель: обе руки рубашкой вверх, стол и колода
  function spectator(root) {
    root.className = 'spec dk dk-spec';
    root.innerHTML = `<div class="dk-row" data-s="0"><span class="nm"></span><div class="backs"></div></div>
      <div class="dk-mid"><div class="deck"></div><div class="tbl"></div></div>
      <div class="dk-row" data-s="1"><span class="nm"></span><div class="backs"></div></div>`;
    const rows = [...root.querySelectorAll('.dk-row')];
    return {
      update(M) {
        const v = M.v;
        v.ids.forEach((id, i) => {
          const r = rows[i], n = v.n[id];
          r.querySelector('.nm').textContent = `${M.names[id]} · ${n} ${n === 1 ? 'карта' : n > 1 && n < 5 ? 'карты' : 'карт'}${v.actor === id ? (id === v.def ? ' · отбивается' : ' · ходит') : ''}`;
          r.classList.toggle('hot', v.actor === id);
          backs(r.querySelector('.backs'), n);
        });
        deck(root.querySelector('.deck'), v);
        table(root.querySelector('.tbl'), v, null);
      },
    };
  }

  SQ.games.durak = (root, g, opts) => (opts.spec ? spectator(root) : player(root, g));
})();
