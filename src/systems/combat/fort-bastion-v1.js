'use strict';
// ---------- Fort bastion v1 (open map only, NRTS_CONFIG.fieldworks.bastion) ----------
// An arrowhead before the corner of a fort, laid out in one go: two long faces
// to the point, two short flanks back to the walls. Four embrasures: one in
// each face for the field before it, one in each flank to sweep the foot of the
// wall beside it. It is made of ordinary pieces of wall and gun platforms, so
// building, guns, damage, repair and strengthening are those of the wall.
(function installFortBastionV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.bastion;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortBastionV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || !root.__FORT_POSTS_V1__ || root.__FORT_BASTION_V1__) return;
  const say = text => { statusEl.textContent = text; }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), stats = { built: 0 };
  const name = 'Bastion';

  // The corner pointed at: where two stretches of wall meet at an angle.
  function cornerAt(p) {
    const walls = F.works().filter(s => s.side === 'france' && s.type === 'fieldwall' && !s.ruin); let best = null, bd = cfg.reach;
    for (const s of walls) F.ends(s).forEach((e, i) => {
      const d = dist(e, p); if (d >= bd) return;
      for (const q of walls) if (q !== s) F.ends(q).forEach((f, j) => {
        if (dist(e, f) >= 12) return;
        // The way each wall runs off from here.
        const u = s.angle + (i ? Math.PI : 0), v = q.angle + (j ? Math.PI : 0), bend = Math.abs(Math.atan2(Math.sin(u - v), Math.cos(u - v)));
        if (bend < cfg.sharpest || bend > cfg.bluntest) return;
        bd = d; best = { x: (e.x + f.x) / 2, y: (e.y + f.y) / 2, arms: [{ first: s, angle: u }, { first: q, angle: v }], bend };
      });
    });
    return best;
  }
  // The pieces of one arm that make room, as far as `cfg.gorge`; null: not that much straight wall.
  function room(c, arm) {
    const dx = Math.cos(arm.angle), dy = Math.sin(arm.angle), out = []; let far = 0;
    for (const s of F.works()) {
      if (s.side !== 'france' || !F.barrier(s) || s.ruin) continue;
      const u = (s.x - c.x) * dx + (s.y - c.y) * dy, w = Math.abs((s.y - c.y) * dx - (s.x - c.x) * dy);
      if (w > 10 || u < 0 || u - s.length / 2 > cfg.gorge - 8) continue;
      if (s.type !== 'fieldwall') return null;
      out.push(s); far = Math.max(far, u + s.length / 2);
    }
    return far >= cfg.gorge - 8 ? { pieces: out, far: far - 1 } : null;
  }
  function plan(a, b) {
    const c = cornerAt(b), cost = cfg.cost, fail = problem => ({ pieces: [], cost, name, problem });
    if (!c) return fail('wijs een hoek aan waar twee muren samenkomen');
    if (F.works().some(s => s.type === 'forttower' && dist(s, c) < 40)) return fail('op deze hoek staat een muurtoren');
    const arms = c.arms.map(arm => ({ ...arm, ...room(c, arm) })); if (arms.some(q => !q.pieces)) return fail(`aan beide kanten is ${cfg.gorge / all.pieceLength | 0} stukken rechte muur nodig`);
    if (F.works().some(s => s.type === 'fieldditch' && dist(s, c) < cfg.gorge + 120)) return fail('graaf de gracht pas na het bastion');
    // Outward: away from both walls.
    const ox = -(Math.cos(arms[0].angle) + Math.cos(arms[1].angle)), oy = -(Math.sin(arms[0].angle) + Math.sin(arms[1].angle)), ol = Math.hypot(ox, oy) || 1;
    const tip = { x: c.x + ox / ol * cfg.point, y: c.y + oy / ol * cfg.point }, inside = { x: c.x - ox / ol * 60, y: c.y - oy / ol * 60 }, pieces = [];
    for (const arm of arms) {
      const dx = Math.cos(arm.angle), dy = Math.sin(arm.angle), n = -dy * ox + dx * oy > 0 ? 1 : -1;
      const g = { x: c.x + dx * arm.far, y: c.y + dy * arm.far }, shoulder = { x: g.x - dy * n * cfg.flank, y: g.y + dx * n * cfg.flank };
      lay(pieces, g, shoulder, inside, 0); lay(pieces, shoulder, tip, inside, 1);
    }
    let problem = null; for (const p of pieces) problem = problem || F.blocked(p.x, p.y);
    const decks = pieces.filter(p => p.type === 'fieldbattery').map(p => ({ x: p.x - Math.sin(p.angle) * p.inner * all.battery.offset, y: p.y + Math.cos(p.angle) * p.inner * all.battery.offset, angle: p.angle, length: p.length, depth: all.battery.depth }));
    if (!problem && !canAfford('france', cost)) problem = `niet genoeg grondstoffen, ${F.costText(cost)} nodig`;
    return { pieces: [...pieces, ...decks], works: pieces, away: arms.flatMap(q => q.pieces), cost, name, problem };
  }
  // Wall from p to q with an embrasure in the middle; a flank is just the embrasure.
  function lay(out, p, q, inside, walls) {
    const d = dist(p, q), angle = Math.atan2(q.y - p.y, q.x - p.x), dx = Math.cos(angle), dy = Math.sin(angle), gun = 60, side = Math.max(0, (d - gun) / 2), n = walls ? Math.max(1, Math.round(side / all.pieceLength)) : 0;
    const add = (u, length, type) => { const x = p.x + dx * u, y = p.y + dy * u; out.push({ type, x, y, angle, length, inner: Math.sign((inside.y - y) * dx - (inside.x - x) * dy) || 1 }); };
    for (let i = 0; i < n; i++) add(side * (i + 0.5) / n, side / n + 2, 'fieldwall');
    add(d / 2, (walls ? gun : d) + 2, 'fieldbattery');
    for (let i = 0; i < n; i++) add(d - side * (i + 0.5) / n, side / n + 2, 'fieldwall');
  }
  function build(p, workers = F.chosenWorkers()) {
    if (!workers.length || F.online() || gameOver) return 0;
    const q = plan(p, p); if (q.problem) { say(`Bastion kan hier niet: ${q.problem}.`); return 0; }
    pay('france', q.cost); F.takeOut(q.away);
    for (const s of q.works) F.make('france', s.type, s.x, s.y, s.angle, s.length, false, s.type === 'fieldbattery' ? { inner: s.inner } : null);
    stats.built++; F.assign(workers); updateHud(true); say(`Bastion met vier schietgaten wordt gebouwd (${F.costText(q.cost)}). Stuur er straks bemande kanonnen heen.`);
    return q.works.length;
  }
  F.addTool('bastion', { action: 'build-bastion', html: `Bastion<br><small>${F.costText(cfg.cost)}</small>`, cost: cfg.cost, able: () => F.works().some(s => s.side === 'france' && s.type === 'fieldwall' && !s.ruin), plan, place: (a, b) => !!build(b),
    title: 'Hoekwerk met plaats voor vier kanonnen: twee op het veld, twee langs de muur.', hint: 'Wijs een hoek van de muur aan', intro: 'Wijs een hoek van de muur aan. Het bastion steekt naar buiten uit en krijgt vier schietgaten.' });
  const api = Object.freeze({ version: '1.0', config: cfg, plan, build, cornerAt, stats: () => ({ ...stats }) });
  root.__FORT_BASTION_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-bastion-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'an arrowhead bastion with four embrasures before the corner of a fort' });
})(window);
