#!/usr/bin/env python3
"""Render isometric buildings and nature props for the Graphics Lab iso scene.

Every prop is an original model built from primitives in this script and
rendered once with the shared iso camera/sun (iso_blender_common.py) at the
soldier sprite scale, with its own short contact shadow. Output: one PNG per
prop type plus props.json with size and ground pivot.

  python scripts/render-iso-props.py --out graphics-lab/assets/iso/props
"""
from __future__ import annotations

import argparse
import json
import math
import re
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import iso_town_buildings  # noqa: E402
from infantry_atlas_png import read_rgba, write_rgba  # noqa: E402
import iso_building_kit as kit  # noqa: E402
from iso_building_kit import (chimney, clutter, door, gable_roof, house, ivy, quoins, slope,  # noqa: E402,F401
                              weathered, windows)
from iso_foliage import broadleaf, bush as foliage_bush, conifer, leaves, limb, stalks  # noqa: E402
from iso_blender_common import (RIGHT, SPRITE_PX_PER_M, camera, empty, material, part,  # noqa: E402
                                prism, screen_up, setup_render, shadow_catcher)

SHADOW = Vector((0.707, -0.707)) * 0.49   # ground shadow offset per metre of height
ALPHA_FLOOR = 16


def M(hex_color, pattern="cloth", rough=0.85, scale=1.0, alt=None, metal=0.0):
    return material(hex_color, rough, metal, pattern=pattern, scale=scale, alt=alt)


# --- building kit ---------------------------------------------------------------
def flag(root, x, y, colors, union=False):
    part("cyl", (0.06, 9.5, 0.04), (x, y, 4.75), M("#d8d2c4", "plain", 0.5), root, name="pole")
    part("ball", (0.12,), (x, y, 9.55), M("#c9a33c", "plain", 0.3, metal=0.9), root, name="finial")
    fw, fh = 2.2, 1.45
    if union:
        part("box", (fw, 0.05, fh), (x + fw / 2, y, 8.6), M("#22336b", "cloth", 0.9), root, name="flag")
        for a in (33, -33):
            part("box", (2.5, 0.06, 0.18), (x + fw / 2, y, 8.6), M("#f2efe6", "cloth"), root, rot=(0, a, 0), name="saltire")
        part("box", (fw, 0.07, 0.34), (x + fw / 2, y, 8.6), M("#f2efe6", "cloth"), root, name="cross")
        part("box", (0.34, 0.07, fh), (x + fw / 2, y, 8.6), M("#f2efe6", "cloth"), root, name="cross")
        part("box", (fw, 0.08, 0.2), (x + fw / 2, y, 8.6), M("#c0282d", "cloth"), root, name="cross")
        part("box", (0.2, 0.08, fh), (x + fw / 2, y, 8.6), M("#c0282d", "cloth"), root, name="cross")
    else:
        for i, c in enumerate(colors):
            part("box", (fw / 3, 0.05, fh), (x + fw / 6 + i * fw / 3, y, 8.6), M(c, "cloth", 0.9), root, name="stripe")


def build_barracks(root, side):
    w, d, h = 15.0, 7.0, 6.6
    french = side == "fr"
    if french:
        house(root, w, d, h, "#ddd2b8", "#5a636e", roof_pat="slate", roof_h=3.2, chimneys=(-4.6, 4.6), hip=2.6, corners=True, bare=0.06)
    else:
        house(root, w, d, h, "#93503f", "#5a636e", roof_pat="slate", roof_h=3.2, wall_pat="wall", chimneys=(-4.6, 4.6), hip=2.6, corners=True)
    pale = M("#cfc4aa", "plaster", 0.9)
    part("box", (w + 0.18, d + 0.18, 0.2), (0, 0, 3.6), pale, root, name="string")
    part("box", (w + 0.3, d + 0.3, 0.26), (0, 0, h - 0.15), pale, root, name="cornice")
    shut = "#4a6552" if french else None
    for y, s in ((-d / 2, -1), (d / 2, 1)):
        for x in (-6.4, -4.4, -2.6, 2.6, 4.4, 6.4):
            for z in (2.1, 4.95):
                kit._window(root, x, y, z, 0, s, "#ece5d4", shut)
        kit._window(root, 0, y, 4.95, 0, s, "#ece5d4", None, w=1.0, h=1.5)
    for sx in (-1, 1):
        for y in (-1.8, 0.0, 1.8):
            for z in (2.1, 4.95):
                kit._window(root, sx * w / 2, y, z, sx, 0, "#ece5d4", None, w=0.75, h=1.15)
    # The middle bay steps forward a little under a pediment, with the clock.
    part("box", (3.7, 0.35, h - 0.3), (0, -d / 2 - 0.12, 0.3 + (h - 0.3) / 2), M("#e4dac2" if french else "#a86552", "plaster", 0.92), root, name="bay")
    door(root, 0, -d / 2 - 0.3, 1.7, 2.5)
    kit._window(root, 0, -d / 2 - 0.3, 4.95, 0, -1, "#ece5d4", None, w=1.0, h=1.5)
    front_y = -d / 2 - 0.42
    kit.poly(root, [(-2.1, front_y, h - 0.02), (2.1, front_y, h - 0.02), (0, front_y, h + 1.35), (-2.1, 0, h - 0.02), (2.1, 0, h - 0.02), (0, 0, h + 1.35)],
             [(0, 1, 2), (1, 4, 5, 2), (3, 0, 2, 5)], pale, "pediment")
    kit.gable_roof(root, 4.5, 3.6, h + 0.04, 1.42, "#5a636e", "slate", seed=5, at=(0, -d / 2 + 1.3), turn=True) if False else None
    for a, x in ((32.6, -1.07), (-32.6, 1.07)):
        part("box", (2.75, 3.4, 0.09), (x, -d / 2 + 1.15, h + 0.74), M("#59626d", "slate", 0.6), root, rot=(0, -a, 0), name="pedroof")
    part("cyl", (0.42, 0.08), (0, front_y - 0.02, h + 0.48), M("#f2ecdc", "plain", 0.5), root, rot=(90, 0, 0), name="clock", segments=24)
    part("cyl", (0.47, 0.05), (0, front_y, h + 0.48), M("#8d6c33", "plain", 0.4, metal=0.7), root, rot=(90, 0, 0), name="rim", segments=24)
    for size, dx, dz in (((0.04, 0.03, 0.3), 0.0, 0.12), ((0.24, 0.03, 0.04), 0.1, 0.0)):
        part("box", size, (dx, front_y - 0.075, h + 0.48 + dz), M("#1b1b1b", "plain", 0.5), root, name="hand")
    # A sentry box in the national stripes, muskets piled, and the colours.
    bands = ("#24315c", "#efeee8", "#b02a2e") if french else ("#c0282d", "#efeee8", "#22336b")
    for i in range(9):
        part("box", (0.95, 0.95, 0.27), (2.6, -d / 2 - 1.1, 0.14 + i * 0.26), M(bands[i % 3], "planks", 0.85), root, name="sentrybox")
    part("box", (0.6, 0.06, 1.85), (2.6, -d / 2 - 1.58, 1.0), M("#17120e", "plain", 0.9), root, name="opening")
    kit.pyramid(root, 1.25, 2.45, 0.55, "shingle", "#4a4038", at=(2.6, -d / 2 - 1.1))
    for k in range(5):
        a = k / 5 * math.tau
        part("cyl", (0.025, 1.5), (-3.4 + math.cos(a) * 0.2, -d / 2 - 1.3 + math.sin(a) * 0.2, 0.72), M("#4a3423", "plain", 0.6), root,
             rot=(math.sin(a) * 15, -math.cos(a) * 15, 0), name="musket", segments=6)
    flag(root, 0, -d / 2 - 1.9, ("#24315c", "#efeee8", "#b02a2e"), union=not french)


def build_farmhouse(root):
    w, d, h = 9.0, 6.0, 4.6
    house(root, w, d, h, "#ddd2b8", "#92503a", roof_h=3.5, chimneys=(2.6,), bare=0.16)
    oak = M("#4b3626", "planks", 0.85)
    for y, s in ((-d / 2 - 0.02, -1), (d / 2 + 0.02, 1)):
        for x in (-w / 2 + 0.75, -1.3, 1.3, w / 2 - 0.75):
            part("box", (0.2, 0.07, h - 0.7), (x, y, 0.6 + (h - 0.7) / 2), oak, root, name="post")
        for z in (2.62, h - 0.12):
            part("box", (w - 1.2, 0.07, 0.2), (0, y, z), oak, root, name="beam")
        for x, z in ((0, 1.7), (2.5, 1.7), (-2.5, 3.6), (0, 3.6), (2.5, 3.6)):
            kit._window(root, x, y, z, 0, s, "#d8cfb8", "#6b4030")
    for sx in (-1, 1):
        for y in (-1.4, 1.4):
            kit._window(root, sx * w / 2, y, 1.8, sx, 0, "#d8cfb8", None, w=0.7, h=1.05)
    door(root, -2.5, -d / 2 - 0.04, 1.1, 1.75)
    clutter(root, 3.9, -d / 2 - 0.5, "barrel")
    clutter(root, 0.9, -d / 2 - 0.5, "logs")
    ivy(root, w / 2 - 0.6, -d / 2, 0.4, 1.0, 3.4, 8)


def build_barn(root):
    w, d, h = 10.0, 7.0, 4.4
    house(root, w, d, h, "#77573a", "#8f8160", roof_pat="thatch", roof_h=4.2, wall_pat="planks", plinth="#7d776a")
    y = -d / 2
    part("box", (3.3, 0.12, 3.4), (0, y - 0.05, 2.15), M("#4c3524", "planks", 0.85), root, name="bigdoor")
    pale = M("#8a7050", "planks", 0.9)
    for x in (-0.82, 0.82):
        for a in (24, -24):
            part("box", (3.6, 0.1, 0.14), (x, y - 0.13, 2.15), pale, root, rot=(0, 90 + a, 0), name="brace")
        for dz in (-1.55, 1.55):
            part("box", (1.55, 0.1, 0.16), (x, y - 0.13, 2.15 + dz), pale, root, name="ledge")
    clutter(root, -3.7, y - 1.0, "cart")


def build_cottage(root):
    w, d, h = 6.5, 5.0, 3.3
    house(root, w, d, h, "#ddd3bc", "#94845c", roof_pat="thatch", roof_h=3.2, chimneys=(-1.8,), overhang=0.55, bare=0.2)
    for y, s in ((-d / 2, -1), (d / 2, 1)):
        for x in (-2.0, 2.1):
            kit._window(root, x, y, 1.85, 0, s, "#e6dfcc", "#4d6b63")
    for sx in (-1, 1):
        kit._window(root, sx * w / 2, 0, 1.85, sx, 0, "#e6dfcc", None, w=0.7, h=1.05)
    door(root, 0.1, -d / 2 - 0.02, 1.0, 1.9)
    clutter(root, -0.95, -d / 2 - 0.5, "barrel")
    ivy(root, 1.05, -d / 2, 0.4, 0.8, 2.3, 3)


def build_well(root):
    part("cyl", (1.0, 0.9), (0, 0, 0.45), weathered(None, stone="#a39b8c", scale=1.2), root, name="ring", segments=20)
    part("cyl", (0.82, 0.92), (0, 0, 0.48), M("#1e2427", "plain", 0.2), root, name="water", segments=20)
    for x in (-0.9, 0.9):
        part("box", (0.14, 0.14, 2.0), (x, 0, 1.4), M("#5a3c25", "bark", 0.9), root, name="post")
    gable_roof(root, 2.5, 1.9, 2.35, 0.8, "#92503a", "tiles", seed=4)
    part("cyl", (0.17, 0.25, 0.14), (0.35, 0, 1.45), M("#6b4c2f", "planks", 0.9), root, name="bucket", segments=12)
    part("cyl", (0.015, 0.5), (0.35, 0, 1.75), M("#c9b68c", "plain", 0.9), root, name="rope", segments=5)
    part("cyl", (0.1, 1.7), (0, 0, 1.9), M("#5a3c25", "bark"), root, rot=(0, 90, 0), name="winch")


def build_haystack(root):
    """A round rick: straw laid in layers, thatched to a point round its pole."""
    rng = np.random.default_rng(6)
    part("cyl", (1.25, 1.3, 1.4), (0, 0, 0.65), M("#8f7a42", "straw", 0.95), root, name="stack", segments=20)
    part("cyl", (1.42, 1.6, 0.1), (0, 0, 2.1), M("#83703f", "straw", 0.95), root, name="top", segments=20)
    clumps = []
    for k in range(170):
        a, z = k * 2.4, 0.1 + 2.7 * k / 169
        r = 1.27 + z * 0.09 if z < 1.3 else 1.5 * (2.95 - z) / 1.65 + 0.06
        clumps.append((np.array([math.cos(a) * r, math.sin(a) * r, z]), (0.24, 0.24, 0.12)))
    leaves(root, rng, clumps, 240, 0.32, ("#6e5a2c", "#b09852", "#dcc67e"), droop=1.8, narrow=0.09, core=False, spread=1)
    part("cyl", (0.05, 0.6), (0, 0, 3.05), M("#5a3c25", "bark"), root, name="pole", segments=6)


def build_wayside_cross(root):
    """A roadside cross on a stepped stone foot, a little roof over it."""
    stone, oak = weathered(None, stone="#9d968a", scale=1.0), M("#5a4330", "bark", 0.9)
    part("box", (1.3, 1.3, 0.25), (0, 0, 0.12), stone, root, name="step")
    part("box", (0.8, 0.8, 0.5), (0, 0, 0.5), stone, root, name="foot")
    part("box", (0.17, 0.17, 2.9), (0, 0, 2.1), oak, root, name="post")
    part("box", (1.3, 0.15, 0.17), (0, 0, 2.75), oak, root, name="arm")
    for s in (-1, 1):
        part("box", (0.62, 0.42, 0.05), (s * 0.24, 0, 3.62), M("#6f4a35", "planks", 0.9), root, rot=(0, s * 38, 0), name="roof")
    for i, c in enumerate(("#b8433a", "#d9b84a", "#e8e2d2", "#b8433a")):
        part("ball", (0.09,), (-0.24 + i * 0.16, -0.46, 0.33), M(c, "plain", 0.9), root, name="flower", segments=8)


def build_stooks(root):
    """Sheaves of reaped corn set up to dry, leaning together in threes and fours."""
    rng = np.random.default_rng(11)
    band = M("#8c7436", "straw", 0.95)
    for x, y in ((-1.5, -0.5), (0.1, 0.45), (1.6, -0.35)):
        tufts = []
        for i in range(5):
            a = i * math.tau / 5 + x
            c, s = math.cos(a), math.sin(a)
            for k in range(9):
                z = 0.08 + k * 0.13
                r = 0.42 - 0.3 * min(1, z / 0.8) + max(0, z - 0.8) * 0.35
                tufts.append((np.array([x + c * r, y + s * r, z]), (0.13, 0.13, 0.15)))
            part("cyl", (0.2, 1.0, 0.11), (x + c * 0.24, y + s * 0.24, 0.48), band, root, rot=(-s * -18, c * -18, 0), name="sheaf", segments=10)
        leaves(root, rng, tufts, 60, 0.3, ("#8a6f32", "#c0a350", "#e2cb7c"), droop=0.4, narrow=0.08, core=False, spread=1)


def build_haycart(root):
    """A farm cart left standing by its field, half loaded with hay."""
    rng = np.random.default_rng(12)
    wood, dark, iron = M("#7d5d3c", "planks", 0.9), M("#54402b", "bark", 0.9), M("#3a3733", "plain", 0.6)
    part("box", (2.7, 1.3, 0.1), (0, 0, 0.95), wood, root, name="bed")
    for y in (-0.68, 0.68):
        for z in (1.2, 1.45):
            part("box", (2.8, 0.06, 0.09), (0, y, z), wood, root, name="rail")
        for x in (-1.3, -0.45, 0.45, 1.3):
            part("box", (0.07, 0.07, 0.62), (x, y, 1.24), dark, root, name="stake")
        part("box", (2.2, 0.08, 0.08), (2.3, y * 0.6, 0.72), dark, root, rot=(0, 14, 0), name="shaft")
        part("cyl", (0.66, 0.06), (-0.1, y * 1.28, 0.66), iron, root, rot=(90, 0, 0), name="tyre", segments=28)
        part("cyl", (0.6, 0.08), (-0.1, y * 1.28, 0.66), M("#2f2a22", "plain", 1), root, rot=(90, 0, 0), name="gap", segments=28)
        for i in range(5):
            part("box", (1.16, 0.1, 0.05), (-0.1, y * 1.28, 0.66), wood, root, rot=(0, i * 36, 0), name="spoke")
        part("cyl", (0.13, 0.16), (-0.1, y * 1.3, 0.66), dark, root, rot=(90, 0, 0), name="hub", segments=12)
    part("ball", (0.75, 1.55, 0.8, 0.62), (-0.1, 0, 1.45), M("#94813f", "straw", 0.95), root, name="hay", segments=18)
    clumps = [(np.array([rng.uniform(-1.2, 1.0), rng.uniform(-0.6, 0.6), 1.45 + rng.uniform(0.05, 0.45)]), (0.25, 0.2, 0.12)) for _ in range(110)]
    leaves(root, rng, clumps, 170, 0.3, ("#7d6c34", "#b3a055", "#d6c67f"), droop=1.5, narrow=0.08, core=False, spread=1)


def build_trough(root):
    """A hollowed log for the cattle to drink from, by a pole with a bucket."""
    bark, wet = M("#6a5138", "bark", 0.9), M("#37474a", "plain", 0.15)
    part("cyl", (0.36, 2.3), (0, 0, 0.36), bark, root, rot=(0, 90, 0), name="log", segments=16)
    part("box", (2.0, 0.44, 0.06), (0, 0, 0.7), wet, root, name="water")
    for y in (-0.27, 0.27):
        part("box", (2.2, 0.09, 0.12), (0, y, 0.72), bark, root, name="lip")
    for x in (-0.8, 0.8):
        part("box", (0.16, 0.8, 0.2), (x, 0, 0.1), M("#4c3a28", "bark", 0.9), root, name="chock")
    part("cyl", (0.16, 0.26, 0.19), (1.55, -0.25, 0.13), M("#7a5a36", "planks", 0.9), root, name="bucket", segments=12)


def build_sheepfold(root):
    """Wicker hurdles set in a round, open on one side, with a thatched shelter on wheels for the shepherd."""
    rng = np.random.default_rng(13)
    withy, post = M("#7b6243", "straw", 0.95), M("#55402b", "bark", 0.9)
    n = 11
    for i in range(n):
        a = math.radians(-60 + i * 300 / n) - math.pi / 2
        x, y, deg = 3.3 * math.cos(a), 3.3 * math.sin(a), math.degrees(a) + 90
        for z in np.arange(0.12, 1.0, 0.11):
            part("cyl", (0.045, 1.72), (x, y, z), withy, root, rot=(0, 90, deg), name="withy", segments=5)
        for off in (-0.8, -0.27, 0.27, 0.8):
            part("cyl", (0.045, 1.2), (x - math.sin(a) * off, y + math.cos(a) * off, 0.6), post, root, name="stake", segments=6)
    hut = empty("hut", root, (4.9, 1.2, 0), (0, 0, 12))
    part("box", (2.0, 1.4, 1.35), (0, 0, 1.15), M("#7d6547", "planks", 0.9), hut, name="hut")
    part("box", (0.62, 0.04, 1.0), (-0.2, -0.71, 1.0), M("#3d2f22", "planks", 0.9), hut, name="door")
    gable_roof(hut, 2.4, 1.8, 1.85, 0.75, "#8d7a46", "thatch", seed=7)
    for x in (-0.65, 0.65):
        for y in (-0.8, 0.8):
            part("cyl", (0.33, 0.08), (x, y, 0.33), M("#4a3826", "planks", 0.9), hut, rot=(90, 0, 0), name="wheel", segments=16)


def build_scarecrow(root):
    part("cyl", (0.04, 1.9), (0, 0, 0.95), M("#5a4330", "bark", 0.9), root, name="pole", segments=6)
    part("cyl", (0.035, 1.5), (0, 0, 1.4), M("#5a4330", "bark", 0.9), root, rot=(0, 90, 0), name="arms", segments=6)
    part("cyl", (0.3, 0.8, 0.17), (0, 0, 1.1), M("#5f6a78", "cloth", 0.95), root, name="coat", segments=12)
    for s in (-1, 1):
        part("cyl", (0.14, 0.55, 0.1), (s * 0.4, 0, 1.38), M("#5f6a78", "cloth", 0.95), root, rot=(0, 90, 0), name="sleeve", segments=10)
    part("ball", (0.15,), (0, 0, 1.75), M("#c9b071", "straw", 0.95), root, name="head", segments=12)
    part("cyl", (0.27, 0.03), (0, 0, 1.86), M("#443a2c", "cloth", 0.95), root, name="brim", segments=16)
    part("cyl", (0.14, 0.17, 0.1), (0, 0, 1.95), M("#443a2c", "cloth", 0.95), root, name="hat", segments=12)


def blob(root, r, loc, color, alt, strength=0.75):
    obj = part("ico", (r,), loc, M(color, "leaves", 0.9, alt=alt), root, name="leaves")
    tex = bpy.data.textures.get("leafnoise") or bpy.data.textures.new("leafnoise", "CLOUDS")
    tex.noise_scale = 0.28
    tex.noise_depth = 3
    mod = obj.modifiers.new("disp", "DISPLACE")
    mod.texture = tex
    mod.strength = strength
    mod.texture_coords = "GLOBAL"
    # Subdivide first so the cloud displacement shapes leafy clumps, not facets.
    sub = obj.modifiers.new("sub", "SUBSURF")
    sub.levels = sub.render_levels = 2
    bpy.ops.object.modifier_move_to_index(modifier="sub", index=0)
    return obj


def build_oak(root):
    broadleaf(root, 11, M("#75624c", "bark", 0.95, scale=1.5), 2.1, 0.24, (5.0, 2.7, 2.3), ("#1d3313", "#4a6b2c", "#93ab4c"), limbs=17, r0=0.33, clump=0.92, density=125, size=0.2)


def build_poplar(root):
    """A Lombardy poplar: every branch climbs along the trunk, a tall feather."""
    rng = np.random.default_rng(5)
    limb(root, [(0, 0, 0), (0.05, 0, 4), (0, 0, 9)], 0.24, 0.03, M("#6a5a46", "bark"), 9)
    clumps = []
    for k in range(34):
        u = k / 33
        reach = 0.72 * math.sin(math.pi * min(1, 0.16 + u * 0.86)) ** 0.7
        a = k * 2.4
        clumps.append((np.array([math.cos(a) * reach * 0.62, math.sin(a) * reach * 0.62, 1.4 + u * 7.7]), (0.42 * reach + 0.13, 0.42 * reach + 0.13, 0.85 - 0.3 * u)))
    leaves(root, rng, clumps, 85, 0.2, ("#22401a", "#4f7431", "#92ab4e"), narrow=0.7)


def build_bush(root):
    foliage_bush(root, 3, [((0, 0, 0.6), (0.85, 0.8, 0.6)), ((0.75, 0.3, 0.45), (0.6, 0.55, 0.45)), ((-0.7, -0.2, 0.45), (0.6, 0.55, 0.45))],
                 ("#223a17", "#4d6d2d", "#8ea54c"))


# --- more vegetation: broadleaves, conifers, bushes ----------------------------------
def build_beech(root):
    """A beech: a smooth grey trunk and a broad, dense dome of dark leaves."""
    broadleaf(root, 23, M("#8a877d", "plain", 0.6, alt="#6f6c63"), 2.2, 0.22, (4.9, 2.8, 2.5), ("#172c12", "#3a5c25", "#76943d"), limbs=22, r0=0.3, clump=0.85, density=130, size=0.18)


def build_birch(root):
    """A birch: a slender white trunk marked black and a light, airy crown."""
    bark = M("#e7e3d8", "bark", 0.8, scale=3, alt="#2c2a26")
    rng = np.random.default_rng(7)
    limb(root, [(0, 0, 0), (0.08, 0, 2.4), (-0.05, 0.05, 5), (0.05, 0, 7.6)], 0.13, 0.03, bark, 10)
    clumps = []
    for k in range(17):
        u, a = k / 16, k * 2.4
        reach = 1.35 * math.sin(math.pi * (0.2 + 0.74 * u)) + 0.1
        end = np.array([math.cos(a) * reach, math.sin(a) * reach, 3.0 + u * 4.6])
        limb(root, [(0, 0, end[2] - 0.5), end * (0.5, 0.5, 1) + (0, 0, 0.15), end], 0.05, 0.012, bark, 5)
        clumps += [(end, (0.55, 0.55, 0.5)), (end * (1.05, 1.05, 1) - (0, 0, 0.5), (0.36, 0.36, 0.5))]
    leaves(root, rng, clumps, 62, 0.19, ("#3b5a20", "#6f8f39", "#abc15e"), droop=0.8, core=False, spread=0.8)


def build_pine(root):
    """A Scots pine: a tall trunk, orange-red above, and flat plates of dark needles up high."""
    limb(root, [(0, 0, 0), (0.12, 0, 2.2), (0.05, 0, 4.4)], 0.24, 0.16, M("#78604a", "bark", 0.95, scale=1.5), 11)
    red = M("#a8623c", "bark", 0.8, scale=2)
    limb(root, [(0.05, 0, 4.3), (-0.05, 0.05, 6), (0.15, 0, 8.4)], 0.165, 0.045, red, 10)
    rng = np.random.default_rng(12)
    clumps = []
    for k in range(12):
        a, z = k * 2.4, 5.7 + k / 11 * 2.9
        reach = (1.0 + (k % 3) * 0.45) * (1.15 - k / 11 * 0.75)
        end = np.array([math.cos(a) * reach, math.sin(a) * reach, z + 0.25])
        limb(root, [(0, 0, z - 0.35), end * (0.55, 0.55, 1) - (0, 0, 0.2), end], 0.075, 0.025, red, 6)
        clumps += [(end, (0.8, 0.8, 0.3)), (end * (0.55, 0.55, 1) + (0.2, 0.1, 0.22), (0.6, 0.6, 0.26))]
    leaves(root, rng, clumps, 150, 0.2, ("#16291a", "#30502f", "#6b8850"), narrow=0.26, spread=0.7)


def build_spruce(root):
    """A spruce: whorls of drooping boughs, a dark green cone."""
    conifer(root, 9, M("#4d3a2b", "bark", 0.95), 8.6, 1.95, ("#0f2418", "#25452f", "#53754d"))


def build_willow(root):
    """A willow: a short, thick, leaning trunk and a silvery crown hanging down."""
    rng = np.random.default_rng(31)
    clumps = broadleaf(root, 31, M("#5a4c3c", "bark", 0.95, scale=1.2), 1.9, 0.28, (4.0, 2.0, 1.5), ("#33492a", "#68814c", "#aebd86"), limbs=12, r0=0.4, lean=0.3,
                       clump=0.85, density=90, size=0.27, droop=1.6, narrow=0.24)
    hang = []
    for k in range(34):
        a = k * 2.4
        reach = 2.1 + (k % 4) * 0.22
        for q in range(5):
            hang.append((np.array([0.4 + math.cos(a) * (reach + q * 0.06), math.sin(a) * (reach + q * 0.06), 4.1 - q * 0.52 - (k % 5) * 0.12]), (0.2, 0.2, 0.42)))
    leaves(root, rng, hang, 75, 0.28, ("#3c5330", "#72895a", "#b4c18e"), droop=3.2, narrow=0.2, core=False, spread=0.9)


def build_hawthorn(root):
    """A hawthorn bush: a tangle of small dark leaves, red haws among them."""
    foliage_bush(root, 17, [((0, 0, 0.85), (0.9, 0.85, 0.8)), ((0.75, 0.4, 0.65), (0.65, 0.6, 0.6)), ((-0.7, -0.3, 0.65), (0.65, 0.6, 0.6)), ((0.1, 0.5, 1.35), (0.5, 0.5, 0.5))],
                 ("#1c3215", "#3f5e2a", "#7a9444"), size=0.14, stems=M("#5a4836", "bark"))
    berries = M("#9e1c1c", "plain", 0.5)
    for k in range(60):
        a = k * 2.39
        part("ball", (0.035,), (math.cos(a) * (0.75 + (k % 3) * 0.22), math.sin(a) * (0.65 + (k % 2) * 0.25), 0.5 + (k % 7) * 0.17), berries, root, name="haw")


def build_hazel(root):
    """A hazel: a clump of thin upright stems and a loose, rounded leafy top."""
    for k in range(6):
        a = k / 6 * math.tau
        part("cyl", (0.04, 2.0, 0.02), (math.cos(a) * 0.25, math.sin(a) * 0.25, 1.0), M("#6b5a45", "bark"), root,
             rot=(math.sin(a) * 12, math.cos(a) * 12, 0), name="stem", segments=6)
    foliage_bush(root, 41, [((0, 0, 1.9), (0.95, 0.9, 0.85)), ((0.7, 0.3, 1.5), (0.7, 0.65, 0.65)), ((-0.7, -0.2, 1.6), (0.7, 0.65, 0.65)), ((0.1, -0.5, 2.3), (0.6, 0.6, 0.55))],
                 ("#34501f", "#64853a", "#a3ba5c"), size=0.24, density=85, narrow=0.75)


def build_fern(root):
    """A patch of bracken: feathered fronds fanning out from the ground."""
    rng = np.random.default_rng(2)
    clumps = []
    for k in range(17):
        a = k * 2.4
        ln = 0.5 + (k % 4) * 0.16
        for q in range(7):
            u = (q + 1) / 7
            w = 0.13 * math.sin(math.pi * (0.15 + 0.8 * u)) + 0.02
            clumps.append((np.array([math.cos(a) * ln * u, math.sin(a) * ln * u, 0.1 + 0.62 * math.sin(u * 2.2)]), (w, w, 0.035)))
    leaves(root, rng, clumps, 420, 0.1, ("#355a1c", "#64902f", "#a5c054"), narrow=0.35, core=False, spread=1)


def build_fence(root):
    for x in (-3, -1.5, 0, 1.5, 3):
        part("box", (0.13, 0.13, 1.25), (x, 0, 0.62), M("#6a5038", "bark", 0.95), root, name="post")
    for z in (0.5, 0.98):
        part("box", (6.1, 0.07, 0.12), (0, 0, z), M("#7a5c40", "planks", 0.95), root, name="rail")


def build_bridge(root):
    """Stone arch bridge along X: abutments, a ring of voussoirs over the water,
    spandrels, and a straight deck with a dirt road and parapets with coping."""
    stone = M("#9a9182", "wall", 0.9, 1.2, alt="#7d766a")
    dark = M("#6f685d", "wall", 0.9, 1.2, alt="#5d574e")
    road = M("#a68b5e", "dirt", 0.95, alt="#8e7651")
    span, width, rise, length, deck = 4.2, 4.8, 1.25, 11.6, 1.55
    for x in (-span / 2 - 1.6, span / 2 + 1.6):
        part("box", (3.2, width, deck - 0.1), (x, 0, (deck - 0.1) / 2), stone, root, name="abutment")
    # Arch ring: voussoirs laid along a half-ellipse, each tangent to the curve.
    n = 15
    for k in range(n):
        a = math.pi * (k + 0.5) / n
        x, z = -math.cos(a) * span / 2, math.sin(a) * rise
        dx, dz = math.sin(a) * span / 2, math.cos(a) * rise
        part("box", (span * 1.6 / n, width + 0.04, 0.36), (x, 0, z), dark if k % 2 else stone, root,
             rot=(0, -math.degrees(math.atan2(dz, dx)), 0), name="voussoir")
    # Spandrels fill the faces between the arch and the deck at the haunches.
    for x in (-span / 2 + 0.35, span / 2 - 0.35):
        part("box", (0.8, width, 0.9), (x, 0, deck - 0.55), stone, root, name="spandrel")
    part("box", (length, width, 0.25), (0, 0, deck), stone, root, name="deck")
    part("box", (length, width - 0.9, 0.04), (0, 0, deck + 0.14), road, root, name="roadway")
    for y in (width / 2 - 0.2, -width / 2 + 0.2):
        part("box", (length, 0.4, 0.75), (0, y, deck + 0.5), stone, root, name="parapet")
        part("box", (length + 0.1, 0.5, 0.1), (0, y, deck + 0.92), dark, root, name="coping")
    for x in (-length / 2, length / 2):
        for y in (width / 2 - 0.2, -width / 2 + 0.2):
            part("box", (0.5, 0.55, 1.05), (x, y, deck + 0.62), dark, root, name="endpost")


def bridge_profile(length, deck, ramp):
    """Deck height along the bridge: flat over the water, ramps down at both ends."""
    return lambda x: deck * max(0.0, min(1.0, (length / 2 - abs(x)) / ramp))


def along(root, xs, height, y, size, mat, lift=0.0, name="beam"):
    """Boxes from post to post along x, following the deck's slope."""
    for a, b in zip(xs, xs[1:]):
        za, zb = height(a) + lift, height(b) + lift
        run = math.hypot(b - a, zb - za)
        part("box", (run + 0.04, size[0], size[1]), ((a + b) / 2, y, (za + zb) / 2), mat, root,
             rot=(0, -math.degrees(math.atan2(zb - za, b - a)), 0), name=name)


def ramp_wedge(root, x0, x1, z0, z1, width, mat, name="ramp"):
    """A solid ramp from (x0, z0) to (x1, z1), ground to top, width across y."""
    w = width / 2
    verts = [(x0, -w, 0), (x1, -w, 0), (x1, w, 0), (x0, w, 0), (x0, -w, z0), (x1, -w, z1), (x1, w, z1), (x0, w, z0)]
    faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.parent = root
    return ob


# Game bridges (src/systems/rendering/iso-view-v1.js scales them to each crossing's length):
# deck height and ramp length are read back by the view to lift men onto the deck.
BRIDGE_DECKS = {"bridge_stone": (12.8, 1.25, 2.6), "bridge_wood": (12.0, 1.0, 2.2)}


def build_bridge_stone(root):
    """Stone arch bridge for the game's crossings: one arch over the water, solid
    approach ramps between wing walls, a dirt roadway and parapets with coping."""
    stone = M("#9a9182", "wall", 0.9, 1.2, alt="#7d766a")
    dark = M("#6f685d", "wall", 0.9, 1.2, alt="#5d574e")
    road = M("#a68b5e", "dirt", 0.95, alt="#8e7651")
    length, deck, ramp = BRIDGE_DECKS["bridge_stone"]
    width, span, rise = 4.8, 4.6, 0.95
    height = bridge_profile(length, deck, ramp)
    flat = length / 2 - ramp
    # Arch ring over the water and the spandrel walls up to the deck.
    n = 15
    for k in range(n):
        a = math.pi * (k + 0.5) / n
        x, z = -math.cos(a) * span / 2, math.sin(a) * rise
        dx, dz = math.sin(a) * span / 2, math.cos(a) * rise
        part("box", (span * 1.6 / n, width + 0.04, 0.32), (x, 0, z), dark if k % 2 else stone, root,
             rot=(0, -math.degrees(math.atan2(dz, dx)), 0), name="voussoir")
    for x in (-span / 2 + 0.4, span / 2 - 0.4):
        part("box", (0.9, width, deck - rise), (x, 0, (deck + rise) / 2 - 0.1), stone, root, name="spandrel")
    for side in (-1, 1):
        part("box", (flat - span / 2, width, deck), (side * (flat + span / 2) / 2, 0, deck / 2), stone, root, name="abutment")
        ramp_wedge(root, side * flat, side * length / 2, deck, 0.05, width, stone)
        ramp_wedge(root, side * flat, side * length / 2, deck + 0.02, 0.07, width - 0.9, road, name="roadramp")
        # Cutwater-like quoins at the springing of the arch.
        part("box", (0.5, width + 0.3, deck * 0.7), (side * (span / 2 + 0.25), 0, deck * 0.35), dark, root, name="quoin")
    part("box", (2 * flat, width, 0.22), (0, 0, deck - 0.1), stone, root, name="deck")
    part("box", (2 * flat, width - 0.9, 0.04), (0, 0, deck + 0.02), road, root, name="roadway")
    xs = [-length / 2 + 0.3, -flat, flat, length / 2 - 0.3]
    for y in (width / 2 - 0.2, -width / 2 + 0.2):
        along(root, xs, height, y, (0.4, 0.7), stone, lift=0.35, name="parapet")
        along(root, xs, height, y, (0.5, 0.1), dark, lift=0.74, name="coping")
        for x in (xs[0], xs[-1]):
            part("box", (0.5, 0.55, 0.95), (x, y, height(x) + 0.47), dark, root, name="endpost")


def build_bridge_wood(root):
    """Timber trestle bridge along X: pile bents standing in the water, stringers,
    a plank deck that ramps down at both ends, edge beams and post-and-rail parapets."""
    post = M("#5a4630", "bark", 0.95)
    timber = M("#5f4a31", "planks", 0.9, alt="#4b3a26")
    planks = [M(c, "planks", 0.9, alt=a) for c, a in (("#8a6c4b", "#73593c"), ("#7a6243", "#644f35"), ("#937a59", "#7b6447"))]
    length, deck, ramp = BRIDGE_DECKS["bridge_wood"]
    width = 4.4
    height = bridge_profile(length, deck, ramp)
    # Bents: three piles, a cap beam and a cross brace.
    for x in (-3.0, -1.0, 1.0, 3.0):
        top = height(x) - 0.2
        for y in (-1.8, 0.0, 1.8):
            part("box", (0.26, 0.26, top + 0.4), (x, y, (top - 0.4) / 2), post, root, name="pile")
        part("box", (0.3, width - 0.2, 0.2), (x, 0, top - 0.1), timber, root, name="cap")
        part("box", (0.1, 3.9, 0.14), (x + 0.15, 0, top / 2), timber, root, rot=(math.degrees(math.atan2(top, 3.6)), 0, 0), name="brace")
    # Stringers, then planks across them with a hand's gap between.
    xs = [-length / 2, -length / 2 + ramp, length / 2 - ramp, length / 2]
    for y in (-1.6, -0.55, 0.55, 1.6):
        along(root, xs, height, y, (0.22, 0.22), timber, lift=-0.16, name="stringer")
    x, k = -length / 2 + 0.14, 0
    while x < length / 2 - 0.1:
        z = height(x)
        slope = 0 if abs(x) < length / 2 - ramp else math.degrees(math.atan2(deck, ramp)) * (-1 if x < 0 else 1)
        part("box", (0.24, width - 0.1 * (k % 3 == 1), 0.07), (x, 0.03 * (k % 2), max(0.04, z - 0.04)),
             planks[(k * 7) % 3], root, rot=(0, slope, 0), name="plank")
        x += 0.29
        k += 1
    # Edge beams and parapets: posts every 1.5 m, hand rail and mid rail along the deck.
    posts = [-length / 2 + 0.2 + i * (length - 0.4) / 8 for i in range(9)]
    for y in (width / 2 - 0.08, -width / 2 + 0.08):
        along(root, xs, height, y, (0.16, 0.3), timber, lift=-0.05, name="edge")
        for px in posts:
            part("box", (0.16, 0.16, 1.0), (px, y, height(px) + 0.5), post, root, name="railpost")
        along(root, posts, height, y, (0.1, 0.1), timber, lift=0.95, name="rail")
        along(root, posts, height, y, (0.08, 0.08), timber, lift=0.5, name="rail")


def build_tower(root, side):
    """A defensive musketry tower: rubble-stone base with loopholes, a jettied
    timber fighting room with firing slits and musket barrels poking out, a
    pyramid roof and the nation's flag on a short mast."""
    french = side == "fr"
    stone = weathered(None, stone="#a9a08d")
    timber = M("#6b4a2d", "planks", 0.8)
    dark = M("#3b2717", "planks", 0.8)
    slit = M("#16130f", "plain", 0.4)
    b, base_h = 4.6, 4.4
    part("box", (b + 0.5, b + 0.5, 0.6), (0, 0, 0.3), weathered(None, stone="#8c8577"), root, name="plinth")
    # Battered (slightly tapering) stone base.
    part("cyl", (b * 0.74, base_h, b * 0.7), (0, 0, base_h / 2 + 0.3), stone, root, rot=(0, 0, 45), name="base", segments=4, smooth=False)
    part("box", (b + 0.3, b + 0.3, 0.28), (0, 0, base_h + 0.3), M("#cfc6b0", "plain", 0.8), root, name="course")
    for sgn_x, sgn_y in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        for k in (-0.9, 0.9):
            x = sgn_x * (b / 2 - 0.12) + (k if sgn_y else 0)
            y = sgn_y * (b / 2 - 0.12) + (k if sgn_x else 0)
            part("box", (0.14 if sgn_x else 0.16, 0.16 if sgn_x else 0.14, 0.7), (x, y, 2.8), slit, root, name="loophole")
    door(root, 0, -b / 2 + 0.05, 1.1, 2.0, color="#3d2a1a")
    # Jettied timber fighting room on corbels.
    u, up_h, z0 = b + 1.1, 2.8, base_h + 0.45
    for x in (-u / 2 + 0.4, 0, u / 2 - 0.4):
        for y in (-1, 1):
            part("box", (0.3, 0.9, 0.3), (x, y * (b / 2 + 0.2), z0 - 0.1), dark, root, name="corbel")
            part("box", (0.9, 0.3, 0.3), (y * (b / 2 + 0.2), x, z0 - 0.1), dark, root, name="corbel")
    part("box", (u, u, up_h), (0, 0, z0 + up_h / 2), timber, root, name="room")
    for x in (-u / 2, u / 2):
        for y in (-u / 2, u / 2):
            part("box", (0.3, 0.3, up_h + 0.1), (x, y, z0 + up_h / 2), dark, root, name="post")
    part("box", (u + 0.12, u + 0.12, 0.22), (0, 0, z0 + 0.15), dark, root, name="sill")
    part("box", (u + 0.12, u + 0.12, 0.22), (0, 0, z0 + up_h - 0.1), dark, root, name="plate")
    # Firing slits, three a side, with barrels poking out on the two faces the camera sees.
    for i in (-1, 0, 1):
        for face, (nx, ny) in enumerate(((0, -1), (1, 0), (0, 1), (-1, 0))):
            x = nx * (u / 2 + 0.02) + (i * 1.5 if ny else 0)
            y = ny * (u / 2 + 0.02) + (i * 1.5 if nx else 0)
            part("box", (0.75 if ny else 0.06, 0.06 if ny else 0.75, 0.32), (x, y, z0 + 1.55), slit, root, name="slit")
            if face < 2 and i != 0:
                part("cyl", (0.03, 1.1), (x + nx * 0.5, y + ny * 0.5, z0 + 1.52), M("#2b2b2b", "plain", 0.4, metal=0.6), root,
                     rot=(90 if ny else 0, 90 if nx else 0, 0), name="barrel")
    # Pyramid roof of shingles, a little overhang, with a mast and the flag.
    rz = z0 + up_h
    kit.pyramid(root, u + 0.9, rz, 2.6, "shingle", "#665a4c")
    part("cyl", (0.06, 3.0, 0.04), (0, 0, rz + 2.6 + 1.3), M("#d8d2c4", "plain", 0.5), root, name="pole")
    part("ball", (0.12,), (0, 0, rz + 2.6 + 2.85), M("#c9a33c", "plain", 0.3, metal=0.9), root, name="finial")
    fw, fh, fz = 1.8, 1.2, rz + 2.6 + 2.2
    if french:
        for i, c in enumerate(("#24315c", "#efeee8", "#b02a2e")):
            part("box", (fw / 3, 0.05, fh), (fw / 6 + i * fw / 3, 0, fz), M(c, "cloth", 0.9), root, name="stripe")
    else:
        part("box", (fw, 0.05, fh), (fw / 2, 0, fz), M("#22336b", "cloth", 0.9), root, name="flag")
        for a in (33, -33):
            part("box", (2.05, 0.06, 0.15), (fw / 2, 0, fz), M("#f2efe6", "cloth"), root, rot=(0, a, 0), name="saltire")
        part("box", (fw, 0.07, 0.3), (fw / 2, 0, fz), M("#f2efe6", "cloth"), root, name="cross")
        part("box", (0.3, 0.07, fh), (fw / 2, 0, fz), M("#f2efe6", "cloth"), root, name="cross")
        part("box", (fw, 0.08, 0.17), (fw / 2, 0, fz), M("#c0282d", "cloth"), root, name="cross")
        part("box", (0.17, 0.08, fh), (fw / 2, 0, fz), M("#c0282d", "cloth"), root, name="cross")


# --- field hospital ------------------------------------------------------------------
def ridge_tent(root, x, y, length, width, height, canvas, dark, open_front=True):
    """A ridge tent: a canvas prism with its gables, ridge pole and guy ropes."""
    # Two canvas slopes from the ridge down to the ground, and the gables.
    half = width / 2
    slant, tilt = math.hypot(half, height), math.degrees(math.atan2(height, half))
    for sy in (-1, 1):
        part("box", (length, slant, 0.05), (x, y + sy * half / 2, height / 2), canvas, root, rot=(-sy * tilt, 0, 0), name="slope")
    for ex in (-1, 1):
        # A three-sided cone is a triangle: turned to stand across the tent, its point up.
        gable = empty("gable", root, (x + ex * length / 2, y, 0), (90, 0, 0))
        tri = part("cyl", (1.0, 0.04), (0, height / 3, 0), canvas, gable, rot=(0, 90, 0), name="gable", segments=3, smooth=False)
        tri.scale = (half / 0.866, 2 * height / 3, 1)
    part("cyl", (0.05, length + 0.4), (x, y, height + 0.02), dark, root, rot=(0, 90, 0), name="ridge")
    for ex in (-1, 1):
        part("cyl", (0.05, height + 0.2), (x + ex * (length / 2 + 0.05), y, (height + 0.2) / 2), dark, root, name="pole")
    if open_front:
        # The near gable stands open: a dark doorway with the flaps tied back.
        part("box", (0.04, width * 0.42, height * 0.62), (x - length / 2 - 0.03, y, height * 0.31), M("#2a241c", "plain", 0.9), root,
             name="door")
        for sy in (-1, 1):
            part("box", (0.05, width * 0.18, height * 0.6), (x - length / 2 - 0.08, y + sy * width * 0.27, height * 0.3), canvas, root,
                 rot=(0, 0, sy * 25), name="flap")
    for sx in (-1, 1):
        for sy in (-1, 1):
            part("cyl", (0.012, 1.6), (x + sx * length * 0.38, y + sy * (width / 2 + 0.55), 0.55), M("#8a7a5c", "plain", 0.8), root,
                 rot=(sy * 48, 0, 0), name="guy")
            part("box", (0.06, 0.06, 0.25), (x + sx * length * 0.38, y + sy * (width / 2 + 1.05), 0.1), dark, root, name="peg")


def build_hospital(root, side):
    """A field hospital (an ambulance, after Larrey): two canvas tents, a light
    two-wheeled ambulance wagon, stretchers laid out, chests and a water cask,
    and the nation's flag on a pole."""
    canvas = M("#e6e0cf", "cloth", 0.95, scale=2, alt="#d6cfba")
    dark = M("#5a4026", "planks", 0.8)
    ridge_tent(root, 0, 0, 5.2, 3.6, 2.8, canvas, dark)
    ridge_tent(root, 0.6, 3.6, 3.4, 2.6, 2.2, canvas, dark, open_front=False)
    # The wagon: a box body with a canvas tilt on two wheels and its shafts down.
    wagon = empty("wagon", root, (-4.4, -0.6, 0), (0, 0, 70))
    body = M("#4d5a3a" if side == "fr" else "#5d646b", "planks", 0.8)
    part("box", (1.1, 2.0, 0.6), (0, 0, 1.0), body, wagon, name="wagonbody")
    part("cyl", (0.62, 2.0, 0.62), (0, 0, 1.3), canvas, wagon, rot=(90, 0, 0), name="tilt", segments=16).scale = (1, 1, 0.7)
    for x in (-0.68, 0.68):
        part("cyl", (0.62, 0.08), (x, 0.2, 0.62), dark, wagon, rot=(0, 90, 0), name="wheel", segments=18)
        part("cyl", (0.1, 0.12), (x, 0.2, 0.62), M("#2a2a2a", "plain", 0.5, metal=0.5), wagon, rot=(0, 90, 0), name="hub")
    for x in (-0.4, 0.4):
        part("box", (0.07, 2.2, 0.07), (x, -2.0, 0.45), dark, wagon, rot=(-18, 0, 0), name="shaft")
    # Stretchers on the ground before the tent: two poles and the canvas between.
    for i, (x, y) in enumerate(((-3.4, 2.2), (-3.2, 3.4))):
        st = empty("stretcher", root, (x, y, 0.12), (0, 0, 8 * (1 - 2 * i)))
        for sy in (-0.28, 0.28):
            part("cyl", (0.035, 2.3), (0, sy, 0), dark, st, rot=(0, 90, 0), name="handle")
        part("box", (1.8, 0.52, 0.03), (0, 0, 0.01), M("#cfc6ae", "cloth", 0.95), st, name="sling")
    for x, y, r in ((2.9, -1.4, 10), (3.4, -0.6, -20)):
        part("box", (0.8, 0.55, 0.5), (x, y, 0.25), dark, root, rot=(0, 0, r), name="chest")
    part("cyl", (0.32, 0.8, 0.28), (3.2, 0.6, 0.4), M("#6b4a2d", "planks", 0.8), root, name="cask")
    # The flag on its pole beside the tent.
    fx, fy, fz = 2.6, 2.0, 4.6
    part("cyl", (0.05, 5.0, 0.035), (fx, fy, 2.5), M("#d8d2c4", "plain", 0.5), root, name="pole")
    fw, fh = 1.5, 1.0
    if side in iso_nation_buildings.SIDE:
        iso_nations.banner(root, iso_nation_buildings.SIDE[side], fx, fy, fz + fh / 2, fw, fh)
    elif side == "fr":
        for i, c in enumerate(("#24315c", "#efeee8", "#b02a2e")):
            part("box", (fw / 3, 0.05, fh), (fx + fw / 6 + i * fw / 3, fy, fz), M(c, "cloth", 0.9), root, name="stripe")
    else:
        part("box", (fw, 0.05, fh), (fx + fw / 2, fy, fz), M("#22336b", "cloth", 0.9), root, name="flag")
        part("box", (fw, 0.07, 0.24), (fx + fw / 2, fy, fz), M("#f2efe6", "cloth"), root, name="cross")
        part("box", (0.24, 0.07, fh), (fx + fw / 2, fy, fz), M("#f2efe6", "cloth"), root, name="cross")
        part("box", (fw, 0.08, 0.13), (fx + fw / 2, fy, fz), M("#c0282d", "cloth"), root, name="cross")
        part("box", (0.13, 0.08, fh), (fx + fw / 2, fy, fz), M("#c0282d", "cloth"), root, name="cross")


# --- field-work kit (trenches) ---------------------------------------------------
# --- work sites -------------------------------------------------------------------
def pennant(root, x, y, colors, height=3.2):
    """A small camp flag on a staff, the side's colours (fr tricolour, br red/blue)."""
    part("cyl", (0.045, height, 0.035), (x, y, height / 2), M("#6b4a2e", "bark"), root, name="staff", segments=8)
    fw, fh = 0.95, 0.6
    for i, c in enumerate(colors):
        part("box", (fw / len(colors), 0.04, fh), (x + fw / len(colors) * (i + 0.5), y, height - fh / 2 - 0.08),
             M(c, "cloth", 0.9), root, name="pennant")


def log(root, length, r, loc, rot=(0, 90, 0), name="log"):
    part("cyl", (r, length), loc, M("#6a4a2f", "bark", 0.9, scale=1.4), root, rot=rot, name=name, segments=12)
    # Pale cut ends.
    axis = Vector((1, 0, 0)) if rot[1] else Vector((0, 1, 0))
    for sgn in (-1, 1):
        end = Vector(loc) + axis * sgn * (length / 2 + 0.005)
        part("cyl", (r * 0.92, 0.02), tuple(end), M("#c9a774", "plain", 0.8), root, rot=rot, name="cut", segments=12)


def build_lumbercamp(root, side):
    """A woodcutters' camp: an open lean-to shed over split wood, a pile of
    trunks, a chopping block with its axe, a sawhorse and chips on the ground."""
    rng = random.Random(41)
    # A trodden patch of bare earth (round-edged, not a slab).
    kit.yard(root, 3.2, 2.35, (0, 0.2), "#7a6347")
    # The shed: four posts, a plank roof sloping to the front.
    wood = M("#6e4c2e", "planks", 0.85)
    for x in (-1.7, 1.7):
        part("box", (0.16, 0.16, 2.5), (x, 1.75, 1.25), wood, root, name="post")
        part("box", (0.16, 0.16, 1.9), (x, 0.35, 0.95), wood, root, name="post")
    part("box", (3.9, 1.75, 0.08), (0, 1.05, 2.22), M("#7b5636", "planks", 0.85, scale=1.4), root, rot=(-12, 0, 0), name="roof")
    # Split wood stacked under it, end out.
    for row in range(4):
        for k in range(11):
            x = -1.45 + k * 0.29 + (0.14 if row % 2 else 0)
            if x > 1.5:
                continue
            part("box", (0.25, 1.1, 0.2), (x, 1.15, 0.14 + row * 0.21), M("#b48a58" if (k + row) % 3 else "#9c7448", "plain", 0.85),
                 root, rot=(0, 0, rng.uniform(-4, 4)), name="split")
    # A pile of trunks in front, three, two and one.
    for row, count in enumerate((3, 2, 1)):
        for k in range(count):
            y = -0.95 + (k - (count - 1) / 2) * 0.42
            log(root, 2.8, 0.2, (-1.5, y, 0.22 + row * 0.36), name="trunk")
    # Chopping block with the axe in it, and chips about.
    part("cyl", (0.32, 0.55), (1.35, -0.85, 0.3), M("#7a5a3a", "bark", 0.9), root, name="block", segments=14)
    part("cyl", (0.3, 0.02), (1.35, -0.85, 0.585), M("#c9a774", "plain", 0.8), root, name="blocktop", segments=14)
    part("box", (0.05, 0.05, 0.8), (1.45, -0.85, 0.95), M("#8a6a44", "plain", 0.7), root, rot=(0, 28, 0), name="haft")
    part("box", (0.26, 0.04, 0.14), (1.3, -0.85, 0.63), M("#6d7378", "plain", 0.35, metal=0.8), root, rot=(0, 28, 0), name="axehead")
    for i in range(14):
        part("box", (0.12, 0.05, 0.02), (1.35 + rng.uniform(-0.8, 0.8), -0.85 + rng.uniform(-0.7, 0.6), 0.05),
             M("#c7a46f", "plain", 0.85), root, rot=(0, 0, rng.uniform(0, 180)), name="chip")
    # A sawhorse with a trunk across it.
    for x in (0.35, 1.25):
        for a in (22, -22):
            part("box", (0.08, 0.08, 0.95), (x, 0.0 + (0.12 if a > 0 else -0.12), 0.44), wood, root, rot=(a, 0, 0), name="leg")
    log(root, 1.9, 0.16, (0.8, 0.0, 0.92), name="sawlog")
    pennant(root, 2.6, 1.9, ("#24315c", "#efeee8", "#b02a2e") if side == "fr" else ("#c0282d", "#22336b"))


def build_sawmill(root, side):
    """A sawmill: a timber-framed shed under a tiled roof, open at the front
    on a frame saw with a trunk in it, planks stacked to dry under a little
    roof of their own, trunks waiting, sawdust on a trodden yard."""
    rng = random.Random(53)
    kit.yard(root, 3.4, 2.6, (0, 0.1), "#7a6347")
    timber = M("#5d3f25", "planks", 0.85)
    # The shed: a plank back wall, sides of timber posts, a pitched tiled roof.
    part("box", (3.6, 0.14, 2.4), (0, 1.75, 1.2), M("#7b5636", "planks", 0.85, scale=1.3), root, name="backwall")
    for x in (-1.8, -0.6, 0.6, 1.8):
        part("box", (0.18, 0.18, 2.5), (x, 1.75, 1.25), timber, root, name="post")
        part("box", (0.18, 0.18, 2.5), (x, 0.15, 1.25), timber, root, name="post")
    for y in (0.15, 1.75):
        part("box", (3.8, 0.2, 0.2), (0, y, 2.5), timber, root, name="beam")
    for x in (-1.85, 1.85):
        part("box", (0.12, 1.6, 2.4), (x, 0.95, 1.2), M("#7b5636", "planks", 0.85, scale=1.3), root, name="sidewall")
    gable_roof(root, 4.3, 2.4, 2.55, 0.95, "#92503a", "tiles", seed=6, at=(0, 0.95))
    # The frame saw in the open front: two uprights, a cross bar, a blade,
    # the trunk laid through it on trestles.
    for x in (-0.35, 0.35):
        part("box", (0.12, 0.12, 2.0), (x, -0.25, 1.0), timber, root, name="sawframe")
    part("box", (0.95, 0.12, 0.12), (0, -0.25, 2.0), timber, root, name="sawbar")
    part("box", (0.04, 0.02, 1.4), (0, -0.25, 1.15), M("#8a9196", "plain", 0.3, metal=0.85), root, name="blade")
    for x in (-1.2, 1.2):
        for a in (20, -20):
            part("box", (0.09, 0.09, 0.85), (x, -0.25 + (0.1 if a > 0 else -0.1), 0.4), timber, root, rot=(a, 0, 0), name="trestle")
    log(root, 3.2, 0.24, (0, -0.25, 0.86), name="sawlog")
    # Planks stacked to dry, spaced with stickers, under a lean-to roof.
    for row in range(6):
        for k in range(5):
            part("box", (2.0, 0.24, 0.05), (-2.6, -0.9 + k * 0.29, 0.1 + row * 0.11), M("#c7a06a" if (k + row) % 2 else "#b88f5c", "plain", 0.85),
                 root, rot=(0, 0, 90 + rng.uniform(-1.5, 1.5)), name="plank")
        part("box", (0.08, 1.5, 0.04), (-2.6, -0.32, 0.15 + row * 0.11), timber, root, name="sticker")
    part("box", (1.2, 2.3, 0.06), (-2.6, -0.32, 1.25), M("#7b5636", "planks", 0.85), root, rot=(0, 12, 0), name="leanroof")
    for y in (-1.3, 0.6):
        part("box", (0.1, 0.1, 1.25), (-2.1, y, 0.62), timber, root, name="leanpost")
    # Trunks waiting their turn.
    for row, count in enumerate((3, 2)):
        for k in range(count):
            log(root, 2.6, 0.22, (2.7, -0.7 + (k - (count - 1) / 2) * 0.46, 0.23 + row * 0.4), rot=(90, 0, 0), name="trunk")
    # Sawdust about the saw.
    for i in range(22):
        part("box", (0.16, 0.12, 0.015), (rng.uniform(-1.4, 1.4), -0.25 + rng.uniform(-0.8, 0.5), 0.04),
             M("#e0c48e", "plain", 0.9), root, rot=(0, 0, rng.uniform(0, 180)), name="sawdust")
    pennant(root, 1.9, -0.9, ("#24315c", "#efeee8", "#b02a2e") if side == "fr" else ("#c0282d", "#22336b"))


def build_windmill(root, side=None, turn=20):
    """A tower mill: a tapering whitewashed stone tower, a thatched cap
    turned to the wind, four lattice sails at `turn` degrees, a door and a sack or two."""
    rng = random.Random(61)
    kit.yard(root, 2.6, 2.6, (0, 0), "#7a6347")
    wall = weathered("#ddd5c2", stone="#a3957b", bare=0.15)
    part("cyl", (1.55, 5.6, 1.15), (0, 0, 2.8), wall, root, name="tower", segments=20)
    part("cyl", (1.65, 0.35), (0, 0, 0.17), M("#9c9585", "wall", 0.9, alt="#7d766a"), root, name="footing", segments=20)
    kit.cone_roof(root, 1.42, 5.5, 1.75, "thatch", "#94845c", sides=12)
    door(root, 0, -1.48, 0.95, 1.8, color="#4a3220")
    for z in (2.6, 4.3):
        part("box", (0.4, 0.12, 0.55), (0.0, -1.38 + (z - 2.6) * 0.12, z), M("#2b2e31", "plain", 0.5), root, name="window")
    # The sails on their shaft, out over the door side.
    hub = (0, -1.45, 5.7)
    part("cyl", (0.16, 0.7), (hub[0], hub[1] + 0.25, hub[2]), M("#5d3f25", "plain", 0.8), root, rot=(90, 0, 0), name="shaft")
    frame = M("#6b4a2d", "planks", 0.85)
    cloth = M("#e8e0cc", "cloth", 0.9)
    def spar(length, width, thick, along_, side_, r, mat, back, name):
        """A lath in the plane of the sails: `along_` from the hub on the arm at angle r, `side_` beside it."""
        x, z = math.cos(r) * along_ - math.sin(r) * side_, math.sin(r) * along_ + math.cos(r) * side_
        part("box", (length, thick, width), (hub[0] + x, hub[1] - back, hub[2] + z), mat, root, rot=(0, -math.degrees(r), 0), name=name)
    for k in range(4):
        r = math.radians(k * 90 + turn)
        spar(3.4, 0.13, 0.1, 1.7, 0, r, frame, 0.1, "stock")
        spar(2.5, 0.06, 0.05, 2.1, 0.72, r, frame, 0.12, "rail")
        spar(2.5, 0.05, 0.05, 2.1, 0.37, r, frame, 0.12, "rail")
        for i in range(9):
            spar(0.05, 0.74, 0.05, 0.85 + i * 0.31, 0.36, r, frame, 0.13, "lath")
        # The cloth is reefed: half the lattice shows.
        spar(1.45, 0.62, 0.03, 1.62, 0.37, r, cloth, 0.17, "sail")
    part("ball", (0.24,), hub[:1] + (hub[1] - 0.15,) + hub[2:], M("#4a3220", "planks", 0.8), root, name="boss", segments=12)
    for i in range(3):
        part("ball", (0.28, 1.0, 0.8, 1.1), (1.4 + i * 0.45, -1.2 + rng.uniform(-0.1, 0.1), 0.3), M("#c7b38a", "cloth", 0.95), root, name="sack")
    if side:
        pennant(root, -1.9, -1.0, ("#24315c", "#efeee8", "#b02a2e") if side == "fr" else ("#c0282d", "#22336b"), height=2.6)


def build_smithy(root, side=None):
    """A smithy: a low stone forge with a slate roof and a tall chimney, an
    open front under a lean-to where the anvil stands, a quench tub, a pile
    of iron bars and a grindstone."""
    rng = random.Random(67)
    kit.yard(root, 3.1, 2.5, (0, 0), "#6b5a46")
    forge = empty("forge", root, loc=(0, 0.6, 0))
    house(forge, 3.8, 2.6, 2.4, "#a0988a", "#59626d", roof_pat="slate", roof_h=1.3, wall_pat="wall", overhang=0.25)
    chimney(root, 1.4, 1.1, 1.2, 4.5, 0.85, 0.8, pots=1)
    door(root, -0.9, -0.72, 1.0, 1.9, color="#3d2a1a")
    # The forge's glow through its arch.
    part("box", (0.9, 0.06, 0.8), (0.7, -0.72, 0.85), M("#ff7a2a", "plain", 0.4), root, name="glow")
    timber = M("#5d3f25", "planks", 0.85)
    part("box", (3.6, 1.6, 0.07), (0, -1.45, 1.95), M("#7b5636", "planks", 0.85), root, rot=(14, 0, 0), name="leanto")
    for x in (-1.7, 1.7):
        part("box", (0.14, 0.14, 1.9), (x, -2.15, 0.95), timber, root, name="post")
    # The anvil on its block, a quench tub, iron bars, a grindstone.
    part("cyl", (0.3, 0.6), (0.2, -1.5, 0.3), M("#6a4a2f", "bark", 0.9), root, name="block", segments=12)
    part("box", (0.62, 0.24, 0.24), (0.2, -1.5, 0.72), M("#3a3d40", "plain", 0.35, metal=0.9), root, name="anvil")
    part("cyl", (0.35, 0.5), (-1.1, -1.7, 0.25), M("#6e4c2e", "planks", 0.85), root, name="tub", segments=14)
    part("cyl", (0.31, 0.02), (-1.1, -1.7, 0.5), M("#2c3a40", "plain", 0.2), root, name="water", segments=14)
    for i in range(6):
        part("box", (1.3, 0.07, 0.07), (1.4, -1.9 + i * 0.09, 0.05 + (i % 2) * 0.07), M("#55595d", "plain", 0.4, metal=0.8), root,
             rot=(0, 0, rng.uniform(-6, 6)), name="bar")
    part("cyl", (0.45, 0.14), (-1.6, -0.9, 0.55), M("#b8ad97", "plain", 0.9), root, rot=(90, 0, 0), name="grindstone", segments=16)
    if side:
        pennant(root, 2.0, -1.0, ("#24315c", "#efeee8", "#b02a2e") if side == "fr" else ("#c0282d", "#22336b"), height=2.6)


def build_woodpile(root):
    """The woodcutter's yard: stacked logs between stakes, split billets, the axe in the block."""
    rng = random.Random(71)
    for row, n in enumerate((6, 5, 4, 3)):
        for i in range(n):
            log(root, 2.5 + rng.uniform(-0.12, 0.12), 0.19, (-0.3 + rng.uniform(-0.05, 0.05), 0.5 + (i - (n - 1) / 2) * 0.4, 0.2 + row * 0.34))
    for x in (-1.2, 0.6):
        for y in (-0.72, 1.72):
            part("cyl", (0.06, 1.3), (x, y, 0.65), M("#54402b", "bark", 0.9), root, name="stake", segments=6)
    part("cyl", (0.32, 0.55), (1.5, -1.3, 0.27), M("#6a4a2f", "bark", 0.9), root, name="block", segments=14)
    part("cyl", (0.3, 0.02), (1.5, -1.3, 0.56), M("#c9a774", "plain", 0.8), root, name="top", segments=14)
    part("cyl", (0.03, 0.8), (1.68, -1.42, 0.92), M("#a07a4a", "plain", 0.7), root, rot=(24, 30, 0), name="haft", segments=8)
    part("box", (0.07, 0.24, 0.16), (1.5, -1.3, 0.62), M("#5b6065", "plain", 0.35, metal=0.9), root, name="axe")
    for i in range(22):
        part("box", (0.52, 0.13, 0.12), (rng.uniform(0.7, 2.5), rng.uniform(-2.2, -0.7), 0.06 + 0.1 * (i % 3 == 0)), M(rng.choice(("#c9a774", "#b78f5b", "#94713f")), "planks", 0.9), root,
             rot=(0, 0, rng.uniform(0, 180)), name="billet")


def build_market(root):
    """A market stall under a striped awning: baskets of apples and cabbages, loaves on the board, a barrel and sacks beside it."""
    rng = random.Random(73)
    timber, board = M("#5d3f25", "planks", 0.85), M("#8a6641", "planks", 0.85)
    part("box", (3.2, 1.2, 0.1), (0, 0, 0.92), board, root, name="board")
    part("box", (3.1, 0.06, 0.7), (0, -0.56, 0.5), M("#75553a", "planks", 0.9), root, name="front")
    for x in (-1.5, 1.5):
        part("box", (0.1, 0.1, 2.0), (x, -0.8, 1.0), timber, root, name="post")
        part("box", (0.1, 0.1, 2.6), (x, 0.8, 1.3), timber, root, name="post")
    for i in range(8):
        part("box", (0.43, 2.0, 0.05), (-1.5 + i * 0.43, -0.05, 2.36), M("#8f4034" if i % 2 else "#cdc2a6", "cloth", 0.9), root, rot=(17, 0, 0), name="awning")
        part("box", (0.43, 0.04, 0.24), (-1.5 + i * 0.43, -1.0, 1.98), M("#8f4034" if i % 2 else "#cdc2a6", "cloth", 0.9), root, name="valance")
    for x, tone, r in ((-1.15, "#b23a2c", 0.07), (-0.45, "#7f9a4a", 0.12), (0.3, "#c98b3f", 0.11), (1.05, "#d8b35a", 0.08)):
        part("cyl", (0.3, 0.2, 0.33), (x, -0.15, 1.07), M("#a37c48", "straw", 0.9), root, name="basket", segments=14)
        for _ in range(14):
            part("ball", (r, 1.0, 1.0, 0.85), (x + rng.uniform(-0.2, 0.2), -0.15 + rng.uniform(-0.2, 0.2), 1.2 + rng.uniform(0, 0.1)), M(tone, "plain", 0.7), root, name="ware", segments=10)
    clutter(root, 2.2, -0.2, "barrel")
    for i in range(3):
        part("ball", (0.3, 1.0, 0.8, 1.15), (-2.1 + i * 0.12, -0.7 + i * 0.5, 0.32), M("#c7b38a", "cloth", 0.95), root, name="sack")


def build_markethall(root):
    """The market of a small town: an open hall of oak posts under a broad tiled roof with a bell
    turret, stalls with striped awnings before it, baskets, sacks, barrels and a scale."""
    rng = random.Random(101)
    kit.yard(root, 6.6, 5.0, (0, 0), "#80745f")
    oak, board = M("#5d3f25", "planks", 0.85), M("#8a6641", "planks", 0.85)
    hall = empty("hall", root, (0, 1.1, 0))
    part("box", (8.4, 4.4, 0.16), (0, 0, 0.08), M("#a39a86", "wall", 0.95), hall, name="floor")
    for x in (-3.8, -1.27, 1.27, 3.8):
        for y in (-1.9, 1.9):
            part("box", (0.36, 0.36, 0.4), (x, y, 0.32), M("#b3aa95", "wall", 0.95), hall, name="base")
            part("box", (0.22, 0.22, 2.5), (x, y, 1.6), oak, hall, name="post")
            for s in (-1, 1):
                if abs(x + s * 0.6) < 4: part("box", (0.12, 0.12, 0.95), (x + s * 0.32, y, 2.45), oak, hall, rot=(0, s * 42, 0), name="brace")
    for y in (-1.9, 1.9): part("box", (8.0, 0.26, 0.26), (0, y, 2.86), oak, hall, name="plate")
    kit.gable_roof(hall, 8.6, 4.8, 2.95, 2.3, "#96553d", kind="tiles", seed=17, hip=1.5)
    part("box", (0.9, 0.9, 0.9), (0, 0, 5.35), M("#d9ceb4", "wall", 0.9), hall, name="turret")
    part("ball", (0.2, 1, 1, 1.1), (0, -0.47, 5.45), M("#b08a3a", "plain", 0.35, metal=0.9), hall, name="bell", segments=14)
    kit.pyramid(empty("cap", hall, (0, 0, 0)), 1.25, 5.8, 1.1, "slate", "#59626d")
    for x in (-2.5, 0.0, 2.5):                                  # tables in the shade of the hall
        part("box", (1.9, 0.9, 0.09), (x, -0.9, 0.98), board, hall, name="table")
        part("box", (1.7, 0.7, 0.8), (x, -0.9, 0.55), M("#6d4f35", "planks", 0.9), hall, name="trestle")
        for _ in range(9):
            part("ball", (0.13, 1.2, 0.9, 0.7), (x + rng.uniform(-0.8, 0.8), -0.9 + rng.uniform(-0.3, 0.3), 1.1), M(rng.choice(("#c98b3f", "#d8b35a", "#7f9a4a", "#b8c0b2")), "plain", 0.7), hall, name="ware", segments=10)
    for x, y, turn, a, b in ((-3.6, -2.5, 6, "#8f4034", "#cdc2a6"), (0.2, -2.9, -4, "#3f587c", "#d2c8ae"), (3.9, -2.4, -10, "#6f7a45", "#d2c8ae")):
        stall = empty("stall", root, (x, y, 0), (0, 0, turn))
        part("box", (2.5, 1.0, 0.1), (0, 0, 0.9), board, stall, name="board")
        part("box", (2.4, 0.06, 0.7), (0, -0.46, 0.5), M("#75553a", "planks", 0.9), stall, name="front")
        for sx in (-1.15, 1.15):
            part("box", (0.09, 0.09, 1.85), (sx, -0.7, 0.92), oak, stall, name="post"); part("box", (0.09, 0.09, 2.35), (sx, 0.7, 1.17), oak, stall, name="post")
        for i in range(6):
            tone = M(a if i % 2 else b, "cloth", 0.9)
            part("box", (0.43, 1.75, 0.05), (-1.08 + i * 0.43, -0.04, 2.14), tone, stall, rot=(17, 0, 0), name="awning"); part("box", (0.43, 0.04, 0.2), (-1.08 + i * 0.43, -0.87, 1.8), tone, stall, name="valance")
        for bx, tone, r in ((-0.75, "#b23a2c", 0.07), (0.0, "#7f9a4a", 0.12), (0.75, "#d8b35a", 0.1)):
            part("cyl", (0.28, 0.2, 0.3), (bx, -0.12, 1.04), M("#a37c48", "straw", 0.9), stall, name="basket", segments=14)
            for _ in range(9): part("ball", (r, 1, 1, 0.85), (bx + rng.uniform(-0.18, 0.18), -0.12 + rng.uniform(-0.18, 0.18), 1.17 + rng.uniform(0, 0.08)), M(tone, "plain", 0.7), stall, name="ware", segments=10)
    clutter(root, 5.4, -0.6, "barrel"); clutter(root, -5.3, 0.2, "barrel")
    for i in range(5): part("ball", (0.3, 1.0, 0.8, 1.15), (-5.2 + i * 0.3, -1.1 + (i % 2) * 0.5, 0.32), M("#c7b38a", "cloth", 0.95), root, name="sack")


def build_church(root):
    """The parish church: a nave of pale stone under slate, buttresses and tall windows, a square
    west tower with louvred bell openings and a slate spire, a low churchyard wall with graves."""
    rng = random.Random(103)
    stone, trim, slate = "#cfc4a8", M("#e2dac3", "wall", 0.9), "#56606b"
    kit.yard(root, 6.6, 4.4, (0, 0), "#7b7454")
    nave = empty("nave", root, (1.5, 0.6, 0))
    house(nave, 7.2, 4.2, 4.0, stone, slate, roof_pat="slate", roof_h=2.9, wall_pat="wall", overhang=0.22)
    glass = M("#33465a", "plain", 0.8)
    for s in (-1, 1):
        for x in (-2.3, -0.4, 1.5):
            part("box", (0.72, 0.1, 1.9), (x, s * 2.12, 2.3), trim, nave, name="frame"); part("cyl", (0.36, 0.1), (x, s * 2.12, 3.25), trim, nave, rot=(90, 0, 0), name="arch", segments=20)
            part("box", (0.46, 0.14, 1.75), (x, s * 2.13, 2.3), glass, nave, name="glass"); part("cyl", (0.23, 0.14), (x, s * 2.14, 3.18), glass, nave, rot=(90, 0, 0), name="glass", segments=18)
        for x in (-3.3, -1.35, 0.55, 2.5, 3.4):
            part("box", (0.36, 0.55, 2.9), (x, s * 2.3, 1.45), M("#bfb497", "wall", 0.95), nave, name="buttress"); part("box", (0.42, 0.6, 0.12), (x, s * 2.3, 2.94), trim, nave, rot=(s * -24, 0, 0), name="cope")
    tower = empty("tower", root, (-3.5, 0.6, 0))
    part("box", (3.0, 3.0, 7.0), (0, 0, 3.5), weathered(None, stone=stone), tower, name="walls")
    for z in (0.35, 4.7, 7.0): part("box", (3.2, 3.2, 0.2), (0, 0, z), trim, tower, name="course")
    for dx, dy, rot in ((0, -1.5, 0), (0, 1.5, 0), (-1.5, 0, 90), (1.5, 0, 90)):
        o = empty("bells", tower, (dx, dy, 0), (0, 0, rot))
        for x in (-0.45, 0.45):
            part("box", (0.6, 0.12, 1.35), (x, 0, 5.75), M("#33302c", "plain", 0.9), o, name="opening")
            for k in range(5): part("box", (0.58, 0.16, 0.05), (x, 0, 5.25 + k * 0.25), M("#7a6a52", "planks", 0.9), o, rot=(24, 0, 0), name="louvre")
    door(tower, 0, -1.54, 1.3, 2.3, color="#5a2f22")
    part("cyl", (0.62, 0.14), (0, -1.52, 3.75), trim, tower, rot=(90, 0, 0), name="clock", segments=24); part("cyl", (0.5, 0.18), (0, -1.52, 3.75), M("#27324a", "plain", 0.5), tower, rot=(90, 0, 0), name="dial", segments=24)
    for r, ln in ((0, 0.4), (70, 0.3)): part("box", (0.05, 0.03, ln), (math.sin(math.radians(r)) * ln / 2, -1.63, 3.75 + math.cos(math.radians(r)) * ln / 2), M("#d8b45a", "plain", 0.4, metal=0.8), tower, rot=(0, r, 0), name="hand")
    kit.pyramid(tower, 3.3, 7.1, 4.4, "slate", slate)
    gold = M("#c9a24a", "plain", 0.35, metal=0.9)
    part("box", (0.07, 0.07, 1.0), (0, 0, 11.9), gold, tower, name="cross"); part("box", (0.5, 0.07, 0.07), (0, 0, 12.1), gold, tower, name="arm")
    wall = M("#a59b84", "wall", 0.95)
    for x, ln in ((-4.9, 1.7), (1.4, 8.4)): part("box", (ln, 0.3, 0.7), (x, -3.6, 0.35), wall, root, name="yardwall")
    for x, y in ((0.3, -2.7), (1.4, -2.6), (2.5, -2.8), (3.6, -2.6), (4.6, -2.8)):
        part("box", (0.42, 0.12, 0.7), (x, y, 0.35), M("#b7b1a2", "wall", 0.95), root, rot=(rng.uniform(-6, 6), rng.uniform(-5, 5), 0), name="stone")


def build_camp(root, side):
    """A camp of the line: four white ridge tents about a fire with its kettle, muskets stacked,
    sacks and a cask, a bench of logs, and the colours on a pole."""
    rng = random.Random(83)
    kit.yard(root, 6.4, 4.6, (0, 0), "#77684c")
    canvas, dark = M("#e4dcc6", "cloth", 0.95, scale=2, alt="#cfc6ae"), M("#5a4026", "planks", 0.8)
    for x, y, turn in ((-3.7, 1.9, 74), (-0.1, 2.7, 90), (3.6, 1.9, 104), (-4.3, -1.7, 38)):
        ridge_tent(empty("tent", root, (x, y, 0), (0, 0, turn)), 0, 0, 3.1, 2.7, 2.2, canvas, dark)
    fire = empty("fire", root, (0.2, -1.2, 0))
    for i in range(9):
        a = i * 0.7; part("ball", (0.16, 1, 1, 0.8), (0.62 * math.cos(a), 0.62 * math.sin(a), 0.08), M("#8d877a", "plain", 0.9), fire, name="stone", segments=8)
    for i in range(4):
        part("cyl", (0.07, 0.9), (0, 0, 0.14), M("#3b2b1f", "bark", 0.9), fire, rot=(0, 80, i * 45), name="brand", segments=8)
    part("ball", (0.24, 1, 1, 1.2), (0, 0, 0.3), M("#ff8a30", "plain", 0.4), fire, name="glow", segments=10)
    for i in range(3):
        a = i * 2.1; part("cyl", (0.035, 1.9), (0.36 * math.cos(a), 0.36 * math.sin(a), 0.86), dark, fire, rot=(0, -24, math.degrees(a)), name="tripod", segments=6)
    part("ball", (0.27, 1, 1, 0.85), (0, 0, 0.85), M("#2c2c2c", "plain", 0.5, metal=0.6), fire, name="kettle", segments=14)
    log(root, 1.9, 0.17, (0.3, -2.7, 0.17)); log(root, 1.5, 0.17, (-1.5, -1.1, 0.17), rot=(90, 0, 0))
    steel, stock = M("#9a9ea2", "plain", 0.35, metal=0.8), M("#6b4325", "planks", 0.7)
    for cx, cy in ((2.5, -1.5), (3.8, -0.9), (3.6, -2.4)):       # muskets stacked, butts out
        for i in range(4):
            a = i * math.pi / 2 + 0.4; m = empty("musket", root, (cx + 0.34 * math.cos(a), cy + 0.34 * math.sin(a), 0), (0, -17, math.degrees(a)))
            part("box", (0.09, 0.06, 0.75), (0, 0, 0.38), stock, m, name="stock"); part("cyl", (0.026, 1.0), (0, 0, 1.2), steel, m, name="barrel", segments=6)
    clutter(root, -2.3, -2.9, "barrel")
    for i in range(3):
        part("ball", (0.3, 1.0, 0.8, 1.1), (-3.0 + i * 0.32, -2.6 - rng.uniform(0, 0.4), 0.3), M("#c7b38a", "cloth", 0.95), root, name="sack")
    pennant(root, 1.7, 0.9, ("#24315c", "#efeee8", "#b02a2e") if side == "fr" else ("#c0282d", "#22336b"), height=4.4)


def build_lodge(root):
    """The hunters' lodge: a low cabin of logs under thatch, antlers over the door, a hide on its frame and a hare on a pole."""
    kit.yard(root, 3.4, 2.7, (0, 0), "#6d5c42")
    house(empty("cabin", root, (0, 0.6, 0)), 3.6, 2.5, 1.9, "#7a5a3a", "#8d7a46", roof_pat="thatch", roof_h=1.5, wall_pat="planks", overhang=0.35)
    door(root, -0.6, -0.68, 0.9, 1.6, color="#3d2a1a")
    bone, dark = M("#d8ccb0", "plain", 0.7), M("#4f3a26", "bark", 0.9)
    for s in (-1, 1):
        part("cyl", (0.04, 0.8), (-0.6 + s * 0.28, -0.98, 2.0), bone, root, rot=(0, s * 40, 0), name="beam", segments=6)
        for k in (0.25, 0.5):
            part("cyl", (0.03, 0.36), (-0.6 + s * (0.2 + k * 0.7), -1.0, 2.0 + k * 0.62), bone, root, rot=(0, -s * 12, 0), name="tine", segments=6)
    for x in (1.7, 3.0):
        part("cyl", (0.05, 1.9), (x, -1.5, 0.95), dark, root, name="post", segments=8)
    for z in (0.4, 1.75):
        part("cyl", (0.04, 1.5), (2.35, -1.5, z), dark, root, rot=(0, 90, 0), name="rail", segments=8)
    part("box", (0.98, 0.04, 1.1), (2.35, -1.52, 1.07), M("#a9713f", "cloth", 0.95, alt="#8a5630"), root, name="hide")
    log(root, 1.6, 0.17, (-2.5, -1.3, 0.17), rot=(90, 0, 0)); log(root, 1.6, 0.17, (-2.9, -1.3, 0.17), rot=(90, 0, 0)); log(root, 1.6, 0.17, (-2.7, -1.3, 0.48), rot=(90, 0, 0))
    clutter(root, 1.1, -1.2, "barrel")


def build_fishery(root):
    """The fishermen's hut: tarred boards on short posts, nets hung to dry, a boat keel up, a rack of fish, baskets."""
    rng = random.Random(91)
    kit.yard(root, 4.0, 2.8, (0, 0), "#8a7a5a")
    house(empty("hut", root, (-0.8, 0.8, 0)), 3.0, 2.3, 1.8, "#5b5248", "#7d6a45", roof_pat="planks", roof_h=1.1, wall_pat="planks", overhang=0.3)
    door(root, -1.2, -0.38, 0.85, 1.5, color="#36566a")
    dark, net = M("#5a4632", "bark", 0.9), M("#8f8a70", "cloth", 0.95)
    boat = empty("boat", root, (-2.5, -1.8, 0), (0, 0, 14))
    part("ball", (0.62, 2.3, 0.85, 0.62), (0, 0, 0.12), M("#7a4b33", "planks", 0.8), boat, name="hull", segments=18)
    part("box", (2.6, 0.07, 0.08), (0, 0, 0.5), M("#e0d6bd", "plain", 0.7), boat, name="keel")
    for x in (1.2, 3.4):
        part("cyl", (0.05, 1.9), (x, -0.2, 0.95), dark, root, name="post", segments=8)
    part("cyl", (0.04, 2.4), (2.3, -0.2, 1.85), dark, root, rot=(0, 90, 0), name="rail", segments=8)
    for i in range(12):                                   # the net, in folds with its corks
        x = 1.28 + i * 0.185; part("box", (0.02, 0.02, 1.35), (x, -0.2, 1.15), net, root, rot=(0, 9 * (-1) ** i, 0), name="mesh")
        part("ball", (0.06,), (x, -0.22, 0.5), M("#b98a4d", "plain", 0.8), root, name="cork", segments=8)
    for j in range(5):
        part("box", (2.1, 0.02, 0.02), (2.3, -0.2, 0.65 + j * 0.26), net, root, name="mesh")
    for x in (0.9, 2.9):
        for s in (-1, 1):
            part("cyl", (0.04, 1.5), (x, -1.8 + s * 0.22, 0.7), dark, root, rot=(s * 17, 0, 0), name="leg", segments=6)
    part("cyl", (0.035, 2.3), (1.9, -1.8, 1.32), dark, root, rot=(0, 90, 0), name="rail", segments=6)
    for i in range(9):
        part("ball", (0.09, 0.7, 0.45, 2.1), (1.05 + i * 0.21, -1.82, 1.08), M("#a9b6ba", "plain", 0.3, metal=0.4), root, name="fish", segments=10)
    for x, y in ((0.2, -1.7), (-0.4, -2.2)):
        part("cyl", (0.28, 0.32, 0.22), (x, y, 0.16), M("#a37c48", "straw", 0.9), root, name="basket", segments=14)
        for _ in range(5):
            part("ball", (0.09, 1.7, 0.6, 0.6), (x + rng.uniform(-0.14, 0.14), y + rng.uniform(-0.12, 0.12), 0.36), M("#b3bec1", "plain", 0.3, metal=0.4), root, name="fish", segments=8)


def build_harbour(root):
    """The harbour: a boarded sail loft on a stone quay, a crane over the edge, spars, coils, casks and an anchor."""
    kit.yard(root, 4.6, 3.4, (0, 0), "#8a7a5a")
    stone, dark, rope = M("#9a9282", "wall", 0.9), M("#4b3a2a", "bark", 0.9), M("#b49a66", "straw", 0.9)
    part("box", (8.4, 5.4, 0.4), (0, 0.1, 0.2), stone, root, name="quay")
    shed = empty("shed", root, (-0.9, 1.0, 0.4))
    house(shed, 5.0, 2.9, 2.5, "#7c6a52", "#5d6670", roof_pat="slate", roof_h=1.5, wall_pat="planks", overhang=0.3)
    door(shed, -0.3, -1.46, 1.5, 1.9, color="#36566a")
    windows(shed, 5.0, 2.9, [1.2], 2, frame="#e9e4d6")
    # The crane: post, jib and stay, a crate on the hook.
    part("cyl", (0.15, 4.2, 0.12), (2.9, -1.4, 2.4), dark, root, name="crane", segments=10)
    part("cyl", (0.1, 3.4), (3.9, -1.9, 3.9), dark, root, rot=(26, 62, 0), name="jib", segments=8)
    part("cyl", (0.02, 1.9), (5.0, -2.5, 3.6), rope, root, name="fall", segments=5)
    part("box", (0.75, 0.75, 0.65), (5.0, -2.5, 2.4), M("#9a7a4c", "planks"), root, name="crate")
    for i, y in enumerate((-2.1, -1.85, -1.6)):                    # spars waiting for a mast
        part("cyl", (0.12, 4.6 - i * 0.5, 0.07), (-1.4, y, 0.55 + 0.06 * i), M("#a98a5a", "bark"), root, rot=(0, 90, 0), name="spar", segments=8)
    for x, y in ((1.7, -2.0), (2.1, -1.5)):
        for j in range(3):
            part("cyl", (0.38 - j * 0.03, 0.11), (x, y, 0.46 + j * 0.11), rope, root, name="coil", segments=16)
    for x, y in ((2.7, 0.9), (3.3, 0.7), (3.0, 1.4), (3.6, 1.3)):
        clutter(root, x, y, "barrel")
    part("cyl", (0.07, 1.7), (3.6, -0.4, 0.95), M("#2a2b2d", "plain", 0.6, metal=0.6), root, rot=(0, 28, 0), name="shank", segments=8)
    for s in (-1, 1):
        part("box", (0.1, 0.75, 0.1), (3.2, -0.4 + s * 0.35, 0.5), M("#2a2b2d", "plain", 0.6, metal=0.6), root, rot=(s * 30, 0, 0), name="fluke")
    part("cyl", (0.06, 3.4), (-3.7, -2.0, 2.0), dark, root, name="lamp", segments=8)
    part("box", (0.3, 0.3, 0.42), (-3.7, -2.0, 3.8), M("#e6c46a", "plain", 0.4), root, name="lantern")


def build_ranch(root):
    """The cattle farm: a long byre under red tiles with a wide door, a hay loft, a fenced yard with a trough, churns and a dung heap."""
    kit.yard(root, 6.0, 4.2, (0, 0), "#77623f")
    house(empty("byre", root, (-0.6, 1.5, 0)), 7.2, 3.2, 2.5, "#d2c4a4", "#9a4a34", roof_pat="tiles", roof_h=1.9, wall_pat="plaster", overhang=0.35)
    part("box", (1.9, 0.1, 2.0), (-0.6, -0.16, 1.0), M("#5a3d26", "planks", 0.9), root, name="door")
    part("box", (0.08, 0.14, 2.0), (-0.6, -0.2, 1.0), M("#d2c4a4", "plain", 0.8), root, name="seam")
    for x in (-3.4, -2.3, 1.2, 2.3):
        part("box", (0.6, 0.1, 0.45), (x, -0.14, 1.55), M("#2b2620", "plain", 0.6), root, name="hatch")
    rail, post = M("#8a6b46", "planks", 0.9), M("#5f4630", "bark", 0.9)
    def fence(a, b):
        d = math.dist(a, b); turn = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])); n = max(1, round(d / 1.3))
        for z in (0.45, 0.9):
            part("box", (d, 0.06, 0.11), ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z), rail, root, rot=(0, 0, turn), name="rail")
        for i in range(n + 1):
            part("cyl", (0.07, 1.15), (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 0.57), post, root, name="post", segments=7)
    fence((-4.6, 0.0), (-4.6, -3.4)); fence((-4.6, -3.4), (-1.6, -3.4)); fence((0.6, -3.4), (4.6, -3.4)); fence((4.6, -3.4), (4.6, 1.6)); fence((4.6, 1.6), (3.1, 1.6))
    part("box", (1.9, 0.6, 0.45), (-3.2, -2.5, 0.3), M("#6a5138", "planks", 0.9), root, name="trough")
    part("box", (1.7, 0.42, 0.04), (-3.2, -2.5, 0.51), M("#37474a", "plain", 0.15), root, name="water")
    part("ball", (0.9, 1.25, 1.0, 0.75), (3.4, -0.3, 0.35), M("#b39d58", "straw", 0.95), root, name="hay", segments=16)
    for x, y in ((0.9, -0.8), (1.35, -0.7), (1.15, -1.15)):
        part("cyl", (0.17, 0.5, 0.13), (x, y, 0.25), M("#a7a9a4", "plain", 0.35, metal=0.7), root, name="churn", segments=12)
        part("cyl", (0.1, 0.1), (x, y, 0.55), M("#8f918c", "plain", 0.35, metal=0.7), root, name="lid", segments=10)


def _horse(root, x, y, yaw, coat):
    """A plain saddled horse standing at a rail, facing along `yaw` degrees."""
    r = math.radians(yaw)
    fx, fy = math.cos(r), math.sin(r)
    hide = M(coat, "plain", 0.8)
    part("box", (1.5, 0.5, 0.6), (x, y, 1.1), hide, root, rot=(0, 0, yaw), name="horse")
    for along in (-0.55, 0.55):
        for side_ in (-0.17, 0.17):
            part("box", (0.12, 0.12, 0.85), (x + fx * along - fy * side_, y + fy * along + fx * side_, 0.42), hide, root, name="leg")
    part("box", (0.5, 0.26, 0.3), (x + fx * 0.95, y + fy * 0.95, 1.55), hide, root, rot=(0, -40, yaw), name="neck")
    part("box", (0.5, 0.22, 0.24), (x + fx * 1.2, y + fy * 1.2, 1.7), hide, root, rot=(0, 25, yaw), name="head")
    part("box", (0.55, 0.56, 0.08), (x - fx * 0.05, y - fy * 0.05, 1.43), M("#3a2516", "plain", 0.7), root, rot=(0, 0, yaw), name="saddle")


def build_headquarters(root, side):
    """A staff headquarters: a two-storey stone house under a hipped roof,
    a map table under a striped awning before it, couriers' horses saddled
    at a hitching rail, the side's colours on a tall staff."""
    kit.yard(root, 3.4, 2.7, (0, 0), "#7a6347")
    hall = empty("hall", root, loc=(0.3, 0.9, 0))
    house(hall, 3.6, 2.6, 3.7, "#d8cdb4", "#5a636e", roof_pat="slate", roof_h=1.5, chimneys=(1.0,), overhang=0.25, hip=1.0, corners=True)
    door(hall, 0, -1.32, 0.8, 1.6, color="#3d2a1a")
    for y, s in ((-1.3, -1), (1.3, 1)):
        for x, z in ((-1.2, 3.0), (0, 3.0), (1.2, 3.0), (-1.25, 1.35), (1.25, 1.35)):
            kit._window(hall, x, y, z, 0, s, "#e6dfcc", "#3f5f4c" if side == "fr" else "#4a3f5c", w=0.5, h=0.8)
    for sx in (-1, 1):
        for z in (1.35, 3.0):
            kit._window(hall, sx * 1.8, 0, z, sx, 0, "#e6dfcc", None, w=0.5, h=0.8)
    # The map table under a striped awning.
    stripe = ("#24315c", "#efeee8") if side == "fr" else ("#c0282d", "#efeee8")
    for i in range(6):
        part("box", (0.3, 1.5, 0.04), (-1.6 + i * 0.3, -1.3, 2.15), M(stripe[i % 2], "cloth", 0.9), root, rot=(12, 0, 0), name="awning")
    for x in (-1.75, 0.05):
        part("box", (0.08, 0.08, 2.1), (x, -2.0, 1.05), M("#5d3f25", "plain", 0.85), root, name="pole")
    part("box", (1.3, 0.8, 0.06), (-0.85, -1.35, 0.8), M("#6e4c2e", "planks", 0.85), root, name="table")
    for x in (-1.4, -0.3):
        for y in (-1.65, -1.05):
            part("box", (0.06, 0.06, 0.78), (x, y, 0.39), M("#5d3f25", "plain", 0.85), root, name="tableleg")
    part("box", (0.9, 0.6, 0.01), (-0.85, -1.35, 0.84), M("#e6dcc0", "plain", 0.9), root, rot=(0, 0, 8), name="map")
    # Couriers' horses at the rail, saddled and ready.
    part("box", (0.08, 2.6, 0.08), (2.7, -0.6, 1.0), M("#5d3f25", "plain", 0.85), root, name="rail")
    for y in (-1.6, 0.4):
        part("box", (0.08, 0.08, 1.0), (2.7, y, 0.5), M("#5d3f25", "plain", 0.85), root, name="railpost")
    _horse(root, 3.6, -1.1, 180, "#6b4a30")
    _horse(root, 3.6, 0.0, 180, "#3a2c22")
    pennant(root, -2.3, 0.6, ("#24315c", "#efeee8", "#b02a2e") if side == "fr" else ("#c0282d", "#22336b"), height=4.2)


def build_telegraph(root, side):
    """A Chappe semaphore post: a small stone hut and, above it, a tall mast
    with the regulator beam and its two indicator arms, set at an angle as
    if passing a signal; a ladder up the mast."""
    kit.yard(root, 2.2, 2.2, (0, 0), "#7a6347")
    part("box", (2.4, 2.4, 2.2), (0, 0.2, 1.1), weathered(None, stone="#aca492"), root, name="hut")
    kit.pyramid(root, 2.85, 2.2, 1.05, "tiles", "#92503a", at=(0, 0.2))
    door(root, -0.5, -1.02, 0.8, 1.45, color="#3d2a1a")
    dark = M("#2f2a25", "planks", 0.8)
    part("box", (0.22, 0.22, 7.2), (0.6, 0.2, 4.4), M("#5d3f25", "planks", 0.85), root, name="mast")
    for z in range(1, 12):
        part("box", (0.5, 0.05, 0.05), (0.6, -0.05, 2.6 + z * 0.4), M("#6b4a2d", "plain", 0.85), root, name="rung")
    # The regulator, tilted, and the indicators at its ends.
    part("box", (3.4, 0.14, 0.3), (0.6, -0.1, 7.6), dark, root, rot=(0, -18, 0), name="regulator")
    # Each indicator hangs from (left) or stands on (right) its end of the
    # regulator, turned a little: a letter of the code.
    for sgn, tilt in ((-1, 25), (1, -25)):
        x = 0.6 + sgn * 1.62
        z = 7.6 - sgn * 0.52
        part("box", (1.1, 0.1, 0.18), (x, -0.2, z + sgn * 0.5), dark, root, rot=(0, 90 + tilt, 0), name="indicator")
    pennant(root, -1.4, -1.0, ("#24315c", "#efeee8", "#b02a2e") if side == "fr" else ("#c0282d", "#22336b"), height=2.6)


FIELD_W, FIELD_D = 155.44 / 22.5, 117.92 / 22.5    # the game's farm footprint in metres


def build_field(root, stage):
    """A grain field on the farm's footprint: ploughed furrows, green shoots or
    ripe wheat; a low wattle fence along the far sides and a scarecrow."""
    rng = random.Random(7)
    w, d = FIELD_W, FIELD_D
    part("box", (w, d, 0.05), (0, 0, 0.025), M("#6b5236", "dirt", 0.95, alt="#5d4a33"), root, name="soil")
    grow = np.random.default_rng(7)
    rows = 13 if stage != "ripe" else 26
    for i in range(rows):
        y = -d / 2 + 0.25 + i * (d - 0.5) / (rows - 1)
        if stage != "ripe":
            part("box", (w - 0.35, 0.2, 0.08), (0, y, 0.06), M("#7d6142" if i % 2 else "#755a3d", "dirt", 0.95, alt="#5f4830"), root, name="furrow")
        if stage == "bare":
            continue
        n = 260 if stage == "young" else 620
        base = np.stack([grow.uniform(-w / 2 + 0.2, w / 2 - 0.2, n), y + grow.normal(0, 0.05 if stage == "young" else 0.07, n), np.full(n, 0.05)], 1)
        if stage == "young":
            stalks(root, grow, base, 0.24, ("#3f6424", "#8db24a"), lean=0.35, width=0.022)
        else:
            stalks(root, grow, base, 0.72, ("#75602f", "#d3bd80"), lean=0.13, width=0.02, ear=0.5)
    # Wattle fence along the far and the left side.
    fence = M("#6a4a2c", "bark", 0.9)
    for x in [(-w / 2) + k * w / 8 for k in range(9)]:
        part("cyl", (0.05, 0.75), (x, d / 2 + 0.1, 0.37), fence, root, name="stake", segments=6)
    for y in [(-d / 2) + k * d / 6 for k in range(7)]:
        part("cyl", (0.05, 0.75), (-w / 2 - 0.1, y, 0.37), fence, root, name="stake", segments=6)
    for z in (0.35, 0.6):
        part("box", (w, 0.06, 0.06), (0, d / 2 + 0.1, z), fence, root, name="rail")
        part("box", (0.06, d, 0.06), (-w / 2 - 0.1, 0, z), fence, root, name="rail")
    # A scarecrow in the far corner.
    sx, sy = w / 2 - 0.8, d / 2 - 0.7
    part("cyl", (0.04, 1.7), (sx, sy, 0.85), fence, root, name="pole", segments=6)
    part("box", (0.9, 0.05, 0.05), (sx, sy, 1.35), fence, root, name="arms")
    part("box", (0.36, 0.2, 0.55), (sx, sy, 1.25), M("#7b3b2a", "cloth"), root, name="coat")
    part("ball", (0.14,), (sx, sy, 1.66), M("#c9b07a", "straw"), root, name="head", segments=10)
    part("cyl", (0.26, 0.05, 0.26), (sx, sy, 1.79), M("#4b3a27", "straw"), root, name="brim", segments=12)
    part("cyl", (0.12, 0.16, 0.08), (sx, sy, 1.88), M("#4b3a27", "straw"), root, name="crown", segments=10)


def build_gabion(root):
    """A gabion: a wicker basket of upright stakes and woven withies, filled
    with earth, as set along the inside of a parapet."""
    r, h = 0.33, 0.9
    withy = (M("#7d6440", "bark", 0.9, scale=4), M("#94784c", "bark", 0.9, scale=4))
    for i in range(9):
        part("cyl", (r, 0.075, r), (0, 0, 0.06 + i * 0.1), withy[i % 2], root, name="weave", segments=18)
    for i in range(10):
        a = i / 10 * math.tau
        part("cyl", (0.018, h + 0.12), (math.cos(a) * (r + 0.012), math.sin(a) * (r + 0.012), (h + 0.12) / 2), M("#5b4429", "bark", 0.9), root,
             name="stake", segments=6)
    part("cyl", (r * 0.97, 0.12, r * 0.6), (0, 0, h + 0.04), M("#5f4a31", "dirt", 0.95), root, name="earth", segments=18)


def build_sandbags(root):
    """A short course of sandbags: three below, two on top."""
    bag = (M("#93805a", "cloth", 0.95, scale=3), M("#857250", "cloth", 0.95, scale=3))
    for i, x in enumerate((-0.52, 0.0, 0.52)):
        part("ball", (0.27, 1.0, 0.62, 0.42), (x, 0, 0.12), bag[i % 2], root, rot=(0, 0, (i - 1) * 6), name="bag")
    for i, x in enumerate((-0.26, 0.26)):
        part("ball", (0.27, 1.0, 0.62, 0.42), (x, 0.03, 0.33), bag[(i + 1) % 2], root, rot=(0, 0, (i - 0.5) * 8), name="bag")


def build_fascine_wall(root, length=8.0, height=1.2):
    """The revetment of a trench wall: fascines (bundles of brushwood) laid on
    top of each other, held by stakes and ties at 1 m spacing, so a 4 m strip
    repeats seamlessly."""
    twig = (M("#6e5535", "bark", 0.9, scale=6), M("#836644", "bark", 0.9, scale=6), M("#5a4529", "bark", 0.9, scale=6))
    rows = int(height / 0.24)
    rng = random.Random(7)
    # Earth behind, so no light shows between the bundles.
    part("box", (length, 0.1, height + 0.1), (0, 0.16, height / 2), M("#3a2d1e", "dirt", 0.95), root, name="earth")
    for row in range(rows):
        z = 0.12 + row * 0.24
        part("cyl", (0.09, length), (0, 0.03, z), M("#33281a", "bark", 0.9, scale=6), root, rot=(0, 90, 0), name="core", segments=8)
        # Brushwood: thin crooked sticks of mixed length and tone, repeated
        # every 4 m so the strip tiles without a seam.
        for k in range(34):
            a, d = rng.uniform(0, math.tau), rng.uniform(0.04, 0.11)
            ln, cx = rng.uniform(0.9, 2.6), rng.uniform(-2, 2)
            mat = M(rng.choice(("#6e5535", "#836644", "#5a4529", "#9a7b51", "#4d3b24")), "bark", 0.9, scale=7)
            rot = (0, 90 + rng.uniform(-3, 3), rng.uniform(-4, 4))
            r = rng.uniform(0.01, 0.022)
            for shift in (-4, 0, 4):
                part("cyl", (r, ln), (cx + shift, math.cos(a) * d - 0.02, z + math.sin(a) * d), mat, root, rot=rot, name="twig", segments=5)
        for x in range(-int(length / 2), int(length / 2) + 1):
            part("cyl", (0.122, 0.05), (x + 0.5 * (row % 2), 0, z), M("#2f2416", "plain", 0.9), root, rot=(0, 90, 0), name="tie", segments=10)
    for x in range(-int(length / 2), int(length / 2) + 1):
        part("cyl", (0.04, height + 0.25), (x, -0.13, (height + 0.25) / 2), M("#4f3b24", "bark", 0.9), root, name="stake", segments=6)


BUILDERS = {
    "gabion": build_gabion, "sandbags": build_sandbags,
    "tower_fr": lambda r: build_tower(r, "fr"),
    "tower_br": lambda r: build_tower(r, "br"),
    "hospital_fr": lambda r: build_hospital(r, "fr"),
    "hospital_br": lambda r: build_hospital(r, "br"),
    "barracks_fr": lambda r: build_barracks(r, "fr"),
    "barracks_br": lambda r: build_barracks(r, "br"),
    "farmhouse": build_farmhouse, "barn": build_barn, "cottage": build_cottage, "well": build_well,
    "haystack": build_haystack, "wayside_cross": build_wayside_cross, "stooks": build_stooks, "haycart": build_haycart,
    "trough": build_trough, "sheepfold": build_sheepfold, "scarecrow": build_scarecrow, "oak": build_oak, "poplar": build_poplar, "bush": build_bush, "fence": build_fence,
    "beech": build_beech, "birch": build_birch, "pine": build_pine, "spruce": build_spruce, "willow": build_willow,
    "hawthorn": build_hawthorn, "hazel": build_hazel, "fern": build_fern,
    "bridge": build_bridge, "bridge_stone": build_bridge_stone, "bridge_wood": build_bridge_wood,
    "lumbercamp_fr": lambda r: build_lumbercamp(r, "fr"),
    "lumbercamp_br": lambda r: build_lumbercamp(r, "br"),
    "sawmill_fr": lambda r: build_sawmill(r, "fr"),
    "sawmill_br": lambda r: build_sawmill(r, "br"),
    "windmill_fr": lambda r: build_windmill(r, "fr"),
    "windmill_br": lambda r: build_windmill(r, "br"),
    "smithy_fr": lambda r: build_smithy(r, "fr"),
    "smithy_br": lambda r: build_smithy(r, "br"),
    # The trades of the villages (village-trades-v1), kept in their own folder: --out .../iso/trades
    "smithy": build_smithy, "woodpile": build_woodpile, "market": build_market, "markethall": build_markethall, "church": build_church, "lodge": build_lodge, "fishery": build_fishery, "harbour": build_harbour, "ranch": build_ranch,
    "camp_fr": lambda r: build_camp(r, "fr"), "camp_br": lambda r: build_camp(r, "br"),
    **{f"windmill{i}": (lambda r, i=i: build_windmill(r, turn=5 + i * 15)) for i in range(6)},
    "telegraph_fr": lambda r: build_telegraph(r, "fr"),
    "telegraph_br": lambda r: build_telegraph(r, "br"),
    "headquarters_fr": lambda r: build_headquarters(r, "fr"),
    "headquarters_br": lambda r: build_headquarters(r, "br"),
    "field_bare": lambda r: build_field(r, "bare"),
    "field_young": lambda r: build_field(r, "young"),
    "field_ripe": lambda r: build_field(r, "ripe"),
}


BUILDERS.update(iso_town_buildings.PITS)      # these too in iso/trades
for _name, _build in iso_town_buildings.TOWN.items():
    for _side in ("fr", "br"):
        BUILDERS[f"{_name}_{_side}"] = lambda r, b=_build, s=_side: b(r, s)


def world_points():
    deps = bpy.context.evaluated_depsgraph_get()
    pts = []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(deps)
        mw = ev.matrix_world
        pts += [mw @ v.co for v in ev.data.vertices]
    return pts


# Buildings turn to the camera at an angle so two facades and a gable show.
YAW = {"markethall": -24, "church": -28, "smithy": 26, "woodpile": -24, "market": 22, "lodge": 24, "fishery": -20, "harbour": -22, "ranch": 18, "quarry": 18, "abbey": 22, "goldmine": 20, **{f"windmill{i}": 24 for i in range(6)}, "lumbercamp_fr": 28, "lumbercamp_br": -28, "sawmill_fr": 28, "sawmill_br": -28, "windmill_fr": 20, "windmill_br": -20, "smithy_fr": 26, "smithy_br": -26, "telegraph_fr": 24, "telegraph_br": -24, "headquarters_fr": 30, "headquarters_br": -30, "tower_fr": 20, "tower_br": -20, "hospital_fr": 24, "hospital_br": -24, "barracks_fr": 32, "barracks_br": -32, "farmhouse": -28, "barn": 30, "cottage": 38, "well": 20}


for _name, _yaw in iso_town_buildings.YAW.items():
    YAW[f"{_name}_fr"], YAW[f"{_name}_br"] = _yaw, -_yaw

# How the other nations build (into graphics-lab/assets/iso/nations).
import iso_nation_buildings  # noqa: E402
import iso_nations  # noqa: E402


class ThisModule:                  # this very module, also when another script loads it
    def __getattr__(self, name):
        if name in globals():
            return globals()[name]
        raise AttributeError(name)

    def __setattr__(self, name, value):
        globals()[name] = value


iso_nation_buildings.register(ThisModule())


def normal_override() -> bpy.types.Material:
    """A material that shows each surface's direction as seen by the camera:
    x to the right, y up the screen, z towards the viewer, as 0..1 colour (the
    normal map Godot lights a 2D sprite by)."""
    mat = bpy.data.materials.new("screen_normal")
    tree = mat.node_tree
    tree.nodes.clear()
    geo = tree.nodes.new("ShaderNodeNewGeometry")
    turn = tree.nodes.new("ShaderNodeVectorTransform")
    turn.vector_type = "NORMAL"
    turn.convert_from = "WORLD"
    turn.convert_to = "CAMERA"
    # Blender's camera looks along -z: z towards the viewer is +z already.
    half = tree.nodes.new("ShaderNodeVectorMath")
    half.operation = "MULTIPLY_ADD"
    half.inputs[1].default_value = (0.5, 0.5, 0.5)
    half.inputs[2].default_value = (0.5, 0.5, 0.5)
    emit = tree.nodes.new("ShaderNodeEmission")
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(geo.outputs["Normal"], turn.inputs["Vector"])
    tree.links.new(turn.outputs["Vector"], half.inputs[0])
    tree.links.new(half.outputs["Vector"], emit.inputs["Color"])
    tree.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def building_site(root, info):
    """Where the walls (or a mine's portal) stand in the picture, for the stages of building:
    pixels from the pivot, y down (building-presentation-v1.js)."""
    turn = root.matrix_world

    def at(x, y, z=0.0):
        p = turn @ Vector((x, y, z))
        return [round(p.dot(RIGHT) * SPRITE_PX_PER_M), round(-screen_up(p) * SPRITE_PX_PER_M)]
    if "posts" in info:
        rx, ry, cy = info["pad"]
        q = [at(sx * rx, cy + sy * ry) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        left, right = min(q, key=lambda e: e[0]), max(q, key=lambda e: e[0])
        front = max(q, key=lambda e: e[1])
        return {"kind": "portal", "pad": [left, front, right],
                "posts": [[*at(x, y), at(x, y, info["ph"])[1]] for x, y in sorted(info["posts"], key=lambda e: at(*e)[0])]}
    cx, cy = info.get("at", (0, 0))
    w, d = info["w"] / 2, info["d"] / 2
    q = [at(cx + sx * w, cy + sy * d) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    ends = sorted((at(cx - w * 0.75, cy, info["top"]), at(cx + w * 0.75, cy, info["top"])))
    return {"walls": [min(q, key=lambda e: e[0]), max(q, key=lambda e: e[1]), max(q, key=lambda e: e[0])],
            "eave": round(at(0, 0)[1] - at(0, 0, info["h"])[1]), "ridge": ends}


NATION = re.compile(r"_(pr|at|ru|ot)$|^(cottage|farmhouse|church|barn)_br$")


def render_prop(kind: str, out: Path, samples: int, normals: bool = False) -> dict:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(samples)
    root = empty("root", rot=(0, 0, YAW.get(kind, 0)))
    info = BUILDERS[kind](root)
    bpy.context.view_layer.update()
    pts = world_points()
    xs, ys, zs = [p.x for p in pts], [p.y for p in pts], [p.z for p in pts]
    height = max(zs)
    off = SHADOW * height
    pad = 0.6
    x0, x1 = min(xs) - pad, max(xs) + off.x + pad
    y0, y1 = min(ys) + off.y - pad, max(ys) + pad
    shadow_catcher("ground", [(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
    corners = [Vector((x, y, 0)) for x in (x0, x1) for y in (y0, y1)] + pts
    sx = [p.dot(RIGHT) for p in corners]
    su = [screen_up(p) for p in corners]
    ppm = SPRITE_PX_PER_M
    w = math.ceil((max(sx) - min(sx)) * ppm) + 4
    h = math.ceil((max(su) - min(su)) * ppm) + 4
    pivot = (round(-min(sx) * ppm) + 2, round(max(su) * ppm) + 2)
    camera(w, h, ppm, pivot)
    if normals:
        # The same frame, each surface's direction instead of its colour; no
        # shadow catcher (the ground is not lit by it).
        bpy.data.objects["ground"].hide_render = True
        bpy.context.view_layer.material_override = normal_override()
        scene = bpy.context.scene
        scene.cycles.samples = 4
        scene.cycles.use_denoising = False
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        path = out / f"{kind}_n.png"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        return {"normals": path.name}
    path = out / f"{kind}.png"
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    # Clear denoise speckle, and feather the soft sky-occlusion shadow towards
    # the frame so the rectangular shadow catcher never shows a hard edge.
    pw, ph, rgba = read_rgba(path)
    buf = bytearray(rgba)
    feather = 40
    for i in range(3, len(buf), 4):
        px = (i // 4) % pw
        py = (i // 4) // pw
        if buf[i] and buf[i] < 200 and buf[i - 3] + buf[i - 2] + buf[i - 1] < 45:
            edge = min(px, py, pw - 1 - px, ph - 1 - py)
            if edge < feather:
                buf[i] = buf[i] * edge // feather
            if buf[i] < 60:  # the faint sky shadow runs out softly, without a rim
                buf[i] = buf[i] * buf[i] // 60
        if buf[i] < ALPHA_FLOOR:
            buf[i - 3:i + 1] = b"\0\0\0\0"
    write_rgba(path, pw, ph, bytes(buf))
    site = {"site": building_site(root, info)} if isinstance(info, dict) else {}
    if NATION.search(kind):      # where its chimneys smoke (hearth-smoke-v1.js), 0..1 of the picture
        tops = [o.matrix_world.translation for o in bpy.data.objects if o.name.split(".")[0] == "soot"]
        site["tops"] = [[round((pivot[0] + p.dot(RIGHT) * ppm) / pw, 3), round((pivot[1] - screen_up(p) * ppm) / ph, 3)] for p in tops][:2]
    return {**site, "image": path.name, "w": pw, "h": ph, "pivot": {"x": pivot[0], "y": pivot[1]},
            "footprint": {"w": round(max(xs) - min(xs), 2), "d": round(max(ys) - min(ys), 2)},
            "heightM": round(height, 2)}


def render_tile(kind: str, out: Path, samples: int) -> dict:
    """A seamless horizontal strip of a wall as the iso camera sees it (the
    trench's far wall): 4 m wide, its top at the image top."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(samples)
    root = empty("root")
    build_fascine_wall(root)
    ppm, width_m, height_m = SPRITE_PX_PER_M * 3, 4.0, 1.25
    w, h = round(width_m * ppm), math.ceil(height_m * math.cos(math.radians(30)) * ppm + 0.25 * ppm)
    camera(w, h, ppm, (0, h), origin=(-2.0, 0.0, 0.0))
    path = out / f"{kind}.png"
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return {"image": path.name, "w": w, "h": h, "tileM": width_m, "pxPerM": round(ppm, 3)}


TILES = {"fascine_wall": render_tile}


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="graphics-lab/assets/iso/props")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--normals", action="store_true",
                    help="render only each prop's normal map (<kind>_n.png), for lit 2D sprites")
    args = ap.parse_args(argv)
    if args.normals:
        out = Path(args.out).resolve()
        out.mkdir(parents=True, exist_ok=True)
        for kind in args.only or list(BUILDERS):
            print(kind, render_prop(kind, out, args.samples, normals=True))
        return 0
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    manifest_path = out / "props.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    manifest.setdefault("pxPerM", round(SPRITE_PX_PER_M, 4))
    manifest.setdefault("source", "scripts/render-iso-props.py (Blender, original procedural models)")
    manifest.setdefault("props", {})
    for kind in args.only or [*BUILDERS, *TILES]:
        manifest["props"][kind] = TILES[kind](kind, out, args.samples) if kind in TILES else render_prop(kind, out, args.samples)
        print(kind, manifest["props"][kind])
    manifest_path.write_text(json.dumps(manifest, indent=1, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
