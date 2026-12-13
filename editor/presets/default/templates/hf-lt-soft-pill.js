// Imported from the HyperFrames registry: blocks/lt-soft-pill (Lower Third — Soft Pill; Apache-2.0, HeyGen) by benefic gfx --import-hf, 2026-11-28.
// Rounded white pill lower third for podcasts/interviews: status dot, name + role, scale-pop entrance
// Use it from gfx/gfx.json: { "template": "hf-lt-soft-pill" }  (params: scale, fit, align, set {selector: text}, config {…})
// Colours were mapped to design tokens, fonts to var(--font-*); the beat's words fill the text slots, biggest first. Edit freely
// (re-importing with --force overwrites this file). The script below is the block's own code, read at import.
(() => {
  const BASE = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, '') + 'hf-assets/hf-lt-soft-pill/' : '';
  const A = (s) => s.split('@@ASSETS@@').join(BASE);
  MG.tplGsap('hf-lt-soft-pill', {
    id: "lt-soft-pill", width: 1920, height: 1080, duration: 4.8,
    slots: [{"sel":"#lt-name","demo":"Dr. Maya Chen"},{"sel":"#lt-role","demo":"Host · Neuroscientist"}],
    css: A(`
      
*{
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      

      
#root .lt{
        position: absolute;
        left: 120px;
        bottom: 120px;
      }
      
#root .lt-pill{
        display: flex;
        align-items: center;
        gap: 22px;
        background: var(--ink);
        border-radius: 999px;
        padding: 20px 40px 20px 26px;
        box-shadow: 0 16px 46px color-mix(in srgb, var(--paper) 20%, transparent);
        transform-origin: 0% 100%;
        
      }
      
#root .lt-dot{
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: var(--accent);
        flex-shrink: 0;
      }
      
#root .lt-text{
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      
#root .lt-name{
        font-size: 46px;
        font-weight: 700;
        color: var(--paper);
        line-height: 1.04;
        letter-spacing: -0.015em;
        white-space: nowrap;
      }
      
#root .lt-role{
        font-size: 25px;
        font-weight: 400;
        color: var(--muted);
        line-height: 1.2;
        letter-spacing: 0.01em;
        white-space: nowrap;
      }
    `),
    html: A(`<div
      id="root"
      data-composition-id="lt-soft-pill"
      data-width="1920"
      data-height="1080"
      data-start="0"
      data-duration="4.8"
    >
      <div id="lt-clip" class="clip" data-start="0" data-duration="4.8" data-track-index="0">
        <div id="lt" class="lt">
          <div id="lt-pill" class="lt-pill">
            <div id="lt-dot" class="lt-dot"></div>
            <div class="lt-text">
              <div id="lt-name" class="lt-name">Dr. Maya Chen</div>
              <div id="lt-role" class="lt-role">Host · Neuroscientist</div>
            </div>
          </div>
        </div>
      </div>
    </div>`),
    script(document, window, gsap, PARAMS) {
      
            window.__timelines = window.__timelines || {};
            var tl = gsap.timeline({ paused: true });
      
            var wrap = document.getElementById("lt");
            var pill = document.getElementById("lt-pill");
            var dot = document.getElementById("lt-dot");
            var nameEl = document.getElementById("lt-name");
            var role = document.getElementById("lt-role");
      
            // Pill scales up from the lower-left anchor, dot pulses in, text settles.
            gsap.set(pill, { scale: 0.88, y: 18, opacity: 0 });
            gsap.set(dot, { scale: 0 });
            gsap.set([nameEl, role], { opacity: 0, x: -10 });
      
            tl.to(pill, { scale: 1, y: 0, opacity: 1, duration: 0.55, ease: "back.out(1.7)" }, 0.1);
            tl.to(dot, { scale: 1, duration: 0.4, ease: "back.out(3)" }, 0.4);
            tl.to(nameEl, { opacity: 1, x: 0, duration: 0.45, ease: "power3.out" }, 0.42);
            tl.to(role, { opacity: 1, x: 0, duration: 0.45, ease: "power3.out" }, 0.5);
      
            // Exit: settle down + hard kill.
            tl.to(pill, { scale: 0.94, y: 14, opacity: 0, duration: 0.35, ease: "power2.in" }, 4.3);
            tl.set(wrap, { visibility: "hidden" }, 4.75);
      
            window.__timelines["lt-soft-pill"] = tl;
          
    },
  });
})();
