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

  // профиль и баллы
  const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
  const pts = n => `${n} ${plural(n, 'балл', 'балла', 'баллов')}`;
  function avatar(url, name, cls = 'ava') {
    const letter = () => el('i', cls, (name || '?')[0].toUpperCase());
    if (url && /^https:\/\/static-cdn\.jtvnw\.net\//.test(url)) { const i = el('img', cls + ' pic'); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.onerror = () => i.replaceWith(letter()); i.src = url; return i; }
    return letter();
  }
  function twitchLink(next, text = 'Войти через Twitch') {
    const a = el('a', 'tw');
    a.href = '/auth/twitch?next=' + encodeURIComponent(next);
    a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.3 2 3 5.4v13.8h4.7V22h2.6l2.7-2.8h3.9L22 14V2zm15.9 11.1-3 3h-4.7l-2.6 2.7v-2.7h-4V3.8h14.3zM17.3 7v5.5h-1.8V7zm-4.9 0v5.5h-1.8V7z"/></svg>';
    a.append(text);
    return a;
  }
  function topList(box, top, title = 'Топ зрителей канала') {
    box.hidden = !top?.length;
    if (!top?.length) return;
    box.replaceChildren(el('h3', '', title), ...top.map((t, i) => {
      const r = el('p', 'tr');
      r.append(el('b', 'n', String(i + 1)), avatar(t.avatar, t.name, 'ava sm'), el('span', 'nm', t.name), el('b', 'v', String(t.pts)));
      return r;
    }));
  }
  function toast(text) {
    let t = document.getElementById('sq-toast');
    if (!t) { t = el('div', 'toast'); t.id = 'sq-toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = text; t.classList.add('on');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2800);
  }

  // ---------- оформление канала ----------
  const DEF_ACC = '#9147ff';
  const okImg = u => typeof u === 'string' && /^\/img\/\d{1,9}$/.test(u);
  const okHex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  // чёрный или белый текст на цвете акцента: что контрастнее
  function inkFor(hex) {
    const n = parseInt(hex.slice(1), 16), ch = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const L = 0.2126 * ch(n >> 16 & 255) + 0.7152 * ch(n >> 8 & 255) + 0.0722 * ch(n & 255);
    return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#111' : '#fff';
  }
  function applyBrand(b, opts = {}) {
    const st = document.documentElement.style, acc = okHex(b?.accent) ? b.accent : DEF_ACC;
    st.setProperty('--acc', acc); st.setProperty('--acc-ink', inkFor(acc));
    const bg = opts.bg !== false && okImg(b?.bg) ? b.bg : null;
    document.body.classList.toggle('has-bg', !!bg);
    if (bg) { st.setProperty('--bgimg', `url("${bg}")`); st.setProperty('--bgdim', String(Math.max(30, Math.min(95, b.bgDim ?? 70)) / 100)); }
    return acc;
  }
  // шапка канала: баннер, аватар, ник, заголовок турнира, логотипы партнёров
  function chanHead(box, { brand, name, live, line, title, sub, slot }) {
    const b = brand || {};
    const bn = el('div', 'bn');
    if (okImg(b.banner)) { const i = el('img'); i.alt = ''; i.src = b.banner; i.style.objectPosition = `50% ${b.bannerPos ?? 50}%`; bn.append(i); } else bn.classList.add('def');
    const row = el('div', 'row'), who = el('div', 'who'), h = el('h1', '', b.name || name || 'Стример');
    if (live) h.append(el('span', 'live-tag', 'в эфире'));
    who.append(h);
    if (line) who.append(el('p', '', line));
    row.append(avatar(b.avatar, b.name || name), who);
    if (slot) row.append(slot);
    const parts = [bn, row];
    const T = b.title || title, S = b.sub || sub;
    if (T || S) { const t = el('div', 'ttl'); if (T) t.append(el('h2', 'disp', T)); if (S) t.append(el('p', '', S)); parts.push(t); }
    const logos = (b.logos || []).filter(okImg);
    if (logos.length) { const l = el('div', 'logos'); l.append(el('small', '', 'Партнёры'), ...logos.map(u => { const i = el('img'); i.alt = 'логотип партнёра'; i.src = u; return i; })); parts.push(l); }
    box.classList.add('chan');
    box.replaceChildren(...parts);
  }

  window.SQ = { $, el, connect, names, frame, match, games, bracket, copy, blurb, plural, pts, avatar, twitchLink, topList, toast, applyBrand, chanHead, inkFor, okImg, okHex, DEF_ACC };
})();
