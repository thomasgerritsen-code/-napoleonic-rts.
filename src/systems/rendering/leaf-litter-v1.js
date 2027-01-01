'use strict';
// Fallen leaves under the broadleaf trees. They gather through the autumn, a little downwind of the
// crown they came from, and are gone under the snow. Six small patches are painted once; iso-view-v1
// lays them in its ready-made ground picture, so a picture on the screen costs nothing extra. Drawing only.
(function installLeafLitter(root) {
  if (root.__NRTS_SERVER__ || root.__LEAF_LITTER_V1__) return;
  const W = 320, H = 160, STEPS = 10, LEAVES = 430;
  // What lies under it: russet oak and beech, or the yellow of birch, poplar, willow and hazel.
  const TINT = { oak: 0, beech: 0, birch: 1, poplar: 1, willow: 1, hazel: 1 };
  const COLOURS = [['#b5622a', '#8f4a22', '#c9803a', '#a3502a', '#7a4526', '#d39a4a'], ['#d9a83a', '#c48c2e', '#e6c35a', '#a8752c', '#b98a3c', '#8f6a30']];
  const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
  let patches = null; const stats = { paints: 0, drawn: 0 };
  function paint(colours, variant) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); stats.paints++;
    for (let i = 0; i < LEAVES; i++) {
      // Thick by the trunk, a few far out.
      const a = hash(i, variant + 1) * Math.PI * 2, r = Math.pow(hash(variant + 7, i), .72), x = W / 2 + Math.cos(a) * r * (W / 2 - 8), y = H / 2 + Math.sin(a) * r * (H / 2 - 6);
      const size = 2.3 + hash(i, 11) * 2.4; g.globalAlpha = (.95 - r * .3) * (.75 + hash(i, 5) * .25); g.fillStyle = colours[Math.floor(hash(i, variant + 13) * colours.length)];
      g.beginPath(); g.ellipse(x, y, size, size * (.35 + hash(i, 17) * .35), hash(i, 19) * Math.PI, 0, Math.PI * 2); g.fill();
    }
    return c;
  }
  // How much lies there, in tenths (every step is one fresh ground picture): 0 none .. 1 all of it.
  function amount(season) {
    if (season?.key !== 'autumn') return 0;
    return Math.round(Math.min(1, season.progress / .6) * (1 - Math.min(1, season.snow * 1.6)) * STEPS) / STEPS;
  }
  // One tree: its foot at (X, Y) on the screen, `w` the width of its crown there.
  function lay(g, kind, x, y, X, Y, w, much, wind = 0) {
    const tint = TINT[kind]; if (tint === undefined || !(much > 0)) return false;
    patches ||= COLOURS.map((c, t) => [0, 1, 2].map(v => paint(c, t * 3 + v)));
    const own = hash(Math.round(x), Math.round(y)), pick = Math.floor(own * 3), width = w * (1.15 + own * .35), height = width * .5, was = g.globalAlpha, left = X - width / 2 + wind * w * .14, top = Y - height * .5;
    // First one scatter, then a second between it.
    g.globalAlpha = was * Math.min(1, much * 2) * .9; g.drawImage(patches[tint][pick], left, top, width, height);
    if (much > .5) { g.globalAlpha = was * (much * 2 - 1) * .9; g.drawImage(patches[tint][(pick + 1) % 3], left, top, width, height); }
    g.globalAlpha = was; stats.drawn++; return true;
  }
  root.__LEAF_LITTER_V1__ = Object.freeze({ version: '1.0', amount, lay, kinds: () => Object.keys(TINT), stats: () => ({ ...stats }) });
})(window);
