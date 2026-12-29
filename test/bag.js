// Инвентарь: достижения считаются из игр, выдаются один раз, секретное не выдаёт себя, чужого не видно, после удаления ничего не остаётся.
import { openStore } from '../store.js';
import { ACH } from '../bag.js';
const fail = m => { console.error('ПРОВАЛ:', m); process.exit(1); }, ok = (c, m) => { if (!c) fail(m); };
const s = await openStore(null), mk = n => s.user({ id: 'x' + n, login: n, name: n, created: '2019-01-01' }).then(u => u.id);
const [o1, o2, a, b] = [await mk('stream1'), await mk('stream2'), await mk('anna'), await mk('boris')];
const row = async (ch, uid, list) => s.award(ch, null, list, uid), got = r => r.achs.filter(x => x.got).map(x => x.key).sort().join();
let r = await s.bag(a); ok(!got(r) && r.achs.length === ACH.length, 'новичок уже что-то получил: ' + got(r));
ok(r.achs.filter(x => x.secret).every(x => !x.title && !x.hint && !x.icon && !/found|stub|double/.test(x.key)), 'секрет выдал себя');
await row('stream1', o1, [{ user: a, delta: 10, why: 'Участие в турнире', kind: 'play' }, { user: a, delta: 15, why: 'Победа в матче', kind: 'win' }, { user: a, delta: 100, why: 'Обыграл стримера', kind: 'beat' }]);
r = await s.bag(a); ok(/beat/.test(got(r)) && /win1/.test(got(r)) && !/double/.test(got(r)), 'не те достижения: ' + got(r)); ok(r.achs.find(x => x.key === 'win1').fresh, 'не помечено новым');
r = await s.bag(a); ok(!r.achs.some(x => x.fresh), 'новое показано дважды'); ok(r.achs.find(x => x.key === 'win10').have === 1, 'прогресс');
await row('stream2', o2, [{ user: a, delta: 100, why: 'Обыграл стримера', kind: 'beat' }, { user: b, delta: 15, why: 'Победа в матче', kind: 'win' }]);
r = await s.bag(a); ok(r.achs.find(x => x.key === 'double')?.title, 'секрет не открылся'); r = await s.bag(b); ok(r.achs.find(x => x.key === 'win1').n === 2 && !/beat/.test(got(r)), 'номер получения или чужое достижение');
await Promise.all([s.bag(b), s.bag(b), s.bag(b)]);
ok((await s.exportMe(a)).achievements.length >= 3, 'нет в выгрузке'); await s.erase(a); r = await s.bag(b); ok(r.achs.find(x => x.key === 'win1').n === 1, 'следы удалённого');
console.log('инвентарь и достижения работают\nВСЁ ОК'); process.exit(0);
