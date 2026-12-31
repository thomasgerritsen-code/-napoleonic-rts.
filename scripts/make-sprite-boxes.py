"""Where the picture is in the cells of the iso sprite sheets.

A soldier fills about a quarter of his cell; the rest is empty, but drawn all
the same. For every motion of every kind of sheet this takes the box that holds
its figures in all uniforms, and writes src/systems/rendering/iso-sprite-boxes.js, which
iso-view-v1 draws by. Run it again after changing a sheet:

    python scripts/make-sprite-boxes.py

tests/sprite-boxes-v1.spec.js fails when a figure sticks out of its box.
"""
import glob
import json
import os
import re
from multiprocessing import Pool

from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SHEETS = os.path.join(ROOT, "graphics-lab/assets/sprites/iso")
OUT = os.path.join(ROOT, "src/systems/rendering/iso-sprite-boxes.js")
MARGIN = 4      # room for smoothing (and the light along a man's edge)
FAINT = 2       # an opacity (of 255) nobody sees


def boxes_of(path: str):
    sheet = json.load(open(path))
    kind = re.match(r".*/.+?_iso_(.+)_atlas\.json$", path).group(1)
    alpha = Image.open(os.path.join(SHEETS, sheet["meta"]["image"])).convert("RGBA").getchannel("A")
    alpha = alpha.point(lambda v: 255 if v > FAINT else 0)
    out = {}
    for motion, names in sheet["animations"].items():
        for name in names:
            f = sheet["frames"][name]["frame"]
            box = alpha.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"])).getbbox()
            if box:
                out[motion] = union(out.get(motion), box + (f["w"], f["h"]))
    return kind, out


def union(a, b):
    if not a:
        return b
    assert a[4:] == b[4:], "one kind of sheet, one size of cell"
    return (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])) + b[4:]


def main():
    kinds = {}
    with Pool() as pool:
        for kind, motions in pool.imap(boxes_of, sorted(glob.glob(SHEETS + "/*_atlas.json"))):
            for motion, box in motions.items():
                kinds.setdefault(kind, {})[motion] = union(kinds.get(kind, {}).get(motion), box)
    lines = []
    for kind, motions in sorted(kinds.items()):
        cells = []
        for motion, (x0, y0, x1, y1, w, h) in sorted(motions.items()):
            # Even numbers: the half-size sheets are cut on whole pixels too.
            x0, y0 = max(0, x0 - MARGIN) // 2 * 2, max(0, y0 - MARGIN) // 2 * 2
            x1, y1 = min(w, (x1 + MARGIN + 1) // 2 * 2), min(h, (y1 + MARGIN + 1) // 2 * 2)
            cells.append(f"{motion}:[{x0},{y0},{x1 - x0},{y1 - y0}]")
        lines.append(f"  {kind}:{{{','.join(cells)}}}")
    with open(OUT, "w") as f:
        f.write("'use strict';\n// Written by scripts/make-sprite-boxes.py: per kind of sheet and motion, the part of the cell\n"
                "// [x, y, w, h] that holds a figure. The rest is empty and need not be drawn.\n"
                "window.__ISO_SPRITE_BOXES__ = {\n" + ",\n".join(lines) + "\n};\n")
    print(sum(map(len, kinds.values())), "boxes", os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
