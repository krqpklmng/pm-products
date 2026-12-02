// Renders cms/docs/manual/*.md to static HTML (no dependencies; all raw HTML is escaped).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontMatter, pageFiles } from '../cms/scripts/manual/check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const BASE = '/cms/manual';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeUrl = (u) => (/^(https?:|mailto:|\/|#|[\w.-]+(\/|$))/i.test(u) && !/^\s*javascript:/i.test(u) ? u : '#');
const imgUrl = (u) => (u.startsWith('img/') ? `${BASE}/${u}` : safeUrl(u));

function inline(raw) {
  return esc(raw)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, a, u) => `<img src="${imgUrl(u)}" alt="${a}" loading="lazy">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => `<a href="${safeUrl(u)}">${t}</a>`)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

export function renderMarkdown(md) {
  const lines = md.split(/\r?\n/), out = [];
  for (let i = 0; i < lines.length; ) {
    const l = lines[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if ((m = /^(#{1,3}) (.+)$/.exec(l))) { out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++; continue; }
    if (l.trim().startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      const body = rows.filter((_, k) => k !== 1);
      out.push(`<table><thead><tr>${body[0].map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.slice(1).map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    const list = /^\d+\. /.test(l) ? 'ol' : /^- /.test(l) ? 'ul' : null;
    if (list) {
      const re = list === 'ol' ? /^\d+\. (.*)$/ : /^- (.*)$/, items = [];
      while (i < lines.length && (m = re.exec(lines[i]))) { items.push(`<li>${inline(m[1])}</li>`); i++; }
      out.push(`<${list}>${items.join('')}</${list}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3} |\d+\. |- |\|)/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}

const groupOf = (roles) => (roles.includes('cashier') || roles.includes('stacker') ? 'Daily work' : roles.includes('admin') ? 'Managers' : roles.includes('coach') ? 'Coaches' : 'Owners');
const ORDER = ['Daily work', 'Managers', 'Owners', 'Coaches'];

function shell(title, bodyHtml, nav, index) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · CMS manual</title><link rel="stylesheet" href="${BASE}/manual.css"></head><body>
<header><a class="brand" href="${BASE}/">CMS manual</a><input id="q" type="search" placeholder="Search the manual" aria-label="Search the manual" autocomplete="off"></header>
<div class="wrap"><nav aria-label="Manual pages">${nav}</nav><main><ul id="hits" hidden></ul>${bodyHtml}</main></div>
<script>const INDEX=${JSON.stringify(index).replace(/</g, '\\u003c')};const q=document.getElementById('q'),hits=document.getElementById('hits');q.addEventListener('input',()=>{const t=q.value.trim().toLowerCase();hits.innerHTML='';hits.hidden=!t;if(!t)return;INDEX.filter(p=>p.text.includes(t)).slice(0,12).forEach(p=>{const li=document.createElement('li'),a=document.createElement('a');a.href=p.url;a.textContent=p.title;li.append(a);hits.append(li)});if(!hits.children.length)hits.textContent='No pages found.'});</script></body></html>`;
}

/** Writes one page per .md plus an index. Returns the paths written. */
export function buildManual(srcDir, outDir) {
  const pages = pageFiles(srcDir).map((f) => {
    const { data, body } = parseFrontMatter(readFileSync(join(srcDir, f), 'utf8'));
    return { slug: f.replace(/\.md$/, ''), title: String(data.title ?? f), roles: Array.isArray(data.roles) ? data.roles : [], body };
  });
  const content = pages.filter((p) => p.slug !== 'index');
  const groups = ORDER.map((g) => [g, content.filter((p) => p.slug !== 'getting-started' && groupOf(p.roles) === g).sort((a, b) => a.title.localeCompare(b.title))]).filter(([, l]) => l.length);
  const link = (p) => `<li><a href="${BASE}/${p.slug}/">${esc(p.title)}</a></li>`;
  const nav = `<ul><li><a href="${BASE}/">Home</a></li>${content.some((p) => p.slug === 'getting-started') ? `<li><a href="${BASE}/getting-started/">Getting started</a></li>` : ''}</ul>` + groups.map(([g, l]) => `<h2>${g}</h2><ul>${l.map(link).join('')}</ul>`).join('');
  const index = content.map((p) => ({ title: p.title, url: `${BASE}/${p.slug}/`, text: `${p.title} ${p.body}`.toLowerCase() }));
  mkdirSync(outDir, { recursive: true });
  const written = [];
  for (const p of pages) {
    const dir = p.slug === 'index' ? outDir : join(outDir, p.slug);
    mkdirSync(dir, { recursive: true });
    const home = p.slug === 'index' ? `<h2>All pages</h2>${groups.map(([g, l]) => `<h3>${g}</h3><ul>${l.map(link).join('')}</ul>`).join('')}` : '';
    writeFileSync(join(dir, 'index.html'), shell(p.title, renderMarkdown(p.body) + home, nav, index));
    written.push(join(dir, 'index.html'));
  }
  cpSync(join(here, 'manual.css'), join(outDir, 'manual.css'));
  if (existsSync(join(srcDir, 'img'))) cpSync(join(srcDir, 'img'), join(outDir, 'img'), { recursive: true });
  return written;
}
