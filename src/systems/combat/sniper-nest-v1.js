'use strict';
// ---------- Sniper nests v1 (open map only, NRTS_CONFIG.fieldworks.nests) ----------
// Places made for the sharpshooters (sharpshooter-v1), who belong to no regiment:
//   - Uitkijktoren: a timber look-out in the field, room for two.
//   - Hoektorentje: the stone sentry box (guérite) on a corner or end of a wall, for one.
//   - The four sentry boxes on the points of a fortress (fortress-v1) serve as well.
// Sent there they climb up by themselves, see and shoot farther, and are hard to hit or even
// to see. A gun brings a nest down, and them with it. Another order and they climb down.
(function installSniperNestV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.nests;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installSniperNestV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__, Q = root.__SHARPSHOOTER_V1__, P = root.__FORT_POSTS_V1__;
  if (!F || !Q || root.__SNIPER_NEST_V1__) return;
  const PPM = 22.5, KIND = { fieldlookout: cfg.lookout, fieldguerite: cfg.guerite };
  const stats = { manned: 0, left: 0, fallen: 0, sheltered: 0 }, say = text => { statusEl.textContent = text; };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), sharp = u => u.troop === Q.kind && !u.dead && !u.routing;

  // ---- the nests that stand: { id, side, x, y, k, spots } ----
  let list = [], key = '', byId = new Map();
  function refresh() {
    let now = ''; const works = F.works();
    for (const s of works) if (KIND[s.type]) now += s.id + (s.ruin ? 'r' : s.complete ? 'c' : 'b');
    const forts = root.__FORTRESS_V1__?.forts() || []; for (const f of forts) { now += f.id + ':'; for (const p of f.pieces) now += !p ? '-' : p.ruin ? 'r' : p.complete ? 'c' : 'b'; }
    if (now === key) return list;
    key = now; list = [];
    for (const s of works) if (KIND[s.type] && s.complete && !s.ruin) list.push(nest(String(s.id), s.side, s.x, s.y, KIND[s.type], s));
    const V = root.__FORTRESS_V1__;
    for (const f of forts) V.pieces.forEach((p, i) => {
      const n = (i + 1) % V.pieces.length, q = V.pieces[n]; if (p.kind !== 'wall' || q.kind !== 'wall') return;
      const turn = Math.atan2(Math.sin(q.angle - p.angle), Math.cos(q.angle - p.angle)), a = f.pieces[i], b = f.pieces[n];
      if (Math.abs(turn) < 1 || !a?.complete || !b?.complete || a.ruin || b.ruin) return;
      // The point of the bastion; the man stands a step inside it.
      const x = p.x + Math.cos(p.angle) * p.length / 2, y = p.y + Math.sin(p.angle) * p.length / 2, d = Math.hypot(x, y), m = nest(f.id + '-' + i, f.side, f.x + x * (1 - cfg.corner.back / d), f.y + y * (1 - cfg.corner.back / d), cfg.corner, null);
      m.box = { x: f.x + x * (1 + cfg.corner.out / d), y: f.y + y * (1 + cfg.corner.out / d) }; list.push(m);
    });
    byId = new Map(list.map(m => [m.id, m]));
    return list;
  }
  const nest = (id, side, x, y, k, work) => ({ id, side, x, y, k, work, box: { x, y }, spots: k.room > 1 ? [{ x: x - 9, y: y + 1 }, { x: x + 9, y: y + 1 }] : [{ x, y }] });
  const crew = m => units.filter(u => u.nest === m.id && !u.dead);
  const free = m => m.k.room - crew(m).length;
  const spotOf = (m, u) => m.spots[u.nestSpot || 0] || m.spots[0];

  // ---- up and down ----
  function man(m, men) {
    const took = [];
    for (const u of men) {
      if (u.nest === m.id) { took.push(u); continue; }
      const busy = crew(m); if (busy.length >= m.k.room) break;
      leave(u); u.nest = m.id; u.nestSpot = [0, 1].find(i => !busy.some(q => (q.nestSpot || 0) === i)) || 0;
      const s = spotOf(m, u); u.targetX = s.x; u.targetY = s.y; u.task = null; u.sharpMark = null; took.push(u);
    }
    return took;
  }
  function leave(u) { if (!u.nest) return; if (u.nestUp) stats.left++; u.nest = null; u.nestUp = 0; u.nestSpot = 0; }
  const baseUnit = updateUnit;
  updateUnit = function updateUnitInNest(u, dt) {
    if (!u.nest) return baseUnit(u, dt);
    const m = byId.get(u.nest); if (!m || u.dead || u.routing) { leave(u); return baseUnit(u, dt); }
    const s = spotOf(m, u);
    // Any other order moved his goal: he climbs down. (The ways of a fort shift it a little off the wall itself.)
    if (Math.hypot(u.targetX - s.x, u.targetY - s.y) > cfg.climb + 6) { leave(u); return baseUnit(u, dt); }
    if (!u.nestUp && Math.hypot(u.x - s.x, u.y - s.y) < cfg.climb) { u.nestUp = 1; u.nestAt = elapsed; stats.manned++; }
    if (u.nestUp) { u.targetX = s.x; u.targetY = s.y; }
    const r = baseUnit(u, dt);
    if (u.nestUp && !u.dead && !u.routing) { u.x = s.x; u.y = s.y; }
    return r;
  };
  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithNests(dt) {
    const r = baseBuildings(dt); if (!F.works().length && !list.length) return r;
    if ((clock += dt) < .25) return r; clock = 0;
    const before = byId; refresh(); if (before === byId) return r;
    // Shot from under them: they come down with it.
    for (const u of units) if (u.nest && !byId.has(u.nest)) { const up = u.nestUp && !u.dead; leave(u); u.targetX = u.x; u.targetY = u.y; if (up) { stats.fallen++; applyDamage(u, cfg.fall, 30); } }
    return r;
  };
  if (typeof resetGame === 'function') { const base = resetGame; resetGame = function resetGameClearingNests(...a) { const r = base(...a); key = ''; refresh(); for (const k of Object.keys(stats)) stats[k] = 0; return r; }; }

  // ---- what it gives ----
  // (In an online game the server keeps the clock; here the list is then brought up to date when asked for.)
  const of = u => { if (!u.nestUp) return null; if (F.online()) refresh(); return byId.get(u.nest) || null; };
  const raised = F.ext.raised; F.ext.raised = u => !!u.nestUp || raised(u);
  const baseDamage = applyDamage;
  applyDamage = function applyDamageAtNest(victim, damage, shock = 8) {
    if (victim?.nestUp && !root.__GRENADE_BLAST__) { const m = of(victim); if (m) { stats.sheltered++; damage *= m.k.cover; shock *= m.k.cover; } }
    return baseDamage(victim, damage, shock);
  };
  if (typeof visionRadius === 'function') { const base = visionRadius; visionRadius = function visionRadiusFromNest(e) { const r = base(e); return e?.nestUp ? Math.max(r, cfg.vision) : r; }; }

  // ---- the order: a tap on it, on the top as well as at the foot ----
  // On the screen a nest rises over the ground north of it: a metre up is as good as 1.73 m farther.
  function at(x, y, side = 'france', grip = cfg.grip) {
    let best = null, bd = grip;
    for (const m of refresh()) if (m.side === side) { const top = m.box.y - (m.k.height + 1.4) * 1.73 * PPM, d = Math.hypot(x - m.box.x, y - Math.max(top, Math.min(m.box.y, y))); if (d < bd) { bd = d; best = m; } }
    return best;
  }
  function hook() {
    if (typeof issueMove !== 'function' || issueMove.sniperNestV1) return;
    const base = issueMove;
    const hooked = function issueMoveToNest(x, y, ...rest) {
      const mine = [...selectedUnits].filter(sharp); if (!mine.length) return base(x, y, ...rest);
      const m = at(x, y, mine[0].side), took = m ? man(m, mine.sort((a, b) => dist(a, m) - dist(b, m))) : [];
      if (!took.length) { for (const u of mine) leave(u); if (m) say(`${m.k.label} is al bezet.`); return base(x, y, ...rest); }
      const others = [...selectedUnits].filter(u => !took.includes(u));
      if (others.length) { for (const u of took) selectedUnits.delete(u); try { base(x, y, ...rest); } finally { for (const u of took) selectedUnits.add(u); } }
      say(`${took.length === 1 ? 'De scherpschutter klimt' : `${took.length} scherpschutters klimmen`} in ${m.k.name}.`);
    };
    Object.assign(hooked, base); hooked.sniperNestV1 = true; issueMove = hooked;
  }
  hook();

  // ---- building them ----
  function plan(type, a, b) {
    const k = KIND[type], mine = F.works().filter(s => s.side === 'france' && s.type === type && !s.ruin); let p = { x: b.x, y: b.y }, problem = mine.length >= k.most ? `hoogstens ${k.most}` : null;
    if (type === 'fieldguerite') {
      let spot = null, bd = 48;
      for (const s of F.works()) if (s.side === 'france' && s.type === 'fieldwall' && !s.palisade && !s.ruin && !s.fortress) for (const e of F.ends(s)) { const d = dist(e, b); if (d < bd) { bd = d; spot = e; } }
      if (!spot) problem ||= 'wijs een hoek of einde van een stenen muur aan'; else { p = spot; if (F.works().some(s => !s.ruin && (s.type === 'forttower' || s.type === type) && dist(s, p) < 60)) problem ||= 'te dicht bij een andere toren'; }
    } else if (!problem) { problem = F.blocked(b.x, b.y); if (!problem && F.works().some(s => !s.ruin && F.distanceTo(s, b.x, b.y) < k.size / 2 + 12)) problem = 'te dicht op een muur of ander werk'; }
    if (!problem && !canAfford('france', k.cost)) problem = `niet genoeg grondstoffen, ${F.costText(k.cost)} nodig`;
    return { pieces: [{ ...p, angle: 0, length: k.size, depth: k.size }], cost: k.cost, name: k.label, problem };
  }
  function build(type, p, workers = F.chosenWorkers()) {
    if (!workers.length || F.online() || gameOver) return null;
    const q = plan(type, p, p), k = KIND[type]; if (q.problem) { say(`${k.label} kan hier niet: ${q.problem}.`); return null; }
    pay('france', k.cost); const s = F.make('france', type, q.pieces[0].x, q.pieces[0].y, 0, k.size);
    F.assign(workers); updateHud(true); say(`${k.label} wordt gebouwd (${F.costText(k.cost)}). Stuur er straks ${k.room > 1 ? 'twee scherpschutters' : 'een scherpschutter'} heen.`); return s;
  }
  const tool = (name, type, able, title, hint) => { const k = KIND[type]; F.addTool(name, { action: `build-${type}`, html: `${k.label}<br><small>${F.costText(k.cost)}</small>`, cost: k.cost, able, plan: (a, b) => plan(type, a, b), place: (a, b) => !!build(type, b), title, hint, intro: hint + '.' }); };
  tool('lookout', 'fieldlookout', () => true, 'Houten toren voor twee scherpschutters: ze zien en schieten er verder.', 'Tik een open plek aan voor de uitkijktoren');
  tool('guerite', 'fieldguerite', () => F.works().some(s => s.side === 'france' && s.type === 'fieldwall' && !s.palisade && !s.ruin && !s.fortress), 'Stenen schildwachthuisje op een muurhoek voor één scherpschutter.', 'Wijs een hoek of einde van een stenen muur aan');

  const api = Object.freeze({ version: '1.0', config: cfg, list: refresh, at, crew, free, man, leave, of, plan, build,
    range: u => u.nestUp ? cfg.range : 0, seen: u => u.nestUp ? cfg.seen : 0,
    // For the view: how high he stands (px; the boxes of a fortress stand on the rampart), and whether one sees him at all.
    heightOf: u => { const m = of(u); return m ? m.k.height * PPM + (m.work ? 0 : P?.heightAt(m.x, m.y) || 0) : null; }, hidden: u => !!of(u)?.k.inside, stats: () => ({ ...stats }) });
  root.__SNIPER_NEST_V1__ = api;
  root.NRTS?.subsystems?.register?.('sniper-nest-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'look-out towers and sentry boxes the sharpshooters fight from' });
})(window);
