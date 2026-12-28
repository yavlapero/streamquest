// Каталог игр. Новая игра = новый модуль с тем же набором функций.
import sea from './sea.js';
import durak from './durak.js';
import chess from './chess.js';
import tanks from './tanks.js';
import fight from './fight.js';

export const GAMES = { sea, durak, chess, tanks, fight };
export const OFF = new Set(); // игры, закрытые с пульта создателя: новые турниры в них не начать
export const LIST = Object.values(GAMES).map(g => ({ id: g.id, name: g.name, group: g.group, rules: g.rules }));
