"""Clouds, smoke, flames and waves.

assets/clouds.webp  the sky dome from above the horizon: r = sunlight, g = own brightness, alpha = cover
assets/puffs.webp   4 x 4 clouds of smoke: r/g/b = lit from right, above, front, alpha = cover
assets/flames.webp  8 x 8 frames: two flames of 32 frames that repeat, a tall one and a broad, torn one
assets/waves.webp   direction of the water surface, a patch that repeats
"""
from common import *

ELEV = math.radians(62)           # the picture reaches this high


def volume(kind):
    """An empty material for a box of noise, and the place in that box."""
    m, t, out = nodes(kind); pos = node(t, 'TexCoord').outputs['Object']; return m, t, out, pos


def soften(a, passes=2, wrap=False):
    """Smooths the grain of few samples; colour is weighed by cover, so rims keep theirs."""
    b = a.copy(); b[..., :3] *= b[..., 3:]
    for _ in range(passes):
        for ax in (0, 1):
            p = np.pad(b, [(1, 1) if k == ax else (0, 0) for k in range(3)], mode='wrap' if wrap and ax else 'edge'); lo, mid, hi = (np.take(p, range(k, k + b.shape[ax]), ax) for k in range(3)); b = lo * 0.25 + mid * 0.5 + hi * 0.25
    b[..., :3] = np.where(b[..., 3:] > 4e-3, b[..., :3] / np.maximum(b[..., 3:], 4e-3), 0); return b


def ramp(t, value, lo, hi): return node(t, 'MapRange', {0: value, 1: lo, 2: hi, 3: 0.0, 4: 1.0}, clamp=True, interpolation_type='SMOOTHSTEP').outputs[0]


def mul(t, a, b, op='MULTIPLY'): return node(t, 'Math', {0: a, 1: b}, operation=op).outputs[0]


def clouds(w=2048, h=512, samples=20, place=(88.5, 66.5)):
    s = reset(samples, (w, h), True, True); cam = camera(s); cam.data.type = 'PANO'
    pano = cam.data if hasattr(cam.data, 'panorama_type') else cam.data.cycles; pano.panorama_type = 'EQUIRECTANGULAR'; pano.latitude_min = 0.0; pano.latitude_max = ELEV; pano.longitude_min = -math.pi; pano.longitude_max = math.pi
    cam.location = (0, 0, 0.12); cam.rotation_euler = (math.pi / 2, 0, 0)
    m, t, out, pos = volume('cloud'); sep = node(t, 'SeparateXYZ', {0: pos}); z = sep.outputs[2]; there = node(t, 'VectorMath', {0: pos, 1: (*place, 0)}, operation='ADD').outputs[0]
    big = node(t, 'TexNoise', {'Vector': there, 'Scale': 0.17, 'Detail': 2.0, 'Roughness': 0.5}).outputs[0]; fine = node(t, 'TexNoise', {'Vector': there, 'Scale': 0.85, 'Detail': 6.0, 'Roughness': 0.62}).outputs[0]
    base = ramp(t, z, 1.15, 1.35); top = ramp(t, z, 3.4, 1.7); shape = mul(t, mul(t, big, 1.15), mul(t, fine, 0.55), 'ADD'); cut = node(t, 'MapRange', {0: z, 1: 1.2, 2: 3.4, 3: 0.875, 4: 1.12}).outputs[0]
    d = mul(t, mul(t, ramp(t, mul(t, shape, cut, 'SUBTRACT'), 0.0, 0.09), 6.5), mul(t, base, top)); v = node(t, 'VolumeScatter', {'Color': (1, 1, 1, 1), 'Density': d, 'Anisotropy': 0.35}); t.links.new(v.outputs[0], out.inputs['Volume'])
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 2.3)); o = bpy.context.object; o.scale = (56, 56, 2.4); bpy.ops.object.transform_apply(location=True, scale=True); o.data.materials.append(m)
    s.cycles.volume_step_rate = 3; s.cycles.volume_max_steps = 90; s.cycles.volume_bounces = 3; s.cycles.max_bounces = 3
    lamp = bpy.data.lights.new('sun', 'SUN'); lamp.energy = 5; lamp.angle = 0.02; L = bpy.data.objects.new('sun', lamp); L.rotation_euler = SUN.to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(L)
    s.world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 1, 1); s.world.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    a = soften(render(s, 'clouds'), 2, True); red = a[..., 0]; blue = np.clip(a[..., 2] - red, 0, None); print('cloud levels', np.percentile(red[a[..., 3] > 0.5], (5, 50, 95)), np.percentile(blue[a[..., 3] > 0.5], (5, 50, 95)), a[..., 3].mean(), flush=True)
    k = np.percentile(red[a[..., 3] > 0.5], 98); img = np.dstack([np.sqrt(np.clip(red / k, 0, 1)), np.sqrt(np.clip(blue / max(np.percentile(blue[a[..., 3] > 0.5], 98), 1e-4), 0, 1)), np.zeros_like(red), a[..., 3]]); img = bleed(img, 6); save('clouds.webp', img, 88)


def puffs(px=256, n=4):
    """Billows of a fire's smoke; three lamps in three colours give the light from each side."""
    sheet = np.zeros((px * n, px * n, 4))
    for i in range(n * n):
        s = reset(12, (px, px), True, True); cam = camera(s, 2.3); aim(cam, (0, 0, 0), 0, 0); m, t, out, pos = volume('puff'); off = node(t, 'VectorMath', {0: pos, 1: (i * 7.3, i * 3.1, i * 5.7)}, operation='ADD').outputs[0]
        warp = node(t, 'TexNoise', {'Vector': off, 'Scale': 1.5, 'Detail': 2.0}).outputs[1]; p2 = node(t, 'VectorMath', {0: off, 1: warp}, operation='ADD').outputs[0]
        cells = node(t, 'TexVoronoi', {'Vector': p2, 'Scale': 2.1}, feature='F1').outputs[0]; fine = node(t, 'TexNoise', {'Vector': p2, 'Scale': 3.4, 'Detail': 5.0, 'Roughness': 0.6}).outputs[0]; r = node(t, 'VectorMath', {0: pos}, operation='LENGTH').outputs['Value']
        body = mul(t, mul(t, r, mul(t, cells, 0.62), 'ADD'), mul(t, fine, 0.75), 'ADD'); d = mul(t, ramp(t, body, 1.46, 0.92), 8.0); v = node(t, 'VolumeScatter', {'Color': (0.86, 0.86, 0.86, 1), 'Density': d, 'Anisotropy': 0.1}); t.links.new(v.outputs[0], out.inputs['Volume'])
        bpy.ops.mesh.primitive_cube_add(size=2.3); bpy.context.object.data.materials.append(m); s.cycles.volume_step_rate = 2.5; s.cycles.volume_max_steps = 48; s.cycles.volume_bounces = 2; s.cycles.max_bounces = 2
        for c, way in (((1, 0, 0), (1, -0.35, 0.2)), ((0, 1, 0), (0, -0.2, 1)), ((0, 0, 1), (0, -1, 0))):
            lamp = bpy.data.lights.new('l', 'SUN'); lamp.energy = 5; lamp.color = c; lamp.angle = 0.3; L = bpy.data.objects.new('l', lamp); L.rotation_euler = Vector(way).to_track_quat('Z', 'Y').to_euler(); s.collection.objects.link(L)
        s.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); s.world.node_tree.nodes['Background'].inputs[1].default_value = 0.08; y, x = i // n * px, i % n * px; sheet[y:y + px, x:x + px] = soften(render(s, 'puff'), 4)
    k = np.percentile(sheet[..., :3][sheet[..., 3] > 0.6], 98); sheet[..., :3] /= k; edge = np.minimum(np.arange(px), np.arange(px)[::-1]) / 10; e = np.minimum(np.minimum.outer(edge, edge), 1); sheet[..., 3] *= np.tile(e, (n, n)); save('puffs.webp', bleed(sheet, 12), 84)


def flames(px=256, cols=8, rows=4):
    """A volume of fire that rises through itself; the noise runs in a circle, so the last frame meets the first."""
    n = cols * rows; sheet = np.zeros((px * rows * 2, px * cols, 3)); s = reset(6, (px, px), False, True); cam = camera(s, 2.5); aim(cam, (0, 0, 1.12), 0, 0); m, t, out, pos = volume('fire')
    up = [node(t, 'CombineXYZ') for _ in range(2)]; val = []; sep = node(t, 'SeparateXYZ', {0: pos}); x, y, z = sep.outputs
    for q in range(2):            # two copies half a period apart that fade into each other
        shift = node(t, 'VectorMath', {0: pos, 1: up[q].outputs[0]}, operation='ADD').outputs[0]; sq = node(t, 'VectorMath', {0: shift, 1: (1.5, 1.5, 0.72)}, operation='MULTIPLY').outputs[0]; warp = node(t, 'TexNoise', {'Vector': sq, 'Scale': 1.1, 'Detail': 2.0}).outputs[1]
        val.append(node(t, 'TexNoise', {'Vector': node(t, 'VectorMath', {0: sq, 1: warp}, operation='ADD').outputs[0], 'Scale': 1.9, 'Detail': 6.0, 'Roughness': 0.60}).outputs[0])
    fade = node(t, 'Mix', {0: 0.0, 2: val[0], 3: val[1]}); tongue = fade.outputs[0]; rad = mul(t, mul(t, mul(t, x, x), mul(t, y, y), 'ADD'), 0.5, 'POWER'); taper = node(t, 'MapRange', {0: z, 1: 0.0, 2: 2.2, 3: 0.82, 4: 0.16}); width = taper.outputs[0]; torn = node(t, 'Math', {0: 0.0, 1: 2.5}, operation='ADD')
    core = mul(t, mul(t, width, rad, 'SUBTRACT'), mul(t, mul(t, tongue, 0.5, 'SUBTRACT'), torn.outputs[0]), 'ADD'); core = mul(t, core, mul(t, z, 0.24), 'SUBTRACT'); f = mul(t, ramp(t, core, 0.02, 0.42), ramp(t, z, 0.0, 0.22)); hot = mul(t, ramp(t, core, 0.1, 0.75), node(t, 'MapRange', {0: z, 1: 0.0, 2: 1.9, 3: 1.0, 4: 0.35}).outputs[0])
    col = node(t, 'ValToRGB', {0: hot}); el = col.color_ramp.elements; el[0].color = (0.85, 0.06, 0.004, 1); el[1].color = (1, 0.72, 0.26, 1); e = el.new(0.45); e.color = (1, 0.24, 0.018, 1)
    t.links.new(node(t, 'Emission', {0: col.outputs[0], 1: mul(t, f, 3.4)}).outputs[0], out.inputs['Volume']); bpy.ops.mesh.primitive_cube_add(size=2.4, location=(0, 0, 1.2)); o = bpy.context.object; bpy.ops.object.transform_apply(location=True); o.data.materials.append(m); s.cycles.volume_step_rate = 2.2; s.cycles.volume_max_steps = 40
    for i in [int(v) for v in os.environ.get('FRAMES', '').split(',') if v] or range(n * 2):
        u = i % n / n; kind = i // n; taper.inputs[3].default_value = (0.74, 1.02)[kind]; taper.inputs[4].default_value = (0.20, 0.02)[kind]; torn.inputs[1].default_value = (2.7, 3.6)[kind]
        for q in (0, 1): up[q].inputs[0].default_value = kind * 9.0; up[q].inputs[1].default_value = kind * 5.0
        up[0].inputs[2].default_value = -u * 4.0; up[1].inputs[2].default_value = -(u - 1) * 4.0; w = max(0, (u - 0.5) * 2); fade.inputs[0].default_value = w * w * (3 - 2 * w); a = render(s, 'flame' + os.environ.get('PART', '')); y0, x0 = i // cols * px, i % cols * px; sheet[y0:y0 + px, x0:x0 + px] = a[..., :3]
    save('flames.webp', srgb(sheet), 86)


def waves(px=512):
    """Blender's ocean, tiled."""
    s = reset(1, (px, px), False); bpy.ops.mesh.primitive_plane_add(size=1); o = bpy.context.object; mod = o.modifiers.new('sea', 'OCEAN'); mod.geometry_mode = 'GENERATE'; mod.resolution = 16; mod.viewport_resolution = 16; mod.spatial_size = 60; mod.wave_scale = 1.5; mod.wind_velocity = 7; mod.choppiness = 0.9; mod.wave_scale_min = 0.02; mod.wave_alignment = 0.35; mod.wave_direction = 0.6; mod.size = 1; mod.time = 4
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); V = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3); k = int(round(math.sqrt(len(V)))); print('ocean', k, V.min(0), V.max(0), flush=True)
    order = np.lexsort((np.round(V[:, 0] / (60 / (k - 1))) if False else np.arange(len(V)),)); h = V[order, 2].reshape(k, k)[:k - 1, :k - 1]; step = 60 / (k - 1); h = np.asarray(Image.fromarray(h).resize((px, px), Image.BICUBIC)) if k - 1 != px else h; step = 60 / px
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 / step; dz = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 / step; print('slope', dx.std(), dz.std(), flush=True); q = 0.5 / 3.2 / max(dx.std(), dz.std()); save('waves.webp', np.dstack([0.5 - dx * q, 0.5 - dz * q, 0.5 + (h - h.mean()) / h.std() / 6]), 90)


if __name__ == '__main__':
    for w in sys.argv[1:] or ['waves', 'puffs', 'flames', 'clouds']: globals()[w](); print(w, 'done', flush=True)
