"""The building kit of the iso renders: walls that have stood in the weather,
roofs laid tile by tile, stone corners, deep windows with sills and shutters,
brick chimneys with pots. render-iso-props.py and render-iso-village.py build
every house from it. Lengths in metres; the front is on -y."""
import math

import bpy
import numpy as np

from iso_blender_common import material, part
from iso_foliage import _lin, _obj, leaves


def tinted(name="tinted", rough=.85, bump=0.0, scale=30):
    """Surface coloured per vertex, with a little grain."""
    mat = bpy.data.materials.get(f"{name}-{rough}-{bump}")
    if mat:
        return mat
    mat = bpy.data.materials.new(f"{name}-{rough}-{bump}")
    mat.use_nodes = True
    t = mat.node_tree
    b = t.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    c = t.nodes.new("ShaderNodeVertexColor")
    c.layer_name = "tint"
    t.links.new(c.outputs[0], b.inputs["Base Color"])
    if bump:
        n = t.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        g = t.nodes.new("ShaderNodeBump")
        g.inputs["Strength"].default_value = bump
        t.links.new(t.nodes.new("ShaderNodeTexCoord").outputs["Object"], n.inputs["Vector"])
        t.links.new(n.outputs["Factor"], g.inputs["Height"])
        t.links.new(g.outputs["Normal"], b.inputs["Normal"])
    return mat


def weathered(color, stone=None, bare=.0, damp="#5d5a45", streak=.35, scale=1.0):
    """Plaster (or, with stone, coursed rubble) with stains: damp and green at the
    foot, streaks below the eaves, and patches (bare) where the stone shows."""
    key = f"weathered-{color}-{stone}-{bare}-{damp}-{streak}-{scale}"
    if key in bpy.data.materials:
        return bpy.data.materials[key]
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    t = m.node_tree
    N, L = t.nodes.new, t.links.new
    b = t.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = .93
    geo = N("ShaderNodeNewGeometry")
    pos = geo.outputs["Position"]
    obj = N("ShaderNodeTexCoord").outputs["Object"]
    sep = N("ShaderNodeSeparateXYZ")
    L(pos, sep.inputs[0])

    def rgb(h, k=1.0):
        return (*np.clip(_lin(h) * k, 0, 1), 1)

    def noise(s, vec=None, detail=4):
        n = N("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = s
        n.inputs["Detail"].default_value = detail
        L(vec if vec is not None else obj, n.inputs["Vector"])
        return n.outputs["Factor"]

    def ramp(src, lo, hi):
        r = N("ShaderNodeMapRange")
        r.inputs["From Min"].default_value = lo
        r.inputs["From Max"].default_value = hi
        L(src, r.inputs["Value"])
        return r.outputs["Result"]

    def blend(fac, a, c, mode="MIX"):
        x = N("ShaderNodeMixRGB")
        x.blend_type = mode
        if isinstance(fac, float):
            x.inputs[0].default_value = fac
        else:
            L(fac, x.inputs[0])
        for i, v in ((1, a), (2, c)):
            if isinstance(v, tuple):
                x.inputs[i].default_value = v
            else:
                L(v, x.inputs[i])
        return x.outputs[0]

    def times(a, k):
        x = N("ShaderNodeMath")
        x.operation = "MULTIPLY"
        L(a, x.inputs[0])
        if isinstance(k, float):
            x.inputs[1].default_value = k
        else:
            L(k, x.inputs[1])
        return x.outputs[0]

    # Rubble: Voronoi stones flattened into rough courses.
    def rubble(base):
        flat = N("ShaderNodeVectorMath")
        flat.operation = "MULTIPLY"
        flat.inputs[1].default_value = (2.3 * scale, 2.3 * scale, 4.2 * scale)
        L(obj, flat.inputs[0])
        v = N("ShaderNodeTexVoronoi")
        L(flat.outputs[0], v.inputs["Vector"])
        e = N("ShaderNodeTexVoronoi")
        e.feature = "DISTANCE_TO_EDGE"
        L(flat.outputs[0], e.inputs["Vector"])
        s = N("ShaderNodeSeparateColor")
        L(v.outputs["Color"], s.inputs[0])
        col = blend(s.outputs[0], rgb(base, .62), rgb(base, 1.28))
        col = blend(times(s.outputs[1], .35), col, rgb("#a58a62"))
        joint = ramp(e.outputs["Distance"], .035, .1)
        return blend(joint, rgb(base, .5), col), joint

    height = None
    if stone:
        col, height = rubble(stone)
        if color:
            # Lime plaster over the rubble, worn through in places.
            wear = ramp(noise(.55, detail=6), .62 - bare * .4, .66 - bare * .4)
            plaster = blend(noise(5), rgb(color, .88), rgb(color, 1.08))
            col = blend(wear, plaster, col)
    else:
        col = blend(noise(5), rgb(color, .88), rgb(color, 1.08))
    col = blend(ramp(noise(.7, detail=5), .45, .75), col, blend(.35, col, rgb("#8a7a5a")))
    # Streaks: noise stretched along the height.
    st = N("ShaderNodeVectorMath")
    st.operation = "MULTIPLY"
    st.inputs[1].default_value = (3.4, 3.4, .22)
    L(pos, st.inputs[0])
    col = blend(times(ramp(noise(1.0, st.outputs[0], 5), .52, .74), streak), col, rgb("#4c463a"))
    # Damp at the foot.
    foot = N("ShaderNodeMath")
    foot.operation = "ADD"
    L(sep.outputs[2], foot.inputs[0])
    L(noise(1.6), foot.inputs[1])
    col = blend(times(ramp(foot.outputs[0], 1.75, .75), .6), col, rgb(damp))
    L(col, b.inputs["Base Color"])
    g = N("ShaderNodeBump")
    g.inputs["Strength"].default_value = .5 if stone and not color else .22
    g.inputs["Distance"].default_value = .06
    L(height if height is not None and not color else noise(9), g.inputs["Height"])
    L(g.outputs["Normal"], b.inputs["Normal"])
    return m


def slope(root, corner, along, up, rows_of, kind, color, seed=1):
    """Cover a roof slope. corner: its lower left; along/up: unit vectors in the
    slope's plane; rows_of(v) -> (u0, u1) the covered stretch at height v up the
    slope (0..length), so gables, hips and spires all work."""
    rng = np.random.default_rng(seed)
    # width, exposure, length, thickness, arch, side gap
    W, E, LEN, T, ARCH, GAP = {"tiles": (.26, .27, .36, .045, .05, .06), "slate": (.27, .2, .3, .02, 0, .05),
                               "thatch": (.1, .17, .75, .1, .02, -.3), "shingle": (.2, .24, .36, .03, 0, .06)}[kind]
    along, up, corner = (np.array(q, float) for q in (along, up, corner))
    out = np.cross(along, up)
    out /= np.linalg.norm(out)
    base = _lin(color)
    grey = base.mean()
    base = grey + (base - grey) * (.78 if kind != "thatch" else .62)   # sun and rain have dulled it
    blocks, faces, tints = [], [], []
    v, r = -.06, 0
    length = rows_of(None)
    while v < length - .04:
        u0, u1 = rows_of(max(0, min(length, v + E * .5)))
        n = max(1, int(math.ceil((u1 - u0) / W)) + 1)
        off = (r % 2) * W * .5
        us = u0 - off + np.arange(n) * W
        a = np.clip(us + W * GAP * .5, u0, u1)
        z = np.clip(us + W * (1 - GAP * .5), u0, u1)
        ok = z - a > W * .12
        a, z = a[ok], z[ok]
        m = len(a)
        if m:
            tone = rng.normal(1, .13 if kind != "thatch" else .2, (m, 1))
            hue = rng.normal(0, .05, (m, 3))
            tint = base * tone * (1 + hue)
            age = rng.random(m) < (.07 if kind != "thatch" else .12)
            tint[age] = tint[age] * .45 + _lin("#6f7048") * .55 * tone[age]
            jit = rng.normal(0, .012 if kind != "thatch" else .07, m)
            lift = rng.uniform(.6, 1.3, m) * T
            tl = np.minimum(LEN, length - v + .1)
            columns = []
            for f, h in ((0, 0), (1 / 3, 1), (2 / 3, 1), (1, 0)):
                u = a + (z - a) * f
                p = corner + np.outer(u, along)
                low = p + np.outer(v + jit, up) + np.outer(lift + ARCH * h, out)
                high = p + np.outer(np.full(m, v + tl), up) + np.outer(.004 + ARCH * h * .7, out)
                skirt = low - np.outer(lift + ARCH * h * .4 + .01, out)
                columns.append(np.stack([low, high, skirt], 1))
            block = np.stack(columns, 1).reshape(m, 12, 3)   # m tiles, 4 columns of (low, high, skirt)
            start = sum(len(b) * 12 for b in tints)
            blocks.append(block)
            tints.append(tint)
            for q in range(3):
                i = start + np.arange(m) * 12 + q * 3
                faces.append(np.stack([i, i + 3, i + 4, i + 1], 1))
                faces.append(np.stack([i + 2, i + 5, i + 3, i], 1))
        v += E
        r += 1
    pts = np.concatenate([b.reshape(-1, 3) for b in blocks])
    col = np.repeat(np.clip(np.concatenate(tints), 0, 1), 12, 0)
    return _obj("roofing", pts, np.concatenate(faces).tolist(), root, tinted("roof", .75 if kind != "slate" else .5, .15), col)


ROOF_KIND = {"tiles": "tiles", "slate": "slate", "thatch": "thatch", "planks": "shingle", "shingle": "shingle"}


def poly(root, verts, faces, mat, name="shape"):
    return _obj(name, verts, faces, root, mat)


def gable_roof(root, width, depth, height, rise, color, kind="tiles", wall=None, seed=1, hip=0.0, at=(0, 0), turn=False):
    """Two slopes laid course by course over a dark deck; walls carry on into the
    gables. hip > 0 slants the ends in by that many metres at the ridge. turn:
    the ridge runs along y."""
    kind = ROOF_KIND.get(kind, "tiles")
    w, d = width / 2, depth / 2
    ax, ay = at

    def P(x, y, z):
        return (ax - y, ay + x, z) if turn else (ax + x, ay + y, z)

    def V(x, y, z):
        return (-y, x, z) if turn else (x, y, z)
    run = math.hypot(d, rise)
    deck = material("#3a3029", 0.95, pattern="plain")
    th = .16 if kind == "thatch" else .06
    hx = w - hip
    ridge = [P(-hx, 0, height + rise), P(hx, 0, height + rise)]
    eave = [P(-w, -d, height), P(w, -d, height), P(w, d, height), P(-w, d, height)]
    poly(root, [*eave, *ridge], [(0, 1, 5, 4), (2, 3, 4, 5), *([(1, 2, 5), (3, 0, 4)] if hip else [])], deck, "deck")
    for side in (-1, 1):
        rows = lambda v: run if v is None else (hip * v / run, width - hip * v / run)
        slope(root, P(side * w, side * d, height + th * .3), V(-side, 0, 0),
              V(0, -side * d / run, rise / run), rows, kind, color, seed + side + 5)
    if hip:
        run2 = math.hypot(hip, rise)
        for side in (-1, 1):
            rows = lambda v: run2 if v is None else (d * v / run2, depth - d * v / run2)
            slope(root, P(side * w, side * -d, height + th * .3), V(0, side, 0), V(-side * hip / run2, 0, rise / run2), rows, kind, color, seed + side + 9)
    cap = {"tiles": .11, "slate": .07, "thatch": .2, "shingle": .08}[kind]
    n = max(2, int(2 * hx / .42))
    rng = np.random.default_rng(seed)
    for i in range(n):
        x = -hx + (i + .5) * 2 * hx / n
        k = rng.uniform(.82, 1.12)
        c = np.clip(_lin(color) * k, 0, 1)
        hexc = "#%02x%02x%02x" % tuple(int(255 * (12.92 * q if q <= .0031308 else 1.055 * q ** (1 / 2.4) - .055)) for q in c)
        part("cyl", (cap, 2 * hx / n * 1.02, cap * .96), P(x, 0, height + rise + cap * .25), material(hexc, .8, pattern="straw" if kind == "thatch" else "plain"), root,
             rot=(90, 0, 0) if turn else (0, 90, 0), name="ridge", segments=10)
    if hip:
        for sx in (-1, 1):
            for sy in (-1, 1):
                a, b = np.array(P(sx * w, sy * d, height)), np.array(P(sx * hx, 0, height + rise))
                _rod(root, a, b, cap * .8, material(color, .8, pattern="plain"))


def _rod(root, a, b, r, mat):
    from iso_foliage import limb
    limb(root, [a, a + (b - a) * .5, b], r, r, mat, 8)


def quoins(root, width, depth, z0, z1, color="#c3b79b", seed=3):
    rng = np.random.default_rng(seed)
    n = int((z1 - z0) / .36)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for i in range(n):
                lx, ly = (.62, .34) if i % 2 else (.34, .62)
                k = rng.uniform(.88, 1.08)
                c = "#%02x%02x%02x" % tuple(int(min(255, int(color[j:j + 2], 16) * k)) for j in (1, 3, 5))
                part("box", (lx, ly, .33), (sx * (width / 2 - lx / 2 + .045), sy * (depth / 2 - ly / 2 + .045), z0 + (i + .5) * (z1 - z0) / n),
                     material(c, .92, pattern="plaster"), root, name="quoin")


def chimney(root, x, y, z0, z1, w=.72, d=.62, pots=2):
    brick = material("#8d5742", .92, pattern="wall", scale=2.6, alt="#b3a48c")
    part("box", (w, d, z1 - z0), (x, y, (z0 + z1) / 2), brick, root, name="chimney")
    part("box", (w + .16, d + .16, .12), (x, y, z1 - .38), brick, root, name="course")
    part("box", (w + .12, d + .12, .14), (x, y, z1 + .02), material("#a99c86", .9, pattern="plaster"), root, name="cap")
    part("box", (w - .1, d - .1, .02), (x, y, z1 + .1), material("#1d1916", 1, pattern="plain"), root, name="soot")
    for i in range(pots):
        px = x + (i - (pots - 1) / 2) * .3
        part("cyl", (.11, .4, .085), (px, y, z1 + .27), material("#a9603f", .85, pattern="plaster"), root, name="pot", segments=12)
        part("cyl", (.07, .02), (px, y, z1 + .475), material("#14110f", 1, pattern="plain"), root, name="mouth", segments=10)


def house(root, width, depth, height, wall, roof, roof_pat="tiles", roof_h=None, plinth="#8f897b",
          wall_pat="plaster", chimneys=(), overhang=.42, hip=0.0, corners=None, bare=None):
    seed = int(width * 31 + depth * 17 + height * 7 + int(wall[1:3], 16))
    rh = roof_h or depth * .55
    if wall_pat == "wall":
        mat = weathered(None, stone=wall)
    elif wall_pat == "planks":
        mat = material(wall, .92, pattern="planks", scale=1.0)
    else:
        mat = weathered(wall, stone="#a3957b", bare=.12 if bare is None else bare)
    part("box", (width + .2, depth + .2, .6), (0, 0, .3), weathered(None, stone=plinth, scale=.9), root, name="plinth")
    w, d = width / 2, depth / 2
    if hip:
        part("box", (width, depth, height - .5), (0, 0, .5 + (height - .5) / 2), mat, root, name="walls")
    else:
        # Walls and gables in one: the gable is wall, not roof.
        v = [(-w, -d, .5), (w, -d, .5), (w, d, .5), (-w, d, .5), (-w, -d, height), (w, -d, height), (w, d, height), (-w, d, height),
             (-w, 0, height + rh * d / (d + overhang)), (w, 0, height + rh * d / (d + overhang))]
        poly(root, v, [(0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 9, 5), (3, 0, 4, 8, 7)], mat, "walls")
    if corners is None:
        corners = wall_pat != "planks" and height > 4
    if corners:
        quoins(root, width, depth, .62, height - .05, "#c8bca1" if wall_pat != "wall" else "#bdb199", seed)
    if wall_pat == "planks":
        for x in np.linspace(-w, w, max(3, int(width / 1.9) + 1)):
            for y in (-d - .03, d + .03):
                part("box", (.18, .1, height - .5), (x, y, .5 + (height - .5) / 2), material("#4c3422", .9, pattern="planks"), root, name="stud")
    gable_roof(root, width + overhang * (2 if hip else 1.5), depth + overhang * 2, height - .02, rh, roof, roof_pat, seed=seed, hip=hip)
    # Rafter tails and a shadow board under the eaves; barge boards on the gables.
    beam = material("#57412e", .9, pattern="planks")
    for y in (-d - overhang * .62, d + overhang * .62):
        part("box", (width + overhang * 1.4, .07, .12), (0, y, height + .03), beam, root, name="eave")
        for x in np.arange(-w + .2, w, .62):
            part("box", (.08, overhang * .8, .1), (x, y * (d + overhang * .3) / (d + overhang * .62), height + .06), beam, root, name="rafter")
    if not hip:
        run = math.hypot(d + overhang, rh)
        a = math.degrees(math.atan2(rh, d + overhang))
        for x in (-w - overhang * .7, w + overhang * .7):
            for s in (-1, 1):
                part("box", (.07, run, .16), (x, s * (d + overhang) / 2, height + rh / 2 - .06), beam, root, rot=(-s * a, 0, 0), name="barge")
    for cx in chimneys:
        cy = .42 if depth > 4.5 else .3
        chimney(root, cx, cy, height + .2, height + rh + .95)
    return rh


GLASS = "#1d262c"


def _window(root, x, y, z, nx, ny, frame, shutters, w=.8, h=1.2):
    """One window in a wall whose outside faces (nx, ny)."""
    tx, ty = -ny, nx            # along the wall

    def box(sw, sd, sh, u, o, dz, mat, name, rot=0):
        size = (sw, sd, sh) if ny else (sd, sw, sh)
        part("box", size, (x + tx * u + nx * o, y + ty * u + ny * o, z + dz), mat, root, rot=(0, 0, rot), name=name)
    stone = material("#cfc4aa", .9, pattern="plaster")
    wood = material(frame, .6, pattern="plain")
    box(w + .3, .06, h + .26, 0, .01, .02, stone, "surround")
    box(w, .05, h, 0, .03, 0, material("#0f1316", .5, pattern="plain"), "reveal")
    box(w - .1, .05, h - .1, 0, .036, 0, material(GLASS, .12, pattern="plain"), "glass")
    for u in (-w / 2 + .03, 0, w / 2 - .03):
        box(.055, .05, h, u, .05, 0, wood, "mullion")
    for dz in (-h / 2 + .03, -h * .14, h * .18, h / 2 - .03):
        box(w, .05, .045, 0, .05, dz, wood, "bar")
    box(w + .42, .2, .09, 0, .09, -h / 2 - .1, stone, "sill")
    if shutters:
        col = material(shutters, .75, pattern="planks", scale=1.4)
        dark = material("#2a2621", .8, pattern="plain")
        for s in (-1, 1):
            u = s * (w / 2 + .15 + .21)
            box(.4, .05, h + .06, u, .05, 0, col, "shutter")
            for dz in (-h * .3, h * .3):
                box(.4, .02, .05, u, .085, dz, dark, "strap")


def windows(root, width, depth, z_rows, count, frame="#e9e4d6", glass=GLASS, shutters=None, gable=1):
    for z in z_rows:
        for sx in (-1, 1):
            for j in range(gable):
                _window(root, sx * width / 2, -depth / 2 + depth * (j + .5) / gable, z, sx, 0, frame, None, w=.7, h=1.05)
        for i in range(count):
            x = -width / 2 + width * (i + .5) / count
            for s in (-1, 1):
                _window(root, x, s * depth / 2, z, 0, s, frame, shutters)


def door(root, x, y, w=1.2, h=2.2, color="#4d3322", front=(0, -1)):
    """A panelled door in a stone surround, with a step and a light over it."""
    nx, ny = front
    if abs(y) < .3 and abs(x) > 1:
        nx, ny = (1 if x > 0 else -1), 0

    def box(sw, sd, sh, u, o, z, mat, name):
        part("box", (sw, sd, sh) if ny else (sd, sw, sh), (x - ny * u + nx * o, y + nx * u + ny * o, z), mat, root, name=name)
    stone = material("#c9bea4", .9, pattern="plaster")
    z0 = .42
    box(w + .36, .16, h + .3, 0, .0, z0 + h / 2 + .1, stone, "doorframe")
    box(w, .1, h, 0, .06, z0 + h / 2, material(color, .7, pattern="planks", scale=1.2), "door")
    box(w, .1, .28, 0, .065, z0 + h - .16, material(GLASS, .15, pattern="plain"), "light")
    dark = material("#211b16", .6, pattern="plain")
    for z in (.45, h - .55):
        box(w * .8, .03, .06, 0, .12, z0 + z, dark, "hinge")
    part("ball", (.045,), (x - ny * w * .33 + nx * .14, y + nx * w * .33 + ny * .14, z0 + h * .45), material("#c4a050", .3, .9, pattern="plain"), root, name="knob")
    box(w + .5, .5, .2, 0, .32, .1, stone, "step")
    box(w + .25, .3, .2, 0, .2, .3, stone, "step")


def ivy(root, x, y, z, w, h, seed=1, face=(0, -1)):
    """Climbing green on a wall: a spreading sheet of leaves from the foot up."""
    rng = np.random.default_rng(seed)
    nx, ny = face
    clumps = []
    for _ in range(26):
        t = rng.random()
        u = rng.normal(0, .22) * w * (.6 + t)
        r = rng.uniform(.2, .42) * (1.15 - t * .5)
        size = (r, .09, r) if ny else (.09, r, r)
        clumps.append((np.array([x - ny * u + nx * .07, y + nx * u + ny * .07, z + t * h]), size))
    leaves(root, rng, clumps, 190, .13, ("#1c3415", "#3f6429", "#7f9c45"), droop=.5, core=False, spread=.9)


def clutter(root, x, y, kind="barrel"):
    wood = material("#7b5a38", .85, pattern="planks")
    iron = material("#3a3835", .5, .6, pattern="plain")
    if kind == "barrel":
        for z, r0, r1 in ((.25, .27, .33), (.65, .33, .27)):
            part("cyl", (r0, .42, r1), (x, y, z), wood, root, name="barrel", segments=14)
        for z in (.1, .45, .8):
            part("cyl", (.315 if z == .45 else .29, .05), (x, y, z), iron, root, name="hoop", segments=14)
    elif kind == "logs":
        rng = np.random.default_rng(4)
        for row in range(4):
            for i in range(6 - row % 2):
                c = ("#8a6a45", "#735536", "#9a7a50")[rng.integers(3)]
                part("cyl", (.1, .62), (x + (i - 2.5 + (row % 2) * .5) * .2, y, .11 + row * .175), material(c, .9, pattern="bark"), root, rot=(90, 0, 0), name="log", segments=8)
    elif kind == "cart":
        part("box", (2.0, 1.0, .08), (x, y, .75), wood, root, rot=(0, 7, 0), name="bed")
        for s in (-1, 1):
            part("box", (2.0, .05, .4), (x, y + s * .5, .97), wood, root, rot=(0, 7, 0), name="side")
            part("box", (1.7, .07, .07), (x + 1.65, y + s * .32, .5), wood, root, rot=(0, 7, 0), name="shaft")
            for k in range(12):
                a = k / 12 * math.tau
                part("box", (.3, .07, .08), (x - .1 + math.cos(a) * .55, y + s * .62, .6 + math.sin(a) * .55), wood, root, rot=(0, -math.degrees(a) + 90, 0), name="rim")
                if k % 2 == 0:
                    part("box", (.52, .04, .05), (x - .1 + math.cos(a) * .27, y + s * .62, .6 + math.sin(a) * .27), wood, root, rot=(0, -math.degrees(a), 0), name="spoke")


def pyramid(root, side, z, rise, kind, color, at=(0, 0), seed=21):
    """A four-sided roof over a square."""
    ax, ay = at
    r = side / 2
    run = math.hypot(r, rise)
    poly(root, [(ax - r, ay - r, z), (ax + r, ay - r, z), (ax + r, ay + r, z), (ax - r, ay + r, z), (ax, ay, z + rise)],
         [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], material("#3a3029", .95, pattern="plain"), "deck")
    for i, (nx, ny) in enumerate(((0, -1), (1, 0), (0, 1), (-1, 0))):
        tx, ty = -ny, nx
        slope(root, (ax + nx * r - tx * r, ay + ny * r - ty * r, z + .03), (tx, ty, 0), (-nx * r / run, -ny * r / run, rise / run),
              lambda v: run if v is None else (r * v / run, side - r * v / run), kind, color, seed + i)
    mat = material(color, .8, pattern="plain")
    top = np.array((ax, ay, z + rise))
    for sx in (-1, 1):
        for sy in (-1, 1):
            _rod(root, np.array((ax + sx * r, ay + sy * r, z)), top, .07, mat)


def cone_roof(root, r, z, rise, kind, color, at=(0, 0), sides=16, tip=.12, seed=31):
    """A round roof laid in narrow bays."""
    ax, ay = at
    part("cyl", (r * .97, rise, tip * .9), (ax, ay, z + rise / 2), material("#4a4030", .95, pattern="plain"), root, name="deck", segments=sides)
    half = r * math.tan(math.pi / sides)
    run = math.hypot(r - tip, rise)
    for i in range(sides):
        a = (i + .5) / sides * math.tau
        n, t = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
        q = lambda v: half * (1 - v / run * (1 - tip / r))
        slope(root, (ax + n[0] * r - t[0] * half, ay + n[1] * r - t[1] * half, z), (t[0], t[1], 0),
              (-n[0] * (r - tip) / run, -n[1] * (r - tip) / run, rise / run),
              lambda v: run if v is None else (half - q(v), half + q(v)), kind, color, seed + i)


def yard(root, rx, ry, at=(0, 0), color="#7d6849"):
    """Trodden earth that frays out into the grass, with straw and wheel dust."""
    m = bpy.data.materials.new("yard")
    m.use_nodes = True
    t = m.node_tree
    N, L = t.nodes.new, t.links.new
    b = t.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 1
    uv = N("ShaderNodeTexCoord").outputs["Object"]
    n = N("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 1.7
    n.inputs["Detail"].default_value = 6
    L(uv, n.inputs["Vector"])
    ln = N("ShaderNodeVectorMath")
    ln.operation = "LENGTH"
    sc = N("ShaderNodeVectorMath")
    sc.operation = "MULTIPLY"
    sc.inputs[1].default_value = (1 / rx, 1 / ry, 0)
    L(uv, sc.inputs[0])
    L(sc.outputs[0], ln.inputs[0])
    add = N("ShaderNodeMath")
    add.operation = "ADD"
    L(ln.outputs["Value"], add.inputs[0])
    L(n.outputs["Factor"], add.inputs[1])
    r = N("ShaderNodeMapRange")
    r.inputs["From Min"].default_value = 1.5
    r.inputs["From Max"].default_value = 1.05
    L(add.outputs[0], r.inputs["Value"])
    L(r.outputs["Result"], b.inputs["Alpha"])
    mix = N("ShaderNodeMixRGB")
    mix.inputs[1].default_value = (*_lin(color) * .75, 1)
    mix.inputs[2].default_value = (*np.clip(_lin(color) * 1.25, 0, 1), 1)
    f = N("ShaderNodeTexNoise")
    f.inputs["Scale"].default_value = 7
    f.inputs["Detail"].default_value = 8
    L(uv, f.inputs["Vector"])
    L(f.outputs["Factor"], mix.inputs[0])
    L(mix.outputs[0], b.inputs["Base Color"])
    k = 1.15
    o = poly(root, [(-rx * k, -ry * k, 0), (rx * k, -ry * k, 0), (rx * k, ry * k, 0), (-rx * k, ry * k, 0)], [(0, 1, 2, 3)], m, "yard")
    o.location = (*at, .012)
