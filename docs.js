// Справка, правила и данные: тексты лежат в docs/*.md на трёх языках, здесь превращаются в страницы.
import fs from 'node:fs';
import path from 'node:path';
const LANGS = ['ru', 'en', 'es'];
export const DOCS = ['help', 'rules', 'privacy'];
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const inline = t => esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+)\)/g, (_, a, u) => `<a href="${u}"${u[0] === '/' ? '' : ' rel="noopener noreferrer" target="_blank"'}>${a}</a>`);

// Кто отвечает за сайт. Настоящие имя и адрес задаёт владелец в настройках сервера, в коде их нет
export function ownerText(env) {
  const v = k => String(env[k] || '').trim().slice(0, 200), name = v('LEGAL_NAME'), mail = v('LEGAL_EMAIL'), addr = v('LEGAL_ADDRESS'), nif = v('LEGAL_NIF');
  if (!name) return {
    ru: 'StreamQuest делает частный разработчик, компании за ним нет. Сайт на раннем этапе: ничего не продаёт и рекламы не показывает. Написать ответственному за сайт и за данные можно через [форму связи](/contact).',
    en: 'StreamQuest is made by an individual developer, there is no company behind it. The site is at an early stage: it sells nothing and shows no ads. You can reach the person responsible for the site and the data through the [contact form](/contact).',
    es: 'StreamQuest lo hace un desarrollador particular, no hay una empresa detrás. La web está en una fase inicial: no vende nada ni muestra publicidad. Puedes escribir a la persona responsable de la web y de los datos con el [formulario de contacto](/contact).',
  };
  const tail = [addr, nif && `NIF ${nif}`, mail].filter(Boolean).join(', ');
  return { ru: `Сайт ведёт ${name}${tail ? ` (${tail})` : ''}. Написать можно и через [форму связи](/contact).`, en: `The site is run by ${name}${tail ? ` (${tail})` : ''}. You can also use the [contact form](/contact).`, es: `Responsable de la web: ${name}${tail ? ` (${tail})` : ''}. También puedes usar el [formulario de contacto](/contact).` };
}

function body(md, faq) {
  let out = '', list = false, open = false, n = 0; const toc = [];
  const end = () => { if (list) { out += '</ul>'; list = false; } }, shut = () => { end(); if (open) { out += '</div></details>'; open = false; } };
  for (const raw of md.split('\n').slice(1)) {
    const l = raw.trim(); if (!l) continue;
    let m;
    if ((m = l.match(/^## (.+?)(?: \{#([a-z]+)\})?$/))) { shut(); const id = m[2] || 's' + (++n); toc.push([id, m[1]]); out += `<h2 data-id="${id}">${inline(m[1])}</h2>`; }
    else if ((m = l.match(/^### (.+)$/))) { shut(); if (faq) { out += `<details><summary>${inline(m[1])}</summary><div>`; open = true; } else out += `<h3>${inline(m[1])}</h3>`; }
    else if ((m = l.match(/^- (.+)$/))) { if (!list) { out += '<ul>'; list = true; } out += `<li>${inline(m[1])}</li>`; }
    else { end(); out += `<p>${inline(l)}</p>`; }
  }
  shut();
  return { out, toc };
}

export function buildDocs(dir, shell, env) {
  const own = ownerText(env), pages = {};
  for (const d of DOCS) {
    const html = LANGS.map(l => {
      const md = fs.readFileSync(path.join(dir, `${d}.${l}.md`), 'utf8').replaceAll('{{owner}}', own[l]);
      const h1 = md.match(/^# (.+)$/m)[1], lead = md.split('\n')[1], b = body(md.split('\n').filter((_, i) => i !== 1).join('\n'), d === 'help');
      return `<article lang="${l}" data-title="${esc(h1)}" hidden><header><h1 class="disp">${esc(h1)}</h1><p class="lead">${inline(lead)}</p></header><nav class="toc">${b.toc.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join('')}</nav><div class="txt">${b.out}</div></article>`;
    }).join('\n');
    pages['/' + d] = Buffer.from(shell.replace('<!--DOC-->', html).replaceAll('{{page}}', d));
  }
  return pages;
}
