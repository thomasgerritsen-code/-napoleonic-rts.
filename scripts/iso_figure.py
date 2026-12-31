"""The human figure of the troops: a body with chest, waist and shoulders, limbs with calves and knees,
boots, hands and a face. render-iso-infantry.py hangs the uniform on it; the joints and the measures
stay those of the poses there.
"""
from __future__ import annotations

import math

import bpy

import iso_blender_common as common
from iso_blender_common import material, part as _part

common.CREVICES = True


def part(kind, size, loc, mat, parent=None, **k):
    """Nothing a man wears has a knife edge: boxes come out rounded."""
    return _part("soft" if kind == "box" and min(size) > 0.011 else kind, size, loc, mat, parent, **k)


def mesh(name, verts, faces, mat, parent, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.polygons.foreach_set("use_smooth", [smooth] * len(faces))
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.name = name
    obj.parent = parent
    return obj


def loft(name, rings, mat, parent, sides=18, power=2.0, loc=(0, 0, 0)):
    """A body through rings (z, half width, half depth, y): the higher the power, the squarer."""
    verts = []
    for z, rx, ry, cy in rings:
        for i in range(sides):
            a = i / sides * math.tau
            c, s = math.cos(a), math.sin(a)
            verts.append((math.copysign(abs(c) ** (2 / power), c) * rx, cy + math.copysign(abs(s) ** (2 / power), s) * ry, z))
    n = len(rings)
    faces = [(j * sides + i, j * sides + (i + 1) % sides, (j + 1) * sides + (i + 1) % sides, (j + 1) * sides + i)
             for j in range(n - 1) for i in range(sides)]
    faces += [tuple(range(sides - 1, -1, -1)), tuple(range((n - 1) * sides, n * sides))]
    obj = mesh(name, verts, faces, mat, parent)
    obj.location = loc
    return obj


# Waist, ribs, chest and the slope of the shoulders: (z, half width, half depth, y).
BODY = [(-0.085, 0.171, 0.129, 0.0), (-0.03, 0.163, 0.121, 0.0), (0.04, 0.148, 0.106, 0.0), (0.14, 0.152, 0.11, 0.003), (0.26, 0.17, 0.122, 0.008), (0.38, 0.186, 0.13, 0.01),
        (0.47, 0.192, 0.124, 0.004), (0.53, 0.178, 0.106, -0.004), (0.57, 0.128, 0.086, -0.008), (0.6, 0.074, 0.074, -0.004)]
SQUARE = 2.4


def chest(x, z, out=0.0, back=False):
    """The point on the coat at (x, z), `out` metres above the cloth."""
    z = max(BODY[0][0], min(BODY[-1][0], z))
    for a, b in zip(BODY, BODY[1:]):
        if z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            rx, ry, cy = (a[i] + (b[i] - a[i]) * t for i in (1, 2, 3))
            break
    k = min(0.985, abs(x) / rx)
    y = ry * (1 - k ** SQUARE) ** (1 / SQUARE)
    return (x, cy - y - out if back else cy + y + out, z)


def patch(name, x0, x1, z0, z1, mat, parent, out=0.007, nx=8, nz=8, back=False, shape=None):
    """A piece of cloth laid on the coat; shape(v) scales its width from below (0) to above (1)."""
    verts, faces = [], []
    for j in range(nz + 1):
        v = j / nz
        w = shape(v) if shape else 1.0
        for i in range(nx + 1):
            verts.append(chest((x0 + (x1 - x0) * i / nx) * w, z0 + (z1 - z0) * v, out, back))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            q = (a, a + nx + 1, a + nx + 2, a + 1)
            faces.append(q[::-1] if back else q)
    return mesh(name, verts, faces, mat, parent)


def strap(name, x0, z0, x1, z1, width, mat, parent, out=0.012, back=False, n=14):
    """A belt over the coat from (x0, z0) to (x1, z1), following chest or back."""
    ln = math.hypot(x1 - x0, z1 - z0)
    ux, uz = -(z1 - z0) / ln * width / 2, (x1 - x0) / ln * width / 2
    verts, faces = [], []
    for i in range(n + 1):
        x, z = x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n
        for s in (-1, 1):
            verts += [chest(x + s * ux, z + s * uz, 0.0, back), chest(x + s * ux, z + s * uz, out, back)]
    for i in range(n):
        a, b = i * 4, i * 4 + 4
        faces += [(a + 1, a + 3, b + 3, b + 1), (a, a + 1, b + 1, b), (a + 3, a + 2, b + 2, b + 3)]
    return mesh(name, verts, faces, mat, parent, smooth=False)


def tube(name, points, radius, mat, parent, sides=12):
    """A closed roll of cloth through the points (which lie in one plane, roughly a ring)."""
    from mathutils import Vector
    pts = [Vector(p) for p in points]
    n, verts = len(pts), []
    mid = sum(pts, Vector()) / n
    axis = (pts[0] - mid).cross(pts[n // 4] - mid).normalized()
    for i, p in enumerate(pts):
        along = (pts[(i + 1) % n] - pts[i - 1]).normalized()
        out = along.cross(axis).normalized()
        r = radius * (1 + 0.07 * math.sin(i * 2.1))
        for k in range(sides):
            a = k / sides * math.tau
            verts.append(p + out * math.cos(a) * r + axis * math.sin(a) * r)
    faces = [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) % n * sides + (k + 1) % sides, (i + 1) % n * sides + k)
             for i in range(n) for k in range(sides)]
    return mesh(name, verts, faces, mat, parent)


def limb(name, profile, mat, parent):
    return loft(name, [(z, rx, ry, y) for z, rx, ry, y in profile], mat, parent, sides=14)


def sleeve(coat, cuff, skin, shoulder, elbow, sign):
    limb("upperarm", [(0.055, 0.03, 0.036, 0), (0.035, 0.06, 0.066, 0), (-0.02, 0.07, 0.074, 0), (-0.12, 0.062, 0.066, 0.002), (-0.24, 0.054, 0.058, 0),
                      (-0.32, 0.052, 0.056, 0)], coat, shoulder)
    limb("forearm", [(0.03, 0.05, 0.053, 0), (-0.05, 0.055, 0.058, 0.003), (-0.14, 0.05, 0.052, 0.002), (-0.22, 0.045, 0.046, 0)], coat, elbow)
    limb("cuff", [(-0.165, 0.051, 0.053, 0), (-0.175, 0.056, 0.058, 0), (-0.24, 0.053, 0.055, 0), (-0.25, 0.046, 0.048, 0)], cuff, elbow)
    part("ball", (0.04, 0.72, 0.95, 1.15), (0, 0.004, -0.285), skin, elbow, name="hand", segments=12)
    part("ball", (0.03, 0.8, 1.1, 0.9), (0, 0.024, -0.315), skin, elbow, name="hand", segments=10)
    part("cyl", (0.012, 0.055, 0.01), (-0.024 * sign, 0.026, -0.275), skin, elbow, rot=(35, 0, 0), name="hand", segments=8)


def leg(breeches, gaiter, shoe, thigh, knee, loose=0.0, buttons=None, sign=1):
    """Thigh, calf and boot. loose: how wide the trousers hang over the foot, 0 for gaiters."""
    limb("thigh", [(0.05, 0.075, 0.092, -0.008), (-0.03, 0.09, 0.102, -0.006), (-0.14, 0.085, 0.094, 0.004), (-0.3, 0.072, 0.078, 0.006),
                   (-0.42, 0.064, 0.069, 0.006), (-0.49, 0.06, 0.064, 0.002)], breeches, thigh)
    if not loose:
        limb("gaitertop", [(0.035, 0.067, 0.072, 0.006), (0.0, 0.071, 0.076, 0.008), (-0.06, 0.066, 0.07, 0.003)], gaiter, knee)
    limb("shin", [(0.0, 0.063, 0.068, 0.004), (-0.09, 0.065 + loose * 0.3, 0.074 + loose * 0.3, -0.012), (-0.17, 0.064 + loose * 0.5, 0.074 + loose * 0.5, -0.016),
                  (-0.28, 0.053 + loose * 0.8, 0.058 + loose * 0.8, -0.008), (-0.38, 0.044 + loose, 0.05 + loose, 0.0), (-0.445, 0.05 + loose, 0.064 + loose, 0.012)],
         gaiter, knee)
    if buttons and not loose:
        for i in range(6):
            part("ball", (0.009,), (0.056 * sign, 0.006, -0.08 - i * 0.055), buttons, knee, name="button", segments=6)
    # The boot: heel, instep and a rounded toe on a sole.
    part("ball", (0.056, 0.92, 1.35, 0.85), (0, 0.012, -0.44), shoe, knee, name="shoe", segments=12)
    part("ball", (0.052, 1.0, 1.75, 0.72), (0, 0.1, -0.458), shoe, knee, name="shoe", segments=14)
    loft("shoe", [(-0.494, 0.046, 0.12, 0.056), (-0.47, 0.05, 0.126, 0.058)], shoe, knee, sides=16, power=2.6)


def face(skin, hair, head, cold=False):
    lin = common.linear
    part("ball", (0.1, 0.94, 1.02, 1.1), (0, 0.004, 0.008), skin, head, name="face", segments=20)
    part("ball", (0.07, 0.98, 0.92, 0.9), (0, 0.034, -0.05), skin, head, name="face", segments=16)      # jaw
    part("ball", (0.03, 0.95, 0.8, 0.75), (0, 0.082, -0.083), skin, head, name="face", segments=10)     # chin
    part("cyl", (0.05, 0.12, 0.056), (0, -0.006, -0.12), skin, head, name="neck", segments=14)
    part("ball", (0.102, 0.98, 0.93, 0.98), (0, -0.024, 0.02), hair, head, name="hair", segments=18)
    part("ball", (0.05, 1.3, 0.7, 1.0), (0, -0.075, -0.06), hair, head, name="hair", segments=12)
    part("cyl", (0.021, 0.052, 0.009), (0, 0.112, -0.004), skin, head, rot=(-68, 0, 0), name="nose", segments=8)
    dark = material("#241812", 0.6, pattern="plain")
    shadow = material("#9a6248", 0.8, pattern="plain")
    for x in (0.037, -0.037):
        part("ball", (0.0115, 1.2, 0.6, 0.75), (x, 0.096, 0.012), dark, head, name="eye", segments=8)
        part("ball", (0.018, 1.35, 0.4, 0.3), (x, 0.096, 0.033), hair, head, name="brow", segments=8)
        part("ball", (0.026, 0.9, 0.6, 0.8), (x * 1.35, 0.076, -0.026), skin, head, name="cheek", segments=10)
    part("ball", (0.02, 1.2, 0.4, 0.3), (0, 0.101, -0.052), shadow, head, name="mouth", segments=8)
