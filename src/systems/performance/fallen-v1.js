'use strict';
// ---------- The fallen leave the list, v1 (open map only) ----------
// Every man who fell stayed in the list of units for the rest of the battle, and every step walked past
// him in a few dozen places: after some fights a phone did a third of its work for the dead. A minute after
// his death nothing asks for him any more (the picture keeps his body, the surgeons their own list, the
// result his number, an online match tells of him for thirty seconds) and he is taken out. Who is left
// stays in the same order, so the battle goes exactly as it did.
(function installFallenV1(root) {
  if (!root.NRTS_CONFIG?.troopPhysics || root.__FALLEN_V1__) return;
  const KEEP = 60, EVERY = 5;
  const stats = { removed: 0, sweeps: 0 };
  let fellAt = new Map(), gone = new Set(), next = 0;
  function forget() { fellAt.clear(); gone.clear(); next = 0; }
  function sweep() {
    stats.sweeps++; let kept = 0;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.dead) {
        const at = fellAt.get(u.id);
        if (at === undefined) fellAt.set(u.id, elapsed);
        else if (elapsed - at >= KEEP) { fellAt.delete(u.id); gone.add(u.id); selectedUnits.delete(u); stats.removed++; continue; }
      }
      units[kept++] = u;
    }
    units.length = kept;
  }
  const baseUpdate = update;
  update = function updateWithoutTheFallen(dt) {
    if (elapsed < next - EVERY) forget();          // a new battle
    if (elapsed >= next && !gameOver && !root.__ONLINE_MATCH_V1__?.active) { next = elapsed + EVERY; sweep(); }
    return baseUpdate(dt);
  };
  root.NRTS?.events?.on?.('game:reset', forget);
  (root.__SAVED_PARTS__ ||= []).push(['fallen', () => ({ fellAt, gone }), s => { ({ fellAt, gone } = s); next = 0; }]);
  // gone(id): this man fell and is no longer in the list; a regiment still has his number.
  root.__FALLEN_V1__ = Object.freeze({ gone: id => gone.has(id), sweep, stats: () => ({ ...stats, waiting: fellAt.size, gone: gone.size }) });
})(window);
