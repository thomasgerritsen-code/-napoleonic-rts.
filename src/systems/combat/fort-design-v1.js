'use strict';
// ---------- Fort design v1 (open map only, NRTS_CONFIG.fieldworks.designs) ----------
// A whole fort of the player's own walls, laid out in one go:
//   fort      a square with four wall towers, four embrasures and a command post;
//   starfort  four bastions whose flanks sweep the walls between them, a magazine
//             and a command post.
// Between the redoubt of earth (fort-earth-v1) and the great fortress
// (fortress-v1). Both are a closed ring of ordinary pieces, so the rampart,
// breaches, mending, strengthening and guns are those of any other wall
// (fort-ring-v1). The gate is at the back, with a bridge over the ditch.
// The peasants build it in the order a commander would want: first the walls,
// then the ditch, then what stands in the yard.
(function installFortDesignV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.designs;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortDesignV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || !root.__FORT_RING_V1__ || root.__FORT_DESIGN_V1__) return;
  const say = text => { statusEl.textContent = text; }, stats = { placed: 0 }, MID = (all.ditch.from + all.ditch.to) / 2;

  // ---- the plans, seen from the middle: the front at y < 0, the gate at y > 0 ----
  // `run` goes round with the sun, so the yard is always on the same side of a piece.
  function draw(build) {
    const pieces = [], outline = [];
    build((p, q, lengths) => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / d, uy = (q[1] - p[1]) / d; let t = 0; outline.push(p);
      const sum = lengths.reduce((n, v) => n + Math.abs(v.gun || v.gate || v), 0), scale = d / sum;
      for (const v of lengths) {
        const n = (v.gun || v.gate || v) * scale; t += n / 2;
        pieces.push({ type: v.gun ? 'fieldbattery' : v.gate ? 'fieldgate' : 'fieldwall', x: p[0] + ux * t, y: p[1] + uy * t, angle: Math.atan2(uy, ux), length: n + 2 }); t += n / 2;
      }
    });
    return { pieces, outline };
  }
  const W = n => Array(n).fill(30), GUN = { gun: 60 }, DOOR = { gate: 60 };
  function square(k) {
    const h = k.half, c = [[-h, -h], [h, -h], [h, h], [-h, h]], side = [...W(4), GUN, ...W(4)];
    const p = draw(run => { run(c[0], c[1], [...W(2), GUN, ...W(2), GUN, ...W(2)]); run(c[1], c[2], side); run(c[2], c[3], [...W(4), DOOR, ...W(4)]); run(c[3], c[0], side); });
    return { ...p, towers: c, yard: { fieldpost: [0, -20] } };
  }
  function star(k) {
    const h = k.half, g = h - k.gorge, s = h + k.flank, t = h + k.point, face = W(6), last = k.gorge > 0 ? 2 * g / 30 : 0;
    const p = draw(run => {
      // One quarter after the other: wall, flank, face to the point, face back, flank.
      const turn = ([x, y], q) => q === 0 ? [x, y] : q === 1 ? [-y, x] : q === 2 ? [-x, -y] : [y, -x];
      for (let q = 0; q < 4; q++) {
        const at = (x, y) => turn([x, y], q), n = Math.round(last);
        run(at(-g, -h), at(g, -h), q === 2 ? [...W(n / 2 - 1), DOOR, ...W(n / 2 - 1)] : W(n));
        run(at(g, -h), at(g, -s), [GUN]); run(at(g, -s), at(t, -t), face); run(at(t, -t), at(s, -g), face); run(at(s, -g), at(h, -g), [GUN]);
      }
    });
    return { ...p, towers: [], yard: { fieldmagazine: [-74, -44], fieldpost: [74, -44] } };
  }
  const PLANS = Object.freeze({ fort: square(cfg.fort), starfort: star(cfg.starfort) });

  // ---- which way it looks ----
  // Along the drag; for a tap away from the own headquarters.
  function facing(a, b) {
    if (Math.hypot(b.x - a.x, b.y - a.y) > 24) return Math.atan2(b.y - a.y, b.x - a.x);
    const home = buildings.find(q => !q.dead && q.side === 'france' && q.type === 'towncenter'); if (!home) return -Math.PI / 2;
    return Math.round(Math.atan2(a.y - home.y, a.x - home.x) / (Math.PI / 4)) * (Math.PI / 4);
  }
  function within(line, x, y) {
    let hit = false;
    for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const [ax, ay] = line[i], [bx, by] = line[j]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit; }
    return hit;
  }
  // What lies in the way: on the walls and the ditch, or in the yard.
  const full = p => F.works().filter(q => q.side === 'france' && F.barrier(q)).length + p.pieces.length + p.towers.length > all.maxPieces;
  // Does a place lie under the plan laid out there?
  function cover(p, at, c, s) {
    const [ox, oy] = at(0, 0), far = Math.max(...p.outline.map(q => Math.hypot(...q))) + 60;
    return (q, m) => {
      const dx = q.x - ox, dy = q.y - oy; if (Math.hypot(dx, dy) > far + m) return false;
      const x = dx * c + dy * s, y = dy * c - dx * s; return within(p.outline, x, y) || p.pieces.some(w => F.distanceTo(w, x, y) < all.ditch.to + m);
    };
  }
  function obstacle(p, at, c, s) {
    if (full(p)) return `hoogstens ${all.maxPieces} stukken muur`;
    for (const q of p.pieces) { const why = F.blocked(...at(q.x, q.y)) || F.blocked(...at(q.x + Math.sin(q.angle) * MID, q.y - Math.cos(q.angle) * MID)); if (why) return why; }
    const covers = cover(p, at, c, s);
    if (buildings.some(q => !q.dead && covers(q, Math.max(q.w, q.h) / 2))) return 'er staat een gebouw';
    if (resources.some(q => (q.amount ?? 1) > 0 && !q.woodland && covers(q, 10))) return 'er ligt een bos, akker of mijn';
    if (F.works().some(q => !q.ruin && covers(q, 12))) return 'er staat al een verdedigingswerk';
    for (const v of root.VILLAGE_SCENERY_V4 || []) for (const q of v.houses || []) if (covers(q, 30)) return 'er staat een dorp';
    return null;
  }
  function plan(kind, a, b = a) {
    const p = PLANS[kind], k = cfg[kind], look = facing(a, b), turn = look + Math.PI / 2, c = Math.cos(turn), s = Math.sin(turn);
    // Not here? Then as near as it does fit, looking the same way.
    if (!full(p)) a = root.__FREE_SPOT_V1__?.near(`${kind}:${look.toFixed(1)}`, a.x, a.y, k.slide, (ox, oy) => obstacle(p, (x, y) => [ox + x * c - y * s, oy + x * s + y * c], c, s), F.works().length) || a;
    const at = (x, y) => [a.x + x * c - y * s, a.y + x * s + y * c], put = (q, more) => { const [x, y] = at(q.x, q.y); return { ...q, ...more, x, y, angle: q.angle + turn }; };
    const works = p.pieces.map(q => put(q, q.type === 'fieldbattery' ? { inner: 1 } : null));
    const ditch = p.pieces.map((q, i) => put({ type: 'fieldditch', x: q.x + Math.sin(q.angle) * MID, y: q.y - Math.cos(q.angle) * MID, angle: q.angle, length: q.length }, { outer: -1, front: i }));
    const spot = (type, [x, y], length) => { const [px, py] = at(x, y); return { type, x: px, y: py, angle: 0, length }; };
    const towers = p.towers.map(q => spot('forttower', q, all.tower.size)), yard = Object.entries(p.yard).map(([type, q]) => spot(type, q, all.yard[type === 'fieldpost' ? 'post' : 'magazine'].size));
    const problem = obstacle(p, at, c, s) || (canAfford('france', k.cost) ? null : `niet genoeg grondstoffen, ${F.costText(k.cost)} nodig`);
    // The way in stays open in the drawing, so one sees which side is the back.
    const pieces = [...works.filter(q => q.type !== 'fieldgate'), ...[...towers, ...yard].map(q => ({ ...q, depth: q.length }))];
    return { x: a.x, y: a.y, pieces, works, ditch, towers, yard, facing: look, cost: k.cost, name: k.label, problem, covers: cover(p, at, c, s) };
  }
  function build(kind, a, b = a, workers = F.chosenWorkers()) {
    if (!workers.length || F.online() || gameOver) return 0;
    const p = plan(kind, a, b), k = cfg[kind]; if (p.problem) { say(`${k.label} kan hier niet: ${p.problem}.`); return 0; }
    pay('france', k.cost); root.__WOODLAND_V1__?.fell(r => p.covers(r, 10));
    const put = (q, later, more) => F.make('france', q.type, q.x, q.y, q.angle, q.length, false, { later, ...more });
    const walls = p.works.map(q => put(q, 0, q.inner ? { inner: q.inner } : null)); p.towers.forEach(q => put(q, 1));
    p.ditch.forEach(q => put(q, 2, { outer: q.outer, front: walls[q.front].id })); p.yard.forEach(q => put(q, 3));
    stats.placed++; F.assign(workers); updateHud(true); say(`${k.label} is uitgezet (${F.costText(k.cost)}). Eerst komen de muren, dan de torens, de gracht en de binnenplaats.`);
    return walls.length;
  }

  const tool = (kind, title) => F.addTool(kind, { action: `build-${kind}`, html: `${cfg[kind].label}<br><small>${F.costText(cfg[kind].cost)}</small>`, cost: cfg[kind].cost, able: () => true, plan: (a, b) => plan(kind, a, b), place: (a, b) => !!build(kind, a, b), title,
    hint: 'Tik een plek aan, of sleep naar de vijand toe', intro: 'Tik een plek aan, of sleep in de richting van de vijand. Past het daar niet, dan schuift het fort naar de dichtstbijzijnde vrije plek. De poort komt aan de achterkant.' });
  tool('fort', 'Compleet stenen fort: vier muurtorens, vier schietgaten, gracht met brug en een commandopost.');
  tool('starfort', 'Stervormig fort: vier bastions met acht schietgaten die de muren ernaast bestrijken, gracht, kruitmagazijn en commandopost.');

  const api = Object.freeze({ version: '1.0', config: cfg, plans: PLANS, plan, build, stats: () => ({ ...stats }) });
  root.__FORT_DESIGN_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-design-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'complete forts of ordinary walls, laid out in one go and built in order' });
})(window);
