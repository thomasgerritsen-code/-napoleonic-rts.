'use strict';
// ---------- Sea v1 ----------
// A map with islands (`islands` in battle-maps.js) lies in the sea instead of on a river. The shores are rounded
// once, a grid of distances to the shore is laid over the map, and every question the game asks about water (may one
// stand here, does this step get one's feet wet, is this ground open for a path) is answered from it.
// The ground painting uses the same shores (scripts/export-battle-map.js writes them down).
(function installSea(root) {
  const map = root.__BATTLE_MAP__;
  if (!map?.islands || root.__SEA_V1__) return;
  const CELL = 20, COLS = Math.ceil(WORLD.width / CELL) + 1, ROWS = Math.ceil(WORLD.height / CELL) + 1, WET = 14;
  // Corners cut twice, after a wobble of its own at each: a coast, not a polygon.
  const wobble = (x, y, k) => { const v = Math.sin(x * 12.9898 + y * 78.233 + k * 37.7) * 43758.5453; return (v - Math.floor(v) - .5) * 2; };
  function round(shore) {
    let p = [];
    shore.forEach((a, i) => { const b = shore[(i + 1) % shore.length], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; p.push(a, [mx + wobble(mx, my, 1) * 46, my + wobble(mx, my, 2) * 46]); });
    for (let n = 0; n < 3; n++) p = p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return [[a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]]; });
    return p.map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]);
  }
  const islands = map.islands.map(({ id, shore }) => ({ id, shore: round(shore) }));
  // Distance to the shore in px: exact beside it, stepped outward from there; land above nought, sea below. And whose land.
  const far = new Float32Array(COLS * ROWS).fill(1e9), land = new Uint8Array(COLS * ROWS);
  islands.forEach(({ shore }, n) => {
    for (let j = 0; j < ROWS; j++) {
      const y = j * CELL, cuts = [];
      for (let i = 0, k = shore.length - 1; i < shore.length; k = i++) { const [ax, ay] = shore[k], [bx, by] = shore[i]; if ((ay > y) !== (by > y)) cuts.push(ax + (y - ay) * (bx - ax) / (by - ay)); }
      cuts.sort((a, b) => a - b);
      for (let c = 0; c + 1 < cuts.length; c += 2) for (let i = Math.max(0, Math.ceil(cuts[c] / CELL)); i <= Math.min(COLS - 1, cuts[c + 1] / CELL); i++) land[j * COLS + i] = n + 1;
    }
    for (let i = 0, k = shore.length - 1; i < shore.length; k = i++) {
      const [ax, ay] = shore[k], [bx, by] = shore[i], vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy || 1, R = CELL * 3;
      for (let r = Math.max(0, Math.floor((Math.min(ay, by) - R) / CELL)); r <= Math.min(ROWS - 1, (Math.max(ay, by) + R) / CELL); r++)
        for (let c = Math.max(0, Math.floor((Math.min(ax, bx) - R) / CELL)); c <= Math.min(COLS - 1, (Math.max(ax, bx) + R) / CELL); c++) {
          const x = c * CELL, y = r * CELL, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l)), d = Math.hypot(x - ax - vx * t, y - ay - vy * t);
          if (d < far[r * COLS + c]) far[r * COLS + c] = d;
        }
    }
  });
  const D = CELL * Math.SQRT2, via = (i, j, di, dj, w) => { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < COLS && b < ROWS) { const d = far[b * COLS + a] + w; if (d < far[j * COLS + i]) far[j * COLS + i] = d; } };
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { via(i, j, -1, 0, CELL); via(i, j, 0, -1, CELL); via(i, j, -1, -1, D); via(i, j, 1, -1, D); }
  for (let j = ROWS - 1; j >= 0; j--) for (let i = COLS - 1; i >= 0; i--) { via(i, j, 1, 0, CELL); via(i, j, 0, 1, CELL); via(i, j, 1, 1, D); via(i, j, -1, 1, D); }
  for (let i = 0; i < far.length; i++) if (!land[i]) far[i] = -far[i];
  // How far inland (above nought) or out at sea (below) a place lies.
  function inland(x, y) {
    const fx = Math.max(0, Math.min(COLS - 1.001, x / CELL)), fy = Math.max(0, Math.min(ROWS - 1.001, y / CELL)), i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, o = j * COLS + i;
    return (far[o] * (1 - u) + far[o + 1] * u) * (1 - v) + (far[o + COLS] * (1 - u) + far[o + COLS + 1] * u) * v;
  }
  const wet = (x, y) => inland(x, y) < WET;
  // Number of the island a place is on, or of the nearest one within reach of it; 0 at sea.
  function islandAt(x, y, reach = 80) {
    const i = Math.max(0, Math.min(COLS - 1, Math.round(x / CELL))), j = Math.max(0, Math.min(ROWS - 1, Math.round(y / CELL))); if (land[j * COLS + i]) return land[j * COLS + i];
    const n = Math.ceil(reach / CELL); let best = 0, bd = Infinity;
    for (let b = Math.max(0, j - n); b <= Math.min(ROWS - 1, j + n); b++) for (let a = Math.max(0, i - n); a <= Math.min(COLS - 1, i + n); a++) { const d = (a - i) ** 2 + (b - j) ** 2; if (land[b * COLS + a] && d < bd) { bd = d; best = land[b * COLS + a]; } }
    return best;
  }
  // The way inland from a place: unit vector up the distances.
  function shoreward(x, y) {
    const dx = inland(x + CELL, y) - inland(x - CELL, y), dy = inland(x, y + CELL) - inland(x, y - CELL), l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l };
  }
  // Does the straight way from a to b stay where `keep` holds? Strides as long as the shore is far.
  function clearWay(ax, ay, bx, by, keep) {
    const l = Math.hypot(bx - ax, by - ay); if (!l) return keep(inland(ax, ay)) >= 0;
    for (let s = 0; ; ) { const t = Math.min(1, s / l), room = keep(inland(ax + (bx - ax) * t, ay + (by - ay) * t)); if (room < 0) return false; if (t >= 1) return true; s += Math.max(12, room * .8); }
  }
  const dryWay = (ax, ay, bx, by) => clearWay(ax, ay, bx, by, d => d - WET);

  // ---- the game's own questions about water ----
  // How far the river is, counted from its middle: from the shore half a river further. So nothing is planted, built or laid out in the sea.
  const river = riverHitV067;
  riverHitV067 = function seaHit(x, y) { return { ...river(x, y), distance: Math.max(0, inland(x, y) + RIVER_NAV_HALF_WIDTH_V067) }; };
  waterAtV067 = function waterAtSea(x, y) { return wet(x, y); };
  crossingAtV067 = function noCrossingAtSea() { return null; };
  segmentCrossesBlockedWaterV067 = function segmentCrossesSea(ax, ay, bx, by) { return [ax, ay, bx, by].every(Number.isFinite) && !dryWay(ax, ay, bx, by); };
  segmentWaterCrossingV067 = function segmentSeaCrossing(ax, ay, bx, by) { return dryWay(ax, ay, bx, by) ? null : { crossing: null, blocked: true }; };

  root.__SEA_V1__ = Object.freeze({ version: '1.0', islands, inland, wet, islandAt, shoreward, clearWay, dryWay, WET });
})(window);
