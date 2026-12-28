#!/usr/bin/env python3
"""The complete fortress of the 2.5D view (src/systems/combat/fortress-v1.js).

    python3 scripts/render-iso-fortress.py [--samples 64] [--out DIR] [--only full,...]

A bastioned fort modelled as one place: thick earth ramparts behind a battered
stone scarp, four solid bastions with gun embrasures and sentry boxes, casemates
under the north curtain, a gatehouse with a drawbridge, a dry ditch, a covered
way, a glacis and an earth work before the gate, and the buildings of the yard.

The game must be able to draw men between the parts and to shoot them down one by
one, so the scene is rendered whole and then cut along the pieces of the wall:
  ground   yard, ditch, glacis (one picture, faded into the grass at its edge)
  body     the rampart behind each piece; front: its scarp and parapet
  worn     a front that has been hit; ruin: the breach; bank: under construction
  cut      the cross-section of a rampart beside a breach
Every cut takes a few pixels of its neighbours along, so no seams show.
Needs Blender as a Python module (pip install bpy), numpy and Pillow."""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import iso_building_kit as kit  # noqa: E402
from iso_blender_common import camera, empty, material, part, setup_render  # noqa: E402
from iso_building_kit import clutter, door, house, tinted, windows  # noqa: E402
from iso_foliage import _lin, _obj, broadleaf, stalks  # noqa: E402

PPM = 22.5                    # game pixels per metre
SCALE = 31.0                  # sprite pixels per metre
W, H = 2400, 1230
PIVOT = (1200, 640)

# ---- the plan, in game pixels round the middle of the yard (y down) ------------
# fortress-v1.js lays its pieces by the same numbers; its spec compares the two.
A, B, G, FL, S = 540, 420, 120, 72, 130
FACE = (52, 52, 52, 62, 0)    # from the point of a bastion to its shoulder; the last takes the rest
PARAPET, DECK, FOOT = 13, 78, 138     # inside the wall line: parapet, rampart, foot of the slope
OUT, DITCH, WAY, GLACIS = 9, 78, 106, 200
UP, TOP, DEEP, CREST = 2.7, 3.72, 1.25, .42


def plan():
    """Pieces (x, y, angle, length, kind) in order round the fort, and its outline."""
    pieces, outline = [], []

    def run(p, q, lengths, kinds):
        d = math.hypot(q[0] - p[0], q[1] - p[1])
        ux, uy, t = (q[0] - p[0]) / d, (q[1] - p[1]) / d, 0
        rest = d - sum(lengths)
        lengths = [v or rest for v in lengths]
        for n, k in zip(lengths, kinds):
            pieces.append(dict(x=p[0] + ux * (t + n / 2), y=p[1] + uy * (t + n / 2), angle=math.atan2(uy, ux), length=n, kind=k))
            t += n
        outline.append(p)
    guns, plain = ["wall", "wall", "wall", "gun", "wall"], "wall"
    # Clockwise on the screen from the north-west flank.
    quarter = {}
    for sx, sy in ((1, -1), (1, 1), (-1, 1), (-1, -1)):
        quarter[sx, sy] = dict(fx=(sx * (A - G), sy * B), sx=(sx * (A - G), sy * (B + FL)), tip=(sx * (A + S), sy * (B + S)),
                               sy=(sx * (A + FL), sy * (B - G)), fy=(sx * A, sy * (B - G)))
    n, e = 2 * (A - G), 2 * (B - G)
    ne, se, sw, nw = quarter[1, -1], quarter[1, 1], quarter[-1, 1], quarter[-1, -1]

    def bastion(q, first):
        a, b = ("fx", "sx"), ("sy", "fy")
        if not first:
            a, b = ("fy", "sy"), ("sx", "fx")
        run(q[a[0]], q[a[1]], [0], ["flank"])
        run(q[a[1]], q["tip"], list(reversed(FACE)), list(reversed(guns)))
        run(q["tip"], q[b[0]], list(FACE), guns)
        run(q[b[0]], q[b[1]], [0], ["flank"])
    run(nw["fx"], ne["fx"], [60] * (n // 60), [plain] * (n // 60))
    bastion(ne, True)
    run(ne["fy"], se["fy"], [60] * (e // 60), [plain] * (e // 60))
    bastion(se, False)
    half = (n // 2 - 60) // 60
    run(se["fx"], sw["fx"], [60] * half + [30, 60, 30] + [60] * half, [plain] * half + ["pier", "gate", "pier"] + [plain] * half)
    bastion(sw, True)
    run(sw["fy"], nw["fy"], [60] * (e // 60), [plain] * (e // 60))
    bastion(nw, False)
    return pieces, outline


PIECES, OUTLINE = plan()
N = len(PIECES)
GATE = next(i for i, p in enumerate(PIECES) if p["kind"] == "gate")


# ---- numbers over the ground ----------------------------------------------------
def noise(x, y, size, seed, octaves=3):
    """Smooth noise from -1 to 1 over game pixels."""
    out, amp, total = np.zeros_like(x, float), 1.0, 0.0
    for o in range(octaves):
        g = np.random.default_rng(seed * 101 + o).uniform(-1, 1, (256, 256))
        u, v = x / size + 60, y / size + 60
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        f, h = u - i, v - j
        f, h = f * f * (3 - 2 * f), h * h * (3 - 2 * h)
        c = lambda a, b: g[(j + b) % 256, (i + a) % 256]
        out += amp * ((c(0, 0) * (1 - f) + c(1, 0) * f) * (1 - h) + (c(0, 1) * (1 - f) + c(1, 1) * f) * h)
        total += amp
        amp, size = amp * .5, size / 2
    return out / total


def smooth(a, b, t):
    t = np.clip((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def field(x, y):
    """Signed distance to the outline (inside > 0) and the nearest piece."""
    inside = np.zeros(x.shape, bool)
    best, who = np.full(x.shape, 1e9), np.zeros(x.shape, int)
    m = len(OUTLINE)
    for k in range(m):
        (x0, y0), (x1, y1) = OUTLINE[k], OUTLINE[(k + 1) % m]
        with np.errstate(divide="ignore", invalid="ignore"):
            cross = ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
        inside ^= cross
    for i, p in enumerate(PIECES):
        c, s = math.cos(p["angle"]), math.sin(p["angle"])
        u, w = (x - p["x"]) * c + (y - p["y"]) * s, (y - p["y"]) * c - (x - p["x"]) * s
        d = np.hypot(np.maximum(0, np.abs(u) - p["length"] / 2), w)
        near = d < best - 1e-6
        best, who = np.where(near, d, best), np.where(near, i, who)
    return np.where(inside, best, -best), who


CASEMATES = 372
RAMPS = [(-1, 0, -1), (1, 0, 1), (0, 1, -1), (0, 1, 1)]    # wall it leans on (x, y) and where along it


def ramp_height(x, y):
    """The sloping roads up to the rampart, along the foot of its slope."""
    z = np.zeros_like(x, float)
    for sx, sy, w in RAMPS:
        if sx:
            across, along = A - sx * x, y * w
        else:
            across, along = B - sy * y, x * w - 190
        t = np.clip((along + 95) / 190, 0, 1) * UP
        band = (across > DECK - 4) & (across < FOOT + 6) & (along > -100) & (along < 160)
        t = t * np.clip((158 - along) / 34, 0, 1)
        side = np.clip((FOOT + 6 - across) / 26, 0, 1)
        z = np.maximum(z, np.where(band, t * side, 0))
    return z


def in_casemate(x, y):
    return (y < 0) & (np.abs(x) < CASEMATES)


def rampart(x, y, d):
    """Height of the finished rampart in metres."""
    z = np.where(d < DECK, UP, UP * (1 - np.clip((d - DECK) / (FOOT - DECK), 0, 1)))
    z = np.where(in_casemate(x, y) & (B + y > DECK - 1), 0, z)
    # A step for the musketeers along the parapet.
    return np.maximum(z, ramp_height(x, y))


# ---- building blocks --------------------------------------------------------------
def blocks(root, name, rows, mat=None):
    """Many boxes as one mesh: rows of (cx, cy, cz, half along, half across, half up, angle, lean, colour)."""
    rows = list(rows)
    if not rows:
        return None
    a = np.array([r[:8] for r in rows], float)
    col = np.array([r[8] for r in rows], float)
    corner = np.array([(i, j, k) for k in (-1, 1) for j in (-1, 1) for i in (-1, 1)], float)
    n = len(a)
    u = corner[None, :, 0] * a[:, None, 3]
    w = corner[None, :, 1] * a[:, None, 4]
    v = corner[None, :, 2] * a[:, None, 5]
    w = w + v * a[:, None, 7]
    c, s = np.cos(a[:, 6])[:, None], np.sin(a[:, 6])[:, None]
    P = np.stack([a[:, None, 0] + u * c - w * s, a[:, None, 1] + u * s + w * c, a[:, None, 2] + v], -1).reshape(-1, 3)
    quads = np.array([(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)])
    F = (quads[None] + (np.arange(n) * 8)[:, None, None]).reshape(-1, 4)
    return _obj(name, P, F, root, mat or tinted("stone", .92, .35, 14), np.repeat(col, 8, 0))


def world(x, y):
    return x / PPM, -y / PPM


STONES = [_lin(c) for c in ("#b0a58d", "#a69a82", "#bab098", "#9c917b", "#b5a88c", "#a8a08e")]
QUOIN = [_lin(c) for c in ("#cabfa5", "#c2b698", "#d0c6ae")]
BRICK = [_lin(c) for c in ("#9a5f48", "#8c5440", "#a56a50", "#94604c", "#7f4c3b")]


def masonry(rng, piece, z0, z1, w0, lean, colors, course=.27, size=(.42, .78), thick=.16, damp=0.0, t0=None, t1=None, hole=None, missing=None):
    """Coursed stones along a piece; w0: how far out (m) at its foot, lean: how much it falls back per metre.
    hole(u, z): no stone here. missing(u, z) -> chance that a stone is gone."""
    ang = -piece["angle"]
    cx, cy = world(piece["x"], piece["y"])
    c, s = math.cos(ang), math.sin(ang)
    half = piece["length"] / PPM / 2
    a, b = -half if t0 is None else t0, half if t1 is None else t1
    rows = max(1, round((z1 - z0) / course))
    h = (z1 - z0) / rows
    for r in range(rows):
        z = z0 + (r + .5) * h
        # Mitre: towards a corner the outer face is longer or shorter than the line.
        out = w0 - (z - z0) * lean
        ea, eb = a - out * piece.get("ma", 0), b + out * piece.get("mb", 0)
        u = ea - (rng.uniform(0, .3) if r % 2 else 0)
        while u < eb - .02:
            n = rng.uniform(*size)
            p, q = max(u, ea), min(u + n, eb)
            if eb - q < .16:
                q = eb
            u = q
            if q - p < .03:
                continue
            m = (p + q) / 2
            if hole and hole(m, z):
                continue
            if missing and rng.random() < missing(m, z):
                continue
            tone = colors[rng.integers(len(colors))] * rng.uniform(.86, 1.12)
            if damp:
                g = max(0, 1 - (z - z0) / damp) * rng.uniform(.5, 1)
                tone = tone * (1 - g * .5) + _lin("#4b5232") * g * .42
            o = out - thick / 2 + rng.uniform(-.012, .022)
            yield (cx + m * c - o * s, cy + m * s + o * c, z, (q - p) / 2 - .009, thick / 2, h / 2 - .009, ang, -lean, tone)


def mitres():
    """How much longer the outside of a piece gets per metre out at its corners."""
    for i, p in enumerate(PIECES):
        for key, q, sgn in (("ma", PIECES[i - 1], -1), ("mb", PIECES[(i + 1) % N], 1)):
            t = (q["angle"] - p["angle"]) * sgn
            t = (t + math.pi) % math.tau - math.pi
            p[key] = math.tan(t / 2)


mitres()


def line_point(p, u, out):
    """World point at u metres along a piece and `out` metres outside its line."""
    c, s = math.cos(p["angle"]), math.sin(p["angle"])
    x, y = world(p["x"], p["y"])
    # game: outside = left of the direction (sin, -cos); world y is up
    return x + u * c + out * s, y - u * s + out * c


def band(root, name, p, w0, w1, z0, z1, mat, color=None):
    """A solid strip along a piece from w0 to w1 metres outside, mitred at its ends."""
    half = p["length"] / PPM / 2
    v = []
    for z in (z0, z1):
        for out in (w0, w1):
            v.append((*line_point(p, -half - out * p["ma"], out), z))
            v.append((*line_point(p, half + out * p["mb"], out), z))
    f = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return _obj(name, v, f, root, mat, None if color is None else np.repeat(np.array(color)[None], 8, 0))


GROUPS = {}


def group(key):
    """An empty all objects of one cut hang under."""
    if key not in GROUPS:
        GROUPS[key] = empty(f"{key[0]}-{key[1]}")
    return GROUPS[key]


# ---- the walls ---------------------------------------------------------------------
def front(i, worn=False):
    """Scarp and parapet of one piece."""
    p = PIECES[i]
    root = group(("worn" if worn else "front", i))
    rng = np.random.default_rng(900 + i)
    gun, m = p["kind"] in ("gun", "flank"), PPM
    out, inner = OUT / m, PARAPET / m
    dark = material("#4a4438", .95, pattern="plain")
    lean = .07
    foot = out + (UP + DEEP) * lean
    hurt = (lambda u, z: max(0, .5 - abs(math.hypot((u - .25) * .9, z - 1.5) - .1) * .55) + (.45 if z > UP + .4 else 0)) if worn else None
    gap = .3 + rng.random() * 0
    sill = UP + .36
    hole = (lambda u, z: z > sill and abs(u) < gap + .16) if gun else None
    band(root, "core", p, -inner + .13, out - .12, -DEEP, sill if gun else TOP - .22, dark)
    if gun:
        # Merlons on both sides of a splayed embrasure.
        half = p["length"] / m / 2
        for s in (-1, 1):
            v = []
            for z in (sill - .02, TOP - .22):
                for o, g in ((-inner + .13, .3), (out - .12, .62)):
                    v.append((*line_point(p, s * (half + (o * p["mb"] if s > 0 else o * p["ma"])), o), z))
                    v.append((*line_point(p, s * g, o), z))
            f = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
            _obj("merlon", v, f, root, material("#93573f", .95, pattern="wall", scale=2.4, alt="#b5a78f"))
            grass_top(root, p, rng, s * .62, s * half, worn)
        a = line_point(p, 0, (out - inner) / 2)
        part("box", (.62, out + inner + .1, .07), (*a, sill + .03), material("#7c6a50", .95, pattern="planks"), root, rot=(0, 0, -math.degrees(p["angle"])), name="sill")
    else:
        grass_top(root, p, rng, -p["length"] / m / 2, p["length"] / m / 2, worn)
    b = lambda *a, **k: masonry(rng, p, *a, **k)
    blocks(root, "scarp", b(-DEEP, UP - .12, foot, lean, STONES, damp=1.6, missing=hurt))
    # The cordon: a rounded course that runs round the whole fort.
    if not worn or i % 2:
        blocks(root, "cordon", masonry(rng, p, UP - .12, UP + .06, out + .1, 0, QUOIN, course=.18, size=(.7, 1.0), thick=.24, missing=(lambda u, z: .3) if worn else None))
    blocks(root, "parapet", b(UP + .06, TOP - .13, out, 0, BRICK, course=.13, size=(.24, .36), thick=.12, hole=hole, missing=(lambda u, z: .25 + (z - UP) * .35) if worn else None))
    blocks(root, "inside", masonry(rng, p, UP - .1, TOP - .13, -inner + .12, 0, BRICK, course=.13, size=(.24, .36), thick=.12, hole=(lambda u, z: z > sill and abs(u) < gap + .02) if gun else None))
    # Bigger, lighter stones where the wall turns.
    for end, k in ((-1, "ma"), (1, "mb")):
        if abs(p[k]) < .05 or worn:
            continue
        if p[k] > 0:
            stones = []
            for r in range(int((UP + DEEP - .1) / .27)):
                z = -DEEP + (r + .5) * .27
                o = foot - (z + DEEP) * lean + .03
                n = .62 if r % 2 else .36
                e = end * (p["length"] / m / 2 + o * p[k])
                x, y = line_point(p, e - end * n / 2, o - .09)
                stones.append((x, y, z, n / 2, .1, .125, -p["angle"], 0, QUOIN[rng.integers(3)] * rng.uniform(.9, 1.06)))
            blocks(root, "quoins", stones)
    # A sentry box on the point of every bastion.
    q = PIECES[(i + 1) % N]
    if p["mb"] > .9 and q["ma"] > .9:
        x, y = line_point(p, p["length"] / m / 2 + (out - .12) * p["mb"], out - .12)
        sentry_box(root, x, y, broken=worn)


def grass_top(root, p, rng, u0, u1, worn):
    """The parapet is earth between its walls: turf on the crest, sloping outward."""
    m = PPM
    out, inner = OUT / m + .02, PARAPET / m + .02
    lo, hi = min(u0, u1), max(u0, u1)
    half = p["length"] / m / 2
    n, k = max(3, int((hi - lo) / .12)), 9
    verts, cols = [], []
    for j in range(k):
        o = -inner + (out + inner) * j / (k - 1)
        for i in range(n + 1):
            u = lo + (hi - lo) * i / n
            if lo <= -half + 1e-6:
                u -= o * p["ma"] * (1 - i / n)
            if hi >= half - 1e-6:
                u += o * p["mb"] * (i / n)
            edge = j in (0, k - 1)
            z = TOP - .1 - .14 * j / (k - 1) + (0 if edge else .07 + rng.uniform(-.03, .035)) - (.2 * max(0, math.sin(u * 5 + 1)) if worn else 0)
            verts.append((*line_point(p, u, o), z))
            g = rng.random()
            c = _lin("#5c7434") * (.72 + .5 * g) if not worn else _lin("#76643f") * (.8 + .4 * g)
            cols.append(c if rng.random() > .07 else _lin("#7d7242"))
    faces = [(j * (n + 1) + i + 1, j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1) for j in range(k - 1) for i in range(n)]
    ring = len(verts)
    _obj("turf", verts, [f[::-1] for f in faces], root, tinted("turf", .95, .3, 40), np.array(cols))
    if not worn:
        t = int((hi - lo) * 42)
        u, o = rng.uniform(lo, hi, t), rng.uniform(-inner + .04, out - .04, t)
        pts = np.array([(*line_point(p, a, b), TOP - .12) for a, b in zip(u, o)])
        stalks(root, rng, pts, .13, ("#40571f", "#90a350"), lean=.4, width=.022)
    return ring


def sentry_box(root, x, y, broken=False):
    stone = material("#bdb197", .92, pattern="wall", scale=1.9, alt="#8d8471")
    light = material("#cfc4aa", .9, pattern="plaster")
    for r, z, h in ((.3, UP - .5, .3), (.45, UP - .22, .28), (.6, UP + .06, .3)):
        part("cyl", (r - .1, h, r), (x, y, z), light, root, name="corbel", segments=20)
    if broken:
        part("cyl", (.6, .5), (x, y, UP + .45), stone, root, name="stump", segments=20)
        return
    part("cyl", (.6, 1.6), (x, y, UP + 1.0), stone, root, name="box", segments=20)
    part("cyl", (.68, .12), (x, y, UP + 1.85), light, root, name="ring", segments=20)
    for k in range(6):
        a = k / 6 * math.tau + .5
        part("box", (.1, .12, .5), (x + math.cos(a) * .575, y + math.sin(a) * .575, UP + 1.25), material("#14120f", 1, pattern="plain"), root, rot=(0, 0, math.degrees(a) + 90), name="slit")
    kit.cone_roof(root, .74, UP + 1.88, .85, "slate", "#5a6470", at=(x, y), sides=14)
    part("ball", (.09,), (x, y, UP + 2.8), light, root, name="ball", segments=12)


def terrain(kind):
    """The rampart as a surface over a grid, cut into the pieces nearest to it.
    kind: body (finished), ruin (breach) or bank (being raised)."""
    step = 2.0
    ex, ey = A + S + 70, B + S + 70
    xs, ys = np.arange(-ex, ex + step, step), np.arange(-ey, ey + step, step)
    x, y = np.meshgrid(xs, ys)
    d, who = field(x, y)
    n1, n2, n3 = noise(x, y, 60, 5), noise(x, y, 14, 6), noise(x, y, 5, 7, 2)
    green, dry, soil, trod = _lin("#5d7636"), _lin("#87874a"), _lin("#77623f"), _lin("#937d56")
    if kind == "body":
        z = rampart(x, y, d) + n2 * .035 * (d > DECK) + n3 * .012
        use = (d > PARAPET - 4) & (d < FOOT + 10)
        lawn = green * (1 + .16 * n2 + .2 * n3)[..., None]
        lawn = lawn + (dry - lawn) * np.clip(.25 + n1 * .8, 0, .75)[..., None]
        # Trodden along the parapet and where carts turn; planks of the gun beds come on top.
        deck = trod * (1 + .1 * n2 + .13 * n3)[..., None]
        w = (1 - smooth(PARAPET + 26, PARAPET + 50, d + n2 * 12)) * (d < DECK + 4)
        w = np.maximum(w, (ramp_height(x, y) > .03) * (rampart(x, y, d) - ramp_height(x, y) < .02) * (1 - smooth(13, 21, np.abs(d - DECK - 18))))
        near = np.maximum(0, 1 - np.abs(d - DECK - 1) / 5) * .35
        col = lawn * (1 - w[..., None]) + deck * w[..., None]
        col = col * (1 - near[..., None]) + dry * near[..., None]
        flat = in_casemate(x, y) & (B + y > DECK - 1)
        use &= ~(flat & (B + y > DECK + 1))
    elif kind == "ruin":
        # Earth and stone slid down into the ditch and back into the fort.
        hump = np.exp(-((d - 18) / 42) ** 2) * 1.05 + np.exp(-((d + 30) / 26) ** 2) * .25
        z = hump * (1 + .35 * n2 + .22 * n3) - DEEP * smooth(-22, -50, d) * .35
        edge = smooth(-DITCH + 6, -DITCH + 22, d) * (1 - smooth(DECK + 14, FOOT - 8, d))
        z = z * edge - .1 * (1 - edge) - np.where(d < -OUT, DEEP * (1 - edge), 0)
        use = (d > -DITCH + 2) & (d < FOOT)
        # Deep inside a bastion the ground stays up.
        core = (d > 60) & (~np.isin(who, [i for i, p in enumerate(PIECES) if p["kind"] in ("wall", "pier", "gate") and abs(p["angle"] % (math.pi / 2)) < .01]))
        z = np.where(core, np.minimum(z + .5, UP), z)
        col = soil * (1 + .28 * n2 + .3 * n3)[..., None]
        stone = np.clip(n1 * 1.5 + n3 * .6, 0, .65)
        col = col * (1 - stone[..., None]) + _lin("#a59a83") * stone[..., None]
    else:
        top = np.minimum(1.0, .2 + np.clip((FOOT - 30 - d) / 40, 0, 1))
        z = np.where((d > -4) & (d < FOOT - 26), 1.05 * top * smooth(-4, 14, d) * (1 + .12 * n2), -.05) + n3 * .04
        use = (d > -6) & (d < FOOT - 24)
        col = soil * (1.05 + .22 * n2 + .25 * n3)[..., None]
        patch = np.clip(n1 - .25, 0, .5)[..., None]
        col = col * (1 - patch) + green * patch
    z = np.where(use, z, np.minimum(z, -.02))
    wx, wy = x / PPM, -y / PPM
    P = np.stack([wx, wy, z], -1)
    rows, colsn = x.shape
    idx = np.arange(rows * colsn).reshape(rows, colsn)
    quad = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1)
    ok = use[:-1, :-1] & use[1:, 1:] & use[1:, :-1] & use[:-1, 1:]
    owner = who[:-1, :-1]
    mat = tinted("earth", .96, .4, 24)
    for i in range(N):
        if i == GATE and kind == "body":
            continue
        q = quad[ok & (owner == i)]
        if not len(q):
            continue
        keep, back = np.unique(q, return_inverse=True)
        _obj(f"{kind}-{i}", P.reshape(-1, 3)[keep], back.reshape(q.shape), group((kind, i)), mat, col.reshape(-1, 3)[keep], smooth=True)
    if kind != "body":
        return
    # The cross-section between a piece and the next: seen once that one is gone.
    for i in range(N):
        faces, verts, tint = [], [], []
        mine = ok & (owner == i)
        for axis in (0, 1):
            a = mine[:-1, :] if axis == 0 else mine[:, :-1]
            b = mine[1:, :] if axis == 0 else mine[:, 1:]
            for r, c in np.argwhere(a != b):
                if axis == 0:
                    k = [(r + 1, c), (r + 1, c + 1)]
                    other = owner[r + 1, c] if a[r, c] else owner[r, c]
                else:
                    k = [(r, c + 1), (r + 1, c + 1)]
                    other = owner[r, c + 1] if a[r, c] else owner[r, c]
                if other == i:
                    continue
                base = len(verts)
                for (j, q0) in k:
                    for t in (0, .5, 1):
                        verts.append((P[j, q0, 0], P[j, q0, 1], P[j, q0, 2] * t - (.1 if t == 0 else 0)))
                        tint.append((soil * (.55 + .5 * t) * (1 + .25 * n3[j, q0])))
                faces += [(base, base + 3, base + 4, base + 1), (base + 1, base + 4, base + 5, base + 2)]
        if faces:
            _obj(f"cut-{i}", verts, faces, group(("cut", i)), mat, np.array(tint))


def rubble(i):
    """Loose masonry on a breach."""
    p, rng = PIECES[i], np.random.default_rng(300 + i)
    root, rows = group(("ruin", i)), []
    for _ in range(int(p["length"] * 1.5)):
        o = rng.normal(.35, .85)
        u = rng.uniform(-.5, .5) * p["length"] / PPM
        x, y = line_point(p, u, o)
        s = rng.uniform(.08, .26) * (1.25 if o > 0 else .8)
        z = max(.02, 1.05 * math.exp(-((-o * PPM - 18) / 42) ** 2)) - (.45 if o * PPM > 40 else 0) + rng.uniform(-.05, .1)
        col = (STONES if rng.random() < .72 else BRICK)[rng.integers(5)] * rng.uniform(.75, 1.05)
        rows.append((x, y, z, s * 1.3, s * .8, s * .6, rng.uniform(0, 3.1), rng.uniform(-.5, .5), col))
    blocks(root, "stones", rows)
    for _ in range(3):
        x, y = line_point(p, rng.uniform(-.4, .4) * p["length"] / PPM, rng.uniform(-1.2, .6))
        part("box", (rng.uniform(.9, 1.6), .13, .13), (x, y, .9), material("#5d452e", .9, pattern="planks"), root, rot=(rng.uniform(-20, 20), rng.uniform(-25, 25), rng.uniform(0, 180)), name="beam")


def staging(i):
    """What stands about a piece of rampart being raised: stakes, gabions, planks."""
    p, rng = PIECES[i], np.random.default_rng(500 + i)
    root, half = group(("bank", i)), p["length"] / PPM / 2
    wood, wicker = material("#7e6141", .9, pattern="planks"), material("#8d7348", .95, pattern="straw", scale=1.2)
    for u in np.arange(-half + .3, half, .95):
        x, y = line_point(p, u, .1)
        part("cyl", (.05, 1.7, .04), (x, y, .85), wood, root, rot=(rng.uniform(-5, 5), rng.uniform(-5, 5), 0), name="stake", segments=7)
        if rng.random() < .6:
            x, y = line_point(p, u + .4, -.35)
            part("cyl", (.3, .75, .27), (x, y, 1.1), wicker, root, name="gabion", segments=12)
            part("cyl", (.23, .06), (x, y, 1.48), material("#6f5838", 1, pattern="dirt"), root, name="fill", segments=10)
    x, y = line_point(p, 0, .16)
    part("box", (half * 1.9, .05, .14), (x, y, 1.35), wood, root, rot=(0, 1, -math.degrees(p["angle"])), name="rail")


def gun_beds():
    """Plank floors behind the embrasures."""
    for i, p in enumerate(PIECES):
        if p["kind"] not in ("gun", "flank"):
            continue
        rng = np.random.default_rng(i)
        for k in range(8):
            x, y = line_point(p, (k - 3.5) * .27, -PARAPET / PPM - 1.05)
            c = ("#8c714d", "#7c6342", "#9a7e58")[rng.integers(3)]
            part("box", (.255, 1.95 + rng.uniform(-.08, .08), .07), (x, y, UP + .04), material(c, .9, pattern="planks"), group(("body", i)), rot=(0, 0, -math.degrees(p["angle"])), name="plank")
        for s in (-1, 1):
            x, y = line_point(p, s * 1.18, -PARAPET / PPM - 1.7)
            for q in range(3 if s < 0 else 0):
                part("ball", (.1,), (x + q * .2, y, UP + .1), material("#2b2b2c", .5, .6, pattern="plain"), group(("body", i)), name="shot", segments=10)


def casemates():
    """Vaulted rooms under the north rampart: a stone front with doors and windows on the yard."""
    y0 = -(B - DECK)
    pieces = [i for i, p in enumerate(PIECES) if abs(p["y"] + B) < 1 and abs(p["x"]) < CASEMATES + 30]
    for i in pieces:
        p, rng = PIECES[i], np.random.default_rng(70 + i)
        root = group(("body", i))
        x0, x1 = max(-CASEMATES, p["x"] - 30), min(CASEMATES, p["x"] + 30)
        if x1 - x0 < 4:
            continue
        cx, cy = world((x0 + x1) / 2, y0)
        half = (x1 - x0) / 2 / PPM
        q = dict(x=(x0 + x1) / 2, y=y0, angle=math.pi, length=(x1 - x0))       # its outside looks south
        part("box", (half * 2, .5, UP), (cx, cy + .22, UP / 2 - .02), material("#4a4438", .95, pattern="plain"), root, name="core")
        full = x1 - x0 > 50
        w, spring = .68, 1.25

        def opening(u, z, w=w, spring=spring):
            return full and (abs(u) < w and z < spring or math.hypot(u, z - spring) < w)
        blocks(root, "front", masonry(rng, q, 0, UP - .02, .06, 0, STONES, course=.225, size=(.34, .62), thick=.14, damp=.7, hole=opening))
        blocks(root, "coping", masonry(rng, q, UP - .02, UP + .14, .14, 0, QUOIN, course=.16, size=(.7, 1), thick=.5))
        blocks(root, "breast", masonry(rng, q, UP + .14, UP + .5, .1, 0, STONES, course=.18, size=(.4, .7), thick=.24))
        blocks(root, "breastcap", masonry(rng, q, UP + .5, UP + .59, .14, 0, QUOIN, course=.09, size=(.8, 1.1), thick=.32))
        if not full:
            continue
        # Arch stones, then a door or a window in the vault.
        arch = []
        for k in range(9):
            a = math.pi * (k + .5) / 9
            arch.append((cx + math.cos(a) * (w + .1), cy - .075, spring + math.sin(a) * (w + .1), .115, .09, .13, 0, 0, QUOIN[k % 3]))
        blocks(root, "arch", arch)
        for s in (-1, 1):
            blocks(root, "jamb", [(cx + s * (w + .1), cy - .075, .15 + k * .3, .1 + .04 * (k % 2), .09, .14, 0, 0, QUOIN[(k + 1) % 3]) for k in range(4)])
        wood = material(("#5b3a25", "#3f4d3c")[i % 2], .75, pattern="planks", scale=1.2)
        if i % 3 != 1:
            part("box", (w * 1.92, .08, spring + .04), (cx, cy + .02, spring / 2), wood, root, name="leaves")
            part("box", (.04, .1, spring), (cx, cy - .03, spring / 2), material("#1b1612", .8, pattern="plain"), root, name="split")
            for z in (.35, 1.0):
                part("box", (w * 1.8, .02, .06), (cx, cy - .035, z), material("#25201c", .6, .4, pattern="plain"), root, name="strap")
        else:
            part("box", (w * 1.92, .08, .75), (cx, cy + .02, .38), material("#b1a68e", .92, pattern="wall", scale=2, alt="#8d8471"), root, name="fill")
            part("box", (w * 1.8, .06, .5), (cx, cy + .03, 1.0), material(kit.GLASS, .15, pattern="plain"), root, name="pane")
            for u in (-.4, 0, .4):
                part("box", (.05, .08, .5), (cx + u, cy, 1.0), material("#e4dfcf", .6, pattern="plain"), root, name="bar")
        part("cyl", (w - .02, .06), (cx, cy + .03, spring), material(kit.GLASS, .2, pattern="plain"), root, rot=(90, 0, 0), name="fanlight", segments=24)
        for a in (45, 90, 135):
            part("box", (w, .07, .035), (cx + math.cos(math.radians(a)) * w / 2, cy - .005, spring + math.sin(math.radians(a)) * w / 2), material("#e4dfcf", .6, pattern="plain"), root, rot=(0, -a, 0), name="ray")
        if i % 4 == 0:      # a stove pipe through the vault
            kit.chimney(root, cx + 1.2, cy + 1.3, UP - .1, UP + 1.15, w=.5, d=.5, pots=1)
    # Its ends, where the slope takes over.
    for s in (-1, 1):
        x, y = world(s * CASEMATES, y0)
        i = min(pieces, key=lambda k: abs(PIECES[k]["x"] - s * CASEMATES))
        part("box", (.42, .7, UP + .7), (x, y + .1, (UP + .7) / 2), kit.weathered(None, stone="#b3a88f"), group(("body", i)), name="pier")
        part("box", (.56, .84, .14), (x, y + .1, UP + .72), material("#cfc4aa", .9, pattern="plaster"), group(("body", i)), name="cap")


# ---- the gate -----------------------------------------------------------------------
def gatehouse():
    """A stone house over a vaulted passage, with a pediment on the road side."""
    root = group(("front", GATE))
    stone, light = kit.weathered(None, stone="#b7ab92"), material("#d2c7ad", .9, pattern="plaster")
    y0, y1 = -(B + 14) / PPM, -(B - 92) / PPM          # south and north front
    cy, deep, wide, high = (y0 + y1) / 2, y1 - y0, 5.5, 5.5
    pas, spring = 1.12, 1.55
    for s in (-1, 1):
        part("box", ((wide / 2 - pas), deep, high + DEEP), (s * (pas + (wide / 2 - pas) / 2), cy, (high - DEEP) / 2), stone, root, name="block")
    part("box", (pas * 2 + .1, deep - .1, high - spring - .75), (0, cy, high - (high - spring - .75) / 2), stone, root, name="over")
    part("box", (pas * 2, deep - .5, .1), (0, cy, .01), material("#7d7566", .95, pattern="wall", scale=2.2, alt="#5e574a"), root, name="floor")
    kit.quoins(root, wide, deep + .02, 0, high, "#cdc2a6", 5) if False else None
    for yy, s in ((y0, -1), (y1, 1)):
        # The arch: a curved underside, voussoirs and a keystone.
        n = 16
        v, f = [], []
        for k in range(n + 1):
            a = math.pi * k / n
            for zz in (0, 1):
                v.append((math.cos(a) * pas, yy - s * .02, spring + math.sin(a) * pas * .82))
                v[-1] = v[-1] if zz == 0 else (math.cos(a) * pas, yy - s * .02, spring + pas * .82 + .2)
        for k in range(n):
            f.append((2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2))
        _obj("spandrel", v, f, root, stone)
        rows = []
        for k in range(13):
            a = math.pi * (k + .5) / 13
            rows.append((math.cos(a) * (pas + .15), yy + s * .06, spring + math.sin(a) * (pas * .82 + .15), .15, .12, .17, 0, 0, QUOIN[k % 3] * (1.1 if k == 6 else 1)))
        blocks(root, "voussoirs", rows)
        for sx in (-1, 1):
            # Rusticated pilasters.
            for col_x in (pas + .42, wide / 2 - .3):
                for r in range(9):
                    z = -.0 + .22 + r * .44
                    part("box", (.52 if r % 2 else .44, .2, .4), (sx * col_x, yy + s * .06, z), light, root, name="pilaster")
        part("box", (wide + .3, .3, .2), (0, yy + s * .05, 4.05), light, root, name="course")
        part("box", (wide + .5, .4, .16), (0, yy + s * .06, high + .02), light, root, name="cornice")
        for xx in (-1.6, 0, 1.6):
            kit._window(root, xx, yy, 4.75, 0, s, "#e9e4d6", None, w=.6, h=.85)
        # Arms over the arch.
        part("box", (.9, .12, .62), (0, yy + s * .06, 3.55), light, root, name="tablet")
        part("ball", (.2, 1, .4, 1.1), (0, yy + s * .13, 3.55), material("#c2a04c", .4, .7, pattern="plain"), root, name="arms")
    # Pediment on the road side, hipped slates behind it.
    kit.gable_roof(root, wide + .5, deep + .6, high + .08, 1.5, "#59636e", "slate", seed=4, hip=1.6, at=(0, cy))
    v = [(-1.75, y0 - .2, high + .1), (1.75, y0 - .2, high + .1), (0, y0 - .2, high + 1.15), (-1.75, y0 + 1.2, high + .1), (1.75, y0 + 1.2, high + .1), (0, y0 + 1.2, high + 1.15)]
    _obj("pediment", v, [(0, 1, 2), (0, 2, 5, 3), (1, 4, 5, 2)], root, light)
    part("cyl", (.32, .08), (0, y0 - .22, high + .5), material("#ece6d4", .5, pattern="plain"), root, rot=(90, 0, 0), name="clock", segments=24)
    for a, r in ((90, .24), (200, .16)):
        part("box", (r, .03, .035), (math.cos(math.radians(a)) * r / 2, y0 - .275, high + .5 + math.sin(math.radians(a)) * r / 2), material("#1a1613", .6, pattern="plain"), root, rot=(0, -a, 0), name="hand")
    for x in (-1.9, 1.9):
        kit.chimney(root, x, cy + .6, high + .3, high + 2.1, w=.55, d=.5, pots=1)
    # The arms and chains of the drawbridge.
    wood, iron = material("#5a4027", .85, pattern="planks"), material("#2f2c2a", .5, .7, pattern="plain")
    for s in (-1, 1):
        kit._rod(root, np.array((s * .95, y0 + .1, 3.05)), np.array((s * .95, y0 - 2.0, 3.35)), .08, wood)
        kit._rod(root, np.array((s * .95, y0 - 1.95, 3.33)), np.array((s * .95, y0 - 2.05, .2)), .022, iron)
        # Lamps beside the arch.
        part("box", (.16, .16, .26), (s * 1.42, y0 - .28, 2.35), material("#e8c670", .3, pattern="plain"), root, name="lamp")
        part("box", (.2, .2, .05), (s * 1.42, y0 - .28, 2.51), iron, root, name="lampcap")
    # Flag pole on the ridge.
    part("cyl", (.05, 3.4, .03), (0, cy, high + 3.1), material("#e6e0cf", .5, pattern="plain"), root, name="pole", segments=8)
    part("ball", (.09,), (0, cy, high + 4.85), material("#c2a04c", .3, .8, pattern="plain"), root, name="knob", segments=10)
    for state, bands in (("flag_fr", ("#23407e", "#e9e4d6", "#a62c2c")), ("flag_br", None)):
        flag(group((state, GATE)), 0, cy, high + 4.7, bands)
    # Leaves of the gate: shut or swung inside.
    leaf = material("#5b3b24", .8, pattern="planks", scale=1.1)
    for state in ("shut", "open"):
        g = group((state, GATE))
        for s in (-1, 1):
            if state == "shut":
                part("box", (pas - .02, .1, spring + .62), (s * pas / 2, y0 + .45, (spring + .62) / 2), leaf, g, name="leaf")
                for z in (.35, 1.05, 1.7):
                    part("box", (pas * .9, .03, .08), (s * pas / 2, y0 + .385, z), iron, g, name="strap")
                for z in (.65, 1.35):
                    for u in (.25, .55, .85):
                        part("ball", (.035,), (s * pas * u, y0 + .39, z), iron, g, name="nail", segments=8)
            else:
                part("box", (.1, pas - .1, spring + .4), (s * (pas - .06), y0 + .95, (spring + .4) / 2), leaf, g, name="leaf")
        if state == "shut":
            part("box", (pas * 2, .06, pas * .8), (0, y0 + .5, spring + pas * .4), leaf, g, name="tympan")
    # Where it fell: the stumps of the piers.
    r = group(("ruin", GATE))
    rng = np.random.default_rng(8)
    for s in (-1, 1):
        for k, h in enumerate((2.3, 1.4, .8)):
            part("box", (.5, deep * (.8 - k * .15), h + DEEP), (s * (2.45 - k * .45), cy, (h - DEEP) / 2), stone, r, rot=(0, 0, rng.uniform(-2, 2)), name="stump")


def flag(root, x, y, top, bands, w=1.9, h=1.2):
    """A cloth blowing to the right, waved a little."""
    n, m = 38, 24
    verts, cols, faces = [], [], []
    for j in range(m + 1):
        for i in range(n + 1):
            u, v = i / n, j / m
            verts.append((x + .04 + u * w * .97, y + math.sin(u * 7) * .13 * u, top - v * h - u * u * .14 + math.sin(u * 7 + 1) * .03))
            if bands:
                c = bands[min(2, int(u * 3))]
            else:       # the crosses of the union flag
                a, b = (u - .5) * w, (v - .5) * h
                diag = min(abs(a * h - b * w), abs(a * h + b * w)) / math.hypot(w, h)
                c = "#a62c2c" if min(abs(a), abs(b)) < .1 else "#e9e4d6" if min(abs(a), abs(b)) < .18 or diag < .11 else "#23407e"
            cols.append(_lin(c))
    for j in range(m):
        for i in range(n):
            faces.append((j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1))
    _obj("cloth", verts, faces, root, tinted("cloth", .8), np.array(cols), smooth=True)


# ---- ground: yard, ditch, covered way, glacis ----------------------------------------
def road(x, y):
    """How much a spot belongs to a road or path (0..1)."""
    bend = 6 * np.sin(y / 70)
    gate = 1 - smooth(23, 33, np.abs(x + bend * (y > B + 60)))
    out = np.where(y > B - 110, gate, 0)
    r = np.hypot(x / 1.35, y * 1.0)
    ring = 1 - smooth(14, 24, np.abs(r - 150))
    cross = np.maximum((1 - smooth(16, 26, np.abs(x))) * (np.abs(y) < B - FOOT + 20) * (np.abs(y) > 140), (1 - smooth(15, 25, np.abs(y))) * (np.abs(x) < A - FOOT + 10) * (np.abs(x) > 195))
    front_n = (1 - smooth(16, 28, np.abs(y + B - DECK - 26))) * (np.abs(x) < CASEMATES + 40)
    along_s = (1 - smooth(14, 26, np.abs(y - (B - FOOT - 18)))) * (np.abs(x) < A - FOOT)
    return np.maximum.reduce([out, ring, cross, front_n, along_s])


def ground():
    step = 2.5
    ex, ey = A + S + GLACIS + 40, B + S + GLACIS + 40
    xs, ys = np.arange(-ex, ex + step, step), np.arange(-ey, ey + step, step)
    x, y = np.meshgrid(xs, ys)
    d, who = field(x, y)
    o = -d
    n1, n2, n3 = noise(x, y, 90, 15), noise(x, y, 18, 16), noise(x, y, 6, 17, 2)
    r = road(x, y)
    on_road = (np.abs(x) < 34) & (y > B)
    z = np.zeros_like(x)
    # Ditch with a stone counterscarp (its own mesh); the floor has a wet runnel.
    floor = -DEEP - .22 * np.exp(-((o - 44) / 7) ** 2) + n2 * .05
    z = np.where((o > 0) & (o < DITCH), floor, z)
    crest = CREST * smooth(WAY - 5, WAY + 3, o) * (1 - smooth(WAY + 6, GLACIS, o))
    z = np.where(o >= DITCH, crest * np.where(on_road, 0, 1), z)
    z = np.where(d > FOOT, n2 * .02, z) + n3 * .008
    z = np.where((d > 2) & (d < FOOT - 6), -.12, z)      # below the ramparts
    grass, dry, soil, gravel = _lin("#5f7837"), _lin("#8b8a4b"), _lin("#75603f"), _lin("#a3926d")
    g = grass * (1 + .2 * n2 + .22 * n3)[..., None]
    g = g + (dry - g) * np.clip(.2 + n1 * .75, 0, .7)[..., None]
    dirt = soil * (1 + .16 * n2 + .2 * n3)[..., None]
    # Bare where men drill and walk; gravel on the roads with ruts.
    bare = np.clip(smooth(.1, .75, n1 * .5 + n2 * .5 + .28) * (d > FOOT) * .75, 0, 1)
    bare = np.maximum(bare, (1 - smooth(2, 18, o - DITCH)) * (o > DITCH) * .5)
    bare = np.maximum(bare, np.exp(-((o - (WAY + DITCH) / 2) / 9) ** 2) * (.55 + .3 * n2))
    wet = (o > 0) & (o < DITCH)
    damp = _lin("#565a33") * (1 + .2 * n2 + .2 * n3)[..., None]
    col = g * (1 - bare[..., None]) + dirt * bare[..., None]
    col = np.where(wet[..., None], damp * (1 - .35 * np.exp(-((o - 44) / 8) ** 2))[..., None] + dirt * .25, col)
    grav = gravel * (1 + .1 * n2 + .22 * n3)[..., None]
    ruts = np.exp(-((np.abs(x) - 11) / 3.2) ** 2) * (np.abs(y) > 140) * .3
    grav = grav * (1 - ruts[..., None])
    rr = np.clip(r + .35 * n3 * (r > .05) * (r < .95), 0, 1) * np.where(wet, 0, 1)
    col = col * (1 - rr[..., None]) + grav * rr[..., None]
    P = np.stack([x / PPM, -y / PPM, z], -1)
    rows, cols = x.shape
    idx = np.arange(rows * cols).reshape(rows, cols)
    quad = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1)
    # The step into the ditch is cut out: the counterscarp stands there.
    jump = np.ptp(np.stack([z[:-1, :-1], z[1:, :-1], z[1:, 1:], z[:-1, 1:]]), axis=0) > .6
    root = group(("ground", 0))
    _obj("ground", P.reshape(-1, 3), quad[~jump], root, tinted("ground", .96, .4, 24), col.reshape(-1, 3), smooth=True)
    band_col = _lin("#6d5a3c")
    q = quad[jump]
    keep, back = np.unique(q, return_inverse=True)
    _obj("edge", P.reshape(-1, 3)[keep], back.reshape(q.shape), root, tinted("ground", .96, .4, 24), np.repeat(band_col[None], len(keep), 0))
    # Tufts over glacis, ditch and yard.
    rng = np.random.default_rng(12)
    k = 60000
    tx, ty = rng.uniform(-ex, ex, k), rng.uniform(-ey, ey, k)
    td, _ = field(tx, ty)
    ok = ((td > FOOT + 4) | (td < -DITCH - 4) | ((td < -14) & (td > -DITCH + 6))) & (road(tx, ty) < .15) & (rng.random(k) < .55 + .45 * noise(tx, ty, 40, 33))
    tz = np.where((td < 0) & (td > -DITCH), -DEEP, 0) + np.where(-td > WAY, CREST * (1 - smooth(WAY + 6, GLACIS, -td)), 0)
    pts = np.stack([tx / PPM, -ty / PPM, tz], -1)[ok]
    stalks(root, rng, pts, .17, ("#4d6527", "#7f9247"), lean=.45, width=.026)
    counterscarp(root)
    bridge(root)
    pales(root)


def counterscarp(root):
    rng = np.random.default_rng(77)
    mat_rows = []
    for i, p in enumerate(PIECES):
        o = DITCH / PPM
        q = dict(p)
        # Its face looks at the fort: lay the stones by hand along the offset line.
        half = p["length"] / PPM / 2
        a, b = -half - o * p["ma"], half + o * p["mb"]
        rows = 5
        for r in range(rows):
            z = -DEEP + (r + .5) * (DEEP + .04) / rows
            u = a
            while u < b - .02:
                n = min(rng.uniform(.4, .8), b - u)
                x, y = line_point(p, u + n / 2, o + .02)
                g = max(0, 1 - r / 3)
                tone = STONES[rng.integers(6)] * rng.uniform(.8, 1.05)
                mat_rows.append((x, y, z, n / 2 - .009, .1, DEEP / rows / 2 - .004, -p["angle"], 0, tone * (1 - .4 * g) + _lin("#4b5232") * .35 * g))
                u += n
        u = a
        while u < b - .02:
            n = min(rng.uniform(.7, 1.1), b - u)
            x, y = line_point(p, u + n / 2, o + .07)
            if not (i == GATE and abs(u + n / 2) < 1.1):
                mat_rows.append((x, y, .03, n / 2 - .008, .2, .07, -p["angle"], 0, QUOIN[rng.integers(3)] * rng.uniform(.6, .78)))
            u += n
    blocks(root, "counterscarp", mat_rows)


def pales(root):
    """The row of stakes along the covered way, below the crest of the glacis."""
    rng, wood = np.random.default_rng(31), material("#7a6244", .92, pattern="planks")
    o, rows = (WAY - 3) / PPM, []
    for p in PIECES:
        half = p["length"] / PPM / 2
        a, b = -half - o * p["ma"], half + o * p["mb"]
        for u in np.arange(a + .15, b, .36):
            x, y = line_point(p, u, o)
            if abs(x) < 1.6 and y < 0:
                continue
            h = rng.uniform(.42, .5)
            rows.append((x, y, h, .055, .055, h, rng.uniform(0, 1.5), rng.uniform(-.05, .05), _lin("#8a7250") * rng.uniform(.7, 1.1)))
        mid = (a + b) / 2
        x, y = line_point(p, mid, o - .06)
        if not (abs(x) < 1.6 + half and y < 0):
            rows.append((x, y, .62, (b - a) / 2, .03, .05, -p["angle"], 0, _lin("#6d573a")))
    blocks(root, "pales", rows)


def bridge(root):
    """The bridge over the ditch: stone piers, beams, a plank deck with rails."""
    rng = np.random.default_rng(5)
    y0, y1 = -(B + 6) / PPM, -(B + DITCH + 8) / PPM
    for k in range(int((y0 - y1) / .2)):
        c = ("#8b7250", "#7a6243", "#9a8159")[rng.integers(3)]
        part("box", (2.15 + rng.uniform(-.05, .05), .185, .08), (0, y0 - (k + .5) * .2, .05), material(c, .9, pattern="planks"), root, name="plank")
    wood = material("#5f472e", .9, pattern="planks")
    for s in (-1, 1):
        part("box", (.16, y0 - y1, .2), (s * .85, (y0 + y1) / 2, -.08), wood, root, name="beam")
        for k in range(4):
            part("box", (.1, .1, .85), (s * 1.05, y0 - .15 - k * (y0 - y1 - .3) / 3, .45), wood, root, name="post")
        part("box", (.08, y0 - y1, .08), (s * 1.05, (y0 + y1) / 2, .84), wood, root, name="rail")
        part("box", (.05, y0 - y1, .05), (s * 1.05, (y0 + y1) / 2, .5), wood, root, name="midrail")
    part("box", (2.0, .4, DEEP), (0, (y0 + y1) / 2 - .2, -DEEP / 2 - .1), kit.weathered(None, stone="#a89c84"), root, name="pier")


def outwork():
    """The earth arrow before the gate: two breastworks with a gap for the road."""
    rng = np.random.default_rng(21)
    root = group(("outwork", 0))
    parts = []
    y_in, y_tip = B + DITCH + 34, B + DITCH + 132
    for s in (-1, 1):
        a, b = np.array((s * 200.0, y_in)), np.array((s * 34.0, y_tip))
        n, k = 70, 16
        verts, cols = [], []
        t = b - a
        ln = np.hypot(*t)
        nx, ny = -t[1] / ln * -s, t[0] / ln * -s     # to the outside (south)
        for i in range(n + 1):
            q = i / n
            end = min(1, q * n * .22, (1 - q) * n * .22) ** .6
            for j in range(k + 1):
                w = (j / k - .5) * 58
                prof = np.interp(w, (-29, -9, 7, 29), (0, 1, .82, 0)) * 1.15 * end
                x, y = a + t * q + np.array((nx, ny)) * w
                verts.append((*world(x, y), prof - .06 + rng.uniform(-.02, .02) * (prof > .1)))
                gg = _lin("#5f7837") * rng.uniform(.75, 1.2) if w > -12 else _lin("#80693f") * rng.uniform(.8, 1.15)
                cols.append(gg)
        faces = [(i * (k + 1) + j, i * (k + 1) + j + 1, (i + 1) * (k + 1) + j + 1, (i + 1) * (k + 1) + j) for i in range(n) for j in range(k)]
        if s > 0:
            faces = [f[::-1] for f in faces]
        _obj("bank", verts, faces, root, tinted("earth", .96, .4, 24), np.array(cols), smooth=True)
        # Wicker along the inside, stakes leaning out.
        for q in np.arange(.06, .95, .05):
            x, y = a + t * q - np.array((nx, ny)) * 12
            part("cyl", (.27, .8, .25), (*world(x, y), .4), material("#8d7348", .95, pattern="straw", scale=1.2), root, name="gabion", segments=12)
        for q in np.arange(.08, .94, .035):
            x, y = a + t * q + np.array((nx, ny)) * 19
            ang = math.degrees(math.atan2(-ny, nx))
            part("cyl", (.055, 1.15, .012), (*world(x, y), .5), material("#7e6141", .9, pattern="planks"), root, rot=(0, 62, ang), name="stake", segments=7)
        parts.append((a, b))


# ---- the yard ------------------------------------------------------------------------
# Where they stand, from the middle of the fort (the houses block the way: fortress-v1.js).
PROPS = {"barracks": (318, -20), "governor": (-312, 116), "chapel": (-318, -128), "forge": (-170, 236), "stores": (196, 226), "well": (-120, -40),
         "cart": (120, 150), "shot": (86, -168), "guns": (-150, -196), "tree": (236, 118), "tree2": (-216, 60)}


def prop(name, turn=0):
    x, y = PROPS[name]
    r = group((name, 0))
    r.location = (*world(x, y), 0)
    r.rotation_euler = (0, 0, math.radians(turn))
    return r


def buildings():
    # Barracks along the east side: long, two rows of windows, slates.
    r = prop("barracks", 90)
    house(r, 11.5, 4.6, 4.5, "#d5c7a4", "#59636e", "slate", chimneys=(-3.8, 0, 3.8), hip=1.5, corners=True)
    windows(r, 11.5, 4.6, (1.75, 3.45), 6, shutters="#4d6473")
    door(r, 0, 2.3, front=(0, 1))
    # The governor's house and the chapel on the west side.
    r = prop("governor")
    house(r, 6.6, 4.8, 4.7, "#e0d3b4", "#59636e", "slate", chimneys=(-2.2, 2.2), hip=1.5, corners=True)
    windows(r, 6.6, 4.8, (1.8, 3.6), 3, shutters="#5f7050", gable=2)
    door(r, 0, -2.4)
    r = prop("chapel")
    house(r, 6.4, 3.9, 3.3, "#d9cfb8", "#8a4f3a", "tiles", roof_h=2.6, corners=True)
    for x in (-1.7, 0, 1.7):
        kit._window(r, x, -1.95, 2.0, 0, -1, "#d8d0bd", None, w=.5, h=1.5)
    part("box", (1.1, 1.1, 2.4), (2.5, 0, 6.0), kit.weathered("#d9cfb8", stone="#a3957b", bare=.1), r, name="belfry")
    for a in (0, 90, 180, 270):
        q = math.radians(a)
        part("box", (.5, .06, .85), (2.5 + math.sin(q) * .55, -math.cos(q) * .55, 6.45), material("#1c1916", 1, pattern="plain"), r, rot=(0, 0, a), name="louvre")
    kit.pyramid(r, 1.4, 7.2, 1.7, "slate", "#59636e", at=(2.5, 0))
    part("box", (.05, .05, .7), (2.5, 0, 9.2), material("#2f2c2a", .5, .7, pattern="plain"), r, name="cross")
    part("box", (.36, .05, .05), (2.5, 0, 9.3), material("#2f2c2a", .5, .7, pattern="plain"), r, name="arm")
    door(r, 3.2, 0, front=(1, 0), h=2.0)
    # A forge with an open shed, and the stores.
    r = prop("forge")
    house(r, 4.4, 3.4, 2.7, "#b3a58a", "#93573f", "tiles", wall_pat="wall", chimneys=(-1.4,))
    door(r, .9, -1.7, w=1.1, h=1.9)
    kit._window(r, -.9, -1.7, 1.6, 0, -1, "#e9e4d6", "#5b4a36", w=.7, h=.9)
    clutter(r, 2.7, -.9, "logs")
    r = prop("stores")
    house(r, 5.4, 3.4, 2.8, "#8a6d4a", "#a3854f", "thatch", wall_pat="planks", roof_h=2.3)
    part("box", (1.7, .1, 2.1), (0, -1.75, 1.2), material("#5b4128", .85, pattern="planks"), r, name="doors")
    for q in (-2.0, -1.4, 1.5):
        clutter(r, q, -2.3, "barrel")
    # The well under its roof, in the middle of the parade ground's edge.
    r = prop("well")
    part("cyl", (.72, .75), (0, 0, .37), kit.weathered(None, stone="#a89c84"), r, name="ring", segments=24)
    part("cyl", (.76, .1), (0, 0, .78), material("#cabfa5", .9, pattern="plaster"), r, name="rim", segments=24)
    part("cyl", (.52, .02), (0, 0, .84), material("#10151a", .2, pattern="plain"), r, name="water", segments=24)
    for s in (-1, 1):
        part("box", (.12, .12, 1.9), (s * .72, 0, 1.4), material("#5f472e", .9, pattern="planks"), r, name="post")
    part("cyl", (.09, 1.4), (0, 0, 1.75), material("#7b5a38", .9, pattern="planks"), r, rot=(0, 90, 0), name="roller", segments=10)
    kit.pyramid(r, 1.9, 2.3, .8, "tiles", "#93573f")
    r = prop("cart", 12)
    clutter(r, 0, 0, "cart")
    # Shot in pyramids and spare barrels by the parade ground.
    r = prop("shot")
    iron = material("#2b2b2c", .45, .6, pattern="plain")
    for c in (-.8, .8):
        for lay in range(4):
            for i in range(4 - lay):
                for j in range(4 - lay):
                    part("ball", (.11,), (c + (i - (3 - lay) / 2) * .22, (j - (3 - lay) / 2) * .22, .11 + lay * .155), iron, r, name="shot", segments=10)
    r = prop("guns", -8)
    for k in range(3):
        part("cyl", (.17, 1.9, .11), (0, k * .42, .2), material("#7b6a3a", .4, .8, pattern="plain"), r, rot=(0, 90, 0), name="barrel", segments=16)
        part("cyl", (.19, .12), (-.9, k * .42, .2), material("#7b6a3a", .4, .8, pattern="plain"), r, rot=(0, 90, 0), name="breech", segments=16)
    for x in (-.6, .6):
        part("box", (.14, 1.4, .1), (x, .42, .03), material("#5f472e", .9, pattern="planks"), r, name="skid")
    for name, seed in (("tree", 41), ("tree2", 57)):
        r = prop(name)
        broadleaf(r, seed, material("#5e4b38", .95, pattern="bark"), 1.7, .2, (3.5, 1.7, 1.4), ("#2c461d", "#557a30", "#8ba64a"), limbs=6, density=110, size=.2, r0=.22, clump=.75)


# ---- rendering and cutting --------------------------------------------------------------
def everything():
    for i in range(N):
        if i != GATE:
            front(i)
            front(i, True)
            staging(i)
        rubble(i)
    for kind in ("body", "ruin", "bank"):
        terrain(kind)
    gun_beds()
    casemates()
    gatehouse()
    ground()
    outwork()
    buildings()


def shot(out, name, shown, solid, samples):
    """Render what `shown` keys; others in `solid` still cast their shadow."""
    t = time.time()
    scene = bpy.context.scene
    keys = {}
    for key, root in GROUPS.items():
        for o in root.children_recursive:
            keys[o.name] = key
    ids = {}
    for o in scene.objects:
        if o.type != "MESH":
            continue
        key = keys[o.name]
        seen, there = shown(key), solid(key)
        o.hide_render = not (seen or there)
        o.visible_camera = bool(seen)
        n = ids.setdefault(key, len(ids) + 1)
        o.pass_index = n
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_layers[0].material_override = None
    scene.render.filter_size = 1.2
    scene.render.filepath = str(out / f"{name}.png")
    bpy.ops.render.render(write_still=True)
    # The same view once more with a number for a colour.
    mat = bpy.data.materials.get("ids")
    if not mat:
        mat = bpy.data.materials.new("ids")
        mat.use_nodes = True
        t_ = mat.node_tree
        t_.nodes.clear()
        info, emit, o_ = t_.nodes.new("ShaderNodeObjectInfo"), t_.nodes.new("ShaderNodeEmission"), t_.nodes.new("ShaderNodeOutputMaterial")
        t_.links.new(info.outputs["Object Index"], emit.inputs["Color"])
        t_.links.new(emit.outputs[0], o_.inputs["Surface"])
    scene.view_layers[0].material_override = mat
    scene.cycles.samples, scene.cycles.use_denoising = 1, False
    scene.render.filter_size = .01
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.filepath = str(out / f"{name}-id.exr")
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(str(out / f"{name}-id.exr"))
    a = np.array(img.pixels[:], np.float32).reshape(img.size[1], img.size[0], 4)[::-1]
    np.save(out / f"{name}-id.npy", np.where(a[..., 3] > .5, np.round(a[..., 0]), 0).astype(np.uint16))
    bpy.data.images.remove(img)
    os.remove(out / f"{name}-id.exr")
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "8"
    (out / f"{name}.json").write_text(json.dumps({f"{k[0]}:{k[1]}": v for k, v in ids.items()}))
    print(name, "done in", round(time.time() - t), "s", flush=True)


WALLS = ("front", "body")
STATIC = ("ground", "outwork")


def shots(out, samples, only):
    yard = lambda k: k[0] in PROPS
    whole = lambda k: k[0] in WALLS + STATIC or yard(k) or k[0] in ("shut", "flag_fr")
    plan_ = {
        "full": (whole, whole),
        "ground": (lambda k: k[0] == "ground", whole),
        "body": (lambda k: k[0] == "body", whole),
        "front": (lambda k: k[0] == "front", whole),
        "worn": (lambda k: k[0] == "worn", lambda k: k[0] in ("worn", "body") + STATIC),
        "ruin": (lambda k: k[0] == "ruin", lambda k: k[0] in ("ruin",) + STATIC),
        "bank": (lambda k: k[0] == "bank", lambda k: k[0] in ("bank",) + STATIC),
        "cut0": (lambda k: k[0] == "cut" and k[1] % 2 == 0, lambda k: k[0] == "ground"),
        "cut1": (lambda k: k[0] == "cut" and k[1] % 2 == 1, lambda k: k[0] == "ground"),
        "yard": (lambda k: yard(k) or k[0] == "outwork", whole),
        "shut": (lambda k: k[0] == "shut", whole),
        "open": (lambda k: k[0] == "open", lambda k: whole(k) and k[0] != "shut"),
        "flag_fr": (lambda k: k[0] == "flag_fr", lambda k: False),
        "flag_br": (lambda k: k[0] == "flag_br", lambda k: False),
    }
    for name, (shown, solid) in plan_.items():
        if only and name not in only:
            continue
        shot(out, name, shown, solid, samples)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--only", default="")
    ap.add_argument("--scale", type=float, default=1)
    args = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else None)
    args.out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(args.samples)
    k = args.scale
    camera(int(W * k), int(H * k), SCALE * k, (PIVOT[0] * k, PIVOT[1] * k))
    t = time.time()
    everything()
    print("built in", round(time.time() - t), "s", len(bpy.context.scene.objects), "objects", flush=True)
    shots(args.out, args.samples, [q for q in args.only.split(",") if q])


if __name__ == "__main__":
    main()
