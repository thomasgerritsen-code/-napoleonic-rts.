'use strict';
// ---------- Fort garrison v1 (open map only, NRTS_CONFIG.fieldworks.garrison) ----------
// One button mans a fort: the chosen guns go to its embrasures and the chosen
// regiments of foot to its walls. The side the enemy is on comes first, then
// the others, so that no wall stays empty while another is crowded. With
// enough regiments one stays in the yard as a reserve. Every regiment gets the
// very order it would get if the player sent it there (fort-posts-v1).
// A fort: a closed ring of walls (fort-ring-v1) or a fortress (fortress-v1).
(function installFortGarrisonV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks?.garrison;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortGarrisonV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__, P = root.__FORT_POSTS_V1__, R = root.__FORT_RING_V1__;
  if (!F || !P || !R || root.__FORT_GARRISON_V1__) return;
  const say = text => { statusEl.textContent = text; }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), stats = { orders: 0, posted: 0 };
  const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  // ---- the forts of a side, with their walls and embrasures ----
  function forts(side) {
    const out = new Map();
    for (const d of P.decks()) {
      if (d.side !== side) continue;
      const wall = d.battery || d, great = wall.fortress, line = great ? null : R.place(d.battery ? d.battery.id : d.wall)?.line;
      if (!great && !(line && R.yard(line))) continue;
      const key = great || line; let f = out.get(key);
      if (!f) { const c = great ? { x: wall.fx, y: wall.fy } : { x: (line.box[0] + line.box[2]) / 2, y: (line.box[1] + line.box[3]) / 2 }; out.set(key, f = { ...c, walls: [], guns: [] }); }
      (d.battery ? f.guns : f.walls).push(d);
    }
    return [...out.values()].filter(f => f.walls.length);
  }
  // Pieces of rampart that face one way and lie in one line, a gate or an embrasure between them or not: a stretch, with room for so many men.
  function stretches(f) {
    const left = new Set(f.walls), out = [];
    for (const first of left) {
      left.delete(first); const run = [first];
      for (const d of run) for (const q of left) if (off(P.outward(q), P.outward(first)) < 0.08 && dist(d, q) < (d.length + q.length) / 2 + cfg.gap) { left.delete(q); run.push(q); }
      const m = centroid(run), mid = run.reduce((a, b) => dist(a, m) < dist(b, m) ? a : b);
      out.push({ x: mid.x, y: mid.y, facing: P.outward(first), room: run.reduce((n, d) => n + Math.max(1, Math.round(d.length / cfg.slot)) * 2, 0), men: 0, run });
    }
    return out;
  }
  // Where the enemy is: those in sight near the fort, else away from home.
  function threat(f, side) {
    let x = 0, y = 0;
    for (const u of units) if (!u.dead && u.side !== side && u.type !== 'worker' && dist(u, f) < cfg.watch && (side !== 'france' || isVisibleToFrance(u))) { const d = dist(u, f) || 1; x += (u.x - f.x) / d; y += (u.y - f.y) / d; }
    if (Math.hypot(x, y) > 0.5) return Math.atan2(y, x);
    const home = buildings.find(b => !b.dead && b.side === side && b.type === 'towncenter'); return home ? Math.atan2(f.y - home.y, f.x - home.x) : -Math.PI / 2;
  }
  const strength = reg => regimentMembers(reg).filter(u => !u.dead && u.type === 'infantry').length;

  function man(regs, f) {
    const side = regs[0].side, to = threat(f, side), foot = regs.filter(r => (r.kind || 'infantry') === 'infantry' && strength(r)).sort((a, b) => strength(b) - strength(a)), batteries = regs.filter(r => r.kind === 'artillery');
    const done = { walls: 0, guns: 0, reserve: 0 }, free = new Set(f.guns), sent = [];
    for (const r of regs) if (r.fortPost) r.fortPost = null;
    for (const reg of batteries) {
      // An embrasure towards the enemy, and not beside one just filled if there is another.
      const spot = [...free].sort((a, b) => score(a) - score(b)).find(p => { if (!P.post(reg, p.x, p.y)) { free.delete(p); return false; } return true; });
      if (!spot) continue; free.delete(spot); sent.push(spot); done.guns++;
    }
    // The flank of a far bastion may look the right way, but it has the whole fort before it.
    function score(p) { return off(P.outward(p), to) - Math.cos(Math.atan2(p.y - f.y, p.x - f.x) - to) * 1.5 + sent.filter(q => off(P.outward(q), P.outward(p)) < 0.4).length * 0.8; }
    const walls = stretches(f), keep = foot.length >= cfg.reserveFrom ? foot.pop() : null, spare = [];
    // Who already holds a wall and got no new order counts: no stretch is crowded while another stands empty.
    for (const r of regiments) if (r.side === side && !r.destroyed && r.fortPost?.kind === 'walk' && !regs.includes(r)) { const w = walls.find(q => q.run.some(d => d.id === r.fortPost.deck)); if (w) w.men += strength(r); }
    for (const reg of foot) {
      const n = strength(reg), weight = w => off(w.facing, to) + w.men / w.room * 2.2 + (w.room - w.men < n * 0.6 ? 6 : 0);
      const wall = walls.reduce((a, b) => weight(b) < weight(a) ? b : a);
      if (wall.room - wall.men < n * 0.3 || !P.post(reg, wall.x, wall.y)) { spare.push(reg); continue; }
      wall.men += n; done.walls++;
    }
    if (keep) spare.push(keep);
    // The reserve waits in the middle of the yard, in column: a line would not fit between the ramparts.
    spare.forEach((reg, i) => { reg.formation = 'column'; send(reg, f.x - Math.cos(to) * i * 34, f.y - Math.sin(to) * i * 34, to); done.reserve++; });
    stats.orders++; stats.posted += done.walls + done.guns; return done;
  }
  function send(reg, x, y, facing) {
    const keep = [...selectedUnits]; selectedUnits.clear(); for (const u of regimentMembers(reg)) selectedUnits.add(u);
    try { issueMoveWithFacingV06(x, y, facing); } finally { selectedUnits.clear(); for (const u of keep) selectedUnits.add(u); }
  }

  // ---- the button ----
  const chosen = () => selectedRegiments().filter(r => r.side === 'france' && !r.destroyed && (r.kind || 'infantry') !== 'cavalry');
  // The sharpshooters among them take the sentry boxes and look-outs (sniper-nest-v1).
  const sharps = () => [...selectedUnits].filter(u => u.loose && !u.dead && !u.routing && u.side === 'france');
  function near(regs) {
    const men = [...regs.flatMap(r => regimentMembers(r).filter(u => !u.dead)), ...sharps()];
    if (!men.length || !F.works().length) return null;
    const c = centroid(men); let best = null, bd = cfg.call;
    for (const f of forts('france')) { const d = dist(f, c); if (d < bd) { bd = d; best = f; } }
    return best;
  }
  function order() {
    if (F.online() || gameOver) return null;
    const regs = chosen(), f = near(regs); if (!f) return null;
    const d = regs.length ? man(regs, f) : { walls: 0, guns: 0, reserve: 0 }, parts = [], N = root.__SNIPER_NEST_V1__, to = threat(f, 'france'); let left = sharps(), boxed = 0;
    // The boxes on the side of the enemy first.
    if (N && left.length) for (const m of N.list().filter(m => m.side === 'france' && dist(m, f) < cfg.call).sort((a, b) => off(Math.atan2(a.y - f.y, a.x - f.x), to) - off(Math.atan2(b.y - f.y, b.x - f.x), to))) { const took = N.man(m, left); boxed += took.length; left = left.filter(u => !took.includes(u)); }
    if (boxed) parts.push(`${boxed} ${boxed === 1 ? 'scherpschutter' : 'scherpschutters'} in de torentjes`);
    if (d.walls) parts.push(`${d.walls} ${d.walls === 1 ? 'regiment' : 'regimenten'} op de wallen`);
    if (d.guns) parts.push(`${d.guns} ${d.guns === 1 ? 'kanon' : 'kanonnen'} achter de schietgaten`);
    if (d.reserve) parts.push(`${d.reserve} in reserve op de binnenplaats`);
    say(parts.length ? `Het fort wordt bezet: ${parts.join(', ')}.` : 'Er is geen plaats meer in dit fort.');
    return d;
  }
  if (typeof renderDynamicActions === 'function') {
    const base = renderDynamicActions;
    renderDynamicActions = function renderGarrisonAction(...args) {
      const r = base.apply(this, args), f = near(chosen()); let b = actionsEl.querySelector('[data-action="fort-man"]');
      if (!f) { b?.remove(); return r; }
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.action = 'fort-man'; b.innerHTML = 'Bezet fort<br><small>wallen en kanonnen</small>'; b.title = 'Verdeelt de gekozen regimenten en kanonnen over de wallen en schietgaten van het fort, de kant van de vijand eerst.'; actionsEl.appendChild(b); }
      return r;
    };
  }
  actionsEl.addEventListener('click', e => { if (e.target.closest('button[data-action="fort-man"]') && order()) actionSignature = ''; });

  const api = Object.freeze({ version: '1.0', config: cfg, forts, stretches, threat, man, order, stats: () => ({ ...stats }) });
  root.__FORT_GARRISON_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-garrison-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'one order that spreads regiments and guns over the walls and embrasures of a fort' });
})(window);
