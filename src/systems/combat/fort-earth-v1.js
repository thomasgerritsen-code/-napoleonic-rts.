'use strict';
// ---------- Fort earth v1 (open map only, NRTS_CONFIG.fieldworks.earth) ----------
// Field fortification: a breastwork of earth and gabions with a step to fire
// from. Dug in a fraction of the time and wood of a wall, and it swallows round
// shot; but whoever reaches it is soon over it. As a line, or laid out in one go:
//   redoubt  a square with its way in at the back, holds out on every side;
//   fleche   an arrowhead, open behind: quickly made, helpless from the rear.
// Its pieces are works of the type `fieldearth` (fieldworks-v1 has building,
// cover, crossing, damage and repair), with `outer` the side of the slope.
(function installFortEarthV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.earth;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortEarthV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__FORT_EARTH_V1__) return;
  const say = text => { statusEl.textContent = text; }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), stats = { placed: 0, dug: 0 };
  const NAME = { earthwork: 'Aarden wal', redoubt: 'Redoute', fleche: 'Flèche' };

  // ---- laying it out ----
  // Pieces from p to q, the slope away from `inside`.
  function lay(out, p, q, inside) {
    const d = dist(p, q), n = Math.max(1, Math.round(d / all.pieceLength)), angle = Math.atan2(q.y - p.y, q.x - p.x);
    const outer = (inside.y - p.y) * Math.cos(angle) - (inside.x - p.x) * Math.sin(angle) > 0 ? -1 : 1;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, angle, length: d / n + 2, outer }); }
  }
  // The way it faces: along the drag, or for a tap away from the peasants.
  function facing(a, b, workers) {
    if (dist(a, b) > 24) return Math.atan2(b.y - a.y, b.x - a.x);
    const c = workers.length ? centroid(workers) : { x: b.x, y: b.y + 1 }; return Math.round(Math.atan2(b.y - c.y, b.x - c.x) / (Math.PI / 4)) * (Math.PI / 4);
  }
  function plan(kind, a, b, workers = F.chosenWorkers(), size = cfg.redoubt) {
    const pieces = []; let problem = null;
    if (kind === 'earthwork') {
      const line = F.planLine(a, b, cfg), from = workers.length ? centroid(workers) : { x: a.x, y: a.y + 1 };
      if (line.pieces.length) lay(pieces, line.a, line.b, from); problem = line.problem;
    } else {
      const turn = facing(a, b, workers), c = Math.cos(turn), s = Math.sin(turn), at = (u, w) => ({ x: a.x + c * u - s * w, y: a.y + s * u + c * w });
      if (kind === 'redoubt') {
        const h = size / 2, e = cfg.entry / 2, m = at(0, 0), ring = [at(-h, e), at(-h, h), at(h, h), at(h, -h), at(-h, -h), at(-h, -e)];
        for (let i = 0; i < 5; i++) lay(pieces, ring[i], ring[i + 1], m);
      } else {
        const x = Math.cos(cfg.angle / 2) * cfg.face, w = Math.sin(cfg.angle / 2) * cfg.face, tip = at(x / 2, 0), m = at(-x / 2, 0);
        lay(pieces, at(-x / 2, w), tip, m); lay(pieces, tip, at(-x / 2, -w), m);
      }
      const mine = F.works().filter(s => s.side === 'france' && F.barrier(s));
      if (mine.length + pieces.length > all.maxPieces) problem = `hoogstens ${all.maxPieces} stukken muur`;
      for (const p of pieces) problem = problem || (mine.some(s => F.distanceTo(s, p.x, p.y) < 14) ? 'hier staat al een muur' : F.blocked(p.x, p.y));
    }
    const cost = F.times(cfg.cost, Math.max(1, pieces.length));
    if (!problem && !canAfford('france', cost)) problem = `niet genoeg grondstoffen, ${F.costText(cost)} nodig`;
    return { pieces, cost, name: kind === 'earthwork' ? `${NAME[kind]} ${pieces.length} ×` : NAME[kind], problem };
  }
  function build(kind, a, b = a, workers = F.chosenWorkers(), size = cfg.redoubt) {
    if (!workers.length || F.online() || gameOver) return 0;
    const p = plan(kind, a, b, workers, size); if (p.problem) { say(`${NAME[kind]} kan hier niet: ${p.problem}.`); return 0; }
    pay('france', p.cost);
    for (const q of p.pieces) F.make('france', 'fieldearth', q.x, q.y, q.angle, q.length, false, { outer: q.outer });
    stats.placed += p.pieces.length; F.assign(workers); updateHud(true); say(`${NAME[kind]} wordt gegraven (${F.costText(p.cost)}).`);
    return p.pieces.length;
  }

  // Sooner dug than built.
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsDiggingEarth(dt) {
    baseBuildings(dt);
    for (const s of F.works()) if (s.type === 'fieldearth') {
      if (s.complete) { if (s.raised !== undefined) { s.raised = undefined; stats.dug++; } continue; }
      const was = s.raised ?? s.construction; if (s.construction > was) s.construction = Math.min(0.999, s.construction + (s.construction - was) * (cfg.dig - 1)); s.raised = s.construction;
    }
  };

  // Where it turns or stops the slope runs round: a mound, for the picture.
  let key = '', list = [];
  function corners() {
    let now = ''; const works = F.works(); for (const s of works) if (s.type === 'fieldearth') now += s.id + (s.ruin ? 'r' : s.complete ? 'c' : 'b');
    if (now === key) return list; key = now; const spots = [];
    for (const s of works) if (s.type === 'fieldearth') for (const e of F.ends(s)) {
      let p = spots.find(q => dist(q, e) < 10); if (!p) spots.push(p = { x: e.x, y: e.y, side: s.side, of: [] }); p.of.push(s);
    }
    const turn = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
    list = spots.filter(p => p.of.every(s => s.complete && !s.ruin) && (p.of.length === 1 || p.of.some(s => turn(s.angle, p.of[0].angle) > 0.15)))
      .map((p, i) => ({ id: i, type: 'earthcorner', side: p.side, x: p.x, y: p.y, over: p.y + 1, angle: 0, length: 20, hp: 1, maxHp: 1, construction: 1, complete: true }));
    return list;
  }
  root.NRTS?.events?.on?.('game:reset', () => { key = ''; list = []; });

  // ---- the buttons ----
  const count = { redoubt: Math.round(cfg.redoubt / all.pieceLength) * 3 + 2, fleche: Math.round(cfg.face / all.pieceLength) * 2 };
  const tool = (kind, action, title, hint, intro) => { const cost = count[kind] ? F.times(cfg.cost, count[kind]) : cfg.cost;
    F.addTool(kind, { action, html: `${NAME[kind]}<br><small>${F.costText(cost)}${count[kind] ? '' : ' per stuk'}</small>`, cost, able: () => true, plan: (a, b) => plan(kind, a, b), place: (a, b) => !!build(kind, a, b) && kind !== 'earthwork', title, hint, intro }); };
  tool('earthwork', 'build-fieldearth', 'Borstwering van aarde: goedkoop, snel en taai tegen kanonnen, maar de vijand klimt er vlot overheen.', 'Sleep een lijn voor de aarden wal', 'Sleep een lijn. De kant waar je boeren staan is de binnenkant.');
  tool('redoubt', 'build-redoubt', 'Vierkant aarden fort voor één regiment, met de ingang aan de achterkant.', 'Tik een plek aan, of sleep naar de vijand toe', 'Tik een plek aan, of sleep in de richting van de vijand. De ingang komt aan de achterkant.');
  tool('fleche', 'build-fleche', 'Aarden pijlpunt naar de vijand: heel goedkoop, maar open aan de achterkant.', 'Tik een plek aan, of sleep naar de vijand toe', 'Tik een plek aan, of sleep in de richting van de vijand. De achterkant blijft open.');

  const api = Object.freeze({ version: '1.0', config: cfg, plan, build, corners, stats: () => ({ ...stats }) });
  root.__FORT_EARTH_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-earth-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'breastworks of earth, redoubts and fleches' });
})(window);
