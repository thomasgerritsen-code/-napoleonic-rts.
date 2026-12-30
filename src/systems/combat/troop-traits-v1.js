'use strict';
// What sets each kind of soldier apart (open map, NRTS_CONFIG.troopTraits). troops-v1
// gives a kind its figures; here it gets something only it can do, and something
// that is its undoing. One table (config), a handful of rules:
//   vs        - weight of its blows by what it strikes: horse, guns, steady foot, men in flight
//   takes     - what it suffers itself: from a ball, from horse, hand to hand, at long range
//   square    - how well its square holds horse off; reach - how much a hedge of bayonets keeps it off
//   volley    - loads faster standing in line
//   hews      - breaks down an enemy wall or gate by hand: damage a second
//   picks     - aims at officers, drummers and gunners first
//   spent     - after its charge it is out of hand: seconds, damage taken, stamina gone
//   aura      - friends near it take heart; its flight dismays everyone who sees it
//   setUp     - seconds a gun needs after moving; dead - ground too near to hit; bowls - the ball goes on
// Everything is decided by the blow itself: no scans over the army.
(function installTroopTraitsV1(root) {
  const cfg = root.NRTS_CONFIG?.troopTraits;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installTroopTraitsV1(root), { once: true }); return; }
  if (root.__TROOP_TRAITS_V1__ || !root.__TROOPS_V1__) return;
  const NONE = Object.freeze({}), NO = Object.freeze({ vs: NONE, takes: NONE });
  const keyOf = u => u.troop || u.type;
  const traitOf = u => (u && u.kind === 'unit' && cfg.kinds[keyOf(u)]) || NO;
  const regOf = u => u?.regimentId ? getRegiment(u.regimentId) : null;
  const still = u => Math.hypot(u.targetX - u.x, u.targetY - u.y) < 8;
  const stats = { picked: 0, spent: 0, bowled: 0, dismay: 0, heartened: 0, works: 0, tooNear: 0, setUp: 0 };
  let striker = null, bowling = false;

  // Living men of a side near a spot, from the combat grid.
  function around(side, x, y, reach, accept) {
    const out = [], grid = combatBuckets[side]; if (!grid) return out;
    for (let cy = Math.floor((y - reach) / COMBAT_CELL); cy <= Math.floor((y + reach) / COMBAT_CELL); cy++)
      for (let cx = Math.floor((x - reach) / COMBAT_CELL); cx <= Math.floor((x + reach) / COMBAT_CELL); cx++)
        for (const u of grid.get(`${cx},${cy}`) || []) if (!u.dead && Math.hypot(u.x - x, u.y - y) <= reach && accept(u)) out.push(u);
    return out;
  }
  // What a blow by this kind weighs on that victim.
  function weight(by, victim) {
    const vs = by.vs || NONE;
    if (victim.kind !== 'unit') return 1;
    if (victim.routing) return vs.routing || 1;
    if (victim.type === 'cavalry') return vs.cavalry || 1;
    if (victim.type === 'artillery') return vs.guns || 1;
    const reg = regOf(victim);
    if (vs.steady && victim.type === 'infantry' && reg && reg.formation !== 'column' && !reg.skirmish && victim.morale > 45 && still(victim)) return vs.steady;
    return vs.foot || 1;
  }
  const spent = u => u.spentUntilV1 > elapsed;

  const baseDamage = applyDamage;
  applyDamage = function applyDamageByTrait(victim, damage, shock = 8) {
    if (!victim || victim.dead) return baseDamage(victim, damage, shock);
    const by = striker && !striker.dead ? striker : null;
    if (by) {
      damage *= weight(traitOf(by), victim);
      if (by.type === 'cavalry' && by.chargeTimer > 0) shock *= traitOf(by).terror || 1;
    }
    if (victim.kind === 'unit') {
      const t = traitOf(victim).takes || NONE;
      if (by) damage *= by.type === 'cavalry' ? (t.horse || 1) : (t.melee || 1);
      else if (!root.__GRENADE_BLAST__) damage *= t.ball || 1;
      if (spent(victim)) damage *= traitOf(victim).spent.takes;
      const heart = heartOf(victim); if (heart < 1) { shock *= heart; stats.heartened++; }
    }
    const fled = victim.dead;
    const r = baseDamage(victim, damage, shock);
    if (!fled && victim.dead && victim.kind === 'unit') noteLoss(victim);
    return r;
  };

  // ---- the Guard: a pillar while it stands, a disaster when it goes ----
  const hearts = new WeakMap(), fallen = new WeakSet();
  let guards = [], guardAt = -9;
  function guardList() {
    if (elapsed - guardAt > 1 || elapsed < guardAt) {
      guardAt = elapsed; guards = [];
      for (const reg of regiments) { const a = cfg.kinds[reg.troop]?.aura; if (a && !reg.destroyed) { const m = regimentMembers(reg).filter(u => !u.dead && !u.routing); if (m.length > 3) guards.push({ reg, a, c: centroid(m) }); } }
    }
    return guards;
  }
  function heartOf(u) {
    const list = guardList(); if (!list.length) return 1;
    for (const g of list) if (g.reg.side === u.side && g.reg.id !== u.regimentId && Math.hypot(g.c.x - u.x, g.c.y - u.y) < g.a.reach) return g.a.shock;
    return 1;
  }
  function noteLoss(u) { const reg = regOf(u); if (reg && cfg.kinds[reg.troop]?.aura) dismay(reg); }
  function dismay(reg, gone = false) {
    const a = cfg.kinds[reg.troop].aura; if (fallen.has(reg)) return;
    const men = regimentMembers(reg), up = men.filter(u => !u.dead && !u.routing).length;
    hearts.set(reg, Math.max(hearts.get(reg) || 0, men.length, up));
    if (!gone && up > hearts.get(reg) * a.breaks) return;
    fallen.add(reg); stats.dismay++;
    const c = centroid(men.length ? men : [{ x: 0, y: 0 }]);
    for (const u of around(reg.side, c.x, c.y, a.reach * 1.6, q => q.type !== 'worker' && q.regimentId !== reg.id)) u.morale = Math.max(0, u.morale - a.dismay);
    if (typeof statusEl !== 'undefined' && statusEl) statusEl.textContent = 'De Garde wijkt! Het nieuws gaat als een lopend vuur door de linies.';
  }
  // Its men stay in the ranks (steady-line-v1): then it gives way as a whole, stepping back or falling apart.
  const gaveWay = reg => { if (reg && !reg.destroyed && cfg.kinds[reg.troop]?.aura) dismay(reg, true); };
  const baseDissolve = dissolveGroupV06;
  dissolveGroupV06 = function dissolveByTrait(reg, reason, route) { if (route) gaveWay(reg); return baseDissolve(reg, reason, route); };
  const baseRoute = routeUnit;
  routeUnit = function routeUnitByTrait(u) { const was = u.routing, r = baseRoute(u); if (!was && u.routing) noteLoss(u); return r; };

  // ---- shooting and striking ----
  function pick(u, enemy) {
    const p = traitOf(u).picks; if (!p || enemy.kind !== 'unit' || enemy.type === 'officer') return enemy;
    const reach = (TYPES[u.type].range || 0) * (root.__TROOPS_V1__.kinds[u.troop]?.range || 1);
    if (Math.hypot(enemy.x - u.x, enemy.y - u.y) < 60) return enemy;
    let best = null, bd = reach;
    for (const e of around(opposite(u.side), u.x, u.y, reach, q => q.type === 'officer' || q.type === 'drummer' || q.type === 'artillery' || q.type === 'infantry' && regOf(q)?.kind === 'artillery')) {
      const d = Math.hypot(e.x - u.x, e.y - u.y) - (e.type === 'officer' ? 50 : 0); if (d < bd && !(typeof lineOfSight === 'function' && !lineOfSight(u, e))) { bd = d; best = e; }
    }
    if (best) stats.picked++;
    return best || enemy;
  }
  const baseFire = fire;
  fire = function fireByTrait(u, enemy) {
    const t = traitOf(u);
    if (u.type === 'artillery' && enemy) {
      const near = Math.hypot(enemy.x - u.x, enemy.y - u.y);
      if (t.dead && near < t.dead) { stats.tooNear++; return; }
      if (t.setUp && u.standsSinceV1 != null && elapsed - u.standsSinceV1 < t.setUp) { stats.setUp++; return; }
    }
    const aim = enemy && t.picks ? pick(u, enemy) : enemy, before = striker, had = u.reload, n = projectiles.length;
    // Only a blow, never the ball it fires: the ball lands later, with no striker.
    striker = u.type === 'cavalry' || u.attackMode === 'bayonet' ? u : null;
    let r; try { r = baseFire(u, aim); } finally { striker = before; }
    if (u.reload > had && t.volley && still(u) && regOf(u)?.formation === 'line') u.reload *= t.volley;
    if (t.bowls) for (let i = n; i < projectiles.length; i++) projectiles[i].bowlsV1 = { dx: enemy.x - u.x, dy: enemy.y - u.y, by: t.bowls };
    return r;
  };
  // A heavy ball does not stop at the first man: it goes on through the ranks behind.
  if (typeof updateProjectiles === 'function') {
    const base = updateProjectiles;
    updateProjectiles = function updateProjectilesBowling(dt) {
      let heavy = null;
      for (const p of projectiles) if (p.bowlsV1 && !p.dead) (heavy ||= []).push([p, p.target?.x, p.target?.y]);
      const r = base(dt);
      if (heavy && !bowling) for (const [p, x, y] of heavy) if (p.dead && Number.isFinite(x)) {
        const b = p.bowlsV1, d = Math.hypot(b.dx, b.dy) || 1; bowling = true;
        try {
          for (const e of around(opposite(p.side), x + b.dx / d * 55, y + b.dy / d * 55, 60, () => true)) {
            const across = Math.abs((e.x - x) * -b.dy / d + (e.y - y) * b.dx / d), along = (e.x - x) * b.dx / d + (e.y - y) * b.dy / d;
            if (across < 9 && along > 20 && along < 110) { stats.bowled++; dealCombatDamage(p.source, e, p.damage * b.by, 14); }
          }
        } finally { bowling = false; }
      }
      return r;
    };
  }

  // ---- axe and ram: at an enemy wall or gate, once a second ----
  function hew(u, t) {
    u.hewAtV1 = elapsed + 1; const F = root.__FIELDWORKS_V1__; if (!F?.works().length) return;
    let best = null, bd = 24;
    for (const s of F.works()) {
      if (s.side === u.side || s.ruin || Math.abs(s.x - u.x) > 60 || Math.abs(s.y - u.y) > 60) continue;
      const k = s.type === 'fieldgate' ? t.hews.gate : F.barrier(s) ? t.hews.wall : 0; if (!k) continue;
      const d = F.distanceTo(s, u.x, u.y); if (d < bd) { bd = d; best = s; }
    }
    if (!best || around(opposite(u.side), u.x, u.y, 30, () => true).length) return;
    stats.works++; F.batter(best, best.type === 'fieldgate' ? t.hews.gate : t.hews.wall);
    if (!(u.meleeActionUntil > elapsed)) { u.meleeAction = 'strike'; u.meleeActionAt = elapsed; u.meleeActionUntil = elapsed + .54; u.meleeActionFacing = Math.atan2(best.y - u.y, best.x - u.x); }
  }

  // ---- after the charge; guns that must be laid ----
  const baseUnit = updateUnit;
  updateUnit = function updateUnitByTrait(u, dt) {
    const charging = u.chargeTimer > 0, x = u.x, y = u.y, r = baseUnit(u, dt);
    if (u.dead) return r;
    if (u.type === 'infantry') {
      const t = traitOf(u); if (t.hews && !u.routing && !(u.hewAtV1 > elapsed)) hew(u, t);
    } else if (u.type === 'cavalry') {
      const s = traitOf(u).spent;
      // The charge is over: they are blown, scattered, and slow to answer the trumpet.
      if (s && charging && !(u.chargeTimer > 0)) { u.spentUntilV1 = elapsed + s.seconds; u.staminaV1 = Math.max(0, (u.staminaV1 ?? 100) - s.stamina); stats.spent++; }
    } else if (u.type === 'artillery' && Math.hypot(u.x - x, u.y - y) > dt * 4) u.standsSinceV1 = elapsed;
    return r;
  };
  root.NRTS?.events?.on?.('game:reset', () => { guards = []; guardAt = -9; for (const k of Object.keys(stats)) stats[k] = 0; });

  root.__TROOP_TRAITS_V1__ = Object.freeze({ version: '1.0', kinds: cfg.kinds, traitOf, weight, spent, heartOf, gaveWay,
    // How far a rider minds a hedge of bayonets, and how good a hedge this regiment makes.
    squareHold: (rider, reg) => (traitOf(rider).reach || 1) * (cfg.kinds[reg?.troop || 'infantry']?.square || 1),
    stats: () => ({ ...stats }) });
})(window);
