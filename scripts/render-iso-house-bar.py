#!/usr/bin/env python3
"""Render what a garrison puts before the door and the windows of a house (strongpoint-v1).

Same camera, sun and material library as every other iso asset. Three rows, each for sixteen ways the wall can
face (from screen right, by the front, to screen left): `low` while they are at it, `full` when the door is
barred, `board` two boards over a window, its middle 0.6 m above the pivot.

  python scripts/render-iso-house-bar.py            # needs bpy; writes iso/fieldworks/housebar.webp
"""
from __future__ import annotations

import argparse
import random
import sys
from pathlib import Path

import bpy
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from iso_blender_common import SPRITE_PX_PER_M, camera, empty, material, part, setup_render  # noqa: E402
from iso_building_kit import clutter  # noqa: E402

FACINGS, CELL, PIVOT = 16, (128, 104), (64, 66)


def wood(i):
    return material(("#8a6a45", "#735536", "#9a7a50", "#7f6040")[i % 4], 0.85, pattern="bark", scale=0.8)


def plank(root, x, z, length, tilt, i, y=-0.05, high=0.15):
    part("box", (length, 0.05, high), (x, y, z), wood(i), root, rot=(0, tilt, 0), name="plank")
    iron = material("#3a3835", 0.5, 0.6, pattern="plain")
    for s in (-1, 1):
        part("cyl", (0.018, 0.02), (x + s * (length / 2 - 0.07), y - 0.03, z - s * 0.0174 * tilt * (length / 2 - 0.07)), iron, root, rot=(90, 0, 0), name="nail", segments=6)


def sack(root, x, y, z, turn, i):
    cloth = material(("#b9a57c", "#a8946c", "#c4b189")[i % 3], 0.95, pattern="cloth")
    part("ball", (0.24, 1.25, 0.8, 0.5), (x, y, z), cloth, root, rot=(0, 0, turn), name="sack")
    part("cyl", (0.05, 0.1, 0.075), (x + 0.3, y, z + 0.02), cloth, root, rot=(0, 90, turn), name="neck", segments=8)


def low(root):
    for i, (z, tilt) in enumerate(((0.35, 4), (0.72, -5))):
        plank(root, 0, z, 1.15, tilt, i)
    clutter(root, -0.72, -0.42, "barrel")


def full(root):
    for i, (z, tilt) in enumerate(((0.35, 4), (0.72, -5), (1.06, 3), (1.36, -3))):
        plank(root, 0, z, 1.2, tilt, i)
    # A table on its side against the planks, its legs towards the enemy.
    top = material("#6f4f31", 0.8, pattern="planks")
    part("box", (1.25, 0.06, 0.66), (0.12, -0.36, 0.36), top, root, rot=(-14, 0, -4), name="table")
    for x in (-0.38, 0.62):
        for z in (0.16, 0.58):
            part("box", (0.07, 0.5, 0.07), (x, -0.6, z), wood(1), root, rot=(-14, 0, -4), name="leg")
    clutter(root, -0.86, -0.4, "barrel")
    clutter(root, 1.05, -0.42, "barrel")
    # A beam wedged against the lot, and sacks along the foot.
    part("box", (0.11, 1.15, 0.11), (0.1, -0.72, 0.62), wood(2), root, rot=(42, 0, 8), name="strut")
    rnd = random.Random(7)
    for i, (x, z) in enumerate(((-0.62, 0.13), (-0.12, 0.13), (0.42, 0.13), (0.86, 0.13), (-0.36, 0.33), (0.62, 0.33))):
        sack(root, x, -0.92 + rnd.uniform(-0.05, 0.05), z, rnd.uniform(-12, 12), i)


def board(root):
    plank(root, 0, 0.6 + 0.17, 0.58, 5, 2, high=0.12)
    plank(root, 0, 0.6 - 0.17, 0.62, -4, 0, high=0.12)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="graphics-lab/assets/iso/fieldworks")
    ap.add_argument("--samples", type=int, default=96)
    a = ap.parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(a.samples)
    (cw, ch), ppm, scene = CELL, SPRITE_PX_PER_M, bpy.context.scene.collection
    for row, build in enumerate((low, full, board)):
        before = set(bpy.data.objects)
        build(empty(build.__name__))
        model = bpy.data.collections.new(build.__name__)
        for o in set(bpy.data.objects) - before:
            model.objects.link(o)
            scene.objects.unlink(o)
        for i in range(FACINGS):
            facing = (i + 0.5) * 180 / FACINGS
            copy = empty(f"{build.__name__}{i}", None, (i * cw / ppm, -row * ch / ppm * 2, 0), rot=(0, 0, 90 - facing))
            copy.instance_type, copy.instance_collection = "COLLECTION", model
    camera(FACINGS * cw, 3 * ch, ppm, PIVOT)
    png = Path(a.out).resolve() / "housebar.png"
    bpy.context.scene.render.filepath = str(png)
    bpy.ops.render.render(write_still=True)
    im = Image.open(png).convert("RGBA")
    im.putalpha(im.getchannel("A").point(lambda v: 0 if v < 12 else v))
    im.save(png.with_suffix(".webp"), quality=84, method=6)
    png.unlink()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
