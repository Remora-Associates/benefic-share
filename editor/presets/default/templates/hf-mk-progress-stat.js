// Imported from the HyperFrames registry: blocks/mk-progress-stat (Count-Up Stat Card; Apache-2.0, HeyGen) by benefic gfx --import-hf, 2026-11-28.
// Big-numeral statistic with count-up, label, thin progress track filling to value/max, and caption; light and dark schemes
// Use it from gfx/gfx.json: { "template": "hf-mk-progress-stat" }  (params: scale, fit, align, set {selector: text}, config {…})
// Colours were mapped to design tokens, fonts to var(--font-*); the beat's words fill the text slots, biggest first. Edit freely
// (re-importing with --force overwrites this file). The script below is the block's own code, read at import.
(() => {
  const BASE = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, '') + 'hf-assets/hf-mk-progress-stat/' : '';
  const A = (s) => s.split('@@ASSETS@@').join(BASE);
  MG.tplGsap('hf-mk-progress-stat', {
    id: "mk-progress-stat", width: 1920, height: 1080, duration: 7,
    slots: [],
    css: A(`
      
*, *::before, *::after{
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      
#mk-ps-root{
        
        --mk-font: "Inter", -apple-system, sans-serif;
        --mk-ink: var(--paper);
        --mk-ink-dim: var(--muted);
        --mk-ink-dark: var(--ink);
        --mk-ink-dim-dark: var(--muted);
        --mk-accent: var(--accent);
        --mk-accent-dark: var(--accent);

        position: relative;
        width: 1920px;
        height: 1080px;
        overflow: hidden;
        background: transparent; 
      }
      
#mk-ps-group{
        position: absolute;
        font-family: var(--font-text);
      }
      
#mk-ps-num{
        font-weight: 600;
        font-size: 190px;
        line-height: 1;
        letter-spacing: -0.03em;
        color: var(--mk-ink);
        font-variant-numeric: tabular-nums;
      }
      
#mk-ps-label{
        margin-top: 10px;
        font-weight: 500;
        font-size: 42px;
        letter-spacing: -0.01em;
        color: var(--mk-ink);
      }
      
#mk-ps-track{
        position: relative;
        margin-top: 28px;
        height: 6px;
        border-radius: 3px;
        background: color-mix(in srgb, var(--paper) 10%, transparent);
        overflow: hidden;
      }
      
#mk-ps-fill{
        position: absolute;
        inset: 0;
        border-radius: 3px;
        background: var(--mk-accent);
        transform-origin: left center;
      }
      
#mk-ps-caption{
        margin-top: 22px;
        font-weight: 400;
        font-size: 30px;
        color: var(--mk-ink-dim);
      }
      
.mk-dark #mk-ps-num, .mk-dark #mk-ps-label{
        color: var(--mk-ink-dark);
      }
      
.mk-dark #mk-ps-caption{
        color: var(--mk-ink-dim-dark);
      }
      
.mk-dark #mk-ps-track{
        background: color-mix(in srgb, var(--ink) 18%, transparent);
      }
      
.mk-dark #mk-ps-fill{
        background: var(--mk-accent-dark);
      }
    `),
    html: A(`<div
      id="mk-ps-root"
      data-composition-id="mk-progress-stat"
      data-start="0"
      data-duration="7"
      data-width="1920"
      data-height="1080"
    >
      <div id="mk-ps-group">
        <div id="mk-ps-num">0</div>
        <div id="mk-ps-label"></div>
        <div id="mk-ps-track"><div id="mk-ps-fill"></div></div>
        <div id="mk-ps-caption"></div>
      </div>
      <div
        id="mk-ps-drv"
        class="clip"
        data-start="0"
        data-duration="7"
        data-track-index="0"
        style="position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none"
      ></div>
    </div>`),
    // CONFIG keys of the block: scheme, value, suffix, label, caption, max, trackWidth, x, y, animationIn, animationOut. The beat fills value, label, caption by default; gfx.json params.config overrides.
    config: (g, P) => {
      const say = g.items.map((i) => i.text), num = (say.join(' ').match(/\d+(?:\.\d+)?/) || [])[0];
      const o = { scheme: 'dark' };   // Benefic: white on footage
      if (g.count != null || num != null) o.value = Number(g.count ?? num);
      if (say[0] != null) o.label = say[0];
      if (say[1] != null) o.caption = say[1];
      return o;
    },
    script(document, window, gsap, PARAMS) {
      
            (function () {
              window.__timelines = window.__timelines || {};
      
              /* ---- published parameters (inspector-style CONFIG) ----
                 A "22 · Goals reached" progress card: big count-up
                 numeral, label, thin accent track filling to value/max, caption. */
              var CONFIG = Object.assign({
                scheme: "light", // "light" | "dark"
                value: 22,
                suffix: "", // e.g. "%", "K"
                label: "Goals reached",
                caption: "Great job, we are getting closer!",
                max: 30, // track fills to value/max
                trackWidth: 480, // px
                x: 1300, // group left edge; null = centered
                y: 250, // group top edge; null = centered
                animationIn: true,
                animationOut: true,
              }, PARAMS.config);
      
              var DUR = 7;
              var root = document.getElementById("mk-ps-root");
              var group = document.getElementById("mk-ps-group");
              var num = document.getElementById("mk-ps-num");
              var fill = document.getElementById("mk-ps-fill");
      
              if (CONFIG.scheme === "dark") root.classList.add("mk-dark");
              document.getElementById("mk-ps-label").textContent = CONFIG.label;
              document.getElementById("mk-ps-caption").textContent = CONFIG.caption;
              document.getElementById("mk-ps-track").style.width = CONFIG.trackWidth + "px";
      
              /* position (measure after filling text) */
              var rect = group.getBoundingClientRect();
              group.style.left =
                (CONFIG.x === null ? Math.round((1920 - rect.width) / 2) : CONFIG.x) + "px";
              group.style.top =
                (CONFIG.y === null ? Math.round((1080 - rect.height) / 2) : CONFIG.y) + "px";
      
              var tl = gsap.timeline({ paused: true });
      
              if (CONFIG.animationIn) {
                gsap.set(group, { opacity: 0, y: 28 });
                tl.to(group, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out" }, 0.3);
              }
      
              /* count-up + track fill on the same ease (the data-viz recipe) */
              var st = { v: 0 };
              tl.to(
                st,
                {
                  v: CONFIG.value,
                  duration: 1.6,
                  ease: "power2.out",
                  onUpdate: function () {
                    num.textContent = Math.round(st.v) + CONFIG.suffix;
                  },
                },
                0.5,
              );
              gsap.set(fill, { scaleX: 0 });
              tl.to(fill, { scaleX: CONFIG.value / CONFIG.max, duration: 1.6, ease: "power2.out" }, 0.5);
      
              if (CONFIG.animationOut) {
                tl.to(group, { opacity: 0, y: -20, duration: 0.4, ease: "power2.in" }, DUR - 0.5);
              }
              tl.set(root, { visibility: "hidden" }, DUR - 0.02);
      
              window.__timelines["mk-progress-stat"] = tl;
            })();
          
    },
  });
})();
