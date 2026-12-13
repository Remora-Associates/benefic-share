// M25: the Brand page (#/brand, #/brand/<kit>). The creator profile interview (one question at a time, each answer saved
// straight away), the brand kit drawn from the tokens (logo on light and dark, swatches, contrast checks, fonts in real
// words, a sample hook / caption / lower third), client kits, and the user's own B-roll library.
import { $, $$, api, toast, esc, decorate } from './ui.js';

const LABEL = { creatorName: 'Name on camera', brandName: 'Brand', handle: 'Handle', platform: 'Main platform', niche: 'What the videos are about', website: 'Website', accent: 'Main colour', accent2: 'Second colour', display: 'Headline font', caption: 'Caption font', logo: 'Logo', brollDirs: 'B-roll folders', tagline: 'Tagline' };
const CHOICE = { instagram: 'Instagram', tiktok: 'TikTok', shorts: 'YouTube Shorts', youtube: 'YouTube', linkedin: 'LinkedIn', everywhere: 'Everywhere' };
const VERDICT = { PASS: ['pass', 'PASS'], 'OK (large text only)': ['ok', 'OK for big text'], LOW: ['low', 'LOW'] };
const COLOR_NAME = { ink: 'Text', paper: 'Card', accent: 'Main', accent2: 'Second', muted: 'Muted', stroke: 'Outline' };
const BR = { P: null, kit: null, data: null, cur: null, fonts: null, broll: null, fontQ: '', pollT: null };
const fileUrl = (p) => `/api/brand/file?path=${encodeURIComponent(p)}`;
const enc = encodeURIComponent;

// ---------- fonts on this PC, each drawn in its own face (loaded lazily through /api/brand/font) ----------
const faces = new Map();
function faceFor(family, style) {
  const k = `${family}|${style || ''}`;
  if (!faces.has(k)) {
    const name = `bf-${faces.size + 1}`;
    const st = document.createElement('style');
    st.textContent = `@font-face { font-family: "${name}"; src: url("/api/brand/font?family=${enc(family)}${style ? `&style=${enc(style)}` : ''}"); font-display: swap; }`;
    document.head.append(st); faces.set(k, name);
  }
  return `'${faces.get(k)}', '${family.replace(/['"\\]/g, '')}', system-ui, sans-serif`;   // single quotes: this goes inside style="…" attributes
}
const famOf = (f) => (f && typeof f === 'object' ? f.family : f) || 'Inter';

export async function brandPage(P, kit) {
  BR.P = P; if (BR.kit !== (kit || null)) BR.cur = null; BR.kit = kit || null;
  clearTimeout(BR.pollT);
  if (!BR.data || BR.data.kit !== BR.kit) P.innerHTML = '<div class="empty">Loading your brand…</div>';
  try { BR.data = await api('GET', `/api/brand${BR.kit ? `?kit=${enc(BR.kit)}` : ''}`); }
  catch (e) { P.innerHTML = `<div class="empty">Could not load the brand: ${esc(e.message)}</div>`; return; }
  draw();
  loadBroll();
}

function draw() {
  const P = BR.P, D = BR.data, iv = D.interview;
  const showQ = BR.cur ? iv.rows.find((r) => r.id === BR.cur) : iv.next;
  const answered = iv.rows.filter((r) => r.asked).length;
  P.innerHTML = `<div class="page-head"><div><h1>Brand</h1><div class="sub">${BR.kit ? `Client kit <b>${esc(D.name)}</b>: used only on the videos you put it on.` : 'Your name, colours, fonts and logo. Every style draws its graphics from these, so you only answer once.'}</div></div></div>
    <div class="br-kits" id="brKits">
      <a class="fx-chip${!BR.kit ? ' on' : ''}" href="#/brand">Your brand</a>
      ${D.kits.map((k) => `<a class="fx-chip${BR.kit === k.id ? ' on' : ''}" href="#/brand/${enc(k.id)}"><i class="br-dot" style="background:${esc(k.accent || '#555')}"></i>${esc(k.name)}</a>`).join('')}
      <button class="fx-chip br-newkit" id="brNewKit" data-icon="plus">New client kit</button>
    </div>
    <div class="br-newform" id="brNewForm" hidden>
      <input type="text" id="nkName" placeholder="Client name (e.g. Acme Coffee)">
      <input type="text" id="nkId" placeholder="Short id (e.g. acme)">
      <input type="text" id="nkSite" placeholder="Their website (optional)">
      <button class="primary" id="nkMake">Make the kit</button><button class="ghost" id="nkCancel">Cancel</button>
      <div class="dim small">With a website, Benefic reads their colours and logo from it (a few seconds).</div>
    </div>
    ${showQ ? `<section class="br-card br-q" id="brQ" data-q="${esc(showQ.id)}"></section>` : ''}
    <section class="br-sec"><div class="br-sec-head"><h2>${BR.kit ? `${esc(D.name)} brand kit` : 'Your brand kit'}</h2><span class="dim small">${answered} of ${iv.rows.length} answered</span></div>
      <div id="brKit"></div></section>
    <section class="br-sec"><div class="br-sec-head"><h2>Answers</h2><span class="dim small">Click one to change it.</span></div>
      <div class="br-answers" id="brAnswers"></div></section>
    <section class="br-sec" id="brBroll"><div class="br-sec-head"><h2>Your B-roll</h2></div><div class="dim small">Loading…</div></section>`;
  decorate(P);
  // kits
  const nf = $('#brNewForm', P);
  $('#brNewKit', P).onclick = () => { nf.hidden = !nf.hidden; if (!nf.hidden) $('#nkName', P).focus(); };
  $('#nkCancel', P).onclick = () => { nf.hidden = true; };
  $('#nkName', P).oninput = (e) => { const id = $('#nkId', P); if (!id.dataset.touched) id.value = e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); };
  $('#nkId', P).oninput = (e) => { e.target.dataset.touched = '1'; };
  $('#nkMake', P).onclick = async (e) => {
    const name = $('#nkName', P).value.trim(), id = $('#nkId', P).value.trim(), site = $('#nkSite', P).value.trim();
    if (!id) return toast('Give the kit a name first.', null, { err: true });
    e.target.disabled = true; e.target.textContent = site ? 'Reading their site…' : 'Making it…';
    try { const r = await api('POST', '/api/kits', { id, name, site }); toast(`Made the kit "${r.kit.name}"`); location.hash = `#/brand/${enc(r.kit.id)}`; }
    catch (er) { toast(er.message, null, { err: true }); e.target.disabled = false; e.target.textContent = 'Make the kit'; }
  };
  if (showQ) drawQuestion($('#brQ', P), showQ);
  drawKit($('#brKit', P));
  drawAnswers($('#brAnswers', P));
  if (BR.broll) drawBroll();
}

// ---------- the interview card: one question, the right picker, Save & next / Skip / Back ----------
function drawQuestion(box, Q) {
  const D = BR.data, rows = D.interview.rows, i = rows.findIndex((r) => r.id === Q.id);
  const cur = Q.answer ?? Q.def ?? '';
  const brandName = rows.find((r) => r.id === 'brandName')?.answer || rows.find((r) => r.id === 'creatorName')?.answer || 'Your brand';
  let picker = '';
  if (Q.type === 'text') picker = `<input type="text" class="br-in" id="qVal" value="${esc(cur)}" placeholder="${esc(Q.def || '')}">`;
  if (Q.type === 'choice') picker = `<div class="br-choices" id="qVal">${Q.options.map((o) => `<button class="fx-chip${o === cur ? ' on' : ''}" data-v="${esc(o)}">${esc(CHOICE[o] || o)}</button>`).join('')}</div>`;
  if (Q.type === 'color') {
    const sugg = D.site?.colors || [];
    picker = `<div class="br-color"><input type="color" id="qColor" value="${esc(/^#[0-9a-f]{6}$/i.test(cur) ? cur : '#FF5A36')}"><input type="text" class="br-hex" id="qVal" value="${esc(cur || '#FF5A36')}" maxlength="7"></div>
      ${sugg.length ? `<div class="br-sugg"><span class="dim small">From the website:</span>${sugg.map((c) => `<button class="br-sw" data-c="${esc(c)}" title="${esc(c)}" style="background:${esc(c)}"></button>`).join('')}</div>` : ''}`;
  }
  if (Q.type === 'font') picker = `<input type="search" class="br-in" id="qFontQ" placeholder="Search the fonts on this PC" value="${esc(BR.fontQ)}"><input type="hidden" id="qVal" value="${esc(cur)}">
    <div class="br-fonts" id="qFonts"><div class="dim small">Loading the fonts on this PC…</div></div>`;
  if (Q.type === 'logo') {
    const L = D.logo || {}, logos = (D.site?.logos || []).filter((l) => /\.(png|svg|jpe?g|webp)$/i.test(l.file));
    picker = `<div class="br-logos">
      ${[['dark', 'For dark backgrounds'], ['light', 'For light backgrounds']].map(([w, t]) => `<div class="br-drop ${w}" data-which="${w}" tabindex="0">${L[w] ? `<img src="${fileUrl(L[w])}&v=${Date.now()}" alt="">` : '<span>Drop a PNG or SVG here, or click</span>'}<b>${t}</b><input type="file" accept=".png,.svg,.jpg,.jpeg,.webp" hidden></div>`).join('')}
      </div>
      ${logos.length ? `<div class="br-sugg"><span class="dim small">Found on the website (click to use):</span>${logos.map((l) => `<span class="br-cand"><img src="${fileUrl(l.file)}" alt="" title="${esc(l.kind)}"><button class="sm" data-f="${esc(l.file)}" data-w="dark">Dark</button><button class="sm" data-f="${esc(l.file)}" data-w="light">Light</button></span>`).join('')}</div>` : ''}`;
  }
  if (Q.type === 'folders') picker = `<textarea class="br-in" id="qVal" rows="3" placeholder="D:\\My B-roll">${esc(Array.isArray(cur) ? cur.join('\n') : cur)}</textarea>
    <div class="dim small">A browser can't pick a folder for you: paste the folder path, one per line (in Explorer, click the address bar and copy it).</div>`;
  if (Q.type === 'url') {
    const s = D.site;
    picker = `<div class="row"><input type="text" class="br-in" id="qVal" value="${esc(cur)}" placeholder="https://yoursite.com"><button id="qRead" data-icon="search">Read my site</button></div>
      ${s?.error ? `<div class="dim small">Could not read it: ${esc(s.error)}</div>` : ''}
      ${s && !s.error ? `<div class="br-found"><span class="dim small">Found on ${esc(s.url)}:</span>${(s.colors || []).map((c) => `<i class="br-sw static" style="background:${esc(c)}" title="${esc(c)}"></i>`).join('')}${(s.logos || []).filter((l) => /\.(png|svg|jpe?g|webp)$/i.test(l.file)).map((l) => `<img src="${fileUrl(l.file)}" alt="" title="${esc(l.kind)}">`).join('')}</div>` : ''}`;
  }
  box.innerHTML = `<div class="br-qtop"><span class="br-step">${i + 1} of ${rows.length}</span><div class="br-bar"><i style="width:${Math.round((rows.filter((r) => r.asked).length / rows.length) * 100)}%"></i></div>${Q.optional ? '<span class="dim small">optional</span>' : ''}</div>
    <h2 class="br-qtext">${esc(Q.q)}</h2>${Q.hint ? `<div class="dim small br-hint">${esc(Q.hint)}</div>` : ''}
    <div class="br-picker">${picker}</div>
    <div class="row br-qbtns"><button class="ghost" id="qBack" data-icon="back" ${i === 0 ? 'disabled' : ''}>Back</button><span class="spacer"></span>
      ${Q.optional ? '<button class="ghost" id="qSkip">Skip</button>' : ''}<button class="primary" id="qSave">Save &amp; next</button></div>`;
  decorate(box);
  const val = $('#qVal', box);
  // per-type wiring
  if (Q.type === 'choice') $$('button[data-v]', box).forEach((b) => (b.onclick = () => { $$('button[data-v]', box).forEach((x) => x.classList.toggle('on', x === b)); }));
  if (Q.type === 'color') {
    const col = $('#qColor', box);
    col.oninput = () => { val.value = col.value.toUpperCase(); };
    val.oninput = () => { if (/^#[0-9a-f]{6}$/i.test(val.value)) col.value = val.value; };
    $$('.br-sw[data-c]', box).forEach((b) => (b.onclick = () => { val.value = b.dataset.c; col.value = b.dataset.c; }));
  }
  if (Q.type === 'font') fontList(box, val, brandName);
  if (Q.type === 'logo') {
    $$('.br-drop', box).forEach((z) => {
      const fin = z.querySelector('input');
      z.onclick = () => fin.click(); fin.onchange = () => { if (fin.files[0]) uploadLogo(z.dataset.which, fin.files[0]); };
      z.ondragover = (e) => { e.preventDefault(); z.classList.add('over'); };
      z.ondragleave = () => z.classList.remove('over');
      z.ondrop = (e) => { e.preventDefault(); z.classList.remove('over'); const f = e.dataTransfer?.files?.[0]; if (f) uploadLogo(z.dataset.which, f); };
    });
    $$('.br-cand button', box).forEach((b) => (b.onclick = async () => {
      try { BR.data = await api('POST', '/api/brand/logo-pick', { kit: BR.kit, file: b.dataset.f, which: b.dataset.w }); BR.cur = 'logo'; draw(); toast(`Logo for ${b.dataset.w} backgrounds saved`); }
      catch (e) { toast(e.message, null, { err: true }); }
    }));
  }
  if (Q.type === 'url') $('#qRead', box).onclick = async (e) => {
    if (!val.value.trim()) return toast('Type the website first.', null, { err: true });
    e.target.disabled = true; e.target.lastChild.textContent = 'Reading…';
    try { BR.data = await api('POST', '/api/brand/site', { kit: BR.kit, url: val.value.trim() }); BR.cur = 'website'; draw(); toast(BR.data.site?.error ? 'Could not read that site' : `Found ${BR.data.site?.colors?.length || 0} colour(s) and ${BR.data.site?.logos?.length || 0} logo file(s)`); }
    catch (er) { toast(er.message, null, { err: true }); e.target.disabled = false; e.target.lastChild.textContent = 'Read my site'; }
  };
  $('#qBack', box).onclick = () => { if (i > 0) { BR.cur = rows[i - 1].id; draw(); $('#brQ', BR.P)?.scrollIntoView({ block: 'nearest' }); } };
  const skip = $('#qSkip', box); if (skip) skip.onclick = () => save(Q, null);
  $('#qSave', box).onclick = () => {
    let v = null;
    if (Q.type === 'choice') v = $('button[data-v].on', box)?.dataset.v || null;
    else if (Q.type === 'logo') { const L = BR.data.logo || {}; v = L.dark || L.light ? { dark: L.dark || null, light: L.light || null } : null; }
    else if (Q.type === 'folders') v = val.value.split('\n').map((s) => s.trim()).filter(Boolean);
    else v = val.value.trim();
    if (Q.type === 'url' && Q.asked && v === (Q.answer || '')) { BR.cur = null; draw(); return; }   // already read: just go on
    if (Q.type === 'logo' && !v && !Q.optional) return toast('Add a logo first.', null, { err: true });
    if ((v == null || v === '' || (Array.isArray(v) && !v.length)) && Q.optional) return save(Q, null);
    save(Q, v);
  };
  const first = box.querySelector('input[type=text], input[type=search], textarea'); if (first && Q.type !== 'font') first.focus();
  box.onkeydown = (e) => { if (e.key === 'Enter' && e.target.matches('input[type=text]') && Q.type !== 'url') { e.preventDefault(); $('#qSave', box).click(); } };
}

async function save(Q, value) {
  const btn = $('#qSave', BR.P); if (btn) { btn.disabled = true; btn.textContent = Q.type === 'url' && value ? 'Reading your site…' : 'Saving…'; }
  try {
    const r = await api('POST', '/api/brand/answer', { id: Q.id, value, kit: BR.kit });
    BR.data = r.state; BR.cur = null; draw();
    toast(value == null ? `Skipped: ${LABEL[Q.id]}` : `Saved: ${LABEL[Q.id]}`);
  } catch (e) { toast(e.message, null, { err: true }); if (btn) { btn.disabled = false; btn.textContent = 'Save & next'; } }
}

async function uploadLogo(which, file) {
  const q = new URLSearchParams({ which, name: file.name, ...(BR.kit ? { kit: BR.kit } : {}) });
  try {
    const r = await fetch(`/api/brand/logo?${q}`, { method: 'POST', headers: { 'x-benefic': '1' }, body: file });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText);
    BR.data = j; BR.cur = 'logo'; draw(); toast(`Logo for ${which} backgrounds saved`);
  } catch (e) { toast(e.message, null, { err: true }); }
}

async function fontList(box, val, sample) {
  const list = $('#qFonts', box), q = $('#qFontQ', box);
  if (!BR.fonts) { try { BR.fonts = (await api('GET', '/api/brand/fonts')).families; } catch (e) { list.innerHTML = `<div class="dim small">${esc(e.message)}</div>`; return; } }
  if (!document.body.contains(list)) return;
  const io = new IntersectionObserver((ents) => { for (const en of ents) if (en.isIntersecting) { const el = en.target; el.querySelectorAll('[data-fam]').forEach((x) => { x.style.fontFamily = faceFor(el.dataset.family); }); io.unobserve(el); } }, { root: list, rootMargin: '120px' });
  const render = () => {
    const s = BR.fontQ.toLowerCase();
    const fams = BR.fonts.filter((f) => !s || f.family.toLowerCase().includes(s));
    const pick = val.value;
    // the chosen font first, so it is always in view
    fams.sort((a, b) => (b.family === pick) - (a.family === pick));
    list.innerHTML = fams.length ? fams.slice(0, 400).map((f) => `<button class="br-font${f.family === pick ? ' on' : ''}" data-family="${esc(f.family)}">
        <span class="nm" data-fam>${esc(f.family)}</span><span class="st">${f.faces.length} style${f.faces.length > 1 ? 's' : ''}</span>
        <span class="smp" data-fam>${esc(sample)}: the quick brown fox jumps</span></button>`).join('') : '<div class="dim small">No font by that name on this PC.</div>';
    $$('.br-font', list).forEach((b) => { io.observe(b); b.onclick = () => { val.value = b.dataset.family; $$('.br-font', list).forEach((x) => x.classList.toggle('on', x === b)); }; });
  };
  q.oninput = () => { BR.fontQ = q.value; render(); };
  render();
}

// ---------- the brand kit: drawn from the tokens ----------
function drawKit(box) {
  const D = BR.data, C = D.design.colors || {}, F = D.design.fonts || {}, rows = D.interview.rows;
  const A = (id) => rows.find((r) => r.id === id)?.answer;
  const name = A('creatorName') || 'Your Name', brand = A('brandName') || A('creatorName') || 'Your brand', handle = A('handle') || '@yourhandle', niche = A('niche') || 'your topic';
  const disp = faceFor(famOf(F.display)), cap = faceFor(famOf(F.caption || F.display));
  const L = D.logo || {};
  const logoImg = (p) => `<img src="${fileUrl(p)}&v=${Date.now()}" alt="logo">`;
  const noLogo = (col) => `<span class="br-nologo" style="font-family:${disp};color:${col}">${esc(brand)}</span>`;
  box.innerHTML = `<div class="br-kitgrid">
    <div class="br-tile"><h4>Logo</h4><div class="br-logoshow">
      <div class="lp" style="background:#F4F3EF">${L.light || L.dark ? logoImg(L.light || L.dark) : noLogo('#111')}<span class="lbl">on light</span></div>
      <div class="lp" style="background:${esc(C.paper || '#0E0F12')}">${L.dark || L.light ? logoImg(L.dark || L.light) : noLogo('#fff')}<span class="lbl">on dark</span></div></div>
      ${L.dark || L.light ? '' : '<div class="dim small">No logo yet: the brand name stands in.</div>'}</div>
    <div class="br-tile"><h4>Colours</h4><div class="br-swatches">${Object.entries(C).map(([k, v]) => `<div class="br-swatch"><i style="background:${esc(v)}"></i><b>${esc(COLOR_NAME[k] || k)}</b><span class="mono">${esc(v)}</span></div>`).join('')}</div>
      <h4>Can people read it?</h4><div class="br-checks">${D.checks.map((c) => { const [cls, word] = VERDICT[c.verdict] || ['low', c.verdict]; return `<div class="br-check"><span class="aa" style="color:${esc(C[c.fg])};background:${esc(C[c.bg])}">Aa</span><span class="what">${esc(c.what)}<span class="dim"> · ${c.ratio}:1</span></span><span class="br-verdict ${cls}">${esc(word)}</span></div>`; }).join('')}</div></div>
    <div class="br-tile"><h4>Fonts</h4>
      <div class="br-fontshow"><div class="lab">Headlines: ${esc(famOf(F.display))}</div><div class="hd" style="font-family:${disp}">${esc(brand)} in real words</div>
      <div class="lab">Captions: ${esc(famOf(F.caption || F.display))}</div><div class="cp" style="font-family:${cap}">This is how a caption <span style="color:${esc(C.accent)}">reads</span> on screen</div></div></div>
    <div class="br-tile wide"><h4>Samples</h4><div class="br-samples">
      <div class="br-sleft"><div class="lab">Hook (the first seconds)</div><div class="br-hook" style="background:${esc(C.paper || '#0E0F12')};color:${esc(C.ink || '#fff')};font-family:${disp}">3 things nobody tells you about <span style="color:${esc(C.accent)}">${esc(niche)}</span></div>
      <div class="lab">Lower third (name tag)</div><div class="br-l3wrap"><div class="br-l3"><i style="background:${esc(C.accent)}"></i><div><b style="font-family:${disp}">${esc(name)}</b><span style="font-family:${cap}">${esc(handle)}</span></div></div></div></div>
      <div class="br-sright"><div class="lab">Caption on a 9:16 video</div><div class="br-frame"><div class="br-person"></div><div class="br-cap" style="font-family:${cap};color:${esc(C.ink || '#fff')}">Here is the <span style="color:${esc(C.accent)}">one</span> thing</div></div></div>
    </div></div></div>`;
}

function drawAnswers(box) {
  const rows = BR.data.interview.rows;
  const show = (r) => {
    if (!r.asked) return '<span class="dim">not asked yet</span>';
    const a = r.answer;
    if (a == null || (Array.isArray(a) && !a.length)) return '<span class="dim">skipped</span>';
    if (r.type === 'color') return `<i class="br-sw static" style="background:${esc(a)}"></i><span class="mono">${esc(a)}</span>`;
    if (r.type === 'logo') return [a.dark ? 'for dark' : '', a.light ? 'for light' : ''].filter(Boolean).join(' + ') || '<span class="dim">none</span>';
    if (r.type === 'choice') return esc(CHOICE[a] || a);
    if (Array.isArray(a)) return a.map(esc).join('<br>');
    return esc(a);
  };
  box.innerHTML = rows.map((r) => `<button class="br-ans${BR.cur === r.id ? ' on' : ''}" data-q="${esc(r.id)}"><span class="k">${esc(LABEL[r.id] || r.id)}</span><span class="v">${show(r)}</span></button>`).join('');
  $$('.br-ans', box).forEach((b) => (b.onclick = () => { BR.cur = b.dataset.q; draw(); $('#brQ', BR.P)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }));
}

// ---------- your B-roll library ----------
async function loadBroll() {
  try { BR.broll = await api('GET', '/api/broll'); } catch (e) { BR.broll = { error: e.message }; }
  if (document.body.contains(BR.P) && !BR.P.hidden) drawBroll();
  if (BR.broll?.indexing?.running) BR.pollT = setTimeout(loadBroll, 2000);
}
function drawBroll() {
  const box = $('#brBroll', BR.P); if (!box) return;
  const S = BR.broll;
  if (S.error) { box.innerHTML = `<div class="br-sec-head"><h2>Your B-roll</h2></div><div class="dim">${esc(S.error)}</div>`; return; }
  const ix = S.indexing || {}, dirs = S.dirs.length ? S.dirs : S.indexedDirs;
  box.innerHTML = `<div class="br-sec-head"><h2>Your B-roll</h2><span class="dim small">${S.at ? `indexed ${new Date(S.at).toLocaleString()}` : 'not indexed yet'}</span></div>
    <div class="br-card br-broll">
      <div class="br-bstats"><div><b>${S.clips}</b><span>clips</span></div><div><b>${S.videos}</b><span>videos</span></div><div><b>${S.images}</b><span>pictures</span></div><div><b>${S.undescribed}</b><span>not described yet</span></div></div>
      <div class="br-dirs">${dirs.length ? dirs.map((d) => `<div class="mono small">${esc(d)}</div>`).join('') : '<span class="dim small">No B-roll folders yet: answer "B-roll folders" above.</span>'}</div>
      <div class="row"><button id="brIndex" data-icon="refresh" ${ix.running || !dirs.length ? 'disabled' : ''}>${ix.running ? 'Indexing…' : 'Index now'}</button>
        <span class="dim small">${ix.running ? 'Looking through your folders (new and changed clips only).' : ix.error ? `Last index failed: ${esc(ix.error)}` : ix.result ? `Last index: ${ix.result.indexed} new or changed, ${ix.result.unchanged} unchanged${ix.result.failed?.length ? `, ${ix.result.failed.length} could not be read` : ''}.` : ''}</span></div>
      <div class="dim small">Benefic only reads your files. Claude then looks at new clips and describes them in batches of ${S.batchSize}, so you can search by what is in them${S.batches ? ` (${S.batches} batch${S.batches > 1 ? 'es' : ''} waiting: ask Claude to "describe my B-roll")` : ''}.</div>
      <div class="row"><input type="search" id="brSearch" class="br-in" placeholder="Search your clips, e.g. coffee on a desk" value="${esc(BR.lastQ || '')}"></div>
      <div class="br-results" id="brResults"></div>
    </div>`;
  decorate(box);
  const ib = $('#brIndex', box); if (ib) ib.onclick = async () => { try { await api('POST', '/api/broll/index', S.dirs.length ? {} : { dirs: S.indexedDirs }); toast('Indexing your B-roll in the background'); loadBroll(); } catch (e) { toast(e.message, null, { err: true }); } };
  let t = null; const s = $('#brSearch', box);
  s.oninput = () => { clearTimeout(t); t = setTimeout(() => search(s.value), 250); };
  if (BR.lastQ) search(BR.lastQ);
}
async function search(q) {
  BR.lastQ = q; const out = $('#brResults', BR.P); if (!out) return;
  if (!q.trim()) { out.innerHTML = ''; return; }
  try {
    const r = await api('GET', `/api/broll/search?q=${enc(q)}&n=12`);
    out.innerHTML = r.results.length ? r.results.map((x) => `<div class="br-res"><img src="${esc(x.sheetUrl || '')}" alt="" loading="lazy"><div class="t"><b>${esc(x.name)}</b><span class="dim small">${x.kind === 'video' ? `${x.dur}s` : 'picture'} · ${x.w}×${x.h}${x.uses ? ` · used ${x.uses}×` : ''}</span><span class="small">${esc(x.desc || 'Not described yet (found by its file name).')}</span></div></div>`).join('')
      : `<div class="dim small">${esc(r.note || 'Nothing in your library for that.')}</div>`;
  } catch (e) { out.innerHTML = `<div class="dim small">${esc(e.message)}</div>`; }
}
