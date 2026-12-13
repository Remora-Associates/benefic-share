"""Animatic from a rendered RGBA PNG sequence: copies frames to <out>/frames/f_0001.png (for filmstrip.py), then
animatic.mp4 + animatic_half_speed.mp4 over a dark backdrop with the frame number burned in.
usage: python make_animatic.py <src_dir> <out_dir> [fps=30]"""
import os, re, subprocess, sys, shutil
src, out = sys.argv[1], sys.argv[2]
fps = int(sys.argv[3]) if len(sys.argv) > 3 else 30
fr_dir = os.path.join(out, "frames")
os.makedirs(fr_dir, exist_ok=True)
files = sorted((int(re.findall(r"(\d+)", f)[-1]), f) for f in os.listdir(src) if f.endswith(".png"))
for n, f in files:
    shutil.copyfile(os.path.join(src, f), os.path.join(fr_dir, f"f_{n:04d}.png"))
start = files[0][0]
pat = os.path.join(fr_dir, "f_%04d.png")
vf = ("[1:v][0:v]scale2ref[bg][fg];[bg][fg]overlay=shortest=1,"
      "drawtext=fontfile='C\:/Windows/Fonts/consola.ttf':text='f%{eif\:n+" + str(start) + "\:d}':x=20:y=20:fontsize=h/40:fontcolor=white@0.8,"
      "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p")
for name, rate in (("animatic.mp4", fps), ("animatic_half_speed.mp4", fps / 2)):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(rate), "-start_number", str(start), "-i", pat,
                    "-f", "lavfi", "-i", "color=c=0x23252c:s=16x16", "-filter_complex", vf, "-r", str(fps),
                    "-c:v", "libx264", "-crf", "18", os.path.join(out, name)], check=True)
print("ok", len(files), "frames ->", out)
