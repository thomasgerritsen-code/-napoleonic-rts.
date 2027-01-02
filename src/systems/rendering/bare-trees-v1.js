'use strict';
// Leaf trees and shrubs stand bare in winter, snow on their branches; evergreens are
// laden with it, and reed and bracken wither to straw. The pictures
// (scripts/render-iso-bare-trees.py) have the size and the foot of the leafy
// ones, so a plant only swaps its image. Fetched when winter draws near.
(function installBareTrees(root) {
  if (!root.NRTS_CONFIG?.seasons || root.__NRTS_SERVER__ || root.__BARE_TREES_V1__) return;
  const DIR = 'graphics-lab/assets/iso/bare/', REV = '?v=3', kinds = new Set(['oak', 'beech', 'birch', 'poplar', 'willow', 'hazel', 'spruce', 'pine',
    'bush', 'roundbush', 'hawthorn', 'bramble', 'dogrose', 'elder', 'blackthorn', 'sallow', 'dogwood', 'gorse', 'juniper', 'heather', 'reed', 'fern']), files = new Map();
  let swaps = 0;
  function fetchOne(kind) {
    const f = { image: null }, im = new Image(); files.set(kind, f); im.decoding = 'async';
    im.onload = () => { f.image = im; }; im.onerror = () => { f.failed = true; }; im.src = DIR + kind + '.webp' + REV;
    return f;
  }
  root.__BARE_TREES_V1__ = Object.freeze({
    // The bare picture of this kind, or null: not winter, or not here yet.
    image(kind, palette) {
      if (palette !== 'winter' || !kinds.has(kind)) return null;
      const f = files.get(kind) || fetchOne(kind); if (f.image) swaps++; return f.image;
    },
    // In autumn already, so that no tree has to wait for its picture.
    prepare(season) { if (files.size < kinds.size && (season?.key === 'autumn' || season?.key === 'winter')) for (const k of kinds) if (!files.has(k)) fetchOne(k); },
    stats: () => ({ swaps, loaded: [...files.values()].filter(f => f.image).length })
  });
})(window);
