# Old Books, New Inbox

**Approved** 2026-12-01, made from the finished edit "Old Books, New Inbox your best claim your worst subject line".
Say: **"use the old books, new inbox style"**. Extends `pack-personal` (captions, colours, fonts, soft sound), so its rules
apply too; the ones below are this style's whole look in one place.

## The look
- 9:16 talking head, mostly the speaker on camera, a short two-line hook over the first sentence.
- Captions: one word at a time, lower case, low in the frame (~0.76 of the height), never up by the face; italic accent word now and then.
- Small flat cards (`tag`) for side points; calm, no tilting, bouncing or cartoony motion.
- **Full-screen moments = night-class** (set up by `benefic gfx --suggest` from design.json): dark dotted board, text centred
  with an accent bar, the speaker's real footage in a rounded panel at the bottom, only the head cut out where it rises above
  the panel, the one-word caption just over the head. The original card stays as the other Version button in the Studio.
- **A quoted ad, headline or document** = night-class with `params.inner: "doc-scroll"`, `join: true`, a short `heading` from
  the words just before it and a `docTitle`; the line highlighted word-for-word, spelled exactly as spoken.
- Sound: soft swooshy swishes in and out of full-screen cards, low pops on small cards, nothing loud or gimmicky; music bed well under the voice; master -13 LUFS (profile).
- Punch-ins only to hide visible jump cuts.
- Brand kit: the user's own videos use kit `remora` (`benefic kit use <job> remora`).
- Export: the MP4 only, no DaVinci Resolve timeline (export.json `"resolve": false`).

## Rules (from the user's notes on the source video)
- n4: sound effects soft and swooshy under the voice.
- n9: captions low (~0.76), off the face.
- n10: calm flat cards that rise in; no tilted statement cards or italic-joke subject lines.
- n12, n14: full-screen statement cards use night-class with the presenter cut-out, text centred.
- n13: a quoted ad/headline is shown as a document inside night-class, spelled as said.
