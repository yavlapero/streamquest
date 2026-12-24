// Язык интерфейса. Страницы пишут по-русски, а этот файл подменяет текст до показа на экране:
// точное совпадение, потом шаблон с {}, потом по частям через « · » и запятую. Тексты людей не трогаем.
(() => {
  const NAMES = { ru: 'Русский', en: 'English', es: 'Español' }, LOC = { ru: 'ru-RU', en: 'en-GB', es: 'es-ES' }, CY = /[а-яё]/i;
  // чужой текст (девизы, названия кланов, товаров, заголовок стримера): переводим, только если это наша готовая фраза целиком
  const OWN = '.mot,.says,.q .tx,.ch h1,.ch p,.ttl,.o-title,.si b,.si small,.cupc h2,.prize b,.nm b,.it b,.od b,.note,[translate="no"]';
  const UNIT = { балл: 0, балла: 0, баллов: 0, турнир: 1, турнира: 1, турниров: 1, человек: 2, человека: 2, день: 3, дня: 3, дней: 3, место: 4, места: 4, мест: 4, карта: 5, карты: 5, карт: 5 };
  const UN = { en: [['point', 'points'], ['tournament', 'tournaments'], ['person', 'people'], ['day', 'days'], ['place', 'places'], ['card', 'cards']], es: [['punto', 'puntos'], ['torneo', 'torneos'], ['persona', 'personas'], ['día', 'días'], ['plaza', 'plazas'], ['carta', 'cartas']] };
  // примеры в пустых полях: такой же текст мог написать человек, поэтому переводим их только как подсказку поля
  const HINT = new Set(['Ночная смена', 'Не спим, играем', 'твой_ник']);
  const dict = {}, tpl = {};
  let lang = 'ru', cache = new Map();

  const known = l => (Object.hasOwn(NAMES, l) ? l : null);
  function detect() {
    const q = known(new URLSearchParams(location.search).get('lang')); if (q) return q;
    try { const s = known(localStorage.getItem('sq-lang')); if (s) return s; } catch {}
    for (const x of navigator.languages || [navigator.language || '']) { const b = x.slice(0, 2).toLowerCase(); if (['ru', 'be', 'kk'].includes(b)) return 'ru'; if (['es', 'ca', 'gl', 'eu'].includes(b)) return 'es'; if (b === 'en') return 'en'; }
    return 'en';
  }

  function add(l, d) {
    dict[l] = new Map(Object.entries(d));
    // «Приз:» сам по себе и «Приз: мышка» одной строкой
    const all = { ...d }; for (const [k, v] of Object.entries(d)) if (k.endsWith(':') && !k.includes('{}')) all[k + ' {}'] = v + ' {}';
    tpl[l] = Object.entries(all).filter(([k]) => k.includes('{}')).map(([k, v]) => ({ n: k.replace(/\{\}/g, '').length, v: v.split('{}'), re: new RegExp('^' + k.split('{}').map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)') + '$') })).sort((a, b) => b.n - a.n);
    cache = new Map();
  }

  // целиком: готовая фраза, число со словом или шаблон. Не нашли: null
  function whole(s, deep) {
    if (!CY.test(s)) return s;
    const x = HINT.has(s) ? null : dict[lang].get(s); if (x != null) return x;
    const u = s.match(/^([+-]?\d+) ([а-я]+)$/); if (u && Object.hasOwn(UNIT, u[2])) return `${u[1]} ${UN[lang][UNIT[u[2]]][Math.abs(+u[1]) === 1 ? 0 : 1]}`;
    if (deep > 5) return null;
    for (const t of tpl[lang]) {
      const m = s.match(t.re); if (!m) continue;
      return t.v.reduce((a, part, i) => a + (i ? pad(m[i], deep + 1) : '') + part, '');
    }
    if (/^\+ /.test(s)) { const r = whole(s.slice(2), deep + 1); return r && '+ ' + r; }
    if (/[^.]\.$/.test(s)) { const r = whole(s.slice(0, -1), deep + 1); return r && r + '.'; }
    return null;
  }
  // собрано из кусков: ищем место, где одна из половин нам знакома
  function core(s, deep) {
    const w = whole(s, deep); if (w != null) return w;
    if (deep > 5) return s;
    const cuts = [...s.matchAll(/ · |, |\. |: |! /g)].map(m => [m.index, m[0]]);
    const tail = (x, sep) => { if (sep === ' · ' || sep === ', ') { const k = sep.trimStart(), r = dict[lang].get(k + x) ?? (tpl[lang].some(t => t.re.test(k + x)) ? whole(k + x, deep + 1) : null); if (r != null && r.startsWith(k)) return r.slice(k.length); } return whole(x, deep + 1); };
    for (const [i, sep] of cuts) { const h = whole(s.slice(0, i) + (sep === '. ' ? '.' : sep === '! ' ? '!' : ''), deep + 1); if (h != null) return h + (sep === '. ' || sep === '! ' ? ' ' : sep) + (tail(s.slice(i + sep.length), sep) ?? core(s.slice(i + sep.length), deep + 1)); }
    for (const [i, sep] of cuts) { const r = tail(s.slice(i + sep.length), sep); if (r != null) return core(s.slice(0, i), deep + 1) + sep + r; }
    const ws = s.split(' '); if (ws.length < 5) { const q = ws.map(x => (CY.test(x) ? dict[lang].get(x.replace(/,$/, '')) : x)); if (q.every(x => x != null)) return q.join(' '); }
    return s;
  }
  const pad = (s, deep = 0) => { const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/); return m[2] ? m[1] + core(m[2].replace(/\s+/g, ' '), deep) + m[3] : s; };
  function t(s) {
    if (lang === 'ru' || !dict[lang] || typeof s !== 'string' || !CY.test(s)) return s;
    let r = cache.get(s); if (r == null) { r = pad(s); if (cache.size > 4000) cache.clear(); cache.set(s, r); }
    return r;
  }
  // только точное совпадение: для чужих текстов
  function exact(s) { const k = s.trim(), c = k.match(/^Клан ([A-Z0-9]{2,4})$/); return c ? s.replace('Клан', dict[lang].get('Клан')) : s.replace(k, () => (HINT.has(k) ? k : dict[lang].get(k) ?? k)); }

  const src = new WeakMap(), out = new WeakMap(), ATTR = ['placeholder', 'aria-label', 'title', 'alt'];
  const tr = (el, s) => (el?.closest?.('.q .tx') ? s : el?.closest?.(OWN) && !el.closest('.badge,.bdg') ? exact(s) : t(s));
  function text(n) {
    if (out.get(n) === n.data) return;
    const p = n.parentElement; if (!p || p.tagName === 'SCRIPT' || p.tagName === 'STYLE') return;
    if (!CY.test(n.data)) return;
    src.set(n, n.data);
    if (lang === 'ru' || !dict[lang]) return;
    const r = tr(p, n.data); out.set(n, r); if (r !== n.data) n.data = r;
  }
  function attrs(e) {
    if (lang === 'ru' || !dict[lang] || e.closest?.('[translate="no"]')) return;
    for (const a of ATTR) { const v = e.getAttribute?.(a); if (v && CY.test(v)) { const r = HINT.has(v) ? dict[lang].get(v) : t(v); if (r !== v) e.setAttribute(a, r); } }
  }
  function walk(root) {
    if (root.nodeType === 3) return text(root);
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) attrs(root);
    const w = document.createTreeWalker(root, 5); // элементы и текст
    while (w.nextNode()) { const n = w.currentNode; if (n.nodeType === 3) text(n); else attrs(n); }
  }
  new MutationObserver(ms => { for (const m of ms) { if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') text(m.target); else attrs(m.target); } })
    .observe(document, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ATTR });

  // сменить язык на лету: нужно сцене OBS, она узнаёт язык стримера вместе с оформлением
  function use(l) {
    if (!known(l) || l === lang) return;
    const go = () => {
      lang = I18N.lang = l; I18N.loc = LOC[l]; cache = new Map(); document.documentElement.lang = l;
      const w = document.createTreeWalker(document, 4), all = []; while (w.nextNode()) all.push(w.currentNode);
      for (const n of all) if (src.has(n)) { const s = src.get(n); out.delete(n); if (n.data !== s) n.data = s; text(n); }
      dispatchEvent(new Event('i18n')); // страница перерисует даты
    };
    if (l === 'ru' || dict[l]) return go();
    const s = document.createElement('script'); s.src = `/i18n-${l}.js`; s.onload = go; document.head.append(s);
  }

  lang = detect();
  window.I18N = { lang, loc: LOC[lang], letters: lang === 'ru' ? 'АБВГДЕЖЗ' : 'ABCDEFGH', add, t, use };
  document.documentElement.lang = lang;
  if (lang !== 'ru') document.write(`<script src="/i18n-${lang}.js"><\/script>`); // словарь нужен до разбора страницы, иначе мигнёт русский текст
  document.addEventListener('DOMContentLoaded', () => {
    if (lang !== 'ru') walk(document);
    // переключатель: в шапке каждой страницы, кроме сцены OBS
    const host = document.querySelector('nav.nav, .bar, header.top nav, header.top > div, .top > div');
    if (!host) return;
    const s = document.createElement('select'); s.className = 'lng'; s.setAttribute('aria-label', t('Язык')); s.setAttribute('translate', 'no');
    for (const l of Object.keys(NAMES)) { const o = document.createElement('option'); o.value = l; o.textContent = l.toUpperCase(); o.title = NAMES[l]; o.selected = l === lang; s.append(o); }
    s.onchange = () => { try { localStorage.setItem('sq-lang', s.value); } catch {} const u = new URL(location.href); u.searchParams.delete('lang'); if (u.href === location.href) location.reload(); else location.href = u.href; };
    host.append(s);
  });
})();
