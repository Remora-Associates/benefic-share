// K3 kallaway graphics kit: kw-scene = the whole graphics field of one panel beat (dot-grid ground, a typed title, word-timed
// elements on one big canvas, a camera that whips / pushes / pulls back). Drawn over the FULL 1080x1920 frame; the K2 speaker
// panel + cut-out go on top of the bottom part, so nothing important below canvas y ~1250 (the caption baseline is ~1305).
// A pure function of t (seconds since the beat's on): no state between seeks, no timers, no random numbers (seeded MG.rng only), no network.
// Spec (gfx.json graphics.<id>.params.scene; without one the scene is built from the beat's items = auto layout):
//   { theme: "dark"|"light", focus: [540, 760],
//     title: "Line one | Line *Two*" | { lines: [..], mark: "bar"|"underline"|"none", markLine: 2, at: 0, words: [t..], out },
//     titles: [ {…, at} ]  (a later title cuts over the earlier one),
//     elements: [{ id, kind, x, y, w?, h?, at, out?, enter?: "pop"|"fade"|"rise"|"none", blur?: true, reveal?: s, … }],
//     camera: [{ at, x, y, zoom, move: "whip"|"ease"|"cut", dur?, ease? }] }
//   M46: element `ease` / camera `ease` may name a measured ease (MG.easeFrames: softLand, snapSettle, whip, glide, popOver…;
//   element `enterDur` s); without a dur the ease's default frames @30 apply. Old names (out, in, lin) unchanged.
// Canvas units = px at 1080 wide, origin top-left of the canvas; (x, y) is an element's CENTRE. The camera's (x, y) is the
// canvas point shown at the focus (540, 760 by default); zoom 1 + camera (540, 760) = canvas px are screen px.
// Kinds: box node icon line pill chip list counter pulse phone card grid ring crowd doc cta text scanner (README: STYLE.md
// "## Graphics kit (K3)"). Colours / fonts: var(--token) only (presets/kallaway/design.json).
// K9 (2026-12-17) motion: entrances snap / depth / streak / tilt; scene `enter` (default entrance), `drift` (zoom/s), `parallax`,
// `tiltIn` {at, dur}; camera move "push2" (two-stage, `slow`); title `ghost`; element `shine`, `strike`, `dim`, `move` [{at,x,y,dur,
// ease}], `attach` {to,dx,dy}, `float`; line `march` (px/s), `glow`; ring `tilt` + item "email"; grid `counts`/`countAt` + `flood`
// {at,tone}; kinds halo neon particles lens arrow meter bars chart funnel calendar crowdfill stamp.
// K10 Remora email kit: fnode (flow step) email inbox popup site coupon abtest; phone `screen` {kind:"inbox", rows, scrollAt, tap,
// tapAt, openAt}. Recipes that compose these: presets/kallaway/recipes/index.mjs (gfx.json params.recipe).
(() => {
  const { h, ease, prog, mix, clamp } = MG;
  const NS = 'http://www.w3.org/2000/svg';
  const f2 = (v) => (+v).toFixed(2);
  const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, String(v)); if (parent) parent.appendChild(e); return e; };
  const seedOf = (s) => { let x = 2166136261; for (const ch of String(s)) { x ^= ch.codePointAt(0); x = Math.imul(x, 16777619) >>> 0; } return x; };

  // ---------- styles (@N = N canvas px, scaled by --u) ----------
  const CSS = `
.kw-host{--white:var(--ink);--black:var(--paper)}
.kw-root{position:absolute;left:0;top:0;overflow:hidden;color:var(--ink);font-family:var(--font-text);background-color:var(--paper)}
.kw-root.kw-light{--ink:var(--lightInk);--paper:var(--lightPaper);--muted:var(--lightMuted);--accent2:var(--lightGood);--dots:var(--lightDots);--line:var(--lightLine)}
.kw-ground{position:absolute;inset:0}
.kw-view{position:absolute;inset:0;overflow:hidden}
.kw-cam{position:absolute;left:0;top:0;width:1px;height:1px;transform-origin:0 0}
.kw-svg{position:absolute;left:0;top:0;overflow:visible}
.kw-el{position:absolute;left:0;top:0;transform-origin:50% 50%}
.kw-fx{position:absolute;inset:0;pointer-events:none}
.kw-streak{position:absolute;left:0;height:@3;background-image:linear-gradient(90deg,transparent,var(--streak) 30%,var(--streak) 70%,transparent);box-shadow:var(--edgeGlow)}
.kw-title{position:absolute;left:0;text-align:center;font-family:var(--font-display);font-weight:800;letter-spacing:-0.035em;color:var(--ink);white-space:nowrap}
.kw-tl{display:block}
.kw-tli{display:inline-block;position:relative;z-index:0}
.kw-w{display:inline-block;text-shadow:var(--glow)}
.kw-serif{font-family:var(--font-serif);font-style:italic;font-weight:400;letter-spacing:0;font-size:1.12em;line-height:0.9}
.kw-bar{position:absolute;z-index:-1;background-color:var(--accent);transform-origin:0 50%}
.kw-ul{position:absolute;z-index:-1;background-color:var(--accent);transform-origin:0 50%;height:@4}
.kw-cursor{position:absolute;width:@4;background-color:var(--accent)}
.kw-light .kw-red{color:var(--lightEmph)}
.kw-light .kw-w{text-shadow:none}
.kw-box{border:@2.5 solid var(--ink);background-color:var(--paper);padding:@10 @18;font-weight:700;font-size:@32;line-height:1.12;letter-spacing:-0.02em;text-align:center;white-space:nowrap}
.kw-box.red{background-color:var(--accent);border-color:var(--accent)}
.kw-box.green{border-color:var(--accent2)}
.kw-tag{position:absolute;left:50%;top:0;transform:translate(-50%,-62%);background-color:var(--accent);color:var(--white);font-weight:700;font-size:@30;padding:@2 @14;border-radius:@6;white-space:nowrap}
.kw-node{border:@2.5 solid var(--ink);background-color:var(--paper);border-radius:@8;padding:@12 @16;font-weight:800;font-size:@30;line-height:1.02;letter-spacing:-0.03em;text-align:center;display:flex;flex-direction:column;align-items:center;gap:@8}
.kw-dot{position:absolute;width:@18;height:@18;border-radius:50%;background-color:var(--accent);border:@2.5 solid var(--ink);box-shadow:var(--redGlow);transform:translate(-50%,-50%)}
.kw-icon{border-radius:50%;background-color:var(--paper);border:@2.5 solid var(--line);box-shadow:var(--edgeGlow);display:flex;align-items:center;justify-content:center}
.kw-icon.bare{border:0;box-shadow:none;background-color:transparent}
.kw-glyph{fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round}
.kw-glyph .fill{fill:currentColor;stroke:none}
.tone-red{color:var(--warnText)} .tone-green{color:var(--accent2)} .tone-white{color:var(--ink)} .tone-muted{color:var(--muted)}
.kw-pill{display:inline-block;background-color:var(--accent);color:var(--white);font-weight:800;font-size:@32;padding:@8 @22;border-radius:@999;white-space:nowrap;letter-spacing:-0.02em}
.kw-pill.green{background-color:var(--accent2);color:var(--black)}
.kw-sub{position:absolute;left:@10;top:0;transform:translateY(-70%);border:@2 solid var(--accent);background-color:var(--paper);color:var(--ink);font-weight:700;font-size:@30;padding:@0 @12;border-radius:@6;white-space:nowrap}
.kw-chip{display:flex;align-items:center;gap:@22;background-image:var(--chip);border-left:@9 solid var(--accent);border-radius:@14;padding:@16 @28;box-shadow:var(--lift);text-align:left}
.kw-chip .n{font-weight:800;font-size:@34;color:var(--muted);letter-spacing:-0.02em}
.kw-chip .l{font-family:var(--font-display);font-weight:800;font-size:@40;letter-spacing:-0.03em;color:var(--white)}
.kw-list{display:flex;flex-direction:column;gap:@18}
.kw-count-pill{background-color:var(--accent);color:var(--white);font-weight:800;font-size:@34;padding:@6 @18;border-radius:@10;border:@2 solid var(--ink);letter-spacing:-0.02em;white-space:nowrap}
.kw-count-pill.good{background-color:var(--accent2);color:var(--black)}
.kw-count-card{background-image:var(--glass);border:@1.5 solid var(--line);border-radius:@22;box-shadow:var(--edgeGlow);padding:@24 @30;text-align:left}
.kw-count-card .lab{font-weight:700;font-size:@30;color:var(--muted)}
.kw-count-card .num{font-family:var(--font-display);font-weight:800;font-size:@72;letter-spacing:-0.04em;line-height:1.05}
.kw-count-plain{font-family:var(--font-display);font-weight:800;font-size:@110;letter-spacing:-0.045em;text-shadow:var(--glow)}
.good-text{color:var(--accent2)}
.kw-pulse{border-radius:50%;background-color:var(--accent);border:@3 solid var(--ink)}
.kw-pulse.green{background-color:var(--accent2)}
.kw-phone{position:relative;border:@2.5 solid var(--ink);border-radius:@30;background-color:var(--black);box-shadow:var(--edgeGlow);overflow:hidden;color:var(--white)}
.kw-ph-head{display:flex;align-items:center;gap:@14;padding:@26 @18 @10}
.kw-ph-av{border-radius:50%;background-image:var(--placeholder);border:@2 solid var(--muted);flex:none}
.kw-ph-name{font-weight:800;font-size:@30;letter-spacing:-0.02em;white-space:nowrap}
.kw-ph-stats{display:flex;gap:@14;margin-top:@4}
.kw-ph-st{text-align:center;font-size:@20;font-weight:700;line-height:1.05}
.kw-ph-st i{display:block;font-style:normal;font-size:@15;color:var(--muted);font-weight:600}
.kw-ph-bar{height:@10;border-radius:@4;background-color:var(--muted);opacity:0.55}
.kw-ph-btns{display:flex;gap:@8;padding:@4 @18 @12}
.kw-ph-btns b{flex:1;height:@26;border-radius:@6;background-color:var(--muted);opacity:0.35}
.kw-ph-tabs{display:flex;justify-content:space-around;padding:@6 0 @8;color:var(--muted)}
.kw-ph-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:@3}
.kw-tile{aspect-ratio:3/4;background-image:var(--placeholder);background-size:cover;background-position:center}
.kw-card{position:relative;border:@1.5 solid var(--ink);border-radius:@14;background-color:var(--black);box-shadow:var(--edgeGlow);overflow:visible}
.kw-card .media{position:absolute;left:0;right:0;bottom:0;border-radius:0 0 @13 @13;overflow:hidden;background-image:var(--placeholder);display:flex;align-items:center;justify-content:center;color:var(--white)}
.kw-card .media img,.kw-card .media video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.kw-card .ttl{margin:@26 @14 0;border:@2 solid var(--ink);padding:@6 @8;font-weight:800;font-size:@30;line-height:1.05;text-align:center;letter-spacing:-0.02em}
.kw-card.flash{border-color:var(--accent2);box-shadow:var(--goodGlow)}
.kw-ringline{fill:none;stroke-width:2.5;stroke-dasharray:3 9;stroke-linecap:round}
.kw-av{border-radius:50%;border:@2 solid var(--ink);background-image:var(--placeholder);background-size:cover;background-position:center;position:absolute;transform:translate(-50%,-50%);box-shadow:var(--edgeGlow)}
.kw-ringcard{position:absolute;transform:translate(-50%,-50%);border:@1.5 solid var(--ink);border-radius:@8;background-image:var(--placeholder);background-size:cover;background-position:center;box-shadow:var(--edgeGlow)}
.kw-center{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background-color:var(--accent);border:@2 solid var(--ink);border-radius:@10;padding:@10 @20;text-align:center;font-size:@44;line-height:0.95;box-shadow:var(--redGlow);color:var(--white)}
.kw-person{position:absolute;transform:translate(-50%,-50%)}
.kw-doc{background-color:var(--white);color:var(--black);border-radius:@12;padding:@28 @32;box-shadow:var(--lift);text-align:left}
.kw-doc .dt{font-family:var(--font-display);font-weight:800;font-size:@38;letter-spacing:-0.03em;margin-bottom:@14}
.kw-doc .dl{font-weight:700;font-size:@30;line-height:1.22;letter-spacing:-0.01em;margin-top:@6}
.kw-cta{background-color:var(--sheet);color:var(--black);border-radius:@26;padding:@34 @40 @40;text-align:center;box-shadow:var(--lift)}
.kw-cta .c1{font-family:var(--font-display);font-weight:800;font-size:@64;letter-spacing:-0.035em;line-height:1.05}
.kw-cta .c2{font-family:var(--font-display);font-weight:800;font-size:@46;letter-spacing:-0.03em;margin-top:@6}
.kw-cta .pages{position:relative;height:@300;margin-top:@26}
.kw-page{position:absolute;top:0;width:@200;height:@270;background-color:var(--white);border-radius:@8;border:@2 solid var(--muted);padding:@20 @16;box-shadow:var(--lift)}
.kw-page b{display:block;height:@9;margin-bottom:@12;border-radius:@4;background-color:var(--muted);opacity:0.6}
.kw-page.flash{border-color:var(--accent2);box-shadow:var(--goodGlow)}
.kw-text{font-family:var(--font-display);font-weight:800;font-size:@56;letter-spacing:-0.035em;line-height:1.05;text-align:center;white-space:nowrap}
.kw-text.serif{font-family:var(--font-serif);font-style:italic;font-weight:400;letter-spacing:0;font-size:@64}
.kw-scan{position:absolute;overflow:hidden;transform:translate(-50%,-50%)}
.kw-scan .wash{position:absolute;left:0;top:0;bottom:0;background-color:var(--accent2);opacity:0.16}
.kw-scan .bar{position:absolute;top:0;bottom:0;width:@8;background-color:var(--accent2);box-shadow:var(--goodGlow)}
.kw-scan.red .wash,.kw-scan.red .bar{background-color:var(--accent);box-shadow:var(--redGlow)}
.kw-shine{position:absolute;inset:0;overflow:hidden;pointer-events:none;border-radius:inherit;z-index:3}
.kw-shine i{position:absolute;top:-20%;bottom:-20%;width:35%;background-image:linear-gradient(100deg,transparent 0%,var(--streak) 50%,transparent 100%);opacity:0.38;transform:skewX(-18deg)}
.kw-strike{position:absolute;left:-4%;width:108%;top:52%;height:@6;background-color:var(--accent2);transform-origin:0 50%;z-index:4;box-shadow:var(--goodGlow)}
.tone-accent{color:var(--accent2)} .tone-glow{color:var(--accent)}
.kw-halo{fill:none;stroke:var(--line);stroke-linecap:round}
.kw-neon{fill:none;stroke:var(--ink);stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 calc(var(--u)*7px) var(--accent2)) drop-shadow(0 0 calc(var(--u)*16px) var(--accent))}
.kw-lens{position:absolute;border-radius:50%;border:@5 solid var(--accent2);box-shadow:0 0 0 calc(var(--u)*3000px) var(--shadow),var(--goodGlow);transform:translate(-50%,-50%)}
.kw-glasscard{background-image:var(--glass);border:@1.5 solid var(--line);border-radius:@22;box-shadow:var(--edgeGlow);position:relative}
.kw-lab{font-family:var(--font-display);font-weight:800;font-size:@36;letter-spacing:-0.03em;white-space:nowrap}
.kw-val{font-family:var(--font-display);font-weight:800;font-size:@44;letter-spacing:-0.04em;white-space:nowrap}
.kw-track{position:relative;border-radius:@999;border:@2 solid var(--line);overflow:hidden}
.kw-fill{position:absolute;left:0;top:0;bottom:0;border-radius:@999;background-color:var(--accent2);box-shadow:var(--goodGlow);transform-origin:0 50%}
.kw-fill.muted{background-color:var(--muted);box-shadow:none} .kw-fill.red{background-color:var(--accent);box-shadow:var(--redGlow)}
.kw-bar3{position:absolute;bottom:0;border-radius:@12 @12 0 0;background-color:var(--muted);transform-origin:50% 100%}
.kw-bar3.win{background-color:var(--accent2);box-shadow:var(--goodGlow)}
.kw-fnode{display:flex;align-items:center;gap:@18;background-image:var(--glass);border:@2 solid var(--line);border-radius:@18;padding:@16 @22;box-shadow:var(--edgeGlow);text-align:left;position:relative}
.kw-fnode.lit{border-color:var(--accent2);box-shadow:var(--goodGlow)}
.kw-fnode .ic{flex:none;border-radius:@12;background-color:var(--accent);display:flex;align-items:center;justify-content:center;color:var(--ink)}
.kw-fnode .ic.delay{background-color:var(--paper);border:@2 solid var(--muted);color:var(--muted)}
.kw-fnode .ic.split{background-color:var(--accent2);color:var(--paper)}
.kw-fnode .ty{font-size:@22;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.06em}
.kw-fnode .tx{font-family:var(--font-display);font-weight:800;font-size:@34;letter-spacing:-0.03em;line-height:1.05;white-space:nowrap}
.kw-ftag{position:absolute;left:50%;top:0;transform:translate(-50%,-115%);font-weight:800;font-size:@24;color:var(--muted)}
.kw-mail{background-color:var(--sheet);color:var(--black);border-radius:@14;overflow:hidden;box-shadow:var(--lift);position:relative;text-align:left}
.kw-mail.glow{box-shadow:var(--lift),var(--goodGlow)}
.kw-mail .sec{position:relative;padding:@14 @20}
.kw-mail .logo{height:@16;width:28%;border-radius:@4;background-color:var(--accent);margin:0 auto}
.kw-mail .meta{font-size:@20;font-weight:700;color:var(--lightMuted);white-space:nowrap;overflow:hidden;margin-top:@8;text-align:center}
.kw-mail .hero{background-image:var(--placeholder);display:flex;align-items:center;justify-content:center;color:var(--ink);text-align:center;font-family:var(--font-display);font-weight:800;letter-spacing:-0.03em;line-height:1.02}
.kw-mail .ln{height:@10;border-radius:@4;background-color:var(--lightMuted);opacity:0.5;margin:@9 0}
.kw-mail .btn{margin:@6 auto 0;background-color:var(--accent);color:var(--ink);font-weight:800;border-radius:@10;text-align:center;white-space:nowrap}
.kw-mail .hl{position:absolute;inset:@4;border:@4 solid var(--accent2);border-radius:@10;box-shadow:var(--goodGlow);transform-origin:0 50%}
.kw-mail .x{position:absolute;inset:0;pointer-events:none}
.kw-etag{position:absolute;white-space:nowrap}
.kw-inbox{background-color:var(--paper);color:var(--ink);text-align:left;overflow:hidden;position:relative}
.kw-irow{display:flex;gap:@12;align-items:center;padding:@14 @16;border-bottom:@1.5 solid var(--muted)}
.kw-irow .av{flex:none;border-radius:50%;background-color:var(--accent)}
.kw-irow .fr{font-weight:800;font-size:@24;white-space:nowrap}
.kw-irow .sb{font-size:@20;font-weight:600;color:var(--muted);white-space:nowrap;overflow:hidden}
.kw-irow .un{flex:none;width:@12;height:@12;border-radius:50%;background-color:var(--accent2)}
.kw-ihead{font-family:var(--font-display);font-weight:800;font-size:@30;padding:@46 @16 @10;letter-spacing:-0.03em;position:relative;z-index:2;background-color:var(--paper)}
.kw-tap{position:absolute;border-radius:50%;border:@4 solid var(--accent2);transform:translate(-50%,-50%);pointer-events:none}
.kw-popup{background-color:var(--sheet);color:var(--black);border-radius:@22;box-shadow:var(--lift),var(--redGlow);padding:@40 @40 @34;text-align:center;position:relative}
.kw-popup .cl{position:absolute;right:@20;top:@14;font-size:@28;color:var(--lightMuted)}
.kw-popup .hd{font-family:var(--font-display);font-weight:800;font-size:@64;letter-spacing:-0.04em;line-height:1}
.kw-popup .sub{font-weight:700;font-size:@30;color:var(--lightMuted);margin-top:@10}
.kw-popup .fld{margin:@24 0 @14;border:@2 solid var(--lightMuted);border-radius:@10;padding:@14;font-size:@24;color:var(--lightMuted);text-align:left}
.kw-popup .btn{background-color:var(--accent);color:var(--ink);font-weight:800;font-size:@34;border-radius:@12;padding:@14}
.kw-popup .tm{margin-top:@16;font-weight:800;font-size:@26;color:var(--accent)}
.kw-site{background-color:var(--paper);border:@2 solid var(--muted);border-radius:@18;overflow:hidden;position:relative}
.kw-site b{position:absolute;border-radius:@8;background-image:var(--placeholder)}
.kw-coupon{display:flex;align-items:stretch;background-color:var(--sheet);color:var(--black);border-radius:@18;box-shadow:var(--lift);position:relative;overflow:visible}
.kw-coupon .stub{flex:none;background-color:var(--accent);color:var(--ink);border-radius:@18 0 0 @18;display:flex;align-items:center;justify-content:center;font-family:var(--font-display);font-weight:800;font-size:@40;letter-spacing:-0.03em;padding:0 @22;text-align:center;line-height:1}
.kw-coupon .tear{flex:none;width:0;border-left:@4 dashed var(--lightMuted);margin:@14 0}
.kw-coupon .code{flex:1;display:flex;flex-direction:column;justify-content:center;padding:@18 @26}
.kw-coupon .k{font-size:@22;font-weight:700;color:var(--lightMuted);text-transform:uppercase;letter-spacing:0.08em}
.kw-coupon .c{font-family:var(--font-display);font-weight:800;font-size:@52;letter-spacing:0.02em;white-space:nowrap}
.kw-stamp{position:absolute;left:50%;top:50%;border:@7 solid var(--accent);color:var(--accent);background-color:var(--sheet);font-family:var(--font-display);font-weight:800;text-transform:uppercase;letter-spacing:0.08em;padding:@4 @26;border-radius:@12;white-space:nowrap;z-index:6}
.kw-stamp.big{border-color:var(--accent2);color:var(--accent2);background-color:var(--paper);box-shadow:var(--goodGlow)}
.kw-cal{display:grid;position:relative}
.kw-cal .d{border-radius:@10;border:@2 solid var(--muted);background-color:var(--paper);position:relative}
.kw-cal .d.red{background-color:var(--accent);border-color:var(--accent);box-shadow:var(--redGlow)}
.kw-cal .d.green{background-color:var(--accent2);border-color:var(--accent2);box-shadow:var(--goodGlow)}
.kw-cal .wd{text-align:center;font-weight:800;font-size:@24;color:var(--muted)}
.kw-ab{display:flex;gap:@60;justify-content:center;align-items:flex-start}
.kw-ab .col{display:flex;flex-direction:column;align-items:center;gap:@18;transition:none}
.kw-win{background-color:var(--accent2);color:var(--black);font-weight:800;font-size:@34;padding:@6 @22;border-radius:@999;white-space:nowrap}
`.replace(/@(-?\d+(?:\.\d+)?)/g, 'calc(var(--u) * $1px)');
  const css = () => { if (document.getElementById('kw-css')) return; const s = document.createElement('style'); s.id = 'kw-css'; s.textContent = CSS; document.head.appendChild(s); };

  // ---------- icons (24-unit glyphs, drawn here: no logos, no downloads) ----------
  const ICONS = {
    anchor: '<circle cx="12" cy="4.6" r="2"/><path d="M12 6.6V21M8 10h8M4.5 13.5c0 4.2 3.3 7.5 7.5 7.5s7.5-3.3 7.5-7.5M2.8 15.4l1.7-1.9 1.9 1.7M17.6 15.2l1.9-1.7 1.7 1.9"/>',
    person: '<circle cx="12" cy="7.5" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
    brain: '<path d="M9.5 4a3 3 0 0 0-3 3 3 3 0 0 0-2.3 5 3 3 0 0 0 2.3 5 3 3 0 0 0 3 3 2.5 2.5 0 0 0 2.5-2.5V6.5A2.5 2.5 0 0 0 9.5 4zM14.5 4a3 3 0 0 1 3 3 3 3 0 0 1 2.3 5 3 3 0 0 1-2.3 5 3 3 0 0 1-3 3 2.5 2.5 0 0 1-2.5-2.5V6.5A2.5 2.5 0 0 1 14.5 4z"/>',
    doc: '<path d="M6 2.5h8.5l4.5 4.5v14.5H6zM14.5 2.5V7H19M9 11.5h7M9 15h7M9 18.5h4.5"/>',
    phone: '<rect x="6.5" y="2" width="11" height="20" rx="2.2"/><path d="M10.5 18.5h3"/>',
    play: '<path class="fill" d="M8 5v14l11-7z"/>',
    eye: '<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    dollar: '<path d="M12 2v20M16.5 6H10a3.5 3.5 0 0 0 0 7h4a3.5 3.5 0 0 1 0 7H6.5"/>',
    chart: '<path d="M3 3v18h18M7 15.5l4-4.5 3 3 6-7"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2.6"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle class="fill" cx="12" cy="12" r="1.6"/>',
    check: '<path d="M4.5 12.5l4.8 4.8L19.5 7"/>',
    cross: '<path d="M6 6l12 12M18 6L6 18"/>',
    star: '<path d="M12 2.8l2.8 6.1 6.7.7-5 4.5 1.4 6.6L12 17.3l-5.9 3.4 1.4-6.6-5-4.5 6.7-.7z"/>',
    grid: '<path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>',
    save: '<path d="M6 3h12v18l-6-4.5L6 21z"/>',
    // K10 (2026-12-17): email / flow glyphs, drawn here
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
    sms: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8"/>',
    bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
    split: '<path d="M12 21v-7M12 14L5.5 7.5M12 14l6.5-6.5M5.5 7.5V3.5M18.5 7.5V3.5M3.5 5.5l2-2 2 2M16.5 5.5l2-2 2 2"/>',
    tag: '<path d="M3 12.5V4h8.5L21 13.5 13.5 21z"/><circle cx="7.5" cy="8.5" r="1.4"/>',
    cart: '<path d="M2.5 3.5h3l2.5 11.5h11l2-8H6.5"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17.5" cy="19.5" r="1.4"/>',
    gift: '<rect x="3.5" y="9" width="17" height="11.5" rx="1"/><path d="M2.5 9h19M12 9v11.5M12 9c-2-4-6.5-4.5-6.5-1.5S10 9 12 9c2 0 6.5-.5 6.5-1.5S14 5 12 9"/>',
    rocket: '<path d="M12 2.5c4 2.5 5.5 7 4.5 12h-9c-1-5 .5-9.5 4.5-12z"/><circle cx="12" cy="9.5" r="1.8"/><path d="M7.5 14.5L4.5 18l3.5.5M16.5 14.5l3 3.5-3.5.5M10 17.5l2 4 2-4"/>',
  };
  // K9 neon line art: 100-unit outline drawings, drawn on with a glow
  const NEON = {
    persona: 'M50 14a16 16 0 1 1 0 32a16 16 0 1 1 0-32zM18 90c0-18 14-32 32-32s32 14 32 32',
    envelope: 'M10 24h80v54H10zM12 26l38 30 38-30',
    target: 'M50 8a42 42 0 1 1 0 84a42 42 0 1 1 0-84zM50 26a24 24 0 1 1 0 48a24 24 0 1 1 0-48zM50 44a6 6 0 1 1 0 12a6 6 0 1 1 0-12z',
    funnel: 'M8 14h84L60 52v30l-20 10V52z',
    bolt: 'M56 6L20 56h26l-6 38 40-54H54z',
    cart: 'M6 14h14l12 50h48l10-36H26M38 84a5 5 0 1 0 .1 0M72 84a5 5 0 1 0 .1 0',
    trophy: 'M30 10h40v22a20 20 0 0 1-40 0zM30 18H14c0 14 8 20 16 20M70 18h16c0 14-8 20-16 20M50 52v20M34 90h32M40 72h20v18H40z',
    cone: 'M50 8L84 90H16zM28 62h44M38 38h24',
  };
  const glyph = (name, size, parent, stroke = 2) => {
    const s = svgEl('svg', { class: 'kw-glyph', viewBox: '0 0 24 24', width: f2(size), height: f2(size), 'stroke-width': stroke }, parent);
    s.innerHTML = ICONS[name] || ICONS.star; return s;
  };

  // ---------- rich text: "*phrase*" = Instrument Serif Italic; returns the word spans ----------
  function rich(e, text, wordCls = 'kw-w') {
    const words = []; let serif = false;
    String(text ?? '').split('*').forEach((seg, k) => {
      if (k > 0) serif = !serif;
      for (const part of seg.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { e.appendChild(document.createTextNode(' ')); continue; }
        const s = document.createElement('span'); s.className = `${wordCls}${serif ? ' kw-serif' : ''}`; s.textContent = part; e.appendChild(s); words.push(s);
      }
    });
    e.dataset.text = '1';
    return words;
  }
  const plain = (s) => String(s ?? '').replace(/\*/g, '');
  const wordTimes = (n, at, step, given) => Array.from({ length: n }, (_, i) => (Array.isArray(given) && given[i] != null ? +given[i] : at + i * step));
  // a typed word: fades from ~35 % with a blur to sharp white in ~0.14 s
  const typeWord = (s, t, wt, d = 0.14) => {
    const p = prog(t, wt, d);
    s.style.opacity = t < wt ? '0' : f2(mix(0.35, 1, ease.out3(p)));
    s.style.filter = p > 0 && p < 1 ? `blur(${f2((1 - p) * 0.09)}em)` : 'none';
  };

  MG.tpl('kw-scene', (el, g, c) => {
    css();
    el.classList.add('kw-host');
    const U = c.u, W = g.region.w, H = g.region.h, P = g.params || {}, D = c.design || {};
    const S = P.scene && typeof P.scene === 'object' ? P.scene : autoScene(g);
    const theme = S.theme || P.theme || 'dark', light = theme === 'light';
    const focus = Array.isArray(S.focus) ? S.focus : [540, 760];
    const px = (v) => `${f2(v * U)}px`;
    const root = h('div', `kw-root${light ? ' kw-light' : ''}`, el);
    Object.assign(root.style, { width: `${W}px`, height: `${H}px` });
    const ground = h('div', 'kw-ground', root);
    const view = h('div', 'kw-view', root);
    const cam = h('div', 'kw-cam', view);
    const fid = `kwmb-${String(g.id).replace(/[^\w-]/g, '')}-${seedOf(JSON.stringify(S)) % 1e6}`;
    const fsvg = svgEl('svg', { width: 0, height: 0, style: 'position:absolute' }, root);
    const blurF = svgEl('feGaussianBlur', { stdDeviation: '0 0' }, svgEl('filter', { id: fid, x: '-20%', y: '-20%', width: '140%', height: '140%' }, svgEl('defs', {}, fsvg)));
    const lineSvg = svgEl('svg', { class: 'kw-svg', width: 1, height: 1 }, cam);
    const defs = svgEl('defs', {}, lineSvg);
    const fx = h('div', 'kw-fx', root);
    const streak = h('div', 'kw-streak', fx);
    const pitch = parseFloat(getComputedStyle(root).getPropertyValue('--dotPitch')) || 20;

    // ---------- camera ----------
    const kfs = (Array.isArray(S.camera) ? S.camera : []).map((k) => ({ ...k, at: +k.at || 0 })).sort((a, b) => a.at - b.at);
    const home = { x: focus[0], y: focus[1], z: 1 };
    const DUR = { whip: 0.3, ease: 0.6, cut: 0 };
    const EASE = { out: ease.out5, in: (p) => p * p * p, lin: ease.lin }, MOVE = { whip: ease.inout, ease: ease.inout, cut: ease.lin };
    // M46: `ease` may also name a measured ease (MG.easeFrames: softLand, whip, glide…); with no `dur` it runs its default frames
    const FR = MG.easeFrames || {}, measured = (n) => (n && FR[n] && ease[n]) || null;
    const curveOf = (k) => EASE[k.ease] || measured(k.ease) || MOVE[k.move || 'ease'] || ease.inout;
    const durOf = (k) => k.dur ?? (k.move === 'push2' ? 0.42 : measured(k.ease) && (k.move || 'ease') !== 'cut' ? FR[k.ease] / 30 : DUR[k.move || 'ease'] ?? 0.6);
    // K9 two-stage push-in (K7 R20, Df7Qfs2sqa9 0:59.7): 86 % of the move in a fast ease-out phase (0.42 s), the rest as a slow
    // glide (`slow`, default 1.4 s, >= 1.2 s measured); no overshoot
    const push2 = (t, k) => { const d = durOf(k), sl = k.slow ?? 1.4; return 0.86 * ease.out3(prog(t, k.at, d)) + 0.14 * ease.glide(prog(t, k.at + d, sl)); };
    // K9 secondary drift: a slow push of `drift` zoom a second (K7: 2-3 % over 2 s) under every other move; 0 = off (old scenes)
    const DR = typeof S.drift === 'object' && S.drift ? S.drift : { zoom: +S.drift || 0 };
    const pose = (t) => {
      let p0 = { ...home };
      for (const k of kfs) {
        const tgt = { x: k.x ?? p0.x, y: k.y ?? p0.y, z: k.zoom ?? p0.z };
        if (k.at <= 0 && (k.move || 'cut') === 'cut') { p0 = tgt; continue; }
        if (t < k.at) break;
        const d = durOf(k), e = k.move === 'push2' ? push2(t, k) : curveOf(k)(d > 0 ? prog(t, k.at, d) : 1);
        p0 = { x: mix(p0.x, tgt.x, e), y: mix(p0.y, tgt.y, e), z: Math.exp(mix(Math.log(p0.z), Math.log(tgt.z), e)) };
      }
      if (DR.zoom || DR.x || DR.y) { const tt = Math.max(0, t); p0 = { x: p0.x + (DR.x || 0) * tt, y: p0.y + (DR.y || 0) * tt, z: p0.z * (1 + (DR.zoom || 0) * tt) }; }
      return p0;
    };
    // K9 3D settle (K7 R05, Df7Qfs2sqa9 0:11.35-0:12.10): the whole canvas enters tilted back and turned, and settles flat in 0.75 s
    // K8 title mask: canvas content fades out under the title band (a tracked tree or a push-in never runs under the title text)
    // (fix 2026-12-17) once an element takes the title's place (a list row promoted to the header, hidesTitle), the mask slides up
    // and off in 0.3 s so the promoted row shows in the title band; before, the row flew up under the mask and the panel had no title
    const maskTop = S.titleMask && (S.title != null || S.titles) ? (typeof S.titleMask === 'number' ? S.titleMask : 300) : null;
    const setMask = (k) => { const top = maskTop - k * (maskTop + 20), m = k >= 1 ? 'none' : `linear-gradient(180deg, transparent 0, transparent ${px(top - 70)}, black ${px(top + 10)})`; view.style.maskImage = m; view.style.webkitMaskImage = m; };
    if (maskTop != null) setMask(0);
    const TI = S.tiltIn ? { at: +S.tiltIn.at || 0, dur: S.tiltIn.dur ?? 0.75, rx: S.tiltIn.x ?? 52, rz: S.tiltIn.z ?? -9 } : null;
    const parallax = S.parallax ?? 1;
    const toCanvas = (sx, sy, q) => ({ x: q.x + (sx - focus[0]) / q.z, y: q.y + (sy - focus[1]) / q.z });   // screen (1080 units) → canvas

    // ---------- elements ----------
    const specs = (S.elements || []).map((e, i) => ({ ...e, id: e.id ?? `e${i}`, at: +e.at || 0 }));
    const byId = {}; const els = [];
    const imgs = [];
    const srcOf = (p) => (/^(file:|data:)/.test(p) ? p : /^https?:/i.test(p) ? null : (MG.base || '') + p);   // no network
    const media = (parent, file, kind) => {
      const src = file ? srcOf(file) : null; if (!src) return null;
      const m = document.createElement(kind === 'video' ? 'video' : 'img'); m.src = src;
      if (kind === 'video') { m.muted = true; m.preload = 'auto'; imgs.push(new Promise((r) => { m.onloadeddata = r; m.onerror = r; })); } else imgs.push(new Promise((r) => { if (m.complete) r(); m.onload = r; m.onerror = r; }));
      parent.appendChild(m); return m;
    };
    const bgImg = (e, file) => { const src = file ? srcOf(file) : null; if (src) { e.style.backgroundImage = `url("${src}")`; const im = new Image(); im.src = src; imgs.push(new Promise((r) => { im.onload = r; im.onerror = r; })); } };

    const BUILD = {
      box(E, w) {
        const b = h('div', `kw-box${E.tone ? ` ${E.tone}` : ''}`, w);
        if (E.w) { b.style.width = px(E.w); b.style.whiteSpace = 'normal'; }
        if (E.size) b.style.fontSize = px(E.size);
        const words = rich(b, E.text);
        if (E.tag) h('div', 'kw-tag', w, plain(E.tag));
        const wt = wordTimes(words.length, E.at + 0.1, E.step ?? 0.07, E.words);
        return { seek(t) { words.forEach((s, i) => (E.type === false ? (s.style.opacity = '1', s.style.filter = 'none') : typeWord(s, t, wt[i]))); }, end: (wt.at(-1) ?? E.at) + 0.2 };
      },
      node(E, w) {
        const b = h('div', 'kw-node', w); b.style.position = 'relative';
        if (E.w) b.style.width = px(E.w);
        if (E.icon) { const ic = h('div', `tone-${E.tone || 'red'}`, b); glyph(E.icon, (E.iconSize || 56) * U, ic); }
        if (E.text) { const tx = h('div', '', b); rich(tx, E.text, 'kw-nw'); if (E.size) tx.style.fontSize = px(E.size); }
        if (E.dot) for (const side of [].concat(E.dot === true ? 'top' : E.dot)) { const d = h('div', 'kw-dot', b); const pos = { top: ['50%', '0%'], bottom: ['50%', '100%'], left: ['0%', '50%'], right: ['100%', '50%'] }[side] || ['50%', '0%']; d.style.left = pos[0]; d.style.top = pos[1]; }
        return {};
      },
      icon(E, w) {
        const size = E.w || 130, b = h('div', `kw-icon${E.ring === false ? ' bare' : ''} tone-${E.tone || 'red'}`, w);
        Object.assign(b.style, { width: px(size), height: px(size) });
        glyph(E.icon || E.glyph || 'star', size * (E.ring === false ? 1 : 0.56) * U, b, E.stroke || 2);
        return { circle: true };
      },
      pill(E, w) {
        const b = h('div', `kw-pill${E.tone === 'green' ? ' green' : ''}`, w); b.style.position = 'relative';
        if (E.size) b.style.fontSize = px(E.size);
        rich(b, E.text);
        if (E.sub) h('div', 'kw-sub', w, plain(E.sub));
        return {};
      },
      chip(E, w) {
        const b = chipEl(E, w, E.n ?? E.index ?? 1);
        if (E.w) b.style.width = px(E.w);
        return {};
      },
      list(E, w) {
        const L = h('div', 'kw-list', w); if (E.w) L.style.width = px(E.w); else L.style.width = px(760);
        const items = (E.items || []).map((it, i) => (typeof it === 'object' ? { text: it.text, at: it.at } : { text: it, at: (E.times || [])[i] }));
        const rows = items.map((it, i) => { const ch = chipEl({ text: it.text }, L, i + (E.start || 1)); return { ch, lab: ch.querySelector('.l'), at: it.at != null ? +it.at : E.at + 0.25 + i * 0.25 }; });
        const A = E.active && E.active.index != null ? { i: +E.active.index, at: +E.active.at } : null;
        const headY = E.headerY ?? S.headerY ?? 170;
        let rel = null;   // chip centres relative to the list centre (canvas units), measured once
        return {
          seek(t, q) {
            if (!rel) { const lw = L.offsetWidth / U, lh = L.offsetHeight / U; rel = rows.map((r) => ({ x: (r.ch.offsetLeft + r.ch.offsetWidth / 2) / U - lw / 2, y: (r.ch.offsetTop + r.ch.offsetHeight / 2) / U - lh / 2 })); }
            rows.forEach((r, i) => {
              const s = prog(t, r.at - 0.15, 0.3);   // the label sharpens on its word
              r.lab.style.filter = s >= 1 ? 'none' : `blur(${f2((1 - ease.out3(s)) * 14 * U)}px)`;
              r.lab.style.opacity = f2(mix(0.55, 1, ease.out3(s)));
              const rowIn = ease.out3(prog(t, E.at + i * 0.06, 0.3));
              let tr = `translateY(${px((1 - rowIn) * 24)})`, op = rowIn, sc = 1;
              if (A) {
                const pa = prog(t, A.at, 0.45);
                if (i === A.i) {
                  const tgt = toCanvas(540, headY, q), from = { x: E.x + rel[i].x, y: E.y + rel[i].y }, e = ease.inout(pa);
                  sc = mix(1, 1.08 / q.z, e);
                  tr = `translate(${px((tgt.x - from.x) * e)}, ${px((tgt.y - from.y) * e)}) scale(${f2(sc)})`;
                } else op *= 1 - ease.out3(prog(t, A.at, 0.25));
              }
              r.ch.style.transform = tr; r.ch.style.opacity = f2(op);
            });
          },
          end: Math.max(E.at + 0.4, ...rows.map((r) => r.at + 0.3), A ? A.at + 0.5 : 0),
          hidesTitle: A ? A.at : null,
        };
      },
      counter(E, w) {
        const text = String(E.text ?? E.value ?? ''), ns = MG.m24 ? MG.m24.nums(text) : [], n = ns[ns.length - 1];
        const look = E.look || 'pill';
        let b, num;
        if (look === 'card') {
          b = h('div', 'kw-count-card', w); if (E.w) b.style.width = px(E.w);
          if (E.label) rich(h('div', 'lab', b), E.label);
          num = h('div', 'num', b, text);
          if (E.chart) {
            const cw = (E.w || 420) - 60, ch = 120, r = MG.rng(seedOf(E.id)), pts = Array.from({ length: 9 }, (_, i) => [i / 8 * cw, ch - (0.08 + 0.84 * (i / 8) ** 1.6 + (r() - 0.5) * 0.12) * ch]);
            const sv = svgEl('svg', { width: f2(cw * U), height: f2(ch * U), viewBox: `0 0 ${cw} ${ch}`, style: 'display:block;margin-top:calc(var(--u)*12px);overflow:visible' }, b);
            const pth = svgEl('path', { d: `M ${pts.map((p) => p.map(f2).join(' ')).join(' L ')}`, fill: 'none', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 1', style: `stroke:var(--${E.tone === 'good' ? 'accent2' : 'accent'})` }, sv);
            b._chart = pth;
          }
        } else if (look === 'plain') { b = h('div', 'kw-count-plain', w); num = b; num.textContent = text; num.dataset.text = '1'; }
        else { b = h('div', 'kw-count-pill', w); num = b; num.textContent = text; num.dataset.text = '1'; }
        if (num !== b) num.dataset.text = '1';
        if (E.size) num.style.fontSize = px(E.size);
        const from = E.from != null ? (MG.m24.nums(String(E.from)).at(-1)?.value ?? +E.from) : 0, dur = E.dur ?? 1.0, t0 = E.countAt != null ? +E.countAt : E.at + 0.05;   // M48: countAt = when the count starts (default just after it lands)
        const fmtAt = (v) => (n ? text.slice(0, n.i) + MG.m24.fmt(v, n) + text.slice(n.i + n.len) : text);
        return {
          seek(t) {
            const p = prog(t, t0, dur), land = p >= 1;
            num.textContent = !n || land ? text : fmtAt(mix(from, n.value, ease.out3(p)));
            const good = E.tone === 'good' && land;
            if (look === 'pill') b.classList.toggle('good', good); else num.classList.toggle('good-text', good);
            const bump = land ? 1 + 0.08 * (1 - ease.out3(prog(t, t0 + dur, 0.25))) : 1;
            num.style.transform = bump !== 1 ? `scale(${f2(bump)})` : 'none';
            if (b._chart) b._chart.setAttribute('stroke-dashoffset', f2(1 - ease.inout(prog(t, t0, dur))));
          },
          end: t0 + dur + 0.3,
        };
      },
      pulse(E, w) {
        const size = E.w || 200, b = h('div', `kw-pulse${E.tone === 'green' ? ' green' : ''}`, w);
        Object.assign(b.style, { width: px(size), height: px(size) });
        return {
          own: true,
          seek(t) {
            const lt = t - E.at, d = E.dur ?? 0.62;
            const on = lt >= 0 && lt < d;
            w.style.display = on ? 'block' : 'none';
            const a = prog(lt, 0, 0.12), b2 = prog(lt, 0.12, d - 0.12);
            const sc = lt < 0.12 ? mix(0.2, 1, ease.out3(a)) : mix(1, 2.5, ease.out3(b2));
            w.style.transform = `translate(-50%,-50%) scale(${f2(sc)})`;
            w.style.opacity = f2(lt < 0.12 ? 1 : 0.8 * (1 - b2 * b2));
          },
          end: E.at + 0.65,
        };
      },
      phone(E, w) {
        const pw = E.w || 330, ph = E.h || pw * 1.85;
        const b = h('div', 'kw-phone', w); Object.assign(b.style, { width: px(pw), height: px(ph) });
        let scr = null;
        if (E.screen && (E.screen.kind || 'inbox') === 'inbox') {   // K8/K10 phone that does things: an inbox that fills, scrolls, taps, opens
          const sb = h('div', 'kw-inbox', b); Object.assign(sb.style, { position: 'absolute', inset: '0', borderRadius: 'inherit' });
          scr = inboxEl({ ...E.screen, at: E.at }, sb, pw, ph);
        } else if (E.reel) {
          const m = h('div', 'kw-tile', b); Object.assign(m.style, { position: 'absolute', inset: '0', aspectRatio: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center' });
          bgImg(m, E.image); if (!E.image) { const gl = h('div', 'tone-white', m); glyph('play', 70 * U, gl); }
        } else {
          const hd = h('div', 'kw-ph-head', b), av = h('div', 'kw-ph-av', hd); Object.assign(av.style, { width: px(pw * 0.22), height: px(pw * 0.22) }); bgImg(av, E.avatar);
          const col = h('div', '', hd);
          if (E.name) h('div', 'kw-ph-name', col, E.name); else { const bar = h('div', 'kw-ph-bar', col); bar.style.width = px(pw * 0.4); }
          const st = h('div', 'kw-ph-stats', col);
          (Array.isArray(E.stats) && E.stats.length ? E.stats : [0, 1, 2]).forEach((s) => {
            const x = h('div', 'kw-ph-st', st);
            if (typeof s === 'object') { h('span', '', x, String(s.n ?? ''), true); h('i', '', x, String(s.l ?? ''), true); }   // decoration: phone micro-labels (not checked)
            else { const bar = h('div', 'kw-ph-bar', x); bar.style.width = px(pw * 0.13); }
          });
          const bt = h('div', 'kw-ph-btns', b); h('b', '', bt); h('b', '', bt);
          const tabs = h('div', 'kw-ph-tabs', b); for (const n of ['grid', 'play', 'save']) glyph(n, 24 * U, tabs);
          const gr = h('div', 'kw-ph-grid', b), tiles = E.tiles || [], N = E.n || 12, r = MG.rng(seedOf(`${E.id}tiles`));
          for (let i = 0; i < N; i++) { const tl = h('div', 'kw-tile', gr); if (tiles[i]) bgImg(tl, tiles[i]); else tl.style.opacity = f2(0.45 + r() * 0.55); }
        }
        let cnt = null, cw = null;
        if (E.counter) {
          cw = h('div', '', b.parentNode); Object.assign(cw.style, { position: 'absolute', left: '50%', top: '0', transform: 'translate(-50%,-55%)' });
          cnt = BUILD.counter({ id: `${E.id}-c`, at: E.at, look: 'pill', ...(typeof E.counter === 'object' ? E.counter : { text: E.counter }) }, cw);
        }
        const cAt = typeof E.counter === 'object' && E.counter.at != null ? +E.counter.at : E.at;
        return { seek(t) { if (cnt) { cnt.seek(t); cw.style.opacity = t < cAt ? '0' : f2(clamp((t - cAt) / 0.1)); } scr?.seek(t); }, end: Math.max(cnt ? cnt.end : E.at + 0.6, scr ? scr.end : 0), enter: 'rise' };
      },
      card(E, w) { return cardEl(E, w); },
      grid(E, w) {
        const n = E.n || 6, cols = E.cols || 3, cw = E.cw || 220, chh = E.ch || 390, gap = E.gap ?? 26, rows = Math.ceil(n / cols);
        const box = h('div', '', w); Object.assign(box.style, { position: 'relative', width: px(cols * cw + (cols - 1) * gap), height: px(rows * chh + (rows - 1) * gap) });
        const cards = Array.from({ length: n }, (_, i) => {
          const cw2 = h('div', '', box); Object.assign(cw2.style, { position: 'absolute', left: px((i % cols) * (cw + gap)), top: px(Math.floor(i / cols) * (chh + gap)) });
          const k = E.item === 'email' ? emailEl({ id: `${E.id}-${i}`, w: cw, mini: true, at: E.at }, cw2) : cardEl({ id: `${E.id}-${i}`, w: cw, h: chh, image: (E.images || [])[i], video: (E.videos || [])[i] }, cw2);
          let ov = null; if (E.flood) { ov = h('div', '', cw2); Object.assign(ov.style, { position: 'absolute', inset: '0', borderRadius: px(14), backgroundColor: `var(--${E.flood.tone === 'red' ? 'accent' : 'accent2'})`, opacity: '0', boxShadow: `var(--${E.flood.tone === 'red' ? 'redGlow' : 'goodGlow'})` }); }
          return { e: cw2, card: cw2.firstChild, k, ov };
        });
        const st = E.stagger ?? 0.08;
        // K8 grid multiplies (K7 R17): counts [1, 2, 6, 12] land at countAt [t..]; card i arrives with the first wave that includes it
        const arrive = (i) => { if (!Array.isArray(E.counts)) return E.at + i * st; const k = E.counts.findIndex((c) => c > i); if (k < 0) return Infinity; const prev = k ? E.counts[k - 1] : 0; return +(E.countAt || [])[k] + (i - prev) * 0.04; };
        return {
          seek(t) {
            cards.forEach((x, i) => { const a0 = arrive(i), p = prog(t, a0, Array.isArray(E.counts) ? 0.12 : 0.3); x.e.style.opacity = f2(ease.out3(p)); x.e.style.transform = `scale(${f2(mix(0.86, 1, ease.out3(p)))})`; x.k.seek?.(t);
              const fl = E.flash != null && +E.flash === i && t >= +E.flashAt && (E.flashHold || t < +E.flashAt + 0.6); x.card.classList.toggle('flash', !!fl);
              if (x.ov) x.ov.style.opacity = f2(0.62 * ease.out3(prog(t, E.flood.at + i * (E.flood.step ?? 0.035), 0.12))); });
          },
          end: Math.max(Array.isArray(E.counts) ? Math.max(...cards.map((_, i) => arrive(i)).filter(Number.isFinite)) + 0.15 : E.at + n * st + 0.3, E.flood ? E.flood.at + n * (E.flood.step ?? 0.035) + 0.15 : 0),
        };
      },
      ring(E, w) {
        const R = E.r || 330, n = E.n || 8, avatar = E.item === 'avatar', iw = E.iw || (avatar ? 110 : 120), ih = E.ih || (avatar ? iw : 200);
        const ct = E.tilt ? Math.cos(E.tilt * Math.PI / 180) : 1;   // K9 3D ring (K7 R16): tilted back by `tilt` degrees, depth scales and dims the far side
        const box = h('div', '', w); Object.assign(box.style, { position: 'relative', width: px(2 * R + iw), height: px(2 * R * ct + ih) });
        const sv = svgEl('svg', { width: f2((2 * R + iw) * U), height: f2((2 * R * ct + ih) * U), style: 'position:absolute;left:0;top:0;overflow:visible' }, box);
        svgEl('ellipse', { cx: f2((R + iw / 2) * U), cy: f2((R * ct + ih / 2) * U), rx: f2(R * U), ry: f2(R * ct * U), class: 'kw-ringline', style: 'stroke:var(--line)', 'stroke-width': f2(2.5 * U), 'stroke-dasharray': `${f2(3 * U)} ${f2(9 * U)}` }, sv);
        const its = Array.from({ length: n }, (_, i) => { const e = h('div', avatar ? 'kw-av' : 'kw-ringcard', box); Object.assign(e.style, { width: px(iw), height: px(ih) }); if (E.item === 'email') { e.style.backgroundImage = 'none'; e.style.border = '0'; emailEl({ id: `${E.id}-${i}`, w: iw, mini: true, at: E.at }, e); } else bgImg(e, (E.images || [])[i]); if (!(E.images || [])[i]) e.style.opacity = '1'; return e; });
        let ctr = null;
        if (E.center) { ctr = h('div', 'kw-center', box); rich(ctr, E.center); ctr.style.zIndex = '50'; }
        const st = E.stagger ?? 0.05, spin = E.spin ?? 8;
        return {
          seek(t) {
            const a0 = ((E.angle ?? -90) + spin * Math.max(0, t - E.at)) * Math.PI / 180;
            its.forEach((e, i) => { const a = a0 + (i / n) * Math.PI * 2, p = ease.out3(prog(t, E.at + i * st, 0.3)), dz = E.tilt ? (Math.sin(a) + 1) / 2 : 1, ds = E.tilt ? mix(0.6, 1.12, dz) : 1;
              e.style.left = px(R + iw / 2 + Math.cos(a) * R); e.style.top = px(R * ct + ih / 2 + Math.sin(a) * R * ct); e.style.opacity = f2(p * (E.tilt ? mix(0.45, 1, dz) : 1)); e.style.transform = `translate(-50%,-50%) scale(${f2(mix(0.6, 1, p) * ds)})`; if (E.tilt) e.style.zIndex = String(Math.round(dz * 40)); });
            if (ctr) { const p = prog(t, E.centerAt ?? E.at + 0.3, 0.3); ctr.style.opacity = f2(ease.out3(p)); ctr.style.transform = `translate(-50%,-50%) scale(${f2(mix(0.7, 1, ease.back(p)))})`; }
          },
          end: E.at + n * st + 0.6,
        };
      },
      crowd(E, w) {
        const R = E.r || 260, n = E.n || 16, sz = E.iw || 64, rings = E.rings || 1;
        const box = h('div', '', w); Object.assign(box.style, { position: 'relative', width: px(2 * R + sz), height: px(2 * R + sz) });
        const ppl = [];
        for (let k = 0; k < rings; k++) { const rr = R * (1 - k * 0.42), m = Math.max(5, Math.round(n * (1 - k * 0.42))); for (let i = 0; i < m; i++) { const a = -Math.PI / 2 + (i / m) * Math.PI * 2 + k * 0.3; const e = h('div', 'kw-person tone-white', box); Object.assign(e.style, { left: px(R + sz / 2 + Math.cos(a) * rr), top: px(R + sz / 2 + Math.sin(a) * rr) }); glyph('person', sz * U, e, 2.2); ppl.push(e); } }
        const r = MG.rng(seedOf(`${E.id}red`)), order = ppl.map((_, i) => [r(), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), redSet = new Map(order.slice(0, E.red || 0).map((i, k) => [i, k]));
        return {
          seek(t) {
            ppl.forEach((e, i) => { const p = prog(t, E.at + i * 0.025, 0.25); e.style.opacity = f2(ease.out3(p)); const k = redSet.get(i); const red = k != null && t >= (E.redAt ?? E.at + 1) + k * 0.05; e.className = `kw-person ${red ? 'tone-red' : 'tone-white'}`; });
          },
          end: Math.max(E.at + ppl.length * 0.025 + 0.3, (E.redAt ?? 0) + (E.red || 0) * 0.05 + 0.1),
        };
      },
      doc(E, w) {
        const b = h('div', 'kw-doc', w); b.style.width = px(E.w || 560);
        if (E.title) rich(h('div', 'dt', b), E.title);
        const words = []; for (const ln of E.lines || []) words.push(...rich(h('div', 'dl', b), ln));
        const wt = wordTimes(words.length, E.at + 0.35, E.step ?? 0.12, E.words);
        return { seek(t) { words.forEach((s, i) => typeWord(s, t, wt[i], 0.1)); }, end: (wt.at(-1) ?? E.at) + 0.2 };
      },
      cta(E, w) {
        const b = h('div', 'kw-cta', w); b.style.width = px(E.w || 900);
        const kw = E.keyword || 'Guide';
        const c1 = h('div', 'c1', b); rich(c1, `Comment "*${kw}*"`);
        let c2 = null; if (E.sub || E.text) { c2 = h('div', 'c2', b); rich(c2, E.sub || E.text); }
        const pn = E.pages ?? 3; let pages = [];
        if (pn) {
          const pg = h('div', 'pages', b), pw = 200, span = Math.min((E.w || 900) - 80 - pw, pn * 150);
          pages = Array.from({ length: pn }, (_, i) => { const p = h('div', 'kw-page', pg); p.style.left = `calc(50% - ${px(pw / 2)} + ${px((pn > 1 ? i / (pn - 1) - 0.5 : 0) * span)})`; p.style.zIndex = String(i); for (let k = 0; k < 9; k++) { const bl = h('b', '', p); bl.style.width = `${[100, 82, 94, 70, 100, 88, 60, 96, 74][k]}%`; } return p; });
        }
        return {
          seek(t) {
            pages.forEach((p, i) => { const s = E.at + 0.5 + i * 0.15, q = prog(t, s, 0.35); p.style.opacity = f2(ease.out3(q)); p.style.transform = `translateY(${px((1 - ease.out3(q)) * -90)}) rotate(${f2((i - (pages.length - 1) / 2) * 4)}deg)`; p.classList.toggle('flash', t >= s + 0.45 && t < s + 0.9); });
          },
          end: E.at + 0.5 + pn * 0.15 + 0.4,
        };
      },
      text(E, w) {
        const b = h('div', `kw-text${E.style === 'serif' ? ' serif' : ''} tone-${E.tone || 'white'}`, w);
        if (E.size) b.style.fontSize = px(E.size);
        const words = rich(b, E.text);
        const wt = wordTimes(words.length, E.at, E.step ?? 0.08, E.words);
        return { seek(t) { words.forEach((s, i) => (E.type === false ? (s.style.opacity = '1', s.style.filter = 'none') : typeWord(s, t, wt[i]))); }, end: (wt.at(-1) ?? E.at) + 0.2 };
      },
      scanner(E, w) {
        const T = E.target && byId[E.target];
        const R = T ? { x: T.x, y: T.y, w: T.w + 16, h: T.h + 16 } : { x: E.x, y: E.y, w: E.w || 400, h: E.h || 200 };
        E.x = R.x; E.y = R.y;
        const b = h('div', `kw-scan${E.tone === 'red' ? ' red' : ''}`, w); Object.assign(b.style, { width: px(R.w), height: px(R.h), left: '0', top: '0', position: 'relative', transform: 'none' });
        const wash = h('div', 'wash', b), bar = h('div', 'bar', b);
        const dur = E.dur ?? 0.8;
        return {
          seek(t) { const p = ease.inout(prog(t, E.at, dur)), x = p * R.w; wash.style.width = px(x); bar.style.left = px(x - 4); b.style.opacity = f2(1 - prog(t, E.at + dur + (E.hold ?? 0.3), 0.25)); },
          end: E.at + dur, z: 5,
        };
      },
      // ---------- K9 motion kinds (2026-12-17) ----------
      halo(E, w) {   // a dashed ring that keeps turning (K7 R20: appears with the push-in on a node); `over`: centred on an element
        const R = E.r || 200, sz = 2 * R + 20, c = f2(sz / 2 * U);
        const sv = svgEl('svg', { width: f2(sz * U), height: f2(sz * U), style: 'display:block;overflow:visible' }, w), g0 = svgEl('g', {}, sv);
        svgEl('circle', { cx: c, cy: c, r: f2(R * U), class: 'kw-halo', 'stroke-width': f2((E.width || 3) * U), 'stroke-dasharray': `${f2(14 * U)} ${f2(12 * U)}` }, g0);
        return { seek(t) { g0.setAttribute('transform', `rotate(${f2((E.spin ?? 36) * Math.max(0, t - E.at))} ${c} ${c})`); }, end: E.at + 0.3, enter: 'snap', z: 0 };
      },
      neon(E, w) {   // white outline drawing with a purple glow, drawn on; optional fill pulse (K7 R21)
        const s = E.w || 300, d = NEON[E.shape] || NEON.persona;
        const sv = svgEl('svg', { width: f2(s * U), height: f2(s * U), viewBox: '0 0 100 100', style: 'display:block;overflow:visible' }, w);
        const fill = E.fillAt != null ? svgEl('path', { d, style: 'fill:var(--accent);stroke:none', opacity: 0 }, sv) : null;
        const p = svgEl('path', { d, class: 'kw-neon', 'stroke-width': E.stroke || 2.2, pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }, sv);
        const dur = E.dur ?? 0.8;
        return { seek(t) { p.setAttribute('stroke-dashoffset', f2(1 - ease.out3(prog(t, E.at, dur)))); if (fill) fill.setAttribute('opacity', f2(t < E.fillAt ? 0 : ease.out3(prog(t, E.fillAt, 0.3)) * (0.42 + 0.14 * Math.sin((t - E.fillAt) * 6)))); }, end: E.at + dur, enter: 'none' };
      },
      particles(E, w) {   // dot fields (K7 R38): "converge" = scattered dots fly into a turning ring; "orbit" = rings of dots turning
        const n = E.n || 40, R = E.r || 200, mode = E.mode || 'converge', pad = mode === 'converge' ? 300 : 30, S2 = 2 * (R + pad), c = S2 / 2, r = MG.rng(seedOf(`${E.id}p`));
        const sv = svgEl('svg', { width: f2(S2 * U), height: f2(S2 * U), style: 'display:block;overflow:visible' }, w), rings = E.rings || 2;
        const dots = Array.from({ length: n }, (_, i) => ({ a: (i / n) * Math.PI * 2 + r() * 0.2, k: i % rings, sx: (r() - 0.5) * 2 * (R + pad), sy: (r() - 0.5) * 2 * (R + pad), sz: 4 + r() * 4,
          e: svgEl('circle', { r: 0, style: `fill:var(--${i < n * (E.split ?? 0.5) ? 'accent2' : 'ink'})` }, sv) }));
        const dur = E.dur ?? 0.8, spin = (E.spin ?? 24) * Math.PI / 180;
        return { seek(t) {
          const lt = Math.max(0, t - E.at), cv = ease.out5(prog(t, E.at, dur));
          dots.forEach((d, i) => {
            const rr = R * (1 - 0.32 * d.k), dir = d.k % 2 ? -1 : 1, a = d.a + dir * spin * lt * (1 + d.k * 0.4);
            const tx = Math.cos(a) * rr, ty = Math.sin(a) * rr, x = mode === 'converge' ? mix(d.sx, tx, cv) : tx, y = mode === 'converge' ? mix(d.sy, ty, cv) : ty;
            d.e.setAttribute('cx', f2((c + x) * U)); d.e.setAttribute('cy', f2((c + y) * U)); d.e.setAttribute('r', f2(d.sz * U * ease.out3(prog(t, E.at + i * 0.008, 0.2))));
          });
        }, end: E.at + dur, enter: 'none' };
      },
      lens(E, w) {   // a spotlight circle that darkens the rest of the canvas (K7 R39); moves with `move`
        const R = E.r || 130, b = h('div', 'kw-lens', w); Object.assign(b.style, { width: px(2 * R), height: px(2 * R), position: 'relative', transform: 'none' });
        return { end: E.at + 0.3, enter: 'fade', z: 8 };
      },
      arrow(E, w) {   // a hand-drawn arrow / bracket / circle that draws on (K7 R29); from / to are canvas points
        const A = (Array.isArray(E.from) ? E.from : [E.x - 100, E.y]).map(Number), B = (Array.isArray(E.to) ? E.to : [E.x + 100, E.y]).map(Number), r = MG.rng(seedOf(`${E.id}a`)), shape = E.shape || 'arrow';
        const pts = [], N = 28, wob = E.hand === false ? 0 : 3.2;
        if (shape === 'bracket') { const x = A[0], y0 = A[1], y1 = B[1], dd = E.depth || 34; for (let i = 0; i <= N; i++) { const u = i / N, k = Math.abs(u - 0.5) < 0.04 ? 1 : 0.55 + 0.45 * Math.cos((u - 0.5) * Math.PI); pts.push([x + dd * (1 - Math.abs(u - 0.5) * 2) ** 3 * (u < 0.5 || u > 0.5 ? 1 : 1) * k, mix(y0, y1, u)]); } }
        else if (shape === 'circle') { const cx = (A[0] + B[0]) / 2, cy = (A[1] + B[1]) / 2, rx = Math.abs(B[0] - A[0]) / 2, ry = Math.abs(B[1] - A[1]) / 2; for (let i = 0; i <= N + 3; i++) { const a = -2.2 + (i / N) * Math.PI * 2.1; pts.push([cx + Math.cos(a) * rx * (1 + (r() - 0.5) * 0.05), cy + Math.sin(a) * ry * (1 + (r() - 0.5) * 0.05)]); } }
        else { const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, bd = E.bend ?? 0.3, cx = mx - ((B[1] - A[1]) / L) * L * bd, cy = my + ((B[0] - A[0]) / L) * L * bd; for (let i = 0; i <= N; i++) { const u = i / N, q = (1 - u) * (1 - u), m = 2 * u * (1 - u), s = u * u; const nz = i && i < N ? (r() - 0.5) * wob : 0; pts.push([q * A[0] + m * cx + s * B[0] + nz, q * A[1] + m * cy + s * B[1] + nz]); } }
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs) - 40, y0 = Math.min(...ys) - 40, x1 = Math.max(...xs) + 40, y1 = Math.max(...ys) + 40;
        E.x = (x0 + x1) / 2; E.y = (y0 + y1) / 2;
        const sv = svgEl('svg', { width: f2((x1 - x0) * U), height: f2((y1 - y0) * U), style: 'display:block;overflow:visible' }, w), P = (p) => `${f2((p[0] - x0) * U)} ${f2((p[1] - y0) * U)}`;
        const tone = E.tone === 'green' ? 'accent2' : E.tone === 'red' ? 'accent' : 'ink', sw = f2((E.width || 5) * U);
        const d = `M ${pts.map(P).join(' L ')}`;
        let mk = null, main;
        if (E.dashed) { const id = `${fid}-ar-${String(E.id).replace(/[^\w-]/g, '')}`, m = svgEl('mask', { id, maskUnits: 'userSpaceOnUse', x: -9999, y: -9999, width: 19999, height: 19999 }, svgEl('defs', {}, sv)); mk = svgEl('path', { d, fill: 'none', stroke: 'white', 'stroke-width': f2(14 * U), pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }, m); main = svgEl('path', { d, fill: 'none', 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-dasharray': `${f2(10 * U)} ${f2(10 * U)}`, mask: `url(#${id})`, style: `stroke:var(--${tone})` }, sv); }
        else main = svgEl('path', { d, fill: 'none', 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1, style: `stroke:var(--${tone})` }, sv);
        let head = null;
        if (shape === 'arrow') { const p1 = pts.at(-1), p0 = pts.at(-4), a = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), hl = E.head || 30; const hp = (da) => [p1[0] - Math.cos(a + da) * hl, p1[1] - Math.sin(a + da) * hl]; head = svgEl('path', { d: `M ${P(hp(0.5))} L ${P(p1)} L ${P(hp(-0.5))}`, fill: 'none', 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: `stroke:var(--${tone})`, opacity: 0 }, sv); }
        const dur = E.dur ?? 0.4;
        return { seek(t) { const p = ease.out3(prog(t, E.at, dur)); (mk || main).setAttribute('stroke-dashoffset', f2(1 - p)); if (E.dashed && E.march !== false) main.setAttribute('stroke-dashoffset', f2(-Math.max(0, t - E.at) * 30 * U)); if (head) head.setAttribute('opacity', p > 0.92 ? '1' : '0'); }, end: E.at + dur, enter: 'none' };
      },
      meter(E, w) {   // K7 R11: a progress bar, a gauge with a needle (no overshoot), or a donut ring; the value counts with the fill
        const look = E.look || 'bar', text = String(E.text ?? `${E.value ?? 50}%`), ns = MG.m24 ? MG.m24.nums(text) : [], n = ns.at(-1), v = Math.max(0, Math.min(100, +E.value || (n ? n.value : 50)));
        const fmtAt = (x) => (n ? text.slice(0, n.i) + MG.m24.fmt(x, n) + text.slice(n.i + n.len) : text);
        const t0 = E.fillAt ?? E.at + 0.15, dur = E.dur ?? 0.65, tone = E.tone || 'good', W = E.w || 640;
        let val, upd;
        if (look === 'bar') {
          const b = h('div', '', w); b.style.width = px(W);
          const top = h('div', '', b); Object.assign(top.style, { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: px(12) });
          if (E.label) rich(h('div', 'kw-lab', top), E.label); else h('div', '', top);
          val = h('div', `kw-val${tone === 'good' ? ' good-text' : ''}`, top, text);
          const tr = h('div', 'kw-track', b); tr.style.height = px(E.h || 36);
          const fl = h('div', `kw-fill${tone === 'muted' ? ' muted' : tone === 'red' ? ' red' : ''}`, tr); fl.style.width = `${f2(v)}%`;
          upd = (p) => { fl.style.transform = `scaleX(${f2(p)})`; };
        } else if (look === 'gauge') {
          const b = h('div', 'kw-glasscard', w); Object.assign(b.style, { width: px(W), padding: `${px(28)} ${px(30)} ${px(26)}`, textAlign: 'center' });
          if (E.label) rich(h('div', 'kw-lab', b), E.label);
          const gw = W - 60, R = gw * 0.42, gh = R + 40, cx = gw / 2, cy = R + 16, NT = 25;
          const sv = svgEl('svg', { width: f2(gw * U), height: f2(gh * U), style: 'display:block;overflow:visible;margin-top:calc(var(--u)*10px)' }, b);
          const ticks = Array.from({ length: NT }, (_, i) => { const a = Math.PI + (i / (NT - 1)) * Math.PI, r1 = R * 0.78, r2 = R; return svgEl('line', { x1: f2((cx + Math.cos(a) * r1) * U), y1: f2((cy + Math.sin(a) * r1) * U), x2: f2((cx + Math.cos(a) * r2) * U), y2: f2((cy + Math.sin(a) * r2) * U), 'stroke-width': f2(10 * U), 'stroke-linecap': 'round', style: `stroke:var(--${i / (NT - 1) < 0.55 ? 'muted' : 'accent2'})`, opacity: 0.22 }, sv); });
          const nd = svgEl('line', { x1: f2(cx * U), y1: f2(cy * U), x2: f2((cx - R * 0.7) * U), y2: f2(cy * U), 'stroke-width': f2(7 * U), 'stroke-linecap': 'round', style: 'stroke:var(--ink)' }, sv);
          svgEl('circle', { cx: f2(cx * U), cy: f2(cy * U), r: f2(16 * U), style: 'fill:var(--ink)' }, sv);
          const lo = h('div', '', b); Object.assign(lo.style, { display: 'flex', justifyContent: 'space-between', marginTop: px(-6) });
          h('div', 'kw-lab', lo, E.low || 'Low', true).style.fontSize = px(30); h('div', 'kw-lab', lo, E.high || 'High', true).style.fontSize = px(30);
          val = h('div', 'kw-val good-text', b, text); val.style.fontSize = px(72);
          upd = (p) => { const x = p * v / 100, a = Math.PI + x * Math.PI; nd.setAttribute('x2', f2((cx + Math.cos(a) * R * 0.7) * U)); nd.setAttribute('y2', f2((cy + Math.sin(a) * R * 0.7) * U)); ticks.forEach((tk, i) => tk.setAttribute('opacity', i / (NT - 1) <= x + 1e-6 ? '1' : '0.22')); };
        } else {
          const b = h('div', '', w); Object.assign(b.style, { position: 'relative', width: px(W * 0.6), height: px(W * 0.6), textAlign: 'center' });
          const s = W * 0.6, R = s / 2 - 16, sv = svgEl('svg', { width: f2(s * U), height: f2(s * U), style: 'position:absolute;left:0;top:0;overflow:visible;transform:rotate(-90deg)' }, b);
          svgEl('circle', { cx: f2(s / 2 * U), cy: f2(s / 2 * U), r: f2(R * U), fill: 'none', 'stroke-width': f2(26 * U), style: 'stroke:var(--muted)', opacity: 0.25 }, sv);
          const arc = svgEl('circle', { cx: f2(s / 2 * U), cy: f2(s / 2 * U), r: f2(R * U), fill: 'none', 'stroke-width': f2(26 * U), 'stroke-linecap': 'round', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1, style: 'stroke:var(--accent2)' }, sv);
          const mid = h('div', '', b); Object.assign(mid.style, { position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)' });
          val = h('div', 'kw-val good-text', mid, text); val.style.fontSize = px(80);
          if (E.label) rich(h('div', 'kw-lab', mid), E.label);
          upd = (p) => arc.setAttribute('stroke-dashoffset', f2(1 - p * v / 100));
        }
        val.dataset.text = '1';
        return { seek(t) { const p = ease.out3(prog(t, t0, dur)); upd(p); val.textContent = p >= 1 || !n ? text : fmtAt(n.value * p); }, end: t0 + dur + 0.1 };
      },
      bars(E, w) {   // K7 R12: bars grow from 0 on their words; the winner turns accent with a glow, the rest dim
        const L = E.bars || [], n = L.length, bw = E.bw || 140, gap = E.gap || 90, H = E.h || 460, top = 80, lab = 70;
        const max = E.max || Math.max(...L.map((x) => +x.value || 0)) * 1.08 || 1;
        const box = h('div', '', w); Object.assign(box.style, { position: 'relative', width: px(n * bw + (n - 1) * gap), height: px(top + H + lab) });
        const base0 = h('div', '', box); Object.assign(base0.style, { position: 'absolute', left: px(-30), right: px(-30), top: px(top + H), height: px(3), backgroundColor: 'var(--ink)' });
        const rows = L.map((x, i) => {
          const left = i * (bw + gap), hh = H * (+x.value || 0) / max;
          const col = h('div', '', box); Object.assign(col.style, { position: 'absolute', left: px(left), top: '0', width: px(bw), height: px(top + H) });
          const bar = h('div', 'kw-bar3', col); Object.assign(bar.style, { left: '0', width: px(bw), height: px(hh) });
          const text = String(x.text ?? x.value), ns = MG.m24 ? MG.m24.nums(text) : [], nn = ns.at(-1);
          const v = h('div', 'kw-val', col, text); Object.assign(v.style, { position: 'absolute', left: '50%', bottom: px(hh + 12), transform: 'translateX(-50%)' });
          let lb = null; if (x.label) { lb = h('div', 'kw-lab', box); rich(lb, x.label); Object.assign(lb.style, { position: 'absolute', left: px(left + bw / 2), top: px(top + H + 14), transform: 'translateX(-50%)', fontSize: px(32) }); }
          return { bar, v, lb, hh, text, nn, at: x.at != null ? +x.at : E.at + 0.2 + i * 0.3 };
        });
        const win = E.win, tw = E.winAt;
        return { seek(t) {
          rows.forEach((r, i) => {
            const p = ease.out3(prog(t, r.at, 0.5)), on = t >= r.at;
            r.bar.style.transform = `scaleY(${f2(p)})`; r.bar.style.opacity = on ? '1' : '0';
            r.v.style.opacity = on ? '1' : '0'; r.v.style.bottom = px(r.hh * p + 12);
            r.v.textContent = p >= 1 || !r.nn ? r.text : r.text.slice(0, r.nn.i) + MG.m24.fmt(r.nn.value * p, r.nn) + r.text.slice(r.nn.i + r.nn.len);
            if (r.lb) r.lb.style.opacity = on ? '1' : '0';
            const won = win != null && tw != null && t >= tw;
            r.bar.classList.toggle('win', won && i === win); r.v.classList.toggle('good-text', won && i === win);
            const dim = won && i !== win ? 1 - 0.55 * ease.out3(prog(t, tw, 0.25)) : 1;
            r.bar.style.opacity = on ? f2(dim) : '0';
          });
        }, end: Math.max(E.at + 0.3, ...rows.map((r) => r.at + 0.5), tw != null ? tw + 0.3 : 0) };
      },
      chart(E, w) {   // K7 R13 + K10 revenue: a glass card, the value counts while the line draws left to right, a dot rides the tip
        const W = E.w || 820, H = E.h || 560, b = h('div', 'kw-glasscard', w); Object.assign(b.style, { width: px(W), height: px(H), padding: `${px(28)} ${px(34)}`, textAlign: 'left', boxSizing: 'border-box' });
        if (E.label) rich(h('div', 'kw-lab', b), E.label);
        const text = String(E.text ?? ''), ns = MG.m24 ? MG.m24.nums(text) : [], n = ns.at(-1);
        const val = text ? h('div', 'kw-val good-text', b, text) : null; if (val) val.style.fontSize = px(84);
        const pw = W - 68, ph = H - 230, r = MG.rng(seedOf(`${E.id}ch`)), shape = E.shape || 'up';
        const pts = (Array.isArray(E.points) ? E.points : Array.from({ length: 10 }, (_, i) => { const u = i / 9; const base = shape === 'down' ? 0.92 - 0.8 * u ** 0.8 : shape === 'retention' ? 0.9 * Math.exp(-3.2 * u) + 0.06 : 0.08 + 0.84 * u ** 1.7; return Math.max(0.02, Math.min(0.98, base + (i && i < 9 ? (r() - 0.5) * 0.1 : 0))); })).map((y, i, a) => [i / (a.length - 1) * pw, (1 - y) * ph]);
        const sv = svgEl('svg', { width: f2(pw * U), height: f2(ph * U), style: 'display:block;overflow:visible;position:absolute;left:calc(var(--u)*34px);bottom:calc(var(--u)*30px)' }, b);
        for (let k = 0; k < 4; k++) svgEl('line', { x1: 0, x2: f2(pw * U), y1: f2(k / 3 * ph * U), y2: f2(k / 3 * ph * U), 'stroke-width': f2(1.5 * U), style: 'stroke:var(--muted)', opacity: 0.22 }, sv);
        const P = (p) => `${f2(p[0] * U)} ${f2(p[1] * U)}`, d = `M ${pts.map(P).join(' L ')}`;
        const cid = `${fid}-cl-${String(E.id).replace(/[^\w-]/g, '')}`, cr = svgEl('rect', { x: 0, y: f2(-20 * U), width: 0, height: f2((ph + 40) * U) }, svgEl('clipPath', { id: cid }, svgEl('defs', {}, sv)));
        svgEl('path', { d: `${d} L ${f2(pw * U)} ${f2(ph * U)} L 0 ${f2(ph * U)} Z`, style: 'fill:var(--accent2);stroke:none', opacity: 0.16, 'clip-path': `url(#${cid})` }, sv);
        const ln = svgEl('path', { d, fill: 'none', 'stroke-width': f2(6 * U), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1, style: 'stroke:var(--accent2)' }, sv);
        const tip = svgEl('circle', { r: f2(11 * U), style: 'fill:var(--ink);stroke:var(--accent2)', 'stroke-width': f2(5 * U), opacity: 0 }, sv);
        let badge = null; if (E.badge) { badge = h('div', 'kw-pill green', b); rich(badge, E.badge.text); Object.assign(badge.style, { position: 'absolute', right: px(30), top: px(30) }); }
        const t0 = E.drawAt ?? E.at + 0.2, dur = E.dur ?? 1.4; let len = null;
        return { seek(t) {
          const p = ease.inout(prog(t, t0, dur)); ln.setAttribute('stroke-dashoffset', f2(1 - p)); cr.setAttribute('width', f2(pw * U * p));
          if (len == null) len = ln.getTotalLength();
          if (p > 0) { const q = ln.getPointAtLength(len * p); tip.setAttribute('cx', f2(q.x)); tip.setAttribute('cy', f2(q.y)); tip.setAttribute('opacity', '1'); } else { tip.setAttribute('opacity', '0'); tip.setAttribute('cx', '0'); tip.setAttribute('cy', '0'); }
          if (val) val.textContent = p >= 1 || !n ? text : text.slice(0, n.i) + MG.m24.fmt(n.value * ease.out3(prog(t, t0, dur)), n) + text.slice(n.i + n.len);
          if (badge) { const bp = prog(t, E.badge.at, 0.12); badge.style.opacity = f2(clamp(bp * 2)); badge.style.transform = `scale(${f2(mix(0.9, 1, ease.out3(bp)))})`; }
        }, end: Math.max(t0 + dur, E.badge ? E.badge.at + 0.15 : 0) };
      },
      funnel(E, w) {   // K7 R22: stages land on their words (newest flashes), drops fall in, optional loop arrow back to the top
        const st = E.stages || [], n = st.length, W = E.w || 760, lh = E.lh || 140, spH = 120, Hh = n * lh + spH;
        // the box is symmetric about the funnel (fix 2026-12-17: the loop arrow's room sat on the right only, so the centred box drew
        // the funnel ~70 px left of its x and the camera framed it into the left edge); the arrow draws in the overflow on the right
        const box = h('div', '', w); Object.assign(box.style, { position: 'relative', width: px(W + 40), height: px(Hh + 40) });
        const sv = svgEl('svg', { width: f2((W + 40) * U), height: f2((Hh + 40) * U), style: 'position:absolute;left:0;top:0;overflow:visible' }, box), ox = 20, oy = 20;
        const wAt = (i) => W * (1 - 0.66 * i / n), X0 = (ww) => ox + (W - ww) / 2;
        const layers = st.map((s, i) => {
          const a = wAt(i), b2 = wAt(i + 1), y0 = oy + i * lh, y1 = y0 + lh - 6;
          const poly = svgEl('polygon', { points: [[X0(a), y0], [X0(a) + a, y0], [X0(b2) + b2, y1], [X0(b2), y1]].map((p) => p.map((v) => f2(v * U)).join(',')).join(' '), 'stroke-width': f2(2 * U), style: 'fill:var(--muted);stroke:var(--line)', 'fill-opacity': 0.14 }, sv);
          const lb = h('div', 'kw-lab', box); rich(lb, s.text); Object.assign(lb.style, { position: 'absolute', left: px(ox + W / 2), top: px(y0 + lh / 2 - 3), transform: 'translate(-50%,-50%)', fontSize: px(38) });
          return { poly, lb, at: s.at != null ? +s.at : E.at + 0.2 + i * 0.35 };
        });
        const sw = wAt(n), spout = svgEl('rect', { x: f2((ox + W / 2 - sw / 4) * U), y: f2((oy + n * lh) * U), width: f2(sw / 2 * U), height: f2(spH * U), 'stroke-width': f2(2 * U), style: 'fill:var(--muted);stroke:var(--line)', 'fill-opacity': 0.14 }, sv);
        const r = MG.rng(seedOf(`${E.id}dr`)), pool = Array.from({ length: 14 }, () => svgEl('circle', { r: f2(9 * U), style: 'fill:var(--accent2)', opacity: 0 }, sv)), seeds = Array.from({ length: 400 }, () => r());
        let loop = null;
        if (E.loop != null) { const x1 = ox + W / 2 + sw / 4, y1 = oy + n * lh + spH * 0.7, x2 = ox + W + 30, y2 = oy + 30; const d = `M ${f2(x1 * U)} ${f2(y1 * U)} C ${f2((x1 + 260) * U)} ${f2(y1 * U)} ${f2((x2 + 120) * U)} ${f2((y2 + 200) * U)} ${f2((x2 - 30) * U)} ${f2((y2 - 10) * U)}`;
          const id = `${fid}-fl-${String(E.id).replace(/[^\w-]/g, '')}`, m = svgEl('mask', { id, maskUnits: 'userSpaceOnUse', x: -9999, y: -9999, width: 19999, height: 19999 }, svgEl('defs', {}, sv)); const mk = svgEl('path', { d, fill: 'none', stroke: 'white', 'stroke-width': f2(16 * U), pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }, m);
          const pth = svgEl('path', { d, fill: 'none', 'stroke-width': f2(5 * U), 'stroke-linecap': 'round', 'stroke-dasharray': `${f2(12 * U)} ${f2(10 * U)}`, mask: `url(#${id})`, style: 'stroke:var(--accent2)' }, sv);
          const hd = svgEl('path', { d: `M ${f2((x2 - 10) * U)} ${f2((y2 + 24) * U)} L ${f2((x2 - 30) * U)} ${f2((y2 - 10) * U)} L ${f2((x2 + 8) * U)} ${f2((y2 - 18) * U)}`, fill: 'none', 'stroke-width': f2(5 * U), 'stroke-linecap': 'round', style: 'stroke:var(--accent2)', opacity: 0 }, sv); loop = { mk, pth, hd }; }
        const rate = E.drops || 0, fall = 0.9;
        return { seek(t) {
          layers.forEach((L, i) => { const on = t >= L.at, p = prog(t, L.at, 0.12), fl = on && t < L.at + 0.35; L.poly.setAttribute('opacity', on ? f2(ease.out3(p)) : '0'); L.poly.style.fill = fl ? 'var(--accent)' : 'var(--muted)'; L.poly.setAttribute('fill-opacity', fl ? '0.7' : '0.14'); L.lb.style.opacity = on ? f2(ease.out3(p)) : '0'; L.lb.style.transform = `translate(-50%,-50%) translateY(${px((1 - ease.out3(p)) * -14)})`; });
          spout.setAttribute('opacity', t >= (layers.at(-1)?.at ?? E.at) ? '1' : '0');
          let k = 0; if (rate > 0) { const j1 = Math.floor((t - E.at) / rate); for (let j = Math.max(0, j1 - 8); j <= j1 && k < pool.length; j++) { const sp = E.at + j * rate, lt = t - sp; if (lt < 0 || lt > fall) continue; const sx = ox + W / 2 + (seeds[j % 400] - 0.5) * W * 0.5 * (1 - lt / fall); const sy = oy - 120 + (lt / fall) ** 1.6 * (n * lh + 120); pool[k].setAttribute('cx', f2(sx * U)); pool[k].setAttribute('cy', f2(sy * U)); pool[k].setAttribute('opacity', f2(Math.min(1, lt * 8) * (1 - (lt / fall) ** 4))); k++; } }
          for (; k < pool.length; k++) { pool[k].setAttribute('opacity', '0'); pool[k].setAttribute('cx', '0'); pool[k].setAttribute('cy', '0'); }
          if (loop) { const p = ease.out3(prog(t, E.loop, 0.6)); loop.mk.setAttribute('stroke-dashoffset', f2(1 - p)); loop.pth.setAttribute('stroke-dashoffset', f2(-Math.max(0, t - E.loop) * 40 * U)); loop.hd.setAttribute('opacity', p > 0.95 ? '1' : '0'); }
        }, end: Math.max(E.at + 0.3, ...layers.map((L) => L.at + 0.35), E.loop != null ? E.loop + 0.6 : 0) };
      },
      calendar(E, w) {   // K7 R23: a month grid; `fills` sweep across the days on their words ({ at, cells: [i] | n, tone: red|green })
        const cols = E.cols || 7, rows = E.rows || 5, cs = E.cell || 100, gap = E.gap ?? 12, N = cols * rows;
        const b = h('div', '', w);
        if (E.label) { const lb = h('div', 'kw-lab', b); rich(lb, E.label); Object.assign(lb.style, { textAlign: 'center', marginBottom: px(16) }); }
        const g0 = h('div', 'kw-cal', b); Object.assign(g0.style, { gridTemplateColumns: `repeat(${cols}, ${px(cs)})`, gap: px(gap) });
        for (const d of ['M', 'T', 'W', 'T', 'F', 'S', 'S'].slice(0, cols)) h('div', 'wd', g0, d, true);
        const cells = Array.from({ length: N }, () => { const c = h('div', 'd', g0); Object.assign(c.style, { width: px(cs), height: px(cs * 0.86) }); return c; });
        const fills = (E.fills || []).map((f) => ({ at: +f.at || 0, tone: f.tone || 'red', cells: Array.isArray(f.cells) ? f.cells : Array.from({ length: Math.min(N, +f.cells || N) }, (_, i) => i), step: f.step ?? 0.03 }));
        return { seek(t) {
          cells.forEach((c, i) => { let tone = ''; for (const f of fills) { const k = f.cells.indexOf(i); if (k >= 0 && t >= f.at + k * f.step) tone = f.tone; } c.className = `d${tone ? ` ${tone}` : ''}`; });
        }, end: Math.max(E.at + 0.3, ...fills.map((f) => f.at + f.cells.length * f.step + 0.1)) };
      },
      crowdfill(E, w) {   // K7 R10: a grid of people that fills in a left-to-right sweep while a % counter counts (stages: [{ to, at, dur }])
        const cols = E.cols || 10, rows = E.rows || 6, sz = E.size || 64, N = cols * rows, gap = sz * 0.42;
        const stages = (E.stages || [{ to: 50, at: E.at + 0.3, dur: 0.6 }]).map((s) => ({ to: +s.to, at: +s.at, dur: s.dur ?? 0.5 })), fin = stages.at(-1).to;
        const b = h('div', '', w); b.style.textAlign = 'center';
        const val = h('div', 'kw-count-plain', b, `${fin}%`); val.style.fontSize = px(100);
        if (E.label) { const lb = h('div', 'kw-lab', b); rich(lb, E.label); lb.style.fontSize = px(32); }
        const g0 = h('div', '', b); Object.assign(g0.style, { display: 'grid', gridTemplateColumns: `repeat(${cols}, ${px(sz)})`, gap: px(gap), marginTop: px(22), justifyContent: 'center' });
        const r = MG.rng(seedOf(`${E.id}cf`));
        const ppl = Array.from({ length: N }, (_, i) => { const e = h('div', 'tone-muted', g0); glyph('person', sz * U, e, 2.4); return { e, score: (i % cols) + r() * 1.6 + Math.floor(i / cols) * 0.04 }; });
        const rank = ppl.map((p, i) => [p.score, i]).sort((a, c) => a[0] - c[0]).map((x) => x[1]), rk = new Map(rank.map((i, k) => [i, k]));
        const glow = E.tone === 'green' ? 'var(--accent2)' : 'var(--accent)';
        const pct = (t) => { let v = 0, prev = 0; for (const s of stages) { if (t >= s.at) v = mix(prev, s.to, ease.out3(prog(t, s.at, s.dur))); prev = s.to; } return v; };
        return { seek(t) {
          const v = pct(t), k = Math.round(v / 100 * N);
          val.textContent = `${Math.round(v)}%`;
          ppl.forEach((p, i) => { const on = rk.get(i) < k, ap = ease.out3(prog(t, E.at + (i % cols) * 0.02, 0.2)); p.e.className = on ? 'tone-accent' : 'tone-muted'; p.e.style.opacity = f2(ap * (on ? 1 : 0.42)); p.e.style.filter = on ? `drop-shadow(0 0 ${px(8)} ${glow})` : 'none'; });
        }, end: Math.max(E.at + 0.4, ...stages.map((s) => s.at + s.dur)) };
      },
      stamp(E, w) {   // a word slammed on (K7 R31/R33): big + transparent -> its size in 0.12 s, ease-out, no bounce
        const s = h('div', 'kw-stamp big', w); Object.assign(s.style, { position: 'relative', left: '0', top: '0', fontSize: px(E.size || 120) }); rich(s, E.text || 'Zero');
        return { seek(t) { const p = prog(t, E.at, 0.12); s.style.opacity = f2(clamp(p * 3)); s.style.transform = `rotate(${f2(E.rot ?? -12)}deg) scale(${f2(mix(1.9, 1, ease.out5(p)))})`; }, end: E.at + 0.15, enter: 'none', z: 7 };
      },
      // ---------- K10 Remora email kit ----------
      fnode(E, w) {   // a Klaviyo-style flow step: trigger / delay / email / sms / split, lit on arrival
        const b = h('div', 'kw-fnode', w); if (E.w) b.style.width = px(E.w);
        const tp = E.type || 'email', G = { trigger: 'bolt', delay: 'clock', email: 'mail', sms: 'sms', split: 'split', end: 'check' }[tp] || 'mail';
        const ic = h('div', `ic ${tp}`, b); Object.assign(ic.style, { width: px(70), height: px(70) }); glyph(G, 40 * U, ic, 2.2);
        const col = h('div', '', b); h('div', 'ty', col, E.typeLabel || { trigger: 'Trigger', delay: 'Wait', email: 'Email', sms: 'SMS', split: 'Split', end: 'End' }[tp] || tp, true);
        rich(h('div', 'tx', col), E.text || '');
        if (E.tag) h('div', 'kw-ftag', b, E.tag, true);
        const lit = E.lit ?? E.at + 0.05;
        return { seek(t) { b.classList.toggle('lit', t >= lit && t < lit + (E.litFor ?? 0.8)); }, end: E.at + 0.3 };
      },
      email(E, w) { return emailEl(E, w); },
      inbox(E, w) {   // a standalone inbox card (glass frame) - the same list a phone screen shows
        const W = E.w || 520, H = E.h || 640, b = h('div', 'kw-glasscard', w); Object.assign(b.style, { width: px(W), height: px(H), overflow: 'hidden' });
        return inboxEl(E, b, W, H);
      },
      popup(E, w) {   // K10: a sign-up pop-up; the discount counts up, the timer ticks down every second
        const b = h('div', 'kw-popup', w); b.style.width = px(E.w || 600);
        h('div', 'cl', b, '×', true);
        const text = String(E.text ?? `${E.value ?? 10}%`), ns = MG.m24 ? MG.m24.nums(text) : [], n = ns.at(-1);
        const hd = h('div', 'hd', b); const parts = String(E.head || `Get {v} Off`).split('{v}');
        hd.appendChild(document.createTextNode(parts[0])); const num = h('span', 'good-text', hd); num.style.color = 'var(--accent)'; num.textContent = text; if (parts[1] != null) hd.appendChild(document.createTextNode(parts[1])); hd.dataset.text = '1';
        h('div', 'sub', b, E.sub || 'Your first order', true);
        h('div', 'fld', b, 'Email address', true);
        const bt = h('div', 'btn', b); rich(bt, E.cta || 'Unlock Code');
        const tm = E.timer ? h('div', 'tm', b, '', true) : null;
        const t0 = E.countAt ?? E.at + 0.3;
        return { seek(t) {
          const p = ease.out3(prog(t, t0, 0.6)); num.textContent = p >= 1 || !n ? text : text.slice(0, n.i) + MG.m24.fmt(n.value * p, n) + text.slice(n.i + n.len);
          if (tm) { const left = Math.max(0, E.timer - Math.floor(Math.max(0, t - E.at))); tm.textContent = `Ends in ${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`; }
        }, end: t0 + 0.65 };
      },
      site(E, w) {   // a plain site behind a pop-up (nav, hero, product cards): placeholder blocks only
        const W = E.w || 860, H = E.h || 860, b = h('div', 'kw-site', w); Object.assign(b.style, { width: px(W), height: px(H), opacity: '0.6' });
        for (const [x, y, ww, hh] of [[4, 3, 92, 6], [4, 13, 92, 36], [4, 54, 28, 30], [36, 54, 28, 30], [68, 54, 28, 30], [4, 88, 60, 4]]) { const k = h('b', '', b); Object.assign(k.style, { left: `${x}%`, top: `${y}%`, width: `${ww}%`, height: `${hh}%` }); }
        return {};
      },
      coupon(E, w) {   // K10: a coupon with a dashed tear and a code; `stamp` slams on (USED / EXPIRED)
        const W = E.w || 640, b = h('div', 'kw-coupon', w); Object.assign(b.style, { width: px(W), height: px(E.h || 200) });
        const stub = h('div', 'stub', b); stub.style.width = px(W * 0.3);
        if (E.value) rich(h('span', '', stub), E.value); else glyph('tag', 64 * U, stub, 2.2);
        h('div', 'tear', b);
        const cd = h('div', 'code', b); h('div', 'k', cd, 'Code', true); rich(h('div', 'c', cd), E.code || 'WELCOME');
        let s = null; if (E.stamp) { s = h('div', 'kw-stamp', b); s.style.fontSize = px(E.stamp.size || 64); rich(s, E.stamp.text || 'Used'); }
        return { seek(t) { if (s) { const p = prog(t, E.stamp.at, 0.12); s.style.display = t < E.stamp.at ? 'none' : 'block'; s.style.opacity = f2(clamp(p * 3)); s.style.transform = `translate(-50%,-50%) rotate(${f2(E.stamp.rot ?? -14)}deg) scale(${f2(mix(1.9, 1, ease.out5(p)))})`; } }, end: s ? E.stamp.at + 0.15 : E.at + 0.3 };
      },
      abtest(E, w) {   // K10: A/B split cards; each % bar fills on its word; the winner lights up with a Winner pill, the loser dims
        const b = h('div', 'kw-ab', w); if (E.w) b.style.width = px(E.w);
        const A = E.a || { value: 20 }, B = E.b || { value: 30 }, win = E.win ?? (+B.value > +A.value ? 1 : 0);
        const cols = [A, B].map((X, i) => {
          const c = h('div', 'col', b), wp = h('div', 'kw-win', c); rich(wp, E.winText || 'Winner'); wp.style.opacity = '0';
          const pl = h('div', `kw-pill${i ? ' green' : ''}`, c); rich(pl, i ? 'B' : 'A'); pl.style.fontSize = px(40);
          const em = emailEl({ id: `${E.id}-${i}`, w: 340, at: E.at, cta: X.cta || (i ? 'Get Mine' : 'Shop Now'), headline: X.headline }, c);
          const text = String(X.text ?? `${X.value}%`), ns = MG.m24 ? MG.m24.nums(text) : [], nn = ns.at(-1);
          const val = h('div', 'kw-val', c, text); val.style.fontSize = px(56);
          const tr = h('div', 'kw-track', c); Object.assign(tr.style, { width: px(340), height: px(28) }); const fl = h('div', 'kw-fill', tr); fl.style.width = `${f2(Math.min(100, +X.value || 0))}%`;
          return { c, wp, em, val, fl, text, nn, at: X.at != null ? +X.at : E.at + 0.3 + i * 0.6, mail: c.querySelector('.kw-mail') };
        });
        return { seek(t) {
          const won = E.winAt != null && t >= E.winAt;
          cols.forEach((k, i) => {
            const p = ease.out3(prog(t, k.at, 0.65)); k.fl.style.transform = `scaleX(${f2(p)})`;
            k.val.textContent = p >= 1 || !k.nn ? k.text : k.text.slice(0, k.nn.i) + MG.m24.fmt(k.nn.value * p, k.nn) + k.text.slice(k.nn.i + k.nn.len);
            k.val.style.opacity = t >= k.at ? '1' : '0.25';
            k.em.seek?.(t);
            const wp = won && i === win ? prog(t, E.winAt, 0.12) : 0; k.wp.style.opacity = f2(clamp(wp * 2)); k.wp.style.transform = `translateY(${px((1 - ease.out3(wp)) * 16)})`;
            k.mail?.classList.toggle('glow', won && i === win); k.val.classList.toggle('good-text', won && i === win);
            k.c.style.opacity = won && i !== win ? f2(1 - 0.55 * ease.out3(prog(t, E.winAt, 0.25))) : '1';
          });
        }, end: Math.max(...cols.map((k) => k.at + 0.65), E.winAt != null ? E.winAt + 0.3 : 0) };
      },
    };
    // K10 email card: header / hero / body / CTA / footer; `build` = sections land in order (`times`), `tags` attach with dashed
    // leaders, `highlight` sweeps an outline over a section, `cross` strikes the card out; `mini` = a small thumbnail (no text)
    function emailEl(E, parent) {
      const W = E.w || 520, mini = !!E.mini, b = h('div', `kw-mail${E.glow ? ' glow' : ''}`, parent); b.style.width = px(W);
      const sec = {};
      const s1 = h('div', 'sec', b); h('div', 'logo', s1); if (!mini) h('div', 'meta', s1, E.subject || 'Subject: you left something behind', true); sec.header = s1;
      const s2 = h('div', 'hero', b); s2.style.height = px(W * (mini ? 0.62 : 0.5)); sec.hero = s2;
      if (E.headline && !mini) { const t = h('div', '', s2); rich(t, E.headline); t.style.fontSize = px(Math.max(34, W * 0.075)); t.style.padding = `0 ${px(16)}`; }
      else { const gl = h('div', 'tone-white', s2); gl.style.opacity = '0.7'; glyph(mini ? 'mail' : 'gift', (mini ? 0.3 : 0.16) * W * U, gl); }
      const s3 = h('div', 'sec', b); for (const pc of mini ? [92, 70] : [96, 88, 92, 64]) { const l = h('div', 'ln', s3); l.style.width = `${pc}%`; } sec.body = s3;
      const s4 = h('div', 'sec', b); const bt = h('div', 'btn', s4); sec.cta = s4;
      if (mini) Object.assign(bt.style, { width: '50%', height: px(W * 0.09) }); else { Object.assign(bt.style, { width: 'fit-content', fontSize: px(30), padding: `${px(10)} ${px(26)}` }); rich(bt, E.cta || 'Shop Now'); }
      const s5 = h('div', 'sec', b); s5.style.paddingTop = '0'; for (const pc of [44, 30]) { const l = h('div', 'ln', s5); Object.assign(l.style, { width: `${pc}%`, margin: `${px(6)} auto`, height: px(6) }); }
      const order = [s1, s2, s3, s4, s5], times = Array.isArray(E.times) ? E.times : null;
      const tAt = (i) => (times ? +(times[Math.min(i, times.length - 1)] ?? 0) + (i >= times.length ? 0.1 * (i - times.length + 1) : 0) : E.at + i * 0.12);
      let hl = null; if (E.highlight && sec[E.highlight.section]) hl = h('i', 'hl', sec[E.highlight.section]);
      let cross = null; if (E.cross != null) { cross = svgEl('svg', { class: 'x', width: '100%', height: '100%', viewBox: '0 0 100 100', preserveAspectRatio: 'none' }, b); cross.innerHTML = '<path d="M8 8L92 92M92 8L8 92" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" style="stroke:var(--accent);fill:none" stroke-width="3" vector-effect="non-scaling-stroke"/>'; cross.firstChild.setAttribute('stroke-width', f2(8 * U)); }
      const tags = (E.tags || []).map((tg) => {
        const p = h('div', 'kw-pill kw-etag', parent); rich(p, tg.text); p.style.fontSize = px(30); if (tg.side === 'right') p.style.left = `calc(100% + ${px(48)})`; else p.style.right = `calc(100% + ${px(48)})`;
        const ld = svgEl('svg', { class: 'kw-etag', width: f2(48 * U), height: f2(4 * U), style: `overflow:visible;${tg.side === 'right' ? 'left:100%' : `right:100%`}` }, parent);
        const ln = svgEl('line', { x1: 0, y1: f2(2 * U), x2: f2(48 * U), y2: f2(2 * U), 'stroke-width': f2(3 * U), 'stroke-dasharray': `${f2(6 * U)} ${f2(6 * U)}`, style: 'stroke:var(--line)' }, ld);
        return { tg, p, ld, ln, at: tg.at != null ? +tg.at : E.at + 0.5 };
      });
      let placed = false;
      return { seek(t) {
        if (!placed) { placed = true; for (const k of tags) { const s = sec[k.tg.section] || s3, y = (s.offsetTop + s.offsetHeight / 2) / U; k.p.style.top = px(y); k.p.style.transform = 'translateY(-50%)'; k.ld.style.top = px(y - 2); } }
        if (E.build) order.forEach((s, i) => { const p = ease.out3(prog(t, tAt(i), 0.12)); s.style.opacity = f2(p); s.style.transform = `translateY(${px((1 - p) * 18)})`; });
        if (hl) { const p = ease.out3(prog(t, E.highlight.at, 0.3)); hl.style.opacity = t >= E.highlight.at ? '1' : '0'; hl.style.transform = `scaleX(${f2(p)})`; }
        if (cross) cross.firstChild.setAttribute('stroke-dashoffset', f2(1 - ease.out3(prog(t, E.cross, 0.35))));
        for (const k of tags) { const p = prog(t, k.at, 0.12); k.p.style.opacity = f2(clamp(p * 2.5)); k.p.style.display = t < k.at ? 'none' : 'block'; k.ln.style.opacity = t < k.at ? '0' : '1'; }
      }, end: Math.max(E.at + 0.3, E.build ? tAt(4) + 0.15 : 0, ...tags.map((k) => k.at + 0.15), hl ? E.highlight.at + 0.3 : 0) };
    }
    // K10 inbox list (a phone screen or a card): rows drop in on their words, the list scrolls, a tap ripples, the email opens
    function inboxEl(E, b, W, H) {
      h('div', 'kw-ihead', b, E.headText || 'Inbox', true);
      const list = h('div', '', b), rows = (E.rows || []).map((r, i) => {
        const row = h('div', 'kw-irow', list), av = h('div', 'av', row); Object.assign(av.style, { width: px(W * 0.11), height: px(W * 0.11) });
        const col = h('div', '', row); col.style.minWidth = '0'; col.style.flex = '1';
        h('div', 'fr', col, r.from || 'Brand', true); h('div', 'sb', col, r.subject || '', true); if (r.unread !== false) h('div', 'un', row);
        return { row, at: r.at != null ? +r.at : E.at + 0.2 + i * 0.25 };
      });
      const tap = E.tap != null && rows[E.tap] ? h('div', 'kw-tap', b) : null;
      let view = null; if (E.openAt != null) { view = h('div', '', b); Object.assign(view.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', zIndex: '3', backgroundColor: 'var(--paper)', padding: `${px(40)} ${px(14)} 0`, boxSizing: 'border-box' }); emailEl({ id: 'open', w: W - 28, subject: E.subject || rows[E.tap ?? 0]?.subject, cta: E.cta || 'Shop Now', headline: E.headline }, view); }
      return { seek(t) {
        rows.forEach((r) => { const p = ease.out3(prog(t, r.at, 0.12)); r.row.style.opacity = f2(p); r.row.style.transform = `translateY(${px((1 - p) * -26)})`; });
        list.style.transform = E.scrollAt != null ? `translateY(${px(-(E.scrollBy ?? 120) * ease.out3(prog(t, E.scrollAt, 0.5)))})` : 'none';
        if (tap) { const r = rows[E.tap].row, lt = t - E.tapAt, on = lt >= 0 && lt < 0.45; tap.style.display = on ? 'block' : 'none'; if (!on) Object.assign(tap.style, { left: '', top: '', width: '', height: '', opacity: '' }); else { const cy = (r.offsetTop + r.offsetHeight / 2) / U - (E.scrollAt != null ? (E.scrollBy ?? 120) * ease.out3(prog(t, E.scrollAt, 0.5)) : 0) + list.offsetTop / U; const s = mix(30, 120, ease.out3(prog(lt, 0, 0.45))); Object.assign(tap.style, { left: px(W / 2), top: px(cy), width: px(s), height: px(s), opacity: f2(1 - prog(lt, 0.15, 0.3)) }); } }
        if (view) { const p = ease.out5(prog(t, E.openAt, 0.32)); view.style.display = t < E.openAt ? 'none' : 'block'; view.style.transform = `translateY(${f2((1 - p) * 100)}%)`; }
      }, end: Math.max(E.at + 0.3, ...rows.map((r) => r.at + 0.15), E.openAt != null ? E.openAt + 0.35 : 0) };
    }
    function chipEl(E, parent, n) {
      const b = h('div', 'kw-chip', parent);
      h('div', 'n', b, String(n).padStart(2, '0'), true);   // index badge: decoration, not a spoken number
      const l = h('div', 'l', b); rich(l, E.text);
      return b;
    }
    function cardEl(E, parent) {
      const cw = E.w || 300, chh = E.h || 530;
      const b = h('div', 'kw-card', parent); Object.assign(b.style, { width: px(cw), height: px(chh) });
      if (E.tag) h('div', 'kw-tag', b, plain(E.tag));
      let top = 0;
      if (E.title) { const tt = h('div', 'ttl', b); rich(tt, E.title); top = 1; }
      const m = h('div', 'media', b);
      m.style.top = top ? px(150) : '0';
      if (!top) m.style.borderRadius = px(13);
      const vid = media(m, E.video, 'video') || null;
      if (!vid && !media(m, E.image, 'img')) { const gl = h('div', 'tone-white', m); gl.style.opacity = '0.75'; glyph('play', 54 * U, gl); }
      return { seek(t) { if (vid) { const want = Math.max(0, t - E.at); if (Math.abs(vid.currentTime - want) > 0.02) vid.currentTime = want; } }, end: E.at + 0.5 };
    }

    // lines after the boxes they join (but drawn under them: the SVG is first in the camera layer)
    for (const E of specs.filter((e) => e.kind !== 'line')) {
      const w = h('div', 'kw-el', cam);
      const k = (BUILD[E.kind] || BUILD.box)(E, w);
      const o = { E, w, k, texts: [] };
      // K9 extras on any element: `shine` (s) = a light sweep across it; `strike` (s) = a line drawn through it; entrance "streak" =
      // its own horizontal blur filter; `move` / `attach` / `float` = it travels (a counter riding a moving object)
      if (E.shine != null) o.shine = h('i', '', h('div', 'kw-shine', w));
      if (E.strike != null) o.strike = h('i', 'kw-strike', w);
      if ((E.enter || S.enter) === 'streak') { o.hfid = `${fid}-h${els.length}`; o.hf = svgEl('feGaussianBlur', { stdDeviation: '0 0' }, svgEl('filter', { id: o.hfid, x: '-50%', y: '-20%', width: '200%', height: '140%' }, fsvg.querySelector('defs') || svgEl('defs', {}, fsvg))); }
      o.dyn = !!(E.move || E.attach || E.float);
      els.push(o);
      byId[E.id] = o;
    }
    // measure (canvas units), place
    for (const o of els) {
      o.wd = o.w.offsetWidth / U; o.ht = o.w.offsetHeight / U;
      o.x = +o.E.x || 0; o.y = +o.E.y || 0;
      Object.assign(o.w.style, { left: px(o.x), top: px(o.y) });
      if (o.E.z != null || o.k.z) o.w.style.zIndex = String(o.E.z ?? o.k.z);
      o.texts = [...o.w.querySelectorAll('[data-text]')].map((e) => [e, e.dataset.text]);
    }
    for (const o of els) if (o.E.over && byId[o.E.over]) { const T = byId[o.E.over]; o.x = T.x; o.y = T.y; Object.assign(o.w.style, { left: px(o.x), top: px(o.y) }); }   // K9 halo / lens centred on an element
    const PE = { out: ease.out5, lin: ease.lin, in: (p) => p * p * p };
    const posOf = (o, t, depth = 0) => {
      let x = o.x, y = o.y; const A = o.E.attach;
      if (A && byId[A.to] && byId[A.to] !== o && depth < 4) { const p = posOf(byId[A.to], t, depth + 1); x = p.x + (A.dx || 0); y = p.y + (A.dy || 0); }
      for (const m of [].concat(o.E.move || [])) { const e = (PE[m.ease] || measured(m.ease) || ease.out3)(prog(t, +m.at || 0, m.dur ?? 0.6)); x = mix(x, m.x ?? x, e); y = mix(y, m.y ?? y, e); }
      if (o.E.float) { const F = typeof o.E.float === 'object' ? o.E.float : { amp: +o.E.float }; const lt = Math.max(0, t - o.E.at), per = F.period || 3.2; x += (F.ampX ?? 0) * Math.sin(lt * 2 * Math.PI / per); y += (F.amp ?? 8) * Math.sin(lt * 2 * Math.PI / per + 1); }
      return { x, y };
    };
    // the scanner was built before it could know its target's size: rebuild it now that sizes exist
    for (const o of els.filter((x) => x.E.kind === 'scanner' && x.E.target)) {
      const T = byId[o.E.target]; if (!T) continue;
      o.w.innerHTML = ''; const E2 = { ...o.E }; byId[o.E.target] = { ...T, w: T.wd, h: T.ht }; o.k = BUILD.scanner(E2, o.w); byId[o.E.target] = T;
      o.x = E2.x; o.y = E2.y; o.w.style.left = px(o.x); o.w.style.top = px(o.y); o.wd = o.w.offsetWidth / U; o.ht = o.w.offsetHeight / U;
    }
    const geo = (id) => { const o = byId[id]; return o ? { x: o.x, y: o.y, w: o.wd, h: o.ht, circle: !!o.k.circle } : null; };
    const endpoint = (ref, toward) => {
      if (Array.isArray(ref)) return { x: +ref[0], y: +ref[1] };
      const [id, side] = String(ref).split('.'), G = geo(id); if (!G) return { x: 0, y: 0 };
      if (side) { const s = { top: [0, -0.5], bottom: [0, 0.5], left: [-0.5, 0], right: [0.5, 0], center: [0, 0] }[side] || [0, 0]; return { x: G.x + s[0] * G.w, y: G.y + s[1] * G.h }; }
      if (!toward) return { x: G.x, y: G.y };
      const dx = toward.x - G.x, dy = toward.y - G.y, L = Math.hypot(dx, dy) || 1;
      if (G.circle) return { x: G.x + (dx / L) * G.w / 2, y: G.y + (dy / L) * G.h / 2 };
      const k = Math.min(Math.abs(dx) > 1e-6 ? G.w / 2 / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? G.h / 2 / Math.abs(dy) : Infinity);
      return { x: G.x + dx * k, y: G.y + dy * k };
    };
    const centreOf = (ref) => (Array.isArray(ref) ? { x: +ref[0], y: +ref[1] } : (() => { const [id, side] = String(ref).split('.'); return side ? endpoint(ref) : geo(id) || { x: 0, y: 0 }; })());
    const lines = specs.filter((e) => e.kind === 'line').map((E, i) => {
      const ca = centreOf(E.from), cb = centreOf(E.to), a = endpoint(E.from, cb), b = endpoint(E.to, ca);
      let d, mid;
      const route = E.route || (E.curve ? 'curve' : 'straight');
      if (route === 'curve') { const k = E.curve || 0.25, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, nx = -(b.y - a.y) * k, ny = (b.x - a.x) * k; d = `M ${f2(a.x * U)} ${f2(a.y * U)} Q ${f2((mx + nx) * U)} ${f2((my + ny) * U)} ${f2(b.x * U)} ${f2(b.y * U)}`; mid = { x: (a.x + 2 * (mx + nx) + b.x) / 4, y: (a.y + 2 * (my + ny) + b.y) / 4 }; }
      else if (route === 'elbow') { const mx = (a.x + b.x) / 2; d = `M ${f2(a.x * U)} ${f2(a.y * U)} H ${f2(mx * U)} V ${f2(b.y * U)} H ${f2(b.x * U)}`; mid = { x: mx, y: (a.y + b.y) / 2 }; }
      else if (route === 'hv') { d = `M ${f2(a.x * U)} ${f2(a.y * U)} H ${f2(b.x * U)} V ${f2(b.y * U)}`; mid = { x: b.x, y: a.y }; }
      else { d = `M ${f2(a.x * U)} ${f2(a.y * U)} L ${f2(b.x * U)} ${f2(b.y * U)}`; mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
      const mid0 = `${fid}-m${i}`, mk = svgEl('mask', { id: mid0, maskUnits: 'userSpaceOnUse', x: -20000, y: -20000, width: 40000, height: 40000 }, defs);
      const mp = svgEl('path', { d, fill: 'none', stroke: 'white', 'stroke-width': f2(14 * U), pathLength: 1, 'stroke-dasharray': '1 1', 'stroke-dashoffset': 1 }, mk);
      const dotted = E.style !== 'solid' && (E.style === 'dotted' || E.dotted !== false);
      const tone = E.tone === 'red' ? 'accent' : E.tone === 'green' ? 'accent2' : 'line';
      // K9: `march` (canvas px/s) = the dashes flow along the line (K7 R05 marching dashes, always dotted); `glow` = a neon halo
      const path = svgEl('path', { d, fill: 'none', 'stroke-width': f2((E.width || (E.march ? 4 : 2.5)) * U), 'stroke-linecap': 'round', mask: `url(#${mid0})`, style: `stroke:var(--${tone})${E.glow ? `;filter:drop-shadow(0 0 ${f2(8 * U)}px var(--accent2))` : ''}`, ...(dotted || E.march ? { 'stroke-dasharray': E.march ? `${f2(3 * U)} ${f2(13 * U)}` : `${f2(7 * U)} ${f2(8 * U)}` } : {}) }, lineSvg);
      const ends = [];
      for (const which of E.dots === 'both' ? ['a', 'b'] : E.dots ? [E.dots === 'start' ? 'a' : 'b'] : []) { const p = which === 'a' ? a : b; ends.push({ which, c: svgEl('circle', { cx: f2(p.x * U), cy: f2(p.y * U), r: f2(9 * U), 'stroke-width': f2(2.5 * U), style: 'fill:var(--accent);stroke:var(--ink)' }, lineSvg) }); }
      let lab = null;
      if (E.label) { const w = h('div', 'kw-el', cam); const k = BUILD.box({ text: E.label, at: (E.at || 0) + (E.dur ?? 0.45) * 0.5, type: E.labelType ?? true, size: E.labelSize }, w); lab = { w, k }; Object.assign(w.style, { left: px(mid.x), top: px(mid.y) }); lab.texts = [...w.querySelectorAll('[data-text]')].map((e) => [e, e.dataset.text]); }
      return { E, path, mp, ends, lab, dur: E.dur ?? 0.45 };
    });

    // ---------- title(s) ----------
    const TD = D.title || {};
    const tdefs = (Array.isArray(S.titles) ? S.titles : S.title != null ? [S.title] : g.title != null && !P.scene ? [g.title] : []).map((x) => (typeof x === 'string' ? { lines: x.split(/\s*\|\s*|\n/) } : { ...x }));
    tdefs.forEach((T, i) => { T.at = +T.at || 0; if (T.out == null && tdefs[i + 1]) T.out = +tdefs[i + 1].at || 0; });
    const titles = tdefs.map((T) => {
      const size = T.size || TD.size || 56, lh = TD.lineHeight || 1.04, top = T.top ?? TD.top ?? 132;
      const mark = T.mark || (T.markLine != null ? 'bar' : TD.mark || 'bar'), mline = (T.markLine ?? TD.markLine ?? 2) - 1;
      const box = h('div', 'kw-title', root); Object.assign(box.style, { top: px(top), width: `${W}px`, fontSize: px(size), lineHeight: String(lh) });
      const words = [], lineEls = [];
      (T.lines || []).forEach((ln, li) => {
        const l = h('div', 'kw-tl', box), inner = h('span', 'kw-tli', l);
        const isMark = li === mline && (T.lines.length > 1 || T.markLine != null || mark !== 'none');
        let bar = null;
        if (isMark && !light && mark === 'bar') bar = h('i', 'kw-bar', inner);
        if (isMark && mark === 'underline') bar = h('i', 'kw-ul', inner);
        const ws = rich(inner, ln);
        if (light && isMark && mark !== 'none') { const ser = ws.filter((s) => s.classList.contains('kw-serif')); (ser.length ? ser : ws).forEach((s) => s.classList.add('kw-red')); }
        ws.forEach((s) => words.push({ s, li }));
        lineEls.push({ l, inner, bar, ws });
      });
      // fit: a line wider than 980 units shrinks the whole title
      const maxW = Math.max(...lineEls.map((x) => x.inner.offsetWidth)) / U; if (maxW > 980) box.style.fontSize = px(size * 980 / maxW);
      const BP = TD.bar || { padY: 13, padX: 22 };
      for (const L of lineEls) if (L.bar) {
        const iw = L.inner.offsetWidth / U, ih = L.inner.offsetHeight / U;
        if (L.bar.classList.contains('kw-bar')) Object.assign(L.bar.style, { left: px(-BP.padX), top: px(ih * 0.5 - (size * 0.36 + BP.padY)), width: px(iw + 2 * BP.padX), height: px(size * 0.72 + 2 * BP.padY) });
        else Object.assign(L.bar.style, { left: px(-6), top: px(ih * 0.98), width: px(iw + 12) });
      }
      const n = words.length, step = (T.enterDur ?? TD.enterDur ?? 0.5) / Math.max(1, n);
      const wt = wordTimes(n, T.at, step, T.words);
      // each word's span in its line (for the bar wipe and the cursor)
      const geom = words.map((w) => ({ l: w.s.offsetLeft / U, r: (w.s.offsetLeft + w.s.offsetWidth) / U, y: w.s.offsetTop / U, hh: w.s.offsetHeight / U, li: w.li }));
      const cursor = TD.cursor !== false ? h('i', 'kw-cursor', box) : null;
      return { T, box, words, lineEls, wt, geom, size, end: (wt.at(-1) ?? T.at) + 0.18, cursor };
    });
    const hideAt = Math.min(Infinity, ...els.map((o) => (o.k.hidesTitle != null ? o.k.hidesTitle : Infinity)));

    // ---------- seek ----------
    const inFrame = (r, R0) => r.left >= R0.left - 1 && r.top >= R0.top - 1 && r.right <= R0.right + 1 && r.bottom <= R0.bottom + 1;
    // K9 entrances measured in K7 (24 fps): snap = fade + slight scale in 0.1 s (2-3 f, no overshoot); depth = small + blurred ->
    // sharp in 0.37 s (9 f); streak = horizontal motion blur -> sharp in 0.17 s (4 f); tilt = rotated in 3D, settles flat in 0.75 s
    const ENTER = { pop: 0.3, fade: 0.25, rise: 0.6, none: 0, snap: 0.1, depth: 0.37, streak: 0.17, tilt: 0.75 };
    const enterOf = (o) => o.E.enter || (o.k.enter === 'none' ? 'none' : S.enter) || o.k.enter || 'pop';
    // M46: an element's `ease` (a measured name) replaces its entrance curve; `enterDur` (s) its length, else the ease's frames
    const enterDur = (o) => { const n = enterOf(o); if (n === 'none') return 0; return o.E.enterDur != null ? +o.E.enterDur : measured(o.E.ease) ? FR[o.E.ease] / 30 : ENTER[n] ?? 0.3; };
    const holdT = Math.min(g.dur - 0.05, Math.max(0.5,
      ...els.map((o) => Math.max(o.E.at + enterDur(o), o.k.end ?? 0, o.E.reveal != null ? +o.E.reveal + 0.35 : 0)).filter((x) => x < g.dur),
      ...lines.map((l) => l.E.at + l.dur + 0.3), ...titles.map((x) => x.end), ...kfs.map((k) => k.at + durOf(k) + 0.05)));
    return {
      holdT,
      ready: Promise.all([document.fonts.ready, ...imgs]),
      seek(t) {
        const q = pose(t), q0 = pose(t - 0.04);
        const tx = focus[0] * U - q.x * q.z * U, ty = focus[1] * U - q.y * q.z * U;
        cam.style.transform = `translate(${f2(tx)}px, ${f2(ty)}px) scale(${f2(q.z)})`;
        if (maskTop != null && hideAt < Infinity) setMask(ease.inout(prog(t, hideAt, 0.3)));
        // motion blur + light streak while the camera moves fast
        const vx = (q.x - q0.x) * q.z, vy = (q.y - q0.y) * q.z, vz = Math.abs(Math.log(q.z / q0.z));
        const bx = Math.min(22, Math.abs(vx) * 0.16) * U, by = Math.min(22, Math.abs(vy) * 0.16) * U, bz = Math.min(8, vz * 160) * U;
        const sx = Math.max(bx, bz), sy = Math.max(by, bz);
        blurF.setAttribute('stdDeviation', `${f2(sx)} ${f2(sy)}`);
        cam.style.filter = sx > 0.4 || sy > 0.4 ? `url(#${fid})` : 'none';
        const so = clamp((Math.abs(vx) - 12) / 60);
        streak.style.opacity = f2(so);
        Object.assign(streak.style, { top: px(focus[1] - 1.5), width: `${W}px`, transform: `scaleX(${f2(mix(0.4, 1, so))})` });
        // ground: the dot grid moves with the camera
        const gp = pitch * q.z * U;
        ground.style.backgroundImage = light
          ? `linear-gradient(var(--dots) ${f2(1.5 * U)}px, transparent ${f2(1.5 * U)}px), linear-gradient(90deg, var(--dots) ${f2(1.5 * U)}px, transparent ${f2(1.5 * U)}px)`
          : `radial-gradient(circle, var(--dots) 0 ${f2(1.4 * U)}px, transparent ${f2(2 * U)}px)`;
        const gs = light ? gp * 3 : gp, gx = tx * parallax, gy = ty * parallax;   // K9 grid parallax: the ground moves at `parallax` of the canvas
        ground.style.backgroundSize = `${f2(gs)}px ${f2(gs)}px`;
        ground.style.backgroundPosition = `${f2(((gx % gs) + gs) % gs)}px ${f2(((gy % gs) + gs) % gs)}px`;
        if (TI) { const p = ease.out5(prog(t, TI.at, TI.dur)); view.style.transformOrigin = `${px(focus[0])} ${px(focus[1])}`; view.style.transform = p >= 1 ? 'none' : `perspective(${px(1700)}) rotateX(${f2((1 - p) * TI.rx)}deg) rotateZ(${f2((1 - p) * TI.rz)}deg) scale(${f2(mix(0.82, 1, p))})`; }
        // elements
        for (const o of els) {
          const E = o.E, enter = enterOf(o), d = enterDur(o), cv = measured(E.ease);
          const gone = E.out != null && t >= +E.out + 0.2, before = t < E.at;
          if (o.k.own) { o.k.seek(t, q); if (gone) o.w.style.display = 'none'; continue; }
          o.w.style.display = before || gone ? 'none' : 'block';
          if (o.dyn) { const P0 = posOf(o, t); o.w.style.left = px(P0.x); o.w.style.top = px(P0.y); }
          const p = d ? prog(t, E.at, d) : 1, po = E.out != null ? prog(t, +E.out, 0.2) : 0;
          let op = 1, sc = 1, dy = 0, dx = 0, bl = 0, hb = 0, rot = '';
          if (enter === 'pop') { op = clamp(p * 2.5); sc = mix(0.86, 1, (cv || ease.back)(p)); }
          else if (enter === 'fade') op = (cv || ease.out3)(p);
          else if (enter === 'rise') { const r = (cv || ease.out5)(p); op = mix(0.35, 1, cv ? clamp(r) : ease.out3(p)) * clamp(p * 4); sc = mix(0.62, 1, r); dy = (1 - r) * 60; }
          else if (enter === 'snap') { const r = (cv || ease.out3)(p); op = clamp(p * 2.5); sc = mix(0.94, 1, r); bl = (1 - r) * 4; }
          else if (enter === 'depth') { const r = (cv || ease.out5)(p); op = clamp(p * 2); sc = mix(0.3, 1, r); bl = (1 - r) * 20; }
          else if (enter === 'streak') { const r = (cv || ease.out5)(p); op = clamp(p * 3); dx = (1 - r) * 260 * (E.from === 'right' ? 1 : -1); hb = (1 - r) * 34; }
          else if (enter === 'tilt') { const r = (cv || ease.out5)(p); op = clamp(p * 3); sc = mix(0.8, 1, r); if (r < 1) rot = ` perspective(${px(1600)}) rotateX(${f2((1 - r) * 55)}deg) rotateZ(${f2((1 - r) * -8)}deg)`; }
          op *= 1 - po;
          if (typeof E.dim === 'number') op *= 1 - 0.55 * ease.out3(prog(t, E.dim, 0.25)); else if (E.dim === true) op *= 0.55;
          o.w.style.opacity = f2(op);
          o.w.style.transform = `translate(-50%,-50%) translate(${px(dx)}, ${px(dy)})${rot} scale(${f2(sc * (E.scale || 1))})`;
          const rv = E.blur ? (E.reveal != null ? prog(t, +E.reveal, 0.35) : 0) : 1, fl = [];
          if (rv < 1) fl.push(`blur(${f2((1 - ease.out3(rv)) * (E.blurPx || 14) * U)}px)`);
          if (bl > 0.3) fl.push(`blur(${f2(bl * U)}px)`);
          if (o.hf) { o.hf.setAttribute('stdDeviation', `${f2(hb * U)} 0`); if (hb > 0.5) fl.push(`url(#${o.hfid})`); }
          o.w.style.filter = fl.length ? fl.join(' ') : 'none';
          if (o.shine) { const sp = prog(t, +E.shine, 0.55); o.shine.style.display = sp > 0 && sp < 1 ? 'block' : 'none'; o.shine.style.left = `${f2(mix(-45, 115, ease.inout(sp)))}%`; }
          if (o.strike) { const sp = prog(t, +E.strike, 0.25); o.strike.style.display = t < +E.strike ? 'none' : 'block'; o.strike.style.transform = `scaleX(${f2(ease.out3(sp))})`; }
          o.k.seek?.(t, q);
        }
        for (const L of lines) {
          const E = L.E, p = ease.inout(prog(t, E.at, L.dur)), gone = E.out != null && t >= +E.out + 0.2, op = E.out != null ? 1 - prog(t, +E.out, 0.2) : 1;
          L.mp.setAttribute('stroke-dashoffset', f2(1 - p));
          if (E.march) L.path.setAttribute('stroke-dashoffset', f2(-Math.max(0, t - E.at) * E.march * U));
          L.path.style.opacity = f2(t < E.at || gone ? 0 : op);
          for (const e of L.ends) { const s = e.which === 'a' ? prog(t, E.at, 0.2) : prog(t, E.at + L.dur - 0.1, 0.2); e.c.setAttribute('r', f2(9 * U * ease.back(s))); e.c.style.opacity = f2(gone ? 0 : op); }
          if (L.lab) { const la = E.at + L.dur * 0.5, pl = prog(t, la, 0.25); L.lab.w.style.display = t < la || gone ? 'none' : 'block'; L.lab.w.style.opacity = f2(clamp(pl * 2.5) * op); L.lab.w.style.transform = `translate(-50%,-50%) scale(${f2(mix(0.86, 1, ease.back(pl)))})`; L.lab.k.seek(t); }
        }
        // titles: type on word by word with a red cursor, the bar wipes L→R; hard cut out
        for (const X of titles) {
          const T = X.T, on = t >= T.at && (T.out == null || t < +T.out);
          X.box.style.display = on ? 'block' : 'none';
          X.box.style.opacity = f2(Number.isFinite(hideAt) ? 1 - ease.out3(prog(t, hideAt + 0.2, 0.25)) : 1);   // (fix 2026-12-17) fades as the promoted row arrives, never a frame with no title
          X.words.forEach((w, i) => typeWord(w.s, t, X.wt[i]));
          // K9 ghost letters (K7 R01, DgQ64ofO--7 0:09.0): each word lands soft grey for 3-4 frames, then turns white;
          // ghost "all" = the untyped words already wait as faint ghosts (ref-3)
          if (T.ghost) X.words.forEach((w, i) => { const wt = X.wt[i], g = t >= wt && t < wt + 0.15; if (T.ghost === 'all' && t >= T.at && t < wt) { w.s.style.opacity = '1'; w.s.style.filter = 'none'; w.s.style.color = 'var(--ghost)'; } else w.s.style.color = g ? 'var(--ghost)' : ''; });
          X.lineEls.forEach((L, li) => {
            if (!L.bar) return;
            let reach = 0, started = false;
            X.words.forEach((w, i) => { if (w.li !== li) return; const p = prog(t, X.wt[i], 0.14); if (t >= X.wt[i]) { started = true; reach = Math.max(reach, mix(X.geom[i].l, X.geom[i].r, p)); } });
            const full = L.inner.offsetWidth / U, isBar = L.bar.classList.contains('kw-bar');
            const pad = isBar ? (TD.bar?.padX ?? 22) : 6, total = full + 2 * pad, hgt = isBar ? X.size * 0.72 + 2 * (TD.bar?.padY ?? 13) : 4;
            const sxv = started ? Math.max(Math.min(hgt, total) / total, (reach + pad) / total) : 0;
            L.bar.style.transform = `scaleX(${f2(clamp(sxv))})`;
          });
          if (X.cursor) {
            let k = -1; X.wt.forEach((wt, i) => { if (t >= wt) k = i; });
            const show = on && k >= 0 && t < X.end + 0.15;
            X.cursor.style.display = show ? 'block' : 'none';
            { const kk = Math.max(0, k), G = X.geom[kk], L = X.lineEls[G.li].inner, lx = L.offsetLeft / U; Object.assign(X.cursor.style, { left: px(lx + mix(G.l, G.r, k >= 0 ? prog(t, X.wt[kk], 0.14) : 0) + 6), top: px(L.offsetTop / U + G.y + G.hh * 0.12), height: px(G.hh * 0.76) }); }
          }
        }
        // text only counts as on screen (check-page) while it is fully inside the frame: a pan leaves half-cut words at the edge
        const R0 = root.getBoundingClientRect();
        for (const o of [...els, ...lines.map((l) => l.lab).filter(Boolean)]) for (const [e, v] of o.texts) {
          const vis = o.w.style.display !== 'none' && inFrame(e.getBoundingClientRect(), R0);
          if (vis) { if (e.dataset.text !== v) e.dataset.text = v; } else if (e.dataset.text) delete e.dataset.text;
        }
      },
    };
  });

  // ---------- auto layout: a scene from the beat's items (only the beat's own words) ----------
  function autoScene(g) {
    const items = (g.items || []).filter((x) => String(x.text || '').trim());
    const at = (it) => Math.max(0, (+it.t || 0) - 0.12);
    const S = { elements: [], camera: [] };
    if (g.title) S.title = String(g.title);
    if (!items.length) return S;
    const nums = (s) => (MG.m24 ? MG.m24.nums(s) : []);
    const short = items.every((it) => it.text.split(/\s+/).length <= 4);
    if (items.length === 1 && nums(items[0].text).length) {
      const it = items[0], n = nums(it.text).at(-1), label = MG.m24.label(it.text, [n]);
      S.elements.push({ id: 'c', kind: 'counter', look: 'card', x: 540, y: 720, w: 520, text: MG.m24.fmt(n.value, n), label: label || undefined, at: at(it), chart: true, tone: 'good' });
      S.elements.push({ id: 'p', kind: 'pulse', x: 540, y: 720, w: 220, at: at(it) + 1.05, tone: 'green' });
    } else if (items.length >= 3 && short) {
      S.elements.push({ id: 'list', kind: 'list', x: 540, y: 700, at: Math.max(0, at(items[0]) - 0.4), items: items.map((it) => ({ text: it.text, at: at(it) })) });
    } else {
      // a chain of labelled boxes, left to right, joined by dotted lines; the camera keeps the newest two in view
      const gap = 500;
      items.forEach((it, i) => {
        const x = 290 + i * gap, y = 760 + (i % 2 ? 60 : -60);
        S.elements.push({ id: `n${i}`, kind: 'box', x, y, w: 380, text: it.text, at: at(it) });
        if (i > 0) S.elements.push({ id: `l${i}`, kind: 'line', from: `n${i - 1}`, to: `n${i}`, at: Math.max(at(items[i - 1]) + 0.2, at(it) - 0.35), dur: 0.35, dots: 'end' });
        if (i >= 2) S.camera.push({ at: Math.max(0, at(it) - 0.45), x: 290 + (i - 0.5) * gap, y: 760, move: 'ease' });
      });
      if (items.length >= 2) S.elements.push({ id: 'pulse', kind: 'pulse', x: 290 + (items.length - 1) * gap, y: 760 + ((items.length - 1) % 2 ? 60 : -60), w: 180, at: at(items.at(-1)) + 0.45 });
    }
    return S;
  }
  MG.kwAutoScene = autoScene;
})();
