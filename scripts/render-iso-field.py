#!/usr/bin/env python3
"""Corn for the fields taken into use (src/systems/rendering/field-art-v1.js):
tufts in every stage from stubble to ripe, and stooks of sheaves. The land they
stand on is the battlefield's own painted field.

    python3 scripts/render-iso-field.py [--samples 96] [--out DIR]

Needs Blender as a Python module (pip install bpy) and Pillow. Camera, sun and
materials are those of the other isometric props.
"""
from __future__ import annotations

import argparse
import json
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Vector
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from iso_blender_common import SPRITE_PX_PER_M, camera, empty, material, part, setup_render  # noqa: E402



def M(color, pattern="straw", rough=0.9, scale=1.0, alt=None):
    return material(color, rough, 0.0, pattern, scale, alt)


def mesh(name, verts, faces, mats, index, root):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for m in mats:
        me.materials.append(m)
    for p, i in zip(me.polygons, index):
        p.material_index = i
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = root
    return o


def blades(root, rnd, roots, mats, width, lean):
    """Stems as thin bent ribbons turned to the camera."""
    verts, faces, index = [], [], []
    for (x, y), h in roots:
        w, tx, ty, k = width * rnd.uniform(0.7, 1.3), rnd.gauss(0.05, lean * 0.4) * h, rnd.gauss(0, lean * 0.3) * h, rnd.randrange(len(mats))
        b = len(verts)
        verts += [(x - w / 2, y, 0), (x + w / 2, y, 0), (x + w / 2 + tx * 0.35, y + ty * 0.35, h * 0.6), (x - w / 2 + tx * 0.35, y + ty * 0.35, h * 0.6), (x + tx, y + ty, h)]
        faces += [(b, b + 1, b + 2, b + 3), (b + 3, b + 2, b + 4)]
        index += [k, k]
    mesh("blades", verts, faces, mats, index, root)


def ears(root, rnd, tips, mats, size):
    """Ears of wheat: slim drooping spindles."""
    verts, faces, index = [], [], []
    for x, y, z in tips:
        a, d, s = rnd.uniform(0, 2 * math.pi), rnd.uniform(0.5, 1.05), size * rnd.uniform(0.8, 1.2)
        turn = Euler((d * math.sin(a), d * math.cos(a) * 0.6 + 0.35, 0))
        b, k = len(verts), rnd.randrange(len(mats))
        ring = [(0, 0, 0)] + [(math.cos(q * math.pi / 2) * s * 0.17, math.sin(q * math.pi / 2) * s * 0.17, s * 0.4) for q in range(4)] + [(0, 0, s)]
        for p in ring:
            q = Vector(p)
            q.rotate(turn)
            verts.append((x + q.x, y + q.y, z + q.z))
        for q in range(4):
            n = (q + 1) % 4
            faces += [(b, b + 1 + n, b + 1 + q), (b + 5, b + 1 + q, b + 1 + n)]
            index += [k, k]
    mesh("ears", verts, faces, mats, index, root)


def spots(rnd, n, spread):
    """Roots of one tuft: thick in the middle, thin at the edge, so tufts run into each other."""
    return [(max(-0.42, min(0.42, rnd.gauss(0, 0.19))), rnd.gauss(0, spread)) for _ in range(n)]


GREEN = ("#8fa552", "#9db45c", "#7f9647")
TURN = ("#8f9446", "#a39a4a", "#7c8a3e", "#b5a552")
GOLD = ("#c79f45", "#d6b157", "#b98d38", "#a97f34")


def corn(root, seed, kind):
    rnd = random.Random(seed)
    if kind == "stook":
        blades(root, rnd, [(p, rnd.uniform(0.08, 0.15)) for p in spots(rnd, 70, 0.16)], [M(c) for c in ("#c2a45c", "#ad8f4b")], 0.024, 0.3)
        stook(root, rnd, 0)
        return
    if kind == "stubble":
        blades(root, rnd, [(p, rnd.uniform(0.07, 0.15)) for p in spots(rnd, 75, 0.07)], [M(c) for c in ("#c2a45c", "#ad8f4b", "#d0b670")], 0.024, 0.3)
        return
    colors, high, n, spread = {"young": (GREEN, 0.24, 120, 0.09), "green": (("#92a350", "#a0ae58", "#acb05c"), 0.46, 190, 0.12), "turning": (TURN, 0.66, 230, 0.14), "ripe": (GOLD, 0.78, 260, 0.15)}[kind]
    ground = [(p, high * rnd.uniform(0.7, 1.1)) for p in spots(rnd, n, spread)]
    blades(root, rnd, ground, [M(c) for c in colors], 0.026, 0.45 if kind == "young" else 0.28)
    if kind in ("turning", "ripe"):
        blades(root, rnd, [(p, high * rnd.uniform(0.25, 0.55)) for p in spots(rnd, 60, spread)], [M(c) for c in (("#7c8a3e", "#69793a") if kind == "turning" else ("#9b8440", "#8a7438"))], 0.03, 0.6)
        ears(root, rnd, [(p[0] + 0.03, p[1], h * 0.93) for p, h in ground[::2]], [M(c) for c in (("#b0a350", "#c0ae5a", "#a09a4c") if kind == "turning" else ("#e0bd68", "#d3ab50", "#ecce82", "#c1953f"))], 0.14)


def stook(root, rnd, x):
    """Sheaves set up against each other to dry, each tied round the middle."""
    straw, band = [M(c) for c in ("#d1ab52", "#c39a42", "#debd69")], M("#8f6d2f")
    r = empty("stook", root, (x, 0, 0), rot=(0, 0, rnd.uniform(-20, 20)))
    for k in range(5):
        a = k * 2 * math.pi / 5 + 0.3
        s = empty("sheaf", r, (math.cos(a) * 0.2, math.sin(a) * 0.17, 0), rot=(math.degrees(math.sin(a)) * 0.27, -math.degrees(math.cos(a)) * 0.27, 0))
        stems, tips = [], []
        for _ in range(130):
            q, d = rnd.uniform(0, 2 * math.pi), rnd.random() ** 0.5
            stems.append((math.cos(q) * d, math.sin(q) * d, rnd.uniform(0.76, 0.92)))
        verts, faces, index = [], [], []
        for u, v, h in stems:
            b = len(verts)
            # Wide at the foot, drawn in at the band, spread again at the ears.
            for z, w in ((0, 0.12), (h * 0.58, 0.055), (h, 0.13)):
                verts.extend([(u * w - 0.011, v * w, z), (u * w + 0.011, v * w, z)])
            faces += [(b, b + 1, b + 3, b + 2), (b + 2, b + 3, b + 5, b + 4)]
            index += [rnd.randrange(3)] * 2
            tips.append((u * 0.13, v * 0.13, h))
        mesh("stems", verts, faces, straw, index, s)
        ears(s, rnd, tips[::2], [M("#e0bd68"), M("#d3ab50")], 0.14)
        part("cyl", (0.07, 0.07, 0.05), (0, 0, 0.5), band, s, segments=10, name="band")


KINDS = [("stubble", 3), ("stook", 3), ("young", 3), ("green", 3), ("turning", 4), ("ripe", 5)]
CELL = (56, 60, (28, 46))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="graphics-lab/assets/iso/field")
    ap.add_argument("--samples", type=int, default=96)
    a = ap.parse_args()
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    (cw, ch, pivot), cols, ppm = CELL, max(n for _, n in KINDS), SPRITE_PX_PER_M
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(a.samples)
    for row, (kind, n) in enumerate(KINDS):
        for k in range(n):
            corn(empty(f"{kind}{k}", None, (k * cw / ppm, -row * ch / ppm * 2, 0)), row * 10 + k + 1, kind)
    camera(cw * cols, ch * len(KINDS), ppm, pivot)
    png = out / "corn.png"
    bpy.context.scene.render.filepath = str(png)
    bpy.ops.render.render(write_still=True)
    im = Image.open(png).convert("RGBA")
    im.putalpha(im.getchannel("A").point(lambda v: 0 if v < 10 else v))
    im.save(out / "corn.webp", quality=86, method=6)
    png.unlink()
    (out / "corn.json").write_text(json.dumps({"pxPerM": round(ppm, 4), "source": "scripts/render-iso-field.py (Blender, original procedural models)", "image": "corn.webp",
        "w": cw, "h": ch, "pivot": {"x": pivot[0], "y": pivot[1]}, "kinds": {k: [r, n] for r, (k, n) in enumerate(KINDS)}}) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
