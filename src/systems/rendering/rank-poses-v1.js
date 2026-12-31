'use strict';
// How a regiment that stands ready looks: the front rank down on one knee, the ranks behind
// firing over it, and in a square every man facing out over his own face of it. Drawing
// only: nothing in the battle changes by it (so it is the same in an online game).
(function installRankPosesV1(root) {
  if (!root.NRTS_CONFIG?.troops || root.__RANK_POSES_V1__) return;
  const RANK = 9, KEEP = 0.5, ALERT = 420, stats = { kneeling: 0, squares: 0, overWall: 0 };
  let known = new WeakMap();
  const foot = u => u.type === 'infantry' && !u.dead && !u.routing;
  // Kneels: in square, braced for defence, or with the enemy close by.
  function ready(reg, x, y) {
    if (reg.formation === 'square' || reg.defend && root.__REGIMENT_ORDERS_V1__?.isBraced?.(reg)) return true;
    if (reg.formation !== 'line' || reg.skirmish) return false;
    const grid = combatBuckets[opposite(reg.side)], c = COMBAT_CELL; if (!grid) return false;
    for (let i = Math.floor((x - ALERT) / c); i <= Math.floor((x + ALERT) / c); i++) for (let j = Math.floor((y - ALERT) / c); j <= Math.floor((y + ALERT) / c); j++)
      for (const e of grid.get(`${i},${j}`) || []) if (!e.dead && !e.routing && e.type !== 'worker' && Math.hypot(e.x - x, e.y - y) < ALERT) return true;
    return false;
  }
  function look(reg, now) {
    let s = known.get(reg); if (s && Math.abs(now - s.at) < KEEP) return s;
    known.set(reg, s = { at: now, knee: new Set(), face: null });
    const men = regimentMembers(reg).filter(foot); if (men.length < 6 || reg.path || reg.crossingTrafficV068) return s;
    const c = centroid(men), f = reg.facing || 0, cs = Math.cos(f), sn = Math.sin(f), at = men.map(u => { const x = u.x - c.x, y = u.y - c.y; return [u, x * cs + y * sn, y * cs - x * sn]; });
    // Posted along a wall they keep down behind it, one in seven on the look-out.
    if (reg.fortPost?.reached && reg.fortPost.kind === 'walk') { s.wall = true; s.alert = ready({ side: reg.side, formation: 'line' }, c.x, c.y); return s; }
    if (!ready(reg, c.x, c.y)) return s;
    if (reg.formation === 'square') {
      s.face = new Map(); stats.squares++;
      const ax = at.map(q => Math.abs(q[1])).sort((a, b) => b - a)[2], ay = at.map(q => Math.abs(q[2])).sort((a, b) => b - a)[2];
      for (const [u, x, y] of at) {
        const side = Math.abs(x) * ay >= Math.abs(y) * ax; s.face.set(u.id, f + (side ? (x >= 0 ? 0 : Math.PI) : (y >= 0 ? Math.PI / 2 : -Math.PI / 2)));
        if (Math.abs(x) > ax - RANK || Math.abs(y) > ay - RANK) s.knee.add(u.id);
      }
    } else {
      // Two or three ranks: only the foremost goes down; a single rank stays on its feet.
      const front = at.map(q => q[1]).sort((a, b) => b - a)[Math.min(2, at.length - 1)], fore = at.filter(q => q[1] > front - RANK);
      if (fore.length < at.length * .75) for (const [u] of fore) s.knee.add(u.id);
    }
    return s;
  }
  // For one man standing in the ranks: the way he faces (radians, or null) and whether he kneels.
  const UP = Object.freeze({ facing: null, kneel: false });
  function pose(u, now) {
    if (u.type !== 'infantry' || !u.regimentId || u.attackMode === 'bayonet') return UP;
    const reg = getRegiment(u.regimentId); if (!reg || reg.destroyed) return UP;
    const s = look(reg, now);
    if (s.wall) {
      // Up on the step to level over the parapet and fire, down behind it again to load.
      if (Math.hypot(u.targetX - u.x, u.targetY - u.y) >= 8) return UP;
      const shot = elapsed - (Number.isFinite(u.musketShotAt) ? u.musketShotAt : -99), loading = u.reload > .5 && !(shot >= 0 && shot < .7);
      const down = loading || !(s.alert || shot >= 0 && shot < .7 || u.id % 7 === 0); if (down) stats.kneeling++; else stats.overWall++;
      return { facing: !down && s.alert ? u.facing || 0 : null, kneel: down, wall: true };
    }
    const kneel = s.knee.has(u.id) && Math.hypot(u.targetX - u.x, u.targetY - u.y) < 8; if (kneel) stats.kneeling++;
    return kneel || s.face ? { facing: s.face?.get(u.id) ?? null, kneel } : UP;
  }
  root.NRTS?.events?.on?.('game:reset', () => { known = new WeakMap(); });
  root.__RANK_POSES_V1__ = Object.freeze({ version: '1.0', pose, stats: () => ({ ...stats }) });
})(window);
