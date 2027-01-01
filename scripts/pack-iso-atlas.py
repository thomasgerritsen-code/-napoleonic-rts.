#!/usr/bin/env python3
"""Pack the isometric Blender infantry frames into atlases per soldier look.

Each atlas has 8 rows (directions e, se, s, sw, w, nw, n, ne) of 176x128 px
cells plus a Pixi-compatible JSON:
- infantry: idle 2, march 6, aim 2, fire 3, reload 4 -> 2992x1024
- fallen:   three ways to fall (die, diefwd, dieside), 4 frames each -> 2112x1024
- combat:   kneeling aim 2 / fire 3, misfire 3, charge 6, bayonet thrust 3 -> 2992x1024
- morale:   rout 6, wounded crawl 4, cheer 2 -> 2112x1024
- idlex:    look around 4, set shako 4, lean on musket 2 -> 1760x1024
- dig:      spade work in a trench 6 (set, push, lever, lift, throw, back), leaning on
            the parapet 2 and firing over it 3 -> 1936x1024
- hurt:     wounded men making for the rear: limping 6, hopping on one leg 6, on hands
            and knees 6, hauling themselves along by the arms 6 -> 4224x1024
Frames rendered N x larger (--supersample) are averaged back down first. The
renderer's muzzle.json (screen pixel of the muzzle on the shot frame, per
direction) goes into the infantry (standing fire) and combat (kneeling fire)
JSON so the lab spawns smoke at the barrel. --webp writes lossy WebP with
alpha (needs Pillow) instead of PNG. Officer, drummer and ensign (render-iso-roles.py) get one atlas
each per nation: idle 2, march 6, command 2 in taller 176x160 cells (feet at
88,140) -> 1760x1280. Artillery (render-iso-artillery.py): the gun (idle 1, fire 2
with muzzle point, roll 4) in 256x176 cells with the axle at 128,112 -> 1792x1408,
and the gunners in two 176x128 sheets: gunner (idle, ram, load, aim, ready,
touch, haul) and gunner2 (march and the three falls) -> 3168x1024 each.
Cavalry (render-iso-cavalry.py, horse and rider, two coat colours per nation)
in 224x192 cells with the hooves' centre at 112,152: cavalry (idle, walk,
trot) -> 3136x1536 and cavfight (gallop, slash, rear, die) -> 3360x1536; also
for the squadron officer (o) and trumpeter (t).
Optional --preview writes review sheets on a grass tone.

  python3 scripts/pack-iso-atlas.py --frames art/frames/iso-proof \
    --out graphics-lab/assets/sprites/iso
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infantry_atlas_png import PngError, read_rgba, write_rgba  # noqa: E402

CELL_W, CELL_H = 176, 128
PIVOT = {"x": 88, "y": 108}
TIP = 12  # so many pixels on a frame's edge are a tip that may run out there
ALPHA_FLOOR = 16  # render/denoise speckle below ~6% opacity is cleared
DIRECTIONS = ["e", "se", "s", "sw", "w", "nw", "n", "ne"]
SHEETS = {
    "infantry": [("idle", 2), ("march", 6), ("aim", 2), ("fire", 3), ("reload", 4)],
    "fallen": [("die", 4), ("diefwd", 4), ("dieside", 4)],
    "combat": [("kaim", 2), ("kfire", 3), ("misfire", 3), ("charge", 6), ("thrust", 3)],
    "morale": [("rout", 6), ("crawl", 4), ("cheer", 2)],
    "idlex": [("look", 4), ("adjust", 4), ("lean", 2)],
    "dig": [("dig", 6), ("rest", 2), ("rfire", 3)],
    "hurt": [("limp", 6), ("hop", 6), ("knees", 6), ("drag", 6)],
}
MUZZLE_STATE = {"infantry": "fire", "combat": "kfire"}
# Folder -> sprite prefix; folders 2 and 3 hold the alternative soldier looks.
SIDES = {side + v: prefix + v for side, prefix in (("france", "fr"), ("britain", "br")) for v in ("", "2", "3", "4", "5")}
# Nation-specific looks: Old Guard (france6), sappers (france7), 95th Rifles (britain6).
SIDES.update({"france6": "fr6", "france7": "fr7", "britain6": "br6"})


# The other nations (iso_nations.py): the line, its grenadiers (4), light troops (5), guard (6) and pioneers (7).
NATIONS = {"prussia": "pr", "austria": "at", "russia": "ru", "ottoman": "ot"}
SIDES.update({side + v: prefix + v for side, prefix in NATIONS.items() for v in ("", "4", "5", "6", "7")})


def frame_names(prefix: str, states) -> list[tuple[str, str, int, int]]:
    out = []
    for row, d in enumerate(DIRECTIONS):
        col = 0
        for state, n in states:
            for i in range(1, n + 1):
                out.append((f"{prefix}_iso_{state}_{d}_{i:02d}", state, row, col))
                col += 1
    return out


ROLES = {"officer": "o", "drummer": "d", "ensign": "e", "worker": "w", "shepherd": "s", "woman": "f",
         "smith": "vs", "baker": "vb", "innkeeper": "vi", "priest": "vp", "townswoman": "vt", "craftsman": "vw"}
COUNTRY = ("shepherd", "woman", "smith", "baker", "innkeeper", "priest", "townswoman", "craftsman")      # country folk: one sheet, no side
ROLE_STATES = [("idle", 2), ("march", 6), ("command", 2)]
# The peasant (iso view of the game) walks and works instead of giving commands.
ROLE_STATES_BY = {"worker": [("idle", 2), ("march", 6), ("work", 4), ("farm", 4), ("mine", 4), ("build", 4)],
                  "shepherd": [("idle", 2), ("march", 6)], "woman": [("idle", 2), ("march", 6), ("farm", 4)],
                  "smith": [("idle", 2), ("march", 6), ("build", 4)], "craftsman": [("idle", 2), ("march", 6), ("work", 4), ("farm", 4)],
                  **{role: [("idle", 2), ("march", 6)] for role in ("baker", "innkeeper", "priest", "townswoman")}}
ROLE_CELL = (176, 160)
ROLE_PIVOT = {"x": 88, "y": 140}
CAV_CELL, CAV_PIVOT = (224, 192), {"x": 112, "y": 152}
CAVALRY = {"cavalry": [("idle", 2), ("walk", 6), ("trot", 6)],
           "cavfight": [("gallop", 6), ("slash", 3), ("rear", 2), ("die", 4)],
           # Poses of a horse that stands long; its own sheet, so that it can come later.
           "cavrest": [("rest", 5)],
           # The horse alone (--loose), its own folder franceh / britainh.
           "loose": [("idle", 2), ("graze", 2), ("walk", 6), ("gallop", 6)],
           # The rider alone (--thrown).
           "thrown": [("thrown", 4)]}
# Troopers in two coat colours, plus the squadron's officer (o) and trumpeter (t).
CAV_SIDES = {side + v: prefix + "c" + v for side, prefix in (("france", "fr"), ("britain", "br"))
             for v in ("", "2", "o", "t")}
# Period regiments: cuirassiers (k) and Polish lancers (l) for France, Scots Greys (g).
CAV_SIDES.update({"francek": "frck", "francel": "frcl", "britaing": "brcg"})
LOOSE_SIDES = {"franceh": "frch", "britainh": "brch", "franceh2": "frch2", "britainh2": "brch2"}
THROWN_SIDES = {"francef": "frcf", "britainf": "brcf", "francekf": "frckf", "francelf": "frclf", "britaingf": "brcgf"}
CAV_SIDES.update({side: prefix + "c" for side, prefix in (("prussia", "pr"), ("austria", "at"), ("russia", "ru"), ("ottoman", "ot"))})
THROWN_SIDES.update({side + "f": prefix + "cf" for side, prefix in (("prussia", "pr"), ("austria", "at"), ("russia", "ru"), ("ottoman", "ot"))})
for side, prefix in (("prussia", "pr"), ("austria", "at"), ("russia", "ru"), ("ottoman", "ot")):
    for kind in "kl":   # their cuirassiers and lancers
        CAV_SIDES[side + kind] = prefix + "c" + kind
        THROWN_SIDES[side + kind + "f"] = prefix + "c" + kind + "f"
CAV_SIDES.update({**LOOSE_SIDES, **THROWN_SIDES})
# Artillery: kind -> (folder piece, sprite letter, states, cell, pivot)
ARTILLERY = {
    "gun": ("gun", "g", [("idle", 1), ("fire", 2), ("roll", 4)], (256, 176), {"x": 128, "y": 112}),
    # Gun models (render-iso-artillery.py --model): 12-pounder, howitzer, horse artillery.
    "gun12": ("gun12", "g12", [("idle", 1), ("fire", 2), ("roll", 4)], (256, 176), {"x": 128, "y": 112}),
    "gunh": ("gunh", "gh", [("idle", 1), ("fire", 2), ("roll", 4)], (256, 176), {"x": 128, "y": 112}),
    "gunl": ("gunl", "gl", [("idle", 1), ("fire", 2), ("roll", 4)], (256, 176), {"x": 128, "y": 112}),
    "gunner": ("gunner", "a", [("idle", 2), ("ram", 4), ("load", 2), ("aim", 2), ("ready", 2), ("touch", 2),
                               ("haul", 4)], (CELL_W, CELL_H), PIVOT),
    "gunner2": ("gunner", "a", [("march", 6), ("die", 4), ("diefwd", 4), ("dieside", 4)], (CELL_W, CELL_H), PIVOT),
}
# Wildlife (render-iso-wildlife.py): kind -> (folder, sprite prefix, states, cell, pivot).
DEER_STATES = [("idle", 2), ("graze", 2), ("walk", 6), ("run", 6)]
WILDLIFE = {"stag": ("stag", "wds", DEER_STATES, (176, 176), ROLE_PIVOT),
            "hind": ("hind", "wdh", DEER_STATES, (176, 176), ROLE_PIVOT),
            **{kind: (kind, prefix, [("idle", 2), ("graze", 2), ("walk", 6)], cell, pivot) for kind, prefix, cell, pivot in (
                ("cow", "wcw", (176, 144), {"x": 88, "y": 92}), ("cow2", "wcd", (176, 144), {"x": 88, "y": 92}),
                ("sheep", "wsh", (112, 88), {"x": 56, "y": 56}), ("sheep2", "wsd", (112, 88), {"x": 56, "y": 56}))},
            "rabbit": ("rabbit", "wrb", [("idle", 2), ("graze", 2), ("hop", 4)], (64, 48), {"x": 32, "y": 40})}


def downsample(rgba: bytes, w: int, h: int, n: int) -> bytes:
    """Average n x n blocks with premultiplied alpha (supersampled renders)."""
    ow, oh = w // n, h // n
    try:
        import numpy as np
        px = np.frombuffer(rgba, np.uint8).reshape(oh, n, ow, n, 4).astype(np.float64)
        al = px[..., 3:4]
        a, c = al.sum(axis=(1, 3)), (px[..., :3] * al).sum(axis=(1, 3))
        mean = np.concatenate([np.divide(c, a, out=np.zeros_like(c), where=a > 0), a / (n * n)], axis=2)
        return np.rint(mean).astype(np.uint8).tobytes()
    except ImportError:
        pass
    out = bytearray(ow * oh * 4)
    area = n * n
    for oy in range(oh):
        for ox in range(ow):
            r = g = b = a = 0
            for y in range(oy * n, oy * n + n):
                i = (y * w + ox * n) * 4
                for _ in range(n):
                    al = rgba[i + 3]
                    r += rgba[i] * al
                    g += rgba[i + 1] * al
                    b += rgba[i + 2] * al
                    a += al
                    i += 4
            o = (oy * ow + ox) * 4
            if a:
                out[o:o + 4] = bytes((round(r / a), round(g / a), round(b / a), round(a / area)))
    return bytes(out)


def clean(rgba: bytes, name: str, cell=(CELL_W, CELL_H)) -> bytes:
    cw, ch = cell
    try:
        import numpy as np
        px = np.frombuffer(rgba, np.uint8).reshape(ch, cw, 4).copy()
        px[px[..., 3] < ALPHA_FLOOR] = 0
        if not px[..., 3].any():
            raise PngError(f"{name}: empty frame")
        edges = [int((e > 0).sum()) for e in (px[0, :, 3], px[-1, :, 3], px[:, 0, 3], px[:, -1, 3])]
        if 0 < max(edges) <= TIP:
            # The tip of a plume or of a spade: it runs out softly over the last pixels.
            for k, part in ((0, 0.0), (1, 0.4), (2, 0.75)):
                for e in (px[k], px[-1 - k], px[:, k], px[:, -1 - k]):
                    e[:, 3] = (e[:, 3] * part).astype(np.uint8)
            px[px[..., 3] < ALPHA_FLOOR] = 0
        elif max(edges):
            raise PngError(f"{name}: sprite touches the frame edge (clipped)")
        return px.tobytes()
    except ImportError:
        pass
    buf = bytearray(rgba)
    for i in range(3, len(buf), 4):
        if buf[i] < ALPHA_FLOOR:
            buf[i - 3:i + 1] = b"\0\0\0\0"
    if not any(buf[3::4]):
        raise PngError(f"{name}: empty frame")
    edge = [buf[(y * cw + x) * 4 + 3] for y in range(ch) for x in (0, cw - 1)]
    edge += [buf[(y * cw + x) * 4 + 3] for y in (0, ch - 1) for x in range(cw)]
    if max(edge):
        raise PngError(f"{name}: sprite touches the frame edge (clipped)")
    return bytes(buf)


def pack(frames_dir: Path, side: str, kind: str) -> tuple[bytes, dict, int]:
    if kind in WILDLIFE:
        piece, prefix, states, cell, pivot = WILDLIFE[kind]
        return pack_cells(frames_dir / "wildlife" / piece, prefix, kind, states, cell, pivot)
    if kind in ROLES:
        return pack_cells(frames_dir / "roles" / f"{side}_{kind}", SIDES[side] + ROLES[kind], kind,
                          ROLE_STATES_BY.get(kind, ROLE_STATES), ROLE_CELL, ROLE_PIVOT)
    if kind in CAVALRY:
        return pack_cells(frames_dir / "cavalry" / side, CAV_SIDES[side], kind, CAVALRY[kind], CAV_CELL, CAV_PIVOT)
    if kind in ARTILLERY:
        piece, letter, states, cell, pivot = ARTILLERY[kind]
        folder = frames_dir / "artillery" / f"{side}_{piece}"
        atlas, sheet, w = pack_cells(folder, SIDES[side] + letter, kind, states, cell, pivot)
        if kind.startswith("gun") and kind != "gunner" and kind != "gunner2":
            muzzle = json.loads((folder / "muzzle.json").read_text())["fire"]
            if sorted(muzzle) != sorted(DIRECTIONS):
                raise PngError(f"{side}: gun muzzle.json must list all 8 directions")
            sheet["meta"]["muzzle"] = {"state": "fire", "frame": 0, "px": muzzle}
        return atlas, sheet, w
    atlas, sheet, w = pack_cells(frames_dir / side, SIDES[side], kind, SHEETS[kind], (CELL_W, CELL_H), PIVOT)
    if kind in MUZZLE_STATE:
        state = MUZZLE_STATE[kind]
        muzzle = json.loads((frames_dir / side / "muzzle.json").read_text()).get(state, {})
        if sorted(muzzle) != sorted(DIRECTIONS):
            raise PngError(f"{side}: muzzle.json must list all 8 directions for {state}")
        sheet["meta"]["muzzle"] = {"state": state, "frame": 1, "px": muzzle}
    return atlas, sheet, w


def pack_cells(folder: Path, prefix: str, kind: str, states, cell, pivot) -> tuple[bytes, dict, int]:
    cw, ch = cell
    cols = sum(n for _, n in states)
    w, h = cols * cw, len(DIRECTIONS) * ch
    atlas = bytearray(w * h * 4)
    frames, animations, digests = {}, {}, set()
    for name, state, row, col in frame_names(prefix, states):
        fw, fh, rgba = read_rgba(folder / (name + ".png"))
        if fw != cw and fw % cw == 0 and fh == ch * (fw // cw):
            rgba = downsample(rgba, fw, fh, fw // cw)
            fw, fh = cw, ch
        if (fw, fh) != (cw, ch):
            raise PngError(f"{name}: {fw}x{fh}, expected {cw}x{ch}")
        rgba = clean(rgba, name, cell)
        digests.add(hashlib.sha256(rgba).hexdigest())
        for y in range(ch):
            dst = ((row * ch + y) * w + col * cw) * 4
            atlas[dst:dst + cw * 4] = rgba[y * cw * 4:(y + 1) * cw * 4]
        frames[name] = {"frame": {"x": col * cw, "y": row * ch, "w": cw, "h": ch},
                        "rotated": False, "trimmed": False,
                        "sourceSize": {"w": cw, "h": ch},
                        "spriteSourceSize": {"x": 0, "y": 0, "w": cw, "h": ch},
                        "anchor": {"x": pivot["x"] / cw, "y": pivot["y"] / ch}}
        d = name.split("_")[3]
        animations.setdefault(f"{state}_{d}", []).append(name)
    if len(digests) != len(frames):
        raise PngError(f"{prefix} {kind}: pixel-identical frames found")
    source = ("render-iso-wildlife.py" if kind in WILDLIFE else "render-iso-roles.py" if kind in ROLES else "render-iso-artillery.py" if kind in ARTILLERY
              else "render-iso-cavalry.py" if kind in CAVALRY else "render-iso-infantry.py")
    meta = {"image": f"{prefix}_iso_{kind}_atlas.png", "size": {"w": w, "h": h},
            "scale": "1", "cell": {"w": cw, "h": ch}, "directions": DIRECTIONS, "pivot": pivot,
            "source": f"scripts/{source} (Blender, original procedural model)"}
    return bytes(atlas), {"frames": frames, "animations": animations, "meta": meta}, w


def preview(atlas: bytes, w: int, folder: Path, prefix: str, kind: str) -> None:
    """One review sheet per direction (atlas row) on a grass tone."""
    bg = (118, 132, 86)
    ch = len(atlas) // 4 // w // len(DIRECTIONS)
    for row, d in enumerate(DIRECTIONS):
        out = bytearray()
        for y in range(ch):
            sy = row * ch + y
            for x in range(w):
                i = (sy * w + x) * 4
                a = atlas[i + 3] / 255
                out += bytes(round(atlas[i + k] * a + bg[k] * (1 - a)) for k in range(3)) + b"\xff"
        write_rgba(folder / f"{prefix}_iso_{kind}_review_{d}.png", w, ch, bytes(out))


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--frames", default="art/frames/iso-proof")
    ap.add_argument("--out", default="graphics-lab/assets/sprites/iso")
    ap.add_argument("--preview", help="directory for review sheets")
    ap.add_argument("--webp", action="store_true", help="write lossy WebP with alpha (Pillow)")
    ap.add_argument("--only", nargs="*", help="pack only these folders (e.g. france roles)")
    ap.add_argument("--side", nargs="*", help="pack only these sides (e.g. prussia), whatever the kind")
    ap.add_argument("--kinds", nargs="*", help="pack only these sheet kinds (e.g. dig)")
    args = ap.parse_args(argv)
    try:
        # Wounded men on their way to the rear wear the line's coat.
        jobs = [(side, kind) for side in SIDES for kind in SHEETS if kind != "hurt" or side[-1].isalpha()]
        jobs += [(side, role) for side in ("france", "britain") for role in ROLES if side == "france" or role not in COUNTRY]
        jobs += [(side, kind) for side in ("france", "britain") for kind in ARTILLERY]
        # The other nations: their own officer, drummer, gun and gunners; only the Ottomans their own peasants.
        jobs += [(side, kind) for side in NATIONS for kind in ("officer", "drummer", "gun", "gunner", "gunner2")] + [("ottoman", "worker")]
        jobs += [(side, kind) for side in CAV_SIDES for kind in CAVALRY 
                 if kind == ("loose" if side in LOOSE_SIDES else "thrown" if side in THROWN_SIDES else kind)
                 and (kind not in ("loose", "thrown") or side in LOOSE_SIDES or side in THROWN_SIDES)]
        jobs += [("wild", kind) for kind in WILDLIFE]
        if args.only:
            special = {**dict.fromkeys(ROLES, "roles"), **dict.fromkeys(ARTILLERY, "artillery"),
                       **dict.fromkeys(CAVALRY, "cavalry"), **dict.fromkeys(WILDLIFE, "wildlife"),
                       "worker": "workers"}
            jobs = [(s, k) for s, k in jobs if (k in special and special[k] in args.only)
                    or (k not in special and s in args.only) or (k in CAVALRY and s in args.only)]
        if args.side:
            jobs = [(s, k) for s, k in jobs if s in args.side]
        if args.kinds:
            jobs = [(s, k) for s, k in jobs if k in args.kinds]
        for side, kind in jobs:
            atlas, sheet, w = pack(Path(args.frames), side, kind)
            out = Path(args.out)
            out.mkdir(parents=True, exist_ok=True)
            h = len(atlas) // 4 // w
            if args.webp:
                from PIL import Image
                sheet["meta"]["image"] = sheet["meta"]["image"].replace(".png", ".webp")
                image = out / sheet["meta"]["image"]
                Image.frombytes("RGBA", (w, h), atlas).save(image, "WEBP", quality=90, alpha_quality=100, method=6)
            else:
                image = out / sheet["meta"]["image"]
                write_rgba(image, w, h, atlas)
            image.with_suffix(".json").write_text(json.dumps(sheet, indent=1) + "\n", encoding="utf8")
            if args.preview:
                Path(args.preview).mkdir(parents=True, exist_ok=True)
                preview(atlas, w, Path(args.preview), image.stem.split("_")[0], kind)
            print(f"{side} {kind}: {len(sheet['frames'])} frames -> {image}")
    except (OSError, PngError, ValueError) as error:
        print(f"pack-iso-atlas: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
