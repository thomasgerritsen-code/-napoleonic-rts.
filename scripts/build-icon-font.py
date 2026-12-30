"""Period pictures for the symbols in the game's texts, as a colour font.

The texts use ordinary symbols (bread, wood, flags, weather). This font gives
exactly those a drawing in the hand of the command bar (action-icons-v1.js), so
they look the same on every phone, in the page and on the canvas alike.

    pip install fonttools brotli skia-python
    python scripts/build-icon-font.py   ->  graphics-lab/assets/ui/period-icons.woff2

Each symbol is drawn on 32 x 32 as (path, fill) layers; strokes become outlines.
"""
from pathlib import Path

import skia
from fontTools.colorLib.builder import buildCOLR, buildCPAL
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.basePen import BasePen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path

OUT = Path(__file__).resolve().parent.parent / "graphics-lab/assets/ui/period-icons.woff2"
EM, K, BASE = 1024, 1024 / 32 * 1.06, 840
INK, GILT, SKIN, BLUE, RED, STEEL = "#1a120a", "#e2bd6a", "#e6b98f", "#3f61b5", "#b03a2e", "#b9c3cd"
WOOD, EARTH, GRASS, WHITE, BLACK, CLOUD = "#9c6b3b", "#8d6a42", "#7d9a4c", "#f4ecd9", "#2b2320", "#c9ced4"


def shape(d, fill, edge=1.3):
    """A filled form with an ink edge."""
    return ([(d, INK, edge)] if edge else []) + [(d, fill, 0)]


def line(d, colour, w=1.8):
    return [(d, INK, w + 1.8), (d, colour, w)]


def circle(x, y, r):
    return f"M{x - r} {y}a{r} {r} 0 1 0 {2 * r} 0a{r} {r} 0 1 0 {-2 * r} 0z"


def rays(x, y, r0, r1, n=8, half=False):
    import math
    return "".join(f"M{x + math.cos(a) * r0:.2f} {y + math.sin(a) * r0:.2f}L{x + math.cos(a) * r1:.2f} {y + math.sin(a) * r1:.2f}"
                   for a in (math.tau * i / n for i in range(n)) if not half or math.sin(a) < .1)


def grain(x, y, s=1.0):
    return "".join(f"M{x} {y + dy * s}c{-4 * s * m} 0 {-6 * s * m} {-2.5 * s} {-6 * s * m} {-6 * s}c{4 * s * m} 0 {6 * s * m} {2.5 * s} {6 * s * m} {6 * s}z" for dy in (0, -6, -12) for m in (1, -1))


def flag(bands):
    pole = line("M4.500 30V4", WOOD, 1.8)
    return pole + bands


CLOTH = "M5.500 5.500c7-3.500 13 3.500 23 0v16c-10 3.500-16-3.500-23 0z"
CLOUDS = "M7 21c-6 0-6-8 0-8 0-7 10-8 12-3 5-2.500 9 1 8 5 4 .5 4 6-.5 6z"
SHIELD = "M16 3c4 3 8 3.500 11.500 3.500C28 17 24 25 16 29.500 8 25 4 17 4.500 6.500 8 6.500 12 6 16 3z"
MAN = shape("M5 30c0-6.500 4-10 11-10s11 3.500 11 10z", BLUE) + line("M10 22.500L20 30M22 22.500L12 30", WHITE, 1.4) + shape(circle(16, 15.5, 5), SKIN) + shape("M10.500 12.500L9 3.500h14l-1.500 9z", BLACK) + shape(circle(16, 3.4, 1.7), RED) + [("M10 6.200h12", GILT, 1.1)]
SPEAKER = shape("M3 12h5.500l8-7.500v23l-8-7.500H3z", GILT)
SUN = line(rays(16, 16, 10.5, 14), GILT, 2) + shape(circle(16, 16, 7.5), "#ecc04e")

GLYPHS = {
    "🧱": shape("M2 17h13v11H2z", "#b9af98") + shape("M16 17h14v11H16z", "#a79d86") + shape("M8 5h15v11H8z", "#d0c6ad"),
    "🥖": shape("M3 22C1 13 17 3 26 6c6 3 4 12-4 17-7 4-17 4-19-1z", "#d18f3f") + line("M9 12l4 7M15 8.500l4 7.500M21 6.500l3.500 7", "#f6d694", 1.6),
    "🪚": shape("M2 25l21-6 7 3-21 6z", "#c08a50") + shape("M2 19l21-6 7 3-21 6z", "#d6a469") + shape("M2 13l21-6 7 3-21 6z", "#ebc88f"),
    "🗡": shape("M8 21L24 4l5-2-2 5L11 24z", STEEL) + line("M5 17l10 10", GILT, 2.4) + line("M3 29l5-5", WOOD, 3),
    "👞": shape("M8 3h11v14l9 5v6H8z", "#8a5530") + shape("M7 25h21.500v4H7z", "#4a2d18") + line("M9.500 7.500h8", GILT, 1.4),
    "🪙": shape(circle(12, 20, 9), "#d9a83a") + shape(circle(20, 12, 9), "#f1cb62") + [("M20 7l1.500 3.500 3.500.2-2.700 2.300.9 3.500-3.200-1.900-3.200 1.900.9-3.500-2.700-2.300 3.500-.2z", "#a9772e", 0)],
    "🍞": line("M16 31V9", GILT, 1.4) + shape(grain(16, 25), "#e9c15c", 1.1) + shape("M16 11c-3-3-3-7 0-10 3 3 3 7 0 10z", "#e9c15c", 1.1),
    "🌾": line("M16 31V9", GILT, 1.4) + shape(grain(16, 25), "#e9c15c", 1.1) + shape("M16 11c-3-3-3-7 0-10 3 3 3 7 0 10z", "#e9c15c", 1.1),
    "🪵": shape("M5 20l18-8 5 8-18 9z", WOOD) + shape("M7 11l16-6.500 3.500 7L9 19z", "#b27d48") + shape(circle(7, 24, 4.4), "#e3bd84") + shape(circle(7.5, 14.5, 3.9), "#e3bd84") + [(circle(7, 24, 1.8), INK, .8), (circle(7.5, 14.5, 1.5), INK, .8)],
    "⛏": shape("M2.500 27l4-9h10l4 9z", "#8f9aa8") + shape("M6.500 18l2-3h10l-2 3z", "#c5ced8") + shape("M16.500 18l2-3 4.500 9-2.500 3z", "#69737f") + shape("M12 14l3.500-7.500h9.500L29.500 14z", "#a3adba") + shape("M15.500 6.500l1.700-2.700h9.400L25 6.500z", "#d6dde4"),
    "👥": MAN, "🎖": shape("M9 2h14l-3 12h-8z", BLUE) + [("M14.500 2h3v12h-3z", WHITE, 0)] + shape("M16 12l3 5.500 6-.5-3 5 3 5-6-.3L16 31l-3-4.300-6 .3 3-5-3-5 6 .5z", GILT) + shape(circle(16, 21.7, 3), RED),
    "🔊": SPEAKER + line("M20.500 11.500c3 2.500 3 6.500 0 9M24 8c5.500 4.500 5.500 11.500 0 16", GILT, 1.8), "🔇": SPEAKER + line("M20.500 12l8 8M28.500 12l-8 8", "#d5604f", 2),
    "🛡": shape(SHIELD, BLUE) + [("M16 5.500c3 2 6 2.800 9 3C25 17 22 23 16 27z", RED, 0)] + line("M16 9l1.800 4 4.200.3-3.300 2.900 1 4.300L16 18.200l-3.700 2.300 1-4.300L10 13.300l4.200-.3z", GILT, .8),
    "⚔": line("M6 27L26 4", STEEL, 2.2) + line("M26 27L6 4", STEEL, 2.2) + line("M4 21.500l7 6M28 21.500l-7 6", GILT, 2.2),
    "🔨": line("M7 28L19 13", WOOD, 3) + shape("M13.500 7l6-4 9.500 10-5 4.500z", STEEL), "🏭": shape("M3 14h26v15H3z", "#d8c39a") + shape("M2 14l3-7h22l3 7z", "#5c6a78") + shape("M13.500 20h5v9h-5zM6 18h4.500v5H6zM21.500 18H26v5h-4.500z", "#4b3524", 1),
    "🥁": shape("M5 12c0-6 22-6 22 0v12c0 6-22 6-22 0z", BLUE) + shape("M5 12c0 5.500 22 5.500 22 0S5 6.500 5 12z", WHITE) + line("M6 15l5 13 5-11 5 11 5-13", WHITE, 1) + line("M3 3l11 7M29 3l-11 7", WOOD, 2),
    "🏳": flag(shape(CLOTH, WHITE)), "🚩": flag(shape("M5.500 4l23 8-23 9z", RED)), "👁": shape("M2 16C8 6 24 6 30 16 24 26 8 26 2 16z", WHITE) + shape(circle(16, 16, 5.5), BLUE, 1) + [(circle(16, 16, 2.4), INK, 0), (circle(17.6, 14.2, 1), WHITE, 0)],
    "⚠": shape("M16 3l14 25H2z", "#e2a93a", 1.6) + [("M16 11v8.500", INK, 2.8), (circle(16, 23.8, 1.8), INK, 0)],
    "☀": SUN, "🌅": line(rays(16, 22, 10.5, 14.5, 8, True), GILT, 2) + shape("M8 22a8 8 0 0 1 16 0z", "#ecc04e") + line("M3 24h26M8 28.500h16", "#c98a5a", 1.8), "🌇": line(rays(16, 22, 10.5, 14.5, 8, True), "#d8783e", 2) + shape("M8 22a8 8 0 0 1 16 0z", "#d8783e") + line("M3 24h26M8 28.500h16", "#7a5a86", 1.8),
    "🌙": shape("M21 3C8 3 2 14 7.500 22.500 12 30 23 30 28 22 15 24 11 12 21 3z", "#efe3b4"), "☁": shape(CLOUDS, CLOUD), "🌧": shape(CLOUDS, "#9aa4b0") + line("M9 24l-2 5M16 24l-2 5M23 24l-2 5", "#7fa6d8", 1.6),
    "🌨": shape(CLOUDS, CLOUD) + shape(circle(8, 26.5, 1.7) + circle(16, 28, 1.7) + circle(24, 26.5, 1.7), WHITE, 1), "🌫": line("M4 9h20M8 14.500h21M3 20h22M8 25.500h18", CLOUD, 2.2),
    "🌱": line("M16 30V14", GRASS, 2) + shape("M16 17C5 18 3 10 3.500 6 12 6 16 10 16 17z", "#8fb558") + shape("M16 14c0-7 5-11 12.500-11 .5 6-3 12-12.500 11z", GRASS), "🍂": line("M6 29L25 7", "#6d4a28", 1.6) + shape("M8 25C3 13 13 5 28 3c0 14-6 24-20 22z", "#c9743a") + line("M8 26L24 7", "#6d4a28", 1),
    "❄": line("M16 3v26M4.700 9.500l22.600 13M27.300 9.500l-22.600 13M12.500 4.500L16 8l3.500-3.500M12.500 27.500L16 24l3.500 3.500", "#dceaf6", 1.7),
    "FR": flag(shape(CLOTH, WHITE) + [("M5.500 5.500c2.600-1.300 5-1.200 7.600-.6v16c-2.600-.6-5-.7-7.600.6z", BLUE, 0), ("M20.800 6.900c2.500.3 5 0 7.700-1.400v16c-2.700 1.400-5.200 1.700-7.700 1.400z", RED, 0)]),
    "GB": flag(shape(CLOTH, "#2f4a94") + [("M6 7l22 14M28 7.500L6 20", WHITE, 3), ("M6 7l22 14M28 7.500L6 20", RED, 1.1), ("M17 5.500v16.500M5.500 13.300c7-3.300 13 3.500 23 0", WHITE, 5), ("M17 5.500v16.500M5.500 13.300c7-3.300 13 3.500 23 0", RED, 2.6)]),
}


class SkiaPen(BasePen):
    def __init__(self, path):
        super().__init__(None)
        self.path = path

    def _moveTo(self, p):
        self.path.moveTo(*p)

    def _lineTo(self, p):
        self.path.lineTo(*p)

    def _curveToOne(self, a, b, c):
        self.path.cubicTo(*a, *b, *c)

    def _closePath(self):
        self.path.close()


def outline(d, width):
    path = skia.Path()
    parse_path(d, SkiaPen(path))
    if width:
        paint = skia.Paint(Style=skia.Paint.kStroke_Style, StrokeWidth=width, StrokeCap=skia.Paint.kRound_Cap, StrokeJoin=skia.Paint.kRound_Join)
        out = skia.Path()
        paint.getFillPath(path, out)
        path = out
    return skia.Simplify(path) or path


def glyph(d, width):
    pen = TTGlyphPen(None)
    q = Cu2QuPen(pen, 1.0, reverse_direction=False)
    at = lambda p: ((p.x() - 16) * K + EM * .55, BASE - p.y() * K + 24)
    open_ = False
    for verb, pts in outline(d, width):
        if verb == skia.Path.kMove_Verb:
            if open_:
                q.closePath()
            q.moveTo(at(pts[0]))
            open_ = True
        elif verb == skia.Path.kLine_Verb:
            q.lineTo(at(pts[1]))
        elif verb == skia.Path.kQuad_Verb:
            q.qCurveTo(at(pts[1]), at(pts[2]))
        elif verb == skia.Path.kConic_Verb:
            q.qCurveTo(at(pts[1]), at(pts[2]))
        elif verb == skia.Path.kCubic_Verb:
            q.curveTo(at(pts[1]), at(pts[2]), at(pts[3]))
        elif verb == skia.Path.kClose_Verb and open_:
            q.closePath()
            open_ = False
    if open_:
        q.closePath()
    return pen.glyph()


def main():
    palette, glyphs, colour, cmap, order = [], {}, {}, {}, [".notdef"]
    empty = TTGlyphPen(None).glyph()
    glyphs[".notdef"] = empty
    for i, c in enumerate("FRGB"):
        name = f"ri{c}"
        order.append(name)
        glyphs[name] = empty
        cmap[0x1F1E6 + ord(c) - 65] = name
    order.append("vs16")
    glyphs["vs16"] = empty
    cmap[0xFE0F] = "vs16"
    for symbol, layers in GLYPHS.items():
        base = f"flag{symbol}" if symbol in ("FR", "GB") else f"u{ord(symbol):X}"
        order.append(base)
        if symbol not in ("FR", "GB"):
            cmap[ord(symbol)] = base
        # Where colour fonts are not known the plain silhouette stands in.
        glyphs[base] = glyph(layers[0][0], layers[0][2])
        parts = []
        for n, (d, fill, width) in enumerate(layers):
            if fill not in palette:
                palette.append(fill)
            part = f"{base}.{n}"
            order.append(part)
            glyphs[part] = glyph(d, width)
            parts.append((part, palette.index(fill)))
        colour[base] = parts
    fb = FontBuilder(EM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    wide = int(EM * 1.1)
    fb.setupHorizontalMetrics({n: (0 if n in ("vs16", "riF", "riR", "riG", "riB") else wide, getattr(glyphs[n], "xMin", 0) or 0) for n in order})
    fb.setupHorizontalHeader(ascent=900, descent=-200)
    fb.setupNameTable({"familyName": "NRTS Icons", "styleName": "Regular"})
    fb.setupOS2(sTypoAscender=900, sTypoDescender=-200, usWinAscent=900, usWinDescent=200)
    fb.setupPost()
    font = fb.font
    font["COLR"] = buildCOLR(colour, version=0)
    font["CPAL"] = buildCPAL([[tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)) + (1.0,) for h in palette]])
    addOpenTypeFeaturesFromString(font, """
        feature ccmp {
            sub riF riR by flagFR;
            sub riG riB by flagGB;
        } ccmp;
    """)
    font.flavor = "woff2"
    OUT.parent.mkdir(parents=True, exist_ok=True)
    font.save(OUT)
    ranges = ", ".join(f"U+{c:X}" for c in sorted(cmap))
    print(len(GLYPHS), "symbols", OUT.stat().st_size, "bytes\nunicode-range:", ranges)


if __name__ == "__main__":
    main()
