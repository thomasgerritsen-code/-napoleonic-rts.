#!/usr/bin/env python3
"""The surfaces of a fort of one's own (src/systems/rendering/fort-ring-art-v1.js).

    python3 scripts/make-fort-skin.py [--out graphics-lab/assets/iso/fieldworks/skin.webp]

The walls are drawn as whole faces, however long and at whatever angle, so what
is needed is not a picture of a piece of wall but its material: tiles without
seams, in the colours of the fortress (scripts/render-iso-fortress.py). One sheet:
  stone 512x192   coursed ashlar          brick 512x64    the parapet
  turf 256x256    grass on earth          path 256x256    trodden earth and gravel
  plank 256x128   gun beds and doors      slate 256x128   roofs
fort-ring-art-v1.js knows these places. Needs numpy and Pillow only."""
import argparse
import numpy as np
from PIL import Image

RNG = np.random.default_rng(1809)


def noise(w, h, cell, octaves=3, seed=0):
    """Smooth noise from -1 to 1 that repeats at the edges of the tile."""
    out, amp, total = np.zeros((h, w)), 1.0, 0.0
    rng = np.random.default_rng(seed)
    for _ in range(octaves):
        nx, ny = max(1, round(w / cell)), max(1, round(h / cell))
        g = rng.uniform(-1, 1, (ny, nx))
        x, y = np.arange(w) / w * nx, np.arange(h) / h * ny
        i, j = x.astype(int), y.astype(int)
        f, v = x - i, y - j
        f, v = f * f * (3 - 2 * f), (v * v * (3 - 2 * v))[:, None]
        a = g[np.ix_(j % ny, i % nx)] * (1 - f) + g[np.ix_(j % ny, (i + 1) % nx)] * f
        b = g[np.ix_((j + 1) % ny, i % nx)] * (1 - f) + g[np.ix_((j + 1) % ny, (i + 1) % nx)] * f
        out += amp * (a * (1 - v) + b * v)
        total += amp
        amp, cell = amp * .5, max(2, cell / 2)
    return out / total


def courses(w, h, row, lengths, colours, joint, vary=.1, bond=False, soft=1.0, seed=1):
    """Rows of blocks with a lit upper edge, a dark joint and stones of slightly different colour."""
    rng, img = np.random.default_rng(seed), np.zeros((h, w, 3))
    pal = np.array(colours, float)
    for r in range(h // row):
        y0 = r * row
        if bond:
            n = w // lengths[0]
            cuts = [k * lengths[0] + (lengths[0] // 2 if r % 2 else 0) for k in range(n)]
        else:
            start, cuts, x = int(rng.integers(0, lengths[1])), [], 0
            while x < w - lengths[0]:
                cuts.append(x + start)
                x += int(rng.integers(*lengths))
        for k, x0 in enumerate(cuts):
            x1 = cuts[k + 1] if k + 1 < len(cuts) else cuts[0] + w
            col = pal[rng.integers(len(pal))] * (1 + rng.uniform(-vary, vary))
            xs = np.arange(x0, x1)
            u = np.minimum(xs - x0, x1 - 1 - xs)[None, :]
            v = np.arange(row)[:, None]
            edge = np.minimum(np.minimum(u, v), row - 1 - v)
            block = np.repeat((col * np.ones(3))[None, None], row, 0).repeat(len(xs), 1)
            block = block * (1 + .13 * np.clip(1.6 * soft - v, 0, 1) - .12 * np.clip(v - row + 3, 0, 1))[..., None]
            dark = np.clip(1 - edge, 0, 1)[..., None]
            img[y0:y0 + row, xs % w] = block * (1 - dark) + np.array(joint) * dark
    return img


def grain(img, cell, much, seed):
    h, w, _ = img.shape
    fine = np.random.default_rng(seed).normal(0, 1, (h, w))
    return img * (1 + much * noise(w, h, cell, 3, seed) + much * .35 * fine)[..., None]


def stone():
    img = grain(courses(512, 192, 12, (20, 40), [(166, 147, 113), (154, 135, 102), (143, 125, 95), (176, 158, 124), (134, 118, 92)], (92, 78, 56)), 40, .13, 11)
    # Rain and moss: darker towards patches, a little green.
    m = np.clip(noise(512, 192, 90, 3, 12) - .15, 0, 1)[..., None]
    return img * (1 - .45 * m) + np.array((96, 98, 58)) * .45 * m


def brick():
    return grain(courses(512, 64, 8, (16, 17), [(142, 72, 50), (126, 61, 43), (154, 82, 58), (114, 55, 41)], (97, 72, 56), .1, True, .7, 2), 24, .14, 13)


def turf():
    n, m = noise(256, 256, 64, 4, 21)[..., None], noise(256, 256, 20, 3, 22)[..., None]
    img = np.array((112, 131, 58.)) * (1 + .16 * n + .1 * m)
    dry = np.clip(noise(256, 256, 48, 3, 23) - .12, 0, 1)[..., None] * 1.3
    img = img * (1 - dry) + np.array((150, 136, 82)) * dry
    rng = np.random.default_rng(24)
    for _ in range(2600):      # blades, light and dark
        x, y, k = rng.integers(256), rng.integers(256), rng.integers(2, 5)
        img[(y - np.arange(k)) % 256, (x + np.arange(k) // 2 * rng.choice((-1, 1))) % 256] *= rng.choice((.74, .84, 1.16))
    return img


def path():
    img = np.array((186, 153, 108.)) * (1 + .1 * noise(256, 256, 60, 4, 31) + .07 * noise(256, 256, 9, 2, 32))[..., None]
    rng = np.random.default_rng(33)
    for _ in range(900):
        x, y, k = rng.integers(256), rng.integers(256), rng.integers(1, 3)
        img[np.ix_(np.arange(y, y + k) % 256, np.arange(x, x + k + 1) % 256)] *= rng.choice((.78, .86, 1.14))
    return img


def plank():
    img = courses(256, 128, 16, (256, 257), [(138, 107, 74), (122, 93, 63), (148, 118, 84)], (58, 42, 27), .08, True, 1, 4)
    streak = np.repeat(np.random.default_rng(41).normal(0, 1, (128, 32)), 8, 1)
    return img * (1 + .06 * streak + .06 * noise(256, 128, 50, 2, 42))[..., None]


def slate():
    return grain(courses(256, 128, 12 + 4, (16, 17), [(98, 111, 124), (88, 100, 112), (108, 121, 133), (92, 106, 121)], (56, 64, 74), .08, True, 1, 5), 30, .12, 51)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="graphics-lab/assets/iso/fieldworks/skin.webp")
    a = ap.parse_args()
    sheet = np.zeros((512, 768, 3))
    for img, x, y in ((stone(), 0, 0), (brick(), 0, 192), (turf(), 0, 256), (path(), 256, 256), (plank(), 512, 0), (slate(), 512, 128)):
        sheet[y:y + img.shape[0], x:x + img.shape[1]] = img
    Image.fromarray(np.clip(sheet, 0, 255).astype("uint8")).save(a.out, quality=88, method=6)


if __name__ == "__main__":
    main()
