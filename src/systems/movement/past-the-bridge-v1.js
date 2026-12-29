'use strict';
// ---------- Past the bridge v1 (open map only) ----------
// A regiment crosses a river along the bridge itself, not along the points of its route. Over
// it, it could still be bound for a point on the bank it came from: it turned about, rode back
// and crossed again. Once the bridge is behind it, its route goes on from the first point that
// lies on this side for good.
(function installPastTheBridgeV1(root) {
  if (!root.NRTS_CONFIG?.troopPhysics || typeof bankSideV067 !== 'function') return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installPastTheBridgeV1(root), { once: true }); return; }
  if (root.__PAST_THE_BRIDGE_V1__ || typeof updateGroupPathsV06 !== 'function') return;
  const stats = { skipped: 0 }, phases = new WeakMap(), OVER = new Set(['bridge-crossing', 'bridge-clearing']);
  function goOn(reg) {
    const path = reg.path, i = reg.pathIndex; if (!path || !(i < path.length - 1)) return;
    const c = centroid(regimentMembers(reg)), bank = Math.sign(bankSideV067(c.x, c.y)), here = p => Math.sign(bankSideV067(p.x, p.y)) === bank;
    if (here(path[i]) && here(path[i + 1])) return;
    for (let j = i + 1; j < path.length; j++) if (here(path[j]) && (j === path.length - 1 || here(path[j + 1]))) { if (Math.hypot(path[j].x - c.x, path[j].y - c.y) < 600) { reg.pathIndex = j; stats.skipped++; } return; }
  }
  const base = updateGroupPathsV06;
  updateGroupPathsV06 = function updateGroupPathsPastTheBridge(...args) {
    const r = base.apply(this, args);
    for (const reg of regiments) {
      if (reg.destroyed || !reg.path) continue;
      const now = reg.movementPhaseV063, was = phases.get(reg); if (now === was) continue;
      phases.set(reg, now); if (OVER.has(was) && now !== 'bridge-crossing' && reg.path) goOn(reg);
    }
    return r;
  };
  root.__PAST_THE_BRIDGE_V1__ = Object.freeze({ version: '1.0', goOn, stats: () => ({ ...stats }) });
})(window);
