// Общий код страниц: связь с сервером, рамка матча, сетка турнира. Каждая игра рисуется своим файлом g-*.js.
(() => {
  const $ = id => document.getElementById(id);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };

  // связь: переподключается сама, первое сообщение после подключения даёт hello()
  // «мир» сайта с пульта: небо, погода, табло. На странице стримера и сцене OBS его нет
  const stage = /^\/(h|o)\/|\/obs$/.test(location.pathname), preview = location.search === '?preview' && parent !== window;
  function world(w, now) { if (stage || !w) return; window.WORLD = w; document.documentElement.dataset.sky = w.sky; dispatchEvent(new CustomEvent('world', { detail: { now } })); }
  if (preview) addEventListener('message', e => { if (e.origin === location.origin && e.data?.world) world(e.data.world, e.data.now); });
  function connect(hello, on) {
    if (preview) return () => {}; // окно предпросмотра на пульте к серверу не подключается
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
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 'world') return world(m.w, m.now); on(m); };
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
const letter = () => { const i = el('img', cls + ' px'); i.alt = ''; i.src = PX.face(name || '?'); return i; }; // нет фото: лицо из ника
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
  // люди с никами: лобби, клан, сцена OBS. Новый человек входит, выбывший садится и гаснет
  function troupe(box, list, { me = null, size = 3, uniform = true } = {}) {
    const old = box._pp || new Map(), now = new Map(), first = !box._pp;
    for (const p of list) {
      const shirt = uniform && okHex(p.c?.c) ? p.c.c : undefined, sig = p.nick + shirt + (p.b?.n || '');
      let e = old.get(p.id);
      if (!e || e._sig !== sig) { e = el('div', 'pp' + (first ? '' : ' new')); e._sig = sig; const t = el('span', '', p.nick); t.translate = false; t.prepend(ctag(p.c)); e.append(PX.guy(p.nick, { shirt, size }), t); if (p.b) t.append(badge(p.b)); }
      e.classList.toggle('me', p.id === me); e.firstChild.classList.toggle('out', !!p.out); e.firstChild.classList.toggle('hey', !!p.win); now.set(p.id, e);
    }
    box.classList.add('troupe'); box._pp = now; box.replaceChildren(...now.values());
  }
  // комната зрителя: его человечек, флаг клана на стене и трофеи на полке
  function room(name, { clan, trophies = [], accent } = {}) {
    const r = el('div', 'room'), wall = el('div', 'wall'), sh = el('div', 'shelf2'), col = okHex(clan?.color) ? clan.color : null;
    if (okHex(accent)) r.style.setProperty('--uc', accent);
    if (clan) { const f = emblem(clan.icon, col || '#9147ff', 'medal fl'); wall.append(f); }
    const best = [...trophies].sort((a, b) => b.tier - a.tier).slice(0, 4); for (let i = 0; i < 4; i++) sh.append(best[i] ? Object.assign(medal(best[i].icon, best[i].tier), { title: best[i].title }) : el('i', 'gap'));
    const g = PX.guy(name, { size: 6, shirt: col || undefined }); g.onclick = () => g.classList.toggle('hey');
    wall.append(g, sh); r.append(wall); r.setAttribute('aria-hidden', 'true'); return r;
  }
  // подвал: справка и правила с любой страницы
  function siteFoot() {
    if (/^\/o\/|\/obs$|^\/pult$/.test(location.pathname)) return;
    const f = el('footer', 'sfoot'), l = (h, t) => Object.assign(el('a', '', t), { href: h });
    f.append(l('/help', 'Справка'), l('/rules', 'Правила'), l('/privacy', 'Данные и куки'), l('/contact', 'Связь'), el('span', '', 'StreamQuest независимый проект, с Twitch не связан.'));
    // внизу каждой страницы сидит трибуна. Нажми на неё, и она вскочит
    const c = el('canvas', 'crowd sfc'); c.setAttribute('aria-hidden', 'true'); if (!document.body.dataset.crowd) document.body.append(c);
    document.body.append(f);
    if (c.isConnected) PX.crowd(c, { rows: 2, scale: 3, seed: 'foot' });
  }
  siteFoot();
  // главное меню: круглые жетоны вместо строчки ссылок. На телефоне лежит внизу, под пальцем
  function dock() {
    const nav = document.querySelector('nav.nav'); if (!nav) return;
    const p = location.pathname, box = el('div', 'dock'); let mine = ''; try { mine = localStorage.getItem('sq-me') || ''; } catch {}
    for (const a of nav.querySelectorAll('a:not(.brand)')) a.remove();
    for (const [href, t, art, field, re] of [['/', 'Арена', 'swords', 'red', /^\/$/], ['/map', 'Карта', 'map', 'teal', /^\/map/], ['/top', 'Рейтинг', 'cup', 'gold', /^\/top/], ['/clans', 'Кланы', 'banner', 'blue', /^\/clan/], ['/bag', 'Инвентарь', 'bag', 'green', /^\/bag/], ['/me', 'Профиль', null, 'purple', /^\/(me|u\/)/]]) {
      const a = el('a'), i = el('i'); a.href = href; i.innerHTML = PX.coin(art, field, art ? null : PX.face(mine || 'StreamQuest')); a.append(i, el('span', '', t)); if (re.test(p)) a.setAttribute('aria-current', 'page'); box.append(a);
    }
    nav.classList.add('hasdock'); nav.append(box); document.body.classList.add('docked');
  }
  dock();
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
  const TIER = ['', 'обычный', 'редкий', 'эпический', 'легендарный'];
  const TIERC = ['', '#8b95a7', '#3ea6ff', '#c65bff', '#ffb800'];
  // рисунки трофеев и флагов живут в px.js
  function medal(icon, tier, cls = 'medal') { const i = el('i', `${cls} t${PX.RAMP[tier] ? tier : 1}`); i.innerHTML = PX.icon(icon, tier); return i; }
  function emblem(icon, color, cls = 'medal') { const i = el('i', cls + ' flag'); i.innerHTML = PX.flag(icon, okHex(color) ? color : '#9147ff'); return i; }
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
    const from = el('small', '', t.kind === 'clan' ? 'рейтинг кланов за месяц' : t.kind === 'found' ? 'найден на трибуне' : 'канал '); if (t.kind !== 'clan' && t.kind !== 'found') from.append(a);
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

  document.documentElement.style.setProperty('--trib', `url(${PX.still()})`);
  window.SQ = { troupe, room, report, medal, badge, emblem, ctag, hm, day, left, ways, newsText, trophyCard, TIER, TIERC, ICONS: PX.names, $, el, connect, names, frame, match, games, bracket, copy, blurb, plural, pts, avatar, twitchLink, topList, toast, applyBrand, chanHead, inkFor, okImg, okHex, DEF_ACC };
})();
