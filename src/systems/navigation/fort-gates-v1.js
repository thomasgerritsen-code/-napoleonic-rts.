'use strict';
// ---------- Fort gates v1 (open map only, NRTS_CONFIG.fieldworks) ----------
// Own troops and their own walls (fieldworks-v1): instead of climbing over they
// go through a gate or a breach, or round the end of the wall.
//   - A regiment's or battery's route is laid through the opening when ordered.
//   - A man whose own way is barred (the wings of a line, a loose soldier)
//     closes in on the opening and spreads out again behind it.
// Only a wall without any opening is climbed as before;
// men in flight always do. The openings and the ways between them are worked
// out once for each state of the wall.
(function installFortGatesV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortGatesV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__FORT_GATES_V1__ || typeof orderGroupPathV06 !== 'function') return;
  const G = cfg.gates, stats = { routes: 0, men: 0, kept: 0, plans: 0 };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const nets = { france: null, britain: null };

  // ---- the wall of one side as a net of points one can walk between ----
  // `foe`: the wall of the other side as an attacker sees it: only a breach is an opening.
  function net(side, foe = false) {
    const slot = foe ? side + '!' : side; if (foe) side = side === 'france' ? 'britain' : 'france';
    let key = '';
    for (const s of F.works()) if (s.side === side && F.barrier(s) && (foe || !s.siege)) key += s.id + (s.ruin ? 'r' : F.stands(s) ? 's' : 'b');
    // Before a ditch the points lie on its far side.
    const cuts = foe ? [] : root.__FORT_DITCH_V1__?.cuts(side) || [], ditched = cuts.length > 0, before = ditched ? G.ditchBefore : G.before, corner = ditched ? G.ditchCorner : G.corner;
    key += cuts.length;
    if (nets[slot]?.key === key) return nets[slot];
    const mine = F.works().filter(s => s.side === side && F.barrier(s) && (foe || !s.siege)), walls = mine.filter(s => (foe || s.type !== 'fieldgate') && F.stands(s));
    const n = nets[slot] = { key, walls, cuts, nodes: [], near: [], posts: [], gates: foe ? [] : mine.filter(s => s.type === 'fieldgate' && s.complete && !s.ruin), before, box: null };
    stats.plans++;
    if (!walls.length) return n;
    const edge = ditched ? 90 : 40, xs = walls.map(s => s.x), ys = walls.map(s => s.y);
    n.box = [Math.min(...xs) - edge, Math.min(...ys) - edge, Math.max(...xs) + edge, Math.max(...ys) + edge];
    const free = p => walls.every(s => F.distanceTo(s, p.x, p.y) > G.clear);
    const add = p => { if (free(p) && !n.nodes.some(q => dist(p, q) < 12)) n.nodes.push(p); };
    // Before and behind every opening ...
    for (const s of mine) if (!foe && s.type === 'fieldgate' && s.complete && !s.ruin || s.ruin && s.type !== 'forttower') for (const w of [-before, before]) add({ x: s.x - Math.sin(s.angle) * w, y: s.y + Math.cos(s.angle) * w });
    // ... and round every corner and end.
    const line = mine.filter(s => s.type !== 'forttower'), turn = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
    for (const s of walls) if (s.type === 'forttower') n.posts.push({ x: s.x, y: s.y, r: s.length / 2 + cfg.thickness + 4 });
    for (const s of walls) if (s.type !== 'forttower') for (const e of F.ends(s)) {
      // The jambs of an opening are not brushed past either.
      if (mine.some(q => (q.ruin || !foe && q.type === 'fieldgate') && q.type !== 'forttower' && F.ends(q).some(p => dist(p, e) < 12))) n.posts.push({ x: e.x, y: e.y, r: cfg.thickness + 3 });
      if (line.some(q => q !== s && turn(q.angle, s.angle) < 0.2 && F.ends(q).some(p => dist(p, e) < 12))) continue;
      n.posts.push({ x: e.x, y: e.y, r: cfg.thickness + 4 });
      for (let i = 0; i < 4; i++) { const a = s.angle + Math.PI / 4 + i * Math.PI / 2; add({ x: e.x + Math.cos(a) * corner, y: e.y + Math.sin(a) * corner }); }
    }
    // Whom one can walk to from a point is looked up when a way first passes there: all of them at once
    // held up the whole battle whenever a shell brought down a piece of wall.
    n.near = [];
    return n;
  }
  // Whoever stands in or behind the ditch already may cross it.
  const row = (n, i) => n.near[i] ||= n.nodes.map((b, j) => i === j ? 0 : n.near[j] ? n.near[j][i] : clear(n, n.nodes[i], b) ? dist(n.nodes[i], b) : 0);
  const atDitch = (n, p) => {
    if (!n.cuts.length) return false; if (root.__FORT_DITCH_V1__.ditchAt(p.x, p.y)) return true;
    return n.cuts.some(s => { const dx = p.x - s.x, dy = p.y - s.y, c = Math.cos(s.angle), q = Math.sin(s.angle), w = (dy * c - dx * q) * s.outer; return w < -16 && w > -30 && Math.abs(dx * c + dy * q) < s.length / 2; });
  };
  const clear = (n, a, b, over = false) => {
    const [x0, y0, x1, y1] = n.box;
    if (Math.max(a.x, b.x) < x0 || Math.min(a.x, b.x) > x1 || Math.max(a.y, b.y) < y0 || Math.min(a.y, b.y) > y1) return true;
    const lx = Math.min(a.x, b.x), hx = Math.max(a.x, b.x), ly = Math.min(a.y, b.y), hy = Math.max(a.y, b.y);
    for (const s of n.walls) {
      if (s.type === 'forttower') continue;
      const r = s.length / 2 + cfg.thickness * 2; if (s.x + r < lx || s.x - r > hx || s.y + r < ly || s.y - r > hy) continue;
      if (F.crosses(s, a.x, a.y, b.x, b.y)) return false;
    }
    // Corners, ends and towers have a girth: not past them by a hair's breadth,
    // but whoever stands against one may walk away from it.
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const past = (p, r) => { const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2; return t > 0 && t < 1 && Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) < r; };
    if (!over) for (const s of n.cuts) if (F.crosses(s, a.x, a.y, b.x, b.y) || s.turns.some(p => past(p, p.r))) return false;
    for (const p of n.posts) if (past(p, p.r)) return false;
    return true;
  };
  // The points to pass from a to b; null when the way is clear or there is none.
  function way(side, a, b, foe = false) {
    const n = net(side, foe); if (!n.walls.length || !n.nodes.length) return null;
    const overA = atDitch(n, a), overB = atDitch(n, b); if (clear(n, a, b, overA || overB)) return null;
    const N = n.nodes.length, best = n.nodes.map(p => clear(n, a, p, overA) ? dist(a, p) : Infinity), from = Array(N).fill(-1), done = Array(N).fill(false);
    let end = -1, total = Infinity;
    for (;;) {
      let i = -1; for (let j = 0; j < N; j++) if (!done[j] && best[j] < Infinity && (i < 0 || best[j] < best[i])) i = j;
      if (i < 0 || best[i] >= total) break;
      done[i] = true;
      if (clear(n, n.nodes[i], b, overB)) { const d = best[i] + dist(n.nodes[i], b); if (d < total) { total = d; end = i; } }
      const steps = row(n, i); for (let j = 0; j < N; j++) if (steps[j] && best[i] + steps[j] < best[j]) { best[j] = best[i] + steps[j]; from[j] = i; }
    }
    // A standing wall of his own is no way for anybody, however far it is round; an enemy wall may be worth storming.
    if (end < 0 || foe && total > dist(a, b) + G.detour) return null;
    const out = []; for (let i = end; i >= 0; i = from[i]) out.unshift(n.gates.length ? { x: n.nodes[i].x, y: n.nodes[i].y, gate: 1 } : { x: n.nodes[i].x, y: n.nodes[i].y });
    return out;
  }

  // ---- regiments and batteries: the route itself ----
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = function orderGroupPathThroughGates(reg, ...args) {
    const r = baseOrder(reg, ...args);
    if (!reg || reg.destroyed || !F.works().length) return r;
    reroute(reg, false);
    // The player's men look for the breach; the British have their siege for that.
    if (reg.side === 'france') reroute(reg, true);
    return r;
  };
  function reroute(reg, foe) {
    if (!reg.path?.length || !net(reg.side, foe).walls.length) return;
    const members = regimentMembers(reg); if (!members.length) return;
    const march = reg.marchV063?.v064 ? reg.marchV063 : null;
    const start = march ? { x: march.anchorX, y: march.anchorY } : centroid(members), all = [start, ...reg.path], n = net(reg.side, foe);
    const barred = i => !clear(n, all[i], all[i + 1]);
    let i = 0, j = all.length - 1; while (i < j && !barred(i)) i++;
    if (i === j) return;
    while (!barred(j - 1)) j--;
    // From before the wall comes near to where it is left behind, in one go.
    const [x0, y0, x1, y1] = n.box, near = (p, m) => p.x > x0 - m && p.x < x1 + m && p.y > y0 - m && p.y < y1 + m;
    while (i > 0 && near(all[i], 400)) i--;
    while (j < all.length - 1 && near(all[j], 60)) j++;
    const via = way(reg.side, all[i], all[j], foe); if (!via && !clear(n, all[i], all[j])) return;
    const path = [...all.slice(1, i + 1), ...(via || []), ...all.slice(j)];
    stats.routes++; reg.path = path; reg.pathIndex = 0;
    if (march) {
      march.marchFacing = Math.atan2(path[0].y - march.anchorY, path[0].x - march.anchorX);
      if (typeof setLocomotionTargetsV064 === 'function') setLocomotionTargetsV064(reg, march, false);
    } else if (typeof setGroupWaypointV06 === 'function') setGroupWaypointV06(reg);
  }

  // A gun turns the corner on the spot: with its crew already past the point before the gate
  // it would else be driven slantwise into the wall beside it.
  const baseGuns = updateArtilleryPathV063;
  updateArtilleryPathV063 = function updateArtilleryPathThroughGates(reg) {
    const p = reg.path?.[reg.pathIndex];
    if (p?.gate) { const guns = regimentMembers(reg).filter(u => u.type === 'artillery' && !u.dead); if (guns.length && dist(centroid(guns), p) > G.gun) return; }
    return baseGuns(reg);
  };

  // ---- each man for himself ----
  // While there is a way through, the wall is closed to its own side: whoever
  // is pushed against it in the crowd slides along the face he came from.
  function keepOff(u, n, over) {
    const [x0, y0, x1, y1] = n.box; if (u.x < x0 || u.x > x1 || u.y < y0 || u.y > y1) { u.gateOff = null; return; }
    const s = F.workAt(u.x, u.y), off = u.gateOff, ditch = n.cuts.length && off ? root.__FORT_DITCH_V1__ : null;
    // Nor is he pushed into his own ditch, unless he stands at the foot of the wall and has to get out.
    if (ditch && !over && dist(off, u) < 60 && ditch.ditchAt(u.x, u.y) && !ditch.ditchAt(off.x, off.y)) {
      // Along the edge of it, or, from the side of a bridge, on across.
      const d = ditch.ditchAt(u.x, u.y), nx = -Math.sin(d.angle), ny = Math.cos(d.angle), k = (u.x - off.x) * nx + (u.y - off.y) * ny;
      const fits = p => dist(p, off) < 12 && !ditch.ditchAt(p.x, p.y) && !F.workAt(p.x, p.y), p = [ditch.aside(u, off), { x: off.x + nx * k, y: off.y + ny * k }].find(fits) || off;
      off.x = u.x = p.x; off.y = u.y = p.y;
      return;
    }
    if (!s || s.side !== u.side || s.type === 'fieldgate') { if (off) { off.x = u.x; off.y = u.y; } else u.gateOff = { x: u.x, y: u.y }; return; }
    if (!off || dist(off, u) > 60) return;
    if (s.type === 'forttower') { const d = dist(off, s) || 1, r = s.length / 2 + cfg.thickness + 1; u.x = s.x + (off.x - s.x) / d * r; u.y = s.y + (off.y - s.y) / d * r; }
    else {
      const c = Math.cos(s.angle), q = Math.sin(s.angle), along = (u.x - s.x) * c + (u.y - s.y) * q, w = ((off.y - s.y) * c - (off.x - s.x) * q < 0 ? -1 : 1) * (cfg.thickness + 1);
      u.x = s.x + c * along - q * w; u.y = s.y + q * along + c * w;
    }
    const t = F.workAt(u.x, u.y); if (t && t.type !== 'fieldgate') { u.x = off.x; u.y = off.y; }
    stats.kept++;
  }
  // A place in the line that falls on the wall is moved to the foot of it.
  function beside(u, p) {
    const s = F.workAt(p.x, p.y); if (!s || s.type === 'fieldgate') return p;
    if (s.type === 'forttower') { const d = dist(u, s) || 1, k = (s.length / 2 + cfg.thickness + 4) / d; return { x: s.x + (u.x - s.x) * k, y: s.y + (u.y - s.y) * k }; }
    const c = Math.cos(s.angle), q = Math.sin(s.angle), along = (p.x - s.x) * c + (p.y - s.y) * q, w = ((u.y - s.y) * c - (u.x - s.x) * q < 0 ? -1 : 1) * (cfg.thickness + 4);
    return { x: s.x + c * along - q * w, y: s.y + q * along + c * w };
  }
  // A gun of a ton and a half on its way in keeps its track: the men on the rampart beside
  // the gate do not shove it into the jamb or the ditch, they make room for it.
  const inBox = (n, u) => u.x > n.box[0] && u.x < n.box[2] && u.y > n.box[1] && u.y < n.box[3];
  function keepTrack(u) { const p = u.gateAt; if (p && elapsed - p.t < 0.3 && dist(p, u) < 20) { u.x = p.x; u.y = p.y; } }
  function markTrack(u, n) { u.gateAt = getRegiment(u.regimentId)?.path && inBox(n, u) ? { x: u.x, y: u.y, t: elapsed } : null; }
  // A team of horses turns wide: led by hand it comes to the middle of the bridge before it goes in.
  // Nor does it scrape along the wall: there it would hardly move at all.
  function lead(u, n, dt, from) {
    if (!n.gates.length || !inBox(n, u)) return;
    // Hemmed in by men it drives on instead of edging away from each of them.
    const goal = u.gateWay?.via?.[0] || { x: u.targetX, y: u.targetY }, d = dist(goal, from), step = Math.min(d, TYPES.artillery.speed * dt);
    if (d > 4 && !u.gateWay?.climb && ((u.x - from.x) * (goal.x - from.x) + (u.y - from.y) * (goal.y - from.y)) / d < step * 0.5 && nearbyNavUnits(u).some(q => q !== u && !q.dead && q.side === u.side && q.regimentId !== u.regimentId && dist(q, u) < 30)) { u.x = from.x + (goal.x - from.x) / d * step; u.y = from.y + (goal.y - from.y) / d * step; }
    const wall = F.workAt(u.x, u.y); if (wall && wall.side === u.side && wall.type !== 'fieldgate') { const p = beside(from, u); u.x = p.x; u.y = p.y; }
    const to = u.gateWay?.via?.[0] || { x: u.targetX, y: u.targetY };
    for (const s of n.gates) {
      const c = Math.cos(s.angle), q = Math.sin(s.angle), dx = u.x - s.x, dy = u.y - s.y, a = dx * c + dy * q, w = dy * c - dx * q;
      if (Math.abs(a) > 60 || Math.abs(w) > n.before || Math.abs(w) > cfg.thickness + 2 && ((to.y - s.y) * c - (to.x - s.x) * q) * w > 0) continue;
      const step = Math.sign(a) * Math.min(Math.max(0, Math.abs(a) - 4), (u.speed || 30) * dt * 1.5); u.x -= c * step; u.y -= q * step; return;
    }
  }
  const baseUnit = updateUnit;
  updateUnit = function updateGunOrManThroughGates(u, dt) {
    const n = u.type === 'artillery' ? nets[u.side] : null; if (!n?.box || u.dead) return throughGates(u, dt); if (!n.gates.length) return baseUnit(u, dt);
    keepTrack(u); const from = { x: u.x, y: u.y }, r = throughGates(u, dt); if (getRegiment(u.regimentId)?.path) lead(u, n, dt, from); markTrack(u, n); return r;
  };
  function throughGates(u, dt) {
    const n = nets[u.side];
    if (!n?.box || !n.nodes.length || u.dead || u.routing || u.type === 'worker') return baseUnit(u, dt);
    if (n.cuts.length && !u.fortFacing) { const p = { x: u.targetX, y: u.targetY }, q = root.__FORT_DITCH_V1__.aside(p, u); if (q !== p) { u.targetX = q.x; u.targetY = q.y; } }
    let tx = u.targetX, ty = u.targetY; const moving = Number.isFinite(tx) && Math.abs(tx - u.x) + Math.abs(ty - u.y) > 6;
    if (!moving) { u.gateWay = null; return baseUnit(u, dt); }
    let g = u.gateWay;
    if (!g || elapsed > g.next || elapsed < g.next - 1) {
      const from = u.gateOff || u, goal = { x: tx, y: ty }, to = F.workAt(tx, ty)?.side === u.side ? beside(from, goal) : goal, via = way(u.side, from, to);
      g = u.gateWay = { next: elapsed + G.look + (u.id % 5) * 0.03, via, over: atDitch(n, from), climb: !via && !clear(n, from, to, true) }; if (via) stats.men++;
      if (!g.climb) { u.targetX = tx = to.x; u.targetY = ty = to.y; }
    }
    if (g.via?.length && Math.hypot(g.via[0].x - u.x, g.via[0].y - u.y) < 12) g.via.shift();
    const to = g.via?.[0]; if (to) { u.targetX = to.x; u.targetY = to.y; }
    try { return baseUnit(u, dt); } finally {
      if (to && u.targetX === to.x && u.targetY === to.y) { u.targetX = tx; u.targetY = ty; }
      if (g.climb) u.gateOff = null; else keepOff(u, n, g.over);
    }
  }
  // The net is brought up to date by the building tick, not by every man.
  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithGates(dt) {
    baseBuildings(dt);
    if ((clock += dt) < 0.25) return; clock = 0;
    if (F.works().length || nets.france) { net('france'); net('britain'); }
  };
  root.NRTS?.events?.on?.('game:reset', () => { for (const k of Object.keys(nets)) nets[k] = null; });
  const api = Object.freeze({ version: '1.0', way, net, stats: () => ({ ...stats }) });
  root.__FORT_GATES_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-gates-v1', api, { phase: 'navigation', legacyBridge: false, responsibility: 'own troops pass their own walls through gates and breaches' });
})(window);
