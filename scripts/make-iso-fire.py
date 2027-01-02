#!/usr/bin/env python3
"""Flames for the 2.5D view (fire/flames.webp in the iso assets).

Heat streams upward through noise that repeats, so every fire is a perfect loop. Each
fire has a few seats; the tongues above them split, bend, tear off and go out. Two
narrow fires and two broad ones, FRAMES pictures each. Needs numpy, scipy and Pillow.
    python3 scripts/make-iso-fire.py <output.webp>
"""
import sys
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image

W, H, FRAMES, SS = 112, 144, 24, 2


def noise(rng, nx, ny):
    """Smooth noise over a lattice that repeats both ways; takes x and y in lattice steps."""
    grid = rng.random((ny, nx))
    return lambda x, y: map_coordinates(grid, [y, x], order=3, mode='grid-wrap')


def fire(seed, seats):
    rng = np.random.default_rng(seed)
    big, mid, fine, sway = noise(rng, 16, 8), noise(rng, 32, 12), noise(rng, 64, 24), noise(rng, 16, 4)
    yy, xx = np.mgrid[0:H * SS, 0:W * SS].astype(float)
    y, x = (H * SS - 6 * SS - yy) / (H * SS), (xx - W * SS / 2) / (H * SS)  # y: 0 at the foot, 1 at the top
    for f in range(FRAMES):
        t = f / FRAMES
        # The higher, the more it wanders; the noise is stretched along the flame.
        bend = (sway(x * 3 + 5, y * 3 - t * 4) - .5) * .30 * np.clip(y, 0, 1) ** 1.2
        X = x + bend
        n = big(X * 9 + 5, y * 3.6 - t * 8) * .42 + mid(X * 19 + 9, y * 7 - t * 12) * .34 + fine(X * 40 + 20, y * 15 - t * 24) * .24
        heat = np.zeros_like(x)
        for cx, wide, high in seats:
            up = np.clip(y / high, 0, 1.6)
            body = wide * (np.clip(.62 + up * 1.7, 0, 1) * np.clip(1.12 - up, 0, 1) ** .8 + .001)
            core = 1 - np.abs(X - cx * (1 - .35 * up)) / body
            heat = np.maximum(heat, np.clip(core * .85 + .25 + (n - .5) * (.7 + 3.4 * up) - up * .55, 0, 1.2) * (np.abs(X - cx) < body * 2.2))
        heat *= np.clip((y + .035) / .13, 0, 1) * np.clip((1 - y) / .12, 0, 1) * np.clip((W / H / 2 - np.abs(x)) / .05, 0, 1)
        # The foot melts into what burns: no hard edge to stand on.
        yield gaussian_filter(heat, .9 * SS), np.clip((y + .03) / .2, 0, 1) ** .8


RAMP = np.array([  # heat, red, green, blue, cover: light at the edge, for a flame is thinnest there, not darkest
    [0, 214, 74, 14, 0], [.10, 222, 74, 12, .06], [.24, 234, 84, 14, .28], [.42, 244, 106, 20, .56],
    [.62, 250, 136, 32, .80], [.84, 255, 178, 62, .92], [1.0, 255, 214, 118, .97], [1.2, 255, 244, 200, .98]])


def paint(heat, foot):
    f = np.stack([np.interp(heat, RAMP[:, 0], RAMP[:, c]) for c in range(1, 5)], -1)
    a = f[..., 3:4] * foot[..., None]
    small = np.concatenate([f[..., :3] * a, a], -1).reshape(H, SS, W, SS, 4).mean((1, 3))
    a = small[..., 3:4]
    return np.dstack([np.where(a > .002, small[..., :3] / np.maximum(a, .002), 0), a * 255]).clip(0, 255).astype(np.uint8)


FIRES = [(3, [(0, .13, .8), (.07, .08, .45)]), (11, [(-.05, .12, .7), (.07, .11, .82)]),
         (23, [(-.2, .1, .55), (-.05, .13, .85), (.13, .12, .66), (.24, .08, .4)]), (42, [(-.22, .09, .42), (-.1, .12, .62), (.06, .13, .74), (.2, .11, .6)])]

if __name__ == '__main__':
    sheet = Image.new('RGBA', (W * FRAMES, H * len(FIRES)))
    for row, spec in enumerate(FIRES):
        for i, (heat, foot) in enumerate(fire(*spec)):
            sheet.paste(Image.fromarray(paint(heat, foot)), (i * W, row * H))
    sheet.save(sys.argv[1], quality=70, method=6)
