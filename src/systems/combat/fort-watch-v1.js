'use strict';
// ---------- Fort watch v1 (open map only, NRTS_CONFIG.fieldworks.watch) ----------
// A garrison that behaves as one. When the enemy comes near a fort, the regiments and guns
// that stand idle in its yard man the walls and embrasures by themselves, on the side he
// comes from (fort-garrison-v1 spreads them). When he has gone they go back to where they
// stood. An order of the player always goes first: whoever got one is left alone until the
// next alarm. From the rampart a shot also strikes harder: one fires down on him.
(function installFortWatchV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.watch;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortWatchV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__, P = root.__FORT_POSTS_V1__, M = root.__FORT_GARRISON_V1__, V = root.__FORTRESS_V1__, R = root.__FORT_RING_V1__;
  if (!F || !P || !M || !R || root.__FORT_WATCH_V1__) return;
  const stats = { alarms: 0, manned: 0, stoodDown: 0, struckDown: 0 }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const say = text => { statusEl.textContent = text; }, alarms = new Map();
  const SHAKEN = new Set(['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming']);
  let own = false, clock = 0;

  // Within the walls of this fort?
  function within(f, p) {
    const great = V?.fortAt?.(p.x, p.y); if (great) return dist(great, f) < 40 && V.inward(p.x - great.x, p.y - great.y) > 0;
    return R.lines().some(l => l.closed && Math.abs((l.box[0] + l.box[2]) / 2 - f.x) < 2 && Math.abs((l.box[1] + l.box[3]) / 2 - f.y) < 2 && R.inside(l, p.x, p.y));
  }
  // Idle: at rest, with nothing else to hold or to fight.
  const idle = reg => !reg.destroyed && !reg.path && !reg.fortPost && !reg.fortLost && !reg.fortHold && !reg.housePost && (reg.kind || 'infantry') !== 'cavalry' && !SHAKEN.has(root.__BATTLE_COHESION_V1__?.state(reg)?.phase);
  // An order of the player for a regiment on watch: from then on it is his again.
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = function orderGroupPathOnWatch(reg, ...args) {
    if (!own && reg?.side === 'france') { reg.fortWatch = null; reg.fortWatchFree = elapsed; }
    return baseOrder(reg, ...args);
  };
  const quietly = fn => { own = true; try { return fn(); } finally { own = false; } };

  function look() {
    if (gameOver || F.online() || !F.works().length) { alarms.clear(); return; }
    const mine = regiments.filter(r => r.side === 'france' && !r.destroyed); if (!mine.length) return;
    for (const f of M.forts('france')) {
      const key = Math.round(f.x) + ':' + Math.round(f.y); let a = alarms.get(key);
      const size = f.walls.reduce((n, d) => Math.max(n, dist(d, f)), 0);
      const near = units.some(u => !u.dead && !u.routing && u.side !== 'france' && u.type !== 'worker' && dist(u, f) < size + cfg.reach && isVisibleToFrance(u));
      if (near) { if (!a) { alarms.set(key, a = { since: elapsed, seen: elapsed, told: false }); stats.alarms++; } a.seen = elapsed; }
      if (!a) continue;
      if (elapsed - a.seen > cfg.calm) {
        alarms.delete(key); let n = 0;
        for (const reg of mine) if (reg.fortWatch?.fort === key) { const w = reg.fortWatch; reg.fortWatch = null; if (!reg.fortPost) continue; reg.fortPost = null; reg.formation = w.formation; quietly(() => orderGroupPathV06(reg, w.x, w.y, w.formation, w.facing)); n++; }
        if (n) { stats.stoodDown += n; say('De vijand is weg: het garnizoen verlaat de wallen.'); }
        continue;
      }
      const ready = mine.filter(r => idle(r) && !(r.fortWatchFree > a.since) && !r.fortWatch).filter(r => { const men = regimentMembers(r).filter(u => !u.dead); return men.length && within(f, centroid(men)); });
      if (!ready.length) continue;
      const from = new Map(ready.map(r => { const c = centroid(regimentMembers(r).filter(u => !u.dead)); return [r, { fort: key, x: c.x, y: c.y, formation: r.formation || 'line', facing: r.facing ?? 0 }]; }));
      quietly(() => M.man(ready, f));
      for (const r of ready) r.fortWatch = from.get(r);
      stats.manned += ready.filter(r => r.fortPost).length;
      if (!a.told) { a.told = true; say('Alarm! Het garnizoen bemant de wallen.'); }
    }
  }
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsOnWatch(dt) { baseBuildings(dt); if ((clock += dt) < 1) return; clock = 0; look(); };

  // ---- the height ----
  // A ball from the rampart comes down on a man in the open, who has nothing between them.
  if (typeof dealCombatDamage === 'function') {
    const base = dealCombatDamage;
    dealCombatDamage = function dealCombatDamageFromAbove(source, victim, damage, ...rest) {
      if (F.works().length && source && victim?.kind === 'unit' && Number.isFinite(source.x) && dist(source, victim) > 34 && F.ext.raised(source) && !F.ext.raised(victim)) { damage *= cfg.down; stats.struckDown++; }
      return base(source, victim, damage, ...rest);
    };
  }
  root.NRTS?.events?.on?.('game:reset', () => { alarms.clear(); clock = 0; });
  const api = Object.freeze({ version: '1.0', config: cfg, look, within, alarms: () => alarms.size, stats: () => ({ ...stats }) });
  root.__FORT_WATCH_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-watch-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'idle regiments in a fort man its walls when the enemy nears, and fire down from the rampart' });
})(window);
