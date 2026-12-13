// Imported from the HyperFrames registry: blocks/lt-accent-underline (Lower Third — Accent Underline; Apache-2.0, HeyGen) by benefic gfx --import-hf, 2026-11-29.
// Cardless lower third for footage overlay: name rises, an accent rule draws left-to-right, role fades in; text-shadowed for legibility
// Use it from gfx/gfx.json: { "template": "hf-lt-accent-underline" }  (params: scale, fit, align, set {selector: text}, config {…})
// Colours were mapped to design tokens, fonts to var(--font-*); the beat's words fill the text slots, biggest first. Edit freely
// (re-importing with --force overwrites this file). The script below is the block's own code, read at import.
// M24: imported as is, then the role line raised from 28 to 40 px (at 28 it read too small next to the name once fitted).
(() => {
  const BASE = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, '') + 'hf-assets/hf-lt-accent-underline/' : '';
  const A = (s) => s.split('@@ASSETS@@').join(BASE);
  MG.tplGsap('hf-lt-accent-underline', {
    id: "lt-accent-underline", width: 1920, height: 1080, duration: 4.8,
    slots: [{"sel":"#lt-name","demo":"Dr. Maya Chen"},{"sel":"#lt-role","demo":"Host · Neuroscientist"}],
    css: A(`
      
*{
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      

      
#root .lt{
        position: absolute;
        left: 130px;
        bottom: 120px;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 14px;
      }
      
#root .lt-name{
        font-family: var(--font-display);
        font-size: 76px;
        font-weight: 700;
        color: var(--ink);
        line-height: 0.96;
        letter-spacing: 0.005em;
        text-transform: uppercase;
        white-space: nowrap;
        text-shadow: 0 2px 22px color-mix(in srgb, var(--paper) 45%, transparent);
      }
      
#root .lt-rule{
        height: 6px;
        width: 100%;
        background: var(--accent2);
        border-radius: 3px;
        transform-origin: 0% 50%;
      }
      
#root .lt-role{
        font-family: var(--font-text);
        font-size: 40px;
        font-weight: 500;
        color: var(--ink);
        line-height: 1.2;
        letter-spacing: 0.04em;
        white-space: nowrap;
        text-shadow: 0 2px 16px color-mix(in srgb, var(--paper) 45%, transparent);
      }
    `),
    html: A(`<div
      id="root"
      data-composition-id="lt-accent-underline"
      data-width="1920"
      data-height="1080"
      data-start="0"
      data-duration="4.8"
    >
      <div id="lt-clip" class="clip" data-start="0" data-duration="4.8" data-track-index="0">
        <div id="lt" class="lt">
          <div id="lt-name" class="lt-name">Dr. Maya Chen</div>
          <div id="lt-rule" class="lt-rule"></div>
          <div id="lt-role" class="lt-role">Host · Neuroscientist</div>
        </div>
      </div>
    </div>`),
    script(document, window, gsap, PARAMS) {
      
            window.__timelines = window.__timelines || {};
            var tl = gsap.timeline({ paused: true });
      
            var wrap = document.getElementById("lt");
            var nameEl = document.getElementById("lt-name");
            var rule = document.getElementById("lt-rule");
            var role = document.getElementById("lt-role");
      
            // Name slides up, accent rule draws left→right, role fades up under it.
            gsap.set(nameEl, { y: 28, opacity: 0 });
            gsap.set(rule, { scaleX: 0 });
            gsap.set(role, { y: 16, opacity: 0 });
      
            tl.to(nameEl, { y: 0, opacity: 1, duration: 0.55, ease: "power3.out" }, 0.1);
            tl.to(rule, { scaleX: 1, duration: 0.5, ease: "power4.out" }, 0.3);
            tl.to(role, { y: 0, opacity: 1, duration: 0.5, ease: "power3.out" }, 0.46);
      
            // Exit: role fades, rule retracts, name lifts, then hard kill.
            tl.to(role, { opacity: 0, duration: 0.3, ease: "power2.in" }, 4.25);
            tl.to(rule, { scaleX: 0, duration: 0.3, ease: "power2.in" }, 4.3);
            tl.to(nameEl, { y: -16, opacity: 0, duration: 0.32, ease: "power2.in" }, 4.35);
            tl.set(wrap, { visibility: "hidden" }, 4.75);
      
            window.__timelines["lt-accent-underline"] = tl;
          
    },
  });
})();
