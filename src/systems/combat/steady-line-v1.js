'use strict';
// ---------- Steady line v1 (open map, NRTS_CONFIG.steady) ----------
// A full regiment acts as one. Its men stay in the ranks: they do not slip away one by one, so
// that a line that steps back is still a line. When its courage is gone it goes as a whole
// (battle-cohesion-v1). And it keeps its front: it follows the enemy before it slowly and turns
// to another side only when the threat from there lasts, whatever orders come in meanwhile. (It used to turn to whoever happened
// to be nearest, one and a half times round in five seconds.)
(function installSteadyLineV1(root) {
  const cfg = root.NRTS_CONFIG?.steady; if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installSteadyLineV1(root), { once: true }); return; }
  const nerve = root.__NERVE_V1__; if (!nerve || root.__STEADY_LINE_V1__) return;
  const stats = { held: 0, wheels: 0 }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  let fronts = new WeakMap();

  const baseRoute = routeUnit;
  routeUnit = function routeOutOfTheRanks(u) {
    const reg = u.regimentId && !u.routing ? getRegiment(u.regimentId) : null;
    if (reg && nerve.full(reg)) {
      let inRank = 0; for (const m of regimentMembers(reg)) if (!m.dead && !m.routing) inRank++;
      if (inRank > (reg.initialStrength || 0) / 3) { u.morale = Math.max(u.morale, cfg.rank); stats.held++; return; }
    }
    return baseRoute(u);
  };

  // Is there still an enemy regiment before the front it holds? (For a loose man it does not hurry either.)
  // (Nobody moves while the fronts are looked over: the middle of each regiment is worked out once.)
  const middles = new Map();
  function middleOf(reg) { let c = middles.get(reg); if (!c) middles.set(reg, c = centroid(regimentMembers(reg))); return c; }
  function busy(reg, way) {
    const m = reg.marchV063; if (!Number.isFinite(m?.anchorX)) return false;
    return regiments.some(foe => {
      if (foe.destroyed || foe.side === reg.side) return false; const c = middleOf(foe), dx = c.x - m.anchorX, dy = c.y - m.anchorY;
      return Math.hypot(dx, dy) < cfg.reach && Math.abs(wrap(Math.atan2(dy, dx) - way)) <= cfg.arc;
    });
  }
  // It faces the middle of the regiment it fights, not one man on the wing of it.
  function aim(reg, e) {
    const foe = e.enemyGroupId && getRegiment(e.enemyGroupId), m = reg.marchV063; if (!foe || foe.destroyed || !Number.isFinite(m?.anchorX)) return e.heading;
    const c = middleOf(foe), dx = c.x - m.anchorX, dy = c.y - m.anchorY; return Math.hypot(dx, dy) > 50 ? Math.atan2(dy, dx) : e.heading;
  }
  const baseEngage = refreshEngagementStatesV069;
  refreshEngagementStatesV069 = function engageOnOneFront() {
    baseEngage(); middles.clear();
    for (const reg of regiments) {
      const e = reg.engagementV069;
      if (reg.destroyed || !e || e.mode !== 'fire' || reg.formation !== 'line' || !nerve.full(reg)) { if (!e || e.mode !== 'fire') { const f = fronts.get(reg); if (f && elapsed - f.at > cfg.forget) fronts.delete(reg); } continue; }
      const want = aim(reg, e);
      let f = fronts.get(reg); if (!f) fronts.set(reg, f = { way: want, at: elapsed, since: null });
      const dt = Math.min(.2, Math.max(0, elapsed - f.at)), off = wrap(want - f.way); f.at = elapsed;
      if (Math.abs(off) <= cfg.arc) { f.since = null; f.way = wrap(f.way + Math.max(-cfg.follow * dt, Math.min(cfg.follow * dt, off))); }
      else if (f.since === null) f.since = elapsed;
      else if (elapsed - f.since >= (!e.enemyGroupId || busy(reg, f.way) ? cfg.pinned : cfg.patience)) { f.way = want; f.since = null; stats.wheels++; }
      e.heading = f.way;
    }
  };
  // A new order in the middle of a fire fight (the computer gives many) starts from the way the men
  // stand: every order used to swing the whole line to the first point of its road, and back again.
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = function orderFromWhereItStands(reg, ...a) {
    const way = reg?.engagementV069?.mode === 'fire' && reg.formation === 'line' && reg.marchV063?.v064 && nerve.full(reg) ? reg.marchV063.marchFacing : null, out = baseOrder(reg, ...a), march = reg?.marchV063;
    if (Number.isFinite(way) && reg.engagementV069?.mode === 'fire' && march?.v064) { march.marchFacing = way; if (typeof seedFormationOffsetsV064 === 'function') march.slotOffsetsV064 = seedFormationOffsetsV064(reg, march, way); }
    return out;
  };
  root.NRTS.events.on('game:reset', () => { fronts = new WeakMap(); stats.held = stats.wheels = 0; });
  root.__STEADY_LINE_V1__ = Object.freeze({ front: reg => fronts.get(reg)?.way ?? null, stats: () => ({ ...stats }) });
})(window);
