"""Village houses, church, hangar and tower, with one shared picture.

assets/buildings.webp, assets/buildings.mjs, assets/runway.webp
"""
from common import *
import json, subprocess

TEX = 2048
PLASTER, TILE, STONE, SHUTTER, GLASS, WOOD, TIN, RED, FRAME, PLASTER2, PLASTER3, WHITE = range(12)
PAINT = {PLASTER: '#e8c795', PLASTER2: '#f1e2c6', PLASTER3: '#d9a27a', TILE: '#b9683f', STONE: '#c9b492', SHUTTER: '#4f7a86', GLASS: '#22313a', WOOD: '#5e4431', TIN: '#c9c6bb', RED: '#b52a1f', FRAME: '#f3ead8', WHITE: '#f2efe6'}
out = {}; cur = None


def put(kind, verts, faces): out[cur].append((kind, np.array(verts, float), [list(f) for f in faces]))


def box(kind, x0, x1, y0, y1, z0, z1):
    v = [[x, y, z] for y in (y0, y1) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]; put(kind, v, [[4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3], [7, 6, 5, 4]])


def gable(kind, x0, x1, z0, z1, y, rise, over=0.5, axis='x', hip=0.0):
    """Two slopes with a curved ridge row; tiles are painted by position."""
    if axis == 'x':
        zm = (z0 + z1) / 2; a, b = x0 - over, x1 + over; d = (z1 - z0) / 2 + over; e = rise / ((z1 - z0) / 2); lo = y - over * e
        for s in (-1, 1): put(kind, [[a, lo, zm + s * d], [b, lo, zm + s * d], [b - hip, y + rise, zm], [a + hip, y + rise, zm]], [[0, 1, 2, 3] if s > 0 else [3, 2, 1, 0]]); put(WOOD, [[a, lo - 0.22, zm + s * d], [b, lo - 0.22, zm + s * d], [b, lo, zm + s * d], [a, lo, zm + s * d]], [[0, 1, 2, 3] if s > 0 else [3, 2, 1, 0]]); put(WOOD, [[a, lo - 0.05, zm + s * d], [b, lo - 0.05, zm + s * d], [b - hip, y + rise - 0.05, zm], [a + hip, y + rise - 0.05, zm]], [[3, 2, 1, 0] if s > 0 else [0, 1, 2, 3]])
        if hip:
            for q, h in ((a, a + hip), (b, b - hip)): put(kind, [[q, lo, zm - d], [q, lo, zm + d], [h, y + rise, zm]], [[0, 1, 2] if q == a else [2, 1, 0]])
        box(kind, a + hip, b - hip, y + rise - 0.05, y + rise + 0.16, zm - 0.18, zm + 0.18)
    else:
        n = len(out[cur]); gable(kind, z0, z1, x0, x1, y, rise, over, 'x', hip); out[cur][n:] = [(k, np.column_stack([v[:, 2], v[:, 1], v[:, 0]]), [f[::-1] for f in F]) for k, v, F in out[cur][n:]]


def walls(kind, x0, x1, y0, y1, z0, z1, rise=0):
    box(kind, x0, x1, y0, y1, z0, z1)
    if rise:
        zm = (z0 + z1) / 2
        for x, f in ((x0, [0, 1, 2]), (x1, [2, 1, 0])): put(kind, [[x, y1, z0], [x, y1, z1], [x, y1 + rise, zm]], [f])


def window(x, y, z, side, w=1.1, h=1.5, door=False):
    """side: 0 +z, 1 -z, 2 +x, 3 -x."""
    def rect(kind, a, b, c, d, o, t):
        s = 1 if side in (0, 2) else -1; lo, hi = sorted((o * s, (o + t) * s)); box(kind, x + a, x + b, y + c, y + d, z + lo, z + hi) if side < 2 else box(kind, x + lo, x + hi, y + c, y + d, z + a, z + b)
    rect(FRAME, -w / 2 - 0.13, w / 2 + 0.13, -0.12, h + 0.13, 0, 0.06); rect(WOOD if door else GLASS, -w / 2, w / 2, 0, h, 0.02, 0.06)
    if not door:
        rect(FRAME, -0.04, 0.04, 0, h, 0.05, 0.06); rect(FRAME, -w / 2, w / 2, h * 0.5 - 0.03, h * 0.5 + 0.03, 0.05, 0.06); rect(STONE, -w / 2 - 0.2, w / 2 + 0.2, -0.22, -0.1, 0, 0.2)
        for s in (-1, 1): a = s * (w / 2 + 0.14); rect(SHUTTER, min(a, a + s * w * 0.52), max(a, a + s * w * 0.52), -0.03, h + 0.03, 0.02, 0.09)


def chimney(x, z, y): box(STONE, x - 0.5, x + 0.5, y - 2, y + 1.1, z - 0.4, z + 0.4); box(TILE, x - 0.62, x + 0.62, y + 1.1, y + 1.28, z - 0.52, z + 0.52)


def houses():
    """Nominal size 14 x 11 and 8 high, as the game scales them."""
    global cur
    cur = 'house0'; out[cur] = []; walls(PLASTER2, -7, 7, -4, 8, -5.5, 5.5, 2.6); gable(TILE, -7, 7, -5.5, 5.5, 8, 2.6); chimney(3.6, 1.6, 10.2); box(STONE, -7.12, 7.12, -4, 0.7, -5.62, 5.62)
    for s in (0, 1):
        for y in (1.6, 5.1):
            for x in (-4.6, -1.5, 1.5, 4.6): (window(x, y, 5.5 if s == 0 else -5.5, s) if not (y < 2 and s == 0 and x == 1.5) else window(x, 0.1, 5.5, 0, 1.4, 2.5, True))
    for y in (1.6, 5.1): window(7, y, -2, 2); window(-7, y, 2, 3); window(7, y, 2.2, 2)
    cur = 'house1'; out[cur] = []; walls(PLASTER, -7, 2.2, -4, 8, -5.5, 5.5); gable(TILE, -7, 2.2, -5.5, 5.5, 8, 2.4, 0.5, 'x', 3.4); walls(PLASTER, 2.2, 7, -4, 4.6, -4.6, 5.5); put(TILE, [[1.9, 6.2, -5.1], [7.5, 4.5, -5.1], [7.5, 4.5, 6], [1.9, 6.2, 6]], [[3, 2, 1, 0]]); put(PLASTER, [[2.2, 4.6, 5.5], [7, 4.6, 5.5], [2.2, 6.1, 5.5]], [[0, 1, 2]]); put(PLASTER, [[2.2, 4.6, -4.6], [7, 4.6, -4.6], [2.2, 6.1, -4.6]], [[2, 1, 0]])
    chimney(-4.6, -1.4, 9.9); box(STONE, -7.1, 7.1, -4, 0.5, -5.6, 5.6)
    for x in (-5, -2.4, 0.2): window(x, 5.2, 5.5, 0); window(x, 5.2, -5.5, 1); window(x, 1.4, -5.5, 1)
    window(-5, 1.4, 5.5, 0); window(-1.6, 0, 5.5, 0, 1.4, 2.5, True); window(4.7, 1.4, 5.5, 0, 1.5); window(-7, 5.2, 1.5, 3); window(-7, 1.4, -2, 3); window(7, 1.4, 1, 2)
    cur = 'house2'; out[cur] = []; walls(PLASTER3, -7, 7, -4, 5.4, -5.5, 5.5, 2.3); gable(TILE, -7, 7, -5.5, 5.5, 5.4, 2.3); walls(PLASTER3, -6, -1.4, 5, 8.6, -4.6, 4.6); gable(TILE, -6, -1.4, -4.6, 4.6, 8.6, 1.3, 0.45, 'z'); chimney(4.4, -1.5, 7.3); box(STONE, -7.12, 7.12, -4, 0.6, -5.62, 5.62)
    for x in (-4.8, -1.8, 4.8): window(x, 1.4, 5.5, 0); window(x, 1.4, -5.5, 1)
    window(1.4, 0, 5.5, 0, 1.5, 2.5, True); window(-3.7, 6.3, 4.6, 0); window(-3.7, 6.3, -4.6, 1); window(7, 1.4, 0, 2); window(-7, 1.4, 0, 3)
    for x in (-0.6, 3.4): box(WOOD, x - 0.1, x + 0.1, -4, 3.2, 8.4, 8.6)                                 # pergola
    box(WOOD, -1, 3.8, 3.2, 3.4, 8.3, 8.6)
    for i in range(7): box(WOOD, -0.9 + i * 0.75, -0.78 + i * 0.75, 3.35, 3.47, 5.5, 8.9)
    cur = 'house3'; out[cur] = []; walls(STONE, -7, 7, -4, 6.4, -5.5, 5.5, 2.8); gable(TILE, -7, 7, -5.5, 5.5, 6.4, 2.8); chimney(-3.8, 1.8, 9.0)
    for x in (-4.8, 4.8): window(x, 3.7, 5.5, 0, 1, 1.3)
    for x in (-3, 3): window(x, 3.7, -5.5, 1, 1, 1.3)
    window(0, -0.2, 5.5, 0, 3, 3.4, True); window(7, 1.4, 0, 2); window(-7, 1.4, 0, 3); window(-4.8, 1, 5.5, 0, 1, 1.3)


def others():
    global cur
    cur = 'church'; out[cur] = []; walls(PLASTER2, -13, 13, -4, 11, -6.5, 6.5, 4.6); gable(TILE, -13, 13, -6.5, 6.5, 11, 4.6, 0.6); box(STONE, -13.2, 13.2, -4, 1, -6.7, 6.7)
    for s in (0, 1):
        for x in (-9, -4.5, 0, 4.5, 9): window(x, 4.6, 6.5 if s == 0 else -6.5, s, 1.3, 3.8); box(STONE, x + 1.95, x + 2.55, -4, 8.6, *((6.5, 7.4) if s == 0 else (-7.4, -6.5)))
    window(-13, 0, 0, 3, 2.6, 4.2, True); walls(PLASTER2, 11.5, 18.5, -4, 24, -3.5, 3.5); box(STONE, 11.2, 18.8, 16.4, 16.9, -3.8, 3.8); box(STONE, 11.2, 18.8, 23.6, 24.4, -3.8, 3.8)
    for s, (x, z) in enumerate(((15, 3.5), (15, -3.5), (18.5, 0), (11.5, 0))): window(x, 18.4, z, s, 1.9, 3.6)
    put(TILE, [[11, 24.4, -4], [19, 24.4, -4], [19, 24.4, 4], [11, 24.4, 4], [15, 32.5, 0]], [[1, 0, 4], [2, 1, 4], [3, 2, 4], [0, 3, 4]]); box(WOOD, 14.92, 15.08, 32, 35, -0.08, 0.08); box(WOOD, 14.3, 15.7, 33.8, 33.96, -0.08, 0.08)
    cur = 'hangar'; out[cur] = []; n = 18; arc = [(-29 * math.cos(i / n * math.pi), 5 + 11.5 * math.sin(i / n * math.pi) ** 0.9) for i in range(n + 1)]
    for a, b in zip(arc, arc[1:]): put(RED, [[a[0], a[1], -20], [b[0], b[1], -20], [b[0], b[1], 20], [a[0], a[1], 20]], [[3, 2, 1, 0]])
    for z, f in ((20, 1), (-20, 0)): c = [[0, 0, z], [-29, 0, z]] + [[a, b, z] for a, b in arc] + [[29, 0, z]]; put(TIN, c, [[0, i + 1, i] if f else [0, i, i + 1] for i in range(1, len(c) - 1)])
    box(TIN, -29.2, -28.8, 0, 5, -20, 20); box(TIN, 28.8, 29.2, 0, 5, -20, 20)
    for i in range(6): x = -21 + i * 7; box(WHITE if i % 2 else TIN, x, x + 6.9, 0, 9.4, 20.05, 20.5)
    box(RED, -21.5, 21.5, 9.4, 10, 20, 20.8)
    for i in range(5): box(GLASS, -20 + i * 8.6, -14.4 + i * 8.6, 6.6, 8.2, 20.4, 20.56)
    cur = 'tower'; out[cur] = []; walls(WHITE, -4, 4, 0, 18, -4, 4); box(RED, -4.05, 4.05, 14.6, 16.4, -4.05, 4.05); box(WHITE, -5.6, 5.6, 17.6, 18.4, -5.6, 5.6)
    g = lambda y, r: [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]; put(GLASS, g(18.4, 4.3) + g(22.2, 5.3), [[4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3]])
    for q in range(4):
        for s in (-1, -0.33, 0.33, 1): a, c = math.cos(q * math.pi / 2), math.sin(q * math.pi / 2); P = lambda r, y: np.array([r * a - s * r * c, y, r * c + s * r * a]); u = np.array([a * 0.1 + c * 0.1, 0, c * 0.1 + a * 0.1]); put(WHITE, [P(4.36, 18.4) - u, P(4.36, 18.4) + u, P(5.36, 22.2) + u, P(5.36, 22.2) - u], [[0, 1, 2, 3], [3, 2, 1, 0]])
    box(RED, -6, 6, 22.2, 23, -6, 6); box(TIN, -0.1, 0.1, 23, 29, -0.1, 0.1)
    for y in (3, 8, 12): window(0, y, 4, 0, 1.2, 1.4); window(4, y, 0, 2, 1.2, 1.4)
    window(-2.4, 0, 4, 0, 1.4, 2.4, True)


def picture():
    s = reset(1, (64, 64)); V, T, K, G, off = [], [], [], [], 0
    for gi, (name, parts) in enumerate(out.items()):
        for k, v, faces in parts:
            V.append(v + [gi * 100, 0, 0])
            for f in faces:
                for i in range(1, len(f) - 1): T.append([f[0] + off, f[i] + off, f[i + 1] + off]); K.append(k); G.append(gi)
            off += len(v)
    V, T, K, G = np.vstack(V), np.array(T), np.array(K), np.array(G); ob = mesh_object(s, 'b', np.column_stack([V[:, 0], -V[:, 2], V[:, 1]]), T); me = ob.data; me.uv_layers.new(name='uv')
    me.attributes.new('part', 'FLOAT', 'FACE').data.foreach_set('value', K.astype(np.float32)); bpy.context.view_layer.objects.active = ob; ob.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(40), island_margin=0.0012, area_weight=0.0); bpy.ops.object.mode_set(mode='OBJECT')
    # Trims need few pixels, tiles and walls many: smart_project keeps true size, which is what we want.
    ground = mesh_object(s, 'floor', [[-60, -60, 0], [700, -60, 0], [700, 60, 0], [-60, 60, 0]], [[0, 1, 2, 3]]); maps = {}
    for o in s.objects: o.select_set(o == ob)
    for what, samples in (('pos', 1), ('part', 1), ('nor', 1), ('ao', 40)):
        img = bpy.data.images.new(what, TEX, TEX, float_buffer=True); img.colorspace_settings.name = 'Non-Color'; m, t, o = nodes(what)
        if what == 'pos': c = node(t, 'VectorMath', {0: node(t, 'TexCoord').outputs['Object'], 1: (0.001, 0.01, 0.01), 2: (0.1, 0.5, 0.5)}, operation='MULTIPLY_ADD').outputs[0]
        elif what == 'part': c = node(t, 'Math', {0: node(t, 'Attribute', attribute_name='part').outputs['Fac'], 1: 0.05, 2: 0.05}, operation='MULTIPLY_ADD').outputs[0]
        elif what == 'nor': c = node(t, 'VectorMath', {0: node(t, 'NewGeometry').outputs['True Normal'], 1: (0.5, 0.5, 0.5), 2: (0.5, 0.5, 0.5)}, operation='MULTIPLY_ADD').outputs[0]
        else: c = node(t, 'AmbientOcclusion', {'Distance': 2.6}, samples=8).outputs['AO']
        t.links.new(node(t, 'Emission', {0: c}).outputs[0], o.inputs[0]); q = t.nodes.new('ShaderNodeTexImage'); q.image = img; t.nodes.active = q; me.materials.clear(); me.materials.append(m); s.cycles.samples = samples; ground.hide_render = what != 'ao'
        bpy.ops.object.bake(type='EMIT', margin=4, margin_type='EXTEND'); a = np.empty(TEX * TEX * 4, np.float32); img.pixels.foreach_get(a); maps[what] = a.reshape(TEX, TEX, 4)[::-1]
    p = maps['pos']; X = (p[..., 0] - 0.1) * 1000; x = (X + 50) % 100 - 50; z = -(p[..., 1] - 0.5) * 100; y = (p[..., 2] - 0.5) * 100; k = np.round(maps['part'][..., 0] * 20 - 1).astype(int); n = maps['nor'][..., :3] * 2 - 1; ao = np.clip(maps['ao'][..., 0], 0, 1); steep = np.abs(n[..., 2]) < 0.3; ao = np.where(y < 0.3, 0.62, np.maximum(ao, 0.3))   # what a slope lays bare under the floor stays light
    col = np.array([linear(PAINT[i]) for i in range(12)], np.float32)[np.clip(k, 0, 11)]; r = np.random.default_rng(5); tab = r.random((256, 256)).astype(np.float32)
    def nz(a, b): i, j = np.floor(a).astype(int), np.floor(b).astype(int); f, g = a - i, b - j; f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g); h = lambda c, d: tab[(j + d) % 256, (i + c) % 256]; return (h(0, 0) * (1 - f) + h(1, 0) * f) * (1 - g) + (h(0, 1) * (1 - f) + h(1, 1) * f) * g
    along = np.where(np.abs(n[..., 0]) > 0.7, z, x); mott = 0.5 * nz(along * 0.8, y * 0.8) + 0.3 * nz(along * 2.7 + 9, y * 2.7) + 0.2 * nz(along * 9, y * 9)
    # Clay tiles: rows of round pantiles, each with its own burn.
    down = np.where(np.abs(n[..., 0]) > np.abs(n[..., 1]), z, x); run = y * 1.0 / np.maximum(np.sqrt(1 - np.clip(n[..., 2], -1, 0.995) ** 2), 0.1); a, b = down / 0.42, run / 0.62; tile = tab[(np.floor(b).astype(int) * 7) % 256, np.floor(a).astype(int) % 256]
    round_ = np.abs((a % 1) - 0.5) * 2; m = (k == TILE); col[m] *= ((0.72 + 0.62 * tile) * (0.5 + 0.55 * np.sqrt(np.clip(1 - round_ ** 2, 0, 1))) * (0.72 + 0.32 * np.minimum((b % 1) * 4, 1)))[m][:, None]; moss = m & (nz(down * 0.5, run * 0.5) > 0.72); col[moss] = col[moss] * 0.6 + np.array(linear('#7c7a4a')) * 0.35
    m = np.isin(k, (PLASTER, PLASTER2, PLASTER3)); streak = np.clip(nz(along * 3.1, y * 0.25) - 0.45, 0, 1) * np.clip((y - 1) / 6, 0, 1); damp = np.clip(1.6 - y, 0, 1.6) / 1.6; col[m] *= ((0.86 + 0.26 * mott) * (1 - 0.45 * streak) * (1 - 0.3 * damp * nz(along, 3)))[m][:, None]; bare = m & (nz(along * 0.6 + 40, y * 0.6 + 7) > 0.83); col[bare] = np.array(linear('#a88a66'))
    row = np.floor(y / 0.42); u = along / 0.8 + (row % 2) * 0.5 + nz(row * 3.3, 1) * 0.6; joint = np.maximum(np.abs((y / 0.42) % 1 - 0.5) * 2, np.abs(u % 1 - 0.5) * 2 * 1.0) > 0.91; m = (k == STONE); col[m] *= (0.62 + 0.62 * tab[(row.astype(int) * 13) % 256, np.floor(u).astype(int) % 256])[m][:, None]; col[m & joint] *= 0.55
    m = k == SHUTTER; col[m] *= (0.7 + 0.45 * ((y / 0.11) % 1))[m][:, None]; m = k == WOOD; col[m] *= (0.65 + 0.6 * nz(along * 14, y * 0.7))[m][:, None]; m = (k == GLASS); col[m] = col[m] * (0.6 + 1.1 * np.clip((y % 3.5) / 3.5, 0, 1))[m][:, None]
    m = (k == RED) | (k == TIN); col[m] *= ((0.78 + 0.3 * np.abs(np.sin(np.where(np.abs(n[..., 1]) < 0.5, z, x) * 5.2))) * (0.85 + 0.25 * mott))[m][:, None]; rust = m & (nz(along * 0.7 + 3, y * 1.4) > 0.8); col[rust] = col[rust] * 0.5 + np.array(linear('#8a4a24')) * 0.4
    col *= (0.34 + 0.66 * ao)[..., None]; save('buildings.webp', srgb(col), 86)
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); uv[:, 1] = 1 - uv[:, 1]; res = {}
    for gi, name in enumerate(out):
        f = np.nonzero(G == gi)[0]; L = (f[:, None] * 3 + np.arange(3)).ravel(); P = V[T[f].ravel()] - [gi * 100, 0, 0]; q = P.reshape(-1, 3, 3); nn = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); nn /= np.maximum(np.linalg.norm(nn, axis=1), 1e-9)[:, None]
        if name in ('hangar', 'tower'): pass
        N3 = np.repeat(nn, 3, 0); key = np.round(np.column_stack([P * 1e3, N3 * 100, uv[L] * 1e5])).astype(np.int64); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); res[name] = dict(position=P[first], normal=N3[first], uv=uv[L][first], index=back.reshape(-1, 3))
    pack('buildings.mjs', res)


def runway(w=2048, h=128):
    """1300 x 44 m of worn asphalt with its markings."""
    ss = 2; w, h = w * ss, h * ss; x, y = np.meshgrid((np.arange(w) + 0.5) / w * 1300 - 650, (np.arange(h) + 0.5) / h * 44 - 22); r = np.random.default_rng(3)
    blur = lambda a, b, s: np.asarray(Image.fromarray((r.random((b, a)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255
    g = 0.105 + 0.05 * blur(80, 8, 0) + 0.03 * blur(500, 40, 0) + 0.02 * r.random((h, w)); c = np.dstack([g * 1.05, g, g * 0.95]); joint = (np.abs((x / 26) % 1 - 0.5) > 0.492) | (np.abs(np.abs(y) - 7.3) < 0.12); c[joint] *= 0.6; ax = np.abs(x)
    white = (np.abs(y) < 0.7) & (ax < 560) & ((x / 48) % 1 < 0.55); white |= (np.abs(np.abs(y) - 20.3) < 0.45); white |= (ax > 606) & (ax < 640) & (np.abs(y) < 19) & ((np.abs(y) / 4.2) % 1 > 0.35) & (np.abs(y) > 2); white |= (ax > 440) & (ax < 486) & (np.abs(np.abs(y) - 7) < 1.8)
    im = Image.new('L', (w, h)); d = ImageDraw.Draw(im); f = ImageFont.truetype(os.path.join(TMP, 'font.ttf'), int(15 / 44 * h * 1.5)); t = Image.new('L', (h, h)); ImageDraw.Draw(t).text((h / 2, h / 2), '27', 255, f, anchor='mm')
    for px, rot in ((575, 90), (-575, -90)): q = t.rotate(rot).resize((int(h * (w / 1300) / (h / 44)), h)); im.paste(q, (int((px + 650) / 1300 * w - q.width / 2), 0))
    white |= np.asarray(im) > 120; wear = 0.62 + 0.38 * blur(700, 60, 0); c = np.where(white[..., None], c * (1 - wear[..., None] * 0.85) + 0.72 * wear[..., None] * 0.85, c); rubber = np.exp(-((ax - 480) / 80) ** 2) * np.exp(-((np.abs(y) - 3.4) / 1.7) ** 2) * blur(260, 60, 0); c *= (1 - 0.75 * rubber)[..., None]
    c = c.reshape(h // ss, ss, w // ss, ss, 3).mean((1, 3)); save('runway.webp', srgb(c), 86)


if __name__ == '__main__':
    from PIL import ImageDraw, ImageFont
    houses(); others(); picture(); runway()
