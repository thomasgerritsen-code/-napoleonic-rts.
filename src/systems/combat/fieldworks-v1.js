'use strict';
// ---------- Fieldworks v1 (open map only, NRTS_CONFIG.fieldworks) ----------
// The separate parts of a fort. Peasants raise a breast-high wall along a line
// the player drags, in short pieces that each stand, suffer and are mended on
// their own; a gate is set into a standing wall.
//   - Cover: a man up to coverDepth behind his own wall takes less from a shot
//     that has to cross it. Lobbed shells and grenades drop in behind it.
//   - Passage: nobody is locked in or out. Men climb over slowly (an enemy on
//     top is exposed), horses and guns barely get across, a charge breaks on
//     it. A gate lets its own side through at full pace.
//   - Artillery landing by a piece batters it down to rubble; peasants mend it.
// The pieces are not buildings: they do not count for victory, population or
// the building AI. They are kept in one list, as the trenches are.
(function installFieldworksV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFieldworksV1(root), { once: true }); return; }
  if (root.__FIELDWORKS_V1__ || typeof applyDamage !== 'function' || typeof updateUnit !== 'function') return;

  const works = [];
  const stats = { placed: 0, gates: 0, covered: 0, climbing: 0, chargesBroken: 0, shellHits: 0, ruined: 0, repairs: 0 };
  // The builders' own code reads a site's label here.
  const KINDS = { fieldwall: cfg.wall, fieldgate: cfg.gate, fieldwalk: cfg.walk, fieldbattery: cfg.battery, forttower: cfg.tower, fieldditch: cfg.ditch, fieldabatis: cfg.obstacles.abatis, fieldcheval: cfg.obstacles.cheval, fieldmagazine: cfg.yard.magazine, fieldpost: cfg.yard.post, fieldbarricade: cfg.barricade, fieldearth: cfg.earth, fieldladder: cfg.storm.ladder, fieldfascine: cfg.storm.fascine, fieldlookout: cfg.nests.lookout, fieldguerite: cfg.nests.guerite };
  for (const [type, k] of Object.entries(KINDS)) BUILDINGS[type] = { w: 32, h: 32, hp: k.hp, label: k.label, cost: { ...k.cost } };
  const kindOf = s => s.palisade ? cfg.palisade : KINDS[s.type];
  // A walkway or the buildings of the yard lie behind the wall, a ditch and obstacles before it: none is part of its line.
  const LOOSE = new Set(['fieldwalk', 'fieldditch', 'fieldabatis', 'fieldcheval', 'fieldmagazine', 'fieldpost', 'fieldbarricade', 'fieldladder', 'fieldfascine', 'fieldlookout', 'fieldguerite']);
  const barrier = s => !LOOSE.has(s.type), round = s => s.type === 'forttower' || s.type === 'fieldmagazine' || s.type === 'fieldpost' || s.type === 'fieldlookout' || s.type === 'fieldguerite';
  // Filled in by fort-posts-v1: is this man up on a walkway or platform of his own?
  // By fort-storm-v1: the pace of an enemy who has a ladder here, or 0.
  const ext = { raised: () => false, holds: () => false, ladder: () => 0, aside: null };
  const online = () => !!root.__ONLINE_MATCH_V1__?.active;
  const stands = s => !s.ruin && s.construction >= 0.5;
  const say = text => { statusEl.textContent = text; };
  const costText = goodsText;
  const times = (c, n) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Math.ceil(v * n)]));

  // ---- geometry ----
  const ends = s => { const dx = Math.cos(s.angle) * s.length / 2, dy = Math.sin(s.angle) * s.length / 2; return [{ x: s.x - dx, y: s.y - dy }, { x: s.x + dx, y: s.y + dy }]; };
  function distanceTo(s, x, y) {
    if (round(s)) return Math.max(0, Math.hypot(x - s.x, y - s.y) - s.length / 2);
    const c = Math.cos(s.angle), n = Math.sin(s.angle), dx = x - s.x, dy = y - s.y;
    return Math.hypot(Math.max(0, Math.abs(dx * c + dy * n) - s.length / 2), dy * c - dx * n);
  }
  // Does the straight line a-b cross this piece?
  function crosses(s, ax, ay, bx, by) {
    if (round(s)) { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(ax + dx * t - s.x, ay + dy * t - s.y) < s.length / 2; }
    const c = Math.cos(s.angle), n = Math.sin(s.angle), va = (ay - s.y) * c - (ax - s.x) * n, vb = (by - s.y) * c - (bx - s.x) * n;
    if (va * vb > 0 || va === vb) return false;
    const t = va / (va - vb), x = ax + (bx - ax) * t - s.x, y = ay + (by - ay) * t - s.y;
    return Math.abs(x * c + y * n) <= s.length / 2 + 1;
  }
  const workAt = (x, y, reach = cfg.thickness) => {
    for (const s of works) if (Math.abs(x - s.x) < 40 && Math.abs(y - s.y) < 40 && barrier(s) && stands(s) && distanceTo(s, x, y) <= reach) return s;
    return null;
  };

  // ---- where a line may run ----
  const spotBlocked = (x, y) => {
    if (x < 60 || y < 60 || x > WORLD.width - 60 || y > WORLD.height - 60) return 'te dicht bij de rand van de kaart';
    if (typeof riverHitV067 === 'function' && typeof RIVER_NAV_HALF_WIDTH_V067 === 'number') {
      const hit = riverHitV067(x, y); if (hit && hit.distance < RIVER_NAV_HALF_WIDTH_V067 + 14) return 'door de rivier';
    }
    if (buildings.some(b => !b.dead && Math.abs(b.x - x) < b.w / 2 + 14 && Math.abs(b.y - y) < b.h / 2 + 14)) return 'door een gebouw';
    for (const v of root.VILLAGE_SCENERY_V4 || []) for (const h of v.houses || [])
      if (Math.hypot(h.x - x, h.y - y) < Math.hypot((h.solid || h).w, (h.solid || h).h) / 2 + 10) return 'door een huis';
    return null;
  };
  // A new line joins the end of a standing one close by.
  function snap(p) {
    let best = p, bd = cfg.snap;
    for (const s of works) if (s.side === 'france' && barrier(s)) for (const e of round(s) ? [s] : ends(s)) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = e; } }
    return { x: best.x, y: best.y };
  }
  function planLine(a, b, k = cfg.wall) {
    a = snap(a); b = snap(b);
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / cfg.pieceLength - .15)), angle = Math.atan2(b.y - a.y, b.x - a.x);
    const plan = { a, b, angle, pieces: [], cost: times(k.cost, n), problem: null };
    if (d < cfg.pieceLength * 0.6) { plan.problem = 'sleep een langere lijn'; return plan; }
    const own = works.filter(s => s.side === 'france' && barrier(s)).length;
    if (own + n > cfg.maxPieces) plan.problem = `hoogstens ${cfg.maxPieces} stukken muur`;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const old = works.some(s => s.side === 'france' && barrier(s) && !round(s) && Math.hypot(s.x - x, s.y - y) < cfg.pieceLength * 0.4);
      plan.problem = plan.problem || (old ? 'hier staat al een muur' : spotBlocked(x, y));
      plan.pieces.push({ x, y, length: d / n + 2 });
    }
    if (!plan.problem && !canAfford('france', plan.cost)) plan.problem = `niet genoeg grondstoffen: ${costText(plan.cost)} nodig`;
    return plan;
  }
  function make(side, type, x, y, angle, length, complete = false, more = null) {
    const k = more?.palisade ? cfg.palisade : KINDS[type];
    const s = { id: nextId++, kind: 'fieldwork', type, side, x, y, w: 32, h: 32, angle, length, maxHp: k.hp, hp: complete ? k.hp : k.hp * 0.05,
      construction: complete ? 1 : 0.05, complete, dead: false, ruin: false, open: false, ...more };
    works.push(s); return s;
  }

  // ---- building and mending ----
  const chosenWorkers = () => [...selectedUnits].filter(u => !u.dead && u.type === 'worker' && u.side === 'france');
  const sites = side => works.filter(s => s.side === side && !s.ruin && !s.complete);
  function sendTo(u, s) { u.task = 'build'; u.buildingTarget = s; u.fieldworker = true; u.targetX = s.x; u.targetY = s.y; }
  // Everyone to a piece of his own as far as there are any, the nearest first.
  function assign(workers) {
    const taken = new Map();
    for (const u of units) if (!u.dead && u.task === 'build' && u.buildingTarget?.kind === 'fieldwork' && !workers.includes(u)) taken.set(u.buildingTarget, (taken.get(u.buildingTarget) || 0) + 1);
    for (const u of workers) {
      let best = null, bd = Infinity;
      for (const s of sites(u.side)) { const d = Math.hypot(s.x - u.x, s.y - u.y) + (taken.get(s) || 0) * 400 + (s.later || 0) * 4000; if (d < bd) { bd = d; best = s; } }
      if (!best) { u.fieldworker = false; continue; }
      taken.set(best, (taken.get(best) || 0) + 1); sendTo(u, best);
    }
  }
  function buildWall(a, b, workers = chosenWorkers(), palisade = false) {
    if (!workers.length || online() || gameOver) return 0;
    const plan = planLine(a, b, palisade ? cfg.palisade : cfg.wall), label = palisade ? 'Palissade' : 'Muur';
    if (plan.problem) { say(`${label} kan hier niet: ${plan.problem}.`); return 0; }
    pay('france', plan.cost);
    for (const p of plan.pieces) make('france', 'fieldwall', p.x, p.y, plan.angle, p.length, false, palisade ? { palisade } : null);
    stats.placed += plan.pieces.length; assign(workers); updateHud(true);
    say(`${label} van ${plan.pieces.length} ${plan.pieces.length === 1 ? 'stuk' : 'stukken'} uitgezet (${costText(plan.cost)}).`);
    return plan.pieces.length;
  }
  // A gate takes the place of the piece pointed at and the one next to it.
  function gateSpot(x, y) {
    let s = null, bd = cfg.gateReach;
    for (const q of works) if (q.side === 'france' && q.type === 'fieldwall' && !q.ruin) { const d = distanceTo(q, x, y); if (d < bd) { bd = d; s = q; } }
    if (!s) return null;
    const turn = q => { const d = Math.abs(q.angle - s.angle) % Math.PI; return Math.min(d, Math.PI - d); };
    const next = works.filter(q => q !== s && q.side === s.side && q.type === 'fieldwall' && !q.ruin && turn(q) < 0.12 && Math.hypot(q.x - s.x, q.y - s.y) < cfg.pieceLength * 1.4)
      .sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0];
    return next ? { from: [s, next], x: (s.x + next.x) / 2, y: (s.y + next.y) / 2, angle: s.angle, length: s.length + next.length - 2 }
      : { from: [s], x: s.x, y: s.y, angle: s.angle, length: s.length };
  }
  // Pieces that make room for a gate or a gun, with the walkway behind them.
  function takeOut(pieces) {
    const ids = new Set(pieces.map(s => s.id));
    for (let i = works.length - 1; i >= 0; i--) if (ids.has(works[i].id) || ids.has(works[i].wall)) works.splice(i, 1);
  }
  function buildGate(x, y, workers = chosenWorkers()) {
    if (!workers.length || online() || gameOver) return null;
    const g = gateSpot(x, y);
    if (!g) { say('Een poort komt in een muur: wijs een stuk muur aan.'); return null; }
    if (!canAfford('france', cfg.gate.cost)) { say(shortageText(cfg.gate.cost)); return null; }
    pay('france', cfg.gate.cost);
    takeOut(g.from);
    const gate = make('france', 'fieldgate', g.x, g.y, g.angle, g.length);
    stats.gates++; assign(workers); updateHud(true); say(`Poort in de muur wordt gebouwd (${costText(cfg.gate.cost)}).`);
    return gate;
  }
  const damaged = (side, workers) => works.filter(s => s.side === side && (s.ruin || (s.complete && s.hp < s.maxHp - 1)) &&
    workers.some(u => Math.hypot(u.x - s.x, u.y - s.y) < cfg.repairReach));
  const repairCost = s => times(kindOf(s).cost, s.ruin ? 1 : (1 - s.hp / s.maxHp) * 0.5);
  function repair(workers = chosenWorkers()) {
    if (!workers.length || online()) return 0;
    const c = centroid(workers); let n = 0;
    for (const s of damaged('france', workers).sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y))) {
      const cost = repairCost(s); if (!canAfford('france', cost)) break;
      pay('france', cost);
      s.construction = s.ruin ? 0.05 : Math.max(0.05, s.hp / s.maxHp); s.ruin = false; s.complete = false; n++;
    }
    stats.repairs += n; assign(workers); updateHud(true);
    say(n ? `${n} ${n === 1 ? 'stuk wordt' : 'stukken worden'} hersteld.` : 'Niets te herstellen, of niet genoeg hout.');
    return n;
  }
  function batter(s, damage) {
    if (s.ruin) return;
    s.hp -= damage; s.hitAt = elapsed;
    if (!s.complete) s.construction = Math.max(0.05, s.hp / s.maxHp);
    if (s.hp > 0) return;
    s.hp = 0; s.construction = 0; s.ruin = true; s.complete = true; s.level = 1; s.upgrade = 0; s.maxHp = kindOf(s).hp; s.open = false; stats.ruined++;
    if (s.side === 'france') say(s.type === 'fieldwall' ? `Er is een bres in de ${s.palisade ? 'palissade' : 'muur'} geschoten!` : `${kindOf(s).label} kapotgeschoten!`);
  }

  // ---- once in a while: free hands to the next piece, gates open and close ----
  let clock = 0;
  const baseUpdateBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithFieldworks(dt) {
    baseUpdateBuildings(dt);
    if (!works.length || (clock += dt) < 0.25) return;
    clock = 0;
    const free = units.filter(u => u.fieldworker && !u.dead && u.type === 'worker' && (!u.task || (u.task === 'build' && u.buildingTarget?.kind === 'fieldwork' && (u.buildingTarget.complete || u.buildingTarget.ruin))));
    for (const u of free) { u.task = null; u.buildingTarget = null; }
    // One sent elsewhere by the player walks off instead of turning back.
    assign(free.filter(u => Math.hypot((u.targetX ?? u.x) - u.x, (u.targetY ?? u.y) - u.y) < 60));
    for (const s of works) if (s.type === 'fieldgate') s.open = s.complete && !s.ruin && units.some(u => !u.dead && u.side === s.side && Math.abs(u.x - s.x) < 60 && Math.abs(u.y - s.y) < 60 && distanceTo(s, u.x, u.y) < 34);
  };

  // ---- crossing it ----
  const baseUpdateUnit = updateUnit;
  updateUnit = function updateUnitAtFieldworks(u, dt) {
    if (!works.length || u.dead || u.type === 'worker') return baseUpdateUnit(u, dt);
    const px = u.x, py = u.y, r = baseUpdateUnit(u, dt);
    if (u.dead || (u.x === px && u.y === py)) return r;
    const s = workAt(u.x, u.y);
    if (!s || (s.type === 'fieldgate' && s.side === u.side)) return r;
    const heavy = u.type === 'cavalry' || u.type === 'artillery' || u.troop === 'mounted';
    // A regiment does not get over a stone wall of the enemy by itself: it needs ladders or an opening (fort-storm-v1).
    if (s.side !== u.side && ext.holds(u, s) && !ext.ladder(u)) {
      const step = Math.hypot(u.x - px, u.y - py), c = Math.cos(s.angle), q = Math.sin(s.angle), w = (py - s.y) * c - (px - s.x) * q;
      if (workAt(px, py) === s) { u.x = px - q * Math.sign(w || 1) * step; u.y = py + c * Math.sign(w || 1) * step; } else { u.x = px; u.y = py; }
      if (!heavy) ext.aside?.(u, step); u.wallHeld = elapsed; u.chargeTimer = 0; u.chargeMomentumV1 = 0; stats.held = (stats.held || 0) + 1;
      return r;
    }
    const step = Math.hypot(u.x - px, u.y - py), pace = heavy ? cfg.pace.heavy : s.side === u.side ? s.siege ? cfg.earth.step : cfg.pace.own : kindOf(s).climb || ext.ladder(u) || cfg.pace.enemy;
    u.x = px + (u.x - px) * pace; u.y = py + (u.y - py) * pace;
    if (ext.aside && !heavy && s.side !== u.side) ext.aside(u, step);
    stats.climbing++; if (s.side !== u.side && ext.holds(u, s)) u.wallOver = elapsed;
    if (u.chargeTimer > 0 || u.chargeMomentumV1) { stats.chargesBroken++; u.chargeTimer = 0; u.chargeMomentumV1 = 0; }
    return r;
  };

  // ---- cover ----
  let striker = null;
  const baseFire = fire;
  fire = function fireOverFieldworks(unit, enemy) {
    const before = striker; striker = unit;
    try { return baseFire(unit, enemy); } finally { striker = before; }
  };
  function hitFrom(victim) {
    if (striker && !striker.dead) return striker;
    let best = null, bd = 50 * 50;
    for (const p of projectiles) {
      if (p.dead || (p.target !== victim && !p.artillery)) continue;
      const d = (p.x - victim.x) ** 2 + (p.y - victim.y) ** 2;
      if (d > 0.01 && d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function coverFor(victim) {
    if (root.__GRENADE_BLAST__) return null;
    const near = works.filter(s => s.side === victim.side && (barrier(s) || s.type === 'fieldbarricade') && stands(s) && Math.abs(s.x - victim.x) < cfg.coverDepth + 24 && Math.abs(s.y - victim.y) < cfg.coverDepth + 24);
    if (!near.length) return null;
    const src = hitFrom(victim); if (!src || root.NRTS_CONFIG?.troops?.kinds?.[src.troop]?.lobbed) return null;
    // A ball in flight has already passed the wall: follow its line back.
    const dx = src.x - victim.x, dy = src.y - victim.y, d = Math.hypot(dx, dy) || 1;
    const x = victim.x + dx / d * cfg.coverDepth, y = victim.y + dy / d * cfg.coverDepth;
    return near.find(s => crosses(s, victim.x, victim.y, x, y)) || null;
  }
  const baseDamage = applyDamage;
  applyDamage = function applyDamageAtFieldworks(victim, damage, shock = 8) {
    if (victim?.kind === 'fieldwork') return;      // a ball on the wall itself: updateProjectiles batters it
    if (works.length && victim && victim.kind === 'unit' && !victim.dead) {
      const top = workAt(victim.x, victim.y);
      if (top && top.side !== victim.side) damage *= cfg.exposed;
      const wall = top && top.side !== victim.side ? null : coverFor(victim);
      if (wall) { const c = ext.raised(victim) ? cfg.coverRaised : kindOf(wall).cover || wall.type === 'fieldwall' && cfg.strength.wall[wall.level]?.cover || cfg.cover; stats.covered++; damage *= c.damage; shock *= c.shock; }
    }
    return baseDamage(victim, damage, shock);
  };

  // ---- artillery on the works ----
  const baseProjectiles = updateProjectiles;
  updateProjectiles = function updateProjectilesAtFieldworks(dt) {
    if (!works.length) return baseProjectiles(dt);
    const flying = [];
    for (const p of projectiles) if (p.artillery && !p.dead && p.target && !p.target.dead) flying.push([p, p.x, p.y, p.target.x, p.target.y]);
    const r = baseProjectiles(dt);
    for (const [p, x0, y0, tx, ty] of flying) {
      if (!p.dead || Math.hypot(p.x - tx, p.y - ty) >= 14) continue;
      const heavy = root.NRTS_CONFIG?.troops?.kinds?.[p.troop]?.works || 1, d = Math.hypot(tx - x0, ty - y0) || 1;
      // The ball strikes the wall it has to pass, or one close by where it lands.
      const bx = tx - (tx - x0) / d * cfg.coverDepth, by = ty - (ty - y0) / d * cfg.coverDepth;
      const hit = works.filter(s => s.side !== p.side && !s.ruin && s.type !== 'fieldditch' && (distanceTo(s, tx, ty) < (kindOf(s).shell || cfg.shellReach) || crosses(s, bx, by, tx, ty)))
        .sort((s, q) => distanceTo(s, tx, ty) + (barrier(s) ? 0 : 30) - distanceTo(q, tx, ty) - (barrier(q) ? 0 : 30))[0];
      if (hit) { stats.shellHits++; batter(hit, cfg.shellDamage * heavy * (kindOf(hit).soak || 1)); }
    }
    return r;
  };

  // ---- the player's hand: drag a line, or point out a gate ----
  // Further parts add their own tool: { action, html, title, hint, intro, cost,
  // able(), plan(a, b) -> { pieces, problem, cost, name }, place(a, b) -> true when done }.
  const tools = new Map();
  let mode = null, drag = null;
  const modeHint = () => tools.has(mode) ? tools.get(mode).hint : mode === 'wall' ? 'Sleep een lijn voor de muur · tik nog eens op Muur om te stoppen' : 'Wijs een stuk muur aan voor de poort';
  // While dragging: how much wall, for how much, or what is in the way.
  function showPlan() {
    const p = preview();
    if (tools.has(mode)) { buildHintEl.textContent = !p ? modeHint() : p.problem ? `Kan niet: ${p.problem}` : `${p.name}: ${costText(p.cost)}`; return; }
    buildHintEl.textContent = !p ? modeHint() : p.pieces ? p.problem ? `Kan niet: ${p.problem}` : `Muur: ${p.pieces.length} × · ${costText(p.cost)}` : p.gate ? `Poort: ${costText(cfg.gate.cost)}` : 'Wijs een stuk muur aan voor de poort';
  }
  function setMode(next) {
    mode = next; drag = null; actionSignature = '';
    if (mode && typeof buildMode !== 'undefined') buildMode = null;
    buildHintEl.classList.toggle('hidden', !mode);
    buildHintEl.textContent = mode ? modeHint() : hintText;
    refreshButtons();
  }
  const hintText = buildHintEl.textContent;
  function toggleMode(next) {
    if (mode === next) { setMode(null); return; }
    if (!chosenWorkers().length) { say('Selecteer eerst één of meer boeren.'); return; }
    setMode(next); say(tools.has(next) ? tools.get(next).intro : next === 'wall' ? `Sleep een lijn: per stuk ${costText(cfg.wall.cost)}. Een lijn sluit vanzelf aan op een muur vlakbij.` : `Wijs een stuk muur aan: de poort kost ${costText(cfg.gate.cost)}.`);
  }
  const point = e => screenToWorld(e.clientX, e.clientY);
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  addEventListener('pointerdown', e => {
    if (!mode || e.target !== canvas) return;
    if (!chosenWorkers().length) { setMode(null); return; }
    stop(e);
    if (drag) { drag = null; return; }              // a second finger calls the line off
    if (e.button === 2) { setMode(null); return; }
    drag = { id: e.pointerId, a: point(e), b: point(e) };
  }, true);
  addEventListener('pointermove', e => { if (drag && e.pointerId === drag.id) { stop(e); drag.b = point(e); showPlan(); } }, true);
  addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return;
    stop(e); const { a } = drag, b = drag.b = point(e), plan = online() ? preview() : null; drag = null;
    if (online()) { sendPlan(a, b, plan); return; }
    if (tools.has(mode)) { if (tools.get(mode).place(a, b)) setMode(null); else buildHintEl.textContent = modeHint(); }
    else if (mode === 'gate') { if (buildGate(b.x, b.y)) setMode(null); }
    else { buildWall(a, b); buildHintEl.textContent = modeHint(); }
  }, true);
  // ---- in an online match the server builds; what goes there is tool and line ----
  const REPEATS = new Set(['wall', 'palisade', 'earthwork', 'walk', 'ditch', 'abatis', 'cheval', 'strengthen']);
  function send(tool, a, b) { return root.__ONLINE_MATCH_V1__.send({ type: 'fieldwork', unitIds: chosenWorkers().map(u => u.id), buildingId: null, data: { tool, ax: a.x, ay: a.y, bx: b.x, by: b.y } }); }
  function sendPlan(a, b, plan) {
    const problem = mode === 'gate' ? !plan?.gate && 'wijs een stuk muur aan' : plan?.problem;
    if (problem) { say(`Dat kan hier niet: ${problem}.`); buildHintEl.textContent = modeHint(); return; }
    // A fortress slides to free ground: ask for the spot that was shown.
    if (mode === 'fortress' && plan) a = b = { x: plan.x, y: plan.y };
    if (send(mode, a, b)) say('Bouwopdracht verstuurd.');
    if (REPEATS.has(mode)) buildHintEl.textContent = modeHint(); else setMode(null);
  }
  // The same by command (the server, for the side it has made the local one).
  function byHand(tool, a, b) {
    if (tool === 'resume') return (root.__FORT_RESUME_V1__?.at(b.x, b.y) || 0) > 0;
    const before = { ...economies.france };
    if (tool === 'wall') buildWall(a, b); else if (tool === 'gate') buildGate(b.x, b.y); else if (tool === 'repair') repair(); else tools.get(tool)?.place(a, b);
    return ['wood', 'iron', 'planks', 'steel'].some(k => economies.france[k] !== before[k]);
  }
  addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) drag = null; }, true);
  addEventListener('keydown', e => { if (mode && e.key === 'Escape') setMode(null); });
  // What is being drawn, for the renderer.
  const preview = () => !drag ? null : tools.has(mode) ? tools.get(mode).plan(drag.a, drag.b) : mode === 'gate' ? { gate: gateSpot(drag.b.x, drag.b.y), at: drag.b } : planLine(drag.a, drag.b);

  function button(action, html, title) {
    let b = actionsEl.querySelector(`[data-action="${action}"]`);
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.action = action; actionsEl.appendChild(b); }
    if (b.innerHTML !== html) b.innerHTML = html;
    b.title = title; return b;
  }
  function refreshButtons() {
    const workers = chosenWorkers();
    const wall = button('build-fieldwall', `Muur<br><small>${costText(cfg.wall.cost)} per stuk</small>`, 'Borstwering: sleep een lijn. Soldaten erachter krijgen dekking; vijanden klimmen er langzaam overheen. Sluit de ring en het wordt één fort, met een aarden wal rondom om op te staan.');
    wall.classList.toggle('active', mode === 'wall'); wall.disabled = !canAfford('france', cfg.wall.cost);
    const gate = button('build-fieldgate', `Poort<br><small>${costText(cfg.gate.cost)}</small>`, 'Poort in een muur: eigen troepen lopen er gewoon door.');
    gate.classList.toggle('active', mode === 'gate'); gate.disabled = !canAfford('france', cfg.gate.cost) || !works.some(s => s.side === 'france' && s.type === 'fieldwall' && !s.ruin);
    for (const [name, t] of tools) { const b = button(t.action, t.html, t.title); b.classList.toggle('active', mode === name); b.disabled = !canAfford('france', t.cost) || !t.able(); }
    const n = workers.length && works.length ? damaged('france', workers).length : 0;
    if (n) button('fieldwork-repair', `Herstel muur<br><small>${n} ${n === 1 ? 'stuk' : 'stukken'}</small>`, 'Boeren herstellen beschadigde en verwoeste stukken in de buurt.');
    else actionsEl.querySelector('[data-action="fieldwork-repair"]')?.remove();
  }
  if (typeof renderDynamicActions === 'function') {
    const base = renderDynamicActions;
    renderDynamicActions = function renderFieldworkActions(...args) { const r = base.apply(this, args); if (mode && !chosenWorkers().length) setMode(null); else refreshButtons(); return r; };
  }
  actionsEl.addEventListener('click', e => {
    const b = e.target.closest('button[data-action]'); if (!b || b.disabled) return;
    const a = b.dataset.action;
    if (a === 'build-fieldwall') toggleMode('wall');
    else if (a === 'build-fieldgate') toggleMode('gate');
    else if (a === 'fieldwork-repair') { if (online()) { const c = centroid(chosenWorkers()); send('repair', c, c); } else repair(); }
    else if ([...tools.values()].some(t => t.action === a)) toggleMode([...tools].find(([, t]) => t.action === a)[0]);
    else if (mode && a.startsWith('build-')) setMode(null);
  });

  if (typeof resetGame === 'function') {
    const base = resetGame;
    resetGame = function resetGameClearingFieldworks(...args) { works.length = 0; if (mode) setMode(null); return base(...args); };
  }
  refreshButtons();
  const api = Object.freeze({ version: '1.0', config: cfg, works: () => works, workAt, stands, ends, corners, preview, planLine, buildWall, buildGate, byHand, repair, batter, coverFor, hitFrom, crosses,
    make, distanceTo, barrier, blocked: spotBlocked, gateSpot, takeOut, assign, chosenWorkers, costText, times, online, ext, addTool: (name, t) => { tools.set(name, t); refreshButtons(); }, mode: () => mode, stats: () => ({ ...stats, pieces: works.length, standing: works.filter(stands).length }) });
  // Where the wall turns or stops stands a pier: {x, y, angle}, worked out
  // again only when a piece is added, finished or battered down.
  let cornerKey = '', cornerList = [];
  function corners() {
    let key = ''; for (const s of works) key += s.id + (s.ruin ? 'r' : s.complete ? 'c' : 'b') + (s.palisade ? 'p' : s.level || '');
    if (key === cornerKey) return cornerList;
    cornerKey = key; const spots = [];
    for (const s of works) if (barrier(s) && !round(s) && !s.fortress) for (const e of ends(s)) {
      let spot = spots.find(q => q.side === s.side && Math.hypot(q.x - e.x, q.y - e.y) < 10);
      if (!spot) spots.push(spot = { side: s.side, x: e.x, y: e.y, of: [] });
      spot.of.push(s);
    }
    const turn = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
    cornerList = spots.filter(q => !works.some(t => round(t) && Math.hypot(t.x - q.x, t.y - q.y) < 30) && q.of.every(s => s.complete && !s.ruin && s.type === 'fieldwall' && !s.palisade) && (q.of.length === 1 || q.of.some(s => turn(s.angle, q.of[0].angle) > .3)))
      .map((q, i) => ({ id: i, type: 'pier', heavy: q.of.every(s => s.level === 2), side: q.side, x: q.x, y: q.y + .5, angle: q.of[0].angle, length: 16, hp: 1, maxHp: 1, construction: 1, complete: true }));
    return cornerList;
  }
  root.__FIELDWORKS_V1__ = api;
  root.NRTS?.subsystems?.register?.('fieldworks-v1', api, { phase: 'combat', legacyBridge: false,
    responsibility: 'fort parts: breast-high walls dragged as a line, gates, cover, passage, battering and repair' });
})(window);
