'use strict';
// ---------- Bridge convoy v1 (open map, NRTS_CONFIG.convoy) ----------
// Regiments going the same way follow each other over a bridge: the next one steps off as soon as
// the last man of the one before is on the deck, and keeps its distance. A regiment waiting on the
// other bank has its turn after `most` of them. Those who wait stand in a queue on their own bank.
(function installBridgeConvoyV1(root) {
  const cfg = root.NRTS_CONFIG?.convoy;
  if (!cfg || root.__BRIDGE_CONVOY_V1__ || typeof promoteTrafficQueuesV068 !== 'function') return;
  const stats = { joined: 0, turns: 0 }, runs = new Map();
  const find = id => getRegiment(id) || regiments.find(r => r.id === id);
  const foot = reg => !!reg && !reg.destroyed && ['infantry', 'cavalry'].includes(groupKindV06(reg));
  // How far a point is past the near end of the bridge, going from `side`.
  const past = (c, side, x, y) => -side * crossingLocalV068(c, x, y).along + c.length / 2;
  function tail(reg, c, side) {
    let least = Infinity; for (const u of regimentMembers(reg)) if (!u.dead) least = Math.min(least, past(c, side, u.x, u.y));
    return least;
  }
  function follow(state) {
    const c = state.crossing, side = find(state.holderIds[0])?.crossingTrafficV068?.initialSide; if (!side) return;
    const holders = state.holderIds.map(find);
    if (!holders.every(r => foot(r) && r.crossingTrafficV068?.initialSide === side)) return;
    const next = state.queue.findIndex(id => { const r = find(id); return foot(r) && r.crossingTrafficV068?.initialSide === side; }); if (next < 0) return;
    const run = runs.get(c.id) || 1, others = state.queue.some(id => find(id)?.crossingTrafficV068?.initialSide === -side);
    if (others && run >= cfg.most) return;
    const last = holders[holders.length - 1]; if (!last.crossingTrafficV068.entered || tail(last, c, side) < cfg.onDeck) return;
    const [id] = state.queue.splice(next, 1), reg = find(id);
    state.holderIds.push(id); runs.set(c.id, run + 1); stats.joined++;
    reg.crossingTrafficV068 = { ...reg.crossingTrafficV068, crossingId: c.id, crossingName: c.name, state: 'approach', queuePosition: 0, forcedColumn: true, grantedAt: elapsed, behind: last.id };
  }
  const basePromote = promoteTrafficQueuesV068;
  promoteTrafficQueuesV068 = function promoteTrafficQueuesInConvoy() {
    const empty = []; for (const s of CROSSING_TRAFFIC_V068.values()) if (!s.holderIds.length) empty.push(s);
    basePromote();
    for (const s of empty) if (s.holderIds.length) { runs.set(s.crossing.id, 1); stats.turns++; }
    for (const s of CROSSING_TRAFFIC_V068.values()) {
      if (!s.queue.length) continue;
      if (s.holderIds.length && s.capacity === 1 && s.crossing.type === 'bridge') follow(s);
      // A queue on each bank.
      const n = { '-1': 0, 1: 0 }; for (const id of s.queue) { const info = find(id)?.crossingTrafficV068; if (info?.initialSide) info.queuePosition = ++n[info.initialSide]; }
    }
  };
  // Nobody treads on the heels of the regiment before him.
  const baseSpeed = desiredGroupSpeedV064;
  desiredGroupSpeedV064 = function desiredGroupSpeedInConvoy(reg, march, roadMarch) {
    const speed = baseSpeed(reg, march, roadMarch), info = reg?.crossingTrafficV068; if (!info?.behind || info.state === 'waiting') return speed;
    const c = CROSSING_TRAFFIC_V068.get(info.crossingId)?.crossing, before = find(info.behind);
    if (!c || !before || before.destroyed || !CROSSING_TRAFFIC_V068.get(info.crossingId).holderIds.includes(info.behind)) { info.behind = null; return speed; }
    const end = tail(before, c, info.initialSide); if (end > c.length + 120) { info.behind = null; return speed; }
    const room = end - past(c, info.initialSide, march.anchorX, march.anchorY) - cfg.gap;
    return room > 40 ? speed : room <= 0 ? 0 : Math.min(speed, speed * room / 40 + 4);
  };
  root.__BRIDGE_CONVOY_V1__ = Object.freeze({ version: '1.0', stats: () => ({ ...stats }) });
})(window);
