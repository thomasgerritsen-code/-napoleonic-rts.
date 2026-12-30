#!/usr/bin/env python3
"""The corn fields painted on the battlefield (iso_farmland.py), written out for
the game so a player can take one into use (src/systems/economy/field-sites-v1.js).

    python3 scripts/export-field-sites.py [--map <id>] [--crops]

Repeats the painting of the land (same seed, same relief) and reads every sown
strip back as a ribbon: a middle, a bearing and its two sides at stations along
it, in game pixels. Long strips are cut into pieces of a day's work. Needs
Blender's Python (render-iso-gamemap imports bpy) and numpy.
"""
from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import iso_farmland  # noqa: E402

PPM, CORN, PIECE, LEAST, STATIONS = 22.5, {"rye", "wheat", "stubble", "young"}, 11.0, 24.0, 7


NAME = sys.argv[sys.argv.index('--map') + 1] if '--map' in sys.argv else None   # another map: everything in one file
OUT = {}


def write(path, text):
    if NAME:
        OUT[path.name] = text[text.index('window.'):]
    else:
        path.write_text(text)


def ground():
    spec = importlib.util.spec_from_file_location("gamemap", HERE / "render-iso-gamemap.py")
    G = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(G)
    data = json.loads(G.map_file(NAME).read_text())
    wm, hm = data["world"]["w"] / PPM, data["world"]["h"] / PPM
    pts = [G.m(p) for p in data["river"]["points"]]
    for _ in range(3):
        pts = [pts[0]] + [((a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4) for a, b, c in zip(pts, pts[1:], pts[2:])] + [pts[-1]]
    relief = G.Relief(data, wm, hm, pts, G.RIVER_WIDTH_M)
    grid = relief.H[:round(hm + 2 * relief.MARGIN), :round(wm + 2 * relief.MARGIN)]
    return iso_farmland.paint(data, wm, hm, grid), wm, hm


def greenery(land, wm, hm):
    """Trees and tall shrubs for the green strips and the scrub: [x, y, kind, size in %], kinds as in the game's file."""
    rnd, res, out, taken = np.random.default_rng(1816), land["res"], [], []
    kinds = ["oak", "beech", "birch", "hawthorn", "hazel", "bush"]
    thicket = land["nature"]["thicket"]
    for n in range(26000):
        x, y = rnd.uniform(3, wm - 3), rnd.uniform(3, hm - 3)
        q = int((y - land["y0"]) * res), int((x - land["x0"]) * res)
        scrub, hedge = thicket[q] > 0.7, land["margin"][q] > 0.85
        if not (scrub or hedge) or land["road"][q] < 3 or land["river"][q] < 8 or land["town"][q] < 9 or land["wood"][q] > -4:
            continue
        gap = 4.5 if scrub else 7.0
        if any(abs(x - a) < gap and np.hypot(x - a, y - b) < gap for a, b in taken):
            continue
        taken.append((x, y))
        k = rnd.choice(6, p=[.16, .08, .16, .24, .2, .16] if scrub else [.2, .07, .08, .32, .2, .13])
        out.append([round(x * PPM), round(y * PPM), int(k), int(rnd.integers(40, 62) if k < 3 else rnd.integers(50, 85))])
    out.sort(key=lambda e: e[1])
    path = HERE.parent / "src/systems/world/greenery-data.js"
    write(path, "'use strict';\n// Made by scripts/export-field-sites.py: trees and shrubs in the green strips between the fields.\n"
                    f"window.__GREENERY__ = {{ kinds: {json.dumps(kinds)}, rows: {json.dumps(out, separators=(',', ':'))} }};\n")
    print(len(out), "trees and shrubs")


def crops(land, wm, hm):
    """What grows on every square metre, for crop-detail-v1.js: a small picture, red the crop (iso_farmland.CROPS,
    from 1; 0 is no field), green the bearing of its rows in 256 steps of half a turn."""
    from PIL import Image
    y, x = np.mgrid[0:int(hm) + 1, 0:int(wm) + 1] + 0.5
    # Each metre whole or not at all: its corners belong to the same strip as its middle.
    at = lambda dx, dy: (((y + dy - land["y0"]) * land["res"]).astype(int).clip(0, land["field"].shape[0] - 1), ((x + dx - land["x0"]) * land["res"]).astype(int).clip(0, land["field"].shape[1] - 1))
    n = land["field"][at(0, 0)]
    for c in ((-.4, -.4), (.4, -.4), (-.4, .4), (.4, .4)):
        n = np.where(land["field"][at(*c)] == n, n, 0)
    clear = (land["road"][at(0, 0)] > 1) & (land["river"][at(0, 0)] > 6)
    n = np.where(clear, n, 0)
    names = list(iso_farmland.CROPS)
    kind = np.array([0] + [names.index(f["crop"]) + 1 for f in land["fields"]])
    turn = np.array([0] + [round(f["angle"] / np.pi % 1 * 256) % 256 for f in land["fields"]])
    path = HERE.parent / "graphics-lab/assets/iso" / (f"maps/{NAME}" if NAME else "game") / "crops.png"
    Image.fromarray(np.dstack([kind[n], turn[n], np.zeros_like(n)]).astype(np.uint8), "RGB").save(path, optimize=True)
    print("crops on", int((n > 0).sum()), "square metres,", path.stat().st_size, "bytes")


def pastures(land, wm, hm, data):
    """Open grass wide enough for a flock ([x, y, radius]) and spots for crosses by the road, for rural-life-v1.js."""
    q = max(1, round(land["res"] / 2))                  # every half metre will do
    cut = lambda a: a[::q, ::q]
    res, wood, road, river, town = land["res"] / q, cut(land["wood"]), cut(land["road"]), cut(land["river"]), cut(land["town"])
    farmed, thicket = cut(land["farmed"]) > 0.2, cut(land["nature"]["thicket"]) > 0.35
    h, w = road.shape
    X, Y = np.arange(w)[None, :] / res + land["x0"], np.arange(h)[:, None] / res + land["y0"]
    border = np.minimum(np.minimum(X - 6, wm - 6 - X), np.minimum(Y - 6, hm - 6 - Y))
    open_ = ~farmed & ~thicket & (wood < -3) & (road > 1.5) & (river > 6) & (town > 8) & (border > 0)
    # How many metres of open grass lie round every spot: peel it off ring by ring.
    room, left = np.zeros(road.shape, np.float32), open_.copy()
    for n in range(1, 40):
        room[left] = n / res
        near = left[1:-1, 1:-1] & left[:-2, 1:-1] & left[2:, 1:-1] & left[1:-1, :-2] & left[1:-1, 2:]
        if n % 2:                                       # every other ring the corners too: close to round
            near &= left[:-2, :-2] & left[:-2, 2:] & left[2:, :-2] & left[2:, 2:]
        left = np.zeros_like(left)
        left[1:-1, 1:-1] = near
        if not left.any():
            break
    # The best of every part of the map, so there is life wherever one looks.
    found, score = [], room.copy()
    for part in range(18):
        x0, y0 = part % 6 * wm / 6, part // 6 * hm / 3
        here = np.where((X >= x0) & (X < x0 + wm / 6) & (Y >= y0) & (Y < y0 + hm / 3), score, 0)
        i, j = np.unravel_index(np.argmax(here), here.shape)
        if here[i, j] < 3.5:
            continue
        x, y = X[0, j], Y[i, 0]
        found.append([round(float(x) * PPM), round(float(y) * PPM), round(float(min(room[i, j], 9)) * PPM)])
        score[np.hypot(X - x, Y - y) < 30] = 0
    crosses = []
    for r in sorted(data["roads"], key=lambda r: -len(r["points"])):
        pts = np.array(r["points"], float) / PPM
        for k in range(3, len(pts) - 3, 4):
            (ax, ay), (bx, by) = pts[k - 1], pts[k + 1]
            dx, dy = (bx - ax), (by - ay)
            n = np.hypot(dx, dy) or 1
            off = r["width"] / PPM / 2 + 0.9
            for s in (-1, 1):
                x, y = pts[k][0] - dy / n * off * s, pts[k][1] + dx / n * off * s
                i, j = int((y - land["y0"]) * res), int((x - land["x0"]) * res)
                if not (0 <= i < h and 0 <= j < w) or thicket[i, j] or road[i, j] < 0.5 or river[i, j] < 7 or town[i, j] < 5 or wood[i, j] > -2:
                    continue
                if border[i, j] < 2 or any(np.hypot(x - a, y - b) < 48 for a, b in crosses):
                    continue
                crosses.append((x, y))
                break
    crosses = [[round(x * PPM), round(y * PPM)] for x, y in crosses[:12]]
    path = HERE.parent / "src/systems/world/pasture-data.js"
    write(path, "'use strict';\n// Made by scripts/export-field-sites.py: open grass for flocks and herds [x, y, radius], and places for crosses by the road.\n"
                    f"window.__PASTURES__ = {json.dumps({'pastures': found, 'crosses': crosses}, separators=(',', ':'))};\n")
    print(len(found), "pastures,", len(crosses), "crosses")


def main() -> int:
    land, wm, hm = ground()
    crops(land, wm, hm)
    if '--crops' in sys.argv:           # only that picture
        return 0
    pastures(land, wm, hm, json.loads((HERE.parent / "graphics-lab/assets/iso" / (f"maps/{NAME}" if NAME else "game") / "gamemap.json").read_text()))
    greenery(land, wm, hm)
    ids, res, out = land["field"], land["res"], []
    order = np.argsort(ids, axis=None, kind="stable")
    flat = ids.ravel()[order]
    for n, f in enumerate(land["fields"], 1):
        if f["crop"] not in CORN:
            continue
        a, b = np.searchsorted(flat, [n, n + 1])
        if (b - a) / res ** 2 < LEAST:
            continue
        i, j = np.unravel_index(order[a:b], ids.shape)
        x, y = j / res + land["x0"], i / res + land["y0"]
        c, s = np.cos(f["angle"]), np.sin(f["angle"])
        u, v = x * c + y * s, y * c - x * s
        # Stations every half metre; a road, a yard or a hedge breaks the strip into runs.
        lo, hi = u.min(), u.max()
        bins = ((u - lo) / 0.5).astype(int)
        by = np.argsort(bins, kind="stable")
        cut = np.searchsorted(bins[by], np.arange(bins.max() + 2))
        runs, run = [], []
        for k in range(bins.max() + 1):
            near = v[by[cut[k]:cut[k + 1]]]
            ok = len(near) > 200
            if ok:
                v0, v1 = np.percentile(near, [2, 98])
                ok = v1 - v0 > 2.4 and len(near) / res ** 2 > (v1 - v0) * 0.5 * 0.72
            if ok:
                run.append((lo + (k + 0.5) * 0.5, v0, v1))
            elif run:
                runs.append(run)
                run = []
        runs.append(run)
        for run in runs:
            if len(run) < 9:
                continue
            q = np.array(run)
            parts = max(1, round((q[-1, 0] - q[0, 0]) / PIECE))
            for k in range(parts):
                u0, u1 = (q[0, 0] + (q[-1, 0] - q[0, 0]) * w / parts for w in (k, k + 1))
                at = np.linspace(u0, u1, STATIONS)
                edge = [(np.interp(t, q[:, 0], q[:, 1]), np.interp(t, q[:, 0], q[:, 2])) for t in at]
                um, vm = (u0 + u1) / 2, float(np.mean(edge))
                area = float(np.mean([e[1] - e[0] for e in edge]) * (u1 - u0))
                mx, my = um * c - vm * s, um * s + vm * c
                if area < LEAST or not (4 < mx < wm - 4 and 4 < my < hm - 4):
                    continue
                out.append([round(mx * PPM), round(my * PPM), round(f["angle"], 3), round((u1 - u0) * PPM / 2), f["crop"][0], [round((w - vm) * PPM) for e in edge for w in e]])
    out.sort(key=lambda e: (e[1] // 200, e[0]))
    path = HERE.parent / "src/systems/economy/field-sites-data.js"
    rows = ",\n".join(json.dumps(e, separators=(",", ":")) for e in out)
    write(path, "'use strict';\n// Made by scripts/export-field-sites.py: the corn fields on the map.\n"
                    f"// [x, y, bearing, half length, crop, its two sides at {STATIONS} stations]\nwindow.__FIELD_SITES__ = [\n{rows}\n];\n")
    print(len(out), "fields")
    if NAME:
        (HERE.parent / f"src/maps/{NAME}-land.js").write_text(
            f"'use strict';\n// Made by scripts/export-field-sites.py --map {NAME}: fields, pastures and green strips of this map.\n"
            f"if (window.__BATTLE_MAP__?.id === '{NAME}') {{\n" + "".join(OUT.values()) + "}\n")
    for name, x, y in (("france", 316, 799), ("britain", 7380, 4360)):
        d = sorted((round(float(np.hypot(e[0] - x, e[1] - y))), e[4], e[0], e[1]) for e in out)
        print(name, d[:8])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
