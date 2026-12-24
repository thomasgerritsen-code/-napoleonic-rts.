"""Shared helpers for the Blender scripts that make Blusvlucht's art.

Run every script with a Python 3.11 that has `pip install bpy==5.0.1 pillow`:
    python blender/trees.py
Each writes to ../assets. Textures are WebP, meshes are packed in
assets/<name>.mjs, so the page needs no model loader and no build step.
"""
import base64, math, os, sys
import bpy, numpy as np
from mathutils import Matrix, Vector
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', 'assets')
TMP = os.environ.get('BLUS_TMP', '/tmp')
# The game's sun, turned from its axes (x east, y up, z south) to Blender's (z up).
SUN = Vector((-0.62, -0.66, 0.42)).normalized()


def reset(samples=32, res=(256, 256), transparent=True, denoise=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = samples
    s.cycles.use_denoising = denoise; s.cycles.use_adaptive_sampling = False
    s.render.resolution_x, s.render.resolution_y = res; s.render.resolution_percentage = 100
    s.render.film_transparent = transparent; s.view_settings.view_transform = 'Raw'; s.view_settings.look = 'None'
    s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_depth = '16'
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    s.world.node_tree.nodes['Background'].inputs[1].default_value = 0
    return s


def camera(scene, ortho=1.0):
    c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(c)
    c.data.type = 'ORTHO'; c.data.ortho_scale = ortho; c.data.clip_end = 1e5; scene.camera = c
    return c


def aim(cam, target, azimuth, elevation, dist=10.0):
    d = Vector((math.sin(azimuth) * math.cos(elevation), -math.cos(azimuth) * math.cos(elevation), math.sin(elevation)))
    cam.location = Vector(target) + d * dist
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()


def render(scene, name='r'):
    """Renders and returns linear RGBA floats, top row first, colour not multiplied by alpha."""
    path = os.path.join(TMP, name + '.exr'); scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path, check_existing=False); w, h = img.size
    a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a); bpy.data.images.remove(img)
    a = a.reshape(h, w, 4)[::-1].copy()
    m = a[..., 3:] > 1e-4; a[..., :3] = np.where(m, a[..., :3] / np.maximum(a[..., 3:], 1e-4), 0)
    return a


def srgb(a):
    a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def linear(hexcolor):
    c = [int(hexcolor[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def bleed(a, steps=16):
    """Spreads colour into the see-through border, so smaller mips get no dark rim."""
    rgb, have = a[..., :3].copy(), a[..., 3] > 0.3
    for _ in range(steps):
        s = np.zeros_like(rgb); n = np.zeros(have.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            r, h = np.roll(rgb, (dy, dx), (0, 1)), np.roll(have, (dy, dx), (0, 1))
            s += r * h[..., None]; n += h
        new = ~have & (n > 0); rgb[new] = s[new] / n[new][:, None]; have |= new
    rgb[~have] = rgb[have].mean(0) if have.any() else 0
    return np.dstack([rgb, a[..., 3]])


def save(name, a, quality=88, lossless=False):
    path = os.path.join(ASSETS, name)
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=quality, method=6, lossless=lossless, exact=True)
    print(name, a.shape, os.path.getsize(path) // 1024, 'KB', flush=True)


def mesh_object(scene, name, verts, faces, attrs=None, material=None):
    """verts (n,3); faces (m,k); attrs {name: (n,3) per vertex}."""
    me = bpy.data.meshes.new(name); verts = np.asarray(verts, np.float32); faces = np.asarray(faces, np.int32)
    me.vertices.add(len(verts)); me.vertices.foreach_set('co', verts.ravel())
    k = faces.shape[1]; me.loops.add(faces.size); me.loops.foreach_set('vertex_index', faces.ravel())
    me.polygons.add(len(faces)); me.polygons.foreach_set('loop_start', np.arange(len(faces), dtype=np.int32) * k)
    me.update(calc_edges=True)
    for key, v in (attrs or {}).items():
        me.attributes.new(key, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.asarray(v, np.float32).ravel())
    if material: me.materials.append(material)
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); return ob


def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    out = t.nodes.new('ShaderNodeOutputMaterial')
    return m, t, out


def node(t, kind, inputs=None, **props):
    n = t.nodes.new('ShaderNode' + kind)
    for k, v in props.items(): setattr(n, k, v)
    for k, v in (inputs or {}).items():
        s = n.inputs[k]
        if isinstance(v, bpy.types.NodeSocket): t.links.new(v, s)
        else: s.default_value = v
    return n


def pack(path, meshes):
    """{name: dict(position, normal, uv, color, index)} -> a module of base64 strings."""
    out = ['// Made by blender/*.py: see blender/common.py. [min, step] of the positions, then packed arrays.', 'export default {']
    total = 0
    for name, m in meshes.items():
        p = np.asarray(m['position'], np.float32); lo = p.min(0); span = float((p.max(0) - lo).max()) or 1
        q = np.round((p - lo) / span * 65535).astype(np.uint16)
        n = np.asarray(m['normal'], np.float32); n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
        n8 = np.round(np.column_stack([n, np.zeros(len(n))]) * 127).astype(np.int8)
        part = {'p': np.column_stack([q, np.zeros(len(q), np.uint16)]), 'n': n8, 'u': np.round(np.clip(m['uv'], 0, 1) * 65535).astype(np.uint16)}
        if m.get('color') is not None: part['c'] = np.round(np.clip(m['color'], 0, 1) * 255).astype(np.uint8)
        idx = np.asarray(m['index']).ravel(); part['i'] = idx.astype(np.uint16 if len(p) < 65536 else np.uint32)
        body = ', '.join(f"{k}: '{base64.b64encode(v.tobytes()).decode()}'" for k, v in part.items())
        out.append(f"  {name}: {{ min: [{', '.join(f'{v:.5g}' for v in lo)}], step: {span / 65535:.8g}, {body} }},")
        total += len(idx) // 3; print(' ', name, len(p), 'vertices', len(idx) // 3, 'triangles', flush=True)
    out.append('};'); text = '\n'.join(out) + '\n'
    with open(os.path.join(ASSETS, path), 'w') as f: f.write(text)
    print(path, len(text) // 1024, 'KB', total, 'triangles', flush=True)
