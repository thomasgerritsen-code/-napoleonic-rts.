// node blender/world.mjs <file>: the island as numbers, for ground.py.
import { writeFileSync } from 'node:fs';
import { createWorld, SIZE, GRID, CELLS, LAKE, RUNWAY, VILLAGE } from '../js/world.mjs';
import { plant } from '../js/foliage.mjs';
const w = createWorld(), round = v => Math.round(v * 100) / 100;
writeFileSync(process.argv[2], JSON.stringify({ SIZE, GRID, CELLS, LAKE, RUNWAY, VILLAGE, H: [...w.H].map(round), forest: [...w.forest].map(round), houses: w.houses, trees: plant(w).map(t => t.map(round)) }));
