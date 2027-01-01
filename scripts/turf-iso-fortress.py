#!/usr/bin/env python3
"""Let real turf grow on the fortress: blades on its banks and yard as on the land around it.

    python3 scripts/turf-iso-fortress.py [--out graphics-lab/assets/iso/fortress]

Run once after cut-iso-fortress.py and relight-iso.py (it marks fortress.json and stops when
that is there). The banks came out of the render as smooth green felt, the yard ended in a
ruled line against their foot and hair lines ran over the walk where two pieces meet. This
lays grass on all that is green, crumbs on what is trodden, fills the hair lines, lets the
yard run on under the foot of the bank and thins that foot out into it."""
import argparse
import hashlib
import importlib.util
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("cut", HERE / "cut-iso-fortress.py")
cut = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cut)
TILE, GROUND = 512, .85      # the ground keeps more detail than before, or the blades would be a blur
SIDES = (470, 660, -262, 112)      # where the long banks left and right run down into the yard (px from its middle)


# The roofs in the yard sheet (px): where snow lies (snow-cover-v1). Thatch has the colour of the timber under it.
ROOFS = [[463, 111, 169, 88], [632, 137, 50, 62], [668, 111, 14, 26], [463, 199, 36, 22], [527, 199, 109, 22], [663, 199, 19, 22], [710, 55, 157, 89], [15, 415, 188, 104],
         [16, 45, 61, 236], [102, 45, 87, 236], [77, 195, 25, 86], [209, 60, 238, 118]]
# A hair of the tree behind the stores was cut out with them.
STRAY = [(10, 410, 198, 5), (203, 410, 5, 192)]


def tiles():
    """Turf and crumbs that repeat without a seam, as in field-marks-v1.js."""
    rnd, n, tau = np.random.default_rng(71), 3, math.tau
    def draw(paint):
        im = Image.new("RGBA", (TILE * n, TILE * n))
        paint(im)
        return np.asarray(im.resize((TILE, TILE), Image.BOX), float)
    def over(base, top):
        a, b = top[..., 3:] / 255, base[..., 3:] / 255
        c = a + b * (1 - a)
        return np.concatenate([(top[..., :3] * a + base[..., :3] * b * (1 - a)) / np.maximum(c, 1e-6), c * 255], 2)
    waves = lambda x, y: math.sin((x * 3 + y * 2) / TILE * tau) + math.sin((x * 2 - y * 5) / TILE * tau + 1.3) + math.sin((x * 7 + y * 4) / TILE * tau + 4) * .7
    turf = np.zeros((TILE, TILE, 4))
    for colour, width, count, lift, far in (((20, 30, 8, 62), 1.5, 3000, 0, 1), ((44, 62, 14, 84), 1.3, 3400, 1, 1.15), ((128, 146, 48, 92), 1.1, 3200, 1.5, 1.1), ((220, 222, 132, 84), 1, 2100, 2, 1), ((255, 248, 196, 60), .9, 500, 2.5, .9)):
        def blades(im):
            d = ImageDraw.Draw(im)
            for _ in range(count):
                x, y = rnd.random(2) * TILE
                thick = (waves(x, y) + 2.7) / 5.4
                if rnd.random() > .25 + thick:
                    continue
                h = (2.8 + rnd.random() * 4.8) * (.7 + thick * .6) * far
                lean = (rnd.random() - .38) * h * .8
                for dx in (-TILE, 0, TILE):
                    for dy in (-TILE, 0, TILE):
                        X, Y = x + dx, y + dy - lift
                        if -12 < X < TILE + 12 and -12 < Y < TILE + 12:
                            d.line([(X * n, Y * n), ((X + lean * .25) * n, (Y - h * .55) * n), ((X + lean) * n, (Y - h) * n)], fill=colour, width=max(1, round(width * n)))
        turf = over(turf, draw(blades))
    def crumbs(im):
        d = ImageDraw.Draw(im)
        for _ in range(3200):
            x, y, s = rnd.random() * (TILE - 4), rnd.random() * (TILE - 4), .5 + rnd.random() * 1.2
            d.rectangle([x * n, y * n, (x + s * 1.4) * n, (y + s * .8) * n], fill=(40, 26, 12, int(25 + rnd.random() * 55)) if rnd.random() < .55 else (255, 240, 206, int(25 + rnd.random() * 55)))
    return turf, draw(crumbs)


def kinds(rgb):
    """How much of each pixel is grass, and how much trodden earth."""
    soft = np.asarray(Image.fromarray(rgb.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2)), float)
    r, g, b = soft[..., 0], soft[..., 1], soft[..., 2]
    k, rich = (r - g) / (r + g + 1), (g - b) / (g + b + 1)
    ramp = lambda v, a, z: np.clip((v - a) / (z - a), 0, 1)
    grass = ramp(k, .035, -.01) * ramp(rich, .13, .2)
    earth = ramp(k, .04, .07) * ramp(k, .19, .15) * ramp(rich, .14, .2)
    return grass, earth


def dressed(rgb, left, top, turf, crumbs, strength=1.0):
    """Turf and crumbs over a picture whose corner lies at (left, top)."""
    h, w = rgb.shape[:2]
    rows, cols = (np.arange(h) + round(top)) % TILE, (np.arange(w) + round(left)) % TILE
    out = rgb.astype(float)
    for tile, mask in zip((turf, crumbs), kinds(rgb)):
        t = tile[rows][:, cols]
        a = t[..., 3:] / 255 * mask[..., None] * strength
        # In the shade the blades are in the shade too.
        light = np.clip(out.mean(-1, keepdims=True) / 118, .35, 1.1)
        out = out * (1 - a) + np.minimum(t[..., :3] * light, 255) * a
    return out


def healed(rgb, hole, soft=7):
    """cut.filled, but without the blocks it is built up from."""
    full = cut.filled(rgb, hole)
    blur = np.asarray(Image.fromarray(full.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(soft)), float)
    w = np.asarray(Image.fromarray((hole * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2)), float)[..., None] / 255
    return np.where(hole[..., None], blur * w + full * (1 - w), rgb)


def away(mask, n):
    """Steps (up to n) from the mask."""
    d, m = np.where(mask, 0, n + 1), mask
    for i in range(1, n + 1):
        m = cut.grown(m, 1)
        d[m & (d > n)] = i
    return d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=HERE.parent / "graphics-lab/assets/iso/fortress")
    out = ap.parse_args().out
    meta = json.loads((out / "fortress.json").read_text())
    if meta.get("turf"):
        raise SystemExit("the turf lies there already: cut and relight the renders first")
    turf, crumbs = tiles()
    g, load = meta["ground"], lambda name: np.array(Image.open(out / name).convert("RGBA"))
    sheets = {k: load(v) for k, v in meta["sheets"].items()}
    W, H, ox, oy = round(g["w"] * g["scale"]), round(g["h"] * g["scale"]), g["x"], g["y"]
    ground = np.asarray(Image.open(out / g["image"]).convert("RGBA").resize((W, H), Image.LANCZOS), float)
    part = {n: p for n, p in meta["parts"].items()}
    spot = lambda p: (round(p[5] - ox), round(p[6] - oy))
    # The whole bank in one picture, without its hair lines.
    body, cover, ends = np.zeros((H, W, 3)), np.zeros((H, W)), np.zeros((H, W), bool)
    for p in sorted((p for p in part.values() if p[0] == "body"), key=lambda p: p[7]):
        _, sx, sy, w, h = p[:5]
        x, y = spot(p)
        c = sheets["body"][sy:sy + h, sx:sx + w].astype(float)
        a = c[..., 3] / 255
        body[y:y + h, x:x + w] += (c[..., :3] - body[y:y + h, x:x + w]) * np.where(cover[y:y + h, x:x + w] > 0, a, a > 0)[..., None]
        cover[y:y + h, x:x + w] = np.maximum(cover[y:y + h, x:x + w], a)
        rim = np.pad(a > .5, 1)
        ends[y:y + h, x:x + w] |= (cut.grown(~rim, 5)[1:-1, 1:-1]) & (a > 0)
    smooth = healed(body, ends | (cover == 0), 2)
    plain = np.add(*kinds(smooth)) > .5
    body = np.where((ends & plain & (cover > 0))[..., None], smooth, body)
    # The yard runs on under the foot of the banks.
    X, Y = np.meshgrid(np.arange(W) + ox, np.arange(H) + oy)
    side = (abs(X) > SIDES[0]) & (abs(X) < SIDES[1]) & (Y > SIDES[2]) & (Y < SIDES[3])
    under = (cover > 0) | (cut.grown(cover > 0, 9) & side)
    ground[..., :3] = healed(ground[..., :3], under)
    ground[..., :3] = dressed(ground[..., :3], ox, oy, turf, crumbs)
    small = Image.fromarray(ground.clip(0, 255).astype(np.uint8)).resize((round(W * GROUND), round(H * GROUND)), Image.LANCZOS)
    small.save(out / g["image"], quality=84, method=6, alpha_quality=92)
    g.update(w=small.width, h=small.height, scale=round(1 / GROUND, 4))
    # Ragged and thin at the foot.
    rough = cut.fort.noise(X, Y, 19, 83) * 7 + cut.fort.noise(X, Y, 5, 84) * 5
    foot = np.clip((away((cover == 0) & side, 30) + rough) / 22, 0, 1)
    foot = np.where(side & (sum(kinds(body)) > .4), foot * foot * (3 - 2 * foot), 1)
    body = dressed(body, ox, oy, turf, crumbs)
    for layer in ("body", "bank", "ruin", "cut", "yard"):
        crops = []
        for name, p in part.items():
            if p[0] != layer:
                continue
            _, sx, sy, w, h, dx, dy, at = p
            c, (x, y) = sheets[layer][sy:sy + h, sx:sx + w].copy(), spot(p)
            if layer == "yard" and not name.startswith("outwork"):
                for x0, y0, w0, h0 in STRAY:
                    c[max(0, y0 - sy):max(0, y0 + h0 - sy), max(0, x0 - sx):max(0, x0 + w0 - sx), 3] = 0
            elif layer == "body":
                c[..., :3] = body[y:y + h, x:x + w].clip(0, 255)
                c[..., 3] = c[..., 3] * foot[y:y + h, x:x + w]
            else:
                c[..., :3] = dressed(c[..., :3], dx, dy, turf, crumbs).clip(0, 255)
            crops.append((name, c, dx, dy, at))
        cut.lay(layer, crops, meta, out)
    meta["turf"], meta["roofs"] = 1, {"yard": ROOFS}
    (out / "fortress.json").write_text(json.dumps(meta, separators=(",", ":")) + "\n")
    lit = out.parent / "relit.json"      # (relight-iso.py knows its own work by these)
    if lit.exists():
        done = json.loads(lit.read_text())
        for name in ["ground", "body", "bank", "ruin", "cut", "yard"]:
            if f"fortress/{name}.webp" in done:
                done[f"fortress/{name}.webp"] = hashlib.sha1((out / f"{name}.webp").read_bytes()).hexdigest()[:12]
        lit.write_text("{\n" + ",\n".join(f"{json.dumps(k)}: {json.dumps(v)}" for k, v in done.items()) + "\n}\n")


if __name__ == "__main__":
    main()
