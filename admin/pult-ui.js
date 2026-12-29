// Пульт: черновик мира, предпросмотр, запуск удержанием, живая лента.
{
const { $, el } = SQ, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let D = null, W = null, dev = innerWidth < 700 ? 'ph' : 'pc', busy = false;
const J = async (u, body) => { const r = await fetch(u, { credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Сервер не ответил'); return j; };
const copy = w => { const { ref, ...x } = structuredClone(w); return x; }, same = () => JSON.stringify(W) === JSON.stringify(copy(D.world));
const hm = t => new Date(t).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
const btn = (t, on, f, cls = '') => { const b = el('button', cls, t); b.type = 'button'; if (on != null) b.setAttribute('aria-pressed', String(on)); b.onclick = f; return b; };

// ---------- монитор ----------
const fr = $('fr'); let ready = false;
const show = now => { if (ready) fr.contentWindow.postMessage({ world: { ...W, stranger: W.stranger > 0 }, now }, location.origin); };
fr.onload = () => { ready = true; if (W) show(false); };
function size() {
  const w = dev === 'pc' ? 1280 : 390, h = dev === 'pc' ? 760 : 780, box = $('view').clientWidth, k = dev === 'pc' ? box / w : Math.min(1, box / w, 640 / h);
  fr.style.width = w + 'px'; fr.style.height = h + 'px'; fr.style.transform = `scale(${k}) translateX(-50%)`; $('view').style.setProperty('--h', Math.round(h * k) + 'px');
  for (const b of $('dev').children) b.setAttribute('aria-pressed', String(b.dataset.d === dev));
}
for (const b of $('dev').children) b.onclick = () => { dev = b.dataset.d; size(); };
new ResizeObserver(size).observe($('view')); size();

// ---------- ручки ----------
const set = (k, v) => { W[k] = v; draft(); show(k === 'stranger' && v > 0); };
function knobs() {
  $('sky').replaceChildren(...Object.entries(D.sky).map(([k, t]) => { const b = btn('', W.sky === k, () => set('sky', k)), i = el('i'); i.dataset.sky = k; if (k === 'night') for (const [n, c] of [[1, '#12102a'], [3, '#2a1b57'], [5, '#6b2f74'], [6, '#94406f'], [7, '#c2596a']]) i.style.setProperty('--s' + n, c); b.append(i, t); return b; }));
  $('fall').replaceChildren(...Object.entries(D.fall).map(([k, t]) => btn(t, W.fall === k, () => set('fall', k))));
  const live = D.world.stranger;
  $('stt').textContent = live && W.stranger === live ? D.wild ? `Он на трибуне. Осталось трофеев: ${D.wild} из ${live}.` : `Все ${live} трофеев нашли. Убери его и выпусти снова, будет новая серия.` : 'Фигура в капюшоне появится в толпе на главной. Кто заметит и нажмёт, получит трофей с номером. Больше таких не будет.';
  $('str').replaceChildren(...[[0, 'Его нет'], [10, '10 трофеев'], [30, '30'], [100, '100']].map(([n, t]) => btn(t, W.stranger === n, () => set('stranger', n))));
  { const g = D.gate; $('gtt').textContent = g.opened_at ? `Открыты ${new Date(g.opened_at).toLocaleDateString('ru', { day: 'numeric', month: 'long' })}. Помогали: ${g.people}. Дальше нужна вторая земля.` : `Общий счёт: ${g.total} из ${D.world.gate}, помогают: ${g.people}. Как наберётся, ворота откроются сами и навсегда. Поставишь меньше, чем уже набрано, откроются сразу.`;
    $('gate').hidden = !!g.opened_at; $('gate').replaceChildren(...[30, 100, 300, 1000, 5000].map(n => btn(`${n} побед`, W.gate === n, () => set('gate', n)))); }
  for (const i of document.querySelectorAll('[data-b]')) if (document.activeElement !== i) i.value = W.board[i.dataset.b];
  if (document.activeElement !== $('boss')) $('boss').value = W.boss.name;
  $('pow').replaceChildren(...['Лёгкий', 'Обычный', 'Злой'].map((t, i) => btn(t, W.boss.power === i, () => set('boss', { ...W.boss, power: i }))));
  $('gm').replaceChildren(...D.games.map(g => { const on = !W.off.includes(g.id), b = btn('', null, () => { const off = on ? [...W.off, g.id] : W.off.filter(x => x !== g.id); if (off.length < D.games.length) set('off', off); }, 'lv'); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(on)); b.append(el('span', '', g.name), el('small', '', on ? 'открыта' : 'закрыта'), el('i')); return b; }));
}
for (const i of document.querySelectorAll('[data-b]')) i.oninput = () => set('board', { ...W.board, [i.dataset.b]: i.value });
$('boss').oninput = () => set('boss', { ...W.boss, name: $('boss').value });

const NAME = { sky: 'небо', fall: 'погода', board: 'табло', boss: 'босс', off: 'игры', stranger: 'незнакомец', gate: 'ворота' };
function draft() {
  const act = document.activeElement, key = act?.closest?.('#sky,#fall,#str,#pow,#gm,#gate'), at = key ? [...key.querySelectorAll('button')].indexOf(act) : -1;
  knobs(); if (key && at >= 0) key.querySelectorAll('button')[at]?.focus({ preventScroll: true });
  const live = copy(D.world), ch = Object.keys(NAME).filter(k => JSON.stringify(W[k]) !== JSON.stringify(live[k]));
  $('mon').classList.toggle('draft', ch.length > 0); $('what').textContent = ch.length ? 'Черновик, видишь только ты' : 'Так сейчас у всех';
  $('diff').textContent = ch.length ? 'Изменено: ' + ch.map(k => NAME[k]).join(', ') : D.n ? `Запусков было: ${D.n}` : 'Первый запуск ещё впереди';
  $('undo').hidden = !ch.length; $('fire').disabled = !ch.length || busy; $('ft').textContent = busy ? 'Запускаю…' : ch.length ? 'Держи, чтобы запустить' : 'Крути ручки';
}
$('undo').onclick = () => { W = copy(D.world); draft(); show(false); };

// ---------- запуск: держать чуть больше секунды, случайно не нажмёшь ----------
let hold = 0;
const fire = $('fire'), stop = () => { clearTimeout(hold); hold = 0; fire.classList.remove('hold'); };
const press = () => { if (fire.disabled || hold) return; fire.classList.add('hold'); hold = setTimeout(() => { stop(); launch(); }, 1100); };
fire.onpointerdown = e => { fire.setPointerCapture(e.pointerId); press(); }; fire.onpointerup = fire.onpointercancel = stop; fire.oncontextmenu = e => e.preventDefault();
fire.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) press(); } }; fire.onkeyup = fire.onblur = stop;
async function launch() {
  busy = true; draft();
  try {
    const j = await J('/api/pult', { do: 'launch', world: W }); D = j; W = copy(D.world); busy = false; all(); show(true);
    const f = el('div', 'fl'); f.setAttribute('role', 'status'); f.append(el('b', '', 'В эфире'), el('span', '', j.seen ? `Сразу увидели, открытых страниц: ${j.seen}` : 'Сейчас на сайте никого, увидит первый, кто зайдёт')); $('view').append(f); navigator.vibrate?.([30, 60, 90]); setTimeout(() => f.remove(), 1700);
  } catch (e) { busy = false; draft(); $('diff').textContent = e.message; }
}

// ---------- живое ----------
function live(l) {
  const st = (n, t) => { const s = el('span', '', t); s.prepend(el('b', '', String(n))); return s; }, pl = l.rooms.reduce((a, r) => a + r.players.filter(p => !p.bot).length, 0);
  $('now').replaceChildren(st(l.home, 'на сайте'), st(l.wait, 'ждут у каналов'), st(l.rooms.length, 'турниры'), st(pl, 'игроки'), ...(l.mine ? [el('span', '', 'Твои вкладки не считаю')] : []));
  const PH = { lobby: 'собирает людей', running: 'идёт отбор', champ: 'есть победитель отбора', final: 'финал со стримером', done: 'закончен' }, box = $('rooms'), old = new Map([...box.children].map(c => [c.dataset.c, c]));
  box.replaceChildren(...l.rooms.map(r => {
    let c = old.get(r.code); if (!c) { c = el('div', 'rm'); c.dataset.c = r.code; c.append(el('b', '', r.name), el('p'), el('div', 'stand')); }
    const p = c.children[1], a = el('a', '', 'Смотреть'); a.href = r.slug ? `/c/${r.slug}` : `/p/${r.code}`; a.target = '_blank'; p.replaceChildren(`${r.game}, ${PH[r.phase] || 'идёт'}. Смотрят: ${r.watch}. `, a);
    c.children[2].hidden = !r.players.length; SQ.troupe(c.children[2], r.players, { size: 2 }); return c;
  }));
  $('feed').replaceChildren(...(l.feed.length ? l.feed.map(f => { const i = el('li'); i.append(el('time', '', hm(f.at)), el('span', ['launch', 'found', 'win', 'gate'].includes(f.k) ? 'hot' : '', (f.k === 'launch' ? 'Ты запустил: ' : '') + f.text)); return i; }) : [el('li', '')]));
  if (!l.feed.length) $('feed').replaceChildren(el('p', '', 'Пока тихо. Открой свой канал, запусти турнир, и он появится здесь.'));
}
function all() {
  draft(); live(D.live);
  const q = D.mod + D.mail; $('mod').replaceChildren('Модерация ', ...(q ? [el('b', '', String(q))] : []));
  let on = false; $('road').replaceChildren(...D.road.map(r => { const cur = !r.ok && !on; if (cur) on = true; const li = el('li', r.ok ? 'ok' : cur ? 'on' : '', r.text); if (cur && r.need > 1) li.append(el('small', '', `${r.have} из ${r.need}`)); if (cur) li.append(el('small', '', 'Ты здесь')); return li; }));
  $('log').replaceChildren(...(D.log.length ? D.log.map(l => { const i = el('li'), b = btn('В черновик', null, () => { W = { ...copy(l.state), stranger: W.stranger }; draft(); show(false); $('mon').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); }); i.append(el('time', '', new Date(l.created_at).toLocaleDateString('ru', { day: 'numeric', month: '2-digit' })), el('span', '', `${l.title}${l.seen ? `. Увидели сразу: ${l.seen}` : ''}`), b); return i; }) : [el('p', '', 'Здесь останется каждый твой запуск. Любой можно вернуть.')]));
  const ST = ['задумал', 'делаем', 'в эфире'], act = b => J('/api/pult', b).then(j => { D = j; all(); }).catch(e => { $('diff').textContent = e.message; });
  const open = D.ideas.filter(i => i.status < 2);
  $('ideas').replaceChildren(...D.ideas.map(i => { const li = el('li', ['', 'go', 'done'][i.status]); li.append(el('span', '', i.text), el('em', '', ST[i.status])); if (i.status < 2) li.append(btn(i.status ? 'Готово' : 'Берём', null, () => act({ do: 'move', id: i.id, status: i.status + 1 }))); else li.append(btn('Вернуть', null, () => act({ do: 'move', id: i.id, status: 1 }))); li.append(btn('Убрать', null, () => act({ do: 'drop', id: i.id }))); return li; }),
    ...(open.length ? [(() => { const li = el('li'), b = btn('Скопировать для Клода', null, async () => { try { await navigator.clipboard.writeText('Мои задумки с пульта StreamQuest:\n' + open.map(i => `- ${i.text}${i.status ? ' (уже делаем)' : ''}`).join('\n')); b.textContent = 'Скопировано'; } catch { b.textContent = 'Браузер не дал скопировать'; } }); li.append(b); return li; })()] : []));
  $('nw').onsubmit = e => { e.preventDefault(); const t = $('nt').value.trim(); if (!t) return; $('nt').value = ''; act({ do: 'idea', text: t }); };
}
async function boot(name) {
  $('me').replaceChildren(PX.guy(name, { size: 2 })); let seen = calm; try { seen ||= sessionStorage.getItem('pult') === '1'; sessionStorage.setItem('pult', '1'); } catch {}
  if (seen) return; const b = $('boot'), w = ms => new Promise(r => setTimeout(r, ms)); b.hidden = false; b.onclick = () => b.classList.add('bye');
  for (const i of $('lamps').children) { await w(170); i.classList.add('on'); }
  const g = PX.guy(name, { size: 7, cls: 'hey' }); b.prepend(g); $('hey').textContent = `${name}, пульт твой`; await w(1100); b.classList.add('bye'); await w(450); b.hidden = true;
}
fetch('/api/me', { credentials: 'same-origin' }).then(r => r.json()).then(j => boot(j.user?.name || 'Создатель'));
J('/api/pult').then(j => { D = j; W = copy(D.world); all(); show(false); }).catch(e => { $('diff').textContent = e.message; });
let bad = 0;
setInterval(async () => { if (document.hidden || !D) return; try { const l = await J('/api/pult/live'); if (l.wild !== D.wild) { D.wild = l.wild; knobs(); } live(l); if (bad) { bad = 0; draft(); } } catch { if (++bad === 3) $('diff').textContent = 'Сервер не отвечает, пробую снова'; } }, 2500);
setInterval(() => { if (!document.hidden && D && !busy) J('/api/pult').then(j => { const clean = same(); D = j; if (clean) W = copy(D.world); if (!document.activeElement?.closest?.('input')) all(); }).catch(() => {}); }, 60000);
}
