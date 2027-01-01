'use strict';
// ---------- Ore ground v1 (open map) ----------
// Iron, stone and gold lie on a few places, and a mine can only come there. So that a growing
// settlement does not shut them in:
// - a mine stands in the middle of its ore, or, with something in the way, on the nearest free place
//   on or against it (a hand's breadth from the neighbours is enough);
// - whoever builds something else leaves that middle free, and never takes the last place a mine has.
// mining-v1 (iron) and pits-v1 (stone, gold) say where free ore lies; they and field-sites-v1 ask here.
(function installOreGroundV1(root) {
  if (root.__ORE_GROUND_V1__) return;
  const GAP = 12, RINGS = [24, 48, 72, 96, 118], REACH = 130, TURNS = 16, SHORE = 34;
  const grounds = [];      // { type, free: () => the ore without a mine, [{ x, y }] }
  const hits = (b, x, y, w, h) => Math.abs(b.x - x) < (b.w + w) / 2 + GAP && Math.abs(b.y - y) < (b.h + h) / 2 + GAP;
  const wet = (x, y) => typeof waterAtV067 === 'function' && waterAtV067(x, y);
  function land(type, x, y, aside) {
    if (root.__BUILD_PLACEMENT_V2__ && !root.__BUILD_PLACEMENT_V2__.land(type, x, y)) return false;
    if (aside) for (let i = 0, r = Math.hypot(BUILDINGS[type].w, BUILDINGS[type].h) / 2 + SHORE; i < 8; i++) if (wet(x + Math.cos(i * Math.PI / 4) * r, y + Math.sin(i * Math.PI / 4) * r)) return false;
    return !wet(x, y);
  }
  // Where a mine of this type can stand for the ore at `g`, or null; `more`: as if that stood there too.
  function spot(type, g, more = null) {
    const { w, h } = BUILDINGS[type], far = REACH + w, near = buildings.filter(b => !b.dead && Math.abs(b.x - g.x) < far + b.w / 2 && Math.abs(b.y - g.y) < far + b.h / 2);
    if (more) near.push(more);
    const open = (x, y, aside) => !near.some(b => hits(b, x, y, w, h)) && land(type, x, y, aside);
    if (open(g.x, g.y, false)) return { x: g.x, y: g.y };
    for (const r of RINGS) for (let i = 0; i < TURNS; i++) {
      // To the front first: there it stands in sight, before what is in the way.
      const a = Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2 * Math.PI / TURNS, x = Math.round(g.x + Math.cos(a) * r), y = Math.round(g.y + Math.sin(a) * r);
      if (open(x, y, true)) return { x, y };
    }
    return null;
  }
  // May something of this size come at (x, y) as far as the ore goes? `field`: may lie over the middle, if a place is left.
  function keeps(type, x, y, w = BUILDINGS[type]?.w || 60, h = BUILDINGS[type]?.h || 60, field = false) {
    for (const ground of grounds) {
      if (ground.type === type) continue;
      const m = BUILDINGS[ground.type];
      for (const g of ground.free()) {
        if (Math.abs(g.x - x) > (w + m.w) / 2 + REACH + GAP || Math.abs(g.y - y) > (h + m.h) / 2 + REACH + GAP) continue;
        const now = spot(ground.type, g); if (!now) continue;      // shut in already
        const it = { x, y, w, h };
        if (!field && now.x === g.x && now.y === g.y && hits(it, g.x, g.y, m.w, m.h)) return false;
        if (hits(it, now.x, now.y, m.w, m.h) && !spot(ground.type, g, it)) return false;
      }
    }
    return true;
  }
  // The ore meant by a tap at (x, y).
  const at = (list, x, y) => list.filter(g => Math.hypot(g.x - x, g.y - y) <= REACH).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0] || null;
  const shut = (type, x, y) => { const g = grounds.find(q => q.type === type), s = g && at(g.free(), x, y); return !!s && !spot(type, s); };
  root.__ORE_GROUND_V1__ = Object.freeze({ version: '1.0', REACH, register: (type, free) => { grounds.push({ type, free }); }, spot, keeps, at, shut });
})(window);
