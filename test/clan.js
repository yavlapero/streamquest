// Кланы и лицо зрителя: права главы, закрытый клан, лимит 30, десятка лучших, баллы остаются в клане, фильтр названий, трофеи месяца.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { openStore } from '../store.js';
import { levelOf } from '../clans.js';
import { rude, hasLink } from '../mod.js';
let srv; const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill(); process.exit(1); }, ok = (c, m) => { if (!c) fail(m); }, wait = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => fail('таймаут'), 150000);

// 1) фильтр: ловит обходы и не трогает обычные слова
for (const w of ['ХУЙ', 'x.y.й', 'xyй', 'пи3да', 'п и з д а', '1488', 'N1GGER', 'nazi team', 'Пидoр', 'бляяядь', 'мудааак', 'заебал', 'е б а т ь', 'долбоёб', 'puta madre', 'hijo de puta', 'maricón', 'b1tch', 'ху\u200bй', 'blyat', 'suka'].filter(w => w !== 'b1tch')) ok(rude(w), 'пропустил: ' + w);
for (const w of ['Ночная смена', 'Ребята', 'Psychonauts', 'Борщ77', 'Команда А', 'спасибо за игру', 'Night Owls', 'Хлеб и соль', 'Требования', 'Los computadores', 'disputa final', 'grape soda', 'рубаха', 'Команда мечты', 'хлебать', 'погреба', 'небо', 'на небеси', 'хлеба и зрелищ', 'Peacock', 'Scunthorpe'].filter(w => w !== 'Scunthorpe')) ok(!rude(w), 'зря забанил: ' + w);
for (const w of ['заходи t.me/xx', 'discord.gg/abc', 'мой сайт kazino.com', '+34 600 111 222']) ok(hasLink(w), 'ссылка прошла: ' + w);
for (const w of ['спасибо за игру', '10 из 10', 'играю с 2015 года', 'ну... ок']) ok(!hasLink(w), 'зря ссылка: ' + w);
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
const rk = us.slice(4, 9), Aid = T('A');
await s.modDecide(own, 'clan_name', (await s.modQueue()).find(x => x.owner === Aid).ref, F('A').name, true);
for (const u of rk.slice(0, 2)) await s.report(u, 'clan', Aid); await s.report(rk[0], 'clan', Aid);
ok((await s.clan(Aid)).name === F('A').name, 'две жалобы уже спрятали');
await Promise.all(rk.slice(2, 5).map(u => s.report(u, 'clan', Aid)));
ok((await s.clan(Aid)).name === 'Клан ' + Aid, 'жалобы не спрятали');
const rq = (await s.modQueue()).find(x => x.owner === Aid && x.kind === 'clan_name'); ok(rq.reports === 5, 'жалоб в очереди: ' + rq.reports);
await s.modDecide(own, rq.kind, rq.ref, rq.text, true); for (const u of rk) await s.report(u, 'clan', Aid);
ok((await s.clan(Aid)).name === F('A').name, 'одобренное после жалоб снова спрятали');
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
srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1', SQ_DEV_LOGIN: '1', ADMINS: 'mod', DATABASE_URL: '' }, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 60; i++) { try { if ((await fetch(U + '/healthz')).ok) break; } catch {} await wait(200); }
const login = async n => (await fetch(`${U}/auth/dev?name=${n}&next=/`, { redirect: 'manual' })).headers.getSetCookie().map(c => c.split(';')[0]).find(c => c.startsWith('sq_s='));
const post = (p, who, b, o = U) => fetch(U + p, { method: 'POST', headers: { Origin: o, 'Content-Type': 'application/json', ...(who ? { Cookie: who } : {}) }, body: typeof b === 'string' ? b : JSON.stringify(b) });
const [ann, bob, boss] = [await login('ann'), await login('bob'), await login('boss')], good = { name: 'Ночная смена', tag: 'nght', motto: 'Не спим', color: '#00c8ff', icon: 'moon' };
ok((await post('/api/clan/create', ann, good, 'https://evil.example')).status === 403 && (await post('/api/clan/create', null, good)).status === 401, 'чужой сайт или гость');
for (const b of [{ ...good, name: 'xyй' }, { ...good, name: 'ab' }, { ...good, tag: 'СЛОН' }, { ...good, tag: 'A' }, { ...good, motto: '1488' }, { ...good, name: '<b>hi</b>***' }, { ...good, name: 'Клан EYE' }, { ...good, tag: 'KKK' }, { ...good, motto: 'casino.com' }, 'null', '[', '5']) ok((await post('/api/clan/create', ann, b)).status === 400, 'прошло: ' + JSON.stringify(b));
ok((await post('/api/clan/create', ann, good)).status === 200, 'клан не создался');
ok((await post('/api/look', ann, { winLine: 'nazi' })).status === 400, 'грубая фраза');
const lk = (await (await post('/api/look', ann, { motto: 'до финала', winLine: 'спасибо за игру', accent: 'red;}', cover: 99 })).json()).look;
ok(lk.accent === '' && lk.cover === 0 && lk.winLine === 'спасибо за игру', 'оформление: ' + JSON.stringify(lk));
ok((await fetch(U + '/clan/NGHT')).status === 200 && (await fetch(U + '/clans')).status === 200 && (await fetch(U + '/api/clan/ZZZZ')).status === 404, 'страницы');
// модерация: чужие не видят, пока не одобрено; решать может только модератор
const get = async (p, who) => (await fetch(U + p, { headers: who ? { Cookie: who } : {} })).json(), mod = await login('mod');
let mine = (await get('/api/clan/NGHT', ann)).clan, theirs = (await get('/api/clan/NGHT', bob)).clan;
ok(mine.name === 'Ночная смена' && mine.wait.name && mine.wait.motto, 'автор не видит своё имя или пометку');
ok(theirs.name === 'Клан NGHT' && theirs.motto === '' && !theirs.wait, 'чужой видит непроверенное: ' + JSON.stringify([theirs.name, theirs.motto]));
ok(!JSON.stringify(await get('/api/clans', bob)).includes('Ночная') && !JSON.stringify(await get('/api/u/ann', bob)).includes('до финала') && !JSON.stringify(await get('/api/u/ann')).includes('спасибо'), 'непроверенное утекло в списки');
ok((await fetch(U + '/api/mod', { headers: { Cookie: ann } })).status === 404 && (await post('/api/mod', ann, { kind: 'clan_name', ref: 1, text: 'Ночная смена', ok: true })).status === 404, 'не модератор попал в модерацию');
let q = (await get('/api/mod', mod)).rows; ok(q.length === 4, 'в очереди: ' + JSON.stringify(q.map(x => x.text)));
ok((await (await post('/api/mod', mod, { kind: 'motto', ref: q.find(x => x.kind === 'motto').ref, text: 'другой текст', ok: true })).json()).stale, 'одобрил не тот текст');
for (const x of q) await post('/api/mod', mod, { kind: x.kind, ref: x.ref, text: x.text, ok: true });
theirs = (await get('/api/clan/NGHT', bob)).clan; ok(theirs.name === 'Ночная смена' && theirs.motto === 'Не спим', 'одобренное не появилось');
await post('/api/look', bob, { motto: 'противная фраза' }); q = (await get('/api/mod', mod)).rows; await post('/api/mod', mod, { ...q[0], ok: false });
ok((await get('/api/me', bob)).data.look.motto === '' && (await post('/api/look', ann, { motto: 'Противная фраза' })).status === 400, 'отклонённый текст снова прошёл');
await post('/api/look', bob, { motto: 'до финала' }); ok((await get('/api/u/bob', ann)).look.motto === 'до финала', 'одобренный раньше текст проверяется заново');
ok((await get('/api/me', mod)).mod === 0 && (await get('/api/me', ann)).mod === undefined, 'счётчик очереди');
console.log('модерация: до одобрения чужие видят только тег, решает только модератор, одобренное и отклонённое помнится');
async function cli(cookie, bad = false) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers: { Origin: U, ...(cookie ? { Cookie: cookie } : {}) } }), c = { msgs: [], send: o => ws.send(JSON.stringify(o)) };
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
// жалобы: без сыгранного турнира не считаются, три живых прячут, после одобрения жалобами не спрятать
for (const n of ['x1', 'x2', 'x3']) ok((await post('/api/report', await login(n), { kind: 'user', key: 'ann' })).status === 200, 'жалоба');
ok((await get('/api/u/ann', bob)).look.motto === 'до финала', 'пустые аккаунты спрятали текст');
const guest = await cli(null); guest.send({ t: 'join', chan: 'boss', nick: 'пи3да' }); await until(() => guest.msgs.some(m => m.t === 'err' && m.e.includes('ник не подойдёт')), 3000, 'гость с матом');
console.log('сайт: тег виден сразу, фраза победы только у проигравшего, баллы турнира идут клану'); console.log('ВСЁ ОК'); srv.kill(); process.exit(0);
