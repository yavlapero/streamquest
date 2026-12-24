// Гонки на настоящем Postgres: TEST_DB=postgres://… node test/race.js. Пропусков и номеров не больше лимита, сколько бы запросов ни пришло разом.
import { openStore } from '../store.js';
if (!process.env.TEST_DB) { console.log('нет TEST_DB, пропускаю'); process.exit(0); }
const ok = (c, m) => { if (!c) { console.error('ПРОВАЛ:', m); process.exit(1); } };
const s = await openStore(process.env.TEST_DB), tag = Date.now();
const mk = n => s.user({ id: `r${tag}-${n}`, login: `r${tag % 1e6}_${n}`, name: 'r' + n, created: '2019-01-01' });
const owner = (await mk('own')).id, us = [];
for (let i = 0; i < 60; i++) us.push((await mk(i)).id);
const cups = await Promise.all(Array.from({ length: 6 }, () => s.saveCup(owner, { title: 'Гонка', prize: '', icon: 'cup', startsAt: new Date(Date.now() + 9e8).toISOString(), slots: 16, minutes: 1, points: null, win: true })));
ok(cups.filter(Boolean).length === 1, 'создалось кубков: ' + cups.filter(Boolean).length);
const cup = cups.find(Boolean);
const got = (await Promise.all([...us.map(u => s.passWin(owner, u)), ...us.map(u => s.passWin(owner, u)), s.addMinutes(owner, us, null), s.addMinutes(owner, us, null)])).flat();
ok(got.length === 16 && new Set(got.map(g => g.no)).size === 16 && new Set(got.map(g => g.user)).size === 16, 'пропусков: ' + got.length);
const pio = (await Promise.all(us.map(u => s.pioneers(owner, [u])))).flat();
ok(pio.length === 30 && new Set(pio.map(g => g.trophy.no)).size === 30, 'первопроходцев: ' + pio.length);
const beat = (await Promise.all(us.map(u => s.beatTrophy(owner, u, 20)))).flat();
ok(beat.length === 10 && beat.every(b => b.trophy.tier === 3), 'гроз: ' + beat.length);
const played = got.map(g => g.user), fin = (await Promise.all([1, 2, 3].map(i => s.finishCup(cup, played[i], played)))).filter(x => x.length);
ok(fin.length === 1 && fin[0].length === 17, 'кубок закрылся дважды');
await Promise.all([1, 2, 3, 4].map(() => s.openSeason(owner)));
ok((await s.season(owner)).n === 1, 'сезонов больше одного');
const big = Array.from({ length: 3000 }, (_, i) => i); const many = [];
for (let i = 0; i < big.length; i += 100) many.push(...(await Promise.all(big.slice(i, i + 100).map(n => mk('b' + n)))).map(u => u.id));
const t0 = Date.now(); await s.addMinutes(owner, many, 30); const ms = Date.now() - t0;
ok(ms < 1500, 'минута для 3000 зрителей: ' + ms + ' мс');
console.log(`гонки: кубок один, пропусков 16 из 122 попыток, номера не повторяются; минута просмотра для 3000 зрителей ${ms} мс`);
console.log('ВСЁ ОК'); process.exit(0);
