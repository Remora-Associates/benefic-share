// M24 library template: an emoji pops with overshoot (a damped spring: scale, wobble, a small burst) next to a word as it is
// said. The emoji is system emoji text (the font falls back to the OS colour emoji face): no image downloads.
// gfx.json: { "template": "emoji-pop", "params": { "emoji": "🔥", "side": "right" | "left" | "top", "only": false } }
// Items: [the word or short phrase]. The emoji: params.emoji, else one written in the item, else picked from the word (money 💰,
// time ⏰, idea 💡, love ❤️, growth 📈, fire 🔥, yes ✅, no ❌, warning ⚠️, eyes 👀 …, default ✨). params.only: just the emoji.
// Works as an overlay anywhere (often beside the captions' key word).
(() => {
  const { h, ease, prog, mix, clamp } = MG, M = MG.m24, f2 = M.f2;
  const EMO = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/u;
  const PICK = [[/\b(money|cash|price|pay|paid|sales?|revenue)\b|\$/i, '💰'], [/\b(time|hours?|minutes?|fast|quick|deadline)\b/i, '⏰'], [/\b(idea|think|smart|tip)\b/i, '💡'], [/\b(love|heart|favou?rite)\b/i, '❤️'],
    [/\b(grow(?:th|s|ing)?|up|more|increase|scale)\b/i, '📈'], [/\b(fire|hot|viral|best)\b/i, '🔥'], [/\b(yes|right|correct|done|works?)\b/i, '✅'], [/\b(no|wrong|never|stop|don'?t)\b/i, '❌'],
    [/\b(warn|careful|risk|mistakes?)\b/i, '⚠️'], [/\b(look|see|watch|notice)\b/i, '👀'], [/\b(laugh|funny|lol)\b/i, '😂'], [/\b(wow|shock|crazy|insane)\b/i, '🤯'], [/\b(goal|target|aim)\b/i, '🎯'], [/\b(rocket|launch)\b/i, '🚀']];
  MG.tpl('emoji-pop', (el, g, c) => {
    const P = g.params || {}, u = c.u, it = g.items[0], raw = String(it.text);
    const found = raw.match(EMO), word = raw.replace(EMO, '').replace(/\s+/g, ' ').trim();
    const emoji = String(P.emoji || (found && found[0]) || (PICK.find(([re]) => re.test(word)) || [, '✨'])[1]);
    const side = P.side || 'right', only = !!P.only || !word;
    const root = h('div', `m24 m24-emo ${side}${only ? ' only' : ''}`, el);
    el.style.textAlign = 'center';
    let pill = null;
    if (!only) { pill = h('div', 'm24-epill', root, word); M.fit(pill, 78 * u, g.region.w * 0.78, 999, 36 * u); }
    const es = only ? 220 * u : Math.max(110 * u, (pill ? pill.offsetHeight : 100 * u) * 1.35);
    const em = h('div', 'm24-emoji', root, emoji, true); em.style.fontSize = `${f2(es)}px`;
    const burst = h('div', 'm24-eburst', em);
    const rays = Array.from({ length: 8 }, (_, k) => { const r = h('i', '', burst); r.style.transform = `rotate(${k * 45}deg)`; return r; });
    const T = M.at(it) + (only ? 0 : 0.12);
    const spring = (p) => 1 - Math.exp(-6.5 * p) * Math.cos(11 * p);   // overshoots to ~1.3, settles
    return {
      holdT: Math.min(g.dur - 0.3, T + 0.9),
      seek(t) {
        root.style.opacity = M.out(g, t);
        if (pill) { const p = prog(t, M.at(it) - 0.05, 0.3); pill.style.opacity = f2(clamp(p * 2.5)); pill.style.transform = `scale(${f2(mix(0.8, 1, ease.back(p)))})`; }
        const s = Math.max(0, t - T), on = t >= T;
        const sc = on ? spring(Math.min(1.4, s / 0.55)) : 0, rot = on ? 26 * Math.exp(-5 * s) * Math.sin(14 * s) : 0;
        em.style.opacity = on ? '1' : '0';
        em.style.transform = `translateY(${f2((1 - clamp(sc)) * 30 * u)}px) scale(${f2(Math.max(0, sc))}) rotate(${f2(rot - (side === 'left' ? -8 : 8) * clamp(s * 3))}deg)`;
        const b = prog(t, T + 0.04, 0.42);
        burst.style.opacity = f2(b > 0 && b < 1 ? 1 - b : 0);
        rays.forEach((r, k) => { r.style.transform = `rotate(${k * 45}deg) translateY(${f2(-mix(0.55, 0.95, ease.out3(b)) * es)}px) scaleY(${f2(mix(1, 0.3, b))})`; });
      },
    };
  });
})();
