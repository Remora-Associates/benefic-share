// Imported from the HyperFrames registry: blocks/split-flap-board (Split-Flap Board; Apache-2.0, HeyGen) by benefic gfx --import-hf,
// 2026-11-29, then ported by hand for M24 (the importer left the block's own <style> with its raw colours in the HTML, and the
// text came from window.__hyperframes.getVariables, which Benefic has no use for).
// Solari-style departure board: every cell walks its drum forward through the intervening characters of a fixed alphabet until
// it lands on its target, so the text resolves as a mechanical cascade instead of a fade.
// gfx.json: { "template": "hf-split-flap-board", "params": { "text": "NOW LIVE", "cells": 12, "flip": 0.07, "stagger": 0.05 } }
// Text: params.text, else the first item (upper-cased; letters, digits and . , ' only, anything else is a blank cell). The board
// resolves from the graphic's start (the whole cascade fits the beat), holds, and fades out at the end. A transparent copy of
// the text lies over the board so check-page reads the words (the flapping glyphs themselves are not checked).
// The drum maths and the pure paint(t) are the block's own (the 40-position alphabet from scottbez1/splitflap, Apache-2.0).
(() => {
  MG.tplGsap('hf-split-flap-board', {
    width: 1920, height: 1080,
    css: `
      #sf-board { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
      .sf-cell { position: relative; flex: 0 0 auto; perspective: 900px; border-radius: 9px; background: var(--paper);
        box-shadow: 0 18px 34px color-mix(in srgb, var(--stroke) 55%, transparent), 0 0 0 1px color-mix(in srgb, var(--ink) 8%, transparent); }
      .sf-face { position: absolute; left: 0; width: 100%; height: 50%; overflow: hidden;
        background: linear-gradient(180deg, color-mix(in srgb, var(--ink) 13%, var(--paper)) 0%, color-mix(in srgb, var(--ink) 6%, var(--paper)) 100%); }
      .sf-top, .sf-leaf-a { top: 0; border-radius: 9px 9px 0 0; }
      .sf-bot, .sf-leaf-b { top: 50%; border-radius: 0 0 9px 9px;
        background: linear-gradient(180deg, color-mix(in srgb, var(--ink) 4%, var(--paper)) 0%, color-mix(in srgb, var(--ink) 11%, var(--paper)) 100%); }
      .sf-leaf-a { transform-origin: 50% 100%; z-index: 3; backface-visibility: hidden; }
      .sf-leaf-b { transform-origin: 50% 0%; z-index: 3; backface-visibility: hidden; }
      .sf-glyph { position: absolute; left: 0; width: 100%; display: block; text-align: center; font-family: var(--font-display); font-weight: 800; color: var(--ink); white-space: pre; }
      .sf-cell.hit .sf-glyph { color: var(--accent2); }
      .sf-seam { position: absolute; left: 0; top: 50%; width: 100%; height: 3px; margin-top: -1.5px; background: var(--stroke); z-index: 4; }
      #sf-mirror { position: absolute; color: transparent; white-space: pre; text-align: center; font-family: var(--font-display); font-weight: 800; line-height: 1; pointer-events: none; overflow: hidden; }`,
    html: '<div id="sf-board"></div><div id="sf-mirror"></div>',
    build(frame, g, c, gsap, P) {
      const ALPHA = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,'", N = ALPHA.length, DEG = Math.PI / 180;
      const num = (v, a, b, d) => { const n = typeof v === 'number' ? v : parseFloat(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
      const raw = String(P.text != null ? P.text : (g.items[0] && g.items[0].text) || '').toUpperCase().replace(/\s+/g, ' ').trim();
      const text = [...raw].map((ch) => (ALPHA.includes(ch) ? ch : ' ')).join('').slice(0, 24);
      const flipDur = num(P.flip, 0.03, 1.2, 0.07), stagger = num(P.stagger, 0, 0.5, 0.05);
      const cellCount = Math.round(num(P.cells, text.length, 24, text.length + 2));
      const lead = Math.floor((cellCount - text.length) / 2);
      const targets = Array.from({ length: cellCount }, (_, i) => { const ch = i >= lead && i < lead + text.length ? text.charAt(i - lead) : ALPHA.charAt(0); const k = ALPHA.indexOf(ch); return k < 0 ? 0 : k; });
      const GAP = 10, cw = Math.min(130, Math.floor((1920 - 240 - (cellCount - 1) * GAP) / cellCount)), chh = Math.round(cw * 1.45);
      const board = frame.querySelector('#sf-board'); board.style.gap = `${GAP}px`;
      const face = (cls, glyphTop) => {
        const f = document.createElement('div'); f.className = `sf-face ${cls}`;
        const gl = document.createElement('span'); gl.className = 'sf-glyph';
        Object.assign(gl.style, { height: `${chh}px`, lineHeight: `${chh}px`, fontSize: `${Math.round(cw * 0.78)}px`, top: `${glyphTop}px` });
        f.appendChild(gl); return f;
      };
      const cells = targets.map((steps, i) => {
        const cell = document.createElement('div'); cell.className = 'sf-cell'; cell.style.width = `${cw}px`; cell.style.height = `${chh}px`;
        const top = face('sf-top', 0), bot = face('sf-bot', -Math.round(chh / 2)), la = face('sf-leaf-a', 0), lb = face('sf-leaf-b', -Math.round(chh / 2));
        const seam = document.createElement('div'); seam.className = 'sf-seam';
        for (const e of [top, bot, la, lb, seam]) cell.appendChild(e);
        board.appendChild(cell);
        return { cell, steps, i, top: top.firstChild, bot: bot.firstChild, la, lb, ga: la.firstChild, gb: lb.firstChild };
      });
      // a leaf not in use is wiped, not just hidden (the block's own rule: no state left from frames visited before)
      const clear = (leaf, gl) => { leaf.style.opacity = '0'; leaf.style.transform = ''; leaf.style.filter = ''; gl.textContent = ''; };
      const show = (leaf, gl, ch, ang, shade) => { gl.textContent = ch; leaf.style.opacity = '1'; leaf.style.transform = `rotateX(${ang.toFixed(2)}deg)`; leaf.style.filter = `brightness(${shade})`; };
      const paint = (t) => {
        for (const x of cells) {
          const tl0 = t - x.i * stagger, rawN = tl0 <= 0 ? 0 : tl0 / flipDur;
          let count = Math.floor(rawN), p = rawN - count;
          if (count >= x.steps) { count = x.steps; p = 0; }
          const outCh = ALPHA.charAt(count % N), inCh = ALPHA.charAt((count + 1) % N), flipping = count < x.steps && p > 0;
          x.cell.classList.toggle('hit', count >= x.steps && x.steps > 0);
          if (!flipping) { x.top.textContent = outCh; x.bot.textContent = outCh; clear(x.la, x.ga); clear(x.lb, x.gb); continue; }
          x.top.textContent = inCh; x.bot.textContent = outCh;
          const th = 180 * p * p, shade = (1 - 0.5 * Math.sin(th * DEG)).toFixed(3);
          if (th < 90) { show(x.la, x.ga, outCh, -th, shade); clear(x.lb, x.gb); } else { clear(x.la, x.ga); show(x.lb, x.gb, inCh, 180 - th, shade); }
        }
      };
      const duration = Math.max(1.2, ...cells.map((x) => x.i * stagger + x.steps * flipDur)) + 0.12;
      // the words for check-page: transparent, over the cells that hold them
      const mir = frame.querySelector('#sf-mirror'); mir.textContent = text; mir.dataset.text = '1';
      const bw = cellCount * cw + (cellCount - 1) * GAP;
      Object.assign(mir.style, { left: `${(1920 - bw) / 2 + lead * (cw + GAP)}px`, width: `${text.length * cw + Math.max(0, text.length - 1) * GAP}px`, top: `${(1080 - chh) / 2}px`, height: `${chh}px`, fontSize: `${Math.round(cw * 0.78)}px`, lineHeight: `${chh}px`, letterSpacing: `${Math.max(0, cw + GAP - Math.round(cw * 0.78) * 0.62)}px` });
      let dt = 0; const driver = {};
      Object.defineProperty(driver, 't', { configurable: true, get: () => dt, set: (v) => { dt = v; paint(v); } });   // GSAP writes it on every seek
      gsap.set(board, { opacity: 1, y: 0 });   // the exit's properties from the start: seeking back from the exit leaves the same inline style
      const tl = gsap.timeline({ paused: true });
      tl.to(driver, { t: duration, duration, ease: 'none' }, 0);
      tl.to(board, { opacity: 0, y: -24, duration: 0.35, ease: 'power2.in' }, duration + 1.0);   // the exit (played at the graphic's end)
      paint(0);
      return tl;
    },
  });
})();
