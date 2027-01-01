#!/usr/bin/env python3
"""Snow for the buildings and field objects of the iso view.

The same models, the same frames as render-iso-props.py and
render-iso-village.py, but only the snow lying on them: white with a blue
shade, thick on what faces the sky, thin on steep roofs, none on walls. The
game lays such a picture over the building's own as winter comes
(src/systems/rendering/snow-cover-v1.js). Half the size of the art it covers.

  python scripts/render-iso-snow.py [--only cottage townhall_fr ...] [--part 0/3]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Euler, Vector
from math import radians
from PIL import Image, ImageChops

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


village = load("render_iso_village", "render-iso-village.py")
props = village.props
ART = HERE.parent / "graphics-lab/assets/iso"
PLANTS = {"oak", "beech", "birch", "poplar", "pine", "spruce", "willow", "hazel", "bush", "hawthorn", "fern",
          "field_bare", "field_young", "field_ripe", "fascine_wall"}
SUN = Euler([radians(a) for a in (26, 0, -135)]).to_matrix() @ Vector((0, 0, 1))


def snow_material() -> bpy.types.Material:
    """Red: how much snow lies here. Green: how light it is."""
    mat = bpy.data.materials.new("snow_cover")
    mat.use_nodes = True
    t = mat.node_tree
    t.nodes.clear()

    def math(op, a, b, c=None):
        n = t.nodes.new("ShaderNodeMath")
        n.operation = op
        n.use_clamp = op in ("MULTIPLY_ADD", "MULTIPLY")
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                t.links.new(v, n.inputs[i])
        return n.outputs[0]
    geo = t.nodes.new("ShaderNodeNewGeometry")
    sep = t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(geo.outputs["Normal"], sep.inputs[0])
    noise = t.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.7
    noise.inputs["Detail"].default_value = 5
    t.links.new(geo.outputs["Position"], noise.inputs["Vector"])
    up = math("ADD", sep.outputs[2], math("MULTIPLY", math("SUBTRACT", noise.outputs["Factor"], 0.5), 0.7))
    lies = math("MULTIPLY_ADD", up, 4.2, -1.55)                     # from .37 to .61
    # A yard keeps some of its earth, as the snowy ground around it does.
    place = t.nodes.new("ShaderNodeSeparateXYZ")
    t.links.new(geo.outputs["Position"], place.inputs[0])
    low = math("LESS_THAN", place.outputs[2], 0.12)
    lies = math("MULTIPLY", lies, math("SUBTRACT", 1.0, math("MULTIPLY", low, 0.2)))
    # And towards its rim it runs out, or the square of the yard would show in the snow.
    own = t.nodes.new("ShaderNodeTexCoord")
    off = t.nodes.new("ShaderNodeVectorMath")
    off.operation = "SUBTRACT"
    off.inputs[1].default_value = (0.5, 0.5, 0.0)
    t.links.new(own.outputs["Generated"], off.inputs[0])
    flat = t.nodes.new("ShaderNodeVectorMath")
    flat.operation = "MULTIPLY"
    flat.inputs[1].default_value = (1, 1, 0)
    t.links.new(off.outputs[0], flat.inputs[0])
    r = t.nodes.new("ShaderNodeVectorMath")
    r.operation = "LENGTH"
    t.links.new(flat.outputs[0], r.inputs[0])
    ragged = math("ADD", r.outputs["Value"], math("MULTIPLY", math("SUBTRACT", noise.outputs["Factor"], 0.5), 0.25))
    rim = math("MULTIPLY_ADD", ragged, -6.0, 2.75)
    lies = math("MULTIPLY", lies, math("SUBTRACT", 1.0, math("MULTIPLY", low, math("SUBTRACT", 1.0, rim))))
    dot = t.nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = SUN
    t.links.new(geo.outputs["Normal"], dot.inputs[0])
    ao = t.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 12
    ao.inputs["Distance"].default_value = 1.2
    light = math("MULTIPLY", math("MULTIPLY_ADD", dot.outputs["Value"], 0.75, 0.25), ao.outputs["AO"])
    comb = t.nodes.new("ShaderNodeCombineColor")
    t.links.new(lies, comb.inputs[0])
    t.links.new(light, comb.inputs[1])
    emit = t.nodes.new("ShaderNodeEmission")
    out = t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(comb.outputs[0], emit.inputs["Color"])
    t.links.new(emit.outputs[0], out.inputs["Surface"])
    return mat


props.normal_override = snow_material


def to_linear(v):
    v /= 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


COVER = [round(255 * to_linear(v)) for v in range(256)]


def snow(kind: str, tmp: Path) -> Image.Image:
    props.render_prop(kind, tmp, 4, normals=True)
    r, g, _, a = Image.open(tmp / f"{kind}_n.png").convert("RGBA").split()
    alpha = Image.composite(r.point(COVER), Image.new("L", r.size, 0), a)
    shade = [Image.new("L", r.size)] * 3
    shade = [g.point([round(lo + (hi - lo) * to_linear(v) ** 0.8) for v in range(256)]) for lo, hi in ((150, 250), (170, 252), (200, 255))]
    return Image.merge("RGBA", (*shade, alpha))


# No snow where the art shows nothing: the yard of some buildings is a square of ground that the art leaves out
# (but for the see-through shadow of the building, which is no place for it either).
SHOWN = [max(0, min(255, (v - 150) * 4)) for v in range(256)]


def within(im: Image.Image, m: dict) -> Image.Image:
    folder = next(d for d in ("props", "trades", "nations") if (ART / d / m["image"]).exists())
    art = Image.open(ART / folder / m["image"]).convert("RGBA").split()[3].resize(im.size, Image.LANCZOS).point(SHOWN)
    im.putalpha(ImageChops.multiply(im.split()[3], art))
    return im


def trim() -> None:
    """The same for the snow pictures that are there already."""
    P = {k: m for d in ("props", "trades", "nations") for k, m in json.loads((ART / d / "props.json").read_text())["props"].items()}
    for path in sorted((ART / "snow").glob("*.webp")):
        if path.stem not in P or path.stem.startswith("deposit"):
            continue
        old = Image.open(path).convert("RGBA")
        new = within(old.copy(), P[path.stem])
        gone = ImageChops.subtract(old.split()[3], new.split()[3]).point([255 if v > 40 else 0 for v in range(256)]).histogram()[255]
        if gone > .02 * old.width * old.height:
            save(new, path)
            print("trimmed", path.stem, f"{gone / old.width / old.height:.1%}")


def half(im: Image.Image, w: int, h: int) -> Image.Image:
    return im.convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")


def save(im: Image.Image, path: Path) -> None:
    im.save(path, "WEBP", quality=70, alpha_quality=70, method=6)
    print(path.name, im.size, path.stat().st_size, flush=True)


def light(kind: str, sheet: Image.Image) -> None:
    """The same snow, laid out as the light mode's village sheets (every second heading)."""
    m = json.loads((ART / "village/village-light.json").read_text())["kinds"][kind]
    full = json.loads((ART / "village/village.json").read_text())["kinds"][kind]["frames"][::2]
    w, h = Image.open(ART / "village" / m["image"]).size
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    for f, q in zip(full, m["frames"]):
        out.paste(sheet.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"])), (q["x"], q["y"]))
    save(half(out, (w + 1) // 2, (h + 1) // 2), ART / "snow" / f"light-{kind}.webp")


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--part", default="0/1")
    ap.add_argument("--out", default=str(ART / "snow"))
    ap.add_argument("--light", action="store_true", help="only the light mode's sheets, out of the full ones")
    ap.add_argument("--trim", action="store_true", help="only take the snow beside the art out of the pictures that are there")
    args = ap.parse_args(argv)
    if args.trim:
        trim()
        return 0
    if args.light:
        for kind, m in json.loads((ART / "village/village.json").read_text())["kinds"].items():
            full = Image.open(ART / "snow" / f"village-{kind}.webp").convert("RGBA")
            light(kind, full.convert("RGBa").resize((full.width * 2, full.height * 2), Image.BICUBIC).convert("RGBA"))
        return 0
    P = {k: m for d in ("props", "trades", "nations") for k, m in json.loads((ART / d / "props.json").read_text())["props"].items()}
    V = json.loads((ART / "village/village.json").read_text())
    jobs = [("prop", k) for k in P if k not in PLANTS] + [("house", k) for k in V["kinds"]]
    part, of = map(int, args.part.split("/"))
    jobs = [j for i, j in enumerate(jobs) if i % of == part and (not args.only or j[1] in args.only or j[0] + ":" + j[1] in args.only)]
    out = Path(args.out)
    out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        for sort, kind in jobs:
            if sort == "prop":
                im, m = snow(kind, tmp), P[kind]
                if kind.startswith("deposit"):   # bare ground round the rocks: snow on the rocks alone
                    art = Image.open(ART / "props" / f"{kind}.webp").convert("RGBA").split()[3].point([max(0, min(255, round((v - 150) * 3.2))) for v in range(256)])
                    im.putalpha(ImageChops.multiply(im.split()[3], art.resize(im.size)))
                else:
                    im = within(im, m)
                if im.size != (m["w"], m["h"]):
                    raise SystemExit(f"{kind}: model {im.size} is not the art {m['w']}x{m['h']}")
                save(half(im, (im.width + 1) // 2, (im.height + 1) // 2), out / f"{kind}.webp")
                continue
            build, frames = village.KINDS[kind][0], V["kinds"][kind]["frames"]
            W, H = max(f["x"] + f["w"] for f in frames), max(f["y"] + f["h"] for f in frames)
            sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            for i, f in enumerate(frames):
                key = f"{kind}_{i}"
                props.BUILDERS[key], props.YAW[key] = build, i * 360 / len(frames)
                im = snow(key, tmp)
                want = (max(1, round(im.width * village.SCALE)), max(1, round(im.height * village.SCALE)))
                if want != (f["w"], f["h"]):
                    raise SystemExit(f"{key}: model {want} is not the art {f['w']}x{f['h']}")
                sheet.paste(half(im, *want), (f["x"], f["y"]))
            save(half(sheet, (W + 1) // 2, (H + 1) // 2), out / f"village-{kind}.webp")
            light(kind, sheet)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
