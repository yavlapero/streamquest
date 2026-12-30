// Правила королевства: чистая логика без картинки, чтобы потом её же считал сервер.
// Все сроки и доходы записаны в настоящих часах. SPEED ускоряет их только в пробе.
export const SPEED = 40;
export const RES = ['wood', 'stone', 'iron', 'grain'], NAME = { wood: 'дерево', stone: 'камень', iron: 'железо', grain: 'зерно', skull: 'черепа' }, GEN = { wood: 'дерева', stone: 'камня', iron: 'железа', grain: 'зерна', skull: 'черепов' };
export const BUILD = {
  keep: { name: 'Цитадель', what: 'Сердце замка. Открывает всё остальное и раздвигает стены.', cost: { wood: 90, stone: 120, iron: 30, grain: 40 }, t: 70 },
  saw: { name: 'Лесопилка', what: 'Даёт дерево, даже когда тебя нет.', res: 'wood', cost: { stone: 45, grain: 30 }, t: 25 },
  quarry: { name: 'Каменоломня', what: 'Даёт камень, даже когда тебя нет.', res: 'stone', cost: { wood: 50, grain: 30 }, t: 25 },
  mine: { name: 'Рудник', what: 'Даёт железо, даже когда тебя нет.', res: 'iron', cost: { wood: 55, stone: 35 }, t: 30 },
  farm: { name: 'Мельница', what: 'Даёт зерно. Без него не обучить войско.', res: 'grain', cost: { wood: 45, stone: 30 }, t: 25 },
  store: { name: 'Склад', what: 'Сколько влезает. Полный склад останавливает добычу.', cost: { wood: 60, stone: 60 }, t: 28 },
  barracks: { name: 'Казарма', what: 'Сколько воинов держишь и какого они ранга.', cost: { wood: 60, stone: 40, iron: 30 }, t: 35 },
  hall: { name: 'Зал знаний', what: 'Открывает новые ступени знаний.', cost: { wood: 50, stone: 60, iron: 20 }, t: 35 },
  tower: { name: 'Дозорная башня', what: 'Сколько отрядов ходит по острову и сколько они уносят.', cost: { wood: 60, stone: 50, iron: 15 }, t: 30 },
};
export const KEYS = Object.keys(BUILD), MAXL = 10;
const SK = [0, 0, 0, 0, 8, 28, 80, 190, 330, 650]; // черепа для цитадели: дальше четвёртого уровня без моря не вырасти
export const TECH = {
  eco1: { br: 0, name: 'Острые топоры', what: 'Дерево и камень: +8% добычи', cost: { wood: 80, stone: 80 } }, eco2: { br: 0, name: 'Плуг и молот', what: 'Зерно и железо: +8% добычи', cost: { wood: 100, iron: 60 } }, eco3: { br: 0, name: 'Мастера', what: 'Стройка быстрее на 6%', cost: { stone: 160, iron: 90, skull: 2 } }, eco4: { br: 0, name: 'Глубокие подвалы', what: 'Склад вмещает на 12% больше', cost: { wood: 220, stone: 220, skull: 4 } },
  war1: { br: 1, name: 'Сомкнутый строй', what: 'Копейщики сильнее на 6%', cost: { iron: 80, grain: 80 } }, war2: { br: 1, name: 'Тисовый лук', what: 'Лучники сильнее на 6%', cost: { wood: 110, grain: 80 } }, war3: { br: 1, name: 'Тяжёлый топор', what: 'Секироносцы сильнее на 6%', cost: { iron: 150, grain: 100, skull: 2 } }, war4: { br: 1, name: 'Полевые лекари', what: 'В бою гибнет на 8% меньше', cost: { grain: 260, iron: 160, skull: 4 } },
  sea1: { br: 2, name: 'Широкий трюм', what: 'Груза помещается на 15% больше', cost: { wood: 120, iron: 40 } }, sea2: { br: 2, name: 'Карты мёртвых', what: 'Черепов за победу на 8% больше', cost: { wood: 120, grain: 100, skull: 1 } }, sea3: { br: 2, name: 'Крепкие узлы', what: 'При разгроме спасаешь ещё 6% груза', cost: { wood: 200, iron: 120, skull: 3 } }, sea4: { br: 2, name: 'Боевой барабан', what: 'Окно для удара шире на 5%', cost: { iron: 240, grain: 220, skull: 5 } },
};
export const BRANCH = ['Хозяйство', 'Война', 'Море'];
export const TROOP = { spear: { name: 'Копейщики', beats: 'axe', cost: { grain: 12, wood: 8 } }, bow: { name: 'Лучники', beats: 'spear', cost: { grain: 10, wood: 14 } }, axe: { name: 'Секироносцы', beats: 'bow', cost: { grain: 14, iron: 9 } } };
export const RANK = ['Новобранцы', 'Ветераны', 'Гвардия'];
export const STYLE = {
  roof: { name: 'Цвет дома', list: [['7c2421', 'Багровый'], ['24456f', 'Синий'], ['2c5a37', 'Лесной'], ['a86a16', 'Охра'], ['5a3272', 'Лиловый'], ['1d5d60', 'Морской'], ['2b2d33', 'Вороной', { keep: 3 }], ['b9ad8f', 'Костяной', { skull: 12 }], ['c08a1e', 'Старое золото', { skull: 40 }], ['e0e4ea', 'Снежный', { keep: 7 }]] },
  stone: { name: 'Камень стен', list: [['grey', 'Серый'], ['sand', 'Песчаник'], ['black', 'Базальт', { keep: 4 }], ['red', 'Кровавый', { skull: 30 }]] },
  fire: { name: 'Огонь', list: [['0', 'Живой'], ['2', 'Синий', { skull: 10 }], ['1', 'Мёртвый', { skull: 25 }]] },
  sign: { name: 'Герб', list: [['sword', 'Меч'], ['skull', 'Череп'], ['crown', 'Корона'], ['axe', 'Секиры'], ['tree', 'Древо'], ['anchor', 'Якорь']] },
  yard: { name: 'Во дворе', list: [['none', 'Костёр'], ['sword', 'Меч в камне'], ['obelisk', 'Обелиск', { keep: 3 }], ['skull', 'Череп врага', { skull: 15 }]] },
  ui: { name: 'Рамки и кнопки', list: [['wood', 'Дуб и золото'], ['iron', 'Кованое железо'], ['bone', 'Кость и кровь', { skull: 8 }]] },
};
const pw = Math.pow, H = 3600e3;
export const fresh = now => ({ v: 1, at: now, res: { wood: 260, stone: 240, iron: 90, grain: 220, skull: 0 }, b: Object.fromEntries(KEYS.map(k => [k, 1])), plots: ['saw', 'barracks', 'farm', 'tower', 'store', 'hall', 'quarry', 'mine'], tech: {}, troops: { spear: 10, bow: 0, axe: 0 }, lead: 'spear', q: {}, march: [], style: { roof: '7c2421', stone: 'grey', fire: '0', sign: 'sword', yard: 'none', ui: 'wood' }, own: [], goal: 0, stat: { up: 0, train: 0, march: 0, tech: 0, win: 0, swap: 0, light: 0, style: 0, move: 0 }, depth: 1, fog: now, duel: 0, isle: { lv: 1, hp: 500, mine: 0, sleep: 0, stage: 0, got: 0 } });
export const LIGHT = [400, 1000, 2400, 5600, 13000], barrowHp = l => Math.round(500 * pw(1.3, l - 1));
export const tl = (s, k) => s.tech[k] || 0;
export const perHour = (s, r) => { const b = KEYS.find(k => BUILD[k].res === r); return 42 * pw(1.42, s.b[b] - 1) * (r === 'iron' ? 0.72 : 1) * (1 + 0.08 * tl(s, r === 'wood' || r === 'stone' ? 'eco1' : 'eco2')) * (1 + 0.05 * s.isle.stage); };
export const cap = s => Math.round(420 * pw(1.62, s.b.store - 1) * (1 + 0.12 * tl(s, 'eco4')));
export const army = s => 20 + 14 * (s.b.barracks - 1) + (s.b.barracks >= 7 ? 20 : 0), rank = s => (s.b.barracks >= 7 ? 2 : s.b.barracks >= 4 ? 1 : 0), men = s => s.troops.spear + s.troops.bow + s.troops.axe;
export const squads = s => (s.b.tower >= 7 ? 3 : s.b.tower >= 3 ? 2 : 1), load = s => Math.round(90 * pw(1.4, s.b.tower - 1));
export const hold = s => Math.round(160 * pw(1.45, s.b.keep - 1) * (1 + 0.15 * tl(s, 'sea1')));
export const upCost = (k, l) => { const c = {}; for (const [r, n] of Object.entries(BUILD[k].cost)) c[r] = Math.round(n * pw(1.84, l - 1) / 5) * 5; if (k === 'keep' && SK[l]) c.skull = SK[l]; return c; };
export const upTime = (s, k, l = s.b[k]) => BUILD[k].t * pw(2.62, l - 1) * 1000 * (1 - 0.06 * tl(s, 'eco3'));
export const techCost = (k, l) => { const c = {}; for (const [r, n] of Object.entries(TECH[k].cost)) c[r] = r === 'skull' ? n * (l + 1) * (l + 1) : Math.round(n * pw(2.25, l) / 5) * 5; return c; };
export const techTime = l => 60e3 * pw(3.9, l) * 1.6, techNeed = (k, l) => Math.min(10, (Number(k[3]) - 1) * 2 + l * (Number(k[3]) > 2 ? 1 : 2) + 1);
export const trainCost = (s, k, n) => Object.fromEntries(Object.entries(TROOP[k].cost).map(([r, v]) => [r, v * n * (1 + rank(s))])), trainTime = (s, n) => n * 24e3 * (1 + rank(s) * 0.8);
export const miss = (s, c) => Object.entries(c).filter(([r, n]) => (s.res[r] || 0) < n).map(([r, n]) => [r, Math.ceil(n - s.res[r])]);
const pay = (s, c) => { for (const [r, n] of Object.entries(c)) s.res[r] -= n; };
const give = (s, r, n) => { s.res[r] = r === 'skull' ? s.res[r] + n : Math.max(s.res[r], Math.min(cap(s), s.res[r] + n)); };
export const keepNeed = s => { const l = s.b.keep; return { need: 4, have: KEYS.filter(k => k !== 'keep' && s.b[k] >= l).length, l }; };
export function canUp(s, k) { const l = s.b[k]; if (l >= MAXL) return 'Выше некуда'; if (k !== 'keep' && l > s.b.keep) return `Сначала цитадель ${l} уровня`; if (k === 'keep') { const n = keepNeed(s); if (n.have < n.need) return `Нужно 4 здания ${n.l} уровня, готово ${n.have}`; } if (s.q.build) return 'Строители заняты'; const m = miss(s, upCost(k, l)); return m.length ? 'Не хватает: ' + m.map(([r, n]) => `${n} ${GEN[r]}`).join(', ') : ''; }
const job = (now, ms, o) => ({ ...o, from: now, to: now + ms / SPEED });
export function up(s, k, now) { if (canUp(s, k)) return false; pay(s, upCost(k, s.b[k])); s.q.build = job(now, upTime(s, k), { k }); return true; }
export function canTech(s, k) { const l = tl(s, k), n = Number(k[3]); if (l >= 5) return 'Изучено до конца'; if (n > 1 && tl(s, k.slice(0, 3) + (n - 1)) < 1) return `Сначала «${TECH[k.slice(0, 3) + (n - 1)].name}»`; if (s.b.hall < techNeed(k, l)) return `Нужен Зал знаний ${techNeed(k, l)} уровня`; if (s.q.tech) return 'Уже что-то изучаешь'; const m = miss(s, techCost(k, l)); return m.length ? 'Не хватает: ' + m.map(([r, q]) => `${q} ${GEN[r]}`).join(', ') : ''; }
export function learn(s, k, now) { if (canTech(s, k)) return false; pay(s, techCost(k, tl(s, k))); s.q.tech = job(now, techTime(tl(s, k)), { k }); return true; }
export function canTrain(s, k, n) { if (n < 1) return 'Казарма полна'; if (men(s) + n > army(s)) return 'Казарма полна'; if (s.q.train) return 'Уже идёт обучение'; const m = miss(s, trainCost(s, k, n)); return m.length ? 'Не хватает: ' + m.map(([r, q]) => `${q} ${GEN[r]}`).join(', ') : ''; }
export function train(s, k, n, now) { if (canTrain(s, k, n)) return false; pay(s, trainCost(s, k, n)); s.q.train = job(now, trainTime(s, n), { k, n }); return true; }
// отряд идёт walk мс, работает и возвращается. friends: сколько соседей работает рядом
export const workTime = () => 40 * 60e3;
export function send(s, spot, walk, friends, now) { if (s.march.length >= squads(s)) return 'Все отряды в пути'; if (s.march.some(m => m.spot === spot.id)) return 'Твой отряд уже там'; const w = workTime() / SPEED; s.march.push({ spot: spot.id, r: spot.r, n: spot.r ? Math.round(load(s) * (1 + 0.15 * Math.min(4, friends))) : 0, t0: now, t1: now + walk, t2: now + walk + (spot.r ? w : w * 0.35), t3: now + 2 * walk + (spot.r ? w : w * 0.35) }); return ''; }
export function help(s, slot) { const q = s.q[slot]; if (!q || q.helped) return false; q.helped = true; return true; }
export const helpTick = (q, now) => { q.to = Math.max(now, q.to - (q.to - q.from) * 0.025); };
export function tick(s, now) {
  const ev = [], dt = Math.max(0, now - s.at) * SPEED / H; for (const r of RES) if (s.res[r] < cap(s)) s.res[r] = Math.min(cap(s), s.res[r] + perHour(s, r) * dt); s.at = now;
  const { build: b, tech: t, train: q } = s.q; if (b && now >= b.to) { s.b[b.k]++; delete s.q.build; s.stat.up++; ev.push({ t: 'build', k: b.k, l: s.b[b.k] }); } if (t && now >= t.to) { s.tech[t.k] = tl(s, t.k) + 1; delete s.q.tech; s.stat.tech++; ev.push({ t: 'tech', k: t.k }); } if (q && now >= q.to) { s.troops[q.k] += q.n; delete s.q.train; s.stat.train += q.n; ev.push({ t: 'train', k: q.k, n: q.n }); }
  // общие дела: соседи бьют курган и носят камень на маяк, даже когда тебя нет
  const I = s.isle, sec = Math.min(3600, dt * H / SPEED / 1000); if (I.sleep && now >= I.sleep) { I.sleep = 0; I.lv++; I.hp = barrowHp(I.lv); I.mine = 0; } if (!I.sleep) I.hp -= sec * 0.9; if (I.stage < 5) { I.got += sec * 0.8; if (I.got >= LIGHT[I.stage]) { I.got = 0; I.stage++; ev.push({ t: 'light', n: I.stage }); } }
  for (const m of s.march) if (m.spot === 'barrow' && !m.hit && now >= m.t2) { m.hit = 1; if (!I.sleep) { const d = Math.round(power(s) * 4); I.hp -= d; I.mine += d; ev.push({ t: 'raid', d }); } }
  if (!I.sleep && I.hp <= 0) { const sk = I.mine ? 2 + I.lv + Math.round(I.mine / barrowHp(I.lv) * 8) : 0; s.res.skull += sk; I.sleep = now + 4 * H / SPEED; ev.push({ t: 'barrow', sk }); }
  s.march = s.march.filter(m => { if (now < m.t3) return true; if (m.r) give(s, m.r, m.n); s.stat.march++; ev.push({ t: 'march', m }); return false; }); return ev;
}
// ---------- море ----------
// развитие решает не больше четверти боя, остальное руки игрока
export const foePower = d => 11 * pw(1.5, d - 1), power = s => { let p = 0; for (const [k, i] of [['spear', 1], ['bow', 2], ['axe', 3]]) p += s.troops[k] * (1 + rank(s) * 0.7) * (1 + 0.06 * tl(s, 'war' + i)) * (k === s.lead ? 1.15 : 1); return p; };
export const FOE = d => ['axe', 'spear', 'bow'][d % 3];
export const HITS = 8; export const needHits = (s, d) => { let k = power(s) / foePower(d); const f = FOE(d); if (TROOP[s.lead].beats === f) k *= 1.25; if (TROOP[f].beats === s.lead) k *= 0.8; return Math.max(3, Math.min(7, Math.round(5 - 2 * Math.log2(Math.max(0.25, k))))); };
export const skullsFor = (s, d) => Math.round((2 + d * 2.2) * (1 + 0.08 * tl(s, 'sea2')));
// чем полнее трюм, тем больше черепов: пустым ходить почти незачем
export const bold = (s, st) => 0.35 + 0.65 * Math.min(1, Object.values(st).reduce((a, b) => a + b, 0) / hold(s));
export function settle(s, d, stake, hits, now) {
  const need = needHits(s, d), win = hits >= need, loss = (win ? 0.06 + 0.05 * (HITS - hits) : 0.35) * (1 - 0.08 * tl(s, 'war4')), dead = {}; let fell = 0; for (const k in s.troops) { dead[k] = Math.min(s.troops[k], Math.round(s.troops[k] * loss)); s.troops[k] -= dead[k]; fell += dead[k]; }
  const back = {}, k = win ? 1.5 + d * 0.06 : 0.1 + 0.06 * tl(s, 'sea3'); for (const [r, n] of Object.entries(stake)) { back[r] = Math.round(n * k); s.res[r] = Math.max(s.res[r], Math.min(cap(s) * 1.5, s.res[r] + back[r])); } const sk = win ? Math.max(1, Math.round(skullsFor(s, d) * bold(s, stake))) : 0; s.res.skull += sk; if (win) { s.stat.win++; if (d >= s.depth) s.depth = Math.min(10, d + 1); } s.fog = now + 2 * H / SPEED; return { win, need, hits, fell, back, sk };
}
export const stakeOk = (s, st) => Object.values(st).reduce((a, b) => a + b, 0) <= hold(s) && Object.entries(st).every(([r, n]) => n >= 0 && s.res[r] >= n), stow = (s, st) => { if (!stakeOk(s, st)) return false; for (const r in st) s.res[r] -= st[r]; return true; };
export function swap(s, a, n, b) { const m = Math.floor(n * 0.8); if (s.res[a] < n || a === b) return 0; s.res[a] -= n; give(s, b, m); s.stat.swap++; return m; }
export const owned = (s, g, id) => { const it = STYLE[g].list.find(x => x[0] === id), n = it[2]; return !n || (n.keep ? s.b.keep >= n.keep : s.own.includes(g + id)); };
export function wear(s, g, id) { const it = STYLE[g].list.find(x => x[0] === id); if (!it) return 'Нет такого'; if (!owned(s, g, id)) { if (it[2].keep) return `Откроется с цитаделью ${it[2].keep} уровня`; if (s.res.skull < it[2].skull) return `Нужно черепов: ${it[2].skull}`; s.res.skull -= it[2].skull; s.own.push(g + id); } s.style[g] = id; s.stat.style++; return ''; }
export function move(s, a, b) { const i = s.plots.indexOf(a), j = s.plots.indexOf(b); if (i < 0 || j < 0 || i === j) return false; [s.plots[i], s.plots[j]] = [s.plots[j], s.plots[i]]; s.stat.move++; return true; }
// ---------- ступеньки для новичка ----------
export const GOALS = [
  { t: 'Подними лесопилку до 2 уровня', at: 'saw', ok: s => s.b.saw > 1, gain: { stone: 80 } },
  { t: 'Подними цитадель до 2 уровня', at: 'keep', ok: s => s.b.keep > 1, gain: { wood: 120, stone: 80 } },
  { t: 'Отправь отряд на добычу', at: 'spot', ok: s => s.stat.march > 0 || s.march.length > 0, gain: { iron: 60 } },
  { t: 'Обучи ещё 5 воинов', at: 'army', ok: s => s.stat.train >= 5, gain: { grain: 120 } },
  { t: 'Поменяй облик замка', at: 'style', ok: s => s.stat.style > 0, gain: { stone: 100 } },
  { t: 'Сходи в поход и победи', at: 'sail', ok: s => s.stat.win > 0, gain: { skull: 3 } },
  { t: 'Изучи первое знание', at: 'tech', ok: s => s.stat.tech > 0, gain: { wood: 150, iron: 60 } },
  { t: 'Вложись в общий маяк', at: 'light', ok: s => s.stat.light > 0, gain: { skull: 2 } },
  { t: 'Подними цитадель до 4 уровня: вырастут каменные стены', at: 'keep', ok: s => s.b.keep > 3, gain: { skull: 6 } },
  { t: 'Подними цитадель до 7 уровня', at: 'keep', ok: s => s.b.keep > 6, gain: { skull: 25 } },
];
export function claim(s) { const g = GOALS[s.goal]; if (!g || !g.ok(s)) return null; for (const r in g.gain) s.res[r] += g.gain[r]; s.goal++; return g; }

export const gift = (s, n) => Object.fromEntries(RES.map(r => [r, n]));
export function build(s, n) { if (s.isle.stage >= 5 || miss(s, gift(s, n)).length) return false; pay(s, gift(s, n)); s.isle.got += n * 4; s.stat.light++; return true; }
export function duelWin(s, now) { const first = now >= s.duel; if (first) { s.res.skull++; s.duel = now + 8 * H / SPEED; } return first; }
