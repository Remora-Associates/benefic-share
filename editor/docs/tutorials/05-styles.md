# Styles: Benefic presets and motus styles

There are two ways to give a video a look. You can see every one of them, with a preview, on the **Effects** page.

## Benefic style presets

A preset is a folder in `presets\` that sets the design tokens (colours, fonts, caption style), pacing ceilings, colour, sound and export settings. Benefic's own stages (beat map, graphics, captions, colour, sound) use them.

```
benefic preset                      # list them
benefic preset my-video pack-business   # use one for a job
benefic preset --check pack-business    # validate one
```

- `default`: Benefic's base look.
- `pack-*`: the looks imported from Ajené Pinnock's Creator Skill Pack (business, personal, educational, explainer, ranking, visual essay, glass explainer, stacked text…). Each has a `STYLE.md` that says what it looks like and what Benefic does not reproduce yet.
- Your own: sampled from a reference video (below).
- **Phrase-picture styles (M31)**, pictures that change on your phrases:
  - `overhead-explainer`: a fast news-style explainer. One real picture at a time above your head, changing on the first word of every phrase (~1.3 s each), each in its own shape; 1-3 word captions sitting on your hair; a couple of quick punch-ins and word steps, the picture hidden during every zoom; a pinned-top push when there is no room over your head. Say: "edit this as overhead-explainer".
  - `below-head-explainer`: the same with the pictures under your head: one-line captions on your chin line and a 630×485 box right under them, every picture cropped to the same box. It needs about 300 px under the captions; if your head sits low in the frame Benefic says so and you use overhead-explainer instead. Say: "edit this as below-head-explainer".
  - `tiktok-style`: the minimal TikTok edit. A tight cut that keeps its jumps, outlined two-line captions at one spot, an optional boxed hook up top (two lines in rounded boxes plus a smaller bracket line, held to the end of your first sentence), and a plain picture every 4-6 s for 1-3 s. Say: "edit this as tiktok-style".
- **Board styles (M31)**, one board on your footage holds the whole list, each item landing on the word you say it:
  - `top-five`: a numbered 1-5 board (gold, silver, bronze, then two greys) from the start of the list; each item's card pops on its name and drops into its rank on the rank word, out of order if you rank out of order. Short captions sit just above the board. Say: "edit this as top-five".
  - `pack-ranking` (ranking): the S-F tier table is now built: every tier on screen, each item dropping into its tier as you rank it. Older jobs with this style keep working. Say: "edit this ranking video".
  - `this-versus-that`: a two-column T-chart (the bucket names are your own words, e.g. feature / benefit); each item focuses in at centre and slides into its column on your verdict word; the camera alternates 100 / 107 % on every cut, growing from the top of your head. Say: "edit this as this-versus-that".
  - `rapid-list`: "N things" read fast. Every number on screen with blank names, each name snapping in on its word with a 9:16 example card beside the list, two columns at 20+ items, no captions, ending on a blurred "full list" and a comment box typing your keyword ("comment SWIPE"). Say: "edit this as rapid-list".
- **Card styles (M31)**, full-screen cards and windows cut into your talking head, every one on a cut:
  - `logo-spotlight`: face blocks broken 2-5 times a minute by an off-white card where a logo swings in over a pale circle in your brand colour, a thin set-up line and a bold payoff landing on your words (8 variants: classic, ring, ripple, dark, orbit, card, iris, handoff). The logo comes from your brand / client kit or a file you give; a brand with no logo on disk gets its name as a wordmark. One-word captions under your chin, a blurred zoom-out opener. Say: "edit this as logo-spotlight".
  - `flip-cards`: runs of flat full-screen cards (up to 6 s), one word at a time in a thin sans; every 2-3 s the card flips to its inverse, black and white for the problem, your accent for the win. Say: "edit this as flip-cards".
  - `glow-stack`: no graphics, the captions are the show: every sentence builds as a staggered stack under your chin with one key word huge, uppercase and glowing in your accent; the framing flips between wide and punched in on every cut. Say: "edit this as glow-stack".
  - `line-by-line`: every line gets its own treatment: your face (wide and tight alternating), a black statement card with the key word in the accent, a caps stack, the payoff word on an accent block, a B-roll shot. Off your face in the first 1.5 s, never the same treatment three times running, and every jump cut hidden (the audit refuses otherwise). Say: "edit this as line-by-line".
  - `cinematic-type`: a picture change every 2-3 s across your face, colour B-roll, black-and-white B-roll, teal or warm B-roll, accent type cards and a grey canvas with a floating white card, never the same kind twice in a row; one-word captions with the odd word in a big serif italic. Needs B-roll. Say: "edit this as cinematic-type".
- **Long-form YouTube styles (M31)**, 16:9:
  - `ear-to-ear`: captions either side of your head at eye level: a few words build on one side, then the other, then clear; plain bold white with a soft shadow, no box, each pair held still for the widest your head gets. A calm edit round them: gentle framing changes on the cuts, a name tag or one word now and then, high in the frame, no sound effects. Needs room either side of your head. Say: "edit this as ear-to-ear".
  - `minimal-youtube`: a quiet edit with no motion graphics: a hard cut to a few words on black while you keep talking (a quote word for word, the hook's key words), real pictures beside you for the books, people and companies you name, a punch-in HELD over the passages you push (found by loudness, 10 %, about once a minute), and a slow zoom whenever the camera has been still for over a minute. No captions burned in, no sound effects. Say: "edit this as minimal-youtube".
  - `tips-breakdown`: a list video (tips, mistakes, steps): a busy trailer-style intro, a chapter marker on each point, side text and impact words beside you, punch-ins alternating wide and tight on your sentence starts. Every video draws its own look (chapter marker rail / deck / pill / drum / grid, side-text card, impact style, punch level), never the same as your last two (`benefic look <job>`; `--lock-last` keeps one look for a series, `--repick` draws again). Say: "edit this as tips-breakdown".

Switching a job's style after the cut marks the later stages stale; the edit loop redoes them in order.

Settings stack up like this (later wins): Benefic's defaults ← `presets\default` ← your `profile.json` ← the style ← the job's own files.

## Make a style from a reference video

```
benefic style my-look --from "C:\refs\reel.mp4"
benefic style my-look --from "https://..." --section 0-60
```

Benefic measures the reference (pacing, captions, colour, sound) into a draft `presets\my-look\` with contact sheets; Claude finishes it by looking at the frames. Then compare your edit with it by the same measures:

```
benefic style my-look --compare my-video
```

## motus styles

motus is a separate whole-reel engine (vendored in `engine\vendor\motus`). Each of its 7 styles draws the entire frame (layout, captions, graphics) from Benefic's cut, matte and voice: editorial-proof, ember-brief, night-class, open-canvas, prop-room, ribbon-depth, seamline.

```
benefic motus styles                         # list them
benefic edit my-video --motus ribbon-depth   # this reel in a motus style
benefic motus my-video --style ribbon-depth  # just prepare the motus project
```

The finished motus version is delivered as `exports\my-video-ribbon-depth.mp4`.

## Which engines edit a reel

`benefic engines` decides which engines a new reel uses: Benefic's own, a motus style, or several (one version each, side by side).

```
benefic engines                                   # show the default, the queue and the tools
benefic engines --use benefic,motus:seamline --next 3   # the next 3 reels get both versions
benefic engines --default benefic                 # back to Benefic only
benefic engines --disable three                   # switch a tool off (gsap, hyperframes, three, matte, transitions, reframe, clips)
```

For one reel only: `benefic edit my-video --engines benefic,motus:seamline`.
