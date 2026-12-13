# Benefic

Private repo. Personal use only: it contains third-party code (motus, HyperFrames blocks, Blender MCP, RUBRIC Scripts and
RUBRIC Storyboards by ROBONUGGET) that is **not** ours to redistribute. Never make this repo public.

| Folder | What | Lives on Z: at |
|---|---|---|
| `editor/` | Benefic, the video editor: engine, Studio (127.0.0.1:50300), skills, presets, docs | `OS SYSTEM\EDITOR\Benefic` |
| `scripts/` | RUBRIC Scripts (127.0.0.1:50011): script review before recording | `OS SYSTEM\ROBONUGGET\robonuggets-rubric-scripts\rubric-scripts` |
| `storyboards/` | RUBRIC Storyboards (127.0.0.1:5303): boards + pinned comments | `OS SYSTEM\ROBONUGGET\rubric-storyboards-beta-v0.1\rubric-storyboards` |
| `blender/` | Blender workspace: templated animations, storyboard specs, Blender MCP | `OS SYSTEM\BLENDER` |
| `tools/` | `sync-repo.ps1` (refresh this repo), demo-preview builders | – |

## Previews
The Effects page previews in `editor/assets/library/previews/` are rendered by the real engines over a stock demo clip
(a presenter with a headset, Magnific), not over our own footage. To rebuild them:

```powershell
node tools\make-demo-job.mjs "C:\Users\User\Downloads\0_Man_Headset_1280x720.mp4"   # once: makes projects\_demo-headset
powershell -File tools\build-demo-previews.ps1                                         # renders into Benefic\.cache\demo-library
```

## What is NOT in the repo (stays on Z:)
Footage and jobs (`inbox/`, `projects/`), renders, `retro/`, caches, the Python venv (`engine/py/.venv`) and model weights
(`engine/py/models`, see `editor/engine/py/README.md` to reinstall), music/SFX packs, the RUBRIC Scripts data and TTS
voices, the Storyboards projects, Blender renders and board frames, and every secret (`env.local`, keys: environment
variables only).

## Updating
```powershell
powershell -File tools\sync-repo.ps1      # mirrors the four folders here + scans for keys
git add -A; git commit -m "sync"; git push
```
