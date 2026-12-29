// Инвентарь зрителя: трофеи и достижения. Достижения считаются из настоящих игр, выдать их вручную нельзя.
import { ITEMS } from './map.js';
export const BAG_SCHEMA = `
create table if not exists achievements (
  id serial primary key,
  user_id int not null references users(id),
  key text not null,
  got_at timestamptz not null default now(),
  unique (user_id, key)
);
create index if not exists ach_key on achievements (key, id);
`;
// stat: какая цифра нужна, need: сколько. secret: название и условие видны только тому, кто уже получил
export const ACH = [
  { key: 'first', stat: 'tours', need: 1, tier: 1, icon: 'boot', title: 'Первый шаг', hint: 'Сыграй турнир у любого стримера' },
  { key: 'win1', stat: 'wins', need: 1, tier: 1, icon: 'glove', title: 'Первая победа', hint: 'Выиграй матч у живого соперника' },
  { key: 'face', stat: 'face', need: 1, tier: 1, icon: 'brush', title: 'Со своим лицом', hint: 'Выбери цвет или напиши девиз в профиле' },
  { key: 'clan', stat: 'clan', need: 1, tier: 1, icon: 'shield', title: 'Свои люди', hint: 'Вступи в клан или создай свой' },
  { key: 'ch3', stat: 'chans', need: 3, tier: 2, icon: 'map', title: 'Гастролёр', hint: 'Сыграй у трёх разных стримеров' },
  { key: 'days7', stat: 'days', need: 7, tier: 2, icon: 'moon', title: 'Свой человек', hint: 'Играй в семь разных дней, не обязательно подряд' },
  { key: 'win10', stat: 'wins', need: 10, tier: 2, icon: 'sword', title: 'Десять побед', hint: 'Выиграй десять матчей' },
  { key: 'games5', stat: 'games', need: 5, tier: 2, icon: 'joy', title: 'На все руки', hint: 'Сыграй в пять разных игр' },
  { key: 'guess5', stat: 'guess', need: 5, tier: 2, icon: 'eye', title: 'Чутьё', hint: 'Пять раз угадай победителя отбора' },
  { key: 'champ', stat: 'champ', need: 1, tier: 3, icon: 'flame', title: 'Последний на ногах', hint: 'Выиграй отбор и выйди к стримеру' },
  { key: 'beat', stat: 'beat', need: 1, tier: 3, icon: 'skull', title: 'Выше стримера', hint: 'Обыграй стримера в финале' },
  { key: 'five', stat: 'trophies', need: 5, tier: 3, icon: 'bag', title: 'Коллекционер', hint: 'Собери пять трофеев' },
  { key: 'win50', stat: 'wins', need: 50, tier: 4, icon: 'crown', title: 'Полсотни побед', hint: 'Выиграй пятьдесят матчей' },
  { key: 'boss1', stat: 'bosses', need: 1, tier: 1, icon: 'helm', title: 'Первый босс', hint: 'Победи Боцмана на карте' },
  { key: 'land1', stat: 'bosses', need: 5, tier: 3, icon: 'tower', title: 'У самых ворот', hint: 'Победи всех пятерых боссов на карте' },
  { key: 'gate', stat: 'gate', need: 1, tier: 4, icon: 'gate', title: 'Открывал ворота', hint: 'Помоги открыть ворота на карте. После открытия его уже не получить' },
  { key: 'stars60', stat: 'mapstars', need: 60, tier: 4, icon: 'star', title: 'Без единой царапины', hint: 'Собери все 60 звёзд первой земли' },
  { key: 'fish5', stat: 'fish', need: 5, tier: 2, icon: 'fish', title: 'Терпеливый', hint: 'Вытащи из озера пять разных находок' },
  { key: 'deal1', stat: 'deals', need: 1, tier: 1, icon: 'swap', title: 'По рукам', hint: 'Поменяйся находкой с другим игроком' },
  { key: 'pond', stat: 'pond', need: 7, tier: 3, icon: 'pike', title: 'Всё озеро', hint: 'Собери все семь находок озера. Чего не поймал, то выменяй' },
  { key: 'cave', stat: 'cave', need: 3, tier: 3, icon: 'moon', secret: true, title: 'Голос из темноты', hint: 'Ты приходил к пещере, пока она не ответила' },
  { key: 'found', stat: 'found', need: 1, tier: 3, icon: 'mask', secret: true, title: 'Знакомый незнакомца', hint: 'Ты заметил того, кого не должно было быть' },
  { key: 'stub', stat: 'stub', need: 1, tier: 2, icon: 'heart', secret: true, title: 'Не сдаюсь', hint: 'Десять турниров без единого финала, и ты всё ещё здесь' },
  { key: 'double', stat: 'beatch', need: 2, tier: 4, icon: 'star', secret: true, title: 'Гроза эфира', hint: 'Ты обыграл двух разных стримеров' },
];
export function bagStore(db, one, quest, clans) {
  const stats = async u => {
    const s = await one(`select count(distinct l.tournament_id)::int as tours, count(distinct coalesce(l.chan_uid::text, l.channel))::int as chans, count(distinct (l.created_at at time zone 'UTC')::date)::int as days, count(distinct t.game)::int as games,
        count(*) filter (where l.kind = 'win')::int as wins, count(*) filter (where l.kind = 'champ')::int as champ, count(*) filter (where l.kind = 'beat')::int as beat, count(*) filter (where l.kind = 'fan')::int as guess,
        count(distinct coalesce(l.chan_uid::text, l.channel)) filter (where l.kind = 'beat')::int as beatch
      from ledger l left join tournaments t on t.id = l.tournament_id where l.user_id = $1 and l.kind in ('play', 'win', 'champ', 'final', 'beat', 'fan')`, [u]);
    const x = await one(`select (select count(*)::int from trophy_own where user_id = $1) as trophies, (select count(*)::int from trophy_own o join trophies t on t.id = o.trophy_id where o.user_id = $1 and t.kind = 'found') as found,
        (select count(*)::int from clan_members where user_id = $1) as clan, (accent <> '' or motto <> '')::int as face,
        (select count(*)::int from trek where user_id = $1 and level % 4 = 0) as bosses, (select coalesce(sum(stars), 0)::int from trek where user_id = $1) as mapstars,
        (select count(*)::int from gate_help h join gates g on g.n = h.gate and g.opened_at is not null where h.user_id = $1) as gate, (select count(*)::int from items where user_id = $1 and key not in ('key', 'stone') and coalesce(caught, n) > 0) as fish, (select count(*)::int from items where user_id = $1 and key not in ('key', 'stone', 'watcher')) as pond, (select count(*)::int from swaps where state = 'done' and (user_id = $1 or taker = $1)) as deals, coalesce((select cave::int from lake where user_id = $1), 0) as cave from users where id = $1`, [u]);
    return { ...s, ...x, stub: s.tours >= 10 && !s.champ ? 1 : 0 };
  };
  return {
    bag: async user => {
      const s = await stats(user), had = new Map((await db.q('select key, id, got_at from achievements where user_id = $1', [user])).rows.map(r => [r.key, r])), fresh = new Set();
      for (const a of ACH) if (!had.has(a.key) && s[a.stat] >= a.need) { const r = await one('insert into achievements (user_id, key) values ($1, $2) on conflict do nothing returning key, id, got_at', [user, a.key]); if (r) { had.set(a.key, r); fresh.add(a.key); } }
      const rank = new Map((await db.q('select a.key, (select count(*)::int from achievements b where b.key = a.key and b.id <= a.id) as n from achievements a where a.user_id = $1', [user])).rows.map(r => [r.key, r.n]));
      const achs = ACH.map(a => { const h = had.get(a.key), base = { key: a.key, tier: a.tier, got: !!h };
        return h ? { ...base, icon: a.icon, title: a.title, hint: a.hint, secret: !!a.secret, at: h.got_at, n: rank.get(a.key), fresh: fresh.has(a.key) } : a.secret ? { key: 'secret' + ACH.indexOf(a), tier: a.tier, got: false, secret: true } : { ...base, icon: a.icon, title: a.title, hint: a.hint, have: Math.min(a.need, s[a.stat]), need: a.need }; });
      const own = new Map((await db.q('select key, n, at from items where user_id = $1', [user])).rows.map(r => [r.key, r]));
      const items = ITEMS.map(({ w, ...i }, k) => { const h = own.get(i.key); return h ? { ...i, secret: false, got: h.n > 0, n: h.n, at: h.at } : i.secret ? { key: 'hid' + k, tier: i.tier, got: false, secret: true } : { ...i, got: false }; });
      return { achs, items, trophies: await quest.trophies(user), worn: await quest.worn(user), look: await clans.lookOf(user, true), clan: await clans.clanOf(user, true) };
    },
  };
}
