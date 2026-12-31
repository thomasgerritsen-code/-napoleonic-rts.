'use strict';
// Target search at ten times a second instead of sixty. Every man asked for the
// nearest enemy (morale threat, firing, rank volley, regiment orders) on every
// 1/60 s step, through the whole chain of target layers - sight lines through the
// woods, cavalry contact, rallies, buildings. That alone kept a battle of a few
// hundred men from running in real time. An answer now holds for 0.1 s of game
// time (deterministic), per man and reach. It is asked again sooner when the
// target falls, breaks or leaves the reach, or the man has moved a few paces.
// Close contact (bayonet and sabre reach) is still asked every step.
(function installTargetSearchCadence(root) {
  // Where the battle runs on 30 steps a second (singleplayer) it holds twice as long.
  const HOLD = (root.NRTS_CONFIG?.simulation?.fixedHz || 60) <= 30 ? 0.2 : 0.1, MOVED = 6, CONTACT = 40;
  if (document.readyState !== 'complete') { addEventListener('load', () => setTimeout(() => installTargetSearchCadence(root)), { once: true }); return; }
  if (root.__TARGET_SEARCH_CADENCE_V1__ || typeof nearestEnemyEntity !== 'function') return;
  const stats = { asked: 0, held: 0 };
  let memo = new WeakMap();
  const inner = nearestEnemyEntity;
  const valid = (u, e, range) => {
    if (!e) return true;
    if (e.dead || e.routing) return false;
    // Buildings are measured to their walls by the building layer: allow their size.
    const slack = e.kind === 'building' ? Math.max(e.w || 0, e.h || 0) / 2 : 0;
    // Plainly near or far by the squares; only at the very edge by the exact length.
    const dx = e.x - u.x, dy = e.y - u.y, d2 = dx * dx + dy * dy, r = range + slack, r2 = r * r;
    return d2 < r2 * .999999 || (d2 <= r2 * 1.000001 && Math.hypot(dx, dy) <= r);
  };
  function nearestOnCadence(unit, range) {
    if (!unit || !Number.isFinite(range) || range < CONTACT) return inner(unit, range);
    stats.asked++;
    let byRange = memo.get(unit);
    // A man asks for two or three reaches: a short list is quicker than a table.
    if (!byRange) memo.set(unit, byRange = []);
    let hit = null; for (let i = 0; i < byRange.length; i++) if (byRange[i].range === range) { hit = byRange[i]; break; }
    if (hit && elapsed >= hit.at && elapsed - hit.at < HOLD && Math.abs(hit.x - unit.x) + Math.abs(hit.y - unit.y) <= MOVED && valid(unit, hit.e, range)) {
      stats.held++; return hit.e;
    }
    const e = inner(unit, range);
    if (!hit) byRange.push(hit = { range, e: null, at: 0, x: 0, y: 0 });
    hit.e = e; hit.at = elapsed; hit.x = unit.x; hit.y = unit.y;
    return e;
  }
  nearestEnemyEntity = nearestOnCadence;
  root.NRTS?.events?.on?.('game:reset', () => { memo = new WeakMap(); });
  root.__TARGET_SEARCH_CADENCE_V1__ = Object.freeze({ version: '1.0', hold: HOLD, stats: () => ({ ...stats }) });
})(window);
