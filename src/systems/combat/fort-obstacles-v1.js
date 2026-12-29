'use strict';
// ---------- Fort obstacles v1 (open map only, NRTS_CONFIG.fieldworks) ----------
// What was laid before a work to keep the enemy under its fire:
//   - Verhakking: felled trees with sharpened crowns. Foot soldiers struggle
//     through it, horses hardly at all.
//   - Spaanse ruiters: beams set with stakes. They stop horses and end a
//     charge; also for closing a road, a gateway or a breach.
//   - Palissade: a wall of stakes, cheap and soon up, but weaker than stone and
//     worse cover. It is a `fieldwall` with `palisade` set, so gates, walkways,
//     towers and a ditch go with it.
// Obstacles hurt nobody; they hold up. The enemy clears them away while he is
// in them, artillery breaks them, peasants mend them.
(function installFortObstaclesV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.obstacles;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortObstaclesV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__FORT_OBSTACLES_V1__) return;
  const TYPES_OF = { abatis: 'fieldabatis', cheval: 'fieldcheval' }, KIND = { fieldabatis: cfg.abatis, fieldcheval: cfg.cheval, fieldbarricade: all.barricade };
  const stats = { held: 0, chargesBroken: 0, cleared: 0 }, say = text => { statusEl.textContent = text; };
  const own = () => F.works().filter(s => KIND[s.type]);

  // ---- laying a line ----
  function plan(name, a, b, workers = F.chosenWorkers()) {
    const k = cfg[name], type = TYPES_OF[name], d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.round(d / k.length)), angle = d > 1 ? Math.atan2(b.y - a.y, b.x - a.x) : 0;
    const p = { a, b, angle, type, name: `${k.label} ${n} ×`, cost: F.times(k.cost, n), pieces: [], problem: null };
    if (d < k.length * 0.5) { p.problem = 'sleep een lijn'; return p; }
    const mine = own();
    if (mine.filter(s => s.side === 'france').length + n > cfg.max) p.problem = `hoogstens ${cfg.max} hindernissen`;
    // The points of the trees away from the fort, or else from the peasants.
    const walls = F.works().filter(s => s.side === 'france' && F.barrier(s) && Math.hypot(s.x - a.x, s.y - a.y) < 700), from = centroid(walls.length ? walls : workers);
    const outer = ((a.x + b.x) / 2 - from.x) * -Math.sin(angle) + ((a.y + b.y) / 2 - from.y) * Math.cos(angle) < 0 ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      p.problem = p.problem || F.blocked(x, y) || (mine.some(s => !s.ruin && Math.hypot(s.x - x, s.y - y) < k.length * 0.5) ? 'hier ligt al een hindernis' : F.workAt(x, y) ? 'hier staat een muur' : root.__FORT_DITCH_V1__?.ditchAt(x, y) ? 'in de gracht' : null);
      p.pieces.push({ x, y, angle, length: d / n, depth: k.depth, outer });
    }
    if (!p.problem && !canAfford('france', p.cost)) p.problem = `niet genoeg grondstoffen, ${F.costText(p.cost)} nodig`;
    return p;
  }
  function build(name, a, b, workers = F.chosenWorkers()) {
    if (!workers.length || F.online() || gameOver) return 0;
    const p = plan(name, a, b, workers), label = cfg[name].label; if (p.problem) { say(`${label} kan niet: ${p.problem}.`); return 0; }
    pay('france', p.cost);
    for (const q of p.pieces) F.make('france', p.type, q.x, q.y, q.angle, q.length, false, { outer: q.outer });
    F.assign(workers); updateHud(true); say(`${label}: ${p.pieces.length} × uitgezet (${F.costText(p.cost)}).`);
    return p.pieces.length;
  }

  // ---- in it ----
  const cells = new Map(), CELL = 64; let key = '', count = 0, clock = 0;
  function refresh() {
    let k = ''; for (const s of F.works()) if (KIND[s.type]) k += s.id + (s.ruin ? 'r' : F.stands(s) ? 's' : 'b');
    if (k === key) return; key = k; count = 0; cells.clear();
    for (const s of own()) if (F.stands(s)) {
      count++;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = Math.floor(s.x / CELL + i) + ':' + Math.floor(s.y / CELL + j); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(s); }
    }
  }
  function at(x, y) {
    if (!count) return null;
    for (const s of cells.get(Math.floor(x / CELL) + ':' + Math.floor(y / CELL)) || []) if (!s.ruin && F.distanceTo(s, x, y) <= KIND[s.type].depth / 2) return s;
    return null;
  }
  const baseUnit = updateUnit;
  updateUnit = function updateUnitInObstacle(u, dt) {
    if (!count || u.dead || u.type === 'worker') return baseUnit(u, dt);
    const px = u.x, py = u.y, r = baseUnit(u, dt); if (u.dead || (u.x === px && u.y === py)) return r;
    const s = at(u.x, u.y); if (!s) return r;
    const k = KIND[s.type], heavy = u.type === 'cavalry' || u.type === 'artillery' || u.troop === 'mounted', pace = s.side === u.side ? cfg.own : heavy ? k.heavy : k.foot;
    u.x = px + (u.x - px) * pace; u.y = py + (u.y - py) * pace; stats.held++;
    if (u.chargeTimer > 0 || u.chargeMomentumV1) { stats.chargesBroken++; u.chargeTimer = 0; u.chargeMomentumV1 = 0; }
    if (s.side !== u.side && !heavy && (s.hp -= (k.clearing || cfg.clearing) * dt) <= 0) { s.hp = 0; s.construction = 0; s.ruin = true; stats.cleared++; if (s.side === 'france') say(`${k.label} opgeruimd door de vijand!`); }
    return r;
  };
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithObstacles(dt) {
    baseBuildings(dt);
    const works = F.works(); if (!works.length && !count) return;
    // Stakes are up sooner than stone.
    for (const s of works) if (s.palisade && s.complete) s.raised = undefined;
      else if (s.palisade) { const was = s.raised ?? s.construction; if (s.construction > was) s.construction = Math.min(0.999, s.construction + (s.construction - was) * (all.palisade.pace - 1)); s.raised = s.construction; }
    if ((clock += dt) >= 0.2) { clock = 0; refresh(); }
  };
  root.NRTS?.events?.on?.('game:reset', () => { key = ''; count = 0; cells.clear(); });

  // ---- the buttons ----
  const html = (label, cost) => `${label}<br><small>${F.costText(cost)} per stuk</small>`;
  F.addTool('palisade', { action: 'build-palisade', html: html('Palissade', all.palisade.cost), cost: all.palisade.cost, able: () => true,
    plan: (a, b) => { const p = F.planLine(a, b, all.palisade); return { ...p, name: `Palissade ${p.pieces.length} ×` }; }, place: (a, b) => { F.buildWall(a, b, F.chosenWorkers(), true); return false; },
    title: 'Muur van puntige palen: goedkoop en snel, maar zwakker dan steen.', hint: 'Sleep een lijn voor de palissade', intro: 'Sleep een lijn voor de palissade. Poort, weergang, toren en gracht passen er ook bij.' });
  const TITLE = { abatis: 'Omgehakte bomen met scherpe takken: vijandelijke infanterie komt er langzaam doorheen. Leg hem onder je eigen vuur.', cheval: 'Balken met punten: houden ruiters tegen en breken een charge. Ook om een bres of weg te sluiten.' };
  for (const name of ['abatis', 'cheval']) F.addTool(name, { action: `build-${TYPES_OF[name]}`, html: html(cfg[name].label, cfg[name].cost), cost: cfg[name].cost, able: () => true, plan: (a, b) => plan(name, a, b), place: (a, b) => { build(name, a, b); return false; },
    title: TITLE[name], hint: `Sleep een lijn voor de ${cfg[name].label.toLowerCase()}`, intro: TITLE[name] });

  const api = Object.freeze({ version: '1.0', config: cfg, plan, build, at: (x, y) => { refresh(); return at(x, y); }, stats: () => ({ ...stats, standing: count }) });
  root.__FORT_OBSTACLES_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-obstacles-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'abatis, chevaux de frise and palisades before and round a fort' });
})(window);
