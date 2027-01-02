'use strict';
// Dry stone walls in the open country of the usual map (NRTS_CONFIG.fieldWalls). They belong to nobody: who lies close
// behind one suffers less from the shot that has to pass it, horses and guns get over slowly and a charge breaks on it.
// A line that a player sends to one draws up behind it. Each wall has its like on the other side of the map, so
// neither army is better off. Nothing stands in the way of building: the piece where a building comes is taken down.
(function installFieldWallsV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldWalls; if (!cfg || root.__BATTLE_MAP__) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFieldWallsV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__; if (root.__FIELD_WALLS_V1__ || !F || typeof orderGroupPathV06 !== 'function') return;
  const CELL = 128, TURN = Math.PI / 8, STEP = cfg.step, walls = [], pieces = [], grid = new Map(), cols = Math.ceil(WORLD.width / CELL) + 1;
  const stats = { covered: 0, climbing: 0, chargesBroken: 0, lined: 0 }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  // ---- where they stand: from x, y one piece after the other, each lying `ways` eighths of a half turn round ----
  for (const line of cfg.lines) for (const over of [false, true]) {
    let { x, y } = line; const own = [], ends = [[x, y]];
    for (const way of line.ways) {
      const a = way * TURN, nx = x + Math.cos(a) * STEP, ny = y + Math.sin(a) * STEP; ends.push([nx, ny]);
      own.push([(x + nx) / 2, (y + ny) / 2, a]); x = nx; y = ny;
    }
    const at = ([px, py]) => over ? [cfg.mirror.x - px, cfg.mirror.y - py] : [px, py], [x0, y0] = at(ends[0]), [x1, y1] = at(ends[ends.length - 1]);
    const wall = { id: walls.length, x: 0, y: 0, angle: Math.atan2(y1 - y0, x1 - x0), length: Math.hypot(x1 - x0, y1 - y0), pieces: [] };
    for (const [px, py, a] of own) { const [qx, qy] = at([px, py]), p = { id: pieces.length, x: qx, y: qy, angle: a, length: STEP, gone: false }; pieces.push(p); wall.pieces.push(p); wall.x += qx / own.length; wall.y += qy / own.length; }
    walls.push(wall);
  }
  // Each piece is known in every cell it can matter in, so a man asks about the few near him only.
  const key = (x, y) => Math.floor(y / CELL) * cols + Math.floor(x / CELL), reach = STEP / 2 + cfg.depth;
  function lay() {
    grid.clear();
    for (const p of pieces) { if (p.gone) continue; const cells = new Set(); for (const dx of [-reach, 0, reach]) for (const dy of [-reach, 0, reach]) cells.add(key(p.x + dx, p.y + dy)); for (const k of cells) { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); } }
  }
  lay();
  const near = (x, y) => grid.get(key(x, y));

  // ---- taken down for a building or a fort part ----
  let known = '';
  function clearGround() {
    const now = buildings.length + ':' + (buildings[buildings.length - 1]?.id ?? '') + ':' + F.works().length; if (now === known) return; known = now; let fell = false;
    for (const p of pieces) if (!p.gone && (buildings.some(b => !b.dead && Math.abs(b.x - p.x) < b.w / 2 + STEP / 2 && Math.abs(b.y - p.y) < b.h / 2 + STEP / 2) || F.works().some(w => Math.hypot(w.x - p.x, w.y - p.y) < STEP / 2 + 10))) fell = p.gone = true;
    if (fell) lay();
  }

  // ---- getting over ----
  function on(x, y) {
    const list = near(x, y); if (!list) return null;
    for (const p of list) { const c = Math.cos(p.angle), s = Math.sin(p.angle), dx = x - p.x, dy = y - p.y; if (Math.abs(dy * c - dx * s) < cfg.thick && Math.abs(dx * c + dy * s) < p.length / 2) return p; }
    return null;
  }
  const baseUnit = updateUnit;
  updateUnit = function updateUnitAtFieldWall(u, dt) {
    if (u.dead || u.type === 'worker' || !near(u.x, u.y)) return baseUnit(u, dt);
    const px = u.x, py = u.y, r = baseUnit(u, dt); if (u.dead || u.x === px && u.y === py || !on(u.x, u.y)) return r;
    const heavy = u.type === 'cavalry' || u.type === 'artillery' || u.troop === 'mounted', pace = heavy ? cfg.pace.heavy : cfg.pace.foot;
    u.x = px + (u.x - px) * pace; u.y = py + (u.y - py) * pace; stats.climbing++;
    if (heavy && (u.chargeTimer > 0 || u.chargeMomentumV1)) { stats.chargesBroken++; u.chargeTimer = 0; u.chargeMomentumV1 = 0; }
    return r;
  };

  // ---- cover ----
  function coverFor(victim) {
    if (root.__GRENADE_BLAST__) return null;
    const list = near(victim.x, victim.y), src = list && F.hitFrom(victim); if (!src || root.NRTS_CONFIG.troops?.kinds?.[src.troop]?.lobbed) return null;
    const dx = src.x - victim.x, dy = src.y - victim.y, d = Math.hypot(dx, dy) || 1, x = victim.x + dx / d * cfg.depth, y = victim.y + dy / d * cfg.depth;
    return list.find(p => F.crosses(p, victim.x, victim.y, x, y)) || null;
  }
  const baseDamage = applyDamage;
  applyDamage = function applyDamageAtFieldWall(victim, damage, shock = 8) {
    // Behind a work of its own it has better cover already.
    if (victim && victim.kind === 'unit' && !victim.dead && near(victim.x, victim.y) && coverFor(victim) && !F.coverFor(victim)) { stats.covered++; damage *= cfg.cover.damage; shock *= cfg.cover.shock; }
    return baseDamage(victim, damage, shock);
  };

  // ---- a regiment in line sent to a wall draws up behind it ----
  // Behind is the side it was sent to, or the side that looks the way it was told to face.
  function post(x, y, face, reg) {
    let best = null, bd = cfg.snap;
    for (const w of walls) {
      if (Math.abs(x - w.x) > w.length || Math.abs(y - w.y) > w.length) continue;
      for (const p of w.pieces) { if (p.gone) continue; const c = Math.cos(p.angle), s = Math.sin(p.angle), along = Math.max(-STEP / 2, Math.min(STEP / 2, (x - p.x) * c + (y - p.y) * s)), d = Math.hypot(x - p.x - c * along, y - p.y - s * along); if (d < bd) { bd = d; best = w; } }
    }
    if (!best || best.pieces.some(p => p.gone)) return null;
    const c = Math.cos(best.angle), s = Math.sin(best.angle), told = Number.isFinite(face);
    const side = told ? (Math.sin(face) * c - Math.cos(face) * s > 0 ? -1 : 1) : (y - best.y) * c - (x - best.x) * s < 0 ? -1 : 1, to = { x: best.x - s * side * cfg.stand, y: best.y + c * side * cfg.stand, facing: Math.atan2(-c * side, s * side), wall: best };
    if (told && Math.abs(wrap(face - to.facing)) > cfg.askew) return null;
    for (const o of regiments) { if (o === reg || o.destroyed || o.side !== reg.side) continue; const g = o.finalTarget || { x: o.targetX, y: o.targetY }; if (Math.hypot(g.x - to.x, g.y - to.y) < 90) return null; }   // somebody is there
    return to;
  }
  // Only on the word of a player: the computer, a siege or a neighbour in need counts on the place it named itself.
  let hand = 0;
  const byHand = base => Object.assign(function issueByHand(...args) { hand++; try { return base.apply(this, args); } finally { hand--; } }, base);
  issueMove = byHand(issueMove); issueMoveWithFacingV06 = byHand(issueMoveWithFacingV06);
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = Object.assign(function orderBehindFieldWall(reg, x, y, formation = reg?.formation, facing = null, ...rest) {
    if (hand && reg && !reg.destroyed && !reg.skirmish && formation === 'line' && Number.isFinite(x) && Number.isFinite(y) && groupKindV06(reg) === 'infantry') {
      const to = post(x, y, facing, reg); if (to) { stats.lined++; return baseOrder(reg, to.x, to.y, formation, to.facing, ...rest); }
    }
    return baseOrder(reg, x, y, formation, facing, ...rest);
  }, baseOrder);

  root.NRTS.events.on('game:reset', () => { for (const p of pieces) p.gone = false; for (const k in stats) stats[k] = 0; known = ''; lay(); });
  const baseBuildings = updateBuildings; let clock = 0;
  updateBuildings = function updateBuildingsAndWalls(dt) { const r = baseBuildings(dt); if ((clock += dt) >= 1) { clock = 0; clearGround(); } return r; };
  (root.__SAVED_PARTS__ ||= []).push(['field-walls', () => pieces.filter(p => p.gone).map(p => p.id), ids => { for (const p of pieces) p.gone = ids.includes(p.id); known = ''; lay(); }]);

  // ---- the picture ----
  let art = null, asked = false;
  function load(dir, image) {
    asked = true; Promise.all([fetch(dir + 'drystone.json').then(r => r.json()), image(dir + 'drystone.webp')]).then(([m, i]) => { art = { ...m, image: i }; root.__SNOW_COVER_V1__?.register(i, 'drystone'); }).catch(e => console.warn('iso: veldmuren', e));
  }
  function parts(view, dir, image, draw, W, H) {
    if (root.__ONLINE_MATCH_V1__?.active) clearGround();   // the host plays the match: here only the picture is ours
    const out = [], k = view.scale(1) / (art ? art.pxPerM : 1) * cfg.step / cfg.ppm / (art ? art.lengthM : 1) * 1.03;
    for (const p of pieces) {
      if (p.gone) continue; const [X, Y] = view.at(p.x, p.y, 0); if (X < -140 || X > W + 140 || Y < -60 || Y > H + 90) continue;
      if (!art) { if (!asked) load(dir, image); return out; }
      const n = art.frames.length, f = art.frames[((Math.round(-p.angle / TURN) % n) + n) % n], c = Math.cos(p.angle) * p.length / 2, q = Math.sin(p.angle) * p.length / 2;
      // On a slope the wall follows the ground: lying across the picture in strips, each on its own height; lying up the picture longer or shorter.
      const A = view.at(p.x - c, p.y - q, 0), B = view.at(p.x + c, p.y + q, 0), flat = q * view.zoom * view.squash, tilt = (B[1] - A[1]) / 2 - flat, across = Math.abs(c) > STEP * .2, N = across && Math.abs(tilt) > 1.5 ? Math.min(14, Math.ceil(Math.abs(tilt) * 1.2)) : 1, tall = across || Math.abs(flat) < 1 ? 1 : Math.max(.6, Math.min(1.5, 1 + tilt / flat));
      out.push({ gpu: true, y: p.y, draw: () => {
        for (let i = 0; i < N; i++) { const w = f.w / N, left = w * i, off = N > 1 ? Math.max(-1, Math.min(1, ((left + w / 2 - f.px) * k) / (c * view.zoom))) * tilt : 0; draw(art.image, f.x + left, f.y, w, f.h, X + (left - f.px) * k, Y + off - f.py * k * tall, w * k, f.h * k * tall); }
      } });
    }
    return out;
  }
  const api = Object.freeze({ version: '1.0', walls, pieces, on, coverFor, post, parts, clearGround, stats: () => ({ ...stats, standing: pieces.filter(p => !p.gone).length }) });
  root.__FIELD_WALLS_V1__ = api;
  root.NRTS.subsystems?.register?.('field-walls-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'dry stone walls in the open country: cover, getting over, drawing up behind' });
})(window);
