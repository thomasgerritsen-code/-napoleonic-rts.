"""Trees and bushes with real foliage: tapering, forking limbs and thousands of
small leaves around their ends, instead of smooth green balls. Each leaf has its
own tint (darker inside and below, brighter at the tips) and lets sun through.
Used by scripts/render-iso-props.py; deterministic per plant."""
import math

import bpy
import numpy as np


def _obj(name, verts, faces, root, mat, colors=None, smooth=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    if colors is not None:
        attr = mesh.color_attributes.new("tint", "FLOAT_COLOR", "POINT")
        rgba = np.ones((len(verts), 4), np.float32)
        rgba[:, :3] = colors
        attr.data.foreach_set("color", rgba.ravel())
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.materials.append(mat)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = root
    return obj


def _lin(hex_color):
    c = np.array([int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def leaf_material(through=.38):
    mat = bpy.data.materials.new("leafage")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()
    tint = t.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "tint"
    front = t.nodes.new("ShaderNodeBsdfPrincipled")
    front.inputs["Roughness"].default_value = .55
    back = t.nodes.new("ShaderNodeBsdfTranslucent")
    warm = t.nodes.new("ShaderNodeMixRGB")
    warm.blend_type = "MULTIPLY"
    warm.inputs[0].default_value = 1
    warm.inputs[2].default_value = (1.25, 1.2, .55, 1)
    mix = t.nodes.new("ShaderNodeMixShader")
    mix.inputs[0].default_value = through
    out = t.nodes.new("ShaderNodeOutputMaterial")
    L = t.links.new
    L(tint.outputs[0], front.inputs["Base Color"])
    L(tint.outputs[0], warm.inputs[1])
    L(warm.outputs[0], back.inputs["Color"])
    L(front.outputs[0], mix.inputs[1])
    L(back.outputs[0], mix.inputs[2])
    L(mix.outputs[0], out.inputs["Surface"])
    return mat


def limb(root, points, r0, r1, mat, sides=9):
    """A tapering tube through the points."""
    P = np.array(points, float)
    n = len(P)
    verts, faces = [], []
    for i, p in enumerate(P):
        d = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        a = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0))
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        r = r0 + (r1 - r0) * (i / (n - 1)) ** .8
        if i == 0 and p[2] < .1:
            r *= 1.3  # the root flare
        verts += [p + r * (math.cos(k / sides * math.tau) * a + math.sin(k / sides * math.tau) * b) for k in range(sides)]
    for i in range(n - 1):
        for k in range(sides):
            q = (k + 1) % sides
            faces.append((i * sides + k, i * sides + q, (i + 1) * sides + q, (i + 1) * sides + k))
    return _obj("limb", verts, faces, root, mat, smooth=True)


def leaves(root, rng, clumps, density, size, colors, droop=0.0, narrow=.55, spread=.55, core=True):
    """Leaves round clump centres: clumps = [(centre, (rx, ry, rz))].
    colors = (deep, body, tip)."""
    deep, body, tip = (_lin(c) for c in colors)
    C = np.array([c for c, _ in clumps], float)
    R = np.array([r for _, r in clumps], float)
    lo, hi = (C - R).min(0), (C + R).max(0)
    mid = (lo + hi) / 2
    pos, nor, shade = [], [], []
    for c, r in zip(C, R):
        n = int(density * (r[0] * r[1] + r[1] * r[2] + r[0] * r[2]) / 3 * 4 * math.pi)
        d = rng.normal(size=(n, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        # A clump is itself made of tufts: the shell bulges and gaps with direction.
        k = rng.normal(size=(7, 3)) * 2.6
        ph = rng.uniform(0, 6.28, 7)
        bulge = np.sin(d @ k.T + ph).sum(1) / 7
        depth = 1 - rng.random(n) ** 1.6 * spread
        rad = depth * (1 + bulge * .55)
        pos.append(c + d * r * rad[:, None])
        nor.append(d)
        shade.append(np.clip(.5 + (rad - .8) * 1.1 + rng.normal(0, .1, n) + rng.normal(0, .07), 0, 1))
    pos, nor, shade = np.concatenate(pos), np.concatenate(nor), np.concatenate(shade)
    keep = pos[:, 2] > .04
    pos, nor, shade = pos[keep], nor[keep], shade[keep]
    n = len(pos)
    out = pos - mid
    up = (pos[:, 2] - lo[2]) / max(.1, hi[2] - lo[2])
    shade = np.clip(shade * .72 + up * .32, 0, 1)
    f = nor * .8 + out / np.linalg.norm(out, axis=1, keepdims=True) * .4 + rng.normal(0, .5, (n, 3)) + (0, 0, .35)
    f /= np.linalg.norm(f, axis=1, keepdims=True)
    along = np.cross(f, rng.normal(size=(n, 3)))
    along[:, 2] -= droop
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    side = np.cross(f, along)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    L = size * rng.uniform(.65, 1.3, n)[:, None]
    W = L * narrow
    verts = np.empty((n, 5, 3))
    verts[:, 0] = pos - along * L * .5
    verts[:, 1] = pos + side * W * .5 - f * W * .12
    verts[:, 2] = pos + along * L * .55
    verts[:, 3] = pos - side * W * .5 - f * W * .12
    verts[:, 4] = pos + f * W * .06
    base = np.arange(n)[:, None] * 5
    faces = np.concatenate([base + q for q in ([0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4])])
    s = shade[:, None]
    tint = np.where(s < .5, deep + (body - deep) * s * 2, body + (tip - body) * (s - .5) * 2)
    tint = tint * 1.3 * rng.uniform(.82, 1.18, (n, 1)) * (1 + rng.normal(0, .06, (n, 3)))
    _obj("leaves", verts.reshape(-1, 3), faces.tolist(), root, leaf_material(), np.repeat(np.clip(tint, 0, 1), 5, 0))
    if core:
        # Dark hearts stop the sky showing through a dense crown everywhere.
        mat = bpy.data.materials.new("heart")
        mat.use_nodes = True
        b = mat.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*(deep * .55), 1)
        b.inputs["Roughness"].default_value = 1
        for c, r in clumps:
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1, location=c)
            o = bpy.context.object
            o.scale = [q * .55 for q in r]
            o.data.materials.append(mat)
            o.parent = root


def broadleaf(root, seed, bark, trunk, fork, crown, colors, limbs=7, density=95, size=.26, r0=.42, lean=0.0,
              clump=1.15, flat=.8, droop=0.0, narrow=.6, upward=.55, twig=2):
    """trunk: where it forks (m); fork: how thick there; crown: (centre z, radius
    across, radius up). Limbs go to clumps spread over the crown's shell."""
    rng = np.random.default_rng(seed)
    cz, rw, rh = crown
    top = np.array([lean, 0, trunk])
    limb(root, [(0, 0, 0), (lean * .2, .03, trunk * .35), (lean * .6, -.03, trunk * .7), top], r0, fork, bark, 12)
    clumps = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(limbs):
        # Points well spread over the crown, few of them underneath.
        h = 1 - (i + .5) / limbs * 1.45
        a = i * golden + rng.uniform(-.3, .3)
        ring = math.sqrt(max(0, 1 - h * h))
        end = np.array([lean * 1.3 + math.cos(a) * ring * rw * rng.uniform(.8, 1.05), math.sin(a) * ring * rw * rng.uniform(.8, 1.05), cz + h * rh * rng.uniform(.85, 1.05)])
        knee = top + (end - top) * .5 + np.array([0, 0, upward * (1 - abs(h)) * .5]) + rng.normal(0, .12, 3)
        limb(root, [top - (0, 0, .15), top + (knee - top) * .5 + rng.normal(0, .06, 3), knee, end], fork * .62, fork * .16, bark, 7)
        s = clump * rng.uniform(.8, 1.2)
        clumps.append((end, (s, s, s * flat)))
        for _ in range(twig):
            o = rng.normal(size=3)
            o /= np.linalg.norm(o)
            e = end + o * (s * .95, s * .95, s * .6)
            q = s * rng.uniform(.42, .66)
            clumps.append((e, (q, q, q * flat)))
    clumps.append((np.array([lean, 0, cz]), (rw * .8, rw * .8, rh * .8)))
    leaves(root, rng, clumps, density, size, colors, droop, narrow)
    return clumps


def conifer(root, seed, bark, height, radius, colors, tiers=13, per=9, r0=.24, start=.12):
    """Boughs in whorls, each a drooping spray of needles, shorter to the top."""
    rng = np.random.default_rng(seed)
    limb(root, [(0, 0, 0), (0, .02, height * .5), (0, 0, height)], r0, .02, bark, 9)
    clumps = []
    for t in range(tiers):
        u = t / (tiers - 1)
        z = height * (start + (1 - start) * u ** .92)
        reach = radius * (1 - u) ** .85 + .12
        count = max(3, round(per * (1 - u * .6)))
        for k in range(count):
            a = (k + rng.uniform(-.25, .25)) / count * math.tau + t * .7
            ln = reach * rng.uniform(.82, 1.12)
            for q in (.42, .72, 1.0):
                w = reach * .26 * (1.25 - q * .55) + .07
                clumps.append((np.array([math.cos(a) * ln * q, math.sin(a) * ln * q, z - .34 * ln * q * q + .06]), (w * 1.25, w * 1.25, w * .5)))
    clumps.append((np.array([0, 0, height]), (.09, .09, .3)))
    leaves(root, rng, clumps, 105, .19, colors, droop=.5, narrow=.24, spread=.8, core=False)
    mat = bpy.data.materials.new("heart")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*(_lin(colors[0]) * .5), 1)
    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=radius * .6, radius2=0, depth=height * .84, location=(0, 0, height * (.14 + .42)))
    bpy.context.object.data.materials.append(mat)
    bpy.context.object.parent = root


def bush(root, seed, clumps, colors, density=130, size=.17, narrow=.6, stems=None):
    rng = np.random.default_rng(seed)
    if stems:
        for c, _ in clumps:
            limb(root, [(rng.normal(0, .08), rng.normal(0, .08), 0), (c[0] * .4, c[1] * .4, c[2] * .55), c], .05, .015, stems, 5)
    more = []
    for c, r in clumps:
        for _ in range(3):
            o = rng.normal(size=3)
            o[2] = abs(o[2]) * .8
            o /= np.linalg.norm(o)
            more.append((np.array(c) + o * r * .85, tuple(np.array(r) * rng.uniform(.4, .6))))
    leaves(root, rng, [*clumps, *more], density, size, colors, narrow=narrow)


def stalks(root, rng, base, height, colors, lean=.12, width=.028, ear=0.0):
    """Upright blades (young corn, ripe wheat, straw): base = (n, 3) foot points,
    darker at the foot, bright at the top; ear > 0 widens the top into an ear."""
    foot, top = (_lin(c) for c in colors)
    n = len(base)
    h = height * rng.uniform(.75, 1.15, n)[:, None]
    wind = np.array([.5, -.2, 0]) * lean + rng.normal(0, lean, (n, 3)) * (1, 1, 0)
    tip = base + np.array([0, 0, 1]) * h + wind * h
    a = rng.uniform(0, math.pi, n)
    s = np.stack([np.cos(a), np.sin(a) * .4, np.zeros(n)], 1) * width
    mid = base + (tip - base) * .68
    k = 1 + ear * 2
    v = np.stack([base - s, base + s, mid + s * .7, mid - s * .7, tip + s * .5 * k, tip - s * .5 * k,
                  mid + (tip - mid) * .5 + s * k, mid + (tip - mid) * .5 - s * k], 1)
    tone = rng.uniform(.75, 1.25, (n, 1)) * (1 + rng.normal(0, .05, (n, 3)))
    c = np.stack([foot * tone] * 2 + [(foot * .35 + top * .65) * tone] * 2 + [top * tone * 1.08] * 4, 1)
    i = np.arange(n)[:, None] * 8
    f = np.concatenate([i + [0, 1, 2, 3], i + [3, 2, 6, 7], i + [7, 6, 4, 5]])
    _obj("stalks", v.reshape(-1, 3), f.tolist(), root, leaf_material(.25), np.clip(c, 0, 1).reshape(-1, 3))
