'use strict';
// ---------- Lakes v1 (open map) ----------
// Two lakes on every map with a river, one as far from the French headquarters as the other from the British.
// They are water like the river, but without a bridge: nothing is built or sown in them, fishermen work from
// their banks, troops march round them, and in winter they freeze with the river (river-ice-v1).
// The ground is painted with the same shores (scripts/export-battle-map.js writes them down).
(function installLakes(root) {
  const id = root.__BATTLE_MAP__?.id || 'rivierdal';
  const ALL = {
    rivierdal: [{ name: 'Étang du Moulin', x: 425, y: 1800, rx: 265, ry: 175 }, { name: 'Étang des Joncs', x: 7415, y: 3330, rx: 265, ry: 175 }],
    bergpas: [{ name: 'Lac Noir', x: 400, y: 2080, rx: 260, ry: 210 }, { name: 'Lac Blanc', x: 7555, y: 3150, rx: 260, ry: 210 }]
  };
  if (root.__LAKES_V1__ || root.__SEA_V1__ || !root.NRTS_CONFIG?.larder || !ALL[id] || typeof waterAtV067 !== 'function') return;
  const WET = 8, CELL = 16, MARGIN = 420;
  // Corners cut round, after a wobble of its own at each: a shore, not an ellipse.
  const wobble = n => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
  function outline({ x, y, rx, ry }) {
    let p = Array.from({ length: 11 }, (_, i) => { const a = i / 11 * Math.PI * 2, k = .6 + .62 * wobble(x + i * 7.7); return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]; });
    for (let n = 0; n < 3; n++) p = p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return [[a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]]; });
    return p.map(q => [Math.round(q[0]), Math.round(q[1])]);
  }
  // Round each lake a grid of distances to its shore in px: above nought on dry land, below in the water.
  const lakes = ALL[id].map(l => {
    const shore = outline(l), xs = shore.map(p => p[0]), ys = shore.map(p => p[1]);
    const x0 = Math.min(...xs) - MARGIN, y0 = Math.min(...ys) - MARGIN, cols = Math.ceil((Math.max(...xs) + MARGIN - x0) / CELL) + 1, rows = Math.ceil((Math.max(...ys) + MARGIN - y0) / CELL) + 1, grid = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = x0 + i * CELL, y = y0 + j * CELL; let d = Infinity, inside = false;
      for (let n = 0, k = shore.length - 1; n < shore.length; k = n++) {
        const [ax, ay] = shore[k], [bx, by] = shore[n], vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)));
        d = Math.min(d, Math.hypot(x - ax - vx * t, y - ay - vy * t)); if ((ay > y) !== (by > y) && x < ax + (y - ay) * vx / vy) inside = !inside;
      }
      grid[j * cols + i] = inside ? -d : d;
    }
    return { name: l.name, x: l.x, y: l.y, shore, grid, x0, y0, x1: x0 + (cols - 1.001) * CELL, y1: y0 + (rows - 1.001) * CELL, cols };
  });
  const near = (x, y) => { for (const l of lakes) if (x > l.x0 && x < l.x1 && y > l.y0 && y < l.y1) return l; return null; };
  function depth(l, x, y) {
    const fx = (x - l.x0) / CELL, fy = (y - l.y0) / CELL, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, o = j * l.cols + i, g = l.grid;
    return (g[o] * (1 - u) + g[o + 1] * u) * (1 - v) + (g[o + l.cols] * (1 - u) + g[o + l.cols + 1] * u) * v;
  }
  // How far from the shore of the nearest lake: Infinity when far away, below nought in the water.
  const off = (x, y) => { const l = near(x, y); return l ? depth(l, x, y) : Infinity; };
  const wet = (x, y) => off(x, y) < WET;
  // Does the straight way lead through a lake? Then that lake.
  function across(ax, ay, bx, by) {
    for (const l of lakes) {
      const r = MARGIN - 20; if (Math.max(ax, bx) < l.x0 + r || Math.min(ax, bx) > l.x1 - r || Math.max(ay, by) < l.y0 + r || Math.min(ay, by) > l.y1 - r) continue;
      const len = Math.hypot(bx - ax, by - ay);
      for (let s = 0; ; ) { const t = len ? Math.min(1, s / len) : 1, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, room = x > l.x0 && x < l.x1 && y > l.y0 && y < l.y1 ? depth(l, x, y) - WET : CELL * 2; if (room < 0) return l; if (t >= 1) break; s += Math.max(8, room * .8); }
    }
    return null;
  }
  // The dry place `far` from the shore nearest to a point.
  function ashore(x, y, far) {
    const l = near(x, y); if (!l) return { x, y };
    for (let i = 0; i < 60; i++) {
      const d = depth(l, x, y); if (d >= far) break;
      let dx = depth(l, x + CELL, y) - depth(l, x - CELL, y), dy = depth(l, x, y + CELL) - depth(l, x, y - CELL), n = Math.hypot(dx, dy); if (n < 1) { dx = x - l.x || 1; dy = y - l.y; n = Math.hypot(dx, dy); }
      const s = Math.max(4, Math.min(24, far - d)); x += dx / n * s; y += dy / n * s;
      if (x < 40 || x > WORLD.width - 40) { x = Math.max(40, Math.min(WORLD.width - 40, x)); y += (y < l.y ? -1 : 1) * s; }      // between lake and map's edge: along it
    }
    return { x, y };
  }

  // ---- the game's own questions about water ----
  const river = riverHitV067, half = RIVER_NAV_HALF_WIDTH_V067;
  riverHitV067 = function riverOrLakeHit(x, y) { const hit = river(x, y), d = off(x, y); return d + half < (hit?.distance ?? Infinity) ? { ...hit, distance: Math.max(0, d + half) } : hit; };
  const water = waterAtV067, blocked = segmentCrossesBlockedWaterV067, segment = segmentWaterCrossingV067;
  waterAtV067 = function waterOrLakeAt(x, y) { return wet(x, y) || water(x, y); };
  segmentCrossesBlockedWaterV067 = function segmentCrossesRiverOrLake(ax, ay, bx, by) { return blocked(ax, ay, bx, by) || [ax, ay, bx, by].every(Number.isFinite) && !!across(ax, ay, bx, by); };
  segmentWaterCrossingV067 = function segmentRiverOrLake(ax, ay, bx, by) { const hit = segment(ax, ay, bx, by); return across(ax, ay, bx, by) ? { crossing: hit?.crossing || null, blocked: true } : hit; };

  const ice = () => !!root.__RIVER_ICE_V1__?.bears(), stats = { round: 0, moved: 0 };
  addEventListener('load', () => {
    // Whoever walks on his own goes round: along the shore, the shorter way about.
    const baseMove = moveToward;
    moveToward = function moveRoundLake(u, tx, ty, dt, speed = TYPES[u.type].speed) {
      if (!near(u.x, u.y) || ice()) return baseMove(u, tx, ty, dt, speed);
      const l = across(u.x, u.y, tx, ty); if (!l) { u.lakeWay = 0; return baseMove(u, tx, ty, dt, speed); }
      const d = depth(l, u.x, u.y);
      if (d < WET + 3) { const p = ashore(u.x, u.y, WET + 6); u.x += (p.x - u.x) * Math.min(1, dt * 3); u.y += (p.y - u.y) * Math.min(1, dt * 3); }
      if (depth(l, Math.max(l.x0, Math.min(l.x1, tx)), Math.max(l.y0, Math.min(l.y1, ty))) < WET) { const p = ashore(tx, ty, WET + 14); if (Math.hypot(p.x - u.x, p.y - u.y) < 14) return baseMove(u, u.x, u.y, dt, speed); tx = p.x; ty = p.y; if (!across(u.x, u.y, tx, ty)) return baseMove(u, tx, ty, dt, speed); }
      if (!u.lakeWay) u.lakeWay = (u.x - l.x) * (ty - l.y) - (u.y - l.y) * (tx - l.x) >= 0 ? 1 : -1;
      const a = Math.atan2(u.y - l.y, u.x - l.x), p = ashore(u.x + Math.cos(a + u.lakeWay * Math.PI / 2) * 60, u.y + Math.sin(a + u.lakeWay * Math.PI / 2) * 60, 24);
      stats.round++; baseMove(u, p.x, p.y, dt, speed); return false;
    };
    // A regiment sent into a lake, or close beside it, draws up on the bank.
    const baseOrder = orderGroupPathV06;
    orderGroupPathV06 = Object.assign(function orderBesideLake(reg, x, y, ...rest) { if (off(x, y) < 70) { ({ x, y } = ashore(x, y, 70)); stats.moved++; } return baseOrder(reg, x, y, ...rest); }, baseOrder);
    const baseIssue = issueMoveWithFacingV06;
    issueMoveWithFacingV06 = function issueBesideLake(x, y, ...rest) { if (off(x, y) < WET + 16) ({ x, y } = ashore(x, y, WET + 20)); return baseIssue(x, y, ...rest); };
  }, { once: true });

  root.__LAKES_V1__ = Object.freeze({ version: '1.0', lakes: Object.freeze(lakes.map(l => Object.freeze({ name: l.name, x: l.x, y: l.y, shore: l.shore }))), off, wet, across, ashore, river, stats: () => ({ ...stats }) });
})(window);
