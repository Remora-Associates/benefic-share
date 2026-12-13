// Imported from the HyperFrames registry: blocks/mk-callout-highlight (Word-Sweep Highlight; Apache-2.0, HeyGen) by benefic gfx --import-hf, 2026-11-28.
// A sentence whose word-by-word emphasis is driven by a single scalar — tween it to sync the highlight with a voiceover
// Use it from gfx/gfx.json: { "template": "hf-mk-callout-highlight" }  (params: scale, fit, align, set {selector: text}, config {…})
// Colours were mapped to design tokens, fonts to var(--font-*); the beat's words fill the text slots, biggest first. Edit freely
// (re-importing with --force overwrites this file). The script below is the block's own code, read at import.
(() => {
  const BASE = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, '') + 'hf-assets/hf-mk-callout-highlight/' : '';
  const A = (s) => s.split('@@ASSETS@@').join(BASE);
  MG.tplGsap('hf-mk-callout-highlight', {
    id: "mk-callout-highlight", width: 1920, height: 1080, duration: 8,
    slots: [],
    css: A(`
      
*, *::before, *::after{
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      
#mk-ch-root{
        
        --mk-font: "Inter", -apple-system, sans-serif;
        --mk-ink: var(--paper);
        
        --mk-ink-faint: var(--muted);
        --mk-ink-dark: var(--ink);
        --mk-ink-faint-dark: color-mix(in srgb, var(--ink) 32%, transparent);

        position: relative;
        width: 1920px;
        height: 1080px;
        overflow: hidden;
        background: transparent; 
      }
      
#mk-ch-center{
        
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      
#mk-ch-box{
        flex: none; 
        font-family: var(--font-text);
        font-weight: 500;
        letter-spacing: -0.015em;
      }
      
.mk-ch-word{
        display: inline;
      }
    `),
    html: A(`<div
      id="mk-ch-root"
      data-composition-id="mk-callout-highlight"
      data-start="0"
      data-duration="8"
      data-width="1920"
      data-height="1080"
    >
      <div id="mk-ch-center">
        <div id="mk-ch-box" data-layout-allow-occlusion></div>
      </div>
      <div
        id="mk-ch-drv"
        class="clip"
        data-start="0"
        data-duration="8"
        data-track-index="0"
        style="position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none"
      ></div>
    </div>`),
    // CONFIG keys of the block: scheme, text, fontSize, lineHeight, maxWidth, x, y, align, sweep, animationIn, animationOut. The beat fills text by default; gfx.json params.config overrides.
    config: (g, P) => {
      const say = g.items.map((i) => i.text), num = (say.join(' ').match(/\d+(?:\.\d+)?/) || [])[0];
      const o = {};
      if (say[0] != null) o.text = say.join(' ');
      // Benefic: white on footage; the sweep follows speech (about 0.28 s a word) instead of the block's fixed 1.2-6.2 s
      o.scheme = 'dark';
      const n = (o.text || '').split(/\s+/).length;
      o.sweep = { start: 0.5, end: 0.5 + Math.max(1, 0.28 * n) };
      return o;
    },
    script(document, window, gsap, PARAMS) {
      
            (function () {
              window.__timelines = window.__timelines || {};
      
              /* ---- published parameters (inspector-style CONFIG) ----
                 The mechanic: one scalar (highlight progress 0..1) sweeps word-by-word
                 emphasis across the sentence — a "highlight amount"
                 slider. Tween the scalar over the speaker's sentence to follow speech. */
              var CONFIG = Object.assign({
                scheme: "light", // "light" (ink on light bg) | "dark" (white on footage)
                text: "Functionality was our goal from the very beginning",
                fontSize: 60,
                lineHeight: 1.3,
                maxWidth: 700, // px; sentence wraps inside this
                x: 1030, // box left edge; null = centered horizontally. Keep x + maxWidth <= 1920:
                //         the box never shrinks (flex: none), so past the frame edge it is clipped
                //         by the root's overflow instead of wrapping earlier.
                y: null, // box top edge; null = centered vertically
                align: "left",
                sweep: { start: 1.2, end: 6.2 }, // block-local seconds, linear
                animationIn: true, // fade/rise entrance before the sweep
                animationOut: true,
              }, PARAMS.config);
      
              var DUR = 8;
              var root = document.getElementById("mk-ch-root");
              var box = document.getElementById("mk-ch-box");
      
              var FULL = CONFIG.scheme === "dark" ? MG.tok("ink") : MG.tok("paper");
              var FAINT = CONFIG.scheme === "dark" ? MG.tok("ink", 0.32) : MG.tok("muted");
      
              box.style.fontSize = CONFIG.fontSize + "px";
              box.style.lineHeight = String(CONFIG.lineHeight);
              box.style.maxWidth = CONFIG.maxWidth + "px";
              box.style.textAlign = CONFIG.align;
      
              /* build word spans */
              var wordEls = [];
              CONFIG.text.split(/\s+/).forEach(function (w, i) {
                if (i > 0) box.appendChild(document.createTextNode(" "));
                var span = document.createElement("span");
                span.id = "mk-ch-w-" + i;
                span.className = "mk-ch-word";
                span.textContent = w;
                span.style.color = FAINT;
                box.appendChild(span);
                wordEls.push(span);
              });
      
              /* position: #mk-ch-center centres the box with flex (no measurement, so the
                 placement does not depend on font timing). A non-null CONFIG.x / CONFIG.y
                 switches that axis to an edge offset: the box keeps its content width
                 (clamped by maxWidth) and is pushed from the frame edge by a margin. */
              var center = document.getElementById("mk-ch-center");
              if (CONFIG.x !== null) {
                center.style.justifyContent = "flex-start";
                box.style.marginLeft = CONFIG.x + "px";
              }
              if (CONFIG.y !== null) {
                center.style.alignItems = "flex-start";
                box.style.marginTop = CONFIG.y + "px";
              }
      
              /* state proxy: GSAP animates st.p, render derives every word color from it */
              var st = { p: 0 };
              var mix = gsap.utils.interpolate(FAINT, FULL);
              function render() {
                var k = st.p * wordEls.length;
                for (var i = 0; i < wordEls.length; i++) {
                  var f = Math.max(0, Math.min(1, k - i));
                  wordEls[i].style.color = FULL; wordEls[i].style.opacity = String(0.32 + 0.68 * f);   // Benefic: opacity, not an interpolated colour
                }
              }
      
              var tl = gsap.timeline({ paused: true });
      
              /* entrance / exit motion stays a GSAP transform on the box itself: the box
                 carries no CSS transform (centring is flex on the parent), so there is
                 nothing for the tween to fight. */
              if (CONFIG.animationIn) {
                gsap.set(box, { opacity: 0, y: 24 });
                tl.to(box, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }, 0.3);
              }
      
              /* the highlight sweep — one scalar, linear so it tracks speech evenly.
                 To follow a real voiceover, replace with several tweens between
                 per-phrase progress values (keyframes on the slider). */
              tl.to(
                st,
                { p: 1, duration: CONFIG.sweep.end - CONFIG.sweep.start, ease: "none" },
                CONFIG.sweep.start,
              );
      
              if (CONFIG.animationOut) {
                tl.to(box, { opacity: 0, y: -16, duration: 0.4, ease: "power2.in" }, DUR - 0.5);
              }
              tl.set(root, { visibility: "hidden" }, DUR - 0.02);
      
              tl.eventCallback("onUpdate", render);
              render();
      
              window.__timelines["mk-callout-highlight"] = tl;
            })();
          
    },
  });
})();
