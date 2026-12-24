// Модерация текстов зрителей. Три слоя:
// 1) фильтр сразу отказывает; 2) всё новое чужие видят только после одобрения, сам автор и его клан видят сразу;
// 3) жалобы: три разных живых игрока, и текст прячется до решения. Одобренное после жалоб жалобами больше не прячется.
export const REPORTS_HIDE = 3;
export const MOD_SCHEMA = `
alter table users add column if not exists motto_st int not null default 0;
alter table users add column if not exists win_st int not null default 0;
alter table clans add column if not exists name_st int not null default 0;
alter table clans add column if not exists motto_st int not null default 0;
create table if not exists mod_log (
  id serial primary key,
  kind text not null,
  ref int not null,
  text text not null,
  ok boolean not null,
  by_user int not null references users(id),
  created_at timestamptz not null default now()
);
create index if not exists mod_log_text on mod_log (lower(text), id desc);
create table if not exists reports (
  kind text not null,
  ref int not null,
  by_user int not null references users(id),
  created_at timestamptz not null default now(),
  primary key (kind, ref, by_user)
);
`;

// ---------- фильтр ----------
const LOOK = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у', 0: 'о', 3: 'з', 4: 'ч', 6: 'б', '@': 'а' };
const RU = ['хуй', 'хуе', 'хуя', 'хуи', 'пизд', 'бляд', 'блят', 'пидор', 'пидар', 'педик', 'гандон', 'гондон', 'мудак', 'мудил', 'залуп', 'шлюх', 'нигер', 'нигга', 'гитлер', 'зигхайл', 'холокост', 'чурк', 'черножоп', 'педофил'];
const EN = ['nigg', 'faggot', 'hitler', 'nazi', 'heil', 'fuck', 'cunt', 'whore', 'rapist', 'pedoph', 'childporn', 'pizdec', 'pizda', 'blyad', 'blyat', 'pidor', 'pidar', 'ebanut', 'nahuy', 'nahui', 'maricon', 'hijodeputa', 'hijaputa', 'gilipollas'];
// короткие слова ловим только целиком, иначе страдают «disputa» и «grape»
const WORDS = new Set(['fag', 'fags', 'rape', 'slut', 'bitch', 'dick', 'cock', 'kkk', 'puta', 'puto', 'putas', 'polla', 'zorra', 'mierda', 'cabron', 'sudaca', 'huy', 'hui', 'xuy', 'xui', 'suka', 'сука', 'суки', 'жид', 'жиды', 'хач', 'хачи', 'ссср88', '88', '1488', 'porn', 'porno', 'порно', 'секс', 'sex']);
// корень на «еб» ловим только в начале слова или после приставки, иначе страдают «хлебать» и «погребать»
const EB = /^долбоеб|^(?:вы|за|по|на|от|до|съ|у|разъ|объ|долбо|про|пере|не|подъ|взъ)*еб(?:[аулинео])/;
const BAD_TAGS = new Set(['SS', 'KKK', 'NIG', 'NIGR', 'NGR', 'FAG', 'FAGS', 'HH', 'HH88', '88', '1488', '14', 'ZOG', 'CUM', 'ANAL', 'ANUS', 'ASS', 'TITS', 'SEX', 'PORN', 'HUY', 'XYI', 'XYU', 'XYN', 'HUI', 'XUY', 'DICK', 'COCK', 'CUNT', 'SLUT', 'RAPE', 'NAZI', 'PUTA', 'PUTO', 'ISIS']);
export const badTag = t => BAD_TAGS.has(t);
export const hasLink = s => /https?:|www\.|t\.me|discord|\.(com|ru|gg|net|tv|org|io|me|es|рф|shop|link|bet)\b|@[a-z0-9_]{3,}|\d[\d\s()-]{8,}\d/i.test(String(s));
export function rude(s) {
  const low = String(s).normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '').toLowerCase().replace(/ё/g, 'е');
  if (/1488|14\/88/.test(low.replace(/\s/g, '')) || /[卐卍ᛋϟ]/.test(low)) return true;
  const flat = low.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  if ((flat.match(/[\p{L}\p{N}]+/gu) || []).some(w => WORDS.has(w))) return true;
  const en = flat.replace(/0/g, 'o').replace(/1|!/g, 'i').replace(/3/g, 'e').replace(/4|@/g, 'a').replace(/\$|5/g, 's').replace(/[^a-z]/g, '');
  const ru = [...low].map(c => LOOK[c] ?? c).join('').replace(/[^а-я]/g, ''), one = ru.replace(/(.)\1+/g, '$1');
  const words = low.split(/\s+/).map(w => [...w].map(c => LOOK[c] ?? c).join('').replace(/[^а-я]/g, '').replace(/(.)\1+/g, '$1')).filter(Boolean);
  if (words.length > 2 && words.every(w => w.length === 1)) words.push(words.join('')); // «е б а т ь»
  if (words.some(w => EB.test(w))) return true;
  return EN.some(w => en.includes(w)) || RU.some(w => ru.includes(w) || one.includes(w));
}

// куда смотреть: вид текста → таблица и колонки
const KIND = {
  clan_name: ['clans', 'name', 'name_st'], clan_motto: ['clans', 'motto', 'motto_st'],
  motto: ['users', 'motto', 'motto_st'], win: ['users', 'win_line', 'win_st'],
};
// что видят чужие: 0 на проверке, 1 одобрено, 2 одобрено после жалоб
export const clanName = (a = 'c') => `case when ${a}.name_st > 0 then ${a}.name else 'Клан ' || ${a}.tag end`;
export const shown = (col, st) => `case when ${st} > 0 then ${col} else '' end`;

export function modStore(db, one, minAgeDays) {
  return {
    // состояние нового текста. Пустой одобрен сам собой, уже одобренный раньше тоже, отклонённый не пройдёт
    textState: async (q, text) => {
      if (!text) return 1;
      const r = (await q('select ok from mod_log where lower(text) = lower($1) order by id desc limit 1', [text])).rows[0];
      return r ? (r.ok ? 1 : -1) : 0;
    },
    modQueue: async () => {
      const rows = (await db.q(`
        select 'clan_name' as kind, c.id as ref, c.name as text, c.tag as owner, '/clan/' || c.tag as link, c.created_at as at from clans c where not c.deleted and c.name_st = 0
        union all select 'clan_motto', c.id, c.motto, c.tag, '/clan/' || c.tag, c.created_at from clans c where not c.deleted and c.motto_st = 0 and c.motto <> ''
        union all select 'motto', u.id, u.motto, u.name, '/u/' || u.login, u.seen_at from users u where u.motto_st = 0 and u.motto <> ''
        union all select 'win', u.id, u.win_line, u.name, '/u/' || u.login, u.seen_at from users u where u.win_st = 0 and u.win_line <> ''
        order by at limit 100`)).rows;
      const rep = (await db.q('select kind, ref, count(*)::int as n from reports group by kind, ref')).rows;
      return rows.map(r => ({ ...r, reports: rep.find(x => x.ref === r.ref && x.kind === (r.kind.startsWith('clan') ? 'clan' : 'user'))?.n || 0 }));
    },
    // решение. Текст сверяем: автор мог поменять его, пока модератор думал
    modDecide: (by, kind, ref, text, ok, reason = 'other') => db.tx(async q => {
      const k = KIND[kind]; if (!k) return null;
      const [t, col, st] = k, cur = (await q(`select ${col} as text${t === 'clans' ? ', tag, leader' : ''} from ${t} where id = $1 for update`, [ref])).rows[0];
      if (!cur || cur.text !== text) return { stale: true };
      const who = t === 'clans' ? 'clan' : 'user', rep = (await q('select count(*)::int as n from reports where kind = $1 and ref = $2', [who, ref])).rows[0].n;
      if (ok) await q(`update ${t} set ${st} = $2 where id = $1`, [ref, rep ? 2 : 1]);
      // отклонённое имя клана заменяем нейтральным, остальное стираем. Тег в имени делает его неповторимым
      else await q(`update ${t} set ${col} = $2, ${st} = 1 where id = $1`, [ref, kind === 'clan_name' ? 'Клан ' + cur.tag : '']);
      // человек должен знать, что скрыли и почему
      if (!ok) await q('insert into notices (user_id, kind, text, reason) values ($1, $2, $3, $4)', [t === 'clans' ? cur.leader : ref, kind, text, reason]);
      await q('insert into mod_log (kind, ref, text, ok, by_user) values ($1, $2, $3, $4, $5)', [kind, ref, text, ok, by]);
      const left = t === 'clans' ? 'select 1 from clans where id = $1 and (name_st = 0 or (motto_st = 0 and motto <> \'\'))' : "select 1 from users where id = $1 and ((motto_st = 0 and motto <> '') or (win_st = 0 and win_line <> ''))";
      if (!(await q(left, [ref])).rows.length) await q('delete from reports where kind = $1 and ref = $2', [who, ref]);
      return { kind, ref, user: t === 'users' ? ref : null };
    }),
    // жалоба: один раз с аккаунта, считаются только не новые аккаунты, которые хоть раз сыграли
    report: (by, kind, key) => db.tx(async q => {
      const me = (await q(`select earned > 0 and (twitch_created is null or twitch_created <= now() - ($2 || ' days')::interval) as real from users where id = $1`, [by, String(minAgeDays)])).rows[0];
      const r = (await q(kind === 'clan' ? 'select id from clans where tag = $1 and not deleted for update' : 'select id from users where login = $1 for update', [key])).rows[0];
      if (!r || (kind === 'user' && r.id === by)) return { error: 'Не на кого жаловаться' };
      if (!me?.real) return { ok: true, weak: true };
      await q('insert into reports (kind, ref, by_user) values ($1, $2, $3) on conflict do nothing', [kind, r.id, by]);
      const n = (await q('select count(*)::int as n from reports where kind = $1 and ref = $2', [kind, r.id])).rows[0].n;
      let hid = false;
      if (n >= REPORTS_HIDE) for (const [t, , st] of Object.values(KIND)) if ((t === 'clans') === (kind === 'clan')) hid = (await q(`update ${t} set ${st} = 0 where id = $1 and ${st} = 1 returning id`, [r.id])).rows.length > 0 || hid;
      return { ok: true, hid, user: kind === 'user' ? r.id : null };
    }),
    modCount: async () => (await one(`select (select count(*) from clans where not deleted and (name_st = 0 or (motto_st = 0 and motto <> '')))::int + (select count(*) from users where (motto_st = 0 and motto <> '') or (win_st = 0 and win_line <> ''))::int as n`)).n,
    modLast: async () => (await db.q('select l.kind, l.text, l.ok, l.created_at, u.name as by from mod_log l join users u on u.id = l.by_user order by l.id desc limit 20')).rows,
    clanUsers: async id => (await db.q('select user_id from clan_members where clan_id = $1', [id])).rows.map(r => r.user_id),
  };
}
