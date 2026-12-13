"""Regenerate the editable template .blend (uses books/_sample if present, else plain covers).

Run: scripts/blender.ps1 build-template
Open book-turntable.blend in Blender to tweak by hand. Anything worth keeping goes back into
template.json / book_lib.py, since renders always rebuild the scene from code.
"""
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import book_lib  # noqa: E402

root = os.path.dirname(os.path.dirname(HERE))
sample = os.path.join(root, "books", "_sample")
cfg = book_lib.load_config()
book_lib.build_scene(sample if os.path.isdir(sample) else None, cfg, "16x9", "eevee")
out = os.path.join(HERE, "book-turntable.blend")
bpy.ops.wm.save_as_mainfile(filepath=out)
print(f"[book] template saved: {out}")
