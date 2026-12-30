'use strict';
// ---------- Fort breach v1 (open map only, NRTS_CONFIG.fieldworks) ----------
// The player's guns lay on an enemy wall: with a crewed gun selected, a tap on
// a standing piece of wall, a gate, a tower or the magazine makes it the mark.
// The gun drives up to within range, batters it down and goes on with the piece
// beside it, so that there is room to go in. An enemy who comes too near is
// shot at first. Any other order ends it.
(function installFortBreachV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks?.breach;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortBreachV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__FORT_BREACH_V1__) return;
  const stats = { ordered: 0, down: 0 }, say = text => { statusEl.textContent = text; }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const gunOf = reg => regimentMembers(reg).find(u => u.type === 'artillery' && !u.dead);
  const reach = gun => TYPES.artillery.range * (root.NRTS_CONFIG.troops?.kinds?.[gun.troop]?.range || 1);
  const target = (s, side) => s.side !== side && !s.ruin && (F.barrier(s) || s.type === 'fieldmagazine' || s.type === 'fieldbarricade'), marks = s => target(s, 'france') && isVisibleToFrance(s);
  function pick(x, y) { let best = null, bd = cfg.tap; for (const s of F.works()) if (marks(s)) { const d = F.distanceTo(s, x, y); if (d < bd) { bd = d; best = s; } } return best; }
  const nameOf = s => ({ fieldwall: 'de muur', fieldgate: 'de poort', forttower: 'de toren', fieldbattery: 'het schietgat', fieldmagazine: 'het kruitmagazijn', fieldbarricade: 'de versperring', fieldearth: 'de aarden wal' })[s.type] || 'het werk';

  function bombard(regs, s) {
    let n = 0;
    regs.forEach((reg, i) => {
      const gun = gunOf(reg); if (!gun) return;
      reg.wallMark = { id: s.id, more: s.type === 'fieldwall' ? 1 : 0 }; n++;
      const d = dist(gun, s); if (d <= reach(gun) - 12) return;
      const stand = reach(gun) * cfg.stand;
      const a = Math.atan2(gun.y - s.y, gun.x - s.x), side = (i - (regs.length - 1) / 2) * 70;
      orderGroupPathV06(reg, s.x + Math.cos(a) * stand - Math.sin(a) * side, s.y + Math.sin(a) * stand + Math.cos(a) * side, 'line', a + Math.PI);
    });
    if (n) { stats.ordered += n; say(`${n === 1 ? 'Het kanon beschiet' : `${n} kanonnen beschieten`} ${nameOf(s)}.`); }
    return n;
  }
  // The guns that would take a tap here as an order, and at what.
  function wants(x, y) {
    if (gameOver || !F.works().some(marks)) return null;
    const guns = selectedRegiments().filter(r => r.side === 'france' && !r.destroyed && r.kind === 'artillery'), s = guns.length ? pick(x, y) : null;
    return s ? { guns, s } : null;
  }
  // In an online match the server lays the guns: there the tap goes out as an ordinary move.
  function order(x, y) { const w = F.online() ? null : wants(x, y); return !!w && bombard(w.guns, w.s) > 0 ? w : false; }
  const forget = () => { for (const reg of selectedRegiments()) reg.wallMark = null; };
  function ensureHook() {
    if (typeof issueMove !== 'function' || issueMove.fortBreachV1) return;
    const base = issueMove;
    const hooked = function issueMoveOrBombard(x, y) {
      const done = order(x, y); if (!done) { forget(); return base(x, y); }
      // The others go where they were sent.
      const keep = [...selectedUnits], rest = keep.filter(u => !done.guns.some(r => r.id === u.regimentId)); if (!rest.length) return;
      const told = statusEl.textContent; selectedUnits.clear(); rest.forEach(u => selectedUnits.add(u)); try { base(x, y); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); } say(told);
    };
    Object.assign(hooked, base); hooked.fortBreachV1 = true; issueMove = hooked;
  }
  ensureHook(); setInterval(ensureHook, 1000);
  const baseFacing = issueMoveWithFacingV06;
  issueMoveWithFacingV06 = function issueFacingForgetsMark(...args) { forget(); return baseFacing(...args); };

  // The next piece: beside the one that fell, in the same line.
  function nextTo(s, side) {
    const turn = q => { const d = Math.abs(q.angle - s.angle) % Math.PI; return Math.min(d, Math.PI - d); };
    return F.works().find(q => q !== s && target(q, side) && q.type === 'fieldwall' && turn(q) < 0.2 && F.ends(q).some(p => F.ends(s).some(e => dist(p, e) < 12))) || null;
  }
  function markOf(reg) {
    const m = reg?.wallMark; if (!m) return null;
    const s = F.works().find(q => q.id === m.id); if (s && !s.ruin) return s;
    const next = s && m.more > 0 ? nextTo(s, reg.side) : null; if (next) { reg.wallMark = { id: next.id, more: m.more - 1 }; return next; }
    reg.wallMark = null; stats.down++; if (s && reg.side === 'france') say(s.type === 'fieldwall' || s.type === 'fieldgate' ? 'De weg naar binnen is open!' : `${nameOf(s)[0].toUpperCase()}${nameOf(s).slice(1)} is kapotgeschoten!`);
    return null;
  }
  const baseNearest = nearestEnemyEntity;
  nearestEnemyEntity = function nearestOrMarkedWall(unit, range) {
    if (unit?.type !== 'artillery') return baseNearest(unit, range);
    const reg = getRegiment(unit.regimentId), s = markOf(reg); if (!s) return baseNearest(unit, range);
    // On the way there it does not stop for targets farther off.
    const close = baseNearest(unit, Math.min(range, cfg.danger)); if (close?.kind === 'unit') return close;
    return dist(s, unit) <= range ? s : reg.path ? null : baseNearest(unit, range);
  };
  // Laid on the wall it stands fast: guns side by side would else nudge each other without
  // end, and a gun that moves does not fire.
  const baseUnit = updateUnit;
  updateUnit = function updateGunLaidOnWall(u, dt) {
    if (u.type !== 'artillery' || u.dead) return baseUnit(u, dt);
    const reg = getRegiment(u.regimentId), s = reg?.wallMark && !reg.path ? F.works().find(q => q.id === reg.wallMark.id) : null;
    if (!s || dist(s, u) > reach(u)) { if (u.laidAt) u.laidAt = null; return baseUnit(u, dt); }
    const p = u.laidAt && dist(u.laidAt, u) < 20 ? u.laidAt : (u.laidAt = { x: u.x, y: u.y });
    u.x = u.targetX = p.x; u.y = u.targetY = p.y; const r = baseUnit(u, dt); u.x = p.x; u.y = p.y; return r;
  };

  const api = Object.freeze({ version: '1.0', config: cfg, pick, wants, bombard, order, markOf, stats: () => ({ ...stats }) });
  root.__FORT_BREACH_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-breach-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'the player lays guns on a chosen piece of enemy wall' });
})(window);
