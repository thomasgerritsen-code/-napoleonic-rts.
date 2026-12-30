'use strict';
// ---------- Idle folk v1 (open map) ----------
// Peasants without work are people, not a parked block: at the start they stand spread out before the hall,
// and who has nothing to do takes a few steps now and then, or stands talking with a neighbour. They stay
// within a few paces of where they were left, stand still while they are chosen, and any order comes first.
(function installIdleFolk(root) {
  if (!root.NRTS_CONFIG?.wildlife || root.__IDLE_FOLK_V1__) return;
  const RANGE = 34, PACE = 24, stats = { strolls: 0, talks: 0, spread: 0 };
  const dice = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const free = u => u.type === 'worker' && !u.dead && !u.task && !u.routing && !u.fieldworker && !u.homeId && !u.aboard;
  const memory = new WeakMap();   // worker -> { x, y (where he was left), tx, ty (his own steps), next }
  function rest(u, dt) {
    if (!free(u) || Math.hypot(u.targetX - u.x, u.targetY - u.y) > 6 && !memory.get(u)?.walking) { memory.delete(u); return; }
    let m = memory.get(u);
    if (!m) memory.set(u, m = { x: u.x, y: u.y, n: 0, next: elapsed + 5 + dice(u.id, 1) * 10, walking: false });
    if (m.walking) {
      // Somebody gave him another place to go: that is where he goes.
      if (u.targetX !== m.sx || u.targetY !== m.sy || selectedUnits.has(u)) { m.walking = false; if (selectedUnits.has(u)) { u.targetX = u.x; u.targetY = u.y; m.next = elapsed + 6; } else memory.delete(u); return; }
      if (Math.hypot(m.tx - u.x, m.ty - u.y) < 4 || elapsed > m.end) { m.walking = false; u.targetX = u.x; u.targetY = u.y; }
      return;
    }
    if (elapsed < m.next || selectedUnits.has(u)) return;
    const r = dice(u.id, ++m.n * 7); m.next = elapsed + 6 + dice(u.id, m.n * 7 + 1) * 14;
    const mate = units.find(o => o !== u && o.side === u.side && free(o) && Math.abs(o.x - u.x) < 48 && Math.abs(o.y - u.y) < 48 && !memory.get(o)?.walking);
    if (mate && r < .5) { u.facing = Math.atan2(mate.y - u.y, mate.x - u.x); mate.facing = u.facing + Math.PI; const o = memory.get(mate); if (o) o.next = Math.max(o.next, m.next); stats.talks++; return; }
    const a = dice(u.id, m.n * 7 + 2) * 6.283, d = RANGE * (.4 + .6 * dice(u.id, m.n * 7 + 3)), to = { x: m.x + Math.cos(a) * d, y: m.y + Math.sin(a) * d };
    if (waterAtV067(to.x, to.y) || !(root.__UNIT_PLACEMENT__?.clear(to, 'worker', { ignore: u }) ?? true)) return;
    Object.assign(m, { walking: true, tx: to.x, ty: to.y, sx: to.x, sy: to.y, end: elapsed + 6 }); u.targetX = to.x; u.targetY = to.y; stats.strolls++;
  }
  // At the start: not three by two, but here and there before the hall.
  function spread() {
    for (const side of ['france', 'britain']) {
      const hall = buildings.find(b => b.side === side && b.type === 'towncenter' && !b.dead), folk = units.filter(u => u.side === side && free(u)); if (!hall || !folk.length || folk.length > 8) continue;
      const cx = folk.reduce((n, u) => n + u.x, 0) / folk.length, cy = folk.reduce((n, u) => n + u.y, 0) / folk.length;
      folk.forEach((u, i) => {
        for (let n = 0; n < 12; n++) {
          const a = i * 2.4 + n * .7, d = 22 + Math.sqrt(i + 1) * 21 + dice(u.id, n) * 10, p = { x: Math.round(cx + Math.cos(a) * d), y: Math.round(cy + Math.sin(a) * d * .8) };
          if (waterAtV067(p.x, p.y) || folk.some(o => o !== u && Math.hypot(o.x - p.x, o.y - p.y) < 24) || !(root.__UNIT_PLACEMENT__?.clear(p, 'worker', { ignore: u }) ?? true)) continue;
          u.x = u.targetX = p.x; u.y = u.targetY = p.y; u.facing = dice(u.id, 99) * 6.283; stats.spread++; break;
        }
      });
    }
  }
  addEventListener('load', () => {
    const base = updateWorker;
    updateWorker = function updateWorkerAtLeisure(u, dt) { const pace = memory.get(u)?.walking && !u.task; if (!pace) base(u, dt); else { const x = u.targetX, y = u.targetY; u.targetX = u.x; u.targetY = u.y; base(u, dt); if (!u.task && u.targetX === u.x && u.targetY === u.y) { u.targetX = x; u.targetY = y; moveToward(u, x, y, dt, PACE); } } rest(u, dt); };
    const reset = resetGame;
    resetGame = function resetGameWithFolk(...args) { const r = reset(...args); spread(); return r; };
    if (elapsed < 1) spread();
  }, { once: true });
  root.__IDLE_FOLK_V1__ = Object.freeze({ spread, stats: () => ({ ...stats }), strolling: u => !!memory.get(u)?.walking });
})(window);
