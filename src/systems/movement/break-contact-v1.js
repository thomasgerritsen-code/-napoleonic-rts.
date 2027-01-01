'use strict';
// ---------- Break contact v1 (open map only) ----------
// A regiment in a fire fight that was ordered away stayed where it was: the men of the old rules take no
// step while an enemy is within musket range, and a few seconds later the march was taken for ended.
// Now an order that leads away from the enemy is carried out: the regiment faces about and goes, without
// firing (that is the price), until its march is over or it has left the enemy behind. Only a man with an
// enemy at arm's length still fights. An order towards the enemy is an attack, and goes as it always did.
(function installBreakContactV1(root) {
  if (!root.NRTS_CONFIG?.troopPhysics) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installBreakContactV1(root), { once: true }); return; }
  if (root.__BREAK_CONTACT_V1__ || typeof groupKindV06 !== 'function') return;
  const BEAT = .25, SHORT = 90, TOWARDS = .5, MUSKET = 215, ARM = 24, CALM = 1;
  const stats = { ordered: 0, left: 0 };
  let orders = new Map(), active = new Set(), beat = 0;
  const baseNearest = nearestEnemyEntity;
  const recovering = reg => ['broken', 'withdrawing', 'regrouping', 'reforming'].includes(reg.cohesionPhase);
  const fit = reg => !!reg && !reg.destroyed && groupKindV06(reg) === 'infantry' && !!reg.path?.length && !!reg.marchV063?.v064 && !reg.housePost && !recovering(reg) && !reg.crossingTrafficV068?.forcedColumn;

  // Which way the enemies stand that can be fired at (or nearly), or null when there are none.
  function threat(reg) {
    let x = 0, y = 0, n = 0;
    for (const u of regimentMembers(reg)) {
      if (u.dead || u.routing || u.type !== 'infantry') continue;
      const e = baseNearest(u, MUSKET); if (!e) continue;
      const d = Math.hypot(e.x - u.x, e.y - u.y) || 1; x += (e.x - u.x) / d; y += (e.y - u.y) / d; n++;
    }
    return n ? Math.atan2(y, x) : null;
  }
  const way = (reg, m) => { const g = reg.path[reg.path.length - 1]; return { a: Math.atan2(g.y - m.anchorY, g.x - m.anchorX), d: Math.hypot(g.x - m.anchorX, g.y - m.anchorY) }; };

  function free(reg) { reg.engagementV069 = null; reg.engagementLockV070 = null; reg.manualDisengageUntilV070 = elapsed + BEAT + .1; }
  function begin(reg) {
    const m = reg.marchV063, p = reg.path[reg.pathIndex] || reg.path[0]; active.add(reg); free(reg); stats.left++;
    // It turns about where it stands. (Otherwise it set out the way it faced, and wheeled round in front of the enemy.)
    m.marchFacing = Math.atan2(p.y - m.anchorY, p.x - m.anchorX);
    if (typeof seedFormationOffsetsV064 === 'function') m.slotOffsetsV064 = seedFormationOffsetsV064(reg, m, m.marchFacing);
  }
  function judge(reg) {
    orders.delete(reg); active.delete(reg); if (!fit(reg)) return;
    const w = way(reg, reg.marchV063); if (w.d < SHORT) return;
    const at = threat(reg); if (at === null || Math.cos(w.a - at) > TOWARDS) return;
    stats.ordered++; orders.set(reg, { quiet: null }); begin(reg);
  }
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = Object.assign(function orderBreaksContact(reg, ...args) { const r = baseOrder(reg, ...args); if (reg) judge(reg); return r; }, baseOrder);

  function look() {
    for (const [reg, o] of orders) {
      if (!fit(reg)) { orders.delete(reg); active.delete(reg); continue; }
      const at = threat(reg);
      if (active.has(reg)) {
        if (at !== null) o.quiet = null; else if (o.quiet === null) o.quiet = elapsed; else if (elapsed - o.quiet > CALM) active.delete(reg);
      } else if (at !== null) {                                               // followed, and caught up with
        const w = way(reg, reg.marchV063); if (w.d > SHORT && Math.cos(w.a - at) < 0) { o.quiet = null; begin(reg); }
      }
    }
  }
  nearestEnemyEntity = function nearestUnlessLeaving(u, range, ...rest) {
    // (180 is how far the men look for what frightens them: that goes on.)
    if (active.size && range > ARM && range !== 180 && u?.regimentId && active.has(getRegiment(u.regimentId))) return baseNearest(u, ARM, ...rest);
    return baseNearest(u, range, ...rest);
  };
  const baseUpdate = update;
  update = function updateBreakContact(dt, ...rest) {
    if (orders.size) { if ((beat += dt) >= BEAT) { beat = 0; look(); } for (const reg of active) free(reg); }
    return baseUpdate(dt, ...rest);
  };
  root.NRTS.events.on('game:reset', () => { orders = new Map(); active = new Set(); beat = 0; for (const k of Object.keys(stats)) stats[k] = 0; });
  root.__BREAK_CONTACT_V1__ = Object.freeze({ leaving: reg => active.has(reg), stats: () => ({ ...stats }) });
})(window);
