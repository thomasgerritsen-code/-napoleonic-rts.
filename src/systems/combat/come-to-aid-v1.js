'use strict';
// ---------- Come to aid v1 (open map, NRTS_CONFIG.aid) ----------
// A regiment of the player that stands idle goes to the help of a neighbour in a fight: it takes
// the free wing beside it, so that the line grows longer; no wing free, it stays the reserve. (It used to look on while the
// computer brought all its regiments to bear on one.) It never goes far from where it was put,
// not over water, and not at all when it was told to halt, to defend or to man a work. Any new
// order goes before. Idle horse rides at enemy riders who fall upon a neighbour, or into the flank
// of a line that is busy with one - never at a square or a front - and rides back to its place
// afterwards. And a regiment that stands still turns to an enemy who fires at its flank.
(function installComeToAidV1(root) {
  const cfg = root.NRTS_CONFIG?.aid; if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installComeToAidV1(root), { once: true }); return; }
  if (root.__COME_TO_AID_V1__) return;
  const stats = { sent: 0, turned: 0, rode: 0, returned: 0 }; let idle = new WeakMap(), homes = new WeakMap(), halted = new WeakSet(), legs = new Map(), own = 0, beat = 0;
  const men = reg => regimentMembers(reg).filter(u => !u.dead && !u.routing), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const human = side => side === 'france' || !!root.__NRTS_HUMAN_BRITAIN__;
  const bound = reg => reg.defend || reg.trenchId || reg.trenchClaim || reg.fortPost || reg.housePost || reg.careAt || halted.has(reg) || reg.formation === 'square' ||
    reg.crossingTrafficV068 || !['steady', 'ready', '', undefined, null].includes(reg.cohesionPhase);

  // How far a line reaches to each side of its centre, across the way it looks.
  const reach = (reg, c, way) => { let most = 40; const nx = -Math.sin(way), ny = Math.cos(way); for (const u of men(reg)) most = Math.max(most, Math.min(140, Math.abs((u.x - c.x) * nx + (u.y - c.y) * ny))); return most; };
  // Where a regiment is going, or where it stands.
  const goal = (r, q) => { const leg = legs.get(r); if (leg) return leg; const p = r.path; return p?.length ? p[p.length - 1] : q; };
  // Not straight through a regiment of its own, or through the enemy.
  const past = (reg, c, p, centres) => {
    const dx = p.x - c.x, dy = p.y - c.y, l2 = dx * dx + dy * dy || 1;
    for (const [r, q] of centres) { if (r === reg) continue; const t = ((q.x - c.x) * dx + (q.y - c.y) * dy) / l2; if (t > .1 && t < 1 && Math.hypot(c.x + dx * t - q.x, c.y + dy * t - q.y) < cfg.berth) return false; }
    return true;
  };
  const open = (reg, c, p, home, centres) => dist(p, home) <= cfg.leash && p.x > 60 && p.y > 60 && p.x < WORLD.width - 60 && p.y < WORLD.height - 60 && !waterAtV067(p.x, p.y) && dry(c, p) && past(reg, c, p, centres);
  // The line of the neighbour made longer: beside it on the nearest wing that is free, a little forward and
  // turned in, never among its men. No wing free: it stays where it is, as the reserve, until one is.
  function wing(reg, c, friend, foe, home, centres) {
    const at = centres.get(friend), to = Math.atan2(foe.y - at.y, foe.x - at.x), look = friend.facing ?? to, way = Math.cos(to - look) > .6 ? look : to, fx = Math.cos(way), fy = Math.sin(way), out = reach(friend, at, way) + 75 + cfg.gap; let best = null;
    for (const side of [-1, 1]) {
      const p = { x: at.x - fy * side * out + fx * cfg.forward, y: at.y + fx * side * out + fy * cfg.forward, a: way - side * cfg.turnIn }; p.d = dist(p, c);
      // First to behind that wing, out of the fire, then straight up into the line.
      const lag = Math.abs((c.x - p.x) * -fy + (c.y - p.y) * fx), back = (p.x - c.x) * fx + (p.y - c.y) * fy; if (lag > 45 && back > 0) p.leg = { x: p.x - fx * Math.min(back, cfg.behind), y: p.y - fy * Math.min(back, cfg.behind) };
      if (best && best.d <= p.d || dist(p, foe) > cfg.fire || !open(reg, c, p.leg || p, home, centres)) continue;
      let free = true; for (const [r, q] of centres) if (r !== reg && (dist(q, p) < cfg.apart || r.side === reg.side && dist(goal(r, q), p) < cfg.apart)) { free = false; break; }
      if (free) best = p;
    }
    return best;
  }
  // Waiting for the ladders under an enemy wall, or half of it over: it stands, but it is not idle.
  const atWall = reg => men(reg).some(u => Math.max(u.wallHeld || -9, u.wallOver || -9) > elapsed - 3);
  // Fired on from the side while it stands: it turns on the spot, also when it was told to hold.
  function face(reg, c, fights, centres) {
    const s = idle.get(reg);
    if (!s || elapsed - s.since < cfg.wait || reg.engagementV069 || root.__BREAK_CONTACT_V1__?.leaving(reg) || reg.formation !== 'line' || reg.trenchId || reg.fortPost || reg.housePost || reg.crossingTrafficV068 || !['steady', 'ready', '', undefined, null].includes(reg.cohesionPhase)) return;
    let near = null, off = 0; const way = reg.facing ?? 0;
    for (const [friend, foe] of fights) {
      if (friend !== reg) continue; const at = centres.get(foe), d = dist(at, c), a = Math.atan2(at.y - c.y, at.x - c.x), o = Math.abs(Math.atan2(Math.sin(a - way), Math.cos(a - way)));
      if (o < cfg.aside) return;                                            // one enemy before the front is enough to stay
      if (!near || d < near.d) { near = { d, a }; off = o; }
    }
    if (!near || off < cfg.aside) return;
    own++; try { orderGroupPathV06(reg, c.x, c.y, 'line', near.a); } finally { own--; }
    stats.turned++; idle.delete(reg);
  }

  const command = (reg, p, a) => { own++; try { return orderGroupPathV06(reg, p.x, p.y, 'line', a); } finally { own--; } };
  const tell = (reg, friend) => { if (reg.side === 'france' && typeof statusEl !== 'undefined' && statusEl) statusEl.textContent = `${reg.name} komt ${friend.name} te hulp.`; };
  const dry = (a, b) => !segmentCrossesBlockedWaterV067(a.x, a.y, b.x, b.y) && !root.__STUCK_RECOVERY_V2__?.segmentBlocked(a, b);

  // Idle horse. 'fights' knows musketry; riders in among a line are found by how near they are.
  function ride(reg, c, centres, fights) {
    const s = idle.get(reg);
    if (!s || dist(s, c) > 6) { idle.set(reg, { x: c.x, y: c.y, since: elapsed }); return; }
    if (elapsed - s.since < cfg.wait || bound(reg)) return;
    const home = homes.get(reg) || c; let best = null;
    for (const [foe, at] of centres) {
      const kind = groupKindV06(foe); if (foe.side === reg.side || kind === 'artillery' || foe.fortPost || foe.housePost || foe.formation === 'square') continue;
      const d = dist(at, c); if (d > cfg.see || dist(at, home) > cfg.leash) continue;
      let friend = null;
      if (kind === 'cavalry') { for (const [r, q] of centres) if (r !== reg && r.side === reg.side && dist(q, at) < cfg.beset) { friend = r; break; } }
      else {
        const way = Math.atan2(c.y - at.y, c.x - at.x) - (foe.facing ?? 0);
        if (Math.cos(way) < cfg.flank) friend = fights.find(([a, b]) => b === foe && a.side === reg.side && a !== reg)?.[0];
      }
      const worth = d + (kind === 'cavalry' ? 0 : 200); if (friend && (!best || worth < best.worth) && dry(c, at)) best = { worth, at, friend };
    }
    if (best) { command(reg, best.at, Math.atan2(best.at.y - c.y, best.at.x - c.x)); homes.set(reg, home); idle.delete(reg); stats.rode++; tell(reg, best.friend); }
    else if (homes.has(reg) && dist(home, c) > 60 && dry(c, home)) { command(reg, home, reg.facing); idle.delete(reg); homes.delete(reg); stats.returned++; }
  }

  function look() {
    const centres = new Map(); for (const r of regiments) if (!r.destroyed) { const m = men(r); if (m.length) centres.set(r, centroid(m)); }
    const fights = []; for (const [r] of centres) { const e = r.engagementV069, foe = e?.enemyGroupId ? getRegiment(e.enemyGroupId) : null; if (foe && centres.has(foe)) fights.push([r, foe], [foe, r]); }
    // Only a line under marching orders keeps an engagement: one that stands and fires has its enemy looked up here.
    const busy = new Set(); for (const [r] of fights) busy.add(r);
    for (const [r, c] of centres) {
      if (busy.has(r) || groupKindV06(r) !== 'infantry') continue; let foe = null, near = cfg.near;
      for (const [o, q] of centres) if (o.side !== r.side && groupKindV06(o) === 'infantry' && dist(q, c) < near) { near = dist(q, c); foe = o; }
      if (foe) { busy.add(r); fights.push([r, foe]); }
    }
    for (const [reg, c] of centres) if (human(reg.side) && groupKindV06(reg) === 'infantry') face(reg, c, fights, centres);
    for (const [reg, p] of legs) { const c = centres.get(reg); if (!c || bound(reg) || reg.destroyed) legs.delete(reg); else if (dist(c, p.leg) < 20 || !reg.path) { command(reg, p, p.a); legs.delete(reg); } }
    for (const [reg, c] of centres) {
      if (!human(reg.side)) continue; const kind = groupKindV06(reg);
      if (kind === 'cavalry') ride(reg, c, centres, fights); if (kind !== 'infantry') continue;
      const s = idle.get(reg);
      if (!s || dist(s, c) > 6 || reg.engagementV069 || atWall(reg)) { idle.set(reg, { x: c.x, y: c.y, since: elapsed }); continue; }
      if (elapsed - s.since < cfg.wait || busy.has(reg) || bound(reg)) continue;
      const help = [];
      for (const [friend, foe] of fights) {
        if (friend === reg || friend.side !== reg.side || dist(centres.get(friend), c) > cfg.see || dist(centres.get(friend), centres.get(foe)) > cfg.near) continue;
        const d = dist(centres.get(foe), c); if (d < cfg.see + 100) help.push({ d, foe, friend });
      }
      const home = homes.get(reg) || c; let best = null, p = null;
      for (const h of help.sort((a, b) => a.d - b.d)) if ((p = wing(reg, c, h.friend, centres.get(h.foe), home, centres))) { best = h; break; }
      if (!p) continue;
      command(reg, p.leg || p, p.a); if (p.leg) legs.set(reg, p);
      homes.set(reg, home); centres.set(reg, p); idle.delete(reg); stats.sent++;
      tell(reg, best.friend);
    }
  }

  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = function orderEndsAid(reg, ...a) { if (!own && reg) { homes.delete(reg); legs.delete(reg); halted.delete(reg); idle.delete(reg); } return baseOrder(reg, ...a); };
  const baseHalt = haltSelectedRegiments;
  haltSelectedRegiments = function haltHoldsBack(...a) { const regs = selectedRegiments(), out = baseHalt(...a); for (const r of regs) { halted.add(r); legs.delete(r); } return out; };
  const baseUpdate = update;
  update = function updateComeToAid(dt) { baseUpdate(dt); if (gameOver || elapsed < beat) return; beat = elapsed + cfg.every; look(); };
  root.NRTS.events.on('game:reset', () => { idle = new WeakMap(); homes = new WeakMap(); halted = new WeakSet(); legs.clear(); beat = 0; for (const k of Object.keys(stats)) stats[k] = 0; });
  root.__COME_TO_AID_V1__ = Object.freeze({ stats: () => ({ ...stats }) });
})(window);
