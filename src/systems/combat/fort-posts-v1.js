'use strict';
// ---------- Fort posts v1 (open map only, NRTS_CONFIG.fieldworks) ----------
// What stands behind and in the walls of fieldworks-v1, so a fort can be held:
//   - Weergang: a raised timber walkway along the inside of a wall. Infantry
//     ordered onto it spread out along the parapet, round corners too, facing
//     out; from up there they shoot further and are better covered.
//   - Kanonplatform: two pieces of wall with an embrasure and a deck for one
//     gun. A crewed gun ordered onto it is set up behind the opening.
//   - Muurtoren: a round tower on a joint or end of a wall that fires by itself.
// A post lasts until the regiment gets another order.
(function installFortPostsV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortPostsV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__FORT_POSTS_V1__) return;
  const PPM = 22.5, SLOT = 15;
  const stats = { ordered: 0, guns: 0, volleys: 0, shots: 0, raisedShots: 0, returned: 0 };
  const works = () => F.works(), say = text => { statusEl.textContent = text; };
  // A point `u` along and `w` across a piece; the inside of the fort is at w * inner > 0.
  const at = (s, u, w) => ({ x: s.x + Math.cos(s.angle) * u - Math.sin(s.angle) * w, y: s.y + Math.sin(s.angle) * u + Math.cos(s.angle) * w });
  const local = (s, x, y) => { const c = Math.cos(s.angle), n = Math.sin(s.angle), dx = x - s.x, dy = y - s.y; return { u: dx * c + dy * n, w: dy * c - dx * n }; };
  const outward = s => Math.atan2(-s.inner * Math.cos(s.angle), s.inner * Math.sin(s.angle));

  // ---- decks: walkways, and the platform behind each embrasure ----
  let deckKey = '', deckList = [], platformList = [];
  const cells = new Map(), CELL = 64;
  function refresh() {
    let key = ''; for (const s of works()) if (s.depth || s.type === 'fieldbattery') key += s.id + s.side[0] + (s.ruin ? 'r' : s.complete ? 'c' : 'b');
    if (key === deckKey) return;
    deckKey = key;
    platformList = works().filter(s => s.type === 'fieldbattery' && !s.ruin).map(s => ({ id: s.id + 0.5, type: 'platform', side: s.side, ...at(s, 0, s.inner * cfg.battery.offset), angle: s.angle,
      length: s.length - 2, depth: cfg.battery.depth, inner: s.inner, complete: s.complete, construction: s.construction, hp: 1, maxHp: 1, battery: s }));
    deckList = [...works().filter(s => s.type === 'fieldwalk' && s.complete && !s.ruin), ...platformList.filter(p => p.complete)];
    cells.clear();
    for (const d of deckList) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const k = Math.floor(d.x / CELL + i) + ':' + Math.floor(d.y / CELL + j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(d);
    }
  }
  function deckAt(x, y) {
    if (!deckList.length) return null;
    for (const d of cells.get(Math.floor(x / CELL) + ':' + Math.floor(y / CELL)) || []) { const p = local(d, x, y); if (Math.abs(p.u) <= d.length / 2 + 1 && Math.abs(p.w) <= d.depth / 2) return d; }
    return null;
  }
  const kind = d => d.type === 'platform' ? cfg.battery : cfg.walk;
  // The ramparts and slopes of a fortress have heights of their own (fortress-v1).
  const heightAt = (x, y) => { const up = root.__FORTRESS_V1__?.heightAt(x, y); if (up) return up; const d = deckAt(x, y); return d && !d.height ? kind(d).height * PPM : 0; };
  F.ext.raised = u => { const d = deckAt(u.x, u.y); return !!d && d.side === u.side; };

  // ---- which side is the inside? ----
  // The side pointed at; right on the wall, the side the rest of the fort lies.
  function innerOf(s, p) {
    const w = local(s, p.x, p.y).w; if (Math.abs(w) > 9) return Math.sign(w);
    const mine = works().filter(q => q.side === s.side && F.barrier(q)), c = centroid(mine);
    return Math.sign(local(s, c.x, c.y).w) || 1;
  }
  const turn = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
  const walls = () => works().filter(s => s.side === 'france' && s.type === 'fieldwall' && !s.ruin);
  const touch = (a, b) => F.ends(a).some(p => F.ends(b).some(q => Math.hypot(p.x - q.x, p.y - q.y) < 12));

  // ---- building the walkway ----
  function planWalk(a, b) {
    const all = walls(), tap = Math.hypot(b.x - a.x, b.y - a.y) < 14, inner = new Map();
    const near = (x, y) => { let s = null, bd = 48; for (const q of all) { const d = F.distanceTo(q, x, y); if (d < bd) { bd = d; s = q; } } return s; };
    if (tap) {
      // One tap: the whole straight stretch.
      const first = near(b.x, b.y), run = first ? [first] : [];
      for (const s of run) for (const q of all) if (!run.includes(q) && turn(q.angle, first.angle) < 0.2 && touch(s, q)) run.push(q);
      if (first) { const side = innerOf(first, b); for (const s of run) inner.set(s, Math.cos(s.angle - first.angle) < 0 ? -side : side); }
    } else {
      const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 12));
      for (let i = 0; i <= n; i++) { const p = { x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }, s = near(p.x, p.y); if (s && !inner.has(s)) inner.set(s, innerOf(s, p)); }
    }
    const had = new Set(works().filter(s => s.type === 'fieldwalk').map(s => s.wall)), pieces = [];
    for (const [s, side] of inner) if (!had.has(s.id)) pieces.push({ ...at(s, 0, side * cfg.walk.offset), angle: s.angle, length: s.length, depth: cfg.walk.depth, inner: side, wall: s.id });
    const cost = F.times(cfg.walk.cost, Math.max(1, pieces.length));
    const problem = !inner.size ? 'wijs een muur aan' : !pieces.length ? 'hier ligt al een weergang' : canAfford('france', cost) ? null : `niet genoeg grondstoffen, ${F.costText(cost)} nodig`;
    return { pieces, cost, problem, name: `Weergang ${pieces.length} ×` };
  }
  function buildWalk(a, b, workers = F.chosenWorkers()) {
    if (!workers.length || F.online() || gameOver) return 0;
    const plan = planWalk(a, b); if (plan.problem) { say(`Weergang kan niet: ${plan.problem}.`); return 0; }
    pay('france', plan.cost);
    for (const p of plan.pieces) F.make('france', 'fieldwalk', p.x, p.y, p.angle, p.length, false, { depth: p.depth, inner: p.inner, wall: p.wall });
    F.assign(workers); updateHud(true); say(`Weergang van ${plan.pieces.length} ${plan.pieces.length === 1 ? 'stuk' : 'stukken'} wordt gebouwd (${F.costText(plan.cost)}).`);
    return plan.pieces.length;
  }

  // ---- building the gun platform ----
  function planBattery(a, b) {
    const g = F.gateSpot(b.x, b.y), cost = cfg.battery.cost;
    if (!g || g.from.length < 2) return { pieces: [], cost, problem: 'wijs een recht stuk muur aan', name: 'Kanonplatform' };
    const inner = innerOf(g, b);
    return { pieces: [{ x: g.x, y: g.y, angle: g.angle, length: g.length }, { ...at(g, 0, inner * cfg.battery.offset), angle: g.angle, length: g.length, depth: cfg.battery.depth }], g, inner, cost, name: 'Kanonplatform',
      problem: canAfford('france', cost) ? null : `niet genoeg grondstoffen, ${F.costText(cost)} nodig` };
  }
  function buildBattery(p, workers = F.chosenWorkers()) {
    if (!workers.length || F.online() || gameOver) return null;
    const plan = planBattery(p, p); if (plan.problem) { say(`Kanonplatform kan niet: ${plan.problem}.`); return null; }
    pay('france', plan.cost); F.takeOut(plan.g.from);
    const s = F.make('france', 'fieldbattery', plan.g.x, plan.g.y, plan.g.angle, plan.g.length, false, { inner: plan.inner });
    F.assign(workers); updateHud(true); say(`Kanonplatform wordt gebouwd (${F.costText(plan.cost)}). Stuur er straks een bemand kanon heen.`);
    return s;
  }

  // ---- building the tower ----
  function planTower(a, b) {
    const cost = cfg.tower.cost; let spot = null, bd = 48;
    for (const s of works()) if (s.side === 'france' && (s.type === 'fieldwall' || s.type === 'fieldbattery')) for (const e of F.ends(s)) { const d = Math.hypot(e.x - b.x, e.y - b.y); if (d < bd) { bd = d; spot = e; } }
    const pieces = spot ? [{ ...spot, angle: 0, length: cfg.tower.size, depth: cfg.tower.size }] : [];
    const problem = !spot ? 'wijs een hoek, einde of naad van een muur aan'
      : works().some(s => s.type === 'forttower' && Math.hypot(s.x - spot.x, s.y - spot.y) < cfg.tower.spacing) ? 'te dicht bij een andere muurtoren'
        : canAfford('france', cost) ? null : `niet genoeg grondstoffen, ${F.costText(cost)} nodig`;
    return { pieces, cost, problem, name: 'Muurtoren' };
  }
  function buildTower(p, workers = F.chosenWorkers()) {
    if (!workers.length || F.online() || gameOver) return null;
    const plan = planTower(p, p); if (plan.problem) { say(`Muurtoren kan niet: ${plan.problem}.`); return null; }
    pay('france', plan.cost); const { x, y } = plan.pieces[0];
    const s = F.make('france', 'forttower', x, y, 0, cfg.tower.size);
    F.assign(workers); updateHud(true); say(`Muurtoren wordt gebouwd (${F.costText(plan.cost)}).`);
    return s;
  }

  // ---- places along the parapet ----
  // The line of walls a walkway belongs to, walked both ways from `first`:
  // each walkway with its distance along the wall.
  function chain(first) {
    const all = deckList.filter(d => d.type === 'fieldwalk' && d.side === first.side), seen = new Set([first]), out = [{ d: first, s: 0, flip: 1 }];
    const line = d => F.ends({ ...at(d, 0, -d.inner * cfg.walk.offset), angle: d.angle, length: d.length });
    for (const way of [1, -1]) {
      let tip = line(first)[way > 0 ? 1 : 0], s = way * first.length / 2;
      for (;;) {
        let next = null, end = 0, bd = 76;      // over a gate or an embrasure as well
        for (const d of all) if (!seen.has(d)) line(d).forEach((e, i) => { const q = Math.hypot(e.x - tip.x, e.y - tip.y); if (q < bd) { bd = q; next = d; end = i; } });
        if (!next) break;
        seen.add(next); s += way * (bd + next.length / 2);
        out.push({ d: next, s, flip: (end === 0) === (way > 0) ? 1 : -1 });
        s += way * next.length / 2; tip = line(next)[1 - end];
      }
    }
    return out;
  }
  // In cover nobody stands as on parade: each a little out of line (-.5 to .5, always the same for a place).
  const shift = n => { const q = Math.sin(n * 12.9898) * 43758.5453; return q - Math.floor(q) - .5; };
  const taken = except => { const t = []; for (const r of regiments) if (r.fortPost && r !== except && !r.destroyed) t.push(...r.fortPost.slots); return t; };
  function slotsFor(first, n, origin, busy) {
    // No place where a wall tower stands.
    const out = [], free = p => !F.workAt(p.x, p.y) && ![...busy, ...out].some(q => Math.hypot(q.x - p.x, q.y - p.y) < SLOT * 0.72);
    const line = chain(first), from = local(first, origin.x, origin.y).u;
    // Both rows of the stretch that faces the same way first, only then round the corner: in a
    // closed fort the wall runs on for ever, and the men belong where they were sent. Sent to
    // the corner itself they line both sides of it.
    const front = outward(first), bend = q => Math.cos(outward(q.d) - front) <= 0.8;
    const corner = line.some(q => bend(q) && Math.abs(q.s - from) < q.d.length / 2 + 60), ahead = d => corner || !bend({ d });
    for (const [part, row] of [[line.filter(q => ahead(q.d)), -1], [line.filter(q => ahead(q.d)), 1], [line, -1], [line, 1]]) {
      const spots = [];
      for (const { d, s, flip } of part) { const k = Math.max(1, Math.round(d.length / SLOT)); for (let i = 0; i < k; i++) { const u = ((i + 0.5) / k - 0.5) * d.length; const j = shift(d.id * 7 + i * 3 + row); spots.push({ ...at(d, u + j * 5, d.inner * (row * 9 + (row > 0 ? j * 6 : 0))), s: s + u * flip, row, facing: outward(d) + j * .18 }); } }
      spots.sort((p, q) => Math.abs(p.s - from) - Math.abs(q.s - from));
      for (const p of spots) { if (out.length >= n) return out; if (free(p)) out.push(p); }
    }
    return out;
  }
  // Men to places without crossing each other: both in order along the wall.
  function match(men, slots, along) {
    const c = Math.cos(along), n = Math.sin(along);
    const line = [...men].sort((a, b) => (a.x * c + a.y * n) - (b.x * c + b.y * n)), spots = [...slots].sort((a, b) => a.s - b.s), map = new Map();
    line.forEach((u, i) => { if (spots[i]) map.set(u.id, spots[i]); });
    return map;
  }

  // ---- orders ----
  const alive = u => !u.dead && !u.routing;
  const gunOf = reg => regimentMembers(reg).find(u => u.type === 'artillery' && !u.dead);
  function march(reg, post) {
    reg.fortPost = post; reg.formation = 'line'; reg.defend = true; stats.ordered++;
    if (reg.side !== 'france') { orderGroupPathV06(reg, post.x, post.y, 'line', post.facing); return; }
    const keep = [...selectedUnits]; selectedUnits.clear();
    for (const u of regimentMembers(reg)) selectedUnits.add(u);
    try { issueMoveWithFacingV06(post.x, post.y, post.facing); } finally { selectedUnits.clear(); for (const u of keep) selectedUnits.add(u); }
  }
  function mount(reg, p) {
    const gun = at(p, 0, -p.inner * 6), facing = outward(p);
    march(reg, { kind: 'gun', deck: p.battery.id, x: gun.x, y: gun.y, facing, slots: [{ ...gun, facing }] });
    stats.guns++;
  }
  function man(reg, deck, x, y) {
    const men = regimentMembers(reg).filter(u => alive(u) && u.type === 'infantry'), slots = slotsFor(deck, men.length, { x, y }, taken(reg));
    if (!slots.length) return false;
    const c = centroid(slots), mid = slots.reduce((a, b) => Math.hypot(a.x - c.x, a.y - c.y) < Math.hypot(b.x - c.x, b.y - c.y) ? a : b);
    march(reg, { kind: 'walk', deck: deck.id, origin: { x, y }, x: mid.x, y: mid.y, facing: mid.facing, along: deck.angle, slots, strength: men.length, map: null });
    return true;
  }
  const holder = p => regiments.find(r => !r.destroyed && r.fortPost?.kind === 'gun' && r.fortPost.deck === p.battery.id && gunOf(r));
  const pick = (list, x, y, reach) => { let best = null, bd = reach; for (const d of list) { const q = local(d, x, y), e = Math.hypot(Math.max(0, Math.abs(q.u) - d.length / 2), Math.max(0, Math.abs(q.w) - d.depth / 2)); if (e < bd) { bd = e; best = d; } } return best; };
  // An order on or right beside a deck (its wall counts too). True: dealt with.
  function orderOnto(x, y) {
    if (F.online() || gameOver) return false;
    refresh(); if (!deckList.length) return false;
    const mine = deckList.filter(d => d.side === 'france'), platform = pick(mine.filter(d => d.type === 'platform'), x, y, 16), walk = pick(mine.filter(d => d.type === 'fieldwalk'), x, y, 16);
    if (!platform && !walk) return false;
    const regs = selectedRegiments().filter(r => r.side === 'france' && !r.destroyed), done = new Set(), told = [];
    if (platform) {
      const free = mine.filter(d => d.type === 'platform' && (!holder(d) || regs.includes(holder(d)))).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      for (const reg of regs) if (reg.kind === 'artillery' && gunOf(reg) && free.length) { mount(reg, free.shift()); done.add(reg); }
      if (done.size) told.push(done.size === 1 ? 'Het kanon wordt op het platform gezet' : `${done.size} kanonnen worden op de platforms gezet`);
    }
    const deck = walk || pick(mine.filter(d => d.type === 'fieldwalk'), x, y, 60);
    if (deck) {
      let n = 0;
      for (const reg of regs) if ((reg.kind || 'infantry') === 'infantry' && man(reg, deck, x, y)) { done.add(reg); n++; }
      const loose = [...selectedUnits].filter(u => alive(u) && u.type === 'infantry' && !u.regimentId), slots = slotsFor(deck, loose.length, { x, y }, taken());
      for (const [id, s] of match(loose, slots, deck.angle)) { const u = loose.find(q => q.id === id); u.task = null; u.targetX = s.x; u.targetY = s.y; u.fortFacing = s; done.add(u); }
      if (n || slots.length) told.push('Soldaten bezetten de weergang');
    }
    if (!done.size) { if (platform && [...selectedUnits].some(u => u.type === 'artillery')) { say('Alleen een bemand kanon kan op het platform, en er moet plaats zijn.'); return true; } return false; }
    // Whoever has no place up there goes where he was sent.
    const rest = [...selectedUnits].filter(u => !done.has(u) && !done.has(getRegiment(u.regimentId)));
    if (rest.length) { const keep = [...selectedUnits]; selectedUnits.clear(); rest.forEach(u => selectedUnits.add(u)); try { baseMove(x, y); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); } }
    say(told.join(' · ') + '.');
    return true;
  }
  // The same for a regiment of either side, without the player's hand (scenarios).
  function post(reg, x, y) {
    refresh(); const mine = deckList.filter(d => d.side === reg.side);
    if (reg.kind === 'artillery') { const p = pick(mine.filter(d => d.type === 'platform' && (!holder(d) || holder(d) === reg)), x, y, 16); if (!p || !gunOf(reg)) return false; mount(reg, p); return true; }
    const d = pick(mine.filter(q => q.type === 'fieldwalk'), x, y, 60); return !!d && man(reg, d, x, y);
  }
  let baseMove = null;
  function ensureHook() {
    if (typeof issueMove !== 'function' || issueMove.fortPostV1) return;
    const base = baseMove = issueMove;
    const hooked = function issueMoveOntoFort(x, y) { for (const reg of selectedRegiments()) reg.fortLost = reg.fortDriven = null; if (orderOnto(x, y)) return; return base(x, y); };
    Object.assign(hooked, base);      // carry the marks of the hooks below
    hooked.fortPostV1 = true; issueMove = hooked;
  }
  ensureHook(); setInterval(ensureHook, 1000);

  // ---- holding the post ----
  // Driven off by fire, a regiment falls back and rallies (battle-cohesion-v1).
  // It then takes up its post again once the guns leave that stretch of wall
  // alone, unless the player had other plans.
  const FELL_BACK = new Set(['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming']);
  const cohesion = reg => root.__BATTLE_COHESION_V1__?.state?.(reg);
  function comeBack(reg) {
    const lost = reg.fortLost, s = cohesion(reg);
    if (reg.destroyed || reg.fortPost || !s) { reg.fortLost = null; return; }
    if (FELL_BACK.has(s.phase)) { if (s.goal) lost.goal = { x: s.goal.x, y: s.goal.y }; return; }
    const goal = reg.path ? reg.finalTarget : { x: reg.targetX, y: reg.targetY }, deck = deckList.find(d => d.id === lost.deck);
    if (!lost.goal || !goal || Math.hypot(goal.x - lost.goal.x, goal.y - lost.goal.y) > 40 || !deck) { reg.fortLost = null; return; }
    if (works().some(s => elapsed - (s.hitAt ?? -99) < 10 && Math.hypot(s.x - deck.x, s.y - deck.y) < 130)) return;
    if (units.some(u => !u.dead && !u.routing && u.side !== reg.side && u.type !== 'worker' && Math.hypot(u.x - deck.x, u.y - deck.y) < 130)) return;
    reg.fortLost = null; if (man(reg, deck, lost.origin.x, lost.origin.y)) stats.returned++;
  }
  function hold(reg) {
    const p = reg.fortPost;
    if (reg.destroyed) { reg.fortPost = null; return; }
    // No player moves this one: arrived, it stays for as long as its spirits hold.
    if (reg.side !== 'france' && !root.__NRTS_HUMAN_BRITAIN__ && !reg.path && !FELL_BACK.has(cohesion(reg)?.phase)) { reg.targetX = p.x; reg.targetY = p.y; reg.formation = 'line'; }
    // It made way for another regiment just as its march ended, and stands a few paces off: this is still its post.
    if (!p.reached && !reg.path && reg.movementPhaseV063 === 'formed' && reg.finalTarget && Math.hypot(reg.finalTarget.x - p.x, reg.finalTarget.y - p.y) < 2) { reg.targetX = p.x; reg.targetY = p.y; }
    // Another order (or halt, or a new formation) has given the regiment a new goal.
    const goal = reg.path ? reg.finalTarget : { x: reg.targetX, y: reg.targetY };
    if (goal && Math.hypot(goal.x - p.x, goal.y - p.y) > 2 || reg.formation !== 'line') { if (reg.path || p.reached) { if (p.kind === 'walk' && FELL_BACK.has(cohesion(reg)?.phase)) { reg.fortLost = { deck: p.deck, origin: p.origin, goal: null }; reg.fortDriven = elapsed; } reg.fortPost = null; return; } }
    const deck = works().find(s => s.id === p.deck); if (!deck || deck.ruin) { reg.fortPost = null; return; }
    if (reg.path) return;
    p.reached = true;
    const members = regimentMembers(reg).filter(alive), set = (u, s) => { if (!u || !s) return; u.targetX = s.x; u.targetY = s.y; if (Math.hypot(u.x - s.x, u.y - s.y) < 4) { u.formationFacing = s.facing; if (!(u.reload > 0) || elapsed - (u.lastShotAt || 0) > 4) u.facing = s.facing; } };
    if (p.kind === 'gun') { reg.targetFacing = p.facing; const gun = gunOf(reg); if (gun) { gun.targetX = p.slots[0].x; gun.targetY = p.slots[0].y; } return; }   // the crew follows its gun
    const men = members.filter(u => u.type === 'infantry');
    // Losses: the second row steps up to the parapet.
    if (!p.map || men.length < p.strength && elapsed - p.at > 3) {
      if (p.map) { const d = deckList.find(q => q.id === p.deck); if (d) p.slots = slotsFor(d, men.length, p.origin, taken(reg)); }
      p.strength = men.length; p.at = elapsed; p.map = match(men, p.slots, p.along);
    }
    for (const u of men) set(u, p.map.get(u.id));
    // Officer and drummer keep behind the walkway.
    const d = deckList.find(q => q.id === p.deck);
    if (d) members.filter(u => u.type !== 'infantry').forEach((u, i) => set(u, { ...at(d, i * 44 - 22, d.inner * (d.depth / 2 + 16)), facing: p.facing }));
  }

  // ---- the towers fire ----
  const levelOf = s => cfg.strength.tower[s.level || 1];
  function towers(dt) {
    for (const s of works()) {
      if (s.type !== 'forttower' || !s.complete || s.ruin || (s.reload = (s.reload ?? 0) - dt) > 0) continue;
      const k = levelOf(s); let enemy = null, bd = k.range;
      for (const u of units) { if (u.dead || u.side === s.side) continue; const d = Math.hypot(u.x - s.x, u.y - s.y); if (d < bd && (s.side !== 'france' || isVisibleToFrance(u))) { bd = d; enemy = u; } }
      if (!enemy) { s.reload = 0.4; continue; }
      const a = Math.atan2(enemy.y - s.y, enemy.x - s.x);
      for (let i = 0; i < k.shots; i++) {
        const b = a + (i - (k.shots - 1) / 2) * 0.5, x = s.x + Math.cos(b) * 30, y = s.y + Math.sin(b) * 30;
        projectiles.push({ x, y, target: enemy, side: s.side, source: combatSourceFor(s), damage: k.damage, speed: 410, artillery: false, dead: false });
        if (typeof spawnSmoke === 'function') spawnSmoke(x, y, 3); stats.shots++;
      }
      s.firedAt = elapsed; s.towerFacing = a; stats.volleys++; s.reload = k.reload * (0.9 + Math.random() * 0.2);
    }
  }
  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithFortPosts(dt) {
    baseBuildings(dt); if (!works().length) return;
    clock += dt; if (clock < 0.2) return;
    const step = clock; clock = 0; refresh(); towers(step);
    for (const reg of regiments) if (reg.fortPost) hold(reg); else if (reg.fortLost) comeBack(reg);
    for (const u of units) if (u.fortFacing) { const s = u.fortFacing; if (u.dead || u.regimentId || Math.hypot(u.targetX - s.x, u.targetY - s.y) > 1) u.fortFacing = null; else if (Math.hypot(u.x - s.x, u.y - s.y) < 4) { u.facing = s.facing; u.fortFacing = null; } }
  };
  if (typeof frenchVisionSources === 'function') {
    const base = frenchVisionSources;
    frenchVisionSources = function frenchVisionWithFortTowers() { const t = works().filter(s => s.type === 'forttower' && s.side === 'france' && s.complete && !s.ruin); return t.length ? [...base(), ...t] : base(); };
  }
  if (typeof visionRadius === 'function') { const base = visionRadius; visionRadius = function visionRadiusWithFortTowers(e) { return e?.type === 'forttower' ? levelOf(e).vision : base(e); }; }

  if (typeof resetGame === 'function') { const base = resetGame; resetGame = function resetGameClearingPosts(...args) { const r = base(...args); refresh(); return r; }; }

  // ---- the buttons ----
  const html = (label, cost, per = '') => `${label}<br><small>${F.costText(cost)}${per}</small>`;
  F.addTool('walk', { action: 'build-fieldwalk', html: html('Weergang', cfg.walk.cost, ' per stuk'), cost: cfg.walk.cost, able: () => walls().length > 0, plan: planWalk, place: (a, b) => { buildWalk(a, b); return false; },
    title: 'Verhoging achter de muur: soldaten schieten er verder en hebben betere dekking.', hint: 'Tik aan de binnenkant van een muur (hele rechte stuk) of sleep erlangs',
    intro: 'Tik aan de binnenkant van een muur, of sleep erlangs. Stuur daarna soldaten naar de weergang.' });
  F.addTool('forttower', { action: 'build-forttower', html: html('Muurtoren', cfg.tower.cost), cost: cfg.tower.cost, able: () => walls().length > 0, plan: planTower, place: (a, b) => !!buildTower(b),
    title: 'Schiettoren in de muur: schutters vuren vanzelf op vijanden in de buurt.', hint: 'Wijs een hoek, einde of naad van een muur aan', intro: 'Wijs een hoek, einde of naad van een muur aan voor de toren.' });
  F.addTool('battery', { action: 'build-fieldbattery', html: html('Kanonplatform', cfg.battery.cost), cost: cfg.battery.cost, able: () => walls().length > 1, plan: planBattery, place: (a, b) => !!buildBattery(b),
    title: 'Schietgat met platform voor één kanon.', hint: 'Wijs de binnenkant van een recht stuk muur aan', intro: 'Wijs de binnenkant van een recht stuk muur aan voor het kanon.' });

  // (That one shoots farther from up there is fort-reach-v1.)
  const api = Object.freeze({ version: '1.0', standing: deckAt, kindOf: kind,
    // For fort-place-v1: how far a point is from a deck, the nearest point on it, and who would stand where.
    away: (d, x, y) => { const q = local(d, x, y); return Math.hypot(Math.max(0, Math.abs(q.u) - d.length / 2), Math.max(0, Math.abs(q.w) - d.depth / 2)); },
    onto: (d, x, y) => { const q = local(d, x, y), a = d.length / 2 - 4, b = d.depth / 2 - 4; return at(d, Math.max(-a, Math.min(a, q.u)), Math.max(-b, Math.min(b, q.w))); },
    preview: (d, n, p) => { const own = new Set(selectedRegiments()), busy = []; for (const r of regiments) if (r.fortPost && !own.has(r) && !r.destroyed) busy.push(...r.fortPost.slots); return slotsFor(d, n, p, busy); }, planWalk, buildWalk, planBattery, buildBattery, planTower, buildTower, orderOnto, post, deckAt: (x, y) => { refresh(); return deckAt(x, y); }, heightAt,
    platforms: () => { refresh(); return platformList; }, decks: () => { refresh(); return deckList; }, outward, stats: () => ({ ...stats, decks: deckList.length, held: regiments.filter(r => r.fortPost && !r.destroyed).length }) });
  root.__FORT_POSTS_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-posts-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'walkways, gun platforms and wall towers of a fort, and the troops posted on them' });
})(window);
