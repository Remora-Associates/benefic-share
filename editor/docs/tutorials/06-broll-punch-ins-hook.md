# B-roll, punch-ins and the hook

These all live in the job's `gfx\gfx.json` and are drawn by the same graphics composite the preview and the export use. Ask Claude in plain words ("add punch-ins", "put my desk clip over the bit about my setup"), or run:

```
benefic moves my-video --suggest
benefic moves my-video
```

`--suggest` writes moves into `gfx.json` (add `--replace` to take its suggestions over your own); the second command renders them.

## Punch-ins, pushes and drift

| Kind | What you see | Good for |
|---|---|---|
| `punch` | snaps in on the face (about 1.12×), holds, snaps out | hiding a jump cut, stressing a word |
| `push` | eases in over 0.6 s | building into an important line |
| `drift` | a slow creep from 1.00 to about 1.05 | keeping a long take alive |

```
"moves": [{ "kind": "punch", "from": 12.4, "to": 14.2, "scale": 1.12 }]
```

Times are seconds of the cut. The zoom is anchored on your face. Checked rules: scale at most 1.35, a punch at least 0.8 s, at most 1.5 punch-ins a minute, no move while words-behind or a background effect is on screen.

## B-roll

Put clips or pictures in `inbox\my-video\broll\` (or download one: `benefic fetch my-video <url> --as broll`, and check the licence in the `.fetch.json` it writes). Then either plan a B-roll beat in the beat map, or place one by hand:

```
"inserts": [{ "id": "I1", "on": 8.2, "off": 10.4, "file": "inbox/my-video/broll/desk.mp4", "layout": "full" }]
```

- `"layout": "full"`: the clip covers the frame.
- `"layout": "split"`: the clip fills the top half and you move into the bottom half.

Every insert is conformed to the cut: retimed to fit (slowed to 0.7× at most, else looped), cover-cropped, and its brightness and saturation pulled toward your picture. Switches snap onto real cuts. Checks: you stay on screen at least 65 % of the video, B-roll ideally 20-35 %, at most 3 inserts a minute.

## The hook

A two-line hook block on screen from the very first frame:

```
"hook": { "lines": ["I cut 40 hours of editing", "down to one prompt"], "until": 3 }
```

At most 2 lines of 34 characters. A clip made from a long recording gets its hooks suggested automatically. The checks warn if nothing new is on screen in the first 1.5 s.

## See them

The **Effects** page has previews of every move, both B-roll layouts, the hook and the background effects.
