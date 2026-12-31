#!/usr/bin/env python3
"""Softer light for the rendered pictures of the iso view: a shadow on the ground is a
see-through blue instead of near black, and the dark side of a crown or wall keeps its
colour. Works on the pictures themselves, so it costs nothing while playing.

    python3 scripts/relight-iso.py            # every picture that has not had it yet
    python3 scripts/relight-iso.py --check    # says which those are

Run it after rendering new props. relit.json keeps the checksum of every picture that
was treated: one that was rendered anew no longer matches and gets its turn.
Needs numpy and Pillow.
"""
import glob, hashlib, json, os, sys
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'graphics-lab', 'assets', 'iso')
BOOK = os.path.join(ROOT, 'relit.json')
PLANTS = {'beech', 'birch', 'bush', 'fern', 'hawthorn', 'hazel', 'oak', 'pine', 'poplar', 'spruce', 'willow', 'hedge', 'shrubs'}
SHADE, SHADE_ALPHA = np.array([30, 38, 66.]), .64


def lift_of(path):
    name = os.path.splitext(os.path.basename(path))[0]
    return .70 if name in ('spruce', 'pine') else .78 if name in PLANTS else .88


def relight(im, gamma):
    a = np.asarray(im.convert('RGBA')).astype(np.float32)
    rgb, A = a[..., :3], a[..., 3]
    L = rgb @ np.array([.3, .59, .11], np.float32)
    # The solid picture: dark tones come up, light ones stay; sun a little warm, shade a little cool.
    want = 255 * np.power(np.clip(L, 1, 255) / 255, gamma)
    keep = np.clip((L - 120) / 90, 0, 1); want = want * (1 - keep) + np.maximum(L, want * .5) * keep
    out = rgb * (want / np.clip(L, 1, 255))[..., None]
    sun, dim = np.clip((want - 90) / 90, 0, 1)[..., None], np.clip((70 - want) / 60, 0, 1)[..., None]
    out = out * (1 + sun * np.array([.035, .01, -.04])) + dim * np.array([0, 2, 9.])
    # The shadow on the ground: see-through and near black.
    s = np.clip((225 - A) / 40, 0, 1) * np.clip((46 - L) / 26, 0, 1) * (A > 0)
    out = out * (1 - s[..., None]) + SHADE * s[..., None]
    A = A * (1 - s * (1 - SHADE_ALPHA))
    return Image.fromarray(np.clip(np.dstack([out, A]) + .5, 0, 255).astype(np.uint8), 'RGBA')


def main():
    check, book = '--check' in sys.argv, json.load(open(BOOK)) if os.path.exists(BOOK) else {}
    files = sorted(f for d in ('props', 'nations', 'village', 'village/light', 'shrubs', 'trades', 'fieldworks', 'fortress', 'ships', 'wild', 'field') for f in glob.glob(os.path.join(ROOT, d, '*.webp')))
    sha = lambda f: hashlib.sha1(open(f, 'rb').read()).hexdigest()[:12]
    todo = [f for f in files if book.get(os.path.relpath(f, ROOT)) != sha(f)]
    if check:
        print('\n'.join(os.path.relpath(f, ROOT) for f in todo)); sys.exit(1 if todo else 0)
    for f in todo:
        was = os.path.getsize(f); im = relight(Image.open(f), lift_of(f))
        for q in (90, 86, 82, 78, 74):                      # no heavier to load than it was
            im.save(f, 'WEBP', quality=q, alpha_quality=90, method=6)
            if os.path.getsize(f) <= was * 1.05: break
        book[os.path.relpath(f, ROOT)] = sha(f); print(os.path.relpath(f, ROOT), was, '->', os.path.getsize(f), 'q', q)
    json.dump(dict(sorted(book.items())), open(BOOK, 'w'), indent=0)


main()
