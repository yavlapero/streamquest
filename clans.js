// Кланы и лицо зрителя. Клан живёт на всём StreamQuest, до 30 человек, один клан на аккаунт.
// Очки клана за месяц: десять лучших игроков. Баллы остаются в том клане, где заработаны, поэтому бегать между кланами бессмысленно.
import { randomBytes } from 'node:crypto';
import { ICONS } from './quest.js';
import { REASONS, TOPICS } from './site.js';
import { rude, badTag, hasLink, clanName, shown } from './mod.js';

export const CLAN_MAX = 30, CLAN_TOP = 10, CLAN_MIN_RIVALS = 3; // меньше трёх кланов с очками: трофеев за месяц нет
export const COVERS = 6;
export const CLAN_SCHEMA = `
create table if not exists clans (
  id serial primary key,
  name text not null,
  tag text not null,
  color text not null,
  icon text not null,
  motto text not null default '',
  open boolean not null default true,
  code text not null,
  leader int not null references users(id),
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists clans_tag on clans (tag) where not deleted;
create unique index if not exists clans_name on clans (lower(name)) where not deleted;
create table if not exists clan_members (
  user_id int primary key references users(id),
  clan_id int not null references clans(id),
  joined_at timestamptz not null default now()
);
create index if not exists clan_members_clan on clan_members (clan_id);
create table if not exists clan_bans (
  clan_id int not null references clans(id),
  user_id int not null references users(id),
  primary key (clan_id, user_id)
);
create table if not exists clan_months (month date primary key);
alter table ledger add column if not exists clan_id int;
create index if not exists ledger_clan on ledger (clan_id, created_at) where clan_id is not null;
alter table users add column if not exists motto text not null default '';
alter table users add column if not exists win_line text not null default '';
alter table users add column if not exists accent text not null default '';
alter table users add column if not exists cover int not null default 0;
`;

export const levelOf = earned => { const n = Math.floor(Math.sqrt(Math.max(0, earned) / 40)); return { n: n + 1, from: 40 * n * n, to: 40 * (n + 1) ** 2, earned }; };
const newCode = () => randomBytes(9).toString('base64url');
const MONTH = "date_trunc('month', now())";
// вклад игроков за период и сумма десяти лучших по каждому клану
const SCORES = (from, to = 'now()') => `with x as (select clan_id, user_id, sum(delta)::int as pts from ledger where clan_id in (select id from clans where not deleted) and delta > 0 and kind is distinct from 'refund' and created_at >= ${from} and created_at <= ${to} group by clan_id, user_id),
  r as (select *, row_number() over (partition by clan_id order by pts desc, user_id) as rn from x),
  s as (select clan_id, sum(pts)::int as pts from r where rn <= ${CLAN_TOP} group by clan_id)`;

export function clanStore(db, one, quest, mod, minAgeDays) {
  const NO = { error: 'Такой текст модератор уже отклонял. Придумай другой' };
  const myClan = (q, user) => q('select c.* from clan_members m join clans c on c.id = m.clan_id where m.user_id = $1', [user]).then(r => r.rows[0]);
  const lock = (q, id) => q('select * from clans where id = $1 and not deleted for update', [id]).then(r => r.rows[0]);
  const lead = async (q, user) => { const c = await myClan(q, user); return c && c.leader === user ? lock(q, c.id) : null; };

  return {
    createClan: (user, f) => db.tx(async q => {
      const u = (await q(`select twitch_created is null or twitch_created <= now() - ($2 || ' days')::interval as ok from users where id = $1 for update`, [user, String(minAgeDays)])).rows[0];
      if (!u?.ok) return { error: 'Аккаунту Twitch меньше недели. Клан можно будет создать чуть позже' };
      if (await myClan(q, user)) return { error: 'Ты уже в клане. Сначала выйди из него' };
      if ((await q("select count(*)::int as n from clans where leader = $1 and created_at > now() - interval '1 day'", [user])).rows[0].n >= 3) return { error: 'Не больше трёх новых кланов в сутки' };
      const ns = await mod.textState(q, f.name), ms = await mod.textState(q, f.motto);
      if (ns < 0 || ms < 0) return NO;
      const c = (await q('insert into clans (name, tag, color, icon, motto, open, code, leader, name_st, motto_st) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) on conflict do nothing returning id, tag', [f.name, f.tag, f.color, f.icon, f.motto, f.open, newCode(), user, ns, ms])).rows[0];
      if (!c) return { error: 'Такое имя или тег уже занят' };
      await q('insert into clan_members (user_id, clan_id) values ($1, $2)', [user, c.id]);
      return { tag: c.tag };
    }),
    joinClan: (user, tag, code) => db.tx(async q => {
      const f = (await q('select id from clans where tag = $1 and not deleted', [tag])).rows[0], c = f && await lock(q, f.id);
      if (!c) return { error: 'Такого клана нет' };
      if (await myClan(q, user)) return { error: 'Ты уже в клане. Сначала выйди из него' };
      if ((await q('select 1 from clan_bans where clan_id = $1 and user_id = $2', [c.id, user])).rows.length) return { error: 'Глава закрыл тебе вход в этот клан' };
      if (!c.open && code !== c.code) return { error: 'Клан закрытый. Попроси у главы ссылку-приглашение' };
      if ((await q('select count(*)::int as n from clan_members where clan_id = $1', [c.id])).rows[0].n >= CLAN_MAX) return { error: `В клане уже ${CLAN_MAX} человек` };
      const r = await q('insert into clan_members (user_id, clan_id) values ($1, $2) on conflict (user_id) do nothing returning user_id', [user, c.id]);
      return r.rows.length ? { tag: c.tag } : { error: 'Ты уже в клане' };
    }),
    // ушёл глава: клан переходит тому, кто в нём дольше всех. Ушёл последний: клан закрывается, тег свободен
    leaveClan: user => db.tx(async q => {
      const m = await myClan(q, user), c = m && await lock(q, m.id);
      if (!c) return { error: 'Ты не в клане' };
      await q('delete from clan_members where user_id = $1 and clan_id = $2', [user, c.id]);
      if (c.leader === user) {
        const n = (await q('select user_id from clan_members where clan_id = $1 order by joined_at, user_id limit 1', [c.id])).rows[0];
        if (n) await q('update clans set leader = $2 where id = $1', [c.id, n.user_id]); else await q('update clans set deleted = true where id = $1', [c.id]);
      }
      return { ok: true };
    }),
    saveClan: (user, f) => db.tx(async q => {
      const c = await lead(q, user);
      if (!c) return { error: 'Менять клан может только глава' };
      if ((await q('select 1 from clans where lower(name) = lower($1) and not deleted and id <> $2', [f.name, c.id])).rows.length) return { error: 'Такое имя уже занято' };
      const ns = f.name === c.name ? c.name_st : await mod.textState(q, f.name), ms = f.motto === c.motto ? c.motto_st : await mod.textState(q, f.motto);
      if (ns < 0 || ms < 0) return NO;
      await q('update clans set name = $2, color = $3, icon = $4, motto = $5, open = $6, code = $7, name_st = $8, motto_st = $9 where id = $1', [c.id, f.name, f.color, f.icon, f.motto, f.open, f.newCode ? newCode() : c.code, ns, ms]);
      return { tag: c.tag };
    }),
    kickClan: (user, login) => db.tx(async q => {
      const c = await lead(q, user);
      if (!c) return { error: 'Убирать может только глава' };
      const r = (await q('delete from clan_members m using users u where u.id = m.user_id and u.login = $1 and m.clan_id = $2 and m.user_id <> $3 returning m.user_id', [login, c.id, user])).rows[0];
      if (!r) return { error: 'Такого игрока в клане нет' };
      await q('insert into clan_bans (clan_id, user_id) values ($1, $2) on conflict do nothing', [c.id, r.user_id]);
      return { tag: c.tag, user: r.user_id };
    }),
    leadClan: (user, login) => db.tx(async q => {
      const c = await lead(q, user);
      if (!c) return { error: 'Передать клан может только глава' };
      const r = (await q('select m.user_id from clan_members m join users u on u.id = m.user_id where u.login = $1 and m.clan_id = $2', [login, c.id])).rows[0];
      if (!r) return { error: 'Такого игрока в клане нет' };
      await q('update clans set leader = $2 where id = $1', [c.id, r.user_id]);
      return { tag: c.tag };
    }),
    clans: async (n = 50) => (await db.q(`${SCORES(MONTH)} select ${clanName()} as name, c.tag, c.color, c.icon, c.open, coalesce(s.pts, 0) as pts, (select count(*)::int from clan_members m where m.clan_id = c.id) as members
      from clans c left join s on s.clan_id = c.id where not c.deleted order by pts desc, c.id limit $1`, [n])).rows,
    clan: async (tag, viewer = null) => {
      const c = await one('select c.*, l.login as l_login from clans c join users l on l.id = c.leader where c.tag = $1 and not c.deleted', [tag]);
      if (!c) return null;
      const p = await one(`${SCORES(MONTH)} select coalesce((select pts from s where clan_id = $1), 0) as pts, (select count(*)::int from s where pts > coalesce((select pts from s where clan_id = $1), 0)) + 1 as place,
        (select min(pts) from s where pts > coalesce((select pts from s where clan_id = $1), 0)) as above`, [c.id]);
      const members = (await db.q(`select u.login, u.name, u.avatar, u.earned, m.user_id = $2 as lead, coalesce((select sum(delta)::int from ledger where user_id = u.id and clan_id = $1 and delta > 0 and kind is distinct from 'refund' and created_at >= ${MONTH}), 0) as pts
        from clan_members m join users u on u.id = m.user_id where m.clan_id = $1 order by pts desc, m.joined_at`, [c.id, c.leader])).rows;
      const mine = viewer ? await one('select clan_id from clan_members where user_id = $1', [viewer]) : null;
      // имя и девиз на проверке видят только свои
      const own = mine?.clan_id === c.id;
      return { name: own || c.name_st > 0 ? c.name : 'Клан ' + c.tag, tag: c.tag, color: c.color, icon: c.icon, motto: own || c.motto_st > 0 ? c.motto : '', wait: own ? { name: !c.name_st, motto: !c.motto_st && !!c.motto } : undefined, open: c.open, since: c.created_at, max: CLAN_MAX, top: CLAN_TOP, ...p, toNext: p.above ? p.above - p.pts : null, members: members.map(({ earned, ...m }) => ({ ...m, level: levelOf(earned).n })),
        me: { in: mine?.clan_id === c.id, other: !!mine && mine.clan_id !== c.id, lead: c.leader === viewer }, code: mine?.clan_id === c.id ? c.code : undefined };
    },
    clanOf: async (user, own = false) => (await one(`select ${own ? 'c.name' : clanName()} as name, c.tag, c.color, c.icon from clan_members m join clans c on c.id = m.clan_id where m.user_id = $1`, [user])) || null,

    // итог месяца: тройка лучших кланов, трофей каждому из десятки, что набрала очки
    closeClanMonth: async () => {
      const prev = "(date_trunc('month', now()) - interval '1 month')";
      if (await one(`select 1 from clan_months where month = ${prev}::date`)) return [];
      return db.tx(async q => {
        if (!(await q(`insert into clan_months (month) values (${prev}::date) on conflict do nothing returning month`)).rows.length) return [];
        const rows = (await q(`${SCORES(prev, `date_trunc('month', now()) - interval '1 microsecond'`)} select s.clan_id, s.pts, c.tag, c.icon, c.leader, (select count(*)::int from s) as pool, to_char(${prev}, 'YYYYMM')::int as ym,
          (select array_agg(user_id order by rn) from r where r.clan_id = s.clan_id and rn <= ${CLAN_TOP}) as users from s join clans c on c.id = s.clan_id order by s.pts desc, s.clan_id limit 3`)).rows;
        if (!rows.length || rows[0].pool < CLAN_MIN_RIVALS) return [];
        const out = [];
        for (let i = 0; i < rows.length; i++) out.push(...await quest.clanTrophy(q, rows[i], i + 1));
        return out;
      });
    },

    // ---------- лицо зрителя ----------
    saveLook: (user, f) => db.tx(async q => {
      const u = (await q('select motto, motto_st, win_line, win_st from users where id = $1 for update', [user])).rows[0];
      const m = f.motto === u.motto ? u.motto_st : await mod.textState(q, f.motto), w = f.winLine === u.win_line ? u.win_st : await mod.textState(q, f.winLine);
      if (m < 0 || w < 0) return NO;
      await q('update users set motto = $2, win_line = $3, accent = $4, cover = $5, motto_st = $6, win_st = $7 where id = $1', [user, f.motto, f.winLine, f.accent, f.cover, m, w]);
      return { ok: true };
    }),
    lookOf: async (user, own = false) => { const u = await one('select motto, motto_st, win_line, win_st, accent, cover, earned from users where id = $1', [user]);
      return u && { motto: own || u.motto_st > 0 ? u.motto : '', ...(own ? { winLine: u.win_line, wait: { motto: !u.motto_st && !!u.motto, winLine: !u.win_st && !!u.win_line } } : {}), accent: u.accent, cover: u.cover, level: levelOf(u.earned) }; },
    // ближайшая цель: кто стоит прямо над тобой в рейтинге месяца и сколько до него
    chase: async user => (await one(`with t as (select user_id, sum(delta)::int as pts from ledger where delta > 0 and kind is distinct from 'refund' and created_at > now() - interval '30 days' group by user_id),
      me as (select coalesce((select pts from t where user_id = $1), 0) as pts) select u.login, u.name, t.pts - me.pts as gap, (select count(*)::int from t x where x.pts > me.pts) as place
      from t cross join me join users u on u.id = t.user_id where t.pts > me.pts order by t.pts, t.user_id limit 1`, [user])) || null,
    // всё, что видно рядом с ником в турнире: трофей, тег клана, фраза победы
    face: async user => {
      const [b, c, l] = [await quest.badge(user), await one('select c.tag as t, c.color as c from clan_members m join clans c on c.id = m.clan_id where m.user_id = $1', [user]), await one(`select ${shown('win_line', 'win_st')} as win_line from users where id = $1`, [user])];
      return { b, c: c || null, l: l?.win_line || '' };
    },
  };
}

// ---------- адреса /api/mod, /api/report, /api/clans, /api/clan/ТЕГ, /api/clan/<действие>, /api/look ----------
export function clanApi({ store, auth, json, readBody, clean, refresh, admin, ipOf, gone }) {
  const mail = new Map(); // адрес → когда писал за последний час, живёт только в памяти
  const sent = new Map(); // жалобы за сутки: аккаунт → счётчик
  const HEX = /^#[0-9a-f]{6}$/i;
  let cache = null;
  const form = b => {
    const name = clean(b.name, 20), tag = String(b.tag ?? '').toUpperCase().trim(), motto = clean(b.motto, 80);
    if (!/^[\p{L}\p{N} _.!-]{3,20}$/u.test(name)) return { error: 'Имя клана: от 3 до 20 букв и цифр' };
    if (!/^[A-Z0-9]{2,4}$/.test(tag)) return { error: 'Тег: 2–4 латинские буквы или цифры' };
    if (/^клан\s+[a-zа-я0-9]{2,4}$/iu.test(name)) return { error: 'Так сайт называет кланы, чьё имя ещё на проверке. Придумай своё' };
    if (rude(name) || rude(motto) || badTag(tag)) return { error: 'Такое название или девиз не подойдёт: его увидят на чужих стримах' };
    if (hasLink(name) || hasLink(motto)) return { error: 'Без ссылок, телефонов и чужих ников' };
    return { name, tag, motto, color: HEX.test(b.color) ? b.color.toLowerCase() : '#9147ff', icon: ICONS.includes(b.icon) ? b.icon : 'star', open: b.open !== false, newCode: b.newCode === true };
  };
  return async (req, res, url) => {
    const s = auth.session(req), p = url.pathname;
    if (req.method === 'GET') {
      if (p === '/api/export') {
        if (!s) return json(res, 401, { error: 'Войди через Twitch' });
        res.setHeader('Content-Disposition', `attachment; filename="streamquest-${s.login}.json"`);
        return json(res, 200, await store.exportMe(s.id));
      }
      if (p === '/api/mod') return admin(s) ? json(res, 200, { rows: await store.modQueue(), last: await store.modLast(), mail: await store.messages() }) : json(res, 404, { error: 'нет' });
      if (p === '/api/clans') {
        if (!cache || Date.now() - cache.at > 15000) cache = { at: Date.now(), rows: await store.clans(50) };
        return json(res, 200, { acc: auth.on, me: s ? { login: s.login, clan: await store.clanOf(s.id, true) } : null, rows: cache.rows });
      }
      const tag = p.slice(10).toUpperCase(), c = /^[A-Z0-9]{2,4}$/.test(tag) ? await store.clan(tag, s?.id ?? null) : null;
      return c ? json(res, 200, { acc: auth.on, user: !!s, login: s?.login, clan: c }) : json(res, 404, { error: 'Такого клана нет' });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Нужен POST' });
    let same = false; try { same = !!req.headers.origin && new URL(req.headers.origin).host === req.headers.host; } catch {}
    if (!same) return json(res, 403, { error: 'Запрос не с этого сайта' });
    if (p === '/api/contact') {
      let b; try { b = JSON.parse((await readBody(req, 16384)).toString() || '{}'); } catch { return json(res, 400, { error: 'Битый запрос' }); }
      const text = String(b?.text ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 3000), reply = clean(b?.reply, 120);
      if (text.length < 10) return json(res, 400, { error: 'Напиши чуть подробнее, хотя бы пару слов' });
      const ip = ipOf(req), now = Date.now(), r0 = (mail.get(ip) || []).filter(t => now - t < 36e5);
      if (r0.length >= 5) return json(res, 429, { error: 'Слишком много сообщений подряд. Подожди час' });
      if (mail.size > 5000) mail.clear(); mail.set(ip, [...r0, now]);
      await store.message(s?.id ?? null, { topic: TOPICS.includes(b?.topic) ? b.topic : 'other', text, reply });
      return json(res, 200, { ok: true });
    }
    if (!s) return json(res, 401, { error: 'Войди через Twitch' });
    let b; try { b = JSON.parse((await readBody(req, 4096)).toString() || '{}'); } catch { return json(res, 400, { error: 'Битый запрос' }); }
    if (!b || typeof b !== 'object') return json(res, 400, { error: 'Битый запрос' });
    if (p === '/api/look') {
      const motto = clean(b.motto, 60), winLine = clean(b.winLine, 40);
      if (rude(motto) || rude(winLine)) return json(res, 400, { error: 'Такую фразу увидят чужие зрители. Напиши помягче' });
      if (hasLink(motto) || hasLink(winLine)) return json(res, 400, { error: 'Без ссылок, телефонов и чужих ников' });
      const sv = await store.saveLook(s.id, { motto, winLine, accent: HEX.test(b.accent) ? b.accent.toLowerCase() : '', cover: Number.isInteger(b.cover) && b.cover >= 0 && b.cover < COVERS ? b.cover : 0 });
      if (sv.error) return json(res, 400, sv);
      refresh([s.id]);
      return json(res, 200, { look: await store.lookOf(s.id, true) });
    }
    // жалоба: не больше 20 в сутки с аккаунта
    if (p === '/api/report') {
      const kind = b.kind === 'clan' ? 'clan' : 'user', key = kind === 'clan' ? String(b.key ?? '').toUpperCase() : String(b.key ?? '').toLowerCase();
      const r0 = sent.get(s.id) || { n: 0, at: Date.now() }; if (Date.now() - r0.at > 864e5) { r0.n = 0; r0.at = Date.now(); }
      if (++r0.n > 20) return json(res, 429, { error: 'Слишком много жалоб за день' }); sent.set(s.id, r0);
      const r = await store.report(s.id, kind, key);
      if (r.hid) { cache = null; if (r.user) refresh([r.user]); }
      return json(res, r.error ? 400 : 200, r.error ? r : { ok: true });
    }
    if (p === '/api/mod') {
      if (!admin(s)) return json(res, 404, { error: 'нет' });
      if (b.mail) { await store.messageDone(Number(b.mail) || 0); return json(res, 200, { rows: await store.modQueue(), last: await store.modLast(), mail: await store.messages() }); }
      const r = await store.modDecide(s.id, String(b.kind), Number(b.ref) || 0, String(b.text ?? ''), b.ok === true, REASONS.includes(b.reason) ? b.reason : 'other');
      if (!r) return json(res, 400, { error: 'Битый запрос' });
      cache = null; if (r.user) refresh([r.user]);
      return json(res, 200, { stale: !!r.stale, rows: await store.modQueue(), last: await store.modLast(), mail: await store.messages() });
    }
    // удалить себя: ник вводится руками, случайно не нажать
    if (p === '/api/forget') {
      if (String(b.login ?? '').trim().toLowerCase().replace(/^@/, '') !== s.login) return json(res, 400, { error: 'Ник не совпал. Впиши свой логин Twitch' });
      await store.erase(s.id); cache = null; gone(s.id);
      res.setHeader('Set-Cookie', auth.bye(req));
      return json(res, 200, { ok: true });
    }
    const act = p.slice(10), login = String(b.login ?? '').toLowerCase(), tag = String(b.tag ?? '').toUpperCase();
    let r;
    if (act === 'create' || act === 'save') { const f = form(act === 'save' ? { ...b, tag: 'OK' } : b); r = f.error ? f : act === 'create' ? await store.createClan(s.id, f) : await store.saveClan(s.id, f); }
    else if (act === 'join') r = await store.joinClan(s.id, tag, String(b.code ?? ''));
    else if (act === 'leave') r = await store.leaveClan(s.id);
    else if (act === 'kick') r = await store.kickClan(s.id, login);
    else if (act === 'lead') r = await store.leadClan(s.id, login);
    else return json(res, 404, { error: 'Нет такого действия' });
    if (r.error) return json(res, 400, r);
    cache = null; refresh([s.id, r.user].filter(Boolean));
    return json(res, 200, { ok: true, tag: r.tag });
  };
}
