"""The doodle clips. Each clip: build(f) -> list of Element, back to front. Frames are 1-based.
Inner actions are quantised to the boil step (on threes) so they read as hand-drawn."""
import math

import numpy as np

from doodle_art import (Box, Element, View, arc, circle, dollar, hull, resample, ring3, rng_for, rrect,
                        sparkle, spline, tube)

STEP = 3


def stp(f):
    return (f - 1) // STEP


# ---------------------------------------------------------------- face helpers
def frect(B, f, u0, v0, u1, v1, r):
    Lu, Lv = B.face_len(f)
    p = rrect(u0 * Lu, v0 * Lv, u1 * Lu, v1 * Lv, r)
    return B.face(f, p[:, 0] / Lu, p[:, 1] / Lv)


def fcircle(B, f, u, v, r):
    Lu, Lv = B.face_len(f)
    p = circle((u * Lu, v * Lv), r)
    return B.face(f, p[:, 0] / Lu, p[:, 1] / Lv)


def fpath(B, f, uv):
    uv = np.asarray(uv, float)
    return B.face(f, uv[:, 0], uv[:, 1])


def box_el(name, B, w=1.0):
    e = Element(name)
    for ed in B.edges():
        e.add(ed, w)
    return e.occlude(B.sil())


# ---------------------------------------------------------------- shared: old CRT TV
def tv(V, pos, f, screen="glow", open_side=False, size=(1.15, 0.9, 0.85)):
    W, H, D = size
    legs_h = 0.2
    bc = np.array([pos[0], pos[1] + legs_h + H / 2, pos[2]])
    els = []
    hb = Box(V, (bc[0], bc[1] - 0.05, bc[2] - D / 2 - 0.18), (W * 0.66, H * 0.68, 0.42))
    els.append(box_el("tv_housing", hb))
    legs = Element("tv_legs")
    for lx, lz in [(-0.4, -0.38), (0.4, -0.38), (-0.4, 0.38), (0.4, 0.38)]:
        top = V.p((bc[0] + lx * W, pos[1] + legs_h + 0.02, bc[2] + lz * D))[0]
        bot = V.p((bc[0] + lx * W * 1.12, pos[1], bc[2] + lz * D * 1.12))[0]
        t = tube([top, bot], 0.055, 0.035)
        legs.add(t, 0.8, closed=True)
    els.append(legs)
    B = Box(V, bc, (W, H, D))
    body = box_el("tv_body", B)
    # front face: bezel, screen, knobs, speaker grill
    body.add(frect(B, "+z", 0.045, 0.08, 0.755, 0.92, 0.12), 0.55, closed=True)
    body.add(frect(B, "+z", 0.08, 0.13, 0.72, 0.87, 0.11), 1.0, closed=True)
    body.add(fcircle(B, "+z", 0.865, 0.75, 0.055), 0.8, closed=True)
    body.add(fpath(B, "+z", [(0.865, 0.75), (0.885, 0.79)]), 0.5)
    body.add(fcircle(B, "+z", 0.865, 0.56, 0.042), 0.8, closed=True)
    for v in (0.17, 0.24, 0.31):
        body.add(fpath(B, "+z", [(0.8, v), (0.94, v)]), 0.5)
    # shading hatch on the visible side face
    side = "+x" if B.visible("+x") else "-x"
    if not open_side:
        for i, u in enumerate(np.linspace(0.62, 0.9, 5)):
            body.add(fpath(B, side, [(u, 0.1), (u - 0.05, 0.42 - i * 0.03)]), 0.5)
    els.append(body)

    sc = Element("tv_screen")
    k = stp(f)
    if screen in ("glow", "fixed"):
        sc.add(fpath(B, "+z", [(0.14, 0.66), (0.24, 0.8)]), 0.6)
        sc.add(fpath(B, "+z", [(0.14, 0.55), (0.18, 0.6)]), 0.6)
        r = rng_for("scan", k)
        n = 3 if screen == "glow" else 2
        for i in range(n):
            v = r.uniform(0.25, 0.72)
            u0 = r.uniform(0.25, 0.45)
            sc.add(fpath(B, "+z", [(u0, v), (u0 + r.uniform(0.08, 0.2), v)]), 0.45)
    if screen == "broken":
        r = rng_for("zig", k)
        for v0, amp in ((0.62, 0.09), (0.38, 0.07)):
            us = np.linspace(0.15, 0.66, 7)
            vs = [v0 + amp * (1 if i % 2 else -1) + r.uniform(-0.02, 0.02) for i in range(7)]
            sc.add(fpath(B, "+z", list(zip(us, vs))), 0.7)
        for i in range(5):
            sc.add(circle(B.face("+z", r.uniform(0.15, 0.66), r.uniform(0.2, 0.8))[0], 0.008), 0.5, closed=True)
    els.append(sc)

    ant = Element("tv_antenna")
    top = B.face("+y", 0.5, 0.55)[0]
    dome = arc(top, 0.11, 0.075, 0, 180)
    ant.add(np.vstack([dome, dome[:1]]), 0.9)
    for d, l in (((-0.55, 1.0), 0.5), ((0.62, 0.9), 0.46)):
        dv = np.array(d) / np.linalg.norm(d)
        a, b = top + np.array([0, 0.06]), top + np.array([0, 0.06]) + dv * l
        ant.add(np.array([a, b]), 0.7)
        ant.add(circle(b + dv * 0.02, 0.022), 0.7, closed=True)
    ant.occlude(np.vstack([dome, dome[:1]]))
    els.append(ant)  # the dome sits on top of the body, so it is drawn last
    return els, B


# ---------------------------------------------------------------- clip 1: dude sitting watching TV
class DudeTV:
    name = "dude-tv"

    def build(self, f):
        V = View(-0.42, 0.26, 1.0, (0.0, 0.0))
        tv_els, B = tv(V, (1.05, -0.62, -0.55), f, "glow")
        els = list(tv_els)
        k = stp(f)
        # flicker rays from the screen's left edge, toward the viewer
        rays = Element("rays")
        for i, v in enumerate((0.3, 0.5, 0.7)):
            p = B.face("+z", 0.0, v)[0] + np.array([-0.06, 0])
            ln = (0.1, 0.17)[(k + i) % 2]
            d = np.array([-1.0, (v - 0.5) * 0.9])
            d /= np.linalg.norm(d)
            rays.add(np.array([p, p + d * ln]), 0.5)
        els.append(rays)

        # the guy (behind the chair back): ear, head, hair
        hc = np.array([-0.95, 0.62])
        e = Element("ears")
        e.add(arc(hc + (-0.265, -0.04), 0.05, 0.075, 95, 265), 0.8)
        e.add(arc(hc + (0.265, -0.04), 0.05, 0.075, -85, 85), 0.8)
        els.append(e)
        head = Element("head").add(circle(hc, 0.27, 0.29), 1.0, closed=True).occlude(circle(hc, 0.27, 0.29))
        r = rng_for("hair")
        for i in range(7):
            a = math.radians(40 + i * 17 + r.uniform(-5, 5))
            p0 = hc + np.array([math.cos(a), math.sin(a)]) * 0.27
            p1 = hc + np.array([math.cos(a) * 0.55, math.sin(a) * 0.6]) * 0.27 + (0.02, -0.04)
            head.add(spline([p0, (p0 + p1) / 2 + (0.03, 0.01), p1], n=6), 0.5)
        head.add(spline([hc + (-0.02, 0.28), hc + (0.03, 0.36), hc + (0.1, 0.33)], n=8), 0.7)  # cowlick
        els.append(head)
        # raised arm with the remote, pointing at the TV
        click = 1 if 40 <= f <= 47 else 0
        sh, el, hd = np.array([-0.62, 0.24]), np.array([-0.36, 0.3]), np.array([-0.06, 0.5])
        arm = Element("arm_upper").add(tube([sh, el], 0.15), 1.0, closed=True).occlude(tube([sh, el], 0.15))
        els.append(arm)
        fa = tube([el, (el + hd) / 2 + (0, 0.02), hd], 0.13, 0.12)
        els.append(Element("arm_fore").add(fa, 1.0, closed=True).occlude(fa))
        dirv = np.array([1.0, 0.28 - 0.04 * click])
        dirv /= np.linalg.norm(dirv)
        rc = hd + dirv * 0.09
        ang = math.degrees(math.atan2(dirv[1], dirv[0]))
        rem = rrect(-0.15, -0.045, 0.15, 0.045, 0.03)
        rem = np.array([[math.cos(math.radians(ang)) * x - math.sin(math.radians(ang)) * y,
                         math.sin(math.radians(ang)) * x + math.cos(math.radians(ang)) * y] for x, y in rem]) + rc
        re = Element("remote").add(rem, 0.9, closed=True).occlude(rem)
        re.add(circle(rc + dirv * 0.09, 0.014), 0.6, closed=True)
        re.add(circle(rc + dirv * 0.04, 0.012), 0.6, closed=True)
        els.append(re)
        hand = circle(hd + (0.0, -0.005), 0.075, 0.068)
        hn = Element("hand").add(hand, 1.0, closed=True).occlude(hand)
        hn.add(spline([hd + (0.02, 0.05), hd + (0.07, 0.03), hd + (0.06, -0.02)], n=6), 0.5)
        els.append(hn)
        if click:
            ck = Element("click")
            tip = rc + dirv * 0.2
            for a in (-35, 0, 35):
                t = math.radians(ang + a)
                dv = np.array([math.cos(t), math.sin(t)])
                ck.add(np.array([tip + dv * 0.02, tip + dv * 0.09]), 0.6)
            els.append(ck)

        # armchair, seen from behind: depth rim first, then the back, then arms and skirt
        back = rrect(-1.5, -0.58, -0.4, 0.38, 0.24)
        d = np.array([0.07, 0.06])
        els.append(Element("chair_depth").add(back + d, 1.0, closed=True).occlude(back + d))
        cb = Element("chair_back").add(back, 1.0, closed=True).occlude(back)
        cb.add(rrect(-1.42, -0.5, -0.48, 0.3, 0.18), 0.5, closed=True)
        cb.add(spline([(-0.95, 0.27), (-0.97, 0.0), (-0.95, -0.48)], n=8), 0.45)
        els.append(cb)
        for nm, (x0, x1) in (("arm_l", (-1.8, -1.42)), ("arm_r", (-0.48, -0.1))):
            a = rrect(x0, -0.72, x1, 0.02, 0.15)
            e = Element(nm).add(a, 1.0, closed=True).occlude(a)
            for i in range(3):
                y = -0.5 + i * 0.1
                e.add(np.array([(x0 + 0.07, y), (x0 + 0.15, y + 0.05)]) if nm == "arm_l" else
                      np.array([(x1 - 0.15, y + 0.05), (x1 - 0.07, y)]), 0.45)
            els.append(e)
        sk = rrect(-1.82, -0.86, -0.08, -0.64, 0.05)
        s = Element("skirt").add(sk, 1.0, closed=True).occlude(sk)
        for x in (-1.65, -0.25):
            s.add(np.array([(x, -0.86), (x + (0.01 if x < -1 else -0.01), -0.99)]), 1.0)
        for i, x in enumerate(np.linspace(-1.7, -1.35, 4)):
            s.add(np.array([(x, -0.82), (x + 0.07, -0.68)]), 0.45)
        els.append(s)
        return els


# ---------------------------------------------------------------- clip 2: a bunch of money
def cash_stack(V, name, c, yaw, L=1.0, D=0.48, T=0.24):
    B = Box(V, (c[0], c[1] + T / 2, c[2]), (L, T, D), yaw)
    e = box_el(name, B)
    if B.visible("+y"):
        Lu, Lv = B.face_len("+y")
        n, x0, y0, x1, y1 = 0.05, 0.06, 0.06, Lu - 0.06, Lv - 0.06
        fr = np.vstack([arc((x1, y0), n, n, 180, 90), arc((x1, y1), n, n, 270, 180),
                        arc((x0, y1), n, n, 360, 270), arc((x0, y0), n, n, 90, 0)])
        e.add(B.face("+y", fr[:, 0] / Lu, fr[:, 1] / Lv), 0.55, closed=True)
        for u in (0.43, 0.57):
            e.add(B.face("+y", [u, u], [0, 1]), 0.8)
        a, b = B.face("+y", 0.5, 0.0)[0], B.face("+y", 0.5, 1.0)[0]
        dv = b - a
        rot = math.degrees(math.atan2(dv[1], dv[0])) - 90
        for p in dollar((a + b) / 2, np.linalg.norm(dv) * 0.42, rot):
            e.add(p, 0.6)
    for f in ("+z", "-z", "+x", "-x"):
        if not B.visible(f):
            continue
        r = rng_for("hatch", name, f)
        long = f in ("+z", "-z")
        if long:
            for u in (0.43, 0.57):
                e.add(B.face(f, [u, u], [0, 1]), 0.8)
        for v in (0.22, 0.4, 0.58, 0.76):
            spans = [(0.03, 0.41), (0.59, 0.97)] if long else [(0.05, 0.95)]
            for a0, a1 in spans:
                g0 = a0 + r.uniform(0, 0.08)
                g1 = a1 - r.uniform(0, 0.12)
                if r.uniform() < 0.35:
                    m = r.uniform(g0 + 0.05, g1 - 0.05)
                    e.add(B.face(f, [g0, m - 0.03], [v, v + r.uniform(-0.03, 0.03)]), 0.45)
                    e.add(B.face(f, [m + 0.03, g1], [v, v]), 0.45)
                else:
                    e.add(B.face(f, [g0, g1], [v, v + r.uniform(-0.04, 0.04)]), 0.45)
    return e, V.depth(B.c)


def loose_bill(V, name, c, yaw, curl=0.0, L=0.95, D=0.46):
    cy, sy = math.cos(yaw), math.sin(yaw)

    def P(u, v):  # u, v in 0..1 -> world, far end lifted by curl
        x, z = (u - 0.5) * L, (v - 0.5) * D
        y = curl * max(0, u - 0.55) ** 2 / 0.2
        return (c[0] + x * cy + z * sy, c[1] + y, c[2] - x * sy + z * cy)

    def path(uv):
        return V.p([P(u, v) for u, v in uv])
    t = np.linspace(0, 1, 30)
    outline = np.vstack([path([(x, 0) for x in t]), path([(1, x) for x in t]),
                         path([(1 - x, 1) for x in t]), path([(0, 1 - x) for x in t])])
    e = Element(name).add(outline, 1.0, closed=True).occlude(outline)
    inner = np.vstack([path([(0.07 + 0.86 * x, 0.12) for x in t]), path([(0.93, 0.12 + 0.76 * x) for x in t]),
                       path([(0.93 - 0.86 * x, 0.88) for x in t]), path([(0.07, 0.88 - 0.76 * x) for x in t])])
    e.add(inner, 0.5, closed=True)
    a = np.radians(np.linspace(0, 360, 40))
    e.add(path(list(zip(0.5 + 0.16 * np.cos(a), 0.5 + 0.22 * np.sin(a)))), 0.6, closed=True)
    e.add(path([(0.47, 0.5), (0.53, 0.5)]), 0.5)
    return e, V.depth(P(0.5, 0.5))


def coin_els(V, name, c, r=0.17, t=0.05):
    c = np.asarray(c, float)
    a = np.linspace(0, 360, 73)
    top = ring3(V, c, r, c[1] + t)
    bot = ring3(V, c, r, c[1])
    lo = Element(name + "_rim")
    lo.add(bot, 1.0, closed=True)
    # silhouette sides: extreme points of the projected ring
    i0, i1 = int(np.argmin(top[:, 0])), int(np.argmax(top[:, 0]))
    for i in (i0, i1):
        lo.add(np.array([top[i], bot[i]]), 1.0)
    for i in range(0, 72, 5):
        lo.add(np.array([top[i], bot[i]]), 0.45)
    lo.occlude(hull(np.vstack([top, bot])))
    hi = Element(name + "_top").add(top[:-1], 1.0, closed=True).occlude(top)
    inner = ring3(V, c, r * 0.72, c[1] + t)
    hi.add(inner[:-1], 0.5, closed=True)
    ctr = V.p((c[0], c[1] + t, c[2]))[0]
    for p in dollar(ctr, r * 0.75):
        hi.add(p, 0.55)
    return [lo, hi], V.depth(c + (0, t, 0))


class Money:
    name = "money"

    def build(self, f):
        V = View(-0.4, 0.5, 1.0, (0.0, -0.1))
        k = stp(f)
        T = 0.24
        objs = []
        for nm, c, yaw in (("stackA", (-0.62, 0, -0.15), 0.28), ("stackB", (0.58, 0, -0.22), -0.22),
                           ("stackC", (-0.02, 0, 0.38), 0.06), ("stackD", (-0.1, T, -0.1), -0.12),
                           ("stackE", (0.1, 2 * T, -0.08), 0.32)):
            e, dep = cash_stack(V, nm, c, yaw, T=T)
            objs.append((dep, [e]))
        flutter = (0.0, 0.07, 0.13, 0.07)[k % 4] if f > 8 else 0.0
        for nm, c, yaw, curl in (("billA", (-0.05, 3 * T + 0.01, -0.05), 0.75, 0.0),
                                 ("billB", (0.08, 3 * T + 0.03, -0.02), -0.35, flutter)):
            e, dep = loose_bill(V, nm, c, yaw, curl)
            objs.append((dep + 1.0, [e]))
        for nm, c in (("coin1", (-0.98, 0, 0.62)), ("coin2", (-0.62, 0, 0.86)), ("coin3", (0.78, 0, 0.66)),
                      ("coin4", (1.12, 0, 0.36)), ("coin5", (1.1, 0.05, 0.37)), ("coin6", (1.13, 0.1, 0.35))):
            e, dep = coin_els(V, nm, c)
            objs.append((dep, e))
        objs.sort(key=lambda o: o[0])
        els = [e for _, es in objs for e in es]
        # twinkling sparkles (on threes, staggered)
        for i, p in enumerate(((-1.05, 0.95), (0.95, 1.05), (1.45, 0.25))):
            ph = (f - 9 - i * 7) % 21
            s = 0.0 if f < 9 else {0: 0.45, 1: 0.45, 2: 0.45, 3: 1.0, 4: 1.0, 5: 1.0, 6: 0.6, 7: 0.6, 8: 0.6}.get(ph, 0.0)
            if s > 0:
                e = Element(f"spark{i}").add(sparkle(p, 0.1 * s), 0.7, closed=True)
                e.add(circle(np.array(p) + (0.13, 0.1), 0.012), 0.5, closed=True)
                els.append(e)
        return els


# ---------------------------------------------------------------- clip 3: someone fixing the TV
class FixTV:
    name = "fix-tv"

    def build(self, f):
        V = View(0.6, 0.22, 1.0, (0.0, 0.0))
        k = stp(f)
        screen = "broken" if f < 70 else "fixed"
        tv_els, B = tv(V, (0.95, -0.95, 0.0), f, screen, open_side=True)
        # open side panel with the insides showing
        op = Element("tv_open")
        op.add(frect(B, "-x", 0.14, 0.14, 0.86, 0.84, 0.03), 1.0, closed=True)
        op.add(frect(B, "-x", 0.19, 0.2, 0.81, 0.78, 0.03), 0.45, closed=True)
        for u, v in ((0.1, 0.09), (0.9, 0.09), (0.1, 0.89), (0.9, 0.89)):
            op.add(fcircle(B, "-x", u, v, 0.018), 0.5, closed=True)
        op.add(fcircle(B, "-x", 0.68, 0.58, 0.1), 0.8, closed=True)
        op.add(fcircle(B, "-x", 0.68, 0.58, 0.05), 0.5, closed=True)
        coil = [(0.28 + 0.035 * i, 0.32 + (0.07 if i % 2 else -0.0)) for i in range(9)]
        op.add(fpath(B, "-x", spline(coil, n=6)), 0.6)
        op.add(fpath(B, "-x", spline([(0.24, 0.72), (0.4, 0.55), (0.5, 0.66), (0.6, 0.42)], n=10)), 0.55)
        op.add(fpath(B, "-x", spline([(0.3, 0.25), (0.45, 0.45), (0.58, 0.3), (0.75, 0.32)], n=10)), 0.55)
        els = list(tv_els)
        els.insert(els.index(next(e for e in els if e.name == "tv_screen")), op)
        if screen == "fixed" and f < 82:
            e = Element("fixed_spark").add(sparkle(B.face("+z", 0.62, 0.74)[0], 0.07), 0.6, closed=True)
            els.append(e)

        tip = B.face("-x", 0.42, 0.45)[0]
        # person kneeling, facing right; everything placed relative to the screwdriver tip
        o = tip - np.array([0.12, 0.1])

        def P(*pts):
            return [np.array(p) + o for p in pts]
        for nm, pts, w0, w1 in (("shin_back", P((-1.0, -0.82), (-1.3, -0.84), (-1.56, -0.84)), 0.17, 0.15),
                                ("foot_back", P((-1.56, -0.78), (-1.64, -0.88)), 0.1, 0.09),
                                ("thigh_back", P((-1.2, -0.3), (-1.04, -0.6), (-0.98, -0.8)), 0.21, 0.19),
                                ("torso", P((-0.98, 0.33), (-1.1, 0.04), (-1.22, -0.3)), 0.42, 0.38),
                                ("thigh_front", P((-1.15, -0.32), (-0.9, -0.33), (-0.68, -0.36)), 0.22, 0.2),
                                ("shin_front", P((-0.68, -0.36), (-0.66, -0.6), (-0.64, -0.84)), 0.18, 0.16),
                                ("shoe", P((-0.68, -0.84), (-0.46, -0.86)), 0.11, 0.1)):
            t = tube(pts, w0, w1)
            e = Element(nm).add(t, 1.0, closed=True).occlude(t)
            if nm == "torso":
                e.add(spline(P((-0.93, 0.18), (-1.0, -0.02), (-1.06, -0.2)), n=8), 0.45)
            els.append(e)
        hc = np.array([-1.0, 0.55]) + o
        head = circle(hc, 0.2, 0.21)
        h = Element("head").add(head, 1.0, closed=True).occlude(head)
        h.add(arc(hc + (0.2, -0.05), 0.04, 0.035, -80, 90), 0.7)          # nose
        h.add(arc(hc + (-0.06, -0.02), 0.035, 0.05, 90, 270), 0.6)        # ear
        els.append(h)
        cap = np.vstack([arc(hc + (0, 0.02), 0.215, 0.19, 5, 178), [hc + (-0.21, 0.04), hc + (0.21, 0.04)]])
        cp = Element("cap").add(cap, 1.0, closed=True).occlude(cap)
        brim = np.array(spline([hc + (0.15, 0.05), hc + (0.3, 0.05), hc + (0.36, 0.02)], n=6).tolist()
                        + [hc + (0.18, 0.0)])
        cp.add(brim, 0.9, closed=True)
        els.append(cp)

        # screwdriver twisting on threes; sparks at the tip twice
        tw = (-4, 0, 4, 0)[k % 4] if 8 < f < 81 else 0
        hand_c = tip + np.array([-0.5, -0.05])
        a = math.radians(tw)

        def rot(p):
            d = np.asarray(p) - tip
            return tip + np.array([d[0] * math.cos(a) - d[1] * math.sin(a), d[0] * math.sin(a) + d[1] * math.cos(a)])
        sd = Element("screwdriver")
        sh0 = rot(hand_c + (0.18, 0.02))
        sd.add(np.array([sh0, tip]), 0.9)
        ht = tube([rot(hand_c + (-0.04, 0.0)), rot(hand_c + (0.19, 0.02))], 0.1, 0.085)
        sd.add(ht, 1.0, closed=True).occlude(ht)
        for i, fr in enumerate((0.25, 0.45, 0.65, 0.85)):
            x = hand_c[0] - 0.04 + 0.23 * ((fr + (k % 3) * 0.067) % 1.0)
            sd.add(np.array([rot((x, hand_c[1] - 0.035)), rot((x + 0.005, hand_c[1] + 0.045))]), 0.4)
        els.append(sd)
        upper = tube(P((-0.98, 0.22), (-0.86, 0.0), (-0.72, -0.08)), 0.15, 0.13)
        els.append(Element("arm_upper").add(upper, 1.0, closed=True).occlude(upper))
        el_pt = np.array([-0.72, -0.08]) + o
        fore = tube([el_pt, (el_pt + hand_c) / 2 + (0, -0.02), hand_c + (-0.05, 0)], 0.13, 0.12)
        els.append(Element("arm_fore").add(fore, 1.0, closed=True).occlude(fore))
        hand = circle(hand_c, 0.08, 0.075)
        hn = Element("hand").add(hand, 1.0, closed=True).occlude(hand)
        hn.add(spline([hand_c + (-0.02, 0.06), hand_c + (0.04, 0.05), hand_c + (0.06, 0.0)], n=6), 0.5)
        els.append(hn)
        if 27 <= f <= 34 or 57 <= f <= 64:
            r = rng_for("zap", (f - 1) // 2)
            z = Element("zap")
            for ang in (110, 60, 160, 20):
                t = math.radians(ang + r.uniform(-15, 15))
                dv = np.array([math.cos(t), math.sin(t)])
                nv = np.array([-dv[1], dv[0]])
                p0 = tip + dv * 0.05
                pts = [p0, p0 + dv * 0.05 + nv * 0.025, p0 + dv * 0.08 - nv * 0.02, p0 + dv * 0.13]
                z.add(np.array(pts), 0.6)
            z.add(circle(tip + (0.02, 0.17), 0.012), 0.5, closed=True)
            els.append(z)
        # a few screws on the floor
        fl = Element("screws")
        g = V.p((0.95, -0.95, 0.0))[0][1]
        for i, x in enumerate((-0.12, 0.02, 0.1)):
            c = np.array([o[0] + x - 0.2, g - 0.02 + 0.015 * (i % 2)])
            fl.add(circle(c, 0.025, 0.016), 0.6, closed=True)
            fl.add(np.array([c + (-0.015, 0), c + (0.015, 0.003)]), 0.4)
        els.append(fl)
        return els


CLIPS = {c.name: c for c in (DudeTV(), Money(), FixTV())}
