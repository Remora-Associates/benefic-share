# Troubleshooting

Every Benefic error comes back as `{error, fix}`: the `fix` line says what to do. Start with:

```
benefic doctor
```

## Common problems

| Problem | What to do |
|---|---|
| The Studio says "The Studio server is not answering" | Start it again: `benefic studio`. It stops by itself after 6 idle hours. |
| The Studio page looks old after an update | Reload the browser tab (Ctrl+F5). |
| A step "is not approved" | Approve the earlier stage in the Studio (Approve in the top bar), or `benefic approve my-video <stage>`. Gates keep the order. |
| "The cut changed after the beat map was timed" | Run `benefic plan my-video` (re-bases the plan), then approve it again. |
| The mic didn't sync ("not-found") | Check the WAV is the right take and in `inbox\my-video\audio\`; the camera clip needs its own sound to sync against. |
| Variable frame rate (VFR) warning | Say yes to a CFR copy: a new file is written next to the original (the original is never changed). |
| A render seems stuck | The **Renders** page shows it; **Stop** it and **Again**. `benefic locks` shows who holds the GPU / render slots. |
| A graphic fails "number not said" | Every number on screen must be spoken in that beat; write "10K", not "10,000". |
| Caption contrast fails | Leave `scrim` on (the default), change the caption look, or move the caption. |
| "only N GB free" | Free space on Z: (projects\ proxies and engine\py\models are the big ones). Benefic never writes to C:. |
| The Effects page is empty | Run `benefic library` (renders the previews, a few minutes). |
| No GPU encode | Update the NVIDIA driver; CPU encoding works meanwhile, just slower. |

## Where to look

Each stage writes a report in `projects\my-video\`:

- `intake-report.md`
- `cut-review.md` and `conform\verify.md`
- `audio-report.md`
- `beatmap-review.md`
- `gfx-review.md`
- `grade-report.md`
- `sound-report.md`
- `qa-report.md`
- `export-report.md`
- `deliver-report.md`

Claude reads them for you; ask "what did the QA say?".

## Safety rules Benefic keeps

- Nothing in `inbox\` is ever changed or deleted.
- Stages run in order; you approve the gates you kept.
- Results are measured, not trusted: loudness, frames, lip sync and contrast are checked on the written files.
- Everything is stored on Z:.
