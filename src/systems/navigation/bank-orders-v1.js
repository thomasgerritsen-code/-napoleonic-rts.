'use strict';
// Sent into the river, or so close beside it that half the line would stand in the water, a
// regiment draws up on dry ground along the bank: on the side that was pointed at, and for
// a spot in mid-stream on the side where it stands. (It wavered between bank and bridge.)
(function installBankOrdersV1(root) {
  if (!root.NRTS_CONFIG?.fieldworks || root.__SEA_V1__) return;    // the open map with its river only
  if (document.readyState !== 'complete') { addEventListener('load', () => installBankOrdersV1(root), { once: true }); return; }
  if (root.__BANK_ORDERS_V1__ || typeof orderGroupPathV06 !== 'function' || typeof riverCurveXAtYV296 !== 'function') return;
  const ROOM = 70, stats = { moved: 0 };
  const hit = root.__LAKES_V1__?.river || riverHitV067, river = (x, y) => hit(x, y)?.distance ?? Infinity, side = (x, y) => x < riverCurveXAtYV296(y) ? -1 : 1;
  // On a bridge or before its mouth an order is meant as it is.
  const onBridge = (x, y) => WATER_CROSSINGS_V067.some(c => { const q = crossingLocalV068(c, x, y); return Math.abs(q.along) < c.length / 2 + 30 && Math.abs(q.perp) < c.width / 2; });
  function dry(x, y, from) {
    const need = RIVER_NAV_HALF_WIDTH_V067 + ROOM; if (river(x, y) >= need || onBridge(x, y)) return { x, y };
    const s = river(x, y) <= RIVER_NAV_HALF_WIDTH_V067 && waterAtV067(x, y) ? side(from.x, from.y) : side(x, y); let px = x;
    for (let i = 0; i < 40 && (river(px, y) < need || side(px, y) !== s); i++) px += s * 10;
    return px > 40 && px < WORLD.width - 40 ? { x: px, y } : { x, y };
  }
  const base = orderGroupPathV06;
  orderGroupPathV06 = function orderGroupPathOnTheBank(reg, x, y, ...rest) {
    if (!reg || reg.destroyed || !Number.isFinite(x) || !Number.isFinite(y)) return base(reg, x, y, ...rest);
    const men = regimentMembers(reg), p = men.length ? dry(x, y, centroid(men)) : { x, y }; if (p.x !== x) stats.moved++;
    return base(reg, p.x, p.y, ...rest);
  };
  root.__BANK_ORDERS_V1__ = Object.freeze({ version: '1.0', dry, stats: () => ({ ...stats }) });
})(window);
