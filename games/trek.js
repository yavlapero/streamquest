// Поход по карте: двадцать соперников первой земли. Один и тот же файл работает в браузере и на сервере:
// бой идёт у игрока без задержек, а сервер получает зерно случая и список нажатий и пересчитывает бой сам.
import fight from './fight.js';

export const TICK = 1000 / 30, LIMIT = 45, LEAD = 75, MAX_TICKS = 1600, MAX_LOG = 2400;
// земля: место на карте, соперники по четыре, последний в четвёрке босс
export const ZONES = ['Берег', 'Луг', 'Лес', 'Болото', 'Скалы'];
const S = (s, b, p, a, h) => ({ s, b, p, a, h });
export const LEVELS = [
  { name: 'Юнга', tip: 'Только учится драться. Попробуй все кнопки.', skill: 0.02, lazy: 0.49, skin: S('#eec39a', '#5fa8d8', '#e9eef6', '#d95763', 'cap') },
  { name: 'Рыбачка', tip: 'Сыплет быстрыми ударами. Поймай их блоком и бей сильно.', skill: 0.04, lazy: 0.31, style: 'jab', hp: 90, skin: S('#c98d5e', '#ffb84d', '#3f6f8f', '#fff1e0', 'straw') },
  { name: 'Сторож лодок', tip: 'Прячется за блоком. Сильный удар его пробивает.', skill: 0.06, lazy: 0.24, style: 'wall', skin: S('#9a623c', '#4b692f', '#3a3f58', '#f7ce46', 'hood') },
  { name: 'Боцман', tip: 'Бьёт только с замаха. Сбивай замах быстрым ударом.', skill: 0.1, lazy: 0.09, style: 'heavy', hp: 135, boss: true, skin: S('#e8b284', '#2f4f9e', '#22264a', '#ffd83d', 'cap') },
  { name: 'Пастух', tip: 'Отходит и ждёт, пока ты промахнёшься. Зажми его у края.', skill: 0.12, lazy: 0.3, style: 'back', skin: S('#d9a066', '#8fbf4a', '#6b4a2b', '#fff1e0', 'straw') },
  { name: 'Косарь', tip: 'Замахи у него частые, но их видно заранее.', skill: 0.14, lazy: 0.09, style: 'heavy', hp: 110, dmg: 1.1, skin: S('#c98d5e', '#e9e9f0', '#4f6f9e', '#d95763', 'straw') },
  { name: 'Мельник', tip: 'Крепкий и спокойный. Не спеши.', skill: 0.2, lazy: 0.46, hp: 125, skin: S('#eec39a', '#f4f4f4', '#8a7a68', '#c98a4b', 'chef') },
  { name: 'Бык', tip: 'Прёт вперёд без остановки. Встречай блоком, отвечай сильным.', skill: 0.2, lazy: 0.47, style: 'rush', hp: 140, spd: 1.2, boss: true, skin: S('#8a4b2f', '#6b2f22', '#2a1d1a', '#f2f0ea', 'horn') },
  { name: 'Грибник', tip: 'Сидит в блоке и бьёт из засады.', skill: 0.2, style: 'wall', hp: 110, skin: S('#eec39a', '#7a5a34', '#3f5230', '#e5484d', 'shroom') },
  { name: 'Следопыт', tip: 'Быстрый и осторожный. Сам к тебе не подойдёт.', skill: 0.26, lazy: 0.18, style: 'back', spd: 1.2, hp: 110, skin: S('#9a623c', '#3f7f4f', '#4a3b2f', '#c3ecb6', 'hood') },
  { name: 'Дровосек', tip: 'Один его удар стоит двух твоих. Не стой под замахом.', skill: 0.24, lazy: 0.09, style: 'heavy', dmg: 1.35, hp: 115, skin: S('#d9a066', '#c8452e', '#3a3f58', '#2a1d1a', 'beard') },
  { name: 'Леший', tip: 'Зарастает, если его не бить. Не давай ему отдыхать.', skill: 0.3, lazy: 0.42, heal: 4, hp: 125, boss: true, skin: S('#6b8f4a', '#4a6b34', '#3b2a1c', '#a7d96a', 'leaf') },
  { name: 'Тихоня', tip: 'Злится быстро и молча. Следи за его шкалой ярости.', skill: 0.32, lazy: 0.41, rage: 2.4, hp: 105, skin: S('#cbdbfc', '#7a86a8', '#3a3550', '#ff4fa0', 'hood') },
  { name: 'Сборщица клюквы', tip: 'Руки быстрые: блок ей страшнее всего.', skill: 0.3, lazy: 0.24, style: 'jab', hp: 120, dmg: 1.2, skin: S('#fbdcc4', '#d95763', '#4a3b2f', '#fff1e0', 'scarf') },
  { name: 'Кикимора', tip: 'Скачет и бьёт раньше, чем ты успеешь подумать.', skill: 0.34, lazy: 0.24, style: 'jab', spd: 1.35, hp: 115, dmg: 1.1, skin: S('#8fbf9a', '#3f6f5f', '#2a3f3a', '#d5f58a', 'weed') },
  { name: 'Болотник', tip: 'Почти всегда в блоке, а здоровья у него море. Копи ярость.', skill: 0.36, lazy: 0.01, style: 'wall', hp: 165, dmg: 1.15, boss: true, skin: S('#5f9a4a', '#2f5f3a', '#24382c', '#f7ce46', 'frog') },
  { name: 'Камнетёс', tip: 'Тяжёлый, медленный, больно бьёт.', skill: 0.36, lazy: 0.11, style: 'heavy', hp: 145, spd: 0.85, dmg: 1.25, skin: S('#b8a898', '#6b7689', '#3a3f58', '#f08c2e', 'beard') },
  { name: 'Эхо', tip: 'Повторяет твой последний удар. Подумай, чему его учишь.', skill: 0.42, lazy: 0.07, style: 'echo', hp: 125, skin: S('#dfe6f6', '#a8b4d8', '#7a86a8', '#5fcde4', 'astro') },
  { name: 'Стражник', tip: 'Умеет всё, что умеешь ты.', skill: 0.48, lazy: 0.41, hp: 130, skin: S('#c98d5e', '#8b95a7', '#4b4f5c', '#e5484d', 'helm') },
  { name: 'Хранитель ворот', tip: 'Мимо него ещё никто не проходил.', skill: 0.55, lazy: 0.51, hp: 165, rage: 1.5, dmg: 1.1, boss: true, skin: S('#2a2145', '#c98a0a', '#3d2200', '#fff0a8', 'gate') },
];
export const BOSSES = LEVELS.map((l, i) => (l.boss ? i + 1 : 0)).filter(Boolean);
export const zoneOf = n => Math.floor((n - 1) / 4);
export const starsFor = hp => (hp >= 65 ? 3 : hp >= 30 ? 2 : 1);

// mulberry32: одно зерно, один и тот же ряд чисел в любом браузере
const rng = a => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function begin(n, seed, me = 'Ты', skill = null) {
  const L = LEVELS[n - 1], { hp = 100, dmg = 1, spd = 1, rage = 1, heal = 0, lazy = 0, style = '' } = L, name = { me, foe: L.name };
  const st = fight.create(['me', 'foe'], { nick: id => name[id], online: () => true, skill: id => (id === 'foe' ? L.skill : skill), rnd: rng(seed), wins: 1, limit: LIMIT * 1000, mod: id => (id === 'foe' ? { hp, dmg, spd, rage, heal, lazy, style } : null) }, 0);
  st.t0 = LEAD * TICK; st.n = 0;
  return st;
}
// нажатия: 0 стоять, 1 к сопернику, 2 от него, 4 блок, 5 быстрый, 6 сильный, 10+ выбор бойца
export const code = a => (a.k === 'mv' ? ([1, 2, 4].includes(a.d) ? a.d : 0) : a.k === 'hit' ? (a.h ? 6 : 5) : a.k === 'look' ? 10 + a.c : -1);
export function press(st, c) { fight.act(st, 'me', c >= 10 ? { k: 'look', c: c - 10 } : c >= 5 ? { k: 'hit', h: c - 5 } : { k: 'mv', d: c }); }
export const tick = st => fight.tick(st, ++st.n * TICK);
export const view = st => fight.view(st, 'me', st.n * TICK);
export const rt = st => fight.rt(st, st.n * TICK);
export const outcome = st => ({ over: st.over, win: st.over && st.winner === 'me', hp: Math.ceil(st.f[0].hp), ticks: st.n });

// пересчёт боя по записи: список пар «сколько тактов прошло с прошлого нажатия», «что нажал»
export function replay(n, seed, log) {
  if (!LEVELS[n - 1] || !Array.isArray(log) || log.length > MAX_LOG || log.length % 2 || !log.every(x => Number.isInteger(x) && x >= 0 && x <= MAX_TICKS)) return { over: false, win: false, hp: 0, ticks: 0 };
  const st = begin(n, seed); let i = 0, at = log.length ? log[0] : -1;
  while (!st.over && st.n < MAX_TICKS) {
    while (i < log.length && at === st.n) { press(st, log[i + 1]); i += 2; at += i < log.length ? log[i] : 0; if (i >= log.length) at = -1; }
    tick(st);
  }
  return outcome(st);
}
