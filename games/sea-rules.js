// Правила морского боя: поле 8×8, корабли 4, 3, 2, 2, 1, 1, касаться нельзя даже углами.
// Попал — стреляешь ещё. Потопил — клетки вокруг корабля открываются сами.
export const N = 8;
export const FLEET = [4, 3, 2, 2, 1, 1];
export const SHIPS = FLEET.length;

const rnd = n => Math.floor(Math.random() * n);
const xy = i => [i % N, Math.floor(i / N)];
const inb = (x, y) => x >= 0 && x < N && y >= 0 && y < N;

export function near(i) {
  const [x, y] = xy(i), r = [];
  for (let dy = -1; dy < 2; dy++)
    for (let dx = -1; dx < 2; dx++)
      if ((dx || dy) && inb(x + dx, y + dy)) r.push((y + dy) * N + x + dx);
  return r;
}

function cross(i) {
  const [x, y] = xy(i);
  return [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([a, b]) => inb(a, b)).map(([a, b]) => b * N + a);
}

// случайная расстановка флота
export function fleet() {
  for (;;) {
    const g = new Int8Array(N * N).fill(-1), ships = [];
    for (const len of FLEET) {
      for (let t = 0; t < 300; t++) {
        const h = Math.random() < 0.5;
        const x = rnd(h ? N - len + 1 : N), y = rnd(h ? N : N - len + 1);
        const cells = Array.from({ length: len }, (_, k) => (h ? y * N + x + k : (y + k) * N + x));
        if (cells.every(c => g[c] < 0 && near(c).every(n => g[n] < 0))) {
          cells.forEach(c => (g[c] = ships.length));
          ships.push({ cells, hits: 0 });
          break;
        }
      }
    }
    if (ships.length === SHIPS) return { g, ships, shot: new Uint8Array(N * N), alive: SHIPS };
  }
}

// shot: 0 не стреляли, 1 мимо, 2 ранил, 3 убит
export function fire(b, i) {
  if (!Number.isInteger(i) || i < 0 || i >= N * N || b.shot[i]) return null;
  const s = b.g[i];
  if (s < 0) { b.shot[i] = 1; return 'miss'; }
  const sh = b.ships[s];
  b.shot[i] = 2;
  if (++sh.hits < sh.cells.length) return 'hit';
  sh.cells.forEach(c => { b.shot[c] = 3; near(c).forEach(n => { if (!b.shot[n]) b.shot[n] = 1; }); });
  b.alive--;
  return 'sunk';
}

export const freeCells = b => [...b.shot.keys()].filter(i => !b.shot[i]);

// бот: добивает раненый корабль, иначе бьёт в шахматку. skill = доля ошибок, 0 играет чисто
export function pick(b, skill) {
  const idx = [...b.shot.keys()], free = idx.filter(i => !b.shot[i]), hits = idx.filter(i => b.shot[i] === 2);
  if (hits.length && Math.random() > skill) {
    const comp = [hits[0]], seen = new Set(comp);
    for (let k = 0; k < comp.length; k++)
      for (const n of cross(comp[k])) if (b.shot[n] === 2 && !seen.has(n)) { seen.add(n); comp.push(n); }
    let cand;
    if (comp.length > 1) {
      const row = xy(comp[0])[1] === xy(comp[1])[1];
      const s = [...comp].sort((a, c) => a - c), [lx, ly] = xy(s[0]), [hx, hy] = xy(s[s.length - 1]);
      cand = (row ? [[lx - 1, ly], [hx + 1, hy]] : [[lx, ly - 1], [hx, hy + 1]])
        .filter(([a, c]) => inb(a, c)).map(([a, c]) => c * N + a).filter(i => !b.shot[i]);
    } else cand = cross(comp[0]).filter(i => !b.shot[i]);
    if (cand.length) return cand[rnd(cand.length)];
  }
  const par = free.filter(i => { const [x, y] = xy(i); return (x + y) % 2 === 0; });
  const pool = Math.random() > skill && par.length ? par : free;
  return pool[rnd(pool.length)];
}

export const shotStr = b => Array.from(b.shot).join('');
export const tally = b => b.ships.map(s => [s.cells.length, s.hits === s.cells.length ? 1 : 0]);
