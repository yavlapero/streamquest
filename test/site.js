// Обещания из правил: страницы на трёх языках, выгрузка, удаление аккаунта, отказ с причиной, обращения, сроки хранения, ничего чужого без спроса.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { openStore } from '../store.js';
let srv; const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill(); process.exit(1); }, ok = (c, m) => { if (!c) fail(m); }, wait = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => fail('таймаут'), 120000);

// 1) страницы не ходят в чужие сервисы сами
for (const f of fs.readdirSync('public').filter(x => /\.(html|css)$/.test(x))) { const s = fs.readFileSync('public/' + f, 'utf8'); ok(!/fonts\.g|googleapis|gstatic|cdn\.|<script[^>]+src="https?:/.test(s), 'внешний ресурс в ' + f); }
// 2) тексты: одинаковая структура на трёх языках, ссылки ведут на существующие страницы
for (const d of ['help', 'rules', 'privacy']) {
  const [ru, en, es] = ['ru', 'en', 'es'].map(l => fs.readFileSync(`docs/${d}.${l}.md`, 'utf8')), shape = t => t.split('\n').filter(l => l.trim()).map(l => (l.match(/^(#+|-)/) || ['p'])[0]).join(' ');
  ok(shape(ru) === shape(en) && shape(en) === shape(es), 'структура разная: ' + d);
  ok(!/[а-яё]/i.test(en + es), 'русский текст в переводе: ' + d);
  for (const m of (ru + en + es).matchAll(/\]\((\/[^)#]*)/g)) ok(['/help', '/rules', '/privacy', '/contact', '/me', '/studio', '/swap', '/licenses.txt'].includes(m[1]), 'битая ссылка ' + m[1]);
}

// 3) база: удаление и сроки
const s = await openStore(null), mk = n => s.user({ id: 'x' + n, login: n, name: n.toUpperCase(), created: '2019-01-01' }).then(u => u.id);
const own = await mk('own'), a = await mk('anna'), b = await mk('boris');
for (const [u, d] of [[a, 50], [b, 20]]) await s.award('own', null, [{ user: u, delta: d, why: 'Участие', kind: 'play' }], own);
await s.saveLook?.(a, { motto: 'привет всем', winLine: '', accent: '#ff0000', cover: 1 });
await s.createClan(a, { name: 'Тестовый', tag: 'TST', color: '#ff0000', icon: 'star', motto: '', open: true }); await s.joinClan(b, 'TST');
const ex = await s.exportMe(a); ok(ex.profile.login === 'anna' && ex.points.length === 1 && ex.clan.tag === 'TST', 'выгрузка неполная');
ok(!JSON.stringify(ex).includes('boris'), 'в выгрузке чужие данные');
// отказ с причиной
await s.modDecide(own, 'clan_name', (await s.modQueue()).find(q => q.kind === 'clan_name').ref, 'Тестовый', false, 'copy');
ok((await s.notices(a))[0]?.reason === 'copy', 'глава не узнал причину');
ok(await s.erase(a), 'не удалился'); ok(!(await s.erase(a)), 'удалился дважды');
ok(!(await s.publicProfile('anna')) && !(await s.channelBySlug('anna')) && !(await s.publicProfile(`deleted_${a}`)), 'профиль ещё виден');
ok((await s.clan('TST', b)).me.lead, 'клан остался без главы');
const again = await mk('anna'); ok(again !== a, 'новый вход вернул старый аккаунт'); ok((await s.balance(again)) === 0, 'баллы вернулись');
ok((await s.erased()).includes(a), 'удалённый не в списке');

console.log('удаление, выгрузка и причина отказа работают');

// 4) сервер: письма, удаление по кнопке, старая кука не пускает
const PORT = 8171, B = `http://localhost:${PORT}`;
srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_DEV_LOGIN: '1', ADMINS: 'boss', DATABASE_URL: '' }, stdio: ['ignore', 'inherit', 'inherit'] });
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }
const login = async n => (await fetch(`${B}/auth/dev?name=${n}`, { redirect: 'manual' })).headers.getSetCookie().find(c => c.startsWith('sq_s=')).split(';')[0];
const J = async (p, ck, body) => { const r = await fetch(B + p, { method: body ? 'POST' : 'GET', headers: { ...(ck ? { Cookie: ck } : {}), ...(body ? { 'Content-Type': 'application/json', Origin: B } : {}) }, body: body && JSON.stringify(body) }); return { st: r.status, h: r.headers, j: await r.json().catch(() => null) }; };
for (const p of ['/help', '/rules', '/privacy', '/contact', '/licenses.txt', '/robots.txt', '/sitemap.xml', '/.well-known/security.txt', '/f-onest-cyrillic.woff2']) ok((await fetch(B + p)).status === 200, 'нет страницы ' + p);
const html = await (await fetch(B + '/privacy')).text(); ok(!html.includes('{{') && ['ru', 'en', 'es'].every(l => html.includes(`<article lang="${l}"`)), 'страница данных не собралась');
ok((await J('/api/contact', null, { topic: 'rights', text: 'коротко' })).st === 400, 'пустое письмо прошло');
for (let i = 0; i < 5; i++) ok((await J('/api/contact', null, { topic: 'rights', text: 'Это мой логотип, уберите ' + i, reply: 'a@b.c' })).st === 200, 'письмо не ушло');
ok((await J('/api/contact', null, { topic: 'rights', text: 'Это мой логотип, уберите' })).st === 429, 'спам не остановлен');
const boss = await login('boss'), vi = await login('viktor');
ok((await J('/api/mod', vi)).st === 404, 'чужой видит письма');
let q = (await J('/api/mod', boss)).j; ok(q.mail.length === 5 && q.mail[0].reply === 'a@b.c', 'письма не дошли');
q = (await J('/api/mod', boss, { mail: q.mail[0].id })).j; ok(q.mail.length === 4, 'письмо не закрылось');
ok((await J('/api/export')).st === 401, 'выгрузка без входа');
const e2 = await J('/api/export', vi); ok(e2.j.profile.login === 'viktor' && /attachment/.test(e2.h.get('content-disposition')), 'файл с данными');
ok((await J('/api/forget', vi, { login: 'boss' })).st === 400, 'удалил с чужим ником');
ok((await J('/api/forget', vi, { login: '@Viktor' })).st === 200, 'не удалился по кнопке');
ok(!(await J('/api/me', vi)).j.user, 'старая кука ещё пускает');
ok((await J('/api/u/viktor')).st === 404, 'профиль виден после удаления');
console.log('письма, лимит, выгрузка и удаление через сервер работают\nВСЁ ОК');
srv.kill(); process.exit(0);
