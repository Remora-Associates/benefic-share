// A small Markdown renderer for the Tutorials page (no CDN, no dependencies): headings, paragraphs, ordered / bullet lists
// (nested by indent), fenced code, inline code, bold, italic, links, images, tables, block quotes, rules.
// Everything is HTML-escaped first; links to another tutorial ("02-first-video.md") open it in the Studio, relative images
// load from /tutorials/.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function href(u) {
  u = u.trim();
  if (/^(https?:|mailto:)/i.test(u)) return { url: u, ext: true };
  if (/^#/.test(u)) return { url: u, ext: false };
  const m = /^(?:\.\/)?([\w.-]+)\.md(#.*)?$/i.exec(u);
  if (m) return { url: `#/tutorials/${encodeURIComponent(m[1])}`, ext: false };
  if (/^javascript:/i.test(u)) return { url: '#', ext: false };
  return { url: u, ext: false };
}
const imgSrc = (u) => (/^(https?:|\/|data:image\/)/i.test(u) ? u : `/tutorials/${u.replace(/^\.\//, '')}`);

/** Inline Markdown → HTML (the text is escaped here). */
export function inline(text) {
  const codes = [];
  let s = String(text).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, u) => `<img src="${esc(imgSrc(u.replace(/&amp;/g, '&')))}" alt="${alt}" loading="lazy">`);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => { const h = href(u.replace(/&amp;/g, '&')); return `<a href="${esc(h.url)}"${h.ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`; });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?=[^\w*]|$)/g, '$1<em>$2</em>').replace(/(^|[^\w])_([^_\s][^_]*?)_(?=[^\w]|$)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[Number(i)])}</code>`);
}

const slug = (t) => t.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');

/** Block Markdown → HTML. */
export function markdown(src) {
  const L = String(src).replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const listRe = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
  while (i < L.length) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = /^```\s*([\w-]*)/.exec(l))) {   // fenced code
      const body = []; i++;
      while (i < L.length && !/^```/.test(L[i])) body.push(L[i++]);
      i++;
      out.push(`<pre class="code"${m[1] ? ` data-lang="${esc(m[1])}"` : ''}><button class="copy" type="button" title="Copy">Copy</button><code>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) { const n = m[1].length, h = inline(m[2]); out.push(`<h${n} id="${slug(h)}">${h}</h${n}>`); i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(l)) { const q = []; while (i < L.length && /^>\s?/.test(L[i])) q.push(L[i++].replace(/^>\s?/, '')); out.push(`<blockquote>${markdown(q.join('\n'))}</blockquote>`); continue; }
    if (l.includes('|') && i + 1 < L.length && isTableSep(L[i + 1])) {   // table
      const head = cells(l); i += 2; const rows = [];
      while (i < L.length && L[i].includes('|') && L[i].trim()) rows.push(cells(L[i++]));
      out.push(`<div class="tablewrap"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (listRe.test(l)) {   // a list, nested by indent
      const lines = [];
      while (i < L.length && (listRe.test(L[i]) || (/^\s{2,}\S/.test(L[i]) && lines.length) || (!L[i].trim() && i + 1 < L.length && (listRe.test(L[i + 1]) || /^\s{2,}\S/.test(L[i + 1]))))) lines.push(L[i++]);
      out.push(list(lines));
      continue;
    }
    const para = [];
    while (i < L.length && L[i].trim() && !/^(```|#{1,4}\s|>\s?)/.test(L[i]) && !listRe.test(L[i]) && !(L[i].includes('|') && i + 1 < L.length && isTableSep(L[i + 1]))) para.push(L[i++]);
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('\n');

  function list(lines) {
    const first = listRe.exec(lines.find((x) => listRe.test(x)));
    const base = first[1].length, ordered = /\d/.test(first[2]);
    const start = ordered ? parseInt(first[2], 10) : 1;
    const items = [];
    for (const raw of lines) {
      const mm = listRe.exec(raw);
      if (mm && mm[1].length <= base) items.push({ text: [mm[3]], sub: [] });
      else if (items.length) {
        const cur = items[items.length - 1];
        if (!raw.trim()) { if (cur.sub.length) cur.sub.push(''); continue; }
        if (listRe.test(raw) || cur.sub.length || /^\s*```/.test(raw)) cur.sub.push(raw); else cur.text.push(raw.trim());
      }
    }
    const tag = ordered ? 'ol' : 'ul';
    return `<${tag}${ordered && start !== 1 ? ` start="${start}"` : ''}>${items.map((it) => `<li>${inline(it.text.join(' '))}${it.sub.length ? subBlock(it.sub) : ''}</li>`).join('')}</${tag}>`;
  }
  function subBlock(sub) {
    const ind = Math.min(...sub.filter((x) => x.trim()).map((x) => /^\s*/.exec(x)[0].length));
    const txt = sub.map((x) => x.slice(ind)).join('\n');
    return markdown(txt);
  }
}
