"""Shared Blender helpers for the Graphics Lab isometric renders.

Every iso asset (soldiers, buildings, trees, terrain) uses this one camera
contract, sun and material library so the pieces sit in the same world:
orthographic, 30 degree elevation, looking along +Y, screen-right = world +X.
A ground point (x, y) lands at screen (x, -y * sin 30) and a height z rises
by z * cos 30.
"""
from __future__ import annotations

import math
import os

import bmesh
from pathlib import Path

import bpy
from mathutils import Euler, Vector

ELEVATION = 30.0
EL = math.radians(ELEVATION)
RIGHT = Vector((1, 0, 0))
UP = Vector((0, math.sin(EL), math.cos(EL)))          # screen-up in world space
FORWARD = Vector((0, math.cos(EL), -math.sin(EL)))    # camera view direction
SPRITE_PX_PER_M = 128 / 3.1                           # soldier/prop sprite scale


def linear(hex_color: str) -> tuple[float, float, float, float]:
    h = hex_color.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c) + (1.0,)


def shade(hex_color: str, factor: float) -> tuple[float, float, float, float]:
    r, g, b, a = linear(hex_color)
    return (min(1, r * factor), min(1, g * factor), min(1, b * factor), a)


def screen_up(p) -> float:
    return p[1] * UP.y + p[2] * UP.z


def sock(collection, identifier):
    """Socket lookup by identifier (Mix node sockets share display names)."""
    return next(s for s in collection if s.identifier == identifier)


# --- materials ---------------------------------------------------------------
# Set by the figures (iso_figure.py): dirt and shadow gather where cloth meets leather, and
# worn cloth is never one even colour. At sixty pixels tall that is what parts a man's limbs.
CREVICES = False


_materials: dict[str, bpy.types.Material] = {}


def material(hex_color: str, rough: float = 0.8, metal: float = 0.0, pattern: str = "cloth",
             scale: float = 1.0, alt: str | None = None) -> bpy.types.Material:
    """Principled material with a procedural surface pattern.

    pattern: cloth (fine weave noise), plain, skin, wall (brick/stone on X+Y,Z),
    plaster, tiles (roof rows in local X,Y), slate, planks, thatch, leaves,
    bark, straw, grass, dirt, field.
    """
    key = f"{hex_color}-{rough}-{metal}-{pattern}-{scale}-{alt}"
    if key in _materials:
        return _materials[key]
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    coord = nt.nodes.new("ShaderNodeTexCoord").outputs["Object"]

    def noise(s, detail=4.0, rough_=0.55, vec=None):
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = s
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough_
        nt.links.new(vec or coord, n.inputs["Vector"])
        return n

    def mix(fac_socket, a, b):
        mx = nt.nodes.new("ShaderNodeMix")
        mx.data_type = "RGBA"
        nt.links.new(fac_socket, sock(mx.inputs, "Factor_Float"))
        for name, val in (("A_Color", a), ("B_Color", b)):
            if isinstance(val, tuple):
                sock(mx.inputs, name).default_value = val
            else:
                nt.links.new(val, sock(mx.inputs, name))
        return sock(mx.outputs, "Result_Color")

    def bump(height_socket, strength):
        bp = nt.nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = strength
        nt.links.new(height_socket, bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], bsdf.inputs["Normal"])

    def wall_vec():
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(coord, sep.inputs[0])
        add = nt.nodes.new("ShaderNodeMath")
        add.operation = "ADD"
        nt.links.new(sep.outputs[0], add.inputs[0])
        nt.links.new(sep.outputs[1], add.inputs[1])
        comb = nt.nodes.new("ShaderNodeCombineXYZ")
        nt.links.new(add.outputs[0], comb.inputs[0])
        nt.links.new(sep.outputs[2], comb.inputs[1])
        return comb.outputs[0]

    def brick(vec, c1, c2, mortar, s, width, height, mortar_size=0.02):
        b = nt.nodes.new("ShaderNodeTexBrick")
        nt.links.new(vec, b.inputs["Vector"])
        b.inputs["Color1"].default_value = c1
        b.inputs["Color2"].default_value = c2
        b.inputs["Mortar"].default_value = mortar
        b.inputs["Scale"].default_value = s
        b.inputs["Mortar Size"].default_value = mortar_size
        b.inputs["Brick Width"].default_value = width
        b.inputs["Row Height"].default_value = height
        return b

    base = hex_color
    if pattern == "plain":
        bsdf.inputs["Base Color"].default_value = linear(base)
    elif pattern == "rows":
        # Ploughed/crop rows along X with soil showing between them.
        wave = nt.nodes.new("ShaderNodeTexWave")
        wave.wave_type = "BANDS"
        wave.bands_direction = "Y"
        wave.inputs["Scale"].default_value = 1.6 * scale
        wave.inputs["Distortion"].default_value = 1.5
        wave.inputs["Detail"].default_value = 2.0
        nt.links.new(coord, wave.inputs["Vector"])
        col = mix(wave.outputs["Factor"], shade(base, 1.12), linear(alt or base))
        grit = noise(3.0 * scale)
        col = mix(grit.outputs["Factor"], col, shade(base, 1.08))
        nt.links.new(col, bsdf.inputs["Base Color"])
        bump(wave.outputs["Factor"], 0.5)
    elif pattern in ("cloth", "skin", "leaves", "bark", "straw", "thatch", "plaster", "grass", "dirt", "field"):
        spec = {
            "cloth": (90, 0.12, 0.06), "skin": (25, 0.06, 0.02), "leaves": (9, 0.32, 0.45),
            "bark": (14, 0.3, 0.5), "straw": (22, 0.26, 0.25), "thatch": (16, 0.3, 0.5),
            "plaster": (6, 0.14, 0.15), "grass": (0.9, 0.26, 0.05), "dirt": (1.6, 0.2, 0.06),
            "field": (1.2, 0.16, 0.05),
        }[pattern]
        s, var, bump_s = spec
        n1 = noise(s * scale)
        col = mix(n1.outputs["Factor"], shade(base, 1 - var), shade(base, 1 + var))
        if pattern in ("grass", "dirt", "field"):
            # Large-scale patches plus fine blades/grit.
            n2 = noise(s * scale * 0.18, 3.0, 0.5)
            col = mix(n2.outputs["Factor"], col, linear(alt or base))
            fine = noise(s * scale * 22, 2.0, 0.6)
            bump(fine.outputs["Factor"], 0.12)
        elif pattern == "leaves":
            n2 = noise(s * scale * 3.5, 3.0, 0.6)
            col = mix(n2.outputs["Factor"], col, linear(alt or base))
            bump(n2.outputs["Factor"], bump_s)
        else:
            bump(n1.outputs["Factor"], bump_s)
        nt.links.new(col, bsdf.inputs["Base Color"])
    elif pattern in ("wall", "tiles", "slate", "planks"):
        vec = wall_vec() if pattern in ("wall", "planks") else coord
        if pattern == "wall":
            b = brick(vec, shade(base, 0.86), shade(base, 1.1), linear(alt or "#8c8578"), 1.0 * scale, 0.5, 0.22, 0.03)
        elif pattern == "tiles":
            b = brick(vec, shade(base, 0.8), shade(base, 1.12), shade(base, 0.42), 1.0 * scale, 0.36, 0.24, 0.03)
        elif pattern == "slate":
            b = brick(vec, shade(base, 0.86), shade(base, 1.1), shade(base, 0.5), 1.0 * scale, 0.42, 0.22, 0.025)
        else:
            b = brick(vec, shade(base, 0.86), shade(base, 1.1), shade(base, 0.55), 2.0 * scale, 0.11, 2.4, 0.006)
        grit = noise(30 * scale)
        col = mix(grit.outputs["Factor"], b.outputs["Color"], shade(base, 0.8))
        mixf = nt.nodes.new("ShaderNodeMath")
        mixf.operation = "MULTIPLY"
        mixf.inputs[1].default_value = 0.35
        nt.links.new(grit.outputs["Factor"], mixf.inputs[0])
        col2 = nt.nodes.new("ShaderNodeMix")
        col2.data_type = "RGBA"
        nt.links.new(mixf.outputs[0], sock(col2.inputs, "Factor_Float"))
        nt.links.new(b.outputs["Color"], sock(col2.inputs, "A_Color"))
        nt.links.new(col, sock(col2.inputs, "B_Color"))
        nt.links.new(sock(col2.outputs, "Result_Color"), bsdf.inputs["Base Color"])
        bump(b.outputs["Factor"], 0.35)
    else:
        raise ValueError(pattern)
    if CREVICES and metal < 0.5:
        socket = bsdf.inputs["Base Color"]
        col = socket.links[0].from_socket if socket.links else tuple(socket.default_value)
        if pattern == "cloth":
            worn = noise(9 * scale, 2.0, 0.5)
            tint = mix(worn.outputs["Factor"], (0.8, 0.8, 0.82, 1), (1.18, 1.17, 1.13, 1))
            mul = nt.nodes.new("ShaderNodeMix")
            mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
            sock(mul.inputs, "Factor_Float").default_value = 1
            nt.links.new(col, sock(mul.inputs, "A_Color"))
            nt.links.new(tint, sock(mul.inputs, "B_Color"))
            col = sock(mul.outputs, "Result_Color")
        ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 4
        ao.inputs["Distance"].default_value = 0.09
        dark = nt.nodes.new("ShaderNodeMapRange")
        nt.links.new(ao.outputs["AO"], dark.inputs["Value"])
        for name, v in (("From Min", 0.15), ("From Max", 0.8), ("To Min", 0.38), ("To Max", 1.0)):
            dark.inputs[name].default_value = v
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
        sock(mul.inputs, "Factor_Float").default_value = 1
        if isinstance(col, tuple):
            sock(mul.inputs, "A_Color").default_value = col
        else:
            nt.links.new(col, sock(mul.inputs, "A_Color"))
        nt.links.new(dark.outputs["Result"], sock(mul.inputs, "B_Color"))
        nt.links.new(sock(mul.outputs, "Result_Color"), socket)
    _materials[key] = m
    return m


# --- geometry helpers ---------------------------------------------------------
def empty(name, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = loc
    obj.rotation_euler = Euler([math.radians(a) for a in rot])
    return obj


def part(kind, size, loc, mat, parent=None, rot=(0, 0, 0), name="part", smooth=True, segments=16):
    """kind: box (x,y,z), cyl (r, depth[, r_top]), ball (r[, sx, sy, sz]), ico (r)."""
    # Built in memory rather than with bpy.ops, whose cost grows with the scene.
    bm = bmesh.new()
    scale = size if kind in ("box", "soft") else size[1:] if kind in ("ico", "ball") and len(size) == 4 else (1, 1, 1)
    if kind in ("box", "soft"):
        bmesh.ops.create_cube(bm, size=1)
        smooth = kind == "soft"
    elif kind == "cyl":
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments, radius1=size[0],
                              radius2=size[2] if len(size) > 2 else size[0], depth=size[1])
    elif kind == "ico":
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=size[0])
    else:
        bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=max(8, segments // 2 + 2), radius=size[0])
    # Scale goes into the mesh so procedural textures are measured in real metres.
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    if kind == "soft":      # a box with its edges worn round
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(size) * 0.32, segments=2, profile=0.6, affect="EDGES")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.name = name
    obj.data.materials.append(mat)
    obj.parent = parent
    obj.location = loc
    obj.rotation_euler = Euler([math.radians(a) for a in rot])
    return obj


def prism(name, width, depth, height, mat, loc, parent=None):
    """Gable roof volume along X: ridge at `height` above the eaves."""
    w, d, h = width / 2, depth / 2, height
    verts = [(-w, -d, 0), (w, -d, 0), (w, d, 0), (-w, d, 0), (-w, 0, h), (w, 0, h)]
    faces = [(0, 1, 5, 4), (3, 4, 5, 2), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj.parent = parent
    obj.location = loc
    return obj


def slab(name, verts2d, z0, z1, mat, parent=None):
    """Extruded polygon (ground decals such as roads and fields)."""
    area = sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(verts2d, verts2d[1:] + verts2d[:1]))
    if area < 0:  # keep counter-clockwise so the top face points up
        verts2d = list(reversed(verts2d))
    n = len(verts2d)
    verts = [(x, y, z0) for x, y in verts2d] + [(x, y, z1) for x, y in verts2d]
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj.parent = parent
    return obj


# --- scene ---------------------------------------------------------------------
def setup_render(samples: int, transparent: bool = True, fmt: str = "PNG") -> None:
    _materials.clear()  # a factory reset deletes the cached materials
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.film_transparent = transparent
    scene.render.filter_size = 1.2
    scene.render.image_settings.file_format = fmt
    if fmt == "PNG":
        scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
        scene.render.image_settings.color_depth = "8"
    else:
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.quality = 86
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = linear("#b9c4cf")
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.75
    scene.world = world
    # Key sun from the upper left of the screen (short shadow to the lower right)
    # and a weak warm rim from behind that separates silhouettes from the grass.
    for name, energy, rot, color in (("sun", 3.6, (26, 0, -135), "#fff4e2"),
                                    ("rim", 1.1, (62, 0, 20), "#ffd9a8")):
        data = bpy.data.lights.new(name, "SUN")
        data.energy = energy
        data.angle = math.radians(6)
        data.color = linear(color)[:3]
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.rotation_euler = Euler([math.radians(a) for a in rot])
        if name == "rim":
            obj.visible_shadow = False


def camera(width_px: int, height_px: int, px_per_m: float, pivot_px: tuple[float, float],
           origin=(0.0, 0.0, 0.0)) -> None:
    """Orthographic camera where world `origin` lands on pixel `pivot_px`."""
    scene = bpy.context.scene
    scene.render.resolution_x = width_px
    scene.render.resolution_y = height_px
    scene.render.resolution_percentage = 100
    data = bpy.data.cameras.new("cam")
    data.type = "ORTHO"
    data.ortho_scale = max(width_px, height_px) / px_per_m
    data.clip_end = 400
    cam = bpy.data.objects.new("cam", data)
    scene.collection.objects.link(cam)
    cx = (width_px / 2 - pivot_px[0]) / px_per_m
    cu = (pivot_px[1] - height_px / 2) / px_per_m
    cam.location = Vector(origin) + RIGHT * cx + UP * cu - FORWARD * 120
    cam.rotation_euler = Euler((math.radians(90) - EL, 0, 0))
    scene.camera = cam


def shadow_catcher(name, verts2d, z=0.0):
    obj = slab(name, verts2d, z - 0.01, z, material("#808080", pattern="plain"))
    obj.is_shadow_catcher = True
    return obj


def shoot(margin: float = 0.12, ground: float = 0.45) -> None:
    """Render only the part of the frame that the figure and its shadow can touch; the rest stays
    empty. Same picture as a full render, several times sooner."""
    scene, cam = bpy.context.scene, bpy.context.scene.camera
    if os.environ.get("ISO_RESUME") and Path(scene.render.filepath).exists():
        return      # drawn before the batch was broken off
    deps = bpy.context.evaluated_depsgraph_get()
    way = (bpy.data.objects["sun"].matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()
    right, up, k = cam.matrix_world.to_3x3() @ Vector((1, 0, 0)), cam.matrix_world.to_3x3() @ Vector((0, 1, 0)), cam.data.ortho_scale
    w, h = scene.render.resolution_x, scene.render.resolution_y
    k /= max(w, h)
    xs, ys = [], []

    def see(p, pad):
        q = p - cam.matrix_world.translation
        x, y = q.dot(right) / k + w / 2, q.dot(up) / k + h / 2
        xs.extend((x - pad / k, x + pad / k))
        ys.extend((y - pad / k, y + pad / k))
    for obj in bpy.data.objects:
        if obj.type != "MESH" or obj.hide_render or obj.is_shadow_catcher:
            continue
        for c in obj.evaluated_get(deps).bound_box:
            p = obj.matrix_world @ Vector(c)
            see(p, margin)
            see(p - way * (p.z / way.z), ground if p.z < 0.6 else margin + 0.1 * p.z)
    r = scene.render
    r.use_border, r.use_crop_to_border = True, False
    r.border_min_x, r.border_max_x = max(0, min(xs) / w), min(1, max(xs) / w)
    r.border_min_y, r.border_max_y = max(0, min(ys) / h), min(1, max(ys) / h)
    bpy.ops.render.render(write_still=True)
