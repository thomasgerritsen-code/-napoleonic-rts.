'use strict';
// ---------- Sharpshooters v1 (open map only, NRTS_CONFIG.sharpshooter) ----------
// Men with a rifled barrel who belong to no regiment (troops-v1, kind
// 'sharpshooter', `loose`). They walk where they are sent without stopping to
// fire, look for the edge of a wood close by, go down on one knee and shoot at
// officers, drummers and gunners first. Lying still they are not seen until
// somebody comes near; a shot betrays them for a few seconds. Point them at an
// enemy and they stalk him until they have him in range.
// The British commander keeps a few of them on the flank of his army.
(function installSharpshooterV1(root) {
  const cfg = root.NRTS_CONFIG?.sharpshooter;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installSharpshooterV1(root), { once: true }); return; }
  const T = root.__TROOPS_V1__;
  if (root.__SHARPSHOOTER_V1__ || !T?.kinds[cfg.kind]) return;
  const KIND = cfg.kind, stats = { shots: 0, stalked: 0, cover: 0, british: 0, slipped: 0 };
  const is = u => u.troop === KIND, up = u => !u.dead && !u.routing, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const range = () => TYPES.infantry.range * (T.kinds[KIND].range || 1);
  const woods = () => typeof TERRAIN_WOODS !== 'undefined' ? TERRAIN_WOODS : [];
  const inWood = u => woods().some(w => u.x > w.x && u.x < w.x + w.w && u.y > w.y && u.y < w.y + w.h);
  const still = u => Math.hypot(u.targetX - u.x, u.targetY - u.y) < 4;

  // The nearest place just inside a wood, if there is one close by.
  function coverNear(u) {
    let best = null, bd = cfg.seek;
    for (const w of woods()) {
      const x = Math.max(w.x + 12, Math.min(w.x + w.w - 12, u.x)), y = Math.max(w.y + 12, Math.min(w.y + w.h - 12, u.y)), d = Math.hypot(x - u.x, y - u.y);
      if (d > 1 && d < bd && !(typeof waterAtV067 === 'function' && waterAtV067(x, y))) { bd = d; best = { x, y }; }
    }
    return best;
  }

  // ---- one man ----
  const baseUnit = updateUnit;
  updateUnit = function updateSharpshooter(u, dt) {
    if (u.troop !== KIND || u.dead) return baseUnit(u, dt);
    if (u.routing) { u.concealR2 = 0; u.sharpMark = null; return baseUnit(u, dt); }
    if (u.sharpMark) stalk(u);
    const moving = !still(u);
    if (moving) {
      // On the way he holds his fire: he shoots from a rest or not at all.
      u.sharpStill = null; u.concealR2 = 0;
      const t = TYPES.infantry, r = t.range; t.range = 0;
      try { return baseUnit(u, dt); } finally { t.range = r; }
    }
    if (u.sharpStill == null) {
      u.sharpStill = elapsed;
      const c = !u.sharpSought && !inWood(u) && !raised(u) ? coverNear(u) : null; u.sharpSought = true;
      if (c) { u.targetX = c.x; u.targetY = c.y; stats.cover++; }
    }
    const quiet = elapsed - (u.sharpShotAt ?? -99) > cfg.betray && elapsed - u.sharpStill > cfg.settle;
    const near = root.__SNIPER_NEST_V1__?.seen(u) || (inWood(u) ? cfg.seenInWood : cfg.seen); u.concealR2 = quiet ? near * near : 0;
    return baseUnit(u, dt);
  };
  // Up on a wall he stays where he was put.
  const raised = u => !!root.__FIELDWORKS_V1__?.ext?.raised?.(u);
  const baseFire = fire;
  fire = function fireSharpshooter(u, enemy) {
    if (u.troop !== KIND) return baseFire(u, enemy);
    const n = projectiles.length, r = baseFire(u, enemy);
    if (projectiles.length > n) { u.sharpShotAt = elapsed; u.musketShotAt = elapsed; u.musketReload = u.reload; stats.shots++; }
    return r;
  };
  // After his quarry: up to where he can hit it, no nearer.
  function stalk(u) {
    if (elapsed < (u.sharpNext || 0)) return; u.sharpNext = elapsed + .7;
    const e = units.find(q => q.id === u.sharpMark);
    if (!e || !up(e) || e.side === u.side) { u.sharpMark = null; return; }
    const d = dist(u, e), want = range() * .92;
    if (u.nestUp && d < range() * root.__SNIPER_NEST_V1__.config.range) return;      // he need not come down for this one
    if (d > want) { const k = want * .97 / d; go(u, e.x + (u.x - e.x) * k, e.y + (u.y - e.y) * k); }
    else if (!still(u)) go(u, u.x, u.y);
  }
  function go(u, x, y) {
    u.targetX = Math.max(20, Math.min(WORLD.width - 20, x)); u.targetY = Math.max(20, Math.min(WORLD.height - 20, y)); u.task = null; u.sharpSought = false;
  }

  // ---- orders: a click on an enemy sends them after him ----
  function hook() {
    if (typeof issueMove !== 'function' || issueMove.sharpshooterV1) return;
    const base = issueMove;
    const hooked = function issueMoveSharpshooters(x, y, ...rest) {
      const mine = [...selectedUnits].filter(u => up(u) && is(u));
      if (!mine.length) return base(x, y, ...rest);
      for (const u of mine) { u.sharpMark = null; u.sharpSought = false; }
      let prey = null, bd = 26;
      for (const e of units) if (e.side !== mine[0].side && up(e)) { const d = Math.hypot(e.x - x, e.y - y); if (d < bd && (e.side === 'france' || isVisibleToFrance(e))) { bd = d; prey = e; } }
      if (!prey) return base(x, y, ...rest);
      const others = [...selectedUnits].filter(u => !is(u));
      if (others.length) { for (const u of mine) selectedUnits.delete(u); try { base(x, y, ...rest); } finally { for (const u of mine) selectedUnits.add(u); } }
      for (const u of mine) { u.sharpMark = prey.id; u.sharpNext = 0; }
      stats.stalked++; statusEl.textContent = `${mine.length === 1 ? 'De scherpschutter besluipt' : 'De scherpschutters besluipen'} ${NAMES[prey.type] || 'het doelwit'}.`;
    };
    Object.assign(hooked, base); hooked.sharpshooterV1 = true; issueMove = hooked;
  }
  const NAMES = { officer: 'de officier', drummer: 'de tamboer', artillery: 'het kanon', cavalry: 'de ruiter', infantry: 'de soldaat' };
  hook();

  // ---- the British commander's own ----
  let clock = 0, nextHire = cfg.ai.after;
  function british() {
    if (root.__NRTS_HUMAN_BRITAIN__ || root.__FORT_SCENARIO_V1__ || root.__CAMPAIGN_V1__ || gameOver) return;
    const men = units.filter(u => u.side === 'britain' && is(u) && up(u));
    if (elapsed > nextHire) {
      nextHire = elapsed + cfg.ai.every; const b = buildings.find(q => q.side === 'britain' && q.type === 'barracks' && !q.dead && q.complete && q.queue.length < 3);
      if (b && T.strength('britain', KIND) < cfg.ai.most) for (let i = 0; i < 2; i++) {
        if (!canAfford('britain', T.costOf(KIND)) || !queueUnitForBuilding('britain', b, 'infantry')) break;
        pay('britain', T.kinds[KIND].extra); const item = b.queue[b.queue.length - 1]; item.troop = KIND; item.label = T.kinds[KIND].label; item.time *= T.kinds[KIND].time; stats.british++;
      }
    }
    if (!men.length) return;
    const foes = regiments.filter(r => r.side === 'france' && !r.destroyed).map(r => centroid(regimentMembers(r).filter(up))).filter(c => c && Number.isFinite(c.x));
    const own = regiments.filter(r => r.side === 'britain' && !r.destroyed).map(r => centroid(regimentMembers(r).filter(up))).filter(c => c && Number.isFinite(c.x));
    men.forEach((u, i) => {
      const danger = nearestEnemyEntity(u, cfg.ai.flee);
      if (danger?.kind === 'unit') { const d = dist(u, danger) || 1; go(u, u.x + (u.x - danger.x) / d * 240, u.y + (u.y - danger.y) / d * 240); stats.slipped++; return; }
      const friend = own.sort((p, q) => dist(p, u) - dist(q, u))[0]; let foe = null, bd = cfg.ai.reach;
      for (const c of foes) { const d = dist(c, friend || u); if (d < bd) { bd = d; foe = c; } }
      if (foe) {
        const d = dist(u, foe), want = range() * .85; if (d < range() * .97 && still(u)) return;
        const base = friend || u, a = Math.atan2(base.y - foe.y, base.x - foe.x) + (i % 2 ? -1 : 1) * (.45 + .12 * (i >> 1)); go(u, foe.x + Math.cos(a) * want, foe.y + Math.sin(a) * want);
      } else if (friend && dist(u, friend) > 260) go(u, friend.x + 90, friend.y + (i % 2 ? -1 : 1) * 110);
    });
  }
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithSharpshooters(dt) { const r = baseBuildings(dt); if ((clock += dt) >= 2) { clock = 0; hook(); british(); } return r; };
  root.NRTS?.events?.on?.('game:reset', () => { clock = 0; nextHire = cfg.ai.after; for (const k of Object.keys(stats)) stats[k] = 0; });

  const api = Object.freeze({ version: '1.0', kind: KIND, range, coverNear, wants: () => { let n = 0; for (const u of selectedUnits) if (up(u)) { if (!is(u)) return false; n++; } return n > 0; }, kneels: u => is(u) && !u.nestUp && u.sharpStill != null && elapsed - u.sharpStill > .6, stats: () => ({ ...stats }) });
  root.__SHARPSHOOTER_V1__ = api;
  root.NRTS?.subsystems?.register?.('sharpshooter-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'riflemen outside the regiments: cover, concealment, stalking, and the British commander\'s own' });
})(window);
