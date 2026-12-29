// Главная: живой бой, в который можно вступить, свой человечек на трибуне, картинки игр и быстрый турнир.
{
const { $, el, connect, twitchLink, avatar } = SQ;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- арена ----------
const tribune = PX.crowd($('crowd'), { rows: 4, scale: innerWidth < 900 ? 2 : 3, seed: 'arena' });
const LEFT = [16, 8, 4, 2], NAMES = ['oduvan', 'mira_live', 'KotVKedah', 'pixel_ded', 'Стример'], SKILL = [0.02, 0.12, 0.24, 0.36, 0.5];
const W = () => window.WORLD || {};
let E = null, game = null, st = null, tm = 0, step = -1, lost = false, sentAt = 0, sig = '';
const cap = t => { $('cap').textContent = t; };
function lad() {
  $('lad').replaceChildren(...[...LEFT, 'стример'].map((n, i) => { const li = el('li', step < 0 ? '' : i < step ? 'ok' : i === step ? (lost ? 'bad' : 'on') : '', String(n)); return li; }));
}
function M(id) { const v = E.view(st, id, Date.now()); return { t: 'm', id: 'demo', game: 'fight', v, round: '', final: false, opp: [''], names: st.names }; }
function loop() {
  const now = Date.now(); if (E.tick(st, now)) paint();
  if (now - sentAt > 62) { sentAt = now; const s = E.rt(st, now); if (s.e.some(e => e[0] === 'h' || e[0] === 'x')) tribune.cheer(s.e.some(e => e[3]) ? 900 : 250); if (s.e.some(e => e[0] === 'k')) tribune.cheer(2200); game.rt(s); }
  if (st.over && !st.end) { st.end = true; clearInterval(tm); setTimeout(done, step < 0 ? 2600 : 1500); }
}
const paint = () => { const m = M(step < 0 ? null : 'me'), x = m.v.over + '' + m.v.round + m.v.canLook + m.v.looks; if (x !== sig || step >= 0) { sig = x; game.update(m); } };
function bout() {
  clearInterval(tm); game?.destroy(); $('ring').replaceChildren(); $('scr').querySelector('.res')?.remove(); sig = '';
  const demo = step < 0, foe = demo ? NAMES[1 + Math.floor(Math.random() * 3)] : step === 4 ? W().boss?.name || NAMES[4] : NAMES[step];
  const ctx = { nick: id => st?.names[id] || foe, online: () => true, skill: id => (id === 'me' && !demo ? null : demo ? 0.35 : step === 4 ? [0.3, 0.5, 0.75][W().boss?.power ?? 1] : SKILL[step]) };
  st = E.create(['me', 'foe'], ctx, Date.now()); st.names = { me: demo ? 'rina' : $('nick').value.trim() || 'Гость', foe }; st.t0 = Date.now() + (demo ? 700 : step ? 2000 : 3500);
  const root = el('div'); $('ring').append(root); $('scr').classList.toggle('play', !demo); document.body.classList.toggle('fighting', !demo);
  game = SQ.games.fight(root, a => E.act(st, 'me', a), { spec: demo }); if (demo) root.className = 'fg';
  tribune.alive(demo ? 1 : [1, .5, .25, .12, .06][step]); lad(); paint(); tm = setInterval(loop, 33);
  cap(demo ? 'Идёт бой. Нажми на экран и вступай' : step === 4 ? 'Остался только стример' : `Осталось игроков: ${LEFT[step]}`);
}
function done() {
  if (step < 0) return bout();
  const win = st.winner === 'me', r = el('div', 'res'), run = el('div', 'run'), b = el('button', 'go'); b.type = 'button';
  if (win && step < 4) { tribune.cheer(1500); step++; return setTimeout(bout, 300); }
  lost = !win; lad(); r.setAttribute('role', 'status');
  if (win) {
    tribune.alive(1); tribune.cheer(6000);
    r.append(SQ.medal('skull', 3), el('h2', '', 'Ты обыграл стримера!'), el('p', '', 'Это была тренировка. На настоящем стриме за такой бой дают трофей с номером, и его видно у твоего ника везде.'));
    run.append(twitchLink('/me', 'Войти и начать копить')); b.textContent = 'Ещё раз';
  } else { r.append(el('h2', '', step === 4 ? 'Стример устоял' : 'Ты выбыл'), el('p', '', step === 4 ? 'Ты дошёл до финала. До трофея оставался один бой.' : `Пройдено соперников: ${step}. В турнире пришлось бы ждать следующего, а тут можно сразу.`)); b.textContent = 'Реванш'; }
  b.onclick = start; run.prepend(b); r.append(run); $('scr').append(r); b.focus({ preventScroll: true });
}
function start() { if (!E) return; step = 0; lost = false; bout(); $('scr').scrollIntoView({ block: innerWidth < 900 ? 'start' : 'nearest', behavior: calm ? 'auto' : 'smooth' }); }
import('/fight-demo.js').then(m => { E = m.default; m.F.WINS = 1; bout(); if (calm) clearInterval(tm); }).catch(() => { $('scr').hidden = true; $('try').hidden = true; });
$('try').onclick = start;
$('ring').addEventListener('click', () => { if (step < 0) start(); });
lad();

// ---------- мир с пульта: табло, погода, незнакомец, закрытые игры ----------
const fall = $('fall'), fx = fall.getContext('2d'); let drops = [], kind = 'none', fw = 0, fh = 0, fseen = true;
const COL = { snow: ['#ffffff', '#cfd8ff'], rain: ['#8fb7ff', '#5f86c9'], embers: ['#ffb800', '#ff7a1a', '#ff4655'], confetti: ['#ffd83d', '#ff4fa0', '#38c5b4', '#7a5cff', '#7cdb2f'] };
function sow() {
  const r = fall.getBoundingClientRect(); fw = fall.width = Math.ceil(r.width / 3) || 1; fh = fall.height = Math.ceil(r.height / 3) || 1;
  const n = Math.min(260, Math.round(fw * fh / (kind === 'rain' ? 420 : 620))); drops = Array.from({ length: n }, (_, i) => ({ x: Math.random() * fw, y: Math.random() * fh, v: .5 + Math.random(), c: COL[kind][i % COL[kind].length], p: Math.random() * 6 }));
}
function rainfall() {
  fx.clearRect(0, 0, fw, fh); const t = performance.now() / 700;
  for (const d of drops) {
    if (kind === 'rain') { d.y += 7 * d.v + 3; d.x -= 1; } else if (kind === 'embers') { d.y -= .8 * d.v; d.x += Math.sin(t + d.p) * .5; } else { d.y += (kind === 'snow' ? .7 : 1.1) * d.v; d.x += Math.sin(t + d.p) * .6; }
    if (d.y > fh) { d.y = -4; d.x = Math.random() * (fw + 20); } if (d.y < -5) { d.y = fh; d.x = Math.random() * fw; } if (d.x < -2) d.x += fw + 2;
    fx.fillStyle = d.c; fx.globalAlpha = kind === 'embers' ? .4 + .6 * Math.abs(Math.sin(t * 2 + d.p)) : 1;
    if (kind === 'rain') fx.fillRect(d.x | 0, d.y | 0, 1, 4); else if (kind === 'confetti') fx.fillRect(d.x | 0, d.y | 0, 2, Math.sin(t * 3 + d.p) > 0 ? 2 : 1); else { const s = d.v > 1.1 ? 2 : 1; fx.fillRect(d.x | 0, d.y | 0, s, s); }
  }
  fx.globalAlpha = 1;
}
setInterval(() => { if (kind !== 'none' && !document.hidden && fseen && !calm) rainfall(); }, 60);
new IntersectionObserver(e => { fseen = e[0].isIntersecting; }).observe($('crowd'));
new ResizeObserver(() => { if (kind !== 'none') { sow(); rainfall(); } }).observe(document.querySelector('.arena'));

let strg = null;
function stranger(on) {
  if (!on) { if (strg) { const s = strg; strg = null; s.classList.add('gone'); setTimeout(() => s.remove(), 1000); } return; }
  if (strg) return;
  const b = strg = el('button', 'strg'), c = el('canvas'), x = c.getContext('2d'); c.width = 16; c.height = 21; b.type = 'button'; b.setAttribute('aria-label', 'Кто это?');
  for (const [k, a, y, w, h] of [['#08060e', 5, 0, 6, 1], ['#08060e', 3, 1, 10, 3], ['#08060e', 2, 4, 12, 13], ['#08060e', 1, 9, 14, 12], ['#1d1630', 3, 2, 1, 6], ['#1d1630', 2, 9, 1, 11], ['#000', 4, 4, 8, 6], ['#ffd83d', 5, 6, 2, 1], ['#ffd83d', 9, 6, 2, 1], ['#1d1630', 7, 11, 1, 9]]) { x.fillStyle = k; x.fillRect(a, y, w, h); }
  b.append(c); b.style.left = 6 + Math.random() * 76 + '%'; b.style.bottom = 34 + Math.random() * 40 + 'px';
  b.onclick = async () => {
    const box = el('div', 'strgb'), say = (...n) => box.replaceChildren(...n); box.setAttribute('role', 'status'); document.querySelector('.strgb')?.remove(); b.after(box); stranger(false); tribune.cheer(1500);
    const bye = () => setTimeout(() => box.remove(), 9000); say(SQ.medal('eye', 3), el('b', '', 'Он тебя заметил'));
    if (location.search === '?preview') return bye();
    try {
      const r = await fetch('/api/found', { method: 'POST', credentials: 'same-origin' }), j = await r.json();
      if (r.ok) say(SQ.medal('eye', 3), el('b', '', 'Ты заметил незнакомца'), el('span', '', `Трофей №${j.trophy.no} из ${j.trophy.supply} уже у тебя в профиле`));
      else if (r.status === 401) { say(SQ.medal('eye', 3), el('b', '', 'Он тебя заметил'), el('span', '', 'Войди, вернись и найди его снова: у него для тебя трофей с номером.'), twitchLink('/')); return; }
      else say(el('b', '', j.error));
    } catch { say(el('b', '', 'Он уже ушёл')); }
    bye();
  };
  document.querySelector('.arena').append(b);
}
let strT = 0;
function applyWorld(now) {
  const w = W(), bd = w.board || {}, text = bd[I18N.lang] || bd.ru || bd.en || bd.es || '', box = $('board');
  if (box.dataset.x !== text) { box.dataset.x = text; box.hidden = !text; const p = el('p', '', text); box.replaceChildren(p); box.classList.remove('run'); if (text && p.scrollWidth > box.clientWidth) { box.classList.add('run'); box.style.setProperty('--t', 8 + text.length / 5 + 's'); } }
  if ((w.fall || 'none') !== kind) { kind = COL[w.fall] ? w.fall : 'none'; fall.hidden = kind === 'none'; if (kind !== 'none') { sow(); rainfall(); } }
  for (const t of document.querySelectorAll('.tile')) t.hidden = !!w.off?.includes(t.dataset.g);
  let on = null; for (const i of document.querySelectorAll('#f [name=game]')) { const bad = !!w.off?.includes(i.value); i.disabled = bad; i.parentElement.hidden = bad; if (bad) i.checked = false; else on ||= i; } if (!document.querySelector('#f [name=game]:checked') && on) on.checked = true;
  clearTimeout(strT); if (w.stranger) strT = setTimeout(() => stranger(true), now || calm ? 400 : 5000 + Math.random() * 15000); else stranger(false);
  if (now) tribune.cheer(3000);
}
applyWorld(false); addEventListener('world', e => applyWorld(e.detail.now)); addEventListener('i18n', () => applyWorld(false));

// ---------- карта: полоса и общий счёт ворот ----------
{ let g = null, camp = []; const m = SQMAP.run($('mapc'), () => ({ open: !!g?.opened, camp }));
  fetch('/api/trek', { cache: 'no-store' }).then(r => r.json()).then(j => { g = j.gate; camp = j.camp; m.redraw(); $('gt').textContent = g.opened ? 'Ворота уже открыты' : `Побед набрано: ${g.total} из ${g.goal}`; }).catch(() => {}); }

// ---------- свой человечек ----------
const nick = $('nick'); try { nick.value = localStorage.getItem('sq-me') || ''; } catch {}
function me() {
  const n = nick.value.trim(); try { localStorage.setItem('sq-me', n); } catch {}
  $('plate').replaceChildren(n || I18N.t('Кто ты?'), n ? SQ.badge({ i: 'star', t: 1, n: 'Первопроходец' }) : ''); $('man').replaceChildren(PX.guy(n || '?', { size: 10, cls: n ? '' : 'out' })); tribune.seat(n ? [n] : []);
}
nick.oninput = me; me();
$('man').onclick = () => { const g = $('man').firstChild; g.classList.toggle('hey'); };
fetch('/api/me', { credentials: 'same-origin' }).then(r => r.json()).then(j => {
  if (j.user && !nick.value) { nick.value = j.user.name; me(); }
  if (!j.acc) return;
  const box = $('studio'); box.hidden = false;
  if (j.user) {
    const who = el('div', 'who'); who.append(avatar(j.user.avatar, j.user.name), el('span', '', j.user.name));
    const a = el('a', 'btn main', 'Открыть студию канала'); a.href = '/studio';
    box.append(who, a, el('p', '', 'Оформление, постоянная ссылка и запуск турнира на твоём канале.'));
  } else box.append(el('h2', '', 'Свой канал'), el('p', '', 'Войди через Twitch: баннер, фон, логотипы партнёров и постоянная ссылка для зрителей.'), twitchLink('/studio', 'Войти как стример'));
  $('qs').textContent = 'Или без входа и оформления: разовая ссылка на один стрим.'; $('go').className = 'btn';
}).catch(() => {});
for (const li of document.querySelectorAll('#shelf li')) li.prepend(li.dataset.f ? SQ.emblem(li.dataset.i, li.dataset.f) : SQ.medal(li.dataset.i, +li.dataset.t));
for (const li of document.querySelectorAll('#time li')) { const p = el('div', 'ppl'), n = +li.dataset.n; li.style.setProperty('--w', 25 + n * 4.6); for (let i = 0; i < n; i++) p.append(PX.guy('t' + n + i, { size: 2.5 })); li.prepend(p); }

// ---------- картинки игр: по одной сцене 128×72 ----------
const ru = I18N.lang === 'ru';
const S = {
  sea(c, R) { ['#12204a', '#173a63', '#1d4a7d', '#245c98'].forEach((k, i) => R(k, 0, i * 18, 128, 18)); for (let i = 0; i < 60; i++) R('#3f7fb8', i * 37 % 128, 20 + i * 23 % 52, 5, 1); R('#0c1630', 14, 45, 66, 4); R('#c9d3e0', 12, 36, 70, 9); R('#8b95a7', 12, 42, 70, 3); R('#5a6374', 18, 45, 58, 2); R('#e9eef6', 34, 26, 22, 10); R('#3ea6ff', 37, 29, 4, 3); R('#3ea6ff', 44, 29, 4, 3); R('#5a6374', 42, 16, 3, 10); R('#5a6374', 58, 31, 16, 2); R('#5a6374', 60, 31, 6, 5);
    for (const [k, x, y, w, h] of [['#c23a25', 92, 24, 22, 22], ['#ff7a1a', 95, 20, 16, 28], ['#ffd83d', 98, 25, 10, 17], ['#fff', 101, 29, 4, 8], ['#5a6374', 90, 14, 5, 5], ['#5a6374', 112, 16, 4, 4], ['#bfe3ff', 88, 47, 30, 2]]) R(k, x, y, w, h); R('#ff4655', 102, 6, 2, 10); R('#ff4655', 102, 54, 2, 10); R('#ff4655', 78, 33, 10, 2); R('#ff4655', 118, 33, 10, 2); },
  durak(c, R) { R('#123123', 0, 0, 128, 72); for (let y = 0; y < 72; y += 4) for (let x = y % 8 ? 2 : 0; x < 128; x += 8) R('#174030', x, y, 1, 1); const card = (x, y, col, n, back) => { R('#0a1a12', x + 2, y + 2, 26, 38); R('#f6f3ea', x, y, 26, 38); if (back) { for (let i = 0; i < 34; i += 4) for (let j = 0; j < 22; j += 4) R('#d23a22', x + 2 + j + (i % 8 ? 2 : 0), y + 2 + i, 2, 2); return; } c.fillStyle = col; c.font = '700 13px Handjet'; c.fillText(n, x + 3, y + 12); }; const heart = (x, y, k, s) => { R(k, x, y, 3 * s, 2 * s); R(k, x + 4 * s, y, 3 * s, 2 * s); R(k, x, y + s, 7 * s, 2 * s); R(k, x + s, y + 3 * s, 5 * s, s); R(k, x + 2 * s, y + 4 * s, 3 * s, s); R(k, x + 3 * s, y + 5 * s, s, s); }, spade = (x, y, k, s) => { R(k, x + 3 * s, y, s, s); R(k, x + 2 * s, y + s, 3 * s, s); R(k, x + s, y + 2 * s, 5 * s, s); R(k, x, y + 3 * s, 7 * s, 2 * s); R(k, x + 3 * s, y + 5 * s, s, 2 * s); };
    card(8, 17, '', '', true); card(44, 12, '#d42a1e', ru ? 'Т' : 'A', false); heart(50, 27, '#d42a1e', 2); card(60, 22, '#1b1f28', ru ? 'К' : 'K', false); spade(66, 37, '#1b1f28', 2); card(94, 17, '#d42a1e', '6', false); heart(100, 32, '#d42a1e', 2); },
  chess(c, R) { for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) R((x + y) % 2 ? '#7b67a8' : '#e6e1f2', x * 16, y * 16 - 4, 16, 16); R('#ffd83d', 64, 28, 16, 16); const P = { p: ['..aa..', '.acda.', '.acda.', '..aa..', '.acda.', 'accdda', 'aaaaaa'], k: ['...aa...', '..acda..', '...aa...', '.aaccaa.', 'acccddda', 'acccddda', '.accdda.', '.accdda.', 'aaaaaaaa'], n: ['..aaa...', '.accda..', 'accddda.', 'accaadda', '.aa.adda', '..accdda', '.accddda', '.accddda', 'aaaaaaaa'] }, dr = (p, x, y, a, k, d) => P[p].forEach((r, j) => [...r].forEach((q, i) => q !== '.' && R({ a, c: k, d }[q], x + i * 1.5, y + j * 1.5, 1.5, 1.5))); const w = ['#1b1b1b', '#fff', '#d6d0e6'], b = ['#0a0a10', '#3a4154', '#232b38']; dr('n', 66, 29, ...w); dr('k', 50, 13, ...b); dr('p', 19, 30, ...b); dr('p', 36, 14, ...b); dr('p', 100, 46, ...w); dr('k', 82, 46, ...w); dr('p', 52, 47, ...w); dr('n', 98, 13, ...b); },
  tanks(c, R) { R('#1c1c24', 0, 0, 128, 72); for (let x = 0; x < 128; x += 16) R('#24242e', x, 0, 1, 72); for (let y = 0; y < 72; y += 16) R('#24242e', 0, y, 128, 1); for (const [x, y, w, h] of [[56, 0, 12, 26], [84, 46, 28, 12], [16, 50, 12, 22]]) { R('#4a4658', x, y, w, h); R('#6b6680', x, y, w, 2); } const t = (x, y, a, b, dx, dy) => { R('#0e0e14', x - 2, y - 2, 4, 20); R('#0e0e14', x + 14, y - 2, 4, 20); R(a, x, y, 16, 16); R(b, x + 4, y + 4, 8, 8); if (dx) R('#e9e9f0', dx > 0 ? x + 11 : x - 9, y + 7, 14, 3); if (dy) R('#e9e9f0', x + 7, dy > 0 ? y + 11 : y - 9, 3, 14); }; t(20, 20, '#2f8cff', '#9ccaff', 1, 0); t(98, 14, '#ff4d3d', '#ffb0a6', -1, 0); t(62, 48, '#5fbf4a', '#c3ecb6', 0, -1); for (const [x, y] of [[50, 28], [58, 28], [80, 21]]) { R('#ffd83d', x, y, 4, 3); R('#ff7a1a', x - 5, y + 1, 4, 1); } R('#ff7a1a', 114, 10, 8, 8); R('#ffd83d', 116, 12, 4, 4); },
  fight(c, R) { ['#1a1440', '#2a1b57', '#45246b', '#6b2f74'].forEach((k, i) => R(k, 0, i * 14, 128, 14)); for (let i = 0; i < 12; i++) c.drawImage(PX.sheet('g' + i).c, i % 3 ? 0 : 32, 0, 16, 24, i * 11 - 2, 33 - i % 2 * 2, 16, 24); R('rgba(18,16,42,.55)', 0, 30, 128, 27); R('#3b3350', 0, 56, 128, 16); R('#5a4d78', 0, 56, 128, 1); R('#ff4655', 0, 46, 128, 1); R('#fff', 0, 50, 128, 1); const k = (s, x, f) => { c.save(); c.translate(x, 20); if (f) { c.scale(-1, 1); c.translate(-32, 0); } c.drawImage(PX.sheet(s).c, 0, 0, 16, 24, 0, 0, 32, 48); c.restore(); }; k('GGcast', 26); k('fox', 70, true); R('#ffd83d', 58, 30, 10, 10); R('#fff', 61, 33, 4, 4); for (const [x, y] of [[54, 26], [69, 25], [53, 42], [70, 43], [62, 22], [62, 46]]) R('#ffd83d', x, y, 3, 3); },
};
const scenes = () => { for (const t of document.querySelectorAll('.tile')) { let cv = t.querySelector('canvas'); if (!cv) { cv = el('canvas'); cv.width = 128; cv.height = 72; cv.setAttribute('aria-hidden', 'true'); t.prepend(cv); } const c = cv.getContext('2d'); c.imageSmoothingEnabled = false; S[t.dataset.g](c, (k, x, y, w, h) => { c.fillStyle = k; c.fillRect(x, y, w, h); }); } };
scenes();
// стол стримера, пока его нет: кресло пустое, чай остывает, на мониторе идёт турнир
{
  const c = $('desk').getContext('2d'), R = (k, x, y, w, h) => { c.fillStyle = k; c.fillRect(x, y, w, h); }; let on = false;
  const draw = now => {
    const f = Math.floor(now / 260);
    R('#1a1440', 0, 0, 160, 70); R('#211a4d', 0, 0, 160, 18); R('#120e2a', 0, 58, 160, 12);
    R('#0b0a16', 8, 8, 30, 22); R('#2a1b57', 10, 10, 26, 18); R('#ffd83d', 28, 13, 4, 4); for (const [x, h] of [[11, 7], [17, 10], [24, 5], [30, 8]]) R('#45246b', x, 28 - h, 5, h);
    R('#7a4dff', 126, 10, 22, 2); R('#ff4fa0', 126, 14, 16, 2); R('#38c5b4', 126, 18, 19, 2);
    // кресло
    R('#6a2fd0', 104, 18, 22, 30); R('#4b1f99', 120, 18, 6, 30); R('#efeff1', 108, 23, 11, 5); R('#4b1f99', 102, 46, 28, 6); R('#2f3550', 114, 52, 4, 8); R('#2f3550', 104, 60, 24, 2); R('#15131d', 104, 62, 4, 3); R('#15131d', 124, 62, 4, 3);
    // стол и монитор
    R('#5b3421', 26, 50, 72, 5); R('#3f2315', 30, 55, 5, 14); R('#3f2315', 88, 55, 5, 14); R('#15131d', 38, 14, 46, 31); R('#2a1b57', 40, 16, 42, 26); R('#6b2f74', 40, 31, 42, 6); R('#3b3350', 40, 37, 42, 5); R('#15131d', 57, 45, 8, 5);
    const h = f % 6 === 5, j = f % 2; c.drawImage(PX.sheet('GGcast').c, h ? 32 : j * 16, 0, 16, 24, 44 + (h ? 3 : 0), 17, 16, 24); c.drawImage(PX.sheet('fox').c, j * 16, 0, 16, 24, 62, 17, 16, 24); if (h) { R('#ffd83d', 59, 25, 5, 5); R('#fff', 60, 26, 3, 3); }
    R('#7cdb2f', 42, 18, 16 - f % 6, 2); R('#7cdb2f', 64, 18, 16, 2);
    // чай
    R('#e9e9f0', 88, 43, 7, 7); R('#e9e9f0', 95, 45, 2, 3); for (let i = 0; i < 3; i++) R('rgba(255,255,255,.4)', 89 + (f + i) % 2 * 2 + i, 39 - i * 4 - f % 2, 1, 2);
    R('#15131d', 40, 48, 16, 2); R('#e9e9f0', 28, 44, 6, 6); R('#ff4655', 29, 45, 4, 1);
  };
  let last = 0; const go = now => { if (!on) return; if (now - last > 130) { last = now; draw(now); } requestAnimationFrame(go); };
  draw(0); if (!calm) new IntersectionObserver(e => { const v = e[0].isIntersecting; if (v && !on) { on = true; requestAnimationFrame(go); } else on = v; }).observe($('desk'));
}
document.fonts?.load('700 13px Handjet', String.fromCharCode(1058, 1050) + '6').then(scenes).catch(() => {});

// ---------- быстрый турнир ----------
try {
  const h = JSON.parse(localStorage.getItem('sq-host'));
  if (h && Date.now() - h.at < 12 * 3600e3) { $('lastlink').href = `/h/${h.code}#${h.key}`; $('last').hidden = false; }
} catch {}
const send = connect(() => null, m => {
  if (m.t === 'created') location.href = `/h/${m.room}#${m.key}`;
  if (m.t === 'err') { $('err').textContent = m.e; $('go').disabled = false; }
  if (m.t === '_close') $('err').textContent = 'Нет связи с сервером, пробую ещё раз';
  if (m.t === '_open') $('err').textContent = '';
});
$('f').onsubmit = e => {
  e.preventDefault();
  const name = $('name').value.trim(); if (!name) return;
  $('go').disabled = true;
  send({ t: 'create', name, game: document.querySelector('input[name=game]:checked')?.value || 'sea' });
};
}
