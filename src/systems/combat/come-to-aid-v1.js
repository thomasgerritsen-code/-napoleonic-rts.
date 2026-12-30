'use strict';
// ---------- Come to aid v1 (open map, NRTS_CONFIG.aid) ----------
// A regiment of the player that stands idle goes to the help of a neighbour in a fight: it takes
// a free place beside it, within musket range of the same enemy. (It used to look on while the
// computer brought all its regiments to bear on one.) It never goes far from where it was put,
// not over water, and not at all when it was told to halt, to defend or to man a work. Any new
// order goes before. Idle horse rides at enemy riders who fall upon a neighbour, or into the flank
// of a line that is busy with one - never at a square or a front - and rides back to its place
// afterwards. And a regiment that stands still turns to an enemy who fires at its flank.
(function installComeToAidV1(root) {
  const cfg = root.NRTS_CONFIG?.aid; if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installComeToAidV1(root), { once: true }); return; }
  if (root.__COME_TO_AID_V1__) return;
  const stats = { sent: 0, turned: 0, rode: 0, returned: 0 }; let idle = new WeakMap(), homes = new WeakMap(), halted = new WeakSet(), own = 0, beat = 0;
  const men = reg => regimentMembers(reg).filter(u => !u.dead && !u.routing), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const human = side => side === 'france' || !!root.__NRTS_HUMAN_BRITAIN__;
  const bound = reg => reg.defend || reg.trenchId || reg.trenchClaim || reg.fortPost || reg.housePost || reg.careAt || halted.has(reg) || reg.formation === 'square' ||
    reg.crossingTrafficV068 || !['steady', 'ready', '', undefined, null].includes(reg.cohesionPhase);

  // A free place at musket range round the enemy, nearest first.
  function place(reg, c, foe, home, centres) {
    const straight = Math.atan2(c.y - foe.y, c.x - foe.x);
    for (const turn of [0, .5, -.5, 1, -1]) {
      const p = { x: foe.x + Math.cos(straight + turn) * cfg.range, y: foe.y + Math.sin(straight + turn) * cfg.range };
      if (dist(p, home) > cfg.leash || p.x < 60 || p.y < 60 || p.x > WORLD.width - 60 || p.y > WORLD.height - 60) continue;
      if (waterAtV067(p.x, p.y) || segmentCrossesBlockedWaterV067(c.x, c.y, p.x, p.y) || root.__STUCK_RECOVERY_V2__?.segmentBlocked(c, p)) continue;
      let free = true; for (const [r, q] of centres) if (r !== reg && r.side === reg.side && dist(q, p) < cfg.apart) { free = false; break; }
      if (free) return p;
    }
    return null;
  }

  // Fired on from the side while it stands: it turns on the spot, also when it was told to hold.
  function face(reg, c, fights, centres) {
    const s = idle.get(reg);
    if (!s || elapsed - s.since < cfg.wait || reg.engagementV069 || reg.formation !== 'line' || reg.trenchId || reg.fortPost || reg.housePost || reg.crossingTrafficV068 || !['steady', 'ready', '', undefined, null].includes(reg.cohesionPhase)) return;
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
    for (const [reg, c] of centres) {
      if (!human(reg.side)) continue; const kind = groupKindV06(reg);
      if (kind === 'cavalry') ride(reg, c, centres, fights); if (kind !== 'infantry') continue;
      const s = idle.get(reg);
      if (!s || dist(s, c) > 6 || reg.engagementV069) { idle.set(reg, { x: c.x, y: c.y, since: elapsed }); continue; }
      if (elapsed - s.since < cfg.wait || busy.has(reg) || bound(reg)) continue;
      let best = null;
      for (const [friend, foe] of fights) {
        if (friend === reg || friend.side !== reg.side || dist(centres.get(friend), c) > cfg.see) continue;
        const d = dist(centres.get(foe), c); if (d < cfg.see + 100 && (!best || d < best.d)) best = { d, foe, friend };
      }
      if (!best) continue;
      const home = homes.get(reg) || c, at = centres.get(best.foe), p = place(reg, c, at, home, centres); if (!p) continue;
      command(reg, p, Math.atan2(at.y - p.y, at.x - p.x));
      homes.set(reg, home); centres.set(reg, p); idle.delete(reg); stats.sent++;
      tell(reg, best.friend);
    }
  }

  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = function orderEndsAid(reg, ...a) { if (!own && reg) { homes.delete(reg); halted.delete(reg); idle.delete(reg); } return baseOrder(reg, ...a); };
  const baseHalt = haltSelectedRegiments;
  haltSelectedRegiments = function haltHoldsBack(...a) { const regs = selectedRegiments(), out = baseHalt(...a); for (const r of regs) halted.add(r); return out; };
  const baseUpdate = update;
  update = function updateComeToAid(dt) { baseUpdate(dt); if (gameOver || elapsed < beat) return; beat = elapsed + cfg.every; look(); };
  root.NRTS.events.on('game:reset', () => { idle = new WeakMap(); homes = new WeakMap(); halted = new WeakSet(); beat = 0; for (const k of Object.keys(stats)) stats[k] = 0; });
  root.__COME_TO_AID_V1__ = Object.freeze({ stats: () => ({ ...stats }) });
})(window);
