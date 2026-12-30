#!/usr/bin/env python3
"""Finishing brush over the rendered maps of the iso view: wagon ruts, worn lanes and grass
creeping in on the roads, and one kind of water for river, lake and sea - wet earth at the bank,
clear shallows, deep in the middle, streaks along the current. All of it is in the picture, so
it costs nothing while playing.

    python3 scripts/paint-ground.py            # every map that has not had it yet
    python3 scripts/paint-ground.py --check    # says which those are

Run it after rendering a map (render-iso-gamemap.py), before make-light-assets.py.
ground-paint.json keeps the checksum of every map that was painted. Needs numpy, scipy, Pillow.
"""
import base64, glob, hashlib, json, os, sys, zlib
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

ROOT = os.path.join(os.path.dirname(__file__), '..', 'graphics-lab', 'assets', 'iso')
BOOK = os.path.join(ROOT, 'ground-paint.json')
LIFT = .866
DEEP, MID, SHALLOW, WET = (np.array(c, np.float32) for c in ([62, 92, 100], [88, 126, 126], [130, 154, 132], [128, 112, 80]))


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def noise(rng, u, v, cell_u, cell_v):
    """Soft random pattern over any two coordinates, cells of cell_u by cell_v."""
    n = rng.random((256, 256), dtype=np.float32)
    return map_coordinates(n, [np.mod(u / cell_u, 256), np.mod(v / cell_v, 256)], order=1, mode='grid-wrap')


def game_of(ground, W, H):
    """Game x and y (px) of every point of the picture, the relief taken into account."""
    k, pad, ppm = ground['pxPerM'] / ground['gamePxPerM'], ground['padTop'], ground['gamePxPerM']
    r = ground['relief']; raw = base64.b64decode(r['data'])
    try: raw = zlib.decompress(raw)
    except zlib.error: pass
    cm = np.frombuffer(raw, '<u2')[:r['cols'] * r['rows']].reshape(r['rows'], r['cols']).astype(np.float32)
    ys = np.arange(-200, ground['world']['h'] + 700, 8, np.float32)
    X = np.broadcast_to((np.arange(W, dtype=np.float32) / k)[None], (H, W)); Y = np.empty((H, W), np.float32); rows = np.arange(H, dtype=np.float32)
    for x in range(W):
        i, j = np.clip((ys / ppm - r['y0']) / r['cell'], 0, r['rows'] - 1), np.full(ys.shape, (x / k / ppm - r['x0']) / r['cell'])
        h = map_coordinates(cm, [i, j], order=1, mode='nearest') / 100 * ppm
        at = pad + (ys / 2 - h * LIFT) * k
        Y[:, x] = np.interp(rows, np.maximum.accumulate(at), ys)
    return X, Y, k


def dense(points, step=6):
    p = np.array(points, np.float32); seg = np.hypot(*np.diff(p, axis=0).T); s = np.r_[0, np.cumsum(seg)]
    t = np.arange(0, s[-1], step); q = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]
    q = np.c_[gaussian_filter(q[:, 0], 3, mode='nearest'), gaussian_filter(q[:, 1], 3, mode='nearest')]
    d = np.gradient(q, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    return q, d, t


def beside(line, x, y, reach):
    """Which of the points lie within reach of the line, with how far along and across it."""
    q, d, t = line; dist, at = cKDTree(q).query(np.c_[x, y], distance_upper_bound=reach, workers=-1); ok = np.isfinite(dist)
    v = np.c_[x[ok], y[ok]] - q[at[ok]]; e = d[at[ok]]
    return ok, t[at[ok]] + (v * e).sum(1), v[:, 0] * -e[:, 1] + v[:, 1] * e[:, 0]


def roads(img, data, X, Y, rng):
    lines = [(r, dense(r['points'])) for r in data['roads']]
    ends = np.concatenate([l[0] for _, l in lines]); owner = np.concatenate([np.full(len(l[0]), i) for i, (_, l) in enumerate(lines)])
    wet = np.concatenate([dense(data['river']['points'])[0]]); tree_w = cKDTree(wet)
    for i, (r, line) in enumerate(lines):
        half, big = r['width'] / 2, r['cls'] == 'chaussee'; q = line[0]
        near = (X > q[:, 0].min() - half * 2) & (X < q[:, 0].max() + half * 2) & (Y > q[:, 1].min() - half * 2) & (Y < q[:, 1].max() + half * 2)
        idx = np.flatnonzero(near.ravel()); x, y = X.ravel()[idx], Y.ravel()[idx]
        ok, s, d = beside(line, x, y, half * 1.9); idx, x, y = idx[ok], x[ok], y[ok]
        px = img.reshape(-1, 3)[idx]
        # Only what is bare earth or gravel in the picture: no ruts over a hedge, a house plot or the water.
        bare = smooth(-6, 10, px[:, 0] - px[:, 1]) * smooth(18, 40, px[:, 0] - px[:, 2])
        others = ends[owner != i]; cross = smooth(half * .5, half * 1.6, cKDTree(others).query(np.c_[x, y], workers=-1)[0]) if len(others) else 1
        dry = smooth(34, 60, tree_w.query(np.c_[x, y], workers=-1)[0])
        wander = (noise(rng, s, s * 0 + i * 7.3, 170, 1) - .5) * half * .42 + (noise(rng, s, s * 0 + 91 + i, 46, 1) - .5) * 4
        fine, broad = noise(rng, s, d, 9, 5), noise(rng, s, d, 120, 26)
        light = np.zeros(len(idx), np.float32); green = np.zeros(len(idx), np.float32)
        tracks = [(0, 1.)] + ([(half * .42, .5), (-half * .4, .45)] if big else [])
        for off, strength in tracks:
            wob = wander * (1 if off == 0 else -.8) + off
            fade = .55 + .45 * smooth(.25, .6, noise(rng, s, s * 0 + off + 33, 210, 1))
            for side in (-15.5, 15.5):
                e = d - wob - side - (noise(rng, s, s * 0 + side + off, 28, 1) - .5) * 3
                light -= np.exp(-(e / 3.6) ** 2) * 34 * strength * fade * (.7 + .6 * fine)      # the rut
                light += np.exp(-((e + 5.4) / 2.8) ** 2) * 17 * strength * fade                 # its lit edge
            green += np.exp(-((d - wob) / 6.5) ** 2) * (0 if big else .62) * smooth(.42, .7, noise(rng, s, d, 38, 12)) * strength
        light += (broad - .5) * 26 + (noise(rng, x, y, 16, 16) - .5) * 9
        light += smooth(.45, 1, np.abs(d) / half) * (noise(rng, s, d, 30, 14) - .62) * 30          # crumbling edge
        green += smooth(.72, 1.28, np.abs(d) / half + (noise(rng, s, d, 34, 15) - .5) * .7 + (noise(rng, s, d, 10, 7) - .5) * .25) * .85
        k = bare * cross * dry
        out = px + (light * k)[:, None] * np.array([1, .95, .82], np.float32)
        turf = np.array([134, 146, 72], np.float32) * (.82 + .36 * noise(rng, x, y, 7, 6))[:, None]
        g = (np.clip(green, 0, .85) * k)[:, None]
        img.reshape(-1, 3)[idx] = out * (1 - g) + turf * g


def tone(depth):
    """Colour of water by how deep it looks: 0 at the edge, 1 in the middle."""
    d = np.clip(depth, 0, 1)[:, None]
    return np.where(d < .42, SHALLOW + (MID - SHALLOW) * (d / .42), MID + (DEEP - MID) * ((d - .42) / .58))


def river(img, data, X, Y, rng):
    if max(p[0] for p in data['river']['points']) < 0: return
    line = dense(data['river']['points']); q = line[0]; reach = 120
    idx = np.flatnonzero(((X > q[:, 0].min() - reach) & (X < q[:, 0].max() + reach)).ravel()); x, y = X.ravel()[idx], Y.ravel()[idx]
    ok, s, d = beside(line, x, y, reach); idx, x, y = idx[ok], x[ok], y[ok]; px = img.reshape(-1, 3)[idx]
    near = lambda c, w: np.exp(-((px - np.array(c, np.float32)) ** 2).sum(1) / (2 * w * w))
    deep, margin = near([80, 116, 122], 17), near([134, 148, 130], 15)
    water = np.clip(np.maximum(deep, margin) * 1.7, 0, 1) * smooth(78, 60, np.abs(d)); bank = np.clip(near([146, 126, 88], 20) * 1.5, 0, 1) * (1 - water) * smooth(118, 92, np.abs(d))
    half = 47 + (noise(rng, s, s * 0 + 3, 90, 1) - .5) * 14
    depth = smooth(1, .12, np.abs(d) / half + (noise(rng, s, d, 60, 16) - .5) * .3)
    col = tone(depth)
    # Streaks along the current, faster (longer) in the middle; a paler thread where it catches the sky.
    streak = noise(rng, s, d, 74, 5) * .6 + noise(rng, s, d, 30, 3) * .4
    col = col + ((streak - .5) * 32 * (.35 + .65 * depth))[:, None] * np.array([.8, 1, 1.05], np.float32)
    col = col + (np.exp(-((d - 9 + (noise(rng, s, s * 0, 130, 1) - .5) * 26) / 8) ** 2) * smooth(.35, .7, noise(rng, s, d, 95, 20)) * 26)[:, None] * np.array([.85, 1, 1.05], np.float32)
    # Shade of the bank on the water, on the side away from the sun; a thin bright line where water meets earth.
    col = col - (smooth(20, 46, -d) * 15)[:, None]
    foam = np.exp(-((np.abs(d) - half - 6) / 2.6) ** 2) * smooth(.45, .75, noise(rng, s, d, 22, 9))
    col = col + (foam * 46)[:, None]
    earth = px + ((noise(rng, x, y, 13, 10) - .5) * 30)[:, None]
    wet = smooth(half + 30, half + 8, np.abs(d))[:, None]; earth = earth * (1 - wet * .5) + WET * wet * .5
    turf = (smooth(half + 22, half + 44, np.abs(d) + (noise(rng, s, d, 24, 18) - .5) * 40) * .8)[:, None]
    earth = earth * (1 - turf) + np.array([110, 132, 62], np.float32) * (.8 + .4 * noise(rng, x, y, 8, 7))[:, None] * turf
    w, b = water[:, None], bank[:, None]
    img.reshape(-1, 3)[idx] = px * (1 - w - b) + col * w + earth * b


def lakes(img, data, X, Y, rng):
    for lake in data.get('lakes', ()):
        line = dense(lake['shore'] + lake['shore'][:1], 5); q = line[0]
        idx = np.flatnonzero(((X > q[:, 0].min()) & (X < q[:, 0].max()) & (Y > q[:, 1].min()) & (Y < q[:, 1].max())).ravel()); x, y = X.ravel()[idx], Y.ravel()[idx]
        dist, _ = cKDTree(q).query(np.c_[x, y], workers=-1); px = img.reshape(-1, 3)[idx]
        water = smooth(2, 16, px[:, 2] - px[:, 0]) * smooth(150, 120, px[:, 0])
        dist = dist + (noise(rng, x, y, 60, 45) - .5) * 26; lum = (px - gaussian_filter(img, (6, 6, 0)).reshape(-1, 3)[idx]).mean(1)
        col = tone(smooth(4, 118, dist)) + ((noise(rng, x + y * .3, y, 80, 7) - .5) * 20 + lum * .6)[:, None]
        w = (water * .8)[:, None]; img.reshape(-1, 3)[idx] = px * (1 - w) + col * w


def main():
    check, book = '--check' in sys.argv, json.load(open(BOOK)) if os.path.exists(BOOK) else {}
    sha = lambda f: hashlib.sha1(open(f, 'rb').read()).hexdigest()[:12]
    todo = [f for f in [os.path.join(ROOT, 'game', 'ground.jpg')] + sorted(glob.glob(os.path.join(ROOT, 'maps', '*', 'ground.jpg'))) if book.get(os.path.relpath(f, ROOT)) != sha(f)]
    if check:
        print('\n'.join(os.path.relpath(f, ROOT) for f in todo)); sys.exit(1 if todo else 0)
    out = os.environ.get('PAINT_OUT')                       # a try-out somewhere else
    for f in todo:
        d = os.path.dirname(f); data, ground = json.load(open(d + '/gamemap.json')), json.load(open(d + '/ground.json'))
        img = np.asarray(Image.open(f).convert('RGB')).astype(np.float32).copy(); rng = np.random.default_rng(1805)
        X, Y, _ = game_of(ground, img.shape[1], img.shape[0])
        roads(img, data, X, Y, rng); river(img, data, X, Y, rng); lakes(img, data, X, Y, rng)
        was, to = os.path.getsize(f), os.path.join(out, os.path.basename(d) + '.jpg') if out else f
        pic = Image.fromarray(np.clip(img + .5, 0, 255).astype(np.uint8))
        for q in (92, 90, 88, 86, 84):
            pic.save(to, quality=q, optimize=True, progressive=True)
            if os.path.getsize(to) <= was * 1.08: break
        print(os.path.relpath(f, ROOT), was, '->', os.path.getsize(to), 'q', q)
        if not out: book[os.path.relpath(f, ROOT)] = sha(f)
    if not out: json.dump(dict(sorted(book.items())), open(BOOK, 'w'), indent=0)


if __name__ == '__main__':
    main()
