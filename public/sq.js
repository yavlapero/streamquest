// Общий код страниц: связь с сервером, поле боя, сетка турнира.
(() => {
  const $ = id => document.getElementById(id);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const L = 'АБВГДЕЖЗ', N = 8;

  // связь: переподключается сама, первое сообщение после подключения даёт hello()
  function connect(hello, on) {
    let ws, tries = 0;
    const q = [];
    const open = () => {
      ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      ws.onopen = () => {
        tries = 0;
        const h = hello();
        if (h) ws.send(JSON.stringify(h));
        while (q.length) ws.send(q.shift());
        on({ t: '_open' });
      };
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } on(m); };
      ws.onclose = () => { on({ t: '_close' }); setTimeout(open, Math.min(6000, 600 * 2 ** tries++)); };
    };
    open();
    setInterval(() => { if (ws.readyState === 1) ws.send('{"t":"ping"}'); }, 20000);
    return o => { const s = JSON.stringify(o); if (ws.readyState === 1) ws.send(s); else q.push(s); };
  }

  const names = pub => { const m = new Map(pub.players.map(p => [p.id, p.nick])); m.set('host', pub.name); return id => m.get(id) || '—'; };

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

  // экран матча: расстановка, потом бой
  function game(root, send) {
    root.className = 'g';
    root.innerHTML = `<div class="g-head"><b data-k="round"></b><span data-k="vs"></span></div>
      <div class="turn" data-k="turn" aria-live="polite"><span data-k="msg"></span><b data-k="time"></b></div>
      <div data-k="place" class="g"><div data-k="pg"></div>
        <div class="row2"><button class="pb ghost" type="button" data-k="shuf">Перемешать</button><button class="pb" type="button" data-k="ready">Готов</button></div>
        <p class="lbl">Корабли не касаются друг друга. Не успеешь нажать «Готов», бой начнётся сам.</p></div>
      <div data-k="battle" class="g"><div data-k="eg"></div>
        <div><p class="lbl">Флот соперника</p><div class="tally" data-k="et"></div></div>
        <div class="mine"><div data-k="mg"></div><div><p class="lbl">Твой флот. Сюда стреляет соперник</p><div class="tally" data-k="mt"></div></div></div></div>`;
    const k = n => root.querySelector(`[data-k="${n}"]`);
    let v = null, deadline = 0, lastTurn = '';
    grid(k('pg'), true, null);
    grid(k('eg'), true, i => { if (v && v.phase === 'battle' && v.turn === 'me') send({ t: 'fire', i }); });
    grid(k('mg'), false, null);
    k('shuf').onclick = () => send({ t: 'shuffle' });
    k('ready').onclick = () => send({ t: 'ready' });
    const clock = () => {
      if (!v) return;
      const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      k('time').textContent = v.phase === 'place' ? `бой через ${s} с` : v.turn === 'me' ? `твой ход · ${s} с` : `ход соперника · ${s} с`;
    };
    setInterval(clock, 250);
    return {
      update(nv) {
        v = nv;
        deadline = Date.now() + v.left * 1000;
        root.classList.toggle('final', v.final);
        k('round').textContent = v.round;
        k('vs').textContent = `ты против ${v.opp}`;
        k('msg').textContent = v.msg;
        k('turn').className = 'turn' + (v.phase === 'battle' && v.turn === 'me' ? ' me' : '');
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
        const turnKey = v.phase + v.turn;
        if (v.phase === 'battle' && v.turn === 'me' && lastTurn !== turnKey) navigator.vibrate?.(60);
        lastTurn = turnKey;
        clock();
      },
    };
  }

  // сетка турнира плюс финал со стримером
  function bracket(box, pub, me) {
    const nm = names(pub);
    if (!pub.rounds) { box.replaceChildren(el('p', 'muted', 'Сетка появится, когда стример запустит турнир.')); return; }
    const cols = pub.rounds.map(r => {
      const col = el('div', 'col'), sl = el('div', 'slots');
      col.append(el('h3', '', r.name), sl);
      for (const n of r.n) {
        const m = el('div', 'mt' + (n.live ? ' live' : ''));
        for (const x of [n.a, n.b]) {
          const row = el('p', !x || x === 'BYE' ? 'e' : n.w ? (n.w === x ? 'w' : 'l') : '');
          if (x && x === me) row.classList.add('me');
          row.append(el('span', '', !x ? '—' : x === 'BYE' ? 'без пары' : nm(x)));
          if (n.w && n.w === x) row.append(el('span', 'tag', 'прошёл'));
          m.append(row);
        }
        sl.append(m);
      }
      return col;
    });
    const col = el('div', 'col'), sl = el('div', 'slots'), m = el('div', 'mt boss' + (pub.phase === 'final' ? ' live' : ''));
    col.append(el('h3', '', `Против ${pub.name}`), sl);
    const c = pub.champion, done = pub.phase === 'done', w = pub.winner, skipped = done && !pub.final;
    const a = el('p', !c ? 'e' : done ? (w === c ? 'w' : 'l') : '');
    if (c && c === me) a.classList.add('me');
    a.append(el('span', '', c ? nm(c) : 'победитель отбора'));
    const b = el('p', skipped ? 'e' : done ? (w === 'host' ? 'w' : 'l') : '');
    b.append(el('span', '', pub.name), el('span', 'tag', skipped ? 'без финала' : 'стример'));
    m.append(a, b); sl.append(m); cols.push(col);
    box.replaceChildren(...cols);
  }

  async function copy(btn, text) {
    const t = btn.textContent;
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Скопировано'; }
    catch { btn.textContent = 'Выдели и скопируй'; }
    setTimeout(() => (btn.textContent = t), 1600);
  }

  window.SQ = { $, el, connect, names, grid, paint, tally, game, bracket, copy };
})();
