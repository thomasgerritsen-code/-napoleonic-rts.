#!/usr/bin/env python3
"""Render the regiment's officer, drummer and ensign for the Graphics Lab iso scene.

Reuses the fusilier body from render-iso-infantry.py (same camera, sun, rig
and uniform colours), removes musket and pack and adds each role's own kit:
- officer: epaulettes, gorget, gold shako band (British: crimson sash), drawn sword;
- drummer: lace chevrons (British: reversed buff coat), drum and sticks;
- ensign: the regiment's colour on a pole (French eagle and 1804 flag,
  British Union colour).
Each role gets idle 2, march 6 and command 2 frames (sword raised, beating
the charge, colour raised) in 8 directions, in 176x160 cells (feet 88,140)
so a raised colour fits.

  python scripts/render-iso-roles.py --side france --role ensign --out art/frames/iso-proof
"""
from __future__ import annotations

import argparse
import importlib.util
import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from iso_blender_common import (SPRITE_PX_PER_M, camera, empty, material, part,  # noqa: E402
                                setup_render, shadow_catcher, shoot)

import iso_nations  # noqa: E402

_spec = importlib.util.spec_from_file_location("iso_infantry", HERE / "render-iso-infantry.py")
infantry = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(infantry)

CELL_W, CELL_H = 176, 160
PIVOT = (88, 140)
STATES = [("idle", 2), ("march", 6), ("command", 2)]
ROLES = {"officer": "o", "drummer": "d", "ensign": "e", "worker": "w", "shepherd": "s", "woman": "f",
         # The people of the villages (village-trades-v1), each dressed after the trade.
         "smith": "vs", "baker": "vb", "innkeeper": "vi", "priest": "vp", "townswoman": "vt", "craftsman": "vw"}
VILLAGERS = ("smith", "baker", "innkeeper", "priest", "townswoman", "craftsman")
# The peasant (the game's worker) walks and works instead of giving commands.
# work: felling with the axe; farm: hoeing the crop; mine: the pickaxe on ore; build: the hammer.
ROLE_STATES = {"worker": [("idle", 2), ("march", 6), ("work", 4), ("farm", 4), ("mine", 4), ("build", 4)],
               # Country folk (rural-life-v1): nobody's to command, so they look unlike the peasants above.
               "shepherd": [("idle", 2), ("march", 6)], "woman": [("idle", 2), ("march", 6), ("farm", 4)],
               "smith": [("idle", 2), ("march", 6), ("build", 4)], "craftsman": [("idle", 2), ("march", 6), ("work", 4), ("farm", 4)],
               **{role: [("idle", 2), ("march", 6)] for role in ("baker", "innkeeper", "priest", "townswoman")}}
# Uniform pieces the peasant does not wear.
UNIFORM = ("shako", "plate", "plume", "pompom", "cord", "chinscale", "visor", "band", "epaulette", "wing",
           "winglace", "fringe", "lace", "button", "scabbard", "turnback", "gaitertop", "tuft")
GOLD = "#d4ad45"
STRIPPED = ("pack", "packstrap", "roll", "messtin", "cartridge", "haversack", "canteen", "belt", "beltplate")


def hide_tree(obj, hidden=True) -> None:
    obj.hide_render = hidden
    for child in obj.children:
        hide_tree(child, hidden)


def flag_cloth(name, width, height, colour_at, parent, loc):
    """Waving flag: a subdivided plane whose faces are coloured by colour_at(u, v)."""
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=24, y_subdivisions=18, size=1)
    obj = bpy.context.object
    obj.name = name
    mesh = obj.data
    palette = {}
    for poly in mesh.polygons:
        c = poly.center
        colour = colour_at(c.x + 0.5, c.y + 0.5)
        if colour not in palette:
            palette[colour] = len(palette)
            mesh.materials.append(material(colour, 0.85, pattern="cloth"))
        poly.material_index = palette[colour]
    for v in mesh.vertices:
        u = v.co.x + 0.5
        # Lay the cloth in the XZ plane, hoist at u=0, with a wave that grows to the fly.
        v.co = (u * width, math.sin(u * 7.0 + v.co.y * 1.5) * 0.09 * u, (v.co.y + 0.5) * height)
    obj.parent = parent
    obj.location = loc
    return obj


def french_1804(u, v):
    # White lozenge, blue and red corner triangles (1804 pattern).
    if abs(u - 0.5) + abs(v - 0.5) < 0.5:
        return "#f2efe6"
    return "#24315c" if (u - 0.5) * (v - 0.5) > 0 else "#b02a2e"


def union_colour(u, v):
    du, dv = u - 0.5, v - 0.5
    if abs(du) < 0.06 or abs(dv) < 0.07:
        return "#c0282d"
    if abs(du) < 0.1 or abs(dv) < 0.11:
        return "#f2efe6"
    if abs(abs(du) - abs(dv)) < 0.05:
        return "#f2efe6"
    return "#22336b"


def dress_villager(role, rig, torso, head, el_r, el_l) -> dict:
    """The clothes of a trade over the bare rig; the tools in hand by name."""
    cloth = lambda c: material(c, 0.92, pattern="cloth")
    plain = lambda c, rough=0.7, metal=0.0: material(c, rough, metal, pattern="plain")
    # coat, sleeve, forearm (rolled up it is skin or linen), breeches
    coat, sleeve, fore, legs = {"smith": ("#d9d0b8", "#d9d0b8", "#c08d6c", "#3d3a38"), "baker": ("#f0ebdd", "#f0ebdd", "#c99a78", "#8d99a6"),
        "innkeeper": ("#5a2f3a", "#ece5d2", "#ece5d2", "#c9bb98"), "priest": ("#1e1d22", "#1e1d22", "#1e1d22", "#1e1d22"),
        "townswoman": ("#3f6a5c", "#3f6a5c", "#ece4d0", "#3f6a5c"), "craftsman": ("#3f5f8c", "#3f5f8c", "#3f5f8c", "#6b5b49")}[role]
    gown = role in ("priest", "townswoman")
    for obj in bpy.data.objects:
        base = obj.name.split(".")[0]
        if base in UNIFORM or base in ("lid", "strap", "shoulderstrap", "piping") or (base in ("moustache", "beard", "sideburn") and role not in ("smith", "innkeeper")) or (base == "tails" and role != "innkeeper"):
            obj.hide_render = True
        elif base in ("coat", "chest", "tails", "lapel", "collar") and obj.data:
            obj.data.materials[0] = cloth(coat)
        elif base == "upperarm" and obj.data:
            obj.data.materials[0] = cloth(sleeve)
        elif base in ("forearm", "cuff") and obj.data:
            obj.data.materials[0] = cloth(fore)
        elif base in ("thigh", "waist") and obj.data:
            obj.data.materials[0] = cloth(legs)
    wood, props = plain("#7a5a36"), {}
    if gown:
        part("cyl", (0.33 if role == "townswoman" else 0.27, 0.86, 0.16), (0, 0, -0.4), cloth(coat), torso, name="gown", segments=24)
    if role == "smith":
        # Bareheaded, a leather apron from the chest to the knee, a heavy hammer.
        hide = plain("#6b4326", 0.8)
        part("ball", (0.128, 1.0, 1.08, 0.95), (0, -0.02, 0.085), plain("#33241a", 0.9), head, name="hair", segments=16)
        part("box", (0.25, 0.03, 0.4), (0, 0.128, 0.26), hide, torso, name="bib")
        part("cyl", (0.215, 0.52, 0.168), (0, 0.035, -0.19), hide, torso, name="apron", segments=22)
        hammer = empty("hammer", el_r, (0, 0.01, -0.29))
        part("cyl", (0.015, 0.42), (0, 0, -0.12), wood, hammer, name="hammerhaft")
        part("box", (0.07, 0.17, 0.075), (0, 0.02, -0.33), plain("#4d5256", 0.35, 0.8), hammer, name="hammerhead")
        props["hammer"] = hammer
    elif role == "baker":
        # All in white, a soft cap, an apron tied round him, a loaf under the arm.
        white = cloth("#f6f2e6")
        part("cyl", (0.125, 0.06), (0, 0, 0.14), white, head, name="capband", segments=18)
        part("ball", (0.17, 1.0, 1.05, 0.62), (0, -0.02, 0.21), white, head, name="cap", segments=18)
        part("cyl", (0.215, 0.52, 0.168), (0, 0.035, -0.19), white, torso, name="apron", segments=22)
        part("ball", (0.095, 0.8, 2.3, 0.75), (0, 0.1, -0.3), plain("#b9793a", 0.8), el_l, name="loaf", segments=14)
    elif role == "innkeeper":
        # A wine-red coat over a cream waistcoat, a round hat, a green apron and a jug.
        part("box", (0.15, 0.02, 0.42), (0, 0.142, 0.34), cloth("#e6d9b4"), torso, name="waistcoat")
        part("cyl", (0.21, 0.46, 0.168), (0, 0.035, -0.16), cloth("#3f5a3c"), torso, name="apron", segments=22)
        felt = cloth("#2b2623")
        part("cyl", (0.18, 0.022), (0, 0, 0.16), felt, head, name="brim", segments=22)
        part("cyl", (0.115, 0.17, 0.125), (0, 0, 0.25), felt, head, name="crown", segments=18)
        part("cyl", (0.119, 0.035, 0.119), (0, 0, 0.19), cloth("#7d6a45"), head, name="hatband", segments=18)
        part("cyl", (0.06, 0.16, 0.045), (0, 0.05, -0.36), plain("#8d8f8c", 0.35, 0.7), el_r, name="jug", segments=14)
    elif role == "priest":
        # The black cassock with its white bands, and the broad hat.
        part("box", (0.09, 0.02, 0.13), (0, 0.14, 0.53), cloth("#f2eee2"), torso, name="bands")
        part("cyl", (0.165, 0.055), (0, 0, 0.03), cloth("#34303a"), torso, name="girdle", segments=20)
        felt = cloth("#17161a")
        part("cyl", (0.235, 0.022), (0, 0, 0.16), felt, head, name="brim", segments=24)
        part("ball", (0.12, 1.0, 1.0, 0.75), (0, 0, 0.18), felt, head, name="crown", segments=16)
        part("box", (0.13, 0.05, 0.17), (0, 0.06, -0.3), plain("#5b2a22", 0.7), el_l, name="book")
    elif role == "townswoman":
        # A green gown with a cream shawl, a straw bonnet with a red ribbon, a basket on the arm.
        shawl = cloth("#ece2c8")
        part("cyl", (0.24, 0.24, 0.13), (0, 0, 0.46), shawl, torso, name="shawl", segments=22)
        part("box", (0.2, 0.02, 0.24), (0, 0.17, 0.32), shawl, torso, rot=(0, 45, 0), name="shawlpoint")
        part("ball", (0.13, 1.0, 1.05, 1.0), (0, -0.03, 0.05), plain("#5b3a22", 0.9), head, name="hair", segments=16)
        straw = material("#d8bf7c", 0.9, pattern="straw")
        part("cyl", (0.13, 0.17, 0.18), (0, 0.01, 0.13), straw, head, rot=(-55, 0, 0), name="bonnet", segments=20)
        part("cyl", (0.148, 0.03, 0.148), (0, -0.02, 0.13), cloth("#b23a3a"), head, rot=(-55, 0, 0), name="ribbon", segments=20)
        basket = empty("basket", el_l, (0, 0.05, -0.33))
        part("cyl", (0.11, 0.13, 0.15), (0, 0, -0.08), material("#a37c48", 0.9, pattern="straw"), basket, name="basketbody", segments=16)
        part("ball", (0.12, 1.0, 1.0, 0.5), (0, 0, -0.01), plain("#8a9c4a", 0.8), basket, name="greens", segments=12)
        props["basket"] = basket
    else:
        # A blue blouse to the hip, a red woollen cap, a grey neckerchief; axe or spade.
        blouse = cloth(coat)
        part("cyl", (0.2, 0.4, 0.17), (0, 0, -0.03), blouse, torso, name="blouse", segments=22)
        part("cyl", (0.17, 0.045), (0, 0, 0.03), plain("#4a3524"), torso, name="belt2", segments=20)
        wool = cloth("#a63c32")
        part("cyl", (0.13, 0.05), (0, 0, 0.13), wool, head, name="capband", segments=18)
        part("ball", (0.13, 1.0, 1.15, 0.85), (0, -0.04, 0.17), wool, head, name="cap", segments=16)
        part("cyl", (0.1, 0.05, 0.08), (0, 0.01, 0.56), cloth("#d8d2c0"), torso, name="kerchief", segments=16)
        steel = plain("#8d9296", 0.35, 0.8)
        axe = empty("axe", el_r, (0, 0.01, -0.29))
        part("cyl", (0.018, 0.85), (0, 0, -0.2), wood, axe, name="haft")
        part("box", (0.03, 0.16, 0.12), (0, 0.06, -0.6), steel, axe, name="axehead")
        spade = empty("spade", el_r, (0, 0.01, -0.29))
        part("cyl", (0.016, 0.95), (0, 0, -0.28), wood, spade, name="spadehaft")
        part("box", (0.15, 0.02, 0.2), (0, 0, -0.82), steel, spade, name="blade")
        props.update(axe=axe, spade=spade)
    return props


def build_role(side: str, role: str) -> dict:
    rig = infantry.build_soldier(side, 1)
    new = side in iso_nations.NEW
    if new and role in ("officer", "ensign"):
        iso_nations.undress(("slungroll", "cartridge"))
    hide_tree(rig["musket"])
    rig["armed"] = False
    for obj in bpy.data.objects:
        if obj.name.split(".")[0] in STRIPPED:
            obj.hide_render = True
    torso, british = rig["torso"], side == "britain"
    head = bpy.data.objects["head"]
    gold = material(GOLD, 0.3, 0.85, pattern="plain")
    sh_r, el_r, _, _ = rig["joints"]["R"]
    sh_l, el_l, _, _ = rig["joints"]["L"]
    props = {}
    if new and role == "worker":
        iso_nations.undress(iso_nations.OWN)
    if role == "worker":
        # A linen smock over brown breeches, a straw hat, an axe.
        smock = material("#cfc4a6" if not british else "#b9b08f", 0.9, pattern="cloth")
        breeches = material("#5d4733", 0.9, pattern="cloth")
        for obj in bpy.data.objects:
            base = obj.name.split(".")[0]
            if base in UNIFORM:
                obj.hide_render = True
            elif base in ("coat", "chest", "tails", "upperarm", "forearm", "lapel", "collar", "cuff") and obj.data:
                obj.data.materials[0] = smock
            elif base in ("thigh", "waist") and obj.data:
                obj.data.materials[0] = breeches
        straw = material("#c8b06a", 0.9, pattern="straw")
        if side == "ottoman":
            iso_nations.headgear(head, "scarf")
            for obj in bpy.data.objects:
                if obj.name.split(".")[0] == "shin":
                    obj.data.materials[0] = material("#c08a62", 0.7, pattern="skin")
        elif side in iso_nations.FOLK:
            iso_nations.dress_peasant(side, rig)
        else:
            part("cyl", (0.2, 0.025), (0, 0, 0.17), straw, head, name="brim", segments=20)
            part("cyl", (0.1, 0.12, 0.085), (0, 0, 0.23), straw, head, name="crown", segments=16)
        axe = empty("axe", el_r, (0, 0.01, -0.29))
        part("cyl", (0.018, 0.85), (0, 0, -0.2), material("#7a5a36", 0.7, pattern="plain"), axe, name="haft")
        steel = material("#8d9296", 0.35, 0.8, pattern="plain")
        wood = material("#7a5a36", 0.7, pattern="plain")
        part("box", (0.03, 0.16, 0.12), (0, 0.06, -0.6), steel, axe, name="axehead")
        props["axe"] = axe
        # A hoe: a long haft with its blade across the end.
        hoe = empty("hoe", el_r, (0, 0.01, -0.29))
        # (Short enough that it strikes the soil within the frame when he faces the camera.)
        part("cyl", (0.016, 1.05), (0, 0, -0.32), wood, hoe, name="hoehaft")
        part("box", (0.16, 0.13, 0.02), (0, 0.07, -0.82), steel, hoe, rot=(70, 0, 0), name="hoeblade")
        props["hoe"] = hoe
        # A pickaxe: a shorter haft and a two-pointed iron head.
        pick = empty("pick", el_r, (0, 0.01, -0.29))
        part("cyl", (0.02, 0.85), (0, 0, -0.25), wood, pick, name="pickhaft")
        part("cyl", (0.025, 0.62, 0.006), (0, 0.16, -0.66), steel, pick, rot=(90, 0, 0), name="pickpoint")
        part("cyl", (0.025, 0.3, 0.006), (0, -0.1, -0.66), steel, pick, rot=(-90, 0, 0), name="pickback")
        props["pick"] = pick
        # A carpenter's hammer.
        hammer = empty("hammer", el_r, (0, 0.01, -0.29))
        part("cyl", (0.012, 0.32), (0, 0, -0.08), wood, hammer, name="hammerhaft")
        part("box", (0.03, 0.11, 0.035), (0, 0.02, -0.23), steel, hammer, name="hammerhead")
        props["hammer"] = hammer
    elif role in ("shepherd", "woman"):
        woman = role == "woman"
        top = material("#7d3b34" if woman else "#6b5138", 0.95, pattern="cloth")
        legs = material("#3f4f63" if woman else "#4b4336", 0.95, pattern="cloth")
        linen = material("#e4dcc6", 0.9, pattern="cloth")
        wood = material("#7a5a36", 0.7, pattern="plain")
        for obj in bpy.data.objects:
            base = obj.name.split(".")[0]
            if base in UNIFORM or base in ("lid", "strap", "shoulderstrap", "piping", "moustache", "beard", "sideburn") or (woman and base == "tails"):
                obj.hide_render = True
            elif base in ("coat", "chest", "tails", "upperarm", "lapel", "collar", "cuff") and obj.data:
                obj.data.materials[0] = top
            elif base == "forearm" and obj.data:
                obj.data.materials[0] = linen if woman else top
            elif base in ("thigh", "waist") and obj.data:
                obj.data.materials[0] = legs
        if woman:
            # A blue-grey skirt to the ankle, a linen apron and a headscarf; a hay rake.
            part("cyl", (0.33, 0.8, 0.15), (0, 0, -0.38), legs, torso, name="skirt", segments=24)
            part("box", (0.26, 0.02, 0.58), (0, 0.235, -0.34), linen, torso, rot=(12, 0, 0), name="apron")
            part("ball", (0.135, 1.0, 1.08, 1.0), (0, -0.03, 0.05), linen, head, name="scarf", segments=16)
            part("cyl", (0.02, 0.16, 0.09), (0, -0.12, -0.02), linen, head, rot=(20, 0, 0), name="scarftail", segments=10)
            rake = empty("rake", el_r, (0, 0.01, -0.29))
            part("cyl", (0.014, 1.15), (0, 0, -0.32), wood, rake, name="rakehaft")
            part("box", (0.42, 0.03, 0.03), (0, 0.0, -0.88), wood, rake, name="rakehead")
            for i in range(6):
                part("cyl", (0.008, 0.09, 0.004), (-0.18 + i * 0.072, 0.05, -0.89), wood, rake, rot=(-80, 0, 0), name="rakepeg", segments=5)
            props["rake"] = rake
        else:
            # A long brown cloak, a broad dark felt hat and a crook.
            felt = material("#39322a", 0.95, pattern="cloth")
            part("cyl", (0.3, 0.95, 0.19), (0, -0.05, 0.08), top, torso, name="cloak", segments=20)
            part("cyl", (0.21, 0.025), (0, 0, 0.17), felt, head, name="brim", segments=20)
            part("cyl", (0.11, 0.1, 0.095), (0, 0, 0.22), felt, head, name="crown", segments=16)
            crook = empty("crook", el_r, (0, 0.03, -0.29))
            part("cyl", (0.016, 1.75), (0, 0, -0.02), wood, crook, name="staff")
            for i in range(5):
                a = math.radians(i * 45)
                part("ball", (0.024,), (0, 0.075 - 0.075 * math.cos(a), 0.86 + 0.075 * math.sin(a)), wood, crook, name="hook", segments=8)
            props["crook"] = crook
    elif role in VILLAGERS:
        props.update(dress_villager(role, rig, torso, head, el_r, el_l))
    elif role == "officer":
        for sh in (sh_r, sh_l):
            part("cyl", (0.075, 0.05, 0.09), (0, 0, 0.0), gold, sh, name="epaulette")
        part("box", (0.11, 0.02, 0.06), (0, 0.12, 0.55), gold, torso, name="gorget")
        if new:
            iso_nations.dress_officer(side, rig, gold)
        else:
            part("cyl", (0.1, 0.03, 0.105), (0, 0, 0.245), gold, head, name="shakoband")
        if british:
            part("cyl", (0.17, 0.1, 0.16), (0, 0, 0.02), material("#8f1d2c", 0.8, pattern="cloth"), torso, name="sash")
        part("cyl", (0.02, 0.5, 0.012), (-0.2, -0.05, -0.15), material("#2a2a2a", 0.4, pattern="plain"), torso,
             rot=(0, -10, 0), name="sheath")
        sword = empty("sword", el_r, (0, 0.01, -0.29))
        part("cyl", (0.012, 0.8, 0.003), (0, 0, -0.45), material("#c7ccd0", 0.25, 0.9, pattern="plain"), sword, name="blade")
        part("box", (0.09, 0.02, 0.02), (0, 0, -0.04), gold, sword, name="guard")
        props["sword"] = sword
    elif role == "drummer":
        lace = material("#f1ebdd" if british else GOLD, 0.6, pattern="plain")
        if british:
            for name in ("coat", "chest", "tails", "upperarm", "forearm"):
                for obj in bpy.data.objects:
                    if obj.name.split(".")[0] == name:
                        obj.data.materials[0] = material("#d8c38a", 0.8, pattern="cloth")
        for sh in (sh_r, sh_l):
            for i in range(3):
                part("box", (0.125, 0.125, 0.018), (0, 0, -0.08 - i * 0.07), lace, sh, rot=(0, 0, 0), name="chevron")
        for i in range(4):
            part("box", (0.3, 0.012, 0.022), (0, 0.124, 0.22 + i * 0.08), lace, torso, name="drumlace")
        drum = empty("drum", torso, (-0.08, 0.24, -0.2), (70, 0, -25))
        part("cyl", (0.19, 0.3), (0, 0, 0), material("#c9a33c" if not british else "#e8e2d0", 0.35, 0.6, pattern="plain"),
             drum, name="shell", segments=24)
        for z in (0.15, -0.15):
            part("cyl", (0.205, 0.04), (0, 0, z), material(iso_nations.PALETTES[side]["coat"] if new else "#24315c" if not british else "#b3262b", 0.7, pattern="plain"),
                 drum, name="hoop", segments=24)
        part("cyl", (0.185, 0.01), (0, 0, 0.17), material("#ece6d4", 0.9, pattern="plain"), drum, name="skin", segments=24)
        for el in (el_r, el_l):
            stick = empty("stick", el, (0, 0.01, -0.29), (60, 0, 0))
            part("cyl", (0.01, 0.38, 0.006), (0, 0, -0.17), material("#6a4322", 0.6, pattern="plain"), stick, name="drumstick")
    else:  # ensign
        part("cyl", (0.17, 0.1, 0.16), (0, 0, 0.02), material("#8f1d2c" if british else "#f2efe6", 0.8, pattern="cloth"),
             torso, name="sash")
        part("box", (0.045, 0.272, 0.66), (0, 0, 0.3), material("#f3f0e8", 0.7, pattern="cloth"), torso, rot=(0, -38, 0),
             name="carrier")
        pole = empty("pole", torso, (0.05, 0.36, -0.35))
        part("cyl", (0.018, 2.3), (0, 0, 1.15), material("#3b2a1c" if not british else "#6a4a2a", 0.6, pattern="plain"),
             pole, name="staff")
        if british:
            part("cyl", (0.035, 0.16, 0.0), (0, 0, 2.38), gold, pole, name="finial")
            flag_cloth("colour", 1.0, 0.8, union_colour, pole, (0.02, 0, 1.4))
        elif new:
            part("cyl", (0.035, 0.16, 0.0), (0, 0, 2.38), gold, pole, name="finial")
            flag_cloth("colour", 1.0, 0.8, lambda u, v: iso_nations.flag_at(side, u, v), pole, (0.02, 0, 1.4))
        else:
            # Gilt eagle with spread wings on a plinth.
            part("box", (0.08, 0.06, 0.04), (0, 0, 2.32), gold, pole, name="plinth")
            part("ball", (0.06, 0.8, 1, 1.2), (0, 0, 2.42), gold, pole, name="eagle")
            part("box", (0.26, 0.02, 0.08), (0, 0, 2.47), gold, pole, rot=(0, 0, 0), name="wings")
            flag_cloth("colour", 0.8, 0.8, french_1804, pole, (0.02, 0, 1.45))
        props["pole"] = pole
    rig["props"] = props
    return rig


def pose_role(rig: dict, role: str, state: str, frame: int, frames: int) -> None:
    rad = math.radians
    # Legs and body come from the fusilier's idle/march poses.
    infantry.pose(rig, "march" if state == "march" else "idle", frame if state == "march" else frame % 2,
                  frames if state == "march" else 2)
    sh_r, el_r, _, _ = rig["joints"]["R"]
    sh_l, el_l, _, _ = rig["joints"]["L"]
    t = frame / max(1, frames)
    if role in VILLAGERS:
        torso, props = rig["torso"], rig["props"]
        torso.rotation_euler = Euler((0, 0, 0))
        swing = 16 * math.sin(t * math.tau) if state == "march" else (0, 2)[frame % 2]
        sh_r.rotation_euler, el_r.rotation_euler = Euler((rad(swing), rad(8), 0)), Euler((rad(18), 0, 0))
        sh_l.rotation_euler, el_l.rotation_euler = Euler((rad(-swing), rad(-8), 0)), Euler((rad(18), 0, 0))
        if role == "craftsman":
            hide_tree(props["axe"], state == "farm"); hide_tree(props["spade"], state != "farm")
        if state == "build":
            # At the anvil: the hammer high, and down.
            torso.rotation_euler = Euler((rad(-(6, 12, 22, 14)[frame % 4]), 0, 0))
            sh_r.rotation_euler, el_r.rotation_euler = Euler((rad((150, 105, 48, 95)[frame % 4]), rad(10), 0)), Euler((rad((50, 40, 18, 45)[frame % 4]), 0, 0))
            sh_l.rotation_euler, el_l.rotation_euler = Euler((rad(48), rad(-10), 0)), Euler((rad(30), 0, 0))
            props["hammer"].rotation_euler = Euler((rad(80), 0, 0))
        elif state == "work":
            lift = (150, 110, 40, 90)[frame % 4]
            torso.rotation_euler = Euler((rad(-(4, 8, 24, 14)[frame % 4]), 0, 0))
            sh_r.rotation_euler, sh_l.rotation_euler = Euler((rad(lift), rad(10), 0)), Euler((rad(lift - 10), rad(-20), 0))
            el_r.rotation_euler = el_l.rotation_euler = Euler((rad(20), 0, 0)); props["axe"].rotation_euler = Euler((rad(70), 0, 0))
        elif state == "farm":
            torso.rotation_euler = Euler((rad(-(14, 24, 30, 20)[frame % 4]), 0, 0))
            lift = (62, 40, 30, 54)[frame % 4]
            sh_r.rotation_euler, sh_l.rotation_euler = Euler((rad(lift), rad(8), 0)), Euler((rad(lift + 14), rad(-22), 0))
            el_r.rotation_euler = el_l.rotation_euler = Euler((rad(25), 0, 0)); props["spade"].rotation_euler = Euler((rad((-6, -10, -14, 24)[frame % 4]), 0, 0))
        elif role == "craftsman":
            sh_r.rotation_euler, el_r.rotation_euler = Euler((rad(30), rad(14), 0)), Euler((rad(100), 0, 0)); props["axe"].rotation_euler = Euler((rad(150), 0, 0))
        elif role in ("baker", "priest"):
            sh_l.rotation_euler, el_l.rotation_euler = Euler((rad(12), rad(-10), 0)), Euler((rad(82), 0, 0))
        elif role == "townswoman":
            sh_l.rotation_euler, el_l.rotation_euler = Euler((rad(10), rad(-16), 0)), Euler((rad(74), 0, 0)); props["basket"].rotation_euler = Euler((rad(-84), 0, 0))
        elif role == "innkeeper":
            sh_r.rotation_euler, el_r.rotation_euler = Euler((rad(18), rad(10), 0)), Euler((rad(66), 0, 0))
        return
    if role in ("shepherd", "woman"):
        rig["torso"].rotation_euler = Euler((0, 0, 0))
        if role == "shepherd":
            # Leaning on his crook, or walking with it.
            swing = 10 * math.sin(t * math.tau) if state == "march" else (0, 2)[frame % 2]
            sh_r.rotation_euler = Euler((rad(38 + swing), rad(14), 0))
            el_r.rotation_euler = Euler((rad(38), 0, 0))
            rig["props"]["crook"].rotation_euler = Euler((rad(-76 - swing), 0, 0))
        elif state == "farm":
            # Raking the hay together: reaching out, drawing in.
            reach = (62, 46, 30, 44)[frame % 4]
            rig["torso"].rotation_euler = Euler((rad(-(24, 18, 12, 18)[frame % 4]), 0, 0))
            sh_r.rotation_euler = Euler((rad(reach), rad(8), 0))
            sh_l.rotation_euler = Euler((rad(reach + 14), rad(-24), 0))
            el_r.rotation_euler = el_l.rotation_euler = Euler((rad(22), 0, 0))
            rig["props"]["rake"].rotation_euler = Euler((rad((6, 4, 0, -14)[frame % 4]), 0, 0))
        else:
            # The rake over the shoulder.
            sh_r.rotation_euler = Euler((rad(28), rad(6), 0))
            el_r.rotation_euler = Euler((rad(100), 0, 0))
            rig["props"]["rake"].rotation_euler = Euler((rad(55), 0, 0))
        return
    if role == "worker":
        axe = rig["props"]["axe"]
        # Only the tool of the task in hand; on the march and at rest, the axe on the shoulder.
        tool = {"farm": "hoe", "mine": "pick", "build": "hammer"}.get(state, "axe")
        for name in ("axe", "hoe", "pick", "hammer"):
            hide_tree(rig["props"][name], name != tool)
        torso = rig["torso"]
        torso.rotation_euler = Euler((0, 0, 0))
        if state == "farm":
            # Hoeing: bent over the row, the hoe lifted and chopped into the soil.
            # (In this rig a negative turn of the torso leans it forward.)
            torso.rotation_euler = Euler((rad(-(22, 26, 34, 30)[frame % 4]), 0, 0))
            lift = (100, 72, 34, 52)[frame % 4]
            sh_r.rotation_euler = Euler((rad(lift), rad(8), 0))
            sh_l.rotation_euler = Euler((rad(lift + 12), rad(-22), 0))
            el_r.rotation_euler = el_l.rotation_euler = Euler((rad(25), 0, 0))
            rig["props"]["hoe"].rotation_euler = Euler((rad((45, 35, 4, 20)[frame % 4]), 0, 0))
        elif state == "mine":
            # The pickaxe swung over the head and brought down on the ore.
            torso.rotation_euler = Euler((rad(-(4, 10, 32, 20)[frame % 4]), 0, 0))
            lift = (175, 140, 38, 95)[frame % 4]
            sh_r.rotation_euler = Euler((rad(lift), rad(8), 0))
            sh_l.rotation_euler = Euler((rad(lift - 8), rad(-18), 0))
            el_r.rotation_euler = el_l.rotation_euler = Euler((rad(18), 0, 0))
            rig["props"]["pick"].rotation_euler = Euler((rad((80, 75, 22, 50)[frame % 4]), 0, 0))
        elif state == "build":
            # Stooped at the work, the left hand holding a nail, the hammer striking.
            torso.rotation_euler = Euler((rad(-34), 0, 0))
            sh_r.rotation_euler = Euler((rad((95, 55, 80, 60)[frame % 4]), rad(14), 0))
            el_r.rotation_euler = Euler((rad((70, 25, 55, 32)[frame % 4]), 0, 0))
            sh_l.rotation_euler = Euler((rad(55), rad(-14), 0))
            el_l.rotation_euler = Euler((rad(40), 0, 0))
            rig["props"]["hammer"].rotation_euler = Euler((rad(90), 0, 0))
        elif state == "work":
            # Chopping: both hands on the haft, raised and brought down.
            lift = [150, 110, 40, 90][frame % 4]
            sh_r.rotation_euler = Euler((rad(lift), rad(10), 0))
            sh_l.rotation_euler = Euler((rad(lift - 10), rad(-20), 0))
            el_r.rotation_euler = el_l.rotation_euler = Euler((rad(20), 0, 0))
            axe.rotation_euler = Euler((rad(70), 0, 0))
        else:
            # Axe carried on the shoulder.
            sh_r.rotation_euler = Euler((rad(30), rad(14), 0))
            el_r.rotation_euler = Euler((rad(100), 0, 0))
            axe.rotation_euler = Euler((rad(150), 0, 0))
            swing = math.sin(t * math.tau) * 18 if state == "march" else 0
            sh_l.rotation_euler = Euler((rad(-swing), rad(-8), 0))
            el_l.rotation_euler = Euler((rad(15), 0, 0))
    elif role == "officer":
        sword = rig["props"]["sword"]
        if state == "command":
            # Sword raised towards the enemy: "Feu!"
            sh_r.rotation_euler = Euler((rad(150 - 25 * frame), rad(10), 0))
            el_r.rotation_euler = Euler((rad(8), 0, 0))
            sword.rotation_euler = Euler((rad(-10), 0, 0))
        else:
            # Sword sloped at the shoulder, swinging lightly on the march.
            swing = math.sin(t * math.tau) if state == "march" else 0
            sh_r.rotation_euler = Euler((rad(28 + 6 * swing), rad(12), 0))
            el_r.rotation_euler = Euler((rad(88), 0, 0))
            sword.rotation_euler = Euler((rad(80), 0, 0))
        sh_l.rotation_euler = Euler((rad(8), rad(-14), 0))
        el_l.rotation_euler = Euler((rad(30), 0, 0))
    elif role == "drummer":
        amp, base = (22, 46) if state == "march" else (34, 50) if state == "command" else (0, 44)
        beat = math.sin(t * math.tau * (2 if state == "command" else 1)) if state != "idle" else 0
        sh_r.rotation_euler = Euler((rad(base + amp * beat), rad(18), 0))
        sh_l.rotation_euler = Euler((rad(base - amp * beat), rad(-8), 0))
        el_r.rotation_euler = el_l.rotation_euler = Euler((rad(62), 0, 0))
    else:
        pole = rig["props"]["pole"]
        if state == "command":
            # Colour raised and dipped towards the enemy.
            pole.location = (0.05, 0.4, -0.22)
            pole.rotation_euler = Euler((rad(-10 - 6 * frame), 0, 0))
            sh_r.rotation_euler = Euler((rad(80), rad(12), 0))
            sh_l.rotation_euler = Euler((rad(100), rad(-12), 0))
        else:
            sway = math.sin(t * math.tau) * (3 if state == "march" else 1.5 * (1 - 2 * frame))
            pole.location = (0.05, 0.36, -0.35)
            pole.rotation_euler = Euler((rad(sway), 0, 0))
            # Right hand at chest height, left hand higher up the staff.
            sh_r.rotation_euler = Euler((rad(42), rad(22), 0))
            sh_l.rotation_euler = Euler((rad(78), rad(-6), 0))
        el_r.rotation_euler = Euler((rad(62), 0, 0))
        el_l.rotation_euler = Euler((rad(32), 0, 0))


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--side", choices=sorted(infantry.PALETTES), required=True)
    ap.add_argument("--role", choices=sorted(ROLES), required=True)
    ap.add_argument("--out", default="art/frames/iso-proof")
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--supersample", type=int, default=2)
    ap.add_argument("--states", nargs="*", help="render only these states (review)")
    ap.add_argument("--dirs", nargs="*", help="render only these directions (review)")
    args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(args.samples)
    ss = args.supersample
    camera(CELL_W * ss, CELL_H * ss, SPRITE_PX_PER_M * ss, (PIVOT[0] * ss, PIVOT[1] * ss))
    shadow_catcher("ground", [(0.2 + 0.85 * math.cos(a / 24 * math.tau), 0.05 + 0.85 * math.sin(a / 24 * math.tau))
                              for a in range(24)])
    rig = build_role(args.side, args.role)
    prefix = iso_nations.PREFIX[args.side] + ROLES[args.role]
    out = Path(args.out).resolve() / "roles" / f"{args.side}_{args.role}"
    out.mkdir(parents=True, exist_ok=True)
    for d, name in enumerate(infantry.DIRECTIONS):
        if args.dirs and name not in args.dirs:
            continue
        rig["root"].rotation_euler = Euler((0, 0, math.radians(-45 * d - 90)))
        for state, frames in ROLE_STATES.get(args.role, STATES):
            if args.states and state not in args.states:
                continue
            for f in range(frames):
                pose_role(rig, args.role, state, f, frames)
                bpy.context.view_layer.update()
                bpy.context.scene.render.filepath = str(out / f"{prefix}_iso_{state}_{name}_{f + 1:02d}.png")
                shoot()
    print(f"{args.side} {args.role}: {8 * sum(n for _, n in ROLE_STATES.get(args.role, STATES))} frames -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
