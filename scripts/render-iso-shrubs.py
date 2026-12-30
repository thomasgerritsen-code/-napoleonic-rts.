#!/usr/bin/env python3
"""Render the shrubs (iso_shrubs.py) and pack them into one sheet: shrubs.webp + shrubs.json.

One texture for all of them keeps the graphics memory of a phone free.
  python scripts/render-iso-shrubs.py --out graphics-lab/assets/iso/shrubs
"""
import argparse
import importlib.util
import json
import sys
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
spec = importlib.util.spec_from_file_location("props", HERE / "render-iso-props.py")
props = importlib.util.module_from_spec(spec)
spec.loader.exec_module(props)
from iso_shrubs import LATE, SHRUBS  # noqa: E402

WIDE, HIGH = 512, 640


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="graphics-lab/assets/iso/shrubs")
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--raw", help="keep the single pictures here and reuse those already there")
    a = ap.parse_args()
    raw = Path(a.raw or tempfile.mkdtemp()).resolve()
    raw.mkdir(parents=True, exist_ok=True)
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    metas = {}
    for kind, build in [*SHRUBS.items(), *((f"{k}_late", f) for k, f in LATE.items())]:
        note = raw / f"{kind}.json"
        if not note.exists() or (a.only and kind in a.only):
            props.BUILDERS[kind] = build
            note.write_text(json.dumps(props.render_prop(kind, raw, a.samples)))
        metas[kind] = json.loads(note.read_text())
    # Shelves, the tallest first; the largest scale at which they all fit.
    order = sorted(metas, key=lambda k: -metas[k]["h"])
    for step in range(100, 20, -2):
        k, x, y, row, spots, ok = step / 100, 1, 1, 0, {}, True
        for kind in order:
            w, h = round(metas[kind]["w"] * k), round(metas[kind]["h"] * k)
            if x + w + 1 > WIDE:
                x, y, row = 1, y + row + 1, 0
            if y + h + 1 > HIGH:
                ok = False
                break
            spots[kind] = (x, y, w, h)
            x, row = x + w + 1, max(row, h)
        if ok:
            break
    sheet, table = Image.new("RGBA", (WIDE, HIGH)), {}
    for kind, (x, y, w, h) in spots.items():
        m = metas[kind]
        sheet.paste(Image.open(raw / f"{kind}.png").convert("RGBA").resize((w, h), Image.LANCZOS), (x, y))
        table[kind] = {"src": [x, y, w, h], "w": m["w"], "h": m["h"], "pivot": m["pivot"], "footprint": m["footprint"], "heightM": m["heightM"]}
    sheet.save(out / "shrubs.webp", quality=88, method=6, alpha_quality=90)
    (out / "shrubs.json").write_text(json.dumps({"image": "shrubs.webp", "scale": k, "source": "scripts/render-iso-shrubs.py (Blender, original procedural models)", "props": table}, indent=1, sort_keys=True) + "\n")
    print("scale", k, (out / "shrubs.webp").stat().st_size)


if __name__ == "__main__":
    main()
