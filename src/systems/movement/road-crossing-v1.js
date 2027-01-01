'use strict';
// Crossing a road is not marching on it. As soon as its middle touched a road a regiment fell into column
// of fours, and back into line a second later on the far side: everybody ran together and apart again in
// the open field. Where its way runs along the road for no more than a few steps it crosses as it is.
(function installRoadCrossingV1(root) {
  if (!root.NRTS_CONFIG?.fieldworks) return;                                   // the open map only
  if (document.readyState !== 'complete') { addEventListener('load', () => installRoadCrossingV1(root), { once: true }); return; }
  if (root.__ROAD_CROSSING_V1__ || typeof roadAtV064 !== 'function') return;
  const AHEAD = 320, STEP = 20, ENOUGH = 200, BRIDGE = 420, stats = { along: 0, across: 0 };
  const onRoad = roadAtV064;
  // How much of the next stretch of its way lies on a road.
  function roadAhead(reg, m) {
    let x = m.anchorX, y = m.anchorY, left = AHEAD, on = 0, carry = 0;
    for (let i = reg.pathIndex || 0; i < (reg.path?.length || 0) && left > 0; i++) {
      const p = reg.path[i], dx = p.x - x, dy = p.y - y, l = Math.hypot(dx, dy); if (!l) continue;
      let d = STEP - carry; for (; d <= l && left > 0; d += STEP, left -= STEP) if (onRoad(x + dx * d / l, y + dy * d / l)) on += STEP;
      carry = l - (d - STEP); x = p.x; y = p.y;
    }
    return on;
  }
  // Judged once, as its middle comes onto the road, and for as long as it is on it.
  function across(reg, m) {
    if (m.onRoadV1 === undefined) {
      const bridge = reg.crossingTrafficV068?.forcedColumn || WATER_CROSSINGS_V067.some(c => Math.hypot(c.x - m.anchorX, c.y - m.anchorY) < c.length / 2 + BRIDGE);
      m.onRoadV1 = bridge || roadAhead(reg, m) >= ENOUGH ? 'along' : 'across'; stats[m.onRoadV1]++;
    }
    return m.onRoadV1 === 'across';
  }
  roadAtV064 = function roadUnderMarchV1(x, y) {
    const road = onRoad(x, y);
    for (const reg of regiments) {
      const m = reg.marchV063; if (!m || m.anchorX !== x || m.anchorY !== y || reg.destroyed) continue;
      if (!road) { if (m.onRoadV1 !== undefined) m.onRoadV1 = undefined; return false; }
      return !across(reg, m);
    }
    return road;
  };
  const api = Object.freeze({ version: '1.0', roadAhead, stats: () => ({ ...stats }) });
  root.__ROAD_CROSSING_V1__ = api;
  root.NRTS?.subsystems?.register?.('road-crossing-v1', api, { phase: 'movement', legacyBridge: false, responsibility: 'a regiment that only crosses a road stays in its formation' });
})(window);
