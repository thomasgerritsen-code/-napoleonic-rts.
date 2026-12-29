'use strict';
// ---------- Fort ditch v1 (open map only, NRTS_CONFIG.fieldworks.ditch) ----------
// A dry ditch before the walls of fieldworks-v1. The works of the time owed
// their strength to it: whoever storms stands in it under the muskets on the
// parapet. (docs/fort-napoleon-updateprompt.md)
//   - Foot soldiers get through slowly, horses and guns hardly, and a charge
//     ends in it. By itself it hurts nobody.
//   - Before a gate a timber bridge is laid by itself.
//   - Where the wall is battered down the rubble fills it: a breach is a way in.
//   - Digging takes little wood but long.
// A piece of ditch belongs to the piece of wall behind it and keeps the line of
// that wall, so the ditch turns the corners with it.
(function installFortDitchV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks?.ditch;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortDitchV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__FORT_DITCH_V1__) return;
  const PPM = 22.5, MID = (cfg.from + cfg.to) / 2, stats = { dug: 0, crossing: 0, chargesBroken: 0 };
  const say = text => { statusEl.textContent = text; }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const at = (s, u, w) => ({ x: s.x + Math.cos(s.angle) * u - Math.sin(s.angle) * w, y: s.y + Math.sin(s.angle) * u + Math.cos(s.angle) * w });
  const across = (s, p) => (p.y - s.y) * Math.cos(s.angle) - (p.x - s.x) * Math.sin(s.angle);
  const along = (s, p) => (p.x - s.x) * Math.cos(s.angle) + (p.y - s.y) * Math.sin(s.angle);
  const ditches = () => F.works().filter(s => s.type === 'fieldditch');
  const lined = s => F.barrier(s) && s.type !== 'forttower' && s.type !== 'fieldearth';

  // ---- where it is to be dug ----
  // The walls joined to `first`, each with the side its ditch lies on.
  function line(first, side) {
    const all = F.works().filter(s => s.side === first.side && lined(s)), outer = new Map([[first, side]]), run = [first];
    for (const s of run) for (const q of all) if (!outer.has(q)) F.ends(s).forEach((e, i) => F.ends(q).forEach((f, j) => {
      if (!outer.has(q) && dist(e, f) < 12) { outer.set(q, outer.get(s) * (i !== j ? 1 : -1)); run.push(q); }
    }));
    return outer;
  }
  // A walkway or platform tells the inside; so does a wall that closes on itself.
  function outerSide(first, p) {
    const known = line(first, 1);
    for (const [s, k] of known) { const inner = s.inner || F.works().find(q => q.type === 'fieldwalk' && q.wall === s.id)?.inner; if (inner) return -inner * k; }
    const all = [...known.keys()], closed = all.every(s => F.ends(s).every(e => all.some(q => q !== s && F.ends(q).some(f => dist(e, f) < 12)))), w = across(first, p);
    if (!closed && Math.abs(w) > 9) return Math.sign(w);
    return -Math.sign(across(first, centroid(all))) || 1;
  }
  function plan(a, b) {
    const walls = F.works().filter(s => s.side === 'france' && lined(s)), cost0 = cfg.cost, name = 'Droge gracht';
    const near = (x, y) => { let s = null, bd = 60; for (const q of walls) { const d = F.distanceTo(q, x, y); if (d < bd) { bd = d; s = q; } } return s; };
    const first = near(b.x, b.y) || near(a.x, a.y); if (!first) return { pieces: [], cost: cost0, name, problem: 'wijs een muur aan' };
    const outer = line(first, outerSide(first, b)); let run = [...outer.keys()];
    if (dist(a, b) > 14) {      // dragged along: that part only
      const part = new Set(), n = Math.ceil(dist(a, b) / 12);
      for (let i = 0; i <= n; i++) part.add(near(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n));
      run = run.filter(s => part.has(s));
    }
    const had = ditches(), pieces = [];
    for (const s of run) {
      const out = outer.get(s), p = at(s, 0, out * MID);
      if (had.some(d => dist(d, p) < 20 || d.front === s.id) || F.blocked(p.x, p.y) || F.workAt(p.x, p.y)) continue;
      pieces.push({ ...p, angle: s.angle, length: s.length, depth: cfg.to - cfg.from, outer: out, front: s.id });
    }
    const cost = F.times(cost0, Math.max(1, pieces.length));
    return { pieces, cost, name: `Droge gracht ${pieces.length} ×`, problem: !pieces.length ? 'hier is geen plaats, of er ligt al een gracht' : canAfford('france', cost) ? null : `niet genoeg grondstoffen, ${F.costText(cost)} nodig` };
  }
  function build(a, b, workers = F.chosenWorkers()) {
    if (!workers.length || F.online() || gameOver) return 0;
    const p = plan(a, b); if (p.problem) { say(`Gracht kan niet: ${p.problem}.`); return 0; }
    pay('france', p.cost);
    for (const q of p.pieces) F.make('france', 'fieldditch', q.x, q.y, q.angle, q.length, false, { outer: q.outer, front: q.front });
    F.assign(workers); updateHud(true); say(`Gracht van ${p.pieces.length} ${p.pieces.length === 1 ? 'stuk' : 'stukken'} wordt gegraven (${F.costText(p.cost)}).`);
    return p.pieces.length;
  }

  // ---- the state of it, looked at a few times a second ----
  const cells = new Map(), CELL = 64, NONE = [];
  let list = [], bridgeList = [], runs = [], key = '', clock = 0;
  const axis = d => at(d, 0, -d.outer * MID);      // the middle of the wall it was dug before
  function refresh() {
    const works = F.works(); let k = '';
    for (const s of works) if (s.type === 'fieldditch' || lined(s)) k += s.id + s.side[0] + (s.ruin ? 'r' : s.complete ? 'c' : 'b') + (s.fascines ? 'f' : '');
    if (k === key) return; key = k; bends.clear();
    list = ditches(); cells.clear(); bridgeList = [];
    const byId = new Map(works.map(s => [s.id, s]));
    for (const d of list) {
      // A gate or embrasure took the place of the wall it was dug before.
      if (!byId.has(d.front)) { const m = axis(d), s = works.find(q => lined(q) && F.distanceTo(q, m.x, m.y) < 12); if (s) d.front = s.id; }
      const wall = byId.get(d.front); d.filled = !!wall?.ruin || !!d.fascines;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = Math.floor(d.x / CELL + i) * 4096 + Math.floor(d.y / CELL + j); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(d); }
    }
    for (const g of works) if (g.type === 'fieldgate') {
      const d = list.find(q => q.front === g.id); if (!d) continue;
      const out = d.outer * (Math.cos(d.angle - g.angle) < 0 ? -1 : 1);
      bridgeList.push({ id: g.id + 0.25, type: 'ditchbridge', fortress: g.fortress, side: g.side, ...at(g, 0, out * MID), angle: g.angle, length: cfg.bridge, depth: cfg.to - cfg.from + 10, complete: d.complete, ruin: false, construction: 1, hp: 1, maxHp: 1 });
    }
    runs = trace();
  }
  // The pieces strung together into lines of points on the wall, for drawing
  // and for the corners: { points, closed, pieces, side } with the ditch at side > 0.
  function trace() {
    const left = new Set(list), out = [];
    const ends = d => { const m = { ...axis(d), angle: d.angle, length: d.length - 2 }, e = F.ends(m); return d.outer > 0 ? e : [e[1], e[0]]; };
    for (const first of list) if (left.delete(first)) {
      const pieces = [first];
      for (const way of [1, 0]) for (;;) {
        const tip = ends(way ? pieces.at(-1) : pieces[0])[way]; let next = null;
        for (const d of left) if (dist(ends(d)[1 - way], tip) < 14) { next = d; break; }
        if (!next) break;
        left.delete(next); if (way) pieces.push(next); else pieces.unshift(next);
      }
      const closed = pieces.length > 2 && dist(ends(pieces.at(-1))[1], ends(pieces[0])[0]) < 14, points = [ends(pieces[0])[0]];
      pieces.forEach((d, i) => { const e = ends(d)[1], n = pieces[i + 1] && ends(pieces[i + 1])[0]; points.push(n ? { x: (e.x + n.x) / 2, y: (e.y + n.y) / 2 } : e); });
      if (closed) points[0] = points[points.length - 1];
      out.push({ points, closed, pieces });
    }
    return out;
  }
  // The ditch a man stands in; at an outer corner it runs on round it.
  function ditchAt(x, y) {
    if (!list.length) return null;
    for (const d of cells.get(Math.floor(x / CELL) * 4096 + Math.floor(y / CELL)) || NONE) {
      if (d.filled || d.construction < 0.5) continue;
      const p = { x, y }, w = Math.abs(across(d, p)), u = Math.abs(along(d, p)) - d.length / 2;
      if (w > (cfg.to - cfg.from) / 2 || u > cfg.to) continue;
      if (u > 0) { const wall = axis(d), o = across({ ...wall, angle: d.angle }, p) * d.outer; if (u > o || !turnsAway(d, along(d, p) > 0)) continue; }
      if (bridgeList.some(b => b.complete && Math.abs(along(b, p)) < b.length / 2 + 4 && Math.abs(across(b, p)) < b.depth / 2)) return null;
      return d;
    }
    return null;
  }
  // Does the line bend back behind this end (an outer corner)? Looked up once per change.
  const bends = new Map();
  function turnsAway(d, far) {
    let known = bends.get(d); if (!known) bends.set(d, known = []);
    return known[far ? 1 : 0] ??= bendsBack(d, far);
  }
  function bendsBack(d, far) {
    const m = { ...axis(d), angle: d.angle, length: d.length }, e = F.ends(m)[far ? 1 : 0];
    const next = list.find(q => q !== d && F.ends({ ...axis(q), angle: q.angle, length: q.length }).some(f => dist(f, e) < 14));
    return !!next && across(m, axis(next)) * d.outer < -4;
  }
  // For the routes of the side it belongs to (fort-gates-v1): the middle of the
  // ditch as lines not to cross, but for the bridges and where it is filled,
  // and a place in it moved to the edge on the side one comes from.
  // Every question about a way asks for them, so they are kept until a piece is dug, filled or gets its gate.
  const known = {};
  function cuts(side) {
    refresh(); let now = key + '|'; const gates = new Set();
    for (const s of F.works()) if (s.type === 'fieldgate') { gates.add(s.id); now += s.id + ','; }
    for (const d of list) now += d.filled ? 'f' : d.construction >= 0.5 ? 'd' : '-';
    if (known[side]?.now === now) return known[side].cuts;
    known[side] = { now, cuts: lines(side, gates) }; return known[side].cuts;
  }
  function lines(side, gates) {
    return list.filter(d => d.side === side && !d.filled && d.construction >= 0.5 && !gates.has(d.front)).map(d => {
      const a = turnsAway(d, false) ? MID : 0, b = turnsAway(d, true) ? MID : 0;
      return { type: 'cut', cos: Math.cos(d.angle), sin: Math.sin(d.angle), outer: d.outer, turns: [a, b].flatMap((k, i) => { const u = (i ? 1 : -1) * (d.length / 2 + k), w = (cfg.to - cfg.from) / 2; return k ? [{ ...at(d, u, 0), r: 25 }] : [{ ...at(d, u, w), r: 7 }, { ...at(d, u, -w), r: 7 }]; }), ...at(d, (b - a) / 2, 0), angle: d.angle, length: d.length + a + b };
    });
  }
  function aside(p, from) {
    const d = ditchAt(p.x, p.y); if (!d) return p;
    const w = Math.sign(across(d, from)) || d.outer, far = w === d.outer;
    if (!far && Math.abs(across(d, from)) > cfg.to * 3) return p;
    return at(d, along(d, p), w * ((cfg.to - cfg.from) / 2 + 7));
  }
  const depthAt = (x, y) => { const d = ditchAt(x, y); return d ? cfg.depth * PPM * Math.min(1, d.construction) : 0; };

  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithDitch(dt) {
    baseBuildings(dt);
    if (!F.works().length && !list.length) return;
    // The spade is slower than the trowel.
    for (const d of list) if (!d.complete || d.dug !== undefined) {
      const was = d.dug ?? 0.05, now = d.construction;
      if (now > was) { d.construction = was + (now - was) * cfg.pace; d.complete = d.construction > 0.995; if (d.complete) { d.construction = 1; stats.dug++; } d.hp = d.maxHp * d.construction; }
      d.dug = d.complete ? undefined : d.construction;
    }
    if ((clock += dt) >= 0.2) { clock = 0; refresh(); }
  };

  // ---- getting through ----
  const baseUnit = updateUnit;
  updateUnit = function updateUnitInDitch(u, dt) {
    if (!list.length || u.dead || u.type === 'worker') return baseUnit(u, dt);
    const px = u.x, py = u.y, r = baseUnit(u, dt);
    if (u.dead || (u.x === px && u.y === py) || !ditchAt(u.x, u.y)) return r;
    const pace = u.type === 'cavalry' || u.type === 'artillery' || u.troop === 'mounted' ? cfg.heavy : cfg.foot;
    u.x = px + (u.x - px) * pace; u.y = py + (u.y - py) * pace; stats.crossing++;
    if (u.chargeTimer > 0 || u.chargeMomentumV1) { stats.chargesBroken++; u.chargeTimer = 0; u.chargeMomentumV1 = 0; }
    return r;
  };
  root.NRTS?.events?.on?.('game:reset', () => { key = ''; known.france = known.britain = null; list = []; bridgeList = []; runs = []; cells.clear(); });

  F.addTool('ditch', { action: 'build-fieldditch', html: `Gracht<br><small>${F.costText(cfg.cost)} per stuk</small>`, cost: cfg.cost, able: () => F.works().some(s => s.side === 'france' && s.type === 'fieldwall' && !s.ruin),
    plan, place: (a, b) => { build(a, b); return false; }, title: 'Droge gracht voor de muur: vijanden komen er langzaam doorheen, ruiters bijna niet. Bij een poort komt vanzelf een brug.',
    hint: 'Tik op een muur (alles wat eraan vastzit) of sleep langs een deel', intro: 'Tik op een muur voor een gracht eromheen, of sleep langs een deel. Graven duurt lang.' });

  const api = Object.freeze({ version: '1.0', config: cfg, plan, build, ditchAt, depthAt, cuts, aside, runs: () => { refresh(); return runs; }, bridges: () => { refresh(); return bridgeList; }, stats: () => ({ ...stats, pieces: list.length }) });
  root.__FORT_DITCH_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-ditch-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'dry ditch before the walls of a fort, with bridges at the gates' });
})(window);
