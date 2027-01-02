'use strict';
// Men who lost their regiment find the way back (open map). A man of a living regiment who
// has got far from it marches after it, over roads and bridges, until he stands in the ranks
// again. A man who broke and is out of danger comes to his senses; when his regiment is gone
// he makes for the nearest mast (barracks, or stable for a rider) or the headquarters. With
// enough of them there, an officer and a drummer among them, they fall in as a regiment again
// under the old name; the rest join a regiment of their own kind that is short of men.
(function installStragglersV1(root) {
  if (!root.NRTS_CONFIG?.troops || root.__STRAGGLERS_V1__ || typeof buildRegimentPathV06 !== 'function') return;
  const cfg = { far: 270, near: 120, wait: 3, calm: 7, share: 0.7, danger: 420, arrive: 170, pathsPerSecond: 6, foot: 12, horse: 4, room: 36, giveUp: 90 };
  const stats = { returning: 0, back: 0, calmed: 0, toMast: 0, reformed: 0, joined: 0 };
  const strays = new Map();      // unit -> { path, i, reg | home, slot, set, since }
  // A route takes some milliseconds: one at a time, and who had to wait is asked for again soon.
  let broken = new Map(), next = 0, budget = 0, waiting = false;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const human = side => side === 'france' || !!root.__NRTS_HUMAN_BRITAIN__;
  function foeNear(u, r) {
    const grid = combatBuckets[opposite(u.side)], c = COMBAT_CELL; if (!grid) return false;
    for (let y = Math.floor((u.y - r) / c); y <= Math.floor((u.y + r) / c); y++) for (let x = Math.floor((u.x - r) / c); x <= Math.floor((u.x + r) / c); x++)
      for (const e of grid.get(`${x},${y}`) || []) if (!e.dead && !e.routing && e.type !== 'worker' && dist(e, u) < r) return true;
    return false;
  }
  // Where the body of the men stands: the median, so that those far off do not pull it along.
  function heart(men) { const mid = k => men.map(u => u[k]).sort((a, b) => a - b)[men.length >> 1]; return { x: mid('x'), y: mid('y') }; }

  // Remember who stood together before a regiment falls apart.
  const baseDissolve = dissolveGroupV06;
  dissolveGroupV06 = function dissolveGroupRemembered(reg, reason, routeOnBreak = false) {
    const men = reg && !reg.destroyed && groupKindV06(reg) !== 'artillery' ? regimentMembers(reg).filter(u => !u.dead) : [];
    baseDissolve(reg, reason, routeOnBreak);
    if (routeOnBreak && men.length > 1 && reg.destroyed) broken.set(reg.id, { id: reg.id, name: reg.name, side: reg.side, kind: groupKindV06(reg), ids: new Set(men.map(u => u.id)), at: elapsed });
  };

  function send(u, goal, extra) {
    if (budget <= 0) { waiting = true; return false; } budget--;
    const way = buildRegimentPathV06({ x: u.x, y: u.y }, goal) || [], path = way.filter(p => Number.isFinite(p?.x) && dist(p, u) > 30);
    if (!path.length || dist(path.at(-1), goal) > 60) path.push({ ...goal });
    strays.set(u, { path, i: 0, since: elapsed, slot: null, set: null, goal, ...extra }); return true;
  }
  function done(u, s) {
    strays.delete(u); stats.back++;
    if (s.slot) { u.targetX = s.slot.x; u.targetY = s.slot.y; }
    else if (!s.reg.path && Number.isFinite(s.reg.targetX)) arrangeRegiment(s.reg, s.reg.targetX, s.reg.targetY, s.reg.formation || 'line');
  }
  // A place in the ranks counts only near the regiment: the safety at the river draws one to the man's own bank.
  const inRanks = (s, x, y) => Math.hypot(x - s.goal.x, y - s.goal.y) < cfg.far;

  function regimentStrays(reg) {
    const kind = groupKindV06(reg); if (reg.destroyed || kind === 'artillery' || reg.crossingTrafficV068?.state && reg.crossingTrafficV068.state !== 'none') return;
    const men = regimentMembers(reg).filter(u => !u.dead); if (men.length < 5) return;
    const c = heart(men);
    for (const u of men) {
      const lost = !u.routing && dist(u, c) > cfg.far && !(u.meleeActionUntil > elapsed);
      if (!lost) { u.lostSince = null; continue; }
      if (strays.has(u)) continue;
      if (u.lostSince == null || elapsed < u.lostSince) { u.lostSince = elapsed; continue; }
      // The rear of a long column on the march is not lost: it comes nearer by itself.
      if (elapsed - u.lostSince < (reg.path ? cfg.wait * 4 : cfg.wait)) continue;
      if (send(u, c, { reg })) { u.lostSince = null; stats.returning++; }
    }
  }
  function calmDown(u) {
    if (foeNear(u, cfg.danger)) { u.calmSince = null; return; }
    if (u.calmSince == null || elapsed < u.calmSince) { u.calmSince = elapsed; return; }
    if (elapsed - u.calmSince < cfg.calm) return;
    u.calmSince = null; u.routing = false; u.fleeLast = null; u.morale = Math.max(u.morale || 0, 55); u.targetX = u.x; u.targetY = u.y; stats.calmed++;
  }
  function gather(b) {
    const men = units.filter(u => b.ids.has(u.id) && !u.dead && !u.regimentId && u.side === b.side);
    if (!men.length || elapsed < b.at) { broken.delete(b.id); return; }
    const ready = men.filter(u => !u.routing); if (!ready.length) return;
    if (!b.home) {
      const c = heart(ready), want = b.kind === 'cavalry' ? 'stable' : 'barracks', own = livingBuildings(b.side).filter(q => q.complete);
      const near = l => l.sort((p, q) => dist(p, c) - dist(q, c))[0], q = near(own.filter(p => p.type === want)) || near(own.filter(p => p.type === 'towncenter'));
      b.home = q ? { x: Number.isFinite(q.rallyX) ? q.rallyX : q.x, y: Number.isFinite(q.rallyY) ? q.rallyY + 34 : q.y + q.h, mast: q.type === want } : c;
    }
    for (const u of ready) {
      if (strays.has(u) || u.ownWay || dist(u, b.home) < cfg.arrive) continue;
      const k = (u.id * 7) % 24, goal = { x: b.home.x + (k % 8 - 3.5) * 17, y: b.home.y + (k >> 3) * 17 };
      if (send(u, goal, { home: true })) stats.toMast++;
    }
    const here = ready.filter(u => !u.ownWay && dist(u, b.home) < cfg.arrive + 40), coming = men.filter(u => !u.ownWay), all = here.length >= coming.length * cfg.share && ready.length === men.length;
    const fighters = here.filter(u => u.type === (b.kind === 'cavalry' ? 'cavalry' : 'infantry')), officer = here.find(u => officerCanLead(u, b.kind)), drummer = here.find(u => u.type === 'drummer');
    const enough = b.kind === 'cavalry' ? fighters.length >= cfg.horse && officer : fighters.length >= cfg.foot && officer && drummer;
    // Wait for most of them, but not for ever.
    if (!all && !(b.waited ??= elapsed, elapsed - b.waited > cfg.giveUp)) return;
    if (!here.length) { broken.delete(b.id); return; }
    if (enough) {
      // Those still on the way belong to it at once: they come after it like any straggler.
      const fall = [...here, ...coming.filter(u => !u.routing && !here.includes(u))];
      const reg = b.kind === 'cavalry' ? createCavalryRegimentV06(b.side, fall, b.name) : createRegiment(b.side, fall, b.name);
      if (reg) { for (const u of fall) strays.delete(u); reg.reformedAt = elapsed; stats.reformed++; broken.delete(b.id); tell(b, `${b.name} heeft zich hersteld bij ${b.home.mast ? 'de mast' : 'het hoofdkwartier'}: ${fighters.length} man staan weer aangetreden.`); return; }
    }
    // Too few for a regiment: fill up one of their own kind that is short.
    // Those still on the way as well: they come after it like any straggler.
    for (const u of coming.filter(u => !u.routing && u.type === (b.kind === 'cavalry' ? 'cavalry' : 'infantry'))) {
      const reg = regiments.find(r => !r.destroyed && r.side === b.side && groupKindV06(r) === b.kind && !r.path && dist(centroid(regimentMembers(r)), b.home) < 700 && (m => m.length < (b.kind === 'cavalry' ? 12 : cfg.room) && (m[0]?.troop || '') === (u.troop || ''))(regimentMembers(r).filter(q => q.type === u.type)));
      if (!reg) continue;
      reg.memberIds.push(u.id); u.regimentId = reg.id; strays.delete(u); stats.joined++;
      const c = heart(regimentMembers(reg)); arrangeRegiment(reg, reg.targetX ?? c.x, reg.targetY ?? c.y, reg.formation || 'line');
    }
    const left = here.filter(u => !u.regimentId);
    if (left.length) tell(b, `${left.length} overlevenden van ${b.name} wachten bij ${b.home.mast ? 'de mast' : 'het hoofdkwartier'} op versterking.`);
    broken.delete(b.id);
  }
  function tell(b, text) { if (b.side === 'france' && human(b.side) && typeof statusEl !== 'undefined' && statusEl) statusEl.textContent = text; }

  const baseUpdate = update;
  update = function updateWithStragglers(dt) {
    baseUpdate(dt);
    if (elapsed < next && next - elapsed < 2) return; waiting = false; budget = 1;
    for (const [u, s] of strays) if (u.dead || u.routing || elapsed - s.since > 240) strays.delete(u);
    for (const u of units) if (u.routing && !u.dead && u.type !== 'worker' && u.type !== 'artillery') calmDown(u);
    for (const reg of regiments) if (!reg.destroyed) regimentStrays(reg);
    for (const b of [...broken.values()]) gather(b);
    next = elapsed + (waiting ? 1 / cfg.pathsPerSecond : 1);
  };
  const baseUnit = updateUnit;
  updateUnit = function updateUnitStraggler(u, dt) {
    const s = strays.size ? strays.get(u) : null;
    if (s && !u.dead && !u.routing) {
      // Someone gave him another place meanwhile: his slot in the ranks, or for a loose man an order.
      if (s.set && Math.hypot(u.targetX - s.set.x, u.targetY - s.set.y) > 3) {
        if (s.home) { strays.delete(u); u.ownWay = true; baseUnit(u, dt); return; }
        if (inRanks(s, u.targetX, u.targetY)) s.slot = { x: u.targetX, y: u.targetY };
      }
      if (s.reg) {
        const g = getRegiment(u.regimentId); if (!g || g !== s.reg || g.destroyed) { strays.delete(u); baseUnit(u, dt); return; }
        if (s.slot && Math.hypot(u.x - s.slot.x, u.y - s.slot.y) < cfg.near) { done(u, s); baseUnit(u, dt); return; }
      }
      const p = s.path[s.i];
      if (Math.hypot(u.x - p.x, u.y - p.y) < (s.i < s.path.length - 1 ? 42 : s.reg ? cfg.near : 60)) s.i++;
      if (s.i >= s.path.length) { if (s.reg) done(u, s); else strays.delete(u); }
      else { const q = s.path[s.i]; u.targetX = q.x; u.targetY = q.y; s.set = q; }
    }
    baseUnit(u, dt);
  };
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['stragglers', () => ({ strays, broken }), s => { strays.clear(); for (const [u, w] of s.strays) strays.set(u, w); broken = s.broken; }]);
  root.NRTS?.events?.on?.('game:reset', () => { strays.clear(); broken = new Map(); next = 0; });
  root.__STRAGGLERS_V1__ = Object.freeze({ version: '1.0', cfg, stats: () => ({ ...stats, now: strays.size, broken: broken.size }), broken: () => [...broken.values()] });
})(window);
