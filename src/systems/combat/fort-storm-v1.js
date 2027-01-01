'use strict';
// ---------- Fort storm v1 (open map only, NRTS_CONFIG.fieldworks.storm) ----------
// Over a wall that still stands. The foremost men of a storming regiment carry
// bundles of brushwood and scaling ladders. The bundles fill the ditch before
// the spot; the ladders are set against the wall, and there the regiment climbs
// far quicker than without. The defenders beside a ladder push it over, with
// whoever is on it; a shell breaks it as it does any work. When a man falls,
// the next takes up his load.
// siege-v1 says who storms, where and when. Nothing runs while nobody does.
(function installFortStormV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.storm;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortStormV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__FORT_STORM_V1__) return;
  const stats = { parties: 0, ladders: 0, bundles: 0, filled: 0, pushed: 0, climbed: 0 }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const parties = []; let ladders = [], carried = [], clock = 0, told = 0;
  const say = text => { statusEl.textContent = text; };
  const walls = side => F.works().filter(s => s.side !== side && F.barrier(s) && s.type !== 'forttower' && F.stands(s));
  const ready = s => s.complete && !s.ruin;

  // ---- who carries what ----
  function begin(reg, at, front) {
    const men = regimentMembers(reg).filter(u => !u.dead && !u.routing && u.type === 'infantry'); if (!men.length || parties.some(p => p.reg === reg)) return false;
    const p = { reg, side: reg.side, x: at.x, y: at.y, nx: front.nx, ny: front.ny, loads: [], since: elapsed };
    const wall = near(p, 0); if (!wall) return false;
    const deep = !!wall.fortress, wet = ditches(p).length > 0;
    const out = u => (u.x - p.x) * p.nx + (u.y - p.y) * p.ny; men.sort((a, b) => out(a) - out(b));
    // Volunteers in front, brushwood first and the ladders behind it.
    for (let i = 0; i < (wet ? cfg.bundles : 0); i++) p.loads.push({ type: 'stormload', ladder: false, sunk: -1.2, side: p.side, length: 30, angle: 0, x: 0, y: 0, man: null });
    for (let i = 0; i < cfg.ladders; i++) p.loads.push({ type: 'stormload', ladder: true, slot: (i - (cfg.ladders - 1) / 2) * cfg.apart, side: p.side, length: 40, angle: 0, x: 0, y: 0, man: null });
    p.throwAt = deep ? cfg.throwDeep : cfg.throwAt; p.setAt = deep ? cfg.setDeep : cfg.setAt;
    // With the bayonet: nobody halts to fire before the wall. What they did before comes back inside.
    p.modes = new Map(regimentMembers(reg).filter(u => u.type !== 'drummer').map(u => [u, u.attackMode])); for (const u of p.modes.keys()) u.attackMode = 'bayonet';
    parties.push(p); stats.parties++; hand(p, men);
    if (elapsed - told > 30 && p.side === 'britain') { told = elapsed; say('Een Brits regiment komt met ladders op je muur af!'); }
    return true;
  }
  function hand(p, men) {
    const busy = new Set(p.loads.map(l => l.man)), free = men.filter(u => !busy.has(u));
    for (const l of p.loads) if (!l.man || l.man.dead || l.man.routing) { l.man = free.shift() || null; if (l.man) { l.x = l.man.x; l.y = l.man.y; } }
  }
  // The standing piece nearest to a place `w` along the front.
  function near(p, w) {
    const x = p.x - p.ny * w, y = p.y + p.nx * w; let best = null, bd = 30;
    for (const s of walls(p.side)) { const d = F.distanceTo(s, x, y); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  function ditches(p) {
    return F.works().filter(d => d.type === 'fieldditch' && d.side !== p.side && !d.filled && d.construction >= 0.5 && Math.abs((d.x - p.x) * -p.ny + (d.y - p.y) * p.nx) < d.length / 2 + 22 && dist(d, p) < 110);
  }

  // ---- brushwood and ladders ----
  function drop(p, u) {
    const at = d => Math.abs((d.x - u.x) * -p.ny + (d.y - u.y) * p.nx), d = ditches(p).sort((a, b) => at(a) - at(b))[0]; if (!d) return true;
    stats.bundles++; d.thrown = (d.thrown || 0) + 1;
    if (d.thrown < Math.max(1, Math.round(d.length / 30)) * cfg.fill) return true;
    d.thrown = 0; d.fascines = true; stats.filled++;
    const n = Math.max(1, Math.round(d.length / 30)), c = Math.cos(d.angle), q = Math.sin(d.angle);
    for (let i = 0; i < n; i++) { const w = ((i + 0.5) / n - 0.5) * d.length; F.make(p.side, 'fieldfascine', d.x + c * w, d.y + q * w, d.angle, 30, true, { ditch: d.id, depth: 26, laid: elapsed, sunk: d.fortress ? 1.25 : 0 }); }
    return true;
  }
  function set(p, l) {
    const s = near(p, l.slot); if (!s) return false;
    const c = Math.cos(s.angle), q = Math.sin(s.angle), px = p.x - p.ny * l.slot, py = p.y + p.nx * l.slot;
    const u = Math.max(-s.length / 2 + 6, Math.min(s.length / 2 - 6, (px - s.x) * c + (py - s.y) * q)), x = s.x + c * u, y = s.y + q * u;
    if (ladders.some(o => !o.ruin && Math.hypot(o.x - x, o.y - y) < 18)) return true;
    const outer = p.nx * -q + p.ny * c < 0 ? -1 : 1, toUs = p.ny > 0.3 || Math.abs(p.ny) <= 0.3;
    const wall = s.y + Math.abs(q) * s.length / 2;
    ladders.push(F.make(p.side, 'fieldladder', x, y, s.angle, 14, false, { outer, long: !!s.fortress, wall: s.id, laid: elapsed, over: toUs ? wall + 2 : s.y - Math.abs(q) * s.length / 2 - 2 })); stats.ladders++;
    return true;
  }
  function run(p, dt) {
    const men = regimentMembers(p.reg).filter(u => !u.dead && !u.routing && u.type === 'infantry');
    if (p.reg.destroyed || !men.length || elapsed - p.since > cfg.stay) return false;
    const c = centroid(men); if ((c.x - p.x) * p.nx + (c.y - p.y) * p.ny < -40) return false;
    // All ladders thrown down: a new party comes for the next attempt.
    if (!p.loads.length) return elapsed < p.since + 4 || ladders.some(l => l.side === p.side && !l.ruin && dist(l, p) < 140);
    hand(p, men);
    const wet = ditches(p).length > 0;
    p.loads = p.loads.filter(l => {
      const u = l.man; if (!u) return true; if (u.morale < cfg.steady) u.morale = cfg.steady;
      const out = (u.x - p.x) * p.nx + (u.y - p.y) * p.ny, along = Math.abs((u.x - p.x) * -p.ny + (u.y - p.y) * p.nx);
      if (along > 90) return true;
      if (!l.ladder) return !(out < p.throwAt && drop(p, u) || !wet);
      return !(out < p.setAt && set(p, l));
    });
    return true;
  }

  // ---- on the ladder ----
  function rungs(u) {
    for (const l of ladders) if (l.side === u.side && ready(l) && (u.type === 'infantry' || u.type === 'officer' || u.type === 'drummer') && u.troop !== 'mounted' && Math.hypot(u.x - l.x, u.y - l.y) < cfg.half + all.thickness) { stats.climbed++; return cfg.pace; }
    return 0;
  }
  // For the view: whoever is on a ladder, which one and how far up (0 to 1). He crosses the thickness
  // of the wall meanwhile, and that is the time the climb takes.
  function climbing(u) {
    if (!ladders.length || u.type !== 'infantry' && u.type !== 'officer' && u.type !== 'drummer') return null; const T = all.thickness;
    for (const l of ladders) {
      if (l.side !== u.side || !ready(l)) continue; const dx = u.x - l.x, dy = u.y - l.y; if (Math.abs(dx) > 30 || Math.abs(dy) > 30) continue;
      const c = Math.cos(l.angle), q = Math.sin(l.angle), out = (dy * c - dx * q) * l.outer, along = dx * c + dy * q; if (Math.abs(out) > T || Math.abs(along) > cfg.half + T) continue;
      return { l, up: (T - out) / (2 * T), x: l.x - q * T * l.outer, y: l.y + c * T * l.outer };
    }
    return null;
  }
  F.ext.ladder = u => ladders.length ? rungs(u) : 0;
  // Which walls hold a regiment: stone and palisade, their gates and embrasures, as long as they stand.
  F.ext.holds = (u, s) => !!u.regimentId && !u.routing && !s.siege && (s.type === 'fieldwall' || s.type === 'fieldgate' || s.type === 'fieldbattery' || s.type === 'forttower') && F.stands(s);
  // One at the wall without a ladder goes along it to the nearest, or to a breach close by.
  F.ext.aside = (u, step) => {
    let best = null, bd = cfg.along; for (const l of ladders) if (l.side === u.side && ready(l)) { const d = dist(u, l); if (d < bd) { bd = d; best = l; } }
    if (!best) for (const s of F.works()) if (s.ruin && s.side !== u.side && F.barrier(s) && s.type !== 'forttower') { const d = dist(u, s); if (d < bd) { bd = d; best = s; } }
    if (!best) return;
    const c = Math.cos(best.angle), q = Math.sin(best.angle), w = (best.x - u.x) * c + (best.y - u.y) * q; if (Math.abs(w) < cfg.half * 0.7) return;
    const go = Math.sign(w) * Math.min(Math.abs(w), step * 0.7); u.x += c * go; u.y += q * go;
  };
  // A regiment of either side that stands before a wall it has to pass sends for ladders by itself.
  let ask = 0;
  function call() {
    const held = new Map();
    for (const u of units) if (u.wallHeld > elapsed - 1.2 && !u.dead && !u.routing && u.type === 'infantry' && u.regimentId) { if (!held.has(u.regimentId)) held.set(u.regimentId, []); held.get(u.regimentId).push(u); }
    for (const [id, men] of held) {
      const reg = getRegiment(id); if (men.length < cfg.call || !reg || reg.destroyed || reg.stormAgain > elapsed || parties.some(p => p.reg === reg)) continue;
      // A few latecomers of a regiment that is through first try the ladders that stand.
      if (!(reg.wallSeen > elapsed - 2)) reg.wallSince = elapsed; reg.wallSeen = elapsed;
      if (men.length < regimentMembers(reg).length * 0.35 && elapsed - reg.wallSince < 10) continue;
      const c = centroid(men); let wall = null, bd = 60;
      // Beside a breach they go through that instead.
      if (F.works().some(s => s.ruin && s.side !== reg.side && F.barrier(s) && s.type !== 'forttower' && dist(s, c) < cfg.along)) continue;
      for (const s of walls(reg.side)) { const d = F.distanceTo(s, c.x, c.y); if (d < bd) { bd = d; wall = s; } }
      if (!wall) continue;
      const a = Math.cos(wall.angle), q = Math.sin(wall.angle), along = Math.max(-wall.length / 2, Math.min(wall.length / 2, (c.x - wall.x) * a + (c.y - wall.y) * q)), out = (c.y - wall.y) * a - (c.x - wall.x) * q < 0 ? -1 : 1;
      if (begin(reg, { x: wall.x + a * along, y: wall.y + q * along }, { nx: -q * out, ny: a * out })) { reg.stormAgain = elapsed + cfg.again; if (reg.side === 'france') say('Je regiment zet stormladders tegen de muur.'); }
    }
  }
  function fight(dt) {
    const up = ladders.filter(l => !l.ruin); if (!up.length) return;
    const x0 = Math.min(...up.map(l => l.x)) - 60, x1 = Math.max(...up.map(l => l.x)) + 60, y0 = Math.min(...up.map(l => l.y)) - 60, y1 = Math.max(...up.map(l => l.y)) + 60, close = [];
    for (const u of units) if (!u.dead && !u.routing && u.x > x0 && u.x < x1 && u.y > y0 && u.y < y1 && u.type !== 'worker') close.push(u);
    for (const l of up) {
      if (!l.complete) { l.construction = Math.min(1, l.construction + dt / cfg.raise); l.hp = l.maxHp * l.construction; if (l.construction >= 1) l.complete = true; continue; }
      let hands = 0; for (const u of close) if (u.side !== l.side && u.type === 'infantry' && dist(u, l) < cfg.grip) hands++;
      if (!hands || (l.hp -= Math.min(hands, 6) * cfg.push * dt) > 0) continue;
      l.hp = 0; l.ruin = true; l.construction = 0; l.fell = elapsed; stats.pushed++;
      close.filter(u => u.side === l.side && dist(u, l) < cfg.half + 6).slice(0, cfg.falls).forEach(u => applyDamage(u, cfg.fall, 20));
      if (l.side === 'britain') say('Je mannen gooien een stormladder om!');
    }
  }
  // Gone after a while, and the ditch is a ditch again.
  function clear() {
    const works = F.works();
    for (let i = works.length - 1; i >= 0; i--) {
      const s = works[i]; if (s.type !== 'fieldladder' && s.type !== 'fieldfascine') continue;
      if (s.ruin && s.fell === undefined) s.fell = elapsed;
      const wall = s.type === 'fieldladder' ? works.find(q => q.id === s.wall) : null;
      const over = s.ruin ? elapsed - s.fell > 12 : elapsed - s.laid > cfg.stay && !parties.length || s.type === 'fieldladder' && (!wall || !F.stands(wall));
      if (!over) continue;
      works.splice(i, 1);
      if (s.type === 'fieldfascine' && !works.some(q => q.type === 'fieldfascine' && q.ditch === s.ditch)) { const d = works.find(q => q.id === s.ditch); if (d) d.fascines = false; }
    }
    ladders = works.filter(s => s.type === 'fieldladder');
  }
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsInStorm(dt) {
    baseBuildings(dt);
    if ((ask += dt) > 0.5) { ask = 0; if (F.works().length) call(); }
    if (!parties.length && !ladders.length && !(clock > 0) || (clock += dt) < 0.2) return;
    const past = clock; clock = 0;
    for (let i = parties.length - 1; i >= 0; i--) if (!run(parties[i], past)) { for (const [u, mode] of parties[i].modes) if (u.attackMode === 'bayonet') u.attackMode = mode; parties.splice(i, 1); }
    fight(past); clear();
    carried = parties.flatMap(p => p.loads);
    if (F.works().some(s => s.type === 'fieldfascine')) clock = 1e-6;
  };
  // Where the carriers are now, for the picture.
  function loads() {
    if (!parties.length) return [];
    return carried.filter(l => { const u = l.man; if (!u || u.dead) return false; const a = u.facing || 0; l.x = u.x; l.y = u.y; l.angle = a; l.over = u.y + 1; return true; });
  }
  // A stretch of the same wall beside the breach, clear of towers: how far along it.
  function beside(front) {
    const [lo, hi] = cfg.aside, side = 'britain', towers = F.works().filter(s => s.type === 'forttower' && s.side !== side && F.stands(s)); let best = 0;
    for (const s of walls(side)) {
      if (s.type !== 'fieldwall') continue;
      const w = (s.x - front.x) * -front.ny + (s.y - front.y) * front.nx, d = (s.x - front.x) * front.nx + (s.y - front.y) * front.ny, turn = Math.abs(-Math.sin(s.angle) * front.nx + Math.cos(s.angle) * front.ny);
      if (Math.abs(d) > 15 || turn < 0.97 || Math.abs(w) < lo || Math.abs(w) > hi || towers.some(t => dist(t, s) < 95)) continue;
      if (!best || Math.abs(w) < Math.abs(best)) best = w;
    }
    return best;
  }
  root.NRTS?.events?.on?.('game:reset', () => { parties.length = 0; ladders = []; carried = []; clock = 0; told = 0; });

  const api = Object.freeze({ version: '1.0', config: cfg, climbing, begin, beside, loads, parties: () => parties, ladders: () => ladders, stats: () => ({ ...stats }) });
  root.__FORT_STORM_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-storm-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'storming parties: brushwood in the ditch and ladders against a standing wall' });
})(window);
