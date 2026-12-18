"""Camera study: measure how the top panel's 'camera' moves in a reel, frame by frame.
For each frame pair: ORB features + RANSAC similarity (scale, dx, dy) of the panel content, the match count and the mean pixel change.
Then: moves (contiguous runs of motion) with duration, total zoom, total travel, peak-speed position and the closest easing curve;
transitions (frames where the content can't be matched: a cut = 1 frame, a crossfade / wipe = several).
  python -I camtrack.py <video> <out_prefix> [crop_top_share=0.38] [x0 x1 y0 y1 crop box in shares, optional]
Writes <out>.csv (per frame) + <out>.json (moves, transitions)."""
import sys, json, math
import cv2, numpy as np

src, out = sys.argv[1], sys.argv[2]
box = [float(v) for v in sys.argv[3:7]] if len(sys.argv) >= 7 else [0, 1, 0, float(sys.argv[3]) if len(sys.argv) > 3 else 0.38]
cap = cv2.VideoCapture(src)
fps = cap.get(cv2.CAP_PROP_FPS) or 30
W0 = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)); H0 = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
x0, x1, y0, y1 = int(box[0] * W0), int(box[1] * W0), int(box[2] * H0), int(box[3] * H0)
SW = 480; k = SW / (x1 - x0)          # analysis scale; all px reported at 1080-wide frame units
U = 1080 / W0 / k                     # analysis px -> 1080-wide px
orb = cv2.ORB_create(2000, fastThreshold=10)
bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
rows, prev, pk = [], None, None
i = 0
while True:
    ok, fr = cap.read()
    if not ok: break
    g = cv2.cvtColor(fr[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
    g = cv2.resize(g, (SW, int(g.shape[0] * k)), interpolation=cv2.INTER_AREA)
    kp, de = orb.detectAndCompute(g, None)
    r = dict(f=i, t=round(i / fps, 3), s=1.0, dx=0.0, dy=0.0, inl=0, diff=0.0, kp=len(kp))
    if prev is not None:
        r['diff'] = round(float(np.mean(cv2.absdiff(g, prev))), 2)
        if de is not None and pk[1] is not None and len(kp) > 8 and len(pk[0]) > 8:
            m = bf.match(pk[1], de)
            if len(m) >= 8:
                a = np.float32([pk[0][q.queryIdx].pt for q in m]); b = np.float32([kp[q.trainIdx].pt for q in m])
                M, inl = cv2.estimateAffinePartial2D(a, b, method=cv2.RANSAC, ransacReprojThreshold=2.0, maxIters=3000)
                if M is not None:
                    n = int(inl.sum()); s = math.hypot(M[0, 0], M[1, 0])
                    # translation of the frame centre (so a pure zoom about the centre reads dx = dy = 0)
                    cx, cy = g.shape[1] / 2, g.shape[0] / 2
                    px = M[0, 0] * cx + M[0, 1] * cy + M[0, 2] - cx; py = M[1, 0] * cx + M[1, 1] * cy + M[1, 2] - cy
                    r.update(s=round(s, 5), dx=round(px * U, 2), dy=round(py * U, 2), inl=n)
    rows.append(r); prev, pk = g, (kp, de); i += 1
cap.release()

# ---- classify each frame step ----
for r in rows[1:]:
    matched = r['inl'] >= 12 and r['inl'] >= 0.25 * max(1, min(r['kp'], 2000) * 0.15)
    r['state'] = 'still' if r['diff'] < 0.6 else ('move' if matched else 'break')
    if matched:
        sp = math.hypot(r['dx'], r['dy']); zr = abs(math.log(r['s'])) * 1080   # zoom rate in "px of edge travel" units
        r['speed'] = round(sp + zr, 2)
        if r['speed'] < 0.8: r['state'] = 'still' if r['diff'] < 2.5 else 'change'   # matched, no camera motion, but pixels change = something animates in place
    else: r['speed'] = None
rows[0]['state'] = 'start'; rows[0]['speed'] = 0

# ---- moves: runs of 'move' (gaps of <= 1 frame bridged) ----
EASES = {
    'linear': lambda u: u, 'easeOutCubic': lambda u: 1 - (1 - u) ** 3, 'easeInOutCubic': lambda u: 4 * u ** 3 if u < .5 else 1 - (-2 * u + 2) ** 3 / 2,
    'easeOutQuint': lambda u: 1 - (1 - u) ** 5, 'easeInOutSine': lambda u: -(math.cos(math.pi * u) - 1) / 2, 'easeOutExpo': lambda u: 1 if u >= 1 else 1 - 2 ** (-10 * u),
    'easeInCubic': lambda u: u ** 3,
}
moves, cur = [], None
for j, r in enumerate(rows):
    mv = r.get('state') == 'move' and (r['speed'] or 0) >= 0.8
    if mv:
        if cur is None: cur = [j, j]
        else: cur[1] = j
    elif cur is not None and j - cur[1] > 1:
        moves.append(cur); cur = None
if cur: moves.append(cur)
M_OUT = []
for a, b in moves:
    seg = rows[a:b + 1]
    if len(seg) < 3: continue
    sp = np.array([q['speed'] or 0 for q in seg]); cum = np.cumsum(sp); tot = cum[-1]
    if tot < 25: continue                                   # under 25 px of total travel: jitter, not a move
    zoom = float(np.prod([q['s'] for q in seg])); dx = sum(q['dx'] for q in seg); dy = sum(q['dy'] for q in seg)
    prog = np.concatenate([[0], cum / tot]); u = np.linspace(0, 1, len(prog))
    fit = sorted(((float(np.sqrt(np.mean([(EASES[e](x) - p) ** 2 for x, p in zip(u, prog)]))), e) for e in EASES))
    peak = float(np.argmax(sp) / max(1, len(sp) - 1))
    # overshoot / settle: a direction reversal in the last third
    dys = [q['dy'] for q in seg]; dxs = [q['dx'] for q in seg]; main = dys if abs(dy) >= abs(dx) else dxs; sgn = np.sign(sum(main))
    settle = any(np.sign(v) == -sgn and abs(v) > 1.0 for v in main[int(len(main) * 0.66):])
    kind = 'zoom in' if zoom > 1.12 and abs(math.log(zoom)) * 1080 > max(abs(dx), abs(dy)) * 0.5 else 'zoom out' if zoom < 0.89 and abs(math.log(zoom)) * 1080 > max(abs(dx), abs(dy)) * 0.5 else ('scroll ' + ('up' if dy > 0 else 'down') if abs(dy) >= abs(dx) else 'pan ' + ('right' if dx > 0 else 'left'))
    M_OUT.append(dict(f0=seg[0]['f'] - 1, f1=seg[-1]['f'], t0=round((seg[0]['f'] - 1) / fps, 3), dur=round(len(seg) / fps, 3), frames=len(seg), kind=kind,
                      zoom=round(zoom, 3), dx=round(dx), dy=round(dy), peak_at=round(peak, 2), peak_px_per_f=round(float(sp.max()), 1),
                      ease=fit[0][1], ease_rms=round(fit[0][0], 3), ease_2nd=fit[1][1], settle=bool(settle), progress=[round(float(p), 3) for p in prog]))

# ---- transitions: runs of 'break' ----
T_OUT, run = [], None
for r in rows[1:]:
    if r['state'] == 'break':
        run = run or [r['f'], r['f'], 0]; run[1] = r['f']; run[2] = max(run[2], r['diff'])
    elif run:
        T_OUT.append(dict(f0=run[0], f1=run[1], t=round(run[0] / fps, 3), frames=run[1] - run[0] + 1, peak_diff=run[2], kind='cut' if run[1] == run[0] else 'transition')); run = None

still = sum(1 for r in rows if r.get('state') == 'still'); change = sum(1 for r in rows if r.get('state') == 'change')
summary = dict(src=src, fps=fps, frames=len(rows), box=box, share_still=round(still / len(rows), 3), share_in_place_change=round(change / len(rows), 3),
               share_camera_moving=round(sum(m['frames'] for m in M_OUT) / len(rows), 3), moves=len(M_OUT), transitions=len(T_OUT))
with open(out + '.csv', 'w') as fh:
    fh.write('f,t,s,dx,dy,inl,diff,state,speed\n')
    for r in rows: fh.write(f"{r['f']},{r['t']},{r['s']},{r['dx']},{r['dy']},{r['inl']},{r['diff']},{r.get('state')},{r.get('speed')}\n")
json.dump(dict(summary=summary, moves=M_OUT, transitions=T_OUT), open(out + '.json', 'w'), indent=1)
print(json.dumps(summary))
