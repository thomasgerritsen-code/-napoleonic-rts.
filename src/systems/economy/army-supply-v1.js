'use strict';
// Supply of the army (open map only, NRTS_CONFIG.supply). A musketeer carries a full
// pouch and every shot takes a cartridge from it. Pouches (and the chests of the guns)
// fill up again by the town centre, in a territory of one's own, by a powder magazine -
// or in the field, from an ammunition cart. Each side has a few carts, for nothing:
// they drive by themselves to the regiment that needs them most, hand out, and go back
// for more. Men with an empty pouch share what is left and fire much slower; nobody is
// ever helpless. A cart without guard falls into the hands of the enemy who reaches it,
// with all that is on it; a new one comes after a while.
(function installArmySupplyV1(root) {
  const cfg = root.NRTS_CONFIG?.supply;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installArmySupplyV1(root), { once: true }); return; }
  if (root.__ARMY_SUPPLY_V1__ || typeof fire !== 'function' || !root.__MEDICS_V1__?.step) return;
  const stats = { shots: 0, handed: 0, trips: 0, taken: 0, told: 0 };
  const online = () => !!root.__ONLINE_MATCH_V1__?.active;
  const pouch = u => u.cartridges ?? cfg.cartridges;
  const chest = u => root.__CAVALRY_ARTILLERY_V1__?.ammo(u);
  let carts = [], clock = 0, nextId = 1;

  // ---- shooting ----
  const baseFire = fire;
  fire = function fireFromPouch(u, enemy) {
    if (u?.type !== 'infantry') return baseFire(u, enemy);
    const n = projectiles.length, r = baseFire(u, enemy);
    if (projectiles.length === n) return r;
    const left = pouch(u); u.cartridges = Math.max(0, left - 1); stats.shots++;
    const slow = left <= 0 ? cfg.emptySlow : left < cfg.cartridges * cfg.low ? cfg.lowSlow : 1;
    if (slow > 1) { u.reload *= slow; if (u.musketReload) u.musketReload = u.reload; }
    return r;
  };

  // ---- how much a man, a gun and a regiment have, 0..1 ----
  const shareOf = u => u.type === 'infantry' ? pouch(u) / cfg.cartridges : u.type === 'artillery' && chest(u) ? (chest(u).round + chest(u).grape) / (cfg.round + cfg.grape) : 1;
  function measure(reg) {
    let sum = 0, n = 0;
    for (const u of regimentMembers(reg)) if (!u.dead && (u.type === 'infantry' || u.type === 'artillery')) { const w = u.type === 'artillery' ? 6 : 1; sum += shareOf(u) * w; n += w; }
    return n ? sum / n : 1;
  }
  // Hands a man what he lacks, at most `n` cartridges' worth; answers what it took.
  function hand(u, n) {
    if (u.type === 'infantry') { const k = Math.min(n, cfg.cartridges - pouch(u)); if (k > 0) u.cartridges = pouch(u) + k; return Math.max(0, k); }
    if (u.type !== 'artillery' || !chest(u)) return 0;
    const a = chest(u); u.chestTurn = (u.chestTurn || 0) + n;
    if (u.chestTurn < cfg.shotWeight) return 0;
    u.chestTurn -= cfg.shotWeight;
    if (a.round >= cfg.round && a.grape >= cfg.grape) { u.chestTurn = 0; return 0; }
    if (a.grape < cfg.grape && a.grape / cfg.grape <= a.round / cfg.round) a.grape++; else a.round++;
    return cfg.shotWeight;
  }

  // ---- places to fill up ----
  function depots(side) {
    const out = [];
    for (const b of buildings) if (!b.dead && b.complete && b.side === side && b.type === 'towncenter') out.push({ x: b.x, y: b.y + b.h / 2 + 46, cx: b.x, cy: b.y, r: cfg.homeReach });
    for (const s of root.__FIELDWORKS_V1__?.works() || []) if (s.type === 'fieldmagazine' && s.complete && !s.ruin && s.side === side) out.push({ x: s.x, y: s.y + 50, cx: s.x, cy: s.y, r: cfg.magazineReach });
    for (const p of root.__TERRITORIES__?.state()?.points || []) if (p.owner === side && !p.contested) out.push({ x: p.x, y: p.y + 30, cx: p.x, cy: p.y, r: p.radius || root.NRTS_CONFIG.territories.radius });
    out.push(...(root.__VILLAGE_TRADES_V1__?.depots(side) || []));
    out.push(...(root.__CAMP_V1__?.depots(side) || []));
    return out;
  }
  const nearest = (list, p) => list.reduce((best, d) => { const l = Math.hypot(d.x - p.x, d.y - p.y); return l < best.l ? { d, l } : best; }, { d: null, l: Infinity }).d;
  const home = side => { const tc = buildings.find(b => !b.dead && b.complete && b.side === side && b.type === 'towncenter'); return tc && { x: tc.x, y: tc.y + tc.h / 2 + 46 }; };

  // ---- the carts ----
  function crew(side) {
    const at = home(side); if (!at) { carts = carts.filter(c => c.side !== side); return; }
    for (let i = carts.filter(c => c.side === side).length; i < cfg.carts; i++) carts.push({ id: nextId++, side, bay: i, x: at.x + (i ? 1 : -1) * 60, y: at.y, facing: Math.PI / 2, moving: false, state: 'idle', load: cfg.load, reg: null, until: 0 });
  }
  function near(grid, p, r, ok) {
    let best = null, d = r;
    for (let y = Math.floor((p.y - r) / COMBAT_CELL); y <= Math.floor((p.y + r) / COMBAT_CELL); y++) for (let x = Math.floor((p.x - r) / COMBAT_CELL); x <= Math.floor((p.x + r) / COMBAT_CELL); x++)
      for (const u of grid.get(`${x},${y}`) || []) { const l = Math.hypot(u.x - p.x, u.y - p.y); if (l < d && !u.dead && !u.routing && u.type !== 'worker' && ok(u)) { d = l; best = u; } }
    return best;
  }
  const tell = (side, text) => { if (side === 'france' && typeof statusEl !== 'undefined') { statusEl.textContent = text; stats.told++; } };
  function taken(c) {
    const other = c.side === 'france' ? 'britain' : 'france', thief = near(combatBuckets[other], c, cfg.capture, () => true);
    if (!thief || near(combatBuckets[c.side], c, cfg.guard, () => true)) return false;
    const reg = thief.regimentId ? getRegiment(thief.regimentId) : null;
    for (const u of reg ? regimentMembers(reg) : [thief]) { if (u.dead || c.load <= 0) continue; if (u.type === 'infantry') c.load -= hand(u, Math.min(c.load, cfg.cartridges)); }
    Object.assign(c, { state: 'lost', until: elapsed + cfg.replaceSeconds, reg: null, route: null, moving: false }); stats.taken++;
    tell(c.side, 'De vijand heeft een munitiekar buitgemaakt. Over een tijdje staat er een nieuwe klaar.');
    tell(other, `${reg?.name || 'Uw mannen'}: munitiekar buitgemaakt, de patroontassen zijn weer vol.`);
    return true;
  }
  function choose(c) {
    let best = null, score = Infinity;
    for (const reg of regiments) {
      if (reg.destroyed || reg.side !== c.side || !(reg.supply < cfg.askBelow) || carts.some(o => o !== c && o.reg === reg.id)) continue;
      const m = regimentMembers(reg); if (!m.length || m.filter(u => u.routing).length > m.length / 2) continue;
      const p = centroid(m), s = reg.supply * 1500 + Math.hypot(p.x - c.x, p.y - c.y) * .25; if (s < score) { score = s; best = reg; }
    }
    return best;
  }
  // Behind the regiment, on the side of home.
  function stand(c, reg) {
    const p = centroid(regimentMembers(reg)), h = home(c.side) || p, dx = h.x - p.x, dy = h.y - p.y, d = Math.hypot(dx, dy) || 1, k = Math.min(cfg.behind, d);
    return { x: p.x + dx / d * k, y: p.y + dy / d * k };
  }
  const go = (c, p, dt) => root.__MEDICS_V1__.step(c, p.x, p.y, dt, cfg.speed);
  function drive(c, dt) {
    if (c.state === 'lost') { if (elapsed < c.until) return; const h = home(c.side); if (!h) return; Object.assign(c, { x: h.x + (c.bay ? 1 : -1) * 60, y: h.y, load: cfg.load, state: 'idle' }); }
    if (c.state === 'idle' && c.askAt <= elapsed || c.askAt === undefined) {
      c.askAt = elapsed + 1; const reg = choose(c);
      if (reg) { c.reg = reg.id; c.state = 'out'; c.route = null; c.retryAt = 0; stats.trips++; }
    }
    const reg = c.reg != null ? getRegiment(c.reg) : null;
    if ((c.state === 'out' || c.state === 'unload') && (!reg || reg.destroyed || !regimentMembers(reg).length)) { c.reg = null; c.state = 'back'; c.route = null; }
    if (c.state === 'out') {
      // The regiment moves about: look where it is now and then, not at every step.
      if (!c.goal || elapsed >= c.lookAt) { const p = stand(c, reg); c.lookAt = elapsed + 1.5; if (!c.goal || Math.hypot(p.x - c.goal.x, p.y - c.goal.y) > 40) c.goal = p; }
      if (go(c, c.goal, dt) || Math.hypot(c.x - c.goal.x, c.y - c.goal.y) < 8) { c.state = 'unload'; c.until = elapsed + cfg.unloadSeconds; c.moving = false; c.goal = null; }
    } else if (c.state === 'unload') {
      const p = centroid(regimentMembers(reg));
      if (c.load < 1 || reg.supply > .97 || elapsed > c.until) { c.reg = null; c.state = 'back'; c.route = null; }
      else if (Math.hypot(p.x - c.x, p.y - c.y) > cfg.near + 60) { c.state = 'out'; c.route = null; }
    } else if (c.state === 'back') {
      if (!c.goal) { c.goal = c.load > cfg.load * .5 && choose(c) ? null : nearest(depots(c.side), c); if (!c.goal) { c.state = 'idle'; return; } }
      if (go(c, c.goal, dt)) { c.state = 'load'; c.until = elapsed + cfg.loadSeconds; c.moving = false; c.goal = null; }
    } else if (c.state === 'load') { if (elapsed >= c.until) { c.load = cfg.load; c.state = 'idle'; c.route = null; } }
    else if (c.state === 'idle') { const h = home(c.side); if (h) go(c, { x: h.x + (c.bay ? 1 : -1) * 60, y: h.y }, dt); }
  }

  // ---- once a second: measure, fill up, hand out ----
  function second(step) {
    const places = { france: depots('france'), britain: depots('britain') }, open = carts.filter(c => c.state === 'unload' && c.load > 0);
    for (const u of units) {
      if (u.dead || u.type !== 'infantry' && u.type !== 'artillery' || shareOf(u) >= 1) continue;
      const list = places[u.side]; if (!list) continue;
      if (list.some(d => Math.hypot(u.x - d.cx, u.y - d.cy) < d.r)) { stats.handed += hand(u, cfg.rate * step); continue; }
      const c = open.find(c => c.side === u.side && c.load > 0 && Math.hypot(u.x - c.x, u.y - c.y) < (u.regimentId === c.reg ? cfg.near * 2 : cfg.near));
      if (c) { const k = hand(u, Math.min(c.load, cfg.rate * step)); c.load = Math.max(0, c.load - k); stats.handed += k; }
    }
    for (const reg of regiments) {
      if (reg.destroyed) continue;
      const before = reg.supply; reg.supply = Math.round(measure(reg) * 100) / 100;
      if (reg.supply < cfg.low && !reg.supplyTold) { reg.supplyTold = true; if (before !== undefined) tell(reg.side, `${reg.name} raakt door zijn munitie heen${carts.some(c => c.side === reg.side && c.state !== 'lost') ? '; een munitiekar komt eraan' : ''}.`); }
      else if (reg.supply > .6) reg.supplyTold = false;
    }
  }
  const baseUpdate = updateBuildings;
  updateBuildings = function updateBuildingsWithSupply(dt) {
    const r = baseUpdate(dt);
    if (online() || gameOver) return r;
    for (const c of carts) drive(c, dt);
    if ((clock += dt) < 1) return r;
    const step = clock; clock = 0;
    crew('france'); crew('britain');
    for (const c of carts) if (c.state !== 'lost') taken(c);
    second(step);
    return r;
  };
  if (typeof resetGame === 'function') { const base = resetGame; resetGame = function resetGameWithSupply(...args) { carts = []; clock = 0; return base(...args); }; }

  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['supply', () => ({ carts, nextId }), s => { ({ carts, nextId } = s); }]);
  root.__ARMY_SUPPLY_V1__ = Object.freeze({ version: '1.0', config: cfg, carts: () => carts.filter(c => c.state !== 'lost'), all: () => carts, receive: list => { carts = list; }, share: shareOf, depots,
    // For the bar at the bottom: what the picked regiments have left.
    summary: regs => { const own = regs.filter(r => r?.supply !== undefined && r.side === 'france' && r.kind !== 'cavalry'); return own.length ? ` · munitie ${Math.round(own.reduce((n, r) => n + r.supply, 0) / own.length * 100)}%` : ''; },
    stats: () => ({ ...stats }) });
})(window);
