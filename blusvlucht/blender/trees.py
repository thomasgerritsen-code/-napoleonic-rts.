"""Trees: rendered from 24 sides for the distance, and light meshes for close by.

assets/trees.webp   colour + alpha: per kind 8 columns (round) x 3 rows (height)
assets/trees-n.webp surface direction for the game's own light
assets/leaves.webp  one leafy twig per kind, used by the near trees
assets/trees.mjs    the near trees
`python trees.py fine` makes the same at double size for computers (…-fine) and
derives the small pictures of whole trees from the big ones.
`python trees.py atlas pine` renders one kind, `join` puts the kinds together,
`look` makes a quick sheet of the shapes in BLUS_TMP.
"""
from common import *

KINDS = ['pine', 'cypress', 'oak', 'aleppo', 'dead', 'shrub']
FINE = 'fine' in sys.argv; NAME = '-fine' if FINE else ''
AZ, ELEV, PX = 8, [math.radians(v) for v in (8, 32, 62)], 256 if FINE else 128
FRAME = 1.24                      # metres of a one metre tree in a frame
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def crown(kind, r):
    """Points in the room the crown may fill, on a tree of height 1; branches grow towards them."""
    if kind == 'pine':            # umbrella: a wide, shallow dome with a hollow underside
        n = 5200; d, a = 0.40 * np.sqrt(r.random(n)), r.random(n) * 6.283; edge = 0.86 + 0.11 * np.sin(a * 3 + 1) + 0.08 * np.sin(a * 7)
        top = 0.975 - 0.72 * d * d + 0.022 * np.sin(d * 34 + a * 4); z = top - 0.11 * r.random(n)
        P = np.column_stack([d * edge * np.cos(a), d * edge * np.sin(a), z]); gap = np.sin(P[:, 0] * 23 + 1) * np.sin(P[:, 1] * 21 + 2) + 0.5 * np.sin(P[:, 0] * 41) * np.sin(P[:, 1] * 37); return P[gap > -0.45]
    blobs = []                    # the others: a handful of leaf masses with air between them
    if kind == 'oak':
        for i in range(17): z = 1 - 1.75 * (i + 0.5) / 17; w = math.sqrt(max(0, 1 - z * z)); a = i * 2.4 + r.random() * 0.7; q = 0.88 + 0.3 * r.random(); blobs.append([0.28 * w * math.cos(a) * q, 0.28 * w * math.sin(a) * q, 0.63 + 0.27 * z * q, 0.10 + 0.05 * r.random(), 0.075 + 0.03 * r.random()])
    elif kind in ('aleppo', 'dead'):
        for i in range(15): t = (i + 0.4) / 15; a = i * 2.4 + r.random() * 1.3; w = (0.31 * (1 - t) ** 0.65 + 0.02) * (0.6 + 0.6 * r.random()); blobs.append([w * math.cos(a) + 0.05 * t, w * math.sin(a), 0.40 + 0.53 * t + 0.05 * r.normal(), 0.105 + 0.045 * r.random(), 0.05 + 0.025 * r.random()])
    else:
        for i in range(11): a, d = i * 2.4, 0.34 * math.sqrt(i / 11); blobs.append([d * math.cos(a), d * math.sin(a), 0.36 - d * 0.55 + 0.26 * r.random(), 0.12 + 0.05 * r.random(), 0.13])
    out = []
    for b in blobs: d = unit(r.normal(size=(300, 3))); out.append(np.array(b[:3]) + d * (0.45 + 0.55 * r.random((300, 1)) ** 0.5) * [b[3], b[3], b[4]])
    P = np.vstack(out); return P[P[:, 2] > 0.06]


def grow(kind):
    """A skeleton by space colonisation: every tip bends to the free room nearest to it.
    Returns node positions, parents and thickness (as in life: a bough is as thick as its twigs together)."""
    r = np.random.default_rng({'pine': 7, 'cypress': 2, 'oak': 11, 'aleppo': 5, 'dead': 5, 'shrub': 3}[kind]); step = 0.021
    if kind == 'cypress':
        pos, par = [np.array([0, 0, i / 40 * 0.95]) for i in range(41)], [i - 1 for i in range(41)]
        for i in range(230):
            t = 0.05 + 0.90 * ((i + 0.5) / 230) ** 0.92; a = i * 2.39996; w = (0.105 * min(1, t * 7) ** 0.6 * (1 - t) ** 0.85 + 0.004) * (0.72 + 0.42 * r.random()); k = int(max(0, t - 0.09) * 40); last = k
            for f in (0.5, 1): pos.append(np.array([math.cos(a) * w * f, math.sin(a) * w * f, t - 0.07 * (1 - f)])); par.append(last); last = len(pos) - 1
        P, par = np.array(pos), np.array(par)
    else:
        A = crown(kind, r); lean = {'pine': (0.03, 0.02), 'oak': (0.04, -0.02), 'aleppo': (0.045, 0.02), 'dead': (0.045, 0.02), 'shrub': (0, 0)}[kind]; stem = {'pine': 0.50, 'oak': 0.22, 'aleppo': 0.36, 'dead': 0.36, 'shrub': 0.05}[kind]
        m = max(2, round(stem / step)); pos = [np.array([lean[0] * math.sin(i / m * 2.6), lean[1] * math.sin(i / m * 3.6), stem * i / m]) for i in range(m + 1)]; par = [i - 1 for i in range(m + 1)]
        for b in range({'pine': 7, 'oak': 5}.get(kind, 0)):   # the first heavy boughs, spread like the ribs of an umbrella
            a, last = b * 2.4 + r.random() * 0.5, m - (b % 3) * 2 if kind == 'pine' else m - b % 2; q = pos[last]
            for i in range(9 if kind == 'pine' else 6): o = 0.62 + 0.25 * r.random() - 0.03 * i if kind == 'pine' else 0.75; q = q + unit(np.array([math.cos(a) * o, math.sin(a) * o, 0.75 - 0.02 * i]) + r.normal(0, 0.10, 3)) * step; pos.append(q); par.append(last); last = len(pos) - 1
        for _ in range(75):
            Q = np.array(pos); d2 = ((A[:, None] - Q[None]) ** 2).sum(-1); near_ = d2.argmin(1); dist = np.sqrt(d2.min(1)); A = A[dist > 0.030]; near_ = near_[dist > 0.030]
            if len(A) < 12: break
            new = []
            for i in np.unique(near_):
                pull = unit(A[near_ == i] - Q[i]).mean(0); old = Q[i] - Q[par[i]] if par[i] >= 0 else np.array([0, 0, 1.0]); d = unit(unit(pull) + 0.55 * unit(old) + r.normal(0, 0.16, 3)); new.append((i, Q[i] + d * step))
            for i, q in new:
                if ((np.array(pos) - q) ** 2).sum(1).min() > (step * 0.45) ** 2: pos.append(q); par.append(i)
        P, par = np.array(pos), np.array(par)
    thick = np.zeros(len(P)); tip = {'pine': 0.0011, 'cypress': 0.0006, 'oak': 0.0011, 'aleppo': 0.0010, 'dead': 0.0009, 'shrub': 0.0016}[kind]; kids = np.zeros(len(P), int)
    for i in range(len(P) - 1, -1, -1):
        thick[i] = max(thick[i], tip ** 2.25)
        if par[i] >= 0: thick[par[i]] += thick[i]; kids[par[i]] += 1
    thick = thick ** (1 / 2.25); base = {'pine': 0.017, 'cypress': 0.012, 'oak': 0.023, 'aleppo': 0.015, 'dead': 0.015, 'shrub': 0.009}[kind]; big = thick > tip * 1.01; thick[big] = tip + (thick[big] - tip) * (base - tip) / (thick.max() - tip)
    flare = np.exp(-P[:, 2] / 0.022) * (kind != 'shrub'); return P, par, thick * (1 + 0.55 * flare), kids


def wood(tree, sides, least, r=None, twigs=0):
    """Tapering tubes along the skeleton; uv = round the bough, along the bough."""
    P, par, T, kids = tree; parts = []; main = np.full(len(P), -1); n0 = 0
    for i in range(len(P) - 1, 0, -1):
        if main[par[i]] < 0 or T[i] > T[main[par[i]]]: main[par[i]] = i
    starts = [0] + [i for i in range(1, len(P)) if main[par[i]] != i]
    for st in starts:
        chain = [st] if st == 0 else [par[st], st]
        while main[chain[-1]] >= 0: chain.append(main[chain[-1]])
        chain = [c for c in chain if T[c] >= least]; 
        if len(chain) < 2: continue
        if sides < 8 and len(chain) > 4: chain = chain[:1] + chain[2:-1:3] + chain[-1:]      # fewer rings for the game
        q = P[chain]; w = T[chain].copy(); w[0] = min(w[0], w[1] * 1.35); d = unit(np.gradient(q, axis=0)); n = max(3, min(sides, int(3 + w.max() / 0.0022))); ref = np.array([0.31, 0.95, 0.05]); u = unit(np.cross(d, ref)); v = np.cross(d, u)
        ang = np.arange(n + 1) / n * 6.283185; ring = np.cos(ang)[None, :, None] * u[:, None] + np.sin(ang)[None, :, None] * v[:, None]; V = q[:, None] + ring * w[:, None, None]
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]); uv = np.stack(np.broadcast_arrays((ang / 6.283185)[None], along[:, None]), -1)
        a = (np.arange(len(chain) - 1)[:, None] * (n + 1) + np.arange(n)[None]).ravel(); parts.append((V.reshape(-1, 3), np.column_stack([a, a + 1, a + n + 2, a + n + 1]), ring.reshape(-1, 3), uv.reshape(-1, 2)))
    if twigs:                     # bare twigs on burnt trees
        for i in np.flatnonzero(T < 0.0022):
            for _ in range(twigs):
                d = unit(unit(P[i] - P[par[i]]) + r.normal(0, 0.7, 3)); e = P[i] + d * (0.02 + 0.03 * r.random()); u = unit(np.cross(d, r.normal(size=3))) * 0.0009
                parts.append((np.array([P[i] - u, P[i] + u, e + u * 0.3, e - u * 0.3]), np.array([[0, 1, 2, 3]]), np.tile(unit(np.cross(d, u)), (4, 1)), np.zeros((4, 2))))
    return parts


def sprays(kind, tree, count):
    """Where the leafy twigs sit: position, direction, the side they show, size and openness to the sky."""
    P, par, T, kids = tree; r = np.random.default_rng(17); tip = np.flatnonzero((kids == 0) & (P[:, 2] > 0.05)); more = np.flatnonzero((T < 0.0034) & (kids > 0) & (P[:, 2] > 0.05)); pick = np.concatenate([tip, r.permutation(more)])
    Q = P[pick]; own = unit(Q - P[par[pick]]); mid = P[pick].mean(0)
    # Spread them evenly: each next one is the farthest from all before it.
    order = [int(Q[:, 2].argmax())]; far_ = ((Q - Q[order[0]]) ** 2).sum(1)
    while len(order) < min(count, len(Q)): i = int(far_.argmax()); order.append(i); far_ = np.minimum(far_, ((Q - Q[i]) ** 2).sum(1))
    while len(order) < count: order.append(int(r.integers(len(Q))))
    Q, own = Q[order], own[order]; out = unit((Q - mid) * [1, 1, 1.6 if kind == 'pine' else 1]); up = np.array([0, 0, 1.0])
    if kind == 'cypress': axis = unit(up * 1.0 + out * [0.30, 0.30, 0] + r.normal(0, 0.10, (count, 3))); show = unit(Q * [1, 1, 0] + 1e-6)
    elif kind == 'pine': axis = unit(own * 0.5 + out * [0.9, 0.9, 0.2] + up * 0.62 + r.normal(0, 0.42, (count, 3))); show = unit(out * [0.45, 0.45, 0] + up * 0.9)
    else: axis = unit(own * 0.6 + out * 0.6 + up * 0.15 + r.normal(0, 0.5, (count, 3))); show = unit(out + up * 0.45)
    show = show + r.normal(0, 0.38, (count, 3)); show = unit(show - (show * axis).sum(1)[:, None] * axis)
    size = {'pine': 0.118, 'cypress': 0.125, 'oak': 0.120, 'aleppo': 0.108, 'shrub': 0.17}[kind] * (0.75 + 0.5 * r.random(count)) * (np.clip(1.25 - Q[:, 2] * 0.75, 0.5, 1) if kind == 'cypress' else 1)
    d = Q[None] - Q[:, None]; L = np.linalg.norm(d, axis=-1) + 1e-6; above = ((d[..., 2] / L > 0.35) & (L < 0.30)).sum(1) / count; open_ = np.exp(-above * {'pine': 7, 'cypress': 7, 'oak': 7, 'aleppo': 6, 'shrub': 4}[kind])
    return dict(at=Q - axis * size[:, None] * 0.30, axis=axis, show=show, size=size, open=open_, out=out, mid=mid)


def twig(kind, r, dense):
    """One leafy twig of length 1 along +z, about 0.8 wide: needles in brushes, or small leaves.
    Returns quads (n,4,3), their tint 0..1 and the wood as quads."""
    side = 9 if kind != 'cypress' else 16; Q, tint, W = [], [], []; needle = kind in ('pine', 'aleppo', 'cypress')
    stems = [(np.zeros(3), np.array([0, 0, 1.0]), 0.80, 0.010)]
    for i in range(side):
        t = 0.10 + 0.72 * i / (side - 1); a = i * 2.4 + r.random() * 0.8; o = 0.95 if kind != 'cypress' else 0.42; d = unit(np.array([math.cos(a) * o, math.sin(a) * o * 0.75, 0.62 + 0.25 * r.random()])); stems.append((np.array([0, 0, t * 0.86]), d, (0.46 if kind != 'cypress' else 0.36) * (1.08 - 0.55 * t) * (0.8 + 0.4 * r.random()), 0.006))
    for b, d, L, w in stems:
        e = b + d * L; u = unit(np.cross(d, [0.2, 1, 0.1])) * w; v = np.cross(d, u); W += [[b - u, b + u, e + u * 0.4, e - u * 0.4], [b - v, b + v, e + v * 0.4, e - v * 0.4]]
        n = int(dense * L * (3.0 if needle else 2.2)); t = 0.12 + 0.90 * r.random(n) ** 0.72 if kind != 'cypress' else 0.02 + r.random(n)
        p = b + d * (t * L)[:, None]; k = unit(r.normal(size=(n, 3)) * (0.62 if kind != 'cypress' else 0.33) + d * (0.62 if needle else 0.35) + [0, 0, 0.18]); shade = r.random() * 0.35 + 0.65 * r.random(n)
        if needle:
            long = (0.125 if kind != 'cypress' else 0.085) * (0.7 + 0.5 * r.random(n))[:, None]; wide = (0.0052 if kind != 'cypress' else 0.0085) * (520 / dense) ** 0.55; s_ = unit(np.cross(k, r.normal(size=(n, 3)))) * wide; q = p + k * long; Q.append(np.stack([p - s_, p + s_, q + s_ * 0.35, q - s_ * 0.35], 1)); tint.append(shade)
        else:                     # a leaf is two halves folded along the rib
            f = (520 / dense) ** 0.45; long = 0.062 * f * (0.7 + 0.5 * r.random(n))[:, None]; s_ = unit(np.cross(k, r.normal(size=(n, 3)))); lift = np.cross(k, s_) * long * 0.10; p = p + r.normal(0, 0.030, (n, 3)); s_ = s_ * long * 0.27; q = p + k * long
            for g in (1, -1): Q.append(np.stack([p, p + k * long * 0.3 + s_ * g + lift, p + k * long * 0.68 + s_ * g * 0.85 + lift, q], 1)); tint.append(np.clip(shade + g * 0.10, 0, 1))
    return np.vstack(Q), np.concatenate(tint), np.array(W)


# The tints lean to olive and grey: Mediterranean leaves are small, tough and dusty.
LEAF = {'pine': ('#39491f', '#7f8a48'), 'cypress': ('#26361f', '#4f6139'), 'oak': ('#3b4727', '#858a5c'), 'aleppo': ('#46572b', '#949c5a'), 'shrub': ('#4c5230', '#9b9360'), 'dead': ('#000000', '#000000')}
BARK = {'pine': '#6e4a35', 'cypress': '#54483f', 'oak': '#4d443b', 'aleppo': '#655448', 'dead': '#191614', 'shrub': '#443a2f'}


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
        ao = node(t, 'AmbientOcclusion', {'Distance': 0.20, 'Normal': a.outputs['Vector']}, samples=3)
        k = node(t, 'Math', {0: ao.outputs['AO'], 1: 0.95, 2: 0.16}, operation='MULTIPLY_ADD')
        k = node(t, 'Math', {0: k.outputs[0], 1: s.outputs[2]}, operation='MULTIPLY')
        c = node(t, 'MixRGB', {0: 1, 1: col.outputs[0], 2: k.outputs[0]}, blend_type='MULTIPLY').outputs[0]
    t.links.new(node(t, 'Emission', {0: c}).outputs[0], out.inputs[0]); return m


COUNT = {'pine': 520, 'cypress': 330, 'oak': 640, 'aleppo': 470, 'shrub': 230, 'dead': 0}
TILE = {'pine': 0, 'aleppo': 0, 'cypress': 1, 'oak': 2, 'shrub': 3}


def build(scene, kind, dense):
    """The whole tree with every needle, for the pictures."""
    obs = []; tree = grow(kind); r = np.random.default_rng(8)
    if kind != 'dead':
        sp = sprays(kind, tree, COUNT[kind]); kinds = [twig(kind, np.random.default_rng(i), dense) for i in range(5)]; V, N, T = [], [], []
        for i in range(COUNT[kind]):
            q, tint, w = kinds[i % 5]; x, y, z = np.cross(sp['show'][i], sp['axis'][i]), sp['show'][i], sp['axis'][i]; M = np.array([x, y, z]) * sp['size'][i]; v = q.reshape(-1, 3) @ M + sp['at'][i]
            nor = unit(unit(v - sp['mid']) * 0.75 + sp['show'][i] * 0.35 + unit(v - sp['at'][i] - z * sp['size'][i] * 0.4) * 0.45 + [0, 0, 0.2] + np.repeat(r.normal(0, 0.22, (len(q), 3)), 4, 0))
            V.append(v); N.append(nor); T.append(np.repeat(np.column_stack([tint * 0.8 + 0.2 * r.random(), np.zeros(len(q)), np.full(len(q), 0.45 + 0.60 * sp['open'][i])]), 4, 0))
        V = np.vstack(V); obs.append(mesh_object(scene, 'leaf', V, np.arange(len(V)).reshape(-1, 4), {'n': np.vstack(N), 'tint': np.vstack(T)}))
    off, V, F, N, U = 0, [], [], [], []
    for v, f, n, uv in wood(tree, 10, 0, r, 5 if kind == 'dead' else 0): V.append(v); F.append(f + off); N.append(n); U.append(uv); off += len(v)
    V, N, U = np.vstack(V), np.vstack(N), np.vstack(U); rough = 0.80 + 0.25 * np.sin(U[:, 0] * 25 + np.sin(U[:, 1] * 160) * 2) * np.sin(U[:, 1] * 210 + U[:, 0] * 13)
    obs.append(mesh_object(scene, 'wood', V, np.vstack(F), {'n': N, 'tint': np.column_stack([np.zeros(len(V)), np.full(len(V), 2.0), rough])})); return obs


def paint(obs, m):
    for o in obs: o.data.materials.clear(); o.data.materials.append(m)


def look():
    """A quick sheet to judge the shapes by; not part of the game."""
    s0 = []
    for kind in [k for k in KINDS if k in sys.argv] or KINDS:
        s = reset(8, (360, 360)); s.render.use_persistent_data = True; cam = camera(s, FRAME); obs = build(s, kind, 40); row = []
        for el in (0.14, 0.6):
            paint(obs, material(kind, 'c')); aim(cam, (0, 0, 0.5), 0.5, el); c = render(s, 'k' + kind); paint(obs, material(kind, 'n')); n = render(s, 'k' + kind)[..., :3] * 2 - 1
            lit = c[..., :3] * (np.clip((n @ np.array(SUN)) * 0.8 + 0.2, 0, 1)[..., None] * [3.4, 3.0, 2.4] + [0.5, 0.62, 0.8]); row.append(srgb(lit) * c[..., 3:] + (1 - c[..., 3:]) * [0.62, 0.72, 0.82])
        s0.append(np.vstack(row))
    Image.fromarray((np.clip(np.hstack(s0), 0, 1) * 255).astype(np.uint8)).save(os.path.join(TMP, f'look-{kind}.png'))


def atlas():
    """All views of the kinds named on the command line (or all), each kept apart, then put together."""
    mine = [k for k in KINDS if k in sys.argv] or KINDS
    for kind in mine:
        colour, normal = np.zeros((len(ELEV) * PX, AZ * PX, 4)), np.zeros((len(ELEV) * PX, AZ * PX, 4)); s = reset(24, (PX, PX)); s.render.use_persistent_data = True; cam = camera(s, FRAME); obs = build(s, kind, 40)
        for what, target in (('c', colour), ('n', normal)):
            paint(obs, material(kind, what)); s.cycles.samples = 14 if what == 'c' else 8
            for e, el in enumerate(ELEV):
                for a in range(AZ): aim(cam, (0, 0, 0.5), a / AZ * 2 * math.pi, el); target[e * PX:(e + 1) * PX, a * PX:(a + 1) * PX] = bleed(render(s, 'tree' + kind + NAME))
        np.savez(os.path.join(TMP, f'atlas-{kind}{NAME}.npz'), c=colour.astype(np.float32), n=normal.astype(np.float32)); print('rendered', kind, flush=True)
    if len(mine) == len(KINDS): join()


def join():
    """Puts the kinds together, at full size for computers and at half size for the rest."""
    parts = [np.load(os.path.join(TMP, f'atlas-{k}{NAME}.npz')) for k in KINDS]; put = lambda w: np.vstack([np.hstack([parts[i][w], parts[i + 1][w]]) for i in (0, 2, 4)]).astype(float)
    def half(x):
        w = x[..., 3:] * 0.98 + 0.02; q = np.dstack([x[..., :3] * w, w]).reshape(x.shape[0] // 2, 2, x.shape[1] // 2, 2, 4).mean((1, 3)); q[..., :3] /= q[..., 3:]; q[..., 3] = (q[..., 3] - 0.02) / 0.98; return q
    for name, f in ((NAME, lambda x: x), *([('', half)] if FINE else [])):
        colour, normal = f(put('c')), f(put('n')); colour[..., :3] = srgb(colour[..., :3]); save(f'trees{name}.webp', colour, 84); save(f'trees-n{name}.webp', normal[..., :3], 80)


def tufts():
    """One twig per kind, standing on the lower edge of its tile."""
    q = 512 if FINE else 256; img = np.zeros((q, q * 4, 4))
    for i, kind in enumerate(['pine', 'cypress', 'oak', 'shrub']):
        s = reset(48, (q, q)); cam = camera(s, 1.0); Q, tint, W = twig(kind, np.random.default_rng(1), 620 if FINE else 330); n = len(Q); V = Q.reshape(-1, 3); r = np.random.default_rng(2)
        nor = unit(unit(V - [0, 0.15, 0.45]) + [0, -0.8, 0.3]); obs = [mesh_object(s, 'twig', V, np.arange(len(V)).reshape(-1, 4), {'n': nor, 'tint': np.repeat(np.column_stack([tint, np.zeros(n), np.full(n, 1.0)]), 4, 0)})]
        V = W.reshape(-1, 3); obs.append(mesh_object(s, 'wood', V, np.arange(len(V)).reshape(-1, 4), {'n': np.tile([0, -1.0, 0], (len(V), 1)), 'tint': np.tile([0, 2, 0.8], (len(V), 1))}))
        paint(obs, material(kind, 'c')); aim(cam, (0, 0, 0.49), 0, 0); img[:, i * q:(i + 1) * q] = bleed(render(s, 'tuft'), 40)
    img[..., :3] = srgb(img[..., :3]); save(f'leaves{NAME}.webp', img, 86)


def near():
    """The same skeletons, with a picture of a twig on a card for every twig. Colour: rgb = shade or bark, a = 1 for leaves."""
    out = {}
    for kind in KINDS:
        P, N, U, C, I = [], [], [], [], []; n0 = 0; tree = grow(kind); r = np.random.default_rng(9)
        for v, f, n, uv in wood(tree, 7 if FINE else 5, {'dead': 0.0013 if FINE else 0.0021, 'shrub': 0.003}.get(kind, 0.0026 if FINE else 0.0042), r, 1 if kind == 'dead' and FINE else 0):
            P.append(v); N.append(n); U.append(uv); C.append(np.column_stack([np.tile(srgb(np.array(linear(BARK[kind]))), (len(v), 1)), np.zeros(len(v))])); I += [[a + n0, b + n0, c + n0, a + n0, c + n0, d + n0] for a, b, c, d in f]; n0 += len(v)
        if kind != 'dead':
            count = COUNT[kind] if FINE else COUNT[kind] // 4; sp = sprays(kind, tree, count); grow_ = 1.12 if FINE else 1.75
            for i in range(count):
                x, y, z, w = np.cross(sp['show'][i], sp['axis'][i]), sp['show'][i], sp['axis'][i], sp['size'][i] * grow_; at = sp['at'][i] - z * w * (0.0 if FINE else 0.16)
                quad = np.array([at + (x * a + z * b) * w for a, b in ((-0.5, 0), (0.5, 0), (0.5, 1), (-0.5, 1))]); nor = unit(unit(quad - sp['mid']) * 0.8 + y * 0.45 + unit(quad - at - z * w * 0.45) * 0.35 + [0, 0, 0.2]); shade = np.clip(0.42 + 0.62 * sp['open'][i] + np.array([-0.10, -0.10, 0.06, 0.06]), 0, 1) * (0.86 + 0.14 * r.random())
                P.append(quad); N.append(nor); C.append(np.column_stack([shade, shade, shade, np.ones(4)])); e = 0.006; flip = r.random() < 0.5
                U.append(np.array([[(TILE[kind] + ((1 - a if flip else a) * (1 - 2 * e) + e)) / 4, b] for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))])); I.append([n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 3]); n0 += 4
        P, N = np.vstack(P), np.vstack(N); turn = lambda a: np.column_stack([a[:, 0], a[:, 2], -a[:, 1]])
        out[kind] = dict(position=turn(P), normal=turn(N), uv=np.vstack(U), color=np.vstack(C), index=np.array(I))
    pack(f'trees{NAME}.mjs', out)


def grass():
    """Four clumps of dry grass and weeds, 256 px each, for the ground close to the camera."""
    img = np.zeros((256, 1024, 4)); looks = [('#8f8a44', '#d8c27c'), ('#a08a4a', '#e2cc8c'), ('#56662a', '#9aa552'), ('#6a7434', '#c8b86a')]
    for i, (lo, hi) in enumerate(looks):
        s = reset(48, (256, 256)); cam = camera(s, 1.0); aim(cam, (0, 0, 0.5), 0, 0); r = np.random.default_rng(i + 3); V, F, T, n0 = [], [], [], 0
        for b in range(120):
            x, y, a, lean, h = r.normal() * 0.12, r.normal() * 0.12, r.random() * 6.28, 0.1 + 0.34 * r.random(), 0.35 + 0.6 * r.random(); w = 0.007 + 0.006 * r.random(); shade = r.random()
            for k in range(6):
                t = k / 5; c = np.array([x + math.cos(a) * lean * t * t, y + math.sin(a) * lean * t * t, h * (t - 0.12 * t * t)]); q = w * (1 - t) ** 0.6; V += [c + [q, 0, 0], c - [q, 0, 0]]; T += [[0.25 + 0.55 * t * (0.5 + shade)] * 3] * 2
                if k: F.append([n0 + k * 2 - 2, n0 + k * 2 - 1, n0 + k * 2 + 1, n0 + k * 2])
            if i > 1 and b % 9 == 0:                             # seed heads
                for z in range(5): c = np.array([x + math.cos(a) * lean, y + math.sin(a) * lean, h * 0.88 + z * 0.018]); V += [c + [0.012, 0, 0], c + [0, 0, 0.02], c - [0.012, 0, 0], c - [0, 0, 0.02]]; T += [[1, 1, 1]] * 4; m = len(V) - 4; F.append([m, m + 1, m + 2, m + 3])
            n0 = len(V)
        m, t, out = nodes('grass'); at = node(t, 'Attribute', attribute_name='tint'); col = node(t, 'MixRGB', {0: at.outputs['Fac'], 1: (*linear(lo), 1), 2: (*linear(hi), 1)}); t.links.new(node(t, 'Emission', {0: col.outputs[0]}).outputs[0], out.inputs[0])
        mesh_object(s, 'grass', np.array(V), np.array(F), {'tint': np.array(T)}, m); img[:, i * 256:(i + 1) * 256] = bleed(render(s, 'grass'), 40)
    img[..., :3] = srgb(img[..., :3]); save('grass.webp', img, 86)


if __name__ == '__main__':
    for step in [a for a in sys.argv[1:] if a != 'fine' and a not in KINDS] or ['near', 'tufts', 'grass', 'atlas']: globals()[step]()
