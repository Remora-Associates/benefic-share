// Imported from the HyperFrames registry: blocks/mk-specs-list (Specs Checklist; Apache-2.0, HeyGen) by benefic gfx --import-hf, 2026-11-29.
// Left-aligned specs/traits checklist over footage or a board: rows slide in staggered with an accent underline sweep; light and dark schemes
// Use it from gfx/gfx.json: { "template": "hf-mk-specs-list" }  (params: scale, fit, align, set {selector: text}, config {…})
// Colours were mapped to design tokens, fonts to var(--font-*); the beat's words fill the text slots, biggest first. Edit freely
// (re-importing with --force overwrites this file). The script below is the block's own code, read at import.
(() => {
  const BASE = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, '') + 'hf-assets/hf-mk-specs-list/' : '';
  const A = (s) => s.split('@@ASSETS@@').join(BASE);
  MG.tplGsap('hf-mk-specs-list', {
    id: "mk-specs-list", width: 1920, height: 1080, duration: 8,
    slots: [],
    css: A(`
      
*, *::before, *::after{
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      
#mk-sl-root{
        
        --mk-font: "Inter", -apple-system, sans-serif;
        --mk-ink: var(--paper);
        --mk-ink-dim: var(--muted);
        --mk-ink-dark: var(--ink);
        --mk-ink-dim-dark: var(--muted);
        --mk-accent: var(--accent);
        --mk-accent-dark: var(--accent);
        --mk-hairline: 2px;

        position: relative;
        width: 1920px;
        height: 1080px;
        overflow: hidden;
        background: transparent; 
      }
      
#mk-sl-scrim{
        position: absolute;
        inset: 0;
        background: linear-gradient(90deg, color-mix(in srgb, var(--paper) 55%, transparent) 0%, color-mix(in srgb, var(--paper) 0%, transparent) 62%);
        opacity: 0;
      }
      
#mk-sl-col{
        position: absolute;
        display: flex;
        flex-direction: column;
      }
      
.mk-sl-row{
        font-family: var(--font-text);
        line-height: 1;
        opacity: 0;
      }
      
.mk-sl-text{
        display: flex;
        align-items: baseline;
        gap: 18px;
        white-space: nowrap;
      }
      
.mk-sl-label{
        font-weight: 600;
        font-size: 46px;
        letter-spacing: -0.015em;
        color: var(--mk-ink);
      }
      
.mk-sl-value{
        font-weight: 400;
        font-size: 40px;
        letter-spacing: -0.01em;
        color: var(--mk-ink-dim);
      }
      
.mk-sl-line{
        position: relative;
        margin-top: 22px;
        height: var(--mk-hairline);
        background: color-mix(in srgb, var(--paper) 10%, transparent);
        border-radius: 2px;
        overflow: hidden;
      }
      
.mk-sl-line-fill{
        position: absolute;
        inset: 0;
        background: var(--mk-accent);
        transform-origin: left center;
      }
      
      
.mk-dark .mk-sl-label{
        color: var(--mk-ink-dark);
      }
      
.mk-dark .mk-sl-value{
        color: var(--mk-ink-dim-dark);
      }
      
.mk-dark .mk-sl-label, .mk-dark .mk-sl-value{
        color: var(--ink);
        text-shadow: 0 2px 4px color-mix(in srgb, var(--stroke) 70%, transparent), 0 4px 22px color-mix(in srgb, var(--stroke) 80%, transparent);
      }
      
.mk-dark .mk-sl-value{
        font-weight: 500;
        opacity: .82;
      }
      
.mk-dark .mk-sl-line{
        background: color-mix(in srgb, var(--ink) 18%, transparent);
      }
      
.mk-dark .mk-sl-line-fill{
        background: var(--mk-accent-dark);
      }
    `),
    html: A(`<div
      id="mk-sl-root"
      data-composition-id="mk-specs-list"
      data-start="0"
      data-duration="8"
      data-width="1920"
      data-height="1080"
    >
      <div id="mk-sl-scrim"></div>
      <div id="mk-sl-col"></div>
      <div
        id="mk-sl-drv"
        class="clip"
        data-start="0"
        data-duration="8"
        data-track-index="0"
        style="position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none"
      ></div>
    </div>`),
    // CONFIG keys of the block: scheme, rows, underline, lineWidth, scrim, x, rowGap, stagger, animationIn, animationOut.
    // M24 (adapted by hand; dark-scheme rows get a text shadow and the value line reads in ink at 82 %: muted was lost over footage): one row per item, "Design: minimal" = label + value (split at ":" or " - "); the dark scheme (light
    // text, for footage); the rows' stagger follows the items' spacing. gfx.json params.config overrides any of it.
    config: (g, P) => {
      const rows = g.items.map((i) => { const [label, ...rest] = String(i.text).split(/\s*(?::|\s[-–—]\s)\s*/); return { label, value: rest.join(' · ') }; });
      const ts = g.items.map((i) => i.t), st = ts.length > 1 ? (ts[ts.length - 1] - ts[0]) / (ts.length - 1) : 0.18;
      return { scheme: 'dark', rows, stagger: Math.max(0.12, Math.min(1.2, st)), lineWidth: 600, rowGap: 36 };
    },
    script(document, window, gsap, PARAMS) {
      
            (function () {
              window.__timelines = window.__timelines || {};
      
              /* ---- published parameters (inspector-style CONFIG) ---- */
              var CONFIG = Object.assign({
                scheme: "light", // "light" (ink rows) | "dark" (white rows, for footage)
                rows: [
                  { label: "Design", value: "Minimal, clean lines" },
                  { label: "Typography", value: "Inter SemiBold" },
                  { label: "Motion", value: "Restrained, no bounce" },
                  { label: "Color", value: "Stage + one accent" },
                  { label: "Shapes", value: "Capsules & rounded cards" },
                ],
                underline: true, // accent sweep under each row
                lineWidth: 660, // px
                scrim: 0, // 0–1 left-edge dark scrim for readability over footage
                x: 160, // column left edge
                rowGap: 44, // px between rows
                stagger: 0.18, // s between row entrances
                animationIn: true,
                animationOut: true,
              }, PARAMS.config);
      
              var DUR = 8;
              var root = document.getElementById("mk-sl-root");
              var col = document.getElementById("mk-sl-col");
              var scrim = document.getElementById("mk-sl-scrim");
      
              if (CONFIG.scheme === "dark") root.classList.add("mk-dark");
              scrim.style.opacity = String(CONFIG.scrim);
      
              /* build rows */
              CONFIG.rows.forEach(function (r, i) {
                var row = document.createElement("div");
                row.id = "mk-sl-row-" + i;
                row.className = "mk-sl-row";
                if (i > 0) row.style.marginTop = CONFIG.rowGap + "px";
      
                var text = document.createElement("div");
                text.className = "mk-sl-text";
                var label = document.createElement("span");
                label.className = "mk-sl-label";
                label.textContent = r.label;
                text.appendChild(label);
                if (r.value) {
                  var value = document.createElement("span");
                  value.className = "mk-sl-value";
                  value.textContent = r.value;
                  text.appendChild(value);
                }
                row.appendChild(text);
      
                if (CONFIG.underline) {
                  var line = document.createElement("div");
                  line.className = "mk-sl-line";
                  line.style.width = CONFIG.lineWidth + "px";
                  var fill = document.createElement("div");
                  fill.id = "mk-sl-fill-" + i;
                  fill.className = "mk-sl-line-fill";
                  line.appendChild(fill);
                  row.appendChild(line);
                }
                col.appendChild(row);
              });
      
              /* center the column vertically */
              var colH =
                CONFIG.rows.length * (46 + 22 + (CONFIG.underline ? 2 : 0)) +
                (CONFIG.rows.length - 1) * CONFIG.rowGap;
              col.style.left = CONFIG.x + "px";
              col.style.top = Math.round((1080 - colH) / 2) + "px";
      
              // M24: the exit tween's properties set from the start, so seeking back from the exit leaves the same inline style
              gsap.set(col, { opacity: 1, y: 0 });
              gsap.set(scrim, { opacity: CONFIG.scrim });
              var tl = gsap.timeline({ paused: true });
      
              CONFIG.rows.forEach(function (r, i) {
                var row = document.getElementById("mk-sl-row-" + i);
                var t0 = (CONFIG.animationIn ? 0.3 : 0) + i * CONFIG.stagger;
      
                if (CONFIG.animationIn) {
                  gsap.set(row, { opacity: 0, x: -36 });
                  tl.to(row, { opacity: 1, x: 0, duration: 0.7, ease: "power3.out" }, t0);
                } else {
                  gsap.set(row, { opacity: 1 });
                }
      
                if (CONFIG.underline) {
                  var fill = document.getElementById("mk-sl-fill-" + i);
                  gsap.set(fill, { scaleX: 0 });
                  tl.to(fill, { scaleX: 1, duration: 0.8, ease: "power2.inOut" }, t0 + 0.15);
                }
              });
      
              /* exit + hard kill */
              if (CONFIG.animationOut) {
                tl.to(col, { opacity: 0, y: -20, duration: 0.4, ease: "power2.in" }, DUR - 0.5);
                tl.to(scrim, { opacity: 0, duration: 0.4, ease: "power2.in" }, DUR - 0.5);
              }
              tl.set(root, { visibility: "hidden" }, DUR - 0.02);
      
              window.__timelines["mk-specs-list"] = tl;
            })();
          
    },
  });
})();
