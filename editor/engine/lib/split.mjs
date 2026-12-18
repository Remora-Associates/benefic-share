// M63 (bhairoo): a style's 9:16 split-screen height, shared by the graphics composite, the export and the sheets.
/** M63: a style's 9:16 split screen (design.json "split"): top = the graphic's share of the height (0.5 by default), face = the face
 *  centre's place in the head panel (0.44 = the old fc.y - 0.22), region "full" = the graphic is drawn over the whole frame (the
 *  head panel shows through where it is transparent: claim boxes, a finale that covers the head). */
export function splitOf(D) {
  const s = D?.split || {}, top = Math.min(0.75, Math.max(0.25, +s.top || 0.5));
  return { top: +top.toFixed(4), face: Math.min(0.9, Math.max(0.1, +s.face || 0.44)), region: s.region === 'full' ? 'full' : 'part' };
}
/** M63: the ffmpeg crop + overlay of a 9:16 split's head panel (input label, output label, enable). top 0.5 = the old strings exactly. */
export function splitGraph(rf, inL, baseL, outL, en) {
  const tp = rf.top ?? 0.5;
  if (tp === 0.5) return [`${inL}crop=iw:ih/2:0:ih*${rf.y0}[c${outL}]`, `${baseL}[c${outL}]overlay=0:main_h/2${en ? `:${en}` : ''}[${outL}]`];
  return [`${inL}crop=iw:trunc(ih*${+(1 - tp).toFixed(4)}/2)*2:0:trunc(ih*${rf.y0}/2)*2[c${outL}]`, `${baseL}[c${outL}]overlay=0:main_h-overlay_h${en ? `:${en}` : ''}[${outL}]`];
}
