// Поход по карте: двадцать соперников первой земли, у каждого своя игра: три боя и семнадцать мини-игр (mini.js). Один и тот же файл работает в браузере и на сервере:
// бой идёт у игрока без задержек, а сервер получает зерно случая и список нажатий и пересчитывает бой сам.
import fight from './fight.js';
import * as mini from './mini.js';

export const TICK = 1000 / 30, LIMIT = 45, LEAD = 75, MAX_TICKS = 2400, MAX_LOG = 2400;
// земля: место на карте, соперники по четыре, последний в четвёрке босс
export const ZONES = ['Берег', 'Луг', 'Лес', 'Болото', 'Скалы'];
const S = (s, b, p, a, h) => ({ s, b, p, a, h });
export const LEVELS = [
  { name: 'Юнга', kind: 'Первый бой', tip: 'Только учится драться. Попробуй все кнопки.', skill: 0.02, lazy: 0.49, skin: S('#eec39a', '#5fa8d8', '#e9eef6', '#d95763', 'cap') },
  { name: 'Рыбачка', kind: 'Рыбалка', tip: 'Лови рыбу в сачок, а башмаки пропускай.', game: 'catch', skin: S('#c98d5e', '#ffb84d', '#3f6f8f', '#fff1e0', 'straw') },
  { name: 'Сторож лодок', kind: 'Тише воды', tip: 'Крадись к лодке, пока он отвернулся. Обернулся, замри.', game: 'sneak', skin: S('#9a623c', '#4b692f', '#3a3f58', '#f7ce46', 'hood') },
  { name: 'Боцман', kind: 'Бой в качку', tip: 'Палубу качает, и вас обоих сносит к борту. Сбивай его замах быстрым ударом.', skill: 0.1, lazy: 0.09, style: 'heavy', hp: 135, deck: true, boss: true, skin: S('#e8b284', '#2f4f9e', '#22264a', '#ffd83d', 'cap') },
  { name: 'Пастух', kind: 'Забег', tip: 'Стадо несётся следом. Прыгай через заборы и брёвна.', game: 'run', skin: S('#d9a066', '#8fbf4a', '#6b4a2b', '#fff1e0', 'straw') },
  { name: 'Косарь', kind: 'Точный взмах', tip: 'Жми, когда коса над высокой травой. Дальше будет быстрее.', game: 'mow', skin: S('#c98d5e', '#e9e9f0', '#4f6f9e', '#d95763', 'straw') },
  { name: 'Мельник', kind: 'Башня из мешков', tip: 'Клади мешки ровно: всё, что свисает, отвалится.', game: 'stack', skin: S('#eec39a', '#f4f4f4', '#8a7a68', '#c98a4b', 'chef') },
  { name: 'Бык', kind: 'Коррида', tip: 'Перепрыгни его. Врежется в забор, тогда бей.', game: 'bull', boss: true, skin: S('#8a4b2f', '#6b2f22', '#2a1d1a', '#f2f0ea', 'horn') },
  { name: 'Грибник', kind: 'Память', tip: 'Запомни, в каком порядке загорались грибы, и повтори.', game: 'simon', skin: S('#eec39a', '#7a5a34', '#3f5230', '#e5484d', 'shroom') },
  { name: 'Следопыт', kind: 'Тир', tip: 'Стреляй по мишеням. В сову не попади.', game: 'shoot', skin: S('#9a623c', '#3f7f4f', '#4a3b2f', '#c3ecb6', 'hood') },
  { name: 'Дровосек', kind: 'Рубка', tip: 'Руби с той стороны, где нет веток, и не останавливайся.', game: 'chop', skin: S('#d9a066', '#c8452e', '#3a3f58', '#2a1d1a', 'beard') },
  { name: 'Леший', kind: 'Корни', tip: 'Уходи с полос, где дрожит земля. Раскроется цветок, бей по нему.', game: 'roots', boss: true, skin: S('#6b8f4a', '#4a6b34', '#3b2a1c', '#a7d96a', 'leaf') },
  { name: 'Тихоня', kind: 'Бой в темноте', tip: 'Его видно, только когда сверкает молния.', skill: 0.2, lazy: 0.45, hp: 105, dark: true, skin: S('#cbdbfc', '#7a86a8', '#3a3550', '#ff4fa0', 'hood') },
  { name: 'Сборщица клюквы', kind: 'По кочкам', tip: 'Прыгай вперёд с кочки на кочку. Они плывут.', game: 'hop', skin: S('#fbdcc4', '#d95763', '#4a3b2f', '#fff1e0', 'scarf') },
  { name: 'Кикимора', kind: 'Кто в норе', tip: 'Бей кикимору, как высунется. Уток не трогай.', game: 'whack', skin: S('#8fbf9a', '#3f6f5f', '#2a3f3a', '#d5f58a', 'weed') },
  { name: 'Болотник', kind: 'Вода прибывает', tip: 'Прыгаешь сам, твоё дело попадать на уступы. Вниз нельзя.', game: 'climb', boss: true, skin: S('#5f9a4a', '#2f5f3a', '#24382c', '#f7ce46', 'frog') },
  { name: 'Камнетёс', kind: 'Вагонетка', tip: 'Три колеи, на двух бывают камни. Успей перескочить.', game: 'cart', skin: S('#b8a898', '#6b7689', '#3a3f58', '#f08c2e', 'beard') },
  { name: 'Эхо', kind: 'Твоя тень', tip: 'Собирай кристаллы. Тень бежит по твоим следам, не попадись ей.', game: 'ghost', skin: S('#dfe6f6', '#a8b4d8', '#7a86a8', '#5fcde4', 'astro') },
  { name: 'Стражник', kind: 'Поединок', tip: 'Отбивай с той стороны, откуда бьют. На обман не ведись.', game: 'duel', skin: S('#c98d5e', '#8b95a7', '#4b4f5c', '#e5484d', 'helm') },
  { name: 'Хранитель ворот', kind: 'Последний экзамен', tip: 'Волны, камни и лучи сразу. Опустит щит, беги к нему и бей.', game: 'final', boss: true, skin: S('#2a2145', '#c98a0a', '#3d2200', '#fff0a8', 'gate') },
];
export const BOSSES = LEVELS.map((l, i) => (l.boss ? i + 1 : 0)).filter(Boolean);
export const zoneOf = n => Math.floor((n - 1) / 4);
export const starsFor = hp => (hp >= 65 ? 3 : hp >= 30 ? 2 : 1);

// mulberry32: одно зерно, один и тот же ряд чисел в любом браузере
const rng = a => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function begin(n, seed, me = 'Ты', skill = null) {
  const L = LEVELS[n - 1]; if (L.game) return mini.create(L.game, rng(seed));
  const { hp = 100, dmg = 1, spd = 1, rage = 1, heal = 0, lazy = 0, style = '' } = L, name = { me, foe: L.name };
  const st = fight.create(['me', 'foe'], { nick: id => name[id], online: () => true, skill: id => (id === 'foe' ? L.skill : skill), rnd: rng(seed), wins: 1, limit: LIMIT * 1000, mod: id => (id === 'foe' ? { hp, dmg, spd, rage, heal, lazy, style } : null) }, 0);
  st.t0 = LEAD * TICK; st.n = 0; st.deck = !!L.deck;
  return st;
}
// нажатия: 0 стоять, 1 к сопернику, 2 от него, 4 блок, 5 быстрый, 6 сильный, 10+ выбор бойца
export const code = a => (a.k === 'mv' ? ([1, 2, 4].includes(a.d) ? a.d : 0) : a.k === 'hit' ? (a.h ? 6 : 5) : a.k === 'look' ? 10 + a.c : -1);
export function press(st, c) { if (st.mini) return mini.press(st, c, st.n >= LEAD); fight.act(st, 'me', c >= 10 ? { k: 'look', c: c - 10 } : c >= 5 ? { k: 'hit', h: c - 5 } : { k: 'mv', d: c }); }
// качка: палуба кренится то влево, то вправо и сносит обоих
export const tilt = n => mini.tri(n / 170);
export function tick(st) {
  if (st.mini) { if (++st.n > LEAD && !st.over) mini.step(st); return false; }
  const ch = fight.tick(st, ++st.n * TICK);
  if (st.deck && st.on && !st.over) for (const f of st.f) if (f.s !== 'ko') f.x = Math.max(6, Math.min(94, f.x + tilt(st.n) * 0.5));
  return ch;
}
export const view = st => fight.view(st, 'me', st.n * TICK);
export const rt = st => fight.rt(st, st.n * TICK);
export const outcome = st => (st.mini ? { over: st.over, win: st.win, hp: [0, 20, 50, 100][Math.max(0, st.lives)], ticks: st.n } : { over: st.over, win: st.over && st.winner === 'me', hp: Math.ceil(st.f[0].hp), ticks: st.n });

// пересчёт боя по записи: список пар «сколько тактов прошло с прошлого нажатия», «что нажал»
export function replay(n, seed, log) {
  if (!LEVELS[n - 1] || !Array.isArray(log) || log.length > MAX_LOG || log.length % 2 || !log.every(x => Number.isInteger(x) && x >= 0 && x <= MAX_TICKS)) return { over: false, win: false, hp: 0, ticks: 0 };
  const st = begin(n, seed), top = st.mini ? 5 : 40; if (log.some((x, k) => k % 2 && x > top)) return { over: false, win: false, hp: 0, ticks: 0 };
  let i = 0, at = log.length ? log[0] : -1;
  while (!st.over && st.n < MAX_TICKS) {
    while (i < log.length && at === st.n) { press(st, log[i + 1]); i += 2; at += i < log.length ? log[i] : 0; if (i >= log.length) at = -1; }
    tick(st);
  }
  return outcome(st);
}
