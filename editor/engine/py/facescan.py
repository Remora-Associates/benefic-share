"""Benefic M15: per-frame face scan for blink-safe cut edges and the look-away cover rule (ideas from ghost-editor).

  python facescan.py VIDEO FRAMES.json OUT.json [ffmpeg]

FRAMES.json = {"fps": 25, "ranges": [[n0, n1], ...], "vf": "transpose=2" (optional rotation), "step": 1 (M18: every Nth frame)} frame-number ranges (inclusive) of VIDEO to scan; only those frames
are decoded out of ffmpeg (select on n), so a 20-minute take costs only its kept stretches.
YuNet (OpenCV zoo, 230 KB ONNX, already used by M7) gives the face box + 5 landmarks (eyes, nose, mouth corners) per frame.
Per frame:
  yaw   = (nose.x - eye-midpoint.x) / eye distance     (turning the head; ~0.6*sin(angle): 12 deg = 0.125)
  pitch = (nose.y - eye.y) / (mouth.y - eye.y)          (nodding / looking down; compared with the take's own median)
  eye   = contrast of a small grey patch around each eye (iris + white vs lid skin), relative to the patch's surroundings:
          a closed eye loses its dark/light structure, so `eye` drops for the 3-8 frames of a blink.
  vedge, dark (M26) = vertical edge energy of the eye patch over the cheek's, and its dark (pupil/iris) share: eye openness
          for the face-scored take choice (engine/lib/takes.mjs), normalised per take there.
Out: {"fps", "w", "h", "frames": [{"n", "face": bool, "box": [x,y,w,h] (0-1), "yaw", "pitch", "eyeL", "eyeR", "d",
      "faces": [[x,y,w,h,score], ...] (M18: every face found, for the reframe's subject choice)}]}."""
import json, os, subprocess, sys
import numpy as np
import onnxruntime as ort

video, framesf, out = sys.argv[1], sys.argv[2], sys.argv[3]
ffmpeg = sys.argv[4] if len(sys.argv) > 4 else 'ffmpeg'
MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models', 'face', 'face_detection_yunet_2023mar.onnx')
S = 640
spec = json.load(open(framesf))
ranges = [(int(a), int(b)) for a, b in spec['ranges']]
probe = subprocess.run([os.path.join(os.path.dirname(ffmpeg), os.path.basename(ffmpeg).replace('ffmpeg', 'ffprobe')), '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
                        '-of', 'csv=p=0', video], capture_output=True, text=True).stdout.strip().split(',')
W, H = int(probe[0]), int(probe[1])
VF = spec.get('vf', '')                      # the clip's rotation (plan "clips": {id: {rotate}}), e.g. "transpose=2"
if 'transpose' in VF: W, H = H, W
k = S / max(W, H); sw, sh = int(W * k), int(H * k)
ys, xs = np.minimum(H - 1, (np.arange(sh) / k).astype(int)), np.minimum(W - 1, (np.arange(sw) / k).astype(int))
sess = ort.InferenceSession(MODEL, providers=['CPUExecutionProvider'])
names = [x.name for x in sess.get_outputs()]
FPS = float(spec['fps'])
STEP = max(1, int(spec.get('step', 1)))     # M18 reframe: a face every few frames is enough (the track is smoothed)


def decoded():
    """(n, frame) for every wanted frame. ffmpeg's expression parser gives up past ~100 terms, so the ranges go in groups
    of 24, each decoded from an input seek 2 s before the group (timestamps kept, frames picked by time)."""
    groups, cur = [], []
    for r in sorted(ranges):   # M26: a new group also when the next range is > 8 s away (no decoding the gap between them)
        if cur and (len(cur) >= 24 or r[0] - cur[-1][1] > 8 * FPS): groups.append(cur); cur = []
        cur.append(r)
    if cur: groups.append(cur)
    for grp in groups:
        ss = max(0.0, grp[0][0] / FPS - 2.0)
        sel = '+'.join(f'between(t\\,{(a - 0.5) / FPS:.4f}\\,{(b + 0.5) / FPS:.4f})' for a, b in grp)
        if STEP > 1: sel = f'({sel})*eq(mod(round(t*{FPS})\\,{STEP})\\,0)'
        want = [n for a, b in grp for n in range(a, b + 1) if n % STEP == 0]
        # M26: -t ends the decode just after the group (select alone kept ffmpeg decoding to the end of the file)
        p = subprocess.Popen([ffmpeg, '-v', 'error', '-nostdin', '-copyts', '-ss', f'{ss:.4f}', '-t', f'{grp[-1][1] / FPS + 1.5 - ss:.4f}', '-i', video, '-vf', f"select='{sel}'" + (f',{VF.rstrip(",")}' if VF else ''),
                              '-fps_mode', 'passthrough', '-pix_fmt', 'bgr24', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
        for n in want:
            raw = p.stdout.read(W * H * 3)
            if len(raw) < W * H * 3: break
            yield n, np.frombuffer(raw, np.uint8).reshape(H, W, 3)
        p.stdout.close(); p.wait()


def nms(boxes, scores, thr=0.3):
    order = scores.argsort()[::-1]; keep = []
    while order.size:
        i = order[0]; keep.append(i)
        xx1 = np.maximum(boxes[i, 0], boxes[order[1:], 0]); yy1 = np.maximum(boxes[i, 1], boxes[order[1:], 1])
        xx2 = np.minimum(boxes[i, 0] + boxes[i, 2], boxes[order[1:], 0] + boxes[order[1:], 2])
        yy2 = np.minimum(boxes[i, 1] + boxes[i, 3], boxes[order[1:], 1] + boxes[order[1:], 3])
        inter = np.clip(xx2 - xx1, 0, None) * np.clip(yy2 - yy1, 0, None)
        iou = inter / (boxes[i, 2] * boxes[i, 3] + boxes[order[1:], 2] * boxes[order[1:], 3] - inter + 1e-9)
        order = order[1:][iou < thr]
    return keep


def patch(g, cx, cy, w, h, n=16, m=10):
    """grey patch w x h (pixels) centred on cx, cy, sampled to n x m"""
    px = np.clip((cx + (np.arange(n) / (n - 1) - 0.5) * w).astype(int), 0, W - 1)
    py = np.clip((cy + (np.arange(m) / (m - 1) - 0.5) * h).astype(int), 0, H - 1)
    return g[np.ix_(py, px)]


def eye_score(g, cx, cy, d):
    """contrast inside the eye (std) over the contrast of the skin band just below it: lighting-independent openness"""
    e = patch(g, cx, cy, 0.42 * d, 0.22 * d)
    s = patch(g, cx, cy + 0.32 * d, 0.42 * d, 0.16 * d)
    return float(e.std() / (s.std() + 4.0))


def eye_open(g, cx, cy, d):
    """M26 eye openness from the eye patch alone (no extra model): an open eye has an iris/pupil (dark) between the lids
    and strong horizontal edges (lid - sclera - iris); a closed lid is smooth skin with one lash line.
      vedge = mean |dI/dy| inside the eye over the same in the cheek band below (lighting-independent)
      dark  = share of eye-patch pixels darker than 0.62 x the cheek's median (the pupil/iris area)"""
    e = patch(g, cx, cy, 0.46 * d, 0.30 * d, 20, 14)
    s = patch(g, cx, cy + 0.36 * d, 0.46 * d, 0.16 * d, 20, 8)
    ve = float(np.abs(np.diff(e, axis=0)).mean()) / (float(np.abs(np.diff(s, axis=0)).mean()) + 2.0)
    dark = float((e < 0.62 * float(np.median(s))).mean())
    return round(ve, 3), round(dark, 3)


def band(g, rx, ry, lx, ly, d, dy, hgt, n=32, m=8):
    """a band across both eyes (dy = offset below the eye line, in eye distances), normalised (zero mean, unit std)"""
    ux, uy = (lx - rx) / d, (ly - ry) / d                     # along the eye line (follows head roll)
    t = (np.arange(n) / (n - 1) - 0.5) * 1.9 * d             # from 0.45 d outside one eye to 0.45 d outside the other
    v = (np.arange(m) / (m - 1) - 0.5) * hgt * d + dy * d
    cx, cy = (rx + lx) / 2, (ry + ly) / 2
    X = np.clip((cx + t[None, :] * ux - v[:, None] * uy).astype(int), 0, W - 1)
    Y = np.clip((cy + t[None, :] * uy + v[:, None] * ux).astype(int), 0, H - 1)
    p = g[Y, X]; return (p - p.mean()) / (p.std() + 3.0)


PE, PR = {}, {}
frames = []
G0 = np.zeros((H, W), np.float32)   # M26: grey only around the eyes (the full-frame mean was a third of the time)
for n_, fr in decoded():
    g = G0
    small = np.zeros((S, S, 3), np.uint8); small[:sh, :sw] = fr[np.ix_(ys, xs)]
    o = dict(zip(names, sess.run(None, {'input': small.transpose(2, 0, 1)[None].astype(np.float32)})))
    B, SC, KP = [], [], []
    for s in (8, 16, 32):
        cols = S // s
        cls, obj, bb, kp = o[f'cls_{s}'][0, :, 0], o[f'obj_{s}'][0, :, 0], o[f'bbox_{s}'][0], o[f'kps_{s}'][0]
        score = np.sqrt(np.clip(cls, 0, 1) * np.clip(obj, 0, 1))
        for j in np.where(score > 0.6)[0]:
            r, c = divmod(int(j), cols)
            cx, cy = (c + bb[j, 0]) * s, (r + bb[j, 1]) * s
            w, h = np.exp(bb[j, 2]) * s, np.exp(bb[j, 3]) * s
            B.append([cx - w / 2, cy - h / 2, w, h]); SC.append(score[j])
            KP.append([((c + kp[j, 2 * q]) * s / k, (r + kp[j, 2 * q + 1]) * s / k) for q in range(5)])
    row = {'n': n_, 'face': False}
    if B:
        B, SC = np.array(B), np.array(SC); keep = nms(B, SC)
        row['faces'] = [[round(float(B[q, 0] / k / W), 4), round(float(B[q, 1] / k / H), 4), round(float(B[q, 2] / k / W), 4), round(float(B[q, 3] / k / H), 4), round(float(SC[q]), 3)] for q in keep]
        j = max(keep, key=lambda q: B[q, 2] * B[q, 3])
        (rx, ry), (lx, ly), (nx, ny), (mrx, mry), (mlx, mly) = KP[j]   # image-left eye first
        d = float(np.hypot(lx - rx, ly - ry))
        if d > 6:
            ex, ey, my = (rx + lx) / 2, (ry + ly) / 2, (mry + mly) / 2
            gx0, gx1 = max(0, int(ex - 1.5 * d)), min(W, int(ex + 1.5 * d) + 1); gy0, gy1 = max(0, int(ey - 1.1 * d)), min(H, int(ey + 1.5 * d) + 1)
            g[gy0:gy1, gx0:gx1] = fr[gy0:gy1, gx0:gx1].astype(np.float32).mean(2)
            x, y, w, h = B[j] / k
            row.update({'face': True, 'box': [round(float(x / W), 4), round(float(y / H), 4), round(float(w / W), 4), round(float(h / H), 4)],
                        'd': round(d, 1), 'yaw': round(float((nx - ex) / d), 3), 'pitch': round(float((ny - ey) / max(1.0, my - ey)), 3),
                        'eyeL': round(eye_score(g, rx, ry, d), 3), 'eyeR': round(eye_score(g, lx, ly, d), 3),
                        'eyes': [round(float(v), 1) for v in (rx, ry, lx, ly)]})
            (row['vedgeL'], row['darkL']), (row['vedgeR'], row['darkR']) = eye_open(g, rx, ry, d), eye_open(g, lx, ly, d)   # M26 take scoring
            PE[n_] = band(g, rx, ry, lx, ly, d, 0.0, 0.36); PR[n_] = band(g, rx, ry, lx, ly, d, 0.55, 0.36)
    frames.append(row)
# Blink score: a blink is a short change in the eye band that comes back. With k = 3 frames each side
#   e(i) = (|P_i - P_i-k| + |P_i - P_i+k|) / 2 - |P_i-k - P_i+k|      (big when i differs from both sides that agree)
# and the same for the band just below the eyes (cheeks/nose) is subtracted, so head motion and talking cancel out.
K = max(2, round(spec['fps'] * 0.12))
dist = lambda a, b: float(np.abs(a - b).mean())
for f in frames:
    n = f['n']
    if n in PE and n - K in PE and n + K in PE:
        e = (dist(PE[n], PE[n - K]) + dist(PE[n], PE[n + K])) / 2 - dist(PE[n - K], PE[n + K])
        r = (dist(PR[n], PR[n - K]) + dist(PR[n], PR[n + K])) / 2 - dist(PR[n - K], PR[n + K])
        f['blink'] = round(e - max(0.0, r), 3)
json.dump({'fps': spec['fps'], 'w': W, 'h': H, 'model': 'yunet-2023mar', 'frames': frames}, open(out, 'w', encoding='utf-8'))
print(json.dumps({'frames': len(frames), 'withFace': sum(1 for f in frames if f['face'])}))
