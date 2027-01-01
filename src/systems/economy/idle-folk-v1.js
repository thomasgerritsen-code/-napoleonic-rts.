'use strict';
// ---------- Idle folk v1 (open map) ----------
// Peasants without work are people, not a parked block: at the start they stand spread out before the hall,
// and who has nothing to do takes a few steps now and then, or stands talking with a neighbour. They stay
// within a few paces of where they were left, stand still while they are chosen, and any order comes first.
// A whole crowd without work near home breaks up: by twos and threes they walk over to a door, a corner of
// the yard or the village green, and idle there.
(function installIdleFolk(root) {
  if (!root.NRTS_CONFIG?.wildlife || root.__IDLE_FOLK_V1__) return;
  const RANGE = 34, PACE = 24, stats = { strolls: 0, talks: 0, spread: 0, visits: 0 };
  const CROWD = 8, CLOSE = 46, ROOM = 3, HOME = 360, FAR = 430;   // so many idle men about, and two of them so close by: time to go; men to a place; how far from the hall the places lie, and a man may stand
  const dice = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const free = u => u.type === 'worker' && !u.dead && !u.task && !u.routing && !u.fieldworker && !u.homeId && !u.aboard;
  const memory = new WeakMap();   // worker -> { x, y (where he was left), tx, ty (his own steps), next }
  // Where people stand about in this side's village: before the doors, at the corners of the yards, on the green.
  const PLACED = new Set(['towncenter', 'house', 'market', 'church', 'mill', 'sawmill', 'smithy', 'storehouse', 'barracks', 'stable', 'foundry', 'ranch', 'hospital']);
  const around = { france: { at: -1, list: [] }, britain: { at: -1, list: [] } };
  const road = (x, y) => typeof roadNetworkAtV066 === 'function' && !!roadNetworkAtV066(x, y);
  function places(side, hall) {
    const A = around[side]; if (A.hall === hall && elapsed >= A.at && elapsed < A.at + 20 && A.n === buildings.length) return A.list;
    Object.assign(A, { at: elapsed, hall, n: buildings.length, list: [] });
    const put = (x, y, fx, fy) => { if (!road(x, y) && Math.hypot(x - hall.x, y - hall.y) < HOME) A.list.push({ x: Math.round(x), y: Math.round(y), face: Math.atan2(fy, fx) }); };
    for (const b of buildings) {
      if (b.dead || b.side !== side || !b.complete || !PLACED.has(b.type)) continue;
      const w = b.w / 2 + 42, h = b.h / 2 + 42;
      put(b.x - b.w * .3, b.y + h, .3, 1); put(b.x + b.w * .35, b.y + h + 4, -.3, 1); put(b.x - w, b.y + b.h * .2, -1, .4); put(b.x + w, b.y + b.h * .25, 1, .4);
    }
    for (const v of root.__VILLAGE_TRADES_V1__?.villages() || []) if (Math.hypot(v.x - hall.x, v.y - hall.y) < HOME) for (let i = 0; i < 5; i++) { const a = i * 1.257 + v.id; put(v.x + Math.cos(a) * 62, v.y + Math.sin(a) * 50, -Math.cos(a), -Math.sin(a)); }
    return A.list;
  }
  // Too many of them on one spot: the way to a place with room, or null.
  function visit(u, m) {
    const hall = nearestTownCenter(u.side, u.x, u.y); if (!hall || Math.hypot(hall.x - u.x, hall.y - u.y) > FAR || !around[u.side]) return null;
    if (root.__ENEMIES_NEAR_V1__?.(u.side, u.x, u.y, 500).some(o => !o.dead && o.type !== 'worker')) return null;
    const idle = []; let close = 0;
    for (const o of units) if (o.side === u.side && o !== u && free(o) && Math.abs(o.x - hall.x) < FAR && Math.abs(o.y - hall.y) < FAR) { idle.push(o); if (Math.hypot(o.x - u.x, o.y - u.y) < CLOSE) close++; }
    if (idle.length < CROWD || close < ROOM) return null;
    const open = [];
    for (const p of places(u.side, hall)) {
      let n = 0; for (const o of idle) { const q = memory.get(o), x = q?.walking ? q.tx : o.x, y = q?.walking ? q.ty : o.y; if (Math.hypot(x - p.x, y - p.y) < 60) n++; }
      if (n < ROOM) open.push([Math.hypot(p.x - u.x, p.y - u.y) + dice(u.id, m.n * 13 + p.x) * 460 + (n === 1 ? -70 : 0), p, n]);      // a man alone gets company first
    }
    open.sort((a, b) => a[0] - b[0]);
    for (const [, p, n] of open.slice(0, 12)) for (const [dx, dy] of [[n * 24, n * 9], [-24, 8], [24, -6]]) {
      const to = { x: p.x + dx, y: p.y + dy, face: p.face };
      if ((root.__UNIT_PLACEMENT__?.clear(to, 'worker', { ignore: u, origin: u }) ?? !waterAtV067(to.x, to.y)) && !idle.some(o => { const q = memory.get(o); return q?.walking && Math.hypot(q.tx - to.x, q.ty - to.y) < 20; })) return to;
    }
    return null;
  }
  function rest(u, dt) {
    if (!free(u) || Math.hypot(u.targetX - u.x, u.targetY - u.y) > 6 && !memory.get(u)?.walking) { memory.delete(u); return; }
    let m = memory.get(u);
    if (!m) memory.set(u, m = { x: u.x, y: u.y, n: 0, next: elapsed + 5 + dice(u.id, 1) * 10, walking: false });
    if (m.walking) {
      // Somebody gave him another place to go: that is where he goes.
      if (u.targetX !== m.sx || u.targetY !== m.sy || selectedUnits.has(u)) { m.walking = false; if (selectedUnits.has(u)) { u.targetX = u.x; u.targetY = u.y; m.next = elapsed + 6; } else memory.delete(u); return; }
      if (Math.hypot(m.tx - u.x, m.ty - u.y) < 4 || elapsed > m.end) { m.walking = false; u.targetX = u.x; u.targetY = u.y; if (m.face != null) { u.facing = m.face; m.face = null; m.x = u.x; m.y = u.y; m.next = elapsed + 12 + dice(u.id, m.n) * 20; } }
      return;
    }
    if (elapsed < m.next || selectedUnits.has(u)) return;
    const r = dice(u.id, ++m.n * 7); m.next = elapsed + 6 + dice(u.id, m.n * 7 + 1) * 14;
    const go = visit(u, m);
    if (go) { Object.assign(m, { walking: true, face: go.face, tx: go.x, ty: go.y, sx: go.x, sy: go.y, end: elapsed + 8 + Math.hypot(go.x - u.x, go.y - u.y) / PACE * 1.6 }); u.targetX = go.x; u.targetY = go.y; stats.visits++; return; }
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
