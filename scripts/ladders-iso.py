#!/usr/bin/env python3
"""Make the scaling ladders stand out from the wall: fresh wood, stouter poles and a shadow on the stone.

    python3 scripts/ladders-iso.py

Run once after the fieldworks are rendered and relit (fieldworks.json gets a mark)."""
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent / "graphics-lab/assets/iso"


def stout(im):
    """A pixel thicker all round, in the colour of the wood beside it, and lighter."""
    a = np.asarray(im, float)
    soft = np.asarray(im.filter(ImageFilter.BoxBlur(1)), float)
    alpha = np.maximum(a[..., 3], np.clip(soft[..., 3] * 1.9, 0, 255))
    w = a[..., 3:] / 255
    pre = Image.fromarray(np.dstack([a[..., :3] * w, a[..., 3]]).clip(0, 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(1))
    near = np.asarray(pre, float)
    rgb = a[..., :3] * w + near[..., :3] / np.maximum(near[..., 3:] / 255, 1e-3) * (1 - w)
    light = (rgb * 1.42 + [22, 17, 6]).clip(0, 250)
    return Image.fromarray(np.dstack([light, alpha]).clip(0, 255).astype(np.uint8))


def main():
    book = ROOT / "fieldworks/fieldworks.json"
    meta = json.loads(book.read_text())
    if meta.get("ladders"):
        raise SystemExit("done already: render and relight the fieldworks first")
    done = json.loads((ROOT / "relit.json").read_text())
    for name, shade in (("longladder", {"longladder", "longladderback"}), ("storm", {"ladder", "ladderback"})):
        s = meta["sheets"][name]
        path = ROOT / "fieldworks" / s["image"]
        sheet = Image.open(path).convert("RGBA")
        for frame, places in s["frames"].items():
            if "ladder" not in frame and frame != "carried":
                continue
            for x, y in places:
                box = (x, y, x + s["w"], y + s["h"])
                wood = stout(sheet.crop(box))
                out = Image.new("RGBA", wood.size)
                if frame in shade:
                    dark = Image.new("RGBA", wood.size, (20, 14, 8, 0))
                    dark.putalpha(wood.getchannel("A").point(lambda v: int(v * .5)).filter(ImageFilter.GaussianBlur(.8)))
                    out.alpha_composite(dark, (5, 2))
                out.alpha_composite(wood)
                sheet.paste(out, box)
        sheet.save(path, quality=90, method=6, alpha_quality=92)
        done[f"fieldworks/{s['image']}"] = hashlib.sha1(path.read_bytes()).hexdigest()[:12]
        print(name, path.stat().st_size // 1024, "KB")
    meta["ladders"] = 1
    book.write_text(json.dumps(meta, separators=(",", ":")) + "\n")
    (ROOT / "relit.json").write_text("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in done.items()) + "\n}\n")


if __name__ == "__main__":
    main()
