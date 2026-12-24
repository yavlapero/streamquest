// Большой турнир с отбором: пропуска за часы, баллы и победу, места без перебора, трофеи с номерами, сезон, значок у ника.
import { spawn } from 'node:child_process';
import http from 'node:http';
import WebSocket from 'ws';

const PORT = 8138, TW = 8198, B = `http://localhost:${PORT}`, ORIGIN = B;
const SEASON = Number(process.env.SEASON) || 130000;
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv;
const fail = m => { console.error('ПРОВАЛ:', m); srv?.kill(); process.exit(1); };
const ok = (c, m) => { if (!c) fail(m); };
setTimeout(() => fail('таймаут'), 300000);

// поддельный Twitch: эфиры, чаты, токены
const live = new Set(), chats = new Map(), tokens = new Map(); // токен → логин
let nextLogin = 'gena', refreshes = 0, scopes = [];
const fake = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), J = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/oauth2/authorize') {
    scopes.push(u.searchParams.get('scope') || '');
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.searchParams.set('code', `${nextLogin}|${u.searchParams.get('scope') || ''}`); back.searchParams.set('state', u.searchParams.get('state'));
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  if (u.pathname === '/oauth2/token') {
    let b = ''; req.on('data', d => (b += d)); req.on('end', () => {
      const p = new URLSearchParams(b);
      if (p.get('grant_type') === 'refresh_token') {
        refreshes++;
        const login = p.get('refresh_token').replace('ref-', '');
        const t = `acc2-${login}`; tokens.set(t, login);
        return J(200, { access_token: t, refresh_token: `ref-${login}`, expires_in: 3600 });
      }
      const [login, scope] = p.get('code').split('|');
      const t = `acc-${login}`; tokens.set(t, login);
      J(200, { access_token: t, refresh_token: `ref-${login}`, expires_in: scope ? 30 : 3600, scope: scope ? scope.split(' ') : [] });
    });
    return;
  }
  const login = tokens.get(String(req.headers.authorization || '').replace('Bearer ', ''));
  if (u.pathname === '/helix/users') return login ? J(200, { data: [{ id: 'tw-' + login, login, display_name: login, profile_image_url: null, created_at: login === 'baby' ? new Date().toISOString() : '2019-05-01T00:00:00Z' }] }) : J(401, {});
  // первый токен стримера «протух»: сервер должен обновить его сам
  if (!login || String(req.headers.authorization).includes('acc-') && u.pathname !== '/helix/users') return J(401, {});
  if (u.pathname === '/helix/streams') return J(200, { data: live.has(u.searchParams.get('user_id')) ? [{ type: 'live' }] : [] });
  if (u.pathname === '/helix/chat/chatters') {
    if (u.searchParams.get('moderator_id') !== 'tw-' + login) return J(403, {});
    return J(200, { data: (chats.get(u.searchParams.get('broadcaster_id')) || []).map(l => ({ user_id: 'tw-' + l, user_login: l })), pagination: {} });
  }
  J(404, {});
});
await new Promise(r => fake.listen(TW, r));
srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, SQ_FAST: '1', SQ_WATCH_MS: '250', SQ_SEASON_MS: String(SEASON), SQ_SEASON_TICK: '500', TWITCH_CLIENT_ID: 'test', TWITCH_CLIENT_SECRET: 'secret', TWITCH_ID_BASE: `http://localhost:${TW}`, TWITCH_API_BASE: `http://localhost:${TW}`, DATABASE_URL: process.env.TEST_DB || '' }, stdio: ['ignore', 'inherit', 'inherit'] });
for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await wait(200); }

const cookieOf = r => (r.headers.getSetCookie?.() || []).map(c => c.split(';')[0]);
async function login(name, tickets = false) {
  nextLogin = name;
  const r1 = await fetch(`${B}/auth/twitch?next=/studio${tickets ? '&mode=tickets' : ''}`, { redirect: 'manual' });
  const st = cookieOf(r1).find(c => c.startsWith('sq_st='));
  const r2 = await fetch(r1.headers.get('location'), { redirect: 'manual' });
  const r3 = await fetch(r2.headers.get('location'), { redirect: 'manual', headers: { Cookie: st } });
  const s = cookieOf(r3).find(c => c.startsWith('sq_s=')); ok(s, name + ' не вошёл'); return s;
}
const api = (path, cookie, opt = {}) => fetch(B + path, { ...opt, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(opt.headers || {}) } });
const post = (path, cookie, body) => api(path, cookie, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Origin: ORIGIN } });
const J = async r => r.json();
const tix = async (who, chan) => (await J(await api(`/api/shop/${chan}`, who))).me.tix;
async function until(f, ms, what) { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return; await wait(150); } fail('не дождался: ' + what); }

function player(cookie, msg) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers: { Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) } });
  const c = { msgs: [], you: null, pub: null, send: o => ws.send(JSON.stringify(o)), close: () => ws.close() };
  ws.on('message', d => {
    const m = JSON.parse(d); c.msgs.push(m);
    if (m.t === 'state') { c.pub = m.pub; c.you = m.you; }
    if (m.t === 'you') c.you = m.you;
    const v = c.you?.match?.v; if (!v || v.over) return;
    if (v.phase === 'place' && !v.ready) c.send({ t: 'g', a: { k: 'ready' } });
    if (v.phase === 'battle' && v.turn === 'me') { const i = v.theirs.shot.indexOf('0'); if (i >= 0) c.send({ t: 'g', a: { k: 'fire', i } }); }
  });
  return new Promise(r => ws.on('open', () => { if (msg) c.send(msg); r(c); }));
}

const chan = async (slug, who) => J(await api(`/api/chan/${slug}`, who));
const inDays = d => new Date(Date.now() + d * 864e5).toISOString();
const base = { title: 'Кубок месяца', prize: 'Мышка и роль', startsAt: inDays(20), slots: 8, win: true };

// 1) создание: проверки на сервере, а не только в форме
const gena = await login('gena', true), lena = await login('lena');
const bad = async (who, b, why) => { const r = await post('/api/studio/cup', who, { ...base, ...b }); ok(r.status >= 400, 'прошло: ' + why); };
await bad(gena, { title: ' ' }, 'без названия'); await bad(gena, { win: false }, 'без способов'); await bad(gena, { startsAt: inDays(-1) }, 'дата в прошлом');
await bad(gena, { startsAt: inDays(300) }, 'слишком далеко'); await bad(gena, { startsAt: 'чушь' }, 'битая дата'); await bad(gena, { hours: 481 }, 'часов больше, чем до даты');
await bad(gena, { points: 9000 }, 'баллов больше дневного лимита'); await bad(lena, { hours: 10 }, 'часы без доступа к чату');
ok((await api('/api/studio/cup', gena, { method: 'POST', body: JSON.stringify(base), headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' } })).status === 403, 'чужой сайт создал турнир');
ok((await post('/api/studio/cup', null, base)).status === 401, 'без входа создал турнир');
const c1 = (await J(await post('/api/studio/cup', gena, { ...base, hours: 0.05 }))).cup;
ok(c1?.minutes === 3 && c1.slots === 8 && c1.status === 'open', 'кубок не создался: ' + JSON.stringify(c1));
ok((await post('/api/studio/cup', gena, base)).status === 409, 'второй кубок на канале');
ok((await post('/api/studio/cup', lena, { ...base, id: c1.id })).status === 409, 'чужой кубок поправили');
console.log('создание: условия проверяет сервер, кубок на канале один, чужой не тронуть');

// 2) часы: 12 зрителей дошли в одну минуту, мест 8. Однодневка и сам стример не проходят
const names = ['ann', 'bob', 'cat', 'dan', 'eva', 'fox', 'gus', 'hal', 'ian', 'joy', 'kim', 'leo'], W = {};
for (const n of names) W[n] = await login(n);
const baby = await login('baby');
const watcher = await player(null, { t: 'watch', chan: 'gena' });
chats.set('tw-gena', [...names, 'baby', 'gena']); live.add('tw-gena');
await until(async () => (await chan('gena')).cup.taken >= 8, 25000, 'пропуска за часы');
await wait(1200);
const g = await chan('gena', baby);
ok(g.cup.taken === 8, 'пропусков больше, чем мест: ' + g.cup.taken);
ok(g.cup.list.map(x => x.no).join() === '1,2,3,4,5,6,7,8', 'номера пропусков: ' + g.cup.list.map(x => x.no));
ok(!g.cup.list.some(x => ['baby', 'gena'].includes(x.login)), 'однодневка или стример получили пропуск');
ok(g.me.cup.minutes === 0 && !g.me.cup.no, 'однодневке идут часы');
const lone = names.find(n => !g.cup.list.some(x => x.login === n)), inn = names.filter(n => n !== lone && g.cup.list.some(x => x.login === n));
ok((await chan('gena', W[lone])).me.cup.minutes >= 3, 'часы не видны зрителю');
ok(watcher.msgs.some(m => m.t === 'news' && m.list.length === 3 && m.more === 5), 'новость о пропусках не сжалась: ' + JSON.stringify(watcher.msgs.filter(m => m.t === 'news')));
const nt = await J(await api('/api/shop/gena', W.ann));
ok(nt.tix === null && nt.me.tix.tickets === 0 && nt.me.tix.total > 0, 'билеты начислились, хотя выключены');
live.clear();
console.log('часы: мест 8, дошли 12, пропусков ровно 8 с номерами 1..8; новость одной строкой');

// 3) кубок: без пропуска, гостем и ботами не войти
const host = await player(gena, { t: 'create', chan: 1, game: 'sea', cup: 1 });
await until(() => host.msgs.some(m => m.t === 'created'), 5000, 'комната кубка');
host.send({ t: 'host', room: host.msgs.find(m => m.t === 'created').room });
await until(() => host.pub?.cup?.title === 'Кубок месяца', 4000, 'кубок в комнате');
const outs = [await player(W[lone], { t: 'join', chan: 'gena' }), await player(null, { t: 'join', chan: 'gena', nick: 'guest' }), await player(gena, { t: 'join', chan: 'gena' })];
await wait(400);
for (const o of outs) ok(o.msgs.some(m => m.t === 'err' && m.e.includes('большой турнир')), 'впустили без пропуска: ' + JSON.stringify(o.msgs.at(-1)).slice(0, 200));
host.send({ t: 'bots', n: 4 }); await wait(200);
ok(host.pub.players.length === 0 && host.msgs.some(m => m.t === 'err'), 'боты в кубке');
const P = [];
for (const n of inn.slice(0, 5)) P.push(Object.assign(await player(W[n], { t: 'join', chan: 'gena' }), { n }));
await until(() => host.pub.players.length === 5, 4000, 'пятеро в кубке');
host.send({ t: 'start' });
await until(() => ['champ', 'done'].includes(host.pub?.phase), 90000, 'кубок сыгран');
await until(async () => (await chan('gena')).cup?.status === 'done', 5000, 'итог кубка');
ok((await chan('gena')).season?.n === 1, 'сезон не начался');
const done = (await chan('gena')).cup, champ = P.find(p => p.you.id === host.pub.champion);
ok(done.winner.login === champ.n, 'победитель кубка не тот');
const T = await J(await api('/api/u/' + champ.n));
const gold = T.trophies.find(t => t.kind === 'cup');
ok(gold && gold.no === 1 && gold.supply === 1 && gold.pool === 5 && gold.tier === 2 && gold.slug === 'gena', 'трофей победителя: ' + JSON.stringify(gold));
ok(T.trophies.some(t => t.kind === 'cup_in') && T.trophies.some(t => t.kind === 'pioneer'), 'нет трофея участника или первопроходца');
ok(T.worn > 0, 'первый трофей не наделся сам');
await until(() => champ.msgs.some(m => m.t === 'mine' && m.list.some(x => x.trophy?.kind === 'cup')), 3000, 'карточка победителю');
const pn = await Promise.all(P.map(async p => (await J(await api('/api/u/' + p.n))).trophies.find(t => t.kind === 'pioneer')?.no));
ok([...pn].sort().join() === '1,2,3,4,5', 'номера первопроходцев: ' + pn);
ok((await chan('gena')).hall.pioneer.left === 25, 'остаток первопроходцев');
host.send({ t: 'reset' }); await wait(300);
ok(host.pub.cup === null, 'после кубка комната не вернулась к обычным турнирам');
console.log('кубок: без пропуска не войти, у победителя трофей 1 из 1, у пятерых номера 1..5');

// 4) чужой трофей не надеть, свой виден на другом канале
const loser = P.find(p => p !== champ);
ok((await post('/api/wear', W[loser.n], { id: gold.id })).status === 404, 'надел чужой трофей');
ok((await post('/api/wear', W[champ.n], { id: gold.id })).status === 200, 'свой трофей не наделся');
for (const v of [-1, 1.5, '1; drop', null]) ok((await post('/api/wear', W[champ.n], { id: v })).status >= 400 || v === null, 'битый номер трофея: ' + v);
await post('/api/wear', W[champ.n], { id: gold.id });
const h2 = await player(lena, { t: 'create', chan: 1, game: 'sea' });
await until(() => h2.msgs.some(m => m.t === 'created'), 5000, 'турнир lena');
h2.send({ t: 'host', room: h2.msgs.find(m => m.t === 'created').room });
const Q = [];
for (const n of [champ.n, ...names.filter(n => n !== champ.n).slice(0, 3)]) Q.push(Object.assign(await player(W[n], { t: 'join', chan: 'lena' }), { n }));
await until(() => h2.pub?.players.find(p => p.b), 4000, 'значок на другом канале');
ok(h2.pub.players.filter(p => p.b?.n.includes('Кубок месяца')).length === 1, 'значок не тот');
ok((await J(await api('/api/top?p=month'))).rows.find(r => r.login === champ.n)?.badge?.t === 2, 'значка нет в рейтинге');
console.log('чужой трофей не надеть, свой значок виден у другого стримера и в рейтинге');

// 5) баллы и победа в отборочном дают пропуск
let c2 = (await J(await post('/api/studio/cup', lena, { ...base, title: 'По баллам', win: false, points: 25 }))).cup;
h2.send({ t: 'start' });
await until(() => h2.pub?.phase === 'champ', 90000, 'отборочный');
await until(async () => (await chan('lena')).cup.taken >= 2, 5000, 'пропуска за баллы');
let L = (await chan('lena')).cup.list;
ok(L.length === 2 && L.every(x => x.via === 'points'), 'за баллы прошли не те: ' + JSON.stringify(L));
ok((await post('/api/studio/cup/cancel', lena, { id: c2.id })).status === 200, 'кубок не отменился');
c2 = (await J(await post('/api/studio/cup', lena, { ...base, title: 'Битва недели' }))).cup;
ok((await chan('lena', W[L[0].login])).me.cup.points === 0, 'старые баллы зачлись в новый кубок');
h2.send({ t: 'nofinal' }); h2.send({ t: 'reset' }); await wait(300); h2.send({ t: 'start' });
await until(() => h2.pub?.phase === 'champ', 90000, 'второй отборочный');
await until(async () => (await chan('lena')).cup.taken >= 1, 5000, 'пропуск за победу');
L = (await chan('lena')).cup.list; const w2 = Q.find(q => q.you.id === h2.pub.champion).n;
ok(L.length === 1 && L[0].login === w2 && L[0].via === 'win', 'пропуск за победу: ' + JSON.stringify(L));
ok((await post('/api/studio/cup/cancel', gena, { id: c2.id })).status === 409, 'чужой кубок отменили');
ok((await post('/api/studio/cup/cancel', lena, { id: c2.id })).status === 200 && !(await chan('lena')).cup, 'кубок не отменился');
console.log('победа в отборочном и набранные баллы дают пропуск, отменить может только хозяин');

// 6) сезон начался сам с первого турнира, закончился и раздал три места
await until(async () => (await J(await api('/api/u/' + champ.n))).trophies.some(t => t.kind === 'season' && t.slug === 'gena'), SEASON + 10000, 'итог сезона');
let places = [];
for (const p of P) { const t = (await J(await api('/api/u/' + p.n))).trophies.find(x => x.kind === 'season' && x.slug === 'gena'); if (t) places.push(t.no); }
ok(places.sort().join() === '1,2,3', 'места сезона: ' + places);
ok(!(await J(await api('/api/u/' + w2))).trophies.some(t => t.kind === 'season' && t.slug === 'lena'), 'сезон из четырёх человек раздал трофеи');
console.log('сезон: три места с номерами, у канала с четырьмя игроками трофеев нет');
srv.kill(); fake.close();
console.log('ВСЁ ОК');
process.exit(0);
