# BLENDER

3D animation templates for videos. Open Claude Code in this folder and just say what you want.

## Feature a book (book turntable)
1. Make a folder `books/<book-name>/` and drop in `front.jpg` (the flat cover scan). `spine.jpg` and `back.jpg` are optional.
2. Say: **"render the book animation for <book-name>"**. You get a preview still to approve, then the export.
3. Output: `renders/<book-name>/<book-name>_16x9.mov` and `_9x16.mov`, transparent background, ready to drop over footage.

Optional `book.json` in the book folder: `{ "spine_title": "MY BOOK", "thickness_mm": 25 }`.

## A new animation
Say **"storyboard a new animation: ..."** and add any reference images to `storyboards/<name>/refs/`.
The flow is brief, then references, then the beat table (you approve it), then preview stills (you approve them), then the final render.
Each new animation becomes a template you can re-export with different images or text.

## Working live in Blender
Open Blender and the MCP add-on starts by itself, so Claude can see and adjust your open scene.
Check it's connected with `/mcp` in Claude Code (server: `blender`).

## By hand
```powershell
& ".\scripts\blender.ps1" render-book <slug> -Preview          # 3 stills, ~30 s
& ".\scripts\blender.ps1" render-book <slug>                   # 16x9 + 9x16 .mov
& ".\scripts\blender.ps1" render-book <slug> -Aspect 9x16 -Cycles
& ".\scripts\blender.ps1" render-book -All                     # every book
& ".\scripts\blender.ps1" build-template                       # editable .blend of the template
```
