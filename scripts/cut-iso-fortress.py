#!/usr/bin/env python3
"""Cut the pictures of render-iso-fortress.py into the parts the game draws.

    python3 scripts/cut-iso-fortress.py RENDERS [--out graphics-lab/assets/iso/fortress]

Per layer one sheet with a crop for every piece of the wall, a little wider than
the piece itself so neighbours overlap; and the ground, faded out into the grass.
Writes fortress.json: where each crop lies on its sheet, where it belongs seen
from the middle of the yard (px), and behind whom it is drawn (key, game px)."""
import argparse
import importlib.util
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("fortress", HERE / "render-iso-fortress.py")
fort = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fort)
GROW = 4          # px a crop reaches over its neighbours
GROUND = .62      # the ground needs less detail
LAYERS = {"body": ["body"], "front": ["front", "shut", "open", "flag_fr", "flag_br"], "worn": ["worn"], "ruin": ["ruin"], "bank": ["bank"], "cut": ["cut0", "cut1"], "yard": ["yard"]}


def grown(mask, n):
    for _ in range(n):
        m = mask.copy()
        m[1:] |= mask[:-1]
        m[:-1] |= mask[1:]
        m[:, 1:] |= mask[:, :-1]
        m[:, :-1] |= mask[:, 1:]
        mask = m
    return mask


def spots(shape, scale, px, py, up=0.0):
    """Game coordinates of every pixel, for things `up` metres high."""
    c, r = np.meshgrid(np.arange(shape[1]), np.arange(shape[0]))
    k = fort.PPM / scale
    return (c - px) * k, (r - py + up * .866 * scale) * k * 2


def far_in(x, y):
    d, _ = fort.field(x[::4, ::4], y[::4, ::4])
    return np.array(Image.fromarray(d.astype(np.float32)).resize((x.shape[1], x.shape[0]), Image.BILINEAR))


def fade(layer, shape, scale, px, py):
    x, y = spots(shape, scale, px, py)
    n = fort.noise(x, y, 22, 81) * 12 + fort.noise(x, y, 7, 82) * 7
    d = far_in(x, y)
    if layer == "bank":
        return 1 - fort.smooth(fort.FOOT - 46, fort.FOOT - 30, d + n * .5)
    low = far_in(*spots(shape, scale, px, py, -.9))
    return (1 - fort.smooth(fort.FOOT - 48, fort.FOOT - 14, d + n)) * fort.smooth(-fort.DITCH + 6, -fort.DITCH + 24, low + n * .6)


def keys():
    """The far (upper) edge of what stands up of every rampart piece."""
    step = 4.0
    xs, ys = np.arange(-fort.A - fort.S, fort.A + fort.S, step), np.arange(-fort.B - fort.S, fort.B + fort.S, step)
    x, y = np.meshgrid(xs, ys)
    d, who = fort.field(x, y)
    z = np.where((d > 0) & (d < fort.FOOT), fort.rampart(x, y, d), 0)
    return [float(y[(who == i) & (z > .5)].min(initial=p["y"])) for i, p in enumerate(fort.PIECES)]


def unlit(img, back=False):
    """What faces the inside of the earth: black, and on the back of a front a dead grey."""
    v = img[..., :3].astype(int)
    top, spread = v.max(-1), v.max(-1) - v.min(-1)
    dead = (top < 14) | (back & (top < 52) & (spread < 7))
    return dead | (grown(dead, 2) & (top < 64))     # and its soft edge


def filled(rgb, hole):
    """Holes take the colour of what lies round them (coarse to fine)."""
    c, w = rgb * ~hole[..., None], (~hole).astype(float)
    if min(hole.shape) < 4 or not hole.any():
        return np.where(hole[..., None], c.sum((0, 1)) / max(w.sum(), 1), rgb)
    h2, w2 = (hole.shape[0] + 1) // 2, (hole.shape[1] + 1) // 2
    pad = ((0, h2 * 2 - hole.shape[0]), (0, w2 * 2 - hole.shape[1]))
    n = np.pad(w, pad).reshape(h2, 2, w2, 2).sum((1, 3))
    small = np.pad(c, pad + ((0, 0),)).reshape(h2, 2, w2, 2, 3).sum((1, 3)) / np.maximum(n, 1)[..., None]
    up = filled(small, n == 0).repeat(2, 0).repeat(2, 1)[:hole.shape[0], :hole.shape[1]]
    return np.where(hole[..., None], up, rgb)


def near_end(mask, piece, k):
    """Of a cross-section only the end towards the eye shows; the far one is seen from behind."""
    dx, dy = np.cos(piece["angle"]) * piece["length"] * k, np.sin(piece["angle"]) * piece["length"] * k / 2
    if dy < 0:
        dx, dy = -dx, -dy
    if dy < 4:
        return mask
    has, top = mask.any(0), np.where(mask.any(0), mask.argmax(0), mask.shape[0])
    cols = np.arange(mask.shape[1]) - round(dx)
    inside = (cols >= 0) & (cols < mask.shape[1])
    start = np.where(inside, top[np.clip(cols, 0, mask.shape[1] - 1)] + round(dy), mask.shape[0])
    return mask & (np.arange(mask.shape[0])[:, None] >= start[None])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("renders", type=Path)
    ap.add_argument("--out", type=Path, default=HERE.parent / "graphics-lab/assets/iso/fortress")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    full = Image.open(args.renders / "body.png")
    scale = full.width / fort.W
    px, py = fort.PIVOT[0] * scale, fort.PIVOT[1] * scale
    far = keys()
    meta = {"pxPerM": fort.SCALE * scale, "pieces": len(fort.PIECES), "parts": {}, "sheets": {}}
    for layer, pictures in LAYERS.items():
        crops = []
        for name in pictures:
            if not (args.renders / f"{name}.png").exists():
                continue
            img = np.array(Image.open(args.renders / f"{name}.png").convert("RGBA"))
            if layer != "yard":
                img[unlit(img, layer in ("front", "worn"))] = 0
            if layer in ("ruin", "bank"):       # earth runs out into the ground
                img[..., 3] = (img[..., 3] * fade(layer, img.shape, meta["pxPerM"], px, py)).astype(np.uint8)
            ids, names = np.load(args.renders / f"{name}-id.npy"), json.loads((args.renders / f"{name}.json").read_text())
            for key, n in names.items():
                kind, i = key.split(":")
                i = int(i)
                rows, cols = np.nonzero(ids == n)
                if len(rows) < 12:
                    continue
                y0, y1 = max(0, rows.min() - GROW - 1), rows.max() + GROW + 2
                x0, x1 = max(0, cols.min() - GROW - 1), cols.max() + GROW + 2
                mask = ids[y0:y1, x0:x1] == n
                if kind == "cut":
                    mask = near_end(mask, fort.PIECES[i], meta["pxPerM"] / 22.5)
                    if not mask.any():
                        continue
                mask = grown(mask, GROW)
                crop = img[y0:y1, x0:x1].copy()
                crop[~mask] = 0
                if kind == "outwork":           # its foot is in the ground
                    crop[crop[..., :3].max(-1) < 46] = 0
                if layer == "yard" and kind != "outwork":
                    at = float(fort.PROPS[kind][1])
                elif kind == "outwork":
                    at = fort.B + fort.DITCH + 82.0
                elif kind in ("shut", "open"):
                    at = fort.B + 14.5
                elif kind.startswith("flag"):
                    at = fort.B + 15.0
                elif i == fort.GATE and kind == "front":
                    at = fort.B + 14.0
                elif kind in ("front", "worn"):
                    at = float(fort.PIECES[i]["y"])
                else:
                    at = far[i] + (.2 if kind == "cut" else 0)
                crops.append((f"{kind}:{i}", crop, float(x0 - px), float(y0 - py), at))
        # Shelves, the highest crops first.
        crops.sort(key=lambda c: -c[1].shape[0])
        width = max(1024, max(c[1].shape[1] for c in crops) + 2, int(sum(c[1].shape[0] * c[1].shape[1] for c in crops) ** .5 * 1.12))
        x = y = shelf = 0
        places = []
        for _, c, *_ in crops:
            h, w = c.shape[:2]
            if x + w > width:
                x, y, shelf = 0, y + shelf + 1, 0
            places.append((x, y))
            x, shelf = x + w + 1, max(shelf, h)
        sheet = np.zeros((y + shelf, width, 4), np.uint8)
        for (name, c, dx, dy, at), (sx, sy) in zip(crops, places):
            sheet[sy:sy + c.shape[0], sx:sx + c.shape[1]] = c
            meta["parts"][name] = [layer, sx, sy, c.shape[1], c.shape[0], round(dx, 1), round(dy, 1), round(at, 1)]
        Image.fromarray(sheet).save(args.out / f"{layer}.webp", quality=84, method=6, alpha_quality=90)
        meta["sheets"][layer] = f"{layer}.webp"
        print(layer, sheet.shape, (args.out / f"{layer}.webp").stat().st_size // 1024, "KB")
    # The ground fades into the grass round it.
    g = np.array(Image.open(args.renders / "ground.png").convert("RGBA")).astype(float)
    g[..., :3] = filled(g[..., :3], grown(g[..., :3].max(-1) < 14, 2))
    h, w = g.shape[:2]
    x, y = spots((h, w), meta["pxPerM"], px, py)
    d = far_in(x, y)
    n = fort.noise(x, y, 46, 71) * 30 + fort.noise(x, y, 9, 72) * 12
    a = 1 - fort.smooth(118, 192, -d + n)
    g[..., 3] *= a
    img = Image.fromarray(g.astype(np.uint8)).resize((round(w * GROUND), round(h * GROUND)), Image.LANCZOS)
    img.save(args.out / "ground.webp", quality=82, method=6, alpha_quality=85)
    meta["ground"] = {"image": "ground.webp", "w": img.width, "h": img.height, "x": round(-px, 1), "y": round(-py, 1), "scale": round(1 / GROUND, 5)}
    print("ground", img.size, (args.out / "ground.webp").stat().st_size // 1024, "KB")
    (args.out / "fortress.json").write_text(json.dumps(meta, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
