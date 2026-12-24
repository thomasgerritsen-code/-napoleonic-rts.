"""Trees: rendered from 24 sides for the distance, and light meshes for close by.

assets/trees.webp   colour + alpha: per kind 8 columns (round) x 3 rows (height)
assets/trees-n.webp surface direction for the game's own light
assets/leaves.webp  one tuft per kind, used by the near trees
assets/trees.mjs    the near trees
"""
from common import *

KINDS = ['pine', 'cypress', 'oak', 'aleppo', 'dead', 'shrub']
AZ, ELEV, PX = 8, [math.radians(v) for v in (8, 32, 62)], 128
FRAME = 1.24                      # metres of a one metre tree in a frame
rng = np.random.default_rng(4)


def clumps(kind):
    """The crown as [x, y, z, rx, rz] balls of leaves on a tree of height 1."""
    r = np.random.default_rng(KINDS.index(kind) + 20); out = []
    if kind == 'pine':            # umbrella: a wide, flat roof
        for i in range(17):
            a, d = i * 2.4, 0.33 * math.sqrt(i / 17); out.append([d * math.cos(a), d * math.sin(a), 0.84 + 0.05 * r.random() - d * d * 0.55, 0.125 + 0.03 * r.random(), 0.075])
    elif kind == 'cypress':
        for i in range(15):
            t = i / 14; w = 0.115 * math.sin(math.pi * (0.1 + 0.86 * t)) ** 0.7 + 0.012; a = i * 2.4
            out.append([math.cos(a) * w * 0.35, math.sin(a) * w * 0.35, 0.09 + 0.85 * t, w, 0.085])
    elif kind == 'oak':
        for i in range(24):
            z = 1 - 2 * (i + 0.5) / 24; a, w = i * 2.4, math.sqrt(1 - z * z)
            out.append([0.25 * w * math.cos(a), 0.25 * w * math.sin(a), 0.62 + 0.23 * z, 0.13 + 0.04 * r.random(), 0.12])
    elif kind == 'aleppo':        # an irregular, open pine
        for i in range(19):
            t = (i + 0.5) / 19; a, w = i * 2.4 + r.random(), (0.30 * (1 - t) ** 0.7 + 0.03) * (0.7 + 0.5 * r.random())
            out.append([w * math.cos(a), w * math.sin(a), 0.36 + 0.58 * t, 0.085 + 0.05 * (1 - t), 0.065])
    elif kind == 'shrub':
        for i in range(11):
            a, d = i * 2.4, 0.36 * math.sqrt(i / 11); out.append([d * math.cos(a), d * math.sin(a), 0.32 - d * 0.35 + 0.12 * r.random(), 0.19, 0.2])
    return np.array(out)


def tube(a, b, ra, rb, sides):
    a, b = np.array(a, float), np.array(b, float); d = b - a; d /= np.linalg.norm(d)
    u = np.cross(d, [0, 0, 1.0] if abs(d[2]) < 0.9 else [1.0, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u)
    ang = np.arange(sides) / sides * 2 * math.pi; ring = np.cos(ang)[:, None] * u + np.sin(ang)[:, None] * v
    verts = np.vstack([a + ring * ra, b + ring * rb]); i = np.arange(sides); j = (i + 1) % sides
    return verts, np.column_stack([i, j, j + sides, i + sides]), np.vstack([ring, ring])


def wood(kind, sides, fine):
    """Trunk and boughs towards the clumps."""
    r = np.random.default_rng(3); parts = []; shape = 'aleppo' if kind == 'dead' else kind; C = clumps(shape)
    if kind == 'shrub': return parts
    top = {'pine': 0.74, 'cypress': 0.6, 'oak': 0.5, 'aleppo': 0.9}[shape]; base = {'pine': 0.021, 'cypress': 0.016, 'oak': 0.032, 'aleppo': 0.022}[shape]
    path = [np.array([0.012 * math.sin(t * 5), 0.012 * math.cos(t * 4), t * top]) for t in np.linspace(0, 1, 6 if fine else 3)]
    for i in range(len(path) - 1):
        f, g = i / (len(path) - 1), (i + 1) / (len(path) - 1); parts.append(tube(path[i], path[i + 1], base * (1.25 - 0.85 * f), base * (1.25 - 0.85 * g), sides))
    if kind == 'cypress': return parts
    for i, c in enumerate(C):
        if not fine and i % (2 if shape == 'aleppo' else 3): continue
        z = {'pine': 0.5 + 0.22 * r.random(), 'oak': 0.25 + 0.24 * r.random(), 'aleppo': max(0.2, c[2] - 0.08)}[shape]; start = np.array([0, 0, min(z, top)])
        mid = (start + c[:3]) / 2 + [0, 0, -0.03]; parts += [tube(start, mid, 0.0085, 0.006, max(3, sides - 3)), tube(mid, c[:3], 0.006, 0.002, 3)]
        if fine:
            for _ in range(5): e = mid + (c[:3] - mid) * r.random() + r.normal(0, 0.05, 3); parts.append(tube(mid + (c[:3] - mid) * 0.4, e, 0.003, 0.0008, 3))
    return parts


def leaves(C, kind, per, size):
    """Small quads on the clumps, facing out; returns verts, faces, normals, tints."""
    V, N, T = [], [], []
    mid = C[:, :3].mean(0) - [0, 0, 0.08]
    for c in C:
        n = per; d = rng.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]
        rad = 0.62 + 0.42 * rng.random(n) ** 0.6; p = c[:3] + d * rad[:, None] * [c[3], c[3], c[4]]
        out = p - mid; out /= np.linalg.norm(out, axis=1)[:, None]
        nor = d * 0.75 + out * 0.6 + [0, 0, 0.25]; nor /= np.linalg.norm(nor, axis=1)[:, None]
        axis = d + rng.normal(size=(n, 3)) * 0.8 + ([0, 0, 1.4] if kind in ('cypress', 'pine', 'aleppo') else [0, 0, 0]); axis /= np.linalg.norm(axis, axis=1)[:, None]
        side = np.cross(axis, rng.normal(size=(n, 3))); side /= np.linalg.norm(side, axis=1)[:, None]
        long, wide = (1.5, 0.42) if kind in ('pine', 'aleppo') else (1.3, 0.5) if kind == 'cypress' else (1, 0.62)
        s = size * (0.7 + 0.6 * rng.random(n))[:, None]; a, b = axis * s * long, side * s * wide
        V.append(np.stack([p - a, p + b, p + a, p - b], 1).reshape(-1, 3)); N.append(np.repeat(nor, 4, 0))
        shade = np.repeat(np.column_stack([rng.random(n), rng.random(n), np.full(n, rng.random())]), 4, 0); T.append(shade)
    V = np.vstack(V); return V, np.arange(len(V)).reshape(-1, 4), np.vstack(N), np.vstack(T)


LEAF = {'pine': ('#4d6a2a', '#87994a'), 'cypress': ('#2f4a26', '#557040'), 'oak': ('#4a5c2c', '#8d9550'), 'aleppo': ('#5c7436', '#9aa85a'), 'shrub': ('#5f6632', '#a39a58'), 'dead': ('#000000', '#000000')}
BARK = {'pine': '#8a5d43', 'cypress': '#6d5a4a', 'oak': '#6a5a4c', 'aleppo': '#8d7566', 'dead': '#1c1917', 'shrub': '#5a4a3a'}


def material(kind, what):
    """Emission of colour x ambient occlusion, or of the stored direction."""
    m, t, out = nodes(kind + what); a = node(t, 'Attribute', attribute_name='n'); tint = node(t, 'Attribute', attribute_name='tint')
    if what == 'n':
        c = node(t, 'VectorMath', {0: a.outputs['Vector'], 1: (0.5, 0.5, 0.5), 2: (0.5, 0.5, 0.5)}, operation='MULTIPLY_ADD').outputs[0]
    else:
        lo, hi = LEAF[kind]; s = node(t, 'SeparateXYZ', {0: tint.outputs['Vector']})
        leaf = node(t, 'MixRGB', {0: s.outputs[0], 1: (*linear(lo), 1), 2: (*linear(hi), 1)})
        is_wood = node(t, 'Math', {0: s.outputs[1], 1: 1.5}, operation='GREATER_THAN')
        col = node(t, 'MixRGB', {0: is_wood.outputs[0], 1: leaf.outputs[0], 2: (*linear(BARK[kind]), 1)})
        ao = node(t, 'AmbientOcclusion', {'Distance': 0.22, 'Normal': a.outputs['Vector']}, samples=6)
        k = node(t, 'Math', {0: ao.outputs['AO'], 1: 0.85, 2: 0.2}, operation='MULTIPLY_ADD')
        c = node(t, 'MixRGB', {0: 1, 1: col.outputs[0], 2: k.outputs[0]}, blend_type='MULTIPLY').outputs[0]
    t.links.new(node(t, 'Emission', {0: c}).outputs[0], out.inputs[0]); return m


def build(scene, kind, C, per, size, with_wood=True):
    obs = []
    if kind != 'dead': V, F, N, T = leaves(C, kind, per, size); obs.append(mesh_object(scene, 'leaf', V, F, {'n': N, 'tint': T}))
    if with_wood:
        off, V, F, N = 0, [], [], []
        for v, f, n in wood(kind, 8, True): V.append(v); F.append(f + off); N.append(n); off += len(v)
        if V: V, N = np.vstack(V), np.vstack(N); obs.append(mesh_object(scene, 'wood', V, np.vstack(F), {'n': N, 'tint': np.tile([0, 2, 0], (len(V), 1))}))
    return obs


def paint(obs, m):
    for o in obs: o.data.materials.clear(); o.data.materials.append(m)


def atlas():
    W, H = AZ * PX * 2, len(ELEV) * PX * 3; colour, normal = np.zeros((H, W, 4)), np.zeros((H, W, 4))
    for k, kind in enumerate(KINDS):
        s = reset(24, (PX, PX)); cam = camera(s, FRAME)
        obs = build(s, kind, clumps(kind) if kind != 'dead' else None, 2600, 0.0115)
        for what, target in (('c', colour), ('n', normal)):
            paint(obs, material(kind, what)); s.cycles.samples = 40 if what == 'c' else 16
            for e, el in enumerate(ELEV):
                for a in range(AZ):
                    aim(cam, (0, 0, 0.5), a / AZ * 2 * math.pi, el); img = bleed(render(s, 'tree'))
                    y, x = (k // 2 * len(ELEV) + e) * PX, (k % 2 * AZ + a) * PX; target[y:y + PX, x:x + PX] = img
        print('rendered', kind, flush=True)
    colour[..., :3] = srgb(colour[..., :3]); save('trees.webp', colour, 86); save('trees-n.webp', normal[..., :3], 84)


def tufts():
    """One dense tuft per kind on a 256 px tile."""
    img = np.zeros((256, 256 * 4, 4))
    for i, kind in enumerate(['pine', 'cypress', 'oak', 'shrub']):
        s = reset(64, (256, 256)); cam = camera(s, 1.0); r = np.random.default_rng(i)
        C = np.array([[0.27 * math.sqrt(j / 9) * math.cos(j * 2.4), 0.1 * r.normal(), 0.27 * math.sqrt(j / 9) * math.sin(j * 2.4), 0.17, 0.15] for j in range(9)])
        obs = build(s, kind, C, 330, 0.04 if kind != 'cypress' else 0.045, False); paint(obs, material(kind, 'c')); aim(cam, (0, 0, 0), 0, 0)
        img[:, i * 256:(i + 1) * 256] = bleed(render(s, 'tuft'), 40)
    img[..., :3] = srgb(img[..., :3]); save('leaves.webp', img, 86)


def near():
    """Cards with a tuft on them; game axes (x, z up -> y, -y -> z). Colour: r = shade, g = 1 for leaves."""
    out = {}
    for kind in KINDS:
        P, N, U, C, I = [], [], [], [], []; r = np.random.default_rng(9); n0 = 0
        for v, f, n in wood(kind, 5, False):
            P.append(v); N.append(n); U.append(np.zeros((len(v), 2))); b = np.array(linear(BARK[kind])); C.append(np.column_stack([np.tile(srgb(b), (len(v), 1)), np.zeros(len(v))]))
            I += [[a + n0, b_ + n0, c + n0, a + n0, c + n0, d + n0] for a, b_, c, d in f]; n0 += len(v)
        if kind != 'dead':
            cl = clumps(kind); tile = {'pine': 0, 'aleppo': 0, 'cypress': 1, 'oak': 2, 'shrub': 3}[kind]; mid = cl[:, :3].mean(0) - [0, 0, 0.08]; low, high = cl[:, 2].min(), cl[:, 2].max()
            for c in cl:
                for q in range(4 if kind != 'cypress' else 3):
                    d = r.normal(size=3); d[2] = abs(d[2]) * 0.6 + (0.9 if q == 0 else 0.1); d /= np.linalg.norm(d)
                    u = np.cross(d, r.normal(size=3)); u /= np.linalg.norm(u); v = np.cross(d, u)
                    if kind == 'cypress': a = q * 2.1 + r.random(); u, v = np.array([math.cos(a), math.sin(a), 0]), np.array([0, 0, 1.0])
                    size = 1.55 * np.array([c[3], c[3], max(c[4], c[3] * 0.72)]); at = c[:3] + d * [c[3], c[3], c[4]] * 0.25
                    quad = np.array([at + (u * x + v * y) * size for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
                    nor = quad - mid; nor /= np.linalg.norm(nor, axis=1)[:, None]; nor += [0, 0, 0.35]
                    shade = 0.62 + 0.38 * np.clip((quad[:, 2] - low) / (high - low + 1e-3), 0, 1)
                    P.append(quad); N.append(nor); C.append(np.column_stack([shade, shade, shade, np.ones(4)])); e = 0.006
                    U.append(np.array([[(tile + (x * (1 - 2 * e) + e)) / 4, y] for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))])); I.append([n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 3]); n0 += 4
        P, N = np.vstack(P), np.vstack(N); turn = lambda a: np.column_stack([a[:, 0], a[:, 2], -a[:, 1]])
        out[kind] = dict(position=turn(P), normal=turn(N), uv=np.vstack(U), color=np.vstack(C), index=np.array(I))
    pack('trees.mjs', out)


if __name__ == '__main__':
    near(); tufts(); atlas()
