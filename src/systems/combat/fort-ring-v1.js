'use strict';
// ---------- Fort ring v1 (open map only, NRTS_CONFIG.fieldworks.ring) ----------
// Walls that the player lays one by one belong together: this module strings
// them into lines and sees when a line closes. A closed ring of walls is one
// fort: earth is heaped up behind every stone wall in it, so that men can stand
// along the whole of it, and it has a yard. A breach takes its stretch of the
// rampart along; mending the wall brings it back.
// The lines are also what the walls are drawn by (rendering/fort-ring-art-v1.js).
(function installFortRingV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.ring;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortRingV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || !root.__FORT_POSTS_V1__ || root.__FORT_RING_V1__) return;
  const TYPES = new Set(['fieldwall', 'fieldgate', 'fieldbattery']), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const part = s => TYPES.has(s.type) && !s.fortress, stats = { closed: 0, decks: 0 };

  // ---- the lines: { points, pieces, closed, side, area, box }, the outside at (dy, -dx) of the way they run ----
  let key = '', lines = [], where = new Map();
  function refresh() {
    let k = ''; for (const s of F.works()) if (part(s) || s.type === 'fieldditch' && !s.fortress) k += s.id + s.side[0] + (s.ruin ? 'r' : s.complete ? 'c' : 'b') + (s.palisade ? 'p' : s.level || '');
    if (k === key) return lines;
    key = k; lines = trace(); where = new Map(); stats.closed = 0;
    for (const line of lines) { if (line.closed) stats.closed++; line.pieces.forEach((s, i) => where.set(s.id, { line, i })); }
    return lines;
  }
  function trace() {
    const left = new Set(F.works().filter(part)), out = [];
    for (const first of left) {
      left.delete(first);
      const e = F.ends(first), pieces = [first], points = [e[0], e[1]];
      for (const forward of [true, false]) for (;;) {
        const tip = forward ? points.at(-1) : points[0]; let next = null, bd = cfg.join, far = null;
        for (const s of left) { if (s.side !== first.side || Math.abs(s.x - tip.x) > 60 || Math.abs(s.y - tip.y) > 60) continue; const q = F.ends(s); for (const i of [0, 1]) { const d = dist(q[i], tip); if (d < bd) { bd = d; next = s; far = q[1 - i]; tip.near = q[i]; } } }
        if (!next) break;
        left.delete(next); const joint = { x: (tip.x + tip.near.x) / 2, y: (tip.y + tip.near.y) / 2 };
        if (forward) { points[points.length - 1] = joint; points.push(far); pieces.push(next); } else { points[0] = joint; points.unshift(far); pieces.unshift(next); }
      }
      out.push(finish(pieces, points, first.side));
    }
    return out;
  }
  function finish(pieces, points, side) {
    const closed = pieces.length > 3 && dist(points[0], points.at(-1)) < cfg.join; let turn = 0;
    if (closed) { const a = points[0], b = points.at(-1); points[0] = points[points.length - 1] = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
    for (let i = 0; i < points.length; i++) { const p = points[i], q = points[(i + 1) % points.length]; turn += p.x * q.y - q.x * p.y; }
    if (!closed) {
      // An open line: the inside is where its guns stand or its walkway lies, and away from its ditch; else the hollow side of it.
      const beside = new Map(); for (const s of F.works()) if (s.type === 'fieldwalk') beside.set(s.wall, [s, 1]); else if (s.type === 'fieldditch' && !beside.has(s.front)) beside.set(s.front, [s, -1]);
      let votes = 0;
      pieces.forEach((s, i) => {
        const p = points[i], q = points[i + 1], dx = q.x - p.x, dy = q.y - p.y, [d, way] = beside.get(s.id) || [];
        if (s.inner) votes += s.inner * Math.sign(Math.cos(s.angle) * dx + Math.sin(s.angle) * dy);
        else if (d) votes += way * Math.sign((d.y - s.y) * dx - (d.x - s.x) * dy);
      });
      if (votes) turn = votes;
    }
    if (turn < 0) { pieces.reverse(); points.reverse(); }
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    return { pieces, points: points.map(p => ({ x: p.x, y: p.y })), closed, side, area: closed ? Math.abs(turn) / 2 : 0, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  }
  // +1 when the inside of the ring lies at w > 0 of this piece's own angle.
  const innerOf = (line, i) => { const s = line.pieces[i], p = line.points[i], q = line.points[i + 1]; return Math.cos(s.angle) * (q.x - p.x) + Math.sin(s.angle) * (q.y - p.y) >= 0 ? 1 : -1; };
  const yard = line => line.closed && line.area > cfg.least && line.area < cfg.most;
  function inside(line, x, y) {
    const [x0, y0, x1, y1] = line.box, p = line.points; if (x < x0 || y < y0 || x > x1 || y > y1) return false;
    let hit = false;
    for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; if (a.y > y !== b.y > y && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) hit = !hit; }
    return hit;
  }
  // Bushes and trees that only dress the land make room for a fort.
  const covers = (x, y) => { for (const line of refresh()) if (yard(line) && inside(line, x, y)) return true; return false; };

  // A ring without a way in would shut everybody in or out: the last piece laid becomes a gate, there where the headquarters lies.
  function openUp() {
    let made = 0;
    for (const line of refresh()) {
      if (!line.closed || line.area < cfg.least || line.pieces.some(s => s.type === 'fieldgate' || s.type === 'fieldbattery' && s.ruin || !s.complete || s.ruin || s.gateless)) continue;
      const hall = buildings.find(b => b.type === 'towncenter' && b.side === line.side && !b.dead), turn = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); }; let best = null, bd = Infinity;
      line.pieces.forEach((s, i) => {
        const t = line.pieces[(i + 1) % line.pieces.length]; if (s.type !== 'fieldwall' || t.type !== 'fieldwall' || turn(s.angle, t.angle) > .12) return;
        // Not in a corner: the pieces beside it run on in the same line where there are any.
        const n = line.pieces.length, p = line.pieces[(i - 1 + n) % n], q = line.pieces[(i + 2) % n], d = (hall ? dist(hall, s) : i) + (turn(p.angle, s.angle) > .12 ? 200 : 0) + (turn(q.angle, t.angle) > .12 ? 200 : 0); if (d < bd) { bd = d; best = [s, t]; }
      });
      if (!best) { for (const s of line.pieces) s.gateless = 1; continue; }
      const [s, t] = best, g = { x: (s.x + t.x) / 2, y: (s.y + t.y) / 2, angle: s.angle, length: s.length + t.length - 2 }; F.takeOut(best); F.make(line.side, 'fieldgate', g.x, g.y, g.angle, g.length, true); made++;
      if (line.side === 'france') statusEl.textContent = 'De ring is dicht: je mannen hebben er een poort in gemaakt, anders kan niemand erin of eruit.';
    }
    return made;
  }
  // ---- earth behind the walls of a closed ring ----
  function heap() {
    const works = F.works(), had = new Map(); let gone = null;
    for (const s of works) if (s.type === 'fieldwalk' && !s.fortress) had.set(s.wall, s);
    for (const line of refresh()) line.pieces.forEach((s, i) => {
      if (s.type !== 'fieldwall') return;
      const deck = had.get(s.id), sound = yard(line) && s.complete && !s.ruin && !s.palisade;
      if (deck?.ring && !sound) (gone ||= new Set()).add(deck);
      if (deck || !sound) return;
      const w = all.walk, inner = innerOf(line, i);
      F.make(s.side, 'fieldwalk', s.x - Math.sin(s.angle) * inner * w.offset, s.y + Math.cos(s.angle) * inner * w.offset, s.angle, s.length, true, { depth: w.depth, inner, wall: s.id, ring: 1 }); stats.decks++;
    });
    if (gone) for (let i = works.length - 1; i >= 0; i--) if (gone.has(works[i])) works.splice(i, 1);
    for (const line of lines) if (yard(line) && line.side === 'france' && line.pieces.every(s => s.complete && !s.ruin) && !line.pieces.some(s => s.ringed)) {
      for (const s of line.pieces) s.ringed = 1;
      statusEl.textContent = line.pieces.some(s => !s.palisade && s.type === 'fieldwall') ? 'De ring is gesloten: uw muren zijn nu één fort, met een aarden wal rondom waar soldaten op kunnen staan.' : 'De ring is gesloten. Versterk de palen tot steen, dan komt er een aarden wal achter.';
    }
  }
  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithRings(dt) {
    baseBuildings(dt);
    if (!F.works().length || F.online() || (clock += dt) < 0.5) return;
    clock = 0; openUp(); heap();
  };

  const api = Object.freeze({ version: '1.0', config: cfg, lines: refresh, place: id => { refresh(); return where.get(id) || null; }, yard, inside, covers, stats: () => { refresh(); return { ...stats }; } });
  root.__FORT_RING_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-ring-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'walls strung into lines; a closed ring is one fort with a rampart and a yard' });
})(window);
