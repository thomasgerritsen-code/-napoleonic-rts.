'use strict';
// Weight and momentum of men and horses (open map, NRTS_CONFIG.troopPhysics).
// - Nobody is at full speed at once, or stops dead: a man takes a step or two, a
//   horse some lengths, a cuirassier's more; a sharp turn costs speed.
// - A shell that bursts throws men aside and off their feet, away from the blow.
// - A man hit but not felled staggers back from where it came.
// Regiments on the march keep the smooth motion of their own (formation followers).
(function installTroopPhysicsV1(root) {
  const cfg = root.NRTS_CONFIG?.troopPhysics;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installTroopPhysicsV1(root), { once: true }); return; }
  if (root.__TROOP_PHYSICS_V1__ || !root.__MELEE_REALISM_V1__) return;
  const M = root.__MELEE_REALISM_V1__, stats = { thrown: 0, felled: 0, staggered: 0 };
  const massOf = u => cfg.mass[u.troop] || cfg.mass[u.type] || 1;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

  // ---- getting under way ----
  let paces = new WeakMap();
  const baseMove = moveToward;
  moveToward = function moveTowardWithWeight(u, tx, ty, dt, speed) {
    if (!u || u.type === 'worker' || u.type === 'artillery' || !(dt > 0)) return baseMove.apply(this, arguments);
    const reg = u.regimentId ? getRegiment(u.regimentId) : null;
    // (So do men filing up to their places on a wall: fort-posts-v1.)
    if (reg && (reg.marchV063?.v064 || reg.fortPost) && !u.routing && !reg.destroyed) { paces.delete(u); return baseMove.apply(this, arguments); }
    // Hand to hand a rider picks his own small steps (cavalry-contact-v1).
    // A few steps into place in the ranks are no run either.
    if (root.__CAVALRY_CONTACT_V1__?.state(u) || Math.hypot(tx - u.x, ty - u.y) < cfg.steps) return baseMove.apply(this, arguments);
    let p = paces.get(u); if (!p) paces.set(u, p = { v: 0, at: -9, dir: 0 });
    const dir = Math.atan2(ty - u.y, tx - u.x);
    if (elapsed - p.at > 0.25) { p.v = 0; p.dir = dir; }
    const turn = Math.abs(wrap(dir - p.dir)); p.dir = dir; p.at = elapsed;
    if (turn > 0.35) p.v *= Math.max(0.35, 1 - (turn - 0.35) * cfg.turnLoss);
    p.v = Math.min(1, p.v + dt / (cfg.start[u.type] || cfg.start.infantry) / massOf(u));
    const k = cfg.least + (1 - cfg.least) * p.v;
    return speed === undefined ? baseMove(u, tx, ty, dt * k) : baseMove(u, tx, ty, dt * k, speed);
  };

  // ---- hit ----
  // The ball or shell this blow came from.
  const near = v => { let best = null, bd = 60 * 60; for (const p of projectiles) { if (p.dead) continue; const d = (p.x - v.x) ** 2 + (p.y - v.y) ** 2; if (d < bd && (p.artillery || p.target === v)) { bd = d; best = p; } } return best; };
  const roll = u => { let n = Math.imul(u.id ^ Math.imul(Math.round(elapsed * 10), 0x9e3779b1), 0x85ebca6b); n = Math.imul(n ^ (n >>> 15), 0xc2b2ae35); return ((n ^ (n >>> 13)) >>> 0) / 4294967296; };
  const baseDamage = dealCombatDamage;
  dealCombatDamage = function dealCombatDamageWithWeight(source, victim, damage, shock = 8) {
    const hp = victim?.hp, ok = victim && victim.kind === 'unit' && !victim.dead && !victim.routing && (victim.type === 'infantry' || victim.type === 'cavalry' || victim.type === 'officer');
    const struck = ok || (victim?.kind === 'unit' && !victim.dead), from = struck ? near(victim) : null, r = baseDamage(source, victim, damage, shock);
    // How he was struck down, for the way he falls (iso view): the way the blow went and its weight.
    if (struck && victim.dead) {
      const by = source && Number.isFinite(source.x) ? source : null, hit = from?.artillery ? from.target : null, burst = hit && hit !== victim;
      const o = burst ? hit : by || from;
      victim.fellV1 = { dir: o ? Math.atan2(victim.y - o.y, victim.x - o.x) : null, shell: !!from?.artillery, power: from?.artillery ? Math.min(1, damage / cfg.fullBlast) : 0 };
    }
    if (!ok || victim.dead || victim.routing || victim.hp >= hp || !from) return r;
    const a = Math.atan2(victim.y - (from.target?.y ?? from.y), victim.x - (from.target?.x ?? from.x));
    const on = Math.hypot(victim.x - (from.target?.x ?? from.x), victim.y - (from.target?.y ?? from.y)) < 3;
    if (from.artillery) {
      // Aside from the burst; the man it lands on goes the way the ball flew.
      const way = on ? Math.atan2(victim.y - from.y, victim.x - from.x) : a, power = Math.min(1, damage / cfg.fullBlast);
      if (M.shove(victim, way, cfg.throwSpeed * power / massOf(victim))) stats.thrown++;
      if (roll(victim) < cfg.fell * power / massOf(victim) && root.__CHARGE_STUMBLE_V1__?.fall(victim, 1.2 + power)) stats.felled++;
    } else if (roll(victim) < cfg.stagger && M.stagger(victim, Math.atan2(from.y - victim.y, from.x - victim.x))) stats.staggered++;
    return r;
  };
  root.NRTS?.events?.on?.('game:reset', () => { paces = new WeakMap(); for (const k of Object.keys(stats)) stats[k] = 0; });
  root.__TROOP_PHYSICS_V1__ = Object.freeze({ version: '1.0', config: cfg, massOf, pace: u => paces.get(u)?.v ?? null, stats: () => ({ ...stats }) });
})(window);
