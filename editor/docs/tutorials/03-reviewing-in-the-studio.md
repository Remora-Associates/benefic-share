# Reviewing in the Studio

Open a video from the **Films** page (click its card) or with `benefic studio my-video`. The review page is laid out like this:

- **Top row**: switch video, **Live edit / Rendered**, compare (**Single / Side by side / Wipe / Difference**), GFX / Mix / Grade toggles, **Safe zones**, the stage pills.
- **Tool rail** on the left: the drawing tools.
- **The picture**, with the transport under it.
- **Side panel**: Notes · Script · Plan · Grade · Sound · Clips · Checks, with **Send to Claude** at the bottom.
- **The dock**: the edit bar and the timeline.

## Live edit or Rendered

- **Live edit** plays the edit straight from the proxies with the mic sound: no render needed, so trims show instantly.
- **Rendered** plays the last `cut.mp4`.

## Leave a note

1. Pause where something should change.
2. **Click the picture** at the spot (or press **N**). A small quick-note box opens beside the pin.
3. Type what should change. **Enter** saves, **Shift+Enter** is a new line, **Esc** cancels.
4. For a note about a stretch, set a range first: **I** at the start, **O** at the end, then add the note.
5. When you have all your notes, click **Send to Claude**.

Claude gets each note with the frame (and your drawing), the words being said and the exact time, fixes it at the right stage (cut, graphic, captions, colour, sound) and marks it **fixed** with a one-line reply.

## Draw on the frame

| Key | Tool |
|---|---|
| V | Note (click to pin a note) |
| P | Pen |
| A | Arrow |
| R | Box |
| E | Circle |
| T | Text |
| X | Eraser (click a shape) |

The colour and width button sits under the tools; Undo and Clear are below it. The drawing is saved with the note.

## Trim the cut yourself

On the **VIDEO** lane of the timeline: drag a segment's edge to trim or restore, **S** splits at the playhead, **Delete** removes the selected segment, **Ctrl+Z** undoes. Then click **Apply & render**. Claude is told that you edited; nothing else is needed.

## Compare

**Side by side**, **Wipe** (drag the divider) and **Difference** show the live edit against the rendered cut, so you can see exactly what a change did.

## Check fixes

When Claude has fixed notes, the card says "fixes to check". The **Check fixes** tour plays only the changed moments with before / after:

- **Y** approves a fix (tick **make it a rule** to make Claude remember it for next time).
- **B** flips before ⇄ after.
- **Reopen** with a reason if it's still wrong.

## Keys

| Key | Does |
|---|---|
| Space / K | play / pause |
| J / L | shuttle back / forward (1× 2× 4× 8×) |
| ← / → | one frame |
| Shift+← / → | 5 seconds |
| Home / End | start / end |
| [ / ] | slower / faster |
| I / O | range start / end (Shift+I / Shift+O go there) |
| \ | loop the range |
| , / . | previous / next note |
| N | new note at this frame |
| G | type a time: `1:23.45`, `83.4`, `f1234`, `+2`, `-0.5`, `+10f` |
| Z / Shift+Z | zoom to the range / whole video |
| + / − | timeline zoom |
| F | fullscreen the editor |
| U | mute |
| Shift+G | graphics on / off |
| C | grade before / after |
| M | mix on / off |
| ? | all the keys |

## No MCP connection?

The **Copy** button (top row) puts every note with its frame path, and any unsaved trims, on the clipboard. Paste it into the chat with Claude.
