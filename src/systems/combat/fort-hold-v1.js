'use strict';
// ---------- Fort hold v1 (open map only, NRTS_CONFIG.fieldworks) ----------
// Holding a breach in one's own wall:
//   - Versperring: gabions, brushwood and stakes in the gap. Peasants put it up
//     for a little wood; it slows whoever comes in, gives cover to the men
//     behind it, and a gun or enough hands clear it away. The wall itself is
//     still mended as before, and then takes the place of the barricade.
//   - "Verdedig de bres": with infantry selected, a tap on the breach (or the
//     button). The first regiment stands behind it and, while all is quiet,
//     throws up a rougher barricade by itself; the others wait behind as a
//     reserve. When the first has suffered too much, the next takes its place.
// Any other order ends it. Nothing is looked at while no breach is held.
(function installFortHoldV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.hold;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortHoldV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || !root.__FORT_OBSTACLES_V1__ || root.__FORT_HOLD_V1__ || typeof orderGroupPathV06 !== 'function') return;
  const KIND = all.barricade, TYPE = 'fieldbarricade';
  const stats = { laid: 0, thrownUp: 0, held: 0, relieved: 0 }, say = text => { statusEl.textContent = text; }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const holds = [];

  // ---- the gap ----
  const gap = s => F.barrier(s) && s.type !== 'forttower' && s.ruin;
  const touch = (s, q) => F.ends(q).some(p => F.ends(s).some(e => dist(p, e) < 14));
  // All broken pieces that hang together with this one.
  function whole(first) { const out = [first], list = F.works().filter(s => gap(s) && s.side === first.side); for (const s of out) for (const q of list) if (!out.includes(q) && touch(s, q)) out.push(q); return out; }
  function breachAt(side, x, y, reach) {
    let best = null, bd = reach;
    for (const s of F.works()) if (s.side === side && gap(s)) { const d = F.distanceTo(s, x, y); if (d < bd) { bd = d; best = s; } }
    return best ? whole(best) : null;
  }
  // Which way is in: known for a fortress, else towards the rest of the wall, else where the men are.
  function inward(s, from) {
    const nx = -Math.sin(s.angle), ny = Math.cos(s.angle); if (s.fortress) return { x: nx, y: ny };
    const walls = F.works().filter(q => q.side === s.side && F.barrier(q) && dist(q, s) < 700), c = centroid(walls), d = (c.x - s.x) * nx + (c.y - s.y) * ny;
    const side = Math.abs(d) > 25 ? d : from ? (from.x - s.x) * nx + (from.y - s.y) * ny : 1;
    return side < 0 ? { x: -nx, y: -ny } : { x: nx, y: ny };
  }

  // ---- the barricade ----
  const partsOf = s => F.works().filter(q => q.type === TYPE && q.wall === s.id);
  // `over`: drawn after the heaps of the fallen rampart, which are one picture for each piece.
  const lowest = s => s.y + Math.abs(Math.sin(s.angle)) * s.length / 2;
  function layout(s, into, over) {
    const n = Math.max(1, Math.round(s.length / all.pieceLength)), c = Math.cos(s.angle), q = Math.sin(s.angle), off = s.fortress ? cfg.offsetDeep : cfg.offset;
    return Array.from({ length: n }, (_, i) => { const u = ((i + 0.5) / n - 0.5) * s.length; return { x: s.x + c * u + into.x * off, y: s.y + q * u + into.y * off, angle: s.angle, length: s.length / n + 2, depth: KIND.depth, outer: into.x * -q + into.y * c < 0 ? 1 : -1, wall: s.id, over: s.fortress ? over : null }; });
  }
  // What is missing in this breach.
  const missing = (group, from, over = Math.max(...group.map(lowest)) + 2) => group.filter(s => { const p = partsOf(s); return !p.length || p.some(q => q.ruin); }).flatMap(s => layout(s, inward(s, from), over));
  function lay(side, parts, rough) {
    const walls = new Set(parts.map(p => p.wall)), works = F.works();
    for (let i = works.length - 1; i >= 0; i--) if (works[i].type === TYPE && walls.has(works[i].wall)) works.splice(i, 1);
    return parts.map(p => { const s = F.make(side, TYPE, p.x, p.y, p.angle, p.length, false, { outer: p.outer, wall: p.wall, over: p.over, rough }); if (rough) { s.maxHp = Math.round(s.maxHp * cfg.rough); s.hp = s.maxHp * 0.05; } return s; });
  }
  function plan(a, b, workers = F.chosenWorkers()) {
    const group = breachAt('france', b.x, b.y, cfg.tap), pieces = group ? missing(group, workers.length ? centroid(workers) : null) : [], cost = F.times(KIND.cost, pieces.length || 1);
    const problem = !group ? 'wijs een bres in je eigen muur aan' : !pieces.length ? 'deze bres is al versperd' : canAfford('france', cost) ? null : `niet genoeg grondstoffen, ${F.costText(cost)} nodig`;
    return { pieces, cost, name: KIND.label, problem };
  }
  function build(p, workers = F.chosenWorkers()) {
    if (!workers.length || gameOver) return 0;
    const q = plan(p, p, workers); if (q.problem) { say(`Versperren kan niet: ${q.problem}.`); return 0; }
    pay('france', q.cost); lay('france', q.pieces, false); stats.laid += q.pieces.length;
    F.assign(workers); updateHud(true); say(`De bres wordt versperd (${F.costText(q.cost)}).`);
    return q.pieces.length;
  }

  // ---- the men behind it ----
  const alive = u => !u.dead && !u.routing, men = reg => regimentMembers(reg).filter(alive);
  const SHAKEN = new Set(['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming']);
  const shaken = reg => SHAKEN.has(root.__BATTLE_COHESION_V1__?.state?.(reg)?.phase);
  function fit(reg) {
    const us = men(reg); if (shaken(reg) || us.length < reg.fortHold.strength * cfg.spent) return false;
    return us.reduce((n, u) => n + (u.morale ?? 100), 0) > us.length * cfg.nerve;
  }
  function hold(regs, group) {
    regs = regs.filter(r => !r.destroyed && (r.kind || 'infantry') === 'infantry' && men(r).length); if (!regs.length || !group?.length) return 0;
    const side = regs[0].side, ids = new Set(group.map(s => s.id));
    let h = holds.find(q => q.side === side && q.pieces.some(s => ids.has(s.id)));
    if (!h) holds.push(h = { get side() { return this.pieces[0].side; }, pieces: group, into: inward(group[0], centroid(men(regs[0]))), regs: [], quiet: 0 });
    // Nearest first; whoever stood here already keeps his turn.
    for (const reg of regs.filter(r => !h.regs.includes(r)).sort((a, b) => dist(centroid(men(a)), group[0]) - dist(centroid(men(b)), group[0]))) { h.regs.push(reg); stats.held++; }
    for (const reg of regs) { reg.fortPost = reg.fortLost = null; reg.fortHold = { of: h, strength: men(reg).length, order: null }; }
    step(h, 0);
    return regs.length;
  }
  function release(reg) { if (reg?.fortHold) reg.fortHold = null; }
  function send(h, reg, i, at) {
    const d = (h.pieces[0].fortress ? cfg.offsetDeep : cfg.offset) + cfg.stand + i * cfg.behind, p = { x: at.x + h.into.x * d, y: at.y + h.into.y * d }, o = reg.fortHold.order;
    if (o && dist(o, p) < 30) return p;
    reg.fortHold.order = p; orderGroupPathV06(reg, p.x, p.y, 'line', Math.atan2(-h.into.y, -h.into.x)); return p;
  }
  function step(h, dt) {
    const works = F.works(), left = h.pieces.filter(s => works.includes(s) && !F.stands(s));
    h.regs = h.regs.filter(r => !r.destroyed && r.fortHold?.of === h);
    if (!left.length || !h.regs.length) {
      if (!left.length && h.regs.length && h.side === 'france') say('De bres is weer dicht.');
      h.regs.forEach(release); return false;
    }
    // The breach may have been shot wider.
    const seed = left.find(gap); h.pieces = seed ? [...new Set([...left, ...whole(seed)])] : left;
    const at = centroid(h.pieces);
    for (const r of h.regs) if (shaken(r)) r.fortHold.order = null;
    if (h.regs.length > 1 && !fit(h.regs[0])) {
      const i = h.regs.findIndex(fit);
      if (i > 0) { const [fresh] = h.regs.splice(i, 1), tired = h.regs.shift(); h.regs.unshift(fresh); h.regs.push(tired); stats.relieved++; if (h.side === 'france') say('De reserve sluit de bres!'); }
    }
    h.regs.forEach((r, i) => { if (!shaken(r)) send(h, r, i, at); });
    const front = h.regs[0], place = front.fortHold.order; if (!dt || !place || front.path || shaken(front)) return true;
    const us = men(front).filter(u => u.type === 'infantry'), c = us.length ? centroid(us) : null;
    if (!c || dist(c, place) > cfg.near) return true;
    // Nobody piles up earth with the enemy upon him.
    h.quiet = nearestEnemyEntity(us[0], cfg.quiet)?.kind === 'unit' ? 0 : h.quiet + dt; if (h.quiet < cfg.pause) return true;
    const open = h.pieces.filter(gap), need = missing(open, c); if (need.length) { lay(h.side, need, true); stats.thrownUp += need.length; }
    const parts = open.flatMap(partsOf).filter(s => !s.complete || s.hp < s.maxHp), k = parts.length ? us.length * cfg.work * dt / parts.length : 0;
    for (const s of parts) {
      if (s.complete) { s.hp = Math.min(s.maxHp, s.hp + s.maxHp * k); continue; }
      s.construction = Math.min(1, s.construction + k); s.hp = Math.max(s.hp, s.maxHp * s.construction); if (s.construction >= 1) s.complete = true;
    }
    return true;
  }

  // ---- once in a while ----
  let clock = 0, seen = '';
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithHeldBreach(dt) {
    baseBuildings(dt);
    const works = F.works(); if (!works.length && !holds.length || (clock += dt) < 0.5) return;
    const past = clock; clock = 0;
    for (let i = holds.length - 1; i >= 0; i--) if (!step(holds[i], past)) holds.splice(i, 1);
    // The mended wall takes its place; a wreck lies about for a while.
    let key = 0;
    for (let i = works.length - 1; i >= 0; i--) {
      const s = works[i]; if (s.side === 'france' && gap(s)) key += s.id;
      if (s.type !== TYPE) continue;
      s.fell = s.ruin ? s.fell ?? elapsed : undefined;
      const wall = works.find(q => q.id === s.wall); if (!wall || F.stands(wall) || s.ruin && elapsed - s.fell > cfg.wreck) works.splice(i, 1);
    }
    if (key !== seen) { seen = key; actionSignature = ''; }
  };
  root.NRTS?.events?.on?.('game:reset', () => { holds.length = 0; clock = 0; });

  // ---- the player's hand ----
  const foot = () => selectedRegiments().filter(r => r.side === 'france' && !r.destroyed && (r.kind || 'infantry') === 'infantry');
  const told = n => say(n > 1 ? `De bres wordt verdedigd: één regiment vooraan, ${n - 1} in reserve.` : 'Het regiment verdedigt de bres en werpt een versperring op.');
  function order(x, y) {
    if (F.online() || gameOver) return null;
    const regs = foot(), group = regs.length ? breachAt('france', x, y, cfg.tap) : null;
    return group && hold(regs, group) ? regs : null;
  }
  function ensureHook() {
    if (typeof issueMove !== 'function' || issueMove.fortHoldV1) return;
    const base = issueMove;
    const hooked = function issueMoveOrHoldBreach(x, y) {
      const regs = order(x, y); if (!regs) { selectedRegiments().forEach(release); return base(x, y); }
      const keep = [...selectedUnits], rest = keep.filter(u => !regs.some(r => r.id === u.regimentId));
      if (rest.length) { selectedUnits.clear(); rest.forEach(u => selectedUnits.add(u)); try { base(x, y); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); } }
      told(regs[0].fortHold.of.regs.length);
    };
    Object.assign(hooked, base); hooked.fortHoldV1 = true; issueMove = hooked;
  }
  ensureHook(); setInterval(ensureHook, 1000);
  const baseFacing = issueMoveWithFacingV06;
  issueMoveWithFacingV06 = function issueFacingLeavesBreach(...args) { selectedRegiments().forEach(release); return baseFacing(...args); };

  const nearest = () => { const regs = foot(); if (!regs.length) return null; const c = centroid(regs.flatMap(men)); return breachAt('france', c.x, c.y, cfg.call); };
  if (typeof renderDynamicActions === 'function') {
    const base = renderDynamicActions;
    renderDynamicActions = function renderHoldAction(...args) {
      const r = base.apply(this, args), group = nearest(); let b = actionsEl.querySelector('[data-action="fort-hold"]');
      if (!group) { b?.remove(); return r; }
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.action = 'fort-hold'; b.innerHTML = 'Verdedig bres<br><small>+ versperring</small>'; b.title = 'Het voorste regiment gaat achter de bres staan en verspert hem; de andere geselecteerde regimenten lossen het af.'; actionsEl.appendChild(b); }
      b.classList.toggle('active', foot().every(q => q.fortHold)); return r;
    };
  }
  actionsEl.addEventListener('click', e => {
    if (!e.target.closest('button[data-action="fort-hold"]')) return;
    const group = nearest(), regs = foot(); if (group && hold(regs, group)) { told(regs[0].fortHold.of.regs.length); actionSignature = ''; }
  });
  const TITLE = 'Schanskorven, takkenbossen en palen in een bres: houdt stormers op en geeft de verdedigers dekking.';
  F.addTool('barricade', { action: 'build-fieldbarricade', html: `${KIND.label}<br><small>${F.costText(KIND.cost)} per stuk</small>`, cost: KIND.cost, able: () => F.works().some(s => s.side === 'france' && gap(s)),
    plan: (a, b) => plan(a, b), place: (a, b) => build(b) > 0, title: TITLE, hint: 'Tik op een bres in je eigen muur', intro: 'Tik op een bres in je eigen muur om hem te versperren.' });

  const api = Object.freeze({ version: '1.0', config: cfg, breachAt, plan, build, hold, release, order, parts: () => F.works().filter(s => s.type === TYPE), holds: () => holds.map(h => ({ side: h.side, regs: h.regs.map(r => r.id), into: h.into, pieces: h.pieces.map(s => s.id) })), stats: () => ({ ...stats }) });
  root.__FORT_HOLD_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-hold-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'barricades in a breach, and regiments that hold it in turn' });
})(window);
