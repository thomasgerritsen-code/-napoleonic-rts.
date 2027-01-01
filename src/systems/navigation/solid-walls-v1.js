'use strict';
// ---------- Solid walls v1 (open map only, NRTS_CONFIG.fieldworks.solid) ----------
// Nobody walks through a standing wall, gun wall, tower or closed gate any more, of either side:
// not peasants, loose soldiers or men in flight either (fieldworks-v1 and fort-storm-v1 held
// regiments of the enemy only, fort-gates-v1 leads regiments through their own gates).
//   - Peasants, loose men and men in flight find their way through a gate of their own, a
//     breach, or round the end, as the regiments do.
//   - At the end of every step whoever came across a wall is set back on the side he came
//     from and slides along it. Over it one goes by a ladder only.
//   - Who has no way out at all is not locked in: after a while he climbs over. A ring that
//     is closed without a gate gets one (fort-ring-v1), so that this is rare.
// Earthworks are heaped up to be climbed: they stay as they were.
(function installSolidWalls(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.solid;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installSolidWalls(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__, G = root.__FORT_GATES_V1__;
  if (!F || !G || root.__SOLID_WALLS_V1__) return;
  const stats = { kept: 0, ways: 0, climbed: 0, gathered: 0 }, CLOSED = new Set(['fieldwall', 'fieldgate', 'fieldbattery', 'forttower']);
  const solid = s => CLOSED.has(s.type) && !s.siege && F.stands(s);
  const other = side => side === 'france' ? 'britain' : 'france';

  // ---- the walls as they stand, in cells of the map; made again when one is built or falls ----
  const CELL = 64; let key = '', cells = new Map(), any = false;
  function renew() {
    let k = ''; for (const s of F.works()) if (solid(s)) k += s.id + ',';
    if (k === key) return; key = k; cells = new Map(); any = k !== '';
    for (const s of F.works()) if (solid(s)) {
      const r = s.length / 2 + 10; for (let y = Math.floor((s.y - r) / CELL); y <= Math.floor((s.y + r) / CELL); y++) for (let x = Math.floor((s.x - r) / CELL); x <= Math.floor((s.x + r) / CELL); x++) { const c = x * 4096 + y; if (!cells.has(c)) cells.set(c, []); cells.get(c).push(s); }
    }
  }
  const at = (x, y) => cells.get(Math.floor(x / CELL) * 4096 + Math.floor(y / CELL));
  const passes = (u, s) => s.type === 'fieldgate' && s.side === u.side || s.side !== u.side && F.ext.ladder(u) > 0;
  function wallAcross(u, a, b) {
    const one = at(a.x, a.y), two = at(b.x, b.y);
    for (const list of one === two ? [one] : [one, two]) if (list) for (const s of list) {
      if (!F.stands(s) || !F.crosses(s, a.x, a.y, b.x, b.y) || passes(u, s)) continue;
      // Whoever stands in the ring of a tower already may walk out of it.
      if (s.type === 'forttower' && Math.hypot(b.x - s.x, b.y - s.y) >= Math.hypot(a.x - s.x, a.y - s.y)) continue;
      return s;
    }
    return null;
  }
  // The first standing wall on the line from a to b; the gates of his own side are open to him.
  function between(a, b, side) {
    if (!any) return null; const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (CELL / 2))); let seen = null;
    for (let i = 0; i <= n; i++) { const list = at(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n); if (!list || list === seen) continue; seen = list; for (const s of list) if (F.stands(s) && F.crosses(s, a.x, a.y, b.x, b.y) && !(s.type === 'fieldgate' && s.side === side)) return s; }
    return null;
  }
  // For whoever sets a man in his place at once (v070): a wall lies between, he came over one just now,
  // or by a fort his place is some paces off or indoors: he goes there on foot.
  const parts = (u, x, y) => any && (Math.max(u.wallOver || -99, u.wallHeld || -99) > elapsed - cfg.over || near(u) && (Math.hypot(x - u.x, y - u.y) > cfg.stride || root.__FORTRESS_V1__?.indoors(x, y) || root.__FORTRESS_V1__?.indoors(u.x, u.y)) || !!between(u, { x, y }, u.side));
  const near = p => inBox(G.net('france'), p, p, 260) || inBox(G.net('britain'), p, p, 260);
  // A line that fights beside a wall with half its places on the far side sent its own men back
  // over the ladders. It closes in instead, all on the side where its middle stands.
  let beat = 0;
  function gather(dt) {
    if (!any || (beat += dt) < .2) return; const step = Math.min(.5, beat) * cfg.shift; beat = 0;
    for (const reg of regiments) {
      const m = reg.marchV063; if (reg.destroyed || !reg.engagementV069 || reg.fortPost || reg.housePost || !Number.isFinite(m?.anchorX)) continue;
      const mid = { x: m.anchorX, y: m.anchorY }; if (!near(mid)) continue;
      if (reg.finalTarget && between(mid, reg.finalTarget, reg.side)) continue;      // still on its way over: that is where it has to be
      let nx = 0, ny = 0;
      for (const u of regimentMembers(reg)) if (!u.dead && !u.routing && Number.isFinite(u.targetX)) {
        const s = between(mid, { x: u.targetX, y: u.targetY }, reg.side); if (!s) continue;
        const px = -Math.sin(s.angle), py = Math.cos(s.angle), way = (mid.x - s.x) * px + (mid.y - s.y) * py < 0 ? -1 : 1; nx += px * way; ny += py * way;
      }
      const d = Math.hypot(nx, ny); if (d < .5) continue; m.anchorX += nx / d * step; m.anchorY += ny / d * step; stats.gathered++;
    }
  }
  // The same way he was going, along the face of the wall.
  function slide(u, from, s) {
    if (s.type === 'forttower') { const a = Math.atan2(from.y - s.y, from.x - s.x), t = Math.sign((u.x - from.x) * -Math.sin(a) + (u.y - from.y) * Math.cos(a)) || 1, step = Math.hypot(u.x - from.x, u.y - from.y); return { x: from.x - Math.sin(a) * t * step, y: from.y + Math.cos(a) * t * step }; }
    const c = Math.cos(s.angle), q = Math.sin(s.angle), along = (u.x - from.x) * c + (u.y - from.y) * q; return { x: from.x + c * along, y: from.y + q * along };
  }
  const free = u => !u.regimentId || u.type === 'worker' || u.routing;
  function hold(u, from, dt) {
    const s = wallAcross(u, from, u); if (!s) return;
    // No way round or through: over it in the end, if with difficulty.
    if (u.wallShut > elapsed - 1) { u.wallTry = (u.wallTry || 0) + dt; if (u.wallTry > cfg.patience) { u.wallTry = 0; stats.climbed++; return; } }
    const p = slide(u, from, s), to = wallAcross(u, from, p) ? from : p; u.x = to.x; u.y = to.y; u.wallHeld = elapsed; stats.kept++;
  }

  // ---- a way for those who walk by themselves ----
  // A man at work on a wall stops beside it: either face will do.
  function facesOf(u, p) {
    const s = F.workAt(p.x, p.y); if (!s || !solid(s)) return [p];
    const w = all.thickness + 5; if (s.type === 'forttower') { const d = Math.hypot(u.x - s.x, u.y - s.y) || 1, k = (s.length / 2 + w) / d; return [{ x: s.x + (u.x - s.x) * k, y: s.y + (u.y - s.y) * k }]; }
    const nx = -Math.sin(s.angle), ny = Math.cos(s.angle), near = (u.x - s.x) * nx + (u.y - s.y) * ny < 0 ? -1 : 1; return [near, -near].map(q => ({ x: p.x + nx * w * q, y: p.y + ny * w * q }));
  }
  const barred = (u, a, b) => { for (const side of ['france', 'britain']) { const n = G.net(side); for (const s of n.walls) if (solid(s) && F.crosses(s, a.x, a.y, b.x, b.y)) return true; if (side !== u.side) for (const s of n.gates) if (F.crosses(s, a.x, a.y, b.x, b.y)) return true; } return false; };
  const inBox = (n, a, b, r = 0) => n.box && Math.max(a.x, b.x) > n.box[0] - r && Math.min(a.x, b.x) < n.box[2] + r && Math.max(a.y, b.y) > n.box[1] - r && Math.min(a.y, b.y) < n.box[3] + r;
  function find(u, goal) {
    let shut = false;
    for (const p of facesOf(u, goal)) {
      if (!barred(u, u, p)) return { via: null, shut: false };
      const own = G.way(u.side, u, p), via = own || G.way(u.side, u, p, true); if (via) { stats.ways++; return { via, shut: false }; } shut = true;
    }
    return { via: null, shut };
  }
  const baseMove = moveToward;
  moveToward = function moveRoundWalls(u, tx, ty, dt, ...rest) {
    if (!any || !free(u) || u.dead) return baseMove(u, tx, ty, dt, ...rest);
    // On its way through a gate already (fort-gates-v1 has set its mark).
    if (u.gateWay?.via?.length && u.type !== 'worker' && !u.routing) return baseMove(u, tx, ty, dt, ...rest);
    const goal = { x: tx, y: ty }; if (!inBox(G.net('france'), u, goal) && !inBox(G.net('britain'), u, goal)) { u.wallWay = null; return baseMove(u, tx, ty, dt, ...rest); }
    let w = u.wallWay; const moved = w && Math.hypot(w.x - tx, w.y - ty) > 14;
    if (!w || moved || elapsed > w.next || elapsed < w.next - 2) w = u.wallWay = { x: tx, y: ty, next: elapsed + cfg.look + (u.id % 7) * .05, ...find(u, goal) };
    if (w.shut) u.wallShut = elapsed;
    if (w.via?.length && Math.hypot(w.via[0].x - u.x, w.via[0].y - u.y) < 11) w.via.shift();
    const to = w.via?.[0]; if (!to) return baseMove(u, tx, ty, dt, ...rest);
    baseMove(u, to.x, to.y, dt, ...rest); return false;
  };

  // ---- after each step ----
  const last = new Map();
  const baseUpdate = update;
  update = function updateWithSolidWalls(dt) {
    const r = baseUpdate(dt); if (!F.works().length) { if (any) { renew(); last.clear(); } return r; }
    renew(); if (!any || last.size > units.length + 200) last.clear(); if (!any) return r; gather(dt);
    for (const u of units) {
      if (u.dead || u.aboard || u.embarked || u.housePost || u.shelteredIn || u.nestUp) { last.delete(u); continue; }
      const near = at(u.x, u.y), p = last.get(u); if (!near && !(p && at(p.x, p.y))) { if (p) last.delete(u); continue; }
      if (!p) { last.set(u, { x: u.x, y: u.y }); continue; }
      const dx = u.x - p.x, dy = u.y - p.y;
      // A leap is no step: out of a house, off a ship, a new battle.
      if ((dx || dy) && Math.abs(dx) + Math.abs(dy) < cfg.leap && !u.gateWay?.climb) hold(u, p, dt);
      else if (dx && u.gateWay?.climb) u.wallTry = 0;
      p.x = u.x; p.y = u.y;
    }
    return r;
  };
  root.NRTS?.events?.on?.('game:reset', () => { last.clear(); key = ''; cells = new Map(); any = false; });

  const api = Object.freeze({ version: '1.0', config: cfg, solid, barred, parts, stats: () => ({ ...stats }) });
  root.__SOLID_WALLS_V1__ = api;
  root.NRTS?.subsystems?.register?.('solid-walls-v1', api, { phase: 'navigation', legacyBridge: false, responsibility: 'standing walls stop everybody; peasants, loose men and men in flight go round or through a gate' });
})(window);
