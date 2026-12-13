"""Doodle engine (pure Python + numpy, no bpy): drawings as strokes, hand-drawn treatment, boil, in/out.

Style spec: storyboards/doodle-style/style.md. A clip module defines build(f) -> list of Element (back to front).
frame_strokes(clip, f, cfg) -> list of (pts Nx2, radius N, opacity) ready for Blender or the PIL preview.
Units: drawing units, y up. Line thickness is in the same units (cfg['line']).
"""
import math
import zlib

import numpy as np

SP = 0.010  # resample spacing


# ---------------------------------------------------------------- basics
def rng_for(*key):
    return np.random.default_rng(zlib.crc32("|".join(map(str, key)).encode()))


def resample(pts, closed=False, sp=SP):
    pts = np.asarray(pts, float)
    if closed:
        pts = np.vstack([pts, pts[:1]])
    d = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(d)])
    L = s[-1]
    if L < 1e-9:
        return np.repeat(pts[:1], 2, 0)
    n = max(2, int(math.ceil(L / sp)) + 1)
    t = np.linspace(0, L, n)
    return np.stack([np.interp(t, s, pts[:, 0]), np.interp(t, s, pts[:, 1])], 1)


def arclen(pts):
    d = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    return np.concatenate([[0], np.cumsum(d)])


def normals(pts):
    t = np.gradient(pts, axis=0)
    n = np.linalg.norm(t, axis=1, keepdims=True) + 1e-12
    t = t / n
    return np.stack([-t[:, 1], t[:, 0]], 1), t


def bez(p0, p1, p2, p3, n=40):
    p0, p1, p2, p3 = map(np.asarray, (p0, p1, p2, p3))
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3


def spline(points, closed=False, n=16):
    """Catmull-Rom through points."""
    P = np.asarray(points, float)
    if closed:
        P = np.vstack([P[-1:], P, P[:2]])
    else:
        P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2
                          + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2:-1])
    return np.vstack(out)


def arc(c, rx, ry, a0, a1, rot=0.0, n=None):
    a = np.radians(np.linspace(a0, a1, n or max(8, int(abs(a1 - a0) / 4))))
    x, y = rx * np.cos(a), ry * np.sin(a)
    r = math.radians(rot)
    return np.stack([c[0] + x * math.cos(r) - y * math.sin(r), c[1] + x * math.sin(r) + y * math.cos(r)], 1)


def circle(c, r, ry=None, rot=0.0):
    return arc(c, r, ry or r, 0, 360, rot)[:-1]


def rrect(x0, y0, x1, y1, r):
    r = min(r, abs(x1 - x0) / 2, abs(y1 - y0) / 2)
    parts = [arc((x1 - r, y0 + r), r, r, -90, 0), arc((x1 - r, y1 - r), r, r, 0, 90),
             arc((x0 + r, y1 - r), r, r, 90, 180), arc((x0 + r, y0 + r), r, r, 180, 270)]
    return np.vstack(parts)


def xform(pts, rot=0.0, scale=1.0, move=(0, 0), about=(0, 0)):
    p = np.asarray(pts, float) - about
    r = math.radians(rot)
    M = np.array([[math.cos(r), -math.sin(r)], [math.sin(r), math.cos(r)]])
    return (p @ M.T) * scale + about + np.asarray(move)


def offset_closed(poly, d):
    n, _ = normals(np.vstack([poly[-1:], poly, poly[:1]]))
    return poly - n[1:-1] * d


def tube(center, w0, w1=None, n=14):
    """Closed outline of a limb along a centreline (rounded caps). w = full width."""
    c = resample(spline(center, n=n) if len(center) > 2 else np.asarray(center, float), sp=0.02)
    w1 = w0 if w1 is None else w1
    w = np.linspace(w0, w1, len(c))[:, None] / 2
    nrm, tan = normals(c)
    left, right = c + nrm * w, c - nrm * w
    a_end = math.degrees(math.atan2(tan[-1, 1], tan[-1, 0]))
    a_st = math.degrees(math.atan2(tan[0, 1], tan[0, 0]))
    cap1 = arc(c[-1], w[-1, 0], w[-1, 0], a_end + 90, a_end - 90)
    cap0 = arc(c[0], w[0, 0], w[0, 0], a_st - 90, a_st - 270)
    return np.vstack([left, cap1, right[::-1], cap0])


def hull(pts):
    P = sorted(map(tuple, np.asarray(pts)))
    if len(P) < 3:
        return np.array(P)

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in P:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(P):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return np.array(lo[:-1] + up[:-1])


def dollar(c, h, rot=0.0):
    """$ sign: S curve + bar, height h."""
    s = h / 2
    S = spline([(0.32, 0.5), (0.0, 0.72), (-0.34, 0.45), (0.0, 0.05), (0.34, -0.38), (0.0, -0.72), (-0.36, -0.5)], n=10) * s
    bar = np.array([(0.0, 1.0), (0.0, -1.0)]) * s
    return [xform(S, rot) + c, xform(bar, rot) + c]


def sparkle(c, s):
    pts = []
    tips = [(0, 1), (1, 0), (0, -1), (-1, 0)]
    for i in range(4):
        a, b = np.array(tips[i]) * s, np.array(tips[(i + 1) % 4]) * s
        ctrl = (a + b) * 0.12
        t = np.linspace(0, 1, 10, endpoint=False)[:, None]
        pts.append((1 - t) ** 2 * a + 2 * (1 - t) * t * ctrl + t ** 2 * b)
    return np.vstack(pts) + c


# ---------------------------------------------------------------- 3D helper (ortho 3/4 views)
class View:
    def __init__(self, yaw, pitch, scale=1.0, move=(0, 0)):
        cy, sy, cp, spn = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch)
        Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
        Rx = np.array([[1, 0, 0], [0, cp, -spn], [0, spn, cp]])
        self.R = Rx @ Ry
        self.scale, self.move = scale, np.asarray(move, float)

    def p(self, P):
        P = np.atleast_2d(np.asarray(P, float))
        return (P @ self.R.T)[:, :2] * self.scale + self.move

    def depth(self, P):
        return float((np.asarray(P, float) @ self.R.T)[2])

    def facing(self, n):
        return (self.R @ np.asarray(n, float))[2] > 1e-6


FACES = {  # normal, origin corner, u axis, v axis (box corners in unit cube -0.5..0.5)
    "+x": ((1, 0, 0), (0.5, -0.5, 0.5), (0, 0, -1), (0, 1, 0)),
    "-x": ((-1, 0, 0), (-0.5, -0.5, -0.5), (0, 0, 1), (0, 1, 0)),
    "+y": ((0, 1, 0), (-0.5, 0.5, 0.5), (1, 0, 0), (0, 0, -1)),
    "-y": ((0, -1, 0), (-0.5, -0.5, -0.5), (1, 0, 0), (0, 0, 1)),
    "+z": ((0, 0, 1), (-0.5, -0.5, 0.5), (1, 0, 0), (0, 1, 0)),
    "-z": ((0, 0, -1), (0.5, -0.5, -0.5), (-1, 0, 0), (0, 1, 0)),
}


class Box:
    """Box at centre c, size (sx, sy, sz), rotated by yaw (rad) about Y."""

    def __init__(self, view, c, size, yaw=0.0):
        self.v, self.c, self.size = view, np.asarray(c, float), np.asarray(size, float)
        cy, sy = math.cos(yaw), math.sin(yaw)
        self.Ro = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])

    def w(self, local):  # unit-cube local -> world
        return (np.atleast_2d(local) * self.size) @ self.Ro.T + self.c

    def visible(self, f):
        return self.v.facing(self.Ro @ np.array(FACES[f][0], float))

    def face(self, f, u, v):
        """Points on face f at (u, v) in 0..1 -> 2D."""
        _, o, ua, va = FACES[f]
        u, v = np.atleast_1d(u)[:, None], np.atleast_1d(v)[:, None]
        loc = np.array(o) + u * np.array(ua) + v * np.array(va)
        return self.v.p(self.w(loc))

    def face_poly(self, f):
        return self.face(f, [0, 1, 1, 0], [0, 0, 1, 1])

    def face_len(self, f):  # world lengths of u and v
        _, _, ua, va = FACES[f]
        return float(np.linalg.norm(np.array(ua) * self.size)), float(np.linalg.norm(np.array(va) * self.size))

    def corners2d(self):
        g = np.array([[x, y, z] for x in (-.5, .5) for y in (-.5, .5) for z in (-.5, .5)])
        return self.v.p(self.w(g))

    def sil(self):
        return hull(self.corners2d())

    def edges(self):
        """Visible outline edges (each once)."""
        seen, out = set(), []
        for f in FACES:
            if not self.visible(f):
                continue
            q = self.face_poly(f)
            for i in range(4):
                a, b = q[i], q[(i + 1) % 4]
                k = tuple(sorted([tuple(np.round(a, 5)), tuple(np.round(b, 5))]))
                if k not in seen:
                    seen.add(k)
                    out.append(np.array([a, b]))
        return out


def ring3(view, c, r, y, n=72, a0=0, a1=360):
    a = np.radians(np.linspace(a0, a1, n))
    P = np.stack([c[0] + r * np.cos(a), np.full_like(a, y), c[2] + r * np.sin(a)], 1)
    return view.p(P)


# ---------------------------------------------------------------- elements and occlusion
class Stroke:
    __slots__ = ("pts", "w", "key", "closed", "fx")

    def __init__(self, pts, w, key, closed=False, fx=True):
        self.pts, self.w, self.key, self.closed, self.fx = pts, w, key, closed, fx


class Element:
    def __init__(self, name):
        self.name, self.strokes, self.sil = name, [], []

    def add(self, pts, w=1.0, closed=False, fx=True):
        pts = np.asarray(pts, float)
        if len(pts) < 2:
            return self
        self.strokes.append(Stroke(resample(pts, closed), w, f"{self.name}:{len(self.strokes)}", closed, fx))
        return self

    def occlude(self, poly):
        self.sil.append(np.asarray(poly, float))
        return self


def inside(pts, poly):
    x, y = pts[:, 0][:, None], pts[:, 1][:, None]
    x1, y1 = poly[:, 0][None], poly[:, 1][None]
    x2, y2 = np.roll(poly[:, 0], -1)[None], np.roll(poly[:, 1], -1)[None]
    cond = (y1 > y) != (y2 > y)
    xi = (x2 - x1) * (y - y1) / np.where(np.abs(y2 - y1) < 1e-12, 1e-12, y2 - y1) + x1
    return (np.sum(cond & (x < xi), axis=1) % 2) == 1


def clip(s, polys):
    m = np.zeros(len(s.pts), bool)
    for poly in polys:
        m |= inside(s.pts, poly)
    if not m.any():
        return [s]
    out, run, k = [], [], 0
    for i, hidden in enumerate(m):
        if not hidden:
            run.append(i)
        elif run:
            if len(run) > 2:
                out.append(Stroke(s.pts[run], s.w, f"{s.key}/{k}", False, s.fx))
                k += 1
            run = []
    if len(run) > 2:
        out.append(Stroke(s.pts[run], s.w, f"{s.key}/{k}", False, s.fx))
    return out


def compose(elements):
    out = []
    for e in elements:
        if e.sil:
            new = []
            for s in out:
                new.extend(clip(s, e.sil))
            out = new
        out.extend(e.strokes)
    return out


# ---------------------------------------------------------------- hand-drawn treatment
def _noise(s, rng, amp, freqs):
    v = np.zeros_like(s)
    for i, f in enumerate(freqs):
        v += np.sin(s * f * 2 * math.pi + rng.uniform(0, 2 * math.pi)) * rng.uniform(0.5, 1.0) / (i + 1)
    return v * amp


def displace(pts, rng, amp, freqs=(1.3, 3.7, 9.0)):
    if len(pts) < 3:
        return pts
    s = arclen(pts)
    n, _ = normals(pts)
    return pts + n * _noise(s, rng, amp, freqs)[:, None] + np.array([_noise(s[:1], rng, amp * 0.6, (0.5,))[0]] * 2)


def hand(strokes, cfg):
    """Static hand-drawn look: wobble, overshoot, overlap on closed shapes, occasional re-trace line."""
    out = []
    for s in strokes:
        r = rng_for("hand", s.key)
        p = s.pts
        if s.closed and len(p) > 8:
            k = max(2, int(len(p) * r.uniform(0.02, 0.06)))
            p = np.vstack([p, p[1:k]])
        elif len(p) >= 3:
            _, t = normals(p)
            e0, e1 = r.uniform(0, cfg["overshoot"]), r.uniform(0, cfg["overshoot"])
            p = np.vstack([p[0] - t[0] * e0, p, p[-1] + t[-1] * e1])
            p = resample(p)
        p = displace(p, r, cfg["wobble"])
        out.append(Stroke(p, s.w, s.key, False, s.fx))
        L = arclen(s.pts)[-1]
        if s.fx and s.w >= 0.9 and L > 0.3 and r.uniform() < cfg["retrace_prob"]:
            a = r.uniform(0.0, 0.4)
            b = min(1.0, a + r.uniform(0.35, 0.6))
            n = len(s.pts)
            seg = s.pts[int(a * (n - 1)):max(int(a * (n - 1)) + 3, int(b * (n - 1)))]
            nn, _ = normals(seg)
            seg = seg + nn * r.choice([-1, 1]) * cfg["retrace_gap"]
            out.append(Stroke(displace(seg, r, cfg["wobble"] * 1.4), s.w * 0.45, s.key + "+rt", False, s.fx))
    return out


def width_profile(pts, w, rng, cfg):
    s = arclen(pts)
    L = max(s[-1], 1e-6)
    u = s / L
    taper = 0.55 + 0.45 * np.sin(np.pi * u) ** 0.35
    jitter = 1 + _noise(s, rng, 0.12, (2.0, 6.0))
    return cfg["line"] / 2 * w * taper * jitter


# ---------------------------------------------------------------- transitions
def _segments(pts, rng, lo=0.07, hi=0.15):
    s = arclen(pts)
    cuts, x = [0], 0.0
    while True:
        x += rng.uniform(lo, hi)
        if x >= s[-1] - lo * 0.5:
            break
        cuts.append(int(np.searchsorted(s, x)))
    cuts.append(len(pts) - 1)
    return [(a, b) for a, b in zip(cuts[:-1], cuts[1:]) if b - a >= 1]


def _sub(pts, a, b, f0, f1):
    """Part of pts[a:b+1] between fractions f0..f1."""
    seg = pts[a:b + 1]
    if len(seg) < 2:
        return None
    s = arclen(seg)
    t = np.linspace(s[-1] * f0, s[-1] * f1, max(2, int((f1 - f0) * len(seg)) + 1))
    return np.stack([np.interp(t, s, seg[:, 0]), np.interp(t, s, seg[:, 1])], 1)


def _rot(pts, ang):
    c = pts.mean(0)
    m = np.array([[math.cos(ang), -math.sin(ang)], [math.sin(ang), math.cos(ang)]])
    return (pts - c) @ m.T + c


def flicks(bbox, f, cfg):
    """Swoosh marks that pop out around the drawing while it assembles."""
    x0, y0, x1, y1 = bbox
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    rx, ry = (x1 - x0) / 2 + 0.12, (y1 - y0) / 2 + 0.12
    A = cfg["assemble_end"]
    st = (f - 3) // 2  # 0,1,2,3 over frames 3..10
    if f < 3 or st > 3:
        return []
    out = []
    for i, ang in enumerate([150, 30, 215, 330, 95]):
        r = rng_for("flick", i)
        a = math.radians(ang + r.uniform(-15, 15))
        d = np.array([math.cos(a), math.sin(a)])
        base = np.array([cx + rx * math.cos(a), cy + ry * math.sin(a)])
        push = [0.0, 0.05, 0.11, 0.16][st]
        ln = [0.10, 0.20, 0.13, 0.0][st] * r.uniform(0.8, 1.2)
        p0 = base + d * push
        nrm = np.array([-d[1], d[0]]) * r.choice([-1, 1])
        if ln > 0:
            p1 = p0 + d * ln
            out.append((spline([p0, (p0 + p1) / 2 + nrm * ln * 0.2, p1], n=8), 0.7))
        end = p0 + d * (ln + 0.035)
        if st >= 1:
            out.append((circle(end, 0.012), 0.5))
    return out


def frame_strokes(clip, f, cfg):
    """Everything to draw at frame f: list of (pts, radius, opacity)."""
    strokes = hand(compose(clip.build(f)), cfg)
    A, B0, F = cfg["assemble_end"], cfg["breakup_start"], cfg["frames"]
    step = (f - 1) // cfg["boil_step"]
    allp = np.vstack([s.pts for s in strokes])
    lo, hi = allp.min(0), allp.max(0)
    ctr = (lo + hi) / 2
    out = []
    for s in strokes:
        rb = rng_for("boil", s.key, step)
        pts = displace(s.pts, rb, cfg["boil"], (1.7, 4.3, 10.0))
        rad = width_profile(pts, s.w, rng_for("w", s.key, step), cfg)
        if not s.fx or A < f < B0:
            out.append((pts, rad, 1.0))
            continue
        rs = rng_for("seg", s.key)
        segs = _segments(pts, rs)
        if f <= A:  # assemble, on twos
            p = min(1.0, ((f - 1) // 2 + 1) / (A // 2))
            if p >= 1.0:
                out.append((pts, rad, 1.0))
                continue
            e = 1 - (1 - p) ** 2
            for (a, b) in segs:
                r = rng_for("asm", s.key, a)
                if r.uniform() > 0.35 + 0.75 * p:
                    continue
                vis = 0.25 + 0.7 * e
                f0 = r.uniform(0, 1 - vis)
                sub = _sub(pts, a, b, f0, f0 + vis)
                if sub is None:
                    continue
                c = sub.mean(0)
                d = (c - ctr) / (np.linalg.norm(c - ctr) + 1e-6) + r.normal(0, 0.6, 2)
                sub = _rot(sub, r.uniform(-0.7, 0.7) * (1 - e)) + d * cfg["scatter"] * (1 - e)
                out.append((sub, rad[a:a + len(sub)] if len(rad[a:]) >= len(sub) else np.full(len(sub), rad.mean()), 1.0))
        else:  # break up, on twos
            p = min(1.0, ((f - B0) // 2 + 1) / ((F - B0 + 1) // 2))
            H = max(hi[1] - lo[1], 1e-6)
            for (a, b) in segs:
                r = rng_for("brk", s.key, a)
                c = pts[(a + b) // 2]
                d0 = 0.55 * (c[1] - lo[1]) / H + r.uniform(-0.05, 0.05)
                lp = float(np.clip((p - d0) / 0.45, 0, 1))
                if lp <= 0:
                    out.append((pts[a:b + 1], rad[a:b + 1], 1.0))
                    continue
                if lp >= 1:
                    continue
                dirv = (c - ctr) / (np.linalg.norm(c - ctr) + 1e-6) + r.normal(0, 0.5, 2)
                shift = dirv * cfg["drift"] * lp ** 1.3
                vis = 1 - 0.85 * lp
                ndash = 2 if lp > 0.3 else 1
                for k in range(ndash):
                    span = 1.0 / ndash
                    f0 = k * span + r.uniform(0, span * (1 - vis))
                    sub = _sub(pts, a, b, f0, min(f0 + span * vis, 1.0))
                    if sub is None:
                        continue
                    op = 1.0 if lp < 0.7 else (1 - lp) / 0.3
                    out.append((_rot(sub, r.uniform(-0.6, 0.6) * lp) + shift,
                                np.full(len(sub), rad.mean() * (1 - 0.3 * lp)), op))
    if f <= A + 2:
        for pts, w in flicks((lo[0], lo[1], hi[0], hi[1]), f, cfg):
            pts = resample(pts)
            out.append((pts, width_profile(pts, w, rng_for("fw", f), cfg), 1.0))
    return out


def bbox_all(clip, cfg):
    """Bounding box of the held drawing (frame in the middle of the hold)."""
    mid = (cfg["assemble_end"] + cfg["breakup_start"]) // 2
    P = np.vstack([s.pts for s in compose(clip.build(mid))])
    return P.min(0), P.max(0)
