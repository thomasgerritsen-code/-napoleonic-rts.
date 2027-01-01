'use strict';
// ---------- Siege v1 (open map only, NRTS_CONFIG.ai.siege) ----------
// What the British do when the enemy they are after stands behind a wall
// (fieldworks-v1). The commander knows no walls: his lines walked up to them
// and climbed over. While a siege lasts this layer takes over the troops
// before the wall, and hands them back afterwards:
//   - guns are set up beyond the reach of the wall towers and batter two pieces
//     of wall next to each other, or the gate, away from the towers;
//   - the infantry waits out of musket shot until there is a breach, then goes
//     through it one regiment after another, in column, and deploys inside;
//   - a breach the peasants close is shot open again;
//   - without guns, or when it takes too long, they climb over after all;
//   - a sortie is fought as any other enemy in the field.
// One look a second; nothing is done while there is no French wall.
(function installSiegeV1(root) {
  const cfg = root.NRTS_CONFIG?.ai?.siege;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installSiegeV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__SIEGE_V1__ || typeof orderGroupPathV06 !== 'function' || typeof AI_COMMANDER_V1 === 'undefined') return;
  const C = AI_COMMANDER_V1, PRESSING = new Set(['ADVANCE', 'ATTACK', 'FLANK']);
  const stats = { sieges: 0, breaches: 0, stormed: 0, climbs: 0, wallShots: 0 };
  let siege = null, clock = 0;

  const alive = u => !u.dead && !u.routing;
  const men = reg => regimentMembers(reg).filter(alive);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const barriers = () => F.works().filter(s => s.side === 'france' && F.barrier(s) && F.stands(s));
  // The first standing piece on the straight way from a to b.
  function wallBetween(a, b, list = barriers()) {
    let best = null, bd = Infinity;
    for (const s of list) if (F.crosses(s, a.x, a.y, b.x, b.y)) { const d = dist(a, s); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  // Shut in by walls on nearly every side?
  function enclosed(p, walls) {
    let shut = 0;
    for (let i = 0; i < 16; i++) { const a = i / 8 * Math.PI; if (wallBetween(p, { x: p.x + Math.cos(a) * 900, y: p.y + Math.sin(a) * 900 }, walls)) shut++; }
    return shut >= 12;
  }
  const footRegs = () => activeRegiments('britain').filter(r => !r.destroyed && groupKindV06(r) !== 'artillery' && men(r).length);
  const gunOf = reg => regimentMembers(reg).find(u => u.type === 'artillery' && !u.dead);
  const batteries = () => activeGroupsV06('britain').filter(r => groupKindV06(r) === 'artillery' && !r.destroyed && gunOf(r));

  // ---- where to break in ----
  const isOpen = s => !F.works().includes(s) || !F.stands(s);
  function partner(s) {
    if (s.type !== 'fieldwall') return null;
    const turn = q => { const d = Math.abs(q.angle - s.angle) % Math.PI; return Math.min(d, Math.PI - d); };
    return barriers().find(q => q !== s && q.type === 'fieldwall' && turn(q) < 0.2 && F.ends(q).some(p => F.ends(s).some(e => dist(p, e) < 12))) || null;
  }
  function plan(from, first) {
    const all = F.works().filter(s => s.side === 'france'), towers = all.filter(s => s.type === 'forttower' && F.stands(s));
    let best = null, bs = Infinity;
    for (const s of all) {
      if ((s.type !== 'fieldwall' && s.type !== 'fieldgate') || dist(s, first) > cfg.searchAlong) continue;
      const open = s.ruin; if (!open && !F.stands(s)) continue;
      // Nearest to the way in; a breach that is there already and the gate are
      // worth a detour, a wall under a tower is not.
      const score = dist(s, first) - (open ? 260 : s.type === 'fieldgate' ? 40 : 0) + (towers.some(t => dist(t, s) < 95) ? 140 : 0) + dist(s, from) * 0.2;
      if (score < bs) { bs = score; best = s; }
    }
    if (!best) return null;
    const other = best.ruin ? null : partner(best), pieces = other ? [best, other] : [best];
    const x = pieces.reduce((n, s) => n + s.x, 0) / pieces.length, y = pieces.reduce((n, s) => n + s.y, 0) / pieces.length;
    let nx = -Math.sin(best.angle), ny = Math.cos(best.angle);
    if ((from.x - x) * nx + (from.y - y) * ny < 0) { nx = -nx; ny = -ny; }
    return { pieces, x, y, nx, ny, inward: Math.atan2(-ny, -nx) };
  }
  // `d` out from the wall (negative: inside), `w` along it.
  // Never beyond a river that runs before the wall.
  const at = (d, w = 0) => { d = Math.min(d, siege.room); return { x: siege.x + siege.nx * d - siege.ny * w, y: siege.y + siege.ny * d + siege.nx * w }; };
  function roomBefore(p) {
    if (typeof riverHitV067 !== 'function' || typeof RIVER_NAV_HALF_WIDTH_V067 !== 'number') return Infinity;
    for (let d = 40; d <= cfg.wait + 400; d += 20) for (const w of [-60, 60]) {
      const hit = riverHitV067(p.x + p.nx * d - p.ny * w, p.y + p.ny * d + p.nx * w);
      if (hit && hit.distance < RIVER_NAV_HALF_WIDTH_V067 + 40) return Math.max(80, d - 20);
    }
    return Infinity;
  }
  const depth = p => (p.x - siege.x) * siege.nx + (p.y - siege.y) * siege.ny;

  // ---- orders: a regiment in the siege listens to the siege only ----
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = function orderGroupPathInSiege(reg, ...args) {
    if (siege && reg && siege.parts.has(reg.id)) return false;
    return baseOrder(reg, ...args);
  };
  function send(reg, p, formation, facing) {
    const part = siege.parts.get(reg.id), last = part.order;
    if (last && last.formation === formation && dist(last, p) < 40) return;
    part.order = { x: p.x, y: p.y, formation };
    reg.proximityEngagementV1 = undefined;
    baseOrder(reg, Math.max(40, Math.min(WORLD.width - 40, p.x)), Math.max(40, Math.min(WORLD.height - 40, p.y)), formation, facing);
  }
  if (typeof commandLooseFormation === 'function') {
    const base = commandLooseFormation;
    commandLooseFormation = function commandLooseInSiege(group, x, y, ...rest) {
      if (!siege || !group?.[0] || group[0].side !== 'britain') return base(group, x, y, ...rest);
      const free = group.filter(u => !siege.parts.has(u.regimentId)), horse = free.filter(u => u.type === 'cavalry' && wallBetween(u, { x, y }));
      const others = horse.length ? free.filter(u => !horse.includes(u)) : free;
      // Horses do not take a wall: behind the infantry until there is a way in.
      if (horse.length) { const p = siege.phase === 'breach' && dist(centroid(horse), at(60)) < 140 ? at(-90) : siege.phase === 'breach' ? at(60) : at(cfg.wait + 90); base(horse, p.x, p.y, 'column'); }
      return others.length ? base(others, x, y, ...rest) : undefined;
    };
  }

  // ---- guns lay on the wall ----
  const baseNearest = nearestEnemyEntity;
  nearestEnemyEntity = function nearestEnemyInSiege(unit, range) {
    if (!siege || unit?.type !== 'artillery' || !siege.parts.get(unit.regimentId)?.gun || range < cfg.guns) return baseNearest(unit, range);
    const close = baseNearest(unit, cfg.gunDanger);
    if (close?.kind === 'unit') return close;
    const s = siege.pieces.filter(q => !isOpen(q) && dist(q, unit) <= range).sort((a, b) => a.hp - b.hp)[0];
    if (s) return s;
    // The way in is open: then what was thrown up in it, until their own men go in, or a tower.
    const bar = [...siege.parts.values()].some(p => p.stage === 'storm') ? null : F.works().find(q => q.type === 'fieldbarricade' && !q.ruin && dist(q, unit) <= range && siege.pieces.some(s => s.id === q.wall));
    if (bar) return bar;
    return F.works().find(q => q.side === 'france' && q.type === 'forttower' && F.stands(q) && dist(q, unit) <= range) || baseNearest(unit, range);
  };
  const baseFire = fire;
  fire = function fireInSiege(unit, enemy) {
    if (enemy?.kind !== 'fieldwork') return baseFire(unit, enemy);
    const mode = unit.artilleryMode; unit.artilleryMode = 'round'; stats.wallShots++;
    try { return baseFire(unit, enemy); } finally { unit.artilleryMode = mode; }
  };

  // ---- the siege itself ----
  function lift() { if (!siege) return; const ids = siege.parts; siege = null; for (const r of regiments) if (ids.has(r.id)) { r.aiOrderDisciplineV1322 = undefined; r.proximityEngagementV1 = undefined; } }
  function begin(from, wall) {
    const p = plan(from, wall); if (!p) return false;
    const before = siege;
    siege = { ...p, room: roomBefore(p), phase: 'guns', at: before?.at ?? elapsed, arrived: before?.arrived ?? null, turns: before?.turns || 0, parts: before?.parts || new Map(), sites: before && dist(before, p) < 60 ? before.sites : null };
    for (const part of siege.parts.values()) { part.order = null; if (part.stage !== 'inside') part.stage = 'wait'; }
    if (!before) { stats.sieges++; statusEl.textContent = 'De Britten slaan het beleg voor je muur!'; }
    return true;
  }
  const foes = () => livingUnits('france').filter(u => u.type !== 'worker' && !u.routing);
  // An enemy in the open close by: this regiment fights as it would anywhere.
  const sortie = (p, enemies, walls) => enemies.some(e => dist(e, p) < cfg.sortie && !wallBetween(p, e, walls));

  const dugIn = () => root.__SIEGEWORKS_V1__;
  function step() {
    dugIn()?.tidy(siege, 1);
    const walls = barriers();
    if (gameOver || root.__NRTS_HUMAN_BRITAIN__ || F.online() || !PRESSING.has(C.state) || !C.target || (!walls.length && !siege)) return lift();
    const regs = footRegs(), guns = batteries(); if (!regs.length) return lift();
    // Who is out here; the others are still on the road and march on.
    const lead = regs.map(r => centroid(men(r))).sort((a, b) => dist(a, C.target) - dist(b, C.target))[0];
    const wall = wallBetween(lead, C.target, walls);
    if (!siege) { if (!wall || dist(lead, wall) > cfg.begin || enclosed(lead, walls) || !begin(lead, wall)) return; }
    // Taken, or the enemy came out: what they are after is no longer behind
    // this wall (a breach still counts as wall).
    const outside = at(200), behind = depth(C.target) < 0 && (wallBetween(outside, C.target, walls) || wallBetween(outside, C.target, siege.pieces));
    siege.idle = behind ? 0 : (siege.idle || 0) + 1;
    if (siege.idle > 4) return lift();
    if (siege.pieces.some(s => !F.works().includes(s))) { const next = wall || walls.sort((a, b) => dist(a, siege) - dist(b, siege))[0]; if (!next) return lift(); if (!begin(lead, next)) return lift(); }

    const enemies = foes(), here = regs.filter(r => dist(centroid(men(r)), siege) < cfg.begin + 200);
    const ordnance = guns.filter(r => dist(gunOf(r), siege) < cfg.begin + 500);
    const open = siege.pieces.every(isOpen);
    if (open && siege.phase !== 'breach') { siege.phase = 'breach'; stats.breaches++; }
    if (!open && siege.phase === 'breach') { siege.phase = 'guns'; siege.at = elapsed; for (const p of siege.parts.values()) if (p.stage === 'queue' || p.stage === 'flank') p.stage = 'wait'; }
    if (siege.arrived === null && here.some(r => depth(centroid(men(r))) < cfg.wait + 80)) siege.arrived = elapsed;
    if (siege.phase === 'guns' && siege.arrived !== null && elapsed - siege.arrived > (ordnance.length ? cfg.maxBombard : cfg.patience)) { siege.phase = 'climb'; stats.climbs++; }

    // In with it: over a wall that stands they bring ladders and brushwood.
    const go = (reg, p) => { p.stage = 'storm'; p.since = elapsed; for (const u of men(reg)) u.morale = Math.max(u.morale ?? 0, 100); if (p.w || !open) root.__FORT_STORM_V1__?.begin(reg, at(0, p.w || 0), siege); };
    const now = new Set();
    ordnance.forEach((reg, i) => {
      const gun = gunOf(reg); now.add(reg.id);
      if (!siege.parts.has(reg.id)) siege.parts.set(reg.id, { gun: true, stage: 'wait', order: null });
      if (reg.crewApproachV1?.active) return;
      send(reg, at(cfg.guns, (i - (ordnance.length - 1) / 2) * (dugIn()?.config.guns || 75)), 'line', siege.inward);
    });
    const going = siege.phase !== 'guns';
    const part = r => siege.parts.get(r.id);
    let queue = 0, clear = true;
    const held = p => at(dugIn()?.stand(p) ?? cfg.wait + (p.turn >> 1) * 120, p.turn % 2 ? cfg.lane : -cfg.lane);
    // Everyone keeps his place in the line and his turn at the breach.
    const turnOf = r => part(r)?.turn ?? 1e6 + depth(centroid(men(r)));
    here.sort((a, b) => turnOf(a) - turnOf(b));
    // While the others press through the breach, the last regiment tries the wall beside it.
    if (siege.phase === 'breach' && siege.beside === undefined && root.__FORT_STORM_V1__) {
      const last = here.filter(r => ['wait', 'queue'].includes(part(r)?.stage)); siege.beside = null;
      if (last.length >= root.__FORT_STORM_V1__.config.regiments) { const w = root.__FORT_STORM_V1__.beside(siege); if (w) { siege.beside = w; Object.assign(part(last.at(-1)), { stage: 'flank', w, order: null }); } }
    }
    here.forEach(reg => {
      const c = centroid(men(reg)), inside = part(reg)?.stage === 'inside';
      if (part(reg)?.stage !== 'storm' && !inside && sortie(c, enemies, walls)) return;      // not in `now`: handed back
      now.add(reg.id);
      if (!part(reg)) siege.parts.set(reg.id, { stage: 'wait', order: null, turn: siege.turns++ });
      const p = part(reg);
      if (p.stage === 'flank') {
        const place = at(cfg.muster, p.w); if (dist(c, place) < 60 && siege.parts.size) go(reg, p); else { send(reg, place, 'column', siege.inward); return; }
      }
      if (p.stage === 'storm') {
        if (depth(c) < -35 || elapsed - p.since > cfg.stormSeconds) { p.stage = 'inside'; stats.stormed++; } else { if (depth(c) > 20 && !p.w) clear = false; send(reg, at(-cfg.inside, p.w || 0), 'column', siege.inward); return; }
      }
      if (p.stage === 'inside') {
        // Deploy against whoever is nearest without climbing back over the wall.
        const near = enemies.filter(e => !wallBetween(c, e, walls)).sort((a, b) => dist(a, c) - dist(b, c))[0], t = near || C.target, d = dist(c, t) || 1;
        const stand = Math.min(cfg.standoff, d); send(reg, { x: t.x + (c.x - t.x) / d * stand, y: t.y + (c.y - t.y) / d * stand }, 'line', Math.atan2(t.y - c.y, t.x - c.x));
        return;
      }
      // Either side of the lane the guns need.
      if (!going) { p.stage = 'wait'; send(reg, held(p), 'line', siege.inward); return; }
      // Dug in, only the first comes out to the front of the battery; the others keep their cover until it is their turn.
      const cover = dugIn()?.dug(siege), place = cover && queue ? held(p) : at(cover ? dugIn().config.muster : cfg.muster + queue * 120);
      p.stage = 'queue'; queue++;
      if (queue === 1 && clear && dist(c, place) < 60) { clear = false; go(reg, p); send(reg, at(-cfg.inside), 'column', siege.inward); }
      else send(reg, place, cover && queue > 1 ? 'line' : 'column', siege.inward);
    });
    dugIn()?.dig(siege, at, ordnance, gunOf, here, part);
    for (const id of [...siege.parts.keys()]) if (!now.has(id)) { siege.parts.delete(id); const r = getRegiment(id); if (r) r.aiOrderDisciplineV1322 = undefined; }
    aiPlan = siege.phase === 'guns' ? `Commandant: belegering · ${ordnance.length ? 'kanonnen beschieten de muur' : 'wacht op geschut'}` : siege.phase === 'climb' ? 'Commandant: bestormt de muur' : 'Commandant: stormt door de bres';
  }
  const baseUpdate = update;
  update = function updateWithSiege(dt) {
    const r = baseUpdate(dt);
    if (!siege && !F.works().length) return r;
    if ((clock += dt) >= 1) { clock = 0; step(); }
    return r;
  };
  // Battering takes longer than a fight in the field: the wave is not called
  // off for the clock while the guns are at work and the army is whole.
  const baseChoose = aiChooseState;
  aiChooseState = function aiChooseStateInSiege(regs) {
    const now = C.state, next = baseChoose(regs);
    if (next === 'REGROUP' && siege && PRESSING.has(now) && elapsed - siege.at < cfg.maxSiege && aiSideStrength('britain') > aiSideStrength('france') * 0.5 && aiMeanMorale(regs) > 40) return 'ATTACK';
    return next;
  };
  root.NRTS?.events?.on?.('game:reset', () => { siege = null; clock = 0; for (const k of Object.keys(stats)) stats[k] = 0; });

  const api = Object.freeze({ version: '1.0', config: cfg, step, plan, wallBetween, lift,
    state: () => siege && { phase: siege.phase, x: siege.x, y: siege.y, nx: siege.nx, ny: siege.ny, pieces: siege.pieces.map(s => s.id), parts: [...siege.parts].map(([id, p]) => ({ id, gun: !!p.gun, stage: p.stage })) },
    stats: () => ({ ...stats }) });
  root.__SIEGE_V1__ = api;
  root.NRTS?.subsystems?.register?.('siege-v1', api, { phase: 'ai', legacyBridge: false, responsibility: 'British siege of a walled enemy: battering a breach, waiting out of shot and storming through it' });
})(window);
