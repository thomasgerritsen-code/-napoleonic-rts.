#!/usr/bin/env python3
"""Render the isometric Blender infantry (Graphics Lab iso proof, v323 model).

Builds an original, script-generated 1809 line fusilier from primitives (no
third-party model), poses it per frame and renders 8 directions x (2 idle +
6 march + 2 aim + 3 fire + 4 reload + 3 x 4 fall) frames with the shared iso camera and sun (iso_blender_common.py).
The same rig produces the French and the British soldier; only uniform
details and colours differ.

Requires Blender's Python module (``pip install bpy``, Blender 5.x):
  python scripts/render-iso-infantry.py --side france --out art/frames/iso-proof
Then pack with scripts/pack-iso-atlas.py.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from iso_blender_common import (SPRITE_PX_PER_M, camera, empty, material, part,  # noqa: E402
                                screen_up, setup_render, shadow_catcher)
import iso_figure as fig  # noqa: E402
import iso_nations  # noqa: E402
from iso_figure import part  # noqa: E402  (its boxes are rounded)

FRAME_W, FRAME_H = 176, 128   # output cell, px (wide enough for a levelled musket)
PIVOT = (88, 108)             # feet on screen, px
DIRECTIONS = ["e", "se", "s", "sw", "w", "nw", "n", "ne"]  # clockwise on screen
STATES = [("idle", 2), ("march", 6), ("aim", 2), ("fire", 3), ("reload", 4),
          ("die", 4), ("diefwd", 4), ("dieside", 4),
          ("kaim", 2), ("kfire", 3), ("misfire", 3), ("charge", 6), ("thrust", 3),
          ("rout", 6), ("crawl", 4), ("cheer", 2),
          ("look", 4), ("adjust", 4), ("lean", 2),
          ("dig", 6), ("rest", 2), ("rfire", 3),
          ("limp", 6), ("hop", 6), ("knees", 6), ("drag", 6)]

PALETTES = {
    "france": {
        "coat": "#24315c", "lapel": "#ece8db", "collar": "#a62222", "cuff": "#a62222",
        "turnback": "#ece8db", "breeches": "#e0dbcb", "gaiter": "#1b1b1b", "strap": "#24315c",
        "shako": "#171717", "plate": "#c9a33c", "pompom": "#2f7d3a", "pack": "#86603c",
        "roll": "#4b5a73", "belt": "#f3f0e8", "button": "#d8b44a", "hair": "#4a3324",
    },
    "britain": {
        "coat": "#b3262b", "lapel": "#b3262b", "collar": "#e4d7a6", "cuff": "#e4d7a6",
        "turnback": "#f1ebdd", "breeches": "#8c9095", "gaiter": "#1b1b1b", "strap": "#b3262b",
        "shako": "#171717", "plate": "#c9a33c", "pompom": "#f1ebdd", "pack": "#272727",
        "roll": "#5b5f66", "belt": "#f3f0e8", "button": "#e9e6dc", "hair": "#6b4a2e",
    },
}
PALETTES.update(iso_nations.PALETTES)
COMMON = {"skin": "#d6a27c", "wood": "#6a4322", "steel": "#a8aeb3", "shoe": "#121212",
          "box": "#161616", "canvas": "#d9d1b8", "canteen": "#6f8197"}


# Three looks per nation so a regiment is not a row of clones: skin, hair,
# facial hair, height and the colour of the rolled blanket/greatcoat.
VARIANTS = {
    1: {},
    # Campaign overalls instead of breeches and gaiters, oilcloth shako cover.
    2: {"skin": "#bf8a62", "hair": "#1f1712", "roll": "#5d6a7e", "height": 0.96, "moustache": True,
        "breeches": "#8a8070", "gaiter": "#7d7465", "cover": True},
    # Brown blanket roll with a tin mess kettle on the pack.
    3: {"skin": "#e2b793", "hair": "#a5713a", "roll": "#6b5b47", "sideburns": True,
        "messtin": True},
    # Elite companies: grenadiers (French red epaulettes and plume, British
    # white plume and wings) and voltigeurs / the British light company.
    4: {"company": "grenadier", "moustache": True, "skin": "#c99470"},
    5: {"company": "light", "hair": "#3a2a1c"},
    # Nation-specific troops: the French Imperial Guard grenadier (bearskin with
    # the red top patch, red epaulettes) and the British 95th Rifles (rifle-green
    # jacket, black facings and belts, green tuft).
    6: {"france": {"company": "guard", "moustache": True, "skin": "#c4906c"},
        "britain": {"coat": "#24341f", "lapel": "#24341f", "collar": "#151515", "cuff": "#151515", "turnback": "#151515",
                    "strap": "#24341f", "belt": "#1a1a1a", "pompom": "#2f5a33", "button": "#1c1c1c", "plate": "#3a3a3a",
                    "breeches": "#24341f", "pack": "#1d1d1d", "sideburns": True}},
    # The sapper of the Guard: bearskin, full beard, white leather apron and an axe.
    7: {"france": {"company": "sapper", "beard": True, "hair": "#2a1d14", "skin": "#c99470"}},
}


def build_soldier(side: str, variant: int = 1) -> dict:
    look = dict(VARIANTS[variant])
    national = "france" in look or "britain" in look
    if national:
        look = dict(look.get(side, {}))
    if side in iso_nations.NEW and variant in iso_nations.LOOKS:
        look = dict(iso_nations.LOOKS[variant][side])
    if side == "britain" and "breeches" in look and not national:
        look.update(breeches="#5f646b", gaiter="#585d63")
    p = {**PALETTES[side], **COMMON, **({"skin": PALETTES[side]["skin"]} if "skin" in PALETTES[side] else {}), **{k: v for k, v in look.items() if isinstance(v, str) and k != "company"}}
    M = {k: material(v) for k, v in p.items()}
    M["skin"] = material(p["skin"], 0.6, pattern="skin")
    M["hair"] = material(p["hair"], 0.7, pattern="skin")
    M["steel"] = material(p["steel"], 0.32, 0.85, pattern="plain")
    M["plate"] = material(p["plate"], 0.3, 0.9, pattern="plain")
    M["button"] = material(p["button"], 0.35, 0.1 if side == "britain" else 0.7, pattern="plain")
    M["wood"] = material(p["wood"], 0.55, pattern="bark", scale=2.5)
    M["shoe"] = material(p["shoe"], 0.35, pattern="plain")
    M["box"] = material(p["box"], 0.4, pattern="plain")
    british = side == "britain"

    root = empty("root")
    root.scale = (look.get("height", 1.0),) * 3
    # The whole body topples about the feet through this pivot when hit.
    fall = empty("fall", root)
    hips = empty("hips", fall, (0, 0, 0.95))
    torso = empty("torso", hips)
    fig.loft("coat", fig.BODY, M["coat"], torso, sides=28, power=fig.SQUARE)
    if not british:
        # The plastron, broad on the chest and narrow at the waist, edged in the colour of the cuffs.
        cut = lambda v: 0.72 + 0.36 * v
        fig.patch("lapel", -0.108, 0.108, 0.165, 0.555, M["cuff"], torso, 0.005, shape=cut)
        fig.patch("lapel", -0.098, 0.098, 0.18, 0.548, M["lapel"], torso, 0.009, shape=cut)
        for col in (-1, 1):
            for i in range(6):
                z = 0.215 + i * 0.056
                part("ball", (0.0135,), fig.chest(col * 0.078 * cut((z - 0.18) / 0.37), z, 0.012), M["button"], torso, name="button", segments=8)
    else:
        for i in range(7):
            z = 0.14 + i * 0.058
            fig.patch("lace", -0.078, 0.078, z - 0.011, z + 0.011, M["turnback"], torso, 0.008, nz=1)
            for x in (0.078, -0.078):
                part("ball", (0.0125,), fig.chest(x, z, 0.01), M["button"], torso, name="button", segments=8)
    # The tails hang from the waist and spread a little, turned back in the facing colour.
    for x in (0.076, -0.076):
        fig.loft("tails", [(-0.31, 0.056, 0.014, -0.152), (-0.16, 0.074, 0.022, -0.138), (0.03, 0.078, 0.03, -0.096)], M["coat"], torso, sides=12, power=3, loc=(x, 0, 0))
        fig.loft("turnback", [(-0.312, 0.024, 0.008, -0.168), (-0.16, 0.022, 0.01, -0.158), (0.0, 0.008, 0.01, -0.124)], M["turnback"], torso, sides=10, power=3,
                 loc=(x * 1.12, 0, 0))
    fig.loft("waist", [(-0.12, 0.15, 0.115, -0.004), (-0.05, 0.162, 0.12, -0.002), (0.02, 0.15, 0.108, 0.0)], M["breeches"], torso, sides=20)
    # Shoulder straps (British: with white worsted tufts).
    for x in (0.135, -0.135):
        part("box", (0.11, 0.062, 0.02), (x, -0.004, 0.563), M["strap"], torso, rot=(0, 24 if x > 0 else -24, 0), name="strap")
        if british:
            part("ball", (0.036, 1.1, 1.3, 0.7), (x * 1.5, 0, 0.55), M["turnback"], torso, name="tuft")
    # White crossbelts on chest and back, with the belt plate where they cross.
    for s in (1, -1):
        for back in (False, True):
            fig.strap("belt", s * 0.115, 0.545, -s * 0.13, 0.02, 0.046, M["belt"], torso, 0.013 if s > 0 else 0.017, back)
    part("box", (0.052, 0.014, 0.062), fig.chest(0, 0.29, 0.022), M["plate"], torso, name="beltplate")
    part("box", (0.21, 0.085, 0.14), (0.1, -0.145, 0.0), M["box"], torso, name="cartridge")
    part("box", (0.22, 0.05, 0.075), (0.1, -0.17, 0.045), M["box"], torso, name="cartridge")
    part("ball", (0.02, 1, 0.4, 1), (0.1, -0.198, 0.02), M["plate"], torso, name="cartridge", segments=10)
    part("box", (0.15, 0.075, 0.18), (-0.19, 0.0, -0.05), M["canvas"], torso, name="haversack")
    part("box", (0.155, 0.08, 0.07), (-0.19, 0.0, 0.01), M["canvas"], torso, name="haversack")
    part("cyl", (0.018, 0.36, 0.014), (-0.2, -0.09, -0.12), M["box"], torso, rot=(14, -8, 0), name="scabbard")
    part("cyl", (0.02, 0.05, 0.016), (-0.176, -0.05, 0.08), M["plate"], torso, rot=(14, -8, 0), name="scabbard", segments=10)
    if british:
        part("cyl", (0.065, 0.05), (0.2, 0.02, -0.01), M["canteen"], torso, rot=(0, 90, 0), name="canteen")
        part("cyl", (0.067, 0.012), (0.2, 0.02, -0.01), M["steel"], torso, rot=(0, 90, 0), name="canteen")
    part("box", (0.31, 0.14, 0.3), (0, -0.2, 0.36), M["pack"], torso, name="pack")
    part("box", (0.318, 0.05, 0.2), (0, -0.258, 0.41), M["pack"], torso, name="pack")
    for x in (0.1, -0.1):
        part("box", (0.028, 0.014, 0.3), (x, -0.284, 0.37), M["belt"], torso, name="packstrap")
        part("box", (0.03, 0.016, 0.03), (x, -0.29, 0.3), M["plate"], torso, name="packstrap")
        part("cyl", (0.068, 0.022), (x, -0.185, 0.572), M["belt"], torso, rot=(0, 90, 0), name="roll")
    part("cyl", (0.062, 0.35), (0, -0.185, 0.572), M["roll"], torso, rot=(0, 90, 0), name="roll")
    for x in (0.176, -0.176):
        part("cyl", (0.036, 0.004), (x, -0.185, 0.572), M["pack"], torso, rot=(0, 90, 0), name="roll")
    if look.get("messtin"):
        part("cyl", (0.07, 0.09), (0, -0.2, 0.67), material("#c9ccc8", 0.3, 0.8, pattern="plain"), torso, name="messtin")
    fig.loft("collar", [(0.555, 0.09, 0.088, -0.004), (0.6, 0.079, 0.08, 0.0), (0.648, 0.076, 0.077, 0.004)], M["collar"], torso, sides=20)
    part("cyl", (0.06, 0.05), (0, 0.004, 0.648), M["box"], torso, name="stock")

    head = empty("head", torso, (0, 0, 0.72))
    fig.face(M["skin"], M["hair"], head)
    if look.get("moustache"):
        for x in (0.02, -0.02):
            part("ball", (0.024, 1.25, 0.6, 0.45), (x, 0.108, -0.038), M["hair"], head, rot=(0, 16 if x > 0 else -16, 0), name="moustache", segments=8)
    if look.get("sideburns"):
        for x in (0.095, -0.095):
            part("box", (0.02, 0.05, 0.07), (x, 0.03, -0.02), M["hair"], head, name="sideburn")
    for x in (0.1, -0.1):
        part("ball", (0.022,), (x, 0, 0), M["skin"], head, name="ear", segments=8)
    company = look.get("company")
    if company:
        british_colours = {"grenadier": ("#f1ebdd", "#b3262b"), "light": ("#2f5a33", "#b3262b")}
        french_colours = {"grenadier": ("#b02a2e", "#b02a2e"), "light": ("#d9b43a", "#3e6b34"),
                          "guard": ("#b02a2e", "#b02a2e"), "sapper": ("#b02a2e", "#b02a2e")}
        plume, shoulder = (british_colours if british else french_colours)[company]
        pm, sm = material(plume, 0.8, pattern="cloth"), material(shoulder, 0.8, pattern="cloth")
        for x in (0.2, -0.2):
            if british:
                # Shoulder wings with white lace.
                part("box", (0.1, 0.16, 0.05), (x, 0, 0.56), sm, torso, name="wing")
                part("box", (0.1, 0.165, 0.012), (x, 0, 0.535), M["turnback"], torso, name="winglace")
            else:
                part("cyl", (0.08, 0.05, 0.1), (x, 0, 0.575), sm, torso, name="epaulette")
                for k in range(6):
                    a = k / 6 * math.tau
                    part("cyl", (0.012, 0.06), (x + math.cos(a) * 0.085, math.sin(a) * 0.085, 0.53), sm, torso,
                         name="fringe", segments=6)
        if company == "light" and not british:
            part("cyl", (0.08, 0.075), (0, 0, 0.6), material("#d9b43a", 0.8, pattern="cloth"), torso, name="collar")
    if look.get("beard"):
        part("ball", (0.075, 1.15, 0.8, 1.1), (0, 0.065, -0.07), M["hair"], head, name="beard")
        part("box", (0.08, 0.025, 0.018), (0, 0.105, -0.04), M["hair"], head, name="moustache")
    if company == "sapper":
        # White buff leather apron to the knees, and the felling axe on the back.
        leather = material("#e9e2cf", 0.7, pattern="cloth")
        part("box", (0.3, 0.02, 0.62), (0, 0.13, 0.02), leather, torso, name="apron")
        axe = empty("sapperaxe", torso, (0.05, -0.25, 0.22), (0, 20, 0))
        part("cyl", (0.02, 0.7), (0, 0, 0), M["wood"], axe, name="haft")
        part("box", (0.03, 0.17, 0.12), (0, 0.05, 0.31), M["steel"], axe, name="axehead")
        for x in (-0.04, 0.04):
            part("box", (0.012, 0.012, 0.09), (x, 0.15, 0.48), M["plate"], torso, rot=(0, 40 if x > 0 else -40, 0), name="badge")
    if company in ("guard", "sapper"):
        # Bearskin: a tall black fur cap with the red top patch and white cords,
        # a red plume on the left; no shako.
        fur = material("#141210", 0.95, pattern="cloth", scale=3)
        part("cyl", (0.108, 0.36, 0.126), (0, -0.01, 0.2), fur, head, name="bearskin", segments=20)
        part("ball", (0.126, 1, 1, 0.45), (0, -0.01, 0.38), fur, head, name="bearskintop")
        part("box", (0.09, 0.012, 0.09), (0, -0.115, 0.3), material("#b02a2e", 0.8, pattern="cloth"), head, rot=(0, 45, 0), name="patch")
        part("cyl", (0.028, 0.24, 0.036), (-0.1, 0.02, 0.36), pm, head, name="plume")
        part("box", (0.012, 0.012, 0.14), (0.07, 0.09, 0.2), M["belt"], head, rot=(0, 40, 0), name="cord")
    elif look.get("cover"):
        # Campaign oilcloth cover: glossy black, hides plate, cords and pompom.
        oil = material("#121212", 0.28, pattern="plain")
        part("cyl", (0.1, 0.21, 0.115), (0, 0, 0.165), oil, head, name="shako")
        part("cyl", (0.117, 0.02), (0, 0, 0.272), oil, head, name="lid")
        part("box", (0.13, 0.06, 0.014), (0, 0.1, 0.075), M["shako"], head, rot=(-12, 0, 0), name="visor")
    else:
        part("cyl", (0.097, 0.2, 0.112), (0, 0, 0.16), M["shako"], head, name="shako")
        part("cyl", (0.114, 0.02), (0, 0, 0.265), M["shako"], head, name="lid")
        part("box", (0.13, 0.06, 0.014), (0, 0.1, 0.075), M["shako"], head, rot=(-12, 0, 0), name="visor")
        part("box", (0.075, 0.012, 0.075), (0, 0.108, 0.16), M["plate"], head, rot=(0, 45, 0), name="plate")
        for x in (0.1, -0.1):
            part("box", (0.01, 0.03, 0.1), (x * 1.02, -0.005, 0.04), M["plate"], head, rot=(10, 0, 0), name="chinscale")
        if company:
            # Tall company plume instead of the fusilier pompom.
            part("cyl", (0.03, 0.2, 0.04), (0, 0.07, 0.36), pm, head, name="plume")
            if not british:
                part("box", (0.012, 0.012, 0.09), (0.06, 0.1, 0.12), pm, head, rot=(0, 40, 0), name="cord")
        elif british:
            part("cyl", (0.022, 0.13, 0.03), (-0.05, 0.08, 0.33), M["pompom"], head, name="plume")
            part("box", (0.16, 0.01, 0.025), (0, 0.11, 0.24), M["turnback"], head, name="band")
        else:
            part("ball", (0.038,), (0, 0.06, 0.3), M["pompom"], head, name="pompom")
            part("box", (0.012, 0.012, 0.09), (0.06, 0.1, 0.12), M["belt"], head, rot=(0, 40, 0), name="cord")

    joints = {}
    for sign, key in ((1, "R"), (-1, "L")):
        sh = empty("shoulder" + key, torso, (0.215 * sign, 0, 0.52))
        el = empty("elbow" + key, sh, (0, 0, -0.3))
        fig.sleeve(M["coat"], M["cuff"], M["skin"], sh, el, sign)
        th = empty("thigh" + key, hips, (0.095 * sign, 0, 0))
        kn = empty("knee" + key, th, (0, 0, -0.45))
        # Campaign overalls hang wide over the shoe; gaiters close round the calf.
        fig.leg(M["breeches"], M["gaiter"], M["shoe"], th, kn, 0.022 if look.get("cover") or side == "russia" else 0.0, M["button"], sign)
        joints[key] = (sh, el, th, kn)

    # Shouldered musket on the left: butt in the left hand, barrel past the shoulder.
    musket = empty("musket", torso, *CARRY)
    # Local +z runs to the muzzle and -y is the top of the barrel: butt, wrist and fore-end
    # in one curved stock, the hands at GRIP and FORE.
    fig.loft("butt", [(0.0, 0.021, 0.06, 0.048), (0.02, 0.023, 0.062, 0.046), (0.16, 0.021, 0.046, 0.03), (0.27, 0.018, 0.027, 0.014), (0.33, 0.018, 0.022, 0.008)],
             M["wood"], musket, sides=14, power=2.6)
    fig.loft("stock", [(0.32, 0.018, 0.022, 0.008), (0.38, 0.023, 0.028, 0.004), (0.5, 0.022, 0.026, 0.004), (0.58, 0.019, 0.02, 0.003), (1.22, 0.015, 0.016, 0.001)],
             M["wood"], musket, sides=14, power=2.4)
    part("box", (0.044, 0.122, 0.012), (0, 0.047, -0.003), M["steel"], musket, name="butt")
    part("cyl", (0.0125, 1.0, 0.0105), (0, BARREL, 0.88), M["steel"], musket, name="barrel")
    part("box", (0.012, 0.03, 0.1), (0.023, 0.0, 0.42), M["steel"], musket, name="lock")
    part("box", (0.012, 0.045, 0.014), (0.026, -0.03, 0.395), M["steel"], musket, rot=(-20, 0, 0), name="lock")
    part("box", (0.012, 0.03, 0.012), (0.026, -0.026, 0.45), M["steel"], musket, name="lock")
    for i in range(7):
        t = math.pi * i / 6
        part("cyl", (0.005, 0.022), (0, 0.028 + 0.026 * math.sin(t), 0.36 + 0.05 * math.cos(t)), M["plate"], musket, rot=(math.degrees(t) - 90, 0, 0), name="lock", segments=6)
    for z in (0.62, 0.9, 1.19):
        part("cyl", (0.022, 0.022), (0, -0.006, z), M["steel"], musket, name="band")
    part("box", (0.026, 0.012, 0.66), (0, 0.047, 0.6), M["belt"], musket, rot=(3, 0, 0), name="sling")
    part("cyl", (0.016, 0.07), (0, BARREL, 1.35), M["steel"], musket, name="bayonet")
    part("cyl", (0.01, 0.38, 0.0015), (0.024, BARREL, 1.53), M["steel"], musket, name="bayonet")
    # Ramrod drawn above the muzzle while loading; muzzle flash only on firing.
    ramrod = part("cyl", (0.007, 0.9), (0, BARREL, 1.75), M["steel"], musket, name="ramrod")
    flash = part("ball", (0.11, 1, 1, 1.9), (0, BARREL, MUZZLE_Z + 0.2), glow("#ffc45c", 7), musket, name="flash")
    flame = part("cyl", (0.06, 0.32, 0.0), (0, BARREL, MUZZLE_Z + 0.36), glow("#ff7f24", 6), musket, name="flame")
    pan = part("ball", (0.05,), (0.04, -0.03, 0.44), glow("#ffd27a", 6), musket, name="panflash")
    # Entrenching spade, held in both hands; only shown while digging.
    spade = empty("spade", hips)
    part("cyl", (0.017, 1.0), (0, 0, -0.1), M["wood"], spade, name="spadehaft")
    part("box", (0.1, 0.03, 0.04), (0, 0, 0.4), M["wood"], spade, name="spadegrip")
    part("box", (0.19, 0.022, 0.27), (0, 0, -0.72), M["steel"], spade, name="spadeblade")
    clod = part("ball", (0.12, 1, 0.7, 0.8), (0, 0.06, -0.74), material("#5a4630", 0.95, pattern="plain"), spade, name="clod")
    hide_render_tree(spade, True)
    rig = {"spade": spade, "clod": clod, "root": root, "fall": fall, "hips": hips, "torso": torso, "head": head, "joints": joints, "musket": musket,
            "ramrod": ramrod, "flash": [flash, flame], "pan": pan, "company": company}
    if side in iso_nations.NEW:
        iso_nations.dress(side, variant, rig)
    return rig


def glow(hex_color: str, strength: float):
    m = material(hex_color, 0.5, pattern="plain")
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Emission Color"].default_value = bsdf.inputs["Base Color"].default_value
    bsdf.inputs["Emission Strength"].default_value = strength
    return m


MUZZLE_Z = 1.375
BARREL = -0.02                                      # y of the barrel in the musket's own space
GRIP, FORE = 0.33, 0.6                              # the hands on the wrist of the stock and on the fore-end
# Where the musket is: (location, rotation in degrees). In the space of the torso ...
CARRY = ((-0.205, 0.165, -0.02), (7, -6, 0))        # butt in the left hand, the barrel resting on the shoulder
READY = ((0.03, 0.235, -0.12), (3, 0, 0))           # upright before the chest
SHOULDER = ((-0.1, 0.22, -0.09), (5, -4, 0))
# ... or, for hold(), in that of the hips, so that it points where he looks however he turns his body.
LOWER = ((0.14, 0.03, 0.27), (-62, 0, 0))
PRIME = ((0.12, 0.1, 0.04), (-50, 0, 0))            # half-cock at the waist
RAM = ((-0.02, 0.27, -0.93), (-7, 0, 0))            # butt on the ground, the muzzle before the chest
CHARGE = ((0.17, -0.12, 0.27), (-88, 0, 0))         # bayonet levelled at the hip
THRUST_BACK = ((0.18, -0.24, 0.3), (-88, 0, 0))
THRUST_OUT = ((0.14, 0.16, 0.36), (-92, 0, 0))


def reach(rig, key, target, pole):
    """Bend shoulder and elbow so that the hand closes round `target` (torso space), the elbow
    towards `pole`. The upper arm is 0.3 m and the hand sits 0.29 m from the elbow."""
    sh, el, _, _ = rig["joints"][key]
    a, b = 0.3, 0.29
    way = Vector(target) - sh.location
    d = min(max(way.length, 0.12), (a + b) * 0.998)
    if way.length > (a + b) * 1.03:
        print(f"reach: {key} hand {way.length - a - b:.3f} m short")
    bend = math.pi - math.acos(max(-1, min(1, (a * a + b * b - d * d) / (2 * a * b))))
    u = Vector((0, b * math.sin(bend), -a - b * math.cos(bend))).normalized()
    e = Vector((0, 0, -1))
    e = (e - e.dot(u) * u).normalized()
    big_u = way.normalized()
    p = Vector(pole)
    big_e = (p - p.dot(big_u) * big_u).normalized()
    here = Matrix((u, e, u.cross(e)))
    there = Matrix((big_u, big_e, big_u.cross(big_e))).transposed()
    sh.rotation_euler = (there @ here).to_euler()
    el.rotation_euler = Euler((bend, 0, 0))


def grip(rig, right=None, left=None, poles=((0.7, -0.6, -1), (-0.7, -0.3, -1))):
    """Lay the hands on the musket at those distances from the butt (None: that arm is free)."""
    if not rig.get("armed", True):
        return
    m = rig["musket"].matrix_basis
    for key, z, pole in (("R", right, poles[0]), ("L", left, poles[1])):
        if z is not None:
            reach(rig, key, m @ Vector((0, 0.028 if key == "L" and z < 0.9 else 0.01, z)), pole)


def hold(rig, musket, right=GRIP, left=FORE, lean=0.0, yaw=0.0, back=0.0):
    """The body leans (degrees, forward is negative) and turns (negative: left shoulder first); the
    musket keeps its place before the hips. musket "aim": butt in the shoulder, cheek on the stock."""
    torso, head = rig["torso"], rig["head"]
    torso.rotation_euler = Euler((math.radians(lean), 0, math.radians(yaw)))
    turn = torso.rotation_euler.to_matrix().to_4x4()
    if isinstance(musket[0], str):
        butt = turn @ Vector((0.135, 0.105 - back, 0.585))
        rot = musket[1]
    else:
        butt, rot = Vector(musket[0]), musket[1]
    there = Matrix.Translation(butt) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    rig["musket"].matrix_basis = turn.inverted() @ there
    grip(rig, right, left)
    look = Euler((math.radians(-3), math.radians(13 if isinstance(musket[0], str) else 0), 0)).to_matrix().to_4x4()
    face = turn.inverted() @ look
    head.rotation_euler = face.to_euler()
    if isinstance(musket[0], str):
        head.location = turn.inverted() @ (butt + Vector((-0.05, 0.13, 0.085)))


AIM = ("aim", (-90, 0, 0))
KICK = ("aim", (-84, 0, 0))
# Per state and frame: how hold() is called, the flash, and the ramrod's way down the barrel (None = stowed).
DRILL = {
    "aim": [(dict(musket=READY, right=GRIP, left=0.72, lean=-1), 0, None),
            (dict(musket=AIM, lean=-5, yaw=-40), 0, None)],
    # The big flash sits on fire frame 2: unit-animation-config's muzzleEvent.
    # Frame 1: priming powder flashes in the pan (flash code 3), then the shot.
    "fire": [(dict(musket=AIM, lean=-6, yaw=-40), 3, None),
             (dict(musket=KICK, lean=4, yaw=-42, back=0.03), 2, None),
             (dict(musket=LOWER, left=0.55, lean=-2, yaw=-28), 0, None)],
    "reload": [(dict(musket=PRIME, right=0.43, left=0.55, lean=-6, yaw=-26), 0, None),
               (dict(musket=RAM, right=1.62, left=1.12, lean=-4), 0, 0.0),
               (dict(musket=RAM, right=1.46, left=1.12, lean=-9), 0, -0.42),
               (dict(musket=SHOULDER, right=0.42, left=0.08, lean=-2), 0, None)],
}


# Three ways to fall, each four frames. Per frame: (tilt, twist fraction, lift,
# hips height, thigh, knee, right/left shoulder (x, y), elbow, torso lean,
# musket placement). "axis" is the topple axis (x: backwards/forwards, y: onto
# the right side) and "head" the ground angle the head ends up pointing to,
# relative to the facing; fall_twist() turns that so the body lies across the
# screen. Final poses keep the arms down: no corpse lies with its arms raised.
DEATHS = {
    "die": {"axis": "x", "head": 180, "frames": [   # shot in the chest, falls back
        (12, 0.0, 0.0, 0.95, 0, -4, (-40, 24), (20, -34), 34, -22, ((-0.24, 0.14, -0.1), (-46, -6, 0))),
        (16, 0.3, 0.0, 0.74, 34, -66, (4, 14), (8, -18), 22, 14, ((-0.2, 0.22, -0.3), (-62, 0, 10))),
        (54, 0.7, 0.04, 0.84, 18, -36, (62, 30), (46, -30), 30, 6, ((-0.3, 0.12, -0.38), (-100, 0, 30))),
        (86, 1.0, 0.16, 0.95, 4, -10, (14, 24), (10, -26), 18, 0, ((-0.44, 0.06, 0.5), (180, 0, 8))),
    ]},
    "diefwd": {"axis": "x", "head": 0, "frames": [    # doubles over, crumples on his face
        (-6, 0.0, 0.0, 0.93, 0, -10, (30, 10), (30, -10), 50, 28, ((-0.2, 0.25, -0.2), (-40, 0, 10))),
        (-12, 0.3, 0.0, 0.7, 40, -75, (20, 10), (15, -10), 40, 30, ((-0.15, 0.4, -0.5), (-70, 0, 10))),
        (-50, 0.7, 0.03, 0.8, 20, -40, (70, 20), (70, -20), 20, 10, ((0.36, 0.18, 0.3), (150, 0, 15))),
        (-86, 1.0, 0.14, 0.95, 2, -12, (10, 30), (25, -35), 35, 0, ((0.46, 0.0, 0.5), (180, 0, -8))),
    ]},
    "dieside": {"axis": "y", "head": -90, "frames": [  # hit in the shoulder, spins onto his side
        (8, 0.0, 0.0, 0.95, 0, -6, (-20, 30), (40, -10), 30, -6, ((-0.25, 0.15, -0.1), (-40, -6, 0))),
        (18, 0.3, 0.0, 0.78, 30, -60, (40, 20), (30, -10), 50, 8, ((-0.3, 0.3, -0.45), (-80, 0, 15))),
        (55, 0.7, 0.04, 0.82, 45, -70, (60, 30), (50, -20), 60, 12, ((-0.4, 0.35, -0.3), (-95, 0, 30))),
        (86, 1.0, 0.17, 0.95, 55, -90, (70, 20), (60, -10), 80, 15, ((-0.1, 0.42, 0.3), (180, 0, 0))),
    ]},
}


def fall_twist(direction: int, head: float = 180) -> float:
    """Twist (deg) that keeps the fallen body as level across the screen as possible."""
    def cost(t):
        angle = math.radians(-45 * direction + head + t)
        return abs(math.sin(angle)) + 0.004 * abs(t)
    return min((-70, -55, -40, -25, 25, 40, 55, 70), key=cost)


def set_legs(rig, right, left, hips_z):
    """right/left: (thigh, knee) degrees."""
    rad = math.radians
    _, _, th_r, kn_r = rig["joints"]["R"]
    _, _, th_l, kn_l = rig["joints"]["L"]
    th_r.rotation_euler = Euler((rad(right[0]), 0, 0))
    kn_r.rotation_euler = Euler((rad(right[1]), 0, 0))
    th_l.rotation_euler = Euler((rad(left[0]), 0, 0))
    kn_l.rotation_euler = Euler((rad(left[1]), 0, 0))
    rig["hips"].location.z = hips_z


def set_arms(rig, right, left):
    """right/left: (shoulder x, shoulder y, elbow) degrees."""
    rad = math.radians
    sh_r, el_r, _, _ = rig["joints"]["R"]
    sh_l, el_l, _, _ = rig["joints"]["L"]
    sh_r.rotation_euler = Euler((rad(right[0]), rad(right[1]), 0))
    el_r.rotation_euler = Euler((rad(right[2]), 0, 0))
    sh_l.rotation_euler = Euler((rad(left[0]), rad(left[1]), 0))
    el_l.rotation_euler = Euler((rad(left[2]), 0, 0))


def running(t, stride, lean_hips=0.9):
    """Leg angles for a running cycle at phase t (0..1)."""
    sw = math.sin(t * math.tau)
    right = (stride * sw, -55 * max(0.0, -math.cos(t * math.tau)) - 10)
    left = (-stride * sw, -55 * max(0.0, math.cos(t * math.tau)) - 10)
    return right, left, lean_hips - 0.04 * abs(sw)


KNEEL = ((0, -92), (84, -86), 0.53)                  # right knee on the ground


PARAPET_LEAN = -30                                 # degrees (negative leans forward) onto the bank

# Dig cycle, per frame, before the hips: the grip of the spade, where its blade is, lean of the
# body, legs ((thigh, knee) right, left, hips z) and whether there is earth on the blade.
DIG = [
    ((-0.05, 0.22, 0.25), (0.05, 0.62, -0.78), -24, ((-10, -14), (24, -30), 0.88), False),    # blade set to the ground
    ((-0.05, 0.24, 0.14), (0.05, 0.6, -0.9), -32, ((-8, -12), (44, -64), 0.86), False),       # foot on the blade, pushed in
    ((-0.12, 0.2, 0.04), (0.05, 0.85, -0.8), -30, ((-14, -24), (26, -40), 0.82), True),      # lever back
    ((-0.26, 0.08, 0.1), (0.15, 0.95, -0.3), -26, ((-14, -18), (18, -24), 0.87), True),      # lift the load
    ((-0.24, 0.16, -0.02), (0.08, 1.05, 0.4), -8, ((-16, -8), (12, -10), 0.93), False),       # throw it onto the parapet
    ((-0.18, 0.14, 0.14), (0.1, 0.9, -0.45), -18, ((-12, -12), (16, -18), 0.9), False),       # swing back
]


def pose_extra(rig: dict, state: str, frame: int, frames: int, direction: int = 0) -> bool:
    """Combat, morale and idle-variety poses added in v330."""
    rad = math.radians
    t = frame / frames
    musket, torso, head = rig["musket"], rig["torso"], rig["head"]
    if state in ("kaim", "kfire"):
        # The front rank kneels to fire so the rank behind can fire over it.
        drill = DRILL["aim" if state == "kaim" else "fire"][frame]
        hold(rig, **drill[0])
        set_legs(rig, *KNEEL)
        flash = drill[1]
        if flash == 3:
            rig["pan"].hide_render = False
        elif flash:
            for obj in rig["flash"]:
                obj.hide_render = False
                obj.scale = (1, 1, 1) if flash == 2 else (0.55, 0.55, 0.55)
        return True
    if state == "misfire":
        # Flash in the pan, no shot: the man lowers his musket and looks at the lock.
        hold(rig, **(dict(musket=AIM, lean=-5, yaw=-40), dict(musket=AIM, lean=-1, yaw=-38), dict(musket=LOWER, left=0.55, lean=-2, yaw=-28))[frame])
        if frame:
            head.rotation_euler.rotate_axis("X", rad((0, -4, -16)[frame]))
        set_legs(rig, (-14, -6), (9, -8), 0.94)
        if frame == 0:
            rig["pan"].hide_render = False
        return True
    if state == "charge":
        right, left, hips = running(t, 40)
        set_legs(rig, right, left, hips)
        hold(rig, CHARGE, left=0.55, lean=-16, yaw=-36)
        return True
    if state == "thrust":
        hold(rig, (THRUST_BACK, THRUST_OUT, CHARGE)[frame], left=(0.58, 0.52, 0.55)[frame], lean=(2, -22, -10)[frame], yaw=(-44, -30, -36)[frame])
        set_legs(rig, ((-10, -10), (-28, -6), (-16, -10))[frame], ((10, -12), (40, -30), (20, -16))[frame],
                 (0.93, 0.86, 0.9)[frame])
        return True
    if state == "rout":
        right, left, hips = running(t, 46)
        set_legs(rig, right, left, hips)
        # The musket trailed in the right hand at its point of balance, the left arm pumping.
        swing = math.sin(t * math.tau)
        torso.rotation_euler = Euler((rad(-18), 0, 0))
        place(musket, ((0.31, -0.5 - 0.1 * swing, 0.0), (-84, 0, 0)))
        set_arms(rig, (-30 * swing + 10, 10, 60), (42 * swing + 6, -10, 78))
        grip(rig, right=0.6)
        head.rotation_euler = Euler((rad(12), 0, rad(24 * swing)))
        return True
    if state == "crawl":
        # Wounded, crawling on the belly with the musket left behind.
        hide_render_tree(musket, True)
        # Prone along the crawl direction (the lab moves him that way).
        rig["fall"].rotation_euler = Euler((rad(-84), 0, 0))
        # Centre the prone body on the feet pivot so it stays inside the cell,
        # plus 0.6 m further from the camera (screen up) so the feet clear the cell bottom.
        h = math.radians(-45 * direction - 90)
        rig["fall"].location = (0.6 * math.sin(h), -0.95 + 0.6 * math.cos(h), 0.14)
        stretch = math.sin(t * math.tau)
        set_legs(rig, (15 + 20 * stretch, -40 - 25 * max(0, stretch)), (15 - 20 * stretch, -40 - 25 * max(0, -stretch)), 0.95)
        set_arms(rig, (125 + 20 * stretch, 30, 50 - 20 * stretch), (125 - 20 * stretch, -30, 50 + 20 * stretch))
        # Head turns side to side and the body pulls forward, so the two
        # mid-stroke frames (stretch 0) differ.
        head.rotation_euler = Euler((rad(-30), 0, rad(10 * math.cos(t * math.tau))))
        torso.rotation_euler.y += rad(6 * math.cos(t * math.tau))
        return True
    if state == "limp":
        # Bent over the wound, one hand on it: a short dragging step with the bad leg.
        s, c = math.sin(t * math.tau), math.cos(t * math.tau)
        set_legs(rig, (9 * s - 6, -4), (-24 * s, -30 * max(0, c)), 0.93 - 0.05 * max(0, s))
        hide_render_tree(musket, True)
        set_arms(rig, (30 + 6 * s, 10, 22), (26, -30, 84))
        torso.rotation_euler = Euler((rad(-26 - 7 * max(0, s)), rad(9 * max(0, s)), 0))
        head.rotation_euler = Euler((rad(6 - 5 * s), rad(8), 0))
        return True
    if state == "hop":
        # One leg off the ground, the musket planted ahead as a crutch, then a hop up to it.
        up = max(0, math.sin(t * math.tau))
        plant = math.cos(t * math.tau)
        set_legs(rig, (22 + 8 * up, -88), (-10 * plant, -8 - 26 * (1 - up) * 0.5), 0.94 - 0.03 * (1 - up))
        rig["fall"].location = (0, 0, 0.1 * up)
        loc, rot = RAM
        hold(rig, ((loc[0], loc[1] + 0.08 + 0.06 * plant, loc[2] - 0.1 * up), (rot[0] + 5 - 3 * plant, rot[1], rot[2])), right=1.22, left=1.08, lean=-17 - 6 * plant)
        head.rotation_euler = Euler((rad(8 + 6 * up), 0, 0))
        return True
    if state in ("knees", "drag"):
        hide_render_tree(musket, True)
        s, c = math.sin(t * math.tau), math.cos(t * math.tau)
        h = rad(-45 * direction - 90)
        # Centred on the feet pivot like the older crawl, clear of the bottom of the cell.
        if state == "knees":
            # On hands and knees, opposite hand and knee together, the head hanging.
            rig["fall"].rotation_euler = Euler((rad(-80), 0, rad(3 * s)))
            rig["fall"].location = (0.4 * math.sin(h), -0.95 + 0.4 * math.cos(h), 0.42)
            set_legs(rig, (74 + 18 * s, -84), (74 - 18 * s, -84), 0.95)
            set_arms(rig, (82 - 20 * s, 8, 6), (82 + 20 * s, -8, 6))
            head.rotation_euler = Euler((rad(-16 + 5 * c), 0, rad(6 * s)))
            return True
        # Flat on his belly, both arms stretch out and haul; the legs trail behind, useless.
        pull = 0.5 - 0.5 * c  # 0 = arms stretched out, 1 = hauled up to the elbows
        rig["fall"].rotation_euler = Euler((rad(-84), 0, rad(3 * s)))
        rig["fall"].location = (0.6 * math.sin(h), -0.95 + 0.6 * math.cos(h), 0.14)
        set_legs(rig, (2, -6 - 4 * pull), (-3, -3), 0.95)
        set_arms(rig, (166 - 60 * pull, 14, 10 + 82 * pull), (160 - 60 * pull, -14, 14 + 82 * pull))
        torso.rotation_euler = Euler((rad(-12 * pull), 0, 0))
        head.rotation_euler = Euler((rad(-34 + 26 * (1 - pull)), 0, rad(8 * s)))
        return True
    if state == "cheer":
        set_arms(rig, ((165, 20, 12), (140, 28, 40))[frame], (38, -14, 36))
        hold(rig, RAM, right=None, left=1.12)
        set_legs(rig, (0, 0), (0, 0), 0.95)
        head.rotation_euler = Euler((rad(-14), 0, 0))
        return True
    if state == "dig":
        # Spade work towards the parapet in front: push in, step on it, lever,
        # lift and throw the earth forward, swing back. Musket stacked aside.
        hide_render_tree(musket, True)
        hide_render_tree(rig["spade"], False)
        top, blade, lean, legs, load = DIG[frame]
        set_legs(rig, *legs)
        torso.rotation_euler = Euler((rad(lean), 0, 0))
        head.rotation_euler = Euler((rad(-0.3 * lean), 0, 0))
        haft = (Vector(blade) - Vector(top)).normalized()
        turn = haft.to_track_quat("-Z", "Y").to_matrix()
        if (turn @ Vector((0, 1, 0))).z > 0:      # the hollow of the blade upwards, the earth on it
            turn = turn @ Euler((0, 0, math.pi)).to_matrix()
        turn = turn @ Euler((0, 0, math.pi)).to_matrix()
        rig["spade"].matrix_basis = Matrix.Translation(Vector(top) - turn @ Vector((0, 0, 0.4))) @ turn.to_4x4()
        in_torso = torso.rotation_euler.to_matrix().inverted()
        reach(rig, "L", in_torso @ Vector(top), (-0.8, -0.6, -0.4))
        reach(rig, "R", in_torso @ (Vector(top) + haft * 0.44), (0.8, -0.6, -0.6))
        hide_render_tree(rig["clod"], not load)
        return True
    if state in ("rest", "rfire"):
        # Front rank of a trench: chest against the parapet, musket laid on it
        # (rest, breathing) or fired over it (rfire). The lean is mostly taken
        # back out of the musket so it stays near level, tipped onto the bank.
        drill = DRILL["aim"][1] if state == "rest" else DRILL["fire"][frame]
        lean = PARAPET_LEAN + (0.8 * math.cos(t * math.tau) if state == "rest" else 0)
        how = {**drill[0], "lean": lean + drill[0]["lean"], "yaw": drill[0]["yaw"] * 0.6}
        if how["musket"] is LOWER:
            how["musket"] = ((0.2, 0.22, 0.22), LOWER[1])
        else:
            how["musket"] = ("aim", (how["musket"][1][0] - 5, 0, 0))
        hold(rig, **how)
        set_legs(rig, (-18, -4), (6, -10), 0.92)
        flash = drill[1]
        if flash == 3:
            rig["pan"].hide_render = False
        elif flash:
            # A smaller flash: the levelled musket already reaches far out of the cell.
            for obj in rig["flash"]:
                obj.hide_render = False
                obj.scale = (0.5, 0.5, 0.5)
        return True
    if state in ("look", "adjust", "lean"):
        breath = math.cos(t * math.tau)
        set_legs(rig, (0, 0), (0, 0), 0.95 + 0.004 * breath)
        if state == "lean":
            hold(rig, RAM, right=1.24, left=1.1, lean=-6 + 1.5 * breath)
            return True
        place(musket, CARRY)
        if state == "look":
            head.rotation_euler = Euler((0, 0, rad((16, 40, -16, -40)[frame])))
            set_arms(rig, (4, 6, 10), (18, -8, 42))
        else:
            # Right hand goes up to set the shako straight.
            set_arms(rig, ((30, 10, 60), (110, 20, 110), (140, 24, 120), (70, 16, 70))[frame], (18, -8, 42))
            head.rotation_euler = Euler((0, rad((0, -4, -6, -2)[frame]), 0))
        grip(rig, left=0.07)
        return True
    return False


def hide_render_tree(obj, hidden: bool) -> None:
    obj.hide_render = hidden
    for child in obj.children:
        hide_render_tree(child, hidden)


def place(obj, placement):
    loc, rot = placement
    obj.location = loc
    obj.rotation_euler = Euler([math.radians(a) for a in rot])


def pose(rig: dict, state: str, frame: int, frames: int, direction: int = 0) -> None:
    sh_r, el_r, th_r, kn_r = rig["joints"]["R"]
    sh_l, el_l, th_l, kn_l = rig["joints"]["L"]
    rad = math.radians
    for obj in rig["flash"]:
        obj.hide_render = True
    rig["pan"].hide_render = True
    rig["ramrod"].hide_render = True
    if "spade" in rig:
        hide_render_tree(rig["spade"], True)
    rig["torso"].rotation_euler = Euler((0, 0, 0))
    rig["head"].rotation_euler = Euler((0, 0, 0))
    rig["head"].location = (0, 0, 0.72)
    rig["fall"].rotation_euler = Euler((0, 0, 0))
    rig["fall"].location = (0, 0, 0)
    if rig.get("armed", True):
        for name in ("butt", "stock", "barrel", "lock", "band", "sling", "bayonet"):
            for obj in rig["musket"].children:
                if obj.name.split(".")[0] == name:
                    obj.hide_render = False
    if pose_extra(rig, state, frame, frames, direction):
        return
    if state in DEATHS:
        death = DEATHS[state]
        tilt, twist, lift, hips_z, thigh, knee, (rx, ry), (lx, ly), elbow, lean, musket = death["frames"][frame]
        turn = rad(twist * fall_twist(direction, death["head"]))
        topple = (rad(tilt), 0, turn) if death["axis"] == "x" else (0, rad(tilt), turn)
        rig["fall"].rotation_euler = Euler(topple)
        rig["fall"].location.z = lift
        rig["hips"].location.z = hips_z
        for th, kn in ((th_r, kn_r), (th_l, kn_l)):
            th.rotation_euler = Euler((rad(thigh), 0, 0))
            kn.rotation_euler = Euler((rad(knee), 0, 0))
        sh_r.rotation_euler = Euler((rad(rx), rad(ry), 0))
        sh_l.rotation_euler = Euler((rad(lx), rad(ly), 0))
        el_r.rotation_euler = el_l.rotation_euler = Euler((rad(elbow), 0, 0))
        rig["torso"].rotation_euler = Euler((rad(lean), 0, 0))
        place(rig["musket"], musket)
        if frame == 0:          # his hands are still on it as he is hit; then it slips from them
            grip(rig, right=GRIP, left=FORE - 0.05)
        if rig.get("company"):
            # The tall company plume would stretch past the cell side on the
            # diagonal falls: slide the body (more as it goes down) away from
            # the side the head ends up on (read from the last frame).
            sides = rig.setdefault("fall_side", {})
            if (state, direction) not in sides:
                if frame != frames - 1:
                    pose(rig, state, frames - 1, frames, direction)
                    pose(rig, state, frame, frames, direction)
                    return
                bpy.context.view_layer.update()
                head_x = rig["head"].matrix_world.translation.x - rig["root"].matrix_world.translation.x
                sides[(state, direction)] = math.copysign(1, head_x)
            wx = -0.25 * sides[(state, direction)] * frame / (frames - 1)
            h = rad(-45 * direction - 90)
            rig["fall"].location.x = wx * math.cos(h)
            rig["fall"].location.y = -wx * math.sin(h)
        return
    if state in DRILL:
        how, flash, ram = DRILL[state][frame]
        hold(rig, **how)
        # Firing stance: right foot drawn back, knees soft.
        rig["hips"].location.z = 0.94
        th_r.rotation_euler = Euler((rad(-14), 0, 0))
        th_l.rotation_euler = Euler((rad(9), 0, 0))
        kn_r.rotation_euler = Euler((rad(-6), 0, 0))
        kn_l.rotation_euler = Euler((rad(-8), 0, 0))
        if flash == 3:
            rig["pan"].hide_render = False
        elif flash:
            for obj in rig["flash"]:
                obj.hide_render = False
                obj.scale = (1, 1, 1) if flash == 2 else (0.55, 0.55, 0.55)
        if ram is not None:
            rig["ramrod"].hide_render = False
            rig["ramrod"].location.z = 1.75 + ram
        return
    place(rig["musket"], CARRY)
    # Left arm holds the musket butt while carrying.
    sh_l.rotation_euler = Euler((rad(18), rad(-8), 0))
    el_l.rotation_euler = Euler((rad(42), 0, 0))
    grip(rig, left=0.07)
    if state == "idle":
        breath = math.cos(frame / frames * 2 * math.pi)
        rig["hips"].location.z = 0.95 + 0.006 * breath
        rig["torso"].rotation_euler = Euler((rad(1.5 * breath), 0, 0))
        for th, kn in ((th_r, kn_r), (th_l, kn_l)):
            th.rotation_euler = Euler((0, 0, 0))
            kn.rotation_euler = Euler((0, 0, 0))
        sh_r.rotation_euler = Euler((rad(4), rad(6), 0))
        el_r.rotation_euler = Euler((rad(10), 0, 0))
        return
    t = frame / frames * 2 * math.pi
    swing = math.sin(t)
    # A long, clear stride: the feet far apart as the heel comes down, the knee lifted
    # high as the leg swings through, and the body sinking and rising with every step.
    lift = -math.cos(t)
    th_r.rotation_euler = Euler((rad(36 * swing + 12 * max(0.0, lift)), 0, 0))
    th_l.rotation_euler = Euler((rad(-36 * swing + 12 * max(0.0, -lift)), 0, 0))
    kn_r.rotation_euler = Euler((rad(-4 - 62 * max(0.0, lift)), 0, 0))
    kn_l.rotation_euler = Euler((rad(-4 - 62 * max(0.0, -lift)), 0, 0))
    rig["hips"].location.z = 0.965 - 0.125 * abs(swing) ** 1.6
    rig["torso"].rotation_euler = Euler((rad(-5), 0, rad(6 * swing)))
    sh_r.rotation_euler = Euler((rad(-34 * swing), rad(6), 0))
    el_r.rotation_euler = Euler((rad(18 + 14 * max(0.0, -swing)), 0, 0))


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--side", choices=sorted(PALETTES), required=True)
    ap.add_argument("--variant", type=int, choices=sorted(VARIANTS), default=1)
    ap.add_argument("--out", default="art/frames/iso-proof")
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--states", nargs="*", help="render only these states (review)")
    ap.add_argument("--dirs", nargs="*", help="render only these directions (review)")
    ap.add_argument("--supersample", type=int, default=2,
                    help="render N x larger; pack-iso-atlas.py averages back down for cleaner edges")
    args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(args.samples)
    ss = args.supersample
    camera(FRAME_W * ss, FRAME_H * ss, SPRITE_PX_PER_M * ss, (PIVOT[0] * ss, PIVOT[1] * ss))
    # Small shadow catcher under the feet: its edge stays inside the frame.
    shadow_catcher("ground", [(0.2 + 0.85 * math.cos(a / 24 * math.tau), 0.05 + 0.85 * math.sin(a / 24 * math.tau)) for a in range(24)])
    rig = build_soldier(args.side, args.variant)
    # Variant 1 keeps the original names; others get their own folder/prefix.
    suffix = "" if args.variant == 1 else str(args.variant)
    out = Path(args.out).resolve() / (args.side + suffix)
    out.mkdir(parents=True, exist_ok=True)
    prefix = iso_nations.PREFIX[args.side] + suffix
    muzzle = {"fire": {}, "kfire": {}}
    for d, name in enumerate(DIRECTIONS):
        if args.dirs and name not in args.dirs:
            continue
        # Model faces +Y; screen direction d is clockwise from east.
        rig["root"].rotation_euler = Euler((0, 0, math.radians(-45 * d - 90)))
        for state, frames in STATES:
            if args.states and state not in args.states:
                continue
            for f in range(frames):
                pose(rig, state, f, frames, d)
                bpy.context.view_layer.update()
                if state in muzzle and f == 1:
                    # Screen pixel of the muzzle (output scale), so the lab spawns smoke exactly there.
                    p = rig["musket"].matrix_world @ Vector((0, BARREL, MUZZLE_Z))
                    muzzle[state][name] = {"x": round(PIVOT[0] + p.x * SPRITE_PX_PER_M, 1),
                                           "y": round(PIVOT[1] - screen_up(p) * SPRITE_PX_PER_M, 1)}
                bpy.context.scene.render.filepath = str(out / f"{prefix}_iso_{state}_{name}_{f + 1:02d}.png")
                bpy.ops.render.render(write_still=True)
    if any(muzzle.values()):
        previous = json.loads((out / "muzzle.json").read_text()) if (out / "muzzle.json").exists() else {}
        previous.update({k: v for k, v in muzzle.items() if v})
        (out / "muzzle.json").write_text(json.dumps(previous, indent=1) + "\n")
    print(f"{args.side}: {len(DIRECTIONS) * sum(n for _, n in STATES)} frames -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
