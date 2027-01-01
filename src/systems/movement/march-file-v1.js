'use strict';
// ---------- March file v1 (open map only) ----------
// Regiments that take the same road march one behind the other. They used to come onto it side
// by side and go on through each other's ranks, all the way. Now the one behind shortens its step
// until the one before it is clear. It never stands still for it, so no two can hold each other up,
// and a regiment in the fight, in disorder or at a bridge (bridge-convoy-v1) keeps its own pace.
(function installMarchFileV1(root) {
  if (!root.NRTS_CONFIG?.troopPhysics) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installMarchFileV1(root), { once: true }); return; }
  if (root.__MARCH_FILE_V1__ || typeof desiredGroupSpeedV064 !== 'function') return;
  const BEAT = .3, NEAR = 420, CLEAR = 14, EASE = 46, LEAST = .3, ABREAST = 8;
  const stats = { held: 0 };
  let pace = new Map(), leaders = new Set(), beat = 0;
  const marching = reg => {
    const m = reg.marchV063;
    return !reg.destroyed && m && reg.path?.length && !reg.engagementV069 && !reg.crossingTrafficV068?.forcedColumn && groupKindV06(reg) !== 'artillery'
      && !['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming'].includes(reg.cohesionPhase);
  };
  // How far its men reach before and behind its middle, and to either side, seen along (cx, cy).
  function reach(men, c, cx, cy) {
    let front = 0, back = 0, left = 0, right = 0;
    for (const u of men) {
      const dx = u.x - c.x, dy = u.y - c.y, a = dx * cx + dy * cy, s = dy * cx - dx * cy;
      if (a > front) front = a; if (-a > back) back = -a; if (s > right) right = s; if (-s > left) left = -s;
    }
    return { front, back, left, right };
  }
  function look() {
    pace = new Map(); leaders = new Set();
    const on = [];
    for (const reg of regiments) {
      if (!marching(reg)) continue;
      const men = regimentMembers(reg).filter(u => !u.dead && !u.routing && (u.type === 'infantry' || u.type === 'cavalry'));
      if (men.length) on.push({ reg, men, c: centroid(men), f: reg.marchV063.marchFacing || 0 });
    }
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
      const a = on[i], b = on[j]; if (a.reg.side !== b.reg.side) continue;
      const dx = b.c.x - a.c.x, dy = b.c.y - a.c.y; if (dx * dx + dy * dy > NEAR * NEAR || Math.cos(a.f - b.f) < .7) continue;
      // The same way: by their common heading one of the two is in front (the older one, when level).
      const hx = Math.cos(a.f) + Math.cos(b.f), hy = Math.sin(a.f) + Math.sin(b.f), l = Math.hypot(hx, hy), cx = hx / l, cy = hy / l;
      const along = dx * cx + dy * cy, aside = dy * cx - dx * cy, bFirst = along > 2 || along > -2 && b.reg.id < a.reg.id;
      const ra = reach(a.men, a.c, cx, cy), rb = reach(b.men, b.c, cx, cy);
      if (aside > 0 ? aside >= ra.right + rb.left - ABREAST : -aside >= ra.left + rb.right - ABREAST) continue;   // beside each other
      const gap = Math.abs(along) - (bFirst ? ra.front + rb.back : rb.front + ra.back);
      if (gap >= CLEAR + EASE) continue;
      const [first, last] = bFirst ? [b.reg, a.reg] : [a.reg, b.reg], k = LEAST + (1 - LEAST) * Math.max(0, gap - CLEAR) / EASE;
      if (k < (pace.get(last.id) ?? 1)) pace.set(last.id, k);
      leaders.add(first.id);
    }
  }
  const baseSpeed = desiredGroupSpeedV064;
  desiredGroupSpeedV064 = function speedInFile(reg, march, ...rest) {
    const speed = baseSpeed(reg, march, ...rest), k = pace.size ? pace.get(reg?.id) : undefined;
    if (k === undefined || !(speed > 0) || reg.engagementV069) return speed;
    stats.held++; return speed * k;
  };
  const baseUpdate = update;
  update = function updateMarchFile(dt, ...rest) {
    const r = baseUpdate(dt, ...rest);
    if ((beat += dt) >= BEAT) { beat = 0; look(); }
    return r;
  };
  root.NRTS.events.on('game:reset', () => { pace = new Map(); leaders = new Set(); beat = 0; stats.held = 0; });
  // leads: somebody comes on close behind it, so it does not wait for him (army-order-v1).
  root.__MARCH_FILE_V1__ = Object.freeze({ leads: id => leaders.has(id), paceOf: id => pace.get(id) ?? 1, stats: () => ({ ...stats }) });
})(window);
