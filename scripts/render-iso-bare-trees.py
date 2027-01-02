#!/usr/bin/env python3
"""Trees and shrubs in winter for the iso view: bare branches with snow on them, evergreens
laden with it, reed, bracken and heather withered, with snow caught in them.

The same frame and foot as the leafy picture of render-iso-props.py, so the game
only swaps the image (src/systems/rendering/bare-trees-v1.js). Original models:
each branch forks into thinner ones until the crown of the leafy tree is full.

  python scripts/render-iso-bare-trees.py [--only oak birch] [--out dir]
"""
import argparse
import importlib.util
import json
import math
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
spec = importlib.util.spec_from_file_location("props", HERE / "render-iso-props.py")
props = importlib.util.module_from_spec(spec)
spec.loader.exec_module(props)
from iso_foliage import _lin, _obj  # noqa: E402
ART = HERE.parent / "graphics-lab/assets/iso"


def bark(color, dark, snow=.55):
    """Bark in two tones, white where it faces the sky."""
    mat = bpy.data.materials.new("bare_bark")
    mat.use_nodes = True
    t, L = mat.node_tree, mat.node_tree.links.new
    b = t.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = .9
    geo, sep, noise = (t.nodes.new(n) for n in ("ShaderNodeNewGeometry", "ShaderNodeSeparateXYZ", "ShaderNodeTexNoise"))
    noise.inputs["Scale"].default_value = 7
    L(geo.outputs["Position"], noise.inputs["Vector"])
    L(geo.outputs["Normal"], sep.inputs[0])
    tone, lies, white = (t.nodes.new(n) for n in ("ShaderNodeMixRGB", "ShaderNodeMapRange", "ShaderNodeMixRGB"))
    tone.inputs[1].default_value, tone.inputs[2].default_value = (*_lin(color), 1), (*_lin(dark), 1)
    ramp = t.nodes.new("ShaderNodeMapRange")
    ramp.inputs[1].default_value, ramp.inputs[2].default_value = .42, .6
    L(noise.outputs[0], ramp.inputs[0])
    L(ramp.outputs[0], tone.inputs[0])
    lies.inputs[1].default_value, lies.inputs[2].default_value = snow, snow + .2
    L(sep.outputs[2], lies.inputs[0])
    L(lies.outputs[0], white.inputs[0])
    L(tone.outputs[0], white.inputs[1])
    white.inputs[2].default_value = (.86, .9, .95, 1)
    L(white.outputs[0], b.inputs["Base Color"])
    return mat


class Tree:
    def __init__(self, seed):
        self.rng, self.v, self.f, self.n = np.random.default_rng(seed), [], [], 0

    def tube(self, P, r0, r1, sides):
        P = np.asarray(P, float)
        n = len(P)
        for i, p in enumerate(P):
            d = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]
            d /= np.linalg.norm(d)
            a = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0))
            a /= np.linalg.norm(a)
            b = np.cross(d, a)
            r = (r0 + (r1 - r0) * i / (n - 1)) * (1.35 if i == 0 and p[2] < .1 else 1)
            self.v += [p + r * (math.cos(k / sides * math.tau) * a + math.sin(k / sides * math.tau) * b) for k in range(sides)]
        for i in range(n - 1):
            for k in range(sides):
                q = (k + 1) % sides
                self.f.append([self.n + e for e in (i * sides + k, i * sides + q, (i + 1) * sides + q, (i + 1) * sides + k)])
        self.n += n * sides

    def grow(self, p, d, length, r, depth, s):
        """A branch from p along d; s = the habits of the kind."""
        rng, P, d = self.rng, [np.array(p, float)], np.array(d, float)
        steps = 4 if depth > 1 else 3
        dirs = [d]
        for _ in range(steps):
            d = d + rng.normal(0, s["crook"], 3) + (0, 0, s["up"] if depth > 1 else s["tip"])
            # Bend back when it would leave the crown.
            q = (P[-1] + d * length / steps - s["mid"]) / s["size"]
            over = np.linalg.norm(q)
            if over > 1: length *= .55; d = d - q / over * .12
            d /= np.linalg.norm(d)
            P.append(P[-1] + d * length / steps)
            dirs.append(d)
        thin = max(s["thin"], r * .55)
        self.tube(P, max(r, s["thin"]), thin if depth else s["thin"] * .7, 7 if depth > 2 else 5 if depth > 0 else 3)
        if depth == 0: return
        for k in range(s["fork"][min(depth, len(s["fork"])) - 1]):
            u = 1 if k == 0 else rng.uniform(.25, .98)
            i = min(steps - 1, int(u * steps))
            at = P[i] + (P[i + 1] - P[i]) * (u * steps - i)
            o = rng.normal(size=3)
            o -= dirs[i + 1] * (o @ dirs[i + 1])
            o /= np.linalg.norm(o)
            a = math.radians(rng.uniform(*s["angle"])) * (.45 if k == 0 else 1)
            if k and depth == 1 and rng.random() < s["gap"]: continue
            self.grow(at, dirs[i + 1] * math.cos(a) + o * math.sin(a), length * rng.uniform(.6, .8), thin * (.92 if k == 0 else .62), depth - 1, s)

    def done(self, root, mat):
        _obj("branches", self.v, self.f, root, mat, smooth=True)


def crown(seed, color, dark, trunk, r, cz, rw, rh, limbs, depth=4, lean=0.0, **habits):
    """A trunk that forks into limbs which fill the crown (centre cz, rw across, rh up)."""
    def build(root):
        t = Tree(seed)
        s = dict(crook=.17, up=.05, tip=.03, angle=(24, 58), fork=(3, 4, 4, 3), thin=.013, gap=.12, mid=np.array([lean, 0, cz]), size=(rw, rw, rh)) | habits
        top = np.array([lean, 0, trunk])
        t.tube([(0, 0, 0), (lean * .2, .03, trunk * .35), (lean * .6, -.03, trunk * .7), top], r, r * .74, 12)
        # The trunk goes on, thinner, and limbs leave it all the way up.
        high = cz + rh * .45 - trunk
        lead = lambda u: top + (lean * u + .22 * math.sin(u * 5), .18 * math.sin(u * 4 + 1) - .15, high * u)
        t.tube([lead(u) for u in (0, .25, .5, .75, 1)], r * .7, r * .13, 9)
        for i in range(limbs):
            f = i / max(1, limbs - 1)
            a, e = i * 2.4 + t.rng.uniform(-.3, .3), math.radians(t.rng.uniform(58, 76) * (1 - f) + 14 * f)
            d = np.array([math.cos(a) * math.sin(e), math.sin(a) * math.sin(e), math.cos(e)])
            t.grow(lead(f * .96), d, rw * (.84 - .46 * f) * t.rng.uniform(.85, 1.1), r * (.46 - .28 * f), depth, s)
        t.done(root, bark(color, dark))
    return build


def build_birch(root):
    t = Tree(7)
    s = dict(crook=.13, up=.06, tip=-.16, angle=(20, 45), fork=(4, 4, 3), thin=.011, mid=np.array([0, 0, 5.2]), size=(1.95, 1.95, 2.9), gap=0)
    P = [np.array(p) for p in ((0, 0, 0), (.08, 0, 2.4), (-.05, .05, 5), (.05, 0, 7.7))]
    t.tube(P, .13, .02, 10)
    t.done(root, bark("#e7e3d8", "#8d877b", .8))
    t = Tree(8)
    for k in range(24):
        u, a = k / 23, k * 2.4
        z = 2.5 + u * 4.8
        t.grow((0, 0, z), (math.cos(a) * .8, math.sin(a) * .8, .75), 1.75 * math.sin(math.pi * (.25 + .62 * u)), .045 - .022 * u, 2, s)
    t.done(root, bark("#6d5a50", "#4d3f39", .62))


def build_poplar(root):
    t = Tree(5)
    s = dict(crook=.07, up=.22, tip=.2, angle=(10, 26), fork=(3, 4, 3), thin=.012, mid=np.array([0, 0, 4.7]), size=(.8, .8, 4.1), gap=0)
    t.tube([(0, 0, 0), (.05, 0, 4), (0, 0, 8.7)], .24, .02, 9)
    for k in range(44):
        u, a = k / 43, k * 2.4
        t.grow((0, 0, 1.1 + u * 6.4), (math.cos(a) * .5, math.sin(a) * .5, 1), 1.8 - u * 1.1, .05 - .026 * u, 2, s)
    t.done(root, bark("#75675a", "#4e443b", .66))


def build_hazel(root):
    t = Tree(41)
    s = dict(crook=.1, up=.1, tip=.05, angle=(14, 40), fork=(3, 3, 3), thin=.011, mid=np.array([0, 0, 1.3]), size=(1.35, 1.3, 1.25), gap=0)
    for k in range(15):
        a = k * 2.4
        r = .12 + (k % 3) * .1
        t.grow((math.cos(a) * r, math.sin(a) * r, 0), (math.cos(a) * (.22 + k * .02), math.sin(a) * (.22 + k * .02), 1), 1.1, .032, 2, s)
    t.done(root, bark("#7a6552", "#51433a", .62))


def build_willow(root):
    crown(31, "#7a6a56", "#54483b", 1.9, .4, 4.0, 1.8, 1.5, 9, 3, lean=.3)(root)
    t = Tree(32)
    # The long yellow shoots hanging down all round.
    for k in range(230):
        a = k * 2.39996
        reach = 2.3 * math.sqrt(.12 + .88 * ((k * 7) % 230) / 230)
        z = 3.6 + 1.6 * math.sqrt(max(0, 1 - (reach / 2.5) ** 2)) * t.rng.uniform(.72, 1.06)
        low = max(.7, z - (.9 + (k % 7) * .36))
        x, y = .4 + math.cos(a) * reach, math.sin(a) * reach
        out = np.array([math.cos(a), math.sin(a), 0])
        w = t.rng.normal(0, .09, (2, 3)) * (1, 1, 0)
        t.tube([np.array((x, y, z)) - out * .75 - (0, 0, .25), np.array((x, y, z)) - out * .25, np.array((x, y, z - .12)) + out * .1, np.array((x, y, (z + low) / 2)) + out * .22 + w[0], np.array((x, y, low)) + out * .2 + w[1]], .02, .009, 3)
    t.done(root, bark("#a08645", "#7a6737", .8))


def shrub(seed, color, dark, clumps, canes, length, r=.022, snow=.6, spread=.9, depth=2, berries=None, **habits):
    """A bare bush: canes from the ground that fork until the shape of the leafy one is full.
    clumps: the leafy bush's, ((x, y, z), (a, b, c)); a cane keeps to the one it grows in."""
    def build(root):
        t, ends = Tree(seed), []
        for k in range(canes):
            (x, y, z), (a, b, c) = clumps[k % len(clumps)]
            z = c = (z + c) / 2          # its canes stand on the ground
            s = dict(crook=.2, up=.03, tip=-.02, angle=(22, 60), fork=(3, 3, 3), thin=.0115, gap=0, mid=np.array([x, y, z]), size=(a * 1.1, b * 1.1, c * 1.15)) | habits
            o = k * 2.4
            q = (.1 + .3 * ((k * 7) % canes) / canes)
            d = (math.cos(o) * spread * (.3 + q), math.sin(o) * spread * (.3 + q), .55 + .5 * ((k * 5) % canes) / canes)
            t.grow((x * .75 + math.cos(o) * a * q, y * .75 + math.sin(o) * b * q, 0), d, length * c * (.8 + .4 * ((k * 3) % 7) / 7), r, depth, s)
        t.done(root, bark(color, dark, snow))
        if berries:
            n, size, red = berries
            pick, V = np.random.default_rng(seed + 1), np.array(t.v)
            high = V[V[:, 2] > .35 * V[:, 2].max()]
            for p in high[pick.integers(len(high), size=n)]:
                props.part("ball", (size * pick.uniform(.8, 1.25),), tuple(p - (0, 0, .03)), props.M(red, "plain", .5), root, name="berry", segments=6)
    return build


BUSH = [((0, 0, .6), (.85, .8, .6)), ((.75, .3, .45), (.6, .55, .45)), ((-.7, -.2, .45), (.6, .55, .45))]
HAW = [((0, 0, .85), (.9, .85, .8)), ((.75, .4, .65), (.65, .6, .6)), ((-.7, -.3, .65), (.65, .6, .6)), ((.1, .5, 1.35), (.5, .5, .5))]
BRAMBLE = [((0, 0, .38), (.9, .7, .38)), ((1.0, .25, .3), (.7, .55, .3)), ((-1.0, -.2, .32), (.7, .55, .32)), ((.3, -.55, .25), (.7, .4, .25))]
ELDER = [((0, 0, 1.7), (.95, .9, .75)), ((.85, .25, 1.35), (.65, .6, .55)), ((-.8, -.2, 1.45), (.7, .6, .6)), ((.1, .4, 2.35), (.65, .6, .5))]
THORN = [((0, 0, .95), (.85, .8, .8)), ((.75, .3, .7), (.6, .55, .55)), ((-.75, -.2, .75), (.6, .55, .6)), ((-.1, .45, 1.45), (.5, .45, .45))]
SALLOW = [((0, 0, 1.05), (1.05, .95, .8)), ((.95, .25, .85), (.7, .6, .6)), ((-.9, -.2, .9), (.7, .65, .65)), ((.2, .5, 1.6), (.6, .55, .45))]
ROUND = [((0, 0, .75), (.95, .9, .72)), ((.5, -.45, .5), (.6, .5, .48)), ((-.6, .3, .6), (.6, .55, .5))]
# What keeps its green and what withers to straw, both with snow on them.
LADEN, STRAW = {"spruce": 1.0, "pine": 1.0, "gorse": .9, "juniper": .9}, ("reed", "heather", "fern")

BUILD = {
    "oak": crown(11, "#7d6b57", "#54473a", 1.9, .33, 4.9, 2.95, 2.5, 13, up=.02, crook=.24, angle=(30, 66)),
    "beech": crown(23, "#928e84", "#6a665d", 1.9, .3, 4.95, 2.8, 2.85, 14, up=.09, crook=.12, angle=(20, 48)),
    "birch": build_birch, "poplar": build_poplar, "willow": build_willow, "hazel": build_hazel,
    "bush": shrub(3, "#76624f", "#4c3f36", BUSH, 54, 1.0), "roundbush": shrub(151, "#7d6a55", "#50433a", ROUND, 54, .95),
    "hawthorn": shrub(17, "#6e6052", "#453a33", HAW, 52, .95, berries=(70, .036, "#a51f1c")),
    "bramble": shrub(61, "#80504a", "#553733", BRAMBLE, 60, 1.5, r=.018, snow=.5, up=-.08, tip=-.12),
    "dogrose": shrub(71, "#7a6a45", "#544a35", [((0, 0, .95), (1.05, .95, .95))], 34, .95, up=-.05, tip=-.16, berries=(60, .046, "#b8321f")),
    "elder": shrub(81, "#94886f", "#665c4c", ELDER, 30, .85, r=.05, spread=.7, depth=3),
    "blackthorn": shrub(91, "#4a3f3a", "#2c2523", THORN, 56, .95, crook=.28, angle=(35, 75), berries=(24, .042, "#33416f")),
    "sallow": shrub(121, "#93803f", "#66592f", SALLOW, 52, .95, up=.12, tip=.08, angle=(14, 38)),
    "dogwood": shrub(131, "#a5352c", "#76241f", [((0, 0, .95), (1.0, .9, .95))], 48, 1.0, up=.12, tip=.1, angle=(8, 26), snow=.75),
}


def meta(kind):
    trees, shrubs = (json.loads((ART / f).read_text())["props"] for f in ("props/props.json", "shrubs/shrubs.json"))
    return trees.get(kind) or shrubs[kind]


def leafy(kind):
    """The summer picture, in the size it has in the game."""
    m = meta(kind)
    if "src" not in m: return Image.open(ART / "props" / m["image"]).convert("RGBA")
    x, y, w, h = m["src"]
    return Image.open(ART / "shrubs/shrubs.webp").convert("RGBA").crop((x, y, x + w, y + h))


def straw(kind, out):
    """What withers: dead stalks (bracken a dull brown, heather browner still), the snow caught in them."""
    a = np.asarray(leafy(kind)).astype(np.float32)
    lum = a[..., :3] @ np.array([.3, .59, .11], np.float32)
    tone = np.clip((lum - 20) / 150, 0, 1)[..., None]
    low, high, much = {"reed": ((70, 52, 36), (226, 200, 146), .5), "fern": ((54, 40, 30), (172, 128, 84), .95),
                       "heather": ((52, 40, 36), (150, 116, 96), .9)}[kind]
    dry = np.array(low) * (1 - tone) + np.array(high) * tone
    # Down to its thin rim; the shadow (see-through, blue) stays as it is.
    plant = ((lum > 24) & ~((a[..., 3] < 200) & (a[..., 2] > a[..., 0] * 1.25) & (a[..., 2] > a[..., 1] * 1.1)))[..., None]
    # Needles and blades stand upright, so on them the snow holds where the light falls.
    if kind != "fern": dry = dry + (np.array((232, 238, 246)) - dry) * np.clip((tone - .3) * 2, 0, 1) * {"heather": .8, "reed": .3}[kind]
    a[..., :3] = np.where(plant, dry, a[..., :3])
    save(under_snow(a, kind, much), kind, out)


def laden(kind, out, much):
    """An evergreen: its own picture, a little greyer, under the snow."""
    a = np.asarray(leafy(kind)).astype(np.float32)
    bloom = (a[..., 0] > a[..., 1] * .98) & (a[..., 2] < a[..., 1] * .62)      # no flowers on the gorse
    a[bloom, :3] = a[bloom, :3] * (.42, .5, .75)
    save(under_snow(a, kind, much), kind, out)


def under_snow(a, kind, much):
    """This picture with the snow of render-iso-snow.py on it."""
    spec = importlib.util.spec_from_file_location("isosnow", HERE / "render-iso-snow.py")
    isosnow = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(isosnow)
    from iso_shrubs import SHRUBS
    isosnow.props.BUILDERS.update(SHRUBS)
    with tempfile.TemporaryDirectory() as t:
        white = isosnow.snow(kind, Path(t))
    white = white.convert("RGBa").resize(a.shape[1::-1], Image.LANCZOS).convert("RGBA")
    s = np.asarray(white).astype(np.float32)
    k = np.clip(s[..., 3:] / 255 * much, 0, 1) * (a[..., 3:] > 90)
    a[..., :3] = a[..., :3] * (1 - k) + s[..., :3] * k
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")


def save(im, kind, out):
    im.save(out / f"{kind}.webp", quality=80, alpha_quality=80, method=6)
    print(kind, im.size, (out / f"{kind}.webp").stat().st_size, flush=True)


def render(kind, out, samples):
    if kind in STRAW: return straw(kind, out)
    if kind in LADEN: return laden(kind, out, LADEN[kind])
    info = meta(kind)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    props.setup_render(samples)
    BUILD[kind](props.empty("root"))
    props.shadow_catcher("ground", [(-9, -9), (12, -9), (12, 9), (-9, 9)])
    props.camera(info["w"], info["h"], props.SPRITE_PX_PER_M, (info["pivot"]["x"], info["pivot"]["y"]))
    path = out / f"{kind}.png"
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    a = np.asarray(Image.open(path).convert("RGBA")).astype(np.float32)
    rgb, A = a[..., :3].copy(), a[..., 3].copy()
    dark = rgb.sum(-1) < 60
    # The faint sky shadow runs out before the frame does; what stays is the shadow of
    # the branches, see-through and a little blue like that of every other tree.
    H, W = A.shape
    y, x = np.mgrid[0:H, 0:W]
    edge = np.clip(np.minimum.reduce([x, y, W - 1 - x, H - 1 - y]) / 36, 0, 1)
    A = np.where(dark & (A < 215), np.clip(A - 12, 0, 255) ** 1.35 / 9 * edge * .8, A)
    A[A < 8] = 0
    s = (dark & (A < 150))[..., None]
    rgb = np.where(s, (30, 38, 66), np.clip(rgb * 1.12 + 6, 0, 255))
    im = Image.fromarray(np.dstack([rgb, A]).astype(np.uint8), "RGBA")
    path.unlink()
    save(im, kind, out)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ART / "bare"))
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--samples", type=int, default=48)
    args = ap.parse_args()
    Path(args.out).mkdir(parents=True, exist_ok=True)
    for kind in args.only or [*BUILD, *LADEN, *STRAW]:
        render(kind, Path(args.out), args.samples)
