// Imported from the HyperFrames registry: blocks/macos-notification (macOS Notification; Apache-2.0, HeyGen) by benefic gfx --import-hf, 2026-11-28.
// Animated macOS-style notification banner with app icon and message
// Use it from gfx/gfx.json: { "template": "hf-macos-notification" }  (params: scale, fit, align, set {selector: text}, config {…})
// Colours were mapped to design tokens, fonts to var(--font-*); the beat's words fill the text slots, biggest first. Edit freely
// (re-importing with --force overwrites this file). The script below is the block's own code, read at import.
(() => {
  const BASE = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, '') + 'hf-assets/hf-macos-notification/' : '';
  const A = (s) => s.split('@@ASSETS@@').join(BASE);
  MG.tplGsap('hf-macos-notification', {
    id: "macos-notification", width: 1920, height: 1080, duration: 5,
    slots: [{"sel":"#hf-s0","demo":"HF"},{"sel":"#hf-s1","demo":"HyperFrames"},{"sel":"#hf-s2","demo":"now"},{"sel":"#hf-s3","demo":"Prompt to replace this title"},{"sel":"#hf-s4","demo":"Prompt to change this body text, the app icon, and the app name to match your co"}],
    css: A(`
      
*{
        margin: 0;
        padding: 0;
        box-sizing: border-box;
      }
      
      

      
[data-composition-id="macos-notification"] .notification-card{
        position: absolute;
        top: 24px;
        right: 24px;
        width: 380px;
        background: color-mix(in srgb, var(--paper) 82%, transparent);
        backdrop-filter: blur(40px);
        -webkit-backdrop-filter: blur(40px);
        border-radius: 16px;
        padding: 16px;
        box-shadow:
          0 8px 32px color-mix(in srgb, var(--paper) 40%, transparent),
          inset 0 0 0 0.5px color-mix(in srgb, var(--ink) 10%, transparent);
        display: flex;
        gap: 12px;
        align-items: flex-start;
      }

      
[data-composition-id="macos-notification"] .app-icon{
        width: 36px;
        height: 36px;
        border-radius: 8px;
        flex-shrink: 0;
        overflow: hidden;
      }

      
[data-composition-id="macos-notification"] .app-icon svg{
        width: 36px;
        height: 36px;
        display: block;
      }

      
[data-composition-id="macos-notification"] .notification-content{
        flex: 1;
        min-width: 0;
      }

      
[data-composition-id="macos-notification"] .notification-header{
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 2px;
      }

      
[data-composition-id="macos-notification"] .app-name{
        font-size: 13px;
        font-weight: 600;
        color: color-mix(in srgb, var(--ink) 50%, transparent);
        text-transform: uppercase;
        letter-spacing: 0.02em;
      }

      
[data-composition-id="macos-notification"] .time-label{
        font-size: 13px;
        font-weight: 400;
        color: color-mix(in srgb, var(--ink) 35%, transparent);
      }

      
[data-composition-id="macos-notification"] .notification-title{
        font-size: 15px;
        font-weight: 600;
        color: var(--ink);
        line-height: 1.3;
        margin-bottom: 2px;
      }

      
[data-composition-id="macos-notification"] .notification-body{
        font-size: 13px;
        font-weight: 400;
        color: color-mix(in srgb, var(--ink) 60%, transparent);
        line-height: 1.35;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
    `),
    html: A(`<div
      id="root"
      data-composition-id="macos-notification"
      data-width="1920"
      data-height="1080"
      data-start="0"
      data-duration="5"
    >
      <div
        id="notification"
        class="clip notification-card"
        data-start="0"
        data-duration="5"
        data-track-index="0"
      >
        <div class="app-icon">
          <svg viewBox="0 0 36 36" fill="none">
            <defs>
              <linearGradient
                id="icon-grad"
                x1="0"
                y1="0"
                x2="36"
                y2="36"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%"  style="stop-color:var(--accent)"/>
                <stop offset="100%"  style="stop-color:var(--accent)"/>
              </linearGradient>
            </defs>
            <rect width="36" height="36" rx="8" fill="url(#icon-grad)" />
            <text
              x="18"
              y="23"
              text-anchor="middle"
              font-size="14"
              font-weight="700"
             style="fill:var(--ink);font-family:var(--font-text)" id="hf-s0">HF</text>
          </svg>
        </div>
        <div class="notification-content">
          <div class="notification-header">
            <span class="app-name" id="hf-s1">HyperFrames</span>
            <span class="time-label" id="hf-s2">now</span>
          </div>
          <div class="notification-title" id="hf-s3">Prompt to replace this title</div>
          <div class="notification-body" id="hf-s4">Prompt to change this body text, the app icon, and the app name to match your content.</div>
        </div>
      </div>
    </div>`),
    script(document, window, gsap, PARAMS) {
      
            window.__timelines = window.__timelines || {};
      
            var tl = gsap.timeline({ paused: true });
            var notification = document.getElementById("notification");
      
            // Start off-screen to the right
            gsap.set(notification, { x: 420, opacity: 0 });
      
            // Slide in from right
            tl.to(
              notification,
              {
                x: 0,
                opacity: 1,
                duration: 0.5,
                ease: "power3.out",
              },
              0.2,
            );
      
            // Slide out to right
            tl.to(
              notification,
              {
                x: 420,
                opacity: 0,
                duration: 0.3,
                ease: "power3.in",
              },
              4.2,
            );
      
            window.__timelines["macos-notification"] = tl;
          
    },
  });
})();
