# Personal reel (pack)

**Imported** from the Creator Skill Pack skill `personal-short-form-reels` (9:16).

## In words
One word at a time, no pop: each word holds until the next starts; lower case; accent + Playfair italic about every 1.5-2 s; ~50/50 creator and B-roll.

## Not reproduced (effect-by-effect recreation candidates)
- B-roll clips 0.9-1.5 s (Benefic has no B-roll track yet)
- slow zoom out on the creator
- Caveat handwriting notes

Fonts: the pack's main and caption fonts come from your creator profile, which is not set up, so Inter stands in. Playfair Display Italic (the pack's emphasis font) is in assets/fonts. The accent colour is Benefic's until you set yours (profile.json "design.colors.accent").

## Rules (from the user's notes)
- Sound effects stay soft and swooshy under the voice: no loud or gimmicky hits on a graphic (Old Books n4).
- Captions sit low, around 0.76 of the frame height, never up by the face (n9).
- Calm, not cartoony: no tilted or bouncing statement cards, no italic-joke subject lines; flat cards that rise in (n10).
- Full-screen statement cards get the night-class version (gfx.json `alts` → `template: "nightclass"`, `presenter: true`), and it is the one used: text centred on the frame, the speaker's real footage in a rounded panel at the bottom with only the head cut out above it, the one-word caption just over the head (n12, n14).
- When the speaker quotes an ad, headline or document, show it inside the night-class layout as a document: `params.inner: "doc-scroll"`, the spoken line highlighted word-for-word (`join: true`), spelled exactly as said, with a short heading from the words just before it (n13).
