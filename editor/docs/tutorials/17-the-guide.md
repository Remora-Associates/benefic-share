# The Guide: steer the edit before it renders

Once you've picked a style (New edit), the video opens on the review page with the **Guide** tab on the right. It walks
through the edit one step at a time: **Style → Rough cut → Hook → Look → Visuals → Preview → Export**.

Every step opens already set to **Claude's pick**. Change what you want, or press **Next** to keep it. Pressing Next all
the way through gives exactly the edit Claude would make on its own. **Use Claude's picks for the rest** skips to the
preview at any point.

## Rough cut

Claude's cut is on the left of the buttons. You can change it in two ways, and both play straight away from your
footage, with nothing rendered yet:

- **Pause length:** *Keep pauses* (up to 0.45 s between words), *Short* (0.25 s), *Tight* (0.12 s) or *Tightest* (0.06
  s). All four are worked out up front, so switching is instant. The line under the buttons shows the length.
- **Take out fillers:** removes "um", "uh" and the like, with their pause.
- **Click a word** to take it out (it's struck through). Click a grey word to put it back, including the takes Claude
  cut.

**Undo** steps back, and **Back to Claude's cut** starts again. When you press **Next**, a changed cut is rendered while
you carry on. An unchanged one isn't touched.

## Hook

The first 1.5 seconds decide whether people stay. You get 3–5 options. Until Claude writes its own, they're the
strongest lines you actually said: your opening line, questions, numbers, lines that talk to the viewer. You can also
choose **No text hook**.

- Edit the **words on screen** if you like. They go into two lines.
- **Hear it** plays the line from your footage.
- **Move this line to the very start:** a stronger line from later opens the video, then the cut carries on as before.
- **Hook style:** *block* (dark), *accent* (your colour), *glass* (a dark see-through pill) or *serif* (a big italic
  headline with no box). The little picture shows it over your video.

## Look

Captions (on/off, style, position, size), zoom (punch-ins on you: off, gentle, normal, lots), colour and finishing
look, music (on/off, where the track starts), sound effects (on, quiet, off) and their levels. The small pictures are the
effects library's previews on your own footage.

- **Anything else?** Type it in your own words. Claude gets it.
- Only what you change is saved, into the video's own settings.
- **Save my look** keeps the whole set under a name. **Load a saved look** brings it back on the next video.
- Change the same thing the same way on two videos, and Benefic offers **Save as my rule**. It then applies to every
  video (and is written into `presets/RULES.md`).

## Fixing things after the preview

On the review page, the lanes under the video (GFX, CAPS, SFX, B-ROLL) show every item with its id. Hover or click one,
or press `[` and `]` to jump between them.

- **Edit** (Shift+E): change a caption's words or a graphic's text, mute a sound, take out a stretch, or change the
  levels. Benefic applies it, re-renders only what it needs, and checks that the change really is in the new preview.
  If it isn't, it says so.
- A **note** attaches itself to the item on screen, and you can tag it (Wording, Timing, Colour, Remove, Add, Image,
  Design, Audio), so Claude goes straight to the right place.
- **Approve + these notes:** approve and give your last changes in one go. Claude applies them, and the final renders
  without another review round.

## Visuals, Preview, Export

**Visuals** shows the picture moments Claude planned, with their options. **Build my preview** asks Claude to make the
rest with your choices. Only the final review stays for you to approve. Then you watch it, leave notes or approve, and
Claude renders the final MP4 from your camera files.
