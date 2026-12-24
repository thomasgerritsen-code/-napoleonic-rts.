// The island: heights, water, forest density, runway and village.
// Pure logic (no three.js), so the headless tests can fly over it too.
// Units are metres; x = east, z = south, y = up.

export const SIZE = 9000, HALF = SIZE / 2;
export const GRID = 225, STEP = SIZE / GRID;         // height samples every 40 m
export const CELLS = 150, CELL = SIZE / CELLS;       // fire and forest cells of 60 m
export const LAKE = { x: -300, z: 300, a: 950, b: 330, level: 48 };
export const RUNWAY = { x: 300, z: 2750, len: 1300, wid: 44, h: 10 };
export const VILLAGE = { x: -2050, z: 950, r: 250, h: 34 };

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Seeded random numbers: the same mission starts the same way every time.
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function hash(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(xi, yi), hash(xi + 1, yi), u), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}
export function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y); n += a; a *= 0.5; x = x * 2.03 + 17.7; y = y * 2.03 + 9.2; }
  return s / n;
}

function rawHeight(x, z) {
  const r = Math.hypot(x, z * 1.08) / 3900 + (fbm(x / 1100 + 5, z / 1100 + 3, 4) - 0.5) * 0.55;
  const land = smooth(1.02, 0.72, r);
  const ridge = 1 - Math.abs(2 * fbm(x / 1500 + 31, z / 1500 + 11, 5) - 1);
  const north = smooth(1500, -1700, z + x * 0.25);
  let h = -26 + land * (40 + 34 * fbm(x / 420, z / 420, 3));
  h += smooth(0.9, 0.3, r) * (ridge * ridge * ridge * (90 + 430 * north) + 40 * north);

  // The valley of the lake runs on to the west and east, so there is a way out
  // for a plane with a full tank.
  const valley = smooth(900, 250, Math.abs(z - LAKE.z)) * land;
  h = Math.min(h, mix(h, LAKE.level + 14 + (h - 60) * 0.22, valley));

  // Village terrace.
  const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  h = mix(VILLAGE.h, h, smooth(VILLAGE.r, VILLAGE.r + 330, dv));
  // Lake bowl.
  const e = Math.hypot((x - LAKE.x) / LAKE.a, (z - LAKE.z) / LAKE.b);
  if (e < 2.2) h = mix(LAKE.level + Math.max(-14, (e - 1) * 60), h, smooth(1.15, 2.2, e));
  // Airfield plain, long enough at both ends for a relaxed approach.
  const dx = Math.max(0, Math.abs(x - RUNWAY.x) - RUNWAY.len / 2 - 120), dz = Math.max(0, Math.abs(z - RUNWAY.z) - 130);
  return mix(RUNWAY.h, h, smooth(0, 420, Math.hypot(dx, dz)));
}

export function createWorld() {
  const n = GRID + 1, H = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = rawHeight(i * STEP - HALF, j * STEP - HALF);

  const height = (x, z) => {
    const gx = (x + HALF) / STEP, gz = (z + HALF) / STEP;
    if (gx < 0 || gz < 0 || gx >= GRID || gz >= GRID) return -26;
    const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, k = j * n + i;
    // The same two triangles as the drawn mesh, so wheels touch what you see.
    return fx + fz <= 1
      ? H[k] + (H[k + 1] - H[k]) * fx + (H[k + n] - H[k]) * fz
      : H[k + n + 1] + (H[k + n] - H[k + n + 1]) * (1 - fx) + (H[k + 1] - H[k + n + 1]) * (1 - fz);
  };
  const slope = (x, z) => Math.hypot(height(x + 20, z) - height(x - 20, z), height(x, z + 20) - height(x, z - 20)) / 40;
  const inLake = (x, z) => Math.hypot((x - LAKE.x) / LAKE.a, (z - LAKE.z) / LAKE.b) < 1.12;
  const waterLevel = (x, z) => inLake(x, z) ? LAKE.level : 0;
  const onRunway = (x, z, m = 0) => Math.abs(x - RUNWAY.x) < RUNWAY.len / 2 + m && Math.abs(z - RUNWAY.z) < RUNWAY.wid / 2 + m;
  const nearField = (x, z) => Math.abs(x - RUNWAY.x) < RUNWAY.len / 2 + 420 && Math.abs(z - RUNWAY.z) < 130;
  // What a plane at (x, z) would touch: the top of the ground or the water.
  const surface = (x, z) => {
    const h = height(x, z), w = waterLevel(x, z);
    return h < w ? { y: w, water: true } : { y: h, water: false };
  };

  const forest = new Float32Array(CELLS * CELLS), cellH = new Float32Array(CELLS * CELLS);
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    const x = (i + 0.5) * CELL - HALF, z = (j + 0.5) * CELL - HALF, h = height(x, z);
    cellH[j * CELLS + i] = h;
    if (h < 6 || slope(x, z) > 0.85) continue;
    if (inLake(x, z) && h < LAKE.level + 4) continue;
    if (Math.abs(x - RUNWAY.x) < RUNWAY.len / 2 + 330 && Math.abs(z - RUNWAY.z) < 200) continue;
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.r - 40) continue;
    let d = smooth(0.36, 0.5, fbm(x / 520 + 71, z / 520 + 13, 3)) * smooth(400, 300, h);
    // Pine woods come right up to the village.
    d = Math.max(d, 0.75 * smooth(VILLAGE.r + 420, VILLAGE.r + 250, Math.hypot(x - VILLAGE.x, z - VILLAGE.z)) * smooth(-0.1, 0.4, (x - VILLAGE.x) / 300));
    forest[j * CELLS + i] = d < 0.15 ? 0 : d;
  }
  const cellAt = (x, z) => {
    const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL);
    return i < 0 || j < 0 || i >= CELLS || j >= CELLS ? -1 : j * CELLS + i;
  };
  const cellPos = k => ({ x: (k % CELLS + 0.5) * CELL - HALF, z: (Math.floor(k / CELLS) + 0.5) * CELL - HALF });

  const houses = [], rand = rng(7);
  for (let t = 0; houses.length < 24 && t < 3000; t++) {
    const a = rand() * Math.PI * 2, d = 45 + Math.sqrt(rand()) * (VILLAGE.r - 30);
    const x = VILLAGE.x + Math.cos(a) * d, z = VILLAGE.z + Math.sin(a) * d;
    if (height(x, z) < 6 || houses.some(o => Math.hypot(o.x - x, o.z - z) < 40)) continue;
    houses.push({ x, z, y: height(x, z), rot: Math.round(rand() * 4) * Math.PI / 2 + (rand() - 0.5) * 0.5, w: 11 + rand() * 6, d: 9 + rand() * 4, h: 6 + rand() * 4, tone: rand() });
  }
  return { H, n, height, slope, surface, waterLevel, inLake, onRunway, nearField, forest, cellH, cellAt, cellPos, houses };
}
