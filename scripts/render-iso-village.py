#!/usr/bin/env python3
"""Render the game's village buildings for the iso view (src/systems/rendering/iso-view-v1.js).

The game's villages place cottages, farmhouses, barns, inns and chapels at any
angle along their roads, so each kind is rendered at 16 headings (22.5° apart)
with the props kit and camera of render-iso-props.py. The models follow the
game's footprints: the length/depth ratio of each kind and the extra wings its
2D roof plan shows (farmhouse and inn wing at the rear, the chapel's transept and
crossing tower). The front (door) is on the model's -y side.

Output: graphics-lab/assets/iso/village/<kind>.webp, one sheet of 16 frames at
half the sprite scale, and village.json with each frame's rectangle and pivot.

  bvenv/bin/python scripts/render-iso-village.py [--only cottage] [--samples 32]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import math
import sys
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("isoprops", HERE / "render-iso-props.py")
props = importlib.util.module_from_spec(spec)
spec.loader.exec_module(props)
import iso_building_kit as kit  # noqa: E402  (its folder is on the path through props)
M, house, door, part, empty = props.M, props.house, props.door, props.part, props.empty

HEADINGS = 16
SCALE = 0.5   # sheets are stored at half the sprite scale: the game draws buildings small


def wing(root, x, y, w, d, h, wall, roof, **kw):
    sub = empty("wing", root, loc=(x, y, 0))
    return house(sub, w, d, h, wall, roof, **kw)


def front(root, d, spots, frame, shutters, back=None):
    """Windows on the front (and back) at the given (x, z): clear of the door."""
    for x, z in spots:
        kit._window(root, x, -d / 2, z, 0, -1, frame, shutters)
    for x, z in back if back is not None else spots:
        kit._window(root, x, d / 2, z, 0, 1, frame, shutters)


def ends(root, w, spots, frame, shutters=None):
    for y, z in spots:
        for s in (-1, 1):
            kit._window(root, s * w / 2, y, z, s, 0, frame, shutters, w=0.7, h=1.05)


def lean_to(root, x, y, w, d, h, wall, roof, kind, rise=1.1, turn=1):
    """A low shed against the back wall, its roof one slope."""
    part("box", (w, d, h), (x, y + d / 2, h / 2), kit.weathered(None, stone=wall), root, name="shed")
    run = math.hypot(d + 0.3, rise)
    kit.slope(root, (x + w / 2 + 0.2, y + d + 0.3, h), (-1, 0, 0), (0, -(d + 0.3) / run, rise / run), lambda v: run if v is None else (0, w + 0.4), kind, roof, 77)
    kit.poly(root, [(x - w / 2, y, h), (x - w / 2, y + d, h), (x - w / 2, y, h + rise), (x + w / 2, y, h), (x + w / 2, y + d, h), (x + w / 2, y, h + rise)],
             [(0, 2, 1), (3, 4, 5), (1, 2, 5, 4)], kit.weathered(None, stone=wall), "cheek")


def v_cottage(root):
    w, d, h = 6.5, 4.0, 3.2
    house(root, w, d, h, "#a8a08e", "#94845c", roof_pat="thatch", roof_h=2.7, wall_pat="wall", chimneys=(-2.0,), overhang=0.55)
    front(root, d, [(-1.9, 1.85), (2.2, 1.85)], "#d7cfbb", "#4a6470", back=[(1.6, 1.85)])
    ends(root, w, [(0, 1.85)], "#d7cfbb")
    door(root, 0.3, -d / 2 - 0.02, 1.0, 1.9)
    lean_to(root, -1.4, d / 2, 2.6, 1.3, 1.7, "#9c9382", "#8c7c56", "thatch")
    kit.clutter(root, -0.75, -d / 2 - 0.45, "barrel")
    kit.ivy(root, 1.25, -d / 2, 0.4, 0.8, 2.4, 6)


def v_farmhouse(root):
    w, d, h = 9.0, 4.8, 4.6
    house(root, w, d, h, "#ddd2b8", "#92503a", roof_h=3.0, chimneys=(2.6,), bare=0.18)
    oak = M("#4b3626", "planks", 0.85)
    for y in (-d / 2 - 0.02, d / 2 + 0.02):
        for x in (-w / 2 + 0.75, -1.35, 1.35, w / 2 - 0.75):
            part("box", (0.2, 0.07, h - 0.7), (x, y, 0.6 + (h - 0.7) / 2), oak, root, name="post")
        for z in (2.62, h - 0.12):
            part("box", (w - 1.2, 0.07, 0.2), (0, y, z), oak, root, name="beam")
        for x, a in ((-3.6, 38), (3.6, -38)):
            part("box", (0.15, 0.06, 1.9), (x + math.copysign(0.05, x), y, 3.6), oak, root, rot=(0, a, 0), name="brace")
    front(root, d, [(0, 1.7), (2.5, 1.7), (-2.4, 3.6), (0, 3.6), (2.5, 3.6)], "#d8cfb8", "#6b4030")
    ends(root, w, [(-1.1, 1.8), (1.1, 1.8), (0, 3.9)], "#d8cfb8")
    door(root, -2.4, -d / 2 - 0.02, 1.1, 1.75)
    # Rear wing (the game's plan: 0.43 w by 0.78 d, set 0.27 w left and behind).
    wing(root, -0.27 * w, 0.53 * d + 0.4, 0.43 * w, 0.78 * d, 3.2, "#d3c8ae", "#874733", roof_h=2.2)
    kit.clutter(root, 3.9, -d / 2 - 0.5, "barrel")
    kit.clutter(root, 1.3, -d / 2 - 0.45, "logs")
    kit.ivy(root, w / 2 - 0.6, -d / 2, 0.4, 1.0, 3.4, 8)


def v_barn(root):
    w, d, h = 10.0, 5.6, 4.2
    house(root, w, d, h, "#77573a", "#8f8160", roof_pat="thatch", roof_h=3.6, wall_pat="planks", plinth="#7d776a")
    for y, s in ((-d / 2, -1), (d / 2, 1)):
        part("box", (3.3, 0.12, 3.3), (0, y + s * 0.05, 2.1), M("#4c3524", "planks", 0.85), root, name="bigdoor")
        for x in (-0.82, 0.82):
            for a in (43, -43):
                part("box", (3.6, 0.1, 0.14), (x, y + s * 0.13, 2.1), M("#8a7050", "planks", 0.9), root, rot=(0, 90 + a * 0.55, 0), name="brace")
            for dz in (-1.5, 1.5):
                part("box", (1.55, 0.1, 0.16), (x, y + s * 0.13, 2.1 + dz), M("#8a7050", "planks", 0.9), root, name="ledge")
        part("box", (0.08, 0.14, 3.3), (0, y + s * 0.13, 2.1), M("#231a13", "plain", 0.9), root, name="gap")
    for s in (-1, 1):
        part("box", (0.08, 1.1, 1.2), (s * (w / 2 + 0.02), 0, h + 0.9), M("#1c1612", "plain", 0.9), root, name="loft")
        part("box", (1.3, 0.14, 0.14), (s * (w / 2 + 0.6), 0, h + 1.75), M("#4c3524", "planks", 0.9), root, name="hoist")
    kit.clutter(root, -3.7, -d / 2 - 1.0, "cart")
    part("ball", (0.7, 1.25, 1.0, 0.75), (3.6, -d / 2 - 0.75, 0.3), M("#a8925a", "straw", 0.95), root, name="hay")
    lean_to(root, 2.6, d / 2, 4.0, 1.5, 2.0, "#8f8878", "#85775a", "thatch", 1.3)


def v_inn(root):
    w, d, h = 11.0, 6.4, 6.2
    house(root, w, d, h, "#e6dcc3", "#8a4a37", roof_h=3.2, chimneys=(-3.6, 3.6), bare=0.08)
    part("box", (w + 0.16, d + 0.16, 0.2), (0, 0, 3.45), M("#cbbfa4", "plaster", 0.9), root, name="cornice")
    front(root, d, [(-4.1, 2.0), (-2.2, 2.0), (2.6, 2.0), (4.3, 2.0), (-4.1, 4.75), (-2.05, 4.75), (0, 4.75), (2.05, 4.75), (4.1, 4.75)], "#efe9da", "#3c5f48")
    ends(root, w, [(-1.6, 2.0), (1.6, 2.0), (-1.6, 4.75), (1.6, 4.75)], "#efe9da")
    door(root, 0, -d / 2 - 0.02, 1.5, 2.3, "#5b2f1d")
    # Two dormers in the front slope.
    for x in (-2.0, 2.0):
        sub = empty("dormer", root, loc=(x, -d / 2 + 1.0, h + 0.55))
        part("box", (1.0, 1.4, 1.0), (0, 0.45, 0.5), M("#d9ceb4", "plaster", 0.9), sub, name="cheeks")
        kit._window(sub, 0, -0.25, 0.52, 0, -1, "#efe9da", None, w=0.6, h=0.75)
        kit.gable_roof(sub, 1.9, 1.3, 1.0, 0.55, "#8a4a37", "tiles", seed=int(x) + 40, at=(0, 0.4), turn=True)
    # Hanging sign on a wrought bracket beside the door.
    iron = M("#2b2623", "plain", 0.5, metal=0.6)
    part("box", (0.06, 1.4, 0.06), (1.35, -d / 2 - 0.7, 3.35), iron, root, name="bracket")
    part("box", (0.05, 1.3, 0.05), (1.35, -d / 2 - 0.6, 3.05), iron, root, rot=(28, 0, 0), name="stay")
    part("box", (0.07, 0.9, 0.7), (1.35, -d / 2 - 0.95, 2.75), M("#a5742f", "planks", 0.7), root, name="sign")
    part("ball", (0.2, 0.3, 1, 1), (1.31, -d / 2 - 0.95, 2.75), M("#e6cf7a", "plain", 0.4, metal=0.5), root, name="gold")
    for x in (3.0, 4.2):
        kit.clutter(root, x, -d / 2 - 0.6, "barrel")
    part("box", (2.0, 0.4, 0.08), (-3.2, -d / 2 - 0.7, 0.5), M("#7b5a38", "planks", 0.9), root, name="bench")
    for x in (-4.0, -2.4):
        part("box", (0.1, 0.35, 0.5), (x, -d / 2 - 0.7, 0.25), M("#5e442b", "planks", 0.9), root, name="leg")
    wing(root, 0.2 * w, 0.51 * d + 0.4, 0.46 * w, 0.66 * d, 4.2, "#ddd2b8", "#7f4433", roof_h=2.4, chimneys=(1.0,))


def lancet(root, x, y, z, nx, ny, w=0.62, h=2.0):
    """A pointed window: stone surround, dark leaded glass."""
    def shape(width, height, out, mat):
        pts = [(-width / 2, -height / 2), (width / 2, -height / 2)]
        for k in range(9):
            a = k / 8 * math.pi
            pts.append((math.cos(a) * width / 2, height / 2 + math.sin(a) ** 0.8 * width * 0.85))
        verts = [(x - ny * u + nx * out, y + nx * u + ny * out, z + v) for u, v in pts]
        kit.poly(root, verts, [tuple(range(len(pts)))], mat, "lancet")
    shape(w + 0.34, h + 0.2, 0.03, M("#d3c8ae", "plaster", 0.9))
    shape(w, h, 0.05, M("#1b242b", "plain", 0.15))
    size = (0.05, 0.04, h + 0.4) if ny else (0.04, 0.05, h + 0.4)
    part("box", size, (x + nx * 0.06, y + ny * 0.06, z + 0.15), M("#cfc4aa", "plaster", 0.9), root, name="mullion")


def v_chapel(root):
    w, d, h = 12.0, 5.0, 5.4
    stone = "#b3a992"
    house(root, w, d, h, stone, "#59616b", roof_pat="slate", roof_h=3.2, wall_pat="wall", plinth="#8c8577", corners=True)
    # Transept across the middle (the game's plan: 0.34 w by 1.45 d).
    tr = empty("transept", root, rot=(0, 0, 90))
    house(tr, 1.45 * d, 0.34 * w, h, stone, "#59616b", roof_pat="slate", roof_h=2.8, wall_pat="wall", plinth="#8c8577", corners=True)
    for s in (-1, 1):
        lancet(root, 0, s * 1.45 * d / 2, 3.2, 0, s, 1.1, 2.4)
        for x in (-4.9, -3.2, 3.2, 4.9):
            lancet(root, x, s * d / 2, 3.0, 0, s)
        # Buttresses between the windows.
        for x in (-5.8, -4.05, 4.05, 5.8):
            part("box", (0.45, 0.8, 3.3), (x, s * (d / 2 + 0.3), 1.65), kit.weathered(None, stone=stone), root, name="buttress")
            part("box", (0.5, 0.95, 0.12), (x, s * (d / 2 + 0.3), 3.4), M("#6a6f76", "slate", 0.8), root, rot=(-s * 28, 0, 0), name="weathering")
    lancet(root, w / 2, 0, 3.3, 1, 0, 1.2, 2.4)
    door(root, -w / 2 - 0.02, 0, 1.4, 2.5, "#4a2c1c", front=(-1, 0))
    lancet(root, -w / 2, 0, 4.8, -1, 0, 0.8, 0.9)
    # Crossing tower with louvred bell openings and a slated spire.
    tw, th = 2.9, 10.6
    part("box", (tw, tw, th), (0, 0, th / 2), kit.weathered(None, stone=stone), root, name="tower")
    sub = empty("corners", root)
    kit.quoins(sub, tw, tw, 7.6, th, "#c3b79c", 9)
    for z in (7.9, th):
        part("box", (tw + 0.28, tw + 0.28, 0.2), (0, 0, z), M("#c8bda2", "plaster", 0.9), root, name="string")
    for nx, ny in ((0, -1), (0, 1), (1, 0), (-1, 0)):
        lancet(root, nx * tw / 2, ny * tw / 2, 9.0, nx, ny, 0.8, 1.1)
        for k in range(5):
            size = (0.78, 0.12, 0.05) if ny else (0.12, 0.78, 0.05)
            part("box", size, (nx * (tw / 2 + 0.07), ny * (tw / 2 + 0.07), 8.55 + k * 0.24), M("#6b5a44", "planks", 0.9), root, name="louvre")
        face = (-ny, nx)
        r, rise = tw / 2 + 0.3, 5.4
        run = math.hypot(r, rise)
        kit.slope(root, (nx * r - face[0] * r, ny * r - face[1] * r, th + 0.1), (*face, 0), (-nx * r / run, -ny * r / run, rise / run),
                  lambda v, run=run, r=r: run if v is None else (r * v / run, 2 * r - r * v / run), "slate", "#4f5862", 50 + nx + 2 * ny)
    part("cyl", (tw * 0.72, 5.3, 0.02), (0, 0, th + 2.7), M("#2f343a", "plain", 0.9), root, rot=(0, 0, 45), name="core", segments=4)
    gold = M("#c9a33c", "plain", 0.3, metal=0.9)
    part("ball", (0.16,), (0, 0, th + 5.6), gold, root, name="orb")
    part("box", (0.07, 0.07, 1.2), (0, 0, th + 6.2), gold, root, name="cross")
    part("box", (0.62, 0.07, 0.07), (0, 0, th + 6.4), gold, root, name="cross")
    kit.ivy(root, 1.85, -d / 2 - 0.05, 0.3, 1.0, 3.2, 12)


# Second styles so a village is not one house repeated: a whitewashed cottage
# under red tiles, and a stone farmhouse under slate.
def v_cottage2(root):
    w, d, h = 6.5, 4.0, 3.2
    house(root, w, d, h, "#e4dcc8", "#94503a", roof_pat="tiles", roof_h=2.5, chimneys=(2.0,), overhang=0.42, bare=0.2)
    front(root, d, [(-2.1, 1.85), (1.7, 1.85)], "#efe8d8", "#56705a", back=[(-1.6, 1.85), (1.6, 1.85)])
    ends(root, w, [(0, 1.85)], "#efe8d8")
    door(root, -0.3, -d / 2 - 0.02, 1.0, 1.9, "#5a3a26")
    part("box", (1.5, 0.35, 0.07), (1.7, -d / 2 - 0.45, 0.45), M("#7b5a38", "planks", 0.9), root, name="bench")
    for x in (1.1, 2.3):
        part("box", (0.08, 0.3, 0.45), (x, -d / 2 - 0.45, 0.22), M("#5e442b", "planks", 0.9), root, name="leg")
    kit.ivy(root, -w / 2 + 0.35, -d / 2, 0.4, 0.8, 2.3, 15)


def v_farmhouse2(root):
    w, d, h = 9.0, 4.8, 4.8
    house(root, w, d, h, "#b4a992", "#5e666f", roof_pat="slate", roof_h=2.9, wall_pat="wall", chimneys=(-2.8, 2.8), corners=True)
    front(root, d, [(-3.0, 1.8), (3.0, 1.8), (-3.0, 3.75), (0, 3.75), (3.0, 3.75)], "#ddd5c2", "#74533c")
    ends(root, w, [(0, 1.8), (0, 3.9)], "#ddd5c2")
    door(root, 0.0, -d / 2 - 0.02, 1.2, 2.0)
    wing(root, -0.27 * w, 0.53 * d + 0.4, 0.43 * w, 0.78 * d, 3.5, "#a89e88", "#586069",
         roof_pat="slate", roof_h=2.2, wall_pat="wall")
    kit.clutter(root, 1.55, -d / 2 - 0.5, "barrel")
    kit.clutter(root, -3.0, -d / 2 - 0.45, "logs")


# Yard edges: a post-and-rail fence and a hawthorn hedge, 6 m long along x.
def v_fence(root):
    for x in (-3, -1.5, 0, 1.5, 3):
        part("box", (0.14, 0.14, 1.2), (x, 0, 0.6), M("#6a5038", "bark", 0.95), root, name="post")
    for z in (0.45, 0.95):
        part("box", (6.1, 0.07, 0.12), (0, 0, z), M("#7a5c40", "planks", 0.95), root, name="rail")


def v_hedge(root):
    props.foliage_bush(root, 5, [((x, 0, 0.62), (0.62, 0.42, 0.6)) for x in (-2.6, -1.75, -0.9, 0, 0.9, 1.75, 2.6)],
                       ("#1f3716", "#466529", "#819a45"), density=150, size=0.14)


KINDS = {"cottage": (v_cottage, 6.5), "farmhouse": (v_farmhouse, 9.0), "barn": (v_barn, 10.0),
         "inn": (v_inn, 11.0), "chapel": (v_chapel, 12.0), "cottage2": (v_cottage2, 6.5),
         "farmhouse2": (v_farmhouse2, 9.0), "fence": (v_fence, 6.0), "hedge": (v_hedge, 6.0)}


def render_kind(kind: str, out: Path, samples: int) -> dict:
    build, length = KINDS[kind]
    frames, images = [], []
    with tempfile.TemporaryDirectory() as tmp:
        for i in range(HEADINGS):
            key = f"{kind}_{i}"
            props.BUILDERS[key] = build
            props.YAW[key] = i * 360 / HEADINGS
            meta = props.render_prop(key, Path(tmp), samples)
            im = Image.open(Path(tmp) / meta["image"]).convert("RGBA")
            # Downscale with premultiplied alpha: no dark fringe at the edges.
            small = im.convert("RGBa").resize((max(1, round(im.width * SCALE)), max(1, round(im.height * SCALE))), Image.LANCZOS).convert("RGBA")
            images.append(small)
            frames.append({"w": small.width, "h": small.height,
                           "px": round(meta["pivot"]["x"] * SCALE, 1), "py": round(meta["pivot"]["y"] * SCALE, 1)})
            print(kind, i, small.size, flush=True)
    # One row per four headings.
    cols = 4
    rows = math.ceil(HEADINGS / cols)
    cw, ch = max(f["w"] for f in frames), max(f["h"] for f in frames)
    sheet = Image.new("RGBA", (cw * cols, ch * rows), (0, 0, 0, 0))
    for i, (f, im) in enumerate(zip(frames, images)):
        f["x"], f["y"] = (i % cols) * cw, (i // cols) * ch
        sheet.paste(im, (f["x"], f["y"]))
    name = f"{kind}.webp"
    sheet.save(out / name, "WEBP", quality=88, alpha_quality=100, method=6)
    return {"image": name, "lengthM": length, "frames": frames}


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="graphics-lab/assets/iso/village")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--samples", type=int, default=32)
    args = ap.parse_args(argv)
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "village.json"
    manifest = json.loads(path.read_text()) if path.exists() else {}
    manifest["pxPerM"] = round(props.SPRITE_PX_PER_M * SCALE, 4)
    manifest["headings"] = HEADINGS
    manifest["source"] = "scripts/render-iso-village.py (Blender, original procedural models)"
    manifest["front"] = "-y (door side); heading i = model yaw i*360/headings degrees, counter-clockwise seen from above"
    manifest.setdefault("kinds", {})
    for kind in args.only or KINDS:
        manifest["kinds"][kind] = render_kind(kind, out, args.samples)
        path.write_text(json.dumps(manifest, indent=1, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
