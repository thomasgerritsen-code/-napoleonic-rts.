'use strict';
// ---------- Siegeworks v1 (open map only, NRTS_CONFIG.ai.siege.works) ----------
// The British dig before a walled enemy. Their gunners throw up a battery of
// earth and gabions with an opening for every muzzle; the infantry that waits
// digs itself a parallel, and from there goes on to the next, nearer by, with a
// sap between the two. Digging needs men on the spot: a sortie or gunfire stops
// it, and French infantry that reaches a work with nobody at it throws it down.
// The pieces are the breastworks of fort-earth-v1. siege-v1 calls `dig` once a
// second and asks `stand` how near a regiment waits; without a siege this sleeps.
(function installSiegeworksV1(root) {
  const cfg = root.NRTS_CONFIG?.ai?.siege, W = cfg?.works;
  if (!W) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installSiegeworksV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__SIEGEWORKS_V1__) return;
  const stats = { batteries: 0, parallels: 0, slighted: 0, removed: 0 }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mine = new Set(); let told = -99, left = null;
  const alive = reg => regimentMembers(reg).filter(u => !u.dead && !u.routing);

  // `along` px of breastwork at depth d, sideways about w; as a site: { pieces, done }.
  function line(siege, at, d, w, along, turned = 0) {
    const pieces = [], n = Math.max(1, Math.round(along / 30)); if (d > siege.room) return pieces;
    const angle = Math.atan2(siege.nx, -siege.ny) + turned;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n * along - along / 2, p = at(d - Math.sin(turned) * u, w + Math.cos(turned) * u);
      if (mine.size >= W.most || F.blocked(p.x, p.y) || F.works().some(s => F.barrier(s) && F.distanceTo(s, p.x, p.y) < 12)) continue;
      const s = F.make('britain', 'fieldearth', p.x, p.y, angle, along / n + 2, false, { outer: 1, siege: true }); mine.add(s); pieces.push(s);
    }
    return pieces;
  }
  // How far out a waiting regiment stands: only the front two dig themselves nearer.
  const front = p => p.turn < 2;
  const stand = p => front(p) ? cfg.wait - (p.parallel || 0) * W.step : cfg.wait + (p.turn >> 1) * 120;
  const dug = siege => !!siege?.sites?.size;

  function work(site, hands, need, dt) {
    if (site.done || hands < need) return false;
    for (const s of site.pieces) if (!s.complete && !s.ruin) { s.construction = Math.min(1, s.construction + dt / site.seconds); s.hp = Math.max(s.hp, s.maxHp * s.construction); s.complete = s.construction >= 1; }
    return site.done = site.pieces.every(s => s.complete || s.ruin);
  }
  function dig(siege, at, ordnance, gunOf, here, part, dt = 1) {
    left = null; const sites = siege.sites ||= new Map();
    ordnance.forEach(reg => {
      // Where the gun really stands: it halts as soon as it can reach the wall.
      const gun = gunOf(reg), p = part(reg), dx = gun.x - siege.x, dy = gun.y - siege.y, d = dx * siege.nx + dy * siege.ny, w = dy * siege.nx - dx * siege.ny;
      const still = p?.stood && dist(p.stood, gun) < 3; if (p) p.stood = { x: gun.x, y: gun.y }; if (!still || d > cfg.guns + 150 || d < 120) return;
      let site = sites.get('b' + reg.id);
      if (!site) sites.set('b' + reg.id, site = { seconds: W.battery, pieces: [-1, 1].flatMap(k => line(siege, at, d - 34, w + k * 37, 30)) });
      if (work(site, alive(reg).length, 1, dt)) stats.batteries++;
    });
    if (siege.phase === 'guns') for (const reg of here) {
      const p = part(reg); if (!p || p.stage !== 'wait' || !front(p)) continue;
      const men = alive(reg), side = p.turn % 2 ? 1 : -1, w = side * cfg.lane, n = p.parallel || 0, d = stand(p), at0 = at(d, w);
      if (dist(centroid(men), at0) > 45) continue;
      let site = sites.get(`p${side}${n}`);
      if (!site) {
        sites.set(`p${side}${n}`, site = { seconds: W.parallel, pieces: line(siege, at, d - 32, w, W.along) });
        // The sap that joins it to the one behind, slantwise at the far end.
        if (n) site.pieces.push(...line(siege, at, d - 32 + W.step / 2, w + side * (W.along / 2 + 22), W.step * 1.1, side * 1.05));
        if (elapsed - told > 60) { told = elapsed; statusEl.textContent = 'De Britten graven loopgraven voor je fort. Doe een uitval of beschiet ze!'; }
      }
      if (work(site, men.length, W.hands, dt)) { stats.parallels++; if (n + 1 < W.parallels) p.parallel = n + 1; }
    }
    slight(dt);
  }
  // French infantry at a work that nobody holds throws it down.
  function slight(dt) {
    const list = [...mine].filter(s => !s.ruin); if (!list.length) return;
    const x0 = Math.min(...list.map(s => s.x)) - 60, x1 = Math.max(...list.map(s => s.x)) + 60, y0 = Math.min(...list.map(s => s.y)) - 60, y1 = Math.max(...list.map(s => s.y)) + 60;
    const close = units.filter(u => !u.dead && !u.routing && u.type === 'infantry' && u.x > x0 && u.x < x1 && u.y > y0 && u.y < y1); if (!close.some(u => u.side === 'france')) return;
    for (const s of list) {
      let ours = 0, theirs = 0; for (const u of close) { const d = dist(u, s); if (u.side === 'france' ? d < 40 : d < 60) u.side === 'france' ? ours++ : theirs++; }
      if (ours < 3 || theirs > ours) continue;
      F.batter(s, Math.min(ours, 10) * W.slight * dt); if (s.ruin && ++stats.slighted === 1) statusEl.textContent = 'Je mannen slechten het Britse belegeringswerk!';
    }
  }
  // Siege over: the works stay a while, then sink back into the field.
  function tidy(siege, dt) {
    if (!mine.size) return; const works = F.works(), there = new Set(works);
    for (const s of mine) if (!there.has(s)) mine.delete(s);
    if (siege) { left = null; return; }
    left = (left ?? 0) + dt; slight(dt); if (left < W.remain) return;
    for (let i = works.length - 1; i >= 0; i--) if (mine.has(works[i])) { works.splice(i, 1); stats.removed++; }
    mine.clear(); left = null;
  }
  root.NRTS?.events?.on?.('game:reset', () => { mine.clear(); told = -99; left = null; });

  const api = Object.freeze({ version: '1.0', config: W, dig, stand, dug, tidy, works: () => [...mine], stats: () => ({ ...stats }) });
  root.__SIEGEWORKS_V1__ = api;
  root.NRTS?.subsystems?.register?.('siegeworks-v1', api, { phase: 'ai', legacyBridge: false, responsibility: 'British batteries, parallels and saps before a walled enemy' });
})(window);
