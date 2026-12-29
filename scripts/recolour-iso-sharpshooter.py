#!/usr/bin/env python3
"""The French sharpshooter's sheets (fr8), made from the voltigeur's (fr5).

Same poses and cells: the blue coat becomes dark green, white cloth and belts a
dull grey-green, the red and the yellow plume are subdued, so he does not stand
out in the field. Writes full and half-resolution WebP and the JSON beside them.

  python scripts/recolour-iso-sharpshooter.py
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

DIR = Path(__file__).resolve().parents[1] / "graphics-lab/assets/sprites/iso"


def recolour(image: Image.Image) -> Image.Image:
    a = np.asarray(image.convert("RGBA")).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    top, low = a[..., :3].max(-1), a[..., :3].min(-1)
    light, sat = a[..., :3].mean(-1), (top - low) / np.maximum(top, 1)
    out = a.copy()

    def dye(mask, colour):
        for i, c in enumerate(colour):
            out[..., i] = np.where(mask, light * c, out[..., i])

    solid = a[..., 3] > 40
    dye(solid & (b >= g) & (b > r * 1.15) & (sat > .18), (.62, 1.08, .66))
    dye(solid & (sat < .22) & (light > 95), (.50, .55, .44))
    dye(solid & (r > g * 1.7) & (r > b * 1.5) & (light > 40), (.62, .60, .46))
    dye(solid & (r > 150) & (g > 120) & (b < 90), (.42, .62, .34))
    return Image.fromarray(out.clip(0, 255).astype("uint8"), "RGBA")


for path in sorted(DIR.glob("fr5_iso_*_atlas.json")):
    sheet = json.loads(path.read_text().replace("fr5_iso_", "fr8_iso_"))
    target = DIR / path.name.replace("fr5", "fr8")
    image = recolour(Image.open(DIR / sheet["meta"]["image"].replace("fr8", "fr5")))
    image.save(DIR / sheet["meta"]["image"], "WEBP", quality=88, alpha_quality=95, method=6)
    half = sheet["meta"].get("half")
    if half:
        image.convert("RGBa").resize((image.width // 2, image.height // 2), Image.LANCZOS).convert("RGBA").save(
            DIR / half["image"], "WEBP", quality=88, alpha_quality=95, method=6)
    target.write_text(json.dumps(sheet, indent=1) + "\n", encoding="utf8")
    print(target.name)
