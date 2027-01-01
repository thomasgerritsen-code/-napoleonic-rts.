'use strict';
// No doubling back. The planner looks for its way over a grid of 120 px, so the last square before the
// goal often lay beyond it, and half of all regiments marched past their place and turned about to it.
// A point where the way turns so sharply is left out when the way without it is open.
(function installRouteTidyV1(root) {
  if (!root.NRTS_CONFIG?.fieldworks) return;                                   // the open map only
  if (document.readyState !== 'complete') { addEventListener('load', () => installRouteTidyV1(root), { once: true }); return; }
  if (root.__ROUTE_TIDY_V1__ || typeof orderGroupPathV06 !== 'function' || typeof segmentCrossesBlockedWaterV067 !== 'function') return;
  const SHARP = 1.05, NEAR = 200, BRIDGE = 190, stats = { routes: 0, dropped: 0 };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const turn = (a, b, c) => { const d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
  // The points of a bridge are laid out with care, and so are those that carry a mark of their own.
  const plain = p => Object.keys(p).every(k => k === 'x' || k === 'y') && !WATER_CROSSINGS_V067.some(c => dist(c, p) < c.length / 2 + BRIDGE);
  // Does the line from a to b touch the box of half sizes w and h round (x, y)?
  function crossesBox(a, b, x, y, w, h) {
    let t0 = 0, t1 = 1;
    for (const [p, d, half] of [[a.x - x, b.x - a.x, w], [a.y - y, b.y - a.y, h]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(p) > half) return false; continue; }
      const u = (-half - p) / d, v = (half - p) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    }
    return t0 <= t1;
  }
  function open(a, b, kind, side) {
    if (segmentCrossesBlockedWaterV067(a.x, a.y, b.x, b.y)) return false;
    // Houses and walls of a fort are no buildings of the list below, and the way round them is laid out with care.
    if (root.__FORTRESS_V1__?.forts().some(f => crossesBox(a, b, f.x, f.y, root.__FORTRESS_V1__.size.A, root.__FORTRESS_V1__.size.B))) return false;
    if (side && root.__SOLID_WALLS_V1__?.barred({ side }, a, b)) return false;
    if (root.__VILLAGE_NAVIGATION_V7__?.pathClear?.(a, [b], kind) === false) return false;
    const n = Math.max(1, Math.ceil(dist(a, b) / 40));
    for (let i = 1; i < n; i++) {
      const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n;
      for (const h of root.__BUILDINGS_AROUND_V1__?.(x, y, 27) || buildings) if (!h.dead && h.type !== 'farm' && Math.abs(x - h.x) < h.w / 2 + 26 && Math.abs(y - h.y) < h.h / 2 + 26) return false;
    }
    return true;
  }
  // From `here` over `path`; the last point is the goal and stays. Only near by: a far point may be
  // there for the sake of the ground in between.
  function tidy(here, path, kind, side = null) {
    const way = [here, ...path];
    for (let i = way.length - 2; i > 0; i--) {
      const a = way[i - 1], b = way[i], c = way[i + 1]; if (!b || !c || !plain(b)) continue;
      if (Math.min(dist(a, b), dist(b, c)) > NEAR || turn(a, b, c) < SHARP || !open(a, c, kind, side)) continue;
      way.splice(i, 1); i = Math.min(way.length - 1, i + 1);                    // the next turn may have become a sharp one
    }
    return way.slice(1);
  }
  const base = orderGroupPathV06;
  orderGroupPathV06 = function orderGroupPathTidy(reg, ...args) {
    const r = base(reg, ...args);
    if (!reg || reg.destroyed || !Array.isArray(reg.path) || reg.path.length < 2 || reg.pathIndex) return r;
    const m = reg.marchV063?.v064 ? reg.marchV063 : null, men = m ? null : regimentMembers(reg); if (men && !men.length) return r;
    const here = m ? { x: m.anchorX, y: m.anchorY } : centroid(men), kind = groupKindV06(reg), path = tidy(here, reg.path, kind, reg.side);
    if (path.length === reg.path.length) return r;
    stats.routes++; stats.dropped += reg.path.length - path.length; reg.path = path;
    if (m) m.marchFacing = Math.atan2(path[0].y - here.y, path[0].x - here.x);
    else if (kind === 'artillery' && typeof setGroupWaypointV06 === 'function') setGroupWaypointV06(reg);
    return r;
  };
  const api = Object.freeze({ version: '1.0', tidy, stats: () => ({ ...stats }) });
  root.__ROUTE_TIDY_V1__ = api;
  root.NRTS?.subsystems?.register?.('route-tidy-v1', api, { phase: 'navigation', legacyBridge: false, responsibility: 'a march does not overshoot its goal and turn about' });
})(window);
