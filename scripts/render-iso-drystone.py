#!/usr/bin/env python3
"""The dry stone walls in the open country (src/systems/terrain/field-walls-v1.js): one piece of four metres for each of
eight ways it can lie (22.5 degrees apart; the other eight are the same wall), and the snow on it.

  python scripts/render-iso-drystone.py [--samples 48]

Writes graphics-lab/assets/iso/wild/drystone.webp, its frames in drystone.json, and iso/snow/drystone.webp.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import random
import sys
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ART = HERE.parent / "graphics-lab/assets/iso"
SCALE, WAYS, LENGTH = 0.75, 8, 4.0


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


snow = load("render_iso_snow", "render-iso-snow.py")
props = snow.props
from iso_blender_common import part  # noqa: E402

TONES = ("#9a9484", "#878273", "#aaa392", "#7b776b", "#938a74", "#a69c84")


def wall(root):
    """Flat field stones laid without mortar, narrower towards the top, upright copes on it, moss and grass at its foot."""
    rng, M = random.Random(8), props.M
    half = LENGTH / 2
    part("box", (LENGTH - 0.1, 0.34, 0.74), (0, 0, 0.37), M("#4a463c", "dirt", 0.95), root, name="core")
    z, row = 0.0, 0
    while z < 0.78:
        high = rng.uniform(0.11, 0.17)
        depth = 0.62 - z * 0.24
        for s in (-1, 1):
            x = -half - rng.uniform(0, 0.2)
            while x < half:
                long = rng.uniform(0.22, 0.52)
                a, b = max(x, -half), min(x + long, half)
                if b - a > 0.08:
                    moss = z < 0.2 and rng.random() < 0.3
                    part("box", (b - a - 0.025, 0.24, high - 0.018), ((a + b) / 2, s * (depth / 2 - 0.12 + rng.uniform(-0.02, 0.03)), z + high / 2),
                         M("#6d7448" if moss else rng.choice(TONES), "dirt", 0.95, scale=2.2, alt="#6f6b5d"), root,
                         rot=(rng.uniform(-4, 4), rng.uniform(-3, 3), rng.uniform(-4, 4)), name="stone")
                x += long
        z += high
        row += 1
    x = -half
    while x < half - 0.06:
        w = rng.uniform(0.1, 0.2)
        part("box", (w - 0.02, rng.uniform(0.4, 0.5), rng.uniform(0.2, 0.3)), (min(x + w / 2, half - w / 2), rng.uniform(-0.02, 0.02), z + 0.11),
             M(rng.choice(TONES), "dirt", 0.95, scale=2.2, alt="#6f6b5d"), root, rot=(rng.uniform(-5, 5), rng.uniform(-10, 10), rng.uniform(-4, 4)), name="cope")
        x += w
    for _ in range(7):
        s, q = rng.choice((-1, 1)), rng.uniform(0.08, 0.17)
        part("ball", (q,), (rng.uniform(-half + 0.2, half - 0.2), s * rng.uniform(0.42, 0.62), q * 0.4), M(rng.choice(TONES), "dirt", 0.95, scale=2.2), root, name="fallen")
    for _ in range(26):
        s, q = rng.choice((-1, 1)), rng.uniform(0.07, 0.15)
        part("cone", (q * 0.5, q * 2.2, 0.0), (rng.uniform(-half, half), s * rng.uniform(0.32, 0.5), q), M(rng.choice(("#6f8a45", "#7f9450", "#5c763a")), "leaves", 0.95), root,
             rot=(rng.uniform(-18, 18), rng.uniform(-18, 18), 0), name="tuft", segments=5)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--samples", type=int, default=48)
    args = ap.parse_args(argv)
    art, white, frames = [], [], []
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        for i in range(WAYS):
            key = f"drystone_{i}"
            props.BUILDERS[key], props.YAW[key] = wall, i * 180 / WAYS
            meta = props.render_prop(key, tmp, args.samples)
            im = Image.open(tmp / meta["image"]).convert("RGBA")
            size = (round(im.width * SCALE), round(im.height * SCALE))
            art.append(snow.half(im, *size))
            white.append(snow.half(snow.snow(key, tmp), *size))
            frames.append({"w": size[0], "h": size[1], "px": round(meta["pivot"]["x"] * SCALE, 1), "py": round(meta["pivot"]["y"] * SCALE, 1)})
    wide, x, y, row = max(f["w"] for f in frames) * 4 + 4, 0, 0, 0
    for f in frames:
        if x + f["w"] > wide:
            x, y, row = 0, y + row + 1, 0
        f["x"], f["y"] = x, y
        x, row = x + f["w"] + 1, max(row, f["h"])
    sheets = [Image.new("RGBA", (wide, y + row), (0, 0, 0, 0)) for _ in range(2)]
    for f, a, b in zip(frames, art, white):
        sheets[0].paste(a, (f["x"], f["y"])); sheets[1].paste(b, (f["x"], f["y"]))
    sheets[0].save(ART / "wild/drystone.webp", "WEBP", quality=88, alpha_quality=100, method=6)
    snow.save(snow.half(sheets[1], (wide + 1) // 2, (y + row + 1) // 2), ART / "snow/drystone.webp")
    (ART / "wild/drystone.json").write_text(json.dumps({"pxPerM": round(props.SPRITE_PX_PER_M * SCALE, 4), "lengthM": LENGTH,
                                                        "source": "scripts/render-iso-drystone.py (Blender, original procedural model)", "frames": frames}, indent=1, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
