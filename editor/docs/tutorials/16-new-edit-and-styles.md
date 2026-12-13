# Starting a video: New edit and the Styles page

Pick the style **before** anything is edited, while you watch every style move on your own footage.

## 1. New edit

Click **New** at the top of the Studio's left rail.

- **Make a new video:** type a name (for example `tier-list-tools`) and press **Make it**. Benefic makes
  `inbox\<name>\raw`, `audio`, `broll` and `music`.
- **Or pick one that is waiting:** every inbox video that hasn't been edited yet is listed.

On the video's page, drop your footage onto the box. Videos go into `raw`, audio files into `audio`. You can also press
**Open the folder** and copy files in yourself. A file already in the inbox is never replaced.

As soon as the footage is there, Benefic starts on it **on this PC**: it checks the footage and transcribes it. The steps
show as ✔ when they are done. If you copied files in yourself, press **Get it ready**.

## 2. The recommendation

When the transcript is ready, a banner shows the two styles that fit best, why, and the first minute of what you said
("Heard: …"). Those two cards come first and are marked **Recommended**. At first the engine makes the pick from your
words. Claude can replace it with its own pick and reasons, and the banner then says **Claude recommends**.

## 3. Pick the style

Every card plays an **8 second sample on your own footage** when you hover over it (one at a time). The badges say why a
style fits or doesn't: *Recommended*, *Fits* (from Help me pick), *Yours*, *16:9*, *not 9:16* for a vertical video,
*needs B-roll*, *special footage*, *cut-out*.

- **Help me pick:** type a sentence about the video ("a tier list of my favourite tools") or tick what's in it. The two
  best styles are marked **Fits**. It runs in the page, with no AI.
- **Click a card** for details: the sample big, what it's best for, its pace, and what Benefic doesn't reproduce in that
  style yet.
- **Use this style** sets up the edit in that style. Claude is told straight away and starts the edit.

### Mixing two styles

In a card's details you can borrow parts of another style: its **captions**, its **colours and fonts**, its **colour
grade**, its **SFX and music**, or its **graphics pacing**. For example, use the business reel but with the explainer's
captions. Only parts a style can lend are offered. A motus style draws the whole frame, so it doesn't mix.

The same from the chat or a terminal:

```
benefic styles                              # every style, with what it looks like
benefic styles my-video                     # the recommendation for a video
benefic edit my-video --preset pack-business --mix captions=pack-explainer
```

## The Styles page

**Styles** in the rail shows the same gallery without a video, to browse. Tabs: short reels (9:16), long-form (16:9),
captions only, all.

## Where the samples come from

`benefic library` renders them. A Benefic style is shown on 8 seconds of your own footage: graded and finished the way
the style does it, its captions on your real words, and a graphic in its own colours and fonts. A motus style is 8
seconds of its own render of your footage. You have no 16:9 footage yet, so 16:9 styles show your vertical take centred
over a blurred copy. Run `benefic library` again after adding or changing a style.
