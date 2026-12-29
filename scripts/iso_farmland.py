"""The land the battlefield lies in, painted as a colour and a height map for
render-iso-gamemap.py: open strip fields as they were farmed before the great
enclosures (each furlong with its own direction), pasture and water meadows,
field margins with scrub, woods with a ragged edge and a leaf-littered floor.

Everything is worked out from gamemap.json with seeded noise, no picture is
used. Units: game metres, x east, y south; maps cover the relief's margin too.
"""
from __future__ import annotations

import numpy as np

PPM_GAME = 22.5
RES = 12.0          # map pixels per metre
MARGIN = 24.0       # metres painted beyond the map

# kind: (two shades, row colour, row spacing m, row strength, height m, shimmer)
CROPS = {
    "rye": (("#c9a650", "#b28d3d"), "#8f7434", 0.42, 0.42, 0.55),
    "wheat": (("#93a04a", "#7d9142"), "#5f7534", 0.42, 0.50, 0.40),
    "young": (("#7fa04a", "#6c9140"), "#7d6a45", 0.55, 0.62, 0.15),
    "clover": (("#5d8442", "#54783c"), "#8a5f6d", 0.0, 0.0, 0.12),
    "flax": (("#7a975e", "#6f8c57"), "#7f95a8", 0.36, 0.45, 0.25),
    "stubble": (("#c2ab6c", "#b19a5e"), "#8f7a49", 0.50, 0.55, 0.05),
    "plough": (("#80623f", "#735637"), "#5b432b", 0.62, 0.75, 0.10),
    "cabbage": (("#7d6243", "#745a3d"), "#6f9152", 0.80, 0.85, 0.15),
}
BUFFER, HEDGE = 0.8, 1.8      # metres of green left on each side of a strip, and round a whole furlong
BASES = ((31.5, 40.0), (328.0, 193.8))      # the headquarters, in metres
WILD = ["meadow"] * 5 + ["heath"] * 3 + ["thicket"] * 4      # what grows on land given back to nature
PICK = ["rye"] * 5 + ["wheat"] * 5 + ["young"] * 3 + ["clover"] * 3 + ["flax"] + ["stubble"] * 3 + ["plough"] * 4 + ["cabbage"]


def rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


class Noise:
    """Value noise on the map grid: `noise(size, octaves)` is about 0..1, features of size metres."""

    def __init__(self, X, Y, seed):
        self.X, self.Y, self.rnd = X, Y, np.random.default_rng(seed)

    def __call__(self, size, octaves=3, rough=0.5):
        out, amp, total = np.zeros(self.X.shape, np.float32), 1.0, 0.0
        for _ in range(octaves):
            w, h = int((self.X.max() - self.X.min()) / size) + 4, int((self.Y.max() - self.Y.min()) / size) + 4
            g = self.rnd.random((h, w)).astype(np.float32)
            x, y = (self.X - self.X.min()) / size + 1, (self.Y - self.Y.min()) / size + 1
            j, i = x.astype(np.int32), y.astype(np.int32)
            u, v = x - j, y - i
            u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
            out += amp * ((g[i, j] * (1 - u) + g[i, j + 1] * u) * (1 - v) + (g[i + 1, j] * (1 - u) + g[i + 1, j + 1] * u) * v)
            total += amp
            amp *= rough
            size /= 2.03
        return out / total


def line_distance(X, Y, pts):
    """Distance (m) to a polyline, worked out on a coarse grid."""
    d = np.full(X.shape, 1e9, np.float32)
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        dx, dy = bx - ax, by - ay
        t = np.clip(((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy or 1e-9), 0, 1)
        d = np.minimum(d, np.hypot(X - (ax + t * dx), Y - (ay + t * dy)))
    return d


def up(a, shape):
    """A coarse grid brought up to the map's size, bilinear."""
    h, w = a.shape
    y, x = np.linspace(0, h - 1, shape[0], dtype=np.float32), np.linspace(0, w - 1, shape[1], dtype=np.float32)
    i, j = np.minimum(y.astype(int), h - 2), np.minimum(x.astype(int), w - 2)
    v, u = (y - i)[:, None], (x - j)[None, :]
    return (a[i][:, j] * (1 - u) + a[i][:, j + 1] * u) * (1 - v) + (a[i + 1][:, j] * (1 - u) + a[i + 1][:, j + 1] * u) * v


def coast_distance(X, Y, islands):
    """Metres inland (above nought) or out at sea (below) for every point: the shores of battle-maps.js."""
    d, inside = np.full(X.shape, 1e9, np.float32), np.zeros(X.shape, bool)
    for isle in islands:
        p = np.array(isle["shore"], np.float32) / PPM_GAME
        d = np.minimum(d, line_distance(X, Y, [tuple(q) for q in np.vstack([p, p[:1]])]))
        for (ax, ay), (bx, by) in zip(p, np.roll(p, -1, 0)):
            if ay != by:
                inside ^= ((ay > Y) != (by > Y)) & (X < ax + (Y - ay) * (bx - ax) / (by - ay))
    return np.where(inside, d, -d)


def paint(data, wm, hm, relief_h=None, seed=1815, res=RES):
    """-> {color (h, w, 3) sRGB, height (h, w) m, edge, wood, crop masks, x0, y0, res}; rows run south."""
    w, h = int((wm + 2 * MARGIN) * res), int((hm + 2 * MARGIN) * res)
    xs, ys = np.arange(w, dtype=np.float32) / res - MARGIN, np.arange(h, dtype=np.float32) / res - MARGIN
    X, Y = np.meshgrid(xs, ys)
    seed = data.get("seed", seed)
    noise, rnd = Noise(X, Y, seed), np.random.default_rng(seed + 1)
    broad, patch, small, fine = noise(46, 3), noise(9, 3), noise(1.6, 3), noise(0.28, 2)

    # Distances, on every sixth pixel (half a metre).
    cx, cy = X[::6, ::6], Y[::6, ::6]
    metres = lambda pts: [(p[0] / PPM_GAME, p[1] / PPM_GAME) for p in pts]
    river = up(line_distance(cx, cy, metres(data["river"]["points"][::4] + data["river"]["points"][-1:])), X.shape)
    road = np.full(cx.shape, 1e9, np.float32)
    for r in data["roads"]:
        road = np.minimum(road, line_distance(cx, cy, metres(r["points"])) - r["width"] / PPM_GAME / 2)
    road = up(road, X.shape)
    # A map in the sea: beside the shore the rules for the river's banks hold.
    coast = up(coast_distance(cx, cy, data["sea"]["islands"]), X.shape) if "sea" in data else None
    if coast is not None:
        river = np.minimum(river, np.maximum(coast, 0) + 2)
    # Lakes: metres from the shore, below nought in the water. Beside them too nothing is sown.
    lake = up(-coast_distance(cx, cy, data["lakes"]), X.shape) if data.get("lakes") else None
    if lake is not None:
        river = np.minimum(river, np.maximum(lake, 0) + 2)
    town = np.full(cx.shape, 1e9, np.float32)
    for hs in data["houses"]:
        town = np.minimum(town, np.hypot(cx - hs["x"] / PPM_GAME, cy - hs["y"] / PPM_GAME))
    town = up(town, X.shape)
    wood = np.full(cx.shape, -1e9, np.float32)     # > 0 inside a wood, metres from its edge
    for wd in data["woods"]:
        x0, y0 = wd["x"] / PPM_GAME, wd["y"] / PPM_GAME
        x1, y1 = x0 + wd["w"] / PPM_GAME, y0 + wd["h"] / PPM_GAME
        dx, dy = np.minimum(cx - x0, x1 - cx), np.minimum(cy - y0, y1 - cy)
        wood = np.maximum(wood, np.where((dx > 0) & (dy > 0), np.minimum(dx, dy), -np.hypot(np.minimum(dx, 0), np.minimum(dy, 0))))
    wood = up(wood, X.shape) + (patch - 0.5) * 9 + (small - 0.5) * 3

    # Grass: lush in the low ground, warm and dry on the tops, mottled.
    lift = 0 if relief_h is None else np.clip(up(relief_h, X.shape) / 11, 0, 1)
    g = lambda c: rgb(c)[None, None, :]
    mix = lambda a, b, k: a + (b - a) * k[..., None]
    col = mix(g("#6f8f40"), g("#8a9f4a"), smooth(broad, 0.35, 0.7))
    col = mix(col, g("#a9a95a"), np.clip(smooth(lift + (patch - 0.5) * 0.5, 0.35, 1.0), 0, 1) * 0.75)
    col = mix(col, g("#567a37"), smooth(patch, 0.52, 0.78) * 0.55)
    col = mix(col, g("#b5b069"), smooth(small, 0.60, 0.85) * 0.35)
    height = 0.05 * small + 0.05 * fine

    # Furlongs: seeds on a jittered grid; every one lays its strips its own way.
    step, seeds = 58.0, []
    for i in range(int((hm + 2 * MARGIN) / step) + 2):
        for j in range(int((wm + 2 * MARGIN) / step) + 2):
            seeds.append(((j + rnd.random()) * step - MARGIN, (i + rnd.random()) * step - MARGIN))
    seeds = np.array(seeds, np.float32)
    wx, wy = cx + (up(patch[::24, ::24], cx.shape) - 0.5) * 10, cy + (up(broad[::24, ::24], cx.shape) - 0.5) * 14
    d = np.stack([np.hypot(wx - sx, wy - sy) for sx, sy in seeds])
    near = np.argmin(d, axis=0)
    two = np.partition(d, 1, axis=0)
    # Twice the metres to the furlong's edge. The bare difference rises slowly where two seeds lie the same way: there a field faded out.
    lead, cell = two[1] - two[0], float(cy[1, 0] - cy[0, 0])
    border = up(2 * lead / np.clip(np.hypot(*np.gradient(lead, cell)), 0.5, 2), X.shape)
    near_c = near
    near = near.repeat(6, 0).repeat(6, 1)[:h, :w]
    if near.shape != X.shape:
        near = np.pad(near, ((0, h - near.shape[0]), (0, w - near.shape[1])), mode="edge")

    wild = broad + (patch - 0.5) * 0.10 < 0.35
    # Nature: whole strips let go, and copses on the wide commons. Drawn from its own seed, so the crops stay where they were.
    let, brush = np.random.default_rng(seed + 2), Noise(X, Y, seed + 3)
    copse = brush(15, 3)
    nature = {k: np.zeros(X.shape, np.float32) for k in ("meadow", "heath", "thicket")}
    farmed = np.zeros(X.shape, np.float32)
    margin = np.zeros(X.shape, np.float32)
    rows_h = np.zeros(X.shape, np.float32)
    crop_id = np.zeros(X.shape, np.uint8)
    names = list(CROPS)
    # Which sown strip a pixel belongs to, and of each strip its crop, furlong, bearing and bend (export-field-sites.py).
    field_no, fields = np.zeros(X.shape, np.int32), []
    for f, (sx, sy) in enumerate(seeds):
        here = near == f
        if not here.any() or rnd.random() < 0.22:       # common pasture
            continue
        i0, i1 = np.where(here.any(1))[0][[0, -1]]
        j0, j1 = np.where(here.any(0))[0][[0, -1]]
        sl = (slice(i0, i1 + 1), slice(j0, j1 + 1))
        a = rnd.uniform(-0.6, 0.6) + (np.pi / 2 if rnd.random() < 0.45 else 0)
        bend = (patch[sl] - 0.5) * 1.6
        u = (X[sl] - sx) * np.cos(a) + (Y[sl] - sy) * np.sin(a)
        v = (Y[sl] - sy) * np.cos(a) - (X[sl] - sx) * np.sin(a) + bend + 0.004 * u * u * rnd.uniform(-1, 1)
        cuts = np.cumsum(rnd.uniform(7.5, 15, 24)) - 130
        k = np.clip(np.searchsorted(cuts, v), 1, 23)
        side = np.minimum(v - cuts[k - 1], cuts[k] - v)
        ends = np.sort(rnd.uniform(-70, 70, 3))
        along = u + (k % 3) * 9.0
        half = np.searchsorted(ends, along)
        # A strip has a headland too: its ends count as edges, just like its sides.
        side = np.minimum(side, np.abs(along[..., None] - ends).min(-1))
        for q in range(24):
            for e in range(4):
                strip = here[sl] & (k == q) & (half == e)
                if strip.sum() < 900:
                    continue
                if rnd.random() < 0.24:                 # fallow or hay meadow
                    continue
                name = PICK[rnd.integers(len(PICK))]
                (c0, c1), rc, gap, force, tall = CROPS[name]
                tint = 1 + rnd.uniform(-0.05, 0.05)
                # The wide commons: a strip is sown whole or not at all, it never fades out halfway.
                home = min(np.hypot(X[sl][strip].mean() - x, Y[sl][strip].mean() - y) for x, y in BASES)
                if wild[sl][strip].mean() > (0.5 if home > 60 else 0.92):
                    continue
                # Round the two headquarters the land stays under the plough: the armies live off it.
                if let.random() < 0.26 and home > 78:
                    kind = nature[WILD[let.integers(len(WILD))]]
                    kind[sl] = np.maximum(kind[sl], smooth(np.minimum(side, border[sl] * 0.5) + (small[sl] - 0.5) * 3, -0.4, 1.6) * strip)
                    continue
                tone = np.clip(patch[sl] * 0.7 + small[sl] * 0.5 - 0.1, 0, 1)
                c = mix(g(c0), g(c1), tone) * tint
                if gap:
                    wave = 0.5 + 0.5 * np.cos(v / gap * 2 * np.pi + small[sl] * 1.4)
                    c = mix(c, g(rc), np.clip(wave ** 1.6 * force + (fine[sl] - 0.5) * 0.4, 0, 1))
                    rows_h[sl] = np.where(strip, (1 - wave) * 0.22 * force, rows_h[sl])
                elif name == "clover":
                    c = mix(c, g(rc), smooth(fine[sl] * 0.6 + small[sl] * 0.5, 0.55, 0.75) * 0.6)
                if name == "flax":
                    c = mix(c, g("#98a3b4"), smooth(small[sl] + fine[sl] * 0.4, 0.65, 1.0) * 0.45)
                if name in ("rye", "wheat"):            # laid flat by wind and rain, poppies
                    c = mix(c, g("#dcc070") if name == "rye" else g("#a9b45c"), smooth(patch[sl], 0.5, 0.8) * 0.5)
                    c = mix(c, g("#b5402c"), (smooth(fine[sl], 0.80, 0.86) * smooth(patch[sl], 0.55, 0.7)) * 0.85)
                inside = smooth(np.minimum(side - BUFFER, border[sl] * 0.5 - HEDGE) + (small[sl] - 0.5) * 0.9, 0.0, 0.4) * strip
                col[sl] = mix(col[sl], c, inside)
                farmed[sl] = np.maximum(farmed[sl], inside)
                rows_h[sl] += inside * tall * 0.6
                crop_id[sl] = np.where(inside > 0.5, names.index(name) + 1, crop_id[sl])
                fields.append({"crop": name, "angle": float(a), "x": float(sx), "y": float(sy)})
                field_no[sl] = np.where(inside > 0.5, len(fields), field_no[sl])
        # The green strip between two fields: tall grass and flowers, a hedge down its middle.
        soft = smooth(up((near_c == f).astype(np.float32), X.shape)[sl], 0.2, 0.8)
        edge = np.maximum(np.exp(-(side / (BUFFER * 0.75)) ** 2), np.exp(-(border[sl] * 0.5 / (HEDGE * 0.8)) ** 2)) * soft
        margin[sl] = np.maximum(margin[sl], edge)

    # Where nothing is sown: by the water, the roads, the houses, the woods.
    # The plough turns at a line, so this too is an edge and no fading.
    jog = (small - 0.5) * 0.8
    keep = smooth(river + jog, 7.3, 7.7) * smooth(road + jog * 0.5, 1.9, 2.3) * smooth(town + jog, 7.8, 8.2) * smooth(-wood + jog, 2.3, 2.7)
    # A mountain map ("rocky"): no plough on the slopes and the tops, and bare rock where it is steep.
    crag = None
    if data.get("rocky"):
        steep, high = up(np.hypot(*np.gradient(relief_h)).astype(np.float32), X.shape), up(relief_h.astype(np.float32), X.shape)
        crag = smooth(steep + (patch - 0.5) * 0.5 + (small - 0.5) * 0.45, 0.42, 0.66)
        keep = keep * smooth(-steep - (patch - 0.5) * 0.1, -0.30, -0.26) * smooth(-high, -12.5, -11.5)
    grass = mix(g("#6f8f40"), g("#8a9f4a"), smooth(broad, 0.35, 0.7))
    grass = mix(grass, g("#a9a95a"), np.clip(smooth(lift + (patch - 0.5) * 0.5, 0.35, 1.0), 0, 1) * 0.75)
    grass = mix(grass, g("#567a37"), smooth(patch, 0.52, 0.78) * 0.55)
    grass = mix(grass, g("#b5b069"), smooth(small, 0.60, 0.85) * 0.35)
    col = mix(grass, col, keep)
    farmed *= keep
    # A margin runs along sown land only, not across the commons.
    c6 = farmed[::6, ::6]
    beside = np.max([np.roll(c6, (i, j), (0, 1)) for i in (-6, -3, 0, 3, 6) for j in (-6, -3, 0, 3, 6)], axis=0)
    margin *= keep * smooth(up(beside, X.shape), 0.1, 0.6)
    height += rows_h * keep
    col = mix(col, g("#5b7a34"), margin * 0.8)
    col = mix(col, g("#93a653"), margin * smooth(small, 0.55, 0.8) * 0.5)
    # Water meadow, wetter and greener towards the river; trodden verges.
    col = mix(col, g("#4f7a3a"), smooth(river, 11, 3) * 0.7 * (0.5 + small))
    col = mix(col, g("#a2935f"), smooth(road, 2.2, 0.2) * 0.35 * smooth(small, 0.35, 0.7))
    # Land given back to nature: heath in flower, scrub, hay meadow; the copses on the commons fade into the grass.
    commons = smooth(0.35 - broad - (patch - 0.5) * 0.10, 0.0, 0.05) * keep * (1 - farmed)
    nature["thicket"] = np.maximum(nature["thicket"] * keep, commons * smooth(copse, 0.58, 0.65))
    nature["heath"] = np.maximum(nature["heath"] * keep, commons * smooth(copse, 0.40, 0.32))
    nature["meadow"] = np.maximum(nature["meadow"] * keep, commons * smooth(copse, 0.47, 0.52) * smooth(copse, 0.60, 0.56) * 0.8)
    heather = mix(g("#84884e"), g("#8a6e78"), smooth(small * 0.7 + fine * 0.4, 0.42, 0.66))
    col = mix(col, heather, nature["heath"] * 0.7)
    col = mix(col, mix(g("#5c7f35"), g("#45692e"), smooth(small, 0.35, 0.65)), nature["thicket"] * 0.85)
    col = mix(col, mix(g("#84a848"), g("#a9b45a"), smooth(small, 0.4, 0.7)), nature["meadow"] * 0.7)
    for tint, lo in (("#e9d75f", 0.70), ("#d77fa6", 0.76), ("#f4f1e2", 0.80)):
        col = mix(col, g(tint), nature["meadow"] * smooth(np.roll(fine, int(lo * 900), 1), lo - 0.02, lo + 0.04) * smooth(small, 0.3, 0.6) * 0.75)
    height += nature["thicket"] * 0.25 * small + nature["heath"] * 0.12 * fine
    # Meadow flowers in drifts.
    meadow = (1 - farmed) * (1 - margin) * smooth(-wood, 1, 3)
    drift = smooth(patch, 0.56, 0.72) * meadow
    col = mix(col, g("#e6d768"), smooth(fine, 0.76, 0.82) * drift * 0.8)
    col = mix(col, g("#f1eee0"), smooth(1 - fine, 0.78, 0.84) * drift * 0.8)
    if crag is not None:
        crag = crag * smooth(road, 0.4, 2.0) * smooth(river, 5, 9)
        turf = smooth(high + (patch - 0.5) * 8, 11, 20) * (1 - farmed) * smooth(road, 0.4, 2.0)
        col = mix(col, mix(g("#8f9257"), g("#a39a68"), small), turf * 0.7)
        stone = mix(mix(g("#8b8577"), g("#b3ab98"), smooth(small, 0.3, 0.7)), g("#645f55"), smooth(fine, 0.56, 0.8) * 0.7)
        col = mix(col, stone, crag * 0.92)
        height += crag * (0.5 * small + 0.25 * fine)
    # Woods: bracken and brush at the edge, brown litter and moss inside.
    inside = smooth(wood, -0.6, 1.2)
    floor = mix(g("#4c5a2c"), g("#5f5633"), smooth(small, 0.35, 0.65))
    floor = mix(floor, g("#46602f"), smooth(patch, 0.45, 0.7) * 0.7)
    floor = mix(floor, g("#8a7043"), smooth(fine, 0.62, 0.8) * 0.45)
    col = mix(col, g("#4d6d30"), smooth(wood, -5.0, 0.0) * 0.75)
    col = mix(col, floor, inside)
    height = height * (1 - inside) + inside * 0.10 * small
    if lake is not None:
        # Fresh water: a trodden muddy edge with reeds, green shallows, lily pads, dark in the middle.
        edge = lake + (patch - 0.5) * 1.0 + (small - 0.5) * 0.5
        col = mix(col, mix(g("#6a7d40"), g("#55692f"), small), smooth(edge, 3.4, 1.4) * 0.8)
        col = mix(col, mix(g("#7d6d48"), g("#665a3c"), small), smooth(edge, 1.0, 0.3) * 0.75)
        deep = -(lake + (small - 0.5) * 0.35)
        pond = mix(g("#77875f"), g("#4d7470"), smooth(deep, 0.1, 1.5))
        pond = mix(pond, g("#355f68"), smooth(deep + (patch - 0.5) * 1.6, 1.0, 4.0))
        pond = mix(pond, g("#284c59"), smooth(deep + (patch - 0.5) * 2.5, 3.4, 7.0))
        pond = mix(pond, g("#5e8c96"), smooth(np.sin((X * 0.35 + Y) * 2.1 + patch * 8), 0.55, 1.0) * 0.10)
        pads = smooth(patch, 0.55, 0.62) * smooth(deep, 0.4, 0.8) * smooth(deep, 3.0, 2.2)
        pond = mix(pond, mix(g("#6f8f45"), g("#54783a"), small), pads * smooth(fine, 0.50, 0.56) * 0.9)
        pond = mix(pond, g("#efe9ea"), pads * smooth(fine, 0.80, 0.84) * 0.8)
        water = smooth(deep, -0.05, 0.12)
        col = mix(col, pond, water)
        height = height * (1 - water)
        farmed, margin = farmed * (1 - water), margin * (1 - water)
        for k in nature:
            nature[k] = nature[k] * smooth(lake, 2.0, 3.5)
        wood = np.minimum(wood, lake - 4)
    if coast is not None:
        # The shore: dune grass, sand and, on the headlands, rock; then the foam and the water, darker as it deepens.
        c = coast + (patch - 0.5) * 2.2 + (small - 0.5) * 0.8
        rocky = smooth(broad + (patch - 0.5) * 0.35, 0.56, 0.68)
        dune = mix(g("#a8a866"), g("#8c9a52"), smooth(small, 0.35, 0.7))
        col = mix(col, dune, smooth(c, 7.5, 4.0) * (0.45 + 0.4 * small))
        sand = mix(g("#d9c795"), g("#c9b27c"), smooth(small, 0.3, 0.75))
        sand = mix(sand, g("#a08a5c"), smooth(coast + (small - 0.5) * 0.5, 1.0, 0.2) * 0.75)
        rock = mix(mix(g("#7d786c"), g("#a69e8b"), smooth(small, 0.35, 0.65)), g("#57534a"), smooth(fine, 0.55, 0.8) * 0.75)
        col = mix(col, mix(sand, rock, rocky), smooth(c, 3.9, 2.9))
        height = height + smooth(c, 3.9, 2.9) * rocky * (0.5 * small + 0.25 * fine)
        deep = -(coast + (small - 0.5) * 0.7)
        swell = 0.5 + 0.5 * np.sin((X * 0.5 + Y) * 1.15 + patch * 9 + broad * 6)
        sea = mix(g("#86b3a4"), g("#4f8c92"), smooth(deep, 0.3, 3.2))
        sea = mix(sea, g("#2f6377"), smooth(deep + (patch - 0.5) * 3, 2.5, 9))
        sea = mix(sea, g("#234f66"), smooth(deep + (broad - 0.5) * 16, 9, 24))
        sea = mix(sea, g("#5d97a3"), swell * smooth(small, 0.4, 0.8) * 0.16)
        sea = mix(sea, g("#173a50"), (1 - swell) * smooth(patch, 0.4, 0.7) * 0.18)
        sea = mix(sea, g("#e6efe9"), (np.exp(-((deep - 0.35) / 0.28) ** 2) * 0.85 + np.exp(-((deep - 1.7 - (patch - 0.5)) / 0.2) ** 2) * 0.4 * smooth(small, 0.4, 0.6)) * (0.5 + 0.5 * fine))
        water = smooth(deep, -0.05, 0.15)
        col = mix(col, sea, water)
        height *= 1 - water
        farmed, margin = farmed * (1 - water), margin * (1 - water)
        for k in nature:
            nature[k] = nature[k] * smooth(coast, 3.5, 5)
        wood = np.minimum(wood, coast - 5)
    col *= (0.93 + 0.14 * fine)[..., None]
    # Light of a June afternoon: a little less green, a little more gold.
    grey = col @ np.array([0.3, 0.59, 0.11], np.float32)
    col = (grey[..., None] + (col - grey[..., None]) * 0.86) * np.array([1.03, 1.0, 0.95], np.float32)
    return {"color": np.clip(col, 0, 1), "height": height, "margin": margin * (1 - inside), "nature": nature, "wood": wood, "farmed": farmed,
            "crop": np.where(keep > 0.5, crop_id, 0), "names": names, "field": np.where(keep > 0.5, field_no, 0), "fields": fields, "x0": -MARGIN, "y0": -MARGIN, "res": res,
            "road": road, "river": river, "town": town, "coast": coast}


if __name__ == "__main__":
    import json
    import sys
    from PIL import Image
    d = json.load(open("graphics-lab/assets/iso/game/gamemap.json"))
    out = paint(d, d["world"]["w"] / PPM_GAME, d["world"]["h"] / PPM_GAME, res=float(sys.argv[2]) if len(sys.argv) > 2 else RES)
    Image.fromarray((out["color"] * 255).astype("uint8")).save(sys.argv[1])
