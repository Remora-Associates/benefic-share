// M55 the Blog page (#/blog, #/blog/<slug>; turtle menu "Benefic Blog"): every post Benefic drafted from a RUBRIC script
// (engine/lib/blog.mjs), its preview in the website's look, its checks, and notes. Click a paragraph in the preview to
// pin a note to it; Claude applies notes with `benefic blog <slug> --notes` and marks them done. Approve = state approved
// (the PR is opened from the CLI; merging it on GitHub is what publishes).
import { $, $$, api, toast, esc, ago } from './ui.js';

const BG = { posts: [], slug: null, pin: null };
const PILL = { prep: 'queued', drafted: 'draft', approved: 'approved', pr: 'work', live: 'ok' };
const LABEL = { prep: 'source ready', drafted: 'draft', approved: 'approved', pr: 'PR open', live: 'live' };

export async function blogPage(P, slug) {
  BG.slug = slug || BG.slug;
  try { BG.posts = (await api('GET', '/api/blog')).posts || []; }
  catch (e) { P.innerHTML = `<div class="empty">Could not read the blog folder: ${esc(e.message)}</div>`; return; }
  if (BG.slug && !BG.posts.some((p) => p.slug === BG.slug)) BG.slug = null;
  if (!BG.slug && BG.posts.length) BG.slug = BG.posts[0].slug;
  draw(P);
}

function draw(P) {
  const cur = BG.posts.find((p) => p.slug === BG.slug);
  P.innerHTML = `<style>
    .bgw{display:grid;grid-template-columns:300px 1fr 320px;gap:16px;height:calc(100% - 70px);min-height:520px}
    .bgl{overflow:auto;display:flex;flex-direction:column;gap:8px}
    .bgi{display:block;text-align:left;padding:10px 12px;border:1px solid var(--line);border-radius:var(--r2);background:var(--s1);color:var(--t1);cursor:pointer}
    .bgi.on{border-color:var(--accent);background:var(--accent-a)}
    .bgi b{display:block;font-size:13px;margin-bottom:6px}.bgi small{color:var(--t3);font-size:11.5px}
    .bgf{border:1px solid var(--line);border-radius:var(--r3);overflow:hidden;background:#1d1420}
    .bgf iframe{width:100%;height:100%;border:0}
    .bgn{display:flex;flex-direction:column;gap:10px;overflow:auto}
    .bgn textarea{width:100%;min-height:90px;resize:vertical;box-sizing:border-box}
    .bgnote{padding:8px 10px;border:1px solid var(--line);border-radius:var(--r2);font-size:12.5px;color:var(--t2)}
    .bgnote.done{opacity:.55}.bgnote q{display:block;color:var(--t3);font-size:11.5px;margin-bottom:4px}
    .bgchk{font-size:12px;color:var(--t2);white-space:pre-wrap;font-family:var(--mono);max-height:160px;overflow:auto;border:1px solid var(--line);border-radius:var(--r2);padding:8px}
    @media (max-width:1100px){.bgw{grid-template-columns:1fr;height:auto}.bgf{height:70vh}}
  </style>
  <div class="page-head"><div><h1>Blog</h1><div class="sub">Posts for remoraassociates.com drafted from your RUBRIC scripts and finished reels. Click a paragraph in the preview to leave a note on it.</div></div><div class="spacer"></div><button id="bgRe" data-icon="refresh">Rescan</button></div>
  ${BG.posts.length ? `<div class="bgw">
    <div class="bgl">${BG.posts.map((p) => `<button class="bgi${p.slug === BG.slug ? ' on' : ''}" data-slug="${esc(p.slug)}"><b>${esc(p.title)}</b>
      <span class="pill ${PILL[p.state] || ''}">${esc(LABEL[p.state] || p.state)}</span>
      ${p.check ? `<span class="pill ${p.check.ok ? 'ok' : 'failed'}">${p.check.ok ? 'checks pass' : `${p.check.fails} fail`}</span>` : ''}
      ${p.openNotes ? `<span class="pill claude">${p.openNotes} note${p.openNotes > 1 ? 's' : ''}</span>` : ''}
      <br><small>${p.words ? `${p.words} words · ` : ''}${esc(p.script)}${p.updated ? ` · ${esc(ago(p.updated))}` : ''}</small></button>`).join('')}</div>
    <div class="bgf">${cur?.hasPreview ? `<iframe id="bgFrame" title="Preview" src="/blogfiles/${encodeURIComponent(cur.slug)}/preview.html?v=${encodeURIComponent(cur.updated || '')}"></iframe>` : `<div class="empty">No draft yet. Ask Claude: "write the blog post for ${esc(cur?.script || '')}".</div>`}</div>
    <div class="bgn" id="bgSide"></div>
  </div>` : '<div class="empty">No blog posts yet. Ask Claude to blog a script (benefic blog &lt;script-id&gt; --prep).</div>'}`;
  $('#bgRe', P).onclick = () => blogPage(P);
  $$('.bgi', P).forEach((b) => (b.onclick = () => { BG.slug = b.dataset.slug; BG.pin = null; history.replaceState(null, '', `#/blog/${encodeURIComponent(BG.slug)}`); draw(P); }));
  if (cur) side(P, cur);
}

async function side(P, cur) {
  const S = $('#bgSide', P);
  let notes = { notes: [] }; try { notes = await api('GET', `/api/blog/${encodeURIComponent(cur.slug)}/notes`); } catch {}
  const open = notes.notes.filter((n) => !n.done), done = notes.notes.filter((n) => n.done);
  S.innerHTML = `
    <div><b>${esc(cur.title)}</b><div class="sub" style="margin-top:4px">Target search: ${esc(cur.keyword || 'not set')}${cur.pr ? ` · <a href="${esc(cur.pr)}" target="_blank" rel="noopener">pull request</a>` : ''}</div></div>
    <div id="bgPin" class="sub">${BG.pin ? `Note on block ${BG.pin.block}: “${esc(BG.pin.text)}…” <a href="#" id="bgUnpin">clear</a>` : 'Note on the whole post (or click a paragraph first)'}</div>
    <textarea id="bgText" placeholder="What should change?"></textarea>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button id="bgAdd" class="primary">Add note</button>
      ${cur.state === 'drafted' && cur.check?.ok ? '<button id="bgOk">Approve for a PR</button>' : ''}
      ${cur.state === 'pr' ? '<button id="bgLive">Mark live (merged)</button>' : ''}</div>
    ${open.length ? `<div class="sub">Open notes</div>${open.map((n) => `<div class="bgnote">${n.quote ? `<q>block ${n.block}: ${esc(n.quote)}</q>` : ''}#${n.id} ${esc(n.text)}</div>`).join('')}` : ''}
    ${done.length ? `<div class="sub">Done</div>${done.map((n) => `<div class="bgnote done">#${n.id} ${esc(n.text)}${n.reply ? `<br><i>${esc(n.reply)}</i>` : ''}</div>`).join('')}` : ''}`;
  const un = $('#bgUnpin', S); if (un) un.onclick = (e) => { e.preventDefault(); BG.pin = null; side(P, cur); };
  $('#bgAdd', S).onclick = async () => {
    const text = $('#bgText', S).value.trim(); if (!text) return toast('Type the note first', null, { err: true });
    try { await api('POST', `/api/blog/${encodeURIComponent(cur.slug)}/note`, { text, block: BG.pin?.block ?? null, quote: BG.pin?.text || '' }); BG.pin = null; toast('Note added: Claude applies it with benefic blog --notes'); blogPage(P, cur.slug); }
    catch (e) { toast(e.message, null, { err: true }); }
  };
  const st = async (state) => { try { await api('POST', `/api/blog/${encodeURIComponent(cur.slug)}/state`, { state }); toast(state === 'approved' ? 'Approved: ask Claude to open the PR' : 'Marked live'); blogPage(P, cur.slug); } catch (e) { toast(e.message, null, { err: true }); } };
  const ok = $('#bgOk', S); if (ok) ok.onclick = () => st('approved');
  const lv = $('#bgLive', S); if (lv) lv.onclick = () => st('live');
}

// the preview posts {block, text} when a paragraph is clicked (blog.mjs previewHtml)
addEventListener('message', (e) => {
  if (!e.data || typeof e.data.block !== 'number' || !$('#bgSide')) return;
  BG.pin = { block: e.data.block, text: String(e.data.text || '').trim().slice(0, 80) };
  const f = $('#bgFrame'); if (f) f.contentWindow.postMessage({ hl: e.data.block }, '*');
  const pin = $('#bgPin'); if (pin) pin.innerHTML = `Note on block ${BG.pin.block}: “${esc(BG.pin.text)}…”`;
  $('#bgText')?.focus();
});
