"""Snow on loose hay: the render catches only single straws, so a rick or a load kept its summer gold.
Lays a cap over the upper side of the heap, ragged towards its foot. Run once after render-iso-snow.py."""
import os
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), '..', 'graphics-lab', 'assets', 'iso')
# name: box of the hay in the prop picture (fractions), how far down the snow lies
HAY = {'haystack': ((.0, .02, .8, .97), .62), 'haycart': ((.0, .0, .57, .42), .6)}

for name, ((x0, y0, x1, y1), deep) in HAY.items():
    path = os.path.join(ROOT, 'snow', name + '.webp')
    snow = Image.open(path).convert('RGBA')
    prop = np.asarray(Image.open(os.path.join(ROOT, 'props', name + '.webp')).convert('RGBA').resize(snow.size, Image.LANCZOS)).astype(float)
    was = np.asarray(snow).astype(float)
    h, w = prop.shape[:2]
    r, g, b, a = (prop[..., i] for i in range(4))
    hay = (a > 120) & (r - b > 34)
    yy, xx = np.mgrid[0:h, 0:w]
    hay &= (xx >= x0 * w) & (xx < x1 * w) & (yy >= y0 * h) & (yy < y1 * h)
    solid = np.asarray(Image.fromarray((hay * 255).astype('uint8')).filter(ImageFilter.MedianFilter(3))) > 120
    top = np.where(solid.any(0), solid.argmax(0), h)                     # the outline of the heap
    tall = solid.sum(0).clip(1)
    rng = np.random.default_rng(7)
    ragged = np.asarray(Image.fromarray(rng.integers(0, 255, (h, w), dtype='uint8')).filter(ImageFilter.GaussianBlur(1.6))).astype(float)
    ragged = (ragged - ragged.mean()) / max(1, ragged.std())
    down = (yy - top[None]) / tall[None]
    cover = np.clip((deep + ragged * .11 - down) * 5, 0, 1) * solid * .95
    light = (r * .3 + g * .55 + b * .15) / 255
    shade = (.82 + light * .32) * (1 - .1 * np.clip((xx / w - x0) / (x1 - x0), 0, 1))
    new = np.dstack([np.clip(c * shade, 0, 255) for c in (232, 239, 246)] + [cover * 255])
    keep = was[..., 3] > new[..., 3]
    out = np.where(keep[..., None], was, new)
    Image.fromarray(out.round().astype('uint8'), 'RGBA').save(path, quality=90, method=6)
    print(name, snow.size, 'covered', round(float(cover.mean()), 3))
