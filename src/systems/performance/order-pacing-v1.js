'use strict';
// ---------- Order pacing v1 (singleplayer only) ----------
// Every eight seconds the enemy commander looks at the field and sends all his regiments at
// once. Each route takes a few milliseconds, together they held up the picture. His orders are
// now carried out one after the other: a regiment a step. A newer order for a regiment
// replaces the one still waiting, as it would have replaced its route.
(function installOrderPacingV1(root) {
  if (!root.NRTS_CONFIG?.simulation?.easedDt) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installOrderPacingV1(root), { once: true }); return; }
  if (root.__ORDER_PACING_V1__ || typeof orderGroupPathV06 !== 'function' || typeof aiMilitaryOrder !== 'function') return;
  const waiting = new Map(), stats = { paced: 0, carried: 0, longest: 0 };
  let commanding = false;
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = function orderGroupPathInTurn(reg, ...args) {
    if (commanding && reg && !reg.destroyed && reg.side === 'britain') { waiting.delete(reg); waiting.set(reg, args); stats.paced++; stats.longest = Math.max(stats.longest, waiting.size); return true; }
    if (reg) waiting.delete(reg);
    return baseOrder(reg, ...args);
  };
  const baseCommand = aiMilitaryOrder;
  aiMilitaryOrder = function aiMilitaryOrderInTurn(...args) { commanding = true; try { return baseCommand.apply(this, args); } finally { commanding = false; } };
  const baseUpdate = update;
  update = function updateWithOrdersInTurn(dt) {
    const r = baseUpdate(dt);
    if (waiting.size) { const [reg, args] = waiting.entries().next().value; waiting.delete(reg); if (!reg.destroyed && !gameOver) { baseOrder(reg, ...args); stats.carried++; } }
    return r;
  };
  root.NRTS?.events?.on?.('game:reset', () => waiting.clear());
  root.__ORDER_PACING_V1__ = Object.freeze({ version: '1.0', waiting: () => waiting.size, stats: () => ({ ...stats }) });
})(window);
