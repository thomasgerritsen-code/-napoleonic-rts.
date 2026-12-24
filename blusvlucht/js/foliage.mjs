// Where every tree and shrub stands. Pure logic: the game draws them here and
// blender/ground.py bakes their shadows into the ground from the same list.
import { HALF, CELL, CELLS, VILLAGE, RUNWAY, rng, fbm, smooth } from './world.mjs';

export const KINDS = ['pine', 'cypress', 'oak', 'aleppo', 'dead', 'shrub'];
export const PINE = 0, CYPRESS = 1, OAK = 2, ALEPPO = 3, DEAD = 4, SHRUB = 5;
export const FOREST = 90000, SCRUB = 20000;

// [x, y, z, height, chance 0..1, kind] in a random order, so that the first
// part of the list is a thinner version of the same wood.
export function plant(world) {
  const list = [], rand = rng(5);
  let total = 0; for (const f of world.forest) total += f;
  const free = (x, z, m) => !world.surface(x, z).water && !world.houses.some(h => Math.hypot(h.x - x, h.z - z) < m);
  for (let k = 0; k < CELLS * CELLS; k++) {
    const f = world.forest[k]; if (!f) continue;
    let count = f / total * FOREST; count = Math.floor(count) + (rand() < count % 1 ? 1 : 0);
    const c = world.cellPos(k);
    for (; count > 0; count--) {
      const x = c.x + (rand() - 0.5) * CELL * 1.15, z = c.z + (rand() - 0.5) * CELL * 1.15, r = rand(), y = world.height(x, z), a = rand();
      if (!free(x, z, 14) || world.nearField(x, z) && Math.abs(z - RUNWAY.z) < 60) continue;
      const grove = fbm(x / 260 + 9, z / 260 + 4, 2) + (a - 0.5) * 0.3, high = smooth(120, 260, y);
      const kind = r < 0.05 ? CYPRESS : grove > 0.5 + high * 0.25 ? PINE : a < 0.45 + high * 0.4 ? ALEPPO : OAK;
      list.push([x, y - 0.5, z, (kind === OAK ? 11 : kind === CYPRESS ? 15 : 14) + rand() * 9, r * 7.3 % 1, kind]);
    }
  }
  for (let t = 0; t < SCRUB; t++) {
    const x = (rand() - 0.5) * 2 * HALF, z = (rand() - 0.5) * 2 * HALF, y = world.height(x, z), r = rand(), f = world.forest[world.cellAt(x, z)] || 0;
    if (y < 5 || !free(x, z, 13) || world.slope(x, z) > 0.8 || world.onRunway(x, z, 70) || Math.abs(x - RUNWAY.x) < 760 && z < RUNWAY.z && z > RUNWAY.z - 230 || fbm(x / 190, z / 190, 2) + (f ? 0.2 : 0) < 0.42) continue;
    const home = Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.r + 200;
    // Cypresses and olives between the houses, maquis everywhere else.
    if (home && r < 0.4) list.push([x, y - 0.4, z, r < 0.12 ? 13 + r * 30 : 6 + r * 8, r * 9 % 1, r < 0.12 ? CYPRESS : OAK]);
    else list.push([x, y - 0.3, z, 3 + r * 4, r * 7.3 % 1, SHRUB]);
  }
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
