#!/usr/bin/env python3
"""A heavy sea for the islands map (ship-art-v1.js): sixteen moments of one wind sea, worked out from a wave
spectrum (deep water, waves of every length spread about the wind), seen from the height of the iso view.
The sheet repeats without a seam sideways, up and down and in time.

    python3 scripts/make-sea-waves.py        # needs numpy, scipy and Pillow
"""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

N, FRAMES, LOOP = 512, 16, 5.6                       # points a side, moments, seconds
WIDE, DEEP = 104., 208.                              # metres of sea; as deep again as wide, for the view halves it
G, WIND, HEIGHT, PEAK = 9.81, np.arctan2(7, 16), 3.1, 25.   # significant height and length of the main waves
SIN, COS = .5, .866                                  # how steeply we look down on it
OUT = os.path.join(os.path.dirname(__file__), '..', 'graphics-lab', 'assets', 'iso', 'sea')
rng = np.random.default_rng(1812)

kx, ky = np.meshgrid(np.fft.fftfreq(N, WIDE / N) * 2 * np.pi, np.fft.fftfreq(N, DEEP / N) * 2 * np.pi)
k = np.hypot(kx, ky); k[0, 0] = 1
kp, turn = 2 * np.pi / PEAK, np.arctan2(ky, kx) - WIND
spread = np.maximum(0, np.cos(turn / 2)) ** np.where(k < 1.6 * kp, 9, 4)
spectrum = k ** -4 * np.exp(-1.25 * (kp / k) ** 2) * 2.4 ** np.exp(-((np.sqrt(k / kp) - 1) ** 2) / .016) * spread * np.exp(-(k * .3) ** 2); spectrum[0, 0] = 0
seed = np.sqrt(spectrum) * (rng.normal(size=k.shape) + 1j * rng.normal(size=k.shape))
omega = np.maximum(1, np.round(np.sqrt(G * k) * LOOP / (2 * np.pi))) * 2 * np.pi / LOOP      # so that it loops
field = lambda a: np.real(np.fft.ifft2(a)) * N * N
scale = HEIGHT / 4 / field(seed).std()


def moment(t):
    a = seed * np.exp(-1j * omega * t) * scale; steep = 1.25
    h, dx, dy = field(a), steep * field(1j * kx / k * a), steep * field(1j * ky / k * a)
    sx, sy = field(1j * kx * a), field(1j * ky * a)
    # Where the water is pushed together until it folds, the crest breaks.
    fold = (1 - steep * field(kx * kx / k * a)) * (1 - steep * field(ky * ky / k * a)) - (steep * field(kx * ky / k * a)) ** 2
    return h, dx, dy, sx, sy, fold


def grain(cells, soft=0):
    g = rng.random((cells, cells)); g = gaussian_filter(g, soft, mode='wrap') if soft else g
    y, x = np.mgrid[0:N, 0:N] * cells / N; g = map_coordinates(g, [y, x], order=3, mode='grid-wrap'); return (g - g.min()) / (g.max() - g.min())


moments = [moment(i * LOOP / FRAMES) for i in range(FRAMES)]
# Foam comes up with the breaking crest and dissolves behind it; round the loop twice, so it joins on.
foam, trail = [], np.zeros((N, N))
for turn_ in range(2):
    foam = []
    for m in moments:
        trail = np.maximum(gaussian_filter(trail, .6, mode='wrap') * .8, np.clip((.56 - m[5]) * 2.5, 0, 1)); foam.append(trail.copy())
lace = np.clip(1 - np.abs(grain(40) - .5) * 5.5, 0, 1) * .55 + grain(110) * .3 + grain(200) * .25
SKY, HIGH, DEEPC, THIN = np.array([152, 174, 182.]), np.array([96, 124, 138.]), np.array([30, 76, 90.]), np.array([84, 152, 148.])
sun = np.array([-.52, -.42, .74]); eye = np.array([0, COS, SIN]); half = (sun / np.linalg.norm(sun) + eye); half /= np.linalg.norm(half)


def picture(m, white):
    h, dx, dy, sx, sy, _ = m
    n = np.dstack([-sx, -sy, np.ones_like(sx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    face = np.clip(n @ eye, .02, 1); shine = .02 + .98 * (1 - face) ** 5
    up = np.clip((2 * face * n[..., 2] - SIN), 0, 1)[..., None]                               # what part of the sky it mirrors
    lit = np.clip(n @ (sun / np.linalg.norm(sun)), 0, 1)
    body = DEEPC * (.5 + .8 * lit[..., None]) + (THIN - DEEPC) * np.clip((h + .3) / 3.4, 0, 1)[..., None] * (.35 + .65 * lit[..., None])
    col = body * (1 - shine[..., None]) + (SKY * (1 - up) + HIGH * up) * shine[..., None]
    col += np.array([255, 250, 232.]) * (np.clip(n @ half, 0, 1) ** 90)[..., None] * .22
    w = np.clip(white * 1.7 - (1 - lace) * .9, 0, 1)[..., None] * .93; col = col * (1 - w) + np.array([226, 235, 235.]) * (.78 + .25 * lit[..., None]) * w
    # Put every bit of water where it is seen: moved by the wave and lifted; the nearer wave hides the one behind.
    over = 3; big = N * over; out = np.zeros((N, N, 3)); best = np.full((N, N), -1e9)
    gy, gx = np.mgrid[0:big, 0:big] / over; pick = lambda a: map_coordinates(a, [gy, gx], order=1, mode='grid-wrap')
    H, X, Y = pick(h), gx + pick(dx) * N / WIDE, gy + pick(dy) * N / DEEP
    px, row = X, Y - H * COS / SIN * N / DEEP; ix, iy = np.floor(px).astype(int), np.floor(row).astype(int)
    order = np.argsort(Y, axis=None); ix, iy = np.mod(ix, N).ravel()[order], np.mod(iy, N).ravel()[order]
    tone = np.dstack([pick(col[..., c]) for c in range(3)]).reshape(-1, 3)[order]; out[iy, ix] = tone; hit = np.zeros((N, N), bool); hit[iy, ix] = True
    f = hit.astype(float); blur = np.dstack([gaussian_filter(out[..., c] * f, 1, mode='wrap') for c in range(3)]) / np.maximum(gaussian_filter(f, 1, mode='wrap'), 1e-3)[..., None]
    return np.where(hit[..., None], out, blur)


sheet = Image.new('RGB', (N * 4, N * 4))
for i, m in enumerate(moments): sheet.paste(Image.fromarray(np.clip(picture(m, foam[i]), 0, 255).astype(np.uint8)), (i % 4 * N, i // 4 * N))
os.makedirs(OUT, exist_ok=True); sheet.save(os.path.join(OUT, 'storm.webp'), 'WEBP', quality=52, method=6)
sheet.resize((N * 2, N * 2), Image.BOX).save(os.path.join(OUT, 'storm-light.webp'), 'WEBP', quality=60, method=6)
print({n: os.path.getsize(os.path.join(OUT, n)) for n in ('storm.webp', 'storm-light.webp')})
