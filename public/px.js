// Пиксельный мир StreamQuest: люди на трибунах, трофеи и флаги кланов. Всё нарисовано здесь же, кодом.
// Человечек строится из ника: у одного ника всегда один и тот же человечек на любой странице.
(() => {
  // буквы: a контур, b тень, c цвет, d свет, e блик, w белый, k чёрный
  const ART = {
    cup: ['................', '...aaaaaaaaaa...', '.aaacdddddcbaaa.', '.a.acdeddccba.a.', '.a.acdeddccba.a.', '.a.acdeddccba.a.', '.aaacdddccbbaaa.', '...acdddccbba...', '....accccbba....', '.....accbba.....', '......acba......', '......acba......', '.....accbba.....', '....akkkkkka....', '....akddddka....', '....aaaaaaaa....'],
    crown: ['.......aa.......', '......aeea......', '.......aa.......', '.aa...acca...aa.', 'aeea..acca..aeea', '.aa..accdba..aa.', '.acaaccddbbaaba.', '.accacddcbbabba.', '.acccddddcbbbba.', '.accdddddccbbba.', '.accwdddwdcbwba.', '.accdddddccbbba.', '.aaaaaaaaaaaaaa.', '.acdddddcccbbba.', '.aaaaaaaaaaaaaa.', '................'],
    sword: ['.............aaa', '............aeda', '...........aedca', '..........aedca.', '.........aedca..', '........aedca...', '.......aedca....', '..aa..aedca.....', '.acca.adca......', '..acbadca.......', '...acbca........', '....acba........', '...akaccaa......', '..aka.accba.....', 'aaka...aaa......', 'aaa.............'],
    star: ['.......aa.......', '......aeea......', '......adda......', '.....aeddca.....', '.....aeddca.....', 'aaaaaaeddcaaaaaa', 'aeeeeeddddcccbba', '.aeddddddccccba.', '..aedddddcccba..', '...aeddddccba...', '...addddddcba...', '..aeddddddccba..', '..adddccccccba..', '.aeddca..acccba.', '.adca......acba.', '.aaa........aaa.'],
    flame: ['.......a........', '......aca.......', '......acca......', '.....accca..a...', '..a..accca.aca..', '.aca.accdcaaca..', '.acaaccddccacca.', '.accaccddcccccba', 'accccdddddcccbba', 'accdddeedddccbba', 'acdddeeeeddccbba', 'acddeewweedccbba', '.acdewwwwedcbba.', '.acdewwwwedcbba.', '..aacdeeedcbba..', '....aaaaaaaaa...'],
    skull: ['................', '...aaaaaaaaa....', '..aeeddddddca...', '.aeddddddddcca..', '.aedddddddddcba.', '.addddddddddcba.', '.adkkkdddkkkcba.', '.adkekdddkekcba.', '.addkkdddkkccba.', '.addddkkddcccba.', '..adddkkddccba..', '...addddddcba...', '...adadadacba...', '...adadadacba...', '...aaaaaaaaa....', '................'],
    bolt: ['.........aaaaa..', '........aeddca..', '.......aeddca...', '......aeddca....', '.....aeddca.....', '....aeddca......', '...aeddcaaaaa...', '..aeddddddcca...', '..aaaaaeddca....', '.....aeddca.....', '.....adcca......', '....adcca.......', '....acca........', '...acca.........', '...aca..........', '...aa...........'],
    diamond: ['................', '................', '...aaaaaaaaaa...', '..aeedacdacbba..', '.aeeddacdaccbba.', 'aeedddacddaccbba', 'aaaaaaaaaaaaaaaa', 'acdddaeddcabbbba', '.acddaeddcabbba.', '..acddaedcabba..', '...acdaedcaba...', '....acdadaba....', '.....acdaba.....', '......acba......', '.......aa.......', '................'],
    shield: ['.aaaaaaaaaaaaaa.', '.aeeeeeddcccbba.', '.aeddddwwccccba.', '.aeddddwwccccba.', '.aeddddwwccccba.', '.aewwwwwwwwwwba.', '.aewwwwwwwwwwba.', '.aeddddwwccccba.', '.aeddddwwccccba.', '..addddwwcccba..', '..addddwwcccba..', '...adddwwccba...', '...addddccbba...', '....addddcba....', '.....aaccaa.....', '.......aa.......'],
    eye: ['................', '..a...a..a...a..', '...a..a..a..a...', '....aaaaaaaa....', '..aawwwccwwwaa..', '.awwwwcddcwwwwa.', 'awwwwcdkkdcwwwwa', 'awwwwcdkkdcwwwwa', 'abwwwcdekdcwwwba', '.abwwbcddcbwwba.', '..aabwbccbwbaa..', '....aabwwbaa....', '......aaaa......', '................', '................', '................'],
    paw: ['................', '....aa....aa....', '...adda..adda...', '...aeca..aeca...', '.aaadca..adcaaa.', 'adaaaca..acaaada', 'aecaaa....aaaeca', 'adca..aaaa..adca', 'acca.aeddca.acca', '.aa.aedddcca.aa.', '...aedddddcca...', '..aeddddddccba..', '..adddddddccba..', '..addcaaaccbba..', '...aaa...aaaa...', '................'],
    moon: ['................', '.....aaaaa......', '...aaeedca......', '..aeeddca.......', '..aeddca....a...', '.aeddca....aea..', '.aeddca.....a...', '.aeddca.........', '.addcca.......a.', '.addccca....aaa.', '.adddcccaaaabba.', '..adddccccccba..', '..aaddcccccba...', '....aacccbaa....', '......aaaa......', '................'],
    snow: ['.......aa.......', '.....a.ee.a.....', '..a...aeea...a..', '.aea...ee...aea.', '..aea..dd..aea..', '...aea.dd.aea...', '.a..aeaddaea..a.', 'aeeeddddwddeeeea', 'aeeeeddwddddeeea', '.a..aeaddaea..a.', '...aea.dd.aea...', '..aea..dd..aea..', '.aea...ee...aea.', '..a...aeea...a..', '.....a.ee.a.....', '.......aa.......'],
  };
  // значки интерфейса: свои цвета. r красный, y жёлтый, g зелёный, u синий, s сталь, n дерево; большая буква темнее
  const UI = {
    swords: ['ww............ww', 'wss..........ssw', '.wss........ssw.', '..wss......ssw..', '...wss....ssw...', '....wss..ssw....', '.....wssssw.....', '......wssw......', '.....sswwss.....', '....ssw..wss....', 'y..ssw....wss..y', 'yyssw......wssyy', '.yyw........wyy.', '.nyyy......yyyn.', 'nn..y......y..nn', 'n..............n'],
    bag: ['................', '.....NNNNNN.....', '....Nn....nN....', '....N......N....', '..NNNNNNNNNNNN..', '.NnnnnnnnnnnnnN.', '.NnnnnnnnnnnnnN.', '.NNnnnnyynnnnNN.', '.NnNNNNyyNNNNnN.', '.NnnnnnYYnnnnnN.', '.NnnnnnnnnnnnnN.', '.NnnnnnnnnnnnnN.', '.NnnnnnnnnnnnnN.', '.NNnnnnnnnnnnNN.', '..NNNNNNNNNNNN..', '................'],
    cup: ['................', '...yyyyyyyyyy...', '.YYywwyyyyYYYYY.', '.Y.ywwyyyyYYY.Y.', '.Y.ywyyyyyYYY.Y.', '.YYywyyyyyYYYYY.', '....ywyyyyYY....', '.....yyyyYY.....', '.....yyyYY......', '......yYY.......', '......yY........', '......yY........', '.....yyYY.......', '....NNNNNN......', '....NnnnnN......', '....NNNNNN......'],
    banner: ['.NNNNNNNNNNNNNN.', '.NnnnnnnnnnnnnN.', '..RrrrrrrrrrrR..', '..RrrrrrrrrrrR..', '..RrrrryyrrrrR..', '..RrrryyyyrrrR..', '..RrryyyyyyrrR..', '..RrrryyyyrrrR..', '..RrrryrryrrrR..', '..RrrrrrrrrrrR..', '..RrrrrrrrrrrR..', '..RrrrrRRrrrrR..', '..RrrrR..RrrrR..', '..RrrR....RrrR..', '..RrR......RrR..', '..RR........RR..'],
    map: ['................', '..yyyyyyyyyyyy..', '.yyyyyyyyyyyyyy.', '.yyggyyyyYYyyyy.', '.yygggyyyyYYyyy.', '.yyyggyyyyyYYyy.', '.yyyyynnyyyyyyy.', '.yyyyyyynnyyyyy.', '.yuuyyyyyynyyyy.', '.yuuuyyyyynyyyy.', '.yyuuyyyyrynryy.', '.yyyyyyyyyrryyy.', '.yyyyyyyyrryryy.', '.YYYYYYYYYYYYYY.', '..NNNNNNNNNNNN..', '................'],
    door: ['....SSSSSSSS....', '..SSssssssssSS..', '.SssNNNNNNNNssS.', '.SsNnnnNnnnNNsS.', 'SsNnnnnNnnnnNNsS', 'SsNnnnnNnnnnnNsS', 'SsNnnnnNnnnnnNsS', 'SsNNNNNNNNNNNNsS', 'SsNnnnnNnnnnnNsS', 'SsNnnnyNynnnnNsS', 'SsNnnnyNynnnnNsS', 'SsNnnnnNnnnnnNsS', 'SsNNNNNNNNNNNNsS', 'SsNnnnnNnnnnnNsS', 'SsNnnnnNnnnnnNsS', 'SSSSSSSSSSSSSSSS'],
  };
  const UC = { r: '#ff5a4d', R: '#a82424', y: '#ffd83d', Y: '#c98a0a', g: '#6fd94a', u: '#4aa8ff', s: '#c3cddc', S: '#6b7689', n: '#c98a4b', N: '#6d4122', w: '#ffffff', k: '#14121c' };
  // круглая кнопка-жетон: золотой обод с бликом, цветное поле, значок в середине
  const FIELD = { red: ['#e0524a', '#a52a35', '#6e1628'], gold: ['#4f63d8', '#3140a4', '#1d2670'], blue: ['#35a6d8', '#1f6fae', '#134474'], green: ['#4fb65a', '#2b8346', '#175433'], purple: ['#9a62f2', '#6a35c4', '#421c86'], teal: ['#2fb8a6', '#1c8a80', '#0f5a58'] };
  function coin(name, field, img, wide) {
    const f = FIELD[field] || FIELD.purple, by = {}, N = 30, put = (c, x, y) => { (by[c] ||= Array.from({ length: N }, () => []))[y].push(x); };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x - 14.5, dy = y - 14.5, d = Math.hypot(dx, dy), l = (-dx - dy) / 21; if (d > 15) continue;
      put(d > 13.9 ? '#241203' : d > 11.4 ? (l > 0.55 ? '#fff0b0' : l > 0.05 ? '#ffc93a' : l > -0.5 ? '#d18a12' : '#8a5207') : d > 10.4 ? '#241203' : d > 9 && l > 0.45 ? mix(f[0], '#ffffff', 0.45) : dy < -3 ? f[0] : dy < 4 ? f[1] : f[2], x, y);
    }
    let s = ''; for (const [c, rows] of Object.entries(by)) { let p = ''; rows.forEach((xs, y) => { for (let i = 0; i < xs.length;) { let n = 1; while (xs[i + n] === xs[i] + n) n++; p += `M${xs[i]} ${y}h${n}v1h-${n}z`; i += n; } }); s += `<path fill="${c}" d="${p}"/>`; }
    return svg(N, N, s + (img ? `<image href="${img}" ${wide ? 'x="5" y="3.5" width="20" height="20"' : 'x="8" y="8" width="14" height="14"'} style="image-rendering:pixelated"/>` : paths(UI[name], UC, 7, 7)));
  }
  // достижения: рисунки, которых нет среди эмблем кланов
  const MORE = {
    swap: ['................', '..........aa....', '..........aea...', '.aaaaaaaaaaeda..', '.aeeeeeeeeeedda.', '.addddddddddcca.', '.aaaaaaaaaaeca..', '..........aca...', '....aa....aa....', '...aea..........', '..aedaaaaaaaaaa.', '.aeddeeeeeeeeea.', '.accdddddddddda.', '..acdaaaaaaaaaa.', '...aca..........', '....aa..........'],
    boot: ['................', '...aaaaaa.......', '...aeddba.......', '...aeddba.......', '...aaaaaa.......', '...aeddba.......', '...aeddba.......', '...aeddcaa......', '...aedddccaa....', '...aeddddcccaa..', '..aeddddddcccba.', '..aedddddddccba.', '..aaaaaaaaaaaaa.', '..akkkaa.akkkka.', '..aaaaa..aaaaaa.', '................'],
    glove: ['................', '....aaaaaaa.....', '..aaedddddcaa...', '.aeddddddddcba..', '.aeddddddddcba..', '.aeddddddddccba.', '.aedddddddaacba.', '.addddddddaccba.', '.adddddddaccba..', '.accddddaccba...', '..accccccccba...', '...aaaaaaaaa....', '...awwwwwwba....', '...awwwwwwba....', '...aaaaaaaaa....', '................'],
    brush: ['.............aa.', '............acba', '...........acba.', '..........acba..', '.........acba...', '........acba....', '.......acba.....', '......awwa......', '.....awwba......', '....aeeba.......', '...aeddba.......', '..aedddba.......', '..aeddba........', '.aeddba.........', '.aaaaa..........', '................'],
    map: ['................', '.aaaa.....aaaaa.', '.aeedaaaaaeedca.', '.aeddccccdeddca.', '.aeddcbbcdeddca.', '.aekdccbcdewdca.', '.aedkccccdwwwca.', '.aeddkccbdewdca.', '.aeddckcbdeddca.', '.aeddcckkdeddca.', '.aeddcccckkkdca.', '.aeddcbbcdeddca.', '.aeddaaaaaeddca.', '.aaaa.....aaaaa.', '................', '................'],
    joy: ['................', '................', '...aaaa..aaaa...', '..aeedaaaadcba..', '.aeddddddddccba.', '.aedkddddddwcba.', 'aedkkkdddwdcwcba', 'aeddkddddddwccba', 'aedddddkkdddccba', 'aeddddddddddccba', 'aedddaaaaaaccccba'.slice(0, 16), 'aeddba....accbba', 'accba......acbba', '.aaa........aaa.', '................', '................'],
    bag: ['................', '......aaaa......', '.....aeddba.....', '......abba......', '.....aeddba.....', '....aedddcba....', '...aeddddccba...', '..aeddwwdcccba..', '..aedwddwcccba..', '.aeddwddwccccba.', '.aedddwwdccccba.', '.aeddddddccccba.', '.accddddcccccba.', '..accccccccbba..', '...aaaaaaaaaa...', '................'],
    mask: ['................', '....aaaaaaaa....', '...abbbbbbbba...', '..abbbbbbbbbba..', '..abbkkkkkkbba..', '..abkkkkkkkkba..', '..abkeekkeekba..', '..abkeekkeekba..', '..abkkkkkkkkba..', '..abbkkkkkkbba..', '.abcbbkkkkbbcba.', '.abccbbbbbbccba.', 'abcccccbbcccccba', 'abcccccbbcccccba', 'aaaaaaaaaaaaaaaa', '................'],
    heart: ['................', '................', '..aaaa....aaaa..', '.aeedda..addcba.', 'aeewdddaaddddcba', 'aewddddddddddcba', 'aedddddkddddccba', 'aeddddkddddcccba', '.aeddddkdddccba.', '..aeddkdddccba..', '...aedddcccba...', '....aedccccba...'.slice(0, 16), '.....adccba.....', '......acba......', '.......aa.......', '................'],
    key: ['................', '................', '....aaaa........', '...aeddba.......', '..aedaacba......', '..adaaaacba.....', '..adaaaaccaaaaaa', '..adaaaaccddddda', '..acdaacccbbbbba', '...accccbaabaaba', '....aaaa..aba.aa', '...........a....', '................', '................', '................', '................'],
    fish: ['................', '................', '.....aaaa.......', '....aebbaa....aa', '..aaeeddccaa.aca', '.aeeeddddccbaaca', 'aeewkdddadccbcca', 'aeekkddaddccccba', 'aeddddddadccbcca', '.addddddccbbaaca', '..aaddcccbaa.aba', '....aabbaa....aa', '.....aaaa.......', '................', '................', '................'],
    perch: ['................', '....a.a.a.......', '...aeaeaeaa.....', '..aaeaeaeabaa.aa', '.aeedbddbddcaaca', 'aeeddbddbddcbcca', 'aewkdbddbddcccba', 'aekkdbddbddccca.', 'aedddbddbddcccba', '.addddddddccbcca', '..aaccccccbaaaca', '...aaaabaaa...aa', '......aba.......', '.......a........', '................', '................'],
    pike: ['................', '................', '................', '................', '.......aaaaa....', '..aaaaaeeeedaaaa', '.aeeeeeeddddcaca', 'aeewkeddbddbccca', 'adddkdddddddccca', 'aaaddddbddbdccca', '.acccccccccccaca', '..aaaaaacccaaaaa', '.......aaaa.....', '................', '................', '................'],
    lamp: ['.....aaaaa......', '....a.....aa....', '....a....aeea...', '...aaaa..aeda...', '.aaeeddaa.aa....', 'aeeddddddaa...aa', 'aeewwkddddcaaaca', 'aeewkkdddddcccca', 'addddddddddccca.', 'awawawadddccccca', '.adadadddcccaaca', 'aawawawdccca..aa', '.aaaaaccaaa.....', '.....aaa........', '................', '................'],
    caster: ['................', '......aaaa......', '.....akkkka.....', '....akaaaaka....', '..aakaeddcaka.aa', '.aeekkddddkkaaca', 'aeewkkkdddkkccca', 'aeekkkddddcccca.', 'aeddkddddddcccca', '.addkkkdddccaaca', '..aaddkkccaa..aa', '....aakkaa......', '......aaa.......', '................', '................', '................'],
    watcher: ['................', '....aaaaaaa.....', '..aabbbbbbbaa...', '.abbbbbbbbbbba.a', 'abbbaaaaaabbbbaa', 'abbawwwwwwabbbba', 'abawwcddcwwabbba', 'abawwdkkdwwabbba', 'abawwdkkdwwabbba', 'abawwcddcwwabbba', 'abbawwwwwwabbbba', 'abbbaaaaaabbbbaa', '.abbbbbbbbbbba.a', '..aabbbbbbbaa...', '....aaaaaaa.....', '................'],
    stone: ['................', '................', '................', '......aaaaa.....', '....aaeedddaa...', '...aeewedddcca..', '..aeewedddddcca.', '..aeeeddwdddccba', '.aedddddddwdccba', '.aeddwdddddcccba', '.addddddddcccbba', '.accddwdcccccba.', '..acccccccccbba.', '...aabbbbbbbaa..', '.....aaaaaaa....', '................'],
    helm: ['.......aaa......', '......aeeca.....', '.....aaeccaa....', '...aaeedddccaa..', '..aeeedddddccba.', '..aeedddddddcba.', '.aeedddddddccbba', '.aeddaaaaaaacbba', '.aedakkaakkkacba', '.aedakkaakkkacba', '.aeddaaaaaaacbba', '.aeddddacdddcbba', '.aeddddacdddcbba', '..aedddacdddcba.', '...aaaaa.aaaaa..', '................'],
    tower: ['.aaa.aaaaa.aaa..', '.aeaaaeddaaaca..', '.aeddddddddcca..', '.aaeddddddccaa..', '..aeddddddcca...', '..aeddkkddcca...', '..aeddkkddcca...', '..aeddddddcca...', '..aaeedddccaa...', '..aeddddddcca...', '..aedddddddca...', '..aeddkkddcca...', '.aeeddkkddccca..', '.aedddkkdddcca..', '.aaaaaaaaaaaaa..', '................'],
    gate: ['.aaaaaaaaaaaaaa.', '.aeeeeddddcccba.', 'aaaaaaaaaaaaaaaa', 'aedaaaaaaaaaacba', 'aedakkkeekkkacba', 'aedakkeeeekkacba', 'aedakkeeeekkacba', 'aedakkeeeekkacba', 'aedakkeeeekkacba', 'aedakkeeeekkacba', 'aedakkeeeekkacba', 'aedakkeeeekkacba', 'aedakeeeeeekacba', 'aedaeeeeeeeeacba', 'aaaaaaaaaaaaaaaa', '................'],
  };
  const ALL = { ...ART, ...MORE };
  const RAMP = [null, ['#23262e', '#5a6374', '#8b95a7', '#bcc5d4', '#f0f4fb'], ['#0b2342', '#1d63b8', '#3ea6ff', '#8fd0ff', '#e6f6ff'], ['#2c0a45', '#8427c4', '#c65bff', '#e5a6ff', '#fbeaff'], ['#3d2200', '#c47800', '#ffb800', '#ffdf6b', '#fff8d6']];
  const rgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };

  // рисунок из букв в SVG: одинаковые соседние точки сливаются в полоску
  function paths(rows, pal, dx = 0, dy = 0) {
    const by = {};
    rows.forEach((r, y) => { for (let x = 0; x < r.length;) { const c = r[x]; let n = 1; while (r[x + n] === c) n++; if (c !== '.') (by[c] ||= []).push(`M${x + dx} ${y + dy}h${n}v1h-${n}z`); x += n; } });
    return Object.entries(by).map(([c, d]) => `<path fill="${pal[c]}" d="${d.join('')}"/>`).join('');
  }
  const pal = r => ({ a: r[0], b: r[1], c: r[2], d: r[3], e: r[4], w: '#ffffff', k: '#14121c' });
  const svg = (w, h, inner) => `<svg viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${inner}</svg>`;
  const icon = (name, tier) => svg(16, 16, paths(ALL[name] || ART.star, pal(RAMP[tier] || RAMP[1])));
  // флаг клана: полотнище своего цвета на древке, знак вышит светлым
  const FLAG = ['.oooooooooooooooooooo.', 'oyyyyyyyyyyyyyyyyyyyyo', '.oooooooooooooooooooo.', ...Array(18).fill('.oLccccccccccccccccso.'), '.oLcccccccoocccccccso.', '.oLcccccoo..oocccccso.', '.oLcccoo......oocccso.', '.ooooo..........ooooo.'];
  function flag(name, color) {
    const p = { o: mix(color, '#0a0a10', 0.78), y: '#d8b36a', L: mix(color, '#ffffff', 0.3), c: mix(color, '#0a0a10', 0.18), s: mix(color, '#0a0a10', 0.42) };
    return svg(22, 25, paths(FLAG, p) + paths(ART[name] || ART.star, { a: p.o, b: mix(color, '#ffffff', 0.55), c: mix(color, '#ffffff', 0.72), d: mix(color, '#ffffff', 0.86), e: '#ffffff', w: '#ffffff', k: p.o }, 3, 4));
  }

  // ---------- люди ----------
  const SKIN = [['#f6cfa6', '#d9a679'], ['#e8b284', '#c48a5e'], ['#c98d5e', '#a36c43'], ['#9a623c', '#774728'], ['#6e4329', '#52301c'], ['#fbdcc4', '#e0b095']];
  const HAIR = ['#2a1d1a', '#5b3421', '#9c5a2b', '#e0b050', '#c8452e', '#f2f0ea', '#3a3f58', '#ff4fa0', '#38c5b4', '#7a5cff'];
  const SHIRT = ['#e5484d', '#f08c2e', '#f7ce46', '#5fbf4a', '#2ea9a0', '#3d8bff', '#7a4dff', '#d14fd1', '#e9e9f0', '#4a4d5c', '#a8683d', '#ff86a8'];
  const PANTS = ['#2f3550', '#4a3b2f', '#3b3b46', '#5a2f45', '#29524a', '#6b6f82'];
  function hash(s) { let h = 2166136261; for (const c of String(s).toLowerCase()) h = Math.imul(h ^ c.codePointAt(0), 16777619); h ^= h >>> 13; h = Math.imul(h, 1540483477); return (h ^ h >>> 15) >>> 0; }
  const W = 16, H = 24;
  function traits(seed) {
    let h = hash(seed) || 1; const n = k => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h % k; };
    return { skin: SKIN[n(SKIN.length)], hair: HAIR[n(HAIR.length)], shirt: SHIRT[n(SHIRT.length)], pants: PANTS[n(PANTS.length)], top: n(14), face: n(8), body: n(6), alt: SHIRT[n(SHIRT.length)] };
  }
  // pose: 0 стоит, 1 присел на выдохе, 2 руки вверх
  function person(c, ox, t, pose) {
    const y0 = pose === 1 ? 1 : 0, R = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(ox + x, y, w, h); }, dark = x => mix(x, '#0a0a14', 0.32);
    const sk = t.skin, hd = y0 + 2; // верх головы
    // ноги стоят на месте, тело ходит
    R(t.pants, 5, 18, 2, 4); R(t.pants, 9, 18, 2, 4); R('#15131d', 4, 22, 3, 2); R('#15131d', 9, 22, 3, 2);
    if (t.top === 1) R(dark(t.hair), 3, hd + 2, 10, 9); // длинные волосы сзади
    R(t.shirt, 4, y0 + 11, 8, 7); R(dark(t.shirt), 10, y0 + 11, 2, 7); R(t.pants, 4, 18, 8, 1);
    if (t.body === 1) { R(t.alt, 4, y0 + 13, 8, 1); R(t.alt, 4, y0 + 15, 8, 1); } if (t.body === 2) R(t.alt, 6, y0 + 13, 3, 3); if (t.body === 3) R(t.alt, 7, y0 + 11, 2, 7); if (t.body === 4) { R('#f4f4f8', 7, y0 + 11, 1, 3); R('#f4f4f8', 9, y0 + 11, 1, 3); }
    if (pose === 2) { R(t.shirt, 2, 7, 2, 6); R(dark(t.shirt), 12, 7, 2, 6); R(sk[0], 2, 4, 2, 3); R(sk[1], 12, 4, 2, 3); }
    else { R(t.shirt, 2, y0 + 11, 2, 4); R(dark(t.shirt), 12, y0 + 11, 2, 4); R(sk[0], 2, y0 + 15, 2, 2); R(sk[1], 12, y0 + 15, 2, 2); }
    // голова
    R(sk[0], 4, hd, 8, 9); R(sk[1], 10, hd, 2, 9); R(sk[1], 6, hd + 9, 4, 1);
    const e = t.face; R('#15131d', 6, hd + 4, 1, 2); R('#15131d', 9, hd + 4, 1, 2);
    if (e === 1 || e === 2) { R('#15131d', 5, hd + 4, 3, 2); R('#15131d', 8, hd + 4, 3, 2); R(e === 1 ? '#7fd6ff' : '#3a3550', 6, hd + 4, 1, 1); R(e === 1 ? '#7fd6ff' : '#3a3550', 9, hd + 4, 1, 1); }
    if (e === 3) { R(t.hair, 4, hd + 6, 8, 3); R(sk[1], 7, hd + 7, 2, 1); } if (e === 4) R('#a13a3a', 7, hd + 7, 2, 1); if (e === 5) R(t.hair, 6, hd + 6, 4, 1); if (e === 6) { R('#ff8f8f', 5, hd + 6, 1, 1); R('#ff8f8f', 10, hd + 6, 1, 1); }
    // причёски и головные уборы
    const h = t.hair, d = dark(h), a = t.alt, k = t.top;
    if (k === 0) { R(h, 4, hd - 1, 8, 3); R(d, 10, hd - 1, 2, 3); R(h, 4, hd + 2, 1, 2); }
    if (k === 1) { R(h, 3, hd - 1, 10, 3); R(h, 3, hd + 2, 1, 7); R(d, 12, hd, 1, 9); }
    if (k === 2) { R(h, 7, hd - 2, 3, 4); R(d, 9, hd - 2, 1, 4); }
    if (k === 3) { R(h, 3, hd - 1, 10, 3); R(h, 4, hd - 2, 3, 1); R(h, 9, hd - 2, 3, 1); R(h, 2, hd + 1, 2, 4); R(d, 12, hd + 1, 2, 4); }
    if (k === 5) { R(a, 4, hd - 1, 8, 3); R(dark(a), 10, hd - 1, 2, 3); R(dark(a), 3, hd + 2, 6, 1); }
    if (k === 6) { R(t.shirt, 3, hd - 1, 10, 2); R(t.shirt, 3, hd + 1, 1, 9); R(dark(t.shirt), 12, hd - 1, 1, 11); R(dark(t.shirt), 4, hd + 1, 8, 1); }
    if (k === 7) { R(h, 4, hd - 1, 8, 3); R('#e9e9f0', 3, hd - 2, 10, 1); R(a, 2, hd + 3, 2, 4); R(dark(a), 12, hd + 3, 2, 4); R('#e9e9f0', 3, hd - 1, 1, 4); R('#e9e9f0', 12, hd - 1, 1, 4); }
    if (k === 8) { R(h, 4, hd - 1, 8, 3); R(h, 3, hd - 2, 3, 2); R(h, 10, hd - 2, 3, 2); R('#ff9db5', 4, hd - 1, 1, 1); R('#ff9db5', 11, hd - 1, 1, 1); }
    if (k === 9) { R(a, 4, hd - 1, 8, 3); R(dark(a), 4, hd + 1, 8, 1); R('#f4f4f8', 7, hd - 2, 2, 1); }
    if (k === 10) { R(h, 4, hd - 1, 8, 2); R(h, 6, hd - 2, 4, 1); R(d, 10, hd - 1, 2, 2); }
    if (k === 11) { R(h, 3, hd - 1, 10, 3); R(h, 3, hd + 2, 2, 4); R(d, 11, hd + 2, 2, 4); }
    if (k === 12) { R(h, 4, hd - 1, 8, 2); R(a, 4, hd + 1, 8, 1); R(a, 12, hd + 1, 2, 1); }
    if (k === 13) { R(h, 4, hd - 1, 5, 4); R(d, 9, hd - 1, 3, 2); }
  }
  const cache = new Map();
  function sheet(seed, shirt) {
    const key = seed + '|' + (shirt || ''), got = cache.get(key); if (got) return got;
    const c = document.createElement('canvas'); c.width = W * 3; c.height = H; const x = c.getContext('2d'), t = traits(seed); if (shirt) t.shirt = shirt;
    for (let i = 0; i < 3; i++) person(x, i * W, t, i);
    if (cache.size > 900) cache.clear(); const r = { c, url: null, face: null }; cache.set(key, r); return r;
  }
  // человечек как элемент: size точек экрана на одну точку рисунка
  function guy(seed, { shirt, size = 3, cls = '' } = {}) {
    const s = sheet(seed, shirt), i = document.createElement('i'); s.url ||= s.c.toDataURL();
    i.className = 'guy ' + cls; i.setAttribute('aria-hidden', 'true'); i.style.cssText = `--s:${size}px;background-image:url(${s.url});animation-delay:${-(hash(seed) % 1400)}ms`; return i;
  }
  // лицо крупно: вместо кружка с буквой
  function face(seed) {
    const s = sheet(seed); if (s.face) return s.face;
    const c = document.createElement('canvas'); c.width = c.height = 14; const x = c.getContext('2d'), t = traits(seed);
    x.fillStyle = mix(t.alt === t.shirt ? '#6b5b95' : t.alt, '#17131f', 0.55); x.fillRect(0, 0, 14, 14); x.drawImage(s.c, 1, 0, 14, 14, 0, 0, 14, 14);
    return (s.face = c.toDataURL());
  }

  // ---------- трибуна: много людей на одном холсте ----------
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function crowd(cv, { rows = 1, scale = 3, step = 13, seed = 'x', who = [] } = {}) {
    const x = cv.getContext('2d'); let ppl = [], w = 0, h = 0, seen = false, cheer = 0, wave = null, last = 0, alive = 1;
    function lay() {
      const r = cv.getBoundingClientRect(); if (!r.width) return; w = Math.ceil(r.width / scale); h = Math.ceil(r.height / scale); cv.width = w; cv.height = h; x.imageSmoothingEnabled = false; ppl = [];
      for (let j = 0; j < rows; j++) { const y = h - H + 7 - (rows - 1 - j) * 9, n = Math.ceil(w / step) + 1; for (let i = 0; i < n; i++) { const k = hash(`${seed}${j}.${i}`); ppl.push({ x: i * step - (j % 2 ? step / 2 : 0) + k % 4 - 2, y, k, j, s: sheet(`${seed}${j}.${i}`).c }); } }
      // свои зрители садятся в первый ряд, поближе к середине
      const front = ppl.filter(p => p.j === rows - 1 && p.x > 8 && p.x < w - 24).sort((a, b) => Math.abs(a.x - w / 2) - Math.abs(b.x - w / 2)); who.forEach((s, i) => { if (front[i]) { front[i].s = sheet(s).c; front[i].me = true; } });
      draw(performance.now());
    }
    function draw(now) {
      x.clearRect(0, 0, w, h); let j = -1;
      for (const p of ppl) {
        if (p.j !== j) { if (j >= 0) { x.fillStyle = 'rgba(10,8,20,.42)'; x.globalCompositeOperation = 'source-atop'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over'; } j = p.j; }
        const gone = (p.k >>> 4) % 1000 / 1000 >= alive, hot = !gone && (now < cheer - (p.k % 500) || (wave && Math.abs(p.x - wave.x) < 26 && now - wave.t < 700));
        const up = hot && !calm.matches ? Math.abs(Math.sin(now / 90 + p.k % 7)) * 4 : 0, f = hot ? 2 : !calm.matches && Math.sin(now / 420 + p.k % 11) > 0.2 ? 1 : 0;
        x.globalAlpha = gone ? 0.16 : 1; x.drawImage(p.s, f * W, 0, W, H, Math.round(p.x), Math.round(p.y - up), W, H); x.globalAlpha = 1;
        if (p.me) { x.fillStyle = '#ffd83d'; const ax = Math.round(p.x) + 8, ay = Math.round(p.y - up) - 6 + (Math.sin(now / 200) > 0 ? 1 : 0); x.fillRect(ax - 2, ay, 5, 1); x.fillRect(ax - 1, ay + 1, 3, 1); x.fillRect(ax, ay + 2, 1, 1); }
      }
    }
    const loop = now => { if (!seen) return; if (now - last > 80) { last = now; draw(now); } requestAnimationFrame(loop); };
    new IntersectionObserver(es => { const v = es[0].isIntersecting; if (v && !seen) { seen = true; calm.matches ? draw(0) : requestAnimationFrame(loop); } else if (!v) seen = false; }).observe(cv);
    new ResizeObserver(lay).observe(cv);
    cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); wave = { x: (e.clientX - r.left) / scale - 8, t: performance.now() }; });
    cv.addEventListener('pointerdown', () => { cheer = performance.now() + 1600; });
    return { cheer: (ms = 900) => { cheer = Math.max(cheer, performance.now() + ms + 250); }, alive: v => { alive = v; if (calm.matches) draw(0); }, seat: l => { who = l; lay(); } };
  }
  // неподвижная трибуна картинкой: для шапок и фона
  let stillUrl = null;
  function still() {
    if (stillUrl) return stillUrl; const c = document.createElement('canvas'), n = 26, step = 13; c.width = n * step; c.height = 30; const x = c.getContext('2d');
    for (const j of [0, 1]) { for (let i = -1; i <= n; i++) x.drawImage(sheet(`s${j}.${(i + n) % n}`).c, i % 3 ? 0 : 32, 0, W, H, i * step + (j ? 0 : 6), j ? 12 : 2, W, H); if (!j) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(10,8,20,.55)'; x.fillRect(0, 0, c.width, 30); x.globalCompositeOperation = 'source-over'; } }
    return (stillUrl = c.toDataURL());
  }
  window.PX = { coin, still, ART, RAMP, icon, flag, guy, face, sheet, crowd, hash, mix, W, H, names: Object.keys(ART) };
})();
