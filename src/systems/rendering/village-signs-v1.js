'use strict';
// The name of a village over its roofs with the colours of the side it works for (village-trades-v1),
// and while soldiers take it over, how far they are. Drawn by the open map view.
(function installVillageSignsV1(root) {
  if (root.__VILLAGE_SIGNS_V1__ || !root.NRTS_CONFIG?.villages) return;
  const FLAG = { france: ['#2f4f92', '#ece4cf', '#a63a32'], britain: ['#a63a32', '#ece4cf', '#a63a32'] };
  // v: { sx, gy, z } of the view; answers how many are in sight.
  function draw(g, v) {
    const T = root.__VILLAGE_TRADES_V1__; if (!T || v.z < .3) return 0;
    let n = 0;
    for (const p of T.villages()) {
      const X = v.sx(p.x), Y = v.gy(p.x, p.y) - 92 * v.z;
      if (X < -120 || X > innerWidth + 120 || Y < 40 || Y > innerHeight + 20) continue;
      const known = typeof isExploredV06 !== 'function' || isExploredV06(p.x, p.y); if (!known && v.z < .42) continue;      // the name stands on the staff map; whose it is one must have seen
      g.save(); g.font = 'italic 600 13px "Palatino Linotype",Palatino,Georgia,serif'; g.textAlign = 'center'; g.lineJoin = 'round';
      const half = g.measureText(p.name).width / 2, dx = known && p.side ? 10 : 0;
      g.globalAlpha = .92; g.lineWidth = 3; g.strokeStyle = 'rgba(28,30,24,.8)'; g.strokeText(p.name, X + dx, Y); g.fillStyle = '#f2e8cd'; g.fillText(p.name, X + dx, Y);
      if (known && p.side) { const x = X - half - 10, N = root.__NATIONS_V1__; if (N && !N.usual) N.flag(g, p.side, x, Y - 10, 15, 10); else FLAG[p.side].forEach((c, i) => { g.fillStyle = c; g.fillRect(x + i * 5, Y - 10, 5, 10); }); g.lineWidth = 1; g.strokeStyle = 'rgba(28,30,24,.85)'; g.strokeRect(x - .5, Y - 10.5, 16, 11); }
      if (known && p.claim) { g.fillStyle = 'rgba(28,30,24,.7)'; g.fillRect(X - 34, Y + 6, 68, 5); g.fillStyle = p.claim === 'france' ? '#7ea6e6' : '#e6836f'; g.fillRect(X - 33, Y + 7, 66 * p.progress, 3); }
      g.restore(); n++;
    }
    return n;
  }
  root.__VILLAGE_SIGNS_V1__ = Object.freeze({ draw });
})(window);
