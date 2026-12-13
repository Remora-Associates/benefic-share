# UI blueprint: Videohub and SnippStudio, for Benefic Studio

Nothing was modified, created, run or installed. Four sub-agents read the sources and I merged their reports. Paths:
- VH = `Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\tensaikunai\Videohub-main\Videohub-main\ui\`
- SS = `Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\tensaikunai\SnippStudio-main\SnippStudio-main\src\renderer\src\`
- Citations are `file:line` inside those roots. `s:` means `VH style.css`, `r:` means `VH review.css`.

Both apps are dark-only, with the same lime accent `#B6F067`. SnippStudio borrowed it from Videohub. No light theme exists in either.

## Screenshots to view

Videohub, in `...\Videohub-main\Videohub-main\docs\screenshots\`:
- `films.png` is the Films home (current UI).
- `now.png` is the Now page (current UI).
- `plan.png` is the Plan tab (current UI).
- `files.png` is the Files tab (current UI).
- `skills.png` is the Skills page (current UI).
- `agent-drawer.png` is the right drawer over Plan (current UI).
- `review-notes.png` is the best Review reference: tool rail, stage, transport, multi-track timeline, notes tab.
- `review-live-preview.png` was not opened by any agent.
- `projects.png` and `renders.png` are STALE. They show an old orange-accent UI with a 210px labelled sidebar. Do not use them as a visual reference.

SnippStudio:
- `...\SnippStudio-main\SnippStudio-main\docs\images\editor.png` (1920x1080) and `editor-tr.png` (Turkish version).
- `editor.png` is an OLDER build than the code. It shows Media/Library tabs, a coral playhead and a darker-green Export button. Use it for density and mood only. The code has a 64px category rail, a `--text`-coloured playhead and lime.
- Icons: `...\SnippStudio-main\SnippStudio-main\build\icon-1024.png`, `build\icon.png`, `build\snipp-file.png`.

---
# PART 1: VIDEOHUB

## 1.1 Design tokens (`s:4-35`, all in `:root`)

**Surfaces**

| Variable | Value | Used for |
|---|---|---|
| `--bg` | `#08090b` | window ground |
| `--s0` | `#0d0e11` | rail, topbar, sticky bar, inset code |
| `--s1` | `#121317` | panels, cards, inputs |
| `--s2` | `#17181d` | raised or hover |
| `--s3` | `#1d1f25` | button default |
| `--s4` | `#25272e` | button hover, active tab, tracks |

**Lines**
- `--line #22242a`
- `--line2 #2d3038`
- `--line3 #3a3d47`

**Text**
- `--t1 #eceef1`
- `--t2 #a7abb4`
- `--t3 #70747e`
- `--t4 #4d515a`

**Accent**
- `--accent #b6f067`
- `--accent-hi #c9f78a`
- `--accent-ink #142208` (text on lime)
- `--accent-a rgba(182,240,103,.12)`
- `--accent-b rgba(182,240,103,.28)`
- `--navy #27384e` and `--navy-deep #101824` (logo only)

**State colours**

| State | Colour | Tint |
|---|---|---|
| work (blue) | `#7fa8ff` | `rgba(127,168,255,.13)` |
| wait (amber) | `#f3b54a` | `rgba(243,181,74,.13)` |
| idle (grey) | `#8d919b` | `rgba(141,145,155,.12)` |
| chg (coral/red) | `#f2836b` | `rgba(242,131,107,.13)` |
| ok (lime) | `#b6f067` | `rgba(182,240,103,.12)` |
| violet | `#b79cff` | `rgba(183,156,255,.13)` |

**Type and shape (`s:21-25`)**
- `--font: Inter, "Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, sans-serif`
- `--mono: "Cascadia Mono", "JetBrains Mono", "SF Mono", Consolas, monospace`
- Radii: `--r1 5px; --r2 7px; --r3 10px; --r4 14px`
- `--shadow: 0 10px 30px rgba(0,0,0,.45), 0 1px 0 rgba(255,255,255,.03) inset`
- `--ease: cubic-bezier(.2,.7,.2,1); --dur: 170ms`
- There is no spacing token scale. Gaps are hard-coded at 6, 8, 10, 12, 14, 16 and 18px.
- Legacy aliases at `s:28-34`: `--panel`, `--card`, `--border`, `--text`, `--muted`, `--green`, `--red`, `--blue`, `--yellow` and others.

**Base type**
- Body: `13.5px/1.45`, antialiased.
- `h1`: 24px, 700, letter-spacing -.02em (`s:143`).
- `h2`: 11.5px uppercase, letter-spacing .07em, colour t3, weight 650 (`s:144`).
- Labels: 10.5px uppercase, weight 650.
- `.mono`: 12px, tabular-nums.
- Selection colour is `--accent-b`.
- `:focus-visible` is a 2px accent outline, offset 2px (`s:48`).
- Scrollbar (`s:44-47`): 10px, thumb `--s4` with a 3px transparent border, thumb hover `--line3`.

**Z-index**
- toast 50 (raised to 60 at `r:23`)
- modal-bg and scrim 40
- drawer 41
- downbar 70
- `.rv2-pop` 75
- `.vh-tip` 9999

**Keyframes (`s:54-56`)**
- `spin`: 1.1s linear infinite.
- `rise`: opacity 0 and translateY(4px) to none, at `--dur`. Used on pages, toasts and modals.
- `pulse`: opacity 1 to .45 to 1, 1.6s.
- `prefers-reduced-motion` zeroes all animation (`s:342`).

**Transitions**
- Buttons: background, border-color and color at 170ms.
- Drawer: `transform .2s`.
- Scrim: `opacity .18s`.
- Bars: width `.3s` to `.5s`.

**Hard-coded colours that matter**
- Toast is a light card: `#f0f1f3` background, `#121316` text (`s:237`).
- Tooltip is the same light bubble (`r:383`).
- Error toast and downbar: `#3a1d19` with a `--chg` border.
- Thumbnail well: `#050607`.
- Modal overlay: `rgba(4,5,7,.6)`. Scrim: `rgba(4,5,7,.55)`.
- Review stage background: `radial-gradient(ellipse at 50% 45%, #15171c 0%, #0b0c0e 70%)` (`r:93`).
- Play button: `--t1` background with a `#0b0c0e` icon.
- Agent glyph colours (`icons.js:117-120`): claude `#e08a5f`, codex `#e8eaee`, opencode `#9fd3ff`.

**Icons**
- `icons.js` has about 90 inline SVG stroke icons on a 24 grid. Stroke is 1.7, round caps and joins, 16px (`.i`).
- There are no emoji icons.

## 1.2 Layout, screens, navigation

**App frame (`s:88-139`)**
- `.app` is a grid of `64px minmax(0,1fr)` at 100vh.
- The left rail is 64px, `--s0`, with a 1px right line. Buttons are 54px wide, with a 19px icon over a 10.5px label.
  - The active button has a `--s3` background, a lime icon and a 3px lime bar at `left:-5px`.
  - Rail badges are 17px circles: amber by default, `.info` blue, `.new` lime.
- Rail order: Films, Now, Skills, Renders, Cleanup, separator, "last film" shortcut (22x30 thumbnail, title cut to 8 characters, open-notes badge), then Settings pinned at the bottom.
- `.shell` has rows `52px auto 1fr`: topbar, notice banner, main.
- The topbar (`s:110`) holds:
  - the page title (14px/650), or on a film page the film title block (22x32 thumbnail);
  - a film tab group with Review, Plan (amber "OK?" count) and Files (lime count);
  - a "Film details" ghost button;
  - a spacer;
  - the agent pill (36px tall pill, spinner when working);
  - the protection chip "RAM X GB free" (30px);
  - the page-actions slot.
- Film tab group: `--s0` well, 1px line, radius 10, padding 3px. Each tab is 30px high with a 7px radius. The active tab is `--s4` with a lime icon.
- Pages scroll inside `.main` with padding `26px 32px 60px`, max-width 1500px, and the `rise` animation.
- The editor (Review) page uses `.main-editor` (overflow hidden), padding 10px, no animation.
- The banner strip is amber-tinted with a bottom border `rgba(243,181,74,.35)`; the `.done` variant is green. It takes no room when empty.
- Navigation is a hash router, `#/name/args`:
  - `#/` Films
  - `#/now`
  - `#/skills[/agent/name]`
  - `#/renders`
  - `#/outputs`
  - `#/disk[/leftovers]`
  - `#/settings`
  - `#/p/<id>` film details
  - `#/review/<id>/<file|~live>?t=&n=`
  - `#/plan/<id>`
  - `#/files/<id>[/finish]`
- Route map is at `app.js:179`.

**Films (home)**
- A heading with a sub line, a 260px search pill, a Rescan button, and stat tiles.
- A "Recent renders" section, then filter selects (status, type, folder, sort).
- Card grid: `repeat(auto-fill,minmax(250px,1fr))`, gap 16px.
- Film card:
  - Radius 14px, `--s1`, 1px line. Hover lifts 2px with border `--line3`.
  - Thumbnail is 16:10 on `#050607`, the image set with `contain` over a blurred copy of itself (`blur(18px) brightness(.5)`).
  - Overlays: status pill top-left, amber notes chip top-right, mono duration bottom-right, a lime "Live" tag, and a 46px play circle on hover.
  - A 3px "bloat" bar sits at the card bottom.
  - The current film has a lime border at .35 alpha.

**Now**
- Sections: Working, Waiting for you, Finished recently, Renders.
- Cards: `repeat(auto-fill,minmax(340px,1fr))`.
- Each now-card has a 3px coloured left-stripe box (blue working, amber waiting, grey idle) with a "DOING NOW" kicker and a 3px progress bar. It also has lime mono skill chips.
- Render queue rows: grid `34px | 1fr | minmax(180px,260px)`, with a 5px bar.

**Film details**
- Grid `minmax(0,1fr) 340px`, collapsing to one column at 980px.
- Main column: versions table, notes table, render history.
- Side column (sticky): a Film panel with a status select and key/value grid, and a Disk panel with a stacked colour bar.

**Plan**
- Scene cards: `repeat(auto-fill,minmax(290px,1fr))` (250px when landscape).
- A card has a 16:9 frame (or a 66px 9:16 frame in portrait) with a dashed "NOT BUILT YET" placeholder, a mono scene number, a badge, a title and a narration quote.
- Selected card: lime border and ring. Changes-requested: coral. Approved: green ring.
- When a scene is selected, a 320px sticky side panel opens: `minmax(0,1fr) 320px`.
- The head has a lime "Approve plan" button.

**Files**
- Max-width 1080px. A summary panel with a 6px stacked bar by group.
- Collapsible groups; open state is stored in `localStorage vh-files-open`.
- Rows are grid `16px | 1fr | auto | auto | 24px`, mono 11.5px, with a lime "changed" chip.
- Group colours (`files.js:10-18`): source `--work`, voice `--violet`, images `--wait`, renders `--ok`, generated `#5f7f9e`, other `--t4`, leftovers `--chg`.

**Skills**
- Grid `320px | 1fr`.
- The left list shows skill cards with a lime inset bar when active.
- The right side has a header card, a file tree (250px), and a Markdown viewer that is read-only (mono headings, lime bullets).

**Renders and Cleanup**
- Renders: 4 tiles (protection, free RAM, CPU limit, running); a table of live renders with progress, elapsed, ETA, CPU, RAM and Slow/Stop buttons; preset buttons Full power, Balanced and Quiet; output cards; history.
- Cleanup: a stacked disk bar, preset buttons, a per-project table, and a sticky bottom bar (`--s0`, padding 12px 32px) with "N items selected · frees X".

**Settings**
- A vertical stack of h2 sections: render protection, hidden projects, agent name, watched folders, tools and others.

**Agent drawer (`drawer.js`)**
- Right-fixed, 440px wide (max 92vw), `--s1`, shadow `-20px 0 50px rgba(0,0,0,.5)`, slides in with `translateX(100%)` to none over .2s.
- A 52px header, and a body column with gap 14px.
- Body contents:
  - an avatar (38px) with a status dot;
  - skill and film chips;
  - a "DOING NOW" box;
  - an amber-gradient question card (`.qcard`, border `rgba(243,181,74,.35)`) with option buttons: grid `repeat(auto-fit,minmax(110px,1fr))`, hover lime border with a 1px lift, selected lime fill, a "Suggested" tag, and a Send button;
  - a plan summary;
  - a steps timeline (20px dots);
  - recent actions.
- A scrim (`rgba(4,5,7,.55)`) sits behind it.

## 1.3 Shell components

**Buttons (`s:59-77`)**
- Default: `--s3` background, 1px `--line2`, radius 7, padding 6px 12px, weight 500.
- Hover: `--s4` and `--line3`. Active: translateY(1px). Disabled: opacity .45.
- `.primary`: lime background, ink `#142208`, weight 650, hover `--accent-hi`.
- `.danger`: coral text, border `rgba(242,131,107,.35)`, fill `--chg-a`.
- `.ghost`: transparent, hover `--s3`.
- `.sm`: padding 4px 10px, 12.5px.
- `.icon-btn`: 30px square.

**Inputs (`s:78-85`)**
- `--s1` background, 1px `--line2`, radius 7, padding 6px 10px. Focus border is `--accent`.
- Checkboxes, radios and ranges use a lime `accent-color`.
- The search is a 34px pill that gets a lime border on focus-within.
- Toggle switch: a 28x16 track; on state has a lime border, `--accent-a` fill and a lime knob.

**Pills and badges (`s:156-164`)**
- 21px high, radius 11, 11.5px/600, 1px `--line3`. Each has an icon plus a word, never colour alone.
- Colour meanings: blue = in progress, amber = review/open, coral = revision, lime = approved/final, violet = published, grey = done.

**Tiles**
- Grid `repeat(auto-fit,minmax(160px,1fr))`, `--s1`, 1px `--line`, radius 10. Label 11.5px t3, value 20px/650.

**Panels, tables, empty states**
- Panel: `--s1`, `--line`, radius 10, padding 14px 16px.
- Tables: 13px, header 10.5px uppercase, row hover `--s2`.
- Empty box: dashed `--line2`, padding 30px.

**Progress**
- 5px bar on a `--s4` track with a lime fill; `.done` is green.

**Toasts**
- Bottom-right, a light `#f0f1f3` card, radius 10, max 420px.
- Durations: 4s normal, 7s error, 15s for "render finished".

**Modals**
- `min(560px,92vw)`, radius 14, padding 20px 22px.
- The finish dialog is 900px wide.

**Review-only components** (`r:`)
- Segmented control `.segs`: `--s0`, radius 9, padding 2, active `--s4`.
- Popovers `.rv2-pop`: `--s2`, `--line3`, radius 10, shadow `0 8px 28px rgba(0,0,0,.5)`.

**Responsive breakpoints:** 1280, 1180, 1100, 1000, 980 and 760px.

## 1.4 Review screen (the editor)

**Grid `.rv2` (`r:7-10`)**
```
columns: auto  minmax(0,1fr)  8px  var(--side-w,340px)
rows:    auto  minmax(0,1fr)  6px  var(--dock-h,262px)
areas:  "top   top   xsplit side"
        "tools stage xsplit side"
        "ysplit ysplit xsplit side"
        "dock  dock  xsplit side"
gap 6px
```
- The side panel runs the full height. The timeline dock sits under the tool rail and stage only.

**Splitters (`dock.js:23-51`, `r:78-87`)**
- Dock height: default `clamp(200, 38% of window height, 420)`, min 120, stored in `vh-dock-h`.
- Side width: default 300 below a 1500px window, else 340. Min 260, max 560. Stored in `vh-side-w`.
- Double-click resets. The handle is a 2px `--line3` bar that turns lime and lengthens on hover or drag.

**Top bar (`r:11-18`)**
- A one-line flex row, min-height 40, `--s1`, radius 10.
- Contents: file select, compare select, segmented control (Side by side / Wipe / Difference), "Watch only the changes", editor buttons (Scene, 2D, Scan), Reload, Folder, status pill, Help and "⋯".
- `fitRow` (`dock.js:73-132`) collapses children into a "⋯" popover by `data-pri`, lowest first. Priorities are set at `review.js:168-171`.
- The transport uses the same collapse mechanism.

**Tool rail (`r:25-37`)**
- 54px wide, vertical. Each button is 48px wide with an icon and a 9.5px label.
- Order: Note(V), Pen(P), Arrow(A), Box(R), Circle(E), Text(T), Marker(M), Eraser(X), colour, undo, redo.
- Colours: `#ff4d4d #ffb02e #3ee089 #5aa9ff #ffffff`. Widths: `[1,2,3.5]` (`shapes.js:2-3`).

**Stage**
- A column: wait-line, tip bar, view, transport. The view has the radial gradient, radius 10, and a frame with a 1px white .06 ring and an `0 18px 50px rgba(0,0,0,.6)` shadow.
- Picture zoom overlay at bottom-right: `rgba(10,11,13,.78)` with blur.

**Side panel (`r:58-76`)**
- A 42px tab strip, a body, and a pinned footer with a 38px primary "Send to Claude (N)" button.
- Tabs: Notes, Sounds, Selected sound, plus editor tabs. The active tab has a 2px lime underline. The badge is amber. The last tab is stored in `vh-side-tab`.

**Transport (`transport.js`)**
- 44px high. Order: ⏮, -5s, frame back, **Play**, frame forward, +5s, ⏭, timecode, speed select, shuttle badge, I/O group, spacer, zoom group, "+ Add note", CC, mute, volume, camera, fullscreen, "⋯".
- Play is a 36px circle, `--t1` background with a dark icon, hover scale 1.04.
- The timecode button reads `m:ss.cc · frame N · chunk K` in mono 12.5px.
  - Click or G turns it into a 230px input.
  - Input forms accepted: `1:23.45`, `1:23:12`, `83.4`, `k1234`, `f1234`, `#1234`, `+2`, `-0.5`, `+10f`, `-3k` (`transport.js:9-29`).
- Speeds are `[0.1, 0.25, 0.5, 1, 1.5, 2]`.
- I/O group:
  - Range info reads "frame a → b · X.XX s".
  - Range styling is yellow `#ffd83d`.
- Zoom group:
  - − / slider 0-100 / + / All / follow pin.
  - Slider maps `span = dur·(2/dur)^(v/100)`. The ± buttons scale by 1.6.
- Shuttle J/K/L: forward steps through `[1,2,4,8]`. Reverse is done by seeking every frame and has no sound.

**Timeline (canvas-drawn; `timeline.js`, `tracks.js`, `tlview.js`)**
- Row header column is `--tl-head-w:128px`, or 176px when the mixer is attached.
- Row heights and colours:

| Row | Height | Colour |
|---|---|---|
| Picture | 40 | `#8f8f9a` (film strip) |
| Film audio | 26 | `#9aa0b0` |
| Scenes | 24 | `#5a78b0` |
| Notes | 20 | `#e6c14d` |
| Text | 22 | `#609cff` |
| Voice / Music / SFX stems | 30 | `#46c480` / `#5f8fe0` / `#c9a86a` |
| Extra stems | 26 | `#a98ad8` |
| Effects cue | 20 | `#f08a3c` |
| Added music / added effects lanes | 26 per lane, up to 8 lanes | music `#274a86`, sfx `#6d5330` |

- Clicking a row name collapses it to 14px (`vh-tl-rows`).
- Row stripes alternate `#17181e` / `#14151a`; canvas background `#16171c`.
- Row header: a 3px colour bar, name 12px/600, M and S buttons 26x24, and a level chip.
  - Level chip: drag ±1% per pixel (Shift = 0.2×), wheel ±5%, double-click resets.
  - Level range 0 to 2.
- Ruler: 24px high, background `#121318`, ticks `#4a4d58`, labels `#8c8f9a` 10px.
  - Tick step is the first value from `[1/f,2/f,5/f,10/f,.5,1,2,5,10,15,30,60,120,300,600,1200]` with at least 80px between labels.
  - Chunk marks are `rgba(140,200,255,.55)`.
  - Changed ranges are a 4px band `rgba(96,156,255,.45)`.
  - I/O range band is `rgba(255,216,61,.12)` with yellow diamonds.
- Playhead is `#ff5c6c`, 2px, with a flag. Hover line is `rgba(255,255,255,.35)`.
- Notes row: dots coloured by status; markers within 14px merge into a count pill; range notes draw a 3px bar.
- Scenes row: blocks coloured from an 8-colour palette hashed by scene `set` name. Click jumps to scene start; Shift+click sets the range to that scene.
- Added-sound clips:
  - Trim edge 8px; fade squares 12px (shown for clips 70px or wider).
  - Selected stroke `#25d0c2`.
  - Move snap 8px against the playhead, 0, scene starts, other clip edges and cues. Trim and duck edges snap at 12px. A teal guide line shows the snap.
  - Shift disables snapping. Alt+drag copies.
  - Auto-pan within 40px of the canvas edge, up to 18px per frame.
- Music duck bands: a dark band with yellow ramps.
- Zoom and pan:
  - Minimum span 2s.
  - Ctrl+wheel zooms at the pointer (×1.25 per notch). A plain wheel on the ruler also zooms.
  - Shift+wheel or a sideways swipe pans. A plain wheel on the rows scrolls vertically.
  - Double-click shows the whole film.
  - Follow mode (`vh-tl-follow`, default on) pages the view when the playhead leaves it.
  - Overview bar is 12px: drag the window to pan, drag an edge to zoom.
- Hover tip: a 170px bubble with a 160px filmstrip thumbnail plus timecode.
- Waveforms come from `/api/media/peaks`, an Int8Array of min/max pairs. They are drawn with a sqrt amplitude scale and cached per view.

**On-video notes (`review.js:594-741`)**
- A canvas overlay stores coordinates in 0-1 space.
- Tools: note pin, pen, arrow, box, circle, text, marker, eraser.
- Click with the cursor freezes the frame and opens a 270px quick box beside the pin (amber border, `rgba(23,24,29,.96)`).
  - Enter saves and resumes playback if it was playing.
  - Shift+Enter is a newline.
  - Esc cancels.
  - Space on an empty box cancels and plays.
  - ←/→ on an empty box steps a frame.
- Saves are optimistic: the note appears at once; frame pictures are cut later by the server and filled in over SSE.
- Failed saves restore the draft or park it.

**Notes list and states**
- Statuses and colours: open `#e6c14d`, claude `#f08a3c`, fixed `#46c480`, approved `#3a7d58`, reopened `#e85454`.
- Lifecycle: open → claude → fixed → approved, or reopened (`server/notes.js:2`).
- Composer: amber border, kind chips (visual / timing / sound / text / general), range checkbox with frame inputs, textarea.
- Note card: `--s2`, 1px line (amber when selected), radius 10. It holds the id, timecode, status pill, text, a folded frame strip, an agent reply box and an actions row.
- "Send to <agent> (N)" posts `/notes/send`. The hint line says whether the agent is waiting.

**Review check tour (`review.js:838-886`)**
- A green bar "Check i/n" with Before ⇄ After (B), Approve (Y), "Still there…" (opens an input), ←/→ and Finish.
- Range notes play in a loop.

**Compare (`review.js:743-779`)**
- Side by side (an 8px gap).
- Wipe: a 2px white divider with a 26px circle handle, using `clip-path: inset(0 0 0 X%)`.
- Difference: a canvas with the `difference` composite, `brightness(4) contrast(1.4)`, redrawn every 120ms.
- "Watch only the changes" plays the changed ranges with 1s lead-in and 0.5s tail.

**Mixer and sound editor**
- Level edits are debounced 400ms to `PATCH /tweaks {soundOps}`.
- Web Audio plays the stems instantly while the real mix rebuilds in the background. Master is a compressor (threshold -1 dB, ratio 20).
- Apply queue: stems mode debounces 1.2s; studio mode only marks dirty and shows "Apply to film".
- "Selected sound" tab fields: start, level (0-200%), fade in/out (0-30s), trim, length, loop, mute, duplicate, remove.
- New clip defaults: music gain .35 with 1.5s fade in and 2s fade out; sfx gain .6.
- Library drag is `application/x-vh-sound`.

**Render button (`renderbtn.js`)**
- A lime "Render…" button opens a dialog `.rdialog` (min-width `min(520px,86vw)`).
- Dialog contents: mode radios (fixed parts / full film / quick preview), facts grid, workers / FPS / encoder selects, and a copy-to folder.
- It posts `/api/jobs`. The button then shows "Render queued", "Render NN% · M min", then back to "Render…".

**Live preview, scene/2D editors, auto-scan**
- The film is an iframe scaled with `transform: scale()`, with `pointer-events:none`. Clicks go to the overlay canvas.
- A hub `live-changed` event reloads it and returns to the same moment.
- Scene editor panel width 370px, Scan 400px, 2D 380px. Not read in full depth.

## 1.5 Keyboard (`review.js:978-1043`; help text `review.js:46-55`)

Keys are ignored while focus is in a textarea, select or text input.

| Key | Action |
|---|---|
| Space | Play/pause (fires on keyup). Space+drag pans a zoomed picture. |
| K | Stop the shuttle, else play/pause |
| J / L | Reverse / forward shuttle (1×,2×,4×,8× on repeat) |
| ← / → | 1 frame |
| Shift+← / → | ±5s |
| Home / End | Start / last frame |
| `[` / `]` | Speed down / up |
| I / O | Range start / end |
| Shift+I / Shift+O | Go to range start / end |
| `\` or Ctrl+L | Loop the range |
| `,` / `.` | Previous / next note |
| N | New note at this frame (or for the range) |
| G | Focus the timecode field |
| Z / Shift+Z | Timeline zoom to range or ±5s / fit |
| F | Fullscreen the editor |
| U | Mute |
| C | Captions |
| + or = / − / 0 / 1 | Picture zoom ×1.5 / ÷1.5 / fit / 100% |
| V P A R E T M X | Tools: cursor, pen, arrow, box, circle, text, marker, eraser |
| Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z | Undo / redo |
| Esc | Close help, else back to the cursor tool, else cancel an empty draft |
| ? / F1 / H | Help |
| Delete / Backspace | Remove the selected duck band or sound (when the timeline was the last pointer area) |
| Alt+← / → | Nudge the selected sound 1 frame (Shift = 10) |
| Y / B | During a fix check: approve / before-after |
| Ctrl+D | Duplicate (2D editor) |

- Other shortcuts in the shell:
  - `drawer.js:62` Esc closes the drawer (capture phase).
  - `drawer.js:63-71` Tab is trapped in the drawer.
  - `drawer.js:153` Ctrl/Cmd+Enter sends a question answer.
  - `plan.js:112` Enter/Space toggles a scene card.
  - `plan.js:130` Ctrl/Cmd+Enter sends a scene note.
  - `finish.js:52` Esc closes the finish modal.
- There are no global navigation shortcuts.
- The "area" (stage / timeline / side) comes from the last `pointerdown` and decides who gets Delete, Esc and Alt-arrows (`review.js:105-108`).
- There are no context menus in Review. Menus are popovers.
- Undo is one router over draw / clips / sound / scene / 2D with a tagged stack of up to 400. Ctrl+Z pops the newest tag that can undo.

## 1.6 Multi-project and multi-job

**UI**
- Only one film page is mounted at a time. Switching is by hash route.
  - Paths: Films grid, the rail "last film" shortcut (`vh-film`), or the topbar title.
- A single SSE stream, `/api/events` (`app.js:69`), drives everything. Pages subscribe with `onHubEvent(type, fn)`.
  - Event types: `renders`, `job`, `note`, `proxy`, `live-changed`, `channel`, `activity`, `scan`, `navigate`, `version`, `leftovers`, `clean`, `finish-list`, `skills`.
- If the stream drops, a red downbar appears after 4s, and the page reloads on reconnect.
- Rail badges show running renders, running agents and new outputs. The Now page lists agent sessions and renders. The Renders page lists active renders with a progress bar and controls.

**Server (`server/jobs.js`)**
- One render at a time by default (`maxParallelRenders: 1`, `server/config.js:69`, used at `jobs.js:138`). The code supports raising it. No UI for that was found.
- Job states: `queued → running → done | failed | cancelled`.
  - Phases: prepare / render / validate / concat / audio / register / done.
  - Persisted in `data/jobs.json` (last 200).
  - A custom command waits for approval.
- `create()` (`jobs.js:77-116`) returns 409 if that project already has a queued or running job. The check is repeated after the awaits.
- `pump()` (`jobs.js:132-146`) takes the next queued job and stops at the limit. It waits while a render started elsewhere is running (`busyElsewhere`, retry every 5s). A render paused for RAM only blocks the queue under 3000MB free.
- Locks: one `pumping` flag and an `executing` Set.
- Cancel (`jobs.js:407-414`): queued goes straight to cancelled; running gets `killTree` and chunk backups are restored.
- After a hub restart, running jobs are re-queued (`jobs.js:417-420`).
- Progress is parsed from the render script's stdout (`jobs.js:185-190`) and sent over SSE.
- Routes: `GET/POST /api/jobs`, `GET /api/jobs/:id?wait=N`, `POST /:id/cancel`, `POST /:id/approve`.
- Proxy (review copy) creation is a separate serial queue (`media.js:118-146`) that waits for renders.
- Note picture cutting is serialised (`notes.js:36-38`).
- Render guard (`guard.js`, 3s poll) slows renders when RAM is low.
- The hub exits after 2 minutes idle (`VIDEOHUB_IDLE_SEC`).
- Not read in depth: `server/activity.js`, `finish.js`, `scan.js`, `live.js`.

## 1.7 Videohub feel to preserve
- "The video is the brightest thing on screen": near-black greys, one lime accent, state colours used only for state.
- Never colour alone: every pill has an icon and a word.
- A fixed, no-scroll editor grid with two persisted splitters. Control rows never wrap; they collapse by priority into a "⋯" menu.
- Click the video, type, Enter. Notes save optimistically, and drafts are never lost.
- Frame-exact navigation: J/K/L, I/O loops, a typed-timecode field with 7 input forms, and `time · frame · chunk` display.
- The review loop is built around an agent: open → with agent → fixed → approved or reopened, plus a Before/After tour with Y and B.
- Light-coloured tooltips and toasts on a dark app give a strong contrast pop.
- One unified Ctrl+Z across drawing, sound, scene and 2D edits. Sound edits are audible instantly while the real mix rebuilds.
- Conservative job queue: one render at a time, one SSE stream drives every badge.

---
# PART 2: SNIPPSTUDIO (React renderer, `SS`)

## 2.1 Design tokens (`ui/tokens.css` unless stated)

**Greys (lines 22-31)**
- `--grey-0 #1C1C1E`, `-1 #222224`, `-2 #262628`, `-3 #363639`, `-4 #404044`, `-5 #4A4A50`, `-6 #5A5A62`, `-7 #B0B0B8`, `-8 #C6C6CE`, `-9 #F0F0F3`. No pure black or white.

**Surfaces**
- `--bg-well` = grey-1 (:35)
- `--bg-app` = grey-0 (:36)
- `--bg-panel` = grey-2 (:37)
- `--bg-raised` = grey-3 (:38)
- `--bg-hover` = grey-4 (:39)
- `--bg-stage` = `--bg-panel` (:231)
- `--bg-lane #2B2B2E` (:233)

**Lines and text**
- `--line` = grey-5, `--line-strong` = grey-6
- `--text` = grey-9, `--text-2` = grey-8, `--text-3` = grey-7

**Accent (lines 55-61)**
- `--accent #B6F067`
- `--accent-text #C9F78A`
- `--accent-soft #25301B`
- `--accent-line #4A6A2A`
- `--on-accent #142208`
- `--accent-press #9FD94F`

**Veils (no borders on buttons, by design)**
- `--fill-hover` = text 9% (:70)
- `--fill-strong` = 15% (:71)
- `--fill-press` = 5% (:72)
- `--fill-on` = 11% (:73)
- `--field` = 8% (:80)
- `--well` = bg-app 55% (:81)

**Agent (amber by default; per-program overrides at :267-294)**
- `--agent #F08A3C`
- `--agent-text #F7B07A`
- `--agent-soft #2B1A0E`
- `--agent-line #6A3A16`
- `--on-agent #241004`
- Overrides: codex silver `#DDE2EA`, opencode pink `#FF7AC8`, antigravity `#5CC8FF`, other `#A4A4AE`.
- Team colours `--agent-w1..w6` (:302-340): `#FD9F31 #FFD4B9 #F2716B #D49A95 #DA7211 #FEAD99`.

**Semantic colours**
- `--select #E8CC5C` (gold selection, :93)
- `--select-soft #3D6BE0` (:94)
- `--mark #9B76D0`, `--mark-text #C9B2EE` (:98-99)
- `--danger #FF8A8A`, `--danger-text #FCA5A5`, `--danger-soft #2B1717`, `--danger-line #7A2E2E` (:102-105)
- `--note #60A5FA`, `--note-soft #17324F`, `--note-line #2B5C94`, `--note-text #BBD9FB` (:108-111)
- `--warn #dfb96c` (:210)
- `--level-ok #5DBB63` (:235)

**Clip colours (fill / line / text, :115-133)**

| Family | Fill | Line | Text |
|---|---|---|---|
| video | `#3A3F52` | `#5A6280` | `#E4E7F0` |
| code | `#7A5A9E` | `#9A7CC0` | `#F4EEFB` |
| image | `#82673F` | `#A3855A` | `#FFF6E8` |
| audio | `#1E3440` | `#3F6A80` | `#DDF3FA` |
| caption | `#7E4C68` | `#9E6A88` | `#FCEFF6` |

- `--clip-wave #A0D8F5`.
- Label colours (:239-244): red `#E5484D`, orange `#F2843A`, yellow `#D9C02B`, green `#46B266`, blue `#3E8EF7`, purple `#B276F0`.
- Marker swatches: `#ffd83d #4fa8ff #ff7ab0 #7ade7a #b98cff #ff8a4c`.

**Fonts**
- `--font: 'Inter UI', system-ui, sans-serif` (:142). It is the bundled `Inter-Variable.ttf`.
- `--font-mono: 'JetBrains Mono', ui-monospace, Consolas, monospace` (:143).
- Sizes: `--fs-11/12/13/14/15` = 11/12/13/14/15px. Body is 13px.
- Weights: 400, 500, 600.
- Logo: 13px/600, letter-spacing -0.01em.
- Icons: Lucide, stroke 2 (1.75 below 16px).

**Spacing and size**
- `--space-1..5` = 4 / 8 / 12 / 16 / 24 (:169-173). `--pad-panel: 12px`. `--gap-card: 6px`.
- `--ctl 28px`, `--ctl-sm 24px`, `--tab-h 34px`, `--seg-h 24px`.
- `--switch-w 34px`, `--switch-h 20px`, `--check 16px`, `--play 36px`.
- `--tl-head-w 110px`, `--note-lane-h 24px`.

**Radii**
- `--r-ctl 6`, `--r-card 12`, `--r-clip 8`, `--r-pill 999`.

**Shadow, focus, scrim**
- `--shadow-pop: 0 0 0 1px rgba(255,255,255,0.06), 0 12px 32px rgba(0,0,0,0.55)` (:137). The first ring is the edge, so pop surfaces draw no borders.
- `--scrim: rgba(0,0,0,0.55)`.
- `--focus-ring: 0 0 0 1px var(--accent), 0 0 0 3px rgba(182,240,103,0.28)`.

**Z-index and motion**
- Z: base 0, sticky 10, timeline 20, pop 100, dialog 200, toast 300, tooltip 400.
- Durations: fast 120ms, mid 180ms, slow 240ms. Easing `cubic-bezier(.2,.8,.2,1)`.
- Agent animation vars: sweep 2.2s, pulse 1.4s, looked 1.5s, stagger 40ms.
- Tooltip delay 400ms (500ms in the dock rail).
- `html.motion-off` zeroes all motion.

**Keyframes:** `ui-toast-in` (translateY 8px to none), `ui-pulse` (opacity to .35), `xw-spin`, `insp-flash` (1.2s), `agent-*` (flash, sweep, breathe and others).

**Scrollbar (`ui/base.css:89-95`)**
- 10px, thumb `--line-strong` with a 2px transparent border (about 6px visible), thumb hover is a text-3 mix, thumb active is accent.

**Window:** Electron `backgroundColor #101014`, 1500x950, minimum 1200x700 (`src/main/index.ts`).

## 2.2 Layout and screens

**Editor frame**
- It is "cards on a ground": `--bg-app` is the ground and panels are `--bg-panel` cards with 12px radius and 6px gaps (`App.tsx:1509-1556`, `components/shell.css:97-118`).
- Grid rows `48px 1fr 6px {timelineH}px`.
- Main columns `{bin|64}px 6px 1fr 6px {inspector}px`.
- Defaults and limits (`components/app/timeline-size.ts`):
  - Left dock 328px (min 200, max 440); closed = 64px rail.
  - Inspector 320px (200-520).
  - Timeline 42% of window height, min 240px, max 65%, with the preview row keeping at least 220px.
  - Layout is persisted in `localStorage['autocut-panel-layout']`.
- Splitters are 6px transparent gaps with a centred 2x48px pill: `--line-strong` on hover, accent when active.
  - Pointer capture; double-click resets (timeline only); keyboard arrows move 16px.

**Left dock**
- A 64px rail with 9 categories, each an 18px icon over an 11px label: media, sounds, templates (text), captions, voiceover, effects, transitions, filters, code.
- Rest tone `--text-3`; hover `--bg-panel`; on `--bg-hover` with `--text`. Clicking the active category closes the page.
- The page body is a card. Roving-tab keyboard navigation.

**Preview column**
- Top to bottom: toolbar (48px), canvas (6px radius, `--bg-stage`), transport (56px), shorts panel (max 160px).

**Inspector tabs**
- Clip, Look, Subs, Template, Notes, Agent, Project.
- Tabs are 28px high, flex-equal. Font shrinks to 12px with 6 tabs and 11px with 7.
- The Agent tab is amber.

**Projects home (`ProjectHome.tsx`, `home.css`)**
- A modal over the editor: `min(1040px,100%)` by `min(760px,100%)`.
- Head: "Projects (n)", a search field (max 320px), a sort select, a close button.
- Grid `repeat(auto-fill,minmax(180px,1fr))`, gap 12.
- First four cards are actions: New, Open, Find, Sample. The first is accent-soft.
- Then recent projects: a 16:9 thumbnail with a duration pill, name 13/600, and a sub-line "folder - size - time ago".
- Hover reveals rename / reveal / remove / trash buttons.
- It opens at launch unless a recovery or launch argument exists (`snipp-home-at-launch` pref).

**Export dialog (`ExportWindow.tsx`, `export/export.css`)**
- Width `min(960px,100vw-48px)`.
- Preset segmented control, then a grid `minmax(0,1fr) minmax(0,300px)` (collapses at 920px).
- Left column: output cards (video, gif, sound, frame) each with a checkbox and settings.
- Right column: error banner, files summary, preflight list.
- An in/out range shows on the ruler.

**Other dialogs**
- Settings: `min(860px,100vw-32)` by `min(640px,100vh-32)`, with a 180px left nav.
- Connect wizard: numbered steps.
- Tour: 5 steps, a non-modal 300px bubble, shown once (`snipp-tour-seen`).
- Ask/confirm dialogs, missing-media relink, backups, newer-file.

**Top bar (`TopBar.tsx:297-379`)**
- 48px, on `--bg-app`, no border.
- Contents: logo, File menu (hamburger), Canvas (popover 360px with aspect choices), a project-name pill (absolutely centred, max 280px, with a check or a dirty dot), a spacer, transcription progress (160x8), AgentChip, Settings gear, a Renders button with count, and the Export split button.
- The Export primary button is accent-filled with a chevron half behind a `--accent-press` hairline.

## 2.3 Shell components

**Buttons (`ui/kit.css:27-65`)**
- Height 28 (sm 24), padding 0 12, radius 6, 12px/500, a transparent 1px border so size never moves.
- Variants:
  - primary: `--accent` with `--on-accent` text; hover `--accent-text`; active `--accent-press`.
  - secondary: `--fill-hover`; hover `--fill-strong`.
  - ghost: transparent, `--text-2`; hover `--fill-hover`.
  - danger: transparent, `--danger-text`; hover `--danger-soft`.
- Pressed: `scale(.97)`. Disabled: opacity .4.
- Toggle "is-on": `--fill-strong`, with the first icon turning `--accent-text`. An off toggle sits at opacity .66.
- Transitions are 120ms.

**Tabs (`kit.css:196-209`)**
- 28px high, padding 0 12, radius 6, 13px. The active tab is `--bg-hover` with weight 500 and no underline.

**Segmented control (`kit.css:175-190`)**
- `--well` background, radius 12, padding 2. Parts are 24px high with radius 6; the active part is `--bg-hover`.

**Inputs (`kit.css:68-101`)**
- Height 28, `--field` background, radius 6, a transparent border. Hover border `--line-strong`; focus border accent.
- Number input: 72px wide, mono, right-aligned.

**Slider (`kit.css:104-134`)**
- 4px track, a 14px `--text` thumb with a 2px panel ring. The fill is grey at rest and accent while dragging.
- The value is a 24px mono pill at the right.
- Stacked layout in panels: label and value on row 1, a 3px track on row 2.

**Switch and checkbox**
- Switch 34x20: off `--line-strong`, on `--accent`, 16px knob.
- Checkbox 16px, radius 3, checked accent.

**Menus (`kit.css:211-238`)**
- `--bg-raised`, radius 12, padding 4, min-width 200, `--shadow-pop`.
- Items are 24px high with 13px text. Active is `--bg-hover`. Danger is `--danger-text`.
- Menus flip and clamp to the viewport with an 8px margin.

**Dialogs (`kit.css:240-253`)**
- `--bg-panel`, radius 12, `--shadow-pop`. Widths: 360 / 480 / 640.
- Title 15/600. Primary action sits last on the right. Focus is trapped.

**Tooltip (`kit.css:256-263`)**
- Inverted: `--text` background with `--bg-app` text, radius 6, 12px, max 280px.

**Toasts (`kit.css:266-280`)**
- Bottom-centre, 16px up, `--bg-raised`, radius 12. Error variant is `--danger-soft`. It has an optional action button.

**Chips (`kit.css:284-305`)**
- 22px high, pill radius, tone-only with no border.
- Tones: default, accent, agent, note, danger.

**Cards and sections**
- `.ui-section` has a 28px head with a chevron and a count.
- Inside the inspector a section becomes a card: `--bg-panel`, radius 12, a 40px title row.
- `.pn-card` is `--bg-raised` with an inset accent ring when selected.
- Short-explanation mode hides hint lines behind an (i) tooltip.

**Media bin**
- Grid `repeat(auto-fill,minmax(124px,1fr))`, 16:9 thumbnails (radius 8), mono duration badge.
- Hover shows 24px action buttons. Selected tile gets an inset `--select` gold ring.
- The drop zone is dashed `--line-strong` with a 44px icon.

**Progress**
- Top-bar mini bar: 160x8, accent on `--bg-raised`.
- Export card (`ExportProgress.tsx`): fixed bottom-right, `min(360px,100vw-36px)`, with a title ("Exporting video 37%"), a step line, an 18px labelled bar, fact pills and a Cancel button.
- Renders panel: a dropdown of `min(420px,100vw-24px)` with 5px bars per row.

**Transport**
- Play is a 36px round ghost button with a filled 22px icon. Timecode is a pill (`--field`, mono 14px, min-width 104, 28px high).

## 2.4 Timeline (`components/timeline/timeline.css`, `Timeline.tsx`)

**Geometry**
- Header column 110px, sticky, z 20.
- Ruler 24px, `--bg-well`, sticky top.
- Lane heights come from `laneHeight()`:
  - Small (profile default): video 42, audio 34.
  - Medium: video 72, audio 60.
  - Large: video 108, audio 84.
  - Alt+wheel steps the size, stored in `snipp-track-scale`.
- Other lanes: note 24, subtitle 24, template 30, add-track strip 24, agent trail 8.
- Lane fill `--bg-lane`, a 1px `--bg-well` bottom border.
- The clip box is `top:4px; bottom:4px`.
- Lane resize grip: 6px tall.

**Track header**
- Name 13px semibold (double-click renames). Buttons: eye (video), mute, "S" solo (audio), magnet, "⋯" menu (Move up/down, Lock, Delete).
- Off state is `--danger-soft`. A hidden track dims its clips to .35.

**Ruler and playhead**
- Tick steps `[1f, 2f, 5f, 10f, .5, 1, 2, 5, 10, 30, 60, 300 s]`. Labels about every 70px, `m:ss`, 11px.
- Playhead line: 2px `--text` with a dark halo, z 10. Head is a 12x17 rounded grip in the ruler.
- Click or drag on the ruler scrubs (7px snap; Shift bypasses). A 6px grab zone sits around the playhead.
- Follow-playhead is a toolbar toggle. The view scrolls to `x - 110 - 0.15*width`.
- Mouse side buttons 3 and 4 pan.
- Loop band: `mark 12%` with 2px side lines.

**Markers**
- 10x10 on the ruler. Press seeks. Drag snaps at 8px. Double-click renames with 6 colours. Right-click deletes. Key M adds one.

**Clips (`timeline.css:191-300`, `clip-block.tsx`)**
- Radius 8, an inset ring in the family line colour.
- Family colours as in 2.1.
- Adjustment layer: a 135-degree hatch in `--mark`.
- Hover: brightness 1.08, edge `--text-3`.
- Selected: edge and 2px outline `--select`, no wash over the film.
- Dragging: opacity .9 with `--shadow-pop`.
- Invalid drop: dashed `--danger` outline.
- Snap-source: accent outline.
- Disabled: opacity .4, grayscale, with stripes.
- Name pill: 18px high, `bg-app 55%`, 11px, shown on the first clip of a cut-up run and on a selected or hovered clip. A narrow `.tight` clip has radius 0 and no name.
- Joined clips drop their touching corners and show a dark cut line.
- A coloured label line is 3px at the top edge.
- Video clips show a filmstrip canvas (96x54 cells at .9 opacity), with a waveform band of 34% height. Audio clips draw 1px waveform bars in `--clip-wave`, with dead air shaded.
- Trim handles are 11px wide, `ew-resize`. A 7px bar appears on hover and turns solid gold when selected.
- Fade handles: 14x14 bottom corners, hidden until hover.
- Keyframe diamonds: 10x10 rotated, `--text` fill.
  - Ctrl = ripple; Alt = copy; Shift = no snap; right-click menu.
- Silence regions: `danger 40%` fill.
- Subtitle chips: 18px high, rose.
- Template blocks: code-purple.

**Snapping (`timeline/snapping.ts`, `shared.ts`)**

| Gesture | Threshold | Bypass |
|---|---|---|
| Clip move | 8px | Shift |
| Trim edge | 12px | Shift |
| Playhead / ruler seek | 7px | Shift |
| Cutter ghost | 6px | Alt |
| Marker drag | 8px | Shift |
| Drop from bin | 8px | Shift |

- Move-snap priority, lowest wins: same-track clip, other video track, subtitle, other audio track, text, marker or segment, playhead, timeline start.
- Feedback: a 1px accent guide line plus a pill label.

**Zoom and scroll**
- `pxPerSec` is clamped 1 to 600, default 60 (`store.ts:397`).
- Ctrl+wheel (or pinch): `px *= exp(-deltaY*0.0018)`, anchored on the pointer.
- Alt+wheel steps lane height. Shift+wheel scrolls horizontally. A plain wheel scrolls vertically.
- Z zooms to selection. Shift+Z fits: `width = max(200, viewW-110-24)/duration`.
- Smooth zoom is 120ms with a cubic ease-out.
- Edge auto-scroll while dragging: 60px zone, speed `(240+1260*deep²) px/s` with a 1x to 2.5x ramp.
- Drag threshold is 4px.
- Esc cancels a drag; the clip glides home in 120ms.

**Selection**
- Click selects only that clip. Ctrl or Shift toggles.
- Click on empty lane moves the playhead. Drag of 4px or more starts a marquee: 1px `--select` border, fill `select-soft 16%`.
- Ctrl+A selects all and skips locked tracks.
- Alt+drag duplicates.
- Selection is not in undo history.

**Move, trim, ripple, split, link**
- Move: all selected clips move by the same delta. Vertical drag retargets tracks. A dashed ghost shows where clips land. Dropping on the "+" strip makes a new track. One undo step per gesture.
- Trim: a tip shows edge time, delta and new length. The playhead scrubs to the edge while trimming and returns on release.
- Tools: slip tool (Y), split tool (B), cutter (C, with marks and a Delete-between button).
- Q/W ripple-delete the clip left/right of the playhead (Alt = every track). E closes the gap.
- Shift+Delete deletes without ripple.
- Linked audio and video follow each other when the Link toggle is on.
- A locked track refuses all edits and says why.

**Clip right-click menu (`clip-block.tsx:650-684`)**
- Replace image, animation in/out/idle, copy/paste animation, disable, label (colour submenu), unlink, extract audio, compound, group, adjustment layer, "For the agent".

**Toolbar (`toolbar.tsx`)**
- Select, Split, Split tool, Slip, Range, Compound, Follow, Snap, Link, Adjustment, Ripple delete, Keyframe, Cutter, Group.
- Then search, a selected-clip group (speed menu 0.25 to 4, duplicate, delete), a gear, and zoom controls (S/M/L, Fit, slider 88px plus a 44px number field).
- It folds into a "Tools" menu by container width (900 and 1180px) and is reorderable.

**Transitions**
- 14 kinds in 4 groups: basic (mix, fade, blur), motion (slide, wipe, zoom, whip, push, iris), ramp, light (flash, light-leak, film-burn).
- Duration 0.05 to 5s, default 0.5s mix.
- Junction: a 24px target at each cut with an 18px "+" disc.
- Only cuts between two touching video clips can hold one. Ctrl+T adds one.

## 2.5 Inspector (`Inspector.tsx`, `inspector/inspector.css`)

- A column of cards: tab strip, body, and the command box.
- Auto-switching: selecting a clip goes to Clip; a caption to Subs; a template block to Template; N to Notes.
- Card sections are collapsible, with a 40px header.
- Clip tab sections, in order:
  1. clip head
  2. applied chips
  3. Transform (scale 2-400%, X/Y scrub fields, rotation -180 to 180, tool row Center / Fill / Fit / flip / Rotate 90)
  4. Audio
  5. Speed (0.1x to 100x, with a curve editor)
  6. Opacity and blend
  7. Color and LUT
  8. Effects
  9. Mask
  10. Crop
  11. Green screen
  12. Tracker follow
  13. Motion
  14. Cinematic motion (zoom, drift, shake)
  15. Keyframes
  16. Transition
- Number scrub fields: the field's name is a drag handle. One pixel is one step; Shift = 10x; Alt = 0.1x.
- One slider drag is one undo step (`undo-gesture.ts`).
- Per-property keyframe diamonds turn `--select` when keyed.

## 2.6 Preview

- Canvas zoom is 0.2 to 16. The wheel zooms around the cursor (`exp(-deltaY*0.0015)`). Key 1 is 100%; key 0 is fit.
- Pan with the middle button, or Space+drag when zoomed.
- Double-click edits a subtitle in place.
- Overlays:
  - Thirds lines `rgba(255,255,255,.28)` and a teal centre cross `rgba(37,208,194,.85)`.
  - Safe areas at 5% (solid) and 10% (dashed).
  - Scopes (luma / RGB parade / histogram) in a floating card, 264px wide.
  - Mask and crop handles.
- Compare modes `off | side | wipe | diff`. Wipe is a draggable line with a 12x28 pill grip. "Before" / "After" tag pills.
- Toolbar, left to right: silence tool, crop, view menu, more menu (shorts, guides, safe areas, trackers), zoom out, scale number, zoom in, 100%, Fit, "Ahead" chip, note button, quality select (quarter / half / full / adaptive).
- Transport: a timecode pill (`m:ss.hh`, click or G for an input), a rate select (0.25 to 2; `[` and `]` step it), skip back, Play, skip forward, undo, a history dropdown (last 30 steps), redo, camera, and a volume meter.
  - Meter: a 4px canvas bar with a green-to-warn-to-danger gradient; decay ×0.92 per frame; a "LOUD" dot.
- There is no separate scrub bar. The ruler is the scrubber.
- An agent-working inset amber glow breathes on the preview (2.4s).

## 2.7 Notes

- A note is a stretch or a frame with text, a kind (`fix` / `animate` / `cut` / `free`), a status (`open` / `agent` / `ready` / `approved` / `still`), optional shapes and a saved frame image.
- Notes are only shown while agent access is on.
- Note lane: 24px, `--bg-lane`.
  - Block: top 3, height 17, radius 6, a 1px `--note` border, fill `note 26%`, with the number in mono.
  - A block narrower than 12px becomes a pin. Nearby pins merge into a count pin.
  - Status looks: agent = dashed, ready = extra ring, approved = opacity .45, draft = accent dashed.
  - Gestures: drag empty lane scrubs; Shift+drag marks a range; double-click drops a point note; right-click "Note here"; drag a block to move it; grips trim.
- Draw layer: pin (a click opens a quick note box; Enter saves), box, arrow, pen. Coordinates are 0..1. Shapes show only on their frame. Colours `#ff4d4d #ffb02e #3ee089 #5aa9ff #ffffff`.
- Review bar: a strip under the picture with a 3px left bar. It shows `#n - i/total - span - kind`, the text and the agent reply, with Prev, Replay, Before (B), Approve (Y), Still there (opens a "why" field), Next, End.
- Notes panel: a filter, a composer (kind picker, From/To fields, text area, draw tools), and cards with a 3px status-colour left border and a thumbnail.

## 2.8 Agent UI

- Principle: amber is for the agent only, gold is the user's selection, green is for approval. Everything also reads without motion.
- **Command box** (`CommandBox.tsx`): the last card in the inspector column.
  - Folded, it is a single 28px row, "A job for the agent...".
  - Open, it holds a tags row (draw-region crosshair, "About:", accent chips for the selection), a 2-row textarea (Ctrl+Enter sends), Copy and Send buttons, ready-job buttons (Cut silences, Find retakes, Find fillers, Make subtitles, Even out loudness, Place pictures on the narration), and a status line.
  - Ready jobs run locally for 0 tokens; anything else goes to the agent inbox.
- **Agent pill:** 32px high, max 220px, `--bg-well` with a 1px line, a 14px ring (spins while live), and two lines (name / state).
- **Agent bar** (`AgentRow.tsx`): 30px, background `agent 14%` with an `agent 55%` inset ring, radius 8.
  - Contents: a pulsing dot, program name, phase, worker chips, the last-call sentence, elapsed time (mono), steps, a tokens button, Undo and Stop.
  - Done state shows a summary card.
- **Review strip** (`ReviewStrip.tsx`): 34px.
  - Contents: "<Name> - draft", Prev / n of total / Next / Play-this-change, a description of the focused change, Accept (green tint) and Reject (red tint) for one change, "N not applied", Reject all, Accept all, a Before / After segmented switch, and a "..." menu.
  - A change that depends on earlier ones cannot be accepted alone; a link jumps to the blocking one.
  - Accepting applies the change as one undo step. The film is unchanged until accept.
- **How agent edits show on the timeline:**
  - After mode shows the draft read-only in an `--agent-line` frame.
  - Mark kinds: move, add (dashed box), remove (hatch), cut (hatched band), trim, split (dashed seam), set (badge such as "vol 50 %"), transition, line, pin, track, film.
  - The focused item gets a 2px `--text` outline.
  - A ruler flag and a thin trail show where the agent worked.
  - Direct changes glow with `agent-flash`.
- **Scope band ("Range"):** Alt+drag on the ruler, or the Range tool.
  - It draws an `agent 14%` band with side grips and a cap pill; outside it dims with `--scrim 80%` if "only inside" is on.
  - A 320px popover has chips ("Shorten", "Clean up the silences", ...) and a Send button.
- **Token card:** 300px popover. Tokens are estimated as chars / 3.6, plus w*h / 750 per image.
- **Team mode:** workers get colours `--agent-w1..w6` and one ruler flag each.

## 2.9 Keyboard (`shortcuts.ts:82-146`, rebindable, stored in localStorage `autocut-shortcuts`)

| Key | Action |
|---|---|
| Space | Play/pause |
| Backspace (and Delete) | Delete selection |
| S | Split at playhead |
| B | Split tool |
| Y | Slip tool |
| C | Cutter (double-tap drops a mark at the playhead) |
| A | Selection tool |
| Ctrl+A | Select all |
| Ctrl+Z | Undo |
| Ctrl+Shift+Z / Ctrl+Y | Redo |
| Ctrl+S | Save |
| Home | Go to start |
| ← / → | 1 frame |
| Shift+← / → | 1 second |
| Alt+← / → | Nudge selected clips 1 frame |
| I / O | In / out point |
| Shift+Z | Zoom fit |
| Z | Zoom to selection |
| ↑ / ↓ | Previous / next edit point |
| Ctrl+L | Loop |
| Shift+M / Ctrl+Shift+M | Next / previous marker |
| D | Disable / enable clip |
| N | New note |
| Alt+, / Alt+. | Previous / next keyframe |
| Alt+K | Add / remove keyframe |
| Ctrl+T | Add transition |
| Ctrl+B | Split target clip at playhead |
| Q / W | Ripple-delete left / right (Alt = all tracks) |
| E | Close gap (Alt = own track) |
| J / K / L | Shuttle |
| Ctrl+, | Settings |
| G | Go to time |
| `[` / `]` | Play slower / faster |
| 1 / 0 | Preview 100% / fit |
| `,` / `.` | Previous / next note |
| Shift+C | Narration line |
| `?` | Shortcut list |
| B and Y (review scope) | Before-after / approve |
| Shift+N | Note on the preview |
| Shift+R | Watch-and-note mode |

- Hard-coded keys: Delete, Shift+Delete (no ripple), Ctrl+C, Ctrl+V, Ctrl+Shift+V (paste attributes), Ctrl+D (duplicate), Ctrl+Y, M (marker), Esc, Ctrl+F (timeline search), F11.
- Esc order (`App.tsx:1197`): shortcut list, then tools, then a note draft, then the review.
- Shortcuts are blocked in text inputs and while a modal is open. Space after a mouse click on a button plays; Space on a keyboard-focused button presses it.
- Presets (`shortcuts-presets.ts`): SnippStudio, Premiere style, CapCut style. DaVinci is listed but has no keys. Two actions never share a key.

## 2.10 Multi-project and background renders

- One Electron process with a single-instance lock. Each editor is its own `BrowserWindow`, so each has its own store and undo history.
- A second launch goes through a `LaunchQueue`. If that project file is already open in a window, that window is focused. This is the lock rule against concurrent writes.
- Recents are stored in main (`recents-store.ts`), with serialised writes and retries. A failed read must not become "no projects". Rename moves the file. "Find projects" scans folders and can be stopped.
- Export state is one job per window (`exportStatus`). Parallel export uses extra app processes as render workers (`render-workers.ts`) that end after 5 idle minutes. A stall watchdog is in `render-watchdog.ts`.
- The Renders panel reads status files `<name>.json` from a shared renders folder. Writes are atomic. A cancel is a `<name>.cancel` file. A folder watcher plus a 5s poll refreshes it. A stale job is flagged. The panel therefore shows renders from other windows or external scripts.
- The Shorts export queue (`exportQueue`) is not saved in the project and is reorderable.

## 2.11 SnippStudio feel to preserve
- Flat, card-based dark UI: rounded cards on a darker ground, no heavy borders, and pop surfaces with a 1px white ring instead of a border.
- Colour carries meaning: gold = selection, purple = marks, rose = subtitles, sand = images and text, amber = agent only, lime = on, primary or approve. Status is never colour alone.
- Buttons have no borders and use text-tinted veils.
- Clips are thick, rounded and show a name pill only where it adds information.
- Pixel-based snapping with priorities, and Shift always means "exactly here".
- Frame-accurate ruler, stepping, and trim display.
- Agent as a visible collaborator: draft review with Before/After, per-change accept, a 0-token local ready-jobs row, and honest token estimates.
- Notes are first-class: pinned to frames or ranges with drawings, tracked through statuses, and replayed in a review.
- Toolbars fold by container width, the command box folds to one line, and the agent row takes no space when idle.
- Undo snapshots the whole project by reference (up to 60 steps). A gesture is one step, taken at the first real change.

---
# PART 3: What Benefic Studio has today

Files: `...\Benefic\engine\studio\ui\` (index.html, app.js, style.css, clips.js, grade.js, sound.js) and `...\Benefic\engine\studio\server.mjs`.

**Tokens (`style.css:3-6`)**
- `--bg #0f1012`, `--panel #17181b`, `--panel2 #1e2024`, `--line #2a2d33`, `--text #e7e7ea`, `--muted #8b8f98`.
- `--accent #e0483e` (red), `--accent2 #ff6b5e`, `--ok #3fb67a`, `--warn #e6a23c`, `--bad #e05252`, `--blue #4c8dff`.
- Font is `13px/1.4 system-ui, "Segoe UI"`; the timecode is a mono font. Buttons have borders and a 6px radius; cards use 8px.

**Layout**
- A body grid with rows `auto 1fr auto`.
- Header (`#top`): brand, job select, stage chips, render line, version chip, a "Claude away" chip, and a Copy comments button.
- Main grid `1fr 360px`: a monitor (stack of canvas, graphics iframe, fg layer, overlay) plus a transport; and a side panel with 7 tabs (Script, Notes, Plan, Grade, Sound, Clips, Checks).
- A 300px timeline under it, drawn on one canvas.
- Lane heights (`app.js:649-651`): ruler 20, VIDEO 58, B-ROLL 16, GFX 20, CAPS 16, WORDS 28, VOICE 44, MUSIC 16, SFX 18, CUTS 18, NOTES 20. Gutter 74px (`GUT`).
- Zoom: Ctrl+wheel (×1.25 per notch, 0.3-800 px/s), plain wheel scrolls.
- Ruler step picked from `[0.04,0.2,1,2,5,10,...]` with at least 60px between labels.

**Shortcuts (`app.js:857-880`)**
- Space and K play/pause; L and J step the rate (J jumps back 3s).
- ←/→ move one frame (Shift = 1s); Home and End.
- S splits; Delete or Backspace removes; Ctrl+Z undoes.
- G, C and M toggle graphics, grade and mix; N starts a note; I and O set a range; Esc cancels; +, = and - zoom.

**Features that already exist**
- Live edit versus rendered mode switch.
- Notes with drawing: a canvas overlay, a quick form, an I/O range, and statuses `.st` (draft / sent / claude / fixed / approved / wontfix).
- Per-note Send to Claude, a "Claude waiting" chip, and Copy comments.
- Stage chips with approve buttons.
- Approvals tour: Approve, Reopen, "make it a rule", Before/After figures.
- Undo, split, remove, Apply and render, edge trim with snapping.
- Server: `/api/jobs` lists projects, an SSE `/api/events?job=`, and a job dropdown with a hash route (`#<job>`).
- Multi-job: a job select with a per-project media route. Not verified: any concurrent-render queue. Render state appears to be per project.

**Missing relative to the two apps**
- No rail, no film cards or project-home grid.
- No splitters or resizable panels.
- No filmstrip or waveform in clips (a peaks object exists). No M/S/level chips, collapse rows or overview bar.
- No marquee, multi-select, or clip right-click menus.
- No command box, review strip or agent draft accept/reject.
- No typed-timecode field, shuttle ramp or per-frame ruler.
- No toast, tooltip system, drawer or Now / Renders pages.

---
# PART 4: Rebuild plan for Benefic Studio

## 4.1 What to adopt

**Tokens: keep Benefic's red accent or move to lime?**
- Videohub and SnippStudio are both lime `#B6F067` on near-black. Benefic is red `#e0483e`.
- The user said to copy their UI, so the plan below adopts the shared two-app token set. Keep the red as a secondary colour for the playhead and `--bad`.
- Add these variables to `style.css`:
  - Surfaces from Videohub: `--bg #08090b`, `--s0 #0d0e11`, `--s1 #121317`, `--s2 #17181d`, `--s3 #1d1f25`, `--s4 #25272e`; lines `#22242a #2d3038 #3a3d47`; text `#eceef1 #a7abb4 #70747e #4d515a`.
  - Accent and ink: `--accent #b6f067`, `--accent-ink #142208`, `--accent-a rgba(182,240,103,.12)`, `--accent-b rgba(182,240,103,.28)`.
  - State tints: work `#7fa8ff`, wait `#f3b54a`, chg `#f2836b`, violet `#b79cff`.
  - Radii 5 / 7 / 10 / 14; `--ease cubic-bezier(.2,.7,.2,1)`; `--dur 170ms`.
  - Selection gold `#E8CC5C`; agent amber `#F08A3C` (SnippStudio).
  - Mono: `"Cascadia Mono","JetBrains Mono",Consolas`.
- Add SnippStudio's `--shadow-pop` and veil buttons (`color-mix(text 9%)`) and an `html.motion-off` switch.
- Existing Benefic buttons use 1px borders; Videohub uses them too (`--line2`), so only SnippStudio's veil style differs. Pick the Videohub style first since the shell is the same.

**Map onto existing Benefic features**

| Source feature | Benefic equivalent | Work |
|---|---|---|
| Review grid with splitters (`.rv2`) | `body` grid and `#main` | Replace the fixed 360px side and 300px timeline with `--side-w` and `--dock-h` vars, 6px splitters, persisted in localStorage, double-click reset |
| Side panel tabs with badge and pinned Send footer | `#tabs` and `#tab-notes` | Restyle (42px strip, lime underline, amber count). Move "Send to Claude" into a pinned footer |
| Transport (36px round play, timecode, I/O group, zoom group, "⋯" collapse) | `#transport` | Add the round play, typed timecode input, I/O info, zoom slider, `fitRow` priority collapse |
| Timeline row headers with M/S/level | Canvas lanes with a 74px gutter | Widen the gutter to about 128px. Draw M/S/level chips and row-collapse. Lane colours from `tracks.js` map directly onto VIDEO/B-ROLL/GFX/CAPS/MUSIC/SFX |
| Ruler (24px, chunk marks, I/O band, flag playhead, hover line) | `drawTL` ruler at 20px | Raise to 24px, adopt tick-step rule (at least 80px per label), `#ff5c6c` playhead with flag, I/O band |
| Notes row with merging markers | NOTES lane (20px) | Add merging at 14px, status colours, range bars |
| Note statuses | `.st` classes | Map: open, claude, fixed, approved, reopened. Benefic already has draft / sent / claude / fixed / approved / wontfix |
| On-video quick note (click, pin, Enter) | `#noteForm` | Switch to a pin plus 270px quick box next to the pin (Enter saves, Shift+Enter newline) |
| Drawing tools (pen / arrow / box / circle / text / eraser, V P A R E T M X) | `#overlay` with strokes and pin only | Add the shape tools and a 5-colour/3-width popover |
| Review check tour | `#tour` | Add Y and B keys, a looped range play, a "still there…" input |
| Compare (side / wipe / diff) | Live vs Rendered toggle | Add a wipe divider and a difference canvas |
| Render dialog and progress button | Apply and render, `renderLine` | Add a dialog with modes and a button with a percentage |
| Toasts and tooltips | `#toast` | Light toast `#f0f1f3` with timeouts 4/7/15s; add a 250ms tooltip |
| Job select | `#jobSel` | See 4.3 |

**New pieces (no Benefic equivalent)**
- Left rail and a Films/Now/Renders pages shell. Videohub's film-card grid maps onto Benefic's job list.
- Right-side agent drawer (440px) with a question card.
- Command box and ready-job buttons (SnippStudio).
- Agent draft review strip with Before/After and per-change accept.
- Agent bar (30px) and token card.
- Scope band ("Range") on the ruler.
- Marquee multi-select, a clip context menu, and keyframe diamonds.
- Inspector with scrub fields.
- Filmstrip and waveform clips (Benefic has peaks and a film object in `S`, so partial).
- Overview bar, follow-playhead, and zoom to range.
- Shortcut presets and rebinding.

## 4.2 Suggested order
1. **Tokens and chrome.** Swap `:root`, button, input, pill and tab styles. No behaviour changes, and it can be checked visually at once.
2. **Layout.** Splitters with persisted sizes, side-panel footer, the collapse-to-"⋯" `fitRow`, and the rail (collapsible).
3. **Transport upgrade.** Timecode input, round play, I/O group, shuttle ramp, speeds `[0.1,0.25,0.5,1,1.5,2]`, frame stepping. Extend the shortcut set with `[` `]`, Shift+I/O, `\`, `,` `.`, U, F, Z, Shift+Z, 0, 1.
4. **Timeline.**
   - Taller header with M/S/level.
   - Row collapse, per-frame ruler, overview bar.
   - Snapping at 8/12/7px with priority and a guide line (Benefic already has a `snap` function in the trim drag).
   - Follow, auto-pan, marquee, Alt-copy.
   - Zoom range 1-600 px/s and Alt+wheel for lane height.
5. **Notes and review.** Quick box, shape tools, merged note markers, check tour keys, wipe and difference compare.
6. **Pages.** Films grid, Now page, Renders page and the SSE-driven badges, built on the existing `/api/jobs` and `/api/events`.
7. **Agent surface.** Command box, drawer, review strip, agent bar, scope band. Do this last, since it depends on the Studio MCP protocol (`engine/studio/mcp.mjs`).
8. **Extras.** Shortcut rebinding and presets, tour, `motion-off`, light mode (neither source has one).

## 4.3 Multi-project and multi-job notes for Benefic
- Videohub's model is: one SSE stream for all events, pages subscribe by type, one project page mounted at a time, a hash route per project, and a server queue with one render at a time, a per-project 409, a persisted job list, cancel, and re-queue after restart.
- Benefic already has the job dropdown and SSE `/api/events?job=`. A near-term improvement is to drop the `?job=` filter and subscribe to all, and add rail badges for running renders.
- Server-side, add a `jobs.json` queue and a `pump()` with a `maxParallelRenders` setting. Benefic's render path was not inspected, so confirm whether renders already queue.
- SnippStudio's model is one window per project, with a file lock by project path. In a browser app, equivalent behaviour is a "project already open in another tab" check.

## 4.4 Cautions and open items
- The screenshots and the code disagree for SnippStudio's `editor.png` and for Videohub's `projects.png` / `renders.png`. Trust the CSS and TSX.
- Timeline and ruler colours in Videohub are hard-coded hex inside canvas code, not CSS variables. Use the values listed in 1.4.
- Not verified:
  - whether `maxParallelRenders > 1` is exposed in a Videohub setting;
  - the full bodies of `sceneedit.js`, `edit2d.js`, `autoscan.js`, and the second half of `mixer.js` and `soundedit.js`;
  - `server/activity.js`, `finish.js`, `scan.js`, `live.js`;
  - SnippStudio's Subs, Look and Project tab contents beyond their section titles;
  - SnippStudio's `toolbar.css` button chrome;
  - the toast default timeout in SnippStudio (`ui/Toasts.tsx`);
  - fade-handle double-click behaviour in SnippStudio.
- Full raw sub-reports are on disk if line-level detail is needed: `C:\Users\User\.claude\projects\Z--Remora-Associates-CLAUDE-CODE\591dc5d2-7f0a-4275-a805-3ef2befd672e\tool-results\toolu_015vpr5EVPj6r1mcrzFATGr1.txt` (SnippStudio timeline, inspector, agent and shortcuts).