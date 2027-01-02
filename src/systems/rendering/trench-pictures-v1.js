'use strict';
// ---------- Trench pictures v1 (drawn by iso-view-v1) ----------
// A trench stays as it is, or comes on slowly while men dig, but its cut and its bank were painted anew every frame: patterns,
// gradients and some hundred loose clods each. And because the bank stands among the men, it also had to be
// copied to the graphics chip each time. Here the picture is kept: painted once, laid down after that.
(function installTrenchPictures(root) {
  if (root.__TRENCH_PICTURES_V1__) return;
  const kept = new Map(), stats = { painted: 0, stretched: 0, kept: 0, bytes: 0 }, MOST = 4e6, UNSEEN = 8000, STEADY = 3; let swept = 0, painted = -1e9;
  function drop(name, e) { if (e.canvas) { stats.bytes -= e.canvas.width * e.canvas.height * 4; e.canvas.width = e.canvas.height = 0; stats.kept--; } kept.delete(name); }
  function sweep(now) { swept = now; for (const [name, e] of kept) if (now - e.seen > UNSEEN) drop(name, e); }
  // The picture of this part, or null when it is to be painted by hand: it would be too big.
  // `key`: everything it is made of but the zoom; `box()`: [x0, y0, x1, y1] round it on the screen, (X, Y) the point it hangs on;
  // `paint(g)`: the painting, in screen coordinates. `scale`: device pixels to one of the page.
  // While the zoom moves the picture is stretched, like the ground; it is painted sharp when the zoom has come to rest,
  // or went too far from it, and then no more than one of them a frame.
  function of(name, key, zoom, X, Y, scale, box, paint) {
    const now = performance.now(); if (now - swept > 2000) sweep(now);
    let e = kept.get(name); if (e && e.key !== key) { drop(name, e); e = null; }
    if (!e) kept.set(name, e = { key, zoom: 0, last: zoom, steady: 0, seen: now, canvas: null, x: 0, y: 0, w: 0, h: 0 });
    e.seen = now; e.steady = e.last === zoom ? e.steady + 1 : 0; e.last = zoom;
    const q = e.canvas ? zoom / e.zoom : 0, far = q < .75 || q > 1.4;
    if (!e.canvas || q !== 1 && (e.steady >= STEADY || far) && now - painted > 12) {
      // On whole pixels, so that it is as sharp as when painted straight onto the field.
      const [l, t, x1, y1] = box(), x0 = Math.floor(l * scale) / scale, y0 = Math.floor(t * scale) / scale, w = Math.ceil((x1 - x0) * scale), h = Math.ceil((y1 - y0) * scale);
      if (!(w > 0 && h > 0 && w * h <= MOST)) { if (e.canvas) drop(name, e); return null; }
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const g = canvas.getContext('2d'); g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale); paint(g);
      if (e.canvas) { stats.bytes -= e.canvas.width * e.canvas.height * 4; stats.kept--; e.canvas.width = e.canvas.height = 0; }
      e.canvas = canvas; e.zoom = zoom; e.x = x0 - X; e.y = y0 - Y; e.w = w / scale; e.h = h / scale;
      painted = performance.now(); stats.painted++; stats.kept++; stats.bytes += w * h * 4;
    }
    const k = zoom / e.zoom; if (k !== 1) stats.stretched++;
    return { canvas: e.canvas, x: e.x * k, y: e.y * k, w: e.w * k, h: e.h * k };
  }
  root.__TRENCH_PICTURES_V1__ = Object.freeze({ of, clear() { for (const [name, e] of [...kept]) drop(name, e); }, stats: () => ({ ...stats }) });
  root.NRTS?.events?.on?.('game:reset', () => root.__TRENCH_PICTURES_V1__.clear());
})(window);
