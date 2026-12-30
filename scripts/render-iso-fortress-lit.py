#!/usr/bin/env python3
"""The lit windows and gate lamps of the fortress (after dusk).

The model and the camera of render-iso-fortress.py, but only panes and lamps shine;
what stands before them hides them. Every part of the fort that has light gets a crop
at half size, laid over its own picture by src/systems/rendering/fortress-art-v1.js.
Writes fortress.webp and fortress.json: name -> [x, y, w, h on the sheet, dx, dy from the middle of the yard].

    python scripts/render-iso-fortress-lit.py --work /tmp/x [--out graphics-lab/assets/iso/lit]
"""
import argparse
import importlib.util
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
spec = importlib.util.spec_from_file_location("fortress", HERE / "render-iso-fortress.py")
fort = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fort)
PAD = 26          # px round the panes for their glow; the gate lamps need more
LAMPS = 80


def glow(name, v):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    e, o = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
    e.inputs["Color"].default_value = (v, v, v, 1)
    t.links.new(e.outputs[0], o.inputs["Surface"])
    return m


def only_light():
    black, lit = glow("black", 0), [glow(f"lit{i}", v) for i, v in enumerate((1, .8, .62))]
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        p, name = o.location, o.name.split(".")[0]
        # The doors and fanlights of the casemates sit a hair behind the wall that closes the vault.
        if name in ("fanlight", "leaves", "fill", "pane") or name == "bar" and p.y > 5:
            o.location.y -= {"fanlight": .08, "pane": .09, "leaves": .12, "fill": .12}.get(name, .13)
        h = (abs(int(p.x * 731 + p.y * 1171 + p.z * 393)) * 2654435761 >> 7) % 100
        # A quarter of the rooms is dark; the lamps at the gate always burn.
        on = name == "lamp" or name in ("glass", "pane", "fanlight") and h >= 24
        mat = lit[0 if name == "lamp" else h % 3] if on else black
        if not o.material_slots:
            o.data.materials.append(mat)
        for slot in o.material_slots:
            slot.link = "OBJECT"
            slot.material = mat


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=HERE.parent / "graphics-lab/assets/iso/lit")
    args = ap.parse_args()
    args.work.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    fort.setup_render(12)
    fort.camera(fort.W, fort.H, fort.SCALE, fort.PIVOT)
    fort.everything()
    only_light()
    whole = lambda k: k[0] in fort.WALLS + fort.STATIC + ("shut",) or k[0] in fort.PROPS and not k[0].startswith("tree")
    fort.shot(args.work, "lit", whole, whole, 12)
    a = np.asarray(Image.open(args.work / "lit.png").convert("RGBA")).astype(np.float32) / 255
    ids = np.load(args.work / "lit-id.npy")
    names = {v: k for k, v in json.loads((args.work / "lit.json").read_text()).items()}
    M, crops = a[..., 0] * a[..., 3], []
    for n, name in names.items():
        mine = np.where(ids == n, M, 0)
        ys, xs = np.nonzero(mine > .3)
        if len(xs) < 12:
            continue
        gate = name.startswith("front")
        pad = LAMPS if gate else PAD
        x0, x1, y0, y1 = max(0, xs.min() - pad), min(fort.W, xs.max() + pad), max(0, ys.min() - pad), min(fort.H, ys.max() + pad)
        pane = Image.fromarray((np.clip(mine[y0:y1, x0:x1], 0, 1) * 255).astype(np.uint8))
        near, far = (np.asarray(pane.filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255 for r in (2.6, 9))
        m = np.asarray(pane).astype(np.float32) / 255
        alpha = np.maximum(np.clip(m * 1.15, 0, 1) * .96, np.clip(near * .55 + far * .75, 0, .5))
        if gate:                 # the light of the two lamps on the wall and the road
            Y, X = np.mgrid[y0:y1, x0:x1]
            low = ys > ys.max() - 14
            for side in (xs < xs.mean(), xs >= xs.mean()):
                cx, cy = xs[low & side].mean(), ys[low & side].mean()
                alpha = np.maximum(alpha, .46 * np.clip(1 - np.hypot(X - cx, Y - cy) / LAMPS, 0, 1) ** 1.7)
        w = np.clip(m * 1.2, 0, 1)[..., None]
        rgb = np.array([255, 158, 62]) * (1 - w) + np.array([255, 214, 128]) * w
        im = Image.fromarray(np.dstack([rgb, alpha * 255]).astype(np.uint8), "RGBA")
        crops.append((name, im.resize(((im.width + 1) // 2, (im.height + 1) // 2), Image.LANCZOS), int(x0 - fort.PIVOT[0]), int(y0 - fort.PIVOT[1])))
    crops.sort(key=lambda c: -c[1].height)
    width, x, y, shelf, meta = max(512, max(c[1].width for c in crops) + 8), 4, 4, 0, {}
    for name, im, dx, dy in crops:
        if x + im.width + 4 > width:
            x, y, shelf = 4, y + shelf + 4, 0
        meta[name] = [x, y, im.width, im.height, dx, dy]
        x, shelf = x + im.width + 4, max(shelf, im.height)
    sheet = Image.new("RGBA", (width, y + shelf + 4))
    for name, im, *_ in crops:
        sheet.paste(im, tuple(meta[name][:2]))
    sheet.save(args.out / "fortress.webp", "WEBP", quality=55, alpha_quality=60, method=6)
    (args.out / "fortress.json").write_text(json.dumps(meta, separators=(",", ":")) + "\n")
    print(sheet.size, (args.out / "fortress.webp").stat().st_size, list(meta), flush=True)


if __name__ == "__main__":
    main()
