#!/usr/bin/env python3
"""Render the game's whole battlefield as iso ground in Blender, for the iso view.

Input: graphics-lab/assets/iso/game/gamemap.json, exported from the running game
(roads, river, bridges, woods, hills, village houses; game pixels, y down).
22.5 game pixels are one metre (18 px between files in line = 0.8 m in the lab).

Same camera, sun and materials as the Graphics Lab ground (render-iso-ground.py):
open strip fields, pasture and field margins (iso_farmland.py), roads with verges by class, the river with muddy
banks, shallows and reeds (the bridges are props in the view), darker forest floor, low hills, and a
trampled yard with a garden behind every village house. The image covers the
whole map; its top-left pixel is game (0, 0) and depth is halved by the 30° view.

  bvenv/bin/python scripts/render-iso-gamemap.py [--ppm 14] [--samples 24]
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import random
import struct
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import iso_farmland  # noqa: E402
from iso_blender_common import camera, linear, material, setup_render, sock  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
MAP = ROOT / "graphics-lab/assets/iso/game/gamemap.json"
PPM_GAME = 22.5


def map_file(name=None):
    return ROOT / f"graphics-lab/assets/iso/maps/{name}/gamemap.json" if name else MAP


RIVER_WIDTH_M = 4.2   # water; the 2D ribbon is 2.6 m, the game's wading band 6.4 m
LIFT = math.cos(math.radians(30))   # a metre up is this many metres up the image (30° camera)
VILLAGE_SCALE = 1.6   # as drawn by the iso view (houses larger than their game footprint)


def m(p):
    """Game pixels (x right, y down) -> ground metres (x east, y north)."""
    return (p[0] / PPM_GAME, -p[1] / PPM_GAME)


def rect(cx, cy, w, h, angle):
    """Rotated rectangle (metres; angle in game terms, y down -> negate)."""
    c, s = math.cos(-angle), math.sin(-angle)
    return [(cx + u * c - v * s, cy + u * s + v * c) for u, v in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]


def ellipse(cx, cy, rx, ry, n=48):
    return [(cx + rx * math.cos(t * math.tau / n), cy + ry * math.sin(t * math.tau / n)) for t in range(n)]


class Mask:
    """Coarse occupancy grid (1 m cells) of roads, river and yards, for the scatter."""

    def __init__(self, wm, hm):
        self.w, self.h = int(wm) + 2, int(hm) + 2
        self.grid = np.zeros((self.h, self.w), dtype=bool)

    def capsule(self, a, b, r):
        x0, x1 = int(min(a[0], b[0]) - r) - 1, int(max(a[0], b[0]) + r) + 1
        y0, y1 = int(min(-a[1], -b[1]) - r) - 1, int(max(-a[1], -b[1]) + r) + 1
        x0, y0 = max(0, x0), max(0, y0)
        x1, y1 = min(self.w - 1, x1), min(self.h - 1, y1)
        if x1 < x0 or y1 < y0:
            return
        ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        px, py = xs + 0.5, -(ys + 0.5)
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = dx * dx + dy * dy or 1e-9
        t = np.clip(((px - a[0]) * dx + (py - a[1]) * dy) / L, 0, 1)
        d = np.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
        self.grid[y0:y1 + 1, x0:x1 + 1] |= d < r

    def free(self, x, y):
        i, j = int(-y), int(x)
        return 0 <= i < self.h and 0 <= j < self.w and not self.grid[i, j]


def height_tint(mat, hmax, low="#2f4a24", high="#a49b5a"):
    """Lusher green down in the valley, drier grass on the tops: the relief reads
    at a glance. Mixes into whatever colour the material already has."""
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    link = next(l for l in nt.links if l.to_socket == bsdf.inputs["Base Color"])
    src = link.from_socket
    nt.links.remove(link)
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Position"], sep.inputs["Vector"])
    rng = nt.nodes.new("ShaderNodeMapRange")
    rng.inputs["From Min"].default_value = 0.0
    rng.inputs["From Max"].default_value = hmax
    nt.links.new(sep.outputs["Z"], rng.inputs["Value"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = linear(low)
    ramp.color_ramp.elements[1].color = linear(high)
    nt.links.new(rng.outputs["Result"], ramp.inputs["Fac"])
    mx = nt.nodes.new("ShaderNodeMix")
    mx.data_type = "RGBA"
    mx.blend_type = "OVERLAY"
    sock(mx.inputs, "Factor_Float").default_value = 0.8
    nt.links.new(src, sock(mx.inputs, "A_Color"))
    nt.links.new(ramp.outputs["Color"], sock(mx.inputs, "B_Color"))
    nt.links.new(sock(mx.outputs, "Result_Color"), bsdf.inputs["Base Color"])
    return mat


def up_mesh(name, verts, faces, mat, smooth=True):
    """Mesh with every face turned to point up (seen from the sky camera)."""
    out = []
    for f in faces:
        (ax, ay, _), (bx, by, _), (cx, cy, _) = verts[f[0]], verts[f[1]], verts[f[2]]
        out.append(f if (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) >= 0 else tuple(reversed(f)))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], out)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


class Relief:
    """Ground heights (metres) on a 1 m grid in game metres (x east, y south),
    shared with the iso view (ground.json "relief") so men, houses, trees and
    bridges stand on the hills.

    Gently rolling country, the game's hills (TERRAIN_HILLS, on the open map with
    the extra ones and their heights) as broad rises, a valley that falls to the
    river, and a level terrace under every village house."""

    CELL, MARGIN = 1.0, 24

    def __init__(self, data, wm, hm, river_pts, river_w):
        c = self.CELL
        self.x0 = self.y0 = -self.MARGIN
        self.cols = int(math.ceil((wm + 2 * self.MARGIN) / c)) + 1
        self.rows = int(math.ceil((hm + 2 * self.MARGIN) / c)) + 1
        X, Y = np.meshgrid(self.x0 + np.arange(self.cols) * c, self.y0 + np.arange(self.rows) * c)
        H = 2.0 + 1.2 * np.sin(X / 41 + 0.4) * np.cos(Y / 33) + 0.7 * np.sin((X + Y) / 23 + 1.1) \
            + 0.3 * np.sin(X / 11.3 - Y / 14.1 + 2.0)
        for i, hl in enumerate(data["hills"]):
            cx, cy = hl["x"] / PPM_GAME, hl["y"] / PPM_GAME
            rx, ry = hl["rx"] / PPM_GAME * 2.4, hl["ry"] / PPM_GAME * 3.0
            r = np.hypot((X - cx) / rx, (Y - cy) / ry)
            if data.get("rocky"):
                # Not a dome: spurs and gullies run down from the top, each hill its own way.
                a = np.arctan2((Y - cy) / ry, (X - cx) / rx)
                r = r * (1 + 0.13 * np.sin(3 * a + i * 1.7) + 0.09 * np.sin(5 * a + i * 2.9) + 0.05 * np.sin(9 * a + i))
                fold = 1 - np.abs(np.sin(X / 9.1 + 1.6 * np.sin(Y / 13.7 + i)) * np.cos(Y / 8.3 + 1.3 * np.sin(X / 12.1)))
                H += hl["height"] * 0.24 * (fold - 0.55) * np.clip(1 - r, 0, 1) * np.clip(r * 4, 0.3, 1)
            H += hl.get("height", (8, 7, 9)[i % 3]) * np.where(r < 1, 0.5 * (1 + np.cos(np.pi * np.minimum(r, 1))), 0)
        # The valley: level by the water, rising over 30 m.
        d = np.full(H.shape, 1e9)
        for (ax, ay), (bx, by) in zip(river_pts, river_pts[1:]):
            ay, by = -ay, -by
            dx, dy = bx - ax, by - ay
            t = np.clip(((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy or 1e-9), 0, 1)
            d = np.minimum(d, np.hypot(X - (ax + t * dx), Y - (ay + t * dy)))
        t = np.clip((d - river_w / 2 - 2) / 30, 0, 1)
        H *= t * t * (3 - 2 * t)
        if "sea" in data:       # down to the water at every shore
            coast = iso_farmland.coast_distance(X.astype(np.float32), Y.astype(np.float32), data["sea"]["islands"])
            t = np.clip((coast - 0.8) / 13, 0, 1)
            H *= t * t * (3 - 2 * t)
            self.dry = coast > 1.5
        if data.get("lakes"):   # a hollow with the lake level in it
            shore = -iso_farmland.coast_distance(X.astype(np.float32), Y.astype(np.float32), data["lakes"])
            t = np.clip((shore - 0.4) / 15, 0, 1)
            H *= t * t * (3 - 2 * t)
            self.lake = shore
        # Terraces: each village house on level ground, blending out over 7 m.
        for hs in data["houses"]:
            cx, cy = hs["x"] / PPM_GAME, hs["y"] / PPM_GAME
            R = max(hs["w"], hs["h"]) * VILLAGE_SCALE / PPM_GAME * 0.75
            i, j = int(round((cy - self.y0) / c)), int(round((cx - self.x0) / c))
            hc = H[min(max(i, 0), self.rows - 1), min(max(j, 0), self.cols - 1)]
            w = np.clip((R + 7 - np.hypot(X - cx, Y - cy)) / 7, 0, 1)
            H = H * (1 - w) + hc * w
        self.H = H

    def at(self, bx, by):
        """Height at a ground point in Blender metres (x east, y north)."""
        fj, fi = (bx - self.x0) / self.CELL, (-by - self.y0) / self.CELL
        j, i = min(max(int(fj), 0), self.cols - 2), min(max(int(fi), 0), self.rows - 2)
        u, v = min(max(fj - j, 0), 1), min(max(fi - i, 0), 1)
        H = self.H
        return float((H[i, j] * (1 - u) + H[i, j + 1] * u) * (1 - v) + (H[i + 1, j] * (1 - u) + H[i + 1, j + 1] * u) * v)

    def terrain(self, mat):
        c = self.CELL
        verts = [(self.x0 + j * c, -(self.y0 + i * c), float(self.H[i, j])) for i in range(self.rows) for j in range(self.cols)]
        n = self.cols
        faces = [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j)
                 for i in range(self.rows - 1) for j in range(self.cols - 1)]
        up_mesh("terrain", verts, faces, mat)

    def export(self, step=2):
        """Every step-th height in cm, little-endian uint16, base64 (for the view)."""
        g = np.clip(np.round(self.H[::step, ::step] * 100), 0, 65535).astype("<u2")
        return {"x0": self.x0, "y0": self.y0, "cell": self.CELL * step, "cols": int(g.shape[1]), "rows": int(g.shape[0]),
                "unit": "cm", "maxM": round(float(self.H.max()), 2), "data": base64.b64encode(g.tobytes()).decode()}


def chaikin(pts, rounds=2):
    """Round off the corners of a polyline (ends kept)."""
    for _ in range(rounds):
        out = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            out += [(a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25), (a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75)]
        pts = out + [pts[-1]]
    return pts


class Nodes:
    """Small helper for building shader node trees."""

    def __init__(self, mat):
        mat.use_nodes = True
        self.nt = mat.node_tree
        self.N, self.L = self.nt.nodes, self.nt.links
        self.bsdf, self.out = self.N["Principled BSDF"], self.N["Material Output"]
        self.obj = self.node("ShaderNodeTexCoord").outputs["Object"]

    def node(self, t, **kw):
        n = self.N.new(t)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def feed(self, sock_, v):
        if isinstance(v, (int, float, tuple)):
            sock_.default_value = v
        else:
            self.L.new(v, sock_)

    def op(self, kind, a, b=None):
        n = self.node("ShaderNodeMath", operation=kind)
        self.feed(n.inputs[0], a)
        if b is not None:
            self.feed(n.inputs[1], b)
        return n.outputs[0]

    def ramp(self, v, lo, hi, a=0.0, b=1.0):
        """Smooth step of v from lo..hi onto a..b (lo > hi runs it backwards)."""
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", clamp=True)
        self.feed(n.inputs["Value"], v)
        if lo > hi:
            lo, hi, a, b = hi, lo, b, a
        n.inputs["From Min"].default_value, n.inputs["From Max"].default_value = lo, hi
        n.inputs["To Min"].default_value, n.inputs["To Max"].default_value = a, b
        return n.outputs["Result"]

    def noise(self, scale, detail=3.0, rough=0.55, vec=None):
        n = self.node("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = scale, detail, rough
        self.L.new(vec or self.obj, n.inputs["Vector"])
        return n.outputs["Fac"]

    def mix(self, f, a, b):
        mx = self.node("ShaderNodeMix", data_type="RGBA")
        self.feed(sock(mx.inputs, "Factor_Float"), f)
        self.feed(sock(mx.inputs, "A_Color"), linear(a) if isinstance(a, str) else a)
        self.feed(sock(mx.inputs, "B_Color"), linear(b) if isinstance(b, str) else b)
        return sock(mx.outputs, "Result_Color")

    def finish(self, col, alpha, rough, bump_h, bump_s):
        """Colour, roughness and bump into the BSDF; 'alpha' 0 shows what lies below."""
        self.L.new(col, self.bsdf.inputs["Base Color"])
        self.feed(self.bsdf.inputs["Roughness"], rough)
        bp = self.node("ShaderNodeBump")
        bp.inputs["Strength"].default_value = bump_s
        self.L.new(bump_h, bp.inputs["Height"])
        self.L.new(bp.outputs["Normal"], self.bsdf.inputs["Normal"])
        clear = self.node("ShaderNodeBsdfTransparent")
        ms = self.node("ShaderNodeMixShader")
        self.feed(ms.inputs["Fac"], alpha)
        self.L.new(clear.outputs[0], ms.inputs[1])
        self.L.new(self.bsdf.outputs[0], ms.inputs[2])
        for l in list(self.out.inputs["Surface"].links):
            self.nt.links.remove(l)
        self.L.new(ms.outputs[0], self.out.inputs["Surface"])


class RoadField:
    """All roads as one field on a 0.25 m grid over the map, so they form one
    surface - a crossing is a crossing, not one band laid over another:
      R: signed distance (m) to the edge of the nearest chaussee carriageway,
      G: the same for the earth roads (side roads and tracks),
      B: how far across the nearest earth road (0 middle, 1 edge; negative on a
         track), for the wheel ruts,
      A: 1 away from junctions, falling to 0 where two earth roads meet (the
         ruts of each fade out there instead of stopping at a line).
    Roads of a class merge with a smooth minimum, which rounds the inside
    corners of every junction; dead ends come out round."""

    CELL, FAR = 0.25, 30.0

    def __init__(self, roads, wm, hm):
        c = self.CELL
        self.W, self.H = int(math.ceil(wm / c)), int(math.ceil(hm / c))
        xs, ys = (np.arange(self.W) + 0.5) * c, (np.arange(self.H) + 0.5) * c
        F = self.FAR
        chaus = np.full((self.H, self.W), F, np.float32)
        earth, near1, near2 = (np.full((self.H, self.W), F, np.float32) for _ in range(3))
        across = np.full((self.H, self.W), 2.0, np.float32)
        for cls, width, pts in roads:
            half = width / 2
            d = np.full((self.H, self.W), F, np.float32)
            reach = half + 6
            for (ax, ay), (bx, by) in zip(pts, pts[1:]):
                j0, j1 = max(0, int((min(ax, bx) - reach) / c)), min(self.W, int((max(ax, bx) + reach) / c) + 1)
                i0, i1 = max(0, int((min(ay, by) - reach) / c)), min(self.H, int((max(ay, by) + reach) / c) + 1)
                if j1 <= j0 or i1 <= i0:
                    continue
                X, Y = np.meshgrid(xs[j0:j1], ys[i0:i1])
                dx, dy = bx - ax, by - ay
                t = np.clip(((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy or 1e-9), 0, 1)
                d[i0:i1, j0:j1] = np.minimum(d[i0:i1, j0:j1], np.hypot(X - (ax + t * dx), Y - (ay + t * dy)))
            sd = d - half
            if cls == "chaussee":
                chaus = self.smin(chaus, sd, 1.6)
            else:
                earth = self.smin(earth, sd, 1.2)
                closer = sd < near1
                across = np.where(closer, (d / half) * (-1 if cls == "track" else 1), across)
                near2 = np.where(closer, near1, np.minimum(near2, sd))
                near1 = np.minimum(near1, sd)
        fade = np.clip((near2 - near1) / 2.5, 0, 1)
        # Image rows run from the bottom (south) up.
        self.rgba = np.stack([chaus, earth, across, fade], axis=-1)[::-1].astype(np.float32)
        self.chaus, self.earth = chaus, earth

    @staticmethod
    def smin(a, b, k):
        h = np.clip(k - np.abs(a - b), 0, None) / k
        return np.minimum(a, b) - h * h * k * 0.25

    def near(self, gx, gy, margin):
        """True where a road (or its shoulder) is within margin metres (game metres, y down)."""
        i, j = int(gy / self.CELL), int(gx / self.CELL)
        if not (0 <= i < self.H and 0 <= j < self.W):
            return False
        return min(self.chaus[i, j], self.earth[i, j]) < margin

    def image(self):
        img = bpy.data.images.new("roadfield", width=self.W, height=self.H, alpha=True, float_buffer=True)
        img.colorspace_settings.name = "Non-Color"
        img.alpha_mode = "CHANNEL_PACKED"
        img.pixels.foreach_set(self.rgba.ravel())
        img.pack()
        return img


def road_overlay_material(field):
    """The roads as one surface, read from the road field: worn shoulders
    first (grass creeping in), then the carriageways over them - earth with
    ruts and puddles, and the chaussees' cobbles (round, unordered stones, so
    the pattern runs on through a crossing without a seam)."""
    m = bpy.data.materials.new("roads")
    k = Nodes(m)
    tex = k.node("ShaderNodeTexImage", interpolation="Linear", extension="EXTEND")
    tex.image = field.image()
    # Object coordinates -> image UV (x east over the width; y north, image bottom = south edge).
    uv = k.node("ShaderNodeVectorMath", operation="MULTIPLY_ADD")
    k.L.new(k.obj, uv.inputs[0])
    uv.inputs[1].default_value = (1 / (field.W * field.CELL), 1 / (field.H * field.CELL), 0)
    uv.inputs[2].default_value = (0, 1, 0)
    k.L.new(uv.outputs["Vector"], tex.inputs["Vector"])
    sep = k.node("ShaderNodeSeparateColor")
    k.L.new(tex.outputs["Color"], sep.inputs["Color"])
    sdC, sdE, acr, fade = sep.outputs["Red"], sep.outputs["Green"], sep.outputs["Blue"], tex.outputs["Alpha"]

    patch, grit = k.noise(0.45), k.noise(4.0, 6.0, 0.6)
    wob = k.op("ADD", k.op("MULTIPLY", k.op("SUBTRACT", patch, 0.5), 0.9), k.op("MULTIPLY", k.op("SUBTRACT", grit, 0.5), 0.35))
    at = lambda sd, w: k.op("ADD", sd, k.op("MULTIPLY", wob, w))
    vE, cE = k.ramp(at(sdE, 1.3), 1.3, 0.1), k.ramp(at(sdE, 0.45), 0.15, -0.15)
    vC, cC = k.ramp(at(sdC, 1.4), 1.8, 0.2), k.ramp(at(sdC, 0.35), 0.1, -0.1)
    grass = "#7d9147"
    # Shoulders: trampled earth by the earth roads, gravel by the chaussees,
    # turning to grass towards their outer edge.
    col = k.mix(k.ramp(at(sdE, 1.0), 0.3, 1.2, 0.0, 0.75), k.mix(k.ramp(patch, 0.4, 0.7), k.mix(grit, "#ad9468", "#937a52"), "#8a8a50"), grass)
    gravel = k.mix(k.ramp(at(sdC, 1.0), 0.5, 1.6, 0.0, 0.75), k.mix(grit, "#b8a273", "#9c8659"), grass)
    col = k.mix(k.op("MULTIPLY", vC, k.op("SUBTRACT", 1.0, cE)), col, gravel)
    # Earth carriageway: two ruts (fading out at junctions), puddles in them.
    a = k.op("ABSOLUTE", acr)
    track = k.ramp(acr, 0.0, -0.05)
    ruts = k.op("MULTIPLY", k.ramp(k.op("ABSOLUTE", k.op("SUBTRACT", a, 0.5)), 0.15, 0.0), fade)
    earth = k.mix(grit, "#b59a6c", "#967c54")
    earth = k.mix(k.op("MULTIPLY", ruts, 0.75), earth, "#7f6845")
    wet = k.op("MULTIPLY", ruts, k.ramp(patch, 0.62, 0.7))
    earth = k.mix(wet, earth, "#4e5b5a")
    earth = k.mix(k.op("MULTIPLY", k.op("MULTIPLY", track, k.ramp(a, 0.3, 0.12)), k.ramp(grit, 0.3, 0.55)), earth, grass)
    col = k.mix(cE, col, earth)
    # Cobbles: Voronoi cells about 20 cm across, each its own shade, dark joints.
    cells = k.node("ShaderNodeTexVoronoi", feature="F1")
    cells.inputs["Scale"].default_value = 6.0
    k.L.new(k.obj, cells.inputs["Vector"])
    joints = k.node("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE")
    joints.inputs["Scale"].default_value = 6.0
    k.L.new(k.obj, joints.inputs["Vector"])
    shade = k.node("ShaderNodeSeparateColor")
    k.L.new(cells.outputs["Color"], shade.inputs["Color"])
    stone = k.mix(shade.outputs["Red"], "#a8946c", "#c4b189")
    stone = k.mix(k.op("MULTIPLY", grit, 0.35), stone, "#bba67c")
    joint = k.ramp(joints.outputs["Distance"], 0.0, 0.07, 1.0, 0.0)
    stone = k.mix(k.op("MULTIPLY", joint, 0.85), stone, "#85734f")
    col = k.mix(cC, col, stone)
    alpha = k.op("MAXIMUM", k.op("MAXIMUM", vE, vC), k.op("MAXIMUM", cE, cC))
    rough = k.op("SUBTRACT", 0.94, k.op("MULTIPLY", k.op("MULTIPLY", wet, cE), 0.86))
    bump_h = k.op("ADD", k.op("MULTIPLY", grit, 0.4), k.op("SUBTRACT", k.op("MULTIPLY", k.op("MULTIPLY", joint, cC), -0.8),
                                                            k.op("MULTIPLY", k.op("MULTIPLY", ruts, cE), 0.6)))
    k.finish(col, alpha, rough, bump_h, 0.25)
    return m


def road_overlay(relief, field, off, mat):
    """The relief grid wherever a road or its shoulder is near, off metres up,
    carrying the road material."""
    c, n = relief.CELL, relief.cols
    keep = set()
    for i in range(relief.rows - 1):
        gy = relief.y0 + (i + 0.5) * c
        for j in range(n - 1):
            gx = relief.x0 + (j + 0.5) * c
            if field.near(gx, gy, 3.5):
                keep.add((i, j))
    used = {}
    verts, faces = [], []

    def vid(i, j):
        if (i, j) not in used:
            used[(i, j)] = len(verts)
            verts.append((relief.x0 + j * c, -(relief.y0 + i * c), float(relief.H[i, j]) + off))
        return used[(i, j)]
    for i, j in sorted(keep):
        faces.append((vid(i, j), vid(i, j + 1), vid(i + 1, j + 1), vid(i + 1, j)))
    up_mesh("roads", verts, faces, mat, smooth=True)


def patch_material(kind):
    """Trampled earth round a house ('yard'), or a garden of dug rows behind it,
    wearing out into the grass at its rim (drape_quad's 'across')."""
    m = bpy.data.materials.new(kind)
    k = Nodes(m)
    a = k.op("ABSOLUTE", k.node("ShaderNodeAttribute", attribute_name="across").outputs["Fac"])
    patch, grit = k.noise(0.45), k.noise(4.0, 6.0, 0.6)
    edge = k.op("ADD", a, k.op("ADD", k.op("MULTIPLY", k.op("SUBTRACT", patch, 0.5), 0.55), k.op("MULTIPLY", k.op("SUBTRACT", grit, 0.5), 0.22)))
    if kind == "yard":
        col = k.mix(k.ramp(patch, 0.35, 0.65), "#a18a5f", "#86894c")
    else:
        rows = k.node("ShaderNodeTexWave", wave_type="BANDS")
        rows.inputs["Scale"].default_value = 2.2
        k.L.new(k.obj, rows.inputs["Vector"])
        col = k.mix(k.ramp(rows.outputs["Fac"], 0.35, 0.65), "#6f5437", "#648a3c")
    col = k.mix(k.op("MULTIPLY", grit, 0.4), col, "#7d6846")
    col = k.mix(k.ramp(edge, 0.55, 0.85, 0.0, 0.7), col, "#7d9147")
    k.finish(col, k.ramp(edge, 0.66, 0.92, 1.0, 0.0), 0.92, grit, 0.15)
    return m


def drape_ribbon(relief, name, left, right, off, mat, across=4):
    verts = []
    for l, r in zip(left, right):
        for e in range(across + 1):
            f = e / across
            x, y = l[0] * (1 - f) + r[0] * f, l[1] * (1 - f) + r[1] * f
            verts.append((x, y, relief.at(x, y) + off))
    w = across + 1
    up_mesh(name, verts, [(q * w + e, q * w + e + 1, (q + 1) * w + e + 1, (q + 1) * w + e)
                          for q in range(len(left) - 1) for e in range(across)], mat, smooth=False)


def drape_quad(relief, name, corners, off, mat, step=1.5):
    """A (rotated) rectangle laid on the relief, split into cells of about step metres."""
    c0, c1, c2, c3 = corners
    nu = max(1, math.ceil(math.dist(c0, c1) / step))
    nv = max(1, math.ceil(math.dist(c0, c3) / step))
    verts = []
    for v in range(nv + 1):
        for u in range(nu + 1):
            fu, fv = u / nu, v / nv
            x = (c0[0] * (1 - fu) + c1[0] * fu) * (1 - fv) + (c3[0] * (1 - fu) + c2[0] * fu) * fv
            y = (c0[1] * (1 - fu) + c1[1] * fu) * (1 - fv) + (c3[1] * (1 - fu) + c2[1] * fu) * fv
            verts.append((x, y, relief.at(x, y) + off))
    w = nu + 1
    ob = up_mesh(name, verts, [(v * w + u, v * w + u + 1, (v + 1) * w + u + 1, (v + 1) * w + u) for v in range(nv) for u in range(nu)],
                 mat, smooth=False)
    # 'across' as the road material reads it: 0 in the middle, 1 at the rim.
    rim = [max(abs(2 * u / nu - 1), abs(2 * v / nv - 1)) for v in range(nv + 1) for u in range(nu + 1)]
    at = ob.data.attributes.new("across", "FLOAT", "POINT")
    at.data.foreach_set("value", rim)
    for key, val in (("along", 0.0), ("ends", 9.0)):
        at = ob.data.attributes.new(key, "FLOAT", "POINT")
        at.data.foreach_set("value", [val] * len(rim))
    return ob


def land_material(land):
    """The painted land (iso_farmland): its colour and its height as bump, with
    fine blades and clods over it that the map is too coarse for."""
    h, w = land["height"].shape
    top = float(land["height"].max()) or 1.0
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = land["color"]
    raised = np.repeat((land["height"] / top)[..., None], 4, axis=2).astype(np.float32)
    raised[..., 3] = 1
    mat = bpy.data.materials.new("land")
    k = Nodes(mat)
    uv = k.node("ShaderNodeVectorMath", operation="MULTIPLY_ADD")
    k.L.new(k.obj, uv.inputs[0])
    wm, hm = w / land["res"], h / land["res"]
    uv.inputs[1].default_value = (1 / wm, 1 / hm, 0)
    uv.inputs[2].default_value = (-land["x0"] / wm, 1 + land["y0"] / hm, 0)

    def tex(name, data, space):
        img = bpy.data.images.new(name, width=w, height=h, float_buffer=space != "sRGB")
        img.colorspace_settings.name = space
        img.pixels.foreach_set(data[::-1].ravel())
        img.pack()
        n = k.node("ShaderNodeTexImage", interpolation="Cubic", extension="EXTEND")
        n.image = img
        k.L.new(uv.outputs["Vector"], n.inputs["Vector"])
        return n.outputs["Color"]
    blades, clods = k.noise(9.0, 4.0, 0.65), k.noise(2.4, 3.0, 0.6)
    col = k.node("ShaderNodeHueSaturation")
    k.L.new(tex("land", px, "sRGB"), col.inputs["Color"])
    k.feed(col.inputs["Value"], k.ramp(k.op("ADD", k.op("MULTIPLY", blades, 0.7), k.op("MULTIPLY", clods, 0.3)), 0.3, 0.7, 0.80, 1.22))
    relief_h = k.op("ADD", k.op("MULTIPLY", tex("rise", raised, "Non-Color"), top), k.op("MULTIPLY", blades, 0.05))
    k.L.new(col.outputs["Color"], k.bsdf.inputs["Base Color"])
    k.bsdf.inputs["Roughness"].default_value = 0.95
    bp = k.node("ShaderNodeBump")
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = 0.55, 1.0
    k.L.new(relief_h, bp.inputs["Height"])
    k.L.new(bp.outputs["Normal"], k.bsdf.inputs["Normal"])
    return mat


def scatter(wm, hm, mask, land, rnd, relief):
    """What stands on the land: grass tufts and flowers in the pasture, scrub
    and briars along the margins, sheaves on the stubble, bracken in the woods."""
    def mesh(name, verts, faces, mat, smooth=False):
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], faces)
        me.materials.append(mat)
        for p in me.polygons:
            p.use_smooth = smooth
        return me

    blades = []
    for k in range(7):
        a = k * math.tau / 7
        lean = 0.05 + 0.06 * (k % 3)
        blades += [(math.cos(a) * 0.10, math.sin(a) * 0.10, 0), (math.cos(a + 0.5) * 0.10, math.sin(a + 0.5) * 0.10, 0),
                   (math.cos(a + 0.25) * (0.10 + lean), math.sin(a + 0.25) * (0.10 + lean), 0.13 + 0.04 * (k % 3))]
    faces = [(i, i + 1, i + 2) for i in range(0, len(blades), 3)]
    tufts = [mesh(f"tuft{c}", blades, faces, material(c, 0.9, pattern="plain")) for c in ("#7f9a48", "#99a857", "#6d8a3c", "#b0ad62")]
    flowers = [mesh(f"flower{c}", [(-0.05, -0.05, 0.12), (0.05, -0.05, 0.12), (0.05, 0.05, 0.12), (-0.05, 0.05, 0.12)],
                    [(0, 1, 2, 3)], material(c, 0.8, pattern="plain")) for c in ("#f0dc62", "#f6f3e6", "#c58bcb", "#d4523a")]
    ferns = [mesh(f"fern{c}", blades, faces, material(c, 0.9, pattern="plain")) for c in ("#47662c", "#5f7a34", "#7b6a35")]

    heather = [mesh(f"heather{c}", blades, faces, material(c, 0.9, pattern="plain")) for c in ("#8f6484", "#a77796", "#6f7440")]

    def blob(seed, col, alt):
        """A ragged bush: a lumpy ball of leaves."""
        r = random.Random(seed)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1)
        o = bpy.context.object
        lumps = [(r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(0.1, 1)) for _ in range(9)]
        for v in o.data.vertices:
            x, y, z = v.co
            near = min(math.dist((x, y, z), l) for l in lumps)
            k = 0.72 + 0.34 * max(0, 1 - near) + r.uniform(-0.09, 0.09)
            v.co = (x * k, y * k, max(-0.05, z * k * 0.8))
        o.data.materials.append(material(col, 0.9, pattern="leaves", alt=alt, scale=0.9))
        me = o.data
        bpy.data.objects.remove(o)
        return me
    bushes = [blob(i, *c) for i, c in enumerate((("#5b7c31", "#7d9a45"), ("#4c6b2c", "#6d8a3b"), ("#6a8436", "#94a452"), ("#54733a", "#b9b77b")))]
    straw = material("#cdb272", 0.9, pattern="straw")
    sv, sf = [], []
    for ring_, (rad, zz) in enumerate(((0.26, 0), (0.13, 0.42), (0.24, 0.72))):
        sv += [(math.cos(a * math.tau / 8) * rad, math.sin(a * math.tau / 8) * rad, zz) for a in range(8)]
        if ring_:
            sf += [((ring_ - 1) * 8 + a, (ring_ - 1) * 8 + (a + 1) % 8, ring_ * 8 + (a + 1) % 8, ring_ * 8 + a) for a in range(8)]
    sheaf = mesh("sheaf", sv, sf + [tuple(range(16, 24))], straw)

    def place(me, x, y, s, tall=1.0, tilt=0.0):
        ob = bpy.data.objects.new(me.name, me)
        ob.location = (x, y, relief.at(x, y) + 0.01)
        ob.rotation_euler = (rnd.uniform(-tilt, tilt), rnd.uniform(-tilt, tilt), rnd.uniform(0, math.tau))
        ob.scale = (s, s, s * tall)
        bpy.context.collection.objects.link(ob)

    res, x0, y0 = land["res"], land["x0"], land["y0"]
    H, W = land["height"].shape

    def look(x, y):
        return min(H - 1, max(0, int((-y - y0) * res))), min(W - 1, max(0, int((x - x0) * res)))
    crop = {n: i + 1 for i, n in enumerate(land["names"])}
    area = wm * hm
    for _ in range(int(area * 0.75)):
        x, y = rnd.uniform(0, wm), -rnd.uniform(0, hm)
        if not mask.free(x, y):
            continue
        q = look(x, y)
        if land["wood"][q] > -0.5:
            place(rnd.choice(ferns), x, y, rnd.uniform(0.9, 2.0), 1.1)
        elif land["nature"]["thicket"][q] > 0.45:      # scrub, thick in the middle
            if rnd.random() < 0.75:
                place(rnd.choice(bushes), x, y, rnd.uniform(0.35, 0.95), rnd.uniform(0.75, 1.05))
            else:
                place(rnd.choice(ferns), x, y, rnd.uniform(1.0, 1.9), 1.1)
        elif land["nature"]["heath"][q] > 0.4:         # tussocks of heather
            for _ in range(3):
                place(rnd.choice(heather), x + rnd.gauss(0, 0.5), y + rnd.gauss(0, 0.5), rnd.uniform(0.7, 1.5), 0.8)
        elif land["farmed"][q] < 0.3:
            place(rnd.choice(tufts), x, y, rnd.uniform(0.6, 1.4))
            if rnd.random() < (0.6 if land["nature"]["meadow"][q] > 0.4 else 0.12):
                me = rnd.choice(flowers[:3])
                for _ in range(rnd.randint(3, 9)):
                    fx, fy = x + rnd.gauss(0, 0.6), y + rnd.gauss(0, 0.6)
                    place(me, fx, fy, rnd.uniform(0.6, 1.1))
        elif land["crop"][q] in (crop["rye"], crop["wheat"]) and rnd.random() < 0.10:
            place(flowers[3], x, y, rnd.uniform(0.8, 1.2), 3.5)
    # The margins: long grass everywhere, scrub here and there.
    mi, mj = np.where(land["margin"][::3, ::3] > 0.75)
    for n in rnd.sample(range(len(mi)), min(len(mi), int(area * 0.60))):
        x, y = mj[n] * 3 / res + x0 + rnd.uniform(-0.2, 0.2), -(mi[n] * 3 / res + y0) + rnd.uniform(-0.2, 0.2)
        if not (0 < x < wm and -hm < y < 0) or not mask.free(x, y):
            continue
        r = rnd.random()
        if r < 0.20:
            place(rnd.choice(bushes), x, y, rnd.uniform(0.30, 0.75), rnd.uniform(0.7, 0.95))
        else:
            place(rnd.choice(tufts), x, y, rnd.uniform(1.0, 1.9), 1.2)
            if r > 0.8:
                place(rnd.choice(flowers), x, y, rnd.uniform(0.8, 1.3), 2.0)
    # Stooks: sheaves leaning together, in rows on some of the stubble.
    si, sj = np.where(land["crop"][::36, ::36] == crop["stubble"])
    for i, j in zip(si, sj):
        x, y = j * 36 / res + x0, -(i * 36 / res + y0)
        if not mask.free(x, y) or (int(x / 17) * 7 + int(-y / 13) * 3) % 5 > 2:
            continue
        for k in range(4):
            a = k * math.tau / 4 + 0.4
            place(sheaf, x + math.cos(a) * 0.2, y + math.sin(a) * 0.2, rnd.uniform(0.75, 0.95), 1.0, 0.18)


def reeds(pts, rw, breathe, crossings, z, rnd, relief):
    """Clumps of reeds and bulrushes along both banks, clear of the bridges."""
    blades, faces = [], []
    for k in range(9):
        a, r = k * math.tau / 9, 0.05 + 0.04 * (k % 3)
        bx, by = math.cos(a) * r, math.sin(a) * r
        lean = 0.12 * (k % 2)
        i = len(blades)
        blades += [(bx - 0.025, by, 0), (bx + 0.025, by, 0), (bx * 1.6 + lean, by * 1.6, 0.9 + 0.25 * (k % 3))]
        faces.append((i, i + 1, i + 2))
    reed = []
    for col in ("#6f7d3c", "#87874a", "#5c6a33"):
        me = bpy.data.meshes.new("reed" + col)
        me.from_pydata(blades, [], faces)
        me.materials.append(material(col, 0.85, pattern="plain"))
        reed.append(me)
    for i in range(1, len(pts) - 1, 2):
        x, y = pts[i]
        if any(math.hypot(x - cx, y - cy) < 9 for cx, cy in crossings) or rnd.random() < 0.35:
            continue
        a, b = pts[i - 1], pts[i + 1]
        dx, dy = b[0] - a[0], b[1] - a[1]
        n = math.hypot(dx, dy) or 1
        for side in (-1, 1):
            if rnd.random() < 0.4:
                continue
            off = side * (rw * breathe[i] / 2 + rnd.uniform(-0.25, 0.5))
            for _ in range(rnd.randint(2, 5)):
                ob = bpy.data.objects.new("reeds", rnd.choice(reed))
                along = rnd.uniform(-0.8, 0.8)
                px, py = x - dy / n * off + dx / n * along, y + dx / n * off + dy / n * along
                ob.location = (px, py, relief.at(px, py) + z)
                ob.rotation_euler = (0, 0, rnd.uniform(0, math.tau))
                s = rnd.uniform(0.7, 1.3)
                ob.scale = (s, s, s)
                bpy.context.collection.objects.link(ob)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "graphics-lab/assets/iso/game"))
    ap.add_argument("--ppm", type=float, default=14.0)
    ap.add_argument("--samples", type=int, default=24)
    ap.add_argument("--land", type=float, default=iso_farmland.RES, help="painted land, pixels per metre")
    ap.add_argument("--map", help="another map (src/maps/battle-maps.js): reads and writes iso/maps/<id>")
    ap.add_argument("--bushes", help="do not render: write where the bushes of the picture stand beside it, for scrub-v1.js", action="store_true")
    args = ap.parse_args(argv)
    if args.map:
        args.out = str(map_file(args.map).parent)
    data = json.loads(map_file(args.map).read_text())
    wm, hm = data["world"]["w"] / PPM_GAME, data["world"]["h"] / PPM_GAME
    ppm = args.ppm
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_render(args.samples, transparent=False, fmt="JPEG")
    rnd = random.Random(1811)
    mask = Mask(wm, hm)

    # River centreline, lightly smoothed (the valley and the water follow it).
    rw = RIVER_WIDTH_M
    pts = [m(p) for p in data["river"]["points"]]
    for _ in range(3):
        pts = [pts[0]] + [((a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4)
                          for a, b, c in zip(pts, pts[1:], pts[2:])] + [pts[-1]]
    relief = Relief(data, wm, hm, pts, rw)

    # The image: game (0, 0) at height 0 on pixel (0, pad); pad leaves room above
    # for the raised northern edge.
    w, h = round(wm * ppm), round(hm * ppm / 2)
    pad = math.ceil(float(relief.H.max()) * LIFT * ppm) + 8
    camera(w, h + pad, ppm, (w / 2, pad + h / 2), origin=(wm / 2, -hm / 2, 0))
    bpy.context.scene.render.film_transparent = False

    # A lower sun than the props' (which only lights the ground here) models the slopes.
    bpy.data.objects["sun"].rotation_euler[0] = math.radians(52)
    grid = relief.H[:round(hm + 2 * relief.MARGIN), :round(wm + 2 * relief.MARGIN)]
    land = iso_farmland.paint(data, wm, hm, grid, res=args.land)
    relief.terrain(land_material(land))
    # Roads: one surface from the road field (see RoadField), so junctions are
    # real junctions; laid on the relief over the yards, under the river.
    verge = {"chaussee": 1.6, "secondary": 1.2, "track": 0.8}
    cls_of = lambda r: r["cls"] if r["cls"] in verge else "secondary"
    field = RoadField([(cls_of(r), r["width"] / PPM_GAME, [(x, -y) for x, y in chaikin([m(p) for p in r["points"]])])
                       for r in data["roads"]], wm, hm)
    road_overlay(relief, field, 0.06, road_overlay_material(field))
    for road in data["roads"]:
        rp, width = [m(p) for p in road["points"]], road["width"] / PPM_GAME
        for a, b in zip(rp, rp[1:]):
            mask.capsule(a, b, width / 2 + verge[cls_of(road)] / 2 + 0.3)

    if "sea" in data:
        k = relief.MARGIN
        mask.grid |= ~relief.dry[k:k + mask.h, k:k + mask.w]
    # River: one continuous ribbon, laid over the roads so it runs on under every
    # bridge (the bridges stand as 3D props in the view). Muddy banks, a lighter
    # shallow margin, deeper water in the middle, its width breathing a little;
    # reeds along the banks away from the crossings.
    bank = material("#8a7650", 0.9, pattern="dirt", alt="#6f7d44")
    shallow = material("#7d8a68", 0.25, pattern="cloth", scale=0.02)
    water = material("#3f6468", 0.08, pattern="cloth", scale=0.03)
    breathe = [1 + 0.12 * math.sin(i * 0.11) + 0.06 * math.sin(i * 0.37 + 1.3) for i in range(len(pts))]

    def sides(width):
        left, right = [], []
        for i, (x, y) in enumerate(pts):
            a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
            dx, dy = b[0] - a[0], b[1] - a[1]
            n = math.hypot(dx, dy) or 1
            half = width * breathe[i] / 2
            nx, ny = -dy / n * half, dx / n * half
            left.append((x + nx, y + ny))
            right.append((x - nx, y - ny))
        return left, right

    top = 0.1
    drape_ribbon(relief, "riverbank", *sides(rw + 2.2), top, bank)
    drape_ribbon(relief, "shallows", *sides(rw), top + 0.01, shallow)
    drape_ribbon(relief, "river", *sides(rw * 0.62), top + 0.02, water)
    for a, b in zip(pts, pts[1:]):
        mask.capsule(a, b, rw / 2 + 1.4)
    crossings = [m((br["x"], br["y"])) for br in data["bridges"]]
    if "sea" not in data:
        reeds(pts, rw, breathe, crossings, top + 0.02, rnd, relief)

    for k, lake in enumerate(data.get("lakes", ())):
        ring = [m(p) for p in lake["shore"]]
        ring = [((a[0] * (3 - j) + b[0] * j) / 3, (a[1] * (3 - j) + b[1] * j) / 3) for a, b in zip(ring, ring[1:] + ring[:1]) for j in range(3)]
        reeds(ring, 0.3, [1] * len(ring), [], 0.02, random.Random(97 + k), relief)
    if data.get("lakes"):
        k = relief.MARGIN
        mask.grid |= relief.lake[k:k + mask.h, k:k + mask.w] < 0.8

    # Village yards: trampled earth round each house, a garden plot behind it.
    yard, garden = patch_material("yard"), patch_material("garden")
    for i, hs in enumerate(data["houses"]):
        cx, cy = m((hs["x"], hs["y"]))
        L, D = hs["w"] * VILLAGE_SCALE / PPM_GAME, hs["h"] * VILLAGE_SCALE / PPM_GAME
        drape_quad(relief, f"yard{i}", rect(cx, cy, L * 1.6, D * 1.9, hs["angle"]), 0.035, yard, step=0.8)
        mask.capsule((cx, cy), (cx + 0.01, cy), max(L, D) * 0.62)
        # Garden behind: opposite the gate on the road.
        if hs.get("ax") is not None and hs["kind"] in ("cottage", "farmhouse"):
            ax, ay = m((hs["ax"], hs["ay"]))
            vx, vy = cx - ax, cy - ay
            nrm = math.hypot(vx, vy) or 1
            gx, gy = cx + vx / nrm * (D * 0.95), cy + vy / nrm * (D * 0.95)
            drape_quad(relief, f"garden{i}", rect(gx, gy, L * 0.9, D * 0.7, hs["angle"]), 0.045, garden, step=0.8)
            mask.capsule((gx, gy), (gx + 0.01, gy), max(L, D) * 0.45)

    scatter(wm, hm, mask, land, rnd, relief)
    if args.bushes:
        # From north to south, four bytes each: x in 13 bits with the size in the upper 3, then y (game px).
        found = [(round(o.location.x * PPM_GAME), round(-o.location.y * PPM_GAME), min(7, max(0, round((o.scale.x - 0.3) * 10))))
                 for o in bpy.context.collection.objects if o.type == "MESH" and o.data.name.startswith("Icosphere")]
        (Path(args.out) / "scrub.bin").write_bytes(b"".join(struct.pack("<HH", x | s << 13, y) for x, y, s in sorted(found, key=lambda b: b[1]) if 0 <= x < 8192 and y >= 0))
        print(len(found), "bushes")
        return 0

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    path = out / "ground.jpg"
    bpy.context.scene.render.filepath = str(path.resolve())
    bpy.context.scene.render.image_settings.quality = 82
    bpy.ops.render.render(write_still=True)
    meta = {"image": "ground.jpg", "w": w, "h": h + pad, "padTop": pad, "pxPerM": ppm, "gamePxPerM": PPM_GAME,
            "relief": relief.export(),
            "world": data["world"], "source": "scripts/render-iso-gamemap.py (Blender) from gamemap.json"}
    (out / "ground.json").write_text(json.dumps(meta, indent=1) + "\n")
    print(f"ground {w}x{h + pad} -> {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
