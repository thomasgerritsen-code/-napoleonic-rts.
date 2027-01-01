'use strict';
// ---------- Fire line v1 (open map only) ----------
// Two regiments of one side that halted to fire on the same spot stayed there for the whole fight,
// the men of the one in the ranks of the other. Now they close off sideways while they fire, each to
// its own side, until their lines stand beside each other. It is a slow side step: a regiment keeps
// its distance to the enemy, gives no ground, and never steps into water, a wall or a building.
// And a line that halted where hardly a man can reach the enemy (the middles of two regiments are near
// enough, but they stand askew, so that both waited for good just out of range) walks up until they can.
// One in a trench stays in it, and one told to hold its ground does too: then the other makes room.
(function installFireLineV1(root) {
  if (!root.NRTS_CONFIG?.troopPhysics) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFireLineV1(root), { once: true }); return; }
  if (root.__FIRE_LINE_V1__ || typeof groupKindV06 !== 'function') return;
  const BEAT = .4, STEP = 15, NEAR = 330, SPACE = 20, DEPTH = 14, MOST = 320, CLOSE = 24, WAIT = 1.2, FEW = 1 / 3, TOUCH = 110;
  const stats = { pairs: 0, steps: 0, barred: 0, closing: 0 };
  let idle = new Map(), slide = new Map(), gone = new Map(), beat = 0;
  function standing(reg) {
    const m = reg.marchV063, e = reg.engagementV069;
    return !reg.destroyed && m?.v064 && e?.mode === 'fire' && reg.formation === 'line' && !reg.housePost && !reg.fortPost && !reg.crossingTrafficV068?.forcedColumn
      && groupKindV06(reg) === 'infantry' && !['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming'].includes(reg.cohesionPhase);
  }
  const rooted = reg => reg.trenchId || reg.trenchClaim ? 2 : reg.defend ? 1 : 0;
  // The ground a regiment takes up, along its front (s) and in depth (d). Stragglers do not count.
  function ground(men, sx, sy) {
    let s0 = Infinity, s1 = -Infinity, d0 = Infinity, d1 = -Infinity;
    for (const u of men) {
      const s = u.x * sx + u.y * sy, d = u.x * sy - u.y * sx;
      if (s < s0) s0 = s; if (s > s1) s1 = s; if (d < d0) d0 = d; if (d > d1) d1 = d;
    }
    return { s0, s1, d0, d1 };
  }
  // Where the line must go for its men to have somebody to fire at, or null: enough of them have, it has
  // not stood long, or it has its orders to stay.
  function approach(q) {
    const { reg, men } = q, e = reg.engagementV069; if (!e.enemyGroupId || rooted(reg)) return null;
    const foe = getRegiment(e.enemyGroupId); if (!foe || foe.destroyed) return null;
    let able = 0; for (const u of men) if (nearestEnemyEntity(u, TYPES.infantry.range)) able++;
    if (able >= men.length * FEW) { idle.delete(reg.id); return null; }
    const since = idle.get(reg.id) ?? elapsed; idle.set(reg.id, since); if (elapsed - since < WAIT) return null;
    let best = null, near = Infinity;
    for (const v of regimentMembers(foe)) { if (v.dead || v.routing) continue; const d = Math.hypot(v.x - q.c.x, v.y - q.c.y); if (d < near) { near = d; best = v; } }
    return best && near > TOUCH ? { reg, x: (best.x - q.c.x) / near, y: (best.y - q.c.y) / near } : null;
  }
  let near = new Map();
  function look() {
    slide = new Map(); const on = [], ids = new Set();
    for (const reg of regiments) {
      if (!standing(reg)) continue;
      const men = regimentMembers(reg).filter(u => !u.dead && !u.routing && u.type === 'infantry' && Math.hypot(u.x - u.targetX, u.y - u.targetY) < 40);
      if (men.length > 3) { on.push({ reg, men, c: centroid(men), f: reg.marchV063.marchFacing }); ids.add(reg.id); }
    }
    for (const id of gone.keys()) if (!ids.has(id)) gone.delete(id);
    for (const id of idle.keys()) if (!ids.has(id)) idle.delete(id);
    near = new Map(); for (const q of on) { const to = approach(q); if (to) { near.set(q.reg.id, to); stats.closing++; } }
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
      const a = on[i], b = on[j]; if (a.reg.side !== b.reg.side || Math.hypot(a.c.x - b.c.x, a.c.y - b.c.y) > NEAR || Math.cos(a.f - b.f) < .5) continue;
      const hx = Math.cos(a.f) + Math.cos(b.f), hy = Math.sin(a.f) + Math.sin(b.f), l = Math.hypot(hx, hy), sx = -hy / l, sy = hx / l;
      const p = ground(a.men, sx, sy), q = ground(b.men, sx, sy);
      const beside = Math.min(p.s1, q.s1) - Math.max(p.s0, q.s0) + SPACE, deep = Math.min(p.d1, q.d1) - Math.max(p.d0, q.d0) + DEPTH;
      if (beside <= 0 || deep <= 0) continue;
      const apart = (b.c.x - a.c.x) * sx + (b.c.y - a.c.y) * sy, way = apart > 1 ? 1 : apart < -1 ? -1 : a.reg.id < b.reg.id ? 1 : -1, k = Math.min(1, beside / 12) * way;
      const ra = rooted(a.reg), rb = rooted(b.reg); if (ra === 2 && rb === 2) continue;
      stats.pairs++;
      for (const [r, n] of [[a.reg, ra > rb ? 0 : -k], [b.reg, rb > ra ? 0 : k]]) {
        if (!n) continue;
        const v = slide.get(r.id) || { reg: r, x: 0, y: 0 }; v.x += sx * n; v.y += sy * n; slide.set(r.id, v);
      }
    }
  }
  const free = (reg, x, y) => x > 60 && y > 60 && x < WORLD.width - 60 && y < WORLD.height - 60
    && !waterAtV067(x, y) && !buildings.some(b => !b.destroyed && b.hp > 0 && Math.abs(b.x - x) < (b.w || 80) / 2 + 12 && Math.abs(b.y - y) < (b.h || 60) / 2 + 12);
  function step(dt) {
    for (const [id, v] of slide) {
      const m = v.reg.marchV063, size = Math.hypot(v.x, v.y); if (size < .05 || !standing(v.reg)) continue;
      const far = gone.get(id) || 0, d = STEP * Math.min(1, size) * dt; if (far > MOST) continue;
      const dx = v.x / size, dy = v.y / size;
      // The flank that goes first looks where it steps.
      const half = Math.ceil(regimentMembers(v.reg).filter(u => !u.dead).length / 4) * 18;
      if (!free(v.reg, m.anchorX + dx * (half + 14), m.anchorY + dy * (half + 14))) { stats.barred++; continue; }
      m.anchorX += dx * d; m.anchorY += dy * d; gone.set(id, far + d); stats.steps++;
    }
  }
  function closeUp(dt) {
    for (const v of near.values()) {
      const m = v.reg.marchV063; if (!standing(v.reg)) continue;
      if (!free(v.reg, m.anchorX + v.x * 30, m.anchorY + v.y * 30)) { stats.barred++; continue; }
      m.anchorX += v.x * CLOSE * dt; m.anchorY += v.y * CLOSE * dt;
    }
  }
  const baseUpdate = update;
  update = function updateFireLine(dt, ...rest) {
    const r = baseUpdate(dt, ...rest);
    if ((beat += dt) >= BEAT) { beat = 0; look(); }
    if (slide.size) step(dt); if (near.size) closeUp(dt);
    return r;
  };
  root.NRTS.events.on('game:reset', () => { slide = new Map(); gone = new Map(); idle = new Map(); near = new Map(); beat = 0; for (const k of Object.keys(stats)) stats[k] = 0; });
  root.__FIRE_LINE_V1__ = Object.freeze({ stats: () => ({ ...stats }) });
})(window);
