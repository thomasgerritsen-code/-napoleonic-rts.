"""The water bomber. Built in the game's axes (x right, y up, nose at -z).

assets/plane.webp  paint; alpha = how glassy the surface is
assets/plane.mjs   fixed parts and moving parts, each around its own hinge
"""
from common import *
from PIL import ImageDraw, ImageFont

TEX = int(os.environ.get('BLUS_TEX', 2048))
HULL, WING, FIN, STAB, NACELLE, FLOAT, METAL, RUBBER, BLADE, SPINNER, PANEL, DARK, LAMP = range(13)
parts = []                        # (group, part number, verts, triangles, pivot)
PIVOT = {'body': (0, 0, 0), 'flapL': (-5.6, 2.12, 1.42), 'flapR': (5.6, 2.12, 1.42), 'aileronL': (-11.4, 2.18, 1.42), 'aileronR': (11.4, 2.18, 1.42),
         'elevator': (0, 4.12, 9.5), 'rudder': (0, 3.4, 9.55), 'blades': (0, 0, 0), 'spinner': (0, 0, 0), 'wheels': (0, 0, 0), 'office': (0, 0, 0)}

# Where a part stands while its paint is baked; the flight deck goes outside, out of the hull's dark.
SHIFT = {'blades': (4.1, 2.12, -4.75), 'spinner': (4.1, 2.12, -4.75), 'office': (0, 18, 0)}


def add(group, kind, verts, tris): parts.append((group, kind, np.asarray(verts, float), np.asarray(tris, int)))


def spline(keys, z):
    """Smooth values between the rows of a table [z, a, b, ...]."""
    K = np.array(keys, float); i = np.clip(np.searchsorted(K[:, 0], z) - 1, 0, len(K) - 2); t = ((z - K[i, 0]) / (K[i + 1, 0] - K[i, 0]))[:, None]
    P = lambda j: K[np.clip(j, 0, len(K) - 1), 1:]
    m = lambda j: (P(j + 1) - P(j - 1)) / np.maximum(K[np.clip(j + 1, 0, len(K) - 1), 0] - K[np.clip(j - 1, 0, len(K) - 1), 0], 1e-6)[:, None]
    d = (K[i + 1, 0] - K[i, 0])[:, None]
    return (2 * t ** 3 - 3 * t * t + 1) * P(i) + (t ** 3 - 2 * t * t + t) * d * m(i) + (3 * t * t - 2 * t ** 3) * P(i + 1) + (t ** 3 - t * t) * d * m(i + 1)


def skin(rings, closed=True, caps=True):
    R = np.array(rings); n, k = R.shape[:2]; V = R.reshape(-1, 3); T = []
    for r in range(n - 1):
        for i in range(k if closed else k - 1): a, b = r * k + i, r * k + (i + 1) % k; T += [[a, b, b + k], [a, b + k, a + k]]
    if caps:
        for r, f in ((0, 1), (n - 1, 0)): c = len(V); V = np.vstack([V, R[r].mean(0)]); T += [[c, r * k + (i + 1) % k, r * k + i] if f else [c, r * k + i, r * k + (i + 1) % k] for i in range(k)]
    return V, np.array(T)


def tube(a, b, r0, r1=None, sides=10):
    a, b = np.array(a, float), np.array(b, float); d = b - a; d /= np.linalg.norm(d); u = np.cross(d, [0, 1.0, 0] if abs(d[1]) < 0.9 else [1.0, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u); r1 = r0 if r1 is None else r1
    w = np.arange(sides) / sides * 2 * math.pi; ring = np.cos(w)[:, None] * u + np.sin(w)[:, None] * v; return skin([a + ring * r0, b + ring * r1])


def box(x0, x1, y0, y1, z0, z1, taper=0):
    r = lambda y, t: [[x0 + t, y, z0 + t], [x1 - t, y, z0 + t], [x1 - t, y, z1 - t], [x0 + t, y, z1 - t]]; return skin([r(y0, 0), r(y1, taper)])


def ball(c, r, squash=(1, 1, 1), n=10):
    a = np.linspace(0.02, math.pi - 0.02, n); w = np.arange(n * 2) / (n * 2) * 2 * math.pi
    return skin([[[c[0] + r * squash[0] * math.sin(p) * math.cos(q), c[1] + r * squash[1] * math.cos(p), c[2] + r * squash[2] * math.sin(p) * math.sin(q)] for q in w] for p in a])


def hull():
    # z, half width, roof, chine, keel, roundness of the upper half
    fore = [[-10.0, 0.1, 0.02, -0.24, -0.34, 2], [-9.8, 0.42, 0.3, -0.34, -0.62, 2.1], [-9.2, 0.82, 0.58, -0.5, -0.98, 2.2], [-8.4, 1.08, 0.82, -0.68, -1.26, 2.4], [-7.62, 1.22, 1.03, -0.8, -1.42, 2.6], [-7.3, 1.26, 1.32, -0.83, -1.46, 2.7],
            [-6.85, 1.29, 1.76, -0.88, -1.5, 2.9], [-6.2, 1.31, 1.97, -0.9, -1.53, 3.2], [-5.2, 1.33, 2.02, -0.93, -1.56, 3.4], [-2.5, 1.34, 2.02, -0.96, -1.6, 3.6], [0.42, 1.34, 2.02, -0.96, -1.6, 3.6]]
    aft = [[0.44, 1.32, 2.02, -0.78, -1.2, 3.6], [2, 1.28, 2.01, -0.6, -1.02, 3.4], [4, 1.12, 1.98, -0.28, -0.66, 3], [6, 0.86, 1.92, 0.12, -0.18, 2.6], [8, 0.55, 1.84, 0.62, 0.42, 2.3], [9.4, 0.3, 1.74, 1.02, 0.9, 2.1], [10.05, 0.12, 1.62, 1.28, 1.22, 2]]
    rings = []
    for keys, zs in ((fore, np.concatenate([np.linspace(-10, -9.2, 7), np.linspace(-9, -5.4, 24), np.linspace(-4.8, 0.42, 9)])), (aft, np.linspace(0.44, 10.05, 24))):
        for z, (w, top, chine, keel, sq) in zip(zs, spline(keys, zs)):
            up = np.linspace(0, math.pi, 33); c, s = np.cos(up), np.sin(up); p = 2 / sq
            roof = np.column_stack([np.sign(c) * np.abs(c) ** p * w, chine + 0.12 + (top - chine - 0.12) * s ** p]); base = [[-w * 1.02, chine], [-w * 0.98, chine - 0.03], [-w * 0.62, chine + (keel - chine) * 0.42], [-w * 0.28, chine + (keel - chine) * 0.78], [0, keel]]
            ring = np.vstack([roof, base, [[-x, y] for x, y in base[-2::-1]]]); rings.append(np.column_stack([ring, np.full(len(ring), z)]))
    add('body', HULL, *skin(rings))


def foil(stations, group, kind, upright=False, c0=0.0, c1=1.0, mirror=True):
    """Stations [span, leading z, trailing z, height, thickness]; c0..c1 = part of the chord."""
    n = 15; t = (1 - np.cos(np.linspace(0, math.pi, n))) / 2; t = t[(t >= c0 - 1e-6) & (t <= c1 + 1e-6)]; t = np.unique(np.concatenate([[c0], t, [c1]]))
    y = lambda u: 5 * (0.2969 * np.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4); rings = []
    for s, lead, trail, h, th in stations:
        z = lead + (trail - lead) * t; o = y(t) * th * 2; top, low = o * 0.62 + 0.004, -o * 0.38 - 0.004; Z, O = np.concatenate([z, z[::-1]]), np.concatenate([top, low[::-1]])
        rings.append(np.column_stack([O, np.full(len(Z), s), Z]) if upright else np.column_stack([np.full(len(Z), s), h + O, Z]))
    V, T = skin(rings); add(group, kind, V, T if not upright else T[:, ::-1])


def build():
    hull(); lerp = lambda s: [1.7 if abs(s) < 11.5 else 1.7 - (abs(s) - 11.5) * 0.07, 0.36 - 0.12 * abs(s) / 14.3]
    span = lambda a, b, n: np.linspace(a, b, n)
    row = lambda s: [s, -1.75 + max(0, abs(s) - 11.5) * 0.05, 1.75 - max(0, abs(s) - 11.5) * 0.07, 2.2, 0.38 - 0.13 * abs(s) / 14.3]
    cut = 0.9                     # share of the chord that is fixed where a flap or aileron follows
    foil([row(s) for s in span(-1.8, 1.8, 3)], 'body', WING)
    for g, sgn in (('L', -1), ('R', 1)):
        for a, b, c in ((1.8, 9.5, cut), (9.5, 13.3, cut), (13.3, 14.3, 1)): foil([row(sgn * s) for s in (span(a, b, 5) if sgn > 0 else span(b, a, 5))], 'body', WING, c1=c)
        wide = lambda s, e: [s, row(s)[1], row(s)[2] + e, 2.2, row(s)[4]]
        foil([wide(sgn * s, 0.62) for s in sorted((1.86, 5.6, 9.42), key=lambda v: v * sgn)], 'flap' + g, WING, c0=0.79); foil([wide(sgn * s, 0.4) for s in sorted((9.5, 11.4, 13.24), key=lambda v: v * sgn)], 'aileron' + g, WING, c0=0.82)
        # Turned up tip, float on two struts, flap tracks.
        foil([[2.1, -1.2, 1.35, 0, 0.12], [3.3, 0.1, 1.5, 0, 0.07]], 'body', FIN, True); g_, k, V, T = parts[-1]; parts[-1] = (g_, WING, V + [sgn * 14.3, 0, 0], T)
        keys = [[-1.9, 0.05, 0.1, -0.06], [-1.4, 0.24, 0.26, -0.24], [-0.4, 0.36, 0.34, -0.4], [0.5, 0.35, 0.32, -0.36], [0.55, 0.33, 0.32, -0.24], [1.5, 0.17, 0.24, -0.06], [2, 0.04, 0.17, 0.08]]; zs = np.linspace(-1.9, 2, 18); w = np.arange(16) / 16 * 2 * math.pi
        add('body', FLOAT, *skin([[[sgn * 12 + a * math.cos(q), 0.35 + (t + b) / 2 + (t - b) / 2 * math.sin(q), z - 0.2] for q in w] for z, (a, t, b) in zip(zs, spline(keys, zs))]))
        for z in (-0.75, 0.55): foil([[0.55, z - 0.2, z + 0.2, 0, 0.07], [2.1, z - 0.2, z + 0.2, 0, 0.07]], 'body', FLOAT, True); g_, k, V, T = parts[-1]; parts[-1] = (g_, k, V + [sgn * 12, 0, 0], T)
        for x in (2.9, 6.6, 9.1, 11.4): add('body', WING, *ball((sgn * x, 1.98, 1.35), 0.1, (0.7, 1, 6), 6))
        # Engine: cowling, intake, exhausts.
        keys = [[-4.55, 0.33, 0.36, -0.36], [-4.35, 0.46, 0.46, -0.54], [-3.7, 0.56, 0.54, -0.72], [-2.4, 0.61, 0.56, -0.74], [-0.8, 0.58, 0.5, -0.62], [0.8, 0.44, 0.38, -0.42], [2.3, 0.16, 0.2, -0.05], [2.7, 0.03, 0.1, 0.05]]; zs = np.linspace(-4.55, 2.7, 26); w = np.arange(24) / 24 * 2 * math.pi
        sq = lambda v: np.sign(v) * abs(v) ** 0.8
        add('body', NACELLE, *skin([[[sgn * 4.1 + a * sq(math.cos(q)), 2.12 + (t + b) / 2 + (t - b) / 2 * sq(math.sin(q)), z] for q in w] for z, (a, t, b) in zip(zs, spline(keys, zs))]))
        add('body', DARK, *ball((sgn * 4.1, 1.52, -4.36), 0.23, (1.25, 0.72, 0.5), 8))
        for k in (-1, 1): add('body', METAL, *tube((sgn * 4.1 + k * 0.5, 2.0, -3.15), (sgn * 4.1 + k * 0.74, 1.86, -2.35), 0.13, 0.15, 12)); add('body', DARK, *ball((sgn * 4.1 + k * 0.742, 1.858, -2.345), 0.125, (0.6, 0.8, 0.5), 6))
        add('body', LAMP, *ball((sgn * 14.33, 2.22, -0.9), 0.07, (1, 1, 2.2), 6))
        foil([[3.2, 8.35, 9.3, 0, 0.06], [4.15, 8.2, 9.35, 0, 0.08], [5.0, 8.5, 9.3, 0, 0.05]], 'body', FIN, True); g_, k, V, T = parts[-1]; parts[-1] = (g_, STAB, V + [sgn * 3.6, 0, 0], T)
        add('body', HULL, *ball((sgn * 1.32, -0.42, 0.6), 0.5, (0.42, 0.75, 2.1), 10))                       # wheel fairing
        add('body', METAL, *tube((sgn * 0.42, -1.46, -0.35), (sgn * 0.42, -1.64, -0.05), 0.07, 0.1, 8))          # scoop probes
    # Fin with a fillet, tailplane, fixed parts ahead of the hinges.
    foil([[1.5, 4.6, 9.75, 0, 0.16], [2.0, 6.0, 9.75, 0, 0.2], [2.6, 6.75, 9.75, 0, 0.2], [5.6, 8.0, 9.98, 0, 0.13], [6.05, 8.4, 10.0, 0, 0.09]], 'body', FIN, True, c1=0.93); foil([[1.95, 6.0, 10.5, 0, 0.2], [2.6, 6.75, 10.5, 0, 0.2], [5.55, 8.0, 10.6, 0, 0.13]], 'rudder', FIN, True, c0=0.79)
    foil([[-5.5, 8.25, 9.6, 4.12, 0.1], [-3, 7.95, 9.7, 4.12, 0.15], [0, 7.65, 9.75, 4.12, 0.18], [3, 7.95, 9.7, 4.12, 0.15], [5.5, 8.25, 9.6, 4.12, 0.1]], 'body', STAB, c1=0.9)
    for a, b in ((-5.2, -0.22), (0.22, 5.2)): foil([[a, 8.05 if a < -1 else 7.7, 10.2, 4.12, 0.12], [b, 7.7 if a < -1 else 8.05, 10.2, 4.12, 0.12]], 'elevator', STAB, c0=0.72)
    add('body', FIN, *ball((0, 4.12, 8.9), 0.2, (0.8, 0.9, 5.2), 8)); add('body', LAMP, *ball((0, 6.08, 9.5), 0.07, (1, 1, 1.6), 6))
    for z, h in ((-4.6, 0.5), (3.2, 0.42)): foil([[2.0, z, z + 0.42, 0, 0.05], [2.0 + h, z + 0.22, z + 0.42, 0, 0.03]], 'body', FIN, True); parts[-1] = (parts[-1][0], METAL, *parts[-1][2:])
    add('body', METAL, *tube((-0.7, 0.42, -9.55), (-0.7, 0.42, -10.2), 0.02, sides=6)); add('body', METAL, *tube((0, 2.02, -6.0), (0, 5.9, 8.2), 0.012, sides=4))
    for s in (-1, 1): add('body', METAL, *tube((s * 0.42, 1.12, -7.66), (s * 0.7, 1.62, -7.08), 0.018, sides=5))         # wipers
    # Propeller: four twisted blades, spinner.
    for q in range(4):
        rings = []
        for u in np.linspace(0, 1, 9):
            r = 0.26 + 1.74 * u; c = (0.09 + 0.13 * math.sin(math.pi * min(1, u * 0.85 + 0.12)) ** 0.8) * (1 if u < 1 else 0.6); a = math.radians(62 - 42 * u); w = np.arange(10) / 10 * 2 * math.pi
            rings.append([[math.cos(p) * c * math.cos(a) - math.sin(p) * 0.022 * math.sin(a), r, math.cos(p) * c * math.sin(a) + math.sin(p) * 0.022 * math.cos(a)] for p in w])
        V, T = skin(rings); k = q * math.pi / 2; add('blades', BLADE, np.column_stack([V[:, 0] * math.cos(k) - V[:, 1] * math.sin(k), V[:, 0] * math.sin(k) + V[:, 1] * math.cos(k), V[:, 2]]), T)
    w = np.arange(20) / 20 * 2 * math.pi; add('spinner', SPINNER, *skin([[[r * math.cos(q), r * math.sin(q), z] for q in w] for z, r in ((-0.72, 0.02), (-0.66, 0.1), (-0.5, 0.19), (-0.25, 0.28), (0, 0.33), (0.14, 0.33))]))
    # Wheels.
    for x, z, r in ((-1.75, 0.6, 0.5), (1.75, 0.6, 0.5), (-0.17, -7.2, 0.36), (0.17, -7.2, 0.36)):
        prof = [(-0.16, 0.45), (-0.17, 0.72), (-0.13, 0.94), (-0.05, 1), (0.05, 1), (0.13, 0.94), (0.17, 0.72), (0.16, 0.45)]; w = np.arange(20) / 20 * 2 * math.pi; y = -2.3 + r
        add('wheels', RUBBER, *skin([[[x + dx, y + r * k * math.cos(q), z + r * k * math.sin(q)] for q in w] for dx, k in prof])); add('wheels', METAL, *tube((x - 0.12, y, z), (x + 0.12, y, z), r * 0.45, sides=14)); add('wheels', METAL, *tube((x * 0.92, y, z), (x * 0.62, -0.5, z), 0.07, sides=8))
    # Flight deck, seen from inside.
    O = lambda k, m: add('office', k, *m)
    O(PANEL, box(-1.18, 1.18, 0.1, 0.86, -8.02, -7.96)); O(DARK, box(-1.24, 1.24, 0.82, 0.88, -8.35, -7.72, 0.02)); O(DARK, box(-0.24, 0.24, -0.3, 0.42, -7.98, -7.1, 0.03))
    for x in (-1.3, -0.42, 0.42, 1.3): O(DARK, tube((x * 1.02, 0.9, -8.32), (x * 0.86, 2.0, -7.62), 0.045, 0.045, 8))
    O(DARK, box(-1.3, 1.3, 1.93, 2.1, -7.8, -6.4, 0.02)); O(DARK, tube((-1.36, 0.92, -8.3), (1.36, 0.92, -8.3), 0.05)); O(DARK, tube((-1.2, 1.98, -7.62), (1.2, 1.98, -7.62), 0.06))
    for s in (-1, 1):
        O(DARK, tube((s * 1.33, 0.86, -8.3), (s * 1.33, 0.86, -5.6), 0.07)); O(DARK, tube((s * 1.3, 0.86, -6.75), (s * 1.12, 2.0, -6.75), 0.05)); O(DARK, box(s * 1.3 - 0.06, s * 1.3 + 0.06, -0.3, 0.86, -8.2, -5.6))
        O(METAL, tube((s * 0.62, 0.05, -7.55), (s * 0.62, 0.62, -7.62), 0.035)); yoke = [(-0.17, 0.2), (-0.19, 0.02), (-0.1, -0.05), (0.1, -0.05), (0.19, 0.02), (0.17, 0.2)]
        for a, b in zip(yoke, yoke[1:]): O(DARK, tube((s * 0.62 + a[0], 0.66 + a[1], -7.58), (s * 0.62 + b[0], 0.66 + b[1], -7.58), 0.022, sides=7))
    for x, c in ((-0.1, 0), (-0.03, 0), (0.05, 1), (0.12, 1)): O(METAL, tube((x, 1.92, -7.3), (x, 1.66, -7.42), 0.012, sides=6)); O(SPINNER if c else DARK, ball((x, 1.65, -7.43), 0.032, n=6))
    keys = [[-10.0, 0.1, 0.02], [-9.8, 0.42, 0.3], [-9.2, 0.82, 0.58], [-8.4, 1.08, 0.82]]; zs = np.linspace(-10, -8.4, 9)
    add('office', HULL, *skin([[[w * math.cos(q), t * math.sin(q) ** 0.8 - 0.02, z] for q in np.linspace(0, math.pi, 20)] for z, (w, t) in zip(zs, spline(keys, zs))], False, False))


def lay_out():
    """All parts in one mesh, unwrapped onto one picture; returns arrays per corner."""
    s = reset(1, (64, 64)); V, T, K, off = [], [], [], 0
    for g, k, v, t in parts: V.append(v + SHIFT.get(g, (0, 0, 0))); T.append(t + off); K += [k] * len(t); off += len(v)
    V, T = np.vstack(V), np.vstack(T); ob = mesh_object(s, 'plane', np.column_stack([V[:, 0], -V[:, 2], V[:, 1]]), T); me = ob.data; me.uv_layers.new(name='uv')
    me.attributes.new('part', 'FLOAT', 'FACE').data.foreach_set('value', np.array(K, np.float32)); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False) if False else None
    bpy.ops.uv.smart_project(angle_limit=math.radians(52), island_margin=0.0022, area_weight=0.6); bpy.ops.object.mode_set(mode='OBJECT')
    me.polygons.foreach_set('use_smooth', np.ones(len(T), bool)); me.set_sharp_from_angle(angle=math.radians(38))
    return s, ob, V, T, np.array(K)


def bake(s, ob, what, samples):
    img = bpy.data.images.new(what, TEX, TEX, float_buffer=True, alpha=True); img.colorspace_settings.name = 'Non-Color'; m, t, out = nodes(what)
    if what == 'pos': c = node(t, 'TexCoord').outputs['Object']; c = node(t, 'VectorMath', {0: c, 1: (0.02, 0.02, 0.02), 2: (0.5, 0.5, 0.5)}, operation='MULTIPLY_ADD').outputs[0]
    elif what == 'part': c = node(t, 'Attribute', attribute_name='part').outputs['Fac']; c = node(t, 'Math', {0: c, 1: 0.05, 2: 0.05}, operation='MULTIPLY_ADD').outputs[0]
    elif what == 'nor': c = node(t, 'VectorMath', {0: node(t, 'NewGeometry').outputs['Normal'], 1: (0.5, 0.5, 0.5), 2: (0.5, 0.5, 0.5)}, operation='MULTIPLY_ADD').outputs[0]
    else: c = node(t, 'AmbientOcclusion', {'Distance': 1.3}, samples=8).outputs['AO']
    t.links.new(node(t, 'Emission', {0: c}).outputs[0], out.inputs[0]); target = t.nodes.new('ShaderNodeTexImage'); target.image = img; t.nodes.active = target
    ob.data.materials.clear(); ob.data.materials.append(m); s.cycles.samples = samples; bpy.ops.object.bake(type='EMIT', margin=6, margin_type='EXTEND')
    a = np.empty(TEX * TEX * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(TEX, TEX, 4)[::-1]


def lettering(text, w, h, size):
    im = Image.new('L', (w, h)); f = ImageFont.truetype(os.path.join(TMP, 'font.ttf'), size); ImageDraw.Draw(im).text((w / 2, h / 2), text, 255, f, anchor='mm'); return np.asarray(im, np.float32) / 255


def stamp(im, u, v):
    h, w = im.shape; ok = (u > 0) & (u < 1) & (v > 0) & (v < 1); return np.where(ok, im[(np.clip(v, 0, 0.999) * h).astype(int), (np.clip(u, 0, 0.999) * w).astype(int)], 0)


def paint(pos, part, nor, ao):
    p = (pos[..., :3] - 0.5) * 50; x, y, z = p[..., 0], p[..., 2], -p[..., 1]; inside = y > 12; y = np.where(inside, y - 18, y); k = np.round(part[..., 0] * 20 - 1).astype(int); up = nor[..., 2] * 2 - 1; out_x = nor[..., 0] * 2 - 1
    C = lambda c: np.array(linear(c), np.float32); Y, R, W_, G, D, S_ = C('#ffc400'), C('#c9170f'), C('#f4efe2'), C('#0d1a22'), C('#1d1f22'), C('#8f979c')
    c = np.broadcast_to(Y, (*x.shape, 3)).copy(); gloss = np.full(x.shape, 0.15, np.float32); ax = np.abs(x)
    put = lambda col, m: np.copyto(c, c * (1 - m[..., None]) + col * m[..., None]); on = lambda m: m.astype(np.float32)
    rng = np.random.default_rng(1); small = Image.fromarray((rng.random((96, 96)) * 255).astype(np.uint8)); blur = np.asarray(small.resize((TEX, TEX), Image.BICUBIC), np.float32) / 255
    grain = lambda a, b: np.sin(a * 7.1 + 3 * np.sin(b * 2.3)) * 0.25 + np.sin(b * 11.3 + a * 3.7) * 0.25 + 0.5
    hullm = k == HULL; sweep = np.where(z > 3.5, (z - 3.5) * 0.36, 0); low = y < -0.32 + sweep + 0.05 * np.sin(z * 0.3)
    put(W_, on(hullm & (y < -0.14 + sweep))); put(R, on(hullm & low)); put(C('#24282b'), on(hullm & (z < -7.7) & (y > 0.3) & (ax < 0.62 + (z + 9.5) * 0.12)))
    # Windows of the flight deck and cabin, with frames.
    wind = hullm & (z > -7.68) & (z < -6.95) & (y > 1.08) & (y < 1.80) & (ax < 1.2); post = (np.abs(ax - 0.42) < 0.035) | (ax < 0.03) | (np.abs(y - 1.1) < 0.03)
    sidew = hullm & (z > -6.98) & (z < -5.45) & (y > 0.95 + (z + 7) * 0.02) & (y < 1.62) & (ax > 0.9) & ~((np.abs(z + 6.2) < 0.035)); glass = (wind & ~post) | sidew
    for wz in (-4.2, -2.7, 2.6, 4.0): glass |= hullm & (ax > 0.7) & (((z - wz) / 0.27) ** 4 + ((y - 0.95) / 0.33) ** 4 < 1)
    ring = np.zeros(x.shape, bool)
    for wz in (-4.2, -2.7, 2.6, 4.0): q = ((z - wz) / 0.27) ** 4 + ((y - 0.95) / 0.33) ** 4; ring |= hullm & (ax > 0.7) & (q >= 1) & (q < 1.7)
    put(S_, on(ring)); put(C('#3a3f42'), on(wind & post)); put(G * (0.7 + 0.9 * np.clip((y - 0.9)[..., None], 0, 1)), on(glass)); gloss[glass] = 1
    wing = (k == WING) & (ax > 1.9); put(R, on(wing & (ax > 10.9))); put(W_, on(wing & (ax > 10.55) & (ax < 10.9))); put(D, on((k == WING) & (np.abs(ax - 2.15) < 0.28) & (up > 0.3) & (z > -1.3) & (z < 1.1)) * 0.75)
    fin = (k == FIN) | (k == STAB); put(R, on((k == FIN) & (y < 5.0) & (y > 0))); put(W_, on((k == FIN) & (np.abs(y - 5.02) < 0.09))); put(R, on((k == STAB) & (ax > 4.2) & (np.abs(y - 4.12) < 0.35))); put(R, on((k == STAB) & (np.abs(y - 4.12) >= 0.35)))
    nac = k == NACELLE; put(R, on(nac & (z < -3.75))); put(W_, on(nac & (z > -3.75) & (z < -3.6))); put(R, on((k == FLOAT) & (y < 0.33)))
    for a, col in ((METAL, S_), (RUBBER, C('#17181a')), (BLADE, C('#202326')), (SPINNER, R), (DARK, C('#15191c')), (PANEL, C('#23292d')), (LAMP, W_)): put(col, on(k == a))
    put(C('#565f63'), on((k == DARK) & inside)); put(C('#2f3639'), on((k == DARK) & inside & (y > 0.7) & (y < 0.9) & (z < -7.6)))
    r = np.hypot(x - 4.1, y - 2.12); put(Y, on((k == BLADE) & (r > 1.72))); put(C('#ff2a18'), on((k == LAMP) & (x < -1))); put(C('#18e06a'), on((k == LAMP) & (x > 1))); gloss[k == LAMP] = 0.8; gloss[(k == RUBBER) | (k == DARK) | (k == PANEL)] = 0
    # Names and numbers (made up).
    name, no = lettering('BLUSVLUCHT', 1400, 200, 170), lettering('27', 400, 400, 330); side = np.where(x < 0, -1, 1)
    put(C('#1b2b3a'), stamp(name, 0.5 - side * (z + 1.0) / 5.6, 0.5 - (y - 0.36) / 0.8) * on(hullm & (ax > 0.8))); put(W_, stamp(no, 0.5 - side * (z - 9.0) / 1.7, 0.5 - (y - 2.95) / 1.7) * on((k == FIN) & (np.abs(x) < 0.3)))
    put(W_, stamp(no, 0.5 + (x + 12.4) / 2.3, 0.5 + (z - 0) / 2.3) * on((k == WING) & (up > 0.3))); put(W_, stamp(no, 0.5 + (x - 12.4) / 2.3, 0.5 + z / 2.3) * on((k == WING) & (up < -0.3)))
    # Seams, hatches and rivets.
    seam = np.zeros(x.shape, np.float32); line = lambda v, step, w: np.abs((v / step + 0.5) % 1 - 0.5) * step < w
    skinm = hullm | nac; seam = np.maximum(seam, on(skinm & line(z + 0.2, 1.18, 0.009))); seam = np.maximum(seam, on(hullm & (line(y - 0.1, 0.78, 0.008))) * 0.8)
    seam = np.maximum(seam, on((k == WING) & (line(ax, 1.42, 0.009) | line(z + 0.4, 0.92, 0.008)))); seam = np.maximum(seam, on(((k == FIN) & (line(y, 0.86, 0.008) | line(z, 0.7, 0.007))) | ((k == STAB) & line(ax, 0.8, 0.008))))
    door = lambda zc, yc, w, h: on(hullm & (ax > 0.8) & (np.maximum(np.abs(z - zc) / w, np.abs(y - yc) / h) < 1) & (np.maximum(np.abs(z - zc) - w + 0.02, np.abs(y - yc) - h + 0.02) > 0)); seam = np.maximum(seam, door(1.45, 0.75, 0.42, 0.75)); seam = np.maximum(seam, door(-5.0, 0.55, 0.3, 0.62))
    seam *= on(~glass); c *= (1 - 0.62 * seam)[..., None]
    rivet = on((skinm & line(z + 0.2 + 0.045, 1.18, 0.012) & line(y, 0.075, 0.012)) | ((k == WING) & line(ax + 0.045, 1.42, 0.012) & line(z, 0.075, 0.012))); c *= (1 - 0.22 * rivet * ~glass)[..., None]
    # Weather: soot behind the exhausts, stains along the waterline, faded paint.
    soot = np.exp(-(((ax - 4.1) ** 2 - 0.45) / 0.5) ** 2) * np.clip((z + 2.5) / 0.5, 0, 1) * np.clip(1.25 - (z + 2.5) / 4.8, 0, 1) * (np.abs(y - 1.9) < 0.75) * ((k == WING) & (up < 0.2) | nac); put(C('#1b1815'), np.clip(soot * (0.55 + 0.4 * blur), 0, 0.8))
    stain = hullm * np.clip((0.25 - y) * 0.9, 0, 1) * (0.12 + 0.4 * np.clip(np.sin(z * 23 + 4 * np.sin(z * 3.1)) * 0.5 + blur - 0.45, 0, 1)); put(C('#5d5648'), np.clip(stain, 0, 0.5)); c *= (0.9 + 0.16 * blur)[..., None]
    dust = np.clip(0.5 - ao[..., 0], 0, 0.5); put(C('#6b5c40'), dust * 0.7 * on(k < METAL))
    if (k == PANEL).any(): dials(c, x, y, k == PANEL, put, on)
    shade = 0.30 + 0.70 * np.clip(ao[..., 0], 0, 1) ** 0.9; return np.dstack([srgb(c * shade[..., None]), gloss])


def dials(c, x, y, m, put, on):
    for cx in (-0.62, 0.62):
        for i in range(3):
            for j in range(2):
                dx, dy = (x - cx - (i - 1) * 0.25) / 0.108, (y - 0.64 + j * 0.25) / 0.108; r = np.hypot(dx, dy); a = np.arctan2(dx, dy); disc = m & (r < 1)
                put(np.array(linear('#0a0d10')), on(disc)); put(np.array(linear('#8a9196')), on(m & (r > 0.95) & (r < 1.1)))
                if i == 1 and j == 0: put(np.array(linear('#3d8fd0')), on(disc & (r < 0.86) & (dy > 0.02))); put(np.array(linear('#7a4f2a')), on(disc & (r < 0.86) & (dy < -0.02)))
                else: put(np.array(linear('#e9e4d4')), on(disc & (r > 0.74) & (r < 0.92) & (np.abs((a / (math.pi / 6) + 0.5) % 1 - 0.5) < 0.1))); w = i * 1.9 + j * 2.6 + cx; put(np.array(linear('#ffd23a')), on(disc & (r < 0.72) & (np.abs(dx * math.cos(w) - dy * math.sin(w)) < 0.06) & (dx * math.sin(w) + dy * math.cos(w) > -0.1)))
    for i in range(4):
        for j in range(3): q = np.maximum(np.abs(x - (i - 1.5) * 0.1) / 0.036, np.abs(y - 0.74 + j * 0.13) / 0.05); put(np.array(linear(('#1c6f4a', '#0b0e10', '#9a6a12')[(i + j) % 3])), on(m & (q < 1)))


if __name__ == '__main__':
    from fontTools.ttLib import TTFont
    import glob
    font = TTFont(sorted(glob.glob(os.path.join(HERE, '..', 'fonts', '*700*')) or glob.glob(os.path.join(HERE, '..', 'fonts', '*.woff2')))[0]); font.flavor = None; font.save(os.path.join(TMP, 'font.ttf'))
    build(); s, ob, V, T, K = lay_out(); print(len(T), 'triangles', flush=True)
    maps = [bake(s, ob, w, n) for w, n in (('pos', 1), ('part', 1), ('nor', 1), ('ao', 32))]; save('plane.webp', paint(*maps), 88)
    me = ob.data; uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); uv[:, 1] = 1 - uv[:, 1]; nor = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', nor); nor = nor.reshape(-1, 3); nor = np.column_stack([nor[:, 0], nor[:, 2], -nor[:, 1]])
    out, start = {}, 0; groups = {}
    for g, k, v, t in parts: groups.setdefault(g, []).append(np.arange(start, start + len(t))); start += len(t)
    for g, f in groups.items():
        f = np.concatenate(f); L = (f[:, None] * 3 + np.arange(3)).ravel(); P = V[T[f].ravel()] - np.array(SHIFT.get(g, PIVOT[g])); key = np.round(np.column_stack([P * 1e4, nor[L] * 200, uv[L] * 1e5])).astype(np.int64)
        _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); out[g] = dict(position=P[first], normal=nor[L][first], uv=uv[L][first], index=back.reshape(-1, 3))
    pack('plane.mjs', out)
