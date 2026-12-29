'use strict';
// ---------- Battle maps ----------
// The map a battle is fought on, chosen with `?kaart=<id>` (iso view, single player). Everything
// that lies in the land comes from here: roads, river and bridges, woods, hills, villages. The
// first map ("rivierdal") is the one the game grew up with; it stays in the files that made it
// (v06, v066, v067, map-expansion-v7, open-map-v1) and gives null here, so nothing changes for it.
//
// A new map: write it down here, then `node scripts/export-battle-map.js <id> <url>` reads it back
// from the running game, `scripts/render-iso-gamemap.py --map <id>` paints the ground and
// `scripts/export-field-sites.py --map <id>` writes the fields and pastures (docs/kaarten.md).
(function chooseBattleMap(root) {
  const road = (id, name, roadClass, width, points) => ({ id, name, roadClass, width, points });
  const MAPS = {
    bergpas: {
      id: 'bergpas', name: 'De Bergpas', rocky: true,
      river: 'La Combe',
      // From north to south; the bridges stand on points of the river itself.
      riverPoints: [[3500, 0], [3440, 380], [3560, 800], [3710, 1250], [3640, 1700], [3780, 2200], [4050, 2700], [4010, 3200], [4200, 3700], [4420, 4300], [4480, 5000]],
      crossings: [
        { id: 'pont-du-nord', name: 'Pont du Nord', type: 'bridge', material: 'stone', x: 3560, y: 800, angle: 0, length: 270, width: 112 },
        { id: 'pont-du-gue', name: 'Pont du Gué', type: 'bridge', material: 'wood', x: 3640, y: 1700, angle: 0, length: 260, width: 98 },
        { id: 'pont-de-la-combe', name: 'Pont de la Combe', type: 'bridge', material: 'stone', x: 4050, y: 2700, angle: 0, length: 270, width: 118 },
        { id: 'pont-du-moulin', name: 'Pont du Moulin', type: 'bridge', material: 'wood', x: 4200, y: 3700, angle: 0, length: 270, width: 104 }
      ],
      roads: [
        road('route-du-col', 'Grande Route du Col', 'chaussee', 70, [[70, 1010], [740, 1000], [1500, 980], [2300, 1010], [3000, 860], [3350, 800], [3560, 800], [3800, 800], [4400, 1100], [5000, 1480], [5650, 1560], [6300, 1900], [6720, 2650], [7000, 3500], [7160, 4100], [7380, 4190], [7900, 4480]]),
        road('route-du-midi', 'Route du Midi', 'chaussee', 66, [[740, 1000], [900, 1800], [1000, 2600], [1500, 2960], [2300, 3000], [3100, 2800], [3800, 2700], [4050, 2700], [4300, 2700], [5000, 2650], [5700, 2660], [6300, 3000], [7000, 3500]]),
        road('route-des-moulins', 'Route des Moulins', 'secondary', 48, [[1000, 2600], [1050, 3500], [1500, 3950], [2300, 4030], [3200, 3800], [3950, 3700], [4200, 3700], [4450, 3700], [5100, 3850], [5750, 3890], [6500, 4200], [7160, 4100]]),
        road('chemin-du-gue', 'Chemin du Gué', 'secondary', 46, [[3000, 860], [3050, 1300], [3390, 1700], [3640, 1700], [3890, 1700], [4500, 2000], [5000, 2650]]),
        road('rive-ouest', 'Chemin de la Rive', 'secondary', 44, [[3050, 1300], [2980, 2100], [3100, 2800], [3200, 3800]]),
        road('rive-est', 'Chemin des Prés', 'secondary', 44, [[4400, 1100], [4500, 2000], [4300, 2700], [4560, 3200], [4450, 3700]]),
        road('chemin-du-nord', 'Chemin du Nord', 'track', 26, [[1500, 980], [1560, 420], [1250, 110]]),
        road('chemin-des-cretes', 'Chemin des Crêtes', 'track', 26, [[6300, 1900], [6550, 1050], [6350, 300]]),
        road('chemin-de-l-est', 'Chemin de l’Est', 'track', 26, [[6300, 1900], [7050, 1650], [7850, 1750]]),
        road('camp-francais', 'Chemin du Camp français', 'track', 26, [[740, 1000], [625, 1010], [640, 1120]]),
        road('camp-britannique', 'Chemin du Camp britannique', 'track', 26, [[7380, 4190], [7240, 4290]])
      ],
      villages: [
        { name: 'St.-Bernard', x: 1500, y: 980 }, { name: 'Les Deux Ponts', x: 3000, y: 860 }, { name: 'Valmont', x: 4400, y: 1100 },
        { name: 'Saint-Pierre-du-Col', x: 6300, y: 1900 }, { name: 'Ferme des Prés', x: 4500, y: 2000 }, { name: 'La Combe', x: 3100, y: 2800 },
        { name: 'Sainte-Croix', x: 1000, y: 2600 }, { name: 'Bois-de-Montagny', x: 1500, y: 3950 }, { name: 'Basse-Combe', x: 5100, y: 3850 }
      ],
      woods: [
        { x: 1800, y: 1380, w: 660, h: 430 }, { x: 1950, y: 2180, w: 640, h: 420 }, { x: 1700, y: 3280, w: 620, h: 430 }, { x: 480, y: 3980, w: 640, h: 420 },
        { x: 4900, y: 480, w: 640, h: 420 }, { x: 5250, y: 1880, w: 660, h: 440 }, { x: 5350, y: 3080, w: 640, h: 430 }, { x: 6850, y: 560, w: 640, h: 420 }
      ],
      // Two ridges, west and east of the river. Between the tops lie the passes, and the roads.
      hills: [
        { x: 2250, y: 260, rx: 430, ry: 270, height: 17 }, { x: 2280, y: 1720, rx: 400, ry: 330, height: 19 }, { x: 2380, y: 2380, rx: 360, ry: 260, height: 15 },
        { x: 2150, y: 3520, rx: 420, ry: 250, height: 17 }, { x: 2560, y: 4640, rx: 460, ry: 270, height: 15 },
        { x: 5350, y: 560, rx: 460, ry: 330, height: 18 }, { x: 5620, y: 2080, rx: 420, ry: 300, height: 20 },
        { x: 5700, y: 3270, rx: 420, ry: 270, height: 17 }, { x: 5650, y: 4600, rx: 440, ry: 260, height: 15 },
        { x: 7200, y: 800, rx: 460, ry: 300, height: 9 }, { x: 700, y: 4200, rx: 440, ry: 280, height: 9 }
      ],
      // As far from the one headquarters as from the other: before the northern pass, by the great bridge, below the southern one.
      posts: { estate: [4697, 1147], lumber: [3859, 2795], mine: [3135, 4221] },
      berries: [[1200, 1500], [1500, 2350], [3250, 2300], [2850, 3400], [4250, 1500], [4750, 3050], [6500, 2500], [6250, 3700], [6900, 1700]]
    }
  };
  const q = new URLSearchParams(root.location?.search || ''), id = q.get('kaart');
  const chosen = q.get('view') === 'iso' && q.get('mode') !== 'multiplayer' && !q.has('scenario') && !root.__NRTS_SERVER__ && Object.hasOwn(MAPS, id || '') ? MAPS[id] : null;
  const freeze = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };
  root.__BATTLE_MAP__ = chosen ? freeze(chosen) : null;
  root.__BATTLE_MAPS__ = Object.freeze([{ id: 'rivierdal', name: 'Het Rivierdal' }, ...Object.values(MAPS).map(({ id, name }) => ({ id, name }))]);
})(window);
