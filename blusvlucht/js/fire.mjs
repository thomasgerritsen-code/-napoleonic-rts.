// The forest fire: a grid of cells that catch, burn and burn out.
// Wind, slope, fuel and water decide where it goes. Pure logic, seeded.
import { CELLS, CELL, clamp, rng } from './world.mjs';

export const BURN_TIME = 150;          // seconds a cell feeds the fire
const LITRES_TO_KILL = 130;            // water that puts out a fully burning cell
const LAST = 2;                        // this many cells smoulder on until water puts them out
const TICK = 0.5;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export function createFire(world, { wind, spread = 1, spotting = 0, seed = 1 }) {
  const n = CELLS * CELLS, rand = rng(seed);
  const heat = new Float32Array(n), burnt = new Float32Array(n), wet = new Float32Array(n);
  const burning = new Set();
  let clock = 0, version = 0, trees = 0;
  for (const f of world.forest) trees += f;
  const speed = Math.hypot(wind.x, wind.z), wx = speed ? wind.x / speed : 0, wz = speed ? wind.z / speed : 0;

  function ignite(k, h = 0.12) {
    if (k < 0 || burning.has(k) || burnt[k] > 0.85 || world.forest[k] <= 0) return false;
    heat[k] = h; burning.add(k); return true;
  }
  // Starts a fire of `count` cells around the forest nearest to (x, z).
  function start(x, z, count) {
    const near = [];
    for (let k = 0; k < n; k++) if (world.forest[k] > 0.35) { const p = world.cellPos(k); near.push([Math.hypot(p.x - x, p.z - z), k]); }
    near.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < count && i < near.length; i++) ignite(near[i][1], 0.5 + rand() * 0.4);
  }

  function tick() {
    for (const k of [...burning]) {
      const fuel = world.forest[k];
      if (burning.size > LAST || burnt[k] < 0.7) burnt[k] = Math.min(1, burnt[k] + TICK / BURN_TIME);
      const target = burnt[k] < 0.75 ? 0.45 + 0.55 * fuel : (1 - burnt[k]) * 4 * (0.45 + 0.55 * fuel);
      heat[k] += clamp(target - heat[k], -0.05, 0.035 * (1 - wet[k]));
      if (burnt[k] >= 1 || (heat[k] <= 0.04 && burning.size > LAST)) { heat[k] = 0; burning.delete(k); continue; }
      if (heat[k] < 0.4) continue;
      const i = k % CELLS, j = (k - i) / CELLS;
      for (const [dx, dz] of AROUND) {
        const a = i + dx, b = j + dz;
        if (a < 0 || b < 0 || a >= CELLS || b >= CELLS) continue;
        const m = b * CELLS + a, len = dx && dz ? 1.414 : 1;
        if (world.forest[m] <= 0 || burning.has(m) || burnt[m] > 0.85) continue;
        const along = (dx * wx + dz * wz) / len;
        const up = clamp((world.cellH[m] - world.cellH[k]) / (CELL * len), -0.5, 0.8);
        const rate = 0.0032 * spread * world.forest[m] * heat[k] * (1 - wet[m]) * (1 - wet[m])
          * Math.exp(along * speed * 0.14 + up * 1.2) / len;
        if (rand() < rate * TICK) ignite(m);
      }
      // Glowing embers on a strong wind start a new fire further on.
      if (spotting && rand() < spotting * heat[k] * TICK) {
        const p = world.cellPos(k), d = 250 + rand() * 350, s = (rand() - 0.5) * 200;
        const m = world.cellAt(p.x + wx * d - wz * s, p.z + wz * d + wx * s);
        if (m >= 0 && wet[m] < 0.3) ignite(m);
      }
    }
    for (let k = 0; k < n; k++) if (wet[k] > 0) wet[k] = Math.max(0, wet[k] - TICK / 200);
    version++;
  }

  // Water on the ground around (x, z). Returns the litres that hit burning forest.
  function douse(x, z, litres, radius) {
    let total = 0, hit = 0; const list = [];
    const r = Math.ceil(radius / CELL), ci = Math.floor((x + CELLS * CELL / 2) / CELL), cj = Math.floor((z + CELLS * CELL / 2) / CELL);
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (i < 0 || j < 0 || i >= CELLS || j >= CELLS) continue;
      const k = j * CELLS + i, p = world.cellPos(k), d = Math.hypot(p.x - x, p.z - z), w = Math.exp(-2 * (d / radius) ** 2);
      if (w > 0.05) { list.push([k, w]); total += w; }
    }
    for (const [k, w] of list) {
      const l = litres * w / total;
      wet[k] = Math.min(1, wet[k] + l / 120);
      if (!burning.has(k)) continue;
      hit += l; heat[k] -= l / LITRES_TO_KILL;
      if (heat[k] <= 0.05) { heat[k] = 0; burning.delete(k); api.extinguished++; }
    }
    version++;
    return hit;
  }

  const api = {
    heat, burnt, wet, burning, trees, extinguished: 0, start, ignite, douse,
    get version() { return version; },
    step(dt) { clock += dt; while (clock >= TICK) { clock -= TICK; tick(); } },
    lostTrees() { let s = 0; for (let k = 0; k < n; k++) if (burnt[k]) s += burnt[k] * world.forest[k]; return s; },
    heatNear(x, z, r) {
      let s = 0;
      for (const k of burning) { const p = world.cellPos(k), d = Math.hypot(p.x - x, p.z - z); if (d < r) s += heat[k] * (1 - d / r); }
      return s;
    },
    nearest(x, z) {
      let best = null, bd = Infinity;
      for (const k of burning) { const p = world.cellPos(k), d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = { ...p, k, d }; } }
      return best;
    }
  };
  return api;
}
