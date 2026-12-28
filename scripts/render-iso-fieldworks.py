#!/usr/bin/env python3
"""Sprites for the fort parts (src/systems/combat/fieldworks-v1.js): a field-stone
wall in short pieces, a timber gate between stone piers and a corner pier, with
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
import json
import math
import random
import sys
from pathlib import Path

import bpy
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from iso_blender_common import SPRITE_PX_PER_M, camera, empty, material, part, setup_render  # noqa: E402

HEADINGS = 32
GAME_PPM = 22.5                       # game pixels per metre (iso-view-v1)
PIECE, THICK, HEIGHT = 30 / GAME_PPM, 0.5, 1.15
GATE = 60 / GAME_PPM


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


SHEETS = {
    # name: (cell width, cell height, pivot, rows of (frame name, builder))
    "wall": (84, 100, (42, 74), [("a", lambda r: wall(r, 1)), ("b", lambda r: wall(r, 2)), ("worn", lambda r: wall(r, 3, missing=0.5)),
             ("mid", lambda r: wall(r, 4, HEIGHT * 0.62, False)), ("low", lambda r: wall(r, 5, HEIGHT * 0.28, False)), ("rubble", lambda r: rubble(r, 6)),
             ("pier", lambda r: pier(r))]),
    "gate": (144, 172, (72, 126), [("closed", lambda r: gate(r)), ("open", lambda r: gate(r, True)), ("posts", lambda r: gate(r, leaves=False))]),
}


def render_sheet(name: str, out: Path, samples: int) -> dict:
    cw, ch, pivot, rows = SHEETS[name]
    cols = 32 if name == "wall" else 16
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
        for h in range(HEADINGS):
            c, r = h % cols, line + h // cols
            # A cell down the sheet is a step towards the camera on the ground.
            copy = empty(f"{frame}{h}", None, (c * cw / ppm, -r * ch / ppm * 2, 0), rot=(0, 0, -180 * h / HEADINGS))
            copy.instance_type, copy.instance_collection = "COLLECTION", model
            frames[frame].append([c * cw, r * ch])
        line += math.ceil(HEADINGS / cols)
    w, h = cols * cw, line * ch
    camera(w, h, ppm, pivot)
    png = out / f"{name}.png"
    bpy.context.scene.render.filepath = str(png)
    bpy.ops.render.render(write_still=True)
    im = Image.open(png).convert("RGBA")
    # Clear denoise speckle outside the stones.
    im.putalpha(im.getchannel("A").point(lambda v: 0 if v < 12 else v))
    im.save(out / f"{name}.webp", quality=82, method=6)
    png.unlink()
    return {"image": f"{name}.webp", "w": cw, "h": ch, "pivot": {"x": pivot[0], "y": pivot[1]}, "frames": frames}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="graphics-lab/assets/iso/fieldworks")
    ap.add_argument("--samples", type=int, default=96)
    a = ap.parse_args()
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    sheets = {n: render_sheet(n, out, a.samples) for n in SHEETS}
    (out / "fieldworks.json").write_text(json.dumps({"headings": HEADINGS, "pxPerM": round(SPRITE_PX_PER_M, 4),
        "source": "scripts/render-iso-fieldworks.py (Blender, original procedural models)", "sheets": sheets}) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
