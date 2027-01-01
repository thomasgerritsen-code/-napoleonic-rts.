#!/usr/bin/env python3
"""Render the ammunition cart of the army supply (army-supply-v1) for the open map.

A horse in harness (render-iso-cavalry.py, without saddle) before a two-wheeled
cart: a plank body in the nation's carriage colour, a canvas tilt over hoops and
cartridge chests under the tailboard. That is the French one; the
other countries drive their own: Britain a load lashed under a tarpaulin, Prussia a closed
ammunition chest under a pitched lid, Austria an open ladder wagon, Russia a cart with the
wooden bow over the horse, the Ottomans one under a striped awning. Eight directions, a stand and a walk of
four frames, all on one sheet per nation, with the light and the view of the rest.

  python scripts/render-iso-supply.py            # every sheet and supply.json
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
from mathutils import Euler, Vector
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import iso_nations  # noqa: E402
from iso_blender_common import SPRITE_PX_PER_M, camera, empty, material, part, prism, setup_render, shadow_catcher  # noqa: E402
from iso_figure import mesh  # noqa: E402


def module(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


cavalry, artillery = module("iso_cavalry", "render-iso-cavalry.py"), module("iso_artillery", "render-iso-artillery.py")
DIRECTIONS = cavalry.infantry.DIRECTIONS
CELL, PIVOT, WALK, KEEP = (256, 216), (128, 140), 4, .8     # KEEP: size on the sheet against 41 px/m
SIDES = {"france": "fr", "britain": "br", **{n: iso_nations.PREFIX[n] for n in iso_nations.NEW}}
TACK = ("shabraque", "saddle", "pommel", "cantle", "flap", "cloak", "holster", "reins", "stirrup")


def beam(a, b, thick, mat, parent, name):
    """A round pole from a to b."""
    d = Vector(b) - Vector(a)
    o = part("cyl", (thick, d.length), (Vector(a) + Vector(b)) / 2, mat, parent, name=name, segments=10)
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return o


def awning(name, radius, rise, y0, y1, base, mats, parent, stripes):
    """A cloth over hoops, in strips of the given colours along the cart."""
    for k in range(stripes):
        a0, a1 = (math.pi * (k + e) / stripes for e in (0, 1))
        arc = [a0 + (a1 - a0) * i / 3 for i in range(4)]
        verts = [(math.cos(a) * r, y, base + math.sin(a) * (rise - radius + r)) for r in (radius, radius - .03) for y in (y0, y1) for a in arc]
        faces = [(i, i + 1, i + 5, i + 4) for i in range(3)] + [(i + 8, i + 12, i + 13, i + 9) for i in range(3)]
        faces += [(i, i + 8, i + 9, i + 1) for i in range(3)] + [(i + 4, i + 5, i + 13, i + 12) for i in range(3)]
        mesh(name, verts, faces, mats[k % len(mats)], parent)


def chests(cart, wood, iron, at):
    for x, y, z in at:
        part("box", (.48, .5, .3), (x, y, z), wood, cart, name="chest")
        part("box", (.05, .52, .31), (x, y, z), iron, cart, name="strap")


def body_britain(cart, horse, paint, wood, iron, chest):
    """Boxes stacked between grey boards under a tarred sheet, roped down over the sides."""
    sheet, rope = material("#5b5744", .9, pattern="cloth"), material("#cdbb8c", .9, pattern="plain")
    for x in (.54, -.54):
        part("box", (.06, 2.1, .36), (x, 0, 1.05), paint, cart, name="side")
        for y in (-.7, 0, .7):
            part("box", (.03, .07, .4), (x * 1.06, y, 1.05), iron, cart, name="stave")
    part("box", (1.12, .06, .36), (0, 1.03, 1.05), paint, cart, name="front")
    part("box", (1.12, .06, .2), (0, -1.03, .97), paint, cart, name="tail")
    chests(cart, chest, iron, ((-.26, -.86, 1.06), (.26, -.86, 1.06)))

    def top(u, v):          # u, v from -1 to 1 over the load: a stack of boxes under cloth
        stack = .5 if v > .28 else .42 if v > -.35 else .28
        side = 1 - abs(u) ** 5
        return 1.2 + (stack + .05 * math.sin(u * 5 + v * 7)) * side * (1 - abs(v) ** 9) + .03 * math.sin(v * 21) * abs(u)
    nu, nv = 20, 34
    spot = lambda u, v, up=0: (u * .6, .06 + v * .98, (top(u, v - .05) + top(u, v) + top(u, v + .05)) / 3 + up)
    verts = [spot(-1 + 2 * i / nu, -1 + 2 * j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    faces = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    mesh("sheet", verts, faces, sheet, cart)
    for v0, v1 in ((-.72, -.1), (-.1, -.72), (.05, .75), (.75, .05)):
        line = [spot(-1 + 2 * k / 12, v0 + (v1 - v0) * k / 12, .015) for k in range(13)]
        line = [(line[0][0] - .01, line[0][1], .98), *line, (line[-1][0] + .01, line[-1][1], .98)]
        for a, b in zip(line, line[1:]):
            beam(a, b, .016, rope, cart, "rope")


def body_prussia(cart, horse, paint, wood, iron, chest):
    """The closed caisson: a long painted chest under a pitched lid, iron bands over both."""
    part("box", (1.06, 2.16, .56), (0, 0, 1.18), paint, cart, name="chestbody")
    lid = prism("lid", 2.3, 1.2, .34, material("#4a5f70", .7, pattern="planks", scale=3), (0, 0, 1.46), cart)
    lid.rotation_euler = Euler((0, 0, math.pi / 2))
    part("box", (.09, 2.32, .05), (0, 0, 1.8), iron, cart, name="ridge")
    slope = math.degrees(math.atan2(.34, .6))
    for y in (-.8, 0, .8):
        for x in (.54, -.54):
            part("box", (.03, .08, .58), (x, y, 1.18), iron, cart, name="band")
            part("box", (.7, .08, .025), (x * .555, y, 1.645), iron, cart, rot=(0, math.copysign(slope, x), 0), name="lidband")
    for x in (.3, -.3):
        part("box", (.1, .03, .14), (x, -1.1, 1.3), iron, cart, name="lock")


def body_austria(cart, horse, paint, wood, iron, chest):
    """A ladder wagon: open sides that lean out, chests and sacks between them."""
    sack = material("#c3b48d", .95, pattern="cloth")
    for s in (1, -1):
        for z, x in ((.95, .5), (1.24, .62), (1.52, .74)):
            beam((s * x, -1.35, z), (s * x, 1.3, z), .032, paint, cart, "rail")
        for k in range(8):
            y = -1.2 + k * .34
            beam((s * .5, y, .9), (s * .76, y, 1.57), .024, paint, cart, "rung")
    part("box", (1.04, .05, .5), (0, 1.1, 1.16), paint, cart, name="front")
    part("box", (1.04, .05, .24), (0, -1.1, 1.02), paint, cart, name="tail")
    chests(cart, chest, iron, [(x, y, 1.06) for x in (-.25, .25) for y in (-.72, -.16, .4)])
    chests(cart, chest, iron, [(-.25, -.44, 1.36), (.25, -.44, 1.36)])
    for x, y, z, turn in ((-.24, .42, 1.36, 12), (.25, .36, 1.35, -20), (0, .78, 1.2, 84), (.02, .4, 1.6, 8)):
        part("ball", (.2, 1.05, 1.6, .78), (x, y, z), sack, cart, rot=(0, 0, turn), name="sack")


def body_russia(cart, horse, paint, wood, iron, chest):
    """A chest with a low arched lid, and the duga: the painted bow over the horse's neck."""
    red = material("#a8332b", .7, pattern="plain")
    part("box", (1.08, 2.0, .46), (0, 0, 1.13), paint, cart, name="chestbody")
    lid = part("cyl", (.57, 2.06), (0, 0, 1.34), material("#6a5a44", .85, pattern="planks", scale=3), cart, rot=(90, 0, 0), name="lid", segments=28)
    lid.scale = (1, .62, 1)
    for y in (-.86, 0, .86):
        part("cyl", (.585, .07), (0, y, 1.34), iron, cart, rot=(90, 0, 0), name="band", segments=28).scale = (1, .62, 1)
        for x in (.55, -.55):
            part("box", (.02, .07, .48), (x, y, 1.13), iron, cart, name="sideband")
    part("cyl", (.15, 1.2), (.1, .12, 1.8), material("#8a8273", .95, pattern="cloth"), cart, rot=(90, 0, 0), name="coatroll", segments=18)
    for y in (-.25, .48):
        part("cyl", (.158, .05), (.1, y, 1.8), iron, cart, rot=(90, 0, 0), name="rollstrap", segments=18)
    arc = [(math.cos(math.pi * k / 14) * .5, 3.42, 1.02 + math.sin(math.pi * k / 14) * 1.42) for k in range(15)]
    for k, (a, b) in enumerate(zip(arc, arc[1:])):
        beam(a, b, .05, red if k % 4 in (1, 2) else paint, cart, "duga")


def body_ottoman(cart, horse, paint, wood, iron, chest):
    """Painted boards with a pointed crest, and a striped awning over hoops."""
    red, cream, gold = material("#a83a2e", .95, pattern="cloth"), material("#e3d8bb", .95, pattern="cloth"), material("#d3a43a", .6, pattern="plain")
    for x in (.55, -.55):
        part("box", (.06, 2.2, .44), (x, 0, 1.1), paint, cart, name="side")
        part("box", (.07, 2.2, .05), (x, 0, 1.33), gold, cart, name="edge")
        for k in range(5):
            part("box", (.075, .17, .17), (x, -.84 + k * .42, 1.1), gold, cart, rot=(45, 0, 0), name="lozenge")
    part("box", (1.12, .06, .44), (0, 1.07, 1.1), paint, cart, name="front")
    part("box", (1.12, .06, .22), (0, -1.07, .99), paint, cart, name="tail")
    awning("awning", .62, .74, -.86, 1.12, 1.33, (red, cream), cart, 9)
    chests(cart, chest, iron, ((-.26, -.84, 1.06), (.26, -.84, 1.06)))
    part("cyl", (.13, 1.0), (0, -.88, 1.34), red, cart, rot=(0, 90, 0), name="carpet", segments=18)
    for x in (.45, -.45):
        part("cyl", (.15, .07), (x, -.88, 1.34), cream, cart, rot=(0, 90, 0), name="carpetend", segments=18)


def build_cart(side):
    root = empty("cartroot")
    paint = material(artillery.CARRIAGE[side], .75, pattern="planks", scale=3)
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
        part("box", (.07, 3.3, .08), (x * .8, 1.9, .9), wood, cart, rot=(3, 0, 0), name="shaft")
        part("box", (.02, 1.5, .05), (x * .72, 2.4, 1.08), leather, cart, rot=(-3, 0, 0), name="trace")
    chest = material("#7a5a34", .75, pattern="planks", scale=4)
    own = globals().get("body_" + side)
    if own:
        own(cart, horse, paint, wood, iron, chest)
    else:
        for x in (.54, -.54):
            part("box", (.06, 2.1, .42), (x, 0, 1.08), paint, cart, name="side")
        part("box", (1.12, .06, .42), (0, 1.03, 1.08), paint, cart, name="front")
        part("box", (1.12, .06, .2), (0, -1.03, .97), paint, cart, name="tail")
        # The tilt over its hoops, open behind: the chests show.
        part("cyl", (.6, 1.72), (0, .12, 1.28), canvas, cart, rot=(90, 0, 0), name="tilt", segments=24).scale = (1, 1.05, 1)
        for y in (-.72, -.15, .42, .96):
            part("cyl", (.612, .05), (0, y, 1.28), seam, cart, rot=(90, 0, 0), name="hoop", segments=24).scale = (1, 1.05, 1)
        chests(cart, chest, iron, ((-.26, -.84, 1.06), (.26, -.84, 1.06), (0, -.84, 1.36)))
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
        "py": PIVOT[1] * KEEP, "scale": 1 / KEEP, **{p: f"supply_{p}.webp" for p in SIDES.values()}}) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
