"""What sets the nations apart in the rendered art: uniforms, headgear, flags and the way they build.

France and Britain are drawn by the scripts themselves; the others are described here and used by
render-iso-infantry.py, -roles.py, -cavalry.py, -artillery.py and render-iso-props.py. Sprite and
building names carry the two letters of PREFIX (pr_iso_infantry, barracks_ru).
"""
from __future__ import annotations

import math

import bpy

import iso_figure as fig
from iso_blender_common import empty, material
from iso_figure import part

PREFIX = {"france": "fr", "britain": "br", "prussia": "pr", "austria": "at", "russia": "ru", "ottoman": "ot"}
NEW = ("prussia", "austria", "russia", "ottoman")

# Every one of these stands in the cut of the French coat (two rows of buttons), in its own colours.
PALETTES = {
    # Dark blue, red facings, grey trousers, the shako under its black cover, the blanket slung.
    "prussia": {
        "coat": "#25304a", "lapel": "#25304a", "collar": "#b0282c", "cuff": "#b0282c", "turnback": "#b0282c",
        "breeches": "#8b8d8e", "gaiter": "#3a3b3d", "strap": "#e9e6dc", "shako": "#151515", "plate": "#e6e3da",
        "pompom": "#efece2", "pack": "#5e4330", "roll": "#8d8f8b", "belt": "#f3f0e8", "button": "#d8b44a", "hair": "#8a6236",
    },
    # The white coat of the German regiments, facings brick red, black gaiters.
    "austria": {
        "coat": "#e2ddcc", "lapel": "#e2ddcc", "collar": "#a23a2c", "cuff": "#a23a2c", "turnback": "#a23a2c",
        "breeches": "#dcd7c7", "gaiter": "#1a1a1a", "strap": "#e2ddcc", "shako": "#161616", "plate": "#c9a33c",
        "pompom": "#d9ad2c", "pack": "#4d3a2b", "roll": "#77756d", "belt": "#f6f3ea", "button": "#d8b44a", "hair": "#4a3020",
    },
    # Dark green, red facings, white trousers, the kiwer with its white cords.
    "russia": {
        "coat": "#2b4a33", "lapel": "#2b4a33", "collar": "#b3262b", "cuff": "#b3262b", "turnback": "#b3262b",
        "breeches": "#e4e0d2", "gaiter": "#e4e0d2", "strap": "#b3262b", "shako": "#151515", "plate": "#c9a33c",
        "pompom": "#e08a2c", "pack": "#1f1d1b", "roll": "#8a8273", "belt": "#f3f0e8", "button": "#d8b44a", "hair": "#6e4c2e",
    },
    # The New Order: a short blue jacket laced yellow, wide white trousers, red sash, fez and turban.
    "ottoman": {
        "coat": "#2c5f86", "lapel": "#a62a2a", "collar": "#e0b23c", "cuff": "#e0b23c", "turnback": "#2c5f86",
        "breeches": "#ece5d2", "gaiter": "#a4402c", "strap": "#e0b23c", "shako": "#a62a2a", "plate": "#d8b44a",
        "pompom": "#22315e", "pack": "#7a4a2a", "roll": "#a1422e", "belt": "#6b4022", "button": "#e0b23c",
        "hair": "#1c1410", "skin": "#c08a62",
    },
}

# Look 4, the grenadiers: colours that differ from the line's.
ELITE = {
    "prussia": {"moustache": True, "roll": "#77797a"},
    "austria": {"moustache": True, "collar": "#2f5f8a", "cuff": "#2f5f8a", "turnback": "#2f5f8a"},
    "russia": {"moustache": True},
    # A janissary: red coat, blue trousers, the white felt cap that falls down the back.
    "ottoman": {"moustache": True, "coat": "#a32c28", "lapel": "#e0b23c", "turnback": "#a32c28", "breeches": "#2f4f86",
                "gaiter": "#d9b13a", "cuff": "#e0b23c"},
}
# Look 5, the light troops: Jaeger, Grenzer and Arnauts.
LIGHT = {
    "prussia": {"coat": "#2f5a3b", "lapel": "#2f5a3b", "belt": "#1c1b1a", "hair": "#5a4028"},
    "austria": {"coat": "#8a939c", "lapel": "#8a939c", "collar": "#3e6b3f", "cuff": "#3e6b3f", "turnback": "#3e6b3f",
                "breeches": "#8a939c", "belt": "#1c1b1a", "strap": "#8a939c"},
    "russia": {"coat": "#24402c", "lapel": "#24402c", "collar": "#5f7fa6", "cuff": "#5f7fa6", "turnback": "#24402c",
               "breeches": "#24402c", "gaiter": "#1a1a1a", "strap": "#5f7fa6", "belt": "#1c1b1a"},
    "ottoman": {"coat": "#7a3b2a", "lapel": "#e6dfca", "collar": "#7a3b2a", "cuff": "#e6dfca", "turnback": "#7a3b2a",
                "breeches": "#4a5a3a", "gaiter": "#e6dfca", "hair": "#2a1a12"},
}
# Look 6, the Guard, and look 7, the pioneers with apron and axe.
GUARD = {
    # White lace on collar and breast, white trousers.
    "prussia": {"moustache": True, "breeches": "#e9e5d8", "gaiter": "#1a1a1a", "pompom": "#f4f1e8"},
    # Hungarian grenadiers: tight sky-blue trousers over ankle boots, dark red facings.
    "austria": {"moustache": True, "collar": "#7a1f2a", "cuff": "#7a1f2a", "turnback": "#7a1f2a", "breeches": "#5f8bb8", "gaiter": "#5f8bb8"},
    # The Life Guard: a red plastron on the green coat, gold on collar and cuffs.
    "russia": {"moustache": True, "lapel": "#b3262b", "button": "#e2bd4e", "strap": "#b3262b"},
    # The New Order of Levend: red jacket laced with yellow, white trousers, tall red felt cap.
    "ottoman": {"moustache": True, "coat": "#b02a2c", "lapel": "#b02a2c", "turnback": "#b02a2c", "gaiter": "#e9e2cf"},
}
PIONEER = {
    "prussia": {"beard": True, "collar": "#17181c", "cuff": "#17181c", "hair": "#4a3020"},
    "austria": {"beard": True, "coat": "#8f979e", "lapel": "#8f979e", "collar": "#9a2a38", "cuff": "#9a2a38", "turnback": "#9a2a38",
                "breeches": "#8f979e", "strap": "#8f979e", "hair": "#33211a"},
    "russia": {"beard": True, "collar": "#17181c", "cuff": "#17181c", "breeches": "#8b8c88", "gaiter": "#2a2a2a", "hair": "#7a5330"},
    "ottoman": {"beard": True, "coat": "#7b5636", "lapel": "#7b5636", "collar": "#d9cba4", "cuff": "#d9cba4", "turnback": "#7b5636",
                "breeches": "#7a2f28", "gaiter": "#3a2a20"},
}
APRON = {"prussia": "#e4dcc6", "austria": "#6a4a30", "russia": "#e4dcc6", "ottoman": "#4f3524"}
LIGHT_HEAD = {"prussia": "covered", "austria": "corsican", "russia": "kiwer", "ottoman": "scarf"}
LOOKS = {4: ELITE, 5: LIGHT, 6: GUARD, 7: PIONEER}
ELITE_HEAD = {"prussia": "plumed", "austria": "bearskin", "russia": "mitre", "ottoman": "bork"}
GUARD_HEAD = {"prussia": "guardshako", "austria": "furcap", "russia": "guardkiwer", "ottoman": "barata"}
PIONEER_HEAD = {"prussia": "covered", "austria": "corsican_red", "russia": "kiwer", "ottoman": "scarf"}
HEAD = {"prussia": "covered", "austria": "peaked", "russia": "kiwer", "ottoman": "turban"}
HEADGEAR = ("shako", "lid", "visor", "plate", "chinscale", "plume", "band", "pompom", "cord")

CAVALRY = {
    "prussia": {"coat": "#2a3a63", "lapel": "#2a3a63", "collar": "#b0282c", "cuff": "#b0282c", "turnback": "#b0282c",
                "breeches": "#8b8d8e", "pompom": "#efece2", "strap": "#e9e6dc", "cloth": "#2a3a63", "lace": "#efece2"},
    "austria": {"coat": "#e2ddcc", "lapel": "#e2ddcc", "collar": "#a23a2c", "cuff": "#a23a2c", "turnback": "#a23a2c",
                "breeches": "#dcd7c7", "pompom": "#d9ad2c", "strap": "#e2ddcc", "cloth": "#a23a2c", "lace": "#d9ad2c"},
    "russia": {"coat": "#2b4a33", "lapel": "#b3262b", "collar": "#b3262b", "cuff": "#b3262b", "turnback": "#b3262b",
               "breeches": "#6d7276", "pompom": "#efece2", "strap": "#d8b44a", "cloth": "#2b4a33", "lace": "#d8b44a"},
    # Sipahi: red jacket, blue trousers, a green cloth fringed with gold.
    "ottoman": {"coat": "#a32c28", "lapel": "#e0b23c", "collar": "#e0b23c", "cuff": "#e0b23c", "turnback": "#a32c28",
                "breeches": "#2f4f86", "pompom": "#f2ede0", "strap": "#e0b23c", "cloth": "#2f6b45", "lace": "#e0b23c"},
}
# The heavy horse (cuirassier) and the lancers: uniform, horse (coat, mane) and what they carry.
BLACK_HORSE, DARK_BAY, CHESTNUT, GREY_HORSE = ("#2a2420", "#121010"), ("#4a2c1a", "#15100d"), ("#7a4424", "#5a3018"), ("#b9b4aa", "#5a5652")
WHITE_COAT = {"coat": "#e9e5d8", "lapel": "#e9e5d8", "strap": "#e9e5d8"}
HORSE_KINDS = {
    "cuirassier": {
        "prussia": {**WHITE_COAT, "collar": "#2f5f9a", "cuff": "#2f5f9a", "turnback": "#2f5f9a", "breeches": "#8b8d8e",
                    "pompom": "#efece2", "cloth": "#2f5f9a", "lace": "#efece2", "horse": BLACK_HORSE},
        "austria": {**WHITE_COAT, "collar": "#a23a2c", "cuff": "#a23a2c", "turnback": "#a23a2c", "breeches": "#dcd7c7",
                    "pompom": "#d9ad2c", "cloth": "#a23a2c", "lace": "#d9ad2c", "horse": DARK_BAY},
        "russia": {**WHITE_COAT, "collar": "#2a4a8c", "cuff": "#2a4a8c", "turnback": "#2a4a8c", "breeches": "#6d7276",
                   "pompom": "#efece2", "cloth": "#2b4a33", "lace": "#d8b44a", "horse": BLACK_HORSE},
        "ottoman": {"coat": "#8c9296", "lapel": "#8c9296", "collar": "#e0b23c", "cuff": "#d8b44a", "turnback": "#7a1f2a",
                    "breeches": "#7a1f2a", "pompom": "#f2ede0", "strap": "#8c9296", "cloth": "#7a1f2a", "lace": "#e0b23c", "horse": GREY_HORSE},
    },
    "lancer": {
        "prussia": {"coat": "#25304a", "lapel": "#25304a", "collar": "#b0282c", "cuff": "#b0282c", "turnback": "#b0282c", "breeches": "#8b8d8e",
                    "pompom": "#efece2", "strap": "#b0282c", "cloth": "#25304a", "lace": "#b0282c", "horse": DARK_BAY},
        "austria": {"coat": "#2f4f38", "lapel": "#a62f2a", "collar": "#a62f2a", "cuff": "#a62f2a", "turnback": "#a62f2a", "breeches": "#2f4f38",
                    "pompom": "#d9ad2c", "strap": "#d9ad2c", "cloth": "#2f4f38", "lace": "#a62f2a", "horse": CHESTNUT},
        "russia": {"coat": "#24345c", "lapel": "#24345c", "collar": "#b3262b", "cuff": "#24345c", "turnback": "#24345c", "breeches": "#24345c",
                   "pompom": "#efece2", "strap": "#b3262b", "cloth": "#24345c", "lace": "#b3262b", "horse": CHESTNUT},
        "ottoman": {"coat": "#3d6a48", "lapel": "#c98a34", "collar": "#c98a34", "cuff": "#c98a34", "turnback": "#3d6a48", "breeches": "#b0452e",
                    "pompom": "#f2ede0", "strap": "#c98a34", "cloth": "#c98a34", "lace": "#7a1f2a", "horse": DARK_BAY},
    },
}
# The square top of the czapka and the two halves of the pennant; the Cossack has neither.
CZAPKA = {"prussia": "#25304a", "austria": "#d9ad2c"}
PENNANT = {"prussia": ("#19181a", "#efece2"), "austria": ("#19181a", "#d9ad2c"), "ottoman": ("#b3262b", "#b3262b")}
GUNNER = {
    "prussia": {"coat": "#25304a", "lapel": "#25304a", "collar": "#17181c", "cuff": "#17181c", "turnback": "#b0282c",
                "breeches": "#8b8d8e", "pompom": "#efece2", "strap": "#b0282c"},
    "austria": {"coat": "#7a4f33", "lapel": "#7a4f33", "collar": "#a23a2c", "cuff": "#a23a2c", "turnback": "#a23a2c",
                "breeches": "#dcd7c7", "pompom": "#d9ad2c", "strap": "#7a4f33"},
    "russia": {"coat": "#2b4a33", "lapel": "#2b4a33", "collar": "#17181c", "cuff": "#17181c", "turnback": "#b3262b",
               "breeches": "#2b4a33", "pompom": "#e08a2c", "strap": "#b3262b"},
    "ottoman": {"coat": "#6e2f5c", "lapel": "#e0b23c", "collar": "#e0b23c", "cuff": "#e0b23c", "turnback": "#6e2f5c",
                "breeches": "#ece5d2", "pompom": "#22315e", "strap": "#e0b23c"},
}
CARRIAGE = {"prussia": "#5f8196", "austria": "#c08a32", "russia": "#4f8a4a", "ottoman": "#a24a34"}
COLOURS = {"prussia": ("#efece2", "#1a1a1c"), "austria": ("#e2b02e", "#1a1a1c"), "russia": ("#efeee8", "#2a4a8c", "#b3262b"),
           "ottoman": ("#b3262b", "#f2efe6")}


def cloth(c, rough=0.85, **k):
    return material(c, rough, pattern="cloth", **k)


def plain(c, rough=0.4, metal=0.0):
    return material(c, rough, metal, pattern="plain")


def bare_head(head) -> None:
    for obj in bpy.data.objects:
        if obj.name.split(".")[0] in HEADGEAR and obj.parent == head:
            obj.hide_render = True


def wrap(head, r, z, colour, turns=3, fat=0.045, tilt=9):
    """A turban: coils of cloth, each a little askew."""
    m = cloth(colour)
    for i in range(turns):
        coil = empty("coil", head, (0, -0.005, z + i * 0.037), (tilt * (1 - 2 * (i % 2)), tilt * 0.6 * (i % 2), i * 40))
        n = 12
        for k in range(n):
            a = k / n * math.tau
            part("ball", (fat, 1.0, 1.55, 0.9), (math.cos(a) * r, math.sin(a) * r, 0), m, coil, rot=(0, 0, math.degrees(a)),
                 name="turban", segments=10)


def headgear(head, kind) -> None:
    bare_head(head)
    black, brass, white = plain("#151515", 0.35), plain("#c9a33c", 0.3, 0.9), cloth("#f1eee4")
    visor = lambda: part("box", (0.13, 0.06, 0.014), (0, 0.1, 0.075), black, head, rot=(-12, 0, 0), name="nvisor")
    if kind in ("covered", "plumed", "guardshako"):
        # Prussian shako, wider above, in its oilcloth; the grenadiers with plate and black plume.
        part("cyl", (0.1, 0.2, 0.122), (0, 0, 0.165), black, head, name="nshako")
        part("cyl", (0.124, 0.018), (0, 0, 0.27), black, head, name="nlid")
        visor()
        if kind == "covered":
            for size in ((0.075, 0.012, 0.022), (0.022, 0.012, 0.075)):
                part("box", size, (0, 0.113, 0.185), white, head, name="ncross")
        elif kind == "guardshako":
            # The Guard: silver star, white cords and a tall white plume.
            silver = plain("#d4d6d8", 0.3, 0.8)
            for a in (0, 45):
                part("box", (0.085, 0.014, 0.085), (0, 0.113, 0.18), silver, head, rot=(0, a, 0), name="nstar")
            part("cyl", (0.126, 0.026), (0, 0, 0.245), white, head, name="nband")
            part("cyl", (0.028, 0.3, 0.042), (0, 0.07, 0.42), white, head, name="nplume")
            for x, a in ((0.05, 30), (-0.05, -30)):
                part("box", (0.1, 0.018, 0.016), (x, 0.118, 0.105), white, head, rot=(0, a, 0), name="ncord")
        else:
            part("box", (0.08, 0.014, 0.08), (0, 0.113, 0.17), brass, head, name="nplate")
            part("cyl", (0.03, 0.3, 0.045), (0, 0.07, 0.42), cloth("#19181a", 0.95), head, name="nplume")
            part("box", (0.17, 0.012, 0.024), (0, 0.113, 0.25), white, head, name="nband")
    elif kind == "peaked":
        # Austrian shako: black and yellow rosette on top, a peak before and behind.
        part("cyl", (0.1, 0.2, 0.108), (0, 0, 0.165), black, head, name="nshako")
        visor()
        part("box", (0.12, 0.05, 0.014), (0, -0.115, 0.075), black, head, rot=(14, 0, 0), name="nneck")
        part("cyl", (0.106, 0.022), (0, 0, 0.255), cloth("#d9ad2c"), head, name="nband")
        part("box", (0.075, 0.012, 0.085), (0, 0.108, 0.17), brass, head, name="nplate")
        part("ball", (0.042,), (0, 0.075, 0.31), cloth("#d9ad2c"), head, name="npompom")
        part("ball", (0.022,), (0, 0.11, 0.315), black, head, name="npompomheart")
    elif kind in ("kiwer", "guardkiwer"):
        # Russian kiwer: drawn in at the waist, dished on top, white cords, an orange pompom.
        part("cyl", (0.106, 0.1, 0.096), (0, 0, 0.115), black, head, name="nshako")
        part("cyl", (0.096, 0.13, 0.128), (0, 0, 0.225), black, head, name="nshako")
        for x in (-0.09, 0.09):
            part("ball", (0.05, 0.6, 1.1, 0.5), (x, 0, 0.29), black, head, name="nhorn")
        visor()
        part("box", (0.07, 0.012, 0.08), (0, 0.108, 0.16), brass, head, name="nplate")
        for x, a in ((0.04, 34), (-0.04, -34)):
            part("box", (0.09, 0.018, 0.016), (x, 0.108, 0.235), white, head, rot=(0, a, 0), name="ncord")
        part("box", (0.014, 0.02, 0.15), (0.115, 0.03, 0.19), white, head, name="ntassel")
        if kind == "guardkiwer":      # the Guard's tall black plume over a double eagle
            part("cyl", (0.022, 0.34, 0.04), (0, 0.08, 0.47), cloth("#19181a", 0.95), head, name="nplume")
            part("box", (0.11, 0.012, 0.045), (0, 0.112, 0.175), brass, head, name="nplate")
        else:
            part("ball", (0.036, 1, 0.8, 1.2), (0, 0.09, 0.325), cloth("#e08a2c"), head, name="npompom")
    elif kind == "turban":
        part("cyl", (0.095, 0.17, 0.082), (0, 0, 0.17), cloth("#a62a2a"), head, name="nfez")
        part("cyl", (0.012, 0.1, 0.02), (-0.03, -0.085, 0.23), cloth("#22315e"), head, rot=(24, 0, 0), name="ntassel", segments=8)
        wrap(head, 0.105, 0.09, "#f0ebdc")
    elif kind == "barata":
        # The tall red felt cap of the palace guard, its end falling back, in a narrow black band.
        felt = cloth("#b3262b")
        part("cyl", (0.1, 0.3, 0.085), (0, 0, 0.22), felt, head, name="nbarata", segments=20)
        part("ball", (0.087, 1, 1.1, 0.8), (0, -0.015, 0.37), felt, head, name="nbaratatop")
        part("cyl", (0.05, 0.16, 0.08), (0, -0.1, 0.31), felt, head, rot=(-28, 0, 0), name="nbaratafall", segments=14)
        part("cyl", (0.108, 0.05), (0, 0, 0.09), black, head, name="nband")
        part("box", (0.05, 0.012, 0.07), (0, 0.1, 0.2), brass, head, name="nplate")
    elif kind == "furcap":
        # Hungarian grenadiers: a broader cap of brown fur, brass plate, yellow cords and a red-white tuft.
        fur, gold = cloth("#3a2517", 0.95, scale=3), cloth("#d9ad2c")
        part("cyl", (0.112, 0.28, 0.135), (0, -0.01, 0.17), fur, head, name="nbearskin", segments=20)
        part("ball", (0.137, 1, 0.85, 0.9), (0, 0.01, 0.31), fur, head, name="nbearskintop")
        part("box", (0.13, 0.014, 0.11), (0, 0.125, 0.15), brass, head, name="nplate")
        part("box", (0.16, 0.02, 0.02), (0, 0.13, 0.25), gold, head, rot=(0, 24, 0), name="ncord")
        part("ball", (0.036,), (0.12, 0.05, 0.3), gold, head, name="ntassel")
    elif kind == "bearskin":
        # Austrian grenadier: high before, low behind, a brass plate on the front.
        fur = cloth("#1b1410", 0.95, scale=3)
        part("cyl", (0.108, 0.3, 0.12), (0, -0.01, 0.18), fur, head, name="nbearskin", segments=20)
        part("ball", (0.12, 1, 0.8, 1.0), (0, 0.03, 0.34), fur, head, name="nbearskintop")
        part("box", (0.12, 0.014, 0.12), (0, 0.118, 0.17), brass, head, name="nplate")
        part("box", (0.09, 0.012, 0.1), (0, -0.118, 0.26), cloth("#d9ad2c"), head, name="npatch")
    elif kind == "mitre":
        # The brass mitre of the Pavlovsky grenadiers: a tall shield before a red bag.
        for i, (w, h) in enumerate(((0.2, 0.09), (0.19, 0.08), (0.165, 0.08), (0.125, 0.07), (0.075, 0.06))):
            part("box", (w, 0.02, h), (0, 0.095 - i * 0.012, 0.1 + i * 0.072), brass, head, rot=(8, 0, 0), name="nmitre")
        part("cyl", (0.1, 0.32, 0.03), (0, -0.01, 0.2), cloth("#b3262b"), head, name="nbag", segments=16)
        part("cyl", (0.107, 0.05), (0, 0, 0.09), white, head, name="nband")
        part("ball", (0.035,), (0, 0.03, 0.44), white, head, name="npompom")
    elif kind == "bork":
        # The janissary's boerk: white felt up from a gilt band and down the back to the shoulders.
        felt = cloth("#f0ebdc")
        part("cyl", (0.108, 0.07), (0, 0, 0.1), plain("#d8b44a", 0.35, 0.8), head, name="nband")
        part("cyl", (0.1, 0.24, 0.085), (0, 0, 0.24), felt, head, name="nbork")
        part("ball", (0.092, 1, 1.1, 0.8), (0, -0.03, 0.36), felt, head, name="nborktop")
        part("box", (0.15, 0.03, 0.42), (0, -0.13, 0.17), felt, head, rot=(-7, 0, 0), name="nborkfall")
        part("cyl", (0.02, 0.2, 0.028), (0, 0.1, 0.24), brass, head, name="nspoon")
        part("cyl", (0.02, 0.2, 0.04), (0, 0.095, 0.42), cloth("#b3262b"), head, name="nplume")
    elif kind == "crested":
        # The leather helmet of the Austrian dragoons under its black and yellow crest.
        part("ball", (0.115, 1.0, 1.08, 0.95), (0, -0.005, 0.12), black, head, name="nhelmet", segments=18)
        visor()
        part("box", (0.12, 0.012, 0.07), (0, 0.118, 0.16), brass, head, name="nplate")
        for i in range(9):
            a = math.radians(-20 + i * 24)
            part("ball", (0.042, 0.6, 1.0, 1.0), (0, math.cos(a) * 0.125, 0.13 + math.sin(a) * 0.145),
                 cloth("#d9ad2c" if i % 2 else "#19181a"), head, name="ncrest", segments=10)
    elif kind in ("corsican", "corsican_red"):
        # The Jaeger's round hat, its brim turned up on the left with a green plume.
        part("cyl", (0.1, 0.16, 0.092), (0, 0, 0.17), black, head, name="nhat")
        part("cyl", (0.165, 0.016), (0.015, 0, 0.095), black, head, name="nbrim")
        part("box", (0.014, 0.24, 0.13), (-0.125, 0, 0.16), black, head, rot=(0, -10, 0), name="nbrimup")
        part("cyl", (0.104, 0.03), (0, 0, 0.115), cloth("#3e6b3f" if kind == "corsican" else "#9a2a38"), head, name="nband")
        part("cyl", (0.02, 0.2, 0.035), (-0.12, 0.02, 0.32), cloth("#2f5a33" if kind == "corsican" else "#19181a"), head, name="nplume")
    elif kind == "scarf":
        # The Arnaut's low red cap in a striped scarf.
        part("cyl", (0.098, 0.13, 0.09), (0, 0, 0.14), cloth("#a62a2a"), head, name="nfez")
        wrap(head, 0.1, 0.085, "#c98a34", 2, 0.04)
    elif kind == "officer_turban":
        part("cyl", (0.1, 0.2, 0.09), (0, 0, 0.19), cloth("#a62a2a"), head, name="nfez")
        wrap(head, 0.122, 0.1, "#f6f1e4", 4, 0.055)
        part("ball", (0.03,), (0, 0.16, 0.19), brass, head, name="njewel")
        part("cyl", (0.012, 0.22, 0.045), (0, 0.12, 0.36), cloth("#f6f1e4"), head, name="naigrette")
    elif kind == "hat":
        # The bicorne of Prussian, Austrian and Russian officers of the staff, worn fore and aft.
        part("ball", (0.115, 0.75, 1.75, 0.95), (0, 0, 0.13), black, head, name="nhat", segments=18)
        part("cyl", (0.022, 0.16, 0.034), (0.04, 0.02, 0.29), white, head, name="nplume")


# What dress() and headgear() add, by name: a peasant takes it off.
OWN = ("slungroll", "epaulette", "nsash", "nsashend", "seat", "salvar", "salvarknee", "braid", "kilij", "turban")


def undress(names) -> None:
    for obj in bpy.data.objects:
        base = obj.name.split(".")[0]
        if base in names or names is OWN and base.startswith("n") and base != "nose":
            obj.hide_render = True


# The peasants of the countries that came later: shirt, sleeve, breeches and lower leg.
FOLK = {"prussia": ("#8299b0", "#8299b0", "#6b5138", "#a9a294"), "austria": ("#41603d", "#efe7d3", "#7b5332", "#e9e1cc"),
        "russia": ("#e9e0ca", "#e9e0ca", "#465a80", "#bda37a")}


def dress_peasant(side: str, rig: dict) -> None:
    """Prussia: the faded blue smock, a leather apron and a round brown hat; Austria: shirt sleeves, a green waistcoat, leather breeches and a
    feathered hat; Russia: a long linen shirt with a red belt and hem, foot cloths, a beard and a tall felt hat."""
    head, torso = rig["head"], rig["torso"]
    shirt, sleeve, legs, shin = (cloth(c) for c in FOLK[side])
    leather = plain("#4a3524", 0.7)
    for obj in bpy.data.objects:
        base, paint = obj.name.split(".")[0], None
        if base in ("coat", "chest", "tails", "lapel"):
            paint = shirt
        elif base in ("upperarm", "forearm", "cuff"):
            paint = sleeve
        elif base in ("thigh", "waist"):
            paint = legs
        elif base == "shin":
            paint = shin
        elif base == "collar":
            paint = cloth("#e6ddc8") if side != "russia" else shirt
        if paint and obj.data:
            obj.data.materials[0] = paint
        if base == "tails" and side == "austria":
            obj.hide_render = True
    if side == "prussia":
        part("cyl", (0.215, 0.42, 0.172), (0, 0, -0.06), shirt, torso, name="folksmock", segments=22)
        part("cyl", (0.1, 0.05, 0.08), (0, 0.01, 0.56), cloth("#b8413a"), torso, name="folkkerchief", segments=16)
        part("cyl", (0.205, 0.4, 0.168), (0, 0.045, -0.1), plain("#7a4f2c", 0.8), torso, name="folkapron", segments=22)
        part("box", (0.2, 0.02, 0.24), (0, 0.14, 0.2), plain("#7a4f2c", 0.8), torso, name="folkbib")
        felt = cloth("#4b3a2c")
        part("cyl", (0.19, 0.022), (0, 0, 0.155), felt, head, name="folkbrim", segments=22)
        part("ball", (0.12, 1.0, 1.0, 0.85), (0, 0, 0.17), felt, head, name="folkcrown", segments=18)
    elif side == "austria":
        for x in (0.07, -0.07):
            part("box", (0.03, 0.02, 0.42), (x, 0.13, 0.3), cloth("#b8413a"), torso, name="folkbrace")
        part("cyl", (0.172, 0.06), (0, 0, 0.02), leather, torso, name="folkbelt", segments=20)
        felt = cloth("#2f3a2c")
        part("cyl", (0.205, 0.024), (0, 0, 0.16), felt, head, name="folkbrim", segments=24)
        part("cyl", (0.115, 0.17, 0.078), (0, 0, 0.25), felt, head, name="folkcrown", segments=18)
        part("cyl", (0.119, 0.035, 0.113), (0, 0, 0.19), cloth("#c9a33c"), head, name="folkribbon", segments=18)
        part("cyl", (0.02, 0.24, 0.03), (0.1, -0.05, 0.33), cloth("#f3efe4"), head, rot=(18, 0, 0), name="folkfeather", segments=8)
    else:
        red = cloth("#b23a30")
        part("cyl", (0.225, 0.36, 0.17), (0, 0, -0.12), shirt, torso, name="folkshirt", segments=22)
        part("cyl", (0.229, 0.035, 0.226), (0, 0, -0.285), red, torso, name="folkhem", segments=22)
        part("cyl", (0.178, 0.055), (0, 0, 0.05), red, torso, name="folkbelt", segments=20)
        part("box", (0.03, 0.02, 0.24), (0.05, 0.135, 0.43), red, torso, name="folkplacket")
        part("ball", (0.085, 1.0, 0.75, 1.15), (0, 0.075, -0.045), cloth("#6b4a2c"), head, name="folkbeard", segments=14)
        felt = cloth("#8b7a63")
        part("cyl", (0.125, 0.045), (0, 0, 0.125), felt, head, name="folkbrim", segments=20)
        part("cyl", (0.106, 0.19, 0.084), (0, 0, 0.23), felt, head, name="folkcrown", segments=18)


def dress_officer(side: str, rig: dict, gold) -> None:
    head, torso = rig["head"], rig["torso"]
    for obj in bpy.data.objects:
        if obj.parent == head and obj.name.split(".")[0].startswith("n") and obj.name.split(".")[0] != "nose" or obj.name.startswith(("turban", "coil")):
            obj.hide_render = True
    headgear(head, "officer_turban" if side == "ottoman" else "hat")
    sash = {"prussia": "#e8e6e0", "austria": "#e2b02e", "russia": "#d9822c", "ottoman": "#e8dcb8"}[side]
    part("cyl", (0.186 if side == "ottoman" else 0.17, 0.1, 0.18 if side == "ottoman" else 0.16), (0, 0, 0.03), cloth(sash), torso, name="osash", segments=20)
    if side == "ottoman":
        # A long open coat of dark green over it all.
        coat = cloth("#2f5f45")
        part("cyl", (0.3, 0.72, 0.19), (0, -0.05, -0.3), coat, torso, name="kaftan", segments=22)
        for x in (0.13, -0.13):
            part("box", (0.11, 0.03, 0.5), (x, 0.122, 0.3), coat, torso, name="kaftanfront")


def dress_rider(side: str, rig: dict) -> None:
    head = rig["head"]
    for obj in bpy.data.objects:
        base = obj.name.split(".")[0]
        if obj.parent == head and base.startswith("n") and base != "nose" or base == "turban":
            obj.hide_render = True
    headgear(head, {"prussia": "plumed", "austria": "crested", "russia": "kiwer", "ottoman": "turban"}[side])
    if side == "ottoman":
        # The trousers in the colour of the horse, not of the foot.
        for obj in bpy.data.objects:
            if obj.name.split(".")[0] in ("seat", "salvar", "salvarknee"):
                obj.data.materials[0] = cloth(CAVALRY[side]["breeches"])


def dress_horseman(side: str, kind: str, rig: dict, steel) -> None:
    """Cuirassiers and lancers of the four countries: their own heads, armour and lances."""
    head, torso, sh_l, el_l = rig["head"], rig["torso"], *rig["joints"]["L"][:2]
    for obj in bpy.data.objects:
        base = obj.name.split(".")[0]
        if obj.parent == head and base.startswith("n") and base != "nose" or base == "turban":
            obj.hide_render = True
    colours = HORSE_KINDS[kind][side]
    black, brass, white = plain("#17171a", 0.3, 0.35), plain("#c9a33c", 0.3, 0.9), cloth("#f1eee4")
    if side == "ottoman":
        for obj in bpy.data.objects:
            if obj.name.split(".")[0] in ("seat", "salvar", "salvarknee"):
                obj.data.materials[0] = cloth(colours["breeches"])
    if kind == "cuirassier" and side != "ottoman":
        # Breast and back plate: bright for the Prussian Guard, black for Austria and Russia.
        plate, rim = (steel, brass) if side == "prussia" else (black, brass if side == "austria" else cloth("#b3262b"))
        part("ball", (0.2, 1.08, 0.82, 1.15), (0, 0.035, 0.38), plate, torso, name="cuirass", segments=20)
        part("box", (0.36, 0.05, 0.03), (0, 0.0, 0.62), rim, torso, name="cuirassrim")
        part("cyl", (0.176, 0.03, 0.17), (0, 0.02, 0.17), rim, torso, name="cuirassrim", segments=20)
        # The leather helmet under its comb: black hair, or black and yellow.
        part("ball", (0.115, 1.0, 1.08, 0.95), (0, -0.005, 0.12), black, head, name="nhelmet", segments=18)
        part("box", (0.13, 0.06, 0.014), (0, 0.1, 0.075), black, head, rot=(-12, 0, 0), name="nvisor")
        part("box", (0.12, 0.012, 0.075), (0, 0.118, 0.16), brass, head, name="nplate")
        part("box", (0.02, 0.23, 0.07), (0, 0, 0.24), brass, head, name="ncomb")
        for i in range(10):
            a = math.radians(-28 + i * 24)
            tone = "#d9ad2c" if side == "austria" and i % 2 else "#141210"
            part("ball", (0.05, 0.62, 1.0, 1.05), (0, math.cos(a) * 0.135, 0.15 + math.sin(a) * 0.165), cloth(tone, 0.95),
                 head, name="ncrest", segments=10)
        if side == "prussia":
            part("cyl", (0.022, 0.22, 0.034), (-0.11, 0.02, 0.26), white, head, name="nplume")
    elif kind == "cuirassier":
        # Sipahi in mail: a fluted pointed helmet with a turban about it, round shield on the arm.
        part("ball", (0.115, 1.0, 1.05, 1.0), (0, 0, 0.13), steel, head, name="nhelmet", segments=18)
        part("cyl", (0.1, 0.17, 0.012), (0, 0, 0.28), steel, head, name="nspire", segments=16)
        part("cyl", (0.008, 0.1), (0, 0, 0.4), brass, head, name="nspike", segments=8)
        part("box", (0.014, 0.012, 0.14), (0, 0.13, 0.06), brass, head, name="nnasal")
        part("cyl", (0.12, 0.16, 0.1), (0, -0.03, -0.03), plain("#7d8488", 0.45, 0.7), head, name="nmail", segments=16)
        wrap(head, 0.112, 0.1, "#f0ebdc", 2, 0.04)
        part("cyl", (0.15, 0.03, 0.12), (0, 0.045, 0.38), brass, torso, rot=(-90, 0, 0), name="nbreast", segments=20)
        shield = empty("shield", el_l, (-0.08, 0.0, -0.14), (0, -90, 0))
        part("cyl", (0.25, 0.03, 0.2), (0, 0, 0.02), cloth("#7a1f2a"), shield, name="shieldface", segments=26)
        part("cyl", (0.262, 0.022), (0, 0, 0), brass, shield, name="shieldrim", segments=26)
        part("cyl", (0.246, 0.012), (0, 0, -0.014), cloth("#5a3a24"), shield, name="shieldback", segments=26)
        part("ball", (0.07, 1, 1, 0.7), (0, 0, 0.05), brass, shield, name="shieldboss", segments=14)
    else:
        if side in CZAPKA:
            top = cloth(CZAPKA[side])
            part("cyl", (0.098, 0.13, 0.085), (0, 0, 0.12), black, head, name="nczapka")
            part("cyl", (0.085, 0.04, 0.06), (0, 0, 0.2), top, head, name="nczapkawaist")
            part("box", (0.19, 0.19, 0.07), (0, 0, 0.255), top, head, rot=(0, 0, 45), name="nczapkatop")
            part("box", (0.13, 0.06, 0.014), (0, 0.1, 0.075), black, head, rot=(-12, 0, 0), name="nvisor")
            part("cyl", (0.025, 0.2, 0.038), (-0.07, 0.04, 0.38), white if side == "prussia" else cloth("#19181a"), head, name="nplume")
        elif side == "russia":
            # Don Cossack: high fur cap with a red bag, full beard, red stripes down wide trousers.
            fur, beard = cloth("#1b1410", 0.95, scale=3), cloth("#5a3a22", 0.95, scale=3)
            part("cyl", (0.112, 0.2, 0.124), (0, 0, 0.17), fur, head, name="nfur", segments=20)
            part("ball", (0.122, 1, 1, 0.35), (0, 0, 0.27), fur, head, name="nfurtop")
            part("cyl", (0.034, 0.15, 0.014), (0.118, -0.06, 0.22), cloth("#b3262b"), head, rot=(170, 14, 0), name="nbag", segments=12)
            part("cyl", (0.018, 0.16, 0.026), (-0.09, 0.03, 0.36), white, head, name="nplume")
            part("ball", (0.075, 1.0, 0.8, 1.35), (0, 0.075, -0.075), beard, head, name="nbeard", segments=12)
            for _, _, thigh, knee in (rig["joints"]["R"], rig["joints"]["L"]):
                part("cyl", (0.088, 0.4, 0.078), (0, 0, -0.2), cloth(colours["breeches"]), thigh, name="ntrouser", segments=14)
            for key, x in (("R", 0.085), ("L", -0.085)):
                part("box", (0.012, 0.045, 0.38), (x, 0, -0.2), cloth("#b3262b"), rig["joints"][key][2], name="nstripe")
        else:
            # The deli, the daredevil of the vanguard: a high hat of spotted fur with eagle's feathers.
            pelt, spot = cloth("#8c6232", 0.95, scale=3), cloth("#3a2415", 0.95)
            part("cyl", (0.1, 0.27, 0.078), (0, -0.01, 0.23), pelt, head, rot=(7, 0, 0), name="nhigh", segments=20)
            part("ball", (0.079, 1, 1, 0.6), (0, -0.027, 0.365), pelt, head, name="nhightop")
            for i in range(44):
                a, z = i * 2.4, 0.13 + i * 0.0052
                part("ball", (0.0125, 1, 1, 1.3), (math.cos(a) * (0.101 - (z - 0.1) * 0.08), math.sin(a) * (0.101 - (z - 0.1) * 0.08) - (z - 0.1) * 0.12, z), spot, head, name="nspot", segments=8)
            for x, tip in ((-0.07, -16), (0.07, 16)):
                part("cyl", (0.03, 0.26, 0.012), (x, -0.02, 0.45), white, head, rot=(0, tip, 0), name="nfeather", segments=10)
            wrap(head, 0.1, 0.075, "#b3262b", 1, 0.035)
            part("cyl", (0.13, 0.34, 0.2), (0, -0.09, 0.42), pelt, torso, name="npelt", segments=16)
            for i in range(10):
                part("ball", (0.026,), (math.sin(i * 1.9) * 0.14, -0.235 + abs(math.sin(i * 1.9)) * 0.09, 0.3 + (i % 4) * 0.075), spot, torso, name="nspot", segments=8)
        for obj in rig["sabre"].children:
            obj.hide_render = True
        lance = empty("lance", rig["sabre"])
        pole = "#8a2c26" if side == "russia" else "#2a2320" if side == "prussia" else "#5d3d22"
        part("cyl", (0.016, 2.45), (0, 0.03, -0.28), material(pole, 0.6, pattern="bark", scale=2.5), lance, name="pole", segments=8)
        part("cyl", (0.02, 0.17, 0.003), (0, 0.03, -1.58), steel, lance, rot=(180, 0, 0), name="lancetip", segments=8)
        for i, tone in enumerate(PENNANT.get(side, ())):
            part("box", (0.006, 0.24, 0.06), (0, 0.16, -1.36 + i * 0.06), cloth(tone), lance, name="pennant")
        if side == "ottoman":
            part("cyl", (0.03, 0.16, 0.05), (0, 0.03, -1.22), cloth("#141210", 0.95), lance, name="horsetail", segments=10)


def slung_blanket(torso, colour) -> None:
    """The rolled blanket or greatcoat worn across the body from the left shoulder."""
    n = 30
    ring = empty("sling", torso, (0, 0, 0.3), (0, 40, 0))
    fig.tube("slungroll", [(0, 0.004 + math.cos(k / n * math.tau) * 0.178, math.sin(k / n * math.tau) * 0.31) for k in range(n)], 0.05, cloth(colour), ring)
    strap = material("#e9e4d6", 0.8)
    for a in (20, 75, 160, 250):        # tied with white tapes
        t = math.radians(a)
        part("cyl", (0.054, 0.02), (0, 0.004 + math.cos(t) * 0.178, math.sin(t) * 0.31), strap, ring, rot=(-a, 0, 0), name="slungroll")


def dress(side: str, variant: int, rig: dict) -> None:
    """The parts of the uniform that are more than another colour."""
    torso, head = rig["torso"], rig["head"]
    p = {**PALETTES[side], **LOOKS.get(variant, {}).get(side, {})}
    headgear(head, {4: ELITE_HEAD, 5: LIGHT_HEAD, 6: GUARD_HEAD, 7: PIONEER_HEAD}.get(variant, HEAD)[side])
    if side in ("prussia", "russia"):
        slung_blanket(torso, p["roll"])
        for obj in bpy.data.objects:
            if obj.name.split(".")[0] == "roll":
                obj.hide_render = True
    if variant in (4, 6) and side != "ottoman":
        red = cloth({"austria": "#e2ddcc", "prussia": "#f1eee4" if variant == 6 else "#b0282c"}.get(side, "#b0282c"))
        for x in (0.2, -0.2):
            part("cyl", (0.08, 0.05, 0.1), (x, 0, 0.575), red, torso, name="epaulette")
    if variant == 6 and side != "ottoman":
        # Bars of lace down the breast: white, or gold in Russia.
        lace = cloth("#e2bd4e" if side == "russia" else "#f4f1e8" if side == "prussia" else "#d9ad2c")
        for i in range(5):
            z = 0.24 + i * 0.064
            for x in (0.055, -0.055):
                fig.patch("glace", x - 0.032, x + 0.032, z - 0.009, z + 0.009, lace, torso, 0.016, nz=1)
    if variant == 7:
        # Leather apron to the knees and the felling axe on the back.
        leather, steel = cloth(APRON[side]), plain("#a8aeb3", 0.32, 0.85)
        # Round the belly and the thighs: a middle strip and one on either side, turned back.
        y = 0.13 if side != "ottoman" else 0.195
        part("box", (0.15, 0.02, 0.56), (0, y, 0.03), leather, torso, name="apron")
        for x in (0.113, -0.113):
            part("box", (0.1, 0.02, 0.5), (x, y - 0.022, 0.0), leather, torso, rot=(0, 0, -30 if x > 0 else 30), name="apron")
        part("cyl", (0.176 if side != "ottoman" else 0.19, 0.03, 0.17), (0, 0.0, 0.1), leather, torso, name="apron", segments=20)
        axe = empty("sapperaxe", torso, (0.05, -0.27, 0.24), (0, 20, 0))
        part("cyl", (0.022, 0.74), (0, 0, 0), cloth("#7a5230"), axe, name="haft")
        part("box", (0.035, 0.2, 0.14), (0, 0.05, 0.33), steel, axe, name="axehead")
    if side == "ottoman":
        # Wide trousers gathered under the knee, a broad sash, a short open jacket, no tails.
        hide = ("tails", "turnback", "gaitertop", "strap", "haversack")
        for obj in bpy.data.objects:
            if obj.name.split(".")[0] in hide:
                obj.hide_render = True
        trousers, sash = cloth(p["breeches"]), cloth("#b3262b" if variant != 4 else "#e8e2d0")
        part("cyl", (0.2, 0.2, 0.18), (0, 0, -0.06), trousers, rig["hips"], name="seat", segments=20)
        part("cyl", (0.182, 0.13, 0.176), (0, 0, 0.05), sash, torso, name="nsash", segments=20)
        part("box", (0.06, 0.03, 0.2), (0.1, 0.17, -0.03), sash, torso, name="nsashend")
        for key in ("R", "L"):
            th, kn = rig["joints"][key][2], rig["joints"][key][3]
            part("cyl", (0.13, 0.42, 0.1), (0, 0, -0.24), trousers, th, name="salvar", segments=16)
            part("ball", (0.115, 1, 1, 0.95), (0, 0, -0.06), trousers, kn, name="salvarknee", segments=14)
        for x in (0.075, -0.075):
            fig.strap("braid", x, 0.17, x * 1.3, 0.54, 0.024, cloth(p["collar"]), torso, 0.02)
        # A curved kilij in place of the straight scabbard.
        for i in range(5):
            part("cyl", (0.02, 0.13), (-0.21, -0.06 - 0.02 * i * i * 0.5, 0.02 - i * 0.1), plain("#2a1a14", 0.5), torso,
                 rot=(-6 * i, 0, 0), name="kilij", segments=8)


def flag_at(side: str, u: float, v: float) -> str:
    """The colour of the nation's flag at (u, v), both 0..1 from the hoist and from below."""
    if side == "prussia":
        if v < 0.13 or v > 0.87:
            return "#1a1a1c"
        x, y = abs(u - 0.5), v - 0.5
        wing = 0.05 < x < 0.24 and -0.08 + x * 0.6 < y < 0.1 + x * 0.75
        body = x < 0.06 and -0.24 < y < 0.24 or x < 0.1 and -0.26 < y < -0.18
        return "#1a1a1c" if wing or body else "#efece2"
    if side == "austria":
        x, y = abs(u - 0.5), v - 0.5
        if x < 0.055 and -0.22 < y < 0.2 or 0.05 < x < 0.2 and -0.06 + x * 0.4 < y < 0.08 + x * 0.7:
            return "#1a1a1c" if v < 0.5 or True else ""
        return "#e2b02e"
    if side == "russia":
        return "#efeee8" if v > 2 / 3 else "#2a4a8c" if v > 1 / 3 else "#b3262b"
    if side == "ottoman":
        du, dv = (u - 0.42) * 1.5, v - 0.5
        moon = math.hypot(du, dv) < 0.29 and math.hypot(du - 0.1, dv) > 0.235
        return "#f4f1e8" if moon or math.hypot(du - 0.36, dv) < 0.085 else "#b3262b"
    raise KeyError(side)


def banner(root, side: str, x, y, top, fw, fh, thick=0.05) -> None:
    """A flag flying to +x from its staff at (x, y), its upper edge at height `top`."""
    nu, nv = 30, 20
    verts, faces, slots = [], [], []
    mats = {}
    mesh = bpy.data.meshes.new("banner")
    for j in range(nv + 1):
        for i in range(nu + 1):
            u, v = i / nu, j / nv
            verts.append((u * fw, math.sin(u * 6.2 + v) * 0.09 * u * fh, (v - 1) * fh))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
            slots.append(flag_at(side, (i + 0.5) / nu, (j + 0.5) / nv))
    mesh.from_pydata(verts, [], faces)
    for poly, c in zip(mesh.polygons, slots):
        if c not in mats:
            mats[c] = len(mats)
            mesh.materials.append(cloth(c, 0.9))
        poly.material_index = mats[c]
    obj = bpy.data.objects.new("banner", mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = root
    obj.location = (x, y, top)
