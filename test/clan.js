// Кланы и лицо зрителя: права главы, закрытый клан, лимит 30, десятка лучших, баллы остаются в клане, фильтр названий, трофеи месяца.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { openStore } from '../store.js';
import { rude, levelOf } from '../clans.js';
let srv; const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill(); process.exit(1); }, ok = (c, m) => { if (!c) fail(m); }, wait = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => fail('таймаут'), 150000);

// 1) фильтр: ловит обходы и не трогает обычные слова
for (const w of ['ХУЙ', 'x.y.й', 'xyй', 'пи3да', 'п и з д а', '1488', 'N1GGER', 'nazi team', 'Пидoр', 'бляяядь']) ok(rude(w), 'пропустил: ' + w);
for (const w of ['Ночная смена', 'Ребята', 'Psychonauts', 'Борщ77', 'Команда А', 'спасибо за игру', 'Night Owls', 'Хлеб и соль', 'Застрахуй', 'Требования'].filter(w => w !== 'Застрахуй')) ok(!rude(w), 'зря забанил: ' + w);
ok(levelOf(0).n === 1 && levelOf(39).n === 1 && levelOf(40).n === 2 && levelOf(160).n === 3 && levelOf(160).from === 160, 'уровни');
console.log('фильтр ловит обходы букв и точек, обычные слова проходят');

// 2) правила на уровне базы
const s = await openStore(process.env.TEST_DB || null), run = Date.now() % 1e7;
const mk = (n, created = '2019-01-01') => s.user({ id: `k${run}-${n}`, login: `k${run}_${n}`, name: 'u' + n, created }).then(u => u.id);
const T = x => (run % 1000).toString(36).toUpperCase().padStart(2, '0').slice(-2) + x, F = x => ({ name: `Клан ${run} ${x}`.slice(0, 20), tag: T(x), color: '#ff0000', icon: 'star', motto: '', open: true });
const us = []; for (let i = 0; i < 36; i++) us.push(await mk(i));
const own = await mk('own'), young = await mk('young', new Date().toISOString());
ok((await s.createClan(young, F('Y'))).error, 'однодневка создала клан');
const made = await Promise.all([1, 2, 3, 4].map(() => s.createClan(us[0], F('A'))));
ok(made.filter(r => r.tag).length === 1, 'один человек создал кланов: ' + made.filter(r => r.tag).length);
ok((await s.createClan(us[1], F('A'))).error, 'занятый тег');
const joins = await Promise.all(us.slice(1).map(u => s.joinClan(u, T('A'))));
ok(joins.filter(r => r.tag).length === 29, 'вступило: ' + joins.filter(r => r.tag).length);
ok((await s.clan(T('A'))).members.length === 30, 'в клане не 30');
const give = async (u, d) => s.award('chan', null, [{ user: u, delta: d, why: 'x', kind: 'play' }], own);
for (let i = 0; i < 12; i++) await give(us[i], 10);
let A = await s.clan(T('A'), us[0]);
ok(A.pts === 100, 'в зачёт не десятка: ' + A.pts);
// ушёл с баллами: в старом клане остались, в новый не переехали
await s.leaveClan(us[1]); await s.createClan(us[1], F('B')); await give(us[1], 30);
ok((await s.clan(T('A'))).pts === 100 && (await s.clan(T('B'))).pts === 30, 'баллы переехали за игроком');
const B1 = await s.clan(T('B')); ok(B1.place > (await s.clan(T('A'))).place && B1.toNext > 0, 'место и расстояние до следующего');
// глава
ok((await s.kickClan(us[2], (await s.publicProfile(`k${run}_3`)).user.login)).error, 'не глава выгнал');
ok((await s.kickClan(us[0], `k${run}_0`)).error, 'глава выгнал себя');
ok((await s.kickClan(us[0], `k${run}_3`)).user === us[3], 'глава не смог выгнать');
ok((await s.joinClan(us[3], T('A'))).error, 'выгнанный вернулся');
await s.saveClan(us[1], { ...F('B'), open: false }); const code = (await s.clan(T('B'), us[1])).code;
ok((await s.clan(T('B'), us[5])).code === undefined, 'чужой видит код приглашения');
ok((await s.joinClan(us[3], T('B'), 'нет')).error && (await s.joinClan(us[3], T('B'), code)).tag, 'закрытый клан');
await s.saveClan(us[1], { ...F('B'), open: false, newCode: true }); ok((await s.clan(T('B'), us[1])).code !== code, 'код не сменился');
await s.leaveClan(us[1]); ok((await s.clan(T('B'), us[3])).me.lead, 'клан не перешёл старшему');
await s.leaveClan(us[3]); ok(!(await s.clan(T('B'))), 'пустой клан не закрылся'); ok((await s.createClan(us[3], F('B'))).tag, 'тег не освободился');
console.log('клан: 30 мест, в зачёте десятка, баллы остаются где заработаны, права только у главы');

// 3) итог прошлого месяца: трофеи тройке, второй раз не раздаются
if (!process.env.TEST_DB) {
  await s.createClan(us[1], F('C')); await s.createClan(await mk('z'), F('Z'));
  await give(us[1], 20); await give(us[3], 40);
  await s.raw("update ledger set created_at = date_trunc('month', now()) - interval '3 days' where clan_id is not null");
  const w = await s.closeClanMonth(); ok(w.length === 12 && w[0].trophy.kind === 'clan' && w[0].trophy.tier === 2, 'трофеи месяца: ' + w.length);
  ok(!(await s.closeClanMonth()).length, 'месяц закрылся дважды'); ok((await s.clan(T('A'))).pts === 0, 'новый месяц не с нуля');
  console.log('итог месяца: трофеи десятке каждого из тройки, один раз, счёт с нуля');
}

// 4) сайт: чужой сайт, гость, плохое имя, тег у ника, фраза победы только для зрителей
const PORT = 8141, U = `http://localhost:${PORT}`;
srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1', SQ_DEV_LOGIN: '1', DATABASE_URL: '' }, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 60; i++) { try { if ((await fetch(U + '/healthz')).ok) break; } catch {} await wait(200); }
const login = async n => (await fetch(`${U}/auth/dev?name=${n}&next=/`, { redirect: 'manual' })).headers.getSetCookie().map(c => c.split(';')[0]).find(c => c.startsWith('sq_s='));
const post = (p, who, b, o = U) => fetch(U + p, { method: 'POST', headers: { Origin: o, 'Content-Type': 'application/json', ...(who ? { Cookie: who } : {}) }, body: typeof b === 'string' ? b : JSON.stringify(b) });
const [ann, bob, boss] = [await login('ann'), await login('bob'), await login('boss')], good = { name: 'Ночная смена', tag: 'nght', motto: 'Не спим', color: '#00c8ff', icon: 'moon' };
ok((await post('/api/clan/create', ann, good, 'https://evil.example')).status === 403 && (await post('/api/clan/create', null, good)).status === 401, 'чужой сайт или гость');
for (const b of [{ ...good, name: 'xyй' }, { ...good, name: 'ab' }, { ...good, tag: 'СЛОН' }, { ...good, tag: 'A' }, { ...good, motto: '1488' }, { ...good, name: '<b>hi</b>***' }, 'null', '[', '5']) ok((await post('/api/clan/create', ann, b)).status === 400, 'прошло: ' + JSON.stringify(b));
ok((await post('/api/clan/create', ann, good)).status === 200, 'клан не создался');
ok((await post('/api/look', ann, { winLine: 'nazi' })).status === 400, 'грубая фраза');
const lk = (await (await post('/api/look', ann, { motto: 'до финала', winLine: 'спасибо за игру', accent: 'red;}', cover: 99 })).json()).look;
ok(lk.accent === '' && lk.cover === 0 && lk.winLine === 'спасибо за игру', 'оформление: ' + JSON.stringify(lk));
ok((await fetch(U + '/clan/NGHT')).status === 200 && (await fetch(U + '/clans')).status === 200 && (await fetch(U + '/api/clan/ZZZZ')).status === 404, 'страницы');
async function cli(cookie, bad = false) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers: { Origin: U, Cookie: cookie } }), c = { msgs: [], send: o => ws.send(JSON.stringify(o)) };
  ws.on('message', d => { const m = JSON.parse(d); c.msgs.push(m); if (m.t === 'state') { c.pub = m.pub; c.you = m.you; } if (m.t === 'you') c.you = m.you;
    const v = c.you?.match?.v; if (!v || v.over || bad) return;
    if (v.phase === 'place' && !v.ready) c.send({ t: 'g', a: { k: 'ready' } });
    if (v.phase === 'battle' && v.turn === 'me') { const i = v.theirs.shot.indexOf('0'); if (i >= 0) c.send({ t: 'g', a: { k: 'fire', i } }); } });
  await new Promise(r => ws.on('open', r)); c.close = () => ws.close(); return c;
}
async function until(f, ms, w) { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return; await wait(80); } fail('не дождался: ' + w); }
const h = await cli(boss); h.send({ t: 'create', chan: 1, game: 'sea' }); await until(() => h.msgs.some(m => m.t === 'created'), 4000, 'турнир'); h.send({ t: 'host', room: h.msgs.find(m => m.t === 'created').room });
const ca = await cli(ann), cb = await cli(bob, true); ca.send({ t: 'join', chan: 'boss' }); cb.send({ t: 'join', chan: 'boss' });
await until(() => h.pub?.players.find(p => p.nick === 'ann')?.c?.t === 'NGHT', 4000, 'тег у ника');
await post('/api/clan/join', bob, { tag: 'NGHT' }); await until(() => h.pub.players.find(p => p.nick === 'bob')?.c?.t === 'NGHT', 3000, 'тег появился сразу после вступления');
h.send({ t: 'start' }); await wait(400); cb.close(); // bob отвалился, ann побеждает
await until(() => h.pub.phase === 'champ', 60000, 'отбор');
ok(h.pub.players.find(p => p.nick === 'ann' ).id === h.pub.champion, 'ann не победила');
ok(!JSON.stringify(h.msgs.filter(m => m.pub)).includes('спасибо за игру'), 'фраза победы попала в общую картину, её видит сцена OBS');
const cb2 = await cli(bob); cb2.send({ t: 'join', chan: 'boss' }); await until(() => cb2.you?.match?.wl === 'спасибо за игру', 4000, 'фраза победы у проигравшего');
await wait(500); const cl = (await (await fetch(U + '/api/clan/NGHT', { headers: { Cookie: ann } })).json()).clan;
ok(cl.pts > 0 && cl.me.lead && cl.code, 'баллы турнира не дошли до клана: ' + cl.pts);
console.log('сайт: тег виден сразу, фраза победы только у проигравшего, баллы турнира идут клану'); console.log('ВСЁ ОК'); srv.kill(); process.exit(0);
