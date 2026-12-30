"""The shrubs of the countryside: gorse, bramble, dog rose, elder, blackthorn, juniper, heather,
sallow, dogwood, reed and a rounder common bush. Built like the other plants (iso_foliage.py) and
rendered by scripts/render-iso-shrubs.py into one small sheet. Deterministic."""
import math

import numpy as np

from iso_blender_common import material, part
from iso_foliage import bush, leaves, limb, stalks  # noqa: F401


def _m(color, pattern="plain", rough=.7):
    return material(color, rough, 0.0, pattern=pattern, scale=1.0, alt=None)


def _dots(root, seed, clumps, n, r, color, top=0.0, flat=False):
    """Flowers or berries on the outside of the leaf clumps, the sunny side first."""
    rng, mat = np.random.default_rng(seed), _m(color, rough=.6)
    for _ in range(n):
        c, s = clumps[rng.integers(len(clumps))]
        d = rng.normal(size=3) + (.2, -.5, top)
        d /= np.linalg.norm(d)
        d[2] = abs(d[2]) if top else d[2]
        p = np.array(c) + d * np.array(s) * rng.uniform(.95, 1.12)
        if p[2] < .08:
            continue
        q = r * rng.uniform(.7, 1.25)
        if flat:
            part("cyl", (q, q * .35), tuple(p), mat, root, name="umbel", segments=9, rot=(rng.uniform(-18, 18), rng.uniform(-18, 18), 0))
        else:
            part("ball", (q,), tuple(p), mat, root, name="dot")


def gorse(root):
    c = [((0, 0, .6), (.8, .75, .6)), ((.8, .2, .45), (.55, .5, .45)), ((-.75, -.15, .5), (.55, .5, .5)), ((.15, .5, .85), (.5, .45, .45))]
    bush(root, 51, c, ("#1c3118", "#3f5f2c", "#7d9540"), size=.12, narrow=.25)
    _dots(root, 52, c, 430, .028, "#e3b71e", top=.7)
    _dots(root, 53, c, 170, .026, "#f3d655", top=.9)


def bramble(root):
    c = [((0, 0, .38), (.9, .7, .38)), ((1.0, .25, .3), (.7, .55, .3)), ((-1.0, -.2, .32), (.7, .55, .32)), ((.3, -.55, .25), (.7, .4, .25))]
    bush(root, 61, c, ("#1d3018", "#46602f", "#8a9c52"), size=.2, narrow=.8)
    rng, cane = np.random.default_rng(62), _m("#6a3f38", "bark", .8)
    for k in range(13):       # arching canes that root where they touch the ground
        a, r = k * 2.4, rng.uniform(.9, 1.5)
        limb(root, [(0, 0, .2), (math.cos(a) * r * .5, math.sin(a) * r * .4, .78 + rng.uniform(0, .2)), (math.cos(a) * r, math.sin(a) * r * .8, .1)], .022, .012, cane, 5)
    _dots(root, 63, c, 40, .045, "#2a1526", top=.4)
    _dots(root, 64, c, 24, .042, "#a02a30", top=.4)


def dogrose(root, late=False):
    rng, clumps, cane = np.random.default_rng(71), [], _m("#5f5a36", "bark", .8)
    for k in range(15):
        a, r, h = k * 2.4, rng.uniform(.55, 1.15), rng.uniform(1.2, 1.75)
        tip = np.array([math.cos(a) * r, math.sin(a) * r * .9, h * .62])
        limb(root, [(math.cos(a) * .08, math.sin(a) * .08, 0), (math.cos(a) * r * .45, math.sin(a) * r * .4, h), tip], .028, .01, cane, 5)
        clumps += [((math.cos(a) * r * .5, math.sin(a) * r * .45, h * .92), (.3, .3, .26)), (tuple(tip), (.27, .27, .24))]
    leaves(root, rng, clumps, 85, .13, ("#2b4a22", "#5c8038", "#9db860"), droop=.8, core=False, spread=.9)
    _dots(root, 72, clumps, 95, .05, "#a5301f" if late else "#e39fb0", top=.5, flat=True)
    _dots(root, 73, clumps, 36, .046, "#c1502b" if late else "#f7e3e4", top=.6, flat=True)


def elder(root, late=False):
    c = [((0, 0, 1.7), (.95, .9, .75)), ((.85, .25, 1.35), (.65, .6, .55)), ((-.8, -.2, 1.45), (.7, .6, .6)), ((.1, .4, 2.35), (.65, .6, .5)), ((.3, -.6, 1.15), (.6, .45, .45))]
    bark = _m("#8b8069", "bark", .9)
    for k in range(5):
        a = k / 5 * math.tau
        limb(root, [(math.cos(a) * .12, math.sin(a) * .12, 0), (math.cos(a) * .3, math.sin(a) * .28, .9), (math.cos(a) * .7, math.sin(a) * .6, 1.7)], .065, .025, bark, 7)
    bush(root, 81, c, ("#22401c", "#527636", "#94ae58"), size=.24, narrow=.5)
    _dots(root, 82, c, 58, .11, "#241a2c" if late else "#ece5c8", top=1.1, flat=True)


def blackthorn(root):
    c = [((0, 0, .95), (.85, .8, .8)), ((.75, .3, .7), (.6, .55, .55)), ((-.75, -.2, .75), (.6, .55, .6)), ((-.1, .45, 1.45), (.5, .45, .45)), ((.1, -.2, .32), (.75, .65, .34))]
    rng, bark = np.random.default_rng(91), _m("#2f2824", "bark", .9)
    for k in range(26):       # black thorny twigs stick out all round
        a, e = k * 2.4, rng.uniform(.2, 1.3)
        d = np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)])
        limb(root, [tuple(np.array((0, 0, .5)) + d * .3), tuple(np.array((0, 0, .7)) + d * rng.uniform(1.05, 1.4))], .026, .006, bark, 5)
    bush(root, 92, c, ("#172714", "#34502a", "#6a8246"), size=.12, narrow=.6, density=95)
    _dots(root, 93, c, 85, .042, "#33416f", top=.3)


def juniper(root):
    rng, clumps = np.random.default_rng(101), []
    for x, y, h, w in ((0, 0, 2.7, .36), (.5, .2, 1.9, .3), (-.42, -.15, 2.2, .3), (.1, -.4, 1.3, .28)):
        for q in range(8):
            u = q / 7
            s = w * (1 - u) ** .55 + .05
            clumps.append(((x + rng.uniform(-.05, .05), y + rng.uniform(-.05, .05), .2 + u * h), (s, s, h / 9 + .06)))
    leaves(root, rng, clumps, 210, .13, ("#16302a", "#3a5e4c", "#7c9c80"), droop=-1.4, narrow=.2)


def heather(root, late=False):
    rng, clumps = np.random.default_rng(111), []
    for k in range(26):
        a, r = k * 2.4, .27 * math.sqrt(k)
        clumps.append(((math.cos(a) * r, math.sin(a) * r * .85, .16), (.27, .25, .2 + (k % 3) * .04)))
    leaves(root, rng, clumps, 260, .1, ("#263a20", "#4c5e34", "#7c8450"), droop=-1.5, narrow=.22)
    tips = [((x, y, z + .13), (a * .95, b * .95, .13)) for (x, y, z), (a, b, _) in clumps]
    leaves(root, rng, tips, 300, .1, ("#4a3322", "#7d5b40", "#b08f6b") if late else ("#6b3a5e", "#a4628f", "#d09bbb"), droop=-2, narrow=.26, core=False, spread=.9)


def sallow(root):
    c = [((0, 0, 1.05), (1.05, .95, .8)), ((.95, .25, .85), (.7, .6, .6)), ((-.9, -.2, .9), (.7, .65, .65)), ((.2, .5, 1.6), (.6, .55, .45)), ((0, -.15, .38), (.95, .8, .4))]
    bush(root, 121, c, ("#33472e", "#6d8460", "#b3bf98"), size=.2, narrow=.4, density=85)


def dogwood(root, late=False):
    rng, red, clumps = np.random.default_rng(131), _m("#8e2f2a", "plain", .6), []
    for k in range(30):
        a, r, h = k * 2.4, .16 * math.sqrt(k), rng.uniform(1.2, 1.9)
        tip = np.array([math.cos(a) * r * 1.45, math.sin(a) * r * 1.3, h])
        limb(root, [(math.cos(a) * r * .5, math.sin(a) * r * .45, 0), tuple(tip * (.8, .8, .55)), tuple(tip)], .024, .012, red, 5)
        clumps.append((tuple(tip - (0, 0, .08)), (.28, .28, .3)))
    leaves(root, rng, clumps, 62, .2, ("#3a5422", "#74903c", "#bcc468"), droop=.6, narrow=.55, core=False, spread=.9)
    _dots(root, 132, clumps, 20, .1, "#2c2b38" if late else "#eee8d2", top=.9, flat=True)


def reed(root):
    rng, clumps, plumes = np.random.default_rng(141), [], []
    stem, head = _m("#a59a5a", "plain", .8), _m("#6f5134", "cloth", .95)
    for k in range(64):
        a, r, h = k * 2.4, .115 * math.sqrt(k), rng.uniform(1.1, 2.0)
        x, y = math.cos(a) * r * 1.25, math.sin(a) * r
        lean = rng.normal(0, .12, 2) + (.12, 0)
        top = (x + lean[0] * h, y + lean[1] * h, h)
        limb(root, [(x, y, 0), (x + lean[0] * h * .4, y + lean[1] * h * .4, h * .55), top], .014, .007, stem, 4)
        for q in range(4):
            u = .2 + q * .2
            clumps.append(((x + lean[0] * h * u, y + lean[1] * h * u, h * u), (.07, .07, .16)))
        if k % 3 == 0:
            plumes.append((top, (.05, .05, .15)))
    leaves(root, rng, clumps, 330, .42, ("#48602a", "#869a48", "#c3c678"), droop=-2.4, narrow=.07, core=False, spread=1)
    leaves(root, rng, plumes, 900, .12, ("#5d4028", "#8d6a45", "#b99a6c"), droop=1.2, narrow=.3, core=False, spread=1)


def roundbush(root):
    c = [((0, 0, .75), (.95, .9, .72)), ((.5, -.45, .5), (.6, .5, .48)), ((-.6, .3, .6), (.6, .55, .5))]
    bush(root, 151, c, ("#2a4a1e", "#5d8237", "#a4bd5f"), size=.15, narrow=.7, density=130)


# The same shrub after its flowers: hips, dark berries, brown heath. Same shape, so same frame.
LATE = {k: (lambda root, f=f: f(root, late=True)) for k, f in (("dogrose", dogrose), ("elder", elder), ("dogwood", dogwood), ("heather", heather))}
SHRUBS = {"gorse": gorse, "bramble": bramble, "dogrose": dogrose, "elder": elder, "blackthorn": blackthorn, "juniper": juniper,
          "heather": heather, "sallow": sallow, "dogwood": dogwood, "reed": reed, "roundbush": roundbush}
