#!/usr/bin/env python3
"""Lit windows for the buildings of the iso view.

The same models and frames as render-iso-props.py and render-iso-village.py, but
only the window panes, glowing, with a soft light around them; some rooms stay
dark. The game lays such a picture over the building's own at dusk
(src/systems/rendering/lit-windows-v1.js). Files get the names of the snow pictures.

  python scripts/render-iso-lit.py [--only cottage house:inn ...] [--part 0/3]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
spec = importlib.util.spec_from_file_location("render_iso_snow", HERE / "render-iso-snow.py")
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
props, village, ART, half = base.props, base.village, base.ART, base.half
PANES = ("#1d262c", "#1b242b", "#33465a")


def panes_only():
    """Every pane shines, all else is black (and hides the panes behind it)."""
    def glow(name, strength):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        e, o = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
        e.inputs["Color"].default_value = (strength, strength, strength, 1)
        t.links.new(e.outputs[0], o.inputs["Surface"])
        return m
    black, lit = glow("black", 0), [glow(f"lit{i}", v) for i, v in enumerate((1, .8, .62))]
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        # Which rooms are dark is fixed by where the window is.
        p = o.location
        h = (abs(int(p.x * 731 + p.y * 1171 + p.z * 393)) * 2654435761 >> 7) % 100
        for slot in o.material_slots:
            pane = slot.material and (slot.material.name.startswith(PANES) or o.name.startswith("window"))
            slot.material = black if not pane or h < 38 else lit[h % 3]
    return None


props.normal_override = panes_only


def light_of(kind: str, tmp: Path) -> Image.Image | None:
    props.render_prop(kind, tmp, 8, normals=True)
    im = Image.open(tmp / f"{kind}_n.png").convert("RGBA")
    a = np.asarray(im).astype(np.float32) / 255
    pane = Image.fromarray((np.clip(a[..., 0], 0, 1) * 255).astype(np.uint8))
    if np.asarray(pane).max() < 60:
        return None
    M = np.asarray(pane).astype(np.float32) / 255
    near, far = (np.asarray(pane.filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255 for r in (3.2, 11))
    halo = np.clip(near * .55 + far * .75, 0, .5)
    alpha = np.maximum(np.clip(M * 1.15, 0, 1) * .96, halo)
    w = np.clip(M * 1.2, 0, 1)[..., None]
    # Not a flat yellow: brighter low in the pane, where the candle stands.
    rgb = np.array([255, 158, 62]) * (1 - w) + np.array([255, 214, 128]) * w
    return Image.fromarray(np.dstack([rgb, alpha * 255]).astype(np.uint8), "RGBA")


def save(im: Image.Image, path: Path) -> None:
    im.save(path, "WEBP", quality=55, alpha_quality=60, method=6)
    print(path.name, im.size, path.stat().st_size, flush=True)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--part", default="0/1")
    ap.add_argument("--out", default=str(ART / "lit"))
    args = ap.parse_args(argv)
    P = {k: m for d in ("props", "trades", "nations") for k, m in json.loads((ART / d / "props.json").read_text())["props"].items()}
    V, L = (json.loads((ART / "village" / f).read_text()) for f in ("village.json", "village-light.json"))
    jobs = [("prop", k) for k in P if k not in base.PLANTS and not k.endswith("site")] + [("house", k) for k in V["kinds"] if k not in ("fence", "hedge")]
    part, of = map(int, args.part.split("/"))
    jobs = [j for i, j in enumerate(jobs) if i % of == part and (not args.only or j[1] in args.only or j[0] + ":" + j[1] in args.only)]
    out = Path(args.out)
    out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        for sort, kind in jobs:
            if sort == "prop":
                im = light_of(kind, tmp)
                if im:
                    if im.size != (P[kind]["w"], P[kind]["h"]):
                        raise SystemExit(f"{kind}: model {im.size} is not the art")
                    save(im, out / f"{kind}.webp")
                else:
                    print(kind, "has no windows", flush=True)
                continue
            build, frames, small = village.KINDS[kind][0], V["kinds"][kind]["frames"], L["kinds"][kind]
            size = lambda fs: (max(f["x"] + f["w"] for f in fs), max(f["y"] + f["h"] for f in fs))
            sheet, light = (Image.new("RGBA", size(fs), (0, 0, 0, 0)) for fs in (frames, small["frames"]))
            some = False
            for i, f in enumerate(frames):
                key = f"{kind}_{i}"
                props.BUILDERS[key], props.YAW[key] = build, i * 360 / len(frames)
                im = light_of(key, tmp)
                if not im:
                    continue
                some = True
                fit = half(im, f["w"], f["h"])
                sheet.paste(fit, (f["x"], f["y"]))
                if i % 2 == 0:
                    q = small["frames"][i // 2]
                    light.paste(fit if (q["w"], q["h"]) == fit.size else half(im, q["w"], q["h"]), (q["x"], q["y"]))
            if some:
                for name, im in (("village", sheet), ("light", light)):   # half size, as the snow: soft light needs no more
                    save(half(im, (im.width + 1) // 2, (im.height + 1) // 2), out / f"{name}-{kind}.webp")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
