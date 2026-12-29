#!/usr/bin/env python3
"""Render the ammunition cart of the army supply (army-supply-v1) for the open map.

A horse in harness (render-iso-cavalry.py, without saddle) before a two-wheeled
cart: a plank body in the nation's carriage colour, a canvas tilt over hoops and
cartridge chests under the tailboard. Eight directions, a stand and a walk of
four frames, all on one sheet per nation, with the light and the view of the rest.

  python scripts/render-iso-supply.py            # both sheets and supply.json
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import math
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from iso_blender_common import SPRITE_PX_PER_M, camera, empty, material, part, setup_render, shadow_catcher  # noqa: E402


def module(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


cavalry, artillery = module("iso_cavalry", "render-iso-cavalry.py"), module("iso_artillery", "render-iso-artillery.py")
DIRECTIONS = cavalry.infantry.DIRECTIONS
CELL, PIVOT, WALK, KEEP = (256, 216), (128, 140), 4, .8     # KEEP: size on the sheet against 41 px/m
SIDES = {"france": "fr", "britain": "br"}
TACK = ("shabraque", "saddle", "pommel", "cantle", "flap", "cloak", "holster", "reins", "stirrup")


def build_cart(side):
    root = empty("cartroot")
    paint = material({"france": "#5d6a3a", "britain": "#7b8790"}[side], .75, pattern="planks", scale=3)
    wood, iron = material("#6d5335", .8, pattern="planks", scale=3), material("#2a2a2a", .45, .6, pattern="plain")
    canvas, seam = material("#ddd5bf", .95, pattern="cloth"), material("#b9ae93", .95, pattern="cloth")
    leather = material("#3a2414", .5, pattern="plain")
    horse = cavalry.build_horse(side, 1)
    horse["root"].parent, horse["root"].location = root, (0, 1.42, 0)
    for o in bpy.data.objects:
        if o.name.split(".")[0].startswith(TACK):
            o.hide_render = True
    cart = empty("cart", root, (0, -1.35, 0))
    spins = [artillery.wheel("wheel", cart, x, wood, iron) for x in (.74, -.74)]
    part("box", (1.4, .1, .1), (0, 0, artillery.AXLE_Z), iron, cart, name="axle")
    part("box", (1.12, 2.1, .1), (0, 0, .86), wood, cart, name="floor")
    for x in (.54, -.54):
        part("box", (.06, 2.1, .42), (x, 0, 1.08), paint, cart, name="side")
        part("box", (.07, 3.3, .08), (x * .8, 1.9, .9), wood, cart, rot=(3, 0, 0), name="shaft")
        part("box", (.02, 1.5, .05), (x * .72, 2.4, 1.08), leather, cart, rot=(-3, 0, 0), name="trace")
    part("box", (1.12, .06, .42), (0, 1.03, 1.08), paint, cart, name="front")
    part("box", (1.12, .06, .2), (0, -1.03, .97), paint, cart, name="tail")
    # The tilt over its hoops, open behind: the chests show.
    part("cyl", (.6, 1.72), (0, .12, 1.28), canvas, cart, rot=(90, 0, 0), name="tilt", segments=24).scale = (1, 1.05, 1)
    for y in (-.72, -.15, .42, .96):
        part("cyl", (.612, .05), (0, y, 1.28), seam, cart, rot=(90, 0, 0), name="hoop", segments=24).scale = (1, 1.05, 1)
    chest = material("#7a5a34", .75, pattern="planks", scale=4)
    for x, z in ((-.26, 1.06), (.26, 1.06), (0, 1.36)):
        part("box", (.48, .5, .3), (x, -.84, z), chest, cart, name="chest")
        part("box", (.05, .52, .31), (x, -.84, z), iron, cart, name="strap")
    # Collar and girth of the harness.
    part("cyl", (.27, .1), (0, .66, .28), leather, horse["body"], rot=(62, 0, 0), name="collar", segments=20).scale = (1, 1.35, 1)
    part("cyl", (.345, .07), (0, .1, .12), leather, horse["body"], rot=(90, 0, 0), name="girth", segments=24)
    return root, horse, spins


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=HERE.parent / "graphics-lab/assets/iso/field")
    ap.add_argument("--samples", type=int, default=40)
    ap.add_argument("--directions", nargs="*", help="only these (review)")
    ap.add_argument("--side", choices=sorted(SIDES), nargs="*", default=sorted(SIDES))
    args = ap.parse_args(argv)
    w, h = (round(c * KEEP) for c in CELL)
    for side in args.side:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        setup_render(args.samples)
        camera(CELL[0] * 2, CELL[1] * 2, SPRITE_PX_PER_M * 2, (PIVOT[0] * 2, PIVOT[1] * 2))
        shadow_catcher("ground", [(3.4 * math.cos(a / 32 * math.tau), 3.4 * math.sin(a / 32 * math.tau)) for a in range(32)])
        root, horse, spins = build_cart(side)
        sheet = np.zeros((h * len(DIRECTIONS), w * (WALK + 1), 4), np.uint8)
        with tempfile.TemporaryDirectory() as tmp:
            for d, name in enumerate(DIRECTIONS):
                if args.directions and name not in args.directions:
                    continue
                root.rotation_euler = Euler((0, 0, math.radians(-45 * d - 90)))
                for f in range(WALK + 1):
                    cavalry.pose_loose(horse, "walk" if f else "idle", max(0, f - 1), WALK)
                    horse["neck"].rotation_euler.z = 0
                    for s in spins:         # a twelfth of a turn over: the spokes run on
                        s.rotation_euler = Euler((-math.radians(30) * max(0, f - 1) / WALK, 0, 0))
                    bpy.context.view_layer.update()
                    bpy.context.scene.render.filepath = f"{tmp}/f.png"
                    bpy.ops.render.render(write_still=True)
                    img = Image.open(f"{tmp}/f.png").convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")
                    sheet[d * h:(d + 1) * h, f * w:(f + 1) * w] = np.array(img)
        file = args.out / f"supply_{SIDES[side]}.webp"
        Image.fromarray(sheet).save(file, quality=84, method=6, alpha_quality=90)
        print(file.name, sheet.shape, file.stat().st_size // 1024, "KB", flush=True)
    (args.out / "supply.json").write_text(json.dumps({"directions": list(DIRECTIONS), "w": w, "h": h, "walk": WALK, "px": PIVOT[0] * KEEP,
        "py": PIVOT[1] * KEEP, "scale": 1 / KEEP, "fr": "supply_fr.webp", "br": "supply_br.webp"}) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
