'use strict';
// ---------- Battle plan v1 (open map only, NRTS_CONFIG.ai.plan) ----------
// How the British attacks build up, in two ways.
// Over the battle: the army grows by the clock (never held below what the
// player has in the field), and each wave is a step heavier: one regiment that
// comes to look and leaves again, then two, then three with guns and horse, and
// only after that the whole army. Whoever does not go keeps watch at home.
// In one attack: they draw up out of musket shot, the guns fire first, then the
// line comes on one regiment after another while one goes round the open flank;
// the horse charges once the lines are at it, and the reserve goes in last,
// where it is needed. Sorties by the player cut the preparation short.
// campaign-pressure-v1 still says when a wave starts and when it is called off,
// proximity-engagement-v1 fights for a regiment once it has been let go.
(function installBattlePlanV1(root) {
  const cfg = root.NRTS_CONFIG?.ai?.plan;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installBattlePlanV1(root), { once: true }); return; }
  if (root.__BATTLE_PLAN_V1__ || typeof aiAttack !== 'function' || typeof AI_COMMANDER_V1 === 'undefined' || typeof orderGroupPathV06 !== 'function') return;
  const C = AI_COMMANDER_V1, OUT = new Set(['MASS', 'ADVANCE', 'ATTACK', 'FLANK']), FIGHT = new Set(['ATTACK', 'FLANK']);
  const fresh = () => ({ wave: 0, step: -1, ids: [], guard: [], phase: null, since: 0, angle: 0, side: 1, roles: {}, gone: {}, charge: null, charged: 0, marches: 0, told: {} });
  const S = fresh(), stats = { waves: 0, deployed: 0, bombarded: 0, storms: 0, flanks: 0, charges: 0, reserves: 0, hurried: 0 };
  let giving = false, commanding = false, clock = 0;
  (root.__SAVED_PARTS__ ||= []).push(['battleplan', () => S, s => { Object.assign(S, fresh(), s); }]);
  root.NRTS?.events?.on?.('game:reset', () => { Object.assign(S, fresh()); clock = 0; for (const k of Object.keys(stats)) stats[k] = 0; });

  const off = () => gameOver || root.__NRTS_HUMAN_BRITAIN__ || root.__ONLINE_MATCH_V1__?.active;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), alive = u => !u.dead && !u.routing, men = r => regimentMembers(r).filter(alive);
  const kind = r => groupKindV06(r), centre = r => { const m = men(r); return m.length ? centroid(m) : { x: 0, y: 0 }; };
  const foes = () => aiCombatUnits('france');
  const stepOf = wave => Math.min(Math.max(1, wave), cfg.steps.length) - 1;
  const active = () => S.step >= 0 && OUT.has(C.state) && !off(), step = () => cfg.steps[S.step];
  const say = (key, text, regs) => {
    if (S.told[key] || regs && typeof isVisibleToFrance === 'function' && !regs.some(r => men(r).some(u => isVisibleToFrance(u)))) return;
    S.told[key] = 1; statusEl.textContent = text;
  };

  // ---- the army grows by the clock ----
  function cap() {
    const g = cfg.growth, t = elapsed; let i = 0; while (i < g.length - 1 && g[i + 1][0] <= t) i++;
    const [t0, n0] = g[i], [t1, n1] = g[i + 1] || g[i], own = (n0 + (t1 > t0 ? (n1 - n0) * (t - t0) / (t1 - t0) : 0)) * cfg.scale;
    return Math.max(Math.round(own), foes().length);
  }
  const strength = type => { const n = q => type ? q.type === type : q.type !== 'worker'; return livingUnits('britain').filter(n).length + livingBuildings('britain').reduce((s, b) => s + (b.queue || []).filter(n).length, 0); };
  const baseFull = aiArmyFull;
  let asking = null;
  // Officers and drummers do not wait for room: without them the men who are there make up no regiment.
  aiArmyFull = function aiArmyFullForNow() { return baseFull() || !off() && !['officer', 'drummer'].includes(asking) && strength() >= cap(); };
  const baseQueue = aiQueue;
  aiQueue = function aiQueueForAllArms(type, building) {
    // With a stable or a foundry at work, foot soldiers leave room for horse and guns; and these stay the smaller part.
    const share = cfg.share[type];
    if (share && !off() && strength(type) >= Math.max(1, cap() * share) && (type !== 'infantry' || livingBuildings('britain').some(b => b.complete && (b.type === 'stable' || b.type === 'foundry')))) return false;
    asking = type; try { return baseQueue(type, building); } finally { asking = null; }
  };

  // ---- who goes ----
  const baseRegs = aiRegs;
  aiRegs = function aiRegsOfTheWave() { const all = baseRegs(); return active() ? all.filter(r => S.ids.includes(r.id)) : all; };
  const guns = () => activeGroupsV06('britain').filter(r => kind(r) === 'artillery' && artilleryForGroupV06(r) && S.ids.includes(r.id));
  const loose = type => livingUnits('britain').filter(u => u.type === type && !u.routing && !u.regimentId);
  function pick(tc) {
    const wave = root.__AI_PRESSURE_V1__?.stats().waves || 0; if (!wave) return;
    Object.assign(S, fresh(), { wave, step: stepOf(wave) }); stats.waves++;
    const s = step(), all = baseRegs(), foot = all.filter(r => kind(r) === 'infantry').sort((a, b) => aiRegStrength(b) - aiRegStrength(a) || a.id - b.id), horse = all.filter(r => kind(r) === 'cavalry');
    // The whole army still leaves somebody at home once there are enough of them.
    const posted = activeRegiments('britain').some(r => kind(r) === 'infantry' && !foot.includes(r)), most = Math.min(s.foot, foot.length > cfg.homeFrom && !posted ? foot.length - 1 : foot.length), go = [...foot.slice(0, most), ...(s.horse || !most ? horse : [])];
    const battery = s.guns ? activeGroupsV06('britain').filter(r => kind(r) === 'artillery') : [];
    S.ids = [...go, ...battery].map(r => r.id);
    if (tc) say('mass', `Verkenners melden: ${s.word(go.filter(r => kind(r) === 'infantry').length, battery.length > 0, go.some(r => kind(r) === 'cavalry'))}`);
  }
  // Whoever stays draws up before the headquarters, once.
  function keepWatch(tc, target) {
    if (!tc) return; const d = aiDirection(tc, target), rest = baseRegs().filter(r => !S.ids.includes(r.id) && !r.housePost && !S.guard.includes(r.id));
    gunsHome(tc, d, activeGroupsV06('britain').filter(r => kind(r) === 'artillery' && !S.ids.includes(r.id)));
    for (const r of rest) { const i = S.guard.push(r.id) - 1; order(r, aiOffset(tc, d, 240, (i % 2 ? -1 : 1) * (90 + (i >> 1) * 190)), 'line', d.angle); }
  }

  // Behind the line before the headquarters. A battery with the enemy before it stays by the men who are there.
  const inAction = r => { const c = centre(r), near = (side, far) => regiments.some(f => f.side === side && !f.destroyed && kind(f) !== 'artillery' && dist(centre(f), c) < far); return near('france', 900) && near('britain', 700); };
  function gunsHome(tc, d, list) { list.forEach((r, i) => { if (inAction(r)) return; const p = aiOffset(tc, d, 150, (i % 2 ? -1 : 1) * (60 + (i >> 1) * 90)); if (dist(centre(r), p) > 70) order(r, p, 'line', d.angle); }); }

  // ---- orders: a regiment in the plan waits for its turn ----
  const held = r => !!r && active() && FIGHT.has(C.state) && !!S.phase && S.ids.includes(r.id) && !S.gone[r.id];
  // The guns used to drive across the map to the enemy one by one, whatever the army did (authority-v2): they go where the army goes.
  const strayGun = r => !!r && kind(r) === 'artillery' && r.side === 'britain' && !off() && !(OUT.has(C.state) && S.step < 0);
  const baseReg = aiOrderReg;
  aiOrderReg = function aiOrderRegByPlan(reg, ...rest) { return !giving && held(reg) ? undefined : baseReg(reg, ...rest); };
  const basePath = orderGroupPathV06;
  // Only what the commander's other layers think up; the men's own courage (falling back) goes first.
  orderGroupPathV06 = Object.assign(function orderGroupPathByPlan(reg, ...rest) { return commanding && !giving && (held(reg) || strayGun(reg)) ? false : basePath(reg, ...rest); }, basePath);
  const baseCommand = aiMilitaryOrder;
  aiMilitaryOrder = function aiMilitaryOrderByPlan(...args) { const was = commanding; commanding = true; try { return baseCommand.apply(this, args); } finally { commanding = was; } };
  function order(reg, p, formation, facing) {
    const was = giving; giving = true;
    try { if (kind(reg) === 'artillery') { if (!reg.crewApproachV1?.active) orderGroupPathV06(reg, p.x, p.y, 'line', facing); } else aiOrderReg(reg, p, formation, facing); } finally { giving = was; }
  }
  const shaky = r => ['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming'].includes(r.cohesionPhase);

  // ---- drawing up: who does what ----
  const widthOf = r => root.__ARMY_ORDER_V1__?.width(r, 'line') ?? 160;
  function assign(regs, target) {
    const foot = regs.filter(r => kind(r) === 'infantry'), c = foot.length ? centroid(foot.map(centre)) : centroid(regs.map(centre)), d = aiDirection(c, target);
    S.angle = d.angle; S.roles = {}; S.gone = {}; S.charge = null; S.charged = 0;
    const open = root.__AI_COHESION_V140__?.chooseOpenFlank?.(); S.side = open || C.flankSide || 1;
    const across = r => { const p = centre(r); return -(p.x - target.x) * d.y + (p.y - target.y) * d.x; }, row = foot.slice().sort((a, b) => across(a) - across(b));
    const s = step(), rest = row.slice();
    if (s.flank && row.length >= 2 && (open || row.length >= 3)) { const r = S.side > 0 ? rest.pop() : rest.shift(); S.roles[r.id] = 'flank'; stats.flanks++; }
    if (rest.length >= 3) { const r = rest.splice(rest.length >> 1, 1)[0]; S.roles[r.id] = 'reserve'; }
    rest.forEach(r => { S.roles[r.id] = 'line'; });
    for (const r of regs) if (kind(r) === 'cavalry') S.roles[r.id] = 'horse';
    for (const r of guns()) S.roles[r.id] = 'guns';
  }
  const by = role => S.ids.filter(id => S.roles[id] === role).map(getRegiment).filter(r => r && !r.destroyed && men(r).length);
  const dir = () => ({ x: Math.cos(S.angle), y: Math.sin(S.angle), angle: S.angle });
  // Where everybody stands while the attack is being prepared, or comes to when it is his turn.
  // Nobody draws up on a bridge or in the water: the whole army behind him would have to wait.
  const onBridge = p => waterAtV067(p.x, p.y) || WATER_CROSSINGS_V067.some(c => { const q = crossingLocalV068(c, p.x, p.y); return Math.abs(q.along) < c.length / 2 + cfg.offBridge && Math.abs(q.perp) < c.width / 2 + 40; });
  function ashore(p, d) {
    if (!p || !onBridge(p)) return p;
    for (let s = 40; s <= 400; s += 40) for (const w of [-s, s]) { const q = { x: p.x + d.x * w, y: p.y + d.y * w }; if (w <= cfg.nearer && !onBridge(q)) return q; }
    return p;
  }
  function places(target) {
    const d = dir(), line = by('line'), widths = line.map(widthOf), beside = root.__ARMY_ORDER_V1__?.spread(widths) ?? line.map((r, i) => (i - (line.length - 1) / 2) * 170);
    const half = widths.reduce((s, w) => s + w, 0) / 2 + 40, at = (f, l) => aiOffset(target, d, f, l), out = new Map();
    // How far the French line reaches beyond the target on the open side, and room from every regiment of it, not only from the target.
    const them = activeRegiments('france').map(centre).filter(p => p.x && dist(p, target) < 750), wing = them.reduce((m, p) => Math.max(m, S.side * ((p.y - target.y) * d.x - (p.x - target.x) * d.y)), 0);
    const clear = (f, l, room) => { let p = at(f, l); for (let i = 0; i < 8 && them.some(q => dist(q, p) < room); i++) p = at(f -= 40, l); return p; };
    line.forEach((r, i) => out.set(r, { wait: clear(-cfg.hold, beside[i], cfg.hold - 20), go: at(-145, beside[i]), formation: 'line' }));
    by('reserve').forEach((r, i) => out.set(r, { wait: at(-cfg.hold - 150, i * 160), go: at(-145, 0), formation: 'line' }));
    by('flank').forEach(r => { const far = Math.max(half + 90, wing + cfg.round * .6); out.set(r, { wait: clear(-cfg.hold, S.side * far, cfg.hold + 40), turn: at(-40, S.side * (wing + cfg.round)), go: at(-10, S.side * (wing + 140)), formation: 'column', facing: d.angle - S.side * Math.PI / 2 }); });
    by('horse').forEach((r, i) => out.set(r, { wait: clear(-cfg.hold - 90, (i % 2 ? 1 : -1) * S.side * (half + 170), cfg.hold + 60), formation: 'column' }));
    by('guns').forEach((r, i) => out.set(r, { wait: at(-cfg.guns, -S.side * (half + 50 + (i >> 1) * 90) * (i % 2 ? -1 : 1)), formation: 'line' }));
    for (const p of out.values()) { p.wait = ashore(p.wait, d); if (p.turn) p.turn = ashore(p.turn, d); if (p.go) p.go = ashore(p.go, d); }
    return out;
  }
  const letGo = (r, p) => { if (S.gone[r.id]) return; order(r, p.go, 'line', p.facing ?? S.angle); S.gone[r.id] = elapsed; };
  function enter(phase) { S.phase = phase; S.since = elapsed; stats[{ draw: 'deployed', guns: 'bombarded', storm: 'storms' }[phase]]++; }

  // ---- one look: has the time come for the next part? ----
  function advance(regs, target) {
    const age = elapsed - S.since, enemy = foes(), foot = regs.filter(r => kind(r) === 'infantry' && !shaky(r));
    const close = foot.some(r => { const c = centre(r); return enemy.some(e => dist(e, c) < cfg.near); });
    if (S.phase === 'draw' || S.phase === 'guns') {
      if (close) { stats.hurried++; enter('storm'); return true; }
    }
    if (S.phase === 'draw') {
      const at = places(target), up = [...at].filter(([r]) => S.roles[r.id] !== 'horse' && dist(centre(r), target) < 1100);
      // The guns are slower on the road: a while longer for them.
      const late = by('guns').some(r => dist(centre(r), target) > cfg.guns + 120 && dist(centre(r), target) < 1100);
      if (age > cfg.drawUp * (late ? 1.7 : 1) || age > 3 && up.length && up.every(([r, p]) => dist(centre(r), p.wait) < 90)) {
        const battery = by('guns').filter(r => dist(centre(r), target) < cfg.guns + 120).length + (step().guns ? loose('artillery').filter(u => dist(u, target) < cfg.guns + 120).length : 0);
        enter(battery ? 'guns' : 'storm'); return true;
      }
    } else if (S.phase === 'guns') { if (age > cfg.bombard) { enter('storm'); return true; } }
    else if (S.phase === 'storm') {
      const line = by('line'), waiting = line.some(r => !S.gone[r.id]) || by('flank').some(r => !S.gone[r.id]);
      if (waiting) return true;
      const reserve = by('reserve').some(r => !S.gone[r.id]);
      if (reserve && (age > cfg.reserveAfter || line.some(shaky) || line.length < 1)) return true;
      if (by('horse').length && age > cfg.chargeAfter) return true;
    }
    return false;
  }
  // The horse: on a gun, on men who waver, else into the flank; never on a square. Then back to the wing for breath.
  function ride(target, at) {
    const horse = by('horse').filter(r => !shaky(r)); if (!horse.length) return;
    if (S.charge) {
      if (elapsed - S.charge.at < cfg.chargeFor) return;
      if (!S.charge.back) { S.charge.back = elapsed; for (const r of horse) order(r, at.get(r).wait, 'column', S.angle); }
      if (elapsed - S.charge.back < cfg.breathe) return;
    }
    const c = centre(horse[0]), near = r => dist(centre(r), c) < cfg.ride, enemy = activeGroupsV06('france').filter(near);
    const prey = enemy.find(r => kind(r) === 'artillery') || enemy.find(r => shaky(r) || r.cohesionPhase === 'wavering') || (S.phase === 'storm' && enemy.filter(r => r.formation !== 'square' && !r.housePost && !r.fortPost).sort((a, b) => dist(centre(a), c) - dist(centre(b), c))[0]);
    // The fight has moved on and there is nothing to charge here: along with it, on their wing.
    if (!prey) { const f = by('line').concat(by('flank')).filter(r => !shaky(r)).map(centre); if (S.phase === 'storm' && f.length) { const m = centroid(f), d = dir(); if (dist(m, c) > cfg.along) { const p = aiOffset(m, d, -170, S.side * 200); order(horse[0], ashore(p, d), 'column', S.angle); } } return; }
    if (prey.formation === 'square') return;
    const p = centre(prey); S.charge = { at: elapsed }; stats.charges++;
    for (const r of horse) { order(r, p, 'column', Math.atan2(p.y - c.y, p.x - c.x)); for (const u of men(r)) u.chargeTimer = Math.max(u.chargeTimer || 0, 8); }
    say('horse' + S.charged++, 'Britse ruiters vallen aan! Vorm een carré.', horse);
  }

  function fight(regs, tc, target) {
    if (!S.phase) { assign(regs, target); enter(step().raid || !regs.some(r => kind(r) === 'infantry') ? 'storm' : 'draw'); }
    const at = places(target), age = elapsed - S.since;
    C.reserveRegimentId = by('reserve')[0]?.id ?? null;
    if (S.phase === 'draw' || S.phase === 'guns') {
      for (const [r, p] of at) if (!shaky(r)) order(r, S.phase === 'guns' && p.turn ? p.turn : p.wait, p.formation, S.angle);
      if (step().guns) { const g = loose('artillery'), p = aiOffset(target, dir(), -cfg.guns, 0); if (g.length) commandLooseFormation(g, p.x, p.y, 'line'); }
      if (S.phase === 'guns') say('guns', 'De Britse kanonnen openen het vuur: hun linie volgt zo.', by('guns'));
      else say('draw', 'De Britten stellen zich op voor de aanval.', regs);
      aiPlan = S.phase === 'guns' ? 'Commandant: kanonnen bereiden de aanval voor' : 'Commandant: leger stelt zich op';
      return;
    }
    say('storm', step().raid ? 'Een Britse verkenning valt aan!' : 'De Britse linie komt op je af!', regs);
    // One regiment after the other, beginning on the side of the open flank; the one that goes round last of all.
    const line = by('line'); if (S.side > 0) line.reverse();
    line.forEach((r, i) => { if (age >= i * cfg.echelon) letGo(r, at.get(r)); });
    for (const r of by('flank')) { const p = at.get(r); if (dist(centre(r), p.turn) < 130 || age > cfg.roundFor) letGo(r, p); else order(r, p.turn, 'column', S.angle); }
    const weak = line.filter(shaky)[0];
    for (const r of by('reserve')) {
      if (age > cfg.reserveAfter || weak || !line.length) {
        if (S.gone[r.id]) continue; const p = at.get(r), c = weak && centre(weak);
        letGo(r, { ...p, go: c ? aiOffset(c, dir(), 20) : p.go }); stats.reserves++; say('reserve', 'De Britten zetten hun reserve in.', [r]);
      } else order(r, p2(r, at, target), 'column', S.angle);
    }
    if (age > cfg.chargeAfter) ride(target, at);
    // The guns come along when the fight moves on.
    for (const r of by('guns')) if (dist(centre(r), target) > cfg.guns + 120) order(r, at.get(r).wait, 'line', S.angle);
    // Once in the fight they follow what they are after when it goes.
    for (const r of [...line, ...by('reserve'), ...by('flank')]) if (S.gone[r.id] && elapsed - S.gone[r.id] > 7 && !shaky(r) && !r.engagementV069?.enemyGroupId) { const p = at.get(r); order(r, p.go, 'line', p.facing ?? S.angle); }
    aiPlan = `Commandant: aanvalsgolf ${S.wave} · ${step().raid ? 'verkenning' : by('flank').length ? 'linie en flank' : 'linie'}`;
  }
  // The reserve follows behind the line.
  const p2 = (r, at, target) => aiOffset(target, dir(), -cfg.hold + 40, 0);

  // ---- in the place of the commander's own moves ----
  const baseMass = aiMass, baseAdvance = aiAdvance, baseAttack = aiAttack, baseFlank = aiFlank;
  const mine = () => S.step >= 0 && !off();
  aiMass = function aiMassByPlan(regs, tc, target) {
    if (off()) return baseMass(regs, tc, target);
    if (S.wave !== (root.__AI_PRESSURE_V1__?.stats().waves || 0) || S.step < 0) pick(tc);
    if (S.step < 0 || !tc) return baseMass(regs, tc, target);
    keepWatch(tc, target);
    const d = aiDirection(tc, target), rally = aiOffset(tc, d, 300), go = aiRegs(); C.regroupPoint = rally;
    go.forEach((r, i) => order(r, aiOffset(rally, d, 0, (i - (go.length - 1) / 2) * 115), 'column', d.angle));
    guns().forEach((r, i) => order(r, aiOffset(rally, d, -150, i * 90), 'line', d.angle));
    aiPlan = `Commandant: verzamelt voor ${step().label}`;
  };
  aiAdvance = function aiAdvanceByPlan(regs, tc, target) {
    if (!mine() || !regs.length) return baseAdvance(regs, tc, target);
    S.phase = null; keepWatch(tc, target);
    const d = aiDirection(tc || centre(regs[0]), target), stage = aiOffset(target, d, -520);
    regs.forEach((r, i) => { const horse = kind(r) === 'cavalry'; order(r, aiOffset(stage, d, horse ? -160 : -i * 45, (i - (regs.length - 1) / 2) * 130), 'column', d.angle); });
    guns().forEach((r, i) => order(r, aiOffset(stage, d, -90, 90 + i * 90), 'line', d.angle));
    if (step().guns) { const g = loose('artillery'), p = aiOffset(stage, d, -120, -80); if (g.length) commandLooseFormation(g, p.x, p.y, 'line'); }
    aiPlan = `Commandant: ${step().label} rukt op`;
  };
  aiAttack = function aiAttackByPlan(regs, tc, target) { return mine() && regs.length ? fight(regs, tc, target) : baseAttack(regs, tc, target); };
  aiFlank = function aiFlankByPlan(regs, tc, target) { return mine() && regs.length ? fight(regs, tc, target) : baseFlank(regs, tc, target); };
  const atHome = base => function gunsWithTheArmy(regs, tc, target) {
    const r = base(regs, tc, target); if (tc && !off()) gunsHome(tc, aiDirection(tc, aiNearestEnemyTo(tc) || target), activeGroupsV06('britain').filter(q => kind(q) === 'artillery')); return r;
  };
  aiDefend = atHome(aiDefend); aiRegroup = atHome(aiRegroup); aiRetreat = atHome(aiRetreat);
  const baseTransition = aiTransition;
  aiTransition = function aiTransitionByPlan(next) { baseTransition(next); if (!OUT.has(C.state)) { S.phase = null; S.step = -1; } };

  // The first waves come for the supply posts and what lies outermost; the great ones for the army, and then the headquarters.
  const sameLand = (a, b) => { const s = root.__SHIPS_V1__; return !s?.nearestIsle || s.nearestIsle(a.x, a.y) === s.nearestIsle(b.x, b.y); };
  const baseTarget = aiStrategicTarget;
  aiStrategicTarget = function aiStrategicTargetByPlan() {
    const t = baseTarget(), home = mine() && aiBritishTC(); if (!home || !t) return t;
    if (step().army) {
      if (t.kind !== 'control-point') return t;
      const from = S.ids.map(getRegiment).find(r => r && !r.destroyed && men(r).length), c = from ? centre(from) : home, old = C.target?.kind === 'regiment' ? C.target.id : null;
      const near = activeRegiments('france').filter(r => men(r).length).map(r => ({ r, p: centre(r) })).filter(q => sameLand(c, q.p)).map(q => ({ ...q, d: dist(q.p, c) - (q.r.id === old ? 250 : 0) })).sort((a, b) => a.d - b.d || a.r.id - b.r.id)[0];
      if (near) return { x: near.p.x, y: near.p.y, kind: 'regiment', id: near.r.id, score: 0 };
      const hq = aiFrenchTC(); if (!hq || !sameLand(c, hq)) return t;
      const d = dist(home, hq) || 1; return { x: hq.x + (home.x - hq.x) / d * 80, y: hq.y + (home.y - hq.y) / d * 80, kind: 'towncenter', id: hq.id, score: 0 };
    }
    if (!step().raid || t.kind !== 'towncenter') return t;
    const b = livingBuildings('france').filter(q => q.complete && !['towncenter', 'farm'].includes(q.type)).sort((a, c) => dist(a, home) - dist(c, home) || a.id - c.id)[0];
    return b ? { x: b.x, y: b.y, kind: 'building', id: b.id, score: 0 } : t;
  };

  const baseUpdate = update;
  update = function updateWithPlan(dt) {
    const r = baseUpdate(dt); if (S.step < 0 || (clock += dt) < 1) return r; clock = 0;
    if (active() && FIGHT.has(C.state) && S.phase && C.target && !root.__SIEGE_V1__?.state()) { const regs = aiRegs(); if (regs.length && advance(regs, C.target)) aiMilitaryOrder(); }
    return r;
  };

  const api = Object.freeze({ version: '1.0', config: cfg, cap, stepOf,
    // For campaign-pressure-v1: regiments a wave waits for, how long it fights, and whether it sits down before a headquarters.
    need: wave => cfg.steps[stepOf(wave)].least, forArmy: () => mine() && !!step().army, lasts: () => S.step >= 0 ? step().lasts : null, besieges: () => S.step < 0 || !step().raid, giving: () => giving,
    // For outposts-v1: in a planned attack only the reserve has a regiment to spare for a house beside the fight.
    spare: r => S.step < 0 || !S.phase || S.phase === 'storm' && S.roles[r.id] === 'reserve' && !S.gone[r.id],
    // What they came for is theirs, and the next goal lies far off: a small force goes home with it, a great one marches on.
    next(regs, target) {
      if (S.step < 0 || !S.phase || !target || !regs.length) return null; const c = centroid(regs.map(centre)); if (dist(c, target) < cfg.far) return null;
      return step().army && ++S.marches <= cfg.marches ? 'ADVANCE' : 'REGROUP';
    },
    state: () => ({ wave: S.wave, step: S.step, phase: S.phase, side: S.side, ids: S.ids.slice(), roles: { ...S.roles }, gone: Object.keys(S.gone).length, guard: S.guard.length }), stats: () => ({ ...stats }) });
  root.__BATTLE_PLAN_V1__ = api;
  root.NRTS?.subsystems?.register?.('battle-plan-v1', api, { phase: 'ai', legacyBridge: false, responsibility: 'British attacks that build up: growing army, heavier waves, and preparation, line, flank, horse and reserve within an attack' });
})(window);
