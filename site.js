// То, что делает правила честными: удаление и выгрузка данных, обращения, объяснение решений модерации, сроки хранения.
export const SITE_SCHEMA = `
alter table users add column if not exists deleted boolean not null default false;
create table if not exists messages (
  id serial primary key,
  topic text not null,
  text text not null,
  reply text not null default '',
  user_id int references users(id),
  status text not null default 'new',
  created_at timestamptz not null default now()
);
create table if not exists notices (
  id serial primary key,
  user_id int not null references users(id),
  kind text not null,
  text text not null,
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists notices_user on notices (user_id, id desc);
`;
export const TOPICS = ['question', 'content', 'data', 'rights', 'prize', 'other'];
export const REASONS = ['rude', 'hate', 'ads', 'copy', 'other'];
export const KEEP = { note: 90, message: 365, notice: 365, idle: 730 }; // дни

export function siteStore(db, one) {
  // Удаление: личное стираем, строку пользователя оставляем пустой, иначе сломаются номера чужих трофеев и сетки турниров
  const erase = user => db.tx(async q => {
    const u = (await q('select id, login from users where id = $1 and not deleted for update', [user])).rows[0];
    if (!u) return false;
    const dead = `deleted_${u.id}`;
    // клан: главой становится старший, пустой клан закрывается
    const m = (await q('delete from clan_members where user_id = $1 returning clan_id', [user])).rows[0];
    if (m) { const n = (await q('select user_id from clan_members where clan_id = $1 order by joined_at, user_id limit 1', [m.clan_id])).rows[0]; if (n) await q('update clans set leader = $2 where id = $1 and leader = $3', [m.clan_id, n.user_id, user]); else await q('update clans set deleted = true where id = $1', [m.clan_id]); }
    await q('delete from ledger where user_id = $1', [user]);
    await q('update ledger set channel = $2 where channel = $1', [u.login, dead]);
    await q('update tournaments set channel = $2 where channel = $1 or owner = $3', [u.login, dead, user]);
    await q('update shop_orders set note = null where buyer = $1 or owner = $1', [user]);
    await q('update shop_items set active = false, deleted = true, title = \'\', descr = \'\', ask = null, image_id = null where owner = $1', [user]);
    for (const t of ['achievements', 'trek', 'trek_runs', 'gate_help', 'lake', 'items', 'swap_dealer', 'twitch_tokens', 'channels', 'images', 'notices']) await q(`delete from ${t} where user_id = $1`, [user]);
    await q('delete from swaps where user_id = $1 or taker = $1', [user]);
    await q('delete from watch where user_id = $1 or chan_uid = $1', [user]);
    await q("update cups set status = case when status = 'open' then 'cancelled' else status end, title = '', prize = '' where owner = $1", [user]);
    await q('delete from cup_progress where user_id = $1 and pass_no is null', [user]);
    await q("update trophies set title = case when kind = 'beat' then 'Гроза стримера' when kind in ('cup', 'cup_in') then 'Кубок' else title end where owner = $1", [user]);
    await q("delete from reports where by_user = $1 or (kind = 'user' and ref = $1)", [user]);
    await q("update mod_log set text = '' where kind in ('motto', 'win') and ref = $1", [user]);
    await q("update messages set user_id = null, reply = '' where user_id = $1", [user]);
    await q("update users set twitch_id = $2, login = $2, name = 'Удалённый игрок', avatar = null, balance = 0, earned = 0, motto = '', win_line = '', accent = '', cover = 0, wear = null, twitch_created = null, deleted = true where id = $1", [user, dead]);
    return true;
  });
  const all = async (s, p) => (await db.q(s, p)).rows;

  return {
    erase,
    erased: async () => (await db.q('select id from users where deleted')).rows.map(r => r.id),
    // всё, что о человеке хранится, одним файлом
    exportMe: async user => ({
      about: 'Все данные, которые StreamQuest хранит о твоём аккаунте. All data StreamQuest keeps about your account. Todos los datos que StreamQuest guarda de tu cuenta.',
      made_at: new Date().toISOString(),
      profile: await one('select twitch_id, login, name, avatar, balance, earned, motto, win_line, accent, cover, twitch_created, created_at, seen_at from users where id = $1', [user]),
      points: await all('select channel, delta, reason, kind, created_at from ledger where user_id = $1 order by id', [user]),
      watch: await all('select u.login as channel, w.total as minutes, w.tickets from watch w join users u on u.id = w.chan_uid where w.user_id = $1', [user]),
      cups: await all('select c.title, p.minutes, p.pass_no, p.pass_via, p.pass_at from cup_progress p join cups c on c.id = p.cup_id where p.user_id = $1', [user]),
      trophies: await all('select t.title, o.no, t.supply, o.got_at from trophy_own o join trophies t on t.id = o.trophy_id where o.user_id = $1', [user]),
      achievements: await all('select key, got_at from achievements where user_id = $1', [user]),
      map: await all('select level, stars, at from trek where user_id = $1 order by level', [user]),
      gate: await all('select gate, wins from gate_help where user_id = $1', [user]),
      items: await all('select key, n, at from items where user_id = $1', [user]),
      swaps: await all("select case when user_id = $1 then 'mine' else 'taken' end as side, give, give_n, want, want_n, state, at, done_at from swaps where user_id = $1 or taker = $1 order by id", [user]),
      chronicle: await all('select key, at from chronicle where user_id = $1', [user]),
      clan: await one('select c.name, c.tag, m.joined_at, c.leader = m.user_id as leader from clan_members m join clans c on c.id = m.clan_id where m.user_id = $1', [user]) || null,
      orders: await all('select title, price, note, status, created_at from shop_orders where buyer = $1', [user]),
      channel: await one('select title, sub, accent, lang, tickets, updated_at from channels where user_id = $1', [user]) || null,
      twitch_chat_access: !!(await one('select 1 as x from twitch_tokens where user_id = $1', [user])),
      messages: await all('select topic, text, reply, created_at from messages where user_id = $1', [user]),
      moderation: await all('select kind, text, reason, created_at from notices where user_id = $1', [user]),
      reports_sent: await all('select kind, created_at from reports where by_user = $1', [user]),
    }),
    message: (user, f) => db.q('insert into messages (topic, text, reply, user_id) values ($1, $2, $3, $4)', [f.topic, f.text, f.reply, user]),
    messages: async () => all("select m.id, m.topic, m.text, m.reply, m.created_at, u.login from messages m left join users u on u.id = m.user_id where m.status = 'new' order by m.id limit 100"),
    messageDone: id => db.q("update messages set status = 'done' where id = $1", [id]),
    messageCount: async () => (await one("select count(*)::int as n from messages where status = 'new'")).n,
    notices: async user => all("select kind, text, reason, created_at from notices where user_id = $1 and created_at > now() - interval '30 days' order by id desc limit 5", [user]),
    // раз в сутки: лишнее не храним
    tidy: async () => {
      await db.q(`update shop_orders set note = null where note is not null and done_at < now() - interval '${KEEP.note} days'`);
      await db.q(`delete from messages where created_at < now() - interval '${KEEP.message} days'`);
      await db.q(`delete from notices where created_at < now() - interval '${KEEP.notice} days'`);
      await db.q(`delete from trek_runs where at < now() - interval '60 days'`);
      await db.q(`delete from swap_dealer where day < now() - interval '7 days'`);
      const idle = await all(`select id from users u where not deleted and seen_at < now() - interval '${KEEP.idle} days' and not exists (select 1 from ledger where user_id = u.id and created_at > now() - interval '${KEEP.idle} days') limit 200`);
      for (const r of idle) await erase(r.id);
      return idle.map(r => r.id);
    },
  };
}
