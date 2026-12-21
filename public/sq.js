// Общий код страниц: связь с сервером, рамка матча, сетка турнира. Каждая игра рисуется своим файлом g-*.js.
(() => {
  const $ = id => document.getElementById(id);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };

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
    return o => { const s = JSON.stringify(o); if (ws.readyState === 1) ws.send(s); else if (o.t !== 'g' || o.a?.k !== 'in') q.push(s); };
  }

  const names = pub => { const m = new Map(pub.players.map(p => [p.id, p.nick])); m.set('host', pub.name); return id => m.get(id) || '—'; };

  // рамка матча: заголовок, строка хода с таймером
  function frame(root, extra = '') {
    root.innerHTML = `<div class="g-head"><b data-k="round"></b><span data-k="vs"></span></div>
      <div class="turn" data-k="turn" aria-live="polite"><span data-k="msg"></span><b data-k="time"></b></div>${extra}`;
    const k = n => root.querySelector(`[data-k="${n}"]`);
    let end = 0, fmt = () => '';
    const tick = () => { k('time').textContent = end ? fmt(Math.max(0, Math.ceil((end - Date.now()) / 1000))) : ''; };
    const iv = setInterval(tick, 250);
    return {
      k,
      head(M) {
        root.classList.toggle('final', !!M.final);
        k('round').textContent = M.round;
        k('vs').textContent = M.opp.length > 1 ? `против ${M.opp.join(' и ')}` : `ты против ${M.opp[0]}`;
      },
      msg(text, mine) { k('msg').textContent = text; k('turn').className = 'turn' + (mine ? ' me' : ''); },
      timer(sec, f) { end = sec == null ? 0 : Date.now() + sec * 1000; fmt = f || (s => `${s} с`); tick(); },
      destroy() { clearInterval(iv); },
    };
  }

  // контроллер матча: подключает нужную игру, меняет её, если игра сменилась
  const games = {};
  function match(root, send, opts = {}) {
    let cur = null, id = null;
    const g = a => send({ t: 'g', a });
    return {
      update(M) {
        if (!M) return;
        if (!cur || id !== M.game + (M.id || '')) {
          cur?.destroy?.();
          root.replaceChildren();
          const make = games[M.game];
          if (!make) { root.textContent = 'Эта игра ещё не загрузилась. Обнови страницу.'; cur = null; return; }
          cur = make(root, g, opts); id = M.game + (M.id || '');
        }
        cur.update(M);
      },
      rt(s) { cur?.rt?.(s); },
      clear() { cur?.destroy?.(); cur = null; id = null; root.replaceChildren(); },
    };
  }

  // сетка: группы по 2 или 3 плюс финал со стримером
  function bracket(box, pub, me) {
    const nm = names(pub);
    if (!pub.rounds) { box.replaceChildren(el('p', 'muted', 'Сетка появится, когда стример запустит турнир.')); return; }
    const cols = pub.rounds.map(r => {
      const col = el('div', 'col'), sl = el('div', 'slots');
      col.append(el('h3', '', r.name), sl);
      for (const n of r.n) {
        const m = el('div', 'mt' + (n.live ? ' live' : ''));
        if (n.p.length === 1) {
          const row = el('p', 'e'); if (n.p[0] === me) row.classList.add('me');
          row.append(el('span', '', nm(n.p[0])), el('span', 'tag', 'без пары')); m.append(row);
        } else for (const x of n.p) {
          const row = el('p', !x ? 'e' : n.w ? (n.w === x ? 'w' : 'l') : '');
          if (x && x === me) row.classList.add('me');
          row.append(el('span', '', x ? nm(x) : '—'));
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

  // одинаково для всех страниц: как называется игра в заголовках
  const blurb = { sea: 'Морской бой на выбывание', durak: 'Дурак на выбывание', chess: 'Шахматный блиц на выбывание', tanks: 'Танковая битва на выбывание' };

  window.SQ = { $, el, connect, names, frame, match, games, bracket, copy, blurb };
})();
