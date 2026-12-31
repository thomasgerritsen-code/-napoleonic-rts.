#!/usr/bin/env python3
"""Put newly rendered march frames into the iso atlases that already exist.

Only the cells of the march are replaced; every other picture of the sheet stays. For each
prefix (fr, br2, fro, frw ...) it takes <frames>/*/<prefix>_iso_march_<dir>_0<n>.png, averages it
back to the size of a cell and writes the sheet and its half-size copy anew.

  python3 scripts/replace-iso-march.py --frames art/frames/iso-march fr br fr2 fro
"""
import argparse, json
from pathlib import Path
import numpy as np
from PIL import Image

ATLASES = Path(__file__).resolve().parents[1] / "graphics-lab/assets/sprites/iso"


def cell(path, w, h):
    a = np.asarray(Image.open(path).convert("RGBA")).astype(np.float64)
    n = a.shape[0] // h
    assert a.shape[:2] == (h * n, w * n), path
    alpha = a[..., 3:] / 255
    a = np.concatenate([a[..., :3] * alpha, a[..., 3:]], 2).reshape(h, n, w, n, 4).mean((1, 3))
    a[..., :3] /= np.maximum(a[..., 3:] / 255, 1e-6)
    a[a[..., 3] < 16] = 0     # render speckle, as pack-iso-atlas.py clears it
    return Image.fromarray(np.clip(a + .5, 0, 255).astype(np.uint8), "RGBA")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frames", required=True)
    ap.add_argument("--out", default=str(ATLASES))
    ap.add_argument("prefixes", nargs="+")
    args = ap.parse_args()
    found = {p.stem: p for p in Path(args.frames).rglob("*_iso_march_*.png")}
    for prefix in args.prefixes:
        path = next(p for p in sorted(ATLASES.glob(f"{prefix}_iso_*_atlas.json")) if f"{prefix}_iso_march_e_01" in json.loads(p.read_text())["frames"])
        sheet = json.loads(path.read_text()); meta = sheet["meta"]; image = Image.open(ATLASES / meta["image"]).convert("RGBA"); n = 0
        for name, f in sheet["frames"].items():
            if "_iso_march_" in name:
                q = f["frame"]; image.paste(cell(found[name], q["w"], q["h"]), (q["x"], q["y"])); n += 1
        out = Path(args.out); image.save(out / meta["image"], "WEBP", quality=90, alpha_quality=100, method=6)
        w, h = image.size; half = image.convert("RGBa").resize((w // 2, h // 2), Image.LANCZOS).convert("RGBA")
        half.save(out / meta["half"]["image"], "WEBP", quality=90, alpha_quality=100, method=6); print(path.name, n)


if __name__ == "__main__":
    main()
