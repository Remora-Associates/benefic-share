"""Storyboard board: frames over a checkerboard with beat captions -> board.html + board.png (via headless Edge).

python scripts/make_board.py storyboards/<name>/board.json
board.json: {"title": "...", "sub": "...", "notes": "...", "beats": [{"img": "frames/x.png", "time": "...", "beat": "...", "desc": "..."}]}
"""
import html
import json
import os
import subprocess
import sys

cfg_path = os.path.abspath(sys.argv[1])
base = os.path.dirname(cfg_path)
cfg = json.load(open(cfg_path, encoding="utf-8"))
n = len(cfg["beats"])
W = 230
cards = []
for i, b in enumerate(cfg["beats"], 1):
    cards.append(f"""<div><div class="frame"><img src="{html.escape(b['img'])}"><div class="num">{i}</div></div>
<div class="t">{html.escape(b['time'])}</div><div class="b">{html.escape(b['beat'])}</div><div class="d">{html.escape(b['desc'])}</div></div>""")
page = f"""<!doctype html><html><head><meta charset="utf-8"><title>{html.escape(cfg['title'])}</title><style>
*{{box-sizing:border-box}} html,body{{margin:0;background:#0B0B10;color:#f2f2f4;font-family:"Segoe UI",system-ui,sans-serif}}
.board{{width:{n * (W + 14) + 66}px;padding:36px 40px}} h1{{margin:0 0 6px;font-size:38px;font-weight:600;letter-spacing:-1px}} h1 span{{color:#8a8a94;font-weight:400}}
.sub{{font-size:16px;color:#b9b9c1;margin-bottom:24px;line-height:1.45;max-width:1700px}}
.grid{{display:grid;grid-template-columns:repeat({n},{W}px);gap:14px}}
.frame{{position:relative;width:{W}px;height:{W * 16 // 9}px;border-radius:10px;overflow:hidden;
background-color:#3a3a40;background-image:linear-gradient(45deg,#4a4a52 25%,transparent 25%),linear-gradient(-45deg,#4a4a52 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#4a4a52 75%),linear-gradient(-45deg,transparent 75%,#4a4a52 75%);background-size:16px 16px;background-position:0 0,0 8px,8px -8px,-8px 0}}
.frame img{{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}}
.num{{position:absolute;left:8px;bottom:8px;width:28px;height:28px;border-radius:50%;background:#fff;color:#000;font-weight:700;font-size:14px;display:flex;align-items:center;justify-content:center}}
.t{{font-size:12.5px;color:#7d7d87;margin-top:9px}} .b{{font-size:16px;font-weight:600;margin:2px 0 4px}} .d{{font-size:13px;color:#b9b9c1;line-height:1.42}}
.notes{{margin-top:24px;font-size:15px;color:#b9b9c1;line-height:1.6;max-width:1700px}}
</style></head><body><div class="board"><h1>{html.escape(cfg['title'])} <span>{html.escape(cfg.get('meta', ''))}</span></h1>
<div class="sub">{html.escape(cfg['sub'])}</div><div class="grid">{''.join(cards)}</div><div class="notes">{cfg.get('notes', '')}</div></div></body></html>"""
out_html = os.path.join(base, "board.html")
open(out_html, "w", encoding="utf-8").write(page)
edge = next(p for p in [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"] if os.path.exists(p))
width = n * (W + 14) + 66
subprocess.run([edge, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--window-size={width},{W * 16 // 9 + 420}",
                f"--screenshot={os.path.join(base, 'board.png')}", "file:///" + out_html.replace("\\", "/")], check=True,
               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
print("board:", os.path.join(base, "board.png"))
