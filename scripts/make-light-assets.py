#!/usr/bin/env python3
"""Village sheets for the light mode: every second heading of the full sheets
(8 instead of 16), packed into smaller pictures, with village-light.json.

  python3 scripts/make-light-assets.py
"""
import json, os
from PIL import Image

DIR = os.path.join(os.path.dirname(__file__), '..', 'graphics-lab', 'assets', 'iso', 'village')
OUT = os.path.join(DIR, 'light')
os.makedirs(OUT, exist_ok=True)
meta = json.load(open(os.path.join(DIR, 'village.json')))
light = {k: v for k, v in meta.items() if k != 'kinds'}
light['headings'] = meta['headings'] // 2
light['source'] = meta['source'] + '; every second heading (scripts/make-light-village.py)'
light['kinds'] = {}
for kind, m in meta['kinds'].items():
    src = Image.open(os.path.join(DIR, m['image'])).convert('RGBA')
    frames = m['frames'][::2]
    # Shelf packing, rows no wider than the widest pair of frames.
    width = max(sum(f['w'] for f in frames[i:i + 2]) for i in range(0, len(frames), 2)) + 2
    x = y = row = 0
    placed = []
    for f in frames:
        if x + f['w'] > width:
            x, y, row = 0, y + row + 1, 0
        placed.append((f, x, y))
        x += f['w'] + 1
        row = max(row, f['h'])
    sheet = Image.new('RGBA', (width, y + row), (0, 0, 0, 0))
    out_frames = []
    for f, px, py in placed:
        sheet.paste(src.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])), (px, py))
        out_frames.append({**f, 'x': px, 'y': py})
    name = os.path.splitext(m['image'])[0] + '.webp'
    sheet.save(os.path.join(OUT, name), 'WEBP', quality=86, method=6)
    light['kinds'][kind] = {**m, 'image': 'light/' + name, 'frames': out_frames}
    print(kind, src.size, '->', sheet.size, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')
json.dump(light, open(os.path.join(DIR, 'village-light.json'), 'w'), indent=1, sort_keys=True)

GAME = os.path.join(os.path.dirname(__file__), '..', 'graphics-lab', 'assets', 'iso', 'game')
MAPS = os.path.join(GAME, '..', 'maps')
for dir_ in [GAME] + [os.path.join(MAPS, m) for m in sorted(os.listdir(MAPS))]:
    ground = json.load(open(os.path.join(dir_, 'ground.json')))
    Image.open(os.path.join(dir_, ground['image'])).convert('RGB').save(os.path.join(dir_, 'ground-light.webp'), 'WEBP', quality=62, method=6)
    print('ground', os.path.getsize(os.path.join(dir_, 'ground-light.webp')) // 1024, 'KB')
