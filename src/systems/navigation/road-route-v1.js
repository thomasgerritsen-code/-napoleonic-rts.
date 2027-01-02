'use strict';
// The quickest way of a march, reckoned in time (open map). The older planner knew only the bends
// and junctions of a road: a regiment beside a road, far from a bend, called the detour too large
// and went over the grass. Here it may step onto a road and leave it anywhere, and it does so when
// that is really quicker. On the road the march column of four files takes over by itself.
(function installRoadRouteV1(root) {
  const cfg = root.NRTS_CONFIG?.movement;
  if (!root.NRTS_CONFIG?.fieldworks || root.__ROAD_ROUTE_V1__ || typeof buildRegimentPathV06 !== 'function' || !Array.isArray(root.NRTS_ROAD_NETWORK_V7)) return;
  const STEP = 100, HOP = 260, LEAST = 420, GAIN = .97, SECONDS = 1, BUILT = 90, stats = { asked: 0, road: 0, saved: 0 };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  // The roads as points a short way apart, each knowing its neighbours along the road.
  const nodes = [], known = new Map();
  function node(x, y, road, bend) {
    const key = Math.round(x) + ',' + Math.round(y); let n = known.get(key);
    if (!n) { known.set(key, n = { i: nodes.length, x, y, road, bend, to: [] }); nodes.push(n); }
    n.bend ||= bend; return n;
  }
  for (const road of root.NRTS_ROAD_NETWORK_V7) for (let i = 1; i < (road.points?.length || 0); i++) {
    const a = road.points[i - 1], b = road.points[i], n = Math.max(1, Math.ceil(dist(a, b) / STEP)); let last = node(a.x, a.y, road, true);
    for (let k = 1; k <= n; k++) { const q = node(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n, road, k === n), d = dist(last, q); if (d) { last.to.push({ q, d, road }); q.to.push({ q: last, d, road }); } last = q; }
  }
  // From one road over the grass to another close by.
  for (const a of nodes) for (const b of nodes) if (b.i > a.i && a.road !== b.road && dist(a, b) < HOP && !a.to.some(e => e.q === b)) { const d = dist(a, b); a.to.push({ q: b, d, road: null }); b.to.push({ q: a, d, road: null }); }

  const paceOf = kind => TYPES[kind]?.speed || TYPES.infantry.speed;
  const onRoad = (road, kind) => kind === 'artillery' ? roadSpeedV066(kind, road) / paceOf(kind) : cfg.roadMultipliers[road.roadClass] || cfg.roadMultipliers.secondary;
  // The best of roads for each kind of march.
  const fastest = new Map(), topPace = kind => { let f = fastest.get(kind); if (!f) fastest.set(kind, f = Math.max(...Object.keys(cfg.roadMultipliers).map(roadClass => onRoad({ roadClass }, kind)))); return f; };
  const built = (x, y) => { for (const b of root.__BUILDINGS_AROUND_V1__?.(x, y, 25) || buildings) if (!b.dead && b.type !== 'farm' && Math.abs(x - b.x) < b.w / 2 + 24 && Math.abs(y - b.y) < b.h / 2 + 24) return true; return false; };
  // What a straight line costs, in paces over open grass; a road met on the way counts as road.
  function line(a, b, kind, limit = Infinity) {
    const d = dist(a, b); if (d < 1) return 0;
    const n = Math.max(1, Math.ceil(d / 60)), fast = topPace(kind), ahead = d / n / fast, at = root.NRTS_ROAD_INDEX_V2.segmentAt; let cost = 0;
    // As soon as the rest, were it all the best of roads, would still bring it over the limit, it is out: most are.
    for (let i = 0; i < n; i++) {
      if (cost + (n - i) * ahead > limit + 1e-6) return Infinity;
      const x = a.x + (b.x - a.x) * (i + .5) / n, y = a.y + (b.y - a.y) * (i + .5) / n, hit = at(x, y);
      cost += d / n / (hit ? onRoad(hit.road, kind) : fieldSpeedFactorV066(x, y, kind)); if (!hit && built(x, y)) cost += BUILT;
    }
    // Water last: only for a line that is worth it.
    return segmentCrossesBlockedWaterV067(a.x, a.y, b.x, b.y) ? Infinity : cost;
  }
  function whole(start, path, kind) { let at = start, cost = 0; for (const p of path) { cost += line(at, p, kind); at = p; } return cost; }

  // Cheapest first over the road points; field at both ends. `limit`: what it has to beat.
  function plan(start, goal, kind = 'infantry', limit = line(start, goal, kind)) {
    if (!Number.isFinite(limit)) limit = dist(start, goal) * 1.6;
    const fast = topPace(kind), rest = n => dist(n, goal) / fast;
    // Each point waits under the least it could cost in all; the grass before it is measured only when its turn comes.
    const cost = new Map(), from = new Map(), done = new Set(), open = [];
    const reach = (n, c, back) => { const least = c + rest(n); if (least >= best || c >= (cost.get(n) ?? Infinity)) return; cost.set(n, c); from.set(n, back); open.push({ n, c, least, raw: false }); };
    let best = limit, end = null;
    for (const n of nodes) { const least = dist(start, n) / fast + rest(n); if (least < limit) open.push({ n, least, raw: true }); }
    while (open.length) {
      let k = 0; for (let i = 1; i < open.length; i++) if (open[i].least < open[k].least) k = i;
      const { n, c, least, raw } = open[k]; open[k] = open[open.length - 1]; open.pop(); if (least >= best) break; if (done.has(n)) continue;
      if (raw) { reach(n, line(start, n, kind, Math.min(best - rest(n), cost.get(n) ?? Infinity)), null); continue; }
      done.add(n); const all = c + line(n, goal, kind, best - c); if (all < best) { best = all; end = n; }
      for (const e of n.to) if (!done.has(e.q)) reach(e.q, c + (e.road ? e.d / onRoad(e.road, kind) : line(n, e.q, kind, best - c)), n);
    }
    if (!end) return null;
    const way = []; for (let n = end; n; n = from.get(n)) way.unshift(n);
    return { cost: best, points: way.filter((n, i) => !i || i === way.length - 1 || n.bend || n.road !== way[i - 1].road || n.road !== way[i + 1].road).map(n => ({ x: n.x, y: n.y })) };
  }
  const clear = (a, b) => { if (segmentCrossesBlockedWaterV067(a.x, a.y, b.x, b.y)) return false; const n = Math.ceil(dist(a, b) / 40); for (let i = 1; i < n; i++) if (built(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)) return false; return true; };
  const leg = (a, b) => dist(a, b) < 12 ? [] : clear(a, b) ? [{ x: b.x, y: b.y }] : buildRegimentPathV064ForV065(a, b);

  const base = buildRegimentPathV06;
  buildRegimentPathV06 = function buildQuickestPath(start, goal) {
    const path = base(start, goal), kind = planningGroupKindV065 || 'infantry', far = dist(start, goal);
    if (far < LEAST || !path?.length) return path;
    stats.asked++;
    const pace = paceOf(kind), field = Math.min(line(start, goal, kind), whole(start, path, kind)), found = plan(start, goal, kind, Number.isFinite(field) ? field : undefined);
    if (!found) return path;
    const way = dedupePathV065([...leg(start, found.points[0]), ...found.points, ...leg(found.points[found.points.length - 1], goal)]), cost = whole(start, way, kind);
    if (!(cost <= field * GAIN && (field - cost) / pace > SECONDS)) return path;
    stats.road++; if (Number.isFinite(field)) stats.saved += (field - cost) / pace;
    const s = pathStatsV065(start, way, kind);
    return attachPlanV065(way, { choice: 'road', reason: 'quickest-way', kind, directTime: field / pace, roadTime: cost / pace, chosenTime: cost / pace, detourRatio: s.distance / far, roadShare: s.roadShare, roadDistance: s.roadDistance, roadGraph: true });
  };
  const api = Object.freeze({ version: '1.0', plan, cost: whole, points: nodes.length, stats: () => ({ ...stats }) });
  root.__ROAD_ROUTE_V1__ = api;
  root.NRTS?.subsystems?.register?.('road-route-v1', api, { phase: 'navigation', legacyBridge: false, responsibility: 'a march takes the road wherever that is quicker, stepping on and off it anywhere' });
})(window);
