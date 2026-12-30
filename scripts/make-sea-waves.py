#!/usr/bin/env python3
"""The two sheets of heavy sea for the islands map (ship-art-v1.js): waves.webp, lit and shaded crests,
and foam.webp, the white heads with their lace. Both repeat without a seam in every direction.

    python3 scripts/make-sea-waves.py        # needs numpy and Pillow
"""
import os
import numpy as np
from PIL import Image

N, OUT = 512, os.path.join(os.path.dirname(__file__), '..', 'graphics-lab', 'assets', 'iso', 'sea')
rng, P = np.random.default_rng(1805), 2 * np.pi / N
y, x = np.mgrid[0:N, 0:N].astype(np.float64)


def soft(fx, fy, cells=64):
    """Soft grain; fx and fy whole numbers, so that it repeats."""
    g = rng.random((cells, cells)); u, v = x * fx / N * cells, y * fy / N * cells; a, b = u.astype(int), v.astype(int); s, t = u - a, v - b
    at = lambda p, q: g[q % cells, p % cells]
    return (at(a, b) * (1 - s) + at(a + 1, b) * s) * (1 - t) + (at(a, b + 1) * (1 - s) + at(a + 1, b + 1) * s) * t


# Every wave fits a whole number of times in the sheet; the crests lie across the wind, bent so no two are alike.
wx = x + 17 * np.sin(P * (2 * y + x) + 1) + 8 * np.sin(P * (5 * y - 2 * x)) + 4 * np.sin(P * (7 * x + 6 * y))
wy = y + 12 * np.sin(P * (3 * x - y) + 2) + 7 * np.sin(P * (4 * x + 3 * y))
high = sum(m * (1 - np.abs(np.sin(P * (a * wx + b * wy) + o / 2))) ** 2.2 for a, b, o, m in
           [(3, 2, .4, 1), (2, 3, 2.1, .9), (4, 5, 4.4, .55), (5, 3, 1.3, .5), (7, 9, 3.3, .17), (11, 8, 5.2, .1)]) / 3.22 + (soft(1, 1) - .5) * .04
over = lambda dx, dy: np.roll(high, (-dy, -dx), (0, 1))
slope = (high - over(4, 4)) * 4.2
sheet = np.zeros((N, N, 4)); lit = slope > 0
sheet[lit, :3] = (150, 196, 198); sheet[~lit, :3] = (8, 30, 44)
sheet[..., 3] = 255 * np.where(lit, np.minimum(.5, slope * .75), np.minimum(.6, -slope + np.maximum(0, .22 - high) * .7))
Image.fromarray(sheet.astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'waves.webp'), 'WEBP', quality=60, alpha_quality=70, method=6)
back = np.maximum(over(9, 8), over(17, 14) - .04); lace = np.clip((.1 - np.abs(soft(2, 3) - .5)) * 20, 0, 1)
foam = np.maximum(0, high - .46) * 7.5 * (.3 + soft(3, 3)) + np.maximum(0, back - .43) * 3.4 * lace
sheet[..., :3] = (236, 245, 244); sheet[..., 3] = 255 * np.minimum(.95, foam)
Image.fromarray(sheet.astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'foam.webp'), 'WEBP', quality=40, alpha_quality=75, method=6)
print({n: os.path.getsize(os.path.join(OUT, n)) for n in ('waves.webp', 'foam.webp')})
