'use strict';
// ---------- Trench pictures v1 (drawn by iso-view-v1) ----------
// A trench stays as it is, or comes on slowly while men dig, but its cut and its bank were painted anew every frame: patterns,
// gradients and some hundred loose clods each. And because the bank stands among the men, it also had to be
// copied to the graphics chip each time. Here the picture is kept: painted once for this zoom, laid down after that.
(function installTrenchPictures(root) {
  if (root.__TRENCH_PICTURES_V1__) return;
  const kept = new Map(), stats = { painted: 0, kept: 0, bytes: 0 }, MOST = 4e6, UNSEEN = 8000, STEADY = 3; let swept = 0;
  function drop(name, e) { if (e.canvas) { stats.bytes -= e.canvas.width * e.canvas.height * 4; e.canvas.width = e.canvas.height = 0; stats.kept--; } kept.delete(name); }
  function sweep(now) { swept = now; for (const [name, e] of kept) if (now - e.seen > UNSEEN) drop(name, e); }
  // The picture of this part, or null while it is to be painted by hand: as long as it changes every few
  // frames (the zoom moves), a new picture each time would cost more than it saves.
  // `key`: everything it is made of; `box()`: [x0, y0, x1, y1] round it on the screen, (X, Y) the point it hangs on;
  // `paint(g)`: the painting, in screen coordinates. `scale`: device pixels to one of the page.
  function of(name, key, X, Y, scale, box, paint) {
    const now = performance.now(); if (now - swept > 2000) sweep(now);
    let e = kept.get(name);
    if (!e || e.key !== key) { if (e) drop(name, e); kept.set(name, { key, seen: now, steady: 0, canvas: null }); return null; }
    e.seen = now; if (!e.canvas && ++e.steady < STEADY) return null;
    if (!e.canvas) {
      // On whole pixels, so that it is as sharp as when painted straight onto the field.
      const [l, t, x1, y1] = box(), x0 = Math.floor(l * scale) / scale, y0 = Math.floor(t * scale) / scale, w = Math.ceil((x1 - x0) * scale), h = Math.ceil((y1 - y0) * scale);
      if (!(w > 0 && h > 0 && w * h <= MOST)) return null;
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const g = canvas.getContext('2d'); g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale); paint(g);
      Object.assign(e, { canvas, x: x0 - X, y: y0 - Y, w: w / scale, h: h / scale }); stats.painted++; stats.kept++; stats.bytes += w * h * 4;
    }
    return e;
  }
  root.__TRENCH_PICTURES_V1__ = Object.freeze({ of, clear() { for (const [name, e] of [...kept]) drop(name, e); }, stats: () => ({ ...stats }) });
  root.NRTS?.events?.on?.('game:reset', () => root.__TRENCH_PICTURES_V1__.clear());
})(window);
