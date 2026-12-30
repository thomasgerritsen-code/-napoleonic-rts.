#!/usr/bin/env python3
"""Dug earth for the trenches (trench-art-v1.js): earth.webp, a seamless tile of trodden soil with clods and
pebbles lit from the upper left, and clods.webp, twelve loose heaps with torn grass to break up every edge.

    python3 scripts/make-earth.py        # needs numpy, scipy and Pillow
"""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

OUT = os.path.join(os.path.dirname(__file__), '..', 'graphics-lab', 'assets', 'iso', 'earth')
rng = np.random.default_rng(1809)


def noise(n, cells):
    g = rng.random((cells, cells)); y, x = np.mgrid[0:n, 0:n] * cells / n
    return map_coordinates(g, [y, x], order=3, mode='grid-wrap')


def bumps(n, count, small, large, wrap=True):
    """Clods: round lumps of every size, the small ones many."""
    h = np.zeros((n, n)); y, x = np.mgrid[0:n, 0:n]
    for _ in range(count):
        r = small * (large / small) ** (rng.random() ** 2.2); cx, cy, s, a = rng.random() * n, rng.random() * n, .6 + rng.random() * .5, rng.random() * 3.14
        dx, dy = x - cx, y - cy
        if wrap: dx, dy = (dx + n / 2) % n - n / 2, (dy + n / 2) % n - n / 2
        u, v = (dx * np.cos(a) + dy * np.sin(a)) / r, (dy * np.cos(a) - dx * np.sin(a)) / (r * s)
        h = np.maximum(h, r * np.sqrt(np.clip(1 - u * u - v * v, 0, 1)))
    return h


def lit(h, k):
    gx, gy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
    return np.clip((gx * .8 + gy * .75) * k, -1, 1)


n = 384
h = bumps(n, 1500, 1.1, 6.5)
wy, wx = np.mgrid[0:n, 0:n] + np.array([noise(n, 60) - .5, noise(n, 60) - .5]) * 11
h = map_coordinates(h, [wy, wx], order=1, mode='grid-wrap') * .55 + noise(n, 24) * 4 + noise(n, 70) * 3 + noise(n, 150) * 1.4
tone, damp = noise(n, 7), noise(n, 13)
rgb = np.array([124, 99, 69.]) * (.86 + .22 * tone[..., None]) * (1 - .16 * np.clip(damp - .55, 0, 1)[..., None] * 2)
light = lit(gaussian_filter(h, .5, mode='wrap'), .34)[..., None]
rgb = rgb * (1 + np.where(light > 0, light * .42, light * .5)) + np.array([14, 11, 5]) * np.maximum(light, 0)
stone = rng.random((n, n)); stone = gaussian_filter((stone > .9988).astype(float), .9, mode='wrap') * 5; rgb = rgb * (1 - np.clip(stone, 0, .6)[..., None]) + np.array([170, 160, 142]) * np.clip(stone, 0, .6)[..., None]
Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'earth.webp'), 'WEBP', quality=62, method=6)

W, H, K = 96, 56, 12
sheet = Image.new('RGBA', (W * 4, H * 3))
for i in range(K):
    y, x = np.mgrid[0:H, 0:W].astype(float); u, v = (x - W / 2) / (W / 2), (y - H * .58) / (H * .42)
    ang = np.arctan2(v, u); edge = .62 + .1 * np.sin(ang * 3 + i) + .08 * np.sin(ang * 7 + i * 2.1) + .05 * np.sin(ang * 13 + i * 3.7)
    d = np.hypot(u, v) / edge; field = np.clip(1.25 - d, 0, 1)
    big = np.zeros((96, 96)); big = bumps(96, 260, 1.2, 5.5, True)[:H, :W]
    hh = big + field * 7 + noise(96, 30)[:H, :W] * 2; l = lit(gaussian_filter(hh, .5), .3)[..., None]
    c = np.array([126, 101, 70.]) * (.84 + .25 * noise(96, 9)[:H, :W, None]); c = c * (1 + np.where(l > 0, l * .45, l * .5))
    a = np.clip((1.02 - d) * 3.2, 0, 1) * np.clip(.35 + big * .4 + field * 1.6, 0, 1)
    im = Image.fromarray(np.dstack([np.clip(c, 0, 255), a * 255]).astype(np.uint8), 'RGBA')
    if i >= 4:                                          # torn sods: blades standing out of the heap
        px = np.asarray(im).astype(float).copy()
        for _ in range(26 if i < 8 else 60):
            t = rng.random() * 6.28; r = .55 + rng.random() * .4; bx, by = W / 2 + np.cos(t) * r * edge.mean() * W / 2, H * .58 + np.sin(t) * r * edge.mean() * H * .42
            lean, tall, g = (rng.random() - .5) * 7, 5 + rng.random() * 8, rng.random(); col = np.array([72 + 46 * g, 98 + 44 * g, 42 + 16 * g])
            for s in np.linspace(0, 1, 22):
                X, Y = int(bx + lean * s * s), int(by - tall * s)
                if 0 <= X < W and 0 <= Y < H: q = .9 * (1 - s * .45); px[Y, X, :3] = px[Y, X, :3] * (1 - q) + col * (.75 + .4 * s) * q; px[Y, X, 3] = max(px[Y, X, 3], 235 * q)
        im = Image.fromarray(np.clip(px, 0, 255).astype(np.uint8), 'RGBA')
    sheet.paste(im, (i % 4 * W, i // 4 * H))
sheet.save(os.path.join(OUT, 'clods.webp'), 'WEBP', quality=72, alpha_quality=80, method=6)
print({f: os.path.getsize(os.path.join(OUT, f)) for f in ('earth.webp', 'clods.webp')})
