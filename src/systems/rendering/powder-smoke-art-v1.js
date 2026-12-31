'use strict';
// ---------- Powder smoke, painted once (powder-smoke-art-v1) ----------
// Black powder leaves a white woolly cloud: rolling lobes lit from the upper left, grey
// underneath, with a ragged edge that the air eats away. Two kinds of pictures:
//   billow - fresh out of the barrel, thick, every lobe with its own light and shadow
//   veil   - what is left after a few breaths: torn, thin and pale
// Pictures only; where the smoke is and how it drifts stays with battlefield-atmosphere-v1.
(function installPowderSmokeArtV1(root) {
  const N = 112, SHAPES = 4, sheets = {};
  // Smooth value noise, a few octaves.
  const cell = (x, y, s) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
  function noise(x, y, s) {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (cell(i, j, s) * (1 - a) + cell(i + 1, j, s) * a) * (1 - b) + (cell(i, j + 1, s) * (1 - a) + cell(i + 1, j + 1, s) * a) * b;
  }
  const cloudy = (x, y, s) => noise(x, y, s) * .5 + noise(x * 2.1, y * 2.1, s + 5) * .28 + noise(x * 4.3, y * 4.3, s + 11) * .15 + noise(x * 8.7, y * 8.7, s + 17) * .07;
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function paint(kind, seed) {
    const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data, thick = kind === 'billow';
    // Lobes: round balls of smoke, large in the middle and small round the rim.
    const lobes = [[0, .02, .5]];
    for (let i = 0; i < 13; i++) { const a = i / 13 * 6.283 + cell(i, 3, seed) * .8, r = .28 + cell(i, 5, seed) * .3; lobes.push([Math.cos(a) * r * 1.08, Math.sin(a) * r * .86, .17 + cell(i, 7, seed) * .15]); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = (x + .5) / N * 2 - 1, py = (y + .5) / N * 2 - 1, wx = px + (cloudy(px * 3 + 9, py * 3, seed) - .5) * .26, wy = py + (cloudy(px * 3, py * 3 + 9, seed + 3) - .5) * .26;
      let top = 0, nx = 0, ny = 0, body = 0;
      for (const [lx, ly, lr] of lobes) {
        const dx = wx - lx, dy = wy - ly, q = 1 - (dx * dx + dy * dy) / (lr * lr); if (q <= 0) continue;
        const h = Math.sqrt(q) * lr + .3 * lr; body += q * .8; if (h > top) { top = h; nx = dx / lr; ny = dy / lr; }
      }
      const grain = cloudy(px * 4.5, py * 4.5, seed + 23), rim = 1 - smooth(.66, .97, Math.hypot(px, py));
      const alpha = thick ? smooth(.02, .95, body - (1 - grain) * .62) * rim : smooth(.42, .86, grain * .8 + Math.min(1, body) * .4) * Math.min(1, body * 1.4) * rim * .8;
      // Light from the upper left, the shade of the whole cloud below.
      const lit = Math.max(0, Math.min(1, .62 - nx * .26 - ny * .36 - py * .2 + (grain - .5) * .62)), k = thick ? .12 + lit * .88 : .55 + lit * .4, i = (y * N + x) * 4;
      d[i] = 172 + 82 * k; d[i + 1] = 172 + 80 * k; d[i + 2] = 175 + 70 * k; d[i + 3] = 255 * alpha;
    }
    g.putImageData(img, 0, 0); return c;
  }
  const get = (kind, seed) => { const key = kind + Math.floor(seed * SHAPES) % SHAPES; return sheets[key] ||= paint(kind, (kind === 'billow' ? 1 : 31) + Math.floor(seed * SHAPES) % SHAPES * 7); };
  // Painted in idle moments, so that the first volley does not wait for it.
  function warm() { const left = ['billow', 'veil'].flatMap(k => Array.from({ length: SHAPES }, (_, i) => [k, (i + .5) / SHAPES])); const next = () => { const q = left.shift(); if (!q) return; get(...q); (root.requestIdleCallback || (f => setTimeout(f, 60)))(next); }; next(); }
  root.__POWDER_SMOKE_ART_V1__ = Object.freeze({ version: '1.0', size: N, shapes: SHAPES, get, warm });
})(window);
