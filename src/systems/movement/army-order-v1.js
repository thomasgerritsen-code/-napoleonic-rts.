'use strict';
// ---------- Army order v1 (open map only) ----------
// Several regiments sent off with one order march and stand as an army, not as a crowd.
// The game used to set them 130 apart whatever their width (a line of 24 men is 200 wide),
// always along the y axis and in the order they were chosen, so they crossed each other's
// way and stood in each other's ranks; the horse, twice as fast, met the enemy alone.
// Now every regiment gets its own place:
//   - foot in line side by side, each as wide as it is, in the order they already stand,
//     with more than four a second line behind the gaps;
//   - guns in the intervals, on an attack drawn back to their own range;
//   - horse on the wings, a little behind, until the foot are in the fight: then they go in.
// On the march those ahead shorten their step until the others are up. A new order to one
// regiment takes it out of the army; nothing here moves a regiment that got no order.
(function installArmyOrderV1(root) {
  if (!root.NRTS_CONFIG?.troopPhysics) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installArmyOrderV1(root), { once: true }); return; }
  if (root.__ARMY_ORDER_V1__ || typeof issueMoveWithFacingV06 !== 'function' || typeof orderGroupPathV06 !== 'function') return;
  const GAP = 34, FIRST = 4, DEPTH = 150, WING = 70, WING_BACK = 70, GUN = 84, GUN_BACK = 105, NEAR = 1300, PATIENCE = 16, FOES = 420, JOIN = 4, HUNT = 620;
  const stats = { armies: 0, placed: 0, waited: 0, charges: 0 };
  let armies = [], beat = 0;
  const kindOf = reg => groupKindV06(reg);
  const men = reg => regimentMembers(reg).filter(u => !u.dead && !u.routing);
  const place = reg => (typeof groupCenterV070 === 'function' && groupCenterV070(reg)) || centroid(men(reg));

  // Front of a regiment as formed: two ranks, 18 a file.
  function width(reg, formation = reg.formation) {
    const n = men(reg).filter(u => u.type === 'infantry' || u.type === 'cavalry').length, kind = kindOf(reg);
    if (kind === 'artillery') return GUN;
    if (formation === 'column') return 70;
    if (formation === 'square') return Math.max(90, n * 4.5);
    return kind === 'cavalry' ? Math.max(60, Math.min(160, n * 12)) : Math.max(70, Math.ceil(n / 2) * 18);
  }
  // Middles of a row of regiments beside each other, round 0.
  function spread(widths, gap = GAP) {
    let at = -(widths.reduce((s, w) => s + w, 0) + gap * (widths.length - 1)) / 2;
    return widths.map(w => { const m = at + w / 2; at += w + gap; return m; });
  }
  // Is there an enemy where the army is sent to? Then it is an attack.
  function foesAt(side, x, y, facing) {
    return regiments.some(r => {
      if (r.destroyed || r.side === side) return false;
      const c = place(r); if (!c) return false;
      const dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy);
      return d < FOES && (d < 60 || dx * Math.cos(facing) + dy * Math.sin(facing) > d * .3);
    });
  }
  // regiment -> { x, y } and how far behind the front it belongs.
  function plan(regs, x, y, facing, attack) {
    const fx = Math.cos(facing), fy = Math.sin(facing), slots = new Map(), side = new Map(regs.map(r => { const c = place(r); return [r, -fy * (c.x - x) + fx * (c.y - y)]; }));
    const by = kind => regs.filter(r => kindOf(r) === kind).sort((a, b) => side.get(a) - side.get(b) || a.id - b.id);
    const put = (r, lateral, back) => slots.set(r, { x: Math.max(40, Math.min(WORLD.width - 40, x - fy * lateral - fx * back)), y: Math.max(40, Math.min(WORLD.height - 40, y + fx * lateral - fy * back)), back });
    const foot = by('infantry'), guns = by('artillery'), horse = by('cavalry');
    // The outer regiments and every other one between them stay in front; the rest support them.
    const second = foot.length > FIRST ? foot.filter((r, i) => i % 2 === 1 && i < foot.length - 1) : [], first = foot.filter(r => !second.includes(r));
    // Guns are let into the intervals from the middle outwards.
    const row = first.slice();
    guns.forEach((g, i) => { const mid = Math.ceil(row.length / 2), at = Math.min(row.length, Math.max(0, mid + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2)); row.splice(at, 0, g); });
    const widths = row.map(r => width(r)), at = spread(widths);
    row.forEach((r, i) => put(r, at[i], kindOf(r) === 'artillery' ? (attack && foot.length ? GUN_BACK : foot.length ? 12 : 0) : 0));
    const half = row.length ? (widths.reduce((s, w) => s + w, 0) + GAP * (row.length - 1)) / 2 : 0;
    if (second.length) { const w = second.map(r => width(r)), s = spread(w, GAP * 3); second.forEach((r, i) => put(r, s[i], DEPTH)); }
    if (!row.length) { const w = horse.map(r => width(r)), s = spread(w); horse.forEach((r, i) => put(r, s[i], 0)); }
    else {
      // Each on the wing it stands nearest to, as even as can be.
      const cut = horse.length === 1 ? (side.get(horse[0]) < 0 ? 1 : 0) : Math.ceil(horse.length / 2);
      let l = half + WING, r = half + WING;
      for (const h of horse.slice(0, cut).reverse()) { const w = width(h); put(h, -(l + w / 2), WING_BACK); l += w + GAP; }
      for (const h of horse.slice(cut)) { const w = width(h); put(h, r + w / 2, WING_BACK); r += w + GAP; }
    }
    return slots;
  }

  // ---- giving the order ----
  // Any later order to a regiment by itself takes it out of the army it marched in.
  const forget = reg => { for (const a of armies) a.slots.delete(reg?.id); };
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = Object.assign(function orderLeavesArmy(reg, ...rest) { if (armies.length) forget(reg); return baseOrder(reg, ...rest); }, baseOrder);
  // `expected` gives the place the game itself would have used, so that orders of another
  // kind given meanwhile (onto a wall, into a house, to a gun) keep their own goal.
  function giving(regs, x, y, facing, final, expected, run) {
    const attack = foesAt(regs[0].side, x, y, facing), slots = plan(regs, x, y, facing, attack), order = root.orderGroupPathV06, taken = [];
    root.orderGroupPathV06 = function orderInArmy(reg, tx, ty, formation, face, ...rest) {
      const s = slots.get(reg), e = s && expected(reg);
      if (!s || Math.hypot(tx - e.x, ty - e.y) > 1.5) return order.call(this, reg, tx, ty, formation, face, ...rest);
      taken.push(reg); return order.call(this, reg, s.x, s.y, formation, Number.isFinite(final) ? final : facing, ...rest);
    };
    let result; try { result = run(); } finally { root.orderGroupPathV06 = order; }
    regs.forEach(forget);
    if (taken.length > 1) {
      stats.armies++; stats.placed += taken.length;
      armies.push({ side: regs[0].side, facing, attack, at: elapsed, fought: null, slots: new Map(taken.map(r => [r.id, { ...slots.get(r), held: 0 }])) });
    }
    return result;
  }
  const chosen = () => selectedRegiments().filter(r => r && !r.destroyed && men(r).length);
  const baseFacing = issueMoveWithFacingV06, baseMove = issueMove;
  let within = false;
  function wrap(base, name) {
    const hooked = function issueArmyMove(x, y, finalFacing = null, ...rest) {
      const all = selectedRegiments(), regs = within ? [] : chosen();
      if (regs.length < 2 || regs.length !== all.length || !Number.isFinite(x + y)) return base(x, y, finalFacing, ...rest);
      const c = centroid(regs.flatMap(regimentMembers)), far = Math.hypot(x - c.x, y - c.y) > 2;
      const way = far ? Math.atan2(y - c.y, x - c.x) : regs[0].facing || 0, facing = Number.isFinite(finalFacing) ? finalFacing : way;
      const n = regs.length, gap = Math.max(...regs.map(r => (r.formation || 'line') === 'line' ? 340 : r.formation === 'square' ? 190 : 150));
      const expected = name === 'move'
        ? r => { const lateral = (regs.indexOf(r) - (n - 1) / 2) * gap; return { x: x - Math.sin(way) * lateral, y: y + Math.cos(way) * lateral }; }
        : r => ({ x, y: y + (regs.indexOf(r) - (n - 1) / 2) * 130 });
      if (name === 'facing') { within = true; try { return giving(regs, x, y, facing, finalFacing, expected, () => base(x, y, finalFacing, ...rest)); } finally { within = false; } }
      // An attack order comes back through the other function: that one makes the plan.
      return giving(regs, x, y, facing, facing, expected, () => base(x, y, ...rest));
    };
    return Object.assign(hooked, base);
  }
  issueMoveWithFacingV06 = wrap(baseFacing, 'facing');
  issueMove = wrap(baseMove, 'move');

  // ---- keeping together on the way ----
  const armyOf = reg => armies.find(a => a.slots.has(reg.id));
  const left = (reg, s) => { const c = place(reg); return c ? Math.hypot(s.x - c.x, s.y - c.y) : 0; };
  function paceOf(reg) {
    const a = armyOf(reg); if (!a || a.hindmost == null) return 1;
    const s = a.slots.get(reg.id); if (!s.ahead || s.held > PATIENCE || root.__MARCH_FILE_V1__?.leads(reg.id)) return 1;   // (the next one is at its heels)
    return s.ahead < 45 ? 1 : Math.max(.3, 1 - (s.ahead - 45) / 130);
  }
  const baseSpeed = desiredGroupSpeedV064;
  desiredGroupSpeedV064 = function speedInArmy(reg, march, ...rest) {
    const speed = baseSpeed(reg, march, ...rest);
    if (!(speed > 0) || !armies.length || reg.engagementV069) return speed;
    const k = paceOf(reg); if (k < 1) stats.waited++;
    return speed * k;
  };

  // The foot have been firing for a while: the horse on the wings go for what stands nearest,
  // the enemy's horse and shaken men sooner than a steady line, and never a square.
  function sendIn(a, reg) {
    const c = place(reg); let best = null, bd = HUNT;
    for (const foe of regiments) {
      if (foe.destroyed || foe.side === a.side || foe.formation === 'square' || foe.housePost || foe.fortPost) continue;
      const f = place(foe); if (!f) continue;
      const d = Math.hypot(f.x - c.x, f.y - c.y) - (kindOf(foe) !== 'infantry' ? 160 : 0) - Math.max(0, 70 - (foe.morale ?? 100)) * 3;
      if (d < bd) { bd = d; best = f; }
    }
    if (!best) return false;
    a.slots.delete(reg.id); stats.charges++;
    orderGroupPathV06(reg, best.x, best.y, 'line', Math.atan2(best.y - c.y, best.x - c.x)); return true;
  }
  function look(dt) {
    for (const a of armies) {
      const here = [];
      for (const [id, s] of a.slots) {
        const reg = getRegiment(id);
        // Halted on the way, broken, or up a rampart: no longer in this army.
        if (!reg || reg.destroyed || reg.fortPost || reg.housePost || (!reg.path?.length && !reg.engagementV069 && elapsed - a.at > 2 && left(reg, s) > 90)) { a.slots.delete(id); continue; }
        here.push([reg, s, left(reg, s)]);
      }
      const foot = here.filter(([r]) => kindOf(r) === 'infantry'), fighting = foot.some(([r]) => r.engagementV069?.enemyGroupId);
      if (fighting) a.fought ??= elapsed;
      // Only those still on their way count, and not one far off that comes by another road.
      const slow = (foot.length ? foot : here).filter(([r, , d]) => d > 40 && !r.engagementV069 && r.path?.length).map(q => q[2]);
      const nearest = here.length ? Math.min(...here.map(q => q[2])) : 0, up = slow.filter(d => d < nearest + NEAR);
      a.hindmost = up.length ? Math.max(...up) : null;
      for (const [reg, s, d] of here) { s.ahead = a.hindmost != null && d > 25 ? Math.max(0, a.hindmost - d) : 0; if (s.ahead > 45) s.held += dt; }
      if (a.attack && a.fought != null && elapsed - a.fought > JOIN) for (const [reg] of here) if (kindOf(reg) === 'cavalry' && !reg.engagementV069) sendIn(a, reg);
      a.done = !here.length || (elapsed - a.at > 8 && here.every(q => q[2] < 30) && !(a.attack && elapsed - a.at < 90)) || elapsed - a.at > 240;
    }
    armies = armies.filter(a => !a.done && a.slots.size);
  }
  const baseUpdate = update;
  update = function updateArmies(dt, ...rest) {
    const r = baseUpdate(dt, ...rest);
    if (armies.length && (beat += dt) >= .4) { look(beat); beat = 0; }
    return r;
  };
  root.NRTS.events.on('game:reset', () => { armies = []; beat = 0; for (const k of Object.keys(stats)) stats[k] = 0; });
  root.__ARMY_ORDER_V1__ = Object.freeze({ width, spread, plan, armies: () => armies, stats: () => ({ ...stats }) });
})(window);
