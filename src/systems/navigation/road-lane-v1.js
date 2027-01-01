'use strict';
// A march along a road keeps to the road. The planner looks for its way over a
// grid of 120 px, so its points lie now on one side of a road, now on the other,
// and a whole regiment swung from verge to verge after them. Where the way runs
// along one road, its points are laid on the middle of that road, bend by bend.
(function installRoadLaneV1(root) {
  if (!root.NRTS_CONFIG?.fieldworks) return;                                   // the open map only
  if (document.readyState !== 'complete') { addEventListener('load', () => installRoadLaneV1(root), { once: true }); return; }
  if (root.__ROAD_LANE_V1__ || typeof orderGroupPathV06 !== 'function' || !Array.isArray(root.NRTS_ROAD_NETWORK_V7)) return;
  const NEAR = .85, LONGER = 1.3, BRIDGE = 190, stats = { routes: 0, points: 0 };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), length = p => p.reduce((s, q, i) => i ? s + dist(q, p[i - 1]) : 0, 0);
  const roads = root.NRTS_ROAD_NETWORK_V7.filter(r => r.points?.length > 1).map(r => { const at = [0]; for (let i = 1; i < r.points.length; i++) at.push(at[i - 1] + dist(r.points[i], r.points[i - 1])); return { points: r.points, reach: (r.width || 60) * NEAR, at }; });
  // Where on the road p lies nearest to its middle: how far along it, and how far off.
  function onto(r, p) {
    let best = { d: Infinity };
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], b = r.points[i], l = r.at[i] - r.at[i - 1]; if (!l) continue;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (l * l))), x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, d = Math.hypot(p.x - x, p.y - y);
      if (d < best.d) best = { d, x, y, s: r.at[i - 1] + l * t };
    }
    return best;
  }
  const byBridge = p => (typeof WATER_CROSSINGS_V067 !== 'undefined' ? WATER_CROSSINGS_V067 : []).some(c => dist(c, p) < BRIDGE);
  function free(a, b) {
    const l = dist(a, b), n = Math.max(1, Math.ceil(l / 40));
    for (let i = 0; i <= n; i++) {
      const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n; if (waterAtV067(x, y)) return false;
      for (const h of root.__BUILDINGS_AROUND_V1__?.(x, y, 27) || buildings) if (!h.dead && h.type !== 'farm' && Math.abs(x - h.x) < h.w / 2 + 26 && Math.abs(y - h.y) < h.h / 2 + 26) return false;
    }
    return true;
  }
  // The points from the first to the last of a run, on the road; null when that is no good way.
  function along(r, run) {
    const a = onto(r, run[0]), b = onto(r, run[run.length - 1]), out = [{ x: a.x, y: a.y }], back = b.s < a.s;
    const mid = r.points.map((p, i) => ({ x: p.x, y: p.y, s: r.at[i] })).filter(p => p.s > Math.min(a.s, b.s) + 1 && p.s < Math.max(a.s, b.s) - 1); if (back) mid.reverse();
    for (const p of mid) out.push({ x: p.x, y: p.y }); out.push({ x: b.x, y: b.y });
    if (length(out) > length(run) * LONGER + 40) return null;
    for (let i = 1; i < out.length; i++) if (!free(out[i - 1], out[i])) return null;
    return out;
  }
  // The last point is where the player sent them: that one stays.
  function lay(path) {
    const plain = p => Object.keys(p).every(k => k === 'x' || k === 'y') && !byBridge(p), end = path.length - 1, out = []; let i = 0, changed = 0;
    while (i < end) {
      let best = null;
      if (plain(path[i])) for (const r of roads) { let j = i; while (j < end && plain(path[j]) && onto(r, path[j]).d <= r.reach) j++; if (j - i >= 2 && (!best || j > best.j)) best = { r, j }; }
      const way = best && along(best.r, path.slice(i, best.j));
      if (way) { out.push(...way); changed += way.length; i = best.j; } else out.push(path[i++]);
    }
    if (!changed) return path;
    stats.routes++; stats.points += changed; out.push(path[end]); return out;
  }
  const base = orderGroupPathV06;
  orderGroupPathV06 = function orderGroupPathOnRoad(reg, ...args) {
    const r = base(reg, ...args);
    if (!reg || reg.destroyed || !Array.isArray(reg.path) || reg.path.length < 2 || reg.pathIndex) return r;
    const m = reg.marchV063?.v064 ? reg.marchV063 : null, men = m ? null : regimentMembers(reg); if (men && !men.length) return r;
    // From where they stand: else the first point could lie behind them.
    const here = m ? { x: m.anchorX, y: m.anchorY } : centroid(men), path = lay([{ x: here.x, y: here.y }, ...reg.path]).slice(1);
    if (stats.last !== stats.routes) { stats.last = stats.routes; reg.path = path; if (m) m.marchFacing = Math.atan2(path[0].y - m.anchorY, path[0].x - m.anchorX); }
    return r;
  };
  const api = Object.freeze({ version: '1.0', lay, stats: () => ({ ...stats }) });
  root.__ROAD_LANE_V1__ = api;
  root.NRTS?.subsystems?.register?.('road-lane-v1', api, { phase: 'navigation', legacyBridge: false, responsibility: 'marches along a road keep to the middle of it' });
})(window);
