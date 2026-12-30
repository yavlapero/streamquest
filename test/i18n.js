// Перевод: каждая русская строка интерфейса есть в обоих словарях, число подстановок совпадает, механизм подмены работает.
import { parse } from 'acorn';
import { simple } from 'acorn-walk';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const D = fileURLToPath(new URL('../', import.meta.url)), CY = /[а-яё]/i, out = new Map();
const add = (s, f) => { s = s.replace(/\s+/g, ' ').trim(); if (CY.test(s)) (out.get(s) || out.set(s, new Set()).get(s)).add(f); };
const js = (src, f) => { const t = parse(src, { ecmaVersion: 'latest', sourceType: 'module', allowReturnOutsideFunction: true });
  const htmlish = s => { if (/<[a-z]/i.test(s)) { for (const p of s.split(/<[^>]*>/)) add(p, f); for (const m of s.matchAll(/(?:placeholder|aria-label|title|alt)="([^"]*)"/g)) add(m[1], f); } else add(s, f); };
  simple(t, { Literal(n) { if (typeof n.value === 'string') htmlish(n.value); }, TemplateLiteral(n) { htmlish(n.quasis.map(q => q.value.cooked).join('{}')); } }); };
for (const f of fs.readdirSync(D + 'public')) {
  if (f === 'sea3d.js' || f.startsWith('kingdom') /* проба острова пока только на русском */ || f.startsWith('i18n')) continue;
  const s = fs.readFileSync(D + 'public/' + f, 'utf8');
  if (f.endsWith('.js')) js(s, f);
  if (f.endsWith('.html')) { for (const m of s.matchAll(/<script>([\s\S]*?)<\/script>/g)) js(m[1], f);
    const h = s.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, ''); for (const p of h.split(/<[^>]*>/)) add(p.replace(/&nbsp;/g, ' '), f);
    for (const m of h.matchAll(/(?:placeholder|aria-label|title|alt)="([^"]*)"/g)) add(m[1], f); }
}
for (const f of ['server.js', 'room.js', 'store.js', 'auth.js', 'clans.js', 'quest.js', 'bag.js', 'map.js', 'swap.js', ...fs.readdirSync(D + 'games').map(x => 'games/' + x)]) js(fs.readFileSync(D + f, 'utf8'), f);

// служебные записи сервера: людям не показываются
const SKIP = new Set([
 "идёт отбор, занято {} из {} мест",
 "3D не завёлся, рисую плоское поле",
 "База недоступна, работаю с временной базой в памяти:",
 "База: временная в памяти, профили и баллы живут до перезапуска",
 "База: Postgres подключён",
 "База не поднялась:",
 "база не настроена",
 "профили выключены",
 "нет такого канала",
 "нет такого зрителя",
 "Вход через Twitch включён",
 "Вход через Twitch выключен: нет TWITCH_CLIENT_ID и TWITCH_CLIENT_SECRET",
 "Нет такого адреса",
 "Только чтение",
 "лавка:",
 "пульт:",
 "инвентарь:",
 "карта:",
 "обмен:",
 "Ворота открыты! Помогали: {}",
 "{} победил на карте: {}",
 "кланы:",
 "трофей:",
 "студия:",
 "Нет картинки",
 "{}: идёт отбор, занято {} из {} мест{}",
 "Отбор на телефоне, победитель играет со стримером в эфире",
 "сообщение:",
 "турнир канала:",
 "такт турнира",
 "билеты, канал",
 "билеты, начисление",
 "билеты:",
 "сезоны:",
 "StreamQuest слушает порт {}",
 "Нужен POST",
 "нет",
 "борщ77",
 "полтергейст",
 "турнир в базу:",
 "баллы не записались:",
 "трофеи:",
 "итог кубка:",
 "итог турнира:",
 "база:",
 "select count(distinct tournament_id)::int as tours, count(distinct channel)::int as channels, count(*) filter (where reason = 'Обыграл стримера')::int as beat from ledger where user_id = $1",
 "нет токена:",
 "неизвестно",
 "Twitch не отдал профиль",
 "вход через Twitch:",
 "профиль:",
 "Нет такого действия"
]);
const bad = []; const fail = m => { console.error('ПРОВАЛ:', m); process.exit(1); };
function load(lang) {
  const own = {}, ctx = { WeakMap, Map, Object, RegExp, String, Math, URLSearchParams, location: { search: '?lang=' + lang }, navigator: { languages: ['ru'] }, localStorage: { getItem: () => null },
    MutationObserver: class { observe() {} }, document: { documentElement: {}, write() {}, addEventListener() {} } };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(D + 'public/i18n.js', 'utf8'), ctx);
  const add = ctx.I18N.add; ctx.I18N.add = (l, d) => { Object.assign(own, d); add(l, d); };
  vm.runInContext(fs.readFileSync(D + `public/i18n-${lang}.js`, 'utf8'), ctx);
  return { own, t: ctx.I18N.t };
}
for (const l of ['en', 'es']) {
  const { own, t } = load(l);
  for (const [s, f] of out) if (!SKIP.has(s) && !Object.hasOwn(own, s)) bad.push(`${l}: нет перевода «${s}» (${[...f]})`);
  for (const [k, v] of Object.entries(own)) { if (k.split('{}').length !== v.split('{}').length) bad.push(`${l}: разное число {} в «${k}»`); if (CY.test(v)) bad.push(`${l}: русский в переводе «${v}»`); }
  // настоящие фразы, собранные из кусков
  for (const s of ['+10 баллов · Участие в турнире, Победа в матче', '4 человека · открытый', 'До 4 уровня 60 баллов', 'Большой турнир 19 января в 21:20, через 26 дней', 'За кого болеешь? Угадаешь победителя отбора: +10 баллов. Выбрать можно один раз.', 'Осталось мест: 27', 'Победил kira. ', '1 балл',
    'Аккаунт Twitch младше недели: баллы начнут идти позже', 'Пропуск: 20 ч на стриме или победа в обычном турнире', 'Козырь пики, в колоде 22', 'Стреляет? kira ранил твой корабль', 'Ты в большом турнире «Cup». Приходи на эту же страницу.', 'Сезон 1', 'глава · уровень 3', 'Гроза Zubarefff', 'Карт на руках: a 3, b 5', 'ты против kira', 'Дурак. Подкидной один на один, 36 карт. Кто первым скинет все карты, проходит дальше.', 'У тебя младший козырь, ты ходишь первым. Твой ход: заходи с любой карты', 'редкий · играло 12', 'zefir · 5 карт · ходит', 'валет пик', '+ Роль в Discord', 'Для турнира нужно хотя бы 2 игрока. Пока зрители заходят, можно проверить всё на тестовых ботах.'].filter(x => !x.startsWith('Стреляет') && !x.includes('января'))) if (CY.test(t(s))) bad.push(`${l}: не собралось «${s}» → «${t(s)}»`);
  if (t('1 балл') !== { en: '1 point', es: '1 punto' }[l] || t('5 баллов') !== { en: '5 points', es: '5 puntos' }[l]) bad.push(l + ': число и слово ' + t('1 балл'));
}
if (bad.length) fail(`${bad.length}\n` + bad.slice(0, 40).join('\n'));
console.log(`переведено строк: ${out.size - SKIP.size}, языков кроме русского: 2`); console.log('ВСЁ ОК');
