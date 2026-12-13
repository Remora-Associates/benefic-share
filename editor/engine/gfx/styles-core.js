// M28: the style picker's shared logic (no imports: the Studio loads it from /gfx/styles-core.js, the engine from
// engine/gfx/styles-core.js). "Help me pick" runs here in the browser with no AI: 3 points per chosen tag the style
// has, plus up to 3 for words the user typed (or the transcript's first minute) that match the style's tags and cues.

/** The tag vocabulary: id → label + the words that point at it. */
export const STYLE_TAGS = {
  business: ['Business', ['business', 'client', 'clients', 'sales', 'offer', 'revenue', 'agency', 'marketing', 'money', 'brand', 'customers', 'leads', 'founder', 'company']],
  personal: ['Personal brand', ['personal', 'me', 'my', 'life', 'journey', 'myself', 'brand']],
  story: ['Story', ['story', 'when', 'remember', 'happened', 'then', 'years', 'ago', 'moment', 'realised', 'realized']],
  teaching: ['Teaching', ['teach', 'learn', 'lesson', 'how', 'why', 'explain', 'framework', 'strategy', 'playbook', 'mistake', 'mistakes']],
  tutorial: ['Tutorial / how-to', ['tutorial', 'step', 'steps', 'how', 'setup', 'set', 'install', 'click', 'walkthrough', 'demo']],
  list: ['Numbered list', ['first', 'second', 'third', 'number', 'tips', 'ways', 'reasons', 'things', 'list', 'secrets', 'rules']],
  ranking: ['Ranking / tier list', ['rank', 'ranking', 'tier', 'best', 'worst', 'top', 'number one']],
  news: ['News / just launched', ['new', 'launched', 'released', 'announced', 'update', 'just', 'news', 'shipped', 'today']],
  tool: ['Tool / app explainer', ['tool', 'app', 'software', 'ai', 'claude', 'chatgpt', 'feature', 'plugin', 'skill', 'workflow', 'automation']],
  product: ['Product', ['product', 'launch', 'buy', 'price', 'campaign', 'shop', 'store', 'brand']],
  proof: ['Proof / results', ['results', 'proof', 'case', 'study', 'screenshot', 'revenue', 'grew', 'growth', 'numbers', 'data']],
  data: ['Numbers / data', ['percent', '%', 'million', 'thousand', 'numbers', 'data', 'stat', 'stats', 'chart']],
  coaching: ['Coaching / mindset', ['coach', 'coaching', 'mindset', 'confidence', 'habit', 'habits', 'discipline', 'motivation']],
  lifestyle: ['Lifestyle', ['day', 'routine', 'food', 'fitness', 'travel', 'home', 'morning', 'vlog']],
  broll: ['Uses my B-roll', ['broll', 'b-roll', 'footage', 'clips', 'shots']],
  captions: ['Captions only', ['captions', 'subtitles', 'simple', 'clean']],
  minimal: ['Minimal / clean', ['minimal', 'clean', 'simple', 'calm', 'quiet']],
  premium: ['Premium / polished', ['premium', 'polished', 'luxury', 'cinematic', 'glass']],
  energetic: ['Fast / energetic', ['fast', 'energy', 'energetic', 'hype', 'quick', 'punchy', 'viral']],
  calm: ['Calm', ['calm', 'slow', 'soft', 'gentle', 'relaxed']],
  long: ['Long-form YouTube', ['youtube', 'long', 'episode', 'podcast', 'video', 'chapters']],
  short: ['Short-form reel', ['reel', 'reels', 'short', 'shorts', 'tiktok', 'instagram']],
  document: ['Document / notes on screen', ['document', 'doc', 'notes', 'notion', 'tablet', 'page']],
  screen: ['Screen recording', ['screen', 'recording', 'browser', 'website', 'repo', 'page', 'dashboard']],
};

const STOP = new Set('the a an and or but to of in on for is it this that with as at be are was so you your i we they he she my our just like do does did have has had not no yes can will would about from by if then than there here what when who how why which'.split(' '));
export const tokens = (s) => String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9%\s-]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));

/** Score one style. q = { text, tags: [tagId], aspect: '9:16' | '16:9' | null }. Returns { score, why: [reasons] }. */
export function scoreStyle(st, q = {}) {
  const why = []; let score = 0;
  const stTags = new Set(st.tags || []);
  for (const t of q.tags || []) if (stTags.has(t)) { score += 3; why.push(STYLE_TAGS[t]?.[0] || t); }
  const words = new Set(tokens(q.text));
  if (words.size) {
    const kw = new Set([...(st.tags || []).flatMap((t) => STYLE_TAGS[t]?.[1] || []), ...tokens((st.cues || []).join(' '))]);
    const hits = [...words].filter((w) => kw.has(w));
    const add = Math.min(3, hits.length * 0.75);
    if (add) { score += add; why.push(`words: ${hits.slice(0, 4).join(', ')}`); }
  }
  if (st.generic) score -= 0.25;   // the plain default only wins when nothing fits better
  if (q.aspect && st.aspect && st.aspect !== 'any' && st.aspect !== q.aspect) { score -= 2; why.push(`made for ${st.aspect}`); }
  return { score: +score.toFixed(2), why };
}

/** The two best styles for q (ties: your own styles first, then the catalog order). */
export function pickStyles(styles, q, n = 2) {
  return styles.filter((s) => s.pickable !== false)
    .map((s, i) => ({ s, i, ...scoreStyle(s, q) }))
    .sort((a, b) => b.score - a.score || (b.s.yours ? 1 : 0) - (a.s.yours ? 1 : 0) || a.i - b.i)
    .slice(0, n).map(({ s, score, why }) => ({ id: s.id, score, why }));
}

/** What one style can lend to another (mixing): part → the stage file and keys it covers. */
export const MIX_PARTS = {
  captions: { stage: 'design', keys: ['captions'], label: 'captions' },
  tokens: { stage: 'design', keys: ['colors', 'fonts', 'fontFiles', 'css'], label: 'colours + fonts' },
  colour: { stage: 'grade', keys: null, label: 'colour grade + finish' },
  sound: { stage: 'sound', keys: null, label: 'SFX + music' },
  pacing: { stage: 'beatmap', keys: null, label: 'graphics pacing' },
};
