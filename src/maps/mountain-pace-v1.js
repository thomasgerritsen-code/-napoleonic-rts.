'use strict';
// Mountain maps ("rocky" in battle-maps.js): off the road the steep slopes are hard going for men,
// harder for horses and all but shut to guns. The roads run through the passes between them.
(function installMountainPace(root) {
  const map = root.__BATTLE_MAP__;
  if (!map?.rocky || root.__MOUNTAIN_PACE_V1__) return;
  const PACE = { infantry: .62, worker: .7, cavalry: .42, artillery: .3 }, REACH = 1.55;
  // The slope of a mountain is wider than the top the game knows as its hill.
  const slopes = map.hills.filter(h => h.height >= 14).map(h => ({ x: h.x, y: h.y, rx: h.rx * REACH, ry: h.ry * REACH }));
  const steep = (x, y) => { for (const h of slopes) { const dx = (x - h.x) / h.rx, dy = (y - h.y) / h.ry; if (dx * dx + dy * dy <= 1) return true; } return false; };
  const paceOf = kind => PACE[kind] || PACE.infantry;
  const baseField = fieldSpeedFactorV066, baseUnit = terrainSpeedMultiplierV06;
  fieldSpeedFactorV066 = function fieldSpeedOnSlope(x, y, kind) { const base = baseField(x, y, kind); return steep(x, y) ? Math.min(base, paceOf(kind)) : base; };
  terrainSpeedMultiplierV06 = function unitSpeedOnSlope(u) { const base = baseUnit(u); return base < 1.01 && steep(u.x, u.y) && !roadNetworkAtV066(u.x, u.y) ? Math.min(base, paceOf(u.type)) : base; };

  // A march is planned with the slopes in mind, so it takes the pass when that is quicker.
  const STEP = 50;
  function climb(a, b, kind) {
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / STEP)); let hard = 0;
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t; if (steep(x, y) && !roadNetworkAtV066(x, y)) hard += d / n; }
    return hard && hard * (1 / paceOf(kind) - 1) / Math.max(1, groupTravelSpeedsV065(kind).field);
  }
  const baseStats = pathStatsV065, baseDirect = directFieldReferenceV066;
  pathStatsV065 = function pathStatsOverSlopes(start, points, kind = 'infantry') {
    const stats = baseStats(start, points, kind); let at = start, extra = 0;
    for (const p of points || []) { extra += climb(at, p, kind); at = p; }
    return extra ? { ...stats, time: stats.time + extra } : stats;
  };
  directFieldReferenceV066 = function directOverSlopes(start, goal, kind) { const r = baseDirect(start, goal, kind); return { ...r, time: r.time + climb(start, goal, kind) }; };
  // Guns otherwise go straight across country: here they take the road round a mountain.
  const basePath = buildRegimentPathV06;
  buildRegimentPathV06 = function buildPathRoundMountains(start, goal) {
    const path = basePath(start, goal); if (planningGroupKindV065 !== 'artillery') return path;
    const time = pathStatsV065(start, path, 'artillery').time; if (time <= baseStats(start, path, 'artillery').time * 1.05) return path;
    const road = buildNetworkRoadCandidateV066(start, goal, 'artillery'); if (!road || road.stats.time >= time) return path;
    return attachPlanV065(road.path, { choice: 'road', reason: 'round-the-mountain', kind: 'artillery', directTime: time, roadTime: road.stats.time, chosenTime: road.stats.time,
      detourRatio: road.stats.distance / Math.max(1, Math.hypot(goal.x - start.x, goal.y - start.y)), roadShare: road.stats.roadShare, roadDistance: road.stats.roadDistance });
  };
  root.__MOUNTAIN_PACE_V1__ = Object.freeze({ steep, pace: PACE, slopes });
})(window);
