// Морской бой: экран игрока и вид для сцены OBS.
(() => {
  const { el, frame } = SQ;
  const L = 'АБВГДЕЖЗ', N = 8;

  function grid(box, labels, onShot) {
    box.replaceChildren();
    box.className = 'grid ' + (labels ? 'big' : 'small');
    if (labels) box.append(el('span'), ...[...L].map(l => el('span', 'lb', l)));
    for (let y = 0; y < N; y++) {
      if (labels) box.append(el('span', 'lb', String(y + 1)));
      for (let x = 0; x < N; x++) {
        const c = el(onShot ? 'button' : 'span', 'c');
        c.dataset.i = y * N + x;
        if (onShot) c.type = 'button';
        box.append(c);
      }
    }
    if (onShot) box.onclick = e => { const b = e.target.closest('button[data-i]'); if (b && !b.disabled) onShot(+b.dataset.i); };
  }

  function paint(box, shot, { ships = null, last = -1, active = false } = {}) {
    const own = new Set(ships ? ships.flat() : []);
    box.querySelectorAll('[data-i]').forEach(c => {
      const i = +c.dataset.i, s = +shot[i];
      const cls = 'c' + (own.has(i) ? ' ship' : '') + (s === 1 ? ' m' : s === 2 ? ' h' : s === 3 ? ' s' : '') + (i === last ? ' last' : '');
      if (c.className !== cls) c.className = cls;
      if (c.tagName === 'BUTTON') {
        c.disabled = !active || s > 0;
        c.setAttribute('aria-label', `${L[i % N]}${Math.floor(i / N) + 1}` + (s === 1 ? ', мимо' : s === 2 ? ', ранил' : s === 3 ? ', убит' : ''));
      }
    });
  }

  const tally = (box, t) => box.replaceChildren(...t.map(([len, dead]) => { const i = el('i', dead ? 'x' : ''); i.style.width = len * 9 + 'px'; return i; }));

  function player(root, g) {
    root.className = 'g';
    const F = frame(root, `
      <div data-k="place" class="g"><div data-k="pg"></div>
        <div class="row2"><button class="pb ghost" type="button" data-k="shuf">Перемешать</button><button class="pb" type="button" data-k="ready">Готов</button></div>
        <p class="lbl">Корабли не касаются друг друга. Не успеешь нажать «Готов», бой начнётся сам.</p></div>
      <div data-k="battle" class="g"><div data-k="eg"></div>
        <div><p class="lbl">Флот соперника</p><div class="tally" data-k="et"></div></div>
        <div class="mine"><div data-k="mg"></div><div><p class="lbl">Твой флот. Сюда стреляет соперник</p><div class="tally" data-k="mt"></div></div></div></div>`);
    const k = F.k;
    let v = null, lastTurn = '';
    grid(k('pg'), true, null);
    grid(k('eg'), true, i => { if (v && v.phase === 'battle' && v.turn === 'me') g({ k: 'fire', i }); });
    grid(k('mg'), false, null);
    k('shuf').onclick = () => g({ k: 'shuffle' });
    k('ready').onclick = () => g({ k: 'ready' });
    return {
      update(M) {
        v = M.v;
        F.head(M);
        F.msg(v.msg, v.phase === 'battle' && v.turn === 'me');
        F.timer(v.over ? null : v.left, s => (v.phase === 'place' ? `бой через ${s} с` : v.turn === 'me' ? `твой ход · ${s} с` : `ход соперника · ${s} с`));
        const place = v.phase === 'place';
        k('place').hidden = !place;
        k('battle').hidden = place;
        if (place) {
          paint(k('pg'), v.mine.shot, { ships: v.mine.ships });
          k('shuf').disabled = v.ready;
          k('ready').disabled = v.ready;
          k('ready').textContent = v.ready ? (v.oppReady ? 'Оба готовы' : 'Ждём соперника') : 'Готов';
        } else {
          paint(k('eg'), v.theirs.shot, { active: v.phase === 'battle' && v.turn === 'me' });
          paint(k('mg'), v.mine.shot, { ships: v.mine.ships, last: v.last });
          tally(k('et'), v.theirs.tally);
          tally(k('mt'), v.mine.tally);
        }
        const tk = v.phase + v.turn;
        if (v.phase === 'battle' && v.turn === 'me' && lastTurn !== tk) navigator.vibrate?.(60);
        lastTurn = tk;
      },
      destroy() { F.destroy(); },
    };
  }

  // зритель: оба поля, кораблей не видно, пока их не потопят
  function spectator(root) {
    root.className = 'spec sea-spec';
    root.innerHTML = `<div class="ss-side" data-s="0"><p class="ss-n"></p><div class="ss-g"></div><div class="tally"></div></div>
      <div class="ss-side" data-s="1"><p class="ss-n"></p><div class="ss-g"></div><div class="tally"></div></div>`;
    const sides = [...root.querySelectorAll('.ss-side')].map(s => ({ s, n: s.querySelector('.ss-n'), g: s.querySelector('.ss-g'), t: s.querySelector('.tally') }));
    sides.forEach(x => grid(x.g, true, null));
    return {
      update(M) {
        const v = M.v;
        [v.a, v.b].forEach((id, i) => {
          const x = sides[i], b = v.boards[id];
          x.n.textContent = `Флот ${M.names[id]}` + (v.phase === 'battle' && v.turn !== id ? ' · под огнём' : '');
          x.s.classList.toggle('hot', v.phase === 'battle' && v.turn !== id);
          paint(x.g, b.shot);
          tally(x.t, b.tally);
        });
      },
    };
  }

  SQ.games.sea = (root, g, opts) => (opts.spec ? spectator(root) : player(root, g));
})();
