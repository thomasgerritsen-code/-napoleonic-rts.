'use strict';
// ---------- Water mirror v1 ----------
// Ships and bridges standing upside down in the water below them, broken by the ripples. The picture that is
// drawn above anyway is laid down once more in a few strips, so there is nothing to load. Drawing only.
(function installWaterMirror(root) {
  if (root.__WATER_MIRROR_V1__) return;
  const SQ = .5, still = t => root.NRTS?.reduceMotion ? 3 : t, frozen = () => (root.__RIVER_ICE_V1__?.cover() || 0) > .3;
  // The rows of the picture above 'line' (in the picture), upside down from Y downwards; k: screen points to
  // a picture point, squash: how much shorter than the thing itself; it fades and sways more the further down.
  function reflect(g, image, w, line, X, Y, k, t, { alpha = .3, squash = .6, reach = 1, seed = 0, strips = 9 } = {}) {
    const rows = line * reach, h = rows / strips, old = g.globalAlpha;
    for (let i = 0; i < strips; i++) {
      const u = i / strips, top = line - (i + 1) * h, sway = Math.sin(t * 1.7 + i * 1.9 + seed) * (.6 + u * 2.6) * Math.min(1.4, k * 2.2);
      g.save(); g.globalAlpha = alpha * (1 - u * .85); g.translate(X + sway, Y + (i + 1) * h * k * squash); g.scale(1, -1);
      g.drawImage(image, 0, top, w, h, 0, 0, w * k, h * k * squash + .6); g.restore();
    }
    g.globalAlpha = old; return 1;
  }
  // The bridges over the river: only on the water itself, between its banks.
  function bridges(g, V, list, t) {
    const G = root.__RIVER_GEOMETRY_V296__; if (!G || V.zoom < .45 || frozen()) return 0; let n = 0;
    for (const b of list) {
      const line = b.prop.h * .93, Y = b.Y + (line - b.prop.pivot.y) * b.k; if (b.X < -300 || b.X > V.W + 300 || Y < -200 || b.Y > V.H + 60) continue;
      const half = 44, from = b.y - 60, to = b.y + 320, at = (y, e) => { const x = G.centerAt(y) + e * half; return [V.sx(x), V.sy(y) - V.height(x, y) * .866 * V.zoom]; };
      g.save(); g.beginPath();
      for (let y = from; y <= to; y += 20) { const p = at(y, -1); if (y === from) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); }
      for (let y = to; y >= from; y -= 20) { const p = at(y, 1); g.lineTo(p[0], p[1]); }
      g.closePath(); g.clip();
      n += reflect(g, b.prop.image, b.prop.w, line, b.X - b.prop.pivot.x * b.k, Y, b.k, still(t), { alpha: .42, squash: .62, reach: .85, seed: b.y, strips: 7 }); g.restore();
    }
    return n;
  }
  root.__WATER_MIRROR_V1__ = Object.freeze({ version: '1.0', reflect, bridges, still });
})(window);
