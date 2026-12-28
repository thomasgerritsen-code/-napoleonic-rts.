'use strict';
// ---------- Fort yard v1 (open map only, NRTS_CONFIG.fieldworks.yard) ----------
// What stands inside a fort:
//   - Kruitmagazijn: guns close by are supplied again (they carry no more than
//     cavalry-artillery gave them). Shot to pieces it goes up, and takes men and
//     walls around it along, friend and foe: keep it away from the wall.
//   - Commandopost: troops in the yard round it get their spirits back.
// Both are fieldworks (built, battered and mended as the walls are), but no
// part of a wall; nobody walks through them.
(function installFortYardV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks?.yard;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortYardV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__FORT_YARD_V1__) return;
  const KIND = { fieldmagazine: cfg.magazine, fieldpost: cfg.post }, stats = { rounds: 0, blasts: 0, hurt: 0, heartened: 0 };
  const say = text => { statusEl.textContent = text; }, fuses = [];
  let list = [];

  // ---- putting it down: one tap ----
  function plan(type, a, b) {
    const k = KIND[type], pieces = [{ x: b.x, y: b.y, angle: 0, length: k.size, depth: k.size }], mine = F.works().filter(s => s.side === 'france' && s.type === type && !s.ruin);
    let problem = mine.length >= k.max ? `hoogstens ${k.max}` : F.blocked(b.x, b.y);
    const room = k.size / 2 + 14;
    if (!problem && F.works().some(s => !s.ruin && F.distanceTo(s, b.x, b.y) < room)) problem = 'te dicht op een muur of ander werk';
    if (!problem && !canAfford('france', k.cost)) problem = `niet genoeg grondstoffen, ${F.costText(k.cost)} nodig`;
    return { pieces, cost: k.cost, name: k.label, problem };
  }
  function build(type, p, workers = F.chosenWorkers()) {
    if (!workers.length || F.online() || gameOver) return null;
    const q = plan(type, p, p), k = KIND[type]; if (q.problem) { say(`${k.label} kan hier niet: ${q.problem}.`); return null; }
    pay('france', k.cost); const s = F.make('france', type, p.x, p.y, 0, k.size);
    F.assign(workers); updateHud(true); say(`${k.label} wordt gebouwd (${F.costText(k.cost)}).`); return s;
  }

  // ---- the magazine goes up ----
  function explode(s) {
    const k = cfg.magazine; stats.blasts++; s.blown = true;
    say('Het kruitmagazijn vliegt de lucht in!');
    // Fire and smoke in quick succession, from the middle outwards.
    for (let i = 0; i < 12; i++) { const a = i * 2.4, d = Math.sqrt(i / 12) * k.radius * 0.5; fuses.push({ x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d, at: elapsed + i * 0.06, size: i ? 1.5 : 2.6 }); }
    const before = root.__GRENADE_BLAST__; root.__GRENADE_BLAST__ = true;      // no wall or trench covers against this
    try {
      for (const u of [...units]) { const d = u.dead ? Infinity : Math.hypot(u.x - s.x, u.y - s.y); if (d < k.radius) { const f = 1 - d / k.radius * 0.8; applyDamage(u, k.damage * f, k.shock * f); stats.hurt++; } }
    } finally { root.__GRENADE_BLAST__ = before; }
    for (const q of [...F.works()]) { const d = q === s || q.ruin || q.type === 'fieldditch' ? Infinity : F.distanceTo(q, s.x, s.y); if (d < k.radius) F.batter(q, k.works * (1 - d / k.radius * 0.7)); }
    for (const b of buildings) if (!b.dead) { const d = Math.hypot(b.x - s.x, b.y - s.y); if (d < k.radius + 30) applyDamage(b, k.works * 0.6, 0); }
  }

  // ---- what they do for the troops, twice a second ----
  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithYard(dt) {
    baseBuildings(dt);
    while (fuses.length && fuses[0].at <= elapsed) { const f = fuses.shift(); root.__GRENADES_V1__?.bursts().push({ x: f.x, y: f.y, t: elapsed, size: f.size }); if (typeof spawnSmoke === 'function') spawnSmoke(f.x, f.y, 5); }
    if (!list.length && !F.works().length) return;
    if ((clock += dt) < 0.5) return;
    const step = clock; clock = 0; list = F.works().filter(s => KIND[s.type]);
    for (const s of list) {
      if (s.type === 'fieldmagazine' && s.ruin && !s.blown && s.wasUp) explode(s);
      if (s.complete && !s.ruin) { s.wasUp = true; s.blown = false; }
      if (!s.complete || s.ruin) continue;
      const k = KIND[s.type];
      if (s.type === 'fieldmagazine') {
        s.stock = (s.stock || 0) + step;
        if (s.stock < k.seconds) continue;
        s.stock = 0;
        for (const u of units) {
          if (u.type !== 'artillery' || u.dead || u.side !== s.side || Math.hypot(u.x - s.x, u.y - s.y) > k.reach) continue;
          const a = root.__CAVALRY_ARTILLERY_V1__?.ammo(u); if (!a) continue;
          if (a.round < 24) { a.round++; stats.rounds++; }
          if (a.grape < 10 && (u.grapeTurn = !u.grapeTurn)) a.grape++;
        }
      } else for (const u of units) if (!u.dead && u.side === s.side && u.type !== 'worker' && u.morale < 100 && Math.hypot(u.x - s.x, u.y - s.y) < k.reach) { u.morale = Math.min(100, u.morale + k.morale * step); stats.heartened++; }
    }
  };

  // ---- nobody walks through them ----
  const baseUnit = updateUnit;
  updateUnit = function updateUnitRoundYard(u, dt) {
    const r = baseUnit(u, dt); if (!list.length || u.dead || (u.type === 'worker' && u.task === 'build')) return r;
    for (const s of list) {
      if (s.ruin || !F.stands(s)) continue;
      const dx = u.x - s.x, dy = u.y - s.y, min = s.length / 2 + 4; if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d = Math.hypot(dx, dy) || 1; if (d >= min) continue;
      // Pushed out, and a little sideways, so that he comes round it.
      const side = (u.targetX - u.x) * dy - (u.targetY - u.y) * dx > 0 ? 1 : -1, a = Math.atan2(dy, dx) + side * -0.04;
      u.x = s.x + Math.cos(a) * min; u.y = s.y + Math.sin(a) * min;
    }
    return r;
  };
  root.NRTS?.events?.on?.('game:reset', () => { list = []; fuses.length = 0; });

  const tool = (type, title, intro) => F.addTool(type, { action: `build-${type}`, html: `${KIND[type].label}<br><small>${F.costText(KIND[type].cost)}</small>`, cost: KIND[type].cost, able: () => true, plan: (a, b) => plan(type, a, b), place: (a, b) => !!build(type, b), title, hint: `Tik waar ${type === 'fieldpost' ? 'de commandopost' : 'het kruitmagazijn'} moet komen`, intro });
  tool('fieldmagazine', 'Vult kanonnen in de buurt bij met kogels en kartetsen. Ontploft als het kapotgeschoten wordt!', 'Tik op een veilige plek, uit de buurt van de muur: het magazijn ontploft als het kapotgeschoten wordt.');
  tool('fieldpost', 'Troepen in de buurt herstellen hun moreel sneller.', 'Tik op een plek op de binnenplaats voor de commandopost.');

  const api = Object.freeze({ version: '1.0', config: cfg, plan, build, explode, stats: () => ({ ...stats, standing: list.filter(s => s.complete && !s.ruin).length }) });
  root.__FORT_YARD_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-yard-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'powder magazine and command post inside a fort' });
})(window);
