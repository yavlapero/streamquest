// Обменный пункт: вещи не появляются из воздуха и не пропадают, одно и то же не забрать дважды, секрет не выдаёт себя, лимиты держат, после удаления чисто.
import { spawn } from 'node:child_process';
import { openStore } from '../store.js';
import { SWAP, GOODS, dealerDeals, dayNo } from '../swap.js';
let srv; const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill('SIGKILL'); process.exit(1); }, ok = (c, m) => { if (!c) fail(m); }, wait = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => fail('таймаут'), 120000);

// 1. меняла: каждый день три честных предложения, секретного и легендарного не даёт
const g = k => GOODS.find(i => i.key === k), kinds = new Set();
for (let d = 20000; d < 20400; d++) { const l = dealerDeals(d); ok(l.length === 3 && l.every(x => x.give !== x.get && g(x.give) && g(x.get) && !g(x.get).secret && g(x.get).tier < 4), 'меняла ошибся в день ' + d); kinds.add(JSON.stringify(l)); } ok(kinds.size >= 10, 'меняла повторяется: ' + kinds.size);

// 2. база
const s = await openStore(process.env.TEST_DB || null), run = Date.now() % 1e8;
const mk = (n, created = '2019-01-01') => s.user({ id: `s${run}${n}`, login: n + run, name: n, created }).then(u => u.id), day = dayNo();
const boss = async u => { for (let n = 1; n <= 4; n++) await s.trekWin(u, n, 80, `b${run}.${u}.${n}`, 1e6, false); };
const bait = async (u, r, n) => { for (let i = 0; i < n; i++) { await s.fish(u, r); s.raw ? await s.raw(`update lake set until = now() - interval '1 minute' where user_id = ${u}`) : 0; await s.fish(u, r); } };
if (s.raw) {
  const [a, b, c, y, z] = [await mk('anna'), await mk('boris'), await mk('vera'), await mk('young', new Date().toISOString()), await mk('zero')]; for (const u of [a, b, c, y]) await boss(u);
  await bait(a, 0, 6); await bait(b, 0.7, 2); await bait(b, 0.3, 1); await bait(c, 0.9999, 1); await bait(z, 0, 2); await bait(y, 0, 1);
  const it = async u => (await s.mapMe(u)).items, sum = async () => { let t = 0; for (const u of [a, b, c]) t += Object.entries(await it(u)).filter(([k]) => k !== 'key').reduce((x, [, n]) => x + n, 0); for (const o of (await s.swapList()).open) t += o.give_n; return t; };
  ok((await it(a)).plotva === 6 && (await it(b)).pike === 2 && (await it(c)).watcher === 1, 'улов: ' + JSON.stringify([await it(a), await it(b), await it(c)])); const total = await sum();
  const P = (u, give, giveN, want, wantN) => s.swapPost(u, { give, giveN, want, wantN });
  ok(/недели/.test((await P(y, 'plotva', 1, 'pike', 1)).error) && /Боцмана/.test((await P(z, 'plotva', 1, 'pike', 1)).error), 'новичок меняется с людьми');
  ok((await P(a, 'plotva', 7, 'pike', 1)).error && /не видел/.test((await P(a, 'plotva', 1, 'watcher', 1)).error), 'выставил то, чего нет, или узнал секрет');
  const o1 = (await P(a, 'plotva', 4, 'pike', 1)).id; ok(o1 && (await it(a)).plotva === 2, 'вещь не ушла под прилавок'); ok((await P(a, 'plotva', 3, 'okun', 1)).error, 'пообещал одно двоим');
  ok(/твоё/.test((await s.swapTake(a, o1)).error) && /столько нет/.test((await s.swapTake(c, o1)).error), 'взял своё или без оплаты');
  const two = await Promise.all([s.swapTake(b, o1), s.swapTake(b, o1), s.swapTake(b, o1)]); ok(two.filter(r => r.got === 'plotva' && r.n === 4).length === 1, 'обмен прошёл дважды');
  ok((await it(b)).plotva === 4 && (await it(b)).pike === 1 && await sum() === total, 'вещи не сошлись');
  const ma = await s.mapMe(a); ok(ma.swaps === 1, 'хозяин не узнал'); const f = (await s.swapMe(a, day)).fresh; ok(f.length === 1 && f[0].name === 'boris' && f[0].want === 'pike' && !(await s.swapMe(a, day)).fresh.length, 'новость показана не один раз');
  const o2 = (await P(a, 'pike', 1, 'plotva', 1)).id; ok((await s.swapCancel(b, o2)).error && (await s.swapCancel(a, o2)).ok && (await s.swapCancel(a, o2)).error && (await it(a)).pike === 1, 'снятие'); ok((await s.swapTake(b, o2)).error, 'взял снятое');
  const o3 = (await P(a, 'plotva', 1, 'okun', 1)).id; await s.raw(`update swaps set at = now() - interval '8 days' where id = ${o3}`); ok(await s.swapSweep() === 1 && (await it(a)).plotva === 2 && await sum() === total, 'просроченное не вернулось'); ok((await s.swapMe(a, day)).fresh.length === 1, 'не сказали, что срок вышел');
  await bait(a, 0, 12); for (let i = 0; i < SWAP.open; i++) ok((await P(a, 'plotva', 1, 'okun', 1)).id, 'пять предложений'); ok(/прилавке/.test((await P(a, 'plotva', 1, 'okun', 1)).error), 'лимит предложений');
  await bait(b, 0.3, 6); const mine = (await s.swapList()).open.filter(o => o.user_id === a).map(o => o.id); const rs = []; for (const id of mine) rs.push(await s.swapTake(b, id)); ok(rs.filter(r => r.got).length === SWAP.pair - 1 && /хватит/.test(rs.at(-1).error), 'лимит на пару: ' + JSON.stringify(rs));
  // достижения: выменянное не считается пойманным, но собирает озеро
  const bag = await s.bag(a); ok(bag.achs.find(x => x.key === 'deal1').got, 'нет «По рукам»'); ok(bag.achs.find(x => x.key === 'fish5').have === 1 && bag.achs.find(x => x.key === 'pond').have === 3, 'выменянное посчитано пойманным: ' + JSON.stringify(bag.achs.filter(x => /fish5|pond/.test(x.key))));
  // меняла: раз в день, без товара попытка не сгорает
  const d = dealerDeals(day)[1], r = { plotva: 0, okun: 0.3, boot: 0.6 }[d.give], n0 = await mk('dora'); ok(/столько нет/.test((await s.swapDealer(n0, 1, day)).error), 'меняла отдал даром'); await bait(n0, r, 9); ok((await s.swapDealer(n0, 1, day)).got === d.get && /уже/.test((await s.swapDealer(n0, 1, day)).error) && (await s.swapDealer(n0, 1, day + 1)) , 'меняла'); ok((await it(n0))[d.give] <= 5 && (await it(n0))[d.get] >= 1, 'меняла обсчитал');
  // удаление
  const ex = await s.exportMe(a); ok(ex.swaps.length >= 3, 'выгрузка'); await s.erase(a); const L = await s.swapList(); ok(!L.open.some(o => o.user_id === a) && !L.done.length, 'следы удалённого');
}

// 3. сервер
srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: '8166', SQ_DEV_LOGIN: '1', SQ_FISH_MIN: '0', DATABASE_URL: '', TWITCH_CLIENT_ID: 'x', TWITCH_CLIENT_SECRET: 'y' }, stdio: ['ignore', 'pipe', 'inherit'] });
const B = 'http://localhost:8166'; for (let i = 0; i < 60; i++) { await wait(300); if (await fetch(B + '/healthz').then(r => r.ok, () => false)) break; } await wait(1500);
const login = async n => { const r = await fetch(`${B}/auth/dev?name=${n}&next=/`, { redirect: 'manual' }); return r.headers.getSetCookie().map(x => x.split(';')[0]).join('; '); };
const J = async (p, ck, body, or = B) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { ...(ck ? { Cookie: ck } : {}), ...(body ? { 'Content-Type': 'application/json', Origin: or } : {}) }, body: body && JSON.stringify(body) }); return { st: r.status, j: await r.json().catch(() => null) }; };
const ck = await login('anna'), guest = (await J('/api/swap')).j; ok(guest.me === null && guest.dealer.length === 3 && guest.goods.length === 7 && !JSON.stringify(guest).includes('watcher'), 'гость или секрет: ' + JSON.stringify(guest).slice(0, 300));
ok((await J('/api/swap/dealer', null, { slot: 0 })).st === 401 && (await J('/api/swap/dealer', ck, { slot: 0 }, 'https://evil.example')).st === 403, 'чужой запрос прошёл');
for (const b of [{ give: 'key', giveN: 1, want: 'pike', wantN: 1 }, { give: 'plotva', giveN: -1, want: 'pike', wantN: 1 }, { give: 'plotva', giveN: 1.5, want: 'pike', wantN: 1 }, { give: 'plotva', giveN: 1, want: 'plotva', wantN: 1 }, { give: 'plotva', giveN: 99, want: 'pike', wantN: 1 }, null]) ok((await J('/api/swap/post', ck, b || 'x')).st === 400, 'битое предложение принято: ' + JSON.stringify(b));
for (const b of [{ slot: 3 }, { slot: '0' }, {}]) ok((await J('/api/swap/dealer', ck, b)).st === 400, 'битый меняла'); ok((await J('/api/swap/take', ck, { id: 1 })).st === 409, 'взял пустоту');
ok((await fetch(B + '/swap')).status === 200, 'страницы нет');
console.log('обменный пункт работает, вещи не двоятся и не пропадают\nВСЁ ОК'); srv.kill('SIGKILL'); process.exit(0);
