'use strict';
// ---------- Folk in war v1 (open map only, NRTS_CONFIG.folk) ----------
// Peasants are no longer out of the war, on either side.
// - Soldiers who stand still fire at (or ride down) enemy peasants within reach, but
//   only when there is no enemy soldier there; on the march they leave them alone.
// - An order straight at a peasant sends a regiment after him and those around him.
// - Peasants who see soldiers come run for the nearest building of their own and stay
//   inside until it is quiet; then they take up their work where they left it. An order
//   of their player goes before their fear for a while.
// - Between its attacks the British commander sends horse out after peasants who work
//   far from any soldier (single player).
// Everything here is decided by the simulation, so it holds for both players online.
(function installFolkInWarV1(root) {
  const cfg = root.NRTS_CONFIG?.folk;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFolkInWarV1(root), { once: true }); return; }
  if (root.__FOLK_IN_WAR_V1__ || typeof nearestEnemyEntity !== 'function' || typeof updateWorker !== 'function' || !root.__ENEMIES_NEAR_V1__) return;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), alive = u => !u.dead && !u.routing;
  const fresh = () => ({ next: null, reg: null, phase: null, since: 0, x: 0, y: 0 });
  const R = fresh(), stats = { fled: 0, sheltered: 0, back: 0, hunts: 0, raids: 0, fallen: 0 };
  let clock = 0, sending = false, commanding = false;
  (root.__SAVED_PARTS__ ||= []).push(['folkraid', () => R, s => { Object.assign(R, fresh(), s); }]);
  root.NRTS?.events?.on?.('game:reset', () => { Object.assign(R, fresh()); clock = 0; list.at = -1; for (const k of Object.keys(stats)) stats[k] = 0; });
  const human = side => side === 'france' || !!root.__NRTS_HUMAN_BRITAIN__;
  const online = () => !!root.__ONLINE_MATCH_V1__?.active;

  // ---- the peasants of each side who stand outside, listed once a step ----
  const list = { at: -1, france: [], britain: [], box: { france: [0, 0, -1, -1], britain: [0, 0, -1, -1] } };
  function folk(side) {
    if (list.at !== elapsed || list.n !== units.length) {
      list.at = elapsed; list.n = units.length;
      for (const s of ['france', 'britain']) { list[s].length = 0; list.box[s] = [Infinity, Infinity, -Infinity, -Infinity]; }
      for (const u of units) {
        if (u.type !== 'worker' || u.dead || u.shelteredIn || !list[u.side]) continue;
        list[u.side].push(u); const b = list.box[u.side]; b[0] = Math.min(b[0], u.x); b[1] = Math.min(b[1], u.y); b[2] = Math.max(b[2], u.x); b[3] = Math.max(b[3], u.y);
      }
    }
    return list[side];
  }
  const outside = u => !u.dead && !u.shelteredIn;
  // On the march nobody breaks ranks for a peasant, unless they were sent after him. Guns only when told to.
  function mayStrike(u) {
    const reg = u.regimentId ? getRegiment(u.regimentId) : null;
    if (u.type === 'artillery') return !!reg?.folkHunt;
    if (reg) return !!reg.folkHunt || !reg.path;
    return Math.hypot(u.targetX - u.x, u.targetY - u.y) < 12;
  }

  // ---- as a target: after every enemy soldier, before a building ----
  // These reaches ask "is there danger", not "whom do I shoot at".
  const WATCH = new Set([180, root.NRTS_CONFIG.sharpshooter?.ai?.flee, 45, 700]);
  const baseNearest = nearestEnemyEntity;
  nearestEnemyEntity = function nearestWithFolk(unit, range) {
    const hit = baseNearest(unit, range);
    if (hit?.kind === 'unit' || !unit || unit.type === 'worker' || unit.type === 'drummer' || WATCH.has(range)) return hit;
    const side = opposite(unit.side), men = folk(side), box = list.box[side];
    if (!men.length || unit.x + range < box[0] || unit.x - range > box[2] || unit.y + range < box[1] || unit.y - range > box[3] || !mayStrike(unit)) return hit;
    let best = null, bd = range * range;
    for (const u of men) { const dx = u.x - unit.x, dy = u.y - unit.y, d2 = dx * dx + dy * dy; if (d2 < bd && outside(u) && (typeof lineOfSight !== 'function' || lineOfSight(unit, u))) { bd = d2; best = u; } }
    return best || hit;
  };
  // Who is indoors is out of the storm: the building takes the blows.
  const baseDamage = applyDamage;
  applyDamage = function applyDamageToFolk(victim, damage, shock = 8, ...rest) {
    if (victim?.shelteredIn && !victim.dead) return;
    const was = victim?.type === 'worker' && !victim.dead; const r = baseDamage(victim, was && combatDamageSource ? damage * cfg.harm : damage, shock, ...rest);
    if (was) { victim.scaredUntil = elapsed + cfg.scare; if (victim.dead) stats.fallen++; } return r;
  };

  // ---- fear ----
  const near = [];
  const soldiersNear = (side, x, y, reach) => { let n = 0; for (const e of root.__ENEMIES_NEAR_V1__(side, x, y, reach, near)) if (alive(e) && Math.hypot(e.x - x, e.y - y) < reach) n++; return n; };
  function danger(u, reach) {
    let best = null, bd = reach * reach;
    for (const e of root.__ENEMIES_NEAR_V1__(opposite(u.side), u.x, u.y, reach, near)) { if (!alive(e)) continue; const d2 = (e.x - u.x) ** 2 + (e.y - u.y) ** 2; if (d2 < bd) { bd = d2; best = e; } }
    return best;
  }
  const edge = (b, p) => Math.hypot(Math.max(0, Math.abs(p.x - b.x) - b.w / 2), Math.max(0, Math.abs(p.y - b.y) - b.h / 2));
  const wet = (a, b) => waterAtV067(b.x, b.y) || segmentCrossesBlockedWaterV067(a.x, a.y, b.x, b.y);
  const houseOf = id => buildings.find(b => b.id === id && !b.dead) || null;
  const room = b => cfg.room[b.type] ?? cfg.room.other;
  function refuge(u, foe) {
    let best = null, bs = cfg.run;
    for (const b of buildings) {
      if (b.side !== u.side || b.dead || !b.complete || cfg.open.includes(b.type)) continue;
      const d = dist(u, b); if (d > cfg.run) continue;
      // Not past the enemy: a building nearer to him than to the peasant counts as far off.
      const s = d + (foe && dist(foe, b) < d ? 420 : 0); if (s >= bs || foe && dist(foe, b) < 90) continue;
      let inside = 0; for (const q of units) if (q.fleeTo === b.id && q !== u && !q.dead) inside++;
      if (inside >= room(b) || wet(u, b)) continue; bs = s; best = b;
    }
    return best;
  }
  // Nowhere to hide: away from him, along the water if need be.
  function away(u, foe) {
    const a = Math.atan2(u.y - foe.y, u.x - foe.x);
    for (const turn of [0, .6, -.6, 1.2, -1.2, 1.8, -1.8]) { const p = { x: Math.max(30, Math.min(WORLD.width - 30, u.x + Math.cos(a + turn) * 170)), y: Math.max(30, Math.min(WORLD.height - 30, u.y + Math.sin(a + turn) * 170)) }; if (!wet(u, p)) return p; }
    return null;
  }
  function start(u, foe) {
    const b = refuge(u, foe), p = b || away(u, foe); if (!p) return;
    if (!u.fleeing) { stats.fled++; u.fleeing = { x: u.targetX, y: u.targetY, look: 0, calm: null }; }
    const f = u.fleeing; f.look = elapsed + cfg.look; f.calm = null; f.px = p.x; f.py = p.y; u.fleeTo = b?.id ?? null; u.targetX = p.x; u.targetY = p.y;
  }
  // Back to what he was doing: nothing of his work was touched, only where he was walking to.
  function stop(u, order) {
    const f = u.fleeing; u.fleeing = u.fleeTo = null; if (u.shelteredIn) { u.shelteredIn = null; list.at = -1; stats.back++; }
    if (!order && f) { if (u.task) { u.targetX = f.x; u.targetY = f.y; } else { u.targetX = u.x; u.targetY = u.y; } }
    if (order) u.braveUntil = elapsed + cfg.brave;
  }
  const baseWorker = updateWorker;
  updateWorker = function updateWorkerInWar(u, dt) {
    const f = u.fleeing;
    if (!f) {
      if (u.dead || u.aboard || u.embarked || elapsed < (u.fearAt || 0)) return baseWorker(u, dt);
      u.fearAt = elapsed + .4 + (u.id % 5) * .04;
      // Whoever builds works on until they are close; whoever was told to go somewhere goes.
      const hurt = elapsed < (u.scaredUntil || 0), foe = elapsed < (u.braveUntil || 0) && !hurt ? null : danger(u, hurt ? cfg.alarm * 1.4 : u.task === 'build' ? cfg.builder : cfg.alarm);
      if (foe) start(u, foe); if (!u.fleeing) return baseWorker(u, dt);
      return;
    }
    // His player told him to do something else.
    if (human(u.side) && (u.targetX !== f.px || u.targetY !== f.py)) { stop(u, true); return baseWorker(u, dt); }
    const house = u.fleeTo ? houseOf(u.fleeTo) : null;
    if (u.shelteredIn) {
      if (!house) { stop(u); const foe = danger(u, cfg.alarm); if (foe) start(u, foe); return; }
      u.x = f.ix; u.y = f.iy; u.arrivedAtTarget = true; if (elapsed < f.look) return; f.look = elapsed + 1;
      if (soldiersNear(opposite(u.side), house.x, house.y, elapsed - f.since > cfg.long ? cfg.alarm : cfg.clear)) f.calm = null; else if (f.calm === null) f.calm = elapsed; else if (elapsed - f.calm > cfg.quiet + (u.id % 4) * .7) stop(u);
      return;
    }
    if (house && edge(house, u) < cfg.door) { u.shelteredIn = house.id; f.ix = u.x; f.iy = u.y; f.since = elapsed; f.look = elapsed + 1; list.at = -1; stats.sheltered++; return; }
    if (elapsed >= f.look) {
      f.look = elapsed + cfg.look; const foe = danger(u, cfg.clear);
      if (!foe) { if (f.calm === null) f.calm = elapsed; else if (elapsed - f.calm > 3) { stop(u); return; } }
      else { f.calm = null; if (!house || dist(foe, house) < 90) start(u, foe); }
    }
    moveToward(u, u.targetX, u.targetY, dt, TYPES.worker.speed * cfg.pace);
  };

  // ---- after them ----
  const kind = r => groupKindV06(r), men = r => regimentMembers(r).filter(alive), centre = r => { const m = men(r); return m.length ? centroid(m) : null; };
  const seen = (side, u) => side !== 'france' || online() || typeof isVisibleToFrance !== 'function' || isVisibleToFrance(u);
  function nearestFolk(side, p, reach) { let best = null, bd = reach; for (const u of folk(opposite(side))) { const d = dist(u, p); if (d < bd && outside(u) && seen(side, u)) { bd = d; best = u; } } return best; }
  const reachOf = r => kind(r) === 'cavalry' ? 0 : kind(r) === 'artillery' ? TYPES.artillery.range * .8 : TYPES.infantry.range * .75;
  function send(reg, x, y, formation, facing) { const was = sending; sending = true; try { return orderGroupPathV06(reg, x, y, formation, facing); } finally { sending = was; } }
  function begin(reg, seconds) { reg.folkHunt = { until: elapsed + seconds, next: 0 }; stats.hunts++; }
  function hunt(reg) {
    const h = reg.folkHunt, c = centre(reg); if (!c || elapsed > h.until) { reg.folkHunt = null; return; }
    if (elapsed < h.next) return; h.next = elapsed + .8;
    // Soldiers go first: what comes now is an ordinary fight.
    if (soldiersNear(opposite(reg.side), c.x, c.y, cfg.soldiers) > 2) { reg.folkHunt = null; return; }
    const prey = nearestFolk(reg.side, c, cfg.chase); if (!prey) { reg.folkHunt = null; return; }
    const horse = kind(reg) === 'cavalry', reach = reachOf(reg), d = dist(c, prey), a = Math.atan2(prey.y - c.y, prey.x - c.x);
    if (horse) for (const u of men(reg)) u.chargeTimer = Math.max(u.chargeTimer || 0, 2);
    if (d <= reach) { if (reg.path && !reg.engagementV069) send(reg, c.x, c.y, 'line', a); return; }
    if (h.x !== undefined && reg.path && Math.hypot(h.x - prey.x, h.y - prey.y) < (horse ? 80 : 45)) return;
    h.x = prey.x; h.y = prey.y; // Riders do not rein in before they are through them.
    const to = horse ? d + 130 : d - reach; if (kind(reg) === 'artillery' && reg.crewApproachV1?.active) return;
    send(reg, c.x + Math.cos(a) * to, c.y + Math.sin(a) * to, horse ? 'column' : 'line', a);
  }
  // Any other order ends it. The commander does not call back horse he has out.
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = Object.assign(function orderGroupPathWithFolk(reg, ...args) {
    if (reg && !sending) { if (commanding && R.reg === reg.id && !human(reg.side)) return false; reg.folkHunt = null; }
    return baseOrder(reg, ...args);
  }, baseOrder);
  // An order that ends facing a peasant at arm's length of the weapon is an attack on him; it comes the same way from both players.
  const baseFacing = issueMoveWithFacingV06;
  issueMoveWithFacingV06 = Object.assign(function issueFacingAtFolk(x, y, facing = null, ...rest) {
    const r = baseFacing(x, y, facing, ...rest); if (!Number.isFinite(facing)) return r;
    for (const reg of selectedRegiments()) {
      if (reg.destroyed) continue; const c = centre(reg); if (!c) continue;
      const spot = q => ({ x: x + Math.cos(facing) * q, y: y + Math.sin(facing) * q });
      const at = [0, TYPES.infantry.range * .85, TYPES.artillery.range * .8].map(spot).find(p => nearestFolk(reg.side, p, cfg.aim) && !soldiersNear(opposite(reg.side), p.x, p.y, cfg.aim));
      // Close by he already is where the weapon reaches: the order then says no more than which way to face.
      const close = Math.hypot(c.x - x, c.y - y) < 40 && nearestFolk(reg.side, c, TYPES.infantry.range) && !soldiersNear(opposite(reg.side), c.x, c.y, cfg.soldiers);
      if (at || close) begin(reg, cfg.huntFor);
    }
    return r;
  }, baseFacing);
  if (typeof haltSelectedRegiments === 'function') { const baseHalt = haltSelectedRegiments; haltSelectedRegiments = function haltEndsHunt(...args) { for (const reg of selectedRegiments()) reg.folkHunt = null; return baseHalt(...args); }; }

  // ---- British horse on a raid ----
  const plan = cfg.raid, level = plan.level[root.NRTS_CONFIG.ai?.level] || plan.level.gewoon;
  const off = () => gameOver || root.__NRTS_HUMAN_BRITAIN__ || online() || root.__FORT_SCENARIO_V1__ || root.__CAMPAIGN_V1__;
  const sameLand = (a, b) => { const s = root.__SHIPS_V1__; return !s?.nearestIsle || s.nearestIsle(a.x, a.y) === s.nearestIsle(b.x, b.y); };
  function preyFor(c) {
    let best = null, bs = -Infinity; const all = folk('france');
    for (const u of all) {
      if (!outside(u) || !sameLand(c, u) || soldiersNear('france', u.x, u.y, plan.guard)) continue;
      const s = all.reduce((n, q) => n + (dist(q, u) < 170 ? 1 : 0), 0) * 160 - dist(u, c) * .15; if (s > bs) { bs = s; best = u; }
    }
    return best;
  }
  function homeward(reg) {
    const tc = buildings.find(b => b.type === 'towncenter' && b.side === 'britain' && !b.dead), c = centre(reg); R.phase = 'home'; R.since = elapsed; reg.folkHunt = null;
    if (tc && c) { const a = Math.atan2(c.y - tc.y, c.x - tc.x); send(reg, tc.x + Math.cos(a) * 260, tc.y + Math.sin(a) * 260, 'column', a); }
  }
  function raid() {
    if (R.next === null) R.next = level.after; if (off()) return;
    const reg = R.reg && getRegiment(R.reg);
    if (R.reg) {
      const c = reg && !reg.destroyed && centre(reg); if (!c || men(reg).length < 2) { Object.assign(R, fresh(), { next: elapsed + level.every }); return; }
      if (R.phase !== 'home' && soldiersNear('france', c.x, c.y, cfg.soldiers) >= Math.max(3, men(reg).length * .6)) return homeward(reg);
      if (R.phase === 'ride') {
        if (nearestFolk('britain', c, 330)) { R.phase = 'hunt'; R.since = elapsed; begin(reg, plan.seconds); if (men(reg).some(u => isVisibleToFrance(u))) statusEl.textContent = 'Britse ruiters jagen op je boeren!'; }
        else if (elapsed - R.since > plan.patience || !reg.path && Math.hypot(c.x - R.x, c.y - R.y) < 120) homeward(reg);
        else if (!reg.path && elapsed - (R.again || 0) > 4) { R.again = elapsed; send(reg, R.x, R.y, 'column', Math.atan2(R.y - c.y, R.x - c.x)); }
      } else if (R.phase === 'hunt') { if (!reg.folkHunt) homeward(reg); }
      else if (!reg.path && elapsed - R.since > 3 || elapsed - R.since > plan.patience) Object.assign(R, fresh(), { next: elapsed + level.every });
      return;
    }
    // Not while an attack is on its way: then the horse has its place in it.
    if (elapsed < R.next || AI_COMMANDER_V1.state !== 'DEFEND') return; R.next = elapsed + 20;
    const go = activeGroupsV06('britain').filter(r => kind(r) === 'cavalry' && men(r).length >= plan.least && !['broken', 'withdrawing', 'regrouping', 'reforming'].includes(r.cohesionPhase)).sort((a, b) => a.id - b.id)[0]; if (!go) return;
    const c = centre(go), prey = preyFor(c); if (!prey) return;
    Object.assign(R, { reg: go.id, phase: 'ride', since: elapsed, x: prey.x, y: prey.y }); stats.raids++;
    send(go, prey.x, prey.y, 'column', Math.atan2(prey.y - c.y, prey.x - c.x));
  }
  if (typeof aiRegs === 'function') { const baseRegs = aiRegs; aiRegs = function aiRegsWithoutRaiders() { const all = baseRegs(); return R.reg ? all.filter(r => r.id !== R.reg) : all; }; }
  if (typeof aiMilitaryOrder === 'function') { const base = aiMilitaryOrder; aiMilitaryOrder = function aiMilitaryOrderWithRaiders(...args) { const was = commanding; commanding = true; try { return base.apply(this, args); } finally { commanding = was; } }; }

  // The mounted officer of a troop of horse stopped to fire his pistol at every building he rode past, and stayed there alone.
  const baseUnit = updateUnit;
  updateUnit = function updateUnitWithRiders(u, dt) {
    if (u.type !== 'officer' || u.troop !== 'mounted' || u.dead || u.routing || Math.hypot(u.targetX - u.x, u.targetY - u.y) < 40) return baseUnit(u, dt);
    const x = u.x, y = u.y, reg = u.regimentId ? getRegiment(u.regimentId) : null, r = baseUnit(u, dt);
    if (reg && kind(reg) === 'cavalry' && u.x === x && u.y === y && !u.dead && !u.routing) moveToward(u, u.targetX, u.targetY, dt, TYPES.officer.speed);
    return r;
  };

  const baseUpdate = update;
  update = function updateWithFolk(dt) {
    const r = baseUpdate(dt); if (gameOver) return r;
    for (const reg of regiments) if (reg.folkHunt && !reg.destroyed) hunt(reg);
    if ((clock += dt) >= 1) { clock = 0; raid(); }
    return r;
  };

  const api = Object.freeze({ version: '1.0', config: cfg, prey: (u, e) => outside(e) && mayStrike(u), hidden: u => !!u.shelteredIn, begin, raid: () => ({ ...R }), stats: () => ({ ...stats }) });
  root.__FOLK_IN_WAR_V1__ = api;
  root.NRTS?.subsystems?.register?.('folk-in-war-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'peasants as targets, their flight into buildings, hunts and British raids on them' });
})(window);
