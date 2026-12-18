// Effects library: every effect / look Benefic can do, grouped by where it came from, with a real preview of each.
//   benefic library [--force] [--only gfx-funnel,cap-neon] [--sheet]
// Writes assets/library/library.json (the catalog the Studio's Effects page reads) and renders the previews into
// assets/library/previews/ with the real engines over a real frame of a test job (projects/_m15-gfx, read only):
//   graphic templates   the gfx page (engine/gfx/page.html, MG.load 'beat'), screenshotted, laid over the frame by ffmpeg
//   caption looks       the same page in 'captions' mode with a sample phrase (captions.mjs builds and places it)
//   style presets       a graphic + the preset's caption style in its own design tokens (stageSettings) ; soft-ugc: its reference
//   motus styles        posters from projects/_test-raw/motus-<style>/review/posters (a still + a 3-poster loop), else preview.webp
//   colour looks        the grade's LUT (lut-core gradeFn → .cube → lut3d)      finishing looks   finishRgb / finishYuv (finish.mjs)
//   transitions         renderWindow (transitions.mjs) across a join            moves             movesFilter (moves.mjs)
//   B-roll              conformInsert + brollGraph (moves.mjs)                  background/behind backgroundGraph / behindGraph (matte.mjs)
//   sound               a waveform of the first file of each SFX role (the Studio plays the file itself from /sfx/)
// Stills 540×960 JPG; loops ≤ 3 s 360×640 H.264, silent. Re-runnable: an item is rendered again only when its hash (its
// settings + the code that draws it + the source frame) changed, so a new template shows up by re-running the command.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { ROOT, PATHS, FFMPEG, BeneficError, runOk, readJSON, writeJSON, ensureDir, exists, log } from './util.mjs';

// Overrides (for the GitHub repo's demo previews): BENEFIC_LIBRARY_JOB = the preview source job (default _m15-gfx),
// BENEFIC_LIBRARY_T = the second the previews start at (default 30), BENEFIC_LIBRARY_DIR = where library.json + previews go.
const SRC_NAME = process.env.BENEFIC_LIBRARY_JOB || '_m15-gfx';
export const LIB_DIR = process.env.BENEFIC_LIBRARY_DIR ? path.resolve(process.env.BENEFIC_LIBRARY_DIR) : path.join(ROOT, 'assets', 'library');
export const PREV_DIR = path.join(LIB_DIR, 'previews');
const VERSION = 3;   // (M28 samples change only the style items' own render keys, so nothing else re-renders)
const SRC_JOB = path.join(ROOT, 'projects', SRC_NAME);
const CUT = path.join(SRC_JOB, 'conform', 'cut.mp4');
const BROLL = [path.join(ROOT, 'inbox', '_test-fetch', 'broll', 'big-buck-bunny-60fps-4k-official-blender-10s.mp4'), path.join(SRC_JOB, 'gfx', 'broll', 'I1.mp4')].find((f) => fs.existsSync(f)) || path.join(SRC_JOB, 'gfx', 'broll', 'I1.mp4');
const BROLL_NOTE = /bunny/i.test(BROLL) ? 'Preview clip: Big Buck Bunny (Blender Foundation, CC BY 3.0), from the _test-fetch job.' : null;
const BASE_T = Number(process.env.BENEFIC_LIBRARY_T || 30), LOOP_S = 3, GFPS = 15, W = 540, H = 960;
// M28: style samples: 8 s of your own footage (9:16 from _m15-gfx, 16:9 from _m24-16x9) with the style's captions, colour and finish
const SAMPLE_S = 8;
// (there is no real 16:9 footage of the user yet: a 16:9 style shows the same 9:16 take centred over a blurred copy)
const SAMPLE_SRC = { '9:16': { job: SRC_NAME, t: BASE_T }, '16:9': { job: SRC_NAME, t: BASE_T, pillar: true } };
const TPL_DIR = path.join(ROOT, 'presets', 'default', 'templates');
const GFX = path.join(ROOT, 'engine', 'gfx');
const MIN_FREE = 3 * 1024 ** 3;

export const SOURCES = [
  { id: 'ajene', name: 'Ajené Pinnock', credit: 'Creator Skill Pack (22 style skills: the pack looks, the real-interface kits, stacked captions, the hook block) and Claude Code Club (the step skills Benefic\'s stages follow: beat-map ceilings, SFX levels, music on bars).', licence: 'Skill pack templates: check before copying code; used here for personal use only' },
  { id: 'motus', name: 'motus', credit: 'motus v0.5.1, a whole talking-head reel editor, vendored in engine/vendor/motus: each of its 7 style packs renders a complete reel from Benefic\'s cut, matte and voice.', licence: 'MIT (vendored v0.5.1, unmodified)' },
  { id: 'hyperframes', name: 'HyperFrames', credit: 'HeyGen\'s HTML-to-video registry: blocks imported with benefic gfx --import-hf, caption looks and the hand-drawn mark ported onto Benefic\'s design tokens.', licence: 'Apache-2.0 (GSAP has its own licence: fine for personal use)' },
  { id: 'tutorial', name: 'The tutorial video', credit: '"How to Fully Automate Your Video Editing with Claude" (the YouTube course in YOUTUBE TUTORIALS/): its finishing recipe.', licence: 'technique only, no code' },
  { id: 'inspirations', name: 'Inspirations', credit: 'Ideas from Claude-Video-FX, Motion-Graphic-AI-Employee, SnippStudio, ghost-editor and claude-shorts, rewritten for Benefic (each card names its idea).', licence: 'ideas reimplemented, no code copied (SnippStudio is GPL-3: ideas only)' },
  { id: 'sfx', name: 'Digital Empire SFX', credit: 'Digital Empire SFX Pack: 234 WAV sounds in 10 folders; Benefic gives every file a role by meaning (assets/sfx/index.json) and picks them for each graphic.', licence: 'CC0 / original, commercial use OK' },
  { id: 'own', name: 'Your own', credit: 'Styles sampled from your own reference videos with benefic style <name> --from <file or url>.', licence: 'yours' },
  { id: 'benefic', name: 'Benefic originals', credit: 'Built for Benefic itself (M7 graphics, M8 colour, M17 3D on three.js, M23 finishing, M24 library).', licence: 'yours (three.js MIT)' },
];
export const TYPES = [
  { id: 'graphic', name: 'Graphic template' }, { id: 'caption', name: 'Caption look' }, { id: 'preset', name: 'Style preset' },
  { id: 'motus', name: 'Motus style' }, { id: 'colour', name: 'Colour look' }, { id: 'finish', name: 'Finishing look' },
  { id: 'transition', name: 'Transition' }, { id: 'footage', name: 'Footage move / B-roll / background' }, { id: 'sound', name: 'Sound' },
];

// ---------- graphic templates: sample data + words (the code's own header comment is the fallback) ----------
// [panel, items [text, s], extra gfx fields, source, what, when, idea]
const P = true, O = false;
const G = {
  word: [O, [['PRICE?', 0.3]], {}, 'benefic', 'One big hero word that slams in on its spoken word.', 'one word carries the sentence: a price, a verdict, a question.'],
  tag: [O, [['Product education', 0.3]], { eyebrow: 'This episode' }, 'benefic', 'A label pill (eyebrow + text) that wipes in.', 'naming the topic, a section or a person.'],
  cards: [O, [['Right for me?', 0.3], ['Worth my money?', 1.1]], { count: false }, 'benefic', 'One card per item, each landing on its word.', 'a short list or the questions the viewer is asking.'],
  brand: [O, [['ALTA · furniture', 0.3]], {}, 'benefic', 'A wordmark card: the name spaces out and a line draws under it.', 'a brand, product or company is named.'],
  stat: [O, [['40%', 0.3], ['of buyers', 0.9], ['in 30 days', 1.5]], {}, 'benefic', 'A big number, then chips for the rest on their words.', 'one number is the point of the sentence.'],
  steps: [O, [['Hook', 0.3], ['Story', 0.9], ['Offer', 1.5]], { layout: 'center' }, 'benefic', 'Steps joined by a line that draws to each step on its word.', 'a process or a sequence of 2-4 steps.'],
  cta: [O, [['Comment GUIDE', 0.3], ['and I will send it', 1.0]], { layout: 'lower' }, 'benefic', 'A pulsing call-to-action pill with a sub line and an arrow.', 'the ask at the end.'],
  hook: [O, [['I cut 40 hours of editing', 0], ['down to one prompt', 0]], { hook: true }, 'ajene', 'The 2-line opening hook block (white blocks, 84 / 80 px), on screen from frame 1.', 'every reel: the first 1.5 s must already say why to stay.', 'the Creator Skill Pack hook block (sizes) and claude-shorts HookOverlay'],
  '3d-stat': [O, [['87%', 0.3], ['of viewers', 1.0]], { layout: 'center' }, 'benefic', 'Thick 3D type slams in from the camera, counts up, lands with a shock ring.', 'a hero number that deserves weight.', 'built on three.js'],
  '3d-orbit': [P, [['Hook', 0.2], ['Story', 0.7], ['Proof', 1.2], ['Offer', 1.7]], {}, 'benefic', 'Cards pop onto a tilted 3D ring that turns each one to the front.', '2-6 options or pillars presented as a set.', 'built on three.js; idea from HyperFrames orbit-card / Video-FX orbit'],
  '3d-bars': [P, [['Instagram 40%', 0.3], ['TikTok 25%', 0.9], ['YouTube 35%', 1.5]], {}, 'benefic', '3D bars rise on their words with values counting up; the camera swings gently.', 'comparing a few amounts with drama.', 'built on three.js'],
  'hw-mark': [O, [['the one thing that matters', 0.3]], { variant: 'underline' }, 'hyperframes', 'The words with a hand-drawn underline (or circle / strike) drawing on, with a boil wobble.', 'pointing at the key phrase, a hand-made feel.'],
  'hf-lt-clean-bar': [O, [['Eugene Schwartz', 0.2]], { sub: 'Breakthrough Advertising', layout: 'lower' }, 'hyperframes', 'Minimal white-card lower third with an accent tab, clip-wipe entrance.', 'a name and role on screen (podcast, interview).'],
  'hf-lt-kicker-name': [O, [['Product education', 0.2]], { eyebrow: 'This episode', layout: 'lower' }, 'hyperframes', 'Cardless lower third: accent kicker tag, heavy name, a drawn baseline.', 'a name or topic over footage.'],
  'hf-lt-soft-pill': [O, [['Jane Cooper', 0.2]], { sub: 'Founder, Alta', layout: 'lower' }, 'hyperframes', 'Rounded white pill lower third with a status dot, scale-pop entrance.', 'a friendly name tag.'],
  'hf-lt-accent-underline': [O, [['Eugene Schwartz', 0.2]], { sub: 'Breakthrough Advertising', layout: 'lower' }, 'hyperframes', 'Cardless lower third: the name rises, an accent rule draws, the role fades in.', 'a name over footage, minimal.'],
  'hf-macos-notification': [O, [['New message from Alta', 0.2]], {}, 'hyperframes', 'A macOS-style notification banner with an app icon and message.', 'a message, email or alert being mentioned.'],
  'hf-mk-callout-highlight': [O, [['Clarity beats cleverness every time', 0.2]], {}, 'hyperframes', 'A sentence whose words light up one after another.', 'a quote or rule said slowly.'],
  'hf-mk-progress-stat': [O, [['72%', 0.2], ['finished the course', 0.8]], {}, 'hyperframes', 'Big count-up number on a card with a progress track filling to the value.', 'a percentage or progress figure.'],
  'hf-mk-specs-list': [O, [['Design: minimal', 0.3], ['Type: one family', 0.7], ['Motion: restrained', 1.1]], {}, 'hyperframes', 'Label / value rows slide in with an accent underline sweep.', 'a spec or traits list.'],
  'hf-split-flap-board': [O, [['NOW LIVE', 0.3]], {}, 'hyperframes', 'A departure board resolving the text letter by letter.', 'a dramatic reveal of a short word or number.'],
  'hf-x-post': [O, [['Shipping beats polishing.', 0.2]], {}, 'hyperframes', 'An X / Twitter post card with engagement numbers.', 'quoting a post or an opinion.'],
  'hf-yt-comment-card': [O, [['This changed how I edit', 0.2]], {}, 'hyperframes', 'Comment cards typing on: avatar pop, name, typewriter text, likes.', 'reading out a viewer comment.'],
  'chart-line': [P, [['Jan 12', 0.4], ['Mar 18', 0.9], ['May 27', 1.4], ['Jul 40', 1.9]], { title: 'monthly signups' }, 'inspirations', 'A line chart that draws itself as each value is said; the last value lands in a pill.', 'a trend over time.', 'Claude-Video-FX ChartGrow, Motion-Graphic-AI-Employee Metrics, HyperFrames mk-line-graph'],
  'chart-area': [P, [['2021 3', 0.4], ['2022 9', 0.9], ['2023 14', 1.4], ['2024 31', 1.9]], { title: 'revenue, thousands' }, 'inspirations', 'The line chart with the area under it filling in.', 'growth or volume over time.', 'Claude-Video-FX ChartGrow / LiquidGlassGraph'],
  'chart-bars': [P, [['Instagram 40%', 0.4], ['TikTok 25%', 1.0], ['YouTube 35%', 1.6]], { title: 'where buyers find us' }, 'inspirations', 'Bars grow in order on their words, values count up, the biggest in the accent.', 'comparing a few amounts.', 'SnippStudio chart templates, Motion-Graphic-AI-Employee Metrics'],
  'chart-race': [P, [['Instagram 10 22 30', 0.3], ['TikTok 4 18 41', 0.5], ['YouTube 15 20 26', 0.7], ['Email 8 12 19', 0.9]], { title: 'leads per week', params: { steps: ['2022', '2023', '2024'], until: 2.6 } }, 'inspirations', 'A bar race: bars overtake and re-sort as values climb, the leader in the accent.', '"who grew fastest" moments.', 'HyperFrames bar-chart-race'],
  funnel: [P, [['Viewers 900', 0.3], ['Clicks 240', 0.8], ['Signups 60', 1.3], ['Buyers 12', 1.8]], { title: 'from view to buyer' }, 'benefic', 'Funnel stages narrow top to bottom, each with its number counting up.', 'conversion or drop-off.'],
  checklist: [P, [['Hook in the first second', 0.3], ['One idea per reel', 0.9], ['Captions on every line', 1.5], ['End with one ask', 2.0]], { title: 'before you post' }, 'inspirations', 'Rows tick in at their spoken times: the box fills, the tick draws.', 'a checklist or the rules of something.', 'Claude-Video-FX / Motion-Graphic-AI-Employee checklists'],
  'before-after': [P, [['Features nobody reads', 0.3], ['One clear benefit', 1.3]], {}, 'benefic', 'Two cards: the after lands on its word, the before dims with a strike (or a wipe).', 'a change, a fix, old way vs new way.'],
  versus: [P, [['Email: you own the list', 0.4], ['Instagram: you rent the reach', 1.3]], {}, 'benefic', 'A vs B: each side lands from its own side, a VS badge slams in between.', 'comparing two options.'],
  'ig-notifications': [O, [['maya started following you', 0.3], ['alta.home liked your reel', 0.9], ['38 people saved your post', 1.5]], {}, 'ajene', 'Instagram-style notification banners sliding in from the top (generic icon, no logo).', 'followers, likes, saves or DMs are mentioned.', 'the Creator Skill Pack real-interface kit (kit.py)'],
  'doc-scroll': [P, [['Lead with the problem, not the product', 1.2]], { title: 'Launch plan' }, 'ajene', 'A Google-Doc-like page scrolls and a marker sweeps over the line being said.', 'quoting your own notes, a script or a plan.', 'the Creator Skill Pack real-interface kit (kit.py)'],
  'notion-page': [P, [['Film three hooks per idea', 0.4], ['Post at the same time daily', 1.4]], { title: 'Content plan' }, 'ajene', 'A Notion-like page where a new block types itself in as it is said.', 'a plan, a to-do or a system.', 'the Creator Skill Pack real-interface kit (kit.py)'],
  'phone-save': [P, [['How to write a hook', 0.3], ['save this', 1.6]], { params: { user: '@remora' }, layout: 'full' }, 'ajene', 'A phone playing a Reel; a finger taps save, it pops and a "Saved" toast slides up.', 'asking people to save the video.', 'the Creator Skill Pack real-interface kit (kit.py)'],
  'emoji-pop': [O, [['price', 0.4]], {}, 'inspirations', 'An emoji pops with a spring overshoot next to the word as it is said.', 'a light accent on one word (money, time, idea, fire).', 'animated emoji pops (gap audit, Video-FX / HyperFrames)'],
};
// extra items that are a template + a param
// M30 card kit + boards (engine/gfx/cards.js, boards.js; rebuilt from notes on the Edit Studio pack styles, no pack code)
const KIT_IDEA = 'Edit Studio pack notes (seven-phase kit, line-by-line, cinematic-type, word-swap; rebuilt, no pack code)';
Object.assign(G, {
  flip: [P, [['Most', 0.2], ['people', 0.7], ['quit', 1.2], ['early', 2.0]], { layout: 'full', params: { flip: 2 } }, 'ajene', 'Flat full-screen cards, one word at a time; after 2-3 s the card flips to its inverse colours.', 'a short run (6 s at most) of a struggle (white/black) or a win (accent).', KIT_IDEA],
  statement: [P, [['Nobody', 0.2], ['buys the', 0.6], ['product', 1.0]], { layout: 'full', params: { key: 'product' } }, 'ajene', 'A dark card, the words in groups sized large / medium / small, the key word in the accent.', 'a claim, a rule or a contrast.', KIT_IDEA],
  caps: [P, [['One offer', 0.2], ['one ask', 0.8]], { layout: 'full' }, 'ajene', 'A two-line caps stack, the second line in the accent.', 'naming an idea or a rule of two parts.', KIT_IDEA],
  payoff: [P, [['and the answer is', 0.2], ['proof', 0.9]], { layout: 'full' }, 'ajene', 'The payoff word slams in on an accent block under a small set-up line.', 'the punchline of the hook, around 1.5-2 s in.', KIT_IDEA],
  typecard: [P, [['The quiet part', 0.2], ['nobody says out loud', 0.9]], { layout: 'full' }, 'ajene', 'An accent card: a serif italic headline and a sans line building word by word in place.', 'a title moment, a turn in the story.', KIT_IDEA],
  paper: [P, [['When it finally clicked', 0.2], ['calendar', 1.3]], { layout: 'full' }, 'ajene', 'A light paper card: the line, then the object arrives and the line shrinks up out of its way.', 'an abstract or emotional line, with the concrete thing inside it as the object.', KIT_IDEA],
  spotlight: [P, [['the tool I use', 0.3], ['every day', 1.0]], { layout: 'full', params: { logo: 'assets/brand/turtle-512.png' } }, 'ajene', 'Logo spotlight: the logo swings in from 165 % and 35 degrees over a pale circle; set-up and payoff on their words.', 'a brand or tool is named (2-5 a minute, 2-6 s, on a cut).', KIT_IDEA],
  uicard: [P, [['Post every day', 0.3], ['Reply to every comment', 1.0]], { layout: 'full', title: 'Plan' }, 'ajene', 'A grey canvas with a white UI card tilting in; its lines arrive on their words.', 'a plan, a list or a message on a clean background.', KIT_IDEA],
});
const BOARD_IDEA = 'Edit Studio pack notes (top-five-ranking, ranking-format, this-versus-that, if-then grid, rapid-list; rebuilt, no pack code)';
const BOARD_ITEMS = [['Alta', 0.2], ['Moku', 0.7], ['Snow', 1.2]];
const SPOT_WHAT = { ring: 'The circle is an outline that draws itself around the logo.', ripple: 'Rings ripple out from the logo.', dark: 'A black card with an accent glow (for white logos).', orbit: 'Small dots orbit the logo.', card: 'The logo sits on a white card that tilts flat.', iris: 'A circular iris opens on the logo.', handoff: 'Two logos: the first hands over to the second and the circle changes colour.' };
const KIT_EXTRA = [   // [id, label, template, [panel, items, extra], what, when, gfx.json entry]
  ['gfx-board-top5', 'Board: top 5', 'board', [O, [['Alta', 0.2], ['Moku', 0.6], ['Snow', 1.0], ['Guess Less', 1.4], ['Schwartz', 1.8]], { variant: 'top5', layout: 'lower' }], 'A numbered 1-5 board, all numbers from the start; each item pops large on its name, then shrinks into its rank.', 'a ranking or countdown (out of order is the point).', '{ "template": "board", "variant": "top5", "params": { "order": "down" } }'],
  ['gfx-board-list', 'Board: numbered list', 'board', [O, BOARD_ITEMS, { variant: 'list', layout: 'lower' }], 'A numbered list with blank names; each name pops on its first word and drops into its row.', 'a fast list read out ("3 things...").', '{ "template": "board", "variant": "list" }'],
  ['gfx-board-tier', 'Board: tier list', 'board', [O, BOARD_ITEMS, { variant: 'tier', layout: 'lower', params: { slots: ['S', 'A', 'C'] } }], 'An S-F tier table; each item pops on its name and lands in its tier.', 'rating several things (each item needs its tier as "slot").', '{ "template": "board", "variant": "tier" }   (beat-map items: "slot": "S")'],
  ['gfx-board-tchart', 'Board: T-chart', 'board', [O, BOARD_ITEMS, { variant: 'tchart', layout: 'lower', params: { columns: ['Keep', 'Drop'], slots: ['Keep', 'Drop', 'Keep'] } }], 'Two columns; each item comes up centred, then travels into its column on the verdict and the header pulses.', 'this versus that: sorting items into two buckets.', '{ "template": "board", "variant": "tchart", "params": { "columns": ["Keep", "Drop"] } }'],
  ['gfx-board-ifthen', 'Board: if/then grid', 'board', [O, [['Price', 0.2], ['Compare', 0.6], ['Explain', 1.0], ['Value', 1.4]], { variant: 'ifthen', layout: 'lower', params: { columns: ['If', 'Then'] } }], 'A grid filled cell by cell, each cell lighting as its word is said, a pointer gliding to it.', 'a chain of cause and effect (labels must be words actually said).', '{ "template": "board", "variant": "ifthen", "params": { "cols": 2, "columns": ["If", "Then"] } }'],
  ...['ring', 'ripple', 'dark', 'orbit', 'card', 'iris', 'handoff'].map((v) => ['gfx-spotlight-' + v, 'Logo spotlight: ' + v, 'spotlight', [P, [['the tool I use', 0.3], ['every day', 1.0]], { layout: 'full', variant: v, params: { logo: 'assets/brand/turtle-512.png', logo2: 'assets/brand/turtle.svg' } }],
    SPOT_WHAT[v], v === 'handoff' ? 'moving from one brand or tool to another.' : 'a brand or tool is named (a different variant each time).', '{ "template": "spotlight", "variant": "' + v + '" }']),
];
const G_EXTRA = [
  ['gfx-entrance-blur', 'Blur entrance', 'word', [O, [['FOCUS', 0.4]], { params: { entrance: 'blur' } }], 'inspirations', 'Each word sharpens in from a blur with a small rise.', 'one or two hero moments, not every beat.', '"entrance": "blur"', 'Motion-Graphic-AI-Employee kit/core motion blur'],
  ['gfx-entrance-scatter', 'Scatter entrance', 'tag', [O, [['Product education', 0.4]], { eyebrow: 'This episode', params: { entrance: 'scatter' } }], 'inspirations', 'Letters fly in from seeded offsets with a spin and land on the word.', 'a playful title or reveal.', '"entrance": "scatter"', 'Motion-Graphic-AI-Employee kit/core'],
];

const CAPS = {
  pop: ['benefic', 'Words pop in one by one as they are spoken.', 'the default: every line, clean and quick.'],
  karaoke: ['benefic', 'The whole phrase is shown; the spoken word sits in a pill.', 'longer phrases people read along with.'],
  clean: ['benefic', 'The phrase appears at once, no animation.', 'calm, documentary or interview edits.'],
  highlight: ['hyperframes', 'A box sweeps behind the word being spoken.', 'punchy reels, a marker feel.'],
  pill: ['hyperframes', 'The phrase sits in a light pill; words light up as they are said.', 'bright, friendly footage.'],
  wipe: ['hyperframes', 'Each word wipes on as it is said.', 'smooth, editorial pacing.'],
  neon: ['hyperframes', 'Glowing text, the spoken word in the accent colour.', 'night, tech or high-energy edits.'],
  slam: ['hyperframes', 'One big word at a time, alternating sides.', 'hype moments and very fast talkers.'],
  stacked: ['ajene', 'A small line, then the key words ~2.7x bigger, the key word in the serif italic.', 'the few important phrases, not every line.', 'the Creator Skill Pack broll-stacked-text-edit'],
  // M30 caption modes (rebuilt in Benefic from notes on the Edit Studio pack styles; grouped by the DP grouper)
  'one-word': ['ajene', 'One big word at a time, popping in as it is said.', 'fast, punchy reels; a seven-phase style rhythm.', 'Edit Studio seven-phase kit (one-word captions)'],
  'phrase-1-3': ['ajene', '1-3 words on one line, white bold with a soft shadow.', 'explainer reels where a picture sits near the captions.', 'Edit Studio overhead / below-head explainer'],
  tiktok: ['ajene', 'Two lines of 2-5 words with a heavy outline ring, never breaking on the/to/and.', 'the minimal TikTok baseline: every line, very readable.', 'Edit Studio tiktok-style-edit'],
  'plain-3-5': ['ajene', '3-5 words at once, plain white with a soft shadow.', 'calm talking-head edits; the 9:16 stand-in for ear-to-ear.', 'Edit Studio pack (plain captions)'],
  'two-size': ['ajene', 'A small line, then a big line with the key word in the accent.', 'statement lines: the end of the phrase is the point.', 'Edit Studio word-swap (small + big line)'],
  'bold-stack': ['ajene', 'The stressed word bold and 1.45x bigger on its own line.', 'teaching reels where one word carries each line.', 'Edit Studio style metadata (bold-stack)'],
  'keyword-slot': ['ajene', 'A small line with the phrase; the key word swaps in place, big, under it.', 'lists and names: the key word lands as it is said.', 'Edit Studio word-swap (keyword slot)'],
  'glow-stack': ['ajene', 'Lines staggered left, right, centre; the key word huge, in the accent, glowing.', 'hooks and the few lines that carry the video.', 'Edit Studio glow-stack'],
  'ear-to-ear': ['ajene', '16:9 only: the phrase at eye level, either side of the head, never over the face.', 'YouTube and other 16:9 talking heads with room beside the speaker.', 'Edit Studio ear-to-ear-captions'],
};
const TX_WHEN = { dissolve: 'hiding a jump cut quietly.', dip: 'starting a new section.', flash: 'a reveal or punchline.', 'smooth-left': 'moving on to the next point.', 'smooth-up': 'feed-like 9:16 moves.', 'slide-left': 'a list moving on.', 'push-up': 'feed-like next shot.', wipe: 'a clean change.', circle: 'a reveal.', zoom: 'adding energy.', blur: 'a fast change of topic.', pixelize: 'a glitchy or tech beat.' };

// ---------- small helpers ----------
const sha = (...a) => crypto.createHash('sha1').update(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\u0000')).digest('hex').slice(0, 16);
const readT = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const statKey = (f) => { try { const s = fs.statSync(f); return `${s.size}:${Math.round(s.mtimeMs)}`; } catch { return 'missing'; } };
const ff = (args, what, opts) => runOk(FFMPEG, ['-v', 'error', '-nostdin', '-y', ...args], what, opts);
const LOOP_ENC = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an'];
const JPG = ['-q:v', '4'];
const rel = (f) => path.relative(LIB_DIR, f).split(path.sep).join('/');
const headerOf = (file) => readT(file).split('\n').filter((l) => l.startsWith('//')).map((l) => l.replace(/^\/\/\s?/, ''));

function faceBox(F, s, e, pad = { x: 0.25, top: 0.3, bottom: 0.2 }, WW = F?.W || 1080, HH = F?.H || 1920) {
  const fr = (F?.frames || []).filter((x) => x.face && x.t >= s - 0.25 && x.t <= e + 0.25);
  if (!fr.length) return null;
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0, fw = 0, fh = 0;
  for (const { face: b } of fr) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); fw += b.w; fh += b.h; }
  fw /= fr.length; fh /= fr.length; x0 -= fw * pad.x; x1 += fw * pad.x; y0 -= fh * pad.top; y1 += fh * pad.bottom;
  return { x: Math.round(Math.max(0, x0) * WW), y: Math.round(Math.max(0, y0) * HH), w: Math.round((Math.min(1, x1) - Math.max(0, x0)) * WW), h: Math.round((Math.min(1, y1) - Math.max(0, y0)) * HH) };
}
function faceCentre(F, s, e) {
  const fr = (F?.frames || []).filter((x) => x.face && x.t >= s && x.t <= e);
  if (!fr.length) return { x: 0.5, y: 0.4 };
  return { x: fr.reduce((a, b) => a + b.face.x + b.face.w / 2, 0) / fr.length, y: fr.reduce((a, b) => a + b.face.y + b.face.h / 2, 0) / fr.length };
}

// ---------- the catalog (what exists, from the code) ----------
async function collect() {
  const items = [];
  const gfxCode = ['runtime.js', 'templates.js', 'gfx.css', 'page.html', 'kit.css', 'board-core.js', 'cards.js', 'boards.js', 'youtube.js'].map((f) => readT(path.join(GFX, f))).join('');
  const BUILT = ['word', 'tag', 'cards', 'brand', 'stat', 'steps', 'cta', 'hook', 'flip', 'statement', 'caps', 'payoff', 'typecard', 'paper', 'spotlight', 'uicard', 'board', 'blackout', 'chapmark', 'sidetext', 'impact', 'nightclass'];   // M30 card kit + board, M31 youtube.js: built in
  const files = (await fsp.readdir(TPL_DIR)).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort();
  const nameOf = (t) => t.replace(/^hf-/, '').replace(/^(lt|mk)-/, '').split('-').map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1))).join(' ');
  for (const t of [...BUILT.filter((x) => x !== 'board'), ...files]) {   // (the board is listed once per variant: KIT_EXTRA)
    const file = BUILT.includes(t) ? null : path.join(TPL_DIR, `${t}.js`);
    const head = file ? headerOf(file) : [];
    const known = G[t];
    const [panel, its, extra] = known || [O, [['Your words here', 0.3], ['a second line', 1.0]], {}];
    const src = known?.[3] || (/^(hf|hw)-/.test(t) ? 'hyperframes' : 'benefic');
    const usage = head.find((l) => /gfx\.json/.test(l) || /Use it from gfx\/gfx\.json/.test(l));
    const how = t === 'hook' ? 'gfx/gfx.json  "hook": { "lines": ["I cut 40 hours of editing", "down to one prompt"], "until": 3 }'
      : usage ? `gfx/gfx.json  "graphics": { "<beat>": ${(/\{ "template"(?:[^{}]|\{[^{}]*\})*\}/.exec(usage) || [])[0] || `{ "template": "${t}" }`} }` : `gfx/gfx.json  "graphics": { "<beat>": { "template": "${t}" } }`;
    const what = known?.[4] || head.slice(0, 2).join(' ').replace(/^.*?:\s/, '').slice(0, 160) || `The ${t} template.`;
    items.push({ id: `gfx-${t}`, name: t, label: nameOf(t), type: 'graphic', source: src, what, when: known?.[5] || 'see its header in presets/default/templates.', how,
      idea: known?.[6] || null, file: file ? path.relative(ROOT, file).split(path.sep).join('/') : known?.[6] === KIT_IDEA ? 'engine/gfx/cards.js' : 'engine/gfx/templates.js',
      render: { kind: 'gfx', template: t, panel, items: its, extra, code: sha(gfxCode, file ? readT(file) : '') } });
  }
  for (const [id, label, t, r, what, when, entry] of KIT_EXTRA)   // M30 boards + spotlight variants
    items.push({ id, name: id.replace('gfx-', ''), label, type: 'graphic', source: 'ajene', what, when, how: 'gfx/gfx.json  "graphics": { "<beat>": ' + entry + ' }', idea: t === 'board' ? BOARD_IDEA : KIT_IDEA, file: t === 'board' ? 'engine/gfx/boards.js' : 'engine/gfx/cards.js', render: { kind: 'gfx', template: t, panel: r[0], items: r[1], extra: r[2], code: sha(gfxCode) } });
  for (const [id, label, t, [panel, its, extra], src, what, when, param, idea] of G_EXTRA)
    items.push({ id, name: id.replace('gfx-', ''), label, type: 'graphic', source: src, what, when, how: `gfx/gfx.json  "graphics": { "<beat>": { "template": "${t}", "params": { ${param} } } }  (any text template)`, idea, file: 'engine/gfx/templates.js',
      render: { kind: 'gfx', template: t, panel, items: its, extra, code: sha(gfxCode) } });

  const capCode = sha(gfxCode, readT(path.join(ROOT, 'engine', 'lib', 'captions.mjs')));
  for (const [look, [src, what, when, idea]] of Object.entries(CAPS))
    items.push({ id: `cap-${look}`, name: look, label: look[0].toUpperCase() + look.slice(1), type: 'caption', source: src, what, when, how: `gfx/gfx.json  "captions": { "look": "${look}" }`, idea: idea || null, file: 'engine/lib/captions.mjs', render: { kind: 'caption', look, code: capCode } });

  const { listPresets } = await import('./preset.mjs');
  for (const p of await listPresets()) {
    const dir = path.join(ROOT, 'presets', p.name), styleMd = readT(path.join(dir, 'STYLE.md'));
    const words = (/## In words\s*\n+([^\n]+)/.exec(styleMd) || [])[1] || p.about || '';
    const src = p.name === 'default' ? 'benefic' : p.name.startsWith('pack-') ? 'ajene' : p.source === 'reference' ? 'own' : 'benefic';
    const ref = path.join(dir, 'reference', 'ref-1.mp4');
    const skill = (await readJSON(path.join(dir, 'preset.json')))?.source?.skill;
    items.push({ id: `preset-${p.name}`, name: p.name, label: p.name === 'default' ? 'Benefic default' : p.label, type: 'preset', source: src,
      what: words.replace(/\*\*/g, '').slice(0, 260) || 'The base settings every style builds on.', when: p.format === 'any' ? 'any video (the base layer).' : `a ${p.format} video in this look.`,
      how: p.name === 'default' ? 'benefic preset <job> default' : `benefic preset <job> ${p.name}   (or: benefic edit <job> --preset ${p.name})`,
      idea: skill ? `the Creator Skill Pack skill "${skill}"` : p.source === 'reference' ? 'measured from your reference video' : null, file: `presets/${p.name}/STYLE.md`, format: p.format,
      render: { kind: 'sample', preset: p.name, format: p.format === '16:9' ? '16:9' : '9:16', code: sha(gfxCode, capCode, readT(path.join(ROOT, 'engine', 'gfx', 'lut-core.js')), readT(path.join(ROOT, 'engine', 'lib', 'finish.mjs')), ...['design.json', 'preset.json', 'grade.json'].map((f) => readT(path.join(dir, f))), statKey(path.join(ROOT, 'projects', SAMPLE_SRC[p.format === '16:9' ? '16:9' : '9:16'].job, 'conform', 'cut.mp4'))) } });   // M28: 8 s on your footage (ref clip no longer used: ${exists(ref)})
  }

  const { motusStyles, MOTUS_STYLES } = await import('./motus.mjs');
  const MOTUS_JOB = process.env.BENEFIC_LIBRARY_JOB ? SRC_NAME : '_test-raw';   // a demo source job without motus renders falls back to motus's own preview.webp
  for (const s of await motusStyles()) {
    const pdir = path.join(ROOT, 'projects', MOTUS_JOB, `motus-${s.id}`, 'review', 'posters');
    const posters = exists(pdir) ? (await fsp.readdir(pdir)).filter((f) => /-a-.*\.jpg$/.test(f)).sort().map((f) => path.join(pdir, f)) : [];
    const pick = posters.length ? [posters[Math.min(1, posters.length - 1)], posters[Math.floor(posters.length / 2)], posters[posters.length - 1]] : [];
    const webp = path.join(MOTUS_STYLES, s.id, 'preview.webp');
    const mdir = path.join(ROOT, 'projects', MOTUS_JOB, `motus-${s.id}`, 'renders');
    const mclip = exists(mdir) ? (await fsp.readdir(mdir)).filter((f) => f.endsWith('.mp4')).sort((a, b) => (a === 'final.mp4' ? -1 : b === 'final.mp4' ? 1 : a.localeCompare(b))).map((f) => path.join(mdir, f))[0] : null;
    items.push({ id: `motus-${s.id}`, name: s.id, label: s.name, type: 'motus', source: 'motus', what: s.summary, when: Array.isArray(s.bestFor) ? s.bestFor.join('; ') + '.' : String(s.bestFor || ''),
      how: `benefic motus <job> --style ${s.id}   (or: benefic edit <job> --motus ${s.id})`, idea: null, file: `engine/vendor/motus/styles/${s.id}/STYLE.md`,
      render: mclip ? { kind: 'motusclip', file: mclip, key: statKey(mclip) } : pick.length ? { kind: 'posters', files: pick, key: pick.map(statKey) } : { kind: 'image', file: webp, key: statKey(webp) } });
  }

  const { LOOKS } = await import('../gfx/lut-core.js');
  const lutCode = sha(readT(path.join(GFX, 'lut-core.js')));
  for (const [id, l] of Object.entries(LOOKS))
    items.push({ id: `look-${id}`, name: id, label: l.label, type: 'colour', source: 'benefic', what: `Colour grade: ${l.about}.`, when: 'setting the overall colour of the video.', how: `grade/grade.json  "look": "${id}"   (or the Studio Grade tab)`, idea: null, file: 'engine/gfx/lut-core.js', render: { kind: 'look', look: id, code: lutCode } });

  const { FINISH_PRESETS } = await import('../gfx/finish-core.js');
  const finCode = sha(readT(path.join(GFX, 'finish-core.js')), readT(path.join(ROOT, 'engine', 'lib', 'finish.mjs')));
  const FW = { tutorial: 'the finished, textured look of the tutorial.', film: 'a warm cinematic feel.', vhs: 'a retro, lo-fi or nostalgic beat.', soft: 'a gentle polish on clean footage.', dream: 'memories, dreamy or emotional moments.' };
  for (const [id, f] of Object.entries(FINISH_PRESETS)) {
    if (id === 'none') continue;
    items.push({ id: `finish-${id}`, name: id, label: id === 'vhs' ? 'VHS' : id[0].toUpperCase() + id.slice(1), type: 'finish', source: id === 'tutorial' ? 'tutorial' : 'benefic',
      what: `Finishing look: ${Object.entries(f).map(([k, v]) => `${k === 'ca' ? 'chromatic aberration' : k === 'leak' ? 'light leak' : k === 'scanlines' ? 'scan lines' : k} ${v}`).join(', ')}.`, when: FW[id] || 'a finishing texture.',
      how: `grade/grade.json  "finish": "${id}"   (or { "preset": "${id}", "grain": 0.5 })`, idea: id === 'tutorial' ? 'the tutorial\'s finishing recipe' : 'SnippStudio-inspired (fxgl / film-burn)', file: 'engine/gfx/finish-core.js', render: { kind: 'finish', preset: id, code: finCode } });
  }

  const { TRANSITIONS } = await import('./transitions.mjs');
  const txCode = sha(readT(path.join(ROOT, 'engine', 'lib', 'transitions.mjs')));
  for (const [id, t] of Object.entries(TRANSITIONS))
    items.push({ id: `tx-${id}`, name: id, label: id.replace('-', ' ').replace(/^./, (c) => c.toUpperCase()), type: 'transition', source: 'inspirations', what: t.what[0].toUpperCase() + t.what.slice(1) + '.', when: TX_WHEN[id] || 'a chosen join.',
      how: `plan/cut-plan.json  "transitions": [{ "join": 3, "type": "${id}", "dur": ${t.dur}, "ease": "${t.ease}" }]`, idea: 'ghost-editor transitions.py (rewritten; the voice stays a hard cut)', file: 'engine/lib/transitions.mjs', render: { kind: 'transition', type: id, code: txCode } });

  const mvCode = sha(readT(path.join(ROOT, 'engine', 'lib', 'moves.mjs')));
  const MV = {
    punch: ['Punch-in', 'Snaps in on the face (1.12x) on a cut or an emphasis word, holds, snaps out.', 'hiding a jump cut, stressing a word (1.5 a minute at most).'],
    push: ['Push-in', 'Eases in on the face over 0.6 s and holds.', 'building into an important line.'],
    drift: ['Drift', 'A slow creep from 1.00 to ~1.05 over a long uncut stretch.', 'keeping a long take alive.'],
  };
  for (const [k, [label, what, when]] of Object.entries(MV))
    items.push({ id: `move-${k}`, name: k, label, type: 'footage', source: 'inspirations', what, when, how: `gfx/gfx.json  "moves": [{ "kind": "${k}", "from": 12.4, "to": 14.2, "scale": ${k === 'drift' ? 1.05 : 1.12} }]   (or: benefic moves <job> --suggest)`, idea: 'Claude-Video-FX DigitalZoom; rates from the Creator Skill Pack decision engine', file: 'engine/lib/moves.mjs', render: { kind: 'move', move: k, code: mvCode } });
  const broll = BROLL;
  for (const lay of ['full', 'split'])
    items.push({ id: `broll-${lay}`, name: `broll-${lay}`, label: lay === 'full' ? 'B-roll, full screen' : 'B-roll, split', type: 'footage', source: 'inspirations',
      what: lay === 'full' ? 'A B-roll clip covers the frame, conformed to the cut (retimed, cropped, matched to the speaker).' : 'B-roll fills the top half; the speaker moves into the bottom half.',
      when: lay === 'full' ? 'showing what you are talking about, or covering a jump cut.' : 'showing something while staying on camera.',
      how: `gfx/gfx.json  "inserts": [{ "id": "I1", "on": 8.2, "off": 10.4, "file": "inbox/<job>/broll/desk.mp4", "layout": "${lay}" }]`, idea: 'ghost-editor insert_prep / broll_qa, SnippStudio B-roll', note: BROLL_NOTE, file: 'engine/lib/moves.mjs', render: { kind: 'broll', layout: lay, code: mvCode, key: statKey(broll) } });
  const matteCode = sha(readT(path.join(ROOT, 'engine', 'lib', 'matte.mjs')));
  const BG = { blur: ['Background blur', 'The background behind you is blurred; you stay sharp (person matte).', 'a busy room, or to make text over the background readable.'], dim: ['Background dim', 'The background darkens behind you.', 'focus on the speaker, a serious beat.'], swap: ['Background swap', 'The background is replaced with an image or clip.', 'putting yourself in front of the thing you talk about.'] };
  for (const [k, [label, what, when]] of Object.entries(BG))
    items.push({ id: `bg-${k}`, name: `background-${k}`, label, type: 'footage', source: 'inspirations', what, when, how: `gfx/gfx.json  "background": [{ "from": 20.5, "to": 22.0, "effect": "${k}"${k === 'swap' ? ', "image": "assets/<picture>.jpg"' : ''} }]`, idea: 'Claude-Video-FX matte sandwich (BiRefNet-portrait matte)', file: 'engine/lib/matte.mjs', render: { kind: 'background', effect: k, code: matteCode } });
  items.push({ id: 'bg-behind', name: 'behind', label: 'Words behind the speaker', type: 'footage', source: 'inspirations', what: 'A big word sits behind your head: the graphic, then you cut out on top of it.', when: 'a title or key word with depth.', how: 'gfx/gfx.json  "graphics": { "<beat>": { "template": "word", "behind": true } }', idea: 'Claude-Video-FX matte sandwich', file: 'engine/lib/matte.mjs', render: { kind: 'behind', code: sha(matteCode, gfxCode) } });

  const { sfxIndex, ROLES } = await import('./sfxlib.mjs');
  const idx = await sfxIndex();
  for (const [role, , about] of ROLES) {
    const f = idx.filter((x) => x.role === role).sort((a, b) => a.file.localeCompare(b.file));
    if (!f.length) continue;
    const abs = path.join(ROOT, 'assets', 'sfx', f[0].file);
    const [what, when] = about.split(/:\s(.+)/);
    items.push({ id: `sfx-${role}`, name: role, label: role[0].toUpperCase() + role.slice(1).replace('-', ' '), type: 'sound', source: 'sfx', what: `${what[0].toUpperCase() + what.slice(1)} (${f.length} sound${f.length > 1 ? 's' : ''}).`, when: when ? `${when}.` : '',
      how: `sound/cues.json  {"cues": [{ "t": 12.3, "role": "${role}" }]}   (or the Studio SFX lane)`, idea: null, file: 'engine/lib/sfxlib.mjs', audio: `/sfx/${f[0].file.split('/').map(encodeURIComponent).join('/')}`, render: { kind: 'sound', file: abs, key: statKey(abs) } });
  }
  return items;
}

// ---------- rendering ----------
class Ctx {
  constructor(tmp) { this.tmp = tmp; this.browser = null; this.page = null; }
  async base() {   // the 3 s source clip + face boxes, once
    if (this.baseFile) return this.baseFile;
    if (!exists(CUT)) throw new BeneficError('The preview source is missing: projects/_m15-gfx/conform/cut.mp4', 'Previews are rendered over the _m15-gfx test job; restore it or point SRC_JOB in engine/lib/library.mjs at another 9:16 test job.');
    this.baseFile = path.join(this.tmp, 'base.mp4');
    await ff(['-ss', String(BASE_T), '-i', CUT, '-t', String(LOOP_S), '-an', '-vf', `scale=${W}:${H},fps=25`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', this.baseFile], 'library base clip');
    this.F = (await readJSON(path.join(SRC_JOB, 'analysis', 'faces.json'))) || { frames: [] };
    this.Frel = { frames: this.F.frames.map((f) => ({ ...f, t: f.t - BASE_T })) };
    return this.baseFile;
  }
  async pg() {
    if (this.page) return this.page;
    const { launch } = await import('./cdp.mjs');
    this.browser = await launch({ width: 1080, height: 1920, profile: 'library' });
    this.page = await this.browser.newPage();
    await this.page.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 0.5, mobile: false });
    await this.page.transparent();
    return this.page;
  }
  close() { try { this.page?.close(); this.browser?.close(); } catch {} }
}

async function designFor(preset = 'default') {
  const { DESIGN_DEFAULTS } = await import('./gfx.mjs');
  const { stageSettings } = await import('./preset.mjs');
  const { _about, ...defs } = DESIGN_DEFAULTS; void _about;
  return stageSettings('design', { defaults: defs, preset });
}

/** One graphic object as gfx.mjs resolve() makes it (9:16, on = 0). */
async function graphicOf(C, t, panel, items, extra, dur) {
  const { REGION, safeArea } = await import('./gfx.mjs');
  const fmt = extra.fmt === '16:9' ? '16:9' : '9:16', [CW, CH] = fmt === '16:9' ? [1920, 1080] : [1080, 1920];   // M31: 16:9 style samples too
  const { platform: _p, ...safe } = safeArea(fmt, CW, CH, fmt === '9:16' ? 'all' : 'none'); void _p;
  const layout = extra.layout || (extra.hook ? 'top' : panel ? 'split' : fmt === '16:9' ? 'float' : 'top');
  const r = REGION[fmt][layout] || REGION[fmt][fmt === '16:9' ? 'float' : 'top'];
  const BUILT = ['word', 'tag', 'cards', 'brand', 'stat', 'steps', 'cta', 'hook', 'flip', 'statement', 'caps', 'payoff', 'typecard', 'paper', 'spotlight', 'uicard', 'board', 'blackout', 'chapmark', 'sidetext', 'impact', 'nightclass'];   // M30 card kit + board, M31 youtube.js: built in
  const maxT = Math.max(0, ...items.map((i) => i[1]));
  return {
    id: 'G1', treatment: panel ? 'fullscreen' : 'overlay', kind: t === 'hook' ? 'hook' : 'list', template: t, variant: extra.variant || null, layout, panel,
    on: 0, off: dur, dur, items: items.map(([text, s]) => ({ text, t: s })), count: extra.count === false ? null : null, title: extra.title ?? null, eyebrow: extra.eyebrow ?? null, sub: extra.sub ?? null,
    params: extra.params || {}, behind: !!extra.behind, script: BUILT.includes(t) ? null : `presets/default/templates/${t}.js`, said: items.map((i) => i[0]).join(' '),
    region: { x: Math.round(r[0] * CW), y: Math.round(r[1] * CH), w: Math.round(r[2] * CW), h: Math.round(r[3] * CH) }, safe,
    avoid: panel || extra.behind ? null : faceBox(C.Frel, 0, Math.min(dur, maxT + 1)), reframe: null, hook: !!extra.hook,
  };
}
async function captionsOf(C, look, o0 = {}, { words: realWords = null, fmt = '9:16', head = null } = {}) {
  const { CAPTION_DEFAULTS, buildPhrases, placePhrases, captionOptions } = await import('./captions.mjs');
  const { capStyle } = await import('./gfx.mjs');
  const o = captionOptions({ ...CAPTION_DEFAULTS, ...o0, look: look || o0.look || 'pop', emphasis: ['hook', ...(o0.emphasis || [])] }, fmt);   // M30: the look's knobs live in captions.mjs
  const said = ['Most', 'people', 'never', 'fix', 'their', 'hook.', 'That', 'costs', 'them', 'views.'];
  const words = realWords || said.map((text, i) => ({ text, start: +(0.15 + i * 0.26).toFixed(3), end: +(0.15 + i * 0.26 + 0.22).toFixed(3) }));
  const [CW, CH] = fmt === '16:9' ? [1920, 1080] : [1080, 1920];
  const phrases = buildPhrases(words, o, fmt);
  const pl = placePhrases(phrases, o, fmt, CW, CH, (s, e) => faceBox(C.Frel, s, e, { x: 0.15, top: 0.35, bottom: 0.06 }), [], { head });
  return { on: true, look: o.look === 'word' ? 'pop' : o.look, size: pl.size, maxW: pl.maxW, phrases: pl.phrases, style: capStyle(o) };
}

/** Mount a bundle, shoot frames 0..LOOP_S at GFPS and a still at stillT (or the graphic's hold). Returns { dir, still, holdT, errors }. */
async function shoot(C, B, opts, dir, { stillT = null, frames = true, dur = LOOP_S, fmt = '9:16' } = {}) {
  const page = await C.pg();
  const [VW, VH] = fmt === '16:9' ? [1920, 1080] : [1080, 1920];
  await page.send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 0.5, mobile: false });
  await ensureDir(dir);
  page.errors.length = 0; page.logs.length = 0;
  await page.goto(pathToFileURL(path.join(GFX, 'page.html')).href, '!!window.MG && !!document.getElementById("stage")');
  const placed = await page.eval(`MG.load(${JSON.stringify(B)}, ${JSON.stringify(opts)})`);
  const holdT = stillT ?? placed?.[0]?.holdT ?? 1.5;
  const at = async (t) => { await page.eval(`MG.seek(${t}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`); return page.png(); };
  const n = Math.round(dur * GFPS);
  if (frames) for (let k = 0; k < n; k++) await fsp.writeFile(path.join(dir, `f${String(k).padStart(3, '0')}.png`), await at(k / GFPS));
  const still = path.join(dir, 'still.png'); await fsp.writeFile(still, await at(holdT));
  return { dir, still, holdT, errors: [...page.errors, ...page.logs].slice(0, 3) };
}

/** Lay a PNG overlay (sequence or still) over the base clip (or a split: the face in the bottom half). */
async function overOverlay(C, shot, out, { panel = false } = {}) {
  const base = await C.base();
  const fc = faceCentre(C.Frel, 0, LOOP_S), y0 = Math.round(Math.min(0.5, Math.max(0, fc.y - 0.22)) * H);
  const bg = panel ? `[0:v]crop=${W}:${H / 2}:0:${y0},pad=${W}:${H}:0:${H / 2}:black[bg]` : '[0:v]null[bg]';
  await ff(['-ss', shot.holdT.toFixed(3), '-i', base, '-i', shot.still, '-filter_complex', `${bg};[bg][1:v]overlay=0:0[v]`, '-map', '[v]', '-frames:v', '1', ...JPG, out.still], 'library still');
  if (out.loop) await ff(['-i', base, '-framerate', String(GFPS), '-i', path.join(shot.dir, 'f%03d.png'), '-filter_complex', `${bg};[bg]fps=${GFPS}[b2];[b2][1:v]overlay=0:0:shortest=1,scale=360:640:flags=lanczos[v]`, '-map', '[v]', '-t', String(LOOP_S), ...LOOP_ENC, out.loop], 'library loop');
}
/** M30: the 9:16 base clip as a 16:9 frame (centred over a blurred copy of itself: a centred speaker with room either side, for
 *  16:9-only caption looks) + its face boxes and eye line. */
async function bandOf(C) {
  await C.base();
  const bh = Math.round(W * 9 / 16 / 2) * 2, fgW = (1080 * W) / H, fx0 = (1920 - fgW) / 2;
  const map = (f) => ({ x: (fx0 + f.x * fgW) / 1920, y: f.y, w: (f.w * fgW) / 1920, h: f.h });
  const F = { W: 1920, H: 1080, frames: C.Frel.frames.map((x) => ({ ...x, face: x.face ? map(x.face) : null })) };
  const eyes = F.frames.filter((x) => x.face && x.t >= 0 && x.t <= LOOP_S).map((x) => x.face.y + 0.38 * x.face.h).sort((a, b) => a - b);
  return { bh, F, head: { ok: eyes.length > 0, eyeY: eyes.length ? eyes[Math.floor(eyes.length / 2)] : 0.4 } };
}
/** The 16:9 overlay over the band, letterboxed into the 540×960 card (still + loop). */
async function overBand(C, shot, out, band) {
  const base = await C.base(), pad = Math.round((H - band.bh) / 2);
  const fw = Math.round((band.bh * W) / H / 2) * 2;
  const bg = `[0:v]split[s1][s2];[s1]crop=${W}:${band.bh}:0:${Math.round((H - band.bh) / 2)},boxblur=12:2,eq=brightness=-0.12[bb];[s2]scale=${fw}:${band.bh}[fg];[bb][fg]overlay=${(W - fw) / 2}:0[bg]`, fin = `pad=${W}:${H}:0:${pad}:black`;
  await ff(['-ss', shot.holdT.toFixed(3), '-i', base, '-i', shot.still, '-filter_complex', `${bg};[1:v]scale=${W}:${band.bh}[o];[bg][o]overlay=0:0,${fin}[v]`, '-map', '[v]', '-frames:v', '1', ...JPG, out.still], 'library still');
  if (out.loop) await ff(['-i', base, '-framerate', String(GFPS), '-i', path.join(shot.dir, 'f%03d.png'), '-filter_complex', `${bg};[bg]fps=${GFPS}[b2];[1:v]scale=${W}:${band.bh}[o];[b2][o]overlay=0:0:shortest=1,${fin},scale=360:640:flags=lanczos[v]`, '-map', '[v]', '-t', String(LOOP_S), ...LOOP_ENC, out.loop], 'library loop');
}
/** A rendered 540×960 clip → still at t + the 360×640 loop. */
async function fromClip(clip, out, t) {
  await ff(['-ss', t.toFixed(3), '-i', clip, '-frames:v', '1', '-vf', `scale=${W}:${H}`, ...JPG, out.still], 'library still');
  if (out.loop) await ff(['-i', clip, '-t', String(LOOP_S), '-vf', 'scale=360:640:flags=lanczos,fps=25', ...LOOP_ENC, out.loop], 'library loop');
}

async function renderItem(C, it, out) {
  const R = it.render, tmp = path.join(C.tmp, it.id);
  await fsp.rm(tmp, { recursive: true, force: true }); await ensureDir(tmp);
  const fontBase = pathToFileURL(path.join(ROOT, 'assets', 'fonts')).href + '/', base = pathToFileURL(ROOT).href + '/';
  const bundle = (design, extra) => ({ format: '9:16', W: 1080, H: 1920, fps: 25, design, fontBase, base, graphics: [], ...extra });
  const warn = [];
  switch (R.kind) {
    case 'gfx': {
      await C.base();
      const its = R.items, maxT = Math.max(0, ...its.map((i) => i[1]));
      const k = maxT > 2 ? 2 / maxT : 1;
      const g = await graphicOf(C, R.template, R.panel, its.map(([t, s]) => [t, +(s * k).toFixed(2)]), R.extra, LOOP_S);
      const s = await shoot(C, bundle(await designFor(), { graphics: [g] }), { mode: 'beat', beat: 'G1' }, tmp);
      warn.push(...s.errors);
      await overOverlay(C, s, out, { panel: R.panel && g.layout !== 'full' });
      break;
    }
    case 'caption': {
      await C.base();
      const D = await designFor();
      if (R.look === 'ear-to-ear') {   // M30: a 16:9 look: shown on a 16:9 band of the clip (letterboxed into the card)
        const band = await bandOf(C);
        const keep = C.Frel; C.Frel = band.F;
        const caps = await captionsOf(C, R.look, D.captions || {}, { fmt: '16:9', head: band.head });
        C.Frel = keep;
        const s = await shoot(C, { ...bundle(D, { captions: caps }), format: '16:9', W: 1920, H: 1080 }, { mode: 'captions' }, tmp, { stillT: 1.55, fmt: '16:9' });
        warn.push(...s.errors);
        await overBand(C, s, out, band);
        break;
      }
      const caps = await captionsOf(C, R.look, D.captions || {});
      const s = await shoot(C, bundle(D, { captions: caps }), { mode: 'captions' }, tmp, { stillT: R.look === 'stacked' ? 1.3 : 1.55 });
      warn.push(...s.errors);
      await overOverlay(C, s, out);
      break;
    }
    case 'preset': {
      await C.base();
      const D = await designFor(R.preset);
      const g = await graphicOf(C, 'tag', false, [[it.label.replace(/\s*\(pack\)$/, ''), 0.2]], { eyebrow: 'Style' }, LOOP_S);
      const caps = await captionsOf(C, null, D.captions || {});
      const s = await shoot(C, bundle(D, { graphics: [g], captions: caps }), { mode: 'all' }, tmp, { stillT: 1.5, frames: false });
      warn.push(...s.errors);
      await overOverlay(C, s, { still: out.still });
      break;
    }
    case 'sample': {   // M28: the style on 8 s of your footage: graded + finished, its captions on your real words, its tag card
      const { stageSettings } = await import('./preset.mjs');
      const { GRADE_DEFAULTS, gradeFn, buildLut, toCube, parseCube } = await import('../gfx/lut-core.js');
      const { finishSettings, finishRgb, finishYuv } = await import('./finish.mjs');
      const fmt = R.format, src = SAMPLE_SRC[fmt], sj = path.join(ROOT, 'projects', src.job);
      const cut = path.join(sj, 'conform', 'cut.mp4');
      if (!exists(cut)) throw new BeneficError(`The sample footage is missing: projects/${src.job}/conform/cut.mp4`, 'Restore that test job (it is your own footage) or point SAMPLE_SRC in engine/lib/library.mjs at another job.');
      const [SW, SH] = fmt === '16:9' ? [960, 540] : [W, H], [CW, CH] = fmt === '16:9' ? [1920, 1080] : [1080, 1920];
      const T0 = src.t;
      // 1. the footage, graded and finished like the style does it
      const G = await stageSettings('grade', { defaults: GRADE_DEFAULTS, preset: R.preset });
      let cube = null;
      if (String(G.look || '').startsWith('file:')) cube = parseCube(readT(path.join(ROOT, 'assets', 'luts', G.look.slice(5))));
      await fsp.writeFile(path.join(tmp, 'look.cube'), toCube(buildLut(gradeFn(G, cube, null), 33), 33, `Benefic ${R.preset}`));
      const fin = finishSettings(G);
      const fit = src.pillar
        ? `split[pa][pb];[pa]scale=${SW}:${SH}:force_original_aspect_ratio=increase,crop=${SW}:${SH},gblur=sigma=28,eq=brightness=-0.08[pbg];[pb]scale=-2:${SH}[pfg];[pbg][pfg]overlay=(W-w)/2:0,`
        : `scale=${SW}:${SH}:in_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,`;
      const S = { f: [`[0:v]${fit}fps=25,format=rgb24,lut3d=file=look.cube:interp=trilinear[g0]`], inputs: ['-ss', String(T0), '-t', String(SAMPLE_S), '-i', cut], cur: '[g0]', idx: 1 };
      await finishRgb(S, fin, SW, SH, 25, tmp);
      S.f.push(`${S.cur}scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p${finishYuv(fin, SW)}[v]`);
      const base = path.join(tmp, 'base.mp4');
      await ff([...S.inputs, '-filter_complex', S.f.join(';'), '-map', '[v]', '-an', '-t', String(SAMPLE_S), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', base], 'style sample footage', { cwd: tmp });
      // 2. its captions on the real words of these 8 s, its tag card in its own tokens
      const allW = (await readJSON(path.join(sj, 'conform', 'words.json')))?.words || [];
      const words = allW.filter((w) => w.start >= T0 && w.end <= T0 + SAMPLE_S).map((w) => ({ text: w.text, start: +(w.start - T0).toFixed(3), end: +(w.end - T0).toFixed(3) }));
      const F = (await readJSON(path.join(sj, 'analysis', 'faces.json'))) || { frames: [] };
      // M31: a phrase-picture style shows its picture box (preset.json card.sample.slot + pictures: [{ file (from the Benefic folder),
      // on, off, fx, fy }]), placed by the slot geometry on the head of the sample footage, drawn into the footage like the real slots
      let samHead = null;
      const SPP = fmt === '9:16' ? (await readJSON(path.join(ROOT, 'presets', R.preset, 'preset.json')))?.card?.sample : null;
      if (SPP?.pictures?.length && F.frames?.length) {
        const { computeHead } = await import('./head.mjs'), { slotGeometry, pictureAspect } = await import('./slots.mjs');
        samHead = computeHead(F);
        const D0 = await designFor(R.preset), ins = [], fl = [];
        let cur = '[0:v]', n = 0;
        for (const [k, p] of SPP.pictures.entries()) {
          const file = path.resolve(ROOT, String(p.file || ''));
          if (!p.file || !exists(file)) { warn.push(`sample picture ${k + 1}: ${p.file} is missing`); continue; }
          const geo = slotGeometry(SPP.slot || {}, '9:16', SW, SH, samHead, D0.captions || {}, pictureAspect(file));
          if (!geo.ok) { warn.push(`sample picture ${k + 1}: ${geo.why}`); continue; }
          const b = geo.cards[0]; n++;
          ins.push('-loop', '1', '-t', String(SAMPLE_S), '-i', file);
          fl.push(`[${n}:v]scale=${b.w}:${b.h}:force_original_aspect_ratio=increase,crop=${b.w}:${b.h}:(iw-${b.w})*${p.fx ?? 0.5}:(ih-${b.h})*${p.fy ?? 0.5},setsar=1,format=yuv420p[sp${n}]`, `${cur}[sp${n}]overlay=${b.x}:${b.y}:enable='between(t,${+p.on || 0},${+p.off || SAMPLE_S})'[so${n}]`);
          cur = `[so${n}]`;
        }
        if (n) {
          const withP = path.join(tmp, 'base-pictures.mp4');
          await ff(['-i', base, ...ins, '-filter_complex', fl.join(';'), '-map', cur, '-an', '-t', String(SAMPLE_S), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', withP], 'style sample pictures', { cwd: tmp });
          await fsp.copyFile(withP, base);
        }
      }
      // face boxes are fractions of the 9:16 frame; in a pillarboxed 16:9 frame the take is 1080·9/16 wide, centred
      const pw = 1080 * 1080 / 1920 / 1920, px = (1 - pw) / 2;
      const toFrame = (b) => (src.pillar && b ? { ...b, x: px + b.x * pw, w: b.w * pw } : b);
      const keep = C.Frel; C.Frel = { W: CW, H: CH, frames: F.frames.map((f) => ({ ...f, t: f.t - T0, face: toFrame(f.face) })) };
      const D = await designFor(R.preset);
      const caps = D.captions?.on === false ? null : await captionsOf(C, null, D.captions || {}, { words, fmt, head: samHead || (D.captions?.position === 'chin' && F.frames?.length ? (await import('./head.mjs')).computeHead(F) : null) });   // M31: a chin-line style gets the head metrics too   // M31: chin / hair captions in a picture style's sample
      // M31: a style may show its own signature graphics in its sample (preset.json card.sample.graphics: [{ template, items:
      // [[text, t]], panel, layout, variant, params, title, eyebrow, sub, behind, on, off }]); otherwise the tag + cards pair
      const SP = (await readJSON(path.join(ROOT, 'presets', R.preset, 'preset.json')))?.card?.sample;
      if ((fmt === '9:16' && (SP?.graphics?.length || SP?.pictures?.length)) || (fmt === '16:9' && SP?.graphics?.length)) {   // M31: a picture style may show only its pictures + captions
        const gs = [];
        for (const [k, s] of (SP.graphics || []).entries()) {
          const on = s.on ?? 0.3, off = Math.min(SAMPLE_S, s.off ?? SAMPLE_S - 0.2);
          const gg = await graphicOf(C, s.template, !!s.panel, s.items || [], { layout: s.layout, variant: s.variant, params: s.params, title: s.title, eyebrow: s.eyebrow, sub: s.sub, behind: s.behind, count: s.count, fmt }, off - on);
          Object.assign(gg, { id: `G${k + 1}`, on, off, avoid: gg.avoid ? faceBox(C.Frel, on, off) : null });
          gs.push(gg);
        }
        C.Frel = keep;
        if (caps && D.captions?.hideDuringFull !== false) { const full = gs.filter((x) => x.panel && x.layout === 'full'); caps.phrases = caps.phrases.filter((p) => !full.some((x) => p.s < x.off && p.e > x.on)); }   // M31: as in a real edit, no captions over a full-screen card
        const B = bundle(D, { format: fmt, W: CW, H: CH, graphics: gs, ...(caps ? { captions: caps } : {}) });
        const sh = await shoot(C, B, { mode: 'all' }, path.join(tmp, 'frames'), { stillT: SP.stillT ?? (gs[0] ? Math.min(SAMPLE_S - 0.5, (gs[0].on + gs[0].off) / 2 + 0.6) : 3.5), dur: SAMPLE_S, fmt });
        warn.push(...sh.errors);
        const [LW, LH] = fmt === '16:9' ? [640, 360] : [360, 640];
        await ff(['-ss', String(sh.holdT), '-i', base, '-i', sh.still, '-filter_complex', `[1:v]scale=${SW}:${SH}[o];[0:v][o]overlay=0:0[v]`, '-map', '[v]', '-frames:v', '1', ...JPG, out.still], 'style sample still');
        await ff(['-i', base, '-framerate', String(GFPS), '-i', path.join(sh.dir, 'f%03d.png'), '-filter_complex', `[0:v]fps=${GFPS}[b];[1:v]scale=${SW}:${SH}[o];[b][o]overlay=0:0:shortest=1,scale=${LW}:${LH}:flags=lanczos[v]`, '-map', '[v]', '-t', String(SAMPLE_S), ...LOOP_ENC, out.loop], 'style sample loop');
        break;
      }
      const g = fmt === '9:16' ? await graphicOf(C, 'tag', false, [[it.label.replace(/\s*\(pack\)$/, ''), 0.3]], { eyebrow: 'Style' }, 2.6) : null;
      // a second graphic halfway, in the style's own colours and fonts: two words said in that stretch, as cards
      const said2 = [...new Set(words.filter((w) => w.start > 4).map((w) => w.text.replace(/[^\w'-]/g, '')).filter((x) => x.length >= 5))].slice(0, 2);
      let g2 = null;
      if (fmt === '9:16' && said2.length) {
        g2 = await graphicOf(C, 'cards', false, said2.map((x, i) => [x[0].toUpperCase() + x.slice(1), 0.3 + i * 0.7]), { count: false }, 3.4);
        Object.assign(g2, { id: 'G2', on: 4.3, off: 7.7, avoid: faceBox(C.Frel, 4.3, 7.7) });
      }
      C.Frel = keep;
      const B = bundle(D, { format: fmt, W: CW, H: CH, graphics: [g, g2].filter(Boolean), ...(caps ? { captions: caps } : {}) });
      const sh = await shoot(C, B, { mode: 'all' }, path.join(tmp, 'frames'), { stillT: g2 ? 5.6 : 3.4, dur: SAMPLE_S, fmt });
      warn.push(...sh.errors);
      const [LW, LH] = fmt === '16:9' ? [640, 360] : [360, 640];
      await ff(['-ss', String(sh.holdT), '-i', base, '-i', sh.still, '-filter_complex', `[1:v]scale=${SW}:${SH}[o];[0:v][o]overlay=0:0[v]`, '-map', '[v]', '-frames:v', '1', ...JPG, out.still], 'style sample still');
      await ff(['-i', base, '-framerate', String(GFPS), '-i', path.join(sh.dir, 'f%03d.png'), '-filter_complex', `[0:v]fps=${GFPS}[b];[1:v]scale=${SW}:${SH}[o];[b][o]overlay=0:0:shortest=1,scale=${LW}:${LH}:flags=lanczos[v]`, '-map', '[v]', '-t', String(SAMPLE_S), ...LOOP_ENC, out.loop], 'style sample loop');
      break;
    }
    case 'motusclip': {   // M28: 8 s of the motus style's own render of your footage
      const sc = `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x0d0e11,setsar=1,fps=25`;
      const clip = path.join(tmp, 'clip.mp4');
      await ff(['-ss', '4', '-i', R.file, '-t', String(SAMPLE_S), '-an', '-vf', sc, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', clip], 'motus sample');
      await ff(['-ss', '2.5', '-i', clip, '-frames:v', '1', ...JPG, out.still], 'motus still');
      await ff(['-i', clip, '-t', String(SAMPLE_S), '-vf', 'scale=360:640:flags=lanczos,fps=25', ...LOOP_ENC, out.loop], 'motus loop');
      break;
    }
    case 'refclip': {   // a style sampled from your reference: 3 s of the reference itself (a third of the way in)
      const { run, FFPROBE } = await import('./util.mjs');
      const d = Number((await run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', R.file])).stdout.trim()) || 10;
      const sc = `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x0d0e11,setsar=1,fps=25`;
      const clip = path.join(tmp, 'clip.mp4');
      await ff(['-ss', (d * 0.3).toFixed(2), '-i', R.file, '-t', String(LOOP_S), '-an', '-vf', sc, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', clip], 'reference clip');
      await fromClip(clip, out, 1.2);
      break;
    }
    case 'image':
      await ff(['-i', R.file, '-frames:v', '1', '-vf', `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x0d0e11`, ...JPG, out.still], 'library image still');
      break;
    case 'posters': {
      const sc = `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x0d0e11,setsar=1`;
      await ff(['-i', R.files[0], '-frames:v', '1', '-vf', sc, ...JPG, out.still], 'motus still');
      if (out.loop) {
        const ins = R.files.flatMap((f) => ['-loop', '1', '-framerate', '25', '-t', '1', '-i', f]);
        const f = R.files.map((_, i) => `[${i}:v]${sc},scale=360:640,format=yuv420p[p${i}]`).join(';') + ';' + R.files.map((_, i) => `[p${i}]`).join('') + `concat=n=${R.files.length}:v=1:a=0[v]`;
        await ff([...ins, '-filter_complex', f, '-map', '[v]', ...LOOP_ENC, out.loop], 'motus loop');
      }
      break;
    }
    case 'look': {
      const { LOOKS, GRADE_DEFAULTS, gradeFn, buildLut, toCube } = await import('../gfx/lut-core.js'); void LOOKS;
      await fsp.writeFile(path.join(tmp, 'look.cube'), toCube(buildLut(gradeFn({ ...GRADE_DEFAULTS, look: R.look }, null, null), 33), 33, `Benefic ${R.look}`));
      await ff(['-ss', String(BASE_T + 1.5), '-i', CUT, '-frames:v', '1', '-vf', `scale=${W}:${H}:in_color_matrix=bt709,format=rgb24,lut3d=file=look.cube:interp=trilinear,scale=out_color_matrix=bt709`, ...JPG, out.still], 'colour look', { cwd: tmp });
      break;
    }
    case 'finish': {
      const { finishSettings, finishRgb, finishYuv } = await import('./finish.mjs');
      const fin = finishSettings({ finish: R.preset });
      const S = { f: [`[0:v]scale=${W}:${H}:in_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=rgb24[fin0]`], inputs: ['-i', await C.base()], cur: '[fin0]', idx: 1 };
      await finishRgb(S, fin, W, H, 25, tmp);
      S.f.push(`${S.cur}scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p${finishYuv(fin, W)}[v]`);
      const clip = path.join(tmp, 'clip.mp4');
      await ff([...S.inputs, '-filter_complex', S.f.join(';'), '-map', '[v]', '-t', String(LOOP_S), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', clip], 'finishing look', { cwd: tmp });
      await fromClip(clip, out, 1.5);
      break;
    }
    case 'transition': {
      const { TRANSITIONS, renderWindow } = await import('./transitions.mjs');
      const def = TRANSITIONS[R.type], d = Math.max(4, Math.round(Math.max(def.dur, 0.5) * 25)), lead = 1.0;
      const [TA, TB] = process.env.BENEFIC_LIBRARY_JOB ? [1, 9] : [8, 60];   // a short demo source (16 s) has no second 60
      const win = path.join(tmp, 'win.mp4'), enc = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p'];
      const vf = `scale=${W}:${H},fps=25,`;
      await renderWindow({ inA: ['-ss', (TA + lead).toFixed(3), '-i', CUT], inB: ['-ss', String(TB), '-i', CUT], vfA: vf, vfB: vf, tx: { join: 1, x: def.x, ease: def.ease, d }, fps: 25, fpsStr: '25', out: win, venc: enc, tags: [] });
      const tail = LOOP_S - lead - d / 25;
      const clip = path.join(tmp, 'clip.mp4');
      await ff(['-ss', String(TA), '-t', String(lead), '-i', CUT, '-i', win, '-ss', (TB + d / 25).toFixed(3), '-t', tail.toFixed(3), '-i', CUT, '-filter_complex',
        `[0:v]scale=${W}:${H},fps=25,setsar=1,format=yuv420p[a];[1:v]scale=${W}:${H},fps=25,setsar=1,format=yuv420p[w];[2:v]scale=${W}:${H},fps=25,setsar=1,format=yuv420p[b];[a][w][b]concat=n=3:v=1:a=0[v]`,
        '-map', '[v]', '-an', ...enc, clip], 'transition clip');
      await fromClip(clip, out, lead + (d / 25) * 0.5);
      break;
    }
    case 'move': {
      const { movesFilter } = await import('./moves.mjs');
      await C.base();
      const fc = faceCentre(C.Frel, 0, LOOP_S);
      const m = { punch: { kind: 'punch', from: 0.9, to: 2.4, scale: 1.12 }, push: { kind: 'push', from: 0.4, to: 3.0, scale: 1.15 }, drift: { kind: 'drift', from: 0, to: 3.0, scale: 1.06 } }[R.move];
      const vf = movesFilter([{ ...m, cx: +fc.x.toFixed(4), cy: +fc.y.toFixed(4) }], W, H, 25);
      const clip = path.join(tmp, 'clip.mp4');
      await ff(['-i', C.baseFile, '-vf', `${vf},format=yuv420p`, '-t', String(LOOP_S), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', clip], 'move clip');
      await fromClip(clip, out, R.move === 'punch' ? 1.6 : 2.6);
      break;
    }
    case 'broll': {
      const { conformInsert, brollGraph } = await import('./moves.mjs');
      const base = await C.base();
      const ins = { id: 'I1', on: 0.8, off: 2.4, file: BROLL, in: 3, layout: R.layout, match: true };
      const conf = path.join(tmp, 'I1.mp4');
      await conformInsert(ins, base, W, H, 25, conf);
      const S = { f: [], inputs: ['-i', base], cur: '[0:v]', idx: 1 };
      brollGraph(S, [ins], { I1: conf }, W, H, C.Frel);
      const clip = path.join(tmp, 'clip.mp4');
      await ff([...S.inputs, '-filter_complex', `${S.f.join(';')};${S.cur}format=yuv420p[v]`, '-map', '[v]', '-t', String(LOOP_S), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', clip], 'B-roll clip');
      await fromClip(clip, out, 1.6);
      break;
    }
    case 'background': {
      const { backgroundGraph } = await import('./matte.mjs');
      const matte = path.join(SRC_JOB, 'gfx', 'matte', 'BG1.mkv'), mm = await readJSON(path.join(SRC_JOB, 'gfx', 'matte', 'BG1.json'));
      if (!exists(matte) || !mm) throw new BeneficError('No matte to preview the background with (projects/_m15-gfx/gfx/matte/BG1.mkv)', 'Rebuild _m15-gfx graphics (benefic gfx _m15-gfx) to make its matte.');
      const t0 = mm.a / 25 - 0.5, from = 0.5, to = (mm.b + 1) / 25 - t0;
      let image = null;
      if (R.effect === 'swap') { image = path.join(tmp, 'swap.png'); await ff(['-ss', '3.5', '-i', BROLL, '-frames:v', '1', '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, image], 'swap image'); }
      const S = { f: [], inputs: ['-ss', t0.toFixed(3), '-t', String(Math.min(LOOP_S, to + 0.5)), '-i', CUT], cur: '[0:v]', idx: 1 };
      backgroundGraph(S, [{ from, to, effect: R.effect, image, amount: R.effect === 'dim' ? 0.55 : undefined }], { BG1: matte }, W, H, 25);
      const clip = path.join(tmp, 'clip.mp4');
      await ff([...S.inputs, '-filter_complex', `${S.f.join(';')};${S.cur}format=yuv420p[v]`, '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', clip], 'background clip');
      await fromClip(clip, out, from + (to - from) / 2);
      break;
    }
    case 'behind': {
      const { behindGraph } = await import('./matte.mjs');
      const matte = path.join(SRC_JOB, 'gfx', 'matte', 'B01.mkv'), mm = await readJSON(path.join(SRC_JOB, 'gfx', 'matte', 'B01.json'));
      if (!exists(matte) || !mm) throw new BeneficError('No matte to preview words-behind with (projects/_m15-gfx/gfx/matte/B01.mkv)', 'Rebuild _m15-gfx graphics to make its matte.');
      await C.base();
      const t0 = mm.a / 25, dur = Math.min(LOOP_S, (mm.b - mm.a + 1) / 25);
      const Fb = { frames: C.F.frames.map((f) => ({ ...f, t: f.t - t0 })) }; const keep = C.Frel; C.Frel = Fb;
      const g = await graphicOf(C, 'word', false, [['FOCUS', 0.3]], { layout: 'behind', behind: true }, dur);
      C.Frel = keep;
      const s = await shoot(C, bundle(await designFor(), { graphics: [g] }), { mode: 'beat', beat: 'G1' }, tmp);
      warn.push(...s.errors);
      const S = { f: ['[0:v]split=2[base0][base1]', `[1:v]format=rgba[gf]`, '[base0][gf]overlay=0:0:shortest=1[g0]'], inputs: ['-ss', t0.toFixed(3), '-t', dur.toFixed(3), '-i', CUT, '-framerate', String(GFPS), '-i', path.join(tmp, 'f%03d.png')], cur: '[g0]', idx: 2 };
      behindGraph(S, { on: 0, off: dur }, '[base1]', matte, 25);
      const clip = path.join(tmp, 'clip.mp4');
      await ff([...S.inputs, '-filter_complex', `${S.f.join(';')};${S.cur}format=yuv420p[v]`, '-map', '[v]', '-an', '-r', '25', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', clip], 'behind clip');
      await fromClip(clip, out, Math.min(dur - 0.2, s.holdT + 0.3));
      break;
    }
    case 'sound':
      await ff(['-i', R.file, '-filter_complex', `color=c=0x121317:s=${W}x${H}:d=1[bg];[0:a]aformat=channel_layouts=mono,showwavespic=s=${W - 60}x260:colors=0xb6f067:scale=sqrt[w];[bg][w]overlay=30:(main_h-overlay_h)/2[v]`, '-map', '[v]', '-frames:v', '1', ...JPG, out.still], 'waveform');
      break;
    default: throw new Error(`unknown preview kind ${R.kind}`);
  }
  await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
  return warn;
}

const LOOPED = new Set(['sample', 'motusclip', 'gfx', 'caption', 'posters', 'finish', 'transition', 'move', 'broll', 'background', 'behind', 'refclip']);

/** Build (or refresh) the catalog + previews. */
export async function libraryBuild({ force = false, only = null, sheet = true } = {}) {
  const t0 = Date.now();
  const free = fs.statfsSync(ROOT); const freeB = free.bavail * free.bsize;
  if (freeB < MIN_FREE) throw new BeneficError(`Only ${(freeB / 1024 ** 3).toFixed(1)} GB free on the drive`, 'Free some space on Z: (at least 3 GB) and run benefic library again.');
  await ensureDir(PREV_DIR);
  const tmp = await ensureDir(path.join(PATHS.tmp || path.join(ROOT, '.cache', 'tmp'), 'library-build'));
  const old = (await readJSON(path.join(LIB_DIR, 'library.json'))) || { items: [] };
  const prev = new Map(old.items.map((x) => [x.id, x]));
  const items = await collect();
  const srcKey = statKey(CUT);
  const C = new Ctx(tmp);
  const rendered = [], reused = [], failed = [];
  try {
    for (const it of items) {
      const hash = sha(VERSION, it.render, srcKey, it.what);
      const out = { still: path.join(PREV_DIR, `${it.id}.jpg`), loop: LOOPED.has(it.render.kind) ? path.join(PREV_DIR, `${it.id}.mp4`) : null };
      const p = prev.get(it.id);
      const want = !only || only.includes(it.id) || only.includes(it.type);
      let stamp = hash;   // BE1 low: an item left out by --only (or a failed render) keeps its old hash, so the next run redoes it
      if (!force && p?.hash === hash && exists(out.still) && (!out.loop || exists(out.loop))) { reused.push(it.id); it.warn = p.warn; }
      else if (!want) { reused.push(it.id); it.warn = p?.warn; stamp = p?.hash ?? null; }
      else {
        log(`  preview ${it.id}…`);
        try { const w = await renderItem(C, it, out); if (w.length) it.warn = w; rendered.push(it.id); }
        catch (e) { failed.push({ id: it.id, error: e.message.split('\n')[0] }); it.warn = [e.message.split('\n')[0]]; log(`  ! ${it.id}: ${e.message.split('\n')[0]}`); stamp = null; }
      }
      it.hash = stamp;
      it.preview = { still: exists(out.still) ? `previews/${it.id}.jpg` : null, loop: out.loop && exists(out.loop) ? `previews/${it.id}.mp4` : null, audio: it.audio || null };
      delete it.render; delete it.audio;
    }
  } finally { C.close(); }
  // previews of items that no longer exist
  const keepF = new Set(items.flatMap((x) => [x.preview.still, x.preview.loop].filter(Boolean).map((f) => path.basename(f))));
  for (const f of await fsp.readdir(PREV_DIR)) if (!keepF.has(f)) await fsp.rm(path.join(PREV_DIR, f), { force: true });
  let bytes = 0; for (const f of await fsp.readdir(PREV_DIR)) bytes += fs.statSync(path.join(PREV_DIR, f)).size;
  const count = (k) => Object.fromEntries([...new Set(items.map((x) => x[k]))].map((v) => [v, items.filter((x) => x[k] === v).length]));
  const lib = { _about: 'Benefic effects library (generated by benefic library; do not edit by hand). Previews in previews/.', version: VERSION, at: new Date().toISOString(),
    frame: { job: SRC_NAME, at: BASE_T }, sources: SOURCES, types: TYPES, counts: { items: items.length, bySource: count('source'), byType: count('type'), bytes }, items };
  await writeJSON(path.join(LIB_DIR, 'library.json'), lib);
  let sheets = [];
  if (sheet) sheets = await contactSheets(items, tmp);
  return { file: path.join(LIB_DIR, 'library.json'), items: items.length, rendered, reused: reused.length, failed, bytes, counts: lib.counts, sheets, seconds: Math.round((Date.now() - t0) / 1000) };
}

/** Contact sheets of every still (6 × 4 per sheet, 180 px tiles) in .cache/tmp/library-build/sheet-N.jpg, to look at. */
async function contactSheets(items, tmp) {
  const stills = items.filter((x) => x.preview.still).map((x) => path.join(LIB_DIR, x.preview.still));
  const out = [];
  for (let i = 0, n = 1; i < stills.length; i += 24, n++) {
    const part = stills.slice(i, i + 24), file = path.join(tmp, `sheet-${n}.jpg`);
    const f = part.map((_, k) => `[${k}:v]scale=180:320:force_original_aspect_ratio=decrease,pad=180:320:(ow-iw)/2:(oh-ih)/2:color=0x222222,setsar=1,format=yuv420p[s${k}]`).join(';') + ';' + part.map((_, k) => `[s${k}]`).join('') + `concat=n=${part.length}:v=1:a=0,tile=8x3:padding=4:color=0x444444[v]`;
    await ff([...part.flatMap((p) => ['-i', p]), '-filter_complex', f, '-map', '[v]', '-frames:v', '1', ...JPG, file], 'contact sheet');
    out.push(file);
  }
  return out;
}

/** The catalog for the Studio (null when not built yet). */
export async function libraryCatalog() { return readJSON(path.join(LIB_DIR, 'library.json')); }
