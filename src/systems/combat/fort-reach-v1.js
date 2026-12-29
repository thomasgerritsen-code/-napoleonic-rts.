'use strict';
// ---------- Fort reach v1 (open map only, NRTS_CONFIG.fieldworks) ----------
// Who stands on the rampart of a fort shoots over the heads of the enemy: his
// musket or gun carries farther than theirs (walk.range, battery.range). This
// wraps the unit step outermost, after the ranks (rank-volley-v1) and the kinds
// of troops (troops-v1), so aimed volleys by rank open at the longer reach too.
(function installFortReachV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks;
  if (!cfg?.walk) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortReachV1(root), { once: true }); return; }
  const P = root.__FORT_POSTS_V1__; if (!P || root.__FORT_REACH_V1__) return;
  const factor = u => {
    if (u.type !== 'infantry' && u.type !== 'artillery') return 1;
    const nest = u.nestUp && root.__SNIPER_NEST_V1__?.range(u); if (nest) return nest;
    const d = P.standing(u.x, u.y); if (!d || d.side !== u.side) return 1;
    const up = P.kindOf(d).range || 1; if (u.type === 'artillery') return up;
    // Who shoots far already gains less by it: no musket on a wall outranges the heavy guns before it.
    return u.loose ? Math.min(1.15, up) : Math.min(up, Math.max(1.05, cfg.walk.most / (root.NRTS_CONFIG.troops?.kinds?.[u.troop]?.range || 1)));
  };
  const baseUnit = updateUnit;
  updateUnit = function updateUnitOnFort(u, dt) {
    const f = u.dead ? 1 : factor(u); if (f === 1) return baseUnit(u, dt);
    const t = TYPES[u.type], range = t.range; t.range = range * f;
    try { return baseUnit(u, dt); } finally { t.range = range; }
  };
  root.__FORT_REACH_V1__ = Object.freeze({ version: '1.0', factor });
})(window);
