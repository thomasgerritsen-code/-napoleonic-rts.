"""The buildings of a base that must be told apart at a glance, in the same kit as the
barracks and the village houses (iso_building_kit.py): the town hall with its clock
tower, the gun foundry with its furnace stack, the iron mine and the woodcutters' yard.
Used by render-iso-props.py. Every builder returns where its walls stand (for the
stages of building in the game): the walls' three visible corners, eaves and ridge.
"""
from __future__ import annotations

import math
import random

import bpy

import iso_building_kit as kit
from iso_building_kit import chimney, clutter, door, gable_roof, house, ivy, quoins, weathered
from iso_blender_common import empty, material, part


def M(c, pattern="cloth", rough=0.85, scale=1.0, alt=None, metal=0.0):
    return material(c, rough, metal, pattern=pattern, scale=scale, alt=alt)


COLOURS = {"fr": ("#24315c", "#efeee8", "#b02a2e"), "br": ("#c0282d", "#efeee8", "#22336b")}


def colours(root, side, x, y, z, size=1.0):
    """The side's flag on a short staff that starts at height z."""
    h, fw, fh = 3.4 * size, 1.9 * size, 1.2 * size
    part("cyl", (0.05, h, 0.035), (x, y, z + h / 2), M("#d8d2c4", "plain", 0.5), root, name="pole", segments=8)
    part("ball", (0.1,), (x, y, z + h), M("#c9a33c", "plain", 0.3, metal=0.9), root, name="finial")
    top = z + h - fh / 2 - 0.12
    if side == "fr":
        for i, c in enumerate(COLOURS["fr"]):
            part("box", (fw / 3, 0.05, fh), (x + fw / 6 + i * fw / 3, y, top), M(c, "cloth", 0.9), root, name="stripe")
        return
    part("box", (fw, 0.05, fh), (x + fw / 2, y, top), M("#22336b", "cloth", 0.9), root, name="flag")
    for a in (32, -32):
        part("box", (fw * 1.12, 0.06, fh * 0.13), (x + fw / 2, y, top), M("#f2efe6", "cloth"), root, rot=(0, a, 0), name="saltire")
    for c, t, k in (("#f2efe6", 0.07, 0.26), ("#c0282d", 0.08, 0.15)):
        part("box", (fw, t, fh * k), (x + fw / 2, y, top), M(c, "cloth"), root, name="cross")
        part("box", (fh * k, t, fh), (x + fw / 2, y, top), M(c, "cloth"), root, name="cross")


def timber_log(root, length, r, loc, yaw=0.0, tone="#6a4a2f"):
    a = math.radians(yaw)
    part("cyl", (r, length), loc, M(tone, "bark", 0.9, scale=1.4), root, rot=(0, 90, yaw), name="log", segments=12)
    for s in (-1, 1):
        end = (loc[0] + math.cos(a) * s * (length / 2 + 0.005), loc[1] + math.sin(a) * s * (length / 2 + 0.005), loc[2])
        part("cyl", (r * 0.92, 0.02), end, M("#c9a774", "plain", 0.8), root, rot=(0, 90, yaw), name="cut", segments=12)
        part("cyl", (r * 0.4, 0.03), end, M("#a9824f", "plain", 0.8), root, rot=(0, 90, yaw), name="heart", segments=10)


def rock(root, r, loc, seed, color="#7d786c", alt="#5f5b50", squash=0.8):
    """A broken, faceted boulder."""
    rnd = random.Random(seed)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1)
    o = bpy.context.object
    cuts = []
    for _ in range(13):
        a, z = rnd.uniform(0, math.tau), rnd.uniform(-0.2, 1)
        q = math.sqrt(max(0, 1 - z * z))
        cuts.append((math.cos(a) * q, math.sin(a) * q, z, rnd.uniform(0.70, 0.93)))
    for v in o.data.vertices:
        x, y, z = v.co
        for a, b, c, k in cuts:           # planes knocked off the ball
            over = x * a + y * b + z * c - k
            if over > 0:
                x, y, z = x - a * over, y - b * over, z - c * over
        v.co = (x + rnd.uniform(-0.015, 0.015), y + rnd.uniform(-0.015, 0.015), z)
    o.scale, o.location, o.rotation_euler = (r, r * 0.92, r * squash), loc, (0, 0, rnd.uniform(0, 6))
    o.data.materials.append(M(color, "dirt", 0.95, scale=1.1, alt=alt))
    o.parent = root
    return o


# ---- town hall ----
def build_townhall(root, side):
    w, d, h = 13.0, 7.6, 5.4
    fr = side == "fr"
    kit.yard(root, 9.0, 6.6, (0, -1.0), "#a89a7c")
    house(root, w, d, h, "#e6d09a" if fr else "#d9cbb0", "#a04e36" if fr else "#8d4632", roof_h=3.5,
          chimneys=(-5.0, 5.0), hip=2.4, corners=True)
    pale = M("#efe6cf", "plaster", 0.9)
    for z, t in ((2.95, 0.18), (h - 0.14, 0.28)):
        part("box", (w + 0.24, d + 0.24, t), (0, 0, z), pale, root, name="course")
    shut = "#7d9aa6" if fr else "#4d6b52"
    for y, s in ((-d / 2, -1), (d / 2, 1)):
        for x in (-5.0, -3.2, 3.2, 5.0):
            kit._window(root, x, y, 1.75, 0, s, "#f1ead9", shut, w=0.85, h=1.45)
            kit._window(root, x, y, 4.15, 0, s, "#f1ead9", shut, w=0.85, h=1.25)
    for sx in (-1, 1):
        for y in (-2.0, 0.2, 2.2):
            for z in (1.75, 4.15):
                kit._window(root, sx * w / 2, y, z, sx, 0, "#f1ead9", None, w=0.8, h=1.2)
    # The clock tower over the door: square, corner stones, belfry, a copper cap.
    ty, tw, th = -d / 2 + 0.75, 3.3, 9.4
    tower = empty("tower", root, loc=(0, ty, 0))
    part("box", (tw, tw, th), (0, 0, th / 2), kit.weathered("#ecd9a8" if fr else "#dccfb4", bare=0.04), tower, name="tower")
    for z in (2.95, 5.6, 7.35, th - 0.1):
        part("box", (tw + 0.3, tw + 0.3, 0.2), (0, 0, z), pale, tower, name="course")
    for sx in (-1, 1):
        for sy in (-1, 1):
            for i in range(15):
                part("box", (0.42, 0.42, 0.42), (sx * (tw / 2 - 0.16), sy * (tw / 2 - 0.16), 0.4 + i * 0.6), pale, tower, name="quoin")
    for nx, ny, rot in ((0, -1, (90, 0, 0)), (1, 0, (0, 90, 0)), (-1, 0, (0, 90, 0))):
        cx, cy = nx * (tw / 2 + 0.03), ny * (tw / 2 + 0.03)
        part("cyl", (0.82, 0.1), (cx, cy, 6.48), M("#8d6c33", "plain", 0.4, metal=0.7), tower, rot=rot, name="rim", segments=28)
        part("cyl", (0.7, 0.14), (cx, cy, 6.48), M("#f6f1e2", "plain", 0.5), tower, rot=rot, name="clock", segments=28)
        ox, oy = nx * 0.1, ny * 0.1
        for dz, along, size in ((0.24, 0, 0.5), (0, 0.17, 0.36)):
            part("box", ((0.05 if along == 0 else size) if ny else 0.04, 0.04 if ny else (0.05 if along == 0 else size), size if along == 0 else 0.06),
                 (cx + ox + (along if ny else 0), cy + oy + (along if nx else 0), 6.48 + dz), M("#1b1b1b", "plain", 0.5), tower, name="hand")
        # Belfry openings with louvres.
        part("box", (1.25 if ny else 0.1, 0.1 if ny else 1.25, 1.35), (cx, cy, 8.35), M("#2a231c", "plain", 0.9), tower, name="belfry")
        for i in range(4):
            part("box", (1.25 if ny else 0.16, 0.16 if ny else 1.25, 0.07), (cx, cy, 7.9 + i * 0.3), M("#8b7a5e", "planks", 0.9), tower, rot=(28 * -ny, 28 * nx, 0), name="louvre")
    kit._window(tower, 0, -tw / 2, 4.3, 0, -1, "#f1ead9", None, w=1.0, h=1.5)
    kit.pyramid(tower, tw + 0.7, th, 1.2, "slate", "#5f8c7c")
    part("cyl", (0.72, 1.0), (0, 0, th + 1.35), pale, tower, name="lantern", segments=8)
    kit.cone_roof(tower, 0.95, th + 1.8, 1.3, "slate", "#5f8c7c", sides=8)
    colours(tower, side, 0, 0, th + 2.9, 1.15)
    # Steps, double doors and a small portico on four columns.
    fy = ty - tw / 2
    for i in range(3):
        part("box", (4.4 - i * 0.5, 2.0 - i * 0.5, 0.16), (0, fy - 0.9 + i * 0.12, 0.08 + i * 0.16), M("#b9b09c", "plaster", 0.95), root, name="step")
    for x in (-1.6, -0.75, 0.75, 1.6):
        part("cyl", (0.17, 2.5, 0.14), (x, fy - 1.1, 1.65), pale, root, name="column", segments=14)
    part("box", (4.1, 1.6, 0.28), (0, fy - 0.6, 3.05), pale, root, name="entablature")
    kit.poly(root, [(-2.1, fy - 1.42, 3.2), (2.1, fy - 1.42, 3.2), (0, fy - 1.42, 4.05), (-2.1, fy, 3.2), (2.1, fy, 3.2), (0, fy, 4.05)],
             [(0, 1, 2), (1, 4, 5, 2), (3, 0, 2, 5)], pale, "pediment")
    door(root, 0, fy, 1.5, 2.35, color="#2f4a63" if fr else "#5a2a22")
    # The square: a notice board, benches, clipped trees in tubs, a barrel.
    part("box", (1.5, 0.08, 1.0), (-4.0, -d / 2 - 1.6, 1.5), M("#6e4c2e", "planks", 0.85), root, name="board")
    for i, x in enumerate((-4.42, -3.95, -3.55)):
        part("box", (0.34, 0.03, 0.5), (x, -d / 2 - 1.66, 1.5 + (i % 2) * 0.1), M("#efe6cb", "plain", 0.9), root, name="notice")
    for x in (-4.65, -3.35):
        part("box", (0.1, 0.1, 2.0), (x, -d / 2 - 1.6, 1.0), M("#5d3f25", "planks", 0.85), root, name="post")
    from iso_foliage import bush as foliage_bush
    for i, x in enumerate((-2.7, 2.7)):
        part("cyl", (0.42, 0.6, 0.5), (x, fy - 1.0, 0.3), M("#8a5a3a", "planks", 0.85), root, name="tub", segments=14)
        part("ball", (0.62,), (x, fy - 1.0, 1.15), M("#4f7a35", "leaves", 0.9, alt="#7a9c4a", scale=1.0), root, name="tree")
    for x in (4.2,):
        part("box", (1.8, 0.45, 0.1), (x, -d / 2 - 0.9, 0.5), M("#7b5636", "planks", 0.85), root, name="bench")
        for s in (-0.7, 0.7):
            part("box", (0.12, 0.4, 0.5), (x + s, -d / 2 - 0.9, 0.25), M("#5d3f25", "planks", 0.85), root, name="leg")
    ivy(root, w / 2 - 1.0, -d / 2, 0.4, 1.0, 2.8, 5)
    return {"w": w, "d": d, "h": h, "top": h + 3.5}


# ---- gun foundry ----
def build_foundry(root, side):
    rng = random.Random(77)
    w, d, h = 10.5, 6.2, 3.7
    kit.yard(root, 8.0, 5.8, (0, -0.8), "#5f5344")
    house(root, w, d, h, "#9b9384", "#565f69", roof_pat="slate", roof_h=2.5, wall_pat="wall", overhang=0.35, corners=True)
    # Louvred ridge that lets the smoke out.
    part("box", (4.2, 1.1, 0.8), (-1.6, 0, h + 2.55), M("#6e4c2e", "planks", 0.85), root, name="louvre")
    gable_roof(root, 4.8, 1.8, h + 2.95, 0.6, "#565f69", "slate", seed=8, at=(-1.6, 0))
    # The blast furnace: a battered brick stack at the end, hooped with iron.
    fx = w / 2 + 0.6
    brick = M("#8f4f3a", "wall", 0.92, scale=2.2, alt="#a9674c")
    part("cone", (2.0, 4.6, 1.35), (fx, 0.2, 2.3), brick, root, name="furnace", segments=4) if False else None
    for i in range(12):
        s = 3.5 - i * 0.1
        part("box", (s, s, 0.42), (fx, 0.2, 0.21 + i * 0.4), brick, root, name="furnace")
    for z in (1.5, 3.0, 4.4):
        s = 3.62 - z * 0.25
        part("box", (s, s, 0.12), (fx, 0.2, z), M("#33353a", "plain", 0.45, metal=0.7), root, name="hoop")
    part("cyl", (0.92, 5.4, 0.7), (fx, 0.2, 7.3), brick, root, name="stack", segments=20)
    for z in (5.6, 7.6, 9.7):
        part("cyl", (0.98 - (z - 4.6) * 0.04, 0.16), (fx, 0.2, z), M("#b3a48c" if z > 9 else "#33353a", "plain", 0.6), root, name="ring", segments=20)
    part("cyl", (0.52, 0.06), (fx, 0.2, 10.02), M("#17120e", "plain", 0.9), root, name="mouth", segments=16)
    # Tapping arch with the glow of the melt, and the runner of iron to the casting pit.
    fy = 0.2 - 1.75
    part("box", (1.5, 0.12, 1.5), (fx, fy - 0.02, 0.85), M("#1d1512", "plain", 0.9), root, name="arch")
    glow = M("#ff8a30", "plain", 0.4)
    part("box", (0.95, 0.14, 0.85), (fx, fy - 0.05, 0.52), glow, root, name="glow")
    part("box", (0.16, 1.5, 0.05), (fx, fy - 0.8, 0.06), glow, root, name="runner")
    # The big doors stand open on the forge fire.
    y = -d / 2
    part("box", (3.2, 0.14, 2.9), (-2.0, y - 0.02, 1.6), M("#1d1713", "plain", 0.9), root, name="opening")
    for r, z, c in ((0.62, 0.8, "#5e2413"), (0.45, 0.72, "#c4501c"), (0.27, 0.66, "#ffb04a")):      # the hearth, deep in the hall
        part("cyl", (r, 0.05), (-1.3, y - 0.07 - (0.62 - r) * 0.1, z), M(c, "plain", 0.5), root, rot=(90, 0, 0), name="fire", segments=20)
    for x, a in ((-4.25, 18), (0.25, -18)):
        part("box", (1.5, 0.12, 2.9), (x, y - 0.35, 1.6), M("#5b4029", "planks", 0.85), root, rot=(0, 0, a), name="leaf")
    part("box", (3.7, 0.26, 0.34), (-2.0, y - 0.06, 3.2), M("#4b3626", "planks", 0.85), root, name="lintel")
    for x in (2.2, 3.6):
        kit._window(root, x, y, 1.9, 0, -1, "#d8cfb8", None, w=0.8, h=1.2)
    for yy in (-1.4, 1.4):
        kit._window(root, -w / 2, yy, 1.9, -1, 0, "#d8cfb8", None, w=0.8, h=1.1)
    # New barrels on skids, shot in pyramids, coal, and a finished gun on its carriage.
    iron, bronze = M("#33363b", "plain", 0.35, metal=0.85), M("#a9813c", "plain", 0.3, metal=0.9)
    for s in (-0.7, 0.7):
        part("box", (0.16, 2.0, 0.16), (-5.0 + s, y - 2.0, 0.08), M("#6e4c2e", "planks", 0.85), root, name="skid")
    for i in range(3):
        m, yy = (iron if i % 2 else bronze), y - 1.4 - i * 0.62
        part("cyl", (0.24, 2.3, 0.15), (-5.0, yy, 0.38), m, root, rot=(0, 90, 0), name="barrel", segments=16)
        part("cyl", (0.2, 0.12), (-6.05, yy, 0.38), m, root, rot=(0, 90, 0), name="mouth", segments=16)
        part("ball", (0.13,), (-3.75, yy, 0.38), m, root, name="cascabel")
    for cx, cy in ((1.6, y - 1.0), (2.9, y - 1.5)):
        for lvl, n in enumerate((3, 2, 1)):
            for a in range(n):
                for b in range(n):
                    part("ball", (0.17,), (cx + (a - (n - 1) / 2) * 0.34, cy + (b - (n - 1) / 2) * 0.34, 0.16 + lvl * 0.26), iron, root, name="shot")
    for i in range(46):
        a, r = rng.uniform(0, math.tau), rng.uniform(0, 1) ** 0.6 * 1.05
        part("box", (0.24, 0.2, 0.18), (fx + 0.6 + math.cos(a) * r, y - 1.9 + math.sin(a) * r * 0.8, 0.1 + (1.05 - r) * 0.55), M("#22242a", "plain", 0.6), root,
             rot=(rng.uniform(0, 90), rng.uniform(0, 90), rng.uniform(0, 90)), name="coal")
    gx, gy = -1.4, y - 2.3
    for s in (-0.55, 0.55):
        part("cyl", (0.62, 0.1), (gx, gy + s, 0.62), M("#4c6b3f" if side == "fr" else "#5d6a74", "planks", 0.8), root, rot=(90, 0, 0), name="wheel", segments=20)
        part("cyl", (0.16, 0.2), (gx, gy + s, 0.62), iron, root, rot=(90, 0, 0), name="hub", segments=12)
    part("box", (2.2, 0.34, 0.2), (gx + 0.8, gy, 0.5), M("#4c6b3f" if side == "fr" else "#5d6a74", "planks", 0.8), root, rot=(0, 12, 0), name="trail")
    part("cyl", (0.2, 1.9, 0.13), (gx - 0.35, gy, 0.98), bronze, root, rot=(0, -84, 0), name="gun", segments=16)
    colours(root, side, -w / 2 - 0.4, y - 0.4, 2.2, 1.0)
    part("cyl", (0.07, 2.3), (-w / 2 - 0.4, y - 0.4, 1.15), M("#d8d2c4", "plain", 0.5), root, name="pole", segments=8)
    return {"w": w, "d": d, "h": h, "top": h + 2.5}


# ---- iron mine ----
def build_mine(root, side):
    rng = random.Random(9)
    kit.yard(root, 7.2, 5.4, (0, -0.8), "#6f604c")
    # The hillside the adit runs into: rock with turf on its shoulders.
    for i, (r, x, y, q) in enumerate(((3.3, -1.2, 2.0, 1.15), (2.5, 1.6, 2.4, 1.0), (2.2, -4.0, 1.9, 0.85), (1.7, 3.8, 1.8, 0.7), (1.5, -5.4, 0.8, 0.7), (1.2, 2.5, 0.8, 0.9), (1.2, -3.4, 0.2, 0.8))):
        rock(root, r, (x, y, 0.1), 20 + i, squash=q)
    turf = M("#5f7c38", "dirt", 0.95, alt="#76903f", scale=1.0)
    for i, (r, x, y, z) in enumerate(((2.2, -1.2, 2.6, 2.75), (1.7, 1.8, 2.9, 1.75), (1.5, -4.0, 2.4, 1.15), (1.0, 3.9, 2.2, 0.65))):
        o = rock(root, r, (x, y, z), 60 + i, squash=0.42)
        o.data.materials.clear()
        o.data.materials.append(turf)
    # The portal: heavy framed timber set into dressed stone, dark inside, a lamp on the post.
    px, py = -0.6, -1.25
    oak, pale = M("#6b4728", "planks", 0.85), M("#8f6a40", "planks", 0.85)
    part("box", (3.6, 1.5, 3.1), (px, py + 0.85, 1.55), kit.weathered("#a89f8d", stone="#8f8676"), root, name="face")
    part("box", (3.9, 1.8, 0.3), (px, py + 0.8, 3.2), M("#c3b79b", "plaster", 0.95), root, name="coping")
    part("box", (1.9, 0.1, 2.3), (px, py + 0.08, 1.15), M("#0e0c0a", "plain", 0.95), root, name="dark")
    for f in range(2):
        yy = py - 0.05 - f * 0.55
        for s in (-1, 1):
            part("box", (0.3, 0.3, 2.45), (px + s * 1.1, yy, 1.22), oak, root, rot=(0, -s * 3, 0), name="prop")
            part("box", (0.16, 0.16, 0.85), (px + s * 0.8, yy, 2.15), pale, root, rot=(0, s * 45, 0), name="brace")
        part("box", (2.9, 0.34, 0.34), (px, yy, 2.58), pale, root, name="cap")
    part("box", (0.2, 0.2, 0.3), (px + 1.32, py - 0.72, 1.95), M("#ffc45a", "plain", 0.4), root, name="lamp")
    # Rails, sleepers and a tub of ore.
    for i in range(9):
        part("box", (1.35, 0.2, 0.08), (px, py + 0.3 - i * 0.5, 0.05), oak, root, name="sleeper")
    steel = M("#8d9296", "plain", 0.35, metal=0.85)
    for s in (-0.42, 0.42):
        part("box", (0.07, 4.6, 0.1), (px + s, py - 1.8, 0.14), steel, root, name="rail")
    cy = py - 2.4
    part("box", (1.05, 1.5, 0.75), (px, cy, 0.85), M("#5b4029", "planks", 0.85), root, name="tub")
    for z in (0.55, 1.15):
        part("box", (1.12, 1.56, 0.07), (px, cy, z), M("#33353a", "plain", 0.45, metal=0.7), root, name="band")
    for sx in (-0.42, 0.42):
        for sy in (-0.45, 0.45):
            part("cyl", (0.24, 0.1), (px + sx, cy + sy, 0.36), M("#2e3034", "plain", 0.4, metal=0.7), root, rot=(0, 90, 0), name="wheel", segments=14)
    ore = [M("#7d4a35", "dirt", 0.9, scale=1.5, alt="#a8694a"), M("#5d5a55", "dirt", 0.9, scale=1.5, alt="#8d857a")]

    def heap(x, y, r, n, base=0.0):
        for _ in range(n):
            a, q = rng.uniform(0, math.tau), rng.uniform(0, 1) ** 0.6 * r
            s = rng.uniform(0.18, 0.34)
            part("ball", (s,), (x + math.cos(a) * q, y + math.sin(a) * q * 0.8, base + 0.1 + (r - q) * 0.5), rng.choice(ore), root, name="ore", segments=6) if False else \
                part("box", (s * 1.5, s * 1.3, s * 1.2), (x + math.cos(a) * q, y + math.sin(a) * q * 0.8, base + 0.1 + (r - q) * 0.5), rng.choice(ore), root,
                     rot=(rng.uniform(0, 90), rng.uniform(0, 90), rng.uniform(0, 90)), name="ore")
    heap(px, cy, 0.5, 22, 1.15)
    heap(-4.4, -2.5, 1.35, 75)
    # The winding house: a small stone and timber cabin under tiles, and the headframe with its wheel.
    hut = empty("hut", root, loc=(4.0, -1.4, 0))
    house(hut, 3.4, 3.0, 2.5, "#cbbd9f", "#92503a", roof_h=1.6, chimneys=(0.9,), overhang=0.28, bare=0.25)
    door(hut, -0.75, -1.52, 0.85, 1.75, color="#4d3322")
    kit._window(hut, 0.85, -1.5, 1.4, 0, -1, "#d8cfb8", "#6b4030", w=0.6, h=0.8)
    kit._window(hut, 1.7, 0, 1.4, 1, 0, "#d8cfb8", None, w=0.6, h=0.8)
    hx, hy, top = 1.55, 0.9, 6.4
    for sx in (-1, 1):
        for sy in (-1, 1):
            kit._rod(root, __import__("mathutils").Vector((hx + sx * 1.0, hy + sy * 0.9, 0.0)), __import__("mathutils").Vector((hx + sx * 0.32, hy + sy * 0.4, top)), 0.11, oak)
    for z, s in ((2.2, 0.78), (4.2, 0.55), (top, 0.42)):
        part("box", (s * 2 + 0.2, 0.16, 0.16), (hx, hy - s * 0.85, z), pale, root, name="tie")
        part("box", (s * 2 + 0.2, 0.16, 0.16), (hx, hy + s * 0.85, z), pale, root, name="tie")
        part("box", (0.16, s * 1.8, 0.16), (hx - s, hy, z), pale, root, name="tie")
        part("box", (0.16, s * 1.8, 0.16), (hx + s, hy, z), pale, root, name="tie")
    from math import cos, sin, tau
    wheel = empty("wheel", root, loc=(hx, hy, top + 0.55))
    for i in range(28):
        a = i / 28 * tau
        part("box", (0.22, 0.13, 0.1), (cos(a) * 0.95, 0, sin(a) * 0.95), M("#33353a", "plain", 0.45, metal=0.7), wheel, rot=(0, -math.degrees(a) + 90, 0), name="rim")
    for i in range(6):
        part("box", (1.86, 0.07, 0.07), (0, 0, 0), oak, wheel, rot=(0, i * 30, 0), name="spoke")
    gable_roof(root, 1.9, 1.7, top + 1.7, 0.6, "#6d5236", "shingle", seed=3, at=(hx, hy))
    for sx in (-0.75, 0.75):
        part("box", (0.13, 0.13, 1.8), (hx + sx, hy + 0.62, top + 0.85), oak, root, name="post")
        part("box", (0.13, 0.13, 1.8), (hx + sx, hy - 0.62, top + 0.85), oak, root, name="post")
    # Picks and shovels, props cut to length, a barrel.
    for k in range(4):
        timber_log(root, 2.2, 0.13, (1.7, -3.0 + (k % 3) * 0.28, 0.14 + (k // 3) * 0.24), 8)
    clutter(root, 2.2, -2.0, "barrel")
    colours(root, side, 5.9, -2.6, 0.6, 1.0)
    part("cyl", (0.06, 0.7), (5.9, -2.6, 0.35), M("#d8d2c4", "plain", 0.5), root, name="pole", segments=8)
    return {"posts": [(px - 1.1, py - 0.6), (px + 1.1, py - 0.6)], "ph": 2.6, "pad": (6.2, 4.4, -0.6)}


# ---- woodcutters' yard ----
def build_woodyard(root, side):
    rng = random.Random(23)
    kit.yard(root, 7.6, 5.6, (0, -0.7), "#8a734f")
    w, d, h = 5.4, 4.6, 2.9
    cabin = empty("cabin", root, loc=(-2.7, 1.1, 0))
    house(cabin, w, d, h, "#8a6540", "#92503a", roof_h=2.4, wall_pat="planks", chimneys=(1.6,), plinth="#8f897b", overhang=0.4)
    oak, pale = M("#5d3f25", "planks", 0.85), M("#a07a4c", "planks", 0.85)
    for x in (-w / 2, w / 2):
        for y in (-d / 2, d / 2):
            part("box", (0.26, 0.26, h - 0.1), (x, y, h / 2 + 0.1), oak, cabin, name="corner")
    door(cabin, -1.2, -d / 2 - 0.02, 1.0, 1.95, color="#3f5a3f")
    kit._window(cabin, 1.1, -d / 2, 1.6, 0, -1, "#d8cfb8", "#3f5a3f", w=0.8, h=0.95)
    kit._window(cabin, w / 2, 0.9, 1.6, 1, 0, "#d8cfb8", None, w=0.7, h=0.9)
    # The saw shed built against it: posts and a tiled roof, open on the frame saw.
    sx = 2.5
    for x in (0.55, 2.5, 4.45):
        for y in (-0.85, 2.6):
            part("box", (0.22, 0.22, 2.7), (x, y, 1.35), oak, root, name="post")
    for y in (-0.85, 2.6):
        part("box", (4.3, 0.24, 0.24), (sx, y, 2.75), oak, root, name="beam")
    for x in (0.9, 4.1):
        for s in (-1, 1):
            part("box", (0.12, 0.12, 0.95), (x + s * 0.05, -0.85, 2.4), pale, root, rot=(0, 45 * s, 0), name="brace")
    gable_roof(root, 4.9, 4.3, 2.85, 1.7, "#92503a", "tiles", seed=14, at=(sx, 0.88))
    part("box", (4.0, 0.12, 2.4), (sx, 2.55, 1.2), M("#7b5636", "planks", 0.85, scale=1.3), root, name="backwall")
    for x in (sx - 0.5, sx + 0.5):
        part("box", (0.16, 0.16, 2.2), (x, -0.2, 1.1), pale, root, name="sawframe")
    part("box", (1.3, 0.16, 0.16), (sx, -0.2, 2.2), pale, root, name="sawbar")
    part("box", (0.05, 0.03, 1.6), (sx, -0.2, 1.3), M("#a7adb1", "plain", 0.3, metal=0.85), root, name="blade")
    for x in (sx - 1.5, sx + 1.5):
        for a in (20, -20):
            part("box", (0.11, 0.11, 0.95), (x, -0.2 + (0.12 if a > 0 else -0.12), 0.45), oak, root, rot=(a, 0, 0), name="trestle")
    timber_log(root, 3.9, 0.27, (sx, -0.2, 1.0))
    # Trunks in a stack, end out, held by stakes.
    for row, n in enumerate((5, 4, 3, 2)):
        for k in range(n):
            timber_log(root, 3.4, 0.27, (-4.6 + rng.uniform(-0.12, 0.12), -4.0 + (k - (n - 1) / 2) * 0.56 + 1.0, 0.28 + row * 0.47), 0, rng.choice(("#6a4a2f", "#75543a", "#5f4530")))
    for x in (-5.7, -3.5):
        for y in (-4.75, -1.3):
            part("cyl", (0.07, 1.5), (x, y, 0.75), oak, root, name="stake", segments=8)
    # Sawn boards drying, spaced with stickers.
    for row in range(8):
        for k in range(6):
            part("box", (3.0, 0.27, 0.07), (4.3, -3.6 + k * 0.31, 0.16 + row * 0.15), M(("#d0aa72", "#c29a62", "#dab884")[(k + row) % 3], "plain", 0.85), root, rot=(0, 0, rng.uniform(-0.8, 0.8)), name="board")
        for x in (3.1, 4.3, 5.5):
            part("box", (0.1, 1.9, 0.06), (x, -2.83, 0.225 + row * 0.15), oak, root, name="sticker")
    # Chopping block and axe, split wood against the cabin, chips and sawdust.
    part("cyl", (0.38, 0.6), (0.2, -2.7, 0.3), M("#7a5a3a", "bark", 0.9), root, name="block", segments=16)
    part("cyl", (0.36, 0.02), (0.2, -2.7, 0.61), M("#d0ab74", "plain", 0.8), root, name="blocktop", segments=16)
    part("box", (0.06, 0.06, 0.95), (0.36, -2.7, 1.05), pale, root, rot=(0, 28, 0), name="haft")
    part("box", (0.32, 0.05, 0.17), (0.14, -2.7, 0.68), M("#7b8187", "plain", 0.35, metal=0.8), root, rot=(0, 28, 0), name="axehead")
    for row in range(5):
        for k in range(8):
            part("box", (0.26, 0.6, 0.2), (-5.75 + 0.02 * row, -0.9 + k * 0.0 + 0.0, 0.0), M("#b48a58", "plain", 0.85), root, name="split") if False else \
                part("box", (0.24, 0.55, 0.19), (-2.55 + k * 0.27, -1.55, 0.14 + row * 0.2), M(("#b48a58", "#9c7448", "#c79e68")[(k + row) % 3], "plain", 0.85), root, rot=(0, 0, rng.uniform(-5, 5)), name="split")
    for _ in range(70):
        x, y = (sx + rng.gauss(0, 1.1), -0.9 + rng.gauss(0, 0.5)) if rng.random() < 0.6 else (0.2 + rng.gauss(0, 0.6), -2.7 + rng.gauss(0, 0.5))
        part("box", (0.17, 0.1, 0.02), (x, y, 0.05), M("#e0c48e", "plain", 0.9), root, rot=(0, 0, rng.uniform(0, 180)), name="chip")
    colours(root, side, -5.9, -0.2, 2.0, 1.0)
    part("cyl", (0.07, 2.1), (-5.9, -0.2, 1.05), M("#d8d2c4", "plain", 0.5), root, name="pole", segments=8)
    return {"w": w, "d": d, "h": h, "top": h + 2.4, "at": (-2.7, 1.1)}


def build_store(root, side):
    """The general store: a long stone barn with a loading loft, and goods of every kind about it."""
    rng = random.Random(52)
    w, d, h = 10.8, 6.4, 3.5
    kit.yard(root, 8.2, 6.2, (0, -1.2), "#85714f")
    house(root, w, d, h, "#cbb98f", "#8d4c36", roof_h=3.1, plinth="#8f897b", overhang=0.4, corners=True)
    y, oak, dark = -d / 2, M("#5d3f25", "planks", 0.85), M("#1d1713", "plain", 0.9)
    # Wide doors, one leaf open on the dark hall with sacks in it.
    part("box", (3.0, 0.14, 2.8), (0, y - 0.02, 1.5), dark, root, name="opening")
    for x, a in ((-2.2, 20), (2.2, -20)):
        part("box", (1.45, 0.12, 2.8), (x, y - 0.32, 1.5), M("#6b4a2c", "planks", 0.85), root, rot=(0, 0, a), name="leaf")
    part("box", (3.5, 0.26, 0.32), (0, y - 0.06, 3.05), oak, root, name="lintel")
    for x in (-3.9, 3.9):
        kit._window(root, x, y, 1.9, 0, -1, "#d8cfb8", "#5b4a33", w=0.8, h=1.0)
    for yy in (-1.6, 1.6):
        kit._window(root, -w / 2, yy, 1.8, -1, 0, "#d8cfb8", None, w=0.7, h=0.9)
    # The loft over the doors: its own little gable, a hatch and a hoist.
    part("box", (2.5, 2.2, 2.3), (0, y + 1.0, h + 0.95), M("#8a6540", "planks", 0.88), root, name="loft")
    part("box", (1.3, 0.1, 1.5), (0, y - 0.13, h + 0.95), dark, root, name="hatch")
    gable_roof(root, 3.4, 3.1, h + 2.05, 1.15, "#8d4c36", "tiles", seed=19, at=(0, y + 0.85), turn=True)
    part("box", (0.2, 2.4, 0.2), (0, y - 0.95, h + 2.35), oak, root, name="hoist")
    part("cyl", (0.17, 0.1), (0, y - 1.9, h + 2.13), M("#33353a", "plain", 0.5, metal=0.7), root, rot=(0, 90, 0), name="pulley", segments=14)
    part("cyl", (0.025, 2.4), (0, y - 1.9, h + 0.95), M("#b59a68", "plain", 0.9), root, name="rope", segments=6)
    burlap, pale = M("#b39a68", "cloth", 0.98, scale=1.4), M("#b3884f", "planks", 0.85)

    def sack(x, yy, z, lying=False, k=1.0):
        """A tied sack of grain, upright or on its side."""
        o = part("ball", (0.36 * k,), (x, yy, z), burlap, root, name="sack")
        o.scale = (o.scale.x * (1.35 if lying else 0.95), o.scale.y * 0.9, o.scale.z * (0.68 if lying else 1.3))
        turn = rng.uniform(-25, 25)
        o.rotation_euler.z = math.radians(turn)
        if not lying:
            part("cyl", (0.09 * k, 0.16 * k, 0.17 * k), (x, yy, z + 0.5 * k), burlap, root, name="neck", segments=10)
            part("cyl", (0.1 * k, 0.035), (x, yy, z + 0.43 * k), M("#5d4326", "plain", 0.9), root, name="string", segments=10)
    sack(0, y - 1.9, h - 0.75, k=1.05)
    # Sacks of grain in a heap, crates, barrels, bars of iron and cut boards.
    for lvl, n in enumerate((4, 3, 2)):
        for k in range(n):
            for r in range(2 if lvl < 2 else 1):
                sack(-4.6 + (k - (n - 1) / 2) * 0.8, y - 1.5 - r * 0.6 - lvl * 0.1, 0.24 + lvl * 0.4, lying=True)
    for x, yy in ((-2.95, -1.75), (-3.05, -2.6), (-6.3, -2.35)):
        sack(x, y + yy, 0.42)
    for x, yy, z, s in ((4.2, -1.3, 0.45, 0.9), (5.2, -1.4, 0.45, 0.9), (4.6, -1.35, 1.28, 0.75), (5.0, -2.5, 0.4, 0.8)):
        part("box", (s, s, s), (x, y + yy, z), pale, root, rot=(0, 0, rng.uniform(-9, 9)), name="crate")
        for q in (-1, 1):
            part("box", (s + 0.05, s + 0.05, 0.08), (x, y + yy, z + q * s * 0.42), oak, root, name="batten")
    for x, yy in ((2.7, -1.5), (3.3, -2.0), (2.5, -2.3)):
        clutter(root, x, y + yy, "barrel")
    for lvl in range(3):
        for k in range(5 - lvl):
            part("box", (1.6, 0.16, 0.13), (-2.0, y - 2.9 + (k - (4 - lvl) / 2) * 0.2, 0.1 + lvl * 0.14), M("#4a4d53", "plain", 0.4, metal=0.8), root, name="iron")
    # A handcart at the door.
    cx, cy = 0.9, y - 3.3
    part("box", (1.9, 1.0, 0.1), (cx, cy, 0.72), pale, root, rot=(0, 5, 0), name="bed")
    for s in (-0.55, 0.55):
        part("box", (1.9, 0.07, 0.34), (cx, cy + s * 0.9, 0.92), oak, root, rot=(0, 5, 0), name="board")
        part("cyl", (0.52, 0.08), (cx, cy + s * 1.15, 0.52), oak, root, rot=(90, 0, 0), name="wheel", segments=20)
        part("box", (1.3, 0.07, 0.07), (cx + 1.5, cy + s * 0.6, 0.6), oak, root, rot=(0, 12, 0), name="shaft")
    for k in range(3):
        sack(cx - 0.6 + k * 0.58, cy, 1.18, k=0.9)
    colours(root, side, w / 2 + 0.5, y - 0.4, 2.3, 1.0)
    part("cyl", (0.07, 2.4), (w / 2 + 0.5, y - 0.4, 1.2), M("#d8d2c4", "plain", 0.5), root, name="pole", segments=8)
    return {"w": w, "d": d, "h": h, "top": h + 3.1}


def build_deposit(root, side):
    """Bare ground strewn with rock that shows red seams of ore; worked out (side br) it is only grey rubble."""
    rng, rich = random.Random(31), side == "fr"
    kit.yard(root, 6.4, 4.6, (0, 0), "#77694f")
    spots = [(-3.6, 1.6, 1.5), (-1.2, 2.4, 1.9), (1.8, 2.1, 1.6), (4.0, 0.9, 1.2), (-4.6, -0.6, 0.9), (0.3, 0.3, 1.0), (2.6, -1.0, 0.9), (-2.2, -1.3, 0.8)]
    for i, (x, y, r) in enumerate(spots):
        k = 1 if rich else 0.55
        rock(root, r * k, (x, y, 0.05), 40 + i, squash=0.75)
        if rich:            # a seam of ore in the face towards us
            rock(root, r * 0.55, (x + r * 0.25, y - r * 0.5, 0.12 + r * 0.1), 90 + i, "#8a4a30", "#b8714a", 0.8)
    for _ in range(90 if rich else 130):
        x, y = rng.gauss(0, 2.6), rng.gauss(0, 1.7)
        if (x / 6) ** 2 + (y / 4.2) ** 2 < 1:
            s = rng.uniform(0.1, 0.32)
            part("box", (s * 1.4, s * 1.2, s), (x, y, s * 0.35), M("#8a4a30" if rich and rng.random() < 0.35 else "#837c6e", "dirt", 0.95, scale=1.4, alt="#6a6458"), root,
                 rot=(rng.uniform(0, 90), rng.uniform(0, 90), rng.uniform(0, 90)), name="stone")


# ---- quarry and gold mine (quarries-v1), and the bare places they are built on ----
STONE, STONE2 = "#b3aa94", "#8d8571"
QUARTZ, QUARTZ2 = "#a99b82", "#6f6250"


def cut_blocks(root, rng, x, y, cols, rows, high, size=0.8, tone="#c6bca4"):
    """Squared stone, stacked for the cart."""
    for z in range(high):
        for i in range(cols - z):
            for j in range(rows):
                part("box", (size * 0.95, size * 0.7, size * 0.62), (x + (i + z * 0.5) * size, y + j * size * 0.78, size * 0.32 + z * size * 0.64), M(tone, "dirt", 0.9, scale=1.6, alt="#a79d85"),
                     root, rot=(0, 0, rng.uniform(-4, 4)), name="block")


def crane(root, x, y, high=5.4, reach=3.4, yaw=-28):
    """A timber sheerlegs with its jib, rope and a block in the sling."""
    from mathutils import Vector
    oak, pale, rope = M("#6b4728", "planks", 0.85), M("#8f6a40", "planks", 0.85), M("#cbb98d", "plain", 0.9)
    a = math.radians(yaw)
    for q in (0.0, 2.1, 4.2):
        kit._rod(root, Vector((x + math.cos(q) * 1.25, y + math.sin(q) * 1.1, 0)), Vector((x, y, high)), 0.12, oak)
    end = Vector((x + math.cos(a) * reach, y + math.sin(a) * reach, high + 0.9))
    kit._rod(root, Vector((x - math.cos(a) * 1.1, y - math.sin(a) * 1.1, high - 0.75)), end, 0.11, pale)
    kit._rod(root, end, Vector((end.x, end.y, 1.75)), 0.035, rope)
    part("box", (0.95, 0.72, 0.62), (end.x, end.y, 1.42), M("#c6bca4", "dirt", 0.9, scale=1.6, alt="#a79d85"), root, rot=(0, 0, 20), name="slung")
    part("cyl", (0.34, 1.1), (x, y - 0.55, 1.25), pale, root, rot=(0, 90, 0), name="drum", segments=14)


def build_quarry(root, side=None):
    rng = random.Random(17)
    kit.yard(root, 7.4, 5.4, (0, -0.4), "#a1957a")
    # The face, cut back in two benches, with turf along its brow.
    face, bench = M(STONE, "dirt", 0.95, scale=0.7, alt=STONE2), M("#c4baa1", "dirt", 0.95, scale=1.2, alt="#a59b82")
    for i, (w, d, h, x, y) in enumerate(((3.1, 2.4, 2.2, -4.0, 2.3), (3.4, 2.6, 2.9, -0.9, 2.7), (3.2, 2.4, 2.4, 2.3, 2.5), (2.4, 2.0, 1.5, 4.7, 1.9), (3.0, 1.5, 1.05, -3.6, 0.8), (3.3, 1.4, 1.3, -0.5, 1.0), (2.4, 1.3, 0.8, 2.3, 0.9))):
        part("box", (w, d, h), (x, y, h / 2), face, root, rot=(0, 0, rng.uniform(-4, 4)), name="face")
        part("box", (w * 0.98, d * 0.98, 0.1), (x, y, h + 0.03), bench, root, name="bench")
        for k in range(3):          # the marks of the wedges
            part("box", (0.06, 0.06, h * 0.85), (x + (k - 1) * w * 0.28, y - d / 2 - 0.02, h / 2), M("#756d5b", "plain", 0.95), root, name="wedge")
    for i, (r, x, y, q) in enumerate(((1.7, -5.7, 2.6, 0.8), (1.5, 6.0, 2.4, 0.7), (1.3, -5.6, 0.7, 0.7), (0.8, 5.6, 0.4, 0.8), (0.55, -2.0, -0.5, 0.8), (0.45, 1.6, -0.3, 0.8))):
        rock(root, r, (x, y, 0.1), 120 + i, STONE, STONE2, q)
    turf = M("#5f7c38", "dirt", 0.95, alt="#76903f", scale=1.0)
    for i, (r, x, y, z) in enumerate(((1.9, -4.2, 3.4, 2.0), (2.1, -0.9, 3.8, 2.65), (1.9, 2.4, 3.6, 2.15), (1.4, 5.0, 2.9, 1.2))):
        o = rock(root, r, (x, y, z), 160 + i, squash=0.3)
        o.data.materials.clear()
        o.data.materials.append(turf)
    crane(root, 0.6, -0.9)
    cut_blocks(root, rng, -4.9, -3.3, 4, 2, 3)
    cut_blocks(root, rng, 1.9, -3.9, 3, 1, 1)
    # The masons' lean-to with a banker and a half-cut stone.
    oak = M("#6b4728", "planks", 0.85)
    for sx in (-1, 1):
        part("box", (0.18, 0.18, 2.5), (4.9 + sx * 1.35, -1.0, 1.25), oak, root, name="post")
        part("box", (0.18, 0.18, 1.9), (4.9 + sx * 1.35, -3.0, 0.95), oak, root, name="post")
    part("box", (3.3, 2.6, 0.12), (4.9, -2.0, 2.28), M("#8a6a44", "planks", 0.9), root, rot=(16, 0, 0), name="roof")
    part("box", (1.5, 0.8, 0.7), (4.8, -2.0, 0.35), oak, root, name="banker")
    part("box", (0.85, 0.6, 0.5), (4.8, -2.0, 0.95), bench, root, rot=(0, 0, 9), name="stone")
    for _ in range(70):
        x, y, q = rng.gauss(0, 2.8), rng.uniform(-4.4, -0.2), rng.uniform(0.07, 0.2)
        part("box", (q * 1.5, q * 1.2, q), (x, y, q * 0.4), bench, root, rot=(rng.uniform(0, 90), rng.uniform(0, 90), rng.uniform(0, 90)), name="chip")


def build_goldmine(root, side=None):
    rng = random.Random(23)
    kit.yard(root, 7.0, 5.4, (0, -0.6), "#8a6d42")
    gold = M("#e8b52c", "dirt", 0.35, scale=2.2, alt="#a97718", metal=0.55)
    for i, (r, x, y, q) in enumerate(((3.0, -2.2, 2.2, 1.05), (2.4, 0.9, 2.6, 0.95), (2.0, -4.8, 1.7, 0.8), (1.8, 3.5, 2.2, 0.7), (1.2, -5.9, 0.4, 0.7))):
        rock(root, r, (x, y, 0.1), 220 + i, QUARTZ, QUARTZ2, q)
    for i, (r, x, y, z) in enumerate(((0.5, -3.3, -0.2, 1.7), (0.42, 0.9, 0.35, 1.4), (0.38, -4.9, 0.0, 0.8), (0.4, 3.2, 0.6, 0.8), (0.34, -0.2, 0.2, 2.3), (0.3, 1.9, 0.5, 0.75))):
        rock(root, r, (x, y, z), 250 + i, "#e8b52c", "#a97718", 0.8).data.materials[0] = gold
    turf = M("#5f7c38", "dirt", 0.95, alt="#76903f", scale=1.0)
    for i, (r, x, y, z) in enumerate(((2.0, -2.2, 2.9, 2.35), (1.6, 1.1, 3.2, 1.6), (1.4, -4.9, 2.2, 1.05))):
        o = rock(root, r, (x, y, z), 260 + i, squash=0.42)
        o.data.materials.clear()
        o.data.materials.append(turf)
    # The adit.
    px, py = -1.9, -0.95
    oak, pale = M("#6b4728", "planks", 0.85), M("#8f6a40", "planks", 0.85)
    part("box", (1.7, 1.2, 2.2), (px, py + 0.68, 1.1), M("#0e0c0a", "plain", 0.95), root, name="dark")
    for f in range(2):
        yy = py - f * 0.55
        for s in (-1, 1):
            part("box", (0.3, 0.3, 2.35), (px + s * 1.0, yy, 1.17), oak, root, rot=(0, -s * 4, 0), name="prop")
        part("box", (2.7, 0.34, 0.34), (px, yy, 2.45), pale, root, name="cap")
    part("box", (0.2, 0.2, 0.3), (px + 1.2, py - 0.72, 1.85), M("#ffc45a", "plain", 0.4), root, name="lamp")
    # The wash: a launder on trestles that brings water to a stepped trough.
    water = M("#7fa9b4", "plain", 0.15)
    for i in range(4):
        z = 2.15 - i * 0.38
        part("box", (1.75, 0.62, 0.1), (5.4 - i * 1.55, -1.5 - i * 0.35, z), pale, root, rot=(0, -12, 12), name="bed")
        for s in (-0.3, 0.3):
            part("box", (1.75, 0.07, 0.26), (5.4 - i * 1.55, -1.5 - i * 0.35 + s, z + 0.12), oak, root, rot=(0, -12, 12), name="side")
        part("box", (1.72, 0.48, 0.04), (5.4 - i * 1.55, -1.5 - i * 0.35, z + 0.13), water, root, rot=(0, -12, 12), name="water")
        for s in (-0.32, 0.32):
            part("box", (0.13, 0.13, z), (5.9 - i * 1.55, -1.4 - i * 0.35 + s, z / 2), oak, root, name="trestle")
    part("cyl", (0.62, 0.5), (-0.2, -3.0, 0.25), oak, root, name="tun", segments=18)
    part("cyl", (0.54, 0.06), (-0.2, -3.0, 0.5), water, root, name="tunwater", segments=18)
    # Washed ore in a heap, a chest on the bench of the guard's hut.
    for _ in range(60):
        a, q = rng.uniform(0, math.tau), rng.uniform(0, 1) ** 0.6 * 1.0
        z = rng.uniform(0.12, 0.26)
        part("box", (z * 1.5, z * 1.3, z * 1.2), (-4.3 + math.cos(a) * q, -2.7 + math.sin(a) * q * 0.8, 0.1 + (1.0 - q) * 0.5), gold if rng.random() < 0.4 else M(QUARTZ, "dirt", 0.9, scale=1.5, alt=QUARTZ2), root,
             rot=(rng.uniform(0, 90), rng.uniform(0, 90), rng.uniform(0, 90)), name="ore")
    hut = empty("hut", root, loc=(4.2, 0.2, 0))
    house(hut, 2.9, 2.6, 2.3, "#cbbd9f", "#5f6c79", roof_h=1.5, chimneys=(0.7,), overhang=0.26, bare=0.25)
    door(hut, -0.5, -1.32, 0.85, 1.7, color="#4d3322")
    part("box", (0.75, 0.5, 0.42), (2.35, -0.95, 0.24), M("#5b4029", "planks", 0.85), root, name="chest")
    part("box", (0.64, 0.4, 0.1), (2.35, -0.95, 0.48), gold, root, name="coin")
    clutter(root, -2.9, -3.6, "barrel")


def build_stonesite(root, side=None):
    """Pale stone that breaks the turf: here a quarry can be opened."""
    rng = random.Random(41)
    kit.yard(root, 5.2, 3.6, (0, 0), "#97907a")
    for i, (x, y, r, q) in enumerate(((-2.8, 1.2, 1.4, 0.7), (-0.6, 1.7, 1.8, 0.75), (1.9, 1.3, 1.5, 0.65), (3.4, 0.2, 0.9, 0.6), (-3.8, -0.4, 0.8, 0.6), (0.6, -0.4, 0.8, 0.5), (-1.5, -0.9, 0.6, 0.5))):
        rock(root, r, (x, y, 0.05), 300 + i, "#c2b99f", "#928a75", q)
    for i, (x, y) in enumerate(((-1.4, 0.2), (1.9, -0.6))):
        part("box", (1.5, 0.9, 0.7), (x, y, 0.3), M("#c2b99f", "dirt", 0.95, scale=0.8, alt="#928a75"), root, rot=(6, 4, 18 - i * 40), name="slab")
    for _ in range(60):
        x, y, s = rng.gauss(0, 2.2), rng.gauss(-0.3, 1.3), rng.uniform(0.08, 0.24)
        if (x / 5) ** 2 + (y / 3.3) ** 2 < 1:
            part("box", (s * 1.4, s * 1.2, s), (x, y, s * 0.35), M("#b3aa94", "dirt", 0.95, scale=1.4, alt="#8d8571"), root, rot=(rng.uniform(0, 90), rng.uniform(0, 90), rng.uniform(0, 90)), name="chip")


def build_goldsite(root, side=None):
    """Quartz with veins of gold in it: here a gold mine can be sunk."""
    rng = random.Random(43)
    kit.yard(root, 5.0, 3.5, (0, 0), "#87704a")
    gold = M("#e8b52c", "dirt", 0.35, scale=2.2, alt="#a97718", metal=0.55)
    for i, (x, y, r, q) in enumerate(((-2.5, 1.2, 1.5, 0.75), (0.0, 1.7, 1.9, 0.85), (2.3, 1.1, 1.4, 0.7), (-3.6, -0.3, 0.8, 0.6), (0.9, -0.5, 0.9, 0.6), (3.5, -0.2, 0.7, 0.6))):
        rock(root, r, (x, y, 0.05), 340 + i, QUARTZ, QUARTZ2, q)
        rock(root, r * 0.3, (x + r * 0.2, y - r * 0.72, r * 0.35), 360 + i).data.materials[0] = gold
        rock(root, r * 0.17, (x - r * 0.45, y - r * 0.68, r * 0.25), 380 + i).data.materials[0] = gold
    for _ in range(60):
        x, y, s = rng.gauss(0, 2.1), rng.gauss(-0.3, 1.3), rng.uniform(0.08, 0.22)
        if (x / 4.8) ** 2 + (y / 3.2) ** 2 < 1:
            part("box", (s * 1.4, s * 1.2, s), (x, y, s * 0.35), gold if rng.random() < 0.25 else M(QUARTZ, "dirt", 0.95, scale=1.4, alt=QUARTZ2), root, rot=(rng.uniform(0, 90), rng.uniform(0, 90), rng.uniform(0, 90)), name="chip")


def build_abbey(root, side=None):
    """An abbey in the fields: the church with its square tower along the back, the monks' wing beside it, a cloister
    walk along both, the garth with its well and herb beds, and before it all the precinct wall with a gatehouse."""
    from iso_nation_buildings import arch, course, glazed, pilasters
    rng = random.Random(57)
    stone, slate, trim = "#d3c7a9", "#59626c", M("#e4dcc4", "wall", 0.9)
    lead = M("#6c747a", "plain", 0.6)
    kit.yard(root, 10.0, 8.0, (0, 0), "#8b7d58")
    part("box", (11.6, 8.0, 0.06), (-2.2, -2.0, 0.03), M("#6f8a45", "cloth", 0.95, scale=2.0, alt="#5d7a3a"), root, name="garth")
    # The church: nave with buttresses and tall windows, a low apse at the east end.
    nave = empty("nave", root, (0.4, 4.1, 0))
    house(nave, 10.4, 4.4, 4.8, stone, slate, roof_pat="slate", roof_h=3.0, wall_pat="wall", overhang=0.2)
    for s in (-1, 1):
        for x in (-3.6, -1.5, 0.6, 2.7): glazed(nave, x, s * 2.2, 2.5, 0.62, 1.5, 0, s, trim="#e4dcc4")
        for x in (-4.6, -2.55, -0.45, 1.65, 3.7):
            part("box", (0.38, 0.5, 3.9), (x, s * 2.38, 1.95), M("#c2b798", "wall", 0.95), nave, name="buttress")
            part("box", (0.44, 0.58, 0.12), (x, s * 2.36, 3.95), trim, nave, rot=(s * -24, 0, 0), name="cope")
    tower = empty("tower", root, (-6.5, 4.1, 0))
    part("box", (3.5, 3.5, 9.4), (0, 0, 4.7), weathered(None, stone=stone), tower, name="walls")
    quoins(tower, 3.5, 3.5, 0.2, 9.2)
    for z in (0.3, 4.6, 7.0, 9.4): course(tower, 3.5, 3.5, z, trim)
    for nx, ny in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        for o in (-0.62, 0.62):
            x, y = nx * 1.76 + (o if ny else 0), ny * 1.76 + (o if nx else 0)
            arch(tower, x, y, 7.45, 0.62, 1.05, nx, ny, M("#2b2620", "plain", 0.9), trim)
            for k in range(4): part("box", (0.6, 0.14, 0.05) if ny else (0.14, 0.6, 0.05), (x, y, 7.6 + k * 0.27), M("#7a6a52", "planks", 0.9), tower, rot=(24 * -ny, 24 * nx, 0), name="louvre")
        glazed(tower, nx * 1.75, ny * 1.75, 5.1, 0.6, 1.0, nx, ny, trim="#e4dcc4")
    arch(tower, 0, -1.78, 0.2, 1.3, 1.9, 0, -1, M("#4b2f20", "planks", 0.85), trim, 0.16)
    kit.pyramid(tower, 3.8, 9.45, 4.6, "slate", slate)
    gold = M("#c9a24a", "plain", 0.35, metal=0.9)
    part("box", (0.08, 0.08, 1.1), (0, 0, 14.5), gold, tower, name="cross"); part("box", (0.56, 0.08, 0.08), (0, 0, 14.7), gold, tower, name="arm")
    # The monks' wing: refectory below, a row of cell windows above, tiled.
    wing = empty("wing", root, (6.3, -1.3, 0), (0, 0, 90))
    house(wing, 10.4, 4.2, 4.4, "#e3d6b4", "#a5573c", roof_h=2.5, chimneys=(-3.2,), corners=True)
    for s in (-1, 1):
        for i in range(6): kit._window(wing, -4.2 + i * 1.68, s * 2.1, 3.5, 0, s, "#efe8d6", None, w=0.55, h=0.85)
    for s in (-1, 1):
        for o in (-1.05, 1.05): kit._window(wing, s * 5.2, o, 1.6, s, 0, "#efe8d6", "#7c5a3a", w=0.7, h=1.1)
        kit._window(wing, s * 5.2, 0, 3.7, s, 0, "#efe8d6", None, w=0.7, h=1.0)
    for i in range(4): kit._window(wing, -3.6 + i * 2.2, -2.1, 1.6, 0, -1, "#efe8d6", "#7c5a3a", w=0.7, h=1.1)
    # The cloister walk: round arches on short piers under a lean-to roof, along the church and along the wing.
    dark, pier = M("#4a4132", "plain", 0.95), M("#dcd1b4", "wall", 0.9)
    def walk(o, length, bays):
        part("box", (length, 0.1, 2.5), (0, 0.9, 1.25), dark, o, name="shade")
        part("box", (length, 0.34, 0.55), (0, 0, 2.5), pier, o, name="wall")
        part("box", (length, 0.34, 0.5), (0, 0, 0.25), pier, o, name="sill")
        step = length / bays
        for i in range(bays + 1): part("box", (0.3, 0.36, 2.3), (-length / 2 + i * step, 0, 1.15), pier, o, name="pier")
        for i in range(bays):                                     # the haunches that make the openings round
            for s in (-1, 1):
                for out, z, turn in ((0.14, 2.0, 68), (0.24, 2.2, 40)): part("box", (0.4, 0.3, 0.2), (-length / 2 + (i + 0.5) * step + s * (step / 2 - out), 0, z), pier, o, rot=(0, s * turn, 0), name="haunch")
        run_, rise = math.hypot(2.1, 1.1), 1.1
        kit.slope(o, (-length / 2 - 0.1, -0.35, 2.76), (1, 0, 0), (0, 2.1 / run_, rise / run_), lambda v: run_ if v is None else (0, length + 0.2), "tiles", "#a5573c", 9)
    walk(empty("north", root, (-0.55, 0.2, 0)), 9.1, 7)
    # Garth: a cross of paths, the well, herb beds, two trees.
    path = M("#b7a67e", "dirt", 0.95)
    part("box", (0.9, 6.6, 0.05), (-1.3, -3.0, 0.08), path, root, name="path"); part("box", (10.4, 0.9, 0.05), (-2.4, -2.2, 0.08), path, root, name="path")
    part("cyl", (0.78, 0.8), (-1.3, -2.2, 0.4), M("#b9ae94", "wall", 0.95), root, name="well", segments=18); part("cyl", (0.56, 0.84), (-1.3, -2.2, 0.42), M("#23282a", "plain", 0.6), root, name="water", segments=18)
    for x in (-0.7, 0.7): part("box", (0.11, 0.11, 2.0), (-1.3 + x, -2.2, 1.0), M("#5d3f25", "planks", 0.85), root, name="post")
    gable_roof(root, 1.9, 1.3, 2.0, 0.55, slate, "slate", at=(-1.3, -2.2))
    for bx, by in ((-5.9, -0.9), (-5.9, -3.5), (1.7, -0.95)):
        part("box", (3.0, 1.3, 0.16), (bx, by, 0.1), M("#5b432b", "dirt", 0.95), root, name="bed")
        for r in range(3):
            for c in range(9): part("ball", (0.14 + rng.random() * 0.06,), (bx - 1.3 + c * 0.325, by - 0.42 + r * 0.42, 0.25), M(("#5f8a3c", "#7f9d54", "#8a6fa0")[r if bx < 0 else (r + 1) % 3], "leaves", 0.9), root, name="herb")
    # The precinct wall with a tiled cope, and the gatehouse in the middle of the front.
    wall = weathered(None, stone="#c6bb9c")
    def run(x0, y0, x1, y1, high=1.9):
        ln, a = math.hypot(x1 - x0, y1 - y0), math.degrees(math.atan2(y1 - y0, x1 - x0))
        o = empty("run", root, ((x0 + x1) / 2, (y0 + y1) / 2, 0), (0, 0, a))
        part("box", (ln, 0.42, high), (0, 0, high / 2), wall, o, name="precinct")
        gable_roof(o, ln, 0.5, high, 0.26, "#a5573c", "tiles")
    run(-8.3, -6.4, -1.3, -6.4); run(1.3, -6.4, 4.2, -6.4); run(-8.3, 2.4, -8.3, -6.4)
    gate = empty("gate", root, (0, -6.3, 0))
    part("box", (2.8, 1.7, 3.1), (0, 0, 1.55), weathered(None, stone=stone), gate, name="walls"); quoins(gate, 2.8, 1.7, 0.1, 3.0)
    gable_roof(gate, 2.8, 1.7, 3.1, 1.25, "#a5573c", "tiles", wall=weathered(None, stone=stone), turn=False)
    arch(gate, 0, -0.87, 0.02, 1.45, 1.45, 0, -1, M("#553722", "planks", 0.85), trim, 0.16)
    part("box", (0.05, 0.1, 2.1), (0, -1.0, 1.05), M("#2c1d12", "plain", 0.9), gate, name="leaf")
    for x in (-0.36, 0.36): part("box", (0.62, 0.1, 0.07), (x, -1.0, 0.6), M("#2d2a27", "plain", 0.5, metal=0.6), gate, name="hinge"); part("box", (0.62, 0.1, 0.07), (x, -1.0, 1.5), M("#2d2a27", "plain", 0.5, metal=0.6), gate, name="hinge")
    return {"w": 17, "d": 13, "h": 4.4, "top": 9.4}


PITS = {"abbey": build_abbey, "quarry": build_quarry, "goldmine": build_goldmine, "stonesite": build_stonesite, "goldsite": build_goldsite}

TOWN = {"store": build_store, "deposit": build_deposit, "townhall": build_townhall, "foundry": build_foundry, "mine": build_mine, "woodyard": build_woodyard}
YAW = {"store": 28, "deposit": 0, "townhall": 30, "foundry": 28, "mine": 24, "woodyard": 28}
