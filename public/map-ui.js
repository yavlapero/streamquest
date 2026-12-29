// Страница карты: выбор соперника, бой, общие ворота, озеро, пещера, костёр и хроника.
{
const { $, el, connect, twitchLink, medal, toast, day } = SQ, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ZN = ['Берег', 'Луг', 'Лес', 'Болото', 'Скалы'];
let T = null, D = null, cur = 0, art = null, busy = false;
const KEEP = 'sq-trek'; let mine = { stars: {}, runs: [] }; try { const m = JSON.parse(localStorage.getItem(KEEP)); if (m?.stars) mine = { stars: m.stars, runs: Array.isArray(m.runs) ? m.runs : [] }; } catch {}
const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify(mine)); } catch {} };
const stars = () => (D?.me ? D.me.stars : mine.stars), done = () => Math.max(0, ...Object.keys(stars()).map(Number)), nextN = () => Math.min(20, done() + 1);
const who = () => { let n = D?.me?.name; try { n ||= localStorage.getItem('sq-me'); } catch {} return n || 'Гость'; };
const J = async (u, body) => { const r = await fetch(u, { credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Сервер не ответил'), { st: r.status }); return j; };
const btn = (t, cls, f) => { const b = el('button', cls, t); b.type = 'button'; b.onclick = f; return b; };

// ---------- карта ----------
const map = $('map'), scrl = $('scrl'), world = $('world'), nodes = [], SPOT = [['lake', 'Озеро', 88, 44], ['fire', 'Костёр', 60, 44], ['cave', 'Пещера', 40, 44], ['gate', 'Ворота', 40, 60], ['swap', 'Меняла', 40, 40], ['sign', 'Берег', 26, 22]], spots = {};
const at = (e, p) => { e.classList.add('at'); e.style.setProperty('--x', p.x); e.style.setProperty('--y', p.y); return e; };
function size() { const k = Math.max(innerHeight < 700 ? 1.5 : 2, Math.min(4, Math.max(Math.floor((innerHeight - (innerWidth < 760 ? 330 : 400)) / 230 * 2) / 2, Math.ceil(innerWidth / 820 * 4) / 4))); map.style.setProperty('--k', k); }
const guy = at(el('div', 'mg'), { x: 0, y: 170 }); world.append(guy);
function build() {
  T.LEVELS.forEach((L, i) => { const b = btn('', 'nd' + (L.boss ? ' boss' : ''), () => { cur = i + 1; all(); show(cur); if (innerWidth < 760) $('foe').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); }), ic = el('i'); b.append(ic); at(b, SQMAP.NODES[i]); world.append(b); nodes.push(b); });
  for (const [k, t, w, h] of SPOT) { const b = spots[k] = at(btn('', 'sp', () => open[k]()), SQMAP.SPOTS[k]); b.style.setProperty('--w', w); b.style.setProperty('--h', h); b.append(el('span', '', t)); world.append(b); }
  spots.sign.hidden = true;
  art = SQMAP.run($('land'), () => ({ open: !!D?.gate.opened, camp: D?.camp || [], fishing: D?.me?.lake ? (D.me.lake.at <= Date.now() ? 'ready' : true) : false }));
}
const mugs = {}; const mug = n => (mugs[n] ||= SQ.mug(T.LEVELS[n - 1].skin, T.LEVELS[n - 1].boss).toDataURL());
function draw() {
  const s = stars(), nx = nextN(), fin = done() >= 20;
  nodes.forEach((b, i) => {
    const n = i + 1, L = T.LEVELS[i], st = s[n] || 0, lock = n > nx, sig = `${lock}${st > 0}`;
    if (b.dataset.g !== sig) { b.dataset.g = sig; b.firstChild.innerHTML = PX.coin(null, lock ? 'purple' : L.boss ? 'red' : st ? 'green' : 'gold', mug(n), true); }
    b.classList.toggle('lock', lock); b.classList.toggle('next', n === nx && !fin); b.dataset.s = st ? '★'.repeat(st) + '☆'.repeat(3 - st) : ''; b.setAttribute('aria-pressed', String(n === cur));
    b.setAttribute('aria-label', `${n}. ${I18N.t(L.name)}`);
  });
  const p = SQMAP.NODES[Math.min(19, nx - 1)]; at(guy, fin ? { x: SQMAP.GATE.x - 4, y: SQMAP.GATE.y + 8 } : p); guy.replaceChildren(PX.guy(who(), { size: innerWidth < 760 ? 2 : 3 }), el('b', '', D?.me ? D.me.name : 'Ты')); guy.querySelector('b').translate = false; if (!D?.me) guy.querySelector('b').textContent = I18N.t('Ты');
  $('zone').textContent = `${ZN[Math.floor((cur - 1) / 4)]}, соперник ${cur} из 20`;
  const lk = D?.me?.lake, ready = lk && lk.at <= Date.now(); spots.lake.classList.toggle('hot', !!ready); spots.lake.firstChild.textContent = ready ? 'Клюёт!' : 'Озеро'; spots.swap.classList.toggle('hot', !!D?.me?.swaps); spots.swap.firstChild.textContent = D?.me?.swaps ? 'По рукам!' : 'Меняла'; spots.gate.classList.toggle('hot', !!D?.gate.opened); spots.gate.firstChild.textContent = D?.gate.opened ? 'Ворота открыты' : 'Ворота';
}
function show(n, jump) { const x = SQMAP.NODES[n - 1].x * parseFloat(getComputedStyle(map).getPropertyValue('--k')); scrl.scrollTo({ left: x - scrl.clientWidth / 2, behavior: jump || calm ? 'auto' : 'smooth' }); }
// мышью карту можно таскать
{ let from = null; scrl.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.button) from = { x: e.clientX, l: scrl.scrollLeft, m: false }; }); addEventListener('pointermove', e => { if (!from) return; const d = e.clientX - from.x; if (Math.abs(d) > 5) { from.m = true; scrl.classList.add('drag'); } if (from.m) scrl.scrollLeft = from.l - d; }); addEventListener('pointerup', () => { if (from?.m) setTimeout(() => scrl.classList.remove('drag'), 30); from = null; }); }

// ---------- карточка соперника ----------
function foe() {
  const L = T.LEVELS[cur - 1], lock = cur > nextN(), st = stars()[cur] || 0, box = $('foe'), pic = el('div', 'pic'); box.classList.toggle('lk', lock);
  const im = SQ.mug(L.skin, L.boss); im.setAttribute('aria-hidden', 'true'); pic.append(im);
  const sm = el('small', '', `${ZN[T.zoneOf(cur)]}, ${cur} из 20`); if (L.boss) sm.append(el('em', '', 'босс'));
  const ss = el('div', 'st'); ss.append(el('b', '', '★'.repeat(st)), '★'.repeat(3 - st)); ss.setAttribute('role', 'img'); ss.setAttribute('aria-label', `Звёзды: ${st}`);
  const acts = el('div', 'acts'), go = btn(lock ? 'Сначала пройди тех, кто раньше' : st ? 'Ещё раз' : L.game ? 'Играть' : 'В бой', 'go', () => fight(cur)); go.disabled = lock; acts.append(go);
  if (lock) acts.append(btn('К своему сопернику', 'btn', () => { cur = nextN(); all(); show(cur); }));
  box.replaceChildren(pic, sm, el('h2', '', lock ? '???' : L.name), ss, ...(lock ? [] : [el('b', 'kd', L.kind)]), el('p', '', lock ? 'Кто это, узнаешь, когда дойдёшь.' : L.tip), acts);
  pic.style.gridRow = lock ? '1/5' : '1/6';
}

// ---------- ворота ----------
let ticker = '';
function gate() {
  const g = D.gate, box = $('gate'), m = D.me, goal = g.goal || 30;
  if (g.opened) return box.replaceChildren(el('h2', '', 'Ворота открыты'), el('p', '', `Их открыли вместе ${day(g.opened)}. Все, кто помогал, записаны в хронику.`), el('p', '', 'За воротами туман. Он ещё не разошёлся, но в нём что-то блестит.'));
  const big = el('div', 'big'), bar = el('div', 'gbar'), i = el('i'); big.append(el('b', '', String(g.total)), el('span', '', `из ${goal} побед`)); i.style.width = Math.min(100, 100 * g.total / goal) + '%'; bar.append(i); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuenow', g.total); bar.setAttribute('aria-valuemax', goal); bar.setAttribute('aria-label', 'Общий счёт побед');
  box.replaceChildren(el('h2', '', 'Ворота откроем вместе'), el('p', '', 'Каждая победа на карте идёт в общий счёт. Что за воротами, не видел никто.'), big, bar, el('p', 'who', ticker));
  if (m) box.append(el('p', 'day', m.today >= D.perDay ? 'Сегодня ты внёс все свои победы. Завтра можно ещё.' : `Твой вклад сегодня: ${m.today} из ${D.perDay}`), ...(m.help ? [el('p', 'day', `Всего от тебя: ${m.help}`)] : []));
  else if (D.acc) box.append(el('p', 'day', 'Гости тоже дерутся, но в общий счёт идут победы тех, кто вошёл. Твои бои сохранятся.'), twitchLink('/map'));
}

// ---------- хроника ----------
const personal = c => { if (!c.name) return el('span', '', 'Удалённый игрок'); const a = el('a', '', c.name); a.href = '/u/' + c.login; a.translate = false; return a; };
function hist() {
  const by = Object.fromEntries(D.chron.map(c => [c.key, c])), out = [];
  const row = (key, icon, tier, h, yes, no) => { const c = by[key], li = el('li', c ? '' : 'no'); li.append(medal(icon, tier), el('h3', '', h)); if (c) { const p = el('p', '', yes + ' '); p.append(personal(c)); li.append(p, el('time', '', day(c.at))); } else li.append(el('p', '', no)); out.push(li); };
  row('first:1', 'boot', 1, 'Первый шаг', 'Первым вышел на дорогу', 'Место свободно');
  for (const [n, ic, t] of [[4, 'boot', 2], [8, 'shield', 2], [12, 'moon', 3], [16, 'skull', 3], [20, 'crown', 4]]) { const known = by['first:' + n] || n <= nextN(); row('first:' + n, known ? ic : 'mask', t, known ? T.LEVELS[n - 1].name : '???', 'Первым победил', 'Его ещё никто не победил'); }
  const g = D.gate, li = el('li', g.opened ? 'gt' : 'no'); li.append(medal('gate', 4), el('h3', '', g.opened ? 'Ворота открыты' : 'Ворота закрыты'));
  if (g.opened) { const hl = el('div', 'hl'); hl.append(...g.helpers.map(h => { const a = personal(h); return a; })); li.append(el('p', '', `Помогали: ${g.people}`), hl, el('time', '', day(g.opened))); } else li.append(el('p', '', 'Здесь будут имена всех, кто их открыл'));
  out.push(li); $('hist').replaceChildren(...out);
}
function all() { draw(); foe(); gate(); hist(); art?.redraw(); }

// ---------- бой ----------
let F = null;
async function fight(n) {
  if (busy) return; busy = true;
  let tk; try { tk = await J('/api/trek/ticket?n=' + n); } catch { tk = { n, seed: Math.floor(Math.random() * 2 ** 31), at: 0, sig: '' }; } // без связи подраться можно, но в счёт не пойдёт
  stop(); const L = T.LEVELS[n - 1], st = T.begin(n, tk.seed, who()), log = []; let at0 = 0, acc = 0, prev = performance.now(), sent = 0, sig = '', ended = false;
  const box = el('div', 'arena'), w = el('div'), root = el('div'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', I18N.t(L.name)); w.append(root, btn('Уйти', 'quit', () => { stop(); all(); })); box.append(w); document.body.append(box); document.documentElement.style.overflow = 'hidden';
  const go = c => { if (c < 0 || st.over) return; log.push(st.n - at0, c); at0 = st.n; T.press(st, c); if (c >= 10) paint(); };
  if (L.game) return mini();
  const game = SQ.games.fight(root, a => go(T.code(a)), { tilt: L.deck ? () => (st.on && !st.over ? T.tilt(st.n + acc / T.TICK) : 0) : null, dark: L.dark });
  const names = { me: who(), foe: I18N.t(L.name) }, tip = root.querySelector('[data-k=tip]'); if (tip) tip.textContent = L.tip;
  const paint = () => game.update({ t: 'm', id: 'trek', game: 'fight', v: { ...T.view(st), skins: [null, L.skin], big: [0, L.boss ? 1 : 0], land: T.zoneOf(n) }, round: L.kind, final: false, opp: [L.name], names });
  const tm = setInterval(() => {
    const now = performance.now(); acc = Math.min(120, acc + now - prev); prev = now; if (document.hidden) return; let ch = false;
    while (acc >= T.TICK && !st.over) { acc -= T.TICK; ch = T.tick(st) || ch; }
    const v = T.view(st), x = `${v.over}${v.canLook}${v.looks}${st.on}`; if (ch || x !== sig) { sig = x; paint(); }
    if (now - sent > 60) { sent = now; game.rt(T.rt(st)); }
    if (st.over && !ended) { ended = true; setTimeout(() => { if (F?.box === box) result(box, n, tk, log, T.outcome(st)); }, 1500); }
  }, 16);
  F = { box, tm, game }; paint(); busy = false; root.querySelector('.fg-pad button')?.focus?.({ preventScroll: true });
  function mini() {
    const g = SQ.games.mini(root, go, { s: st, L, land: T.zoneOf(n), frac: () => acc / T.TICK });
    const iv = setInterval(() => { const now = performance.now(); acc = Math.min(120, acc + now - prev); prev = now; if (document.hidden) return; while (acc >= T.TICK && !st.over) { acc -= T.TICK; T.tick(st); } if (st.over && !ended) { ended = true; setTimeout(() => { if (F?.box === box) result(box, n, tk, log, T.outcome(st)); }, 1300); } }, 12);
    F = { box, tm: iv, game: g }; busy = false;
  }
}
function stop() { if (!F) return; clearInterval(F.tm); F.game.destroy(); F.box.remove(); F = null; document.documentElement.style.overflow = ''; }

const WHY = { day: 'Свои победы за сегодня ты уже внёс, эта в общий счёт не пошла.', young: 'Аккаунту Twitch меньше недели: в общий счёт победы пока не идут.', open: '' };
async function result(box, n, tk, log, o) {
  const L = T.LEVELS[n - 1], e = el('div', 'end'), run = el('div', 'run'), home = btn('На карту', 'btn', () => { stop(); cur = nextN(); all(); show(cur); }); e.setAttribute('role', 'status');
  const mount = first => { run.replaceChildren(first, home); e.append(run); box.firstChild.append(e); first.focus({ preventScroll: true }); };
  if (!o.win) { e.append(el('h2', '', `${I18N.t(L.name)}: 1, ${I18N.t('ты')}: 0`), el('p', '', L.tip)); return mount(btn('Реванш', 'go', () => fight(n))); }
  const s = T.starsFor(o.hp), row = el('div', 'strs'); for (let i = 1; i <= 3; i++) { const m = medal('star', 4, i <= s ? 'on' : 'off'); m.style.animationDelay = i * 160 + 'ms'; row.append(m); }
  e.append(row, el('h2', '', 'Победа'), ...(s < 3 ? [el('p', '', s === 2 ? 'Ошибайся реже, и будет третья звезда.' : 'Еле справился. Меньше ошибок, больше звёзд.')] : [])); const info = el('p', 'k', ''); e.append(info);
  const fresh = !stars()[n], next = n < 20 ? btn('Дальше', 'go', () => { cur = n + 1; fight(cur); }) : btn('К воротам', 'go', () => { stop(); all(); scrl.scrollTo({ left: 1e5, behavior: calm ? 'auto' : 'smooth' }); });
  if (D.me && tk.sig) {
    mount(next);
    try { const w = await J('/api/trek/win', { n, seed: tk.seed, at: tk.at, sig: tk.sig, log }); take(w); const say = []; if (w.first) say.push('Ты первый. Это записано в хронику навсегда.'); if (w.key) say.push('Босс выронил ключ. Он в твоём инвентаре.'); if (w.opened) say.push('Твоя победа открыла ворота!'); else if (w.counted) say.push(`Победа пошла к воротам: ${w.gate.total} из ${w.gate.goal}`); else if (WHY[w.why]) say.push(WHY[w.why]); info.replaceChildren(...say.flatMap((t, i) => [i ? el('br') : '', el('span', '', t)])); if (w.opened) grand(); }
    catch (x) { info.textContent = x.message === 'Failed to fetch' ? 'Нет связи. Победа не сохранилась, попробуй ещё раз.' : x.message; }
    return;
  }
  mine.stars[n] = Math.max(mine.stars[n] || 0, s); if (tk.sig && mine.runs.length < 40 && (fresh || !mine.runs.some(r => r.n === n))) mine.runs.push({ n, seed: tk.seed, at: tk.at, sig: tk.sig, log }); keep();
  if (D.acc && L.boss) info.textContent = 'Войди, и босс отдаст тебе ключ, а победы пойдут к воротам.'; else if (D.acc) info.textContent = 'Победа сохранена в этом браузере.';
  mount(next); if (D.acc && L.boss) e.append(twitchLink('/map'));
}
function take(j) { D = { ...D, ...(j.gate ? { gate: j.gate, chron: j.chron, camp: j.camp } : {}), me: { ...D.me, ...j.me } }; if (j.me?.lake) D.me.lake = { at: Date.now() + j.me.lake.left }; }
function grand() { toast('Ворота открыты!'); navigator.vibrate?.([60, 80, 200]); all(); }
// бои гостя переезжают в профиль после входа
async function move() {
  if (!D.me || !mine.runs.length) return; const list = mine.runs.sort((a, b) => a.n - b.n); let ok = 0;
  for (const r of list) { try { take(await J('/api/trek/win', r)); ok++; } catch (e) { if (!e.st || e.st >= 500 || e.st === 429) { mine.runs = list.slice(list.indexOf(r)); return keep(); } } }
  mine = { stars: {}, runs: [] }; keep(); if (ok) { toast(`Твои победы перенесены: ${ok}`); cur = nextN(); all(); show(cur); }
}

// ---------- озеро, пещера, костёр ----------
let last = null;
function pop(...kids) { document.querySelector('.dlg')?.remove(); const p = el('div', 'dlg'), b = el('div'); last ||= document.activeElement; const shut = () => { p.remove(); removeEventListener('keydown', esc); last?.focus?.({ preventScroll: true }); last = null; }, esc = e => { if (e.key === 'Escape') shut(); }; b.append(...kids, btn('Закрыть', 'btn', shut)); b.setAttribute('role', 'dialog'); b.setAttribute('aria-modal', 'true'); p.append(b); p.onclick = e => { if (e.target === p) shut(); }; addEventListener('keydown', esc); document.body.append(p); b.querySelector('button')?.focus({ preventScroll: true }); return b; }
const FISH = { plotva: ['Плотва', 1, 'fish', 'Мелочь, а приятно.'], okun: ['Окунь', 1, 'perch', 'Колючий и всем недоволен.'], boot: ['Старый ботинок', 1, 'boot', 'Левый. Правый кто-то уже выловил.'], pike: ['Щука', 2, 'pike', 'Смотрит так, будто желание загадывать ей.'], lamp: ['Рыба-фонарь', 2, 'lamp', 'Светится, когда рядом эфир.'], cast: ['Рыба-стример', 3, 'caster', 'Говорит без остановки, но под водой не слышно.'], gold: ['Золотая рыбка', 4, 'fish', 'Желаний не исполняет. Зато такая почти ни у кого не живёт.'], watcher: ['Та, что смотрит', 4, 'watcher', 'Она не клюнула. Она сама решила выйти.'] };
const login = () => (D.acc ? [twitchLink('/map')] : []);
const open = {
  swap() { location.href = '/swap'; },
  lake() {
    if (!D.me) return pop(medal('fish', 2), el('h2', '', 'Озеро'), el('p', '', 'Закинь удочку и занимайся своими делами. Через час вернёшься и посмотришь, кто клюнул. Для этого нужен профиль, иначе улов некуда складывать.'), ...login());
    const l = D.me.lake, act = async b => { b.disabled = true; try { const r = await J('/api/trek/fish', {}); D.me.lake = null; take(r); draw(); if (r.got) { const [t, tier, ic, h] = FISH[r.got]; pop(medal(ic, tier), el('span', 'ti', SQ.TIER[tier]), el('h2', '', t), el('p', '', h), el('p', '', r.n > 1 ? `Уже ${r.n}-й раз` : 'Такого у тебя ещё не было'), btn('Закинуть снова', 'go', e => act(e.currentTarget))); } else pop(medal('fish', 1), el('h2', '', 'Удочка закинута'), el('p', '', 'Клюнет через час. Можно закрыть страницу, рыба подождёт.')); } catch (e) { toast(e.message); b.disabled = false; } };
    if (!l) return pop(medal('fish', 1), el('h2', '', 'Озеро'), el('p', '', 'Закинь удочку и занимайся своими делами. Через час посмотришь, кто клюнул.'), btn('Закинуть удочку', 'go', e => act(e.currentTarget)));
    const m = Math.ceil((l.at - Date.now()) / 60000); if (m > 0) return pop(medal('fish', 1), el('h2', '', 'Ещё не клюёт'), el('p', '', `Осталось минут: ${m}`));
    pop(medal('fish', 2), el('h2', '', 'Клюёт!'), btn('Тянуть', 'go', e => act(e.currentTarget)));
  },
  async cave() {
    if (!D.me) return pop(medal('eye', 3), el('h2', '', 'Пещера'), el('p', '', 'Внутри кто-то есть. Он отвечает только тем, кого знает по имени.'), ...login());
    try { const r = await J('/api/trek/cave', {}); take(r); pop(medal(r.gift ? 'stone' : 'eye', 3), el('h2', '', 'Пещера'), el('p', '', r.text), ...(r.gift ? [el('p', 'ti', 'Камешек теперь у тебя в инвентаре')] : [])); } catch (e) { toast(e.message); }
  },
  fire() {
    const ppl = el('div', 'ppl'); for (const p of D.camp) { const s = el('span'), n = el('span', '', p.name); n.translate = false; s.append(PX.guy(p.name, { size: 3 }), n, el('small', '', `дошёл до ${p.level}`)); ppl.append(s); }
    pop(medal('flame', 4), el('h2', '', 'Костёр'), el('p', '', D.camp.length ? 'Здесь греются те, кто недавно дрался на карте.' : 'Огонь горит, но пока никого. Победи кого-нибудь, и сядешь первым.'), ppl);
  },
  gate() { $('gate').scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); if (D.gate.opened) pop(medal('gate', 4), el('h2', '', 'Ворота открыты'), el('p', '', 'За воротами туман. Он ещё не разошёлся, но в нём что-то блестит.')); },
};

// ---------- запуск ----------
size(); addEventListener('resize', () => { size(); if (cur) show(cur, true); });
Promise.all([import('/trek.js'), J('/api/trek')]).then(([m, d]) => {
  T = m; D = d; if (D.me?.lake) D.me.lake = { at: Date.now() + D.me.lake.left }; if (D.me) try { localStorage.setItem('sq-me', D.me.name); } catch {}
  cur = nextN(); build(); all(); show(cur, true); void move();
}).catch(e => { $('foe').textContent = 'Карта не открылась. Обнови страницу.'; $('gate').hidden = true; console.error(e); });
const send = connect(() => ({ t: 'map' }), m => {
  if (m.t !== 'trek' || !D) return; const was = D.gate.opened; D.gate = { ...D.gate, ...m.gate };
  if (m.who && m.who !== D.me?.name) ticker = I18N.t('{} победил: {}').replace('{}', m.who).replace('{}', I18N.t(T.LEVELS[m.n - 1].name)); gate(); draw(); if (m.open && !was) J('/api/trek').then(d => { const l = D.me?.lake; D = d; if (D.me) D.me.lake = l; grand(); }).catch(() => {});
});
addEventListener('i18n', () => D && all()); setInterval(() => { if (D?.me?.lake && T) draw(); }, 20000);
}
