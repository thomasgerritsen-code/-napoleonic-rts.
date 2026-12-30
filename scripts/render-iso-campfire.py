#!/usr/bin/env python3
"""The hearth of a bivouac: a ring of stones, burning logs, a kettle on a tripod, for the iso view.

  python scripts/render-iso-campfire.py      -> graphics-lab/assets/iso/fire/campfire.webp

The flames over it are those of make-iso-fire.py (src/systems/rendering/campfires-v1.js).
"""
import importlib.util
import math
import sys
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
spec = importlib.util.spec_from_file_location("props", HERE / "render-iso-props.py")
props = importlib.util.module_from_spec(spec)
spec.loader.exec_module(props)
M, part, empty = props.M, props.part, props.empty


def build(root):
    stone, brand, char = M("#8d877a", "plain", .9), M("#4a3524", "bark", .9), M("#1f1a17", "bark", .95)
    dark = M("#4a3524", "planks", .8)
    part("cyl", (.62, .02), (0, 0, .01), M("#2b2622", "dirt", 1), root, name="ash", segments=20)
    for i in range(11):
        a = i / 11 * math.tau
        part("ball", (.15 + (i % 3) * .025, 1.15, .9, .75), (.66 * math.cos(a), .66 * math.sin(a), .08), stone, root, rot=(0, 0, i * 50), name="stone", segments=9)
    for i in range(5):
        part("cyl", (.075, 1.0), (0, 0, .16), brand if i % 2 else char, root, rot=(0, 74, i * 36), name="brand", segments=8)
    for i in range(3):
        a = i * 2.094 + .5
        part("cyl", (.032, 2.0), (.42 * math.cos(a), .42 * math.sin(a), .9), dark, root, rot=(0, -25, math.degrees(a)), name="tripod", segments=6)
    iron = M("#26272a", "plain", .5, metal=.6)
    part("cyl", (.012, .75), (0, 0, 1.4), iron, root, name="chain", segments=5)
    part("ball", (.25, 1, 1, .85), (0, 0, .92), iron, root, name="kettle", segments=14)
    for i in range(4):          # firewood beside it
        part("cyl", (.07, .9), (1.25 + (i % 2) * .15, -.35 + (i // 2) * .05, .08 + (i // 2) * .13), brand, root, rot=(90, 0, 14 + i * 5), name="log", segments=8)


props.BUILDERS["campfire"] = build
with tempfile.TemporaryDirectory() as t:
    info = props.render_prop("campfire", Path(t), 48)
    im = Image.open(Path(t) / "campfire.png").convert("RGBA")
    out = HERE.parent / "graphics-lab/assets/iso/fire/campfire.webp"
    im.save(out, "WEBP", quality=84, alpha_quality=85, method=6)
print(info["w"], info["h"], info["pivot"], out.stat().st_size)
