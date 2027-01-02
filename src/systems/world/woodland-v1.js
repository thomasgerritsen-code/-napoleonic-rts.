'use strict';
// Every wood on the map is wood to be cut. Only the woods where the old map happened to have trees
// for the axe gave timber; the rest was scenery, and a logging camp beside it was refused. Now trees
// that can be felled stand all through every wood, the scenery trees round them fall with them, and
// a camp told to come in or near a wood goes to the nearest place at its edge where it fits.
(function installWoodlandV1(root) {
  const cfg = root.NRTS_CONFIG?.logging;
  if (!cfg || root.__WOODLAND_V1__) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installWoodlandV1(root), { once: true }); return; }
  const lumber = root.__LUMBER_V1__, land = root.__BATTLEFIELD_ECOLOGY_V1__;
  if (!lumber || !land || typeof TERRAIN_WOODS === 'undefined') return;
  const STEP = 122, APART = 92, INSET = 44, HOME = 360, AMOUNT = 220, stats = { planted: 0 };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  function open(x, y) {
    return land.validSpot('wood', x, y) && !(typeof waterAtV067 === 'function' && waterAtV067(x, y)) &&
      !resources.some(r => r.type === 'wood' && Math.hypot(r.x - x, r.y - y) < APART) &&
      !buildings.some(b => !b.dead && b.type === 'towncenter' && Math.hypot(b.x - x, b.y - y) < HOME) && !units.some(u => !u.dead && Math.hypot(u.x - x, u.y - y) < 90);
  }
  // By place alone, no dice of the game are thrown.
  // `from`: the first wood to plant.
  function plant(from = 0) {
    let n = 0;
    TERRAIN_WOODS.forEach((w, i) => {
      if (i < from) return;
      const step = w.round ? 100 : STEP, cols = Math.max(1, Math.round((w.w - INSET * 2) / step)), rows = Math.max(1, Math.round((w.h - INSET * 2) / step));
      for (let j = 0; j <= rows; j++) for (let k = 0; k <= cols; k++) {
        const x = w.x + INSET + (w.w - INSET * 2) * k / cols, y = w.y + INSET + (w.h - INSET * 2) * j / rows;
        // A little out of line; where a house or a road is in the way, somewhere beside it.
        for (let t = 0; t < 5; t++) {
          const px = Math.round(Math.max(w.x + INSET * .7, Math.min(w.x + w.w - INSET * .7, x + (hash(k * 7 + t, j + i * 13) - .5) * 46))), py = Math.round(Math.max(w.y + INSET * .7, Math.min(w.y + w.h - INSET * .7, y + (hash(j * 5 + t, k + i * 17) - .5) * 40)));
          if (!woodGrowsAtV06(w, px, py) || !open(px, py)) continue;
          const r = createResource('wood', px, py, AMOUNT); if (r) { r.woodland = true; n++; } break;
        }
      }
    });
    stats.planted = n; root.__VISION_EPOCH__ = (root.__VISION_EPOCH__ || 0) + 1;
    root.__LARGE_ARMY_PERFORMANCE_V1__?.prepareFrameIndexes?.();
    return n;
  }
  // Ground cleared for a building or a fort: the trees of the wood that stand on it are felled.
  function fell(on) { let n = 0; for (const r of resources) if (r.woodland && !r.dead && r.amount > 0 && on(r)) { r.amount = 0; r.dead = true; n++; } return n; }
  const create = createBuilding;
  createBuilding = function createBuildingInWood(...args) { const b = create.apply(this, args); if (b) fell(r => Math.abs(r.x - b.x) < b.w / 2 + 14 && Math.abs(r.y - b.y) < b.h / 2 + 14); return b; };
  const base = resetGame;
  resetGame = function resetGameWithWoods(...args) { const r = base.apply(this, args); plant(); return r; };
  plant();
  // A battle kept from before this had its woods empty, and one from before the copses came (the first five woods are older) has none there.
  let kept = null; (root.__SAVED_PARTS__ ||= []).push(['woods', () => TERRAIN_WOODS.length, n => { kept = n; }]);
  setTimeout(() => root.__SAVED_GAME_V1__?.ready.then(() => {
    if (!resources.length) return; if (!resources.some(r => r.woodland)) { plant(); return; }
    if (root.__SAVED_GAME_V1__.stats().loaded && !root.__BATTLE_MAP__) plant(kept ?? 5);
    // (Where the abbey stands now a copse stood for a few hours.)
    for (const h of (root.__LANDMARKS_V1__?.hamlets || []).flatMap(v => v.houses)) if (h.solid) fell(r => Math.hypot(r.x - h.x, r.y - h.y) < Math.hypot(h.solid.w, h.solid.h) / 2);
  }));
  root.__WOODLAND_V1__ = Object.freeze({ version: '1.0', plant, fell, stats: () => ({ ...stats }) });
  root.NRTS?.subsystems?.register?.('woodland-v1', root.__WOODLAND_V1__, { phase: 'world', legacyBridge: false, responsibility: 'trees that can be felled stand in every wood of the map' });
})(window);
