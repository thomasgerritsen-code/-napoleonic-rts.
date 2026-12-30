#!/usr/bin/env python3
"""Render the small wildlife of the land (wild-land-v1.js) into one sheet: fox, wild boar and their
striped young, white stork, mallards and pheasant. Same camera, sun and scale as the soldiers.
Every frame is trimmed to what it shows and packed; wild.json gives [x, y, w, h, dx, dy] with
(dx, dy) from the feet, in pixels of the soldier sprites.

  python scripts/render-iso-wildland.py --raw /tmp/wild            # renders what is missing, packs all
"""
import argparse
import importlib.util
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from iso_blender_common import SPRITE_PX_PER_M, camera, empty, material, part, setup_render, shadow_catcher  # noqa: E402

_spec = importlib.util.spec_from_file_location("iso_wildlife", HERE / "render-iso-wildlife.py")
wild = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(wild)
rad, tau = math.radians, math.tau


def fur(c, pattern="skin", rough=.85):
    return material(c, rough, pattern=pattern)


def rot(obj, x=0, y=0, z=0):
    obj.rotation_euler = Euler((rad(x), rad(y), rad(z)))


def legs4(body, coat, foot, x, y, up, low, r):
    out = {}
    for key, (lx, ly) in {"FR": (x, y), "FL": (-x, y), "HR": (x, -y), "HL": (-x, -y)}.items():
        hip = empty("hip" + key, body, (lx, ly, -.03))
        part("cyl", (r * (1 if key[0] == "F" else 1.35), up, r * .75), (0, 0, -up / 2), coat, hip, name="upper", segments=8)
        knee = empty("knee" + key, hip, (0, 0, -up))
        part("cyl", (r * .7, low, r * .6), (0, 0, -low / 2), foot, knee, name="lower", segments=8)
        out[key] = (hip, knee)
    return out


def build_fox():
    red, white, dark = fur("#8e4a22"), fur("#e2d6c0"), fur("#2b1c14")
    root = empty("root")
    body = empty("body", root, (0, 0, .36))
    part("ball", (.125, .85, 1.95, 1.02), (0, 0, .02), red, body, name="barrel", segments=18)
    part("ball", (.1, .9, 1.2, 1.15), (0, .16, .02), red, body, name="chest", segments=14)
    part("ball", (.08, .9, 1.4, .8), (0, .17, -.05), white, body, name="bib", segments=12)
    tail = empty("tail", body, (0, -.24, .04), (108, 0, 0))
    part("ball", (.07, 1, 1, 3.1), (0, 0, .2), red, tail, name="brush", segments=14)
    part("ball", (.055, 1, 1, 1.5), (0, 0, .4), white, tail, name="tip", segments=12)
    neck = empty("neck", body, (0, .24, .06), (-45, 0, 0))
    part("cyl", (.07, .16, .055), (0, 0, .07), red, neck, name="neckmesh", segments=12)
    head = empty("head", neck, (0, 0, .17), (-55, 0, 0))
    part("ball", (.07, 1, 1, 1), (0, 0, .01), red, head, name="skull", segments=14)
    part("cyl", (.045, .15, .014), (0, -.012, .11), red, head, name="snout", segments=10)
    part("ball", (.045, 1, .6, 1.4), (0, -.035, .07), white, head, name="cheek", segments=10)
    part("ball", (.015,), (0, -.015, .19), dark, head, name="nose", segments=6)
    for x in (.045, -.045):
        part("cyl", (.032, .1, .003), (x, .07, -.01), dark, head, rot=(-80, x * 200, 0), name="ear", segments=6)
    return {"root": root, "body": body, "neck": neck, "head": head, "tail": tail, "h": .36, "n": -45, "hd": -55, "tl": 108, "eat": (-118, -15),
            "legs": legs4(body, red, dark, .055, .2, .16, .17, .032)}


def build_boar(young=False):
    coat = fur("#8a6239" if young else "#4a3c30", "cloth", .95)
    dark = fur("#5a4028" if young else "#2a221c", "cloth", .95)
    snout, tusk = fur("#6d5648"), fur("#e8dfc6", "plain", .5)
    root = empty("root")
    k = .5 if young else 1
    body = empty("body", root, (0, 0, .5 * k))
    part("ball", (.24 * k, .82, 2.05, 1.05), (0, 0, .06 * k), coat, body, name="barrel", segments=20)
    part("ball", (.23 * k, .85, 1.1, 1.2), (0, .2 * k, .1 * k), coat, body, name="shoulder", segments=16)
    if young:
        for x in (.055, -.055, .1, -.1):
            part("ball", (.014, 1, 12, 1), (x * .9, 0, .125 - abs(x) * .45), fur("#e3c893"), body, name="stripe", segments=8)
    else:
        part("ball", (.05, .5, 7, 1.5), (0, .05, .3), dark, body, name="mane", segments=10)
    tail = empty("tail", body, (0, -.46 * k, .12 * k), (165, 0, 0))
    part("cyl", (.016 * k, .24 * k, .008 * k), (0, 0, .12 * k), dark, tail, name="tailmesh", segments=6)
    neck = empty("neck", body, (0, .4 * k, .1 * k), (-85, 0, 0))
    part("cyl", (.19 * k, .22 * k, .14 * k), (0, 0, .06 * k), coat, neck, name="neckmesh", segments=14)
    head = empty("head", neck, (0, 0, .2 * k), (-25, 0, 0))
    part("cyl", (.14 * k, .36 * k, .055 * k), (0, 0, .13 * k), coat, head, name="face", segments=14)
    part("cyl", (.055 * k, .04 * k, .055 * k), (0, 0, .32 * k), snout, head, name="disc", segments=12)
    for x in (.085 * k, -.085 * k):
        part("cyl", (.055 * k, .15 * k, .004), (x, .1 * k, .0), dark, head, rot=(-70, x * 130 / k, 0), name="ear", segments=6)
        if not young:
            part("cyl", (.014, .1, .004), (x * .75, -.0, .26), tusk, head, rot=(-75, x * 200, 0), name="tusk", segments=6)
    return {"root": root, "body": body, "neck": neck, "head": head, "tail": tail, "h": .5 * k, "n": -85, "hd": -25, "tl": 165, "eat": (-112, -22),
            "legs": legs4(body, coat, dark, .11 * k, .27 * k, .22 * k, .24 * k, .055 * k)}


def pose4(rig, state, f, n):
    t = f / max(1, n)
    neck, head, tail, z, pitch = rig["n"], rig["hd"], rig["tl"], rig["h"], 0
    for key in rig["legs"]:
        wild.leg(rig, key, 0, 0)
    if state == "eat":
        neck, head = rig["eat"][0] - 5 * f, rig["eat"][1] + 6 * f
        wild.leg(rig, "FR", 12, -8)
    elif state == "walk":
        for key, ph in {"HL": 0, "FL": .25, "HR": .5, "FR": .75}.items():
            a = (t + ph) * tau
            wild.leg(rig, key, 24 * math.sin(a), (-32 if key[0] == "F" else 32) * max(0, math.cos(a)))
        neck -= 4 * math.sin(t * tau * 2)
    elif state == "run":
        reach = math.sin(t * tau + .5)
        for key in rig["legs"]:
            fore = key[0] == "F"
            wild.leg(rig, key, (42 if fore else -42) * reach + (12 if fore else -12) * math.cos(t * tau), (-60 if fore else 60) * max(0, -reach))
        pitch, z, tail = -8 * reach, z * (1 + .25 * max(0, math.sin(t * tau + 1))), min(tail, 98)
    rig["body"].location = (0, 0, z)
    rot(rig["body"], pitch), rot(rig["neck"], neck), rot(rig["head"], head), rot(rig["tail"], tail)


BIRDS = {
    # leg length, body radius, neck length, beak length, wing (half span, chord), tail length; colours
    "stork": dict(leg=.52, r=.13, long=1.75, neck=.36, beak=.24, wing=(.82, .3), tail=.14, body="#efece2", head="#efece2", back="#efece2", wingc="#efece2", tip="#1f1d1c", beakc="#c4391f", legc="#c4391f"),
    "drake": dict(leg=.05, r=.095, long=1.8, neck=.13, beak=.07, wing=(.4, .15), tail=.09, body="#b9b6ae", head="#1f5b3c", back="#8a7c69", wingc="#8f8a80", tip="#5a544b", beakc="#d8b43a", legc="#d9822b", chest="#5e3826"),
    "duck": dict(leg=.05, r=.09, long=1.8, neck=.12, beak=.07, wing=(.38, .15), tail=.08, body="#8d6d4a", head="#8a6c4b", back="#6d5338", wingc="#80634a", tip="#4a3a2a", beakc="#b8792f", legc="#d9822b"),
    "pheasant": dict(leg=.16, r=.1, long=1.75, neck=.16, beak=.045, wing=(.36, .17), tail=.5, body="#a4531f", head="#1c4a46", back="#8c4a22", wingc="#9b6a3a", tip="#6b4a2c", beakc="#d8cfae", legc="#7c7466", ring=True),
}


def build_bird(kind):
    b = BIRDS[kind]
    c = {k: fur(v, "plain" if k in ("beakc", "legc") else "skin", .7) for k, v in b.items() if isinstance(v, str)}
    root = empty("root")
    h = b["leg"] + b["r"] * .8
    body = empty("body", root, (0, 0, h))
    r = b["r"]
    part("ball", (r, .9, b["long"], .95), (0, 0, 0), c["body"], body, name="barrel", segments=18)
    if "chest" in c:
        part("ball", (r * .85, .95, 1, .95), (0, r * .95, .01), c["chest"], body, name="chest", segments=14)
    part("ball", (r * .85, .95, b["long"], .7), (0, -r * .25, r * .4), c["back"], body, name="back", segments=16)
    tail = empty("tail", body, (0, -r * b["long"] * .8, r * .15), (100, 0, 0))
    part("ball", (b["tail"] * .5, .28 if kind == "pheasant" else .6, .1 if kind == "pheasant" else .25, 1), (0, 0, b["tail"] * .45), c["tip"] if kind == "stork" else c["back"], tail, name="tailmesh", segments=10)
    neck = empty("neck", body, (0, r * b["long"] * .72, r * .3), (-20, 0, 0))
    part("cyl", (r * .48, b["neck"], r * .3), (0, 0, b["neck"] / 2), c["head"], neck, name="neckmesh", segments=12)
    if b.get("ring") or kind == "drake":
        part("cyl", (r * .44, .02, r * .42), (0, 0, b["neck"] * .35), fur("#f0ece0"), neck, name="ring", segments=12)
    head = empty("head", neck, (0, 0, b["neck"]), (-75, 0, 0))
    q = r * (.5 if kind == "stork" else .58)
    part("ball", (q, .95, .95, 1.2), (0, 0, 0), c["head"], head, name="skull", segments=12)
    part("cyl", (q * .45, b["beak"], q * (.1 if kind in ("stork", "pheasant") else .4)), (0, -q * .1, q + b["beak"] / 2), c["beakc"], head, name="beak", segments=8)
    if kind == "pheasant":
        part("ball", (q * .55, 2.1, .7, .8), (0, 0, q * .5), fur("#b3241c"), head, name="wattle", segments=8)
    wings, folded, span, chord = [], [], *b["wing"]
    for s in (1, -1):
        f = part("ball", (r * .62, .32, b["long"] * 1.25, .85), (s * r * .72, -r * .35, r * .2), c["wingc"], body, name="fold", segments=12)
        g = part("ball", (r * .4, .4, b["long"] * 1.05, .7), (s * r * .7, -r * 1.05, r * .1), c["tip"], body, name="foldtip", segments=10)
        folded += [f, g]
        w = empty("wing", body, (s * r * .5, r * .2, r * .4))
        o = empty("outer", w, (s * span * .5, 0, 0))
        spread = [part("ball", (span * .29, 1, chord / span / .58, .07), (s * span * .25, 0, 0), c["wingc"], w, name="inner", segments=14),
                  part("ball", (span * .29, 1, chord / span / .62, .06), (s * span * .24, -chord * .08, 0), c["tip"], o, name="hand", segments=14)]
        wings.append((s, w, o, spread))
    legs = []
    for s in (1, -1):
        hip = empty("hip", body, (s * r * .4, 0, -r * .6))
        ln = h - r * .6
        part("cyl", (max(.009, r * .1), ln, max(.008, r * .08)), (0, 0, -ln / 2), c["legc"], hip, name="leg", segments=6)
        part("ball", (r * .22, .9, 1.4, .2), (0, r * .15, -ln + .008), c["legc"], hip, name="foot", segments=6)
        legs.append(hip)
    return {"root": root, "body": body, "neck": neck, "head": head, "tail": tail, "wings": wings, "folded": folded, "legs": legs, "h": h, "kind": kind, "r": r}


def pose_bird(rig, state, f, n):
    fly, kind, t = state == "fly", rig["kind"], f / max(1, n)
    z, pitch, neck, head, tail = rig["h"], 8, {"stork": -8}.get(kind, -22), {"stork": -88}.get(kind, -72), 100
    if kind == "stork":
        pitch = 18
    if kind == "pheasant":
        tail = 82
    for o in rig["folded"]:
        o.hide_render = fly
    for s, w, outer, spread in rig["wings"]:
        for o in spread:
            o.hide_render = not fly
        up = 42 * math.cos(t * tau)
        w.rotation_euler = Euler((0, rad(-s * up), 0))
        outer.rotation_euler = Euler((0, rad(-s * (up * .5 - 12 * math.sin(t * tau))), 0))
    for i, hip in enumerate(rig["legs"]):
        rot(hip, -85 if fly else (26 * math.sin((t + i / 2) * tau) if state == "walk" else 0) - pitch)
    if state == "eat":
        neck, head, pitch = (-128, -40, -16) if kind == "stork" else (-125, -35, -6)
        for hip in rig["legs"]:
            rot(hip, 0)
    if fly:
        neck, head, pitch, z = -82, -8, 0, z + .02 - .03 * math.cos(t * tau)
    if state in ("swim", "dabble"):
        z, pitch = rig["r"] * .35, 4
        for hip in rig["legs"]:
            hip.scale = (0, 0, 0)
        if state == "dabble":
            neck, head, pitch, tail = -120, -40, -28, 100
    rig["body"].location = (0, 0, z)
    rot(rig["body"], pitch), rot(rig["neck"], neck), rot(rig["head"], head), rot(rig["tail"], tail)


FOUR = [("stand", 1), ("eat", 2), ("walk", 4), ("run", 4)]
WATER = [("swim", 1), ("dabble", 1), ("fly", 4)]
KINDS = {"fox": (build_fox, pose4, FOUR), "boar": (build_boar, pose4, FOUR), "piglet": (lambda: build_boar(True), pose4, FOUR),
         "stork": (lambda: build_bird("stork"), pose_bird, [("stand", 1), ("eat", 2), ("walk", 4), ("fly", 4)]),
         "drake": (lambda: build_bird("drake"), pose_bird, WATER), "duck": (lambda: build_bird("duck"), pose_bird, WATER),
         "pheasant": (lambda: build_bird("pheasant"), pose_bird, [("stand", 1), ("eat", 1), ("walk", 2), ("fly", 4)])}
CELL, FOOT = 128, (64, 80)


def render(kind, raw, samples):
    build, pose, states = KINDS[kind]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(samples)
    camera(CELL * 2, CELL * 2, SPRITE_PX_PER_M * 2, (FOOT[0] * 2, FOOT[1] * 2))
    shadow_catcher("ground", [(1.3 * math.cos(a / 24 * tau), 1.3 * math.sin(a / 24 * tau)) for a in range(24)])
    rig = build()
    for d in range(8):
        turn = Euler((0, 0, rad(-45 * d - 90)))
        rig["root"].rotation_euler = turn
        for state, n in states:
            # A bird in the air or on the water has no shadow on the grass.
            bpy.data.objects["ground"].hide_render = state in ("fly", "swim", "dabble")
            for f in range(n):
                pose(rig, state, f, n)
                bpy.context.view_layer.update()
                bpy.context.scene.render.filepath = str(raw / f"{kind}_{state}_{d}_{f}.png")
                bpy.ops.render.render(write_still=True)


def pack(raw, out, scale, width):
    cells = []
    for kind, (_, _, states) in KINDS.items():
        for state, n in states:
            for d in range(8):
                for f in range(n):
                    im = Image.open(raw / f"{kind}_{state}_{d}_{f}.png").convert("RGBA").resize((round(CELL * scale),) * 2, Image.LANCZOS)
                    im.putalpha(im.getchannel("A").point(lambda v: 0 if v < 14 else v))
                    box = im.getbbox()
                    cells.append((kind, state, d, f, im.crop(box), box))
    order = sorted(cells, key=lambda c: -c[4].height)
    x, y, row, spots = 1, 1, 0, []
    for c in order:
        if x + c[4].width + 1 > width:
            x, y, row = 1, y + row + 1, 0
        spots.append((c, x, y))
        x, row = x + c[4].width + 1, max(row, c[4].height)
    sheet, kinds = Image.new("RGBA", (width, y + row + 1)), {}
    for (kind, state, d, f, im, box), x, y in spots:
        sheet.paste(im, (x, y))
        table = kinds.setdefault(kind, {}).setdefault(state, [[None] * dict(KINDS[kind][2])[state] for _ in range(8)])
        table[d][f] = [x, y, im.width, im.height, round(box[0] / scale - FOOT[0], 1), round(box[1] / scale - FOOT[1], 1)]
    out.mkdir(parents=True, exist_ok=True)
    sheet.save(out / "wild.webp", quality=86, method=6, alpha_quality=88)
    (out / "wild.json").write_text(json.dumps({"image": "wild.webp", "scale": scale, "source": "scripts/render-iso-wildland.py (Blender, original procedural models)", "kinds": kinds}, separators=(",", ":")) + "\n")
    print(sheet.size, (out / "wild.webp").stat().st_size)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", default="graphics-lab/assets/iso/wild")
    ap.add_argument("--samples", type=int, default=24)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--render-only", action="store_true")
    ap.add_argument("--scale", type=float, default=.75)
    ap.add_argument("--width", type=int, default=1024)
    a = ap.parse_args()
    raw = Path(a.raw).resolve()
    raw.mkdir(parents=True, exist_ok=True)
    for kind in a.only or [k for k in KINDS if not (raw / f"{k}_{KINDS[k][2][-1][0]}_7_{KINDS[k][2][-1][1] - 1}.png").exists()]:
        render(kind, raw, a.samples)
    if not a.render_only:
        pack(raw, Path(a.out).resolve(), a.scale, a.width)


if __name__ == "__main__":
    main()
