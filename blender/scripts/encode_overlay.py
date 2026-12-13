"""RGBA PNG sequence -> ProRes 4444 .mov with alpha (+ an H.264 preview over a dark backdrop).
usage: python encode_overlay.py <png_dir> <out_base_without_ext> [fps=30]"""
import os, re, subprocess, sys, tempfile, shutil
src, base = sys.argv[1], sys.argv[2]
fps = sys.argv[3] if len(sys.argv) > 3 else "30"
files = sorted((int(re.findall(r"(\d+)", f)[-1]), f) for f in os.listdir(src) if f.endswith(".png"))
tmp = tempfile.mkdtemp(dir=os.path.dirname(os.path.abspath(src)))
for n, f in files:
    shutil.copyfile(os.path.join(src, f), os.path.join(tmp, f"{n:04d}.png"))
pat = os.path.join(tmp, "%04d.png")
st = str(files[0][0])
os.makedirs(os.path.dirname(base), exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", fps, "-start_number", st, "-i", pat,
                "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-alpha_bits", "16",
                "-vendor", "apl0", base + ".mov"], check=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", fps, "-start_number", st, "-i", pat,
                "-f", "lavfi", "-i", "color=c=0x23252c:s=1080x1920",
                "-filter_complex", "[1:v][0:v]overlay=shortest=1,format=yuv420p", "-r", fps,
                "-c:v", "libx264", "-crf", "16", base + "_preview.mp4"], check=True)
shutil.rmtree(tmp)
print("ok", len(files), "frames ->", base + ".mov")
