"""Benefic M19: person matte for chosen frame ranges of a video (words behind the speaker, background blur / swap).

  python matte.py VIDEO SPEC.json OUTDIR [ffmpeg]

SPEC.json = {"fps": 30, "jobs": [{"name": "B07", "a": n0, "b": n1}], "shots": [frame, ...] (hard cuts: the temporal filter
            restarts there), "input": ["-f", "concat", "-safe", "0"] (optional: VIDEO is an ffconcat list), "size": 1024}
Out: OUTDIR/<name>.mkv  alpha only (gray, FFV1 lossless), the video's own size, frames a..b;  OUTDIR/<name>.json stats.
M30 still cut-out: SPEC.json = {"stills": [{"in": "photo.jpg", "out": "photo.png"}]} (VIDEO is ignored, pass "-"): each picture's
background removed with the same model + guided filter → an RGBA PNG at the picture's own size (longest side capped at 4096).

Method (ideas from ghost-editor's matte.py, MIT, rewritten in torch for the GPU; nothing copied):
  1. BiRefNet-portrait (ZhengPeng7, MIT weights; model code in vendor/birefnet, read in full, unmodified) at 1024x1024, fp16 on
     CUDA, the model's own probabilities (no per-frame min/max stretch: that makes the alpha pump).
  2. temporal: median of 3 neighbouring frames, then a dead-band EMA (small changes are damped: edge shimmer; big ones pass:
     a moving hand leaves no ghost); both restart at a shot change.
  3. fast guided filter (He, Sun & Tang 2010; He & Sun 2015): the low-res alpha is upsampled against the full-size frame, so the
     edge follows real hair and shoulders, allowed to move only near the model's own 50 % contour; then gentle levels.
"""
import json, os, subprocess, sys, time, types
import numpy as np
import torch
import torch.nn.functional as F

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# kornia is imported by the model file for one training-only loss (laplacian); inference never calls it
_k = types.ModuleType('kornia'); _kf = types.ModuleType('kornia.filters')
def _training_only(*a, **k): raise RuntimeError('kornia.laplacian is only used when training BiRefNet')
_kf.laplacian = _training_only; _k.filters = _kf
sys.modules.setdefault('kornia', _k); sys.modules.setdefault('kornia.filters', _kf)

from safetensors.torch import load_file  # noqa: E402
from vendor.birefnet.birefnet import BiRefNet  # noqa: E402
from vendor.birefnet.BiRefNet_config import BiRefNetConfig  # noqa: E402

video, specf, outdir = sys.argv[1], sys.argv[2], sys.argv[3]
ffmpeg = sys.argv[4] if len(sys.argv) > 4 else 'ffmpeg'
spec = json.load(open(specf, encoding='utf-8'))
FPS = float(spec.get('fps', 25)); SIZE = int(spec.get('size', 1024)); INP = spec.get('input', [])
WEIGHTS = os.path.join(HERE, 'models', 'birefnet-portrait', 'model.safetensors')
dev = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
dtype = torch.float16 if dev.type == 'cuda' else torch.float32

def probe_size(f, concat=False):
    r = subprocess.run([os.path.join(os.path.dirname(ffmpeg), os.path.basename(ffmpeg).replace('ffmpeg', 'ffprobe')), '-v', 'error', *(['-f', 'concat', '-safe', '0'] if concat else []), '-select_streams', 'v:0',
                        '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout.strip().splitlines()[0].split(',')
    return int(r[0]), int(r[1])


STILLS = spec.get('stills') or []
if not STILLS: W, H = probe_size(video, bool(INP))

t_load = time.time()
net = BiRefNet(config=BiRefNetConfig(bb_pretrained=False))
net.load_state_dict(load_file(WEIGHTS))
net = net.eval().to(dev, dtype)
MEAN = torch.tensor([0.485, 0.456, 0.406], device=dev).view(1, 3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225], device=dev).view(1, 3, 1, 1)
LOAD_S = round(time.time() - t_load, 2)


def frames(a, b):
    """Frames a..b (inclusive) of the video, RGB uint8 HxWx3. Decoded on a thread a few frames ahead (M30: the GPU never waits on ffmpeg)."""
    import queue, threading
    n = b - a + 1
    ss = ['-ss', f'{max(0.0, (a - 0.25) / FPS):.6f}']
    # 2026-12-14: an input seek into an ffconcat list (the export's camera-original parts) is NOT frame-exact: the concat demuxer
    # lands on a keyframe (B01 of mm-sale-borrowed came out 16 frames late, so the cut-out was where the head would be 0.64 s
    # later). For a concat input, seek on the output side (decode from the start, drop by timestamp): frame-exact.
    pre, post = (ss, []) if not INP else ([], ss)
    p = subprocess.Popen([ffmpeg, '-v', 'error', '-nostdin', *INP, *pre, '-i', video, *post, '-frames:v', str(n), '-an',
                          '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
    q = queue.Queue(maxsize=8)
    def reader():
        for _ in range(n):
            raw = p.stdout.read(W * H * 3)
            if len(raw) < W * H * 3: break
            q.put(np.frombuffer(raw, np.uint8).reshape(H, W, 3).copy())
        q.put(None)
    th = threading.Thread(target=reader, daemon=True); th.start()
    while True:
        fr = q.get()
        if fr is None: break
        yield fr
    th.join(); p.stdout.close(); p.wait()


@torch.inference_mode()
def model_alpha(rgb):
    """The model's alpha at SIZE x SIZE (float32 0-1, on the device) and the frame as a float tensor (3, H, W)."""
    t = torch.from_numpy(rgb).to(dev).permute(2, 0, 1).float().div(255.0)
    x = F.interpolate(t[None], size=(SIZE, SIZE), mode='bilinear', align_corners=False)
    y = net(((x - MEAN) / STD).to(dtype))[-1]
    return y.float().sigmoid()[0, 0], t


def box(x, r):
    """Mean over a (2r+1)^2 window, reflect padding; x: (..., h, w)."""
    sh = x.shape; x4 = x.reshape(-1, 1, sh[-2], sh[-1])
    y = F.avg_pool2d(F.pad(x4, (r, r, r, r), mode='reflect'), 2 * r + 1, stride=1)
    return y.reshape(sh)


@torch.inference_mode()
def guided(I, p_low, r=8, eps=1e-3, s=2, band=3):
    """Colour-guided fast guided filter: I (3,H,W) 0-1, p_low (h,w) → alpha (H,W)."""
    Hh, Ww = I.shape[1:]
    h, w = Hh // s, Ww // s
    Is = F.interpolate(I[None], size=(h, w), mode='area')[0]
    p = F.interpolate(p_low[None, None], size=(h, w), mode='bilinear', align_corners=False)[0, 0]
    rl = max(1, r // s)
    mI = box(Is, rl); mp = box(p, rl)
    cov = box(Is * p[None], rl) - mI * mp[None]
    R, G, B = Is[0], Is[1], Is[2]
    vrr = box(R * R, rl) - mI[0] ** 2 + eps; vrg = box(R * G, rl) - mI[0] * mI[1]; vrb = box(R * B, rl) - mI[0] * mI[2]
    vgg = box(G * G, rl) - mI[1] ** 2 + eps; vgb = box(G * B, rl) - mI[1] * mI[2]; vbb = box(B * B, rl) - mI[2] ** 2 + eps
    irr = vgg * vbb - vgb * vgb; irg = vgb * vrb - vrg * vbb; irb = vrg * vgb - vgg * vrb
    igg = vrr * vbb - vrb * vrb; igb = vrb * vrg - vrr * vgb; ibb = vrr * vgg - vrg * vrg
    det = vrr * irr + vrg * irg + vrb * irb
    c0, c1, c2 = cov[0], cov[1], cov[2]
    a = torch.stack([(irr * c0 + irg * c1 + irb * c2) / det, (irg * c0 + igg * c1 + igb * c2) / det, (irb * c0 + igb * c1 + ibb * c2) / det])
    b = mp - (a * mI).sum(0)
    ma = F.interpolate(box(a, rl)[None], size=(Hh, Ww), mode='bilinear', align_corners=False)[0]
    mb = F.interpolate(box(b, rl)[None, None], size=(Hh, Ww), mode='bilinear', align_corners=False)[0, 0]
    q = (ma * I).sum(0) + mb
    coarse = F.interpolate(p_low[None, None], size=(Hh, Ww), mode='bilinear', align_corners=False)[0, 0]
    if band:   # the guide may move the edge only near the model's own 50 % contour (elsewhere it would invent blocks)
        m = (coarse > 0.5).float()[None, None]
        k = 2 * band + 1
        dil = F.max_pool2d(m, k, 1, band); ero = -F.max_pool2d(-m, k, 1, band)
        wgt = F.avg_pool2d(F.pad(dil - ero, (band, band, band, band), mode='replicate'), k, 1)[0, 0]
        q = coarse + wgt * (q - coarse)
    lo, hi = 0.03, 0.97   # drop the model's faint haze on the background and pin-holes inside the body
    return ((q - lo) / (hi - lo)).clamp(0, 1)


def median3(a, b, c): return torch.maximum(torch.minimum(a, b), torch.minimum(torch.maximum(a, b), c))


class DeadbandEMA:
    def __init__(self, kmin=0.4, tau=0.2): self.kmin, self.tau, self.prev = kmin, tau, None
    def reset(self): self.prev = None
    def __call__(self, a):
        if self.prev is not None:
            d = a - self.prev
            a = self.prev + (d.abs() / self.tau).clamp(self.kmin, 1.0) * d
        self.prev = a
        return a


os.makedirs(outdir, exist_ok=True)
if STILLS:   # M30: background removed from still pictures → RGBA PNG (no temporal filter: one frame)
    done = []
    for st in STILLS:
        t0 = time.time(); w, h = probe_size(st['in'])
        k = min(1.0, 4096 / max(w, h)); w2, h2 = max(2, int(w * k) // 2 * 2), max(2, int(h * k) // 2 * 2)
        raw = subprocess.run([ffmpeg, '-v', 'error', '-nostdin', '-i', st['in'], '-frames:v', '1', '-vf', f'scale={w2}:{h2}:flags=lanczos', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
                             capture_output=True).stdout
        img = np.frombuffer(raw[:w2 * h2 * 3], np.uint8).reshape(h2, w2, 3)
        lo, _ = model_alpha(img)
        alpha = guided(torch.from_numpy(img).to(dev).permute(2, 0, 1).float().div(255.0), lo, r=max(8, round(8 * max(w2, h2) / 1920)))
        a8 = (alpha * 255 + 0.5).clamp(0, 255).to(torch.uint8).cpu().numpy()
        # edge colour: a see-through edge pixel still carries the old background (a light wall = a light fringe on a new background);
        # its colour is replaced by the person's own colour nearby (blur of colour x alpha / blur of alpha), solid pixels untouched
        I = torch.from_numpy(img).to(dev).permute(2, 0, 1).float().div(255.0); A = alpha[None]
        rr = max(3, round(max(w2, h2) / 200)); A2 = (A > 0.9).float() * A
        fg = box(I * A2, rr) / box(A2, rr).clamp(min=1e-4)
        k = ((A < 0.97) & (box(A2, rr) > 1e-3)).float()
        I = I * (1 - k) + fg * k
        # see-through pixels keep no old background either (resizing a straight-alpha PNG blends them into the edge): a wide blur
        # of the person's colour, black where no person is near
        r2 = rr * 6; d2 = box(A2, r2); fg2 = box(I * A2, r2) / d2.clamp(min=1e-4)
        t = (A < 0.03).float(); I = I * (1 - t) + torch.where(d2 > 1e-3, fg2, torch.zeros_like(fg2)) * t
        img = (I * 255 + 0.5).clamp(0, 255).to(torch.uint8).permute(1, 2, 0).cpu().numpy()
        rgba = np.dstack([img, a8]).astype(np.uint8)
        tmp = st['out'] + '.part.png'
        subprocess.run([ffmpeg, '-v', 'error', '-nostdin', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{w2}x{h2}', '-i', '-', '-frames:v', '1', '-f', 'image2', '-c:v', 'png', tmp],
                       input=rgba.tobytes(), check=True)
        os.replace(tmp, st['out'])
        done.append({'in': st['in'], 'out': st['out'], 'w': w2, 'h': h2, 'cover': round(float(alpha.mean()), 4), 'seconds': round(time.time() - t0, 2), 'device': dev.type})
    print(json.dumps({'stills': done, 'loadSeconds': LOAD_S}))
    sys.exit(0)
shots = set(int(s) for s in spec.get('shots', []))
summary = []
for job in spec['jobs']:
    a, b, name = int(job['a']), int(job['b']), job['name']
    t0 = time.time()
    # streaming: only a 3-frame window (k-1, k, k+1) is held, so any length fits in memory (M20: a whole 1080x1920 reel)
    out = os.path.join(outdir, f'{name}.mkv'); tmp = out + '.part.mkv'
    enc = subprocess.Popen([ffmpeg, '-v', 'error', '-nostdin', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{W}x{H}', '-r', str(spec['fps']), '-i', '-',
                            '-c:v', 'ffv1', '-level', '3', '-pix_fmt', 'gray', '-f', 'matroska', tmp], stdin=subprocess.PIPE)
    ema = DeadbandEMA(); prev_out = None; flick = []; cover = []
    win = []   # [(k, raw alpha on device, frame uint8 on cpu)]
    def emit(k, lo_, cur, hi_, img):
        global prev_out
        fno = a + k
        if fno in shots: ema.reset()
        m = ema(median3(lo_, cur, hi_))
        alpha = guided(torch.from_numpy(img).to(dev).permute(2, 0, 1).float().div(255.0), m)
        a8 = (alpha * 255 + 0.5).clamp(0, 255).to(torch.uint8)
        if prev_out is not None and fno not in shots: flick.append(float((a8.float() - prev_out.float()).abs().mean()))
        prev_out = a8; cover.append(float(alpha.mean()))
        enc.stdin.write(a8.cpu().numpy().tobytes())
    def cut_between(i, j): return any(s in shots for s in range(min(a + i, a + j) + 1, max(a + i, a + j) + 1))
    def flush(c, nxt):
        k, cur, img = win[c]
        lo_ = win[c - 1][1] if c > 0 and not cut_between(win[c - 1][0], k) else cur
        hi_ = nxt[1] if nxt is not None and not cut_between(nxt[0], k) else cur
        emit(k, lo_, cur, hi_, img)
    n = 0
    for fr in frames(a, b):
        al, _ = model_alpha(fr)
        item = (n, al, fr); n += 1
        if win:
            flush(len(win) - 1, item)
        win = (win + [item])[-2:]
    if win: flush(len(win) - 1, None)
    enc.stdin.close(); enc.wait()
    os.replace(tmp, out)
    st = {'name': name, 'a': a, 'b': b, 'frames': n, 'w': W, 'h': H, 'seconds': round(time.time() - t0, 2), 'msPerFrame': round((time.time() - t0) * 1000 / max(1, n), 1),
          'coverMean': round(float(np.mean(cover)) if cover else 0, 4), 'flickerMean': round(float(np.mean(flick)) if flick else 0, 3), 'device': dev.type, 'loadSeconds': LOAD_S}
    json.dump(st, open(os.path.join(outdir, f'{name}.json'), 'w')); summary.append(st)
print(json.dumps({'jobs': summary}))
