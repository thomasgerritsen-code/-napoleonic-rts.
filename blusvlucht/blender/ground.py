"""The island from above, 9 km square.

assets/ground.webp    colour
assets/light.webp     r = sunlight on the slopes with tree shade, g = open sky,
                      b = sunlight without the trees, for burnt land
`python ground.py fine` makes the picture of the land at double size for computers (ground-fine).
assets/detail.webp    close-up grain that repeats: r = grass and litter, g = rock, b = sand
"""
from common import *
import json, subprocess

FINE = 'fine' in sys.argv; NAME = '-fine' if FINE else ''
N = 4096 if FINE else 2048
node_out = os.path.join(TMP, 'world.json')
subprocess.run(['node', os.path.join(HERE, 'world.mjs'), node_out], check=True)
W = json.load(open(node_out)); SIZE, GRID, CELLS = W['SIZE'], W['GRID'], W['CELLS']
H = np.array(W['H'], np.float32).reshape(GRID + 1, GRID + 1); F = np.array(W['forest'], np.float32).reshape(CELLS, CELLS)
sm = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def noise(x, y, seed, period=None):
    """Smooth noise 0..1; with a period it repeats."""
    P = period or 4096; tab = np.random.default_rng(seed).random((P, P) if period else (512, 512), dtype=np.float32); P = tab.shape[0]
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - xi, y - yi; fx, fy = fx * fx * fx * (fx * (fx * 6 - 15) + 10), fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    g = lambda a, b: tab[(yi + b) % P, (xi + a) % P]
    return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy


def fbm(x, y, seed, octaves=5, period=None, ridged=False):
    s, a, n = 0, 0.5, 0
    for i in range(octaves):
        v = noise(x, y, seed + i, period * 2 ** i if period else None); s = s + a * (1 - np.abs(2 * v - 1) if ridged else v); n += a; a *= 0.5
        x, y = (x * 2, y * 2) if period else (x * 2.03 + 11.3, y * 2.03 + 5.1)
    return s / n


def cubic(A, u, v):
    """Smooth lookup in a grid (Catmull-Rom)."""
    n = A.shape[0]; iu, iv = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = u - iu, v - iv
    w = lambda t: ((-t + 2 * t * t - t ** 3) / 2, (2 - 5 * t * t + 3 * t ** 3) / 2, (t + 4 * t * t - 3 * t ** 3) / 2, (t ** 3 - t * t) / 2)
    wu, wv, out = w(fu), w(fv), 0
    for j in range(4):
        for i in range(4): out = out + A[np.clip(iv + j - 1, 0, n - 1), np.clip(iu + i - 1, 0, n - 1)] * wu[i] * wv[j]
    return out


def soft(A, u, v):
    iu, iv = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = sm(0, 1, u - iu), sm(0, 1, v - iv); n = A.shape[0]
    g = lambda a, b: A[np.clip(iv + b, 0, n - 1), np.clip(iu + a, 0, n - 1)]
    return (g(0, 0) * (1 - fu) + g(1, 0) * fu) * (1 - fv) + (g(0, 1) * (1 - fu) + g(1, 1) * fu) * fv


def to_line(x, z, pts):
    """Distance to a polyline."""
    d = np.full(x.shape, 1e9, np.float32)
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        t = np.clip(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1); d = np.minimum(d, np.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)))
    return d


def land(n, rows=slice(None)):
    c = (np.arange(n) + 0.5) / n * SIZE; x, z = np.meshgrid(c, c[rows]); u, v = x / SIZE * GRID, z / SIZE * GRID; x, z = x - SIZE / 2, z - SIZE / 2
    h = cubic(H, u, v); e = SIZE / GRID / 2 / (SIZE / GRID); slope = np.hypot(cubic(H, u + e, v) - cubic(H, u - e, v), cubic(H, u, v + e) - cubic(H, u, v - e)) / 40
    warp = 46 * (fbm(x / 70, z / 70, 3, 3) - 0.5); f = soft(F, (x + warp + SIZE / 2) / SIZE * CELLS - 0.5, (z - warp + SIZE / 2) / SIZE * CELLS - 0.5)
    L, R, V = W['LAKE'], W['RUNWAY'], W['VILLAGE']
    lake = np.hypot((x - L['x']) / L['a'], (z - L['z']) / L['b']) < 1.12; shore = h - np.where(lake, L['level'], 0)
    flat = np.maximum(np.maximum(np.abs(x - R['x']) - R['len'] / 2 - 60, np.abs(z - R['z'] + 40) - 130), 0); field = 1 - sm(0, 160, flat)
    # Relief finer than the 40 m grid: crags and gullies on the slopes.
    crag = sm(0.22, 0.62, slope) * sm(6, 20, shore) * (1 - field)
    wx, wz = x + 60 * fbm(x / 210, z / 210, 40, 3), z + 60 * fbm(x / 210 + 7, z / 210, 41, 3)
    relief = crag * (26 * fbm(wx / 170, wz / 170, 50, 6, ridged=True) - 13) + (1 - crag) * (1 - field) * sm(2, 14, shore) * 2.6 * fbm(x / 34, z / 34, 60, 4)
    return dict(x=x, z=z, h=h, slope=slope, f=np.clip(f, 0, 1), shore=shore, field=field, crag=crag, relief=relief, V=V, R=R)


def colour(g):
    x, z, h, slope, f, shore, V, R = (g[k] for k in ('x', 'z', 'h', 'slope', 'f', 'shore', 'V', 'R')); C = lambda c: np.array(linear(c), np.float32)
    big, mid, fine = fbm(x / 420, z / 420, 70, 4), fbm(x / 60, z / 60, 74, 4), fbm(x / 11, z / 11, 78, 3)
    put = lambda a, c, k: a * (1 - k[..., None]) + c * k[..., None]
    c = put(np.broadcast_to(C('#a98f55'), (*x.shape, 3)), C('#7f8145'), sm(0.38, 0.62, big * 0.6 + mid * 0.4)); c = put(c, C('#c2a86a'), sm(0.5, 0.75, mid) * 0.6); c = put(c, C('#5c6733'), sm(0.52, 0.66, fine * 0.5 + big * 0.5) * 0.6)
    # Farmland on the flat ground round the village and the airfield.
    a = 0.35; px, pz = (x * math.cos(a) + z * math.sin(a)) + 26 * mid, (-x * math.sin(a) + z * math.cos(a)) + 26 * mid; plot = np.floor(px / 118) * 57 + np.floor(pz / 74) * 131; pick = (np.sin(plot * 12.9898) * 43758.5453) % 1
    farm = sm(0.13, 0.07, slope) * sm(9, 14, shore) * sm(0.25, 0.05, f) * np.maximum(sm(900, 520, np.hypot(x - V['x'], z - V['z'])), sm(700, 300, np.maximum(np.abs(x - R['x']) - 750, 0) + np.maximum(np.abs(z - R['z']) - 150, 0)))
    crop = np.select([pick < 0.28, pick < 0.5, pick < 0.68, pick < 0.84], [np.array(k)[None, None] * 1.0 for k in ()] or [np.full(x.shape, i) for i in range(4)], 4).astype(int)
    crops = np.array([linear(k) for k in ('#cfae62', '#8f8a48', '#9c6f48', '#b99a5c', '#75803f')], np.float32)[crop]
    rows = 0.86 + 0.28 * sm(-0.3, 0.3, np.sin(np.where(pick > 0.55, px, pz) * 2 * math.pi / (9 + 4 * pick))); edge = np.minimum(np.abs((px / 118 + 0.5) % 1 - 0.5) * 118, np.abs((pz / 74 + 0.5) % 1 - 0.5) * 74)
    c = put(c, crops * rows[..., None], farm * 0.92); c = put(c, C('#4f5a2c'), farm * sm(6, 3, edge) * 0.8)
    c = put(c, C('#3f4123'), sm(0.1, 0.55, f + (mid - 0.5) * 0.5) * 0.88); c = put(c, C('#7a5f3c'), sm(0.1, 0.55, f) * sm(0.55, 0.75, fine) * 0.5)
    layers = 0.6 * fbm((h + g['relief'] * 1.6 + 60 * mid) / 17, x / 900, 90, 3) + 0.4 * mid; stone = C('#a5937d') * (0.72 + 0.42 * layers[..., None]) * (0.8 + 0.4 * fine[..., None])
    c = put(c, stone, sm(0.36, 0.7, slope + (mid - 0.5) * 0.35 + (fine - 0.5) * 0.2)); c = put(c, C('#c5b7a4'), sm(320, 450, h + 90 * (mid - 0.5)) * 0.75)
    c = put(c, C('#dcc594') * (0.93 + 0.14 * fine[..., None]), sm(7.5, 3, shore + 3 * (mid - 0.5))); c = put(c, C('#a88f62'), sm(1.6, 0.4, shore)); c = put(c, C('#54786c'), sm(0, -7, shore))
    # Tracks: airfield to village, on to the lake, and streets.
    v = (V['x'], V['z']); road = to_line(x + 22 * (big - 0.5), z + 22 * (mid - 0.5), [(R['x'] + 240, R['z'] - 120), (-420, 2560), (-1150, 2050), (-1650, 1500), (v[0] + 60, v[1] + 190), v, (v[0] - 40, v[1] - 230), (-1850, 560), (-1420, 330)])
    lanes = np.minimum(np.abs(np.hypot(x - v[0], z - v[1]) - 118), to_line(x, z, [(v[0] - 210, v[1] + 30), v, (v[0] + 220, v[1] - 40)])); lanes = np.where(np.hypot(x - v[0], z - v[1]) < 235, lanes, 99)
    dry = sm(3, 5, shore); c = put(c, C('#c9b18a'), np.maximum(sm(6.5, 3.2, road), sm(5.5, 3, lanes)) * dry * 0.95); c = put(c, C('#cdb995'), sm(38, 30, np.hypot(x - v[0], z - v[1])))
    c = put(c, C('#939455') * (0.86 + 0.28 * mid[..., None]), g['field'] * 0.75)
    return c * (0.88 + 0.24 * fine[..., None])


def bake(g, n):
    """Sun and sky on the island: trees and houses throw shade but stay out of sight."""
    s = reset(16 if FINE else 48, (n, n), False, True); cam = camera(s, SIZE); cam.location = (0, 0, 3000); cam.rotation_euler = (0, 0, 0)
    s.cycles.max_bounces = 2; s.cycles.pixel_filter_type = 'BOX' if hasattr(s.cycles, 'pixel_filter_type') else None
    k = g['x'].shape[0]; X = g['x'] * (k / (k - 1)); Z = g['z'] * (k / (k - 1)); V = np.column_stack([X.ravel(), -Z.ravel(), (g['h'] + g['relief']).ravel()])
    i = np.arange(k * k).reshape(k, k); Fq = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    m, t, out = nodes('white'); d = node(t, 'BsdfDiffuse', {'Color': (0.8, 0.8, 0.8, 1)}); t.links.new(d.outputs[0], out.inputs[0])
    ground = mesh_object(s, 'ground', V, Fq, None, m); ground.data.polygons.foreach_set('use_smooth', np.ones(len(Fq), bool))
    # One ball per tree crown, in one mesh.
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1); ball = bpy.context.object.data; bv = np.array([v.co[:] for v in ball.vertices], np.float32); bf = np.array([p.vertices[:] for p in ball.polygons]); bpy.data.objects.remove(bpy.context.object)
    T = np.array(W['trees'], np.float32); wide = np.array([0.42, 0.11, 0.36, 0.27, 0.1, 0.5])[T[:, 5].astype(int)]; mid = np.array([0.84, 0.52, 0.62, 0.62, 0.5, 0.35])[T[:, 5].astype(int)]; tall = np.array([0.13, 0.46, 0.33, 0.32, 0.4, 0.4])[T[:, 5].astype(int)]
    TV = np.stack([T[:, 0], -T[:, 2], T[:, 1] + T[:, 3] * mid], 1)[:, None] + bv[None] * (T[:, 3][:, None] * np.stack([wide, wide, tall], 1))[:, None]
    wood = mesh_object(s, 'trees', TV.reshape(-1, 3), (bf[None] + (np.arange(len(T)) * len(bv))[:, None, None]).reshape(-1, 3)); wood.visible_camera = False
    for h in W['houses']:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(h['x'], -h['z'], h['y'] + h['h'] / 2 + 1), rotation=(0, 0, h['rot'])); o = bpy.context.object; o.scale = (h['w'], h['d'], h['h'] + 3); o.visible_camera = False
    lamp = bpy.data.lights.new('sun', 'SUN'); lamp.energy = math.pi; lamp.angle = math.radians(1.2); L = bpy.data.objects.new('sun', lamp); L.rotation_euler = SUN.to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(L)
    s.cycles.max_bounces = 0; shade = render(s, 'sun')[..., 0] / 0.8; wood.hide_render = True
    for o in s.objects:
        if o.name.startswith('Cube'): o.hide_render = True
    clear = render(s, 'sun2')[..., 0] / 0.8; print('sun baked', flush=True)
    for o in s.objects: o.hide_render = False
    L.hide_render = True; s.cycles.max_bounces = 1; s.world.node_tree.nodes['Background'].inputs[1].default_value = 1; s.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    sky = render(s, 'sky')[..., 0] / 0.85; print('sky baked', flush=True)
    return np.dstack([shade, sky, clear])


def grain(n=512):
    """Repeating close-up patches, made of real relief and lit from the side."""
    out = []; c = np.arange(n) / n; u, v = np.meshgrid(c, c)
    for kind in range(3):
        if kind == 0: h = 0.02 * fbm(u * 24, v * 24, 100, 4, 24) + 0.035 * fbm(u * 6, v * 6, 110, 3, 6)
        elif kind == 1: a = 0.12 * fbm(u * 4, v * 4, 120, 5, 4); h = 0.16 * fbm(u * 3 + a, v * 3 + a, 130, 7, 3, True) if False else 0.15 * fbm(u * 3, v * 3, 130, 7, 3, True)
        else: h = 0.012 * np.sin((v * 9 + 0.6 * fbm(u * 3, v * 3, 140, 3, 3)) * 2 * math.pi) + 0.012 * fbm(u * 64, v * 64, 150, 2, 64)
        s = reset(48, (n, n), False, True); cam = camera(s, 1.0); cam.location = (0.5, -0.5, 5); s.cycles.max_bounces = 2
        k = n // 2; hh = h[::2, ::2]; idx = np.arange(-k // 4, k + k // 4 + 1); gx, gy = np.meshgrid(idx, idx); V = np.column_stack([gx.ravel() / k, -gy.ravel() / k, hh[gy % k, gx % k].ravel()]); q = len(idx); i = np.arange(q * q).reshape(q, q)
        m, t, o = nodes('g'); t.links.new(node(t, 'BsdfDiffuse', {0: (0.7, 0.7, 0.7, 1)}).outputs[0], o.inputs[0])
        ob = mesh_object(s, 'g', V, np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4), None, m); ob.data.polygons.foreach_set('use_smooth', np.ones(len(ob.data.polygons), bool))
        if kind == 0:             # blades of grass, stalks and pebbles; copied over the edges so that it repeats
            r = np.random.default_rng(8); q = 5200; p = r.random((q, 2)); a = r.random(q) * 6.28; L = 0.012 + 0.03 * r.random(q); w = 0.0016; tip = np.column_stack([np.cos(a), np.sin(a)]) * L[:, None]; side = np.column_stack([-np.sin(a), np.cos(a)]) * w
            z0 = h[(p[:, 1] * n).astype(int), (p[:, 0] * n).astype(int)]; tri = np.stack([np.column_stack([p - side, z0]), np.column_stack([p + side, z0]), np.column_stack([p + tip, z0 + 0.02 + 0.03 * r.random(q)])], 1); tint = np.repeat(0.25 + 0.75 * r.random(q), 3)
            Vt, Tt = [], []
            for ox in (-1, 0, 1):
                for oy in (-1, 0, 1): Vt.append((tri + [ox, oy, 0]).reshape(-1, 3)); Tt.append(tint)
            Vt = np.vstack(Vt); Vt[:, 1] *= -1; keep = ((Vt[::3, 0] > -0.2) & (Vt[::3, 0] < 1.2) & (Vt[::3, 1] < 0.2) & (Vt[::3, 1] > -1.2)); Vt = Vt.reshape(-1, 3, 3)[keep].reshape(-1, 3); Tt = np.concatenate(Tt).reshape(-1, 3)[keep].ravel()
            mb, tb, ob_ = nodes('blade'); at = node(tb, 'Attribute', attribute_name='tint'); tb.links.new(node(tb, 'BsdfDiffuse', {0: at.outputs['Color']}).outputs[0], ob_.inputs[0]); mesh_object(s, 'blades', Vt, np.arange(len(Vt)).reshape(-1, 3), {'tint': np.tile(Tt[:, None], (1, 3))}, mb)
        lamp = bpy.data.lights.new('sun', 'SUN'); lamp.energy = 2.4; lamp.angle = 0.1; Lo = bpy.data.objects.new('sun', lamp); Lo.rotation_euler = Vector((-0.5, 0.5, 0.75)).to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(Lo)
        s.world.node_tree.nodes['Background'].inputs[1].default_value = 0.5; s.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
        a = render(s, 'grain')[..., 0]; a = 0.5 + (a - a.mean()) / (a.std() * 5.2); out.append(np.clip(a, 0, 1)); print('grain', kind, flush=True)
    save('detail.webp', np.dstack(out), 90)


if __name__ == '__main__':
    what = [w for w in sys.argv[1:] if w != 'fine'] or ['colour', 'light', 'grain']
    if 'colour' in what:
        save(f'ground{NAME}.webp', np.vstack([srgb(colour(land(N, slice(a, a + 512)))) for a in range(0, N, 512)]), 82)   # in strips, for the memory
    if 'light' in what: save(f'light{NAME}.webp', bake(land(1024), N), 80)
    if 'grain' in what: grain()
