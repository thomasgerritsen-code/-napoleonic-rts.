'use strict';
// ---------- Battle maps ----------
// The map a battle is fought on, chosen with `?kaart=<id>` (iso view; online the maps with `online`). Everything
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
      id: 'bergpas', name: 'De Bergpas', rocky: true, online: true,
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
    },
    // No river here but the sea. The river of the older files lies far off the map, with one bridge nobody
    // reaches; src/maps/sea-v1.js lays the water round the islands. The west and the east island are each other's
    // mirror image, and so are the three islets between them, with a post each: nobody walks there.
    eilanden: {
      id: 'eilanden', name: 'De Eilanden', online: true, sea: true, seed: 1805,      // of the fields: as much corn by the one headquarters as by the other
      river: 'La Manche',
      riverPoints: [[-6000, 0], [-6000, 2500], [-6000, 5000]],
      crossings: [{ id: 'hors-carte', name: 'Hors carte', type: 'bridge', material: 'stone', x: -6000, y: 2500, angle: 0, length: 270, width: 112 }],
      islands: (() => {
        const west = [[170, 430], [540, 190], [1080, 150], [1620, 270], [2120, 210], [2540, 470], [2660, 900], [2490, 1350], [2590, 1800], [2800, 2250], [2640, 2760], [2230, 3060], [2060, 3520], [1650, 3870], [1070, 3920], [570, 3680], [330, 3200], [420, 2700], [220, 2200], [130, 1600], [200, 1000]];
        const north = [[3500, 640], [3640, 380], [3940, 270], [4260, 330], [4470, 560], [4440, 860], [4210, 1080], [3870, 1110], [3590, 940]];
        const middle = [[3520, 2430], [3700, 2150], [4020, 2070], [4330, 2190], [4480, 2570], [4300, 2850], [3980, 2930], [3670, 2810]];
        const mirror = shore => shore.map(([x, y]) => [8000 - x, 5000 - y]);
        return [{ id: 'west', shore: west }, { id: 'east', shore: mirror(west) }, { id: 'north', shore: north }, { id: 'south', shore: mirror(north) }, { id: 'middle', shore: middle }];
      })(),
      roads: [
        road('grande-rue', 'Route Impériale', 'chaussee', 68, [[330, 1010], [740, 1000], [1200, 1040], [1750, 960], [2430, 900]]),
        road('route-du-sud', 'Route du Sud', 'chaussee', 64, [[1200, 1040], [1150, 1700], [1250, 2350], [1180, 2950], [1300, 3600]]),
        road('route-du-port', 'Route du Port', 'secondary', 46, [[1250, 2350], [1800, 2300], [2560, 2290]]),
        road('chemin-des-falaises', 'Chemin des Falaises', 'secondary', 44, [[1750, 960], [1900, 1600], [1800, 2300], [1700, 2980], [1300, 3600]]),
        road('camp-francais', 'Chemin du Camp', 'track', 26, [[740, 1000], [600, 1080], [560, 1500], [620, 2050], [1250, 2350]]),
        road('kings-road', 'King’s Road', 'chaussee', 68, [[7670, 3990], [7260, 4000], [6800, 3960], [6250, 4040], [5570, 4100]]),
        road('north-road', 'North Road', 'chaussee', 64, [[6800, 3960], [6850, 3300], [6750, 2650], [6820, 2050], [6700, 1400]]),
        road('harbour-road', 'Harbour Road', 'secondary', 46, [[6750, 2650], [6200, 2700], [5440, 2710]]),
        road('cliff-road', 'Cliff Road', 'secondary', 44, [[6250, 4040], [6100, 3400], [6200, 2700], [6300, 2020], [6700, 1400]]),
        road('camp-britannique', 'Camp Lane', 'track', 26, [[7260, 4000], [7400, 3920], [7440, 3500], [7380, 2950], [6750, 2650]]),
        road('sentier-nord', 'Sentier du Phare', 'track', 26, [[3680, 700], [3960, 640], [4280, 640]]),
        road('sentier-milieu', 'Sentier des Pêcheurs', 'track', 26, [[3680, 2480], [4000, 2560], [4320, 2520]]),
        road('sentier-sud', 'Sentier des Dunes', 'track', 26, [[4320, 4300], [4040, 4360], [3720, 4360]])
      ],
      villages: [
        { name: 'Saint-Malo', x: 1200, y: 1040 }, { name: 'Port-Louis', x: 1800, y: 2300 }, { name: 'Sainte-Anne', x: 1300, y: 3600 },
        { name: 'Portsea', x: 6800, y: 3960 }, { name: 'Ramsgate', x: 6200, y: 2700 }, { name: 'Kingsbay', x: 6700, y: 1400 },
        { name: 'Île aux Pêcheurs', x: 4000, y: 2560 }
      ],
      woods: [
        { x: 1450, y: 330, w: 560, h: 380 }, { x: 640, y: 2380, w: 460, h: 420 }, { x: 1930, y: 2500, w: 420, h: 330 }, { x: 1950, y: 1150, w: 420, h: 380 },
        { x: 5990, y: 4290, w: 560, h: 380 }, { x: 6900, y: 2200, w: 460, h: 420 }, { x: 5650, y: 2170, w: 420, h: 330 }, { x: 5630, y: 3470, w: 420, h: 380 }
      ],
      hills: [
        { x: 1500, y: 1500, rx: 240, ry: 170, height: 9 }, { x: 900, y: 3250, rx: 260, ry: 180, height: 10 }, { x: 2230, y: 1950, rx: 190, ry: 140, height: 8 },
        { x: 6500, y: 3500, rx: 240, ry: 170, height: 9 }, { x: 7100, y: 1750, rx: 260, ry: 180, height: 10 }, { x: 5770, y: 3050, rx: 190, ry: 140, height: 8 }
      ],
      posts: { estate: [3990, 760], lumber: [4000, 2400], mine: [4010, 4240] },
      berries: [[900, 1650], [1500, 2650], [2150, 700], [7100, 3350], [6500, 2350], [5850, 4300]]
    }
  };
  const q = new URLSearchParams(root.location?.search || ''), id = q.get('kaart');
  const map = q.get('view') === 'iso' && !q.has('scenario') && Object.hasOwn(MAPS, id || '') ? MAPS[id] : null;
  const chosen = map && (map.online || !(root.__NRTS_LOBBY_ONLY__ || root.__NRTS_SERVER__)) ? map : null;
  const freeze = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };
  root.__BATTLE_MAP__ = chosen ? freeze(chosen) : null;
  root.__BATTLE_MAPS__ = Object.freeze([{ id: 'rivierdal', name: 'Het Rivierdal', online: true }, ...Object.values(MAPS).map(({ id, name, online }) => ({ id, name, online: !!online }))]);
})(window);
