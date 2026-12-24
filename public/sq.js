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
  function bracket(box, pub, me, onPick) {
    const nm = names(pub), bd = new Map(pub.players.filter(p => p.b).map(p => [p.id, p.b])), cl = new Map(pub.players.filter(p => p.c).map(p => [p.id, p.c]));
    const fans = new Map(pub.players.filter(p => p.f).map(p => [p.id, p.f]));
    const who = x => { const n = el('span'); n.append(ctag(cl.get(x)), nm(x)); if (bd.has(x)) n.append(badge(bd.get(x))); return n; };
    if (!pub.rounds) { box.replaceChildren(el('p', 'muted', 'Сетка появится, когда стример запустит турнир.')); return; }
    const cols = pub.rounds.map(r => {
      const col = el('div', 'col'), sl = el('div', 'slots');
      col.append(el('h3', '', r.name), sl);
      for (const n of r.n) {
        const m = el('div', 'mt' + (n.live ? ' live' : ''));
        if (n.p.length === 1) {
          const row = el('p', 'e'); if (n.p[0] === me) row.classList.add('me');
          row.append(who(n.p[0]), el('span', 'tag', 'без пары')); m.append(row);
        } else for (const x of n.p) {
          const row = el('p', !x ? 'e' : n.w ? (n.w === x ? 'w' : 'l') : '');
          if (x && x === me) row.classList.add('me');
          row.append(x ? who(x) : el('span', '', '—'));
          if (n.w && n.w === x) row.append(el('span', 'tag', 'прошёл'));
          else if (x && !n.w && fans.has(x)) row.append(el('span', 'tag', `болеют ${fans.get(x)}`));
          m.append(row);
        }
        if (onPick && n.m) { const b = el('button', 'eye', 'Смотреть'); b.type = 'button'; b.setAttribute('aria-label', 'Смотреть матч: ' + n.p.map(nm).join(', ')); b.onclick = () => onPick(n.m); m.append(b); }
        sl.append(m);
      }
      return col;
    });
    const col = el('div', 'col'), sl = el('div', 'slots'), m = el('div', 'mt boss' + (pub.phase === 'final' ? ' live' : ''));
    col.append(el('h3', '', `Против ${pub.name}`), sl);
    const c = pub.champion, done = pub.phase === 'done', w = pub.winner, skipped = done && !pub.final;
    const a = el('p', !c ? 'e' : done ? (w === c ? 'w' : 'l') : '');
    if (c && c === me) a.classList.add('me');
    a.append(c ? who(c) : el('span', '', 'победитель отбора'));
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
  const blurb = { sea: 'Морской бой на выбывание', durak: 'Дурак на выбывание', chess: 'Шахматный блиц на выбывание', tanks: 'Танковая битва на выбывание', fight: 'Файтинг на выбывание' };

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
    // согласие прямо у кнопки, чтобы никто не мог сказать, что его не предупредили
    const w = el('span', 'twb'), s = el('small', '', 'Входя, ты принимаешь '), l = (h, t) => Object.assign(el('a', '', t), { href: h, target: '_blank' });
    s.append(l('/rules', 'правила'), ' и ', l('/privacy', 'обработку данных'), ', и тебе есть 14 лет.');
    w.append(a, s);
    return w;
  }
  // подвал: справка и правила с любой страницы
  function siteFoot() {
    if (/^\/o\/|\/obs$/.test(location.pathname)) return;
    const f = el('footer', 'sfoot'), l = (h, t) => Object.assign(el('a', '', t), { href: h });
    f.append(l('/help', 'Справка'), l('/rules', 'Правила'), l('/privacy', 'Данные и куки'), l('/contact', 'Связь'), el('span', '', 'StreamQuest независимый проект, с Twitch не связан.'));
    document.body.append(f);
  }
  siteFoot();
  const ctag = c => (c && /^[A-Z0-9]{2,4}$/.test(c.t) ? Object.assign(el('span', 'ctag', c.t), { style: `--cc:${okHex(c.c) ? c.c : '#9147ff'}`, title: 'Клан ' + c.t }) : '');
  const nmb = t => { const n = el('span', 'nm'); n.append(ctag(t.clan), t.name); if (t.badge) n.append(badge(t.badge)); return n; };
  function topList(box, top, title = 'Топ зрителей канала') {
    box.hidden = !top?.length;
    if (!top?.length) return;
    box.replaceChildren(el('h3', '', title), ...top.map((t, i) => {
      const r = el('p', 'tr');
      r.append(el('b', 'n', String(i + 1)), avatar(t.avatar, t.name, 'ava sm'), nmb(t), el('b', 'v', String(t.pts)));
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

  // ---------- трофеи и большой турнир ----------
  const ICO = {
    cup: 'M7 4h10v5a5 5 0 0 1-10 0zM4 5h2v3a4 4 0 0 0 1 2.6A4 4 0 0 1 4 7zm16 0h-2v3a4 4 0 0 1-1 2.6A4 4 0 0 0 20 7zM11 14h2v3h3v2H8v-2h3z',
    crown: 'M4 8l4 4 4-7 4 7 4-4-1.5 10h-13z', sword: 'M19 4l-1 5-7.5 7.5-3-3L15 6zM6.5 14.5l3 3-1.2 1.2-1-.5L5 20.5 3.5 19l2.3-2.3-.5-1z',
    star: 'M12 4l2.4 5.2 5.6.7-4.1 3.9 1.1 5.6-5-2.8-5 2.8 1.1-5.6L4 9.9l5.6-.7z', flame: 'M12.5 3c1 4 5.5 5.5 5.5 11a6 6 0 0 1-12 0c0-2.5 1.5-4 2.5-5.5.3 1.5 1 2.3 2 2.5C10 8 10.5 5 12.5 3z',
    skull: 'M12 4a7 7 0 0 0-7 7c0 2.5 1.2 4 2.5 5v3h9v-3c1.3-1 2.5-2.5 2.5-5a7 7 0 0 0-7-7zm-2.7 9.3a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6zm5.4 0a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6z',
    shield: 'M12 3l7.5 2.5v6c0 5-3 8-7.5 9.5C7.5 19.5 4.5 16.5 4.5 11.5v-6z', eye: 'M12 6c5 0 8.5 4 9.5 6-1 2-4.5 6-9.5 6s-8.5-4-9.5-6C3.5 10 7 6 12 6zm0 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
    paw: 'M12 11.5c3 0 5.5 3 5.5 5.5S15.5 20 12 19.5C8.5 20 6.5 19.5 6.5 17s2.5-5.5 5.5-5.5zM6 8a1.8 2.3 0 1 0 0 4.6A1.8 2.3 0 0 0 6 8zm12 0a1.8 2.3 0 1 0 0 4.6A1.8 2.3 0 0 0 18 8zM9.3 4a1.9 2.5 0 1 0 0 5 1.9 2.5 0 0 0 0-5zm5.4 0a1.9 2.5 0 1 0 0 5 1.9 2.5 0 0 0 0-5z',
    moon: 'M15 3.5A9 9 0 1 0 20.5 15 7.5 7.5 0 0 1 15 3.5z', snow: 'M11 3h2v5l4-2.5 1 1.7-4 2.4 0 0 4 2.4-1 1.7-4-2.3v0L17 17l-1 1.7-3-1.9V21h-2v-4.2l-3 1.9L7 17l4-2.6v0l-4 2.3-1-1.7 4-2.4 0 0-4-2.4 1-1.7L11 8z',
    bolt: 'M13.5 3L6 13.5h4.8L9.5 21 18 10h-5z', diamond: 'M7.5 5h9L21 10l-9 10L3 10z',
  };
  // форма растёт вместе с редкостью: круг, щит, шестиугольник, звезда. Отличить можно и без цвета
  const SHAPE = [null, 'M32 4a28 28 0 1 1 0 56 28 28 0 0 1 0-56z', 'M32 3l25 8v19c0 16-10 26-25 31C17 56 7 46 7 30V11z', 'M32 2l26 15v30L32 62 6 47V17z',
    'M32 1l7.8 8.3 11.1-2.8 2.8 11.1L63 25.5 58 32l5 6.5-9.3 7.9-2.8 11.1-11.1-2.8L32 63l-7.8-8.3-11.1 2.8-2.8-11.1L1 38.5 6 32l-5-6.5 9.3-7.9L13.1 6.5l11.1 2.8z'];
  const TIER = ['', 'обычный', 'редкий', 'эпический', 'легендарный'];
  const TIERC = ['', '#8b95a7', '#3ea6ff', '#c65bff', '#ffb800'];
  function medal(icon, tier, cls = 'medal') {
    const t = SHAPE[tier] ? tier : 1, i = el('i', `${cls} t${t}`);
    i.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true"><path class="o" d="${SHAPE[t]}"/><path class="n" d="${SHAPE[t]}" transform="translate(5.800 5.800) scale(.82)"/><path class="g" d="${ICO[icon] || ICO.star}" transform="translate(14 14) scale(1.500)"/></svg>`;
    return i;
  }
  // эмблема клана: щит своего цвета
  function emblem(icon, color, cls = 'medal') { const i = medal(icon, 2, cls); i.style.setProperty('--tc', okHex(color) ? color : '#9147ff'); return i; }
  // значок у ника. b = { i: рисунок, t: редкость, n: подпись }
  function badge(b) { if (!b) return ''; const m = medal(b.i, b.t, 'bdg'); m.title = b.n; m.setAttribute('role', 'img'); m.setAttribute('aria-label', 'Трофей: ' + b.n); return m; }
  const hm = m => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h && r ? `${h} ч ${r} мин` : h ? `${h} ч` : `${r} мин`; };
  const day = d => new Date(d).toLocaleString(I18N.loc, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function left(d) {
    const m = Math.round((new Date(d) - Date.now()) / 60000);
    if (m <= 0) return null;
    const D = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    return D >= 3 ? `${D} ${plural(D, 'день', 'дня', 'дней')}` : D ? `${D} ${plural(D, 'день', 'дня', 'дней')} ${h} ч` : hm(m);
  }
  const ways = c => [c.minutes && `${hm(c.minutes)} на стриме`, c.points && `${pts(c.points)} в турнирах канала`, c.win && 'победа в обычном турнире'].filter(Boolean);
  const newsText = m => { const x = m.list[0], more = m.list.length + m.more - 1; return (x.trophy ? `Трофей: ${x.name}, «${x.trophy.title}» №${x.trophy.no} из ${x.trophy.supply}` : `Есть пропуск: ${x.name}, место ${x.no} из ${x.slots}`) + (more ? ` · и ещё ${more}` : ''); };
  // карточка трофея в коллекции
  function trophyCard(t, extra) {
    const c = el('div', `tro t${t.tier}`), tx = el('div', 'tx'), a = el('a', '', t.chan);
    a.href = `/c/${t.slug}`;
    const from = el('small', '', t.kind === 'clan' ? 'рейтинг кланов за месяц' : 'канал '); if (t.kind !== 'clan') from.append(a);
    tx.append(el('b', '', t.title), el('span', 'no', `№${t.no} из ${t.supply}`), el('span', 'ti', TIER[t.tier] + (t.pool ? ` · играло ${t.pool}` : '')), from);
    c.append(medal(t.icon, t.tier), tx);
    if (extra) c.append(extra);
    return c;
  }

  // жалоба на тексты зрителя или клана: второе нажатие подтверждает
  function report(kind, key) {
    const b = el('button', 'rep', 'Пожаловаться'); b.type = 'button'; let on = false;
    b.onclick = async () => {
      if (!on) { on = true; b.textContent = 'Точно? Название или фраза оскорбляют'; setTimeout(() => { if (on) { on = false; b.textContent = 'Пожаловаться'; } }, 5000); return; }
      on = false; b.disabled = true;
      try { const r = await fetch('/api/report', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, key }) }), j = await r.json(); if (r.status === 401) throw new Error('Войди через Twitch, чтобы пожаловаться'); if (!r.ok) throw new Error(j.error); b.textContent = 'Жалоба отправлена, проверим'; }
      catch (e) { toast(e.message || 'Нет связи'); b.disabled = false; b.textContent = 'Пожаловаться'; }
    };
    return b;
  }

  window.SQ = { report, medal, badge, emblem, ctag, hm, day, left, ways, newsText, trophyCard, TIER, TIERC, ICONS: Object.keys(ICO), $, el, connect, names, frame, match, games, bracket, copy, blurb, plural, pts, avatar, twitchLink, topList, toast, applyBrand, chanHead, inkFor, okImg, okHex, DEF_ACC };
})();
