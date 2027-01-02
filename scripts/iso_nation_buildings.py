"""How each nation builds: the town hall, barracks, houses, church, stable and watchtower of Prussia,
Austria, Russia and the Ottomans, a brick-built Britain, and the workshops of all in their own manner.

  register(render_iso_props)   adds the builders (townhall_pr, cottage_ot, ...) to render-iso-props.py

The plans are those of the French and British buildings, so that the game lays them at the same size.
"""
from __future__ import annotations

import math

import bpy

import iso_building_kit as kit
import iso_blender_common as common
import iso_nations
import iso_town_buildings as town
from iso_blender_common import empty, material, part
from iso_building_kit import _window as window, door

common.CREVICES = False     # that is for the figures; the flags come from the same module

SIDE = {"pr": "prussia", "at": "austria", "ru": "russia", "ot": "ottoman"}


def M(c, pattern="cloth", rough=0.85, scale=1.0, alt=None, metal=0.0):
    return material(c, rough, metal, pattern=pattern, scale=scale, alt=alt)


GOLD = lambda: M("#d2a63c", "plain", 0.28, metal=0.9)
DARK = lambda: M("#17120e", "plain", 0.9)
LEAD = "#7f8b94"
COPPER = "#5f9c84"


# ---- pieces ----
def lathe(root, profile, mat, at=(0, 0, 0), sides=28, name="turned"):
    """A turned shape: (radius, height) from below upwards."""
    v = [(r * math.cos(a), r * math.sin(a), z) for r, z in profile for a in (i / sides * math.tau for i in range(sides))]
    f = [(j * sides + i, j * sides + (i + 1) % sides, (j + 1) * sides + (i + 1) % sides, (j + 1) * sides + i)
         for j in range(len(profile) - 1) for i in range(sides)]
    o = kit.poly(root, v, f, mat, name)
    o.location = at
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def onion(root, x, y, z, r, mat, tall=1.0, finial="cross"):
    profile = [(0.74, 0), (0.9, 0.16), (1.02, 0.42), (1.04, 0.62), (0.94, 0.9), (0.72, 1.18), (0.44, 1.42), (0.22, 1.66), (0.1, 1.92), (0.03, 2.25)]
    lathe(root, [(a * r, b * r * tall) for a, b in profile], mat, (x, y, z), name="onion")
    top = z + 2.2 * r * tall
    if finial == "cross":
        cross(root, x, y, top, 0.5 + r * 0.45)
    elif finial:
        part("ball", (0.1 + r * 0.05,), (x, y, top), GOLD(), root, name="knob")
    return top


def cross(root, x, y, z, h, slant=False):
    g = GOLD()
    part("box", (0.08, 0.08, h), (x, y, z + h / 2), g, root, name="cross")
    part("box", (h * 0.5, 0.08, 0.08), (x, y, z + h * 0.68), g, root, name="arm")
    if slant:
        part("box", (h * 0.32, 0.08, 0.07), (x, y, z + h * 0.34), g, root, rot=(0, 24, 0), name="footrest")


def crescent(root, x, y, z, s=0.3):
    g = GOLD()
    part("cyl", (0.04, s * 1.6), (x, y, z + s * 0.8), g, root, name="staff", segments=8)
    part("ball", (s * 0.28,), (x, y, z + s * 0.7), g, root, name="ball", segments=10)
    for k in range(13):
        a = math.radians(-215 + k * 250 / 12)
        part("ball", (s * (0.17 - abs(k - 6) * 0.018),), (x + math.cos(a) * s * 0.62, y, z + s * 2.2 + math.sin(a) * s * 0.62), g, root, name="moon", segments=8)


def dome(root, x, y, z, r, mat, rise=0.72, finial=True):
    lathe(root, [(r * math.cos(t), r * rise * math.sin(t)) for t in (i / 12 * math.pi / 2 for i in range(12))] + [(0.02, r * rise)], mat, (x, y, z), 32, "dome")
    for i in range(16):
        a = i / 16 * math.tau
        part("box", (0.05, 0.05, 0.04), (x + math.cos(a) * r, y + math.sin(a) * r, z + 0.02), mat, root, name="seam")
    if finial:
        crescent(root, x, y, z + r * rise, 0.16 + r * 0.09)


def arch(root, x, y, z, w, h, nx=0, ny=-1, dark=None, trim=None, deep=0.1):
    """A round-headed opening in a wall that faces (nx, ny)."""
    dark = dark or DARK()
    rot = (90, 0, 0) if ny else (0, 90, 0)
    def slab(sw, sh, dz, o, m, n):
        part("box", (sw, deep, sh) if ny else (deep, sw, sh), (x + nx * o, y + ny * o, z + dz), m, root, name=n)
    if trim:
        slab(w + 0.32, h, h / 2, 0.0, trim, "frame")
        part("cyl", (w / 2 + 0.16, deep), (x, y, z + h), trim, root, rot=rot, name="frame", segments=24)
    slab(w, h, h / 2, 0.03, dark, "opening")
    part("cyl", (w / 2, deep), (x + nx * 0.024, y + ny * 0.024, z + h), dark, root, rot=rot, name="opening", segments=24)


def glazed(root, x, y, z, w, h, nx=0, ny=-1, trim="#efe9d8"):
    """A tall round-headed church window; lit from within at night (its colour is that of the panes)."""
    arch(root, x, y, z, w, h, nx, ny, M("#33465a", "plain", 0.8), M(trim, "plaster", 0.9))


def course(root, w, d, z, mat, t=0.2, out=0.12, at=(0, 0)):
    part("box", (w + out * 2, d + out * 2, t), (at[0], at[1], z), mat, root, name="course")


def half_timber(root, w, d, z0, z1, cols, colour="#3f2d20", brace=True, at=(0, 0)):
    """Fachwerk: sills, posts and braces laid on the plaster of all four walls."""
    oak = M(colour, "planks", 0.85)
    t, h, mid = 0.2, z1 - z0, (z0 + z1) / 2
    for face, (length, off) in enumerate(((w, d / 2), (w, d / 2), (d, w / 2), (d, w / 2))):
        s = -1 if face % 2 == 0 else 1
        n = cols if face < 2 else max(3, round(cols * d / w))
        def beam(u, z, long_, tall, turn=0):
            size = (long_, 0.1, tall) if face < 2 else (0.1, long_, tall)
            loc = (at[0] + u, at[1] + s * (off + 0.02), z) if face < 2 else (at[0] + s * (off + 0.02), at[1] + u, z)
            part("box", size, loc, oak, root, rot=((0, turn, 0) if face < 2 else (-turn, 0, 0)), name="timber")
        for z in (z0 + t / 2, z1 - t / 2, mid - h * 0.16):
            beam(0, z, length + 0.1, t * 0.85)
        us = [-length / 2 + 0.1 + (length - 0.2) * i / (n - 1) for i in range(n)]
        for u in us:
            beam(u, mid, t, h)
        if brace:
            bay = us[1] - us[0]
            a = math.degrees(math.atan2(h, bay))
            for u, k in ((us[0] + bay / 2, 1), (us[-1] - bay / 2, -1)):
                beam(u, mid, math.hypot(h, bay) * 0.93, t * 0.8, k * a if face < 2 else k * a)


def logs(root, w, d, z0, z1, colour="#8d6a45", r=0.19, at=(0, 0)):
    """Walls of round logs, crossed at the corners."""
    tones = [M(c, "bark", 0.9, scale=0.8) for c in (colour, "#7c5b3a", "#997650")]
    cut = M("#c39d6c", "plain", 0.85)
    z, i = z0 + r, 0
    while z < z1:
        m = tones[i % 3]
        for s in (-1, 1):
            part("cyl", (r, w + 0.7), (at[0], at[1] + s * (d / 2 - r * 0.55), z), m, root, rot=(0, 90, 0), name="log", segments=12)
            part("cyl", (r, d + 0.7), (at[0] + s * (w / 2 - r * 0.55), at[1], z + r), m, root, rot=(90, 0, 0), name="log", segments=12)
            for e in (-1, 1):
                part("cyl", (r * 0.86, 0.03), (at[0] + e * (w / 2 + 0.355), at[1] + s * (d / 2 - r * 0.55), z), cut, root, rot=(0, 90, 0), name="cut", segments=12)
                part("cyl", (r * 0.86, 0.03), (at[0] + s * (w / 2 - r * 0.55), at[1] + e * (d / 2 + 0.355), z + r), cut, root, rot=(90, 0, 0), name="cut", segments=12)
        z += r * 1.88
        i += 1


def carved(root, x, y, z, nx, ny, w=0.8, h=1.1, colour="#f1ede0", shut="#4a7a9c"):
    """The Russian window: a white carved surround with a little gable, blue shutters."""
    window(root, x, y, z, nx, ny, colour, shut, w=w, h=h)
    m = M(colour, "plain", 0.8)
    for dz, ww, hh in ((h / 2 + 0.2, w + 0.5, 0.2), (h / 2 + 0.36, w * 0.8, 0.14), (h / 2 + 0.48, w * 0.36, 0.12), (-h / 2 - 0.2, w + 0.4, 0.16)):
        part("box", (ww, 0.16, hh) if ny else (0.16, ww, hh), (x + nx * 0.05, y + ny * 0.05, z + dz), m, root, name="carving")


def box(root, w, d, z0, z1, mat, at=(0, 0), name="walls"):
    part("box", (w, d, z1 - z0), (at[0], at[1], (z0 + z1) / 2), mat, root, name=name)


def plaster(c, bare=0.05):
    return kit.weathered(c, stone="#a3957b", bare=bare)


def stone(c):
    return kit.weathered(None, stone=c)


def staff(root, side, x, y, z, h=3.4, fw=2.0, fh=1.3):
    part("cyl", (0.05, h, 0.035), (x, y, z + h / 2), M("#d8d2c4", "plain", 0.5), root, name="pole", segments=8)
    if side == "ot":
        crescent(root, x, y, z + h, 0.17)
    else:
        part("ball", (0.11,), (x, y, z + h), GOLD(), root, name="finial")
    if side == "br":
        return union(root, x, y, z + h - fh / 2 - 0.12, fw, fh)
    iso_nations.banner(root, SIDE[side], x, y, z + h - 0.12, fw, fh)


def union(root, x, y, z, fw, fh):
    part("box", (fw, 0.05, fh), (x + fw / 2, y, z), M("#22336b", "cloth", 0.9), root, name="flag")
    for a in (32, -32):
        part("box", (fw * 1.12, 0.06, fh * 0.13), (x + fw / 2, y, z), M("#f2efe6", "cloth"), root, rot=(0, a, 0), name="saltire")
    for c, t, k in (("#f2efe6", 0.07, 0.26), ("#c0282d", 0.08, 0.15)):
        part("box", (fw, t, fh * k), (x + fw / 2, y, z), M(c, "cloth"), root, name="cross")
        part("box", (fh * k, t, fh), (x + fw / 2, y, z), M(c, "cloth"), root, name="cross")


def sentry(root, side, x, y):
    bands = iso_nations.COLOURS[SIDE[side]]
    for i in range(9):
        part("box", (0.95, 0.95, 0.27), (x, y, 0.14 + i * 0.26), M(bands[i % len(bands)], "planks", 0.85), root, name="sentrybox")
    part("box", (0.6, 0.06, 1.85), (x, y - 0.48, 1.0), DARK(), root, name="opening")
    if side == "ot":
        dome(root, x, y, 2.45, 0.62, M(LEAD, "plain", 0.5, metal=0.5), 0.9, False)
    else:
        kit.pyramid(root, 1.25, 2.45, 0.55, "shingle", "#4a4038", at=(x, y))


def muskets(root, x, y):
    for k in range(5):
        a = k / 5 * math.tau
        part("cyl", (0.025, 1.5), (x + math.cos(a) * 0.2, y + math.sin(a) * 0.2, 0.72), M("#4a3423", "plain", 0.6), root,
             rot=(math.sin(a) * 15, -math.cos(a) * 15, 0), name="musket", segments=6)


def clock(root, x, y, z, r=0.7, nx=0, ny=-1):
    rot = (90, 0, 0) if ny else (0, 90, 0)
    part("cyl", (r + 0.1, 0.1), (x, y, z), M("#8d6c33", "plain", 0.4, metal=0.7), root, rot=rot, name="rim", segments=28)
    part("cyl", (r, 0.14), (x, y, z), M("#f6f1e2", "plain", 0.5), root, rot=rot, name="clock", segments=28)
    for size, du, dz in ((0.68 * r, 0, 0.3 * r), (0.5 * r, 0.22 * r, 0)):
        part("box", ((0.06 if not du else size) if ny else 0.04, 0.04 if ny else (0.06 if not du else size), size if not du else 0.06),
             (x + nx * 0.1 + (du if ny else 0), y + ny * 0.1 + (du if nx else 0), z + dz), M("#1b1b1b", "plain", 0.5), root, name="hand")


def steps(root, x, y, w=3.4, n=3):
    for i in range(n):
        part("box", (w - i * 0.5, 1.5 - i * 0.4, 0.16), (x, y + i * 0.1, 0.08 + i * 0.16), M("#b9b09c", "plaster", 0.95), root, name="step")


def flowers(root, x, y, z, w=1.0):
    part("box", (w, 0.24, 0.16), (x, y - 0.12, z), M("#6b4a2d", "planks", 0.85), root, name="flowerbox")
    for i in range(6):
        part("ball", (0.11,), (x - w / 2 + 0.1 + i * (w - 0.2) / 5, y - 0.15, z + 0.14), M(("#c43a34", "#4f7a35", "#d95a4a")[i % 3], "plain", 0.8), root, name="flower", segments=8)


def pilasters(root, w, y, z0, z1, xs, mat):
    for x in xs:
        part("box", (0.42, 0.18, z1 - z0), (x, y - 0.04, (z0 + z1) / 2), mat, root, name="pilaster")
        part("box", (0.56, 0.24, 0.2), (x, y - 0.05, z1 - 0.1), mat, root, name="capital")


def facade(root, w, d, xs, rows, frame, shut, ww=0.85, side_ys=(-2.0, 0.0, 2.0)):
    for z, h in rows:
        for y, s in ((-d / 2, -1), (d / 2, 1)):
            for x in xs:
                window(root, x, y, z, 0, s, frame, shut, w=ww, h=h)
        for sx in (-1, 1):
            for y in side_ys:
                window(root, sx * w / 2, y, z, sx, 0, frame, None, w=ww * 0.9, h=h * 0.92)


def pediment(root, w, y0, y1, z, rise, mat):
    kit.poly(root, [(-w / 2, y0, z), (w / 2, y0, z), (0, y0, z + rise), (-w / 2, y1, z), (w / 2, y1, z), (0, y1, z + rise)],
             [(0, 1, 2), (1, 4, 5, 2), (3, 0, 2, 5)], mat, "pediment")


# ---- town halls ----
def townhall_pr(root):
    """A Rathaus: stone below, Fachwerk above, a stepped brick gable over the door, a spire on the ridge."""
    w, d, h = 13.0, 7.6, 5.4
    kit.yard(root, 9.0, 6.6, (0, -1.0), "#a89a7c")
    kit.house(root, w, d, h, "#efe6d0", "#93432f", roof_h=4.6, chimneys=(-4.8, 4.8), corners=False, bare=0.02)
    box(root, w + 0.12, d + 0.12, 0.3, 2.95, stone("#b3a88f"))
    half_timber(root, w, d, 2.95, h, 9)
    for x in (-5.4, -3.7, 3.7, 5.4):
        arch(root, x, -d / 2 - 0.05, 0.6, 1.0, 1.2, trim=M("#d8cdb2", "plaster", 0.9), dark=M("#1d262c", "plain", 0.3))
        window(root, x, -d / 2, 4.15, 0, -1, "#f1ead9", "#7a3328", w=0.75, h=1.15)
    for sx in (-1, 1):
        for y in (-2.0, 0.2, 2.2):
            window(root, sx * (w / 2 + 0.06), y, 1.75, sx, 0, "#f1ead9", None, w=0.75, h=1.15)
            window(root, sx * w / 2, y, 4.15, sx, 0, "#f1ead9", None, w=0.75, h=1.1)
    brick, pale = M("#9c4a36", "wall", 0.92, scale=2.0, alt="#b3614a"), M("#e4d9bf", "plaster", 0.9)
    y = -d / 2 - 0.7
    box(root, 5.2, 1.8, 0.3, 5.9, brick, (0, y + 0.55))
    for i, ww in enumerate((5.2, 4.1, 3.0, 1.9, 0.9)):
        box(root, ww, 0.6, 5.9 + i * 0.95, 6.85 + i * 0.95, brick, (0, y - 0.05))
        for s in (-1, 1) if i < 4 else (0,):
            box(root, 0.62 if i < 4 else 1.05, 0.78, 6.85 + i * 0.95, 7.02 + i * 0.95, pale, (s * (ww / 2 - 0.27), y - 0.05), "cope")
    kit.gable_roof(root, 4.4, 4.9, 5.8, 3.7, "#93432f", "tiles", seed=6, at=(0, -d / 2 + 1.95), turn=True)
    f = y - 0.36
    clock(root, 0, f, 7.7, 0.72)
    for x in (-1.6, 0, 1.6):
        glazed(root, x, f + 0.02, 3.5, 0.85, 1.3)
    course(root, 5.2, 1.8, 3.1, pale, at=(0, y + 0.55)); course(root, 5.2, 1.8, 5.75, pale, at=(0, y + 0.55))
    arch(root, 0, f, 0.35, 1.5, 1.5, trim=pale, dark=M("#4d2c1e", "planks", 0.8))
    steps(root, 0, f - 0.7)
    for x in (-1.7, 1.7):
        part("cyl", (0.06, 0.5), (x, f - 0.3, 2.5), DARK(), root, name="lantern")
        part("box", (0.26, 0.26, 0.36), (x, f - 0.3, 2.2), M("#33465a", "plain", 0.4), root, name="lamp")
    z = h + 4.4
    box(root, 1.5, 1.5, z - 0.6, z + 1.5, pale, (0, 0.2), "turret")
    for nx, ny in ((0, -1), (1, 0), (-1, 0)):
        arch(root, nx * 0.76, 0.2 + ny * 0.76, z + 0.25, 0.7, 0.6, nx, ny)
    kit.pyramid(root, 1.95, z + 1.5, 3.0, "slate", COPPER, at=(0, 0.2))
    staff(root, "pr", 0, 0.2, z + 4.3, 3.2)
    for x in (-4.2, 4.2):
        flowers(root, x, -d / 2 - 0.12, 2.72 + 0.68, 0.9)
    return {"w": w, "d": d, "h": h, "top": h + 4.6}


def townhall_at(root):
    """Schoenbrunn yellow with white pilasters and green shutters, under a tower with an onion of copper."""
    w, d, h = 13.0, 7.6, 5.6
    kit.yard(root, 9.0, 6.6, (0, -1.0), "#a89a7c")
    white = M("#f3ecda", "plaster", 0.9)
    kit.house(root, w, d, h, "#e3b955", "#7d4a38", roof_h=3.2, chimneys=(-4.8, 4.8), hip=2.4, corners=False, bare=0.0)
    course(root, w, d, 0.7, stone("#b9ae95"), 0.6); course(root, w, d, 3.0, white); course(root, w, d, h - 0.15, white, 0.34, 0.2)
    facade(root, w, d, (-5.2, -3.4, 3.4, 5.2), ((1.8, 1.4), (4.25, 1.3)), "#f6f0e0", "#3f6b4c")
    pilasters(root, w, -d / 2, 0.9, h - 0.3, (-6.2, -4.3, -2.4, 2.4, 4.3, 6.2), white)
    ty, tw, th = -d / 2 + 0.75, 3.5, 8.8
    t = empty("tower", root, loc=(0, ty, 0))
    box(t, tw, tw, 0, th, plaster("#e8c263", 0.0), name="tower")
    for z in (3.0, 5.5, 6.9, th): course(t, tw, tw, z, white, 0.22, 0.16)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(t, 0.4, 0.4, 0.3, th, white, (sx * (tw / 2 - 0.1), sy * (tw / 2 - 0.1)), "corner")
    for nx, ny in ((0, -1), (1, 0), (-1, 0)):
        clock(t, nx * tw / 2, ny * tw / 2, 6.2, 0.6, nx, ny)
        arch(t, nx * tw / 2, ny * tw / 2, 7.2, 0.9, 0.7, nx, ny, trim=white)
    copper = M(COPPER, "plain", 0.6, scale=2)
    lathe(t, [(2.55, 0), (2.5, 0.12), (1.9, 0.35), (1.35, 0.55), (1.12, 0.8)], copper, (0, 0, th + 0.1), 8, "skirt")
    top = onion(t, 0, 0, th + 0.8, 1.45, copper, 0.95, "ball")
    staff(t, "at", 0, 0, top - 0.1, 3.0)
    window(t, 0, -tw / 2, 4.3, 0, -1, "#f6f0e0", None, w=1.1, h=1.6)
    # The balcony on two columns over the door.
    f = ty - tw / 2
    part("box", (3.6, 1.3, 0.2), (0, f - 0.6, 3.1), white, root, name="balcony")
    for i in range(9): part("cyl", (0.06, 0.6), (-1.6 + i * 0.4, f - 1.15, 3.5), white, root, name="baluster", segments=8)
    part("box", (3.6, 0.16, 0.12), (0, f - 1.15, 3.84), white, root, name="rail")
    for x in (-1.45, 1.45): part("cyl", (0.2, 2.7, 0.17), (x, f - 1.05, 1.65), white, root, name="column", segments=14)
    door(root, 0, f, 1.5, 2.3, color="#3f5f45"); steps(root, 0, f - 1.0, 4.2)
    # The arms: a gilt shield with the black eagle.
    part("cyl", (0.45, 0.1), (0, f - 0.06, 5.55), GOLD(), root, rot=(90, 0, 0), name="shield", segments=6)
    part("ball", (0.24, 1.0, 0.3, 1.2), (0, f - 0.12, 5.55), M("#19181a", "plain", 0.6), root, name="eagle")
    for x in (-5.2, -3.4, 3.4, 5.2): flowers(root, x, -d / 2 - 0.05, 3.42, 0.9)
    for x in (-2.9, 2.9):
        part("cyl", (0.42, 0.6, 0.5), (x, f - 1.0, 0.3), M("#8a5a3a", "planks", 0.85), root, name="tub", segments=14)
        part("cyl", (0.5, 1.6, 0.05), (x, f - 1.0, 1.35), M("#4f7a35", "leaves", 0.9, alt="#6f9444"), root, name="tree", segments=14)
    return {"w": w, "d": d, "h": h, "top": h + 3.2}


def townhall_ru(root):
    """White and pale yellow, a portico of six columns, green iron roofs and a gilt dome on a drum."""
    w, d, h = 13.0, 7.6, 5.6
    kit.yard(root, 9.0, 6.6, (0, -1.0), "#a29678")
    white = M("#f4f0e4", "plaster", 0.9)
    kit.house(root, w, d, h, "#e9d39a", "#4f7f63", roof_pat="slate", roof_h=2.3, chimneys=(-4.8, 4.8), hip=2.4, corners=False, bare=0.0)
    course(root, w, d, 0.7, stone("#c2baa6"), 0.6); course(root, w, d, 3.1, white); course(root, w, d, h - 0.15, white, 0.36, 0.22)
    facade(root, w, d, (-5.4, -3.9, 3.9, 5.4), ((1.85, 1.35), (4.3, 1.3)), "#f6f2e6", None)
    f = -d / 2
    box(root, 6.2, 1.2, 0.3, h + 0.1, plaster("#ecd9a6", 0.0), (0, f - 0.2))
    for x in (-2.6, -1.56, -0.52, 0.52, 1.56, 2.6):
        part("cyl", (0.25, 4.6, 0.2), (x, f - 1.65, 2.95), white, root, name="column", segments=16)
        part("box", (0.62, 0.62, 0.2), (x, f - 1.65, 0.6), white, root, name="base"); part("box", (0.6, 0.6, 0.18), (x, f - 1.65, 5.2), white, root, name="capital")
    part("box", (6.4, 2.6, 0.5), (0, f - 0.8, 5.5), white, root, name="entablature")
    pediment(root, 6.6, f - 2.1, 0, 5.75, 1.6, white)
    for s in (-1, 1):
        part("box", (3.75, 4.6, 0.1), (s * 1.66, f + 0.05, 6.62), M("#4f7f63", "slate", 0.6), root, rot=(0, s * 25.8, 0), name="pedroof")
    part("cyl", (0.5, 0.08), (0, f - 2.13, 6.3), GOLD(), root, rot=(90, 0, 0), name="arms", segments=20)
    part("ball", (0.24, 1.2, 0.3, 1.2), (0, f - 2.18, 6.3), M("#19181a", "plain", 0.6), root, name="eagle")
    steps(root, 0, f - 1.9, 7.2, 3)
    door(root, 0, f - 0.8, 1.4, 2.4, color="#5c3a26")
    for x in (-1.9, 1.9): window(root, x, f - 0.8, 1.9, 0, -1, "#f6f2e6", None, w=0.8, h=1.4)
    for x in (-1.9, 0, 1.9): window(root, x, f - 0.8, 4.25, 0, -1, "#f6f2e6", None, w=0.8, h=1.2)
    z = h + 1.7
    box(root, 3.4, 3.4, h + 0.4, z + 0.3, white, (0, 0.4), "attic")
    part("cyl", (1.45, 1.9), (0, 0.4, z + 1.1), plaster("#efe0b4", 0.0), root, name="drum", segments=28)
    for i in range(12):
        a = i / 12 * math.tau
        part("cyl", (0.11, 1.8), (math.cos(a) * 1.55, 0.4 + math.sin(a) * 1.55, z + 1.1), white, root, name="column", segments=10)
        if i % 2:
            part("box", (0.36, 0.36, 1.1), (math.cos(a + 0.26) * 1.3, 0.4 + math.sin(a + 0.26) * 1.3, z + 1.15), M("#1d262c", "plain", 0.2), root, rot=(0, 0, math.degrees(a + 0.26)), name="window")
    part("cyl", (1.8, 0.2), (0, 0.4, z + 2.1), white, root, name="ring", segments=28)
    dome(root, 0, 0.4, z + 2.2, 1.6, M("#d2a63c", "plain", 0.25, metal=0.85), 1.0, False)
    part("cyl", (0.3, 0.6), (0, 0.4, z + 3.95), white, root, name="lantern", segments=12)
    staff(root, "ru", 0, 0.4, z + 4.1, 3.2)
    return {"w": w, "d": d, "h": h, "top": h + 2.3}


def bay(root, x, y, z0, z1, w, out, wall, roof, frame, n=3, brackets=True, shut=None):
    """The jettied upper room of a Turkish house, its struts, its row of windows and own low roof."""
    box(root, w, out + 0.3, z0, z1, wall, (x, y - out / 2 + 0.15), "bay")
    wood = M("#5b3b26", "planks", 0.85)
    for z in (z0 + 0.08, z1 - 0.08): part("box", (w + 0.12, out + 0.36, 0.16), (x, y - out / 2 + 0.12, z), wood, root, name="sill")
    for s in (-1, 1): part("box", (0.16, 0.16, z1 - z0), (x + s * (w / 2), y - out, (z0 + z1) / 2), wood, root, name="post")
    if brackets:
        for i in range(max(2, round(w / 1.2))):
            bx = x - w / 2 + 0.2 + i * (w - 0.4) / max(1, round(w / 1.2) - 1)
            part("box", (0.15, math.hypot(out, 0.9), 0.15), (bx, y - out / 2, z0 - 0.45), wood, root, rot=(-math.degrees(math.atan2(0.9, out)), 0, 0), name="strut")
    for i in range(n):
        window(root, x - w / 2 + w * (i + 0.5) / n, y - out - 0.02, (z0 + z1) / 2 + 0.1, 0, -1, frame, shut, w=min(0.72, w / n * 0.62), h=1.25)
    for s in (-1, 1):
        window(root, x + s * (w / 2 + 0.02), y - out / 2, (z0 + z1) / 2 + 0.1, s, 0, frame, None, w=0.5, h=1.2)
    kit.gable_roof(root, out + 2.2, w + 0.9, z1, 0.9, roof, "tiles", seed=int(w * 9), at=(x, y - out / 2 + 0.6), turn=True, hip=0.9)


def townhall_ot(root):
    """A konak: a stone ground floor, the wide jettied floor above it full of windows, low tiled roofs with
    deep eaves, and a leaded dome over the hall."""
    w, d, h = 13.0, 7.6, 5.7
    kit.yard(root, 9.0, 6.6, (0, -1.0), "#b3a27e")
    kit.house(root, w, d, h, "#f1e9d6", "#b4603f", roof_h=2.0, hip=2.6, corners=False, overhang=0.95, bare=0.0, chimneys=(-4.9, 4.9))
    base = stone("#c9b48f")
    box(root, w + 0.1, d + 0.1, 0.3, 2.7, base)
    for z in (1.0, 1.7, 2.4): course(root, w, d, z, M("#a9583f", "wall", 0.9), 0.14, 0.09)
    wood = M("#5b3b26", "planks", 0.85)
    course(root, w, d, 2.85, wood, 0.24, 0.16)
    for x in (-5.6, -4.1, 4.1, 5.6):
        window(root, x, -d / 2 - 0.05, 1.6, 0, -1, "#e9dfc6", None, w=0.65, h=0.95)
    for x in (-5.75, -4.75, -3.75, 3.75, 4.75, 5.75):
        window(root, x, -d / 2, 4.35, 0, -1, "#7a4a2c", None, w=0.66, h=1.45)
    for sx in (-1, 1):
        for y in (-2.9, -1.75, -0.6, 0.6, 1.75, 2.9):
            window(root, sx * w / 2, y, 4.35, sx, 0, "#7a4a2c", None, w=0.6, h=1.4)
        for y in (-2, 0.3, 2.4): window(root, sx * (w / 2 + 0.05), y, 1.6, sx, 0, "#e9dfc6", None, w=0.6, h=0.9)
    red = plaster("#a8473a", 0.0)
    bay(root, 0, -d / 2, 2.9, 5.5, 5.0, 1.7, red, "#b4603f", "#f1e6c8", 5, False)
    for x in (-2.2, -0.95, 0.95, 2.2):
        part("cyl", (0.17, 2.5, 0.14), (x, -d / 2 - 1.5, 1.6), M("#f1ead6", "plaster", 0.8), root, name="column", segments=14)
        part("box", (0.44, 0.44, 0.18), (x, -d / 2 - 1.5, 2.8), M("#f1ead6", "plaster", 0.8), root, name="capital")
    arch(root, 0, -d / 2 - 0.08, 0.35, 1.5, 1.35, trim=M("#efe6d0", "plaster", 0.9), dark=M("#2f5f55", "planks", 0.7))
    steps(root, 0, -d / 2 - 1.9, 5.4, 2)
    part("cyl", (2.25, 1.1), (0, 0.6, h + 1.5), M("#f1e9d6", "plaster", 0.9), root, name="drum", segments=8)
    for i in range(8):
        a = (i + 0.5) / 8 * math.tau
        part("box", (0.12, 0.7, 0.55), (math.cos(a) * 2.09, 0.6 + math.sin(a) * 2.09, h + 1.55), M("#1d262c", "plain", 0.2), root, rot=(0, 0, math.degrees(a)), name="window")
    part("cyl", (2.4, 0.16), (0, 0.6, h + 2.08), M("#e4d8bc", "plaster", 0.9), root, name="ring", segments=8)
    lead = M(LEAD, "plain", 0.45, metal=0.45)
    dome(root, 0, 0.6, h + 2.15, 2.2, lead, 0.72, False)
    staff(root, "ot", 0, 0.6, h + 3.7, 3.3)
    # A fountain on the square and a plane in a tub.
    part("box", (1.3, 0.7, 1.5), (-4.4, -d / 2 - 2.0, 0.75), M("#e9dfc8", "plaster", 0.85), root, name="fountain")
    arch(root, -4.4, -d / 2 - 2.35, 0.55, 0.65, 0.35, dark=M("#2f6b72", "plain", 0.4))
    part("box", (1.5, 0.6, 0.35), (-4.4, -d / 2 - 2.6, 0.18), M("#cfc3a8", "plaster", 0.9), root, name="basin")
    dome(root, -4.4, -d / 2 - 2.0, 1.5, 0.6, lead, 0.7, False)
    return {"w": w, "d": d, "h": h, "top": h + 2.0}


# ---- barracks ----
def barracks_pr(root):
    w, d, h = 15.0, 7.0, 6.4
    white, y = M("#ece4cf", "plaster", 0.9), -3.5
    kit.house(root, w, d, h, "#a8513c", "#6e3a2c", roof_h=3.9, chimneys=(-4.6, 0.6, 4.6), wall_pat="wall", corners=True)
    course(root, w, d, 3.5, white); course(root, w, d, h - 0.15, white, 0.26, 0.18)
    facade(root, w, d, (-6.4, -4.8, -3.2, 3.2, 4.8, 6.4), ((2.0, 1.25), (4.9, 1.25)), "#f0ead9", None, side_ys=(-1.9, 0, 1.9))
    # Dormers in the steep roof.
    for x in (-5.0, -2.5, 2.5, 5.0):
        box(root, 1.1, 1.6, h + 0.7, h + 1.8, white, (x, y + 1.35), "dormer")
        window(root, x, y + 0.54, h + 1.25, 0, -1, "#f0ead9", None, w=0.55, h=0.7)
        kit.gable_roof(root, 2.2, 1.5, h + 1.78, 0.6, "#6e3a2c", "tiles", seed=int(x * 3) + 40, at=(x, y + 1.4), turn=True)
    box(root, 4.2, 0.7, 0.3, h + 0.5, plaster("#e6dcc2", 0.0), (0, y - 0.15))
    pilasters(root, 4.2, y - 0.5, 0.4, h + 0.4, (-1.95, 1.95), white)
    pediment(root, 4.8, y - 0.6, y + 2, h + 0.5, 1.5, white)
    for s in (-1, 1): part("box", (2.9, 3.0, 0.1), (s * 1.22, y + 0.8, h + 1.3), M("#6e3a2c", "tiles", 0.8), root, rot=(0, s * 32, 0), name="pedroof")
    part("ball", (0.42, 1.5, 0.25, 0.9), (0, y - 0.66, h + 1.0), M("#19181a", "plain", 0.5), root, name="eagle")
    arch(root, 0, y - 0.52, 0.35, 1.7, 1.6, trim=white, dark=M("#3f2a1c", "planks", 0.8))
    window(root, 0, y - 0.5, 4.95, 0, -1, "#f0ead9", None, w=1.0, h=1.4)
    sentry(root, "pr", 2.9, y - 1.3); muskets(root, -3.4, y - 1.4)
    staff(root, "pr", 0, y - 2.0, 0, 9.4, 2.3, 1.5)


def barracks_at(root):
    w, d, h = 15.0, 7.0, 6.6
    white, y = M("#f3ecda", "plaster", 0.9), -3.5
    kit.house(root, w, d, h, "#e0b450", "#84503c", roof_h=3.0, chimneys=(-4.6, 4.6), hip=2.6, corners=False, bare=0.0)
    course(root, w, d, 0.7, stone("#b9ae95"), 0.5); course(root, w, d, 3.6, white); course(root, w, d, h - 0.15, white, 0.34, 0.2)
    # An open arcade along the ground floor.
    for x in (-6.5, -4.9, -3.3, 3.3, 4.9, 6.5):
        arch(root, x, y - 0.02, 0.6, 1.05, 1.55, trim=white)
        window(root, x, y, 5.0, 0, -1, "#f6f0e0", "#3f6b4c", w=0.7, h=1.2)
        window(root, x, d / 2, 5.0, 0, 1, "#f6f0e0", "#3f6b4c", w=0.7, h=1.2)
    for sx in (-1, 1):
        for yy in (-2, 0, 2):
            for z in (2.0, 5.0): window(root, sx * w / 2, yy, z, sx, 0, "#f6f0e0", None, w=0.75, h=1.15)
    box(root, 4.0, 0.6, 0.3, h + 1.0, plaster("#e8c263", 0.0), (0, y - 0.1))
    pilasters(root, 4.0, y - 0.4, 0.4, h + 0.9, (-1.85, 1.85), white)
    # The curved gable of the baroque, its sweep and its round head, with a rim along it.
    sweep = [(2.0, 0.0), (1.9, 0.25), (1.45, 0.45), (1.2, 0.85), (1.05, 1.3), (0.8, 1.62), (0.45, 1.85), (0.0, 1.95)]
    line = sweep + [(-x, z) for x, z in reversed(sweep[:-1])]
    for grow, y0, y1, m in ((0.0, y - 0.38, y + 0.2, plaster("#e8c263", 0.0)), (0.14, y - 0.3, y + 0.12, white)):
        ring = [(x * (1 + grow * 0.6), z + grow * (z > 0.2)) for x, z in line]
        n = len(ring)
        kit.poly(root, [(x, yy, h + 1.0 + z) for yy in (y0, y1) for x, z in ring],
                 [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1)), *((i + 1, i, i + n, i + n + 1) for i in range(n - 1))], m, "gable")
    part("cyl", (0.34, 0.1), (0, y - 0.4, h + 1.9), DARK(), root, rot=(90, 0, 0), name="oval", segments=20)
    part("cyl", (0.6, 0.12), (0, y - 0.44, h + 0.25), GOLD(), root, rot=(90, 0, 0), name="shield", segments=6)
    for s in (-1, 1): part("ball", (0.24, 0.8, 0.3, 1.3), (s * 0.14, y - 0.52, h + 0.25), M("#19181a", "plain", 0.6), root, name="eagle")
    arch(root, 0, y - 0.42, 0.35, 1.8, 1.6, trim=white, dark=M("#3f5f45", "planks", 0.8))
    window(root, 0, y - 0.4, 4.9, 0, -1, "#f6f0e0", None, w=1.1, h=1.5)
    sentry(root, "at", 2.8, y - 1.3); muskets(root, -3.2, y - 1.4)
    staff(root, "at", 0, y - 2.0, 0, 9.6, 2.3, 1.5)


def barracks_ru(root):
    w, d, h = 15.0, 7.0, 6.4
    white, y = M("#f4f0e4", "plaster", 0.9), -3.5
    kit.house(root, w, d, h, "#efe9da", "#4f7f63", roof_pat="slate", roof_h=2.5, chimneys=(-5.2, -1.8, 1.8, 5.2), hip=2.6, corners=False, bare=0.0)
    course(root, w, d, 0.7, stone("#c2baa6"), 0.5); course(root, w, d, 3.5, plaster("#d9b45c", 0)); course(root, w, d, h - 0.15, white, 0.34, 0.2)
    facade(root, w, d, (-6.5, -5.1, -3.7, 3.7, 5.1, 6.5), ((2.0, 1.25), (4.95, 1.2)), "#f6f2e6", None, side_ys=(-2, 0, 2))
    box(root, 5.6, 0.7, 0.3, h + 0.3, plaster("#dcb864", 0.0), (0, y - 0.15))
    for x in (-2.4, -1.2, 1.2, 2.4):
        part("cyl", (0.23, h - 0.7, 0.2), (x, y - 0.75, h / 2 + 0.05), white, root, name="column", segments=16)
    part("box", (6.0, 1.3, 0.4), (0, y - 0.45, h + 0.1), white, root, name="entablature")
    pediment(root, 6.0, y - 1.1, y + 2.4, h + 0.3, 1.5, white)
    for s in (-1, 1): part("box", (3.4, 3.8, 0.1), (s * 1.5, y + 0.7, h + 1.12), M("#4f7f63", "slate", 0.6), root, rot=(0, s * 26.5, 0), name="pedroof")
    part("ball", (0.36, 1.4, 0.25, 0.9), (0, y - 1.14, h + 0.85), GOLD(), root, name="eagle")
    arch(root, 0, y - 0.52, 0.35, 1.6, 1.5, trim=white, dark=M("#4a3020", "planks", 0.8))
    window(root, 0, y - 0.5, 4.8, 0, -1, "#f6f2e6", None, w=1.0, h=1.35)
    sentry(root, "ru", 3.6, y - 1.4); muskets(root, -3.8, y - 1.4)
    staff(root, "ru", 0, y - 2.4, 0, 9.6, 2.3, 1.5)


def barracks_ot(root):
    """After the Selimiye barracks: long banded walls and towers at the corners under pointed leaded caps."""
    w, d, h = 15.0, 7.0, 5.9
    y, lead = -3.5, M(LEAD, "plain", 0.45, metal=0.45)
    kit.house(root, w, d, h, "#eadfc6", "#b4603f", roof_h=1.8, hip=2.6, corners=False, overhang=0.6, bare=0.0)
    for z in (0.9, 1.9, 2.9): course(root, w, d, z, M("#b06a4c", "plaster", 0.9), 0.3, 0.06)
    course(root, w, d, 3.4, M("#f1e9d6", "plaster", 0.9), 0.2)
    for x in (-5.4, -4.0, -2.6, 2.6, 4.0, 5.4):
        window(root, x, y - 0.05, 2.1, 0, -1, "#f1e9d6", None, w=0.7, h=1.1)
        for f, s in ((y, -1), (d / 2, 1)): window(root, x, f, 4.6, 0, s, "#f1e9d6", None, w=0.7, h=1.2)
    for sx in (-1, 1):
        for yy in (-1.6, 0, 1.6):
            for z in (2.1, 4.6): window(root, sx * w / 2 + sx * 0.05, yy, z, sx, 0, "#f1e9d6", None, w=0.7, h=1.1)
    for x in (-w / 2, w / 2):
        for yy in (-d / 2, d / 2):
            box(root, 2.0, 2.0, 0.2, 7.6, plaster("#efe5ce", 0.0), (x, yy), "cornertower")
            for z in (3.4, 5.7, 7.6): course(root, 2.0, 2.0, z, M("#b06a4c", "plaster", 0.9), 0.2, 0.12, (x, yy))
            for nx, ny in ((0, -1), (1, 0), (-1, 0)):
                arch(root, x + nx, yy + ny, 6.2, 0.6, 0.55, nx, ny)
                arch(root, x + nx, yy + ny, 4.1, 0.5, 0.6, nx, ny, dark=M("#1d262c", "plain", 0.2))
            lathe(root, [(1.35, 0), (1.0, 0.5), (0.72, 1.0), (0.36, 1.9), (0.04, 3.0)], lead, (x, yy, 7.7), 8, "cap")
            crescent(root, x, yy, 10.6, 0.16)
    # The gate: a tall frame with a pointed niche and the tughra in gold.
    box(root, 4.0, 1.1, 0.2, 7.2, M("#f4eddb", "plaster", 0.85), (0, y - 0.3), "gate")
    course(root, 4.0, 1.1, 7.2, M("#d9ceb4", "plaster", 0.9), 0.26, 0.14, (0, y - 0.3))
    arch(root, 0, y - 0.86, 0.3, 2.0, 2.3, trim=M("#b06a4c", "plaster", 0.9), dark=M("#2f5f55", "planks", 0.8))
    part("cyl", (0.55, 0.08), (0, y - 0.88, 5.7), M("#2f6b45", "plain", 0.6), root, rot=(90, 0, 0), name="shield", segments=24)
    for k in range(9):
        a = math.radians(-215 + k * 250 / 8); part("ball", (0.07,), (math.cos(a) * 0.3, y - 0.95, 5.7 + math.sin(a) * 0.3), GOLD(), root, name="moon", segments=8)
    sentry(root, "ot", 3.0, y - 1.5); muskets(root, -3.3, y - 1.5)
    staff(root, "ot", 0, y - 2.2, 0, 9.6, 2.3, 1.5)


# ---- houses ----
def stork(root, x, y, z):
    part("cyl", (0.5, 0.2, 0.62), (x, y, z), M("#6b5230", "straw", 0.95), root, name="nest", segments=14)
    for dx in (0, 0.28):
        white, red = M("#f2efe6", "plain", 0.8), M("#c4502c", "plain", 0.6)
        part("ball", (0.15, 1.5, 0.8, 0.8), (x + dx, y + dx, z + 0.6), white, root, name="stork", segments=10)
        part("ball", (0.1, 1.2, 0.7, 0.6), (x + dx - 0.18, y + dx, z + 0.58), M("#1a1a1c", "plain", 0.8), root, name="wing", segments=8)
        part("cyl", (0.03, 0.34), (x + dx + 0.18, y + dx, z + 0.82), white, root, rot=(0, 14, 0), name="neck", segments=8)
        part("cyl", (0.025, 0.3, 0.004), (x + dx + 0.36, y + dx, z + 0.96), red, root, rot=(0, 100, 0), name="bill", segments=6)
        part("cyl", (0.02, 0.5), (x + dx, y + dx, z + 0.3), red, root, name="leg", segments=6)


def cottage_pr(root):
    w, d, h = 6.5, 5.0, 3.3
    kit.house(root, w, d, h, "#efe8d5", "#9a4631", roof_h=3.5, chimneys=(-1.6,), corners=False, overhang=0.5, bare=0.02)
    half_timber(root, w, d, 0.55, h, 6)
    for x in (-2.0, 2.1):
        for y, s in ((-d / 2, -1), (d / 2, 1)): window(root, x, y - 0.0, 1.95, 0, s, "#f0ead8", "#3f6b4c")
    for sx in (-1, 1): window(root, sx * w / 2, 0, 1.95, sx, 0, "#f0ead8", None, w=0.7, h=1.05); window(root, sx * w / 2, 0, 4.4, sx, 0, "#f0ead8", None, w=0.6, h=0.8)
    door(root, 0.1, -d / 2 - 0.05, 1.0, 1.9, color="#5a3422")
    stork(root, -1.6, 0.42, h + 4.75)
    kit.clutter(root, -0.95, -d / 2 - 0.5, "barrel")
    for x in (-2.0, 2.1): flowers(root, x, -d / 2 - 0.05, 1.16, 0.85)


def farmhouse_pr(root):
    w, d, h = 9.0, 6.0, 4.8
    kit.house(root, w, d, h, "#efe8d5", "#9a4631", roof_h=4.0, chimneys=(2.6,), corners=False, overhang=0.5, bare=0.02)
    half_timber(root, w, d, 0.55, 2.75, 8, brace=False); half_timber(root, w, d, 2.75, h, 8)
    for y, s in ((-d / 2, -1), (d / 2, 1)):
        for x in (0.1, 1.9, 3.5): window(root, x, y, 1.75, 0, s, "#f0ead8", "#3f6b4c", w=0.7, h=1.1)
        for x in (-3.4, -1.6, 0.1, 1.9, 3.5): window(root, x, y, 3.85, 0, s, "#f0ead8", None, w=0.7, h=1.0)
    for sx in (-1, 1):
        for y in (-1.4, 1.4):
            for z in (1.75, 3.85): window(root, sx * w / 2, y, z, sx, 0, "#f0ead8", None, w=0.7, h=1.0)
        window(root, sx * w / 2, 0, 6.0, sx, 0, "#f0ead8", None, w=0.6, h=0.8)
    # The great barn door, crossed boards under a carved beam.
    part("box", (1.9, 0.12, 2.2), (-2.6, -d / 2 - 0.06, 1.5), M("#4d6b45", "planks", 0.85), root, name="gate")
    for a in (49, -49): part("box", (2.7, 0.06, 0.14), (-2.6, -d / 2 - 0.13, 1.5), M("#efe8d5", "planks", 0.85), root, rot=(0, a, 0), name="brace")
    stork(root, 2.6, 0.42, h + 5.25)
    kit.clutter(root, 3.9, -d / 2 - 0.6, "barrel"); kit.clutter(root, 0.9, -d / 2 - 0.5, "logs")


def _alpine(root, w, d, h, floors, chimney):
    """White walls below, brown boards above, a flower balcony, a flat roof of shingles weighed with stones."""
    kit.house(root, w, d, h, "#f1ebdc", "#8a7a66", roof_pat="shingle", roof_h=d * 0.36, chimneys=(chimney,), corners=False, overhang=1.0, bare=0.0)
    z1 = 2.55
    wood, dark = M("#7b5233", "planks", 0.85), M("#553722", "planks", 0.85)
    box(root, w + 0.1, d + 0.1, z1, h, wood, name="boards")
    kit.poly(root, [(-w / 2 - 0.06, -d / 2, h - 0.02), (-w / 2 - 0.06, d / 2, h - 0.02), (-w / 2 - 0.06, 0, h + d * 0.36 * 0.72), (w / 2 + 0.06, -d / 2, h - 0.02), (w / 2 + 0.06, d / 2, h - 0.02), (w / 2 + 0.06, 0, h + d * 0.36 * 0.72)],
             [(0, 2, 1), (3, 4, 5)], wood, "gable")
    y = -d / 2 - 0.45
    part("box", (w + 1.3, 1.0, 0.14), (0, y, z1 + 0.05), dark, root, name="balcony")
    part("box", (w + 1.3, 0.1, 0.12), (0, y - 0.45, z1 + 1.0), dark, root, name="rail")
    n = int(w / 0.34)
    for i in range(n + 1):
        part("box", (0.2, 0.05, 0.85), (-w / 2 - 0.5 + i * (w + 1.0) / n, y - 0.45, z1 + 0.55), wood, root, name="paling")
    for x in [-w / 2 + 0.9 + i * (w - 1.8) / max(1, round(w / 2.2)) for i in range(round(w / 2.2) + 1)]: flowers(root, x, y - 0.47, z1 + 1.02, 1.1)
    for x in (-w / 2 - 0.4, w / 2 + 0.4): part("box", (0.16, 0.16, h - z1), (x, y - 0.4, (h + z1) / 2), dark, root, name="post")
    slope, run = d * 0.36 / (d / 2 + 1.0), d / 2 + 1.0
    for i in range(int(w * 1.6)):
        a = (i * 0.618) % 1; b = (i * 0.383) % 1; s = -1 if i % 2 else 1
        yy = s * run * (0.15 + 0.75 * b)
        part("ball", (0.17, 1.2, 1.0, 0.7), (-w / 2 + a * w, yy, h + 0.14 + (run - abs(yy)) * slope), M("#8f8c84", "plain", 0.95), root, name="stone", segments=8)
    return z1


def cottage_at(root):
    w, d, h = 6.5, 5.0, 4.2
    _alpine(root, w, d, h, 2, -1.7)
    for y, s in ((-d / 2, -1), (d / 2, 1)):
        for x in (-2.0, 2.1): window(root, x, y, 1.7, 0, s, "#f6f0e0", "#3f6b4c", w=0.75, h=1.0); window(root, x, y - 0.05 * -s, 3.5, 0, s, "#f0e6cc", "#a23a2c", w=0.65, h=0.9)
    for sx in (-1, 1): window(root, sx * w / 2, 0, 1.7, sx, 0, "#f6f0e0", None, w=0.7, h=1.0); window(root, sx * (w / 2 + 0.05), 0, 3.6, sx, 0, "#f0e6cc", None, w=0.65, h=0.9)
    door(root, 0.1, -d / 2 - 0.02, 1.0, 1.7, color="#5a3c24")
    kit.clutter(root, -0.95, -d / 2 - 0.6, "logs")


def farmhouse_at(root):
    w, d, h = 9.0, 6.0, 5.0
    _alpine(root, w, d, h, 2, 2.6)
    for y, s in ((-d / 2, -1), (d / 2, 1)):
        for x in (-0.6, 1.3, 3.2): window(root, x, y, 1.7, 0, s, "#f6f0e0", "#3f6b4c", w=0.75, h=1.05)
        for x in (-3.3, -1.1, 1.1, 3.3): window(root, x, y + s * 0.05, 3.95, 0, s, "#f0e6cc", "#a23a2c", w=0.7, h=1.0)
    for sx in (-1, 1):
        for y in (-1.5, 1.5):
            window(root, sx * w / 2, y, 1.7, sx, 0, "#f6f0e0", None, w=0.7, h=1.0); window(root, sx * (w / 2 + 0.05), y, 3.95, sx, 0, "#f0e6cc", None, w=0.7, h=1.0)
    door(root, -2.7, -d / 2 - 0.02, 1.2, 1.8, color="#5a3c24")
    # Painted saint over the door, a bell under its own little roof on the ridge.
    part("cyl", (0.32, 0.05), (-1.5, -d / 2 - 0.02, 1.9), M("#7fa0b8", "plain", 0.8), root, rot=(90, 0, 0), name="fresco", segments=18)
    z = h + d * 0.36
    for x in (-0.32, 0.32): part("box", (0.1, 0.1, 1.0), (x, 0, z + 0.5), M("#553722", "planks", 0.85), root, name="belfry")
    part("ball", (0.2, 1, 1, 1.1), (0, 0, z + 0.55), GOLD(), root, name="bell"); kit.pyramid(root, 1.1, z + 1.0, 0.7, "shingle", "#8a7a66")
    kit.clutter(root, 3.9, -d / 2 - 0.7, "barrel"); kit.clutter(root, 1.0, -d / 2 - 0.6, "logs")


def _ridge_horse(root, w, d, z, x):
    m = M("#efe9da", "plain", 0.85)
    for s in (-1, 1):
        part("cyl", (0.09, 0.9, 0.05), (x, s * 0.26, z - 0.05), m, root, rot=(s * -40, 0, 0), name="finial", segments=8)


def cottage_ru(root):
    w, d, h = 6.5, 5.0, 3.3
    kit.house(root, w, d, h, "#8d6a45", "#857a6a", roof_pat="shingle", roof_h=3.6, wall_pat="planks", chimneys=(-1.6,), corners=False, overhang=0.6)
    logs(root, w, d, 0.55, h)
    for y, s in ((-d / 2 - 0.12, -1), (d / 2 + 0.12, 1)):
        for x in (-2.0, 2.1): carved(root, x, y, 1.95, 0, s, 0.7, 0.95)
    for sx in (-1, 1): carved(root, sx * (w / 2 + 0.12), 0, 1.95, sx, 0, 0.65, 0.9); carved(root, sx * (w / 2 + 0.03), 0, 4.5, sx, 0, 0.5, 0.65, shut=None)
    door(root, 0.1, -d / 2 - 0.1, 1.0, 1.8, color="#3f6a86")
    lace = M("#efe9da", "plain", 0.85)
    run, a = math.hypot(d / 2 + 0.6, 3.6), math.degrees(math.atan2(3.6, d / 2 + 0.6))
    for sx in (-1, 1):
        for s in (-1, 1): part("box", (0.08, run, 0.26), (sx * (w / 2 + 0.52), s * (d / 2 + 0.6) / 2, h + 1.7), lace, root, rot=(-s * a, 0, 0), name="lace")
        _ridge_horse(root, w, d, h + 3.8, sx * (w / 2 + 0.52))
    kit.clutter(root, -0.95, -d / 2 - 0.7, "logs")


def farmhouse_ru(root):
    w, d, h = 9.0, 6.0, 5.0
    kit.house(root, w, d, h, "#8d6a45", "#857a6a", roof_pat="shingle", roof_h=4.0, wall_pat="planks", chimneys=(2.6,), corners=False, overhang=0.6)
    logs(root, w, d, 0.55, h)
    for y, s in ((-d / 2 - 0.12, -1), (d / 2 + 0.12, 1)):
        for x in (0.2, 1.95, 3.6): carved(root, x, y, 1.85, 0, s, 0.66, 0.9)
        for x in (-3.4, -1.6, 0.2, 1.95, 3.6): carved(root, x, y, 3.95, 0, s, 0.66, 0.9, shut=None)
    for sx in (-1, 1):
        for y in (-1.5, 1.5):
            for z in (1.85, 3.95): carved(root, sx * (w / 2 + 0.12), y, z, sx, 0, 0.62, 0.85, shut=None)
    # A covered stair up to the porch, on turned posts.
    y = -d / 2
    white = M("#efe9da", "plain", 0.85)
    part("box", (2.6, 1.7, 0.2), (-2.6, y - 0.9, 0.85), M("#7c5b3a", "planks", 0.9), root, name="porch")
    for x in (-3.7, -1.5): lathe(root, [(0.1, 0), (0.16, 0.5), (0.09, 0.8), (0.16, 1.2), (0.09, 1.6), (0.14, 2.0)], white, (x, y - 1.6, 0.9), 12, "post")
    kit.gable_roof(root, 2.4, 3.2, 2.9, 1.2, "#857a6a", "shingle", seed=61, at=(-2.6, y - 0.8), turn=True)
    for i in range(3): part("box", (1.3, 0.4, 0.24), (-2.6, y - 2.5 + i * 0.28, 0.14 + i * 0.26), M("#997650", "planks", 0.9), root, name="step")
    door(root, -2.6, y - 0.12, 1.0, 1.7, color="#3f6a86")
    run, a = math.hypot(d / 2 + 0.6, 4.0), math.degrees(math.atan2(4.0, d / 2 + 0.6))
    for sx in (-1, 1):
        for s in (-1, 1): part("box", (0.08, run, 0.28), (sx * (w / 2 + 0.52), s * (d / 2 + 0.6) / 2, h + 1.9), white, root, rot=(-s * a, 0, 0), name="lace")
        _ridge_horse(root, w, d, h + 4.2, sx * (w / 2 + 0.52))
    kit.clutter(root, 3.4, y - 0.8, "logs")


def cottage_ot(root):
    w, d, h = 6.5, 5.0, 4.7
    kit.house(root, w, d, h, "#f2ead8", "#b4603f", roof_h=1.7, hip=1.7, chimneys=(-1.7,), corners=False, overhang=0.85, bare=0.02)
    wood = M("#5b3b26", "planks", 0.85)
    box(root, w + 0.08, d + 0.08, 0.3, 2.3, stone("#c2b08e"))
    course(root, w, d, 2.45, wood, 0.18, 0.12)
    for sx in (-1, 1):
        for y in (-1.5, 0, 1.5): window(root, sx * w / 2, y, 3.55, sx, 0, "#7a4a2c", None, w=0.6, h=1.15)
    for x in (-2.5, 2.5): window(root, x, d / 2, 3.55, 0, 1, "#7a4a2c", None, w=0.6, h=1.15); window(root, x, -d / 2 - 0.04, 1.4, 0, -1, "#7a4a2c", None, w=0.5, h=0.7)
    window(root, -2.6, -d / 2, 3.55, 0, -1, "#7a4a2c", None, w=0.6, h=1.15)
    bay(root, 0.9, -d / 2, 2.5, 4.55, 3.4, 1.1, plaster("#c98a4a", 0.0), "#b4603f", "#f1e6c8", 3)
    door(root, -1.2, -d / 2 - 0.05, 1.0, 1.7, color="#2f5f6b")
    kit.clutter(root, 2.7, -d / 2 - 0.6, "barrel")
    part("ball", (0.55, 1, 1, 0.8), (-2.9, -d / 2 - 0.7, 0.4), M("#4f7a35", "leaves", 0.9, alt="#8a9c4a"), root, name="shrub")


def farmhouse_ot(root):
    w, d, h = 9.0, 6.0, 5.5
    kit.house(root, w, d, h, "#b5533f", "#b4603f", roof_h=1.9, hip=2.0, chimneys=(2.8,), corners=False, overhang=0.95, bare=0.0)
    wood = M("#5b3b26", "planks", 0.85)
    box(root, w + 0.1, d + 0.1, 0.3, 2.6, stone("#c2b08e"))
    course(root, w, d, 2.75, wood, 0.2, 0.14); course(root, w, d, h - 0.1, wood, 0.16, 0.06)
    for sx in (-1, 1):
        for y in (-2.0, -0.7, 0.7, 2.0): window(root, sx * w / 2, y, 4.15, sx, 0, "#f1e6c8", None, w=0.62, h=1.3)
        window(root, sx * (w / 2 + 0.05), 0, 1.6, sx, 0, "#e9dfc6", None, w=0.6, h=0.8)
    for x in (-3.6, -2.2, -0.7, 0.7, 2.2, 3.6): window(root, x, d / 2, 4.15, 0, 1, "#f1e6c8", None, w=0.62, h=1.3)
    window(root, 0, -d / 2, 4.15, 0, -1, "#f1e6c8", None, w=0.7, h=1.3)
    for x in (-2.7, 2.7): bay(root, x, -d / 2, 2.8, 5.3, 2.9, 1.2, plaster("#c26047", 0.0), "#b4603f", "#f1e6c8", 3)
    arch(root, 0, -d / 2 - 0.08, 0.35, 1.3, 1.2, trim=M("#efe6d0", "plaster", 0.9), dark=M("#2f5f6b", "planks", 0.75))
    for x in (-3.4, 3.4): window(root, x, -d / 2 - 0.05, 1.5, 0, -1, "#e9dfc6", None, w=0.55, h=0.8)
    # The vine over the yard gate.
    for x in (-1.3, 1.3): part("cyl", (0.07, 2.4), (x, -d / 2 - 1.9, 1.2), wood, root, name="vinepost", segments=8)
    for i in range(16): part("ball", (0.24,), (-1.5 + i * 0.2, -d / 2 - 1.9 + ((i * 7) % 5 - 2) * 0.09, 2.45 + ((i * 3) % 4) * 0.05), M("#4f7a35", "leaves", 0.9, alt="#8a9c4a"), root, name="vine", segments=8)


def cottage_br(root):
    """Red brick under old tiles, a bow window and roses round the door."""
    w, d, h = 6.5, 5.0, 3.5
    kit.house(root, w, d, h, "#a5604a", "#7d5647", roof_h=3.0, wall_pat="wall", chimneys=(-2.4, 2.4), corners=True, overhang=0.4)
    for y, s in ((-d / 2, -1), (d / 2, 1)):
        for x in (-2.0,) if s < 0 else (-2.0, 2.1): window(root, x, y, 1.95, 0, s, "#f4f0e4", None, w=0.9, h=1.25)
    white = M("#f1ecdf", "plain", 0.8)
    box(root, 1.7, 0.9, 0.3, 1.1, M("#a5604a", "wall", 0.92, scale=2), (2.05, -d / 2 - 0.3), "bow")
    window(root, 2.05, -d / 2 - 0.72, 1.85, 0, -1, "#f4f0e4", None, w=1.3, h=1.25)
    box(root, 1.6, 0.8, 1.1, 2.6, white, (2.05, -d / 2 - 0.28), "bow"); box(root, 1.9, 1.1, 2.6, 2.74, M("#59626d", "slate", 0.6), (2.05, -d / 2 - 0.3), "bowroof")
    for sx in (-1, 1): window(root, sx * w / 2, 0.9, 1.95, sx, 0, "#f4f0e4", None, w=0.7, h=1.05); window(root, sx * w / 2, -0.2, 4.4, sx, 0, "#f4f0e4", None, w=0.6, h=0.75)
    door(root, 0.1, -d / 2 - 0.02, 1.0, 1.95, color="#2f4f3a")
    kit.ivy(root, -0.75, -d / 2, 0.4, 0.8, 2.6, 13)
    for i in range(14): part("ball", (0.08,), (-0.65 + (i % 7) * 0.24, -d / 2 - 0.12, 2.5 + (i % 3) * 0.12 - abs(i % 7 - 3) * 0.1), M("#c4424a" if i % 2 else "#4f7a35", "plain", 0.8), root, name="rose", segments=8)
    pal = M("#f1ecdf", "planks", 0.85)
    for i in range(22):
        if abs(-3.2 + i * 0.3) > 0.55: part("box", (0.12, 0.05, 0.75), (-3.2 + i * 0.3, -d / 2 - 1.5, 0.38), pal, root, name="picket")
    for x, ln in ((-2.0, 2.7), (2.0, 2.7)): part("box", (ln, 0.05, 0.08), (x, -d / 2 - 1.46, 0.5), pal, root, name="rail")


def farmhouse_br(root):
    """A Georgian house: brick, white sashes in even rows, a fanlight and a slate roof."""
    w, d, h = 9.0, 6.0, 5.3
    kit.house(root, w, d, h, "#9c5341", "#5a636e", roof_pat="slate", roof_h=2.4, wall_pat="wall", hip=1.9, chimneys=(-3.4, 3.4), corners=True, overhang=0.35)
    white = M("#f1ecdf", "plain", 0.8)
    course(root, w, d, 3.05, white, 0.16, 0.08); course(root, w, d, h - 0.1, white, 0.26, 0.14)
    for y, s in ((-d / 2, -1), (d / 2, 1)):
        for x in (-3.4, -1.75, 1.75, 3.4): window(root, x, y, 1.85, 0, s, "#f4f0e4", None, w=0.8, h=1.35)
        for x in (-3.4, -1.75, 0, 1.75, 3.4): window(root, x, y, 4.15, 0, s, "#f4f0e4", None, w=0.8, h=1.2)
    for sx in (-1, 1):
        for y in (-1.5, 1.5):
            for z in (1.85, 4.15): window(root, sx * w / 2, y, z, sx, 0, "#f4f0e4", None, w=0.75, h=1.2)
    y = -d / 2
    door(root, 0, y - 0.02, 1.1, 2.0, color="#22336b")
    for x in (-0.95, 0.95): part("cyl", (0.12, 2.3, 0.1), (x, y - 0.75, 1.4), white, root, name="column", segments=12)
    part("box", (2.3, 1.0, 0.2), (0, y - 0.45, 2.62), white, root, name="porch"); steps(root, 0, y - 0.9, 2.4, 2)
    kit.ivy(root, w / 2 - 0.7, y, 0.4, 1.1, 3.8, 21)
    for x in (-1.7, 1.7):
        part("ball", (0.45,), (x, y - 0.8, 0.45), M("#4f7a35", "leaves", 0.9, alt="#6f9444"), root, name="box")


# ---- churches ----
def _yardwall(root, stones=True):
    wall = M("#a59b84", "wall", 0.95)
    for x, ln in ((-4.9, 1.7), (1.4, 8.4)): part("box", (ln, 0.3, 0.7), (x, -3.6, 0.35), wall, root, name="yardwall")
    if stones:
        for i, x in enumerate((0.3, 1.4, 2.5, 3.6, 4.6)): part("box", (0.42, 0.12, 0.7), (x, -2.7 - (i % 2) * 0.15, 0.35), M("#b7b1a2", "wall", 0.95), root, rot=(4 - i * 2, i - 2, 0), name="stone")


def church_pr(root):
    """North German brick Gothic: a high red nave with stepped buttresses, a tower with a needle of copper."""
    kit.yard(root, 6.6, 4.4, (0, 0), "#7b7454")
    brick, pale = M("#9c4a36", "wall", 0.92, scale=2.0, alt="#b3614a"), M("#e4d9bf", "plaster", 0.9)
    nave = empty("nave", root, (1.5, 0.6, 0))
    kit.house(nave, 7.2, 4.2, 4.4, "#9c4a36", "#8a3f2c", roof_h=3.6, wall_pat="wall", overhang=0.2, corners=False)
    for s in (-1, 1):
        for x in (-2.3, -0.4, 1.5): glazed(nave, x, s * 2.12, 1.4, 0.55, 1.9, 0, s, "#e4d9bf")
        for x in (-3.3, -1.35, 0.55, 2.5, 3.4):
            for i, h in enumerate((3.5, 2.5, 1.5)): box(nave, 0.34, 0.3 + i * 0.22, 0, h, brick, (x, s * (2.25 + i * 0.1)), "buttress")
    glazed(nave, 3.62, 0, 1.6, 0.9, 2.1, 1, 0, "#e4d9bf")
    t = empty("tower", root, (-3.5, 0.6, 0))
    box(t, 3.0, 3.0, 0, 8.0, brick)
    for z in (0.35, 4.6, 8.0): course(t, 3.0, 3.0, z, pale, 0.2, 0.1)
    for nx, ny in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        for u in (-0.6, 0.6): arch(t, nx * 1.5 + (u if ny else 0), ny * 1.5 + (u if nx else 0), 5.3, 0.6, 1.4, nx, ny, trim=pale)
        for u in (-0.8, 0, 0.8): arch(t, nx * 1.5 + (u if ny else 0), ny * 1.5 + (u if nx else 0), 3.0, 0.34, 0.9, nx, ny, dark=pale)
    for x in (-1.3, 1.3):
        for y in (-1.3, 1.3): kit.cone_roof(t, 0.32, 8.1, 1.5, "slate", COPPER, at=(x, y), sides=6)
    kit.cone_roof(t, 1.5, 8.1, 6.4, "slate", COPPER, sides=8)
    cross(t, 0, 0, 14.3, 1.1)
    arch(t, 0, -1.52, 0.35, 1.3, 1.6, trim=pale, dark=M("#4d2c1e", "planks", 0.8))
    _yardwall(root)


def church_at(root):
    """Baroque: white and yellow walls, a tower with clock and a double onion of green copper."""
    kit.yard(root, 6.6, 4.4, (0, 0), "#7b7454")
    white, yellow, copper = M("#f3ecda", "plaster", 0.9), plaster("#e8c263", 0.0), M(COPPER, "plain", 0.6, scale=2)
    nave = empty("nave", root, (1.5, 0.6, 0))
    kit.house(nave, 7.2, 4.4, 4.4, "#e8c263", "#84503c", roof_h=2.6, overhang=0.3, corners=False, hip=1.6, bare=0.0)
    course(nave, 7.2, 4.4, 4.2, white, 0.3, 0.14); course(nave, 7.2, 4.4, 0.6, stone("#b9ae95"), 0.5)
    for s in (-1, 1):
        for x in (-2.2, 0, 2.2):
            glazed(nave, x, s * 2.2, 1.6, 0.8, 1.2, 0, s, "#f3ecda"); part("cyl", (0.3, 0.12), (x, s * 2.2, 3.65), M("#33465a", "plain", 0.6), nave, rot=(90, 0, 0), name="oval", segments=18)
        for x in (-3.4, -1.1, 1.1, 3.4): part("box", (0.36, 0.16, 3.4), (x, s * 2.24, 2.4), white, nave, name="pilaster")
    lathe(nave, [(0.55, 0), (0.55, 0.7), (0.72, 0.78)], white, (2.4, 0, 6.6), 8, "lantern"); onion(nave, 2.4, 0, 7.35, 0.62, copper, 0.95)
    t = empty("tower", root, (-3.5, 0.6, 0))
    box(t, 3.0, 3.0, 0, 7.6, yellow)
    for z in (0.4, 4.4, 6.0, 7.6): course(t, 3.0, 3.0, z, white, 0.24, 0.16)
    for sx in (-1, 1):
        for sy in (-1, 1): box(t, 0.36, 0.36, 0.2, 7.6, white, (sx * 1.4, sy * 1.4), "corner")
    for nx, ny in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        arch(t, nx * 1.5, ny * 1.5, 6.25, 0.8, 0.6, nx, ny, trim=white); clock(t, nx * 1.5, ny * 1.5, 5.2, 0.48, nx, ny)
    lathe(t, [(2.2, 0), (2.15, 0.1), (1.7, 0.4), (1.3, 0.75), (1.0, 1.0)], copper, (0, 0, 7.7), 8, "skirt")
    lathe(t, [(0.8, 0), (0.8, 0.8), (0.98, 0.9)], white, (0, 0, 8.6), 8, "lantern")
    onion(t, 0, 0, 9.45, 1.02, copper, 1.05)
    glazed(t, 0, -1.5, 2.9, 0.8, 0.8, trim="#f3ecda"); arch(t, 0, -1.52, 0.35, 1.2, 1.4, trim=white, dark=M("#5a3c24", "planks", 0.8))
    _yardwall(root)


def church_ru(root):
    """A white cube crowned by five onions, blue with a gilt one in the midst, and a tent-roofed bell tower."""
    kit.yard(root, 6.6, 4.4, (0, 0), "#7b7454")
    white, gold = M("#f3efe4", "plaster", 0.9), M("#d2a63c", "plain", 0.25, metal=0.85)
    trim = M("#fbf8ef", "plaster", 0.9)
    n = empty("nave", root, (1.7, 0.5, 0))
    box(n, 5.6, 5.0, 0.2, 5.4, white); course(n, 5.6, 5.0, 0.5, stone("#c2baa6"), 0.6); course(n, 5.6, 5.0, 4.2, trim, 0.16, 0.08)
    # Round gables under the cornice, three to a side.
    for nx, ny in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        for u in (-1.75, 0, 1.75):
            a, b = (u, ny * 2.5) if ny else (nx * 2.8, u * 0.9)
            part("cyl", (0.86, 0.34), (a, b, 5.35), trim, n, rot=(90, 0, 0) if ny else (0, 90, 0), name="kokoshnik", segments=24)
            glazed(n, a + nx * 0.02, b + ny * 0.02, 2.0, 0.42, 1.3, nx, ny, "#fbf8ef")
        for u in (-2.65, -0.88, 0.88, 2.65):
            a, b = (u, ny * 2.52) if ny else (nx * 2.82, u * 0.9)
            box(n, 0.26 if ny else 0.14, 0.14 if ny else 0.26, 0.6, 5.0, trim, (a, b), "pilaster")
    kit.pyramid(n, 5.6, 5.7, 1.2, "slate", "#4f7f63")
    blue = M("#3d6496", "plain", 0.5)
    for x in (-1.6, 1.6):
        for y in (-1.45, 1.45):
            part("cyl", (0.5, 2.0), (x, y, 6.6), white, n, name="drum", segments=18); part("cyl", (0.58, 0.12), (x, y, 7.55), trim, n, name="ring", segments=18)
            for k in range(6): part("box", (0.1, 0.18, 0.9), (x + math.cos(k * 1.047) * 0.47, y + math.sin(k * 1.047) * 0.47, 6.85), M("#33465a", "plain", 0.6), n, rot=(0, 0, k * 60), name="slit")
            onion(n, x, y, 7.6, 0.7, blue, 0.95)
            for k in range(8): part("ball", (0.06,), (x + math.cos(k * 0.785) * 0.71, y + math.sin(k * 0.785) * 0.71, 7.95 + (k % 2) * 0.22), gold, n, name="star", segments=6)
    part("cyl", (0.8, 2.8), (0, 0, 7.4), white, n, name="drum", segments=22); part("cyl", (0.92, 0.14), (0, 0, 8.75), trim, n, name="ring", segments=22)
    for k in range(8): part("box", (0.1, 0.24, 1.2), (math.cos(k * 0.785) * 0.77, math.sin(k * 0.785) * 0.77, 7.8), M("#33465a", "plain", 0.6), n, rot=(0, 0, k * 45), name="slit")
    onion(n, 0, 0, 8.8, 1.12, gold, 0.98)
    arch(n, 0, -2.55, 0.4, 1.1, 1.1, trim=trim, dark=M("#5c3a26", "planks", 0.8))
    t = empty("tower", root, (-3.6, 0.5, 0))
    box(t, 2.5, 2.5, 0, 4.4, white); course(t, 2.5, 2.5, 4.4, trim, 0.22, 0.14)
    part("cyl", (1.25, 2.2), (0, 0, 5.6), white, t, name="octagon", segments=8, smooth=False)
    for k in range(8):
        a = (k + 0.5) / 8 * math.tau; part("box", (0.14, 0.5, 1.2), (math.cos(a) * 1.13, math.sin(a) * 1.13, 5.7), DARK(), t, rot=(0, 0, math.degrees(a)), name="opening")
    part("cyl", (1.4, 0.18), (0, 0, 6.75), trim, t, name="ring", segments=8, smooth=False)
    kit.cone_roof(t, 1.35, 6.8, 3.4, "slate", "#4f7f63", sides=8); onion(t, 0, 0, 10.0, 0.42, gold, 1.0)
    arch(t, 0, -1.27, 0.3, 1.0, 1.2, trim=trim, dark=M("#5c3a26", "planks", 0.8))
    box(root, 1.6, 2.0, 0.2, 3.0, white, (-1.6, 0.5), "gallery"); _yardwall(root, False)


def church_ot(root):
    """The mosque: a square hall under a great leaded dome, a porch of three small ones, a slender minaret."""
    kit.yard(root, 6.6, 4.4, (0, 0), "#a5956f")
    wall, trim, lead = plaster("#efe6d2", 0.0), M("#faf4e4", "plaster", 0.9), M(LEAD, "plain", 0.42, metal=0.45)
    n = empty("hall", root, (1.2, 0.9, 0))
    box(n, 6.0, 5.6, 0.2, 4.6, wall)
    for z in (1.0, 1.9, 2.8, 3.7): course(n, 6.0, 5.6, z, M("#c08a68", "plaster", 0.9), 0.2, 0.03)
    course(n, 6.0, 5.6, 4.6, trim, 0.26, 0.16)
    for nx, ny in ((0, 1), (-1, 0), (1, 0)):
        for u in (-1.8, 0, 1.8):
            a, b = (u, ny * 2.8) if ny else (nx * 3.0, u)
            glazed(n, a, b, 2.5, 0.6, 1.0, nx, ny, "#faf4e4"); arch(n, a, b, 0.7, 0.6, 0.6, nx, ny, trim=trim, dark=M("#33465a", "plain", 0.6))
    part("cyl", (2.75, 1.3), (0, 0, 5.3), wall, n, name="drum", segments=8, smooth=False)
    for k in range(16):
        a = (k + 0.5) / 16 * math.tau; part("box", (0.14, 0.42, 0.7), (math.cos(a) * 2.6, math.sin(a) * 2.6, 5.45), M("#33465a", "plain", 0.6), n, rot=(0, 0, math.degrees(a)), name="window")
    part("cyl", (2.85, 0.18), (0, 0, 5.95), trim, n, name="ring", segments=32)
    dome(n, 0, 0, 6.0, 2.65, lead, 0.82)
    for sx in (-1, 1):
        for sy in (-1, 1): dome(n, sx * 2.45, sy * 2.25, 4.7, 0.62, lead, 0.9, False)
    # The porch.
    for i in range(4):
        x = -2.7 + i * 1.8; part("cyl", (0.15, 2.3, 0.13), (x, -4.3, 1.5), trim, n, name="column", segments=14); part("box", (0.42, 0.42, 0.2), (x, -4.3, 2.65), trim, n, name="capital")
    box(n, 6.0, 1.7, 2.75, 3.25, wall, (0, -3.55), "porch"); course(n, 6.0, 1.7, 3.25, trim, 0.12, 0.1, (0, -3.55))
    for x in (-1.8, 0, 1.8): dome(n, x, -3.55, 3.3, 0.8, lead, 0.7, x == 0)
    part("box", (6.4, 2.2, 0.3), (0, -3.6, 0.15), M("#d8ccb0", "plaster", 0.95), n, name="floor")
    arch(n, 0, -2.82, 0.35, 1.2, 1.5, trim=trim, dark=M("#2f5f55", "planks", 0.8))
    # The minaret.
    m = empty("minaret", root, (-3.6, -0.9, 0))
    box(m, 1.5, 1.5, 0, 2.6, wall); lathe(m, [(0.95, 0), (0.62, 0.8)], trim, (0, 0, 2.6), 8, "foot")
    part("cyl", (0.6, 7.0, 0.54), (0, 0, 6.8), trim, m, name="shaft", segments=16)
    lathe(m, [(0.56, 0), (0.7, 0.2), (0.95, 0.42), (1.0, 0.5), (1.0, 0.56)], wall, (0, 0, 9.0), 20, "corbel")
    for k in range(14):
        a = k / 14 * math.tau; part("box", (0.05, 0.36, 0.5), (math.cos(a) * 0.95, math.sin(a) * 0.95, 9.8), trim, m, rot=(0, 0, math.degrees(a)), name="parapet")
    part("cyl", (1.0, 0.07), (0, 0, 10.05), trim, m, name="rail", segments=20)
    part("cyl", (0.46, 1.4), (0, 0, 10.6), trim, m, name="upper", segments=16); part("box", (0.3, 0.1, 0.9), (0, -0.44, 10.1), DARK(), m, name="opening")
    lathe(m, [(0.62, 0), (0.5, 0.35), (0.3, 1.2), (0.04, 2.5)], lead, (0, 0, 11.3), 16, "cap"); crescent(m, 0, 0, 13.7, 0.24)
    # A cypress by the wall.
    lathe(root, [(0.1, 0), (0.5, 0.5), (0.55, 1.4), (0.38, 2.8), (0.05, 4.2)], M("#3b5a34", "leaves", 0.95, alt="#4f6f3e"), (5.4, -2.4, 0.2), 12, "cypress")


def church_br(root):
    """An English parish church: flint-grey walls, a square battlemented tower, a lych gate and yews."""
    kit.yard(root, 6.6, 4.4, (0, 0), "#7b7454")
    grey, trim = "#b0aa9a", M("#d9d2bf", "wall", 0.9)
    nave = empty("nave", root, (1.5, 0.6, 0))
    kit.house(nave, 7.2, 4.2, 3.7, grey, "#7d5647", roof_h=2.7, wall_pat="wall", overhang=0.22, corners=True)
    for s in (-1, 1):
        for x in (-2.3, -0.4, 1.5): glazed(nave, x, s * 2.12, 1.3, 0.8, 1.2, 0, s, "#d9d2bf"); box(nave, 0.08, 0.2, 1.3, 2.8, trim, (x, s * 2.13), "mullion")
        for x in (-3.3, -1.35, 0.55, 2.5): box(nave, 0.36, 0.55, 0, 2.6, M("#a29c8b", "wall", 0.95), (x, s * 2.3), "buttress")
    t = empty("tower", root, (-3.5, 0.6, 0))
    box(t, 3.3, 3.3, 0, 8.2, stone(grey))
    for z in (0.35, 3.6, 6.0, 8.1): course(t, 3.3, 3.3, z, trim, 0.2, 0.12)
    for nx, ny in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        for u in (-0.55, 0.55): arch(t, nx * 1.65 + (u if ny else 0), ny * 1.65 + (u if nx else 0), 6.3, 0.62, 0.85, nx, ny, trim=trim)
        for k in range(5):
            u = -1.55 + k * 0.775; box(t, 0.46 if ny else 0.3, 0.3 if ny else 0.46, 8.2, 8.95, trim, (nx * 1.6 + (u if ny else 0), ny * 1.6 + (u if nx else 0)), "merlon")
    for x in (-1.6, 1.6):
        for y in (-1.6, 1.6): part("cyl", (0.24, 1.5, 0.03), (x, y, 9.6), trim, t, name="pinnacle", segments=4, smooth=False)
    clock(t, 0, -1.68, 4.8, 0.55); arch(t, 0, -1.68, 0.35, 1.2, 1.4, trim=trim, dark=M("#4d3322", "planks", 0.8))
    part("cyl", (0.05, 3.2), (0, 0, 9.8), M("#d8d2c4", "plain", 0.5), t, name="pole", segments=8)
    for a, s, c in ((0, 1.3, "#f2efe6"), ): part("box", (s, 0.05, 0.85), (s / 2, 0, 10.9), M(c, "cloth", 0.9), t, name="flag"); part("box", (s, 0.07, 0.17), (s / 2, 0, 10.9), M("#c0282d", "cloth"), t, name="cross"); part("box", (0.17, 0.07, 0.85), (s / 2, 0, 10.9), M("#c0282d", "cloth"), t, name="cross")
    _yardwall(root)
    for x, y, r in ((5.2, -1.6, 0.9), (4.6, 3.6, 0.8)): part("ball", (r, 1, 1, 1.25), (x, y, r), M("#33502e", "leaves", 0.95, alt="#45683a"), root, name="yew")


# ---- stables ----
def _stable(root, w, d, h, roof_h, wall, roof, pat, door_colour, brace, trim, wall_pat="plaster"):
    y = -d / 2
    part("box", (3.3, 0.14, 3.2), (0, y - 0.08, 2.05), M(door_colour, "planks", 0.85), root, name="bigdoor")
    pale = M(brace, "planks", 0.9)
    for x in (-0.82, 0.82):
        for a in (24, -24): part("box", (3.4, 0.1, 0.14), (x, y - 0.17, 2.05), pale, root, rot=(0, 90 + a, 0), name="brace")
        for dz in (-1.45, 1.45): part("box", (1.55, 0.1, 0.16), (x, y - 0.17, 2.05 + dz), pale, root, name="ledge")
    kit.clutter(root, -3.7, y - 1.0, "cart")


def barn_pr(root):
    w, d, h = 10.0, 7.0, 4.4
    kit.house(root, w, d, h, "#efe8d5", "#9a4631", roof_h=4.4, corners=False, bare=0.04)
    half_timber(root, w, d, 0.55, h, 9)
    _stable(root, w, d, h, 4.4, None, None, None, "#4d6b45", "#efe8d5", None)
    for x in (-3.6, 3.6): window(root, x, -d / 2, 2.6, 0, -1, "#efe8d5", None, w=0.7, h=0.8)
    for sx in (-1, 1): window(root, sx * w / 2, 0, 6.0, sx, 0, "#efe8d5", None, w=0.8, h=0.9)


def barn_at(root):
    w, d, h = 10.0, 7.0, 4.6
    kit.house(root, w, d, h, "#f1ebdc", "#8a7a66", roof_pat="shingle", roof_h=2.9, corners=False, overhang=0.9, bare=0.0)
    box(root, w + 0.1, d + 0.1, 3.0, h, M("#7b5233", "planks", 0.85), name="boards")
    for x in (-3.8, -2.5, 2.5, 3.8): arch(root, x, -d / 2 - 0.02, 1.3, 0.6, 0.5, trim=M("#d9b45c", "plaster", 0.9), dark=M("#1d262c", "plain", 0.3))
    _stable(root, w, d, h, 2.9, None, None, None, "#5a3c24", "#a2794c", None)


def barn_ru(root):
    w, d, h = 10.0, 7.0, 4.4
    kit.house(root, w, d, h, "#8d6a45", "#857a6a", roof_pat="shingle", roof_h=4.4, wall_pat="planks", corners=False, overhang=0.6)
    logs(root, w, d, 0.55, h, r=0.22)
    root2 = empty("front", root, (0, -0.16, 0))
    _stable(root2, w, d, h, 4.4, None, None, None, "#6b4a2f", "#efe9da", None)
    for sx in (-1, 1): _ridge_horse(root, w, d, h + 4.6, sx * (w / 2 + 0.52))


def barn_ot(root):
    w, d, h = 10.0, 7.0, 4.3
    kit.house(root, w, d, h, "#d9c6a0", "#b4603f", roof_h=2.0, wall_pat="wall", hip=2.0, corners=False, overhang=0.7)
    course(root, w, d, h - 0.2, M("#5b3b26", "planks", 0.85), 0.2, 0.08)
    for x in (-3.9, -2.5, 2.5, 3.9): arch(root, x, -d / 2 - 0.03, 0.6, 1.0, 1.5, trim=M("#efe6d0", "plaster", 0.9))
    arch(root, 0, -d / 2 - 0.06, 0.3, 2.2, 1.7, trim=M("#a9583f", "plaster", 0.9), dark=M("#2f5f55", "planks", 0.8))
    kit.clutter(root, -3.7, -d / 2 - 1.0, "cart")


def barn_br(root):
    w, d, h = 10.0, 7.0, 4.4
    kit.house(root, w, d, h, "#9c5341", "#5a636e", roof_pat="slate", roof_h=3.4, wall_pat="wall", corners=True)
    _stable(root, w, d, h, 3.4, None, None, None, "#2f4f3a", "#f1ecdf", None)
    for x in (-3.6, 3.6): arch(root, x, -d / 2 - 0.02, 1.6, 0.9, 0.7, trim=M("#d9d2bf", "plaster", 0.9), dark=M("#1d262c", "plain", 0.3))
    z = h + 3.3
    box(root, 1.5, 1.5, z - 0.4, z + 0.9, M("#f1ecdf", "planks", 0.85), name="cupola"); clock(root, 0, -0.77, z + 0.4, 0.42); kit.pyramid(root, 1.9, z + 0.9, 1.0, "slate", COPPER)


# ---- watchtowers ----
def _loops(root, r, z, n=8, nail=0.0, w=0.16, h=0.7):
    for k in range(n):
        a = (k + 0.5) / n * math.tau
        part("box", (0.16, w, h), (math.cos(a) * r, math.sin(a) * r, z), DARK(), root, rot=(0, 0, math.degrees(a)), name="loophole")


def tower_pr(root):
    b, z0 = 4.6, 4.9
    brick = M("#9c4a36", "wall", 0.92, scale=2.0, alt="#b3614a")
    box(root, b + 0.5, b + 0.5, 0, 0.6, stone("#8c8577")); box(root, b, b, 0.4, z0, brick)
    for z in (0.9, z0 - 0.05): course(root, b, b, z, M("#d8cdb2", "plaster", 0.9), 0.24, 0.14)
    for nx, ny in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        for u in (-1.1, 1.1): arch(root, nx * b / 2 + (u if ny else 0), ny * b / 2 + (u if nx else 0), 2.6, 0.24, 0.7, nx, ny)
    u, h = b + 1.0, 2.7
    box(root, u, u, z0, z0 + h, plaster("#efe8d5", 0.0)); half_timber(root, u, u, z0, z0 + h, 5)
    for i in (-1, 0, 1):
        for nx, ny in ((0, -1), (1, 0), (0, 1), (-1, 0)): part("box", (0.6 if ny else 0.1, 0.1 if ny else 0.6, 0.36), (nx * u / 2 + (i * 1.35 if ny else 0), ny * u / 2 + (i * 1.35 if nx else 0), z0 + 1.65), DARK(), root, name="slit")
    door(root, 0, -b / 2 - 0.02, 1.1, 2.0)
    kit.pyramid(root, u + 0.9, z0 + h, 4.0, "tiles", "#9a4631"); staff(root, "pr", 0, 0, z0 + h + 3.9, 2.9, 1.8, 1.2)


def tower_at(root):
    r, z0 = 2.55, 5.2
    part("cyl", (r + 0.35, 0.6), (0, 0, 0.3), stone("#8c8577"), root, name="plinth", segments=8, smooth=False)
    part("cyl", (r + 0.1, z0, r), (0, 0, z0 / 2 + 0.3), plaster("#e8c263", 0.05), root, name="base", segments=8, smooth=False)
    white, wood = M("#f3ecda", "plaster", 0.9), M("#7b5233", "planks", 0.85)
    part("cyl", (r + 0.25, 0.26), (0, 0, z0 + 0.3), white, root, name="course", segments=8, smooth=False); _loops(root, r * 0.95, 3.0)
    part("cyl", (r + 0.75, 2.4), (0, 0, z0 + 1.6), wood, root, name="room", segments=8, smooth=False)
    _loops(root, (r + 0.75) * 0.925, z0 + 1.9, 8, w=0.8, h=0.36)
    for z in (z0 + 0.45, z0 + 2.75): part("cyl", (r + 0.85, 0.2), (0, 0, z), M("#553722", "planks", 0.85), root, name="ring", segments=8, smooth=False)
    box(root, 1.9, 0.6, 0.3, 3.0, M("#f3ecda", "plaster", 0.9), (0, -r + 0.05), "doorcase")
    door(root, 0, -r - 0.26, 1.1, 2.0, color="#3f5f45")
    copper = M(COPPER, "plain", 0.6, scale=2)
    lathe(root, [(r + 1.25, 0), (r + 1.1, 0.15), (2.4, 0.8), (1.5, 1.3), (0.9, 1.7)], copper, (0, 0, z0 + 2.8), 8, "skirt")
    top = onion(root, 0, 0, z0 + 4.4, 0.95, copper, 0.9, "ball"); staff(root, "at", 0, 0, top - 0.1, 2.6, 1.8, 1.2)


def tower_ru(root):
    b, z0 = 4.6, 4.7
    box(root, b + 0.5, b + 0.5, 0, 0.6, stone("#8c8577")); box(root, b - 0.4, b - 0.4, 0.4, z0 + 2.4, M("#5b4029", "planks", 0.9))
    logs(root, b, b, 0.6, z0, r=0.22); logs(root, b + 0.9, b + 0.9, z0, z0 + 2.4, "#997650", r=0.22)
    for i in (-1, 0, 1):
        for nx, ny in ((0, -1), (1, 0), (0, 1), (-1, 0)): part("box", (0.62 if ny else 0.2, 0.2 if ny else 0.62, 0.36), (nx * (b / 2 + 0.52) + (i * 1.4 if ny else 0), ny * (b / 2 + 0.52) + (i * 1.4 if nx else 0), z0 + 1.45), DARK(), root, name="slit")
    for nx, ny in ((0, -1), (1, 0), (0, 1), (-1, 0)):
        for u in (-1.0, 1.0): part("box", (0.2, 0.2, 0.6), (nx * (b / 2 + 0.06) + (u if ny else 0), ny * (b / 2 + 0.06) + (u if nx else 0), 3.0), DARK(), root, name="loophole")
    door(root, 0, -b / 2 - 0.1, 1.1, 1.9)
    kit.cone_roof(root, b / 2 + 1.35, z0 + 2.5, 4.4, "shingle", "#857a6a", sides=8); staff(root, "ru", 0, 0, z0 + 6.7, 2.8, 1.8, 1.2)


def tower_ot(root):
    r, z0 = 2.45, 6.0
    pale, lead = M("#efe6d0", "plaster", 0.9), M(LEAD, "plain", 0.42, metal=0.45)
    part("cyl", (r + 0.45, 0.7), (0, 0, 0.35), stone("#a5977a"), root, name="plinth", segments=24)
    part("cyl", (r + 0.15, z0, r - 0.1), (0, 0, z0 / 2 + 0.4), stone("#cbb48c"), root, name="base", segments=32)
    for z in (1.8, 3.4, 5.0): part("cyl", (r + 0.12 - z * 0.03, 0.22), (0, 0, z), M("#a9583f", "wall", 0.9), root, name="band", segments=32)
    for z in (2.6, 4.3): _loops(root, r - 0.02, z, 8)
    lathe(root, [(r - 0.1, 0), (r + 0.3, 0.35), (r + 0.7, 0.7), (r + 0.75, 0.9)], pale, (0, 0, z0 + 0.1), 32, "corbel")
    part("cyl", (r + 0.75, 0.9), (0, 0, z0 + 1.35), stone("#d8c6a2"), root, name="parapet", segments=32)
    for k in range(12):
        a = k / 12 * math.tau; part("box", (0.3, 0.7, 0.5), (math.cos(a) * (r + 0.62), math.sin(a) * (r + 0.62), z0 + 2.0), pale, root, rot=(0, 0, math.degrees(a)), name="merlon")
    part("cyl", (r - 0.35, 2.6), (0, 0, z0 + 2.4), pale, root, name="upper", segments=24)
    for k in range(8):
        a = (k + 0.5) / 8 * math.tau; part("box", (0.14, 0.5, 1.0), (math.cos(a) * (r - 0.36), math.sin(a) * (r - 0.36), z0 + 2.6), DARK(), root, rot=(0, 0, math.degrees(a)), name="opening")
    door(root, 0, -r - 0.08, 1.1, 2.0, color="#2f5f55")
    lathe(root, [(r + 0.15, 0), (r - 0.3, 0.45), (1.3, 1.5), (0.6, 2.9), (0.06, 4.3)], lead, (0, 0, z0 + 3.65), 24, "cap"); staff(root, "ot", 0, 0, z0 + 7.7, 2.6, 1.8, 1.2)


# ---- the workshops, in the manner of the land ----
#            wall plaster, roof of tiles, roof of slate, wall of planks
MANNER = {"pr": ("#efe8d5", ("#9a4631", "tiles"), ("#8a3f2c", "tiles"), "#77573a"),
          "at": ("#e8c878", ("#84503c", "tiles"), ("#8a7a66", "shingle"), "#7b5233"),
          "ru": ("#8d6a45", ("#857a6a", "shingle"), ("#4f7f63", "slate"), "#8d6a45"),
          "ot": ("#f1e9d6", ("#b4603f", "tiles"), ("#b4603f", "tiles"), "#8a5a3a")}


def in_manner(side: str, build):
    """The same workshop, its walls and roofs as they make them in this land."""
    wall, tiles, slate, planks = MANNER[side]

    def run(root):
        whole, gable = kit.house, kit.gable_roof
        names = [(m, n, getattr(m, n)) for m in (town, PROPS) for n in ("house", "gable_roof") if hasattr(m, n)]
        flags = [(town, "colours", town.colours), (PROPS, "pennant", PROPS.pennant)]

        def roof_of(pattern):
            return slate if pattern in ("slate",) else tiles if pattern == "tiles" else (None, pattern)

        def house(r, w, d, h, colour, roof, roof_pat="tiles", wall_pat="plaster", **k):
            c, p = roof_of(roof_pat)
            new = colour if wall_pat == "wall" else planks if wall_pat == "planks" else wall
            pat = "planks" if side == "ru" and wall_pat == "plaster" else wall_pat
            if side != "pr" or wall_pat != "wall":
                k["corners"] = k.get("corners") if wall_pat == "wall" else False
            elif wall_pat == "wall":
                new = "#a8513c"
            out = whole(r, w, d, h, new, c or roof, roof_pat=p, wall_pat=pat, **k)
            if side == "pr" and wall_pat == "plaster":
                half_timber(r, w, d, 0.55, h, max(5, round(w / 1.25)))
            if side == "ru" and wall_pat != "wall":
                logs(r, w, d, 0.55, h)
            if side == "ot" and wall_pat == "plaster":
                box(r, w + 0.06, d + 0.06, 0.4, h * 0.45, stone("#c2b08e")); course(r, w, d, h * 0.47, M("#5b3b26", "planks", 0.85), 0.16, 0.1)
            if side == "at" and wall_pat == "plaster":
                course(r, w, d, h - 0.15, M("#f3ecda", "plaster", 0.9), 0.24, 0.1)
            return out

        def gable_roof(r, w, d, h, rise, colour, kind="tiles", **k):
            c, p = roof_of(kind)
            return gable(r, w, d, h, rise, c or colour, p, **k)
        for m, n, _ in names:
            setattr(m, n, house if n == "house" else gable_roof)
        town.colours = lambda r, s, x, y, z, size=1.0: staff(r, side, x, y, z, 3.4 * size, 1.9 * size, 1.2 * size)
        PROPS.pennant = lambda r, x, y, c, height=3.2: (staff(r, side, x, y, 0, height, 1.1, 0.72))
        try:
            return build(root, side)
        finally:
            for m, n, old in names + flags:
                setattr(m, n, old)
    return run


PROPS = None


# Walls and roof of those that do not tell it themselves, for the stages of building: width, depth, eaves, ridge.
PLAN = {
    "barracks_pr": (15, 7, 6.4, 10), "barracks_at": (15, 7, 6.6, 9.6), "barracks_ru": (15, 7, 6.4, 8.9), "barracks_ot": (15, 7, 5.9, 7.7),
    "cottage_pr": (6.5, 5, 3.3, 7), "cottage_at": (6.5, 5, 4.2, 6.6), "cottage_ru": (6.5, 5, 3.3, 7), "cottage_ot": (6.5, 5, 4.7, 6.4), "cottage_br": (6.5, 5, 3.5, 6.6),
    "farmhouse_pr": (9, 6, 4.8, 8.8), "farmhouse_at": (9, 6, 5, 7.8), "farmhouse_ru": (9, 6, 5, 8.8), "farmhouse_ot": (9, 6, 5.5, 7.4), "farmhouse_br": (9, 6, 5.3, 7.7),
    "barn_pr": (10, 7, 4.4, 8.8), "barn_at": (10, 7, 4.6, 7.5), "barn_ru": (10, 7, 4.4, 8.8), "barn_ot": (10, 7, 4.3, 6.3), "barn_br": (10, 7, 4.4, 7.8),
}


def planned(build, plan):
    def run(root):
        out = build(root)
        return out if isinstance(out, dict) else {"w": plan[0], "d": plan[1], "h": plan[2], "top": plan[3]}
    return run


def register(props) -> None:
    global PROPS
    PROPS = props
    me = globals()
    for base, yaw in (("townhall", None), ("barracks", None), ("cottage", None), ("farmhouse", None), ("church", -28), ("barn", None), ("tower", None)):
        for side in ("pr", "at", "ru", "ot", "br"):
            if f"{base}_{side}" in me and (side != "br" or base in ("cottage", "farmhouse", "church", "barn")):
                kind = f"{base}_{side}"
                plan = PLAN.get(kind, (4.2, 4.2, 6.5, 11) if base == "tower" else (7.2, 4.6, 4.4, 7.2))
                props.BUILDERS[kind] = planned(me[kind], plan)
                props.YAW[f"{base}_{side}"] = props.YAW.get(f"{base}_fr", props.YAW.get(base, 0))
    for base, build in (("foundry", town.build_foundry), ("mine", town.build_mine), ("woodyard", town.build_woodyard), ("store", town.build_store),
                        ("hospital", props.build_hospital), ("camp", props.build_camp), ("sawmill", props.build_sawmill)):
        for side in SIDE:
            props.BUILDERS[f"{base}_{side}"] = in_manner(side, build)
            props.YAW[f"{base}_{side}"] = props.YAW.get(f"{base}_fr", 0)
