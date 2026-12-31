'use strict';
// A last look at every planned route. About one in a hundred had a leg straight through the river
// (two squares of the coarse map that touch at a corner, a bridge the route was not laid over): the
// regiment stopped at the water, and planning again gave the same route. Such a leg is replaced by
// the way over land or a bridge, found on a fine net round that leg only.
(function installDryRouteV1(root) {
  if (!root.NRTS_CONFIG?.fieldworks) return;    // the open map only
  if (document.readyState !== 'complete') { addEventListener('load', () => installDryRouteV1(root), { once: true }); return; }
  if (root.__DRY_ROUTE_V1__ || typeof orderGroupPathV06 !== 'function' || typeof segmentCrossesBlockedWaterV067 !== 'function') return;
  const NET = 40, MOST = 2600, stats = { looked: 0, wet: 0, mended: 0, failed: 0, freed: 0, ashore: 0 };
  const wet = (a, b) => segmentCrossesBlockedWaterV067(a.x, a.y, b.x, b.y), far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // A* over points NET apart, from a to b; null when there is no way within `room` of the leg.
  function way(a, b, room) {
    const x0 = Math.max(30, Math.min(a.x, b.x) - room), y0 = Math.max(30, Math.min(a.y, b.y) - room), x1 = Math.min(WORLD.width - 30, Math.max(a.x, b.x) + room), y1 = Math.min(WORLD.height - 30, Math.max(a.y, b.y) + room);
    const w = Math.floor((x1 - x0) / NET) + 1, h = Math.floor((y1 - y0) / NET) + 1, at = i => ({ x: x0 + i % w * NET, y: y0 + Math.floor(i / w) * NET });
    const cost = new Map(), from = new Map(), done = new Set(), dry = new Map(), isDry = i => { let v = dry.get(i); if (v === undefined) { const p = at(i); v = !waterAtV067(p.x, p.y); dry.set(i, v); } return v; };
    const heap = [], push = (i, f) => { let k = heap.push([f, i]) - 1; while (k) { const q = k - 1 >> 1; if (heap[q][0] <= heap[k][0]) break; [heap[q], heap[k]] = [heap[k], heap[q]]; k = q; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let k = 0; ;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[k], heap[c]] = [heap[c], heap[k]]; k = c; } } return top[1]; };
    const cx = Math.round((a.x - x0) / NET), cy = Math.round((a.y - y0) / NET);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= w || y >= h) continue; const i = y * w + x, p = at(i); if (isDry(i) && !wet(a, p)) { cost.set(i, far(a, p)); push(i, far(a, p) + far(p, b)); } }
    let seen = 0;
    while (heap.length && seen < MOST) {
      const i = pop(); if (done.has(i)) continue; done.add(i); seen++; const p = at(i);
      if (far(p, b) < NET * 1.5 && !wet(p, b)) { const out = []; for (let k = i; k !== undefined; k = from.get(k)) out.unshift(at(k)); return out; }
      const x = i % w, y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy || x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h) continue;
        const k = (y + dy) * w + x + dx; if (done.has(k) || !isDry(k)) continue; const q = at(k); if (wet(p, q)) continue;
        const c = cost.get(i) + far(p, q); if (c < (cost.get(k) ?? Infinity)) { cost.set(k, c); from.set(k, i); push(k, c + far(q, b)); }
      }
    }
    return null;
  }
  // Over a bridge along its middle; elsewhere only the corners that matter.
  function tidy(a, net, b) {
    const deck = p => WATER_CROSSINGS_V067.find(c => { const q = crossingLocalV068(c, p.x, p.y); return Math.abs(q.along) < c.length / 2 && Math.abs(q.perp) < c.width / 2; });
    const points = []; let on = null;
    for (const p of net) {
      const c = deck(p); if (!c) { on = null; points.push(p); continue; } if (c === on) continue; on = c;
      const last = points.length ? points[points.length - 1] : a, side = crossingLocalV068(c, last.x, last.y).along >= 0 ? 1 : -1, k = root.NRTS_NAVIGATION_V2?.bridgeCorridor?.(c.id, side);
      if (k) for (const q of [k.approach, k.entry, k.exit, k.clear]) points.push({ x: q.x, y: q.y, keep: true }); else points.push({ ...p, keep: true });
    }
    const out = []; let here = a;
    for (let i = 0; i < points.length;) {
      let j = i; while (!points[j].keep && j + 1 < points.length && !wet(here, points[j + 1])) j++;
      out.push(here = { x: points[j].x, y: points[j].y }); i = j + 1;
    }
    const all = [a, ...out, b]; return all.some((p, i) => i && wet(all[i - 1], p)) ? net : out;
  }
  function mend(start, path) {
    const out = []; let here = start, changed = false;
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      if (!wet(here, p) || waterAtV067(here.x, here.y)) { out.push(p); here = p; continue; }
      // To the first point after it that lies on dry land.
      let j = i; while (j < path.length - 1 && waterAtV067(path[j].x, path[j].y)) j++;
      const goal = path[j]; if (waterAtV067(goal.x, goal.y)) return null;
      const net = way(here, goal, 260) || way(here, goal, 800); if (!net) return null;
      out.push(...tidy(here, net, goal), goal); here = goal; i = j; changed = true;
    }
    return changed ? out : null;
  }

  const base = orderGroupPathV06;
  orderGroupPathV06 = Object.assign(function orderGroupPathDry(reg, ...args) {
    const r = base(reg, ...args);
    if (!reg || reg.destroyed || !reg.path?.length) return r;
    const men = regimentMembers(reg); if (!men.length) return r; stats.looked++;
    const start = centroid(men); let here = start, bad = false;
    for (const p of reg.path) { if (wet(here, p)) { bad = true; break; } here = p; }
    if (!bad || waterAtV067(start.x, start.y)) return r;
    stats.wet++; const path = mend(start, reg.path); if (!path) { stats.failed++; return r; }
    reg.path = path; reg.pathIndex = 0; stats.mended++;
    if (typeof routeCrossingsForPathV067 === 'function') reg.routeCrossingsV067 = routeCrossingsForPathV067(start, path);
    root.NRTS_BRIDGE_ROUTE_RESOLVER_V2?.reseed?.(reg);
    if (groupKindV06(reg) === 'artillery' && typeof setGroupWaypointV06 === 'function') setGroupWaypointV06(reg);
    return r;
  }, base);

  // On the march a regiment can still be pushed into the corner beside a bridge, with water between
  // it and the next point of its route. Standing still like that for three seconds it gets a way round.
  // (The older recovery only put the same two points before its route, again and again.)
  const stood = new WeakMap(); let next = 0;
  function straight(path) {   // without the loops: a point that comes back later is where the route goes on
    const out = []; for (let i = 0; i < path.length; i++) { let j = i; for (let k = path.length - 1; k > i; k--) if (far(path[i], path[k]) < 4) { j = k; break; } out.push(path[j]); i = j; } return out;
  }
  // A gun swings wide and can end with a wheel over the edge of the bank, where no step is allowed
  // any more: it is put back on the nearest dry spot.
  function ashore(gun) {
    for (let r = 4; r <= 90; r += 4) for (let k = 0; k < 16; k++) {
      const x = gun.x + Math.cos(k * Math.PI / 8) * r, y = gun.y + Math.sin(k * Math.PI / 8) * r; if (waterAtV067(x, y)) continue;
      gun.x = x; gun.y = y; stats.ashore++; return;
    }
  }
  // Against the rail of a bridge, bound for a point aslant: to the middle of the deck and straight off it first.
  function offDeck(reg, here, rest) {
    if (reg.artilleryBridgeHoldV068) return false;
    const c = WATER_CROSSINGS_V067.find(b => { const q = crossingLocalV068(b, here.x, here.y); return b.type === 'bridge' && Math.abs(q.along) < b.length / 2 + 20 && Math.abs(q.perp) < b.width / 2 + 6; }); if (!c) return false;
    const q = crossingLocalV068(c, here.x, here.y), info = reg.crossingTrafficV068, side = info?.crossingId === c.id ? -info.initialSide : Math.sign(crossingLocalV068(c, rest[0].x, rest[0].y).along) || 1, end = side * (c.length / 2 + 105);   // it turns some 60 before a point
    const out = crossingPointV068(c, end, 0), turn = crossingPointV068(c, end - side * 60, 0), on = side * q.along < c.length / 2 - 10 ? [crossingPointV068(c, q.along + side * 8, 0)] : [], path = mend(turn, rest) || rest;
    reg.path = [...on, out, ...path].map(p => ({ x: p.x, y: p.y })); reg.pathIndex = 0; stats.freed++; setGroupWaypointV06(reg); return true;
  }
  function free(reg) {
    const m = reg.marchV063, gun = reg.path?.length && groupKindV06(reg) === 'artillery' ? regimentMembers(reg).find(u => u.type === 'artillery') : null;
    if (!gun && (!m?.v064 || !reg.path?.length || !Number.isFinite(m.anchorX))) { stood.delete(reg); return; }
    if (gun && waterAtV067(gun.x, gun.y)) ashore(gun);
    const here = gun ? { x: gun.x, y: gun.y } : { x: m.anchorX, y: m.anchorY }, was = stood.get(reg);
    if (!was || elapsed < was.at || far(was, here) > 6) { stood.set(reg, { ...here, at: elapsed }); return; }
    if (elapsed - was.at < 3 || waterAtV067(here.x, here.y)) return;
    const rest = reg.path.slice(reg.pathIndex || 0); if (gun && rest.length && offDeck(reg, here, rest)) { stood.set(reg, { ...here, at: elapsed }); return; }
    if (!rest.length || !wet(here, rest[0])) return;
    stood.set(reg, { ...here, at: elapsed });
    const path = mend(here, straight(rest)); if (!path) { stats.failed++; return; }
    reg.path = path; reg.pathIndex = 0; stats.freed++; root.NRTS_BRIDGE_ROUTE_RESOLVER_V2?.reseed?.(reg);
    if (gun) setGroupWaypointV06(reg);
  }
  // Wedged beside the deck of bridge c: round by its entrance, over its middle, and on from the other
  // bank. True when it took the matter in hand; the older recoveries then leave the route alone.
  function beside(reg, c, info) {
    const m = reg?.marchV063; if (c?.type !== 'bridge' || !m?.v064 || !Number.isFinite(m.anchorX) || !reg.path?.length) return false;
    const here = { x: m.anchorX, y: m.anchorY }, q = crossingLocalV068(c, here.x, here.y);
    if (Math.abs(q.along) >= c.length / 2 || Math.abs(q.perp) <= c.width / 2 || waterAtV067(here.x, here.y)) return false;
    if (reg.roundBridgeAt != null && elapsed >= reg.roundBridgeAt && elapsed - reg.roundBridgeAt < 2.5) return true;
    const side = Math.sign(bankSideV067(here.x, here.y)) || info.initialSide;
    let rest = straight(reg.path.slice(reg.pathIndex || 0)).filter(p => { const l = crossingLocalV068(c, p.x, p.y); return Math.abs(l.along) > c.length / 2 + 25 || Math.abs(l.perp) > c.width; });
    if (side === info.initialSide) {
      const over = rest.findIndex(p => Math.sign(bankSideV067(p.x, p.y)) === -side), k = root.NRTS_NAVIGATION_V2?.bridgeCorridor?.(c.id, side); if (!k || over < 0) return false;
      const start = [{ x: k.approach.x, y: k.approach.y }], first = wet(here, start[0]) ? mend(here, start) : start; if (!first) return false;
      rest = [...first, k.entry, k.exit, k.clear, ...rest.slice(over)].map(p => ({ x: p.x, y: p.y }));
    } else rest = mend(here, rest) || rest;
    if (!rest.length) return false;
    reg.path = rest; reg.pathIndex = 0; reg.roundBridgeAt = elapsed; stats.freed++; root.NRTS_BRIDGE_ROUTE_RESOLVER_V2?.reseed?.(reg); return true;
  }
  const baseUpdate = update;
  update = function updateWithDryRoutes(dt) {
    const r = baseUpdate(dt);
    if (elapsed < next - 2) next = 0;
    if (elapsed >= next && !gameOver) { next = elapsed + 1; for (const reg of regiments) if (!reg.destroyed) free(reg); }
    return r;
  };
  root.__DRY_ROUTE_V1__ = Object.freeze({ version: '1.0', way, mend, beside, stats: () => ({ ...stats }) });
})(window);
