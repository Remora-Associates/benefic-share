# Notes → rules

Every note that became a rule: what the user said, the rule that changed, and the diff (written by `benefic bake`).
Rewrite rules, never stack contradicting ones. See `.claude/skills/review`.

## 2026-12-01 01:06 · Old Books, New Inbox your best claim your worst subject line

**Rule:** Louder voice and master: -13 LUFS (was -16 voice / -14 master). User: sounds great on headphones but quiet on speakers.
**File:** `profile.json`

_(no earlier snapshot of this file: the change is described above; later changes will show a diff)_

## 2026-12-01 21:44 · Old Books, New Inbox your best claim your worst subject line · note n4

**Note:** sound effect too loud and feels gimicky maybe tone it down and try something else maybe something more swooshy  
**Being said:** The obvious headline was the biggest claim that they had. [Save] up to a hundred dollars a year on your TV
**Rule:** Soft swooshy SFX, never loud or gimmicky
**File:** `presets/pack-personal/STYLE.md`

```diff
  
+ ## Rules (from the user's notes)
+ - Sound effects stay soft and swooshy under the voice: no loud or gimmicky hits on a graphic (Old Books n4).
+ - Captions sit low, around 0.76 of the frame height, never up by the face (n9).
+ - Calm, not cartoony: no tilted or bouncing statement cards, no italic-joke subject lines; flat cards that rise in (n10).
+ - Full-screen statement cards get the night-class version (gfx.json `alts` → `template: "nightclass"`, `presenter: true`), and it is the one used: text centred on the frame, the speaker's real footage in a rounded panel at the bottom with only the head cut out above it, the one-word caption just over the head (n12, n14).
+ - When the speaker quotes an ad, headline or document, show it inside the night-class layout as a document: `params.inner: "doc-scroll"`, the spoken line highlighted word-for-word (`join: true`), spelled exactly as said, with a short heading from the words just before it (n13).
+ 
```

## 2026-12-01 21:44 · Old Books, New Inbox your best claim your worst subject line · note n9

**Note:** I feel like the captions are too high lower them to this point  
**Being said:** were paying TV service contractors year on [year,] and a lot of them just felt like they were just being
**Rule:** Captions low (~0.76)
**File:** `presets/pack-personal/STYLE.md`

_(the file is unchanged since its last snapshot)_

## 2026-12-01 21:44 · Old Books, New Inbox your best claim your worst subject line · note n10

**Note:** get rid of all cartoony subject lines  
**Being said:** the customers actually believed that it applied to them. [So] what your customer actually believes
**Rule:** Calm cards, no cartoony subject lines
**File:** `presets/pack-personal/STYLE.md`

_(the file is unchanged since its last snapshot)_

## 2026-12-01 21:44 · Old Books, New Inbox your best claim your worst subject line · note n12

**Note:** Can this graphic section follow the benefic motus <job> --style night-class   (or: benefic edit <job> --motus night-class) where it follows the remora brand guideline if i like you can swap out the same for  BO8 b`1  
**Being said:** headline was the biggest claim that they had. Save up to a [hundred] dollars a year on your TV repairs. They tested
**Rule:** Full-screen statements: night-class presenter version
**File:** `presets/pack-personal/STYLE.md`

_(the file is unchanged since its last snapshot)_

## 2026-12-01 21:44 · Old Books, New Inbox your best claim your worst subject line · note n14

**Note:** Lets also use the night class like we did for the other graphics on this one  
**Being said:** actually believes can matter more than just a big [claim.] And then emails is your subject line. Something
**Rule:** Night-class version on every full-screen statement card
**File:** `presets/pack-personal/STYLE.md`

_(the file is unchanged since its last snapshot)_

## 2026-12-01 21:44 · Old Books, New Inbox your best claim your worst subject line · note n13

**Note:** Actually i think this would be best if its a uses gfx/gfx.json  "graphics": { "<beat>": { "template": "doc-scroll", "title": "Launch plan", "params": { "lines": ["…", "…"], "at": 3 } } } with save up to a hundred dollars on your tv repairs (Make sure everything is spelt right)  
**Being said:** Save up to a hundred dollars a year on your TV [repairs.] They tested it and according to the book, the
**Rule:** Quoted ads/headlines as doc-scroll inside night-class
**File:** `presets/pack-personal/STYLE.md`

_(the file is unchanged since its last snapshot)_
