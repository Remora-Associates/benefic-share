# Several videos at once

You can have several videos in progress, reviewed side by side, while others render. Nothing collides: the machine is shared through slots.

## 1. Run several edits

Tell Claude "edit a, b and c", or run:

```
benefic batch video-a video-b video-c --go
```

Each video's edit loop runs side by side; every output line is prefixed with `[video-a]` and so on, and at the end you get each one's next step. Without `--go` it only shows their status.

## 2. Machine slots

Heavy work takes a slot so the computer isn't choked:

- **GPU slot**: every model run (transcription, face scans, the matte). An 8 GB card holds one model at a time, so others wait their turn.
- **Render slots**: heavy encodes (cut, graphics, grade, sound, export).

```
benefic locks                         # who holds what
benefic locks --slots gpu=1,render=2  # change the number of slots
```

A slot left by a crashed process is taken over automatically.

## 3. The render queue

The Studio's **Renders** page is one queue for every video:

- Renders started from the Studio (Apply & render, a saved grade or mix) wait their turn.
- **Studio renders side by side** sets how many run at once (default 1).
- One render per video at a time: a second one for the same video is refused.
- **Stop** a running render, **Remove** a queued one, **Again** for a failed one.

The chip in the top bar shows how many are rendering / queued.

## 4. Review several

- The **Films** page shows every video with its status: "needs you", "Claude's turn", "rendering", "finished". Filter to **Needs you** to see what's waiting.
- The **Now** page groups them: working, waiting for you, Claude's turn, renders.
- Tell Claude "review a and b": it listens on all of them at once and handles whichever one you send notes on first.
