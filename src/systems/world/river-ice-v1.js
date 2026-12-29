'use strict';
// The river freezes in winter (open map). Once the snow lies thick the ice bears an army: men,
// horses and guns cross wherever they like. When spring comes it first cracks: orders go round
// by the bridges again and whoever stands on it walks off. Then it breaks, and the water is a
// barrier as before. Nothing is ever built on the ice, and a regiment does not draw up on it.
(function installRiverIce(root) {
  if (!root.NRTS_CONFIG?.seasons || root.__SEA_V1__ || root.__RIVER_ICE_V1__ || !root.__SEASONS_V1__ || typeof waterAtV067 !== 'function') return;
  const BEARS = .75, CRACKS = .92, stats = { closed: 0, cracked: 0, broke: 0, rerouted: 0, walkedOff: 0 };
  let building = 0, leaving = false, at = -1, bearing = false, sound = false, was = 'open';
  function look() {
    if (at === elapsed) return;
    const s = root.__SEASONS_V1__.state(), thaw = s.key === 'winter' && s.blend > 0;
    at = elapsed; bearing = s.snow >= BEARS; sound = bearing && (!thaw || s.snow >= CRACKS);
  }
  // 0 open water .. 1 closed (for the drawing).
  const cover = () => Math.max(0, Math.min(1, (root.__SEASONS_V1__.state().snow - .25) / .5));
  const bears = () => { look(); return bearing; }, safe = () => { look(); return sound; };
  const frozen = () => !building && bears();

  const baseWater = waterAtV067, baseBlocked = segmentCrossesBlockedWaterV067, baseSegment = segmentWaterCrossingV067, baseSide = bankSideV067;
  waterAtV067 = function waterAtUnlessFrozen(x, y) { return !frozen() && baseWater(x, y); };
  segmentCrossesBlockedWaterV067 = function blockedUnlessFrozen(ax, ay, bx, by) { return !frozen() && baseBlocked(ax, ay, bx, by); };
  segmentWaterCrossingV067 = function crossingUnlessFrozen(ax, ay, bx, by) {
    const hit = baseSegment(ax, ay, bx, by);
    return hit?.blocked && frozen() ? (hit.crossing ? { ...hit, blocked: false } : null) : hit;
  };
  // Over sound ice there are no two banks: no route has to go round by a bridge.
  bankSideV067 = function bankSideUnlessFrozen(x, y) { return leaving || safe() ? 1 : baseSide(x, y); };
  // Building goes by the water below the ice.
  const overWater = base => function (...args) { building++; try { return base.apply(this, args); } finally { building--; } };

  addEventListener('load', () => {
    validBuildingSpot = overWater(validBuildingSpot); findBuildLocation = overWater(findBuildLocation);
    // A loose man goes straight for his goal instead of round by the bridge.
    const baseLoose = looseCrossingTargetV067;
    looseCrossingTargetV067 = function looseOverIce(u, tx, ty) {
      if (!safe()) return baseLoose(u, tx, ty);
      u.navigationBridgeV2 = null; u.waterCrossingIdV067 = null; return { x: tx, y: ty, detour: false };
    };
    const half = () => RIVER_NAV_HALF_WIDTH_V067, near = (x, y) => (riverHitV067(x, y)?.distance ?? Infinity) < half() + 6;
    const L = root.__LAKES_V1__, ashore = (x, y, far) => L?.wet(x, y) ? L.ashore(x, y, far) : ({ x: riverCenterXAtYV067(y) + (baseSide(x, y) < 0 ? -1 : 1) * (half() + far), y });
    // The ways laid out over the ice, or round it, no longer hold.
    const kept = new Map();
    function reroute(leave, crack = false) {
      for (const reg of regiments) {
        if (reg.destroyed) continue;
        // Whoever goes round by a bridge already keeps his way when the ice breaks.
        if (leave && !crack && !kept.has(reg.id) && (reg.pathIndex || 0) < (reg.path?.length || 0)) continue;
        const men = regimentMembers(reg); if (!men.length) continue;
        const c = centroid(men), under = baseWater(c.x, c.y), goal = reg.finalTarget || (reg.path?.length ? reg.path[reg.path.length - 1] : null);
        const marching = goal && Math.hypot(goal.x - c.x, goal.y - c.y) > 60 && (reg.pathIndex || 0) < (reg.path?.length || 0);
        reg.crossingTrafficV068 = null;
        const later = kept.get(reg.id);
        if (leave && under && !(later && !crack)) {
          // Off the ice on the side they are bound for; the rest of the way when it has broken.
          const s = marching ? goal : c, side = baseSide(s.x, s.y) < 0 ? -1 : 1;
          if (marching) kept.set(reg.id, { x: goal.x, y: goal.y });
          // Straight over what still holds, not round by a bridge.
          const bank = L?.wet(c.x, c.y) ? L.ashore(c.x, c.y, 90) : { x: riverCenterXAtYV067(c.y) + side * (half() + 90), y: c.y };
          leaving = true; try { orderGroupPathV06(reg, bank.x, bank.y, reg.formation); } finally { leaving = false; } stats.walkedOff++;
        } else if (later && !crack) { kept.delete(reg.id); orderGroupPathV06(reg, later.x, later.y, reg.formation); stats.rerouted++; }
        else if (marching) { orderGroupPathV06(reg, goal.x, goal.y, reg.formation); stats.rerouted++; }
      }
      if (leave) for (const u of units) if (!u.dead && !u.regimentId && !u.routing && near(u.x, u.y) && baseWater(u.x, u.y)) {
        const p = ashore(u.x, u.y, 26); if (!u.task) { u.targetX = p.x; u.targetY = p.y; stats.walkedOff++; }
      }
    }
    const say = text => { if (!root.__NRTS_SERVER__ && typeof statusEl !== 'undefined' && !gameOver) statusEl.textContent = text; };
    const baseUpdate = update;
    update = function updateWithIce(dt) {
      const r = baseUpdate(dt), now = safe() ? 'sound' : bears() ? 'cracks' : 'open';
      if (now !== was) {
        const before = was; was = now;
        if (now === 'sound') { stats.closed++; reroute(false); say('De rivier is dichtgevroren: je leger kan over het ijs.'); }
        else if (now === 'cracks' && before === 'sound') { stats.cracked++; kept.clear(); reroute(true, true); say('Het ijs kraakt! Iedereen gaat naar de kant; straks is de rivier weer open.'); }
        else if (now === 'open') { stats.broke++; reroute(true); say('Het ijs is gebroken: alleen de bruggen brengen je nog over de rivier.'); }
      }
      return r;
    };
  }, { once: true });
  root.NRTS?.events?.on?.('game:reset', () => { was = 'open'; at = -1; });
  root.__RIVER_ICE_V1__ = Object.freeze({ version: '1.0', bears, safe, cover, stats: () => ({ ...stats }) });
})(window);
