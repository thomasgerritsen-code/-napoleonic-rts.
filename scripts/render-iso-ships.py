#!/usr/bin/env python3
"""Ships for the maps in the sea (iso/ships/*.webp, drawn by src/systems/rendering/ship-art-v1.js).

A transport brig and a frigate, French and British, under sail and with her sails furled, seen from sixteen
sides; the harbour's jetty from sixteen sides; and the ships' boats. Original models made of simple shapes,
lit like all the rest. One sheet per ship: four by four pictures, heading east first and then clockwise.

  python scripts/render-iso-ships.py --out graphics-lab/assets/iso/ships [--only transport_fr_sail] [--step 1]
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from iso_blender_common import RIGHT, SPRITE_PX_PER_M, camera, empty, material, part, screen_up, setup_render  # noqa: E402

PPM, DIRS = SPRITE_PX_PER_M * 0.75, 16
SAMPLES = 40


def M(color, pattern="plain", rough=0.8, scale=1.0, alt=None, metal=0.0):
    return material(color, rough, metal, pattern=pattern, scale=scale, alt=alt)


def mesh(name, verts, faces, mats, parent, index=None, smooth=False):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts, [], faces)
    for a in mats:
        m.materials.append(a)
    if index:
        m.polygons.foreach_set("material_index", index)
    if smooth:
        m.polygons.foreach_set("use_smooth", [True] * len(faces))
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    return o


def hull(root, L, B, H, bands, deck_col):
    """The hull from the waterline up: rings along the length, painted in bands. +x is the bow."""
    n, levels = 28, len(bands)
    zs = [0.0] + [b[0] * H for b in bands]

    def half(t, k):
        # Full amidships, fine at the bow, a flat stern; the topsides fall inward.
        bow = max(0.0, 1 - max(0.0, (t - 0.62) / 0.38) ** 2.2) ** 0.75
        stern = 0.72 + 0.28 * min(1, t / 0.25)
        low = 0.84 + 0.16 * min(1, k * 3)
        return B / 2 * bow * stern * low * (1 - 0.12 * max(0, k - 0.4))

    def at(i, z):
        t, k = i / n, z / H
        x = -L / 2 + L * t + (k * 0.09 * L * max(0, (t - 0.8) / 0.2) if t > 0.8 else -k * 0.03 * L * max(0, (0.1 - t) / 0.1))
        sheer = 0.13 * H * (abs(t - 0.45) / 0.55) ** 2 * k
        return x, half(t, k), z + sheer
    verts, faces, index = [], [], []
    for i in range(n + 1):
        for z in zs:
            x, h, zz = at(i, z)
            verts += [(x, -h, zz), (x, h, zz)]
    w = 2 * (levels + 1)
    for i in range(n):
        for j in range(levels):
            a, b = i * w + 2 * j, (i + 1) * w + 2 * j
            faces += [(a, b, b + 2, a + 2), (b + 1, a + 1, a + 3, b + 3)]
            index += [j, j]
    for j in range(levels):                                 # the stern
        faces.append((2 * j + 1, 2 * j, 2 * j + 2, 2 * j + 3)); index.append(j)
    mesh("hull", verts, faces, [M(c, "planks", 0.6, 1.2) for _, c in bands], root, index)
    dz = zs[-2]
    dv = [at(i, dz) for i in range(n + 1)]
    mesh("deck", [(x, -h * .98, z) for x, h, z in dv] + [(x, h * .98, z) for x, h, z in dv],
         [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], [M(deck_col, "planks", 0.8, 1.5)], root)
    return at, zs


def sail(root, x, z0, z1, w0, w1, yaw, belly, mat):
    """A square sail, bellied before the wind."""
    nx, nz, v, f = 8, 6, [], []
    c, s = math.cos(yaw), math.sin(yaw)
    for j in range(nz + 1):
        q = j / nz
        for i in range(nx + 1):
            p = i / nx - 0.5
            y = p * (w0 + (w1 - w0) * q)
            d = belly * math.sin(math.pi * min(1, q * 0.9 + 0.05)) * (1 - (2 * p) ** 2 * 0.75)
            v.append((x + d * c - y * s, d * s + y * c, z0 + (z1 - z0) * q + (0.25 * belly * (1 - (2 * p) ** 2) if j == 0 else 0)))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            f.append((a, a + 1, a + nx + 2, a + nx + 1))
    mesh("sail", v, f, [mat], root, smooth=True)


def rod(root, a, b, r, mat, name="rope"):
    a, b = Vector(a), Vector(b)
    d = b - a
    o = part("cyl", (r, d.length), tuple((a + b) / 2), mat, None, name=name, segments=6)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = d.to_track_quat("Z", "Y")
    o.parent = root


def tricolour(root, x, z, side, s=1.0):
    fw, fh = 1.7 * s, 1.05 * s
    if side == "fr":
        for i, c in enumerate(("#23418f", "#f0ece0", "#b8292d")):
            part("box", (fw / 3, 0.04, fh), (x - fw / 6 - i * fw / 3, 0.0, z), M(c, "cloth", 0.9), root, name="flag")
    else:
        part("box", (fw, 0.04, fh), (x - fw / 2, 0, z), M("#b8292d", "cloth", 0.9), root, name="flag")
        part("box", (fw * .45, 0.06, fh * .5), (x - fw * .225, 0, z + fh * .25), M("#23366f", "cloth", 0.9), root, name="flag")
        part("box", (fw * .45, 0.08, fh * .14), (x - fw * .225, 0, z + fh * .25), M("#f0ece0", "cloth", 0.9), root, name="flag")
        part("box", (fw * .09, 0.08, fh * .5), (x - fw * .225, 0, z + fh * .25), M("#f0ece0", "cloth", 0.9), root, name="flag")


def ship(root, kind, side, sailing):
    big = kind == "frigate"
    L, B, H = (14.0, 3.7, 2.7) if big else (10.4, 3.2, 2.0)
    band = ("#c9a24a" if side == "br" else "#a8552e") if big else ("#8a6a42" if side == "br" else "#9b7a4a")
    dark = "#23221f" if big else "#3a3128"
    bands = [(0.12, "#5c4a34"), (0.42, dark), (0.66, band), (0.82, dark), (1.0, "#4a3a28")]
    at, zs = hull(root, L, B, H, bands, "#b59a6b")
    wood, tar, rope = M("#7a5a36", "bark", 0.7), M("#1d1b18", "plain", 0.8), M("#4b3f2f", "plain", 0.9)
    canvas = M("#e4dabd" if side == "fr" else "#ece4cc", "cloth", 0.95, 0.5)
    deck = zs[-2]
    if big:                                                 # gun ports, lids up, muzzles out
        for i in range(6):
            t = 0.2 + i * 0.115
            for s in (-1, 1):
                x, h, z = at(round(t * 28), 0.54 * H)
                part("box", (0.42, 0.06, 0.36), (x, s * (h + 0.0), z), tar, root, name="port")
                part("box", (0.44, 0.3, 0.05), (x, s * (h + 0.14), z + 0.24), M("#7c2b22", "plain", 0.7), root, (s * 25, 0, 0), name="lid")
                part("cyl", (0.09, 0.55, 0.075), (x, s * (h + 0.2), z), tar, root, (90, 0, 0), name="gun", segments=10)
    # Quarterdeck and forecastle, hatches, the ship's boat amidships.
    part("box", (L * .24, B * .74, .1), (-L * .36, 0, H * 1.06), M("#b59a6b", "planks", 0.8, 1.5), root, name="quarterdeck")
    part("box", (L * .24, B * .7, H * .2), (-L * .36, 0, H * .95), M("#5b4630", "planks"), root, name="bulkhead")
    part("box", (.9, .9, .22), (L * .06, 0, deck + .3), M("#4a3a28", "planks"), root, name="hatch")
    part("ball", (0.5, 1.9, .75, .55), (-L * .05, 0, deck + .45), M("#8a4a34" if side == "fr" else "#d8d0bc", "planks", .8), root, name="boat", segments=14)
    for s in (-1, 1):
        part("box", (L * .2, .07, .3), (-L * .37, s * B * .36, H * 1.24), wood, root, name="rail")
    for y in (-.3 * B, 0, .3 * B):                          # stern windows
        part("box", (.06, B * .2, H * .2), (-L / 2 - .1, y, H * .78), M("#d9c48a", "plain", .3), root, name="window")
    # Masts: lower, top and topgallant; yards braced a little round.
    masts = [(L * .29, .92), (-L * .03, 1.0), (-L * .33, .8)] if big else [(L * .22, .95), (-L * .16, 1.0)]
    top = 13.6 if big else 10.8
    yaw = math.radians(16)
    for m, (x, k) in enumerate(masts):
        h = top * k
        part("cyl", (.19 * k, h, .07), (x, 0, H * .7 + h / 2), wood, root, name="mast", segments=10)
        part("cyl", (.5 * k, .12), (x, 0, H * .7 + h * .46), tar, root, name="top", segments=10)
        rows = [(.12, .43, 5.6, 4.9), (.47, .74, 4.7, 3.7), (.77, .94, 3.5, 2.5)] if big else [(.14, .47, 4.9, 4.2), (.51, .82, 4.0, 3.0)]
        for z0, z1, w0, w1 in rows:
            zy = H * .7 + h * z1
            wide = w1 * k + .5
            o = part("cyl", (.075, wide), (x + .16, 0, zy), wood, root, (90, 0, math.degrees(yaw)), name="yard", segments=8)
            if sailing:
                sail(root, x + .2, H * .7 + h * z0, zy, w0 * k, w1 * k, yaw, .75 * k, canvas)
            else:
                part("ball", (.17, .9, wide * 2.6, .85), (x + .2, 0, zy + .05), canvas, root, (0, 0, math.degrees(yaw)), name="furled", segments=12)
        for s in (-1, 1):                                   # shrouds with ratlines
            for d in (-.55, -.15, .25):
                rod(root, (x + d - .2, s * B * .46, H * .92), (x, s * .1, H * .7 + h * .46), .028, rope)
            for j in range(5):
                q = (j + 1) / 6.5
                rod(root, (x - .75 * (1 - q), s * (B * .46 * (1 - q) + .1 * q), H * .92 + (h * .46 - H * .22) * q), (x + .05 * (1 - q), s * (B * .46 * (1 - q) + .1 * q), H * .92 + (h * .46 - H * .22) * q), .018, rope)
        part("box", (.9, .03, .16), (x - .5, 0, H * .7 + h + .1), M("#23418f" if side == "fr" else "#b8292d", "cloth"), root, name="pennant")
    # Bowsprit, stays and jibs; the spanker behind; the ensign at the stern.
    tip = (L * .5 + L * .2, 0, H * 1.75)
    rod(root, (L * .42, 0, H * 1.02), tip, .1, wood, "bowsprit")
    fx, fk = masts[0]
    for q, z in ((1.0, .8), (.55, .5)):
        a = Vector((L * .42, 0, H * 1.02)).lerp(Vector(tip), q)
        b = Vector((fx + .1, 0, H * .7 + top * fk * z))
        rod(root, a, b, .024, rope)
        if sailing:
            c = Vector((fx + .9 + q * .6, .75, H * 1.35))
            mesh("jib", [tuple(a.lerp(b, .06)), tuple(a.lerp(b, .9)), tuple(c), tuple((a.lerp(b, .5) + c) / 2 + Vector((0, .3, 0)))],
                 [(0, 1, 3), (1, 2, 3), (2, 0, 3)], [canvas], root)
    x, k = masts[-1]
    rod(root, (x, 0, H * 1.35), (-L * .56, 0, H * 1.5), .07, wood, "boom")
    if sailing:
        z = H * .7 + top * k * .42
        rod(root, (x, 0, z - .4), (-L * .5, 0, z + .5), .055, wood, "gaff")
        mesh("spanker", [(x, 0, H * 1.45), (-L * .54, .25, H * 1.6), (-L * .49, .15, z + .4), (x, 0, z - .45)], [(0, 1, 2, 3)], [canvas], root)
    rod(root, (-L * .52, 0, H * 1.0), (-L * .56, 0, H * 1.0 + 2.7), .045, wood, "staff")
    tricolour(root, -L * .565, H * 1.0 + 2.15, side, 1.15 if big else 1.0)
    # A few of the crew.
    coat = "#2c3f6e" if side == "fr" else "#39465e"
    for x, y in ((-L * .4, .35), (-L * .3, -.5), (L * .1, .9), (L * .16, -.8), (L * .3, .3)):
        z = H * 1.1 if x < -L * .25 else deck
        part("cyl", (.17, .95, .13), (x, y, z + .5), M(coat, "cloth"), root, name="man", segments=8)
        part("ball", (.13,), (x, y, z + 1.1), M("#c99b78", "skin"), root, name="head", segments=8)


def boat(root, side):
    """A longboat with six at the oars."""
    wood = M("#8a5a38" if side == "fr" else "#6f6a5c", "planks", .8)
    # Two skins, so that she is solid seen from either side: planking outside, and inside a floor above the keel.
    n, dark = 14, M("#5f3f28" if side == "fr" else "#4d4a42", "planks", .8)
    for skin, inset, floor, m in (("hull", 0, 0, wood), ("lining", .09, .2, dark)):
        v, f = [], []
        for i in range(n + 1):
            t = i / n
            w = .74 * max(.04, math.sin(math.pi * min(1, t * .85 + .12))) ** .6 - inset
            x, rim = (-2.1 + 4.2 * t) * (1 - inset / 2.1), .52 + .5 * abs(t - .5) ** 2
            v += [(x, -max(.02, w * .7), floor), (x, -max(.03, w), rim), (x, max(.03, w), rim), (x, max(.02, w * .7), floor)]
        for i in range(n):
            a, b = 4 * i, 4 * i + 4
            f += [(a, b, b + 1, a + 1), (b + 3, a + 3, a + 2, b + 2), (a, a + 3, b + 3, b)]
        f += [(0, 1, 2, 3), (4 * n + 3, 4 * n + 2, 4 * n + 1, 4 * n)]
        if inset: f = [tuple(reversed(q)) for q in f]
        mesh(skin, v, f, [m], root)
    rim = M("#a87a50" if side == "fr" else "#8c8674", "planks", .8)
    for s in (-1, 1):
        for i in range(n):
            p = []
            for t in (i / n, (i + 1) / n):
                w = .74 * max(.04, math.sin(math.pi * min(1, t * .85 + .12))) ** .6
                p.append((-2.1 + 4.2 * t, s * w, .54 + .5 * abs(t - .5) ** 2))
            rod(root, p[0], p[1], .045, rim)
    for x in (-1.25, -.25, .75):
        part("box", (.24, 1.3, .06), (x, 0, .42), rim, root, name="thwart")
    coat = "#2c3f6e" if side == "fr" else "#a5322c"
    for i in range(3):
        for s in (-1, 1):
            x = -1.1 + i * 1.0
            part("cyl", (.19, .75, .15), (x, s * .32, .62), M(coat, "cloth"), root, name="man", segments=8)
            part("ball", (.14,), (x, s * .32, 1.12), M("#c99b78", "skin"), root, name="head", segments=8)
            rod(root, (x + .1, s * .35, .75), (x - .35, s * 1.9, .05), .035, M("#b99a68", "bark"), "oar")


def jetty(root):
    """A timber pier running out along +x from the harbour, with bollards, crates and a hoist."""
    plank, post = M("#8f7a58", "planks", .85, 1.4), M("#54432f", "bark", .9)
    part("box", (9.6, 2.2, .14), (4.3, 0, .75), plank, root, name="deck")
    for i in range(6):
        for s in (-1, 1):
            part("cyl", (.14, 1.5), (.2 + i * 1.75, s * 1.0, .45), post, root, name="post", segments=8)
    part("box", (2.0, 4.6, .14), (9.0, 0, .75), plank, root, name="head")
    for s in (-1, 1):
        part("cyl", (.15, 1.5), (9.8, s * 2.1, .5), post, root, name="post", segments=8)
        part("cyl", (.15, .5), (8.4, s * 2.0, 1.05), M("#2a2723", "plain"), root, name="bollard", segments=10)
    part("cyl", (.11, 3.4, .08), (6.4, .8, 2.4), post, root, name="hoist", segments=8)
    rod(root, (6.4, .8, 3.6), (7.7, -.7, 4.2), .07, post)
    rod(root, (7.7, -.7, 4.2), (7.7, -.7, 1.7), .02, M("#4b3f2f"))
    for x, y, s in ((7.7, -.7, .75), (3.2, .6, .7), (3.9, .65, .55), (3.4, .62, .5)):
        part("box", (s, s, s), (x, y, .82 + s / 2 + (.7 if s == .5 else 0)), M("#9a7a4c", "planks"), root, name="crate")
    for x, y in ((2.1, -.7), (2.7, -.75)):
        part("cyl", (.27, .75), (x, y, 1.2), M("#6d4d30", "planks"), root, name="barrel", segments=12)


SHEETS = {f"{k}_{s}_{'sail' if w else 'furled'}": (lambda r, k=k, s=s, w=w: ship(r, k, s, w)) for k in ("transport", "frigate") for s in ("fr", "br") for w in (True, False)}
SHEETS.update({f"boat_{s}": (lambda r, s=s: boat(r, s)) for s in ("fr", "br")})
SHEETS["jetty"] = jetty


def render(name, out, step=1):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(SAMPLES)
    root = empty("root")
    SHEETS[name](root)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in bpy.context.scene.objects if o.type == "MESH" for c in o.bound_box]
    r = max(math.hypot(p.x, p.y) for p in pts)
    # One frame that holds every heading.
    x0 = y0 = 1e9
    x1 = y1 = -1e9
    for d in range(DIRS):
        a = -d * 2 * math.pi / DIRS
        c, s = math.cos(a), math.sin(a)
        for p in pts:
            q = Vector((p.x * c - p.y * s, p.x * s + p.y * c, max(0, p.z)))
            x0, x1 = min(x0, q.dot(RIGHT)), max(x1, q.dot(RIGHT))
            y0, y1 = min(y0, screen_up(q)), max(y1, screen_up(q))
    w, h = math.ceil((x1 - x0) * PPM) + 6, math.ceil((y1 - y0) * PPM) + 6
    pivot = (round(-x0 * PPM) + 3, round(y1 * PPM) + 3)
    # What lies under water is not drawn.
    sea = part("box", (r * 4, r * 4, .02), (0, 0, -.01), M("#335f70"), None, name="sea")
    sea.is_holdout = True
    camera(w, h, PPM, pivot)
    sheet = Image.new("RGBA", (w * 4, h * 4))
    tmp = Path(out) / f".{name}.png"
    for d in range(0, DIRS, step):
        # Screen axes: the world of the game has y down, Blender's y up; RIGHT and up make up the turn.
        root.rotation_euler = (0, 0, HEAD - d * 2 * math.pi / DIRS)
        bpy.context.scene.render.filepath = str(tmp)
        bpy.ops.render.render(write_still=True)
        sheet.paste(Image.open(tmp), (d % 4 * w, d // 4 * h))
    tmp.unlink(missing_ok=True)
    sheet.save(Path(out) / f"{name}.webp", quality=80, method=6)
    return {"w": w, "h": h, "x": pivot[0], "y": pivot[1]}


# Heading 0 looks along the screen's x axis.
HEAD = math.atan2(RIGHT.y, RIGHT.x)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="graphics-lab/assets/iso/ships")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--step", type=int, default=1)
    args = ap.parse_args(sys.argv[1:])
    Path(args.out).mkdir(parents=True, exist_ok=True)
    for n in args.only or SHEETS:
        info = render(n, args.out, args.step)
        (Path(args.out) / f"{n}.json").write_text(json.dumps(info))
        print(n, info, flush=True)
