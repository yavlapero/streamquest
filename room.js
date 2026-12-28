// Турнир: лобби, сетка на выбывание (пары или тройки), матчи любой игры из каталога, финал со стримером.
// Правила конкретной игры живут в games/*. Сервер решает всё сам: клиенту уходит только то, что ему положено видеть.
import { randomInt } from 'node:crypto';
import { GAMES, LIST, OFF } from './games/index.js';
import { CUP_WIN_MIN } from './quest.js';
import { rude, hasLink } from './mod.js';

const AB = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ab = 'abcdefghijkmnpqrstuvwxyz23456789';
export const rid = (n, a = ab) => Array.from({ length: n }, () => a[randomInt(a.length)]).join('');

const FAST = !!process.env.SQ_FAST;          // ускоренный режим только для тестов
const OFFLINE_TURN_MS = FAST ? 500 : 4000;   // если игрок отвалился, его ход делается сам
const FORFEIT_MS = FAST ? 3000 : 45000;      // столько ждём вернувшегося, потом засчитываем поражение
const BOT_MS = FAST ? 15 : 750;              // пауза бота перед ходом
export const MAX_PLAYERS = 64;

// баллы зрителя: сколько за что. Копятся в профиле зрителя (вход через Twitch). Боты и гости баллов не получают
export const POINTS = { play: 10, win: 15, champ: 50, final: 25, beat: 100, fan: 10 };
let store = null, accounts = false;
export const setStore = (s, on) => { store = s; accounts = !!on; };
let news = () => {}; // сюда комната сообщает о пропусках и трофеях, сервер разносит по зрителям канала
export const setNews = f => { news = f; };

const BOT_NICKS = ['night_owl', 'kira.exe', 'борщ77', 'mira', 'kot_v_kedah', 'seryoga_gg', 'lampa', 'zefir', 'pixel_ded', 'rina', 'moroz', 'jokerok', 'полтергейст', 'syrnik', 'fox_on_fire', 'tapok', 'gvozd', 'buba', 'limon4ik', 'darkhleb', 'oduvan', 'shum', 'anna_k', 'vasya2k', 'tihiy', 'moon_cat', 'kolobok', 'sputnik', 'ezhik', 'barsik', 'pelmen', 'tuman'];

const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const cleanNick = s => String(s ?? '').replace(/[\u0000-\u001f\u007f<>"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);

// размеры групп по раундам. Пары: сетка 2, 4, 8…, лишние проходят первый раунд без пары.
// Тройки: в каждом раунде групп столько, чтобы в каждой было 2 или 3 игрока.
export function plan(n, k) {
  const sizes = [];
  if (k === 2) {
    let R = 1; while (2 ** R < n) R++;
    const g0 = 2 ** (R - 1), byes = 2 * g0 - n;
    sizes.push(Array.from({ length: g0 }, (_, j) => (j < byes ? 1 : 2)));
    for (let g = g0 / 2; g >= 1; g /= 2) sizes.push(Array(g).fill(2));
  } else {
    for (let m = n; ;) {
      const g = Math.ceil(m / k), base = Math.floor(m / g), extra = m % g;
      sizes.push(Array.from({ length: g }, (_, j) => base + (j < extra ? 1 : 0)));
      if (g === 1) break;
      m = g;
    }
  }
  return sizes;
}

export class Room {
  constructor(name, game) {
    this.code = rid(5, AB);
    this.cup = null;        // большой турнир: пускаем только с пропуском
    this.passes = null;     // id профиля → номер пропуска
    this.faces = new Map();  // id профиля → трофей, тег клана и фраза победы
    this.bal = new Map();   // баланс зрителей с профилем: id профиля → баллы
    this.queue = [];
    this.tour = null;
    this.key = rid(24);
    this.owner = null;
    this.guests = true;     // false: играть можно только с аккаунтом Twitch (защита от наплыва фейковых гостей)      // id профиля стримера, если турнир создан из студии
    this.brand = null;      // оформление канала: баннер, фон, заголовок, логотипы
    this.name = cleanNick(name) || 'стример';
    this.game = Object.hasOwn(GAMES, game) && !OFF.has(game) ? game : LIST.find(g => !OFF.has(g.id)).id;
    this.players = new Map();
    this.tokens = new Map();
    this.conns = new Set();
    this.host = { id: 'host', nick: this.name, conns: 0, online: false, lastSeen: Date.now(), m: null };
    this.touched = Date.now();
    this.dirty = false;
    this.dirtyM = new Set();
    this.lastPub = '';
    this.ticks = 0;
    this.clear();
  }

  clear() {
    this.matches = new Map();
    this.phase = 'lobby'; // lobby → running → champ → final → done
    this.cur = null;      // игра, зафиксированная на время турнира
    this.rounds = null;
    this.champion = null;
    this.final = null;
    this.winner = null;
    this.host.m = null;
    this.tour = null;
  }

  get G() { return this.cur || GAMES[this.game]; }
  who(id) { return id === 'host' ? this.host : this.players.get(id); }
  nick(id) { return id === 'host' ? this.name : this.players.get(id)?.nick || 'игрок'; }
  live(p) { return !!p && (p.bot || p.online); }

  changed() {
    this.touched = Date.now();
    if (this.dirty) return;
    this.dirty = true;
    setImmediate(() => this.flush());
  }

  // ---------- подключения ----------
  attach(conn, role, pid) {
    conn.room = this; conn.role = role; conn.pid = pid; conn.look = null;
    this.conns.add(conn);
    const p = role === 'host' ? this.host : role === 'player' ? this.players.get(pid) : null;
    if (p) { p.conns++; p.online = true; p.lastSeen = Date.now(); }
    conn.fresh = true;
    this.changed();
  }

  detach(conn) {
    if (!this.conns.delete(conn)) return;
    const p = conn.role === 'host' ? this.host : conn.role === 'player' ? this.players.get(conn.pid) : null;
    if (p && --p.conns <= 0) { p.conns = 0; p.online = false; p.lastSeen = Date.now(); }
    conn.room = null;
    this.changed();
  }

  join(conn, nick, token) {
    const u = conn.user;
    let p = u ? [...this.players.values()].find(x => x.uid === u.id) : token && this.players.get(this.tokens.get(token));
    // гость вошёл через Twitch: тот же игрок, но теперь с профилем
    const guest = u && !p && token && this.players.get(this.tokens.get(token));
    if (guest && !guest.uid) {
      p = guest; p.uid = u.id; p.avatar = u.avatar ?? null;
      p.nick = this.freeNick(cleanNick(u.name) || p.nick, p.id);
      this.loadBal(p);
    }
    if (this.cup && !p && !(u && this.passes.has(u.id))) return u ? 'Это большой турнир: играют только те, кто получил пропуск' : 'Это большой турнир: войди через Twitch, чтобы проверить пропуск';
    if (!p && u) nick = u.name;
    if (!p) {
      nick = cleanNick(nick);
      if (!nick) return 'Напиши ник';
      if (!u && (rude(nick) || hasLink(nick))) return 'Такой ник не подойдёт: он будет виден на стриме';
      if (!u && !this.guests) return 'Стример пускает только с аккаунтом Twitch. Войди через Twitch';
      if (this.players.size >= MAX_PLAYERS) return 'Мест нет: в турнире уже 64 игрока';
      nick = this.freeNick(nick);
      p = { id: rid(8), token: rid(20), nick, bot: false, conns: 0, online: false, lastSeen: Date.now(), inB: false, out: false, m: null, uid: u?.id ?? null, avatar: u?.avatar ?? null, got: 0, last: null };
      this.players.set(p.id, p);
      this.tokens.set(p.token, p.id);
      this.loadBal(p);
    }
    this.attach(conn, 'player', p.id);
    return { id: p.id, token: p.token, nick: p.nick };
  }

  freeNick(nick, self = null) {
    const taken = n => n.toLowerCase() === this.name.toLowerCase() || [...this.players.values()].some(x => x.id !== self && x.nick.toLowerCase() === n.toLowerCase());
    const base = nick; let k = 2;
    while (taken(nick)) nick = `${base.slice(0, 13)}_${k++}`;
    return nick;
  }

  // ---------- действия стримера ----------
  setGame(id) {
    if (this.phase !== 'lobby') return 'Игру можно сменить только между турнирами';
    if (typeof id !== 'string' || !Object.hasOwn(GAMES, id)) return 'Такой игры нет';
    if (OFF.has(id)) return 'Эта игра сейчас закрыта';
    this.game = id;
    this.changed();
  }

  // большой турнир: в сетке только владельцы пропусков, без гостей и ботов
  setCup(cup, passes) {
    if (this.phase !== 'lobby') return 'Сначала заверши текущий турнир';
    this.cup = { id: cup.id, title: cup.title, icon: cup.icon, prize: cup.prize };
    this.passes = new Map(passes.map(p => [p.user_id, p.pass_no]));
    for (const [id, p] of [...this.players]) if (p.bot || !this.passes.has(p.uid)) this.kick(id);
    this.changed();
  }

  unCup() {
    if (this.phase !== 'lobby') return 'Турнир уже идёт';
    this.cup = null; this.passes = null;
    this.changed();
  }

  setGuests(on) { this.guests = !!on; this.changed(); }

  addBots(n) {
    if (this.phase !== 'lobby') return 'Ботов можно добавить только до старта';
    if (this.cup) return 'В большом турнире играют только зрители с пропуском';
    const used = new Set([...this.players.values()].map(p => p.nick));
    const free = shuffle(BOT_NICKS.filter(x => !used.has(x)));
    n = Math.max(1, Math.min(n | 0, MAX_PLAYERS - this.players.size, free.length));
    for (let i = 0; i < n; i++) {
      const p = { id: rid(8), token: null, nick: free[i], bot: true, skill: 0.18 + Math.random() * 0.3, conns: 0, online: true, lastSeen: Date.now(), inB: false, out: false, m: null };
      this.players.set(p.id, p);
    }
    this.changed();
  }

  removeBots() {
    if (this.phase !== 'lobby') return 'Ботов можно убрать только до старта';
    for (const [id, p] of this.players) if (p.bot) this.players.delete(id);
    this.changed();
  }

  kick(id) {
    if (this.phase !== 'lobby') return 'Убрать игрока можно только до старта';
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    if (p.token) this.tokens.delete(p.token);
    for (const c of this.conns) if (c.pid === id) { c.send({ t: 'kicked' }); c.role = 'watch'; c.pid = null; }
    this.changed();
  }

  start() {
    if (this.phase !== 'lobby') return 'Турнир уже идёт';
    const pl = [...this.players.values()].filter(p => this.live(p));
    if (pl.length < 2 && this.cup) return 'Нужно хотя бы 2 игрока с пропуском';
    if (pl.length < 2) return 'Нужно хотя бы 2 игрока. Позови зрителей или добавь тестовых ботов';
    this.cur = GAMES[this.game];
    for (const p of this.players.values()) { p.inB = false; p.out = false; p.m = null; p.played = false; p.fan = null; p.got = 0; p.ticket = null; p.tq = null; }
    const humans = pl.filter(p => !p.bot).length;
    // билеты: стример включил «баллы только с билетом». Билет списывается один раз за турнир
    this.tix = !!(store && this.owner && this.brand?.tickets === 'points' && !this.cup);
    if (this.tix) for (const p of pl) if (!p.bot && p.uid) p.tq = store.useTicket(p.uid, this.owner).then(ok => (p.ticket = ok)).catch(() => (p.ticket = false));
    this.tour = { humans, id: store ? store.startTour({ channel: this.brand?.slug || this.name, code: this.code, game: this.game, humans, owner: this.owner }).catch(e => { console.error('турнир в базу:', e.message); return null; }) : null };
    const ids = shuffle(pl.map(p => { p.inB = true; return p.id; }));
    const sizes = plan(ids.length, this.cur.group);
    if (this.cur.group === 2) sizes[0] = shuffle(sizes[0]);
    this.rounds = sizes.map((arr, r) => arr.map((size, j) => ({ r, j, size, p: Array(size).fill(null), w: null, m: null, up: 0, slot: 0 })));
    // кто куда проходит: группы следующего раунда собираются из соседних групп по порядку
    for (let r = 0; r < this.rounds.length - 1; r++) {
      let q = 0, k = 0;
      for (const n of this.rounds[r]) { n.up = q; n.slot = k++; if (k === this.rounds[r + 1][q].size) { q++; k = 0; } }
    }
    for (const n of this.rounds[0]) for (let s = 0; s < n.size; s++) n.p[s] = ids.pop();
    this.phase = 'running';
    for (const n of this.rounds[0]) this.tryStart(n);
    this.changed();
  }

  // ---------- болельщики ----------
  // смотреть можно любой идущий матч. Корабли и карты в этом виде скрыты: подсказать другу нечего
  look(conn, id) {
    if (conn.role === 'host') return;
    const p = this.players.get(conn.pid), own = p && this.matches.get(p.m);
    const m = typeof id === 'string' && !(own && !own.done) ? this.matches.get(id) : null;
    conn.look = m ? m.id : null;
    if (m) conn.raw(this.lookMsg(m));
  }

  lookMsg(m) {
    return JSON.stringify({ t: 'look', match: { id: m.id, game: this.cur.id, round: m.round, final: m.final, done: m.done, ids: m.ids, w: m.done ? m.st.winner : null, wl: this.winLine(m),
      names: Object.fromEntries(m.ids.map(x => [x, this.nick(x)])), v: this.cur.view(m.st, null, Date.now()) } });
  }

  // фраза победителя: видят проигравший и болельщики на своей странице. На сцену OBS не идёт
  winLine(m) { const w = m.done && this.who(m.st.winner); return (w && this.faces.get(w.uid)?.l) || undefined; }

  // выбор один на турнир и только пока интрига жива: осталось хотя бы трое
  fan(pid, id) {
    const p = this.players.get(pid), t = this.players.get(id);
    if (!p || p.fan || this.phase !== 'running') return;
    if (p.inB && !p.out) return 'Ты сам ещё в игре';
    if (!t || !t.inB || t.out) return 'Этот игрок уже вылетел';
    if ([...this.players.values()].filter(x => x.inB && !x.out).length < 3) return 'Поздно выбирать: осталось двое';
    p.fan = id;
    this.changed();
  }

  startFinal() {
    if (this.phase !== 'champ') return 'Финал можно начать, когда отбор закончится';
    const m = this.newMatch([this.champion, 'host'], null, true);
    this.final = { m: m.id };
    this.phase = 'final';
    this.changed();
  }

  noFinal() {
    if (this.phase !== 'champ') return;
    this.winner = this.champion;
    this.phase = 'done';
    this.finishTour();
    this.changed();
  }

  // ---------- баллы ----------
  loadBal(p) {
    if (!p.uid || !store) return;
    store.balance(p.uid).then(b => { this.bal.set(p.uid, b); this.freshFor(p); }).catch(() => {});
    this.loadBadge(p.uid);
  }

  loadBadge(uid) {
    store.face(uid).then(f => { this.faces.set(uid, f); this.changed(); }).catch(() => {});
  }

  award(p, delta, why, kind) {
    if (!p || p.bot || !p.uid || p.uid === this.owner || !store || !this.tour) return; // стример у себя баллы не зарабатывает
    this.queue.push({ user: p.uid, delta, why, kind });
    if (!this.qt) this.qt = setTimeout(() => this.flushAwards(), 0);
  }

  async flushAwards() {
    this.qt = null;
    let rows = this.queue.splice(0);
    if (!rows.length) return;
    if (this.tix) {
      const ps = [...this.players.values()];
      await Promise.all(ps.map(p => p.tq).filter(Boolean));
      const no = rows.filter(r => !ps.find(p => p.uid === r.user)?.ticket);
      rows = rows.filter(r => ps.find(p => p.uid === r.user)?.ticket);
      for (const uid of new Set(no.map(r => r.user))) {
        const p = ps.find(x => x.uid === uid);
        if (p) { p.last = { d: 0, why: 'Без билета баллы не начисляются. Билет дают за просмотр стрима', n: (p.last?.n || 0) + 1, capped: false }; this.freshFor(p, false); }
      }
      if (!rows.length) return;
    }
    let res = [];
    try { res = await store.award(this.brand?.slug || this.name, (await this.tour?.id) ?? null, rows, this.owner); }
    catch (e) { console.error('баллы не записались:', e.message); }
    for (const r of res) {
      this.bal.set(r.user, r.balance);
      const p = [...this.players.values()].find(x => x.uid === r.user);
      if (!p) continue;
      p.got = (p.got || 0) + r.given;
      const why = [...new Set(rows.filter(x => x.user === r.user).map(x => x.why))].join(', ');
      p.last = { d: r.given, why: r.young ? 'Аккаунт Twitch младше недели: баллы начнут идти позже' : r.given ? why : 'Дневной лимит баллов уже набран', n: (p.last?.n || 0) + 1, capped: r.capped };
      this.freshFor(p, false);
    }
    this.changed();
    if (this.owner) await this.perks(rows, new Set(res.filter(r => !r.young).map(r => r.user)));
  }

  // пропуска и трофеи поверх баллов. Аккаунтам-однодневкам не положены
  async perks(rows, okd) {
    const by = k => rows.filter(r => r.kind === k && okd.has(r.user)).map(r => r.user);
    const pool = [...this.players.values()].filter(p => p.inB && p.uid && p.uid !== this.owner).length, out = [];
    const step = async f => { try { out.push(...await f()); } catch (e) { console.error('трофеи:', e.message); } };
    if (by('play').length) await step(() => store.pioneers(this.owner, by('play')));
    for (const u of by('beat')) await step(() => store.beatTrophy(this.owner, u, pool));
    for (const u of by('champ')) if (!this.cup && this.tour?.humans >= CUP_WIN_MIN) await step(() => store.passWin(this.owner, u));
    if (!this.cup) await step(() => store.passPoints(this.owner, [...okd]));
    this.tell(out);
  }

  tell(list) {
    if (!list.length) return;
    for (const x of list) if (x.trophy) this.loadBadge(x.user);
    news(this.brand?.slug, list);
  }

  freshFor(p, flush = true) {
    for (const c of this.conns) if (c.pid === p.id) c.fresh = true;
    if (flush) this.changed();
  }

  // кубок разыгран, как только определился победитель отбора: финал со стримером идёт сверху
  finishCup() {
    const w = this.who(this.champion), played = [...this.players.values()].filter(p => p.inB && p.uid).map(p => p.uid);
    if (!store || !w?.uid) return;
    store.finishCup(this.cup.id, w.uid, played).then(l => this.tell(l)).catch(e => console.error('итог кубка:', e.message));
    this.cup = { ...this.cup, done: true };
  }

  finishTour() {
    if (!store || !this.tour) return;
    const w = this.who(this.winner);
    this.tour.id?.then(id => id && store.finishTour(id, { winner: w?.uid ?? null, beat: !!this.final && this.winner !== 'host' })).catch(e => console.error('итог турнира:', e.message));
  }

  reset() {
    this.clear();
    if (this.cup?.done) { this.cup = null; this.passes = null; }
    const now = Date.now();
    for (const [id, p] of this.players) {
      if (!p.bot && !p.online && now - p.lastSeen > 60000) { this.players.delete(id); if (p.token) this.tokens.delete(p.token); continue; }
      p.inB = false; p.out = false; p.m = null;
    }
    this.changed();
  }

  // ---------- сетка ----------
  roundName(r) {
    const R = this.rounds.length;
    if (r === R - 1) return 'Финал зрителей';
    if (r === R - 2) return 'Полуфинал';
    return this.cur.group === 2 ? `1/${this.rounds[r].length} финала` : `Раунд ${r + 1}`;
  }

  tryStart(node) {
    if (node.w || node.m || node.p.some(x => !x)) return;
    if (node.size === 1) { node.w = node.p[0]; return this.advance(node); }
    this.newMatch(node.p, node, false);
  }

  advance(node) {
    if (node.r === this.rounds.length - 1) {
      this.champion = node.w; this.phase = 'champ';
      if (this.tour?.humans >= 2) this.award(this.who(node.w), POINTS.champ, 'Выиграл отбор', 'champ');
      if (this.cup) this.finishCup();
      if (this.tour?.humans >= 2) for (const p of this.players.values()) if (p.fan === node.w) this.award(p, POINTS.fan, 'Угадал победителя отбора', 'fan');
      return;
    }
    const parent = this.rounds[node.r + 1][node.up];
    parent.p[node.slot] = node.w;
    this.tryStart(parent);
  }

  // ---------- матч ----------
  newMatch(ids, node, final) {
    const G = this.cur, now = Date.now();
    const ctx = {
      nick: id => this.nick(id),
      skill: id => { const p = this.who(id); return p?.bot ? p.skill : null; },
      online: id => this.live(this.who(id)),
    };
    const m = { id: rid(8), ids: [...ids], node, final, st: G.create([...ids], ctx, now), v: 0, bots: new Map(), done: false, round: final ? 'Финал со стримером' : this.roundName(node.r) };
    for (const id of ids) this.who(id).m = m.id;
    this.matches.set(m.id, m);
    if (node) node.m = m.id;
    return m;
  }

  act(actor, msg) {
    const p = this.who(actor), m = p && this.matches.get(p.m);
    if (!m || m.done || !msg || typeof msg !== 'object') return;
    if (this.cur.act(m.st, actor, msg, Date.now())) this.bump(m);
  }

  bump(m) {
    m.v++;
    this.dirtyM.add(m.id);
    if (m.st.over && !m.done) this.endMatch(m);
    this.changed();
  }

  endMatch(m) {
    m.done = true;
    const w = m.st.winner;
    const humans = m.ids.filter(id => id !== 'host' && !this.who(id)?.bot);
    if (m.final) {
      this.winner = w; this.phase = 'done';
      const cp = this.who(this.champion);
      if (this.tour?.humans >= 2) {
        this.award(cp, POINTS.final, 'Сыграл финал со стримером', 'final');
        if (w === this.champion) this.award(cp, POINTS.beat, 'Обыграл стримера', 'beat');
      }
      this.finishTour();
      return;
    }
    if (this.tour?.humans >= 2) for (const id of humans) { const p = this.who(id); if (!p.played) { p.played = true; this.award(p, POINTS.play, 'Участие в турнире', 'play'); } }
    if (humans.includes(w) && humans.length >= 2) this.award(this.who(w), POINTS.win, 'Победа в матче', 'win');
    for (const id of m.ids) if (id !== w) { const lp = this.who(id); if (lp) lp.out = true; }
    m.node.w = w;
    this.advance(m.node);
  }

  tick(now) {
    if (!this.cur) return;
    this.ticks++;
    const G = this.cur;
    for (const m of this.matches.values()) {
      if (m.done) continue;
      const st = m.st;
      let ch = false;
      for (const id of m.ids) {
        const p = this.who(id);
        if (p && !p.bot && !p.online && now - p.lastSeen > FORFEIT_MS && G.forfeit(st, id, now)) ch = true;
      }
      if (!st.over && G.tick(st, now)) ch = true;
      // за ботов и отвалившихся ходит сервер, с паузой
      if (!st.over) for (const id of G.waiting(st, now)) {
        const p = this.who(id);
        if (!p || (!p.bot && p.online)) continue;
        let b = m.bots.get(id);
        if (!b || b.v !== m.v) { b = { v: m.v, at: now + (p.bot ? BOT_MS * (0.6 + Math.random() * 0.8) : OFFLINE_TURN_MS) }; m.bots.set(id, b); }
        if (now < b.at) continue;
        if (G.auto(st, id, now, p.bot ? 'bot' : 'offline')) { ch = true; break; }
        b.at = Infinity;
      }
      if (ch) this.bump(m);
      if (G.realtime && (this.ticks % 2 === 0 || m.done)) this.sendRt(m, now);
    }
  }

  sendRt(m, now) {
    const s = JSON.stringify({ t: 'rt', m: m.id, ...this.cur.rt(m.st, now) });
    for (const c of this.conns) {
      const pid = c.role === 'host' ? 'host' : c.pid;
      if ((pid && m.ids.includes(pid)) || (m.final && c.spec) || c.look === m.id) c.raw(s);
    }
  }

  // ---------- что видят клиенты ----------
  stats() {
    const left = [...this.players.values()].filter(p => p.inB && !p.out).length;
    const live = [...this.matches.values()].filter(m => !m.final && !m.done).length;
    const ri = this.rounds ? this.rounds.findIndex(r => r.some(n => !n.w)) : -1;
    const online = [...this.players.values()].filter(p => this.live(p)).length;
    return {
      left, live, round: ri >= 0 ? this.roundName(ri) : null, roundsLeft: ri >= 0 ? this.rounds.length - ri : 0,
      total: this.rounds ? this.rounds.length : 0, plan: online >= 2 ? plan(online, this.G.group).length : 0,
    };
  }

  pub() {
    const now = Date.now(), G = this.G, fans = new Map();
    for (const p of this.players.values()) if (p.fan) fans.set(p.fan, (fans.get(p.fan) || 0) + 1);
    let fin = null;
    const fm = this.final && this.matches.get(this.final.m);
    if (fm) fin = { id: fm.id, ids: fm.ids, done: fm.done, view: G.view(fm.st, null, now), score: G.score(fm.st) };
    return {
      code: this.code, name: this.name, phase: this.phase, brand: this.brand || null, guests: this.guests, cup: this.cup,
      game: G.id, gname: G.name, group: G.group, rules: G.rules, games: LIST.filter(g => !OFF.has(g.id) || g.id === this.game),
      players: [...this.players.values()].map(p => ({ id: p.id, nick: p.nick, on: this.live(p), bot: !!p.bot, inB: p.inB, out: p.out, tw: !!p.uid, b: this.faces.get(p.uid)?.b || undefined, c: this.faces.get(p.uid)?.c || undefined, f: fans.get(p.id) })),
      acc: accounts, top: this.topNow(), points: POINTS,
      host: this.host.online,
      rounds: this.rounds && this.rounds.map((r, i) => ({ name: this.roundName(i), n: r.map(x => { const live = !!x.m && !this.matches.get(x.m)?.done; return { p: x.p, w: x.w, live, m: live ? x.m : undefined }; }) })),
      champion: this.champion, final: fin, winner: this.winner, stats: this.stats(),
    };
  }

  // у кого больше всего баллов среди тех, кто сейчас в турнире
  topNow() {
    return [...this.players.values()].filter(p => p.uid && this.bal.get(p.uid) > 0)
      .sort((a, b) => this.bal.get(b.uid) - this.bal.get(a.uid)).slice(0, 5)
      .map(p => ({ name: p.nick, avatar: p.avatar, pts: this.bal.get(p.uid), badge: this.faces.get(p.uid)?.b, clan: this.faces.get(p.uid)?.c }));
  }

  mview(m, id) {
    const G = this.cur;
    return {
      id: m.id, game: G.id, round: m.round, final: m.final, done: m.done,
      opp: m.ids.filter(x => x !== id).map(x => this.nick(x)), oppBot: m.ids.some(x => x !== id && this.who(x)?.bot),
      names: Object.fromEntries(m.ids.map(x => [x, this.nick(x)])),
      v: G.view(m.st, id, Date.now()), sum: G.summary ? G.summary(m.st, id) : '', wl: m.st.winner !== id ? this.winLine(m) : undefined,
    };
  }

  status(p) {
    const m = this.matches.get(p.m);
    if (m && !m.done) return 'match';
    if (this.phase === 'lobby') return 'lobby';
    if (!p.inB) return 'late';
    if (p.out) return 'out';
    if (this.winner === p.id) return 'won';
    if (this.champion === p.id) return this.phase === 'done' ? 'lostfinal' : 'champ';
    return 'wait';
  }

  you(conn) {
    if (conn.role === 'host') {
      const m = this.matches.get(this.host.m);
      return { role: 'host', match: m ? this.mview(m, 'host') : null };
    }
    if (conn.role !== 'player') return { role: 'watch' };
    const p = this.players.get(conn.pid);
    if (!p) return { role: 'watch' };
    const m = this.matches.get(p.m);
    const pts = p.uid ? { bal: this.bal.get(p.uid) ?? null, got: p.got || 0, last: p.last } : null;
    return { role: 'player', id: p.id, nick: p.nick, tw: !!p.uid, pts, fan: p.fan || null, st: this.status(p), match: m ? this.mview(m, p.id) : null };
  }

  // общая картина уходит всем, только когда она изменилась. Иначе только тем, чей матч сдвинулся
  flush() {
    this.dirty = false;
    const pub = JSON.stringify(this.pub());
    const all = pub !== this.lastPub;
    this.lastPub = pub;
    const looks = new Map();
    for (const c of this.conns) {
      if (c.look && this.dirtyM.has(c.look)) {
        const m = this.matches.get(c.look);
        if (m) { if (!looks.has(m.id)) looks.set(m.id, this.lookMsg(m)); c.raw(looks.get(m.id)); }
      }
      const pid = c.role === 'host' ? 'host' : c.pid, p = pid && this.who(pid);
      if (all || c.fresh) c.raw(`{"t":"state","pub":${pub},"you":${JSON.stringify(this.you(c))}}`);
      else if (p && this.dirtyM.has(p.m)) c.raw(`{"t":"you","you":${JSON.stringify(this.you(c))}}`);
      c.fresh = false;
    }
    this.dirtyM.clear();
  }
}
