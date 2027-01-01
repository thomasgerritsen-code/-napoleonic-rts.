#!/usr/bin/env python3
"""Sprites for the fort parts (src/systems/combat/fieldworks-v1.js): a field-stone
wall in short pieces, a timber gate between stone piers, a corner pier, the
walkway behind a wall, a gun platform with its embrasure and a wall tower, with
the camera, sun and materials of the other isometric props.

    python3 scripts/render-iso-fieldworks.py [--samples 96] [--out DIR]

Needs Blender as a Python module (pip install bpy) and Pillow. Every model is
symmetrical end for end, so its headings span half a turn. All cells of a sheet
are rendered in one picture: the camera is orthographic, so models set a cell
apart look exactly as they do alone. No shadows are baked in: neighbouring
pieces would darken each other's twice; the game draws one shadow for the wall.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import math
import random
import sys
from pathlib import Path

import bpy
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from iso_blender_common import SPRITE_PX_PER_M, camera, empty, material, part, setup_render  # noqa: E402

spec = importlib.util.spec_from_file_location("iso_ships", Path(__file__).with_name("render-iso-ships.py"))
ships = importlib.util.module_from_spec(spec)      # the flags of the later countries
spec.loader.exec_module(ships)

LATER = ("pr", "at", "ru", "ot")      # countries with a tower and a tent of their own; the French and the British stand on the older sheets
HEADINGS = 32
GAME_PPM = 22.5                       # game pixels per metre (iso-view-v1)
PIECE, THICK, HEIGHT = 30 / GAME_PPM, 0.5, 1.15
GATE = 60 / GAME_PPM
OBSTACLE = 44 / GAME_PPM
WALK_DEPTH, WALK_HIGH, GUN_DEPTH, GUN_HIGH = 36 / GAME_PPM, 0.65, 58 / GAME_PPM, 0.5


def M(color, pattern="wall", rough=0.9, scale=1.0, alt=None, metal=0.0):
    return material(color, rough, metal, pattern, scale, alt)


def stone():
    return [M(c, "plaster", 0.95, 1.6) for c in ("#a39b8b", "#958c7c", "#8a8172", "#aaa18f", "#7f7768")]


def cut(root, size, loc, mat, rnd, turn=3.0, bevel=0.035):
    """One dressed stone: a box with worn edges, a little out of true."""
    o = part("box", size, loc, mat, root, rot=(rnd.uniform(-turn, turn), rnd.uniform(-turn, turn), rnd.uniform(-turn, turn)), name="stone")
    b = o.modifiers.new("worn", "BEVEL")
    b.width, b.segments = bevel, 2
    return o


def courses(root, x0, x1, thick, height, rnd, missing=0.0):
    """Rubble courses round a mortar core; `missing` leaves gaps towards the crest."""
    mats, rows = stone(), max(1, round(height / 0.27))
    h = height / rows
    part("box", (x1 - x0 - 0.14, thick - 0.14, max(0.05, height * (1 - missing * 0.55) - 0.05)), ((x0 + x1) / 2, 0, height * (1 - missing * 0.55) / 2), M("#6f685d", "plaster", 0.95), root, name="core")
    for r in range(rows):
        x = x0
        while x < x1 - 0.04:
            w = min(rnd.uniform(0.24, 0.46), x1 - x)
            if x1 - x - w < 0.14:
                w = x1 - x
            if rnd.random() >= missing * (r + 0.4) / rows * 1.5:
                cut(root, (w - 0.02, thick + rnd.uniform(-0.02, 0.05), h - 0.018), (x + w / 2, rnd.uniform(-0.015, 0.015), h * (r + 0.5)), rnd.choice(mats), rnd, 1.6)
            x += w


def wall(root, seed, height=HEIGHT, coping=True, missing=0.0):
    rnd = random.Random(seed)
    half = PIECE / 2
    courses(root, -half, half, THICK, height, rnd, missing)
    if coping:
        caps, x = [M(c, "plaster", 0.95, 1.6) for c in ("#a69e8c", "#9c9483", "#aea693")], -half
        for w in (0.42, 0.5, PIECE - 0.92):
            if rnd.random() >= missing:
                cut(root, (w - 0.012, THICK + 0.16, 0.13), (x + w / 2, 0, height + 0.06), rnd.choice(caps), rnd, 1.2)
            x += w
    # Loose stones along the foot of some pieces only, or they repeat like studs.
    for _ in range(3 if seed in (2, 3) else 0):
        s = rnd.uniform(0.07, 0.14)
        cut(root, (s * 1.4, s, s), (rnd.uniform(-half, half), rnd.choice((-1, 1)) * (THICK / 2 + rnd.uniform(0.05, 0.14)), s * 0.35), rnd.choice(stone()), rnd, 25)


def heavy_wall(root, seed, missing=0.0):
    """The wall with a sloping foot on both sides and a broad coping of big blocks."""
    rnd = random.Random(seed)
    wall(root, seed, HEIGHT + 0.16, False, missing)
    half, big = PIECE / 2, [M(c, "plaster", 0.95, 1.6) for c in ("#857d70", "#7b7366", "#8f8778")]
    for side in (-1, 1):
        for row in range(2):
            x = -half - (0.22 if row else 0)
            while x < half - 0.02:
                w = 0.445
                a, b = max(x, -half), min(x + w, half)
                if b - a > 0.05 and rnd.random() >= missing * 0.4:
                    o = cut(root, (b - a - 0.014, 0.22, 0.36), ((a + b) / 2, side * (THICK / 2 + 0.13 - row * 0.09), 0.17 + row * 0.33), rnd.choice(big), rnd, 0.8)
                    o.rotation_euler[0] += side * math.radians(14)
                x += w
    for w0 in range(2):
        if rnd.random() >= missing:
            cut(root, (half - 0.012, THICK + 0.3, 0.17), (-half / 2 + w0 * half, 0, HEIGHT + 0.24), M(("#a69e8c", "#9c9483")[w0], "plaster", 0.95, 1.6), rnd, 0.6)


# The dressed stone, brick and slate of the fortress, for the towers of a fort (its walls: make-fort-skin.py).
def ashlar():
    return [M(c, "plaster", 0.95, 1.6) for c in ("#b09c78", "#a3906c", "#988563", "#bba886", "#8e7c5d")]


def bricks():
    return [M(c, "plaster", 0.95, 1.6) for c in ("#96503a", "#874531", "#a25a42", "#7b3e2d")]


def rubble(root, seed):
    rnd = random.Random(seed)
    for _ in range(26):
        s, d = rnd.uniform(0.1, 0.27), rnd.gauss(0, 0.24)
        cut(root, (s * 1.5, s, s * 0.8), (rnd.uniform(-0.62, 0.62), d, max(0.03, 0.26 - abs(d) * 0.6) * rnd.random()), rnd.choice(stone()), rnd, 40)


def pier(root, height=1.45, wide=0.72, x=0.0, seed=5):
    rnd = random.Random(seed)
    r = empty("pier", root, (x, 0, 0))
    courses(r, -wide / 2, wide / 2, wide, height, rnd)
    cut(r, (wide + 0.16, wide + 0.16, 0.14), (0, 0, height + 0.07), M("#a69e8c", "plaster", 0.95, 1.6), rnd, 0.5)
    part("cyl", ((wide + 0.16) * 0.7, 0.2, 0.02), (0, 0, height + 0.23), M("#9c9483", "plaster", 0.95, 1.6), r, rot=(0, 0, 45), segments=4, smooth=False, name="cap")


def gate(root, opened=False, leaves=True):
    timber, dark, iron = M("#7a5533", "planks", 0.8), M("#5a3d24", "planks", 0.8), M("#2f2d2b", "plain", 0.5, metal=0.6)
    half, wide = GATE / 2, 0.6
    for side in (-1, 1):
        pier(root, 2.0 if leaves else 1.0, wide, side * (half - wide / 2 + 0.04), 7 + side)
    if not leaves:
        return
    reach = half - wide + 0.04
    for side in (-1, 1):
        hinge = empty("hinge", root, (side * reach, 0, 0), rot=(0, 0, (side * 82 if opened else 0)))
        n = 5
        for i in range(n):
            part("box", (reach / n - 0.012, 0.07, 1.7 + 0.05 * (i % 2)), (-side * reach * (i + 0.5) / n, 0, 0.93), timber if i % 2 else dark, hinge, name="plank")
        for z in (0.4, 1.45):
            for y in (-0.05, 0.05):
                part("box", (reach * 0.94, 0.03, 0.09), (-side * reach / 2, y, z), iron, hinge, name="strap")


def deck(root, length, depth, height, seed, done=1.0):
    """A timber deck on posts over packed earth; `done` < 1: still being laid."""
    rnd = random.Random(seed)
    post, planks = M("#5a4630", "bark", 0.95), [M(c, "planks", 0.9, alt=a) for c, a in (("#8a6c4b", "#73593c"), ("#7a6243", "#644f35"), ("#937a59", "#7b6447"))]
    earth = M("#7a6444", "dirt", 0.95, alt="#66523a")
    fill = height - 0.12 if done >= 1 else height * done
    part("box", (length - 0.02, depth - 0.16, fill), (0, 0, fill / 2), earth, root, name="earth")
    for y in (-depth / 2 + 0.05, depth / 2 - 0.05):
        for x in (-length / 2 + 0.1, 0, length / 2 - 0.1):
            part("box", (0.11, 0.11, height + 0.02), (x, y, height / 2), post, root, name="post")
        if done >= 1:
            for i in range(3):
                part("box", (length, 0.05, height / 3 - 0.02), (0, y, height * (i + 0.5) / 3), planks[(i + seed) % 3], root, name="board")
    n = max(3, round(length / 0.22))
    for i in range(n if done >= 1 else n // 3):
        part("box", (length / n - 0.014, depth + 0.04 + rnd.uniform(-0.04, 0.04), 0.06), (-length / 2 + length * (i + 0.5) / n, 0, height - 0.03), planks[rnd.randrange(3)], root, name="plank")


def bridge(root):
    """Before the gate: planks over two beams across the ditch, with a low rail."""
    rnd, wide, reach = random.Random(41), 46 / GAME_PPM, 46 / GAME_PPM
    planks, dark = [M(c, "planks", 0.9, alt=a) for c, a in (("#8a6c4b", "#73593c"), ("#7a6243", "#644f35"), ("#937a59", "#7b6447"))], M("#5a4630", "bark", 0.95)
    for x in (-wide * 0.36, wide * 0.36):
        part("box", (0.15, reach + 0.1, 0.13), (x, 0, 0.0), dark, root, name="beam")
    n = 11
    for i in range(n):
        part("box", (wide + rnd.uniform(-0.05, 0.05), reach / n - 0.014, 0.06), (0, -reach / 2 + reach * (i + 0.5) / n, 0.09), planks[rnd.randrange(3)], root, rot=(0, 0, rnd.uniform(-0.8, 0.8)), name="plank")
    for side in (-1, 1):
        for y in (-reach / 2 + 0.1, 0, reach / 2 - 0.1):
            part("box", (0.09, 0.09, 0.62), (side * (wide / 2 - 0.05), y, 0.36), dark, root, name="post")
        part("box", (0.07, reach, 0.08), (side * (wide / 2 - 0.05), 0, 0.64), planks[0], root, name="rail")


def stick(root, a, b, r0, r1, mat, segments=8):
    """A pole from a to b, thinning from radius r0 to r1 (0: a point)."""
    d = [b[i] - a[i] for i in range(3)]
    flat = math.hypot(d[0], d[1])
    part("cyl", (r0, math.hypot(flat, d[2]), r1), [(a[i] + b[i]) / 2 for i in range(3)], mat, root,
         rot=(0, math.degrees(math.atan2(flat, d[2])), math.degrees(math.atan2(d[1], d[0]))), segments=segments, name="stick")


def pales():
    return [M(c, "bark", 0.95) for c in ("#7b6145", "#6d543b", "#86694a", "#614a34")], M("#b1905f", "planks", 0.85, alt="#9d7d50")


def palisade(root, seed, height=1.45, missing=0.0):
    """Pointed stakes side by side, tied by a rail on the inside, earth at the foot."""
    rnd, (barks, fresh), n = random.Random(seed), pales(), 8
    for i in range(n):
        x = -PIECE / 2 + PIECE * (i + 0.5) / n
        r = PIECE / n / 2 * rnd.uniform(0.98, 1.1)
        h = height * (rnd.uniform(0.25, 0.7) if rnd.random() < missing else rnd.uniform(0.95, 1.06))
        lean = rnd.uniform(-0.03, 0.03)
        stick(root, (x, 0, 0), (x + lean, 0, h - 0.18), r, r * 0.95, barks[rnd.randrange(4)], 10)
        stick(root, (x + lean, 0, h - 0.18), (x + lean, 0, h + 0.08), r * 0.95, 0.012, fresh, 10)
    if height > 1:
        for y in (-0.1, 0.1):
            stick(root, (-PIECE / 2, y, height * 0.62), (PIECE / 2, y, height * 0.62), 0.045, 0.045, barks[1])
    earth = M("#6f5c3e", "dirt", 0.95, alt="#5c4b33")
    for i in range(6):
        part("ball", (0.15, 1.5, 1.2, 0.5), (-PIECE / 2 + PIECE * (i + 0.5) / 6, rnd.choice((-1, 1)) * 0.1, 0.0), earth, root, name="earth")


def splinters(root, seed, reach=0.6, count=11):
    rnd, (barks, fresh) = random.Random(seed), pales()
    for _ in range(count):
        x, y, a, n = rnd.uniform(-reach, reach), rnd.gauss(0, 0.2), rnd.uniform(0, 6.283), rnd.uniform(0.15, 0.42)
        z = rnd.uniform(0.05, 0.16)
        tip = (x + math.cos(a) * n, y + math.sin(a) * n, z + rnd.uniform(-0.03, 0.12))
        stick(root, (x - math.cos(a) * n, y - math.sin(a) * n, z), tip, 0.07, 0.06, barks[rnd.randrange(4)])
        stick(root, tip, (tip[0] + math.cos(a) * 0.08, tip[1] + math.sin(a) * 0.08, tip[2]), 0.058, 0.02, fresh)


def abatis(root, way=1, done=True):
    """Felled trees, butts towards the defender, the sharpened crowns outward (way * y)."""
    rnd, (barks, fresh) = random.Random(61), pales()
    leaf = [M(c, "leaves", 0.95) for c in ("#5f6a35", "#6e6a3a", "#75603a")]
    half = OBSTACLE / 2
    for t in range(4 if done else 2):
        x = -half + OBSTACLE * (t + 0.5) / (4 if done else 2) + rnd.uniform(-0.06, 0.06)
        butt, crown = (x, -0.62 * way, 0.1), (x + rnd.uniform(-0.1, 0.1), 0.05 * way, 0.26)
        stick(root, butt, crown, 0.105, 0.075, barks[t % 4])
        stick(root, (butt[0], butt[1] - 0.012 * way, butt[2]), butt, 0.092, 0.1, fresh)
        for i in range(12 if done else 5):
            k = 0.35 + 0.65 * i / 11
            a = [butt[j] + (crown[j] - butt[j]) * k for j in range(3)]
            side, up, n = rnd.uniform(-1.05, 1.05), rnd.uniform(0.35, 1.25), rnd.uniform(0.55, 0.95)
            d = (math.sin(side) * n * 0.7, math.cos(side) * n * 0.85 * way, up * n * 0.85)
            mid, tip = [a[j] + d[j] * 0.72 for j in range(3)], [a[j] + d[j] for j in range(3)]
            stick(root, a, mid, 0.048, 0.032, barks[rnd.randrange(4)], 7)
            stick(root, mid, tip, 0.032, 0.004, fresh, 7)
            for _ in range(2):
                q, b = rnd.uniform(0.35, 0.7), rnd.uniform(0, 6.283)
                f = [a[j] + d[j] * q for j in range(3)]
                stick(root, f, (f[0] + math.cos(b) * 0.2, f[1] + abs(math.sin(b)) * 0.2 * way, f[2] + rnd.uniform(0.04, 0.2)), 0.018, 0.003, fresh if rnd.random() < 0.4 else barks[0], 6)
            if rnd.random() < 0.4:
                part("ico", (0.085, 1.2, 1, 0.7), [a[j] + d[j] * 0.4 for j in range(3)], leaf[rnd.randrange(3)], root, name="leaves")


def cheval(root, done=True):
    """Spanish rider: a squared beam with pointed stakes driven through both ways."""
    rnd, (barks, fresh) = random.Random(71), pales()
    beam, iron, half = M("#7a5a38", "planks", 0.85, alt="#64482c"), M("#34302c", "plain", 0.5, metal=0.6), OBSTACLE / 2
    part("box", (OBSTACLE - 0.02, 0.17, 0.17), (0, 0, 0.52), beam, root, name="beam")
    for x in (-half + 0.09, half - 0.09):
        part("box", (0.05, 0.19, 0.19), (x, 0, 0.52), iron, root, name="band")
    n = 10 if done else 4
    for i in range(n):
        x, s = -half + OBSTACLE * (i + 0.5) / n, 1 if i % 2 else -1
        w = rnd.uniform(-0.02, 0.02)
        low, high, tip = (x + w, -0.5 * s, 0.0), (x - w, 0.4 * s, 0.94), (x - w, 0.53 * s, 1.09)
        stick(root, low, high, 0.04, 0.036, barks[rnd.randrange(4)])
        stick(root, high, tip, 0.036, 0.003, fresh)


def gabion(root, x, y, r, h, rnd, turn=0.0):
    """A wicker basket without a bottom, filled with earth."""
    wicker = [M(c, "planks", 0.95, scale=2.2, alt=d) for c, d in (("#8a6a40", "#64492b"), ("#9b7a4c", "#70532f"))]
    earth = M("#6b5639", "dirt", 0.95, alt="#58462e")
    for i in range(6):
        part("cyl", (r * (1.0 + 0.045 * (i % 2)), h / 6 + 0.004), (x, y, h * (i + 0.5) / 6), wicker[i % 2], root, segments=18, name="wicker")
    for i in range(11):
        a = 6.283 * i / 11 + turn
        px, py = x + math.cos(a) * r * 1.03, y + math.sin(a) * r * 1.03
        stick(root, (px, py, 0.0), (px + rnd.uniform(-0.015, 0.015), py, h + rnd.uniform(0.05, 0.13)), 0.019, 0.012, wicker[0], 6)
    part("ball", (r * 0.92, 1, 1, 0.42), (x, y, h - 0.01), earth, root, name="earth")


def fascine(root, y, z, half, r, rnd, count=9):
    """A bundle of brushwood tied with withies, along the work."""
    barks, _ = pales()
    for i in range(count):
        a, d = 6.283 * i / count, r * (0.55 if i % 3 else 0.9)
        stick(root, (-half + rnd.uniform(-0.05, 0.05), y + math.cos(a) * d, z + math.sin(a) * d), (half + rnd.uniform(-0.05, 0.05), y + math.cos(a) * d + rnd.uniform(-0.02, 0.02), z + math.sin(a) * d), 0.034, 0.024, barks[rnd.randrange(4)], 6)


def barricade(root, way=1, done=True):
    """What closes a breach in haste: gabions, brushwood, a beam and stakes outward (way * y)."""
    rnd, (barks, fresh) = random.Random(81), pales()
    half = PIECE / 2
    fascine(root, 0.36 * way, 0.12, half, 0.12, rnd)
    if done:
        gabion(root, -0.33, -0.06 * way, 0.29, 0.74, rnd)
        gabion(root, 0.33, -0.03 * way, 0.28, 0.68, rnd, 0.3)
        fascine(root, -0.04 * way, 0.86, half, 0.11, rnd)
        for i, x in enumerate((-0.6, -0.02, 0.58)):
            low, high = (x, -0.3 * way, 0.08), (x + rnd.uniform(-0.08, 0.08), 0.62 * way, 0.74 + rnd.uniform(-0.08, 0.1))
            tip = tuple(high[j] + (high[j] - low[j]) * 0.16 for j in range(3))
            stick(root, low, high, 0.05, 0.043, barks[i])
            stick(root, high, tip, 0.043, 0.004, fresh)
    else:
        gabion(root, -0.33, -0.05 * way, 0.29, 0.4, rnd)
    rubble(root, 82)


def ladder(root, foot, top, wide=0.42, rungs=8, seed=91):
    """A scaling ladder between two points in the plane across the wall (y, z)."""
    rnd, (barks, fresh) = random.Random(seed), pales()
    for x in (-wide / 2, wide / 2):
        stick(root, (x * 1.12, *foot), (x, *top), 0.05, 0.042, barks[1])
    for i in range(rungs):
        k = (i + 0.6) / rungs
        y, z = (foot[j] + (top[j] - foot[j]) * k for j in (0, 1))
        stick(root, (-wide / 2 - 0.05, y, z), (wide / 2 + 0.05, y, z + rnd.uniform(-0.015, 0.015)), 0.026, 0.026, fresh if i % 3 else barks[2], 6)


def carried(root):
    """The same ladder on the shoulders, along the march."""
    _, (barks, fresh) = random.Random(92), pales()
    for y in (-0.19, 0.19):
        stick(root, (-1.15, y, 1.3), (1.15, y, 1.36), 0.045, 0.04, barks[1])
    for i in range(8):
        x = -1.0 + 2.0 * i / 7
        stick(root, (x, -0.22, 1.33), (x, 0.22, 1.33), 0.024, 0.024, fresh, 6)


def bundles(root):
    """Brushwood thrown into a ditch."""
    rnd = random.Random(93)
    for y, z in ((-0.42, 0.13), (-0.14, 0.14), (0.14, 0.12), (0.42, 0.14), (-0.27, 0.36), (0.02, 0.37), (0.3, 0.35)):
        fascine(root, y, z, PIECE / 2, 0.13, rnd, 8)


def bank(root, line, half, mat, name="bank", seed=101):
    """Earth heaped along the piece: `line` is its section, points (y, z) in order."""
    rnd, n = random.Random(seed), 10
    verts, faces = [], []
    for i in range(n + 1):
        x = -half + 2 * half * i / n
        for y, z in line:
            loose = 0.0 if i in (0, n) else 0.022
            verts.append((x, y + rnd.uniform(-loose, loose), max(0.0, z + rnd.uniform(-loose, loose) * (z > 0))))
    k = len(line)
    for i in range(n):
        for j in range(k - 1):
            faces.append((i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    for q in mesh.polygons:
        q.use_smooth = True
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    o.parent = root
    return o


TURF, SOIL = ("#7d8445", "#5a652e"), ("#64523a", "#473824")


def earthwork(root, way=1, high=1.05, basket=True, worn=False):
    """A breastwork of earth: turf on the slope towards the enemy (way * y), gabions
    holding up the inside and a step behind them to fire from."""
    rnd, half = random.Random(103), PIECE / 2 + 0.07
    turf, soil = M(TURF[0], "grass", 0.95, scale=2.4, alt=TURF[1]), M(SOIL[0], "dirt", 0.95, scale=2.6, alt=SOIL[1])
    k = high / 1.05
    out = [(1.12, 0.0), (0.98, 0.1 * k), (0.62, 0.62 * k), (0.4, 0.95 * k), (0.28, high)]
    bank(root, [(y * way, z) for y, z in out], half, soil if worn or high < 0.6 else turf, "slope")
    bank(root, [(y * way, z) for y, z in ((-0.06, high * 0.97), (-0.12, high * 0.92), (-0.14, 0.0))], half, soil, "crest", 104)
    bank(root, [(y * way, z) for y, z in ((0.28, high), (0.08, high * 1.02), (-0.06, high * 0.97))], half, soil if worn or high < 0.6 else turf, "crown", 106)
    if high > 0.6:
        tufts(root, [(rnd.uniform(-half, half), y * way, z) for y, z in [out[0]] * 9 + ([] if worn else [out[1]] * 5 + [out[2]] * 4 + [out[3]] * 2 + [(0.14, high)] * 3)], rnd)
    step = min(0.34, high * 0.5)
    bank(root, [(y * way, z) for y, z in ((-0.12, step), (-0.62, step), (-0.72, step * 0.8), (-0.95, 0.0))], half, soil, "step", 105)
    if basket:
        for i in range(3):
            if worn and i == 1:
                continue
            gabion(root, -PIECE / 3 + PIECE / 3 * i, -0.22 * way, 0.2, high - 0.02 + rnd.uniform(-0.03, 0.03), rnd, i * 0.4)
        fascine(root, -0.6 * way, step - 0.03, half, 0.06, rnd, 6)
    for _ in range(5 if worn else 0):
        part("ball", (rnd.uniform(0.07, 0.13), 1.3, 1, 0.6), (rnd.uniform(-0.5, 0.5), rnd.uniform(-0.2, 0.9) * way, 0.5 * k), soil, root, name="clod")


def tufts(root, spots, rnd):
    greens = [M(c, "leaves", 0.95) for c in ("#5c6a30", "#737a3e", "#4d5a29")]
    for x, y, z in spots:
        for _ in range(4):
            a, lean = rnd.uniform(0, 6.283), rnd.uniform(0.02, 0.07)
            part("cone", (0.02, 0.0, rnd.uniform(0.08, 0.2)), (x + math.cos(a) * lean, y + math.sin(a) * lean, z + 0.05), greens[rnd.randrange(3)], root, rot=(math.degrees(math.sin(a)) * -0.4, math.degrees(math.cos(a)) * 0.4, 0), segments=5, name="tuft")


def heap(root):
    """What the guns leave of it."""
    rnd, soil = random.Random(107), M(SOIL[0], "dirt", 0.95, scale=2.6, alt=SOIL[1])
    bank(root, [(1.0, 0.0), (0.6, 0.12), (0.1, 0.2), (-0.45, 0.13), (-0.85, 0.0)], PIECE / 2, soil, "heap", 108)
    for _ in range(12):
        part("ball", (rnd.uniform(0.06, 0.15), 1.3, 1, 0.6), (rnd.uniform(-0.6, 0.6), rnd.gauss(0, 0.35), 0.15), soil, root, name="clod")
    splinters(root, 109, 0.5, 6)


def mound(root):
    """The rounded corner of it: the same slope all round."""
    turf, soil = M(TURF[0], "grass", 0.95, scale=2.4, alt=TURF[1]), M(SOIL[0], "dirt", 0.95, scale=2.6, alt=SOIL[1])
    rnd = random.Random(110)
    tufts(root, [(r * math.cos(a), r * math.sin(a), z) for r, z, a in [(rr, zz, rnd.uniform(0, 6.283)) for rr, zz in ((1.13, 0.0),) * 26 + ((1.0, 0.1),) * 9 + ((0.85, 0.35), (0.7, 0.6)) * 4 + ((0.5, 0.95), (0.2, 1.08)) * 3]], rnd)
    line, n = [(1.13, 0.0), (1.0, 0.1), (0.7, 0.6), (0.5, 0.95), (0.38, 1.06)], 40
    for name, ring, mat in (("slope", line, turf), ("top", [(0.38, 1.06), (0.0, 1.1)], turf)):
        verts = [(r * math.cos(6.28318 * i / n), r * math.sin(6.28318 * i / n), z) for i in range(n) for r, z in ring]
        k = len(ring)
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + j + 1, i * k + j + 1) for i in range(n) for j in range(k - 1)])
        mesh.materials.append(mat)
        for q in mesh.polygons:
            q.use_smooth = True
        o = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(o)
        o.parent = root


def embrasure(root, done=True):
    """Two pieces of wall with a gap in the crest for the muzzle, lined with timber."""
    rnd, half, gap, sill = random.Random(11), GATE / 2, 0.52, 0.5
    if not done:
        courses(root, -half, half, THICK, 0.42, rnd)
        return
    timber = M("#6b4a2d", "planks", 0.8)
    courses(root, -half, half, THICK, sill, rnd)
    for side in (-1, 1):
        a, b = sorted((side * gap, side * half))
        r = empty("merlon", root, (0, 0, sill))
        courses(r, a, b, THICK + 0.06, HEIGHT - sill + 0.08, rnd)
        x = a
        for w in ((b - a) / 2, (b - a) / 2):
            cut(root, (w - 0.012, THICK + 0.2, 0.13), (x + w / 2, 0, HEIGHT + 0.14), M("#a69e8c", "plaster", 0.95, 1.6), rnd, 1.0)
            x += w
        part("box", (0.07, THICK + 0.16, HEIGHT - sill + 0.02), (side * (gap - 0.02), 0, (HEIGHT + sill) / 2), timber, root, name="cheek")
    part("box", (gap * 2, THICK + 0.14, 0.07), (0, 0, sill + 0.03), timber, root, name="sill")


def ring(root, r, z, height, n, mats, rnd, thick=0.3, skip=()):
    """One course of stones round a tower."""
    for i in range(n):
        if i in skip:
            continue
        a = 2 * math.pi * (i + 0.5 * (round(z / height) % 2)) / n
        o = part("box", (thick, 2 * math.pi * r / n - 0.02, height - 0.018), (math.cos(a) * r, math.sin(a) * r, z), rnd.choice(mats), root, rot=(0, 0, math.degrees(a)), name="stone")
        b = o.modifiers.new("worn", "BEVEL")
        b.width, b.segments = 0.03, 2


def colours(root, x, y, z, side, size):
    """The flag of one of the later countries; x is the pole, the cloth flies to the right."""
    ships.ensign(empty("colours", root, (x, y, z), rot=(0, 0, 180)), 0, 0, side, size, war=False, land=True)


def spindle(root, rings, mat, segments=28, smooth=True, name="cap"):
    """A round body through (height, radius), for domes, spires and tented roofs."""
    if smooth:
        turn = [(math.cos(2 * math.pi * i / segments), math.sin(2 * math.pi * i / segments)) for i in range(segments)]
        faces = [(j * segments + i, j * segments + (i + 1) % segments, (j + 1) * segments + (i + 1) % segments, (j + 1) * segments + i) for j in range(len(rings) - 1) for i in range(segments)]
        ships.mesh(name, [(c * r, s * r, z) for z, r in rings for c, s in turn], faces, [mat], root, smooth=True)
        return
    for (z0, r0), (z1, r1) in zip(rings, rings[1:]):
        part("cyl", (r0, z1 - z0, max(r1, 0.01)), (0, 0, (z0 + z1) / 2), mat, root, segments=segments, smooth=smooth, name=name)


def curve(z, high, shape, n=14):
    """Rings along a profile of (height 0..1, radius), rounded off between its points."""
    out = []
    for i in range(n + 1):
        q = i / n * (len(shape) - 1)
        k = min(len(shape) - 2, int(q))
        p = [shape[max(0, min(len(shape) - 1, k + e))] for e in (-1, 0, 1, 2)]
        t = q - k
        at = [0.5 * (2 * p[1][a] + (p[2][a] - p[0][a]) * t + (2 * p[0][a] - 5 * p[1][a] + 4 * p[2][a] - p[3][a]) * t * t + (3 * p[1][a] - p[0][a] - 3 * p[2][a] + p[3][a]) * t ** 3) for a in (0, 1)]
        out.append((z + high * at[0], max(0.01, at[1])))
    return out


# The towers of the countries that came later: the stones of the shaft by course, those of the parapet, and the roof.
def shaft(side):
    plaster = lambda *c: [M(k, "plaster", 0.95, 1.6) for k in c]
    return {
        "pr": (lambda k: bricks() if k % 4 else plaster("#c9bfa8", "#bdb299"), bricks()),
        "at": (lambda k: plaster("#d2b06a", "#c9a75f", "#d6b775"), plaster("#ece2c8", "#e3d8bb")),
        "ru": (lambda k: plaster("#e8e2d2", "#dfd8c6", "#ebe6d8"), plaster("#a8402f", "#9b3a2a")),
        "ot": (lambda k: bricks() if k % 3 == 2 else plaster("#cdbf9f", "#c2b28f", "#d6c9ab"), plaster("#cdbf9f", "#c2b28f", "#d6c9ab")),
    }[side]


def helmet(root, side, z):
    """The roof over the fighting floor, z its eaves. Gives the height where the pole starts."""
    gold = M("#d3a43a", "plain", 0.35, metal=0.6)
    if side == "pr":                                        # a steep spire of slates with a brass ball
        spindle(root, [(z - 0.25, 1.82), (z + 0.1, 1.5), (z + 1.75, 0.04)], M("#48525f", "slate", 0.7), 16, False)
        part("ball", (0.1,), (0, 0, z + 1.78), gold, root, name="knob")
        return z + 1.7
    if side == "at":                                        # an onion of green copper
        copper = M("#5f9a86", "plain", 0.6)
        spindle(root, curve(z - 0.25, 1.95, [(0, 1.8), (0.14, 1.3), (0.26, 1.12), (0.45, 1.22), (0.66, 0.72), (0.84, 0.2), (1, 0.06)], 18), copper)
        part("ball", (0.1,), (0, 0, z + 1.74), gold, root, name="knob")
        return z + 1.7
    if side == "ru":                                        # an eight-sided tent with a small gilt dome
        spindle(root, [(z - 0.25, 1.84), (z + 0.05, 1.45), (z + 1.25, 0.24)], M("#3f7a4c", "planks", 0.7, 1.4), 8, False)
        part("cyl", (0.2, 0.24), (0, 0, z + 1.35), M("#e8e2d2", "plaster", 0.9), root, segments=10, name="neck")
        spindle(root, curve(z + 1.45, 0.62, [(0, 0.17), (0.3, 0.3), (0.62, 0.17), (1, 0.02)], 10), gold)
        return z + 1.95
    lead = M("#8d99a3", "plain", 0.5)                       # a dome of lead, gilt at the top
    spindle(root, [(z - 0.25, 1.78), (z - 0.1, 1.7), (z + 0.02, 1.42)], lead)
    spindle(root, [(z + 0.02 + 1.3 * math.sin(t * math.pi / 20), 1.42 * math.cos(t * math.pi / 20)) for t in range(11)], lead)
    for k in range(12):
        t = math.pi * k / 6
        for j in range(5):
            a0, a1 = j * math.pi / 11, (j + 1) * math.pi / 11
            stick(root, *((math.cos(t) * 1.43 * math.cos(a), math.sin(t) * 1.43 * math.cos(a), z + 0.02 + 1.31 * math.sin(a)) for a in (a0, a1)), 0.018, 0.018, M("#717d87", "plain", 0.5))
    part("ball", (0.09,), (0, 0, z + 1.38), gold, root, name="knob")
    return z + 1.3


def strong_tower(root, side, level):
    """The wall tower with a sloping foot; the third step adds a timber hoarding round the top."""
    tower(root, side)
    rnd = random.Random(23)
    mats = shaft(side)[0](1) if side in LATER else ashlar()
    for k in range(3 if level == 2 else 5):
        ring(root, 1.52 - 0.07 * k, 0.3 * (k + 0.5), 0.3, 13, mats, rnd, 0.3)
    if level < 3:
        return
    dark, timber, slit = M("#4a3320", "planks", 0.8), M("#6b4a2d", "planks", 0.8), M("#16130f", "plain", 0.4)
    top = 0.27 * round(3.0 / 0.27)
    for i in range(20):
        t = 2 * math.pi * i / 20
        part("box", (0.07, 0.5, 0.92), (math.cos(t) * 1.6, math.sin(t) * 1.6, top + 0.5), timber if i % 2 else dark, root, rot=(0, 0, math.degrees(t)), name="hoarding")
        if i % 2:
            part("box", (0.09, 0.1, 0.34), (math.cos(t) * 1.61, math.sin(t) * 1.61, top + 0.6), slit, root, rot=(0, 0, math.degrees(t)), name="loophole")
        else:
            stick(root, (math.cos(t) * 1.22, math.sin(t) * 1.22, top - 0.6), (math.cos(t) * 1.58, math.sin(t) * 1.58, top + 0.05), 0.05, 0.05, dark)


def tower(root, side=None, height=3.0):
    """A round wall tower: loopholes, a jettied parapet, a roof and the flag."""
    later = side in LATER
    rnd, mats, red, light, slit = random.Random(21), ashlar(), bricks(), M("#d6c7a2", "plaster", 0.95, 1.6), M("#16130f", "plain", 0.4)
    dark, timber = M("#3b2717", "planks", 0.8), M("#6b4a2d", "planks", 0.8)
    rows = round(height / 0.27)
    for k in range(rows):
        ring(root, 1.24 - 0.13 * k / 11, 0.27 * (k + 0.5), 0.27, 17, shaft(side)[0](k) if later else mats, rnd)
    part("cyl", (1.18, 0.27 * rows - 0.04, 1.06), (0, 0, 0.27 * rows / 2 - 0.02), M("#6e6048", "plaster", 0.95), root, segments=24, name="core")
    if side is None:
        return
    for a in range(0, 360, 45):
        t = math.radians(a)
        part("box", (0.1, 0.13, 0.62), (math.cos(t) * 1.33, math.sin(t) * 1.33, 1.75), slit, root, rot=(0, 0, a), name="loophole")
    top = 0.27 * rows
    if later:
        red = shaft(side)[1]
    for i in range(16):
        t = 2 * math.pi * i / 16
        part("box", (0.5, 0.13, 0.2), (math.cos(t) * 1.3, math.sin(t) * 1.3, top + 0.02), light, root, rot=(0, 0, math.degrees(t)), name="corbel")
    part("cyl", (1.52, 0.12), (0, 0, top + 0.16), light, root, segments=24, name="floor")
    for k in range(6):
        # Gaps in the brick parapet to fire through.
        ring(root, 1.4, top + 0.29 + 0.135 * k, 0.135, 30, red, rnd, 0.24, skip=[q + e for q in range(0, 30, 6) for e in (0, 1)] if k > 3 else ())
    for i in range(6):
        t = 2 * math.pi * (i + 0.5) / 6
        part("box", (0.12, 0.12, 1.6), (math.cos(t) * 1.2, math.sin(t) * 1.2, top + 1.0), dark, root, rot=(0, 0, math.degrees(t)), name="post")
    part("cyl", (1.14, 1.0), (0, 0, top + 0.75), slit, root, segments=20, name="shade")
    if later:
        z = helmet(root, side, top + 1.95)
        high = top + 4.45
        part("cyl", (0.035, high - z, 0.03), (0, 0, (z + high) / 2), M("#d8d2c4", "plain", 0.5), root, name="pole")
        colours(root, 0, 0, high - 0.36, side, 0.58)
        return
    part("cyl", (1.78, 1.35, 0.05), (0, 0, top + 2.4), M("#5f6c79", "slate", 0.7), root, segments=20, smooth=False, name="roof")
    z = top + 3.05
    part("cyl", (0.035, 1.5, 0.03), (0, 0, z + 0.7), M("#d8d2c4", "plain", 0.5), root, name="pole")
    fw, fh, fz = 0.95, 0.62, z + 1.1
    if side == "fr":
        for i, c in enumerate(("#24315c", "#efeee8", "#b02a2e")):
            part("box", (fw / 3, 0.04, fh), (fw / 6 + i * fw / 3, 0, fz), M(c, "cloth", 0.9), root, name="stripe")
    else:
        part("box", (fw, 0.03, fh), (fw / 2, 0, fz), M("#22336b", "cloth", 0.9), root, name="flag")
        for a in (33, -33):
            part("box", (1.08, 0.04, 0.09), (fw / 2, 0, fz), M("#f2efe6", "cloth"), root, rot=(0, a, 0), name="saltire")
        for size, c, d in (((fw, 0.05, 0.17), "#f2efe6", 0), ((0.17, 0.05, fh), "#f2efe6", 0), ((fw, 0.06, 0.09), "#c0282d", 0), ((0.09, 0.06, fh), "#c0282d", 0)):
            part("box", size, (fw / 2, 0, fz), M(c, "cloth"), root, name="cross")


def tower_ruin(root):
    tower(root, None, 1.1)
    rnd = random.Random(31)
    for _ in range(46):
        s, a, d = rnd.uniform(0.12, 0.32), rnd.uniform(0, 6.283), rnd.uniform(0.2, 1.75)
        cut(root, (s * 1.5, s, s * 0.8), (math.cos(a) * d, math.sin(a) * d, (1.15 if d < 1.05 else max(0.05, 1.9 - d) * 0.35) + rnd.uniform(0, 0.12)), rnd.choice(stone()), rnd, 40)


def banner(root, x, y, z, side, fw=0.95, fh=0.62):
    """The colours on a pole: z is the foot, the cloth flies to the right."""
    part("cyl", (0.035, 3.6, 0.03), (x, y, z + 1.8), M("#d8d2c4", "plain", 0.5), root, name="pole")
    fz = z + 3.2
    if side in LATER:
        colours(root, x, y, fz, side, 0.58)
        return
    if side == "fr":
        for i, c in enumerate(("#24315c", "#efeee8", "#b02a2e")):
            part("box", (fw / 3, 0.04, fh), (x + fw / 6 + i * fw / 3, y, fz), M(c, "cloth", 0.9), root, name="stripe")
        return
    part("box", (fw, 0.03, fh), (x + fw / 2, y, fz), M("#22336b", "cloth", 0.9), root, name="flag")
    for a in (33, -33):
        part("box", (1.08, 0.04, 0.09), (x + fw / 2, y, fz), M("#f2efe6", "cloth"), root, rot=(0, a, 0), name="saltire")
    for size, c in (((fw, 0.05, 0.17), "#f2efe6"), ((0.17, 0.05, fh), "#f2efe6"), ((fw, 0.06, 0.09), "#c0282d"), ((0.09, 0.06, fh), "#c0282d")):
        part("box", size, (x + fw / 2, y, fz), M(c, "cloth"), root, name="cross")


def cask(root, x, y, z=0.0, size=0.2):
    part("cyl", (size, size * 2.3), (x, y, z + size * 1.15), M("#7d5a36", "planks", 0.8, alt="#694a2b"), root, segments=14, name="cask")
    for k in (0.35, 1.95):
        part("cyl", (size * 1.04, size * 0.18), (x, y, z + size * k), M("#4a4038", "plain", 0.6, metal=0.4), root, segments=14, name="hoop")


def magazine(root, done=1.0):
    """A small vaulted powder house: thick walls with buttresses, a stone roof, banked with earth."""
    rnd, half, deep, high = random.Random(81), 1.3, 0.95, 1.15 * done
    for y in (-deep, deep):
        r = empty("side", root, (0, y, 0))
        courses(r, -half, half, 0.34, high, rnd)
    for x in (-half + 0.17, half - 0.17):
        r = empty("end", root, (x, 0, 0), rot=(0, 0, 90))
        courses(r, -deep, deep, 0.34, high, rnd)
    earth = M("#6f6440", "dirt", 0.95, alt="#5a5433")
    for x in (-1, 1):
        for k in range(7):
            part("ball", (rnd.uniform(0.24, 0.34), 1.1, 1.2, 0.75), (x * (half + rnd.uniform(0.02, 0.16)), -0.8 + k * 0.28, 0), earth, root, name="bank")
    if done < 1:
        cask(root, 0.2, -1.45)
        return
    dark = M("#3b2717", "planks", 0.8)
    for x in (-0.95, 0.95):
        cut(root, (0.3, 0.34, 0.85), (x, -deep - 0.28, 0.42), ashlar()[1], rnd, 1)
        cut(root, (0.32, 0.4, 0.16), (x, -deep - 0.26, 0.9), ashlar()[3], rnd, 1)
    # Gables and a heavy roof of stone slabs.
    for x in (-half + 0.16, half - 0.16):
        for k in range(4):
            cut(root, (0.32, 2 * (deep + 0.12) * (1 - k / 4) - 0.1, 0.2), (x, 0, high + 0.1 + k * 0.2), ashlar()[(k + 1) % 5], rnd, 0.6)
    slope, slabs = math.degrees(math.atan2(0.85, deep + 0.3)), [M(c, "slate", 0.85) for c in ("#64717e", "#596673", "#6e7c89")]
    run = math.hypot(0.85, deep + 0.3)
    for side in (-1, 1):
        for row in range(4):
            t = (row + 0.5) / 4
            for i in range(6):
                w = (2 * half + 0.24) / 6
                o = part("box", (w - 0.015, run / 4 + 0.06, 0.08), (-half - 0.12 + w * (i + 0.5), side * (deep + 0.3) * (1 - t), high + 0.03 + 0.85 * t + 0.02 * (row % 2)), slabs[rnd.randrange(3)], root, rot=(-side * slope, 0, 0), name="slab")
                o.modifiers.new("worn", "BEVEL").width = 0.02
    part("box", (2 * half + 0.3, 0.24, 0.12), (0, 0, high + 0.93), ashlar()[3], root, name="ridge")
    part("box", (0.72, 0.1, 0.98), (0, -deep - 0.18, 0.49), dark, root, name="door")
    for z in (0.25, 0.72):
        part("box", (0.7, 0.03, 0.07), (0, -deep - 0.245, z), M("#2f2d2b", "plain", 0.5, metal=0.6), root, name="strap")
    cut(root, (0.98, 0.16, 0.16), (0, -deep - 0.19, 1.06), ashlar()[3], rnd, 0.5)
    for x, y in ((-0.62, -1.75), (-0.2, -1.62), (1.5, -1.45)):
        cask(root, x, y)
    cask(root, 1.12, -1.68, 0, 0.17)


def scorched(root):
    """What is left of the magazine: a black hole ringed with thrown stones."""
    rnd = random.Random(82)
    part("ball", (1.0, 1.7, 1.45, 0.1), (0, 0, 0), M("#2a241d", "dirt", 1.0, alt="#1c1814"), root, name="burnt")
    for _ in range(52):
        s, a, d = rnd.uniform(0.1, 0.3), rnd.uniform(0, 6.283), rnd.uniform(0.7, 1.65)
        cut(root, (s * 1.5, s, s * 0.8), (math.cos(a) * d, math.sin(a) * d * 0.9, rnd.uniform(0.04, 0.2)), rnd.choice(stone()), rnd, 40)
    for _ in range(7):
        a, d = rnd.uniform(0, 6.283), rnd.uniform(0.3, 1.3)
        stick(root, (math.cos(a) * d, math.sin(a) * d, 0.08), (math.cos(a) * d + rnd.uniform(-0.5, 0.5), math.sin(a) * d + 0.3, rnd.uniform(0.1, 0.5)), 0.06, 0.05, M("#241a12", "bark", 1.0))


TENT = {"fr": "#3a4d7d", "br": "#8f3131", "pr": "#4a5f74", "at": "#d0a23c", "ru": "#3f6b47", "ot": "#a8382e"}
DRUM = {"fr": "#2f4274", "br": "#8f3131", "pr": "#25304a", "at": "#c08a32", "ru": "#2b4a33", "ot": "#2c5f86"}


def pavilion(root, y0, canvas):
    """The round tent of an Ottoman commander: a wall of hangings, a tall top, gilt at the peak."""
    n, r, eave, peak = 24, 1.12, 1.15, 2.45
    gold = M("#d3a43a", "plain", 0.4, metal=0.5)
    for i in range(n):
        a = 2 * math.pi * (i + 0.5) / n
        w = 2 * math.pi * r / n + 0.02
        front = abs(i - 17.5) < 2
        if not front:
            part("box", (w, 0.03, eave), (math.cos(a) * r, y0 + math.sin(a) * r, eave / 2), canvas[i % 2], root, rot=(0, 0, math.degrees(a) + 90), name="hanging")
        part("box", (w, 0.03, 0.17), (math.cos(a) * (r + 0.13), y0 + math.sin(a) * (r + 0.13), eave - 0.02), gold if i % 2 else canvas[1], root, rot=(0, 0, math.degrees(a) + 90), name="valance")
        # One strip of the top, from the eaves to the peak.
        b0, b1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        out, mid = r + 0.15, (0.5, eave + 0.62)
        verts = [(math.cos(b) * q, y0 + math.sin(b) * q, z) for q, z in ((out, eave + 0.05), mid, (0.03, peak)) for b in (b0, b1)]
        ships.mesh("top", verts, [(0, 1, 3, 2), (2, 3, 5, 4)], [canvas[1] if i % 4 < 2 else canvas[0]], root)
    part("cyl", (0.95, eave - 0.1), (0, y0, eave / 2), M("#1d1914", "plain", 0.9), root, segments=20, name="dark")
    part("ball", (0.09,), (0, y0, peak + 0.05), gold, root, name="knob")
    for k in range(8):
        a = 2 * math.pi * (k + 0.5) / 8
        stick(root, (math.cos(a) * (r + 0.13), y0 + math.sin(a) * (r + 0.13), eave), (math.cos(a) * (r + 0.62), y0 + math.sin(a) * (r + 0.62), 0.02), 0.012, 0.012, M("#b7a67e", "cloth", 0.95), 5)


def command(root, side=None):
    """The commander's marquee: a ridge tent, a map table, drums and the colours."""
    rnd = random.Random(91)
    canvas = [M("#e4dcc6", "cloth", 0.95), M(TENT.get(side, "#cfc6ae"), "cloth", 0.95)]
    wood, rope = M("#6b4a2d", "planks", 0.8), M("#b7a67e", "cloth", 0.95)
    half, deep, eave, ridge, y0 = 1.35, 0.85, 1.05, 1.95, 0.35
    for x in (-half, half) if side != "ot" else ():
        part("cyl", (0.045, ridge + 0.12), (x, y0, ridge / 2 + 0.06), wood, root, name="mast")
    if side is None:
        for x in (-half, half):
            for y in (-deep, deep):
                part("cyl", (0.035, eave), (x, y0 + y, eave / 2), wood, root, name="pole")
        part("box", (2 * half, 0.07, 0.07), (0, y0, ridge), wood, root, name="ridge")
        part("box", (1.2, 0.5, 0.22), (0.1, -1.1, 0.11), canvas[0], root, name="roll")
        return
    if side == "ot":
        pavilion(root, y0, canvas)
    n, w = 9 if side != "ot" else 0, 2 * half / 9
    slope, run = math.degrees(math.atan2(ridge - eave, deep + 0.14)), math.hypot(ridge - eave, deep + 0.14)
    for i in range(n):
        x, m = -half + w * (i + 0.5), canvas[i % 2]
        for s in (-1, 1):
            part("box", (w + 0.004, run, 0.03), (x, y0 + s * (deep + 0.14) / 2, (eave + ridge) / 2), m, root, rot=(-s * slope, 0, 0), name="roof")
            part("box", (w + 0.004, 0.025, 0.17), (x, y0 + s * (deep + 0.14), eave - 0.06 + 0.02 * (i % 2)), m, root, name="valance")
            if s > 0 or abs(i - 4) > 1:
                part("box", (w + 0.004, 0.03, eave), (x, y0 + s * deep, eave / 2), canvas[0], root, name="side")
    for x in (-half, half) if n else ():
        for k in range(8):
            z = eave + (ridge - eave) * (k + 0.5) / 8
            part("box", (0.03, 2 * deep * (1 - (k + 0.5) / 8), (ridge - eave) / 8 + 0.01), (x, y0, z), canvas[0], root, name="gable")
        part("box", (0.03, 2 * deep, eave), (x, y0, eave / 2), canvas[0], root, name="end")
        for s in (-1, 1):
            stick(root, (x, y0 + s * deep, eave), (x * 1.32, y0 + s * (deep + 0.55), 0.02), 0.012, 0.012, rope, 5)
    if n:
        part("box", (0.9, 0.04, eave - 0.05), (0, y0 - deep + 0.35, eave / 2), M("#1d1914", "plain", 0.9), root, name="dark")
    # The table with the map, a stool, two drums and a strongbox.
    part("box", (0.95, 0.55, 0.05), (0.2, -1.05, 0.62), wood, root, name="table")
    for x in (-0.2, 0.6):
        for y in (-1.25, -0.85):
            part("cyl", (0.03, 0.6), (x, y, 0.3), wood, root, name="leg")
    part("box", (0.62, 0.4, 0.012), (0.18, -1.05, 0.655), M("#e9dfbd", "cloth", 0.9), root, rot=(0, 0, 6), name="map")
    part("box", (0.2, 0.05, 0.014), (0.2, -1.02, 0.664), M("#6d8a8f", "plain", 0.9), root, rot=(0, 0, 40), name="river")
    for x, y in ((-0.95, -1.0), (-0.62, -1.28)):
        part("cyl", (0.2, 0.34), (x, y, 0.17), M(DRUM[side], "plain", 0.6), root, segments=18, name="drum")
        for z in (0.03, 0.32):
            part("cyl", (0.215, 0.05), (x, y, z), M("#c9a44a", "plain", 0.5, metal=0.3), root, segments=18, name="hoop")
        part("cyl", (0.19, 0.02), (x, y, 0.35), M("#ebe4d0", "plain", 0.8), root, segments=18, name="skin")
    cask(root, 1.2, -0.95, 0, 0.17)
    banner(root, -1.62, -0.55, 0, side)


def struck(root):
    """The tent down: canvas over broken poles."""
    rnd, canvas, wood = random.Random(92), M("#cfc6ae", "cloth", 0.95), M("#5a3d24", "planks", 0.8)
    for _ in range(9):
        part("ball", (rnd.uniform(0.3, 0.6), 1.3, 1, 0.28), (rnd.uniform(-1, 1), rnd.uniform(-0.3, 0.8), 0.04), canvas, root, rot=(0, 0, rnd.uniform(0, 180)), name="cloth")
    for _ in range(9):
        x, y, a = rnd.uniform(-1.2, 1.2), rnd.uniform(-1.1, 0.8), rnd.uniform(0, 6.283)
        stick(root, (x, y, 0.1), (x + math.cos(a) * 0.8, y + math.sin(a) * 0.8, rnd.uniform(0.15, 0.5)), 0.04, 0.035, wood)


def lookout(root, part_of="all", done=1.0):
    """A look-out of round timber for two riflemen: splayed legs, cross braces, a boarded parapet and a shingle roof.
    `front`: only what stands before the men on the platform, laid over them by the view."""
    rnd, wood, dark, board = random.Random(141), M("#7a5c3c", "planks", 0.9, alt="#66492d"), M("#4a3423", "planks", 0.85), M("#8b6b46", "planks", 0.9, 1.3, alt="#73552f")
    floor, foot, top, roof = 2.6, 0.95, 0.72, 5.0
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    front = part_of == "front"
    if not front:
        for sx, sy in corners:
            stick(root, (sx * foot, sy * foot, -0.05), (sx * top, sy * top, floor * done), 0.095, 0.08, dark)
        if done < 1:
            stick(root, (-foot, -foot, 0.5), (foot * .9, -foot * .9, 1.2), 0.05, 0.045, wood)
            for k in range(5):
                part("box", (1.6, 0.16, 0.06), (1.5, -0.5 + k * 0.05, 0.05 + k * 0.06), board, root, rot=(0, 0, rnd.uniform(-6, 6)), name="stack")
            return
        for i in range(4):
            a, b = corners[i], corners[(i + 1) % 4]
            for lo, hi in ((0.35, 2.2),):
                q, w = foot + (top - foot) * lo / floor, foot + (top - foot) * hi / floor
                stick(root, (a[0] * q, a[1] * q, lo), (b[0] * w, b[1] * w, hi), 0.045, 0.04, wood)
                stick(root, (b[0] * q, b[1] * q, lo), (a[0] * w, a[1] * w, hi), 0.045, 0.04, wood)
        for k in range(9):
            part("box", (1.86, 0.19, 0.07), (0, -0.82 + k * 0.205, floor + rnd.uniform(-.006, .006)), board, root, rot=(0, 0, rnd.uniform(-1, 1)), name="floor")
        for sy in (-0.7, 0.7):
            stick(root, (-1.0, sy, floor - 0.09), (1.0, sy, floor - 0.09), 0.06, 0.06, dark)
        # The way up, on the side away from the enemy.
        for sy in (-0.2, 0.2):
            stick(root, (1.55, sy, 0), (0.86, sy, floor + 0.75), 0.04, 0.035, wood)
        for k in range(9):
            t = (k + 0.7) / 10.5
            stick(root, (1.55 - 0.69 * t, -0.22, (floor + 0.75) * t), (1.55 - 0.69 * t, 0.22, (floor + 0.75) * t), 0.025, 0.025, dark)
    # Four posts and a boarded parapet, open above it to fire from.
    sides = [(0, -1), (-1, 0)] if front else [(0, -1), (-1, 0), (0, 1), (1, 0)]
    posts = [(-1, -1), (1, -1), (-1, 1)] if front else corners
    for sx, sy in posts:
        stick(root, (sx * 0.86, sy * 0.86, floor), (sx * 0.86, sy * 0.86, roof + 0.05), 0.055, 0.05, dark)
    for nx, ny in sides:
        turn = 0 if ny else 90
        for k in range(3):
            if nx == 1 and k < 3:
                continue      # the ladder comes up here
            part("box", (1.8, 0.05, 0.23), (nx * 0.9, ny * 0.9, floor + 0.2 + k * 0.25), board, root, rot=(rnd.uniform(-1.5, 1.5), 0, turn + rnd.uniform(-.8, .8)), name="parapet")
    for k in range(9):
        # Shingles in courses up a hipped roof.
        h = 1.22 - k * 0.128
        part("box", (h * 2, h * 2, 0.1), (0, 0, roof + k * 0.095), M("#6d5f4e" if k % 2 else "#61543f", "planks", 0.95, 2.2, alt="#54483a"), root, name="shingles")
    part("ball", (0.08,), (0, 0, roof + 0.93), dark, root, segments=10, name="knob")


def lookout_ruin(root):
    rnd, wood, dark = random.Random(142), M("#6b4f33", "planks", 0.95, alt="#3b2d22"), M("#33261c", "planks", 0.95)
    for sx, sy, h in ((-1, -1, 1.1), (1, -1, 0.5), (1, 1, 1.5), (-1, 1, 0.7)):
        stick(root, (sx * 0.95, sy * 0.95, 0), (sx * 0.86, sy * 0.86, h), 0.095, 0.07, dark)
    for _ in range(16):
        x, y, a = rnd.uniform(-1.1, 1.1), rnd.uniform(-1, 1), rnd.uniform(0, 6.283)
        stick(root, (x, y, 0.08), (x + math.cos(a) * 1.0, y + math.sin(a) * 1.0, rnd.uniform(0.05, 0.5)), 0.05, 0.04, rnd.choice((wood, dark)))


def guerite(root, done=1.0):
    """The stone sentry box (guerite, echauguette) on the corner of a wall: one man, loopholes all round."""
    rnd, mats, light, slit = random.Random(151), ashlar(), M("#d6c7a2", "plaster", 0.95, 1.6), M("#16130f", "plain", 0.4)
    rows = max(2, round(5 * min(1, done * 1.4)))
    for k in range(rows):
        ring(root, 0.6 - 0.012 * k, 0.24 * (k + 0.5), 0.24, 11, mats, rnd, 0.24)
    part("cyl", (0.52, 0.24 * rows - 0.04), (0, 0, 0.12 * rows - 0.02), M("#6e6048", "plaster", 0.95), root, segments=20, name="core")
    if done < 1:
        return
    for r, z in ((0.66, 1.24), (0.76, 1.38), (0.86, 1.52)):
        part("cyl", (r, 0.15), (0, 0, z), light, root, segments=24, name="corbel")
    for k in range(6):
        ring(root, 0.74, 1.71 + 0.24 * k, 0.24, 13, mats, rnd, 0.22)
    part("cyl", (0.66, 1.4), (0, 0, 2.3), M("#6e6048", "plaster", 0.95), root, segments=20, name="shade")
    for a in range(0, 360, 60):
        t = math.radians(a - 90 + 20)
        part("box", (0.1, 0.13, 0.62), (math.cos(t) * 0.835, math.sin(t) * 0.835, 2.45), slit, root, rot=(0, 0, a - 70), name="slit")
    part("cyl", (0.84, 0.12), (0, 0, 3.12), light, root, segments=24, name="cornice")
    part("cyl", (0.92, 0.95, 0.04), (0, 0, 3.64), M("#5f6c79", "slate", 0.7), root, segments=18, smooth=False, name="roof")
    part("ball", (0.1,), (0, 0, 4.16), light, root, segments=12, name="ball")


def guerite_ruin(root):
    guerite(root, 0.5)
    rnd = random.Random(152)
    for _ in range(20):
        s, a, d = rnd.uniform(0.1, 0.24), rnd.uniform(0, 6.283), rnd.uniform(0.1, 1.0)
        cut(root, (s * 1.5, s, s * 0.8), (math.cos(a) * d, math.sin(a) * d, (0.75 if d < 0.5 else 0.06) + rnd.uniform(0, 0.1)), rnd.choice(stone()), rnd, 40)


SINGLE = {"sniper": 20, "tower": 0, "tower_fr": 0, "tower_br": 0, "yard": 27, "mound": 0, **{f"tower_{p}": 0 for p in LATER}, **{f"post_{p}": 27 for p in LATER}}      # one heading is enough, turned so many degrees
SHEETS = {
    # name: (cell width, cell height, pivot, rows of (frame name, builder))
    "wall": (84, 100, (42, 74), [("a", lambda r: wall(r, 1)), ("b", lambda r: wall(r, 2)), ("worn", lambda r: wall(r, 3, missing=0.5)),
             ("mid", lambda r: wall(r, 4, HEIGHT * 0.62, False)), ("low", lambda r: wall(r, 5, HEIGHT * 0.28, False)), ("rubble", lambda r: rubble(r, 6)),
             ("pier", lambda r: pier(r))]),
    "gate": (144, 172, (72, 126), [("closed", lambda r: gate(r)), ("open", lambda r: gate(r, True)), ("posts", lambda r: gate(r, leaves=False))]),
    "walk": (84, 100, (42, 64), [("walk", lambda r: deck(r, PIECE, WALK_DEPTH, WALK_HIGH, 1)), ("walklow", lambda r: deck(r, PIECE, WALK_DEPTH, WALK_HIGH, 2, 0.5))]),
    "battery": (160, 136, (80, 82), [("battery", lambda r: embrasure(r)), ("batterylow", lambda r: embrasure(r, False)),
                ("platform", lambda r: deck(r, GATE, GUN_DEPTH, GUN_HIGH, 3)), ("platformlow", lambda r: deck(r, GATE, GUN_DEPTH, GUN_HIGH, 4, 0.5))]),
    "palisade": (84, 110, (42, 82), [("pal_a", lambda r: palisade(r, 51)), ("pal_b", lambda r: palisade(r, 52)), ("pal_worn", lambda r: palisade(r, 53, missing=0.4)),
                 ("pal_low", lambda r: palisade(r, 54, 0.7)), ("pal_rubble", lambda r: splinters(r, 55))]),
    # Heaped outward: one row for each side, as the headings span half a turn.
    "obstacle": (136, 116, (68, 72), [("abatis", lambda r: abatis(r)), ("abatisback", lambda r: abatis(r, -1)), ("abatislow", lambda r: abatis(r, 1, False)),
                 ("cheval", cheval), ("chevallow", lambda r: cheval(r, False)), ("wreck", lambda r: splinters(r, 56, 0.85, 14))]),
    # As long as a piece of wall, for the breach in it (fort-hold-v1).
    "breach": (92, 100, (46, 64), [("barricade", lambda r: barricade(r)), ("barricadeback", lambda r: barricade(r, -1)), ("barricadelow", lambda r: barricade(r, 1, False))]),
    # The British storm (fort-storm-v1). The long ladder stands in the ditch of a fortress.
    "storm": (108, 130, (54, 92), [("ladder", lambda r: ladder(r, (0.78, 0.0), (0.24, 1.75), rungs=6)), ("ladderback", lambda r: ladder(r, (-0.78, 0.0), (-0.24, 1.75), rungs=6)),
              ("fascine", bundles), ("fascinelow", lambda r: fascine(r, 0, 0.13, 0.5, 0.13, random.Random(94))), ("carried", carried)]),
    "longladder": (150, 240, (75, 158), [("longladder", lambda r: ladder(r, (1.45, -1.25), (0.5, 3.35), 0.46, 15)), ("longladderback", lambda r: ladder(r, (-1.45, -1.25), (-0.5, 3.35), 0.46, 15))]),
    # Field fortification of earth (fort-earth-v1), its slope to one side; and its rounded corner.
    "earth": (108, 100, (54, 68), [("earth", lambda r: earthwork(r)), ("earthback", lambda r: earthwork(r, -1)), ("earthworn", lambda r: earthwork(r, 1, 0.9, True, True)), ("earthwornback", lambda r: earthwork(r, -1, 0.9, True, True)),
              ("earthlow", lambda r: earthwork(r, 1, 0.45, False)), ("earthlowback", lambda r: earthwork(r, -1, 0.45, False)), ("earthruin", heap)]),
    "mound": (108, 100, (54, 68), [("mound", mound)]),
    "bridge": (120, 120, (60, 74), [("bridge", bridge)]),
    # Round: one heading serves every wall.
    "tower": (168, 336, (84, 272), [("tower_fr", lambda r: tower(r, "fr")), ("tower_br", lambda r: tower(r, "br")), ("towerlow", lambda r: tower(r, None, 0.8)),
              ("towermid", lambda r: tower(r, None, 2.2)), ("towerruin", tower_ruin)]),
    "tower_fr": (168, 336, (84, 272), [("tower_fr2", lambda r: strong_tower(r, "fr", 2)), ("tower_fr3", lambda r: strong_tower(r, "fr", 3))]),
    "tower_br": (168, 336, (84, 272), [("tower_br2", lambda r: strong_tower(r, "br", 2)), ("tower_br3", lambda r: strong_tower(r, "br", 3))]),
    "heavy": (84, 114, (42, 88), [("heavy", lambda r: heavy_wall(r, 1)), ("heavyworn", lambda r: heavy_wall(r, 3, 0.45)), ("heavypier", lambda r: pier(r, 1.65, 0.9))]),
    # For the sharpshooters (sniper-nest-v1): a timber look-out in the field, a stone sentry box on the corner of a wall.
    "sniper": (150, 290, (75, 234), [("lookout", lookout), ("lookoutfront", lambda r: lookout(r, "front")), ("lookoutlow", lambda r: lookout(r, "all", 0.5)), ("lookoutruin", lookout_ruin),
               ("guerite", guerite), ("gueritelow", lambda r: guerite(r, 0.5)), ("gueriteruin", guerite_ruin)]),
    "yard": (240, 270, (120, 200), [("magazine", magazine), ("magazinelow", lambda r: magazine(r, 0.45)), ("magazineruin", scorched),
             ("post_fr", lambda r: command(r, "fr")), ("post_br", lambda r: command(r, "br")), ("postlow", command), ("postruin", struck)]),
}
for p in LATER:         # a country of its own: the tower in its three steps, and the commander's tent
    SHEETS[f"tower_{p}"] = (168, 336, (84, 272), [(f"tower_{p}", lambda r, p=p: tower(r, p)), (f"tower_{p}2", lambda r, p=p: strong_tower(r, p, 2)), (f"tower_{p}3", lambda r, p=p: strong_tower(r, p, 3))])
    SHEETS[f"post_{p}"] = (240, 270, (120, 200), [(f"post_{p}", lambda r, p=p: command(r, p))])


# Fetched when first drawn, not with the first wall. Stone walls, their gates and what lies behind them are drawn
# by fort-ring-art-v1.js now, so their sheets are hardly ever asked for.
LATE = {"earth", "mound", "breach", "storm", "longladder", "wall", "heavy", "gate", "walk", "battery", "sniper", *(f"{k}_{p}" for k in ("tower", "post") for p in LATER), "tower_fr", "tower_br"}


def render_sheet(name: str, out: Path, samples: int) -> dict:
    cw, ch, pivot, rows = SHEETS[name]
    headings = 1 if name in SINGLE else HEADINGS
    cols = len(rows) if name in SINGLE else 32 if cw < 100 else 16
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(samples)
    ppm, frames, line = SPRITE_PX_PER_M, {}, 0
    for frame, build in rows:
        frames[frame] = []
        # Build the model once; every heading is an instance of it.
        before, scene = set(bpy.data.objects), bpy.context.scene.collection
        build(empty(frame))
        model = bpy.data.collections.new(frame)
        for o in set(bpy.data.objects) - before:
            model.objects.link(o)
            scene.objects.unlink(o)
        for h in range(headings):
            c, r = (len(frames) - 1, 0) if headings == 1 else (h % cols, line + h // cols)
            # A cell down the sheet is a step towards the camera on the ground.
            copy = empty(f"{frame}{h}", None, (c * cw / ppm, -r * ch / ppm * 2, 0), rot=(0, 0, SINGLE.get(name, 0) - 180 * h / HEADINGS))
            copy.instance_type, copy.instance_collection = "COLLECTION", model
            frames[frame].append([c * cw, r * ch])
        line += math.ceil(headings / cols) if headings > 1 else 0
    w, h = cols * cw, max(1, line) * ch
    camera(w, h, ppm, pivot)
    png = out / f"{name}.png"
    bpy.context.scene.render.filepath = str(png)
    bpy.ops.render.render(write_still=True)
    im = Image.open(png).convert("RGBA")
    # Clear denoise speckle outside the stones.
    im.putalpha(im.getchannel("A").point(lambda v: 0 if v < 12 else v))
    im.save(out / f"{name}.webp", quality=82, method=6)
    png.unlink()
    return {"image": f"{name}.webp", "w": cw, "h": ch, "pivot": {"x": pivot[0], "y": pivot[1]}, "frames": frames, **({"late": True} if name in LATE else {})}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="graphics-lab/assets/iso/fieldworks")
    ap.add_argument("--only", nargs="*", choices=list(SHEETS))
    ap.add_argument("--samples", type=int, default=96)
    a = ap.parse_args()
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "fieldworks.json"
    sheets = json.loads(path.read_text())["sheets"] if a.only and path.exists() else {}
    sheets.update({n: render_sheet(n, out, a.samples) for n in a.only or SHEETS})
    path.write_text(json.dumps({"headings": HEADINGS, "pxPerM": round(SPRITE_PX_PER_M, 4),
        "source": "scripts/render-iso-fieldworks.py (Blender, original procedural models)", "sheets": sheets}) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
