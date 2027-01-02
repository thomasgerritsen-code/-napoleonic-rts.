'use strict';
// Free spot v1 (open map). A big design needs a lot of open ground, and hardly any place on
// the map is quite clear of a road, a wood or a cottage. Rather than refuse, it slides to
// the nearest place where it does fit, and the drawing shows where that is. An ordinary
// building does the same over a short distance.
(function installFreeSpotV1(root) {
  if (!root.NRTS_CONFIG?.fieldworks || root.__FREE_SPOT_V1__) return;
  // Places are tried on a fixed grid, so that what is known of them serves the next look too.
  const STEP = 40, stats = { asked: 0, tried: 0, moved: 0 }, known = new Map();
  let rings = [], reach = 0;
  function around(max) {
    if (max <= reach) return rings;
    const n = Math.ceil(max / STEP); rings = []; reach = max;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(i, j) * STEP; if (d <= max) rings.push([i, j, d]); }
    return rings.sort((a, b) => a[2] - b[2]);
  }
  // The nearest place to (x, y) within `max` where `why(x, y)` finds nothing in the way, or null.
  function near(key, x, y, max, why, stamp = '') {
    stats.asked++;
    if (!why(x, y)) return { x, y, moved: 0 };
    // What stands on the map now; when that changes, all is looked at afresh.
    const sign = `${stamp}:${buildings.length}:${buildings.reduce((n, b) => n + (b.dead ? 1 : 0), 0)}:${resources.reduce((n, r) => n + ((r.amount ?? 1) > 0 ? 1 : 0), 0)}`;
    let seen = known.get(key); if (!seen || seen.sign !== sign) known.set(key, seen = { sign, at: new Map() });
    const i0 = Math.round(x / STEP), j0 = Math.round(y / STEP); let best = null, bd = max;
    for (const [i, j, d] of around(max)) {
      if (d - STEP > bd) break;
      const px = (i0 + i) * STEP, py = (j0 + j) * STEP, away = Math.hypot(px - x, py - y); if (away >= bd) continue;
      const id = (i0 + i) * 4096 + j0 + j; let bad = seen.at.get(id); if (bad === undefined) { stats.tried++; seen.at.set(id, bad = !!why(px, py)); }
      if (!bad) { best = { x: px, y: py, moved: away }; bd = away; }
    }
    if (best) stats.moved++;
    return best;
  }

  // ---- ordinary buildings: a few steps aside ----
  // A logging camp told to come in the middle of a wood goes out to its edge.
  const ASIDE = 150, aside = type => type === 'lumbercamp' ? 380 : ASIDE, SPECIAL = new Set(['farm', 'mine', 'quarry', 'goldmine']);
  addEventListener('load', () => {
    if (typeof placeBuilding !== 'function') return;
    const base = placeBuilding;
    const placed = function placeBuildingNearby(type, x, y, ...rest) {
      if (BUILDINGS[type] && !SPECIAL.has(type) && x > 90 && y > 90 && x < WORLD.width - 90 && y < WORLD.height - 90 && !validBuildingSpot(type, x, y)) {
        const p = near('building:' + type, x, y, aside(type), (a, b) => !validBuildingSpot(type, a, b), root.__FIELDWORKS_V1__?.works().length);
        if (p) { x = p.x; y = p.y; }
      }
      return base.call(this, type, x, y, ...rest);
    };
    placeBuilding = Object.assign(placed, base);
  }, { once: true });
  root.__FREE_SPOT_V1__ = Object.freeze({ version: '1.1', near, aside, stats: () => ({ ...stats }) });
})(window);
