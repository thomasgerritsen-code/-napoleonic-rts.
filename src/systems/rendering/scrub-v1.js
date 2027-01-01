'use strict';
// The scrub of the hedges and the commons, sharp. The rendered ground shows some thousands of small bushes, but
// at a few points to the metre they are smudges close by. Here stands where each of them is (scrub.bin beside the
// ground, render-iso-gamemap.py --bushes), and over each comes the picture of a real shrub. They are drawn into the
// ground picture that iso-view-v1 keeps, so a frame costs nothing extra; far out, where the smudges do, not at all.
(function installScrub(root) {
  if (root.__NRTS_SERVER__ || root.__SCRUB_V1__) return;
  const FROM = .62, stats = { bushes: 0, drawn: 0 }; let rows = null, asked = '';
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  function load(url) {
    if (asked === url) return; asked = url;
    fetch(url).then(r => r.ok ? r.arrayBuffer() : null).then(b => {
      if (!b) return; const d = new DataView(b), out = [], S = root.__SHRUBS_V1__;
      for (let i = 0; i + 4 <= b.byteLength; i += 4) {
        const a = d.getUint16(i, true), x = a & 8191, y = d.getUint16(i + 2, true), q = hash(x, y);
        out.push({ x, y, size: .3 + (a >> 13) * .1, kind: q > .62 && S?.heath(x, y) ? (q < .87 ? 'heather' : 'gorse') : q < .34 ? 'roundbush' : q < .66 ? 'bush' : q < .84 ? 'bramble' : q < .95 ? 'fern' : 'hawthorn' });
      }
      rows = out; stats.bushes = out.length;
    }).catch(() => {});
  }
  // Part of what tells the kept picture that it is out of date: here yet, and what France has built.
  function key() { if (!rows) return 0; let n = 1; for (const b of buildings) if (b.side === 'france' && !b.dead) n++; return n; }
  // v: {sx, gy, k: the size of the pictures, image(prop, kind, x, y), props, part: [x0, y0, x1, y1] on the screen, top/bottom: game y of it}
  function draw(g, zoom, v) {
    if (!rows || zoom < FROM) return stats.drawn = 0; let n = 0;
    const own = buildings.filter(b => b.side === 'france' && !b.dead), [x0, y0, x1, y1] = v.part;
    let lo = 0, hi = rows.length; while (lo < hi) { const m = lo + hi >> 1; if (rows[m].y < v.top) lo = m + 1; else hi = m; }
    const was = g.globalAlpha; g.globalAlpha = was * Math.min(1, (zoom - FROM) / .15 + .25);
    for (let i = lo; i < rows.length && rows[i].y <= v.bottom; i++) {
      const b = rows[i], X = v.sx(b.x); if (X < x0 - 90 || X > x1 + 90) continue;
      const Y = v.gy(b.x, b.y); if (Y < y0 - 90 || Y > y1 + 90) continue;
      if (root.__FORT_GLACIS_V1__?.bare(b.x, b.y)) continue;
      const prop = v.props[b.kind] || v.props.bush; if (!prop) break;
      if (own.some(o => Math.abs(o.x - b.x) < o.w * .7 && Math.abs(o.y - b.y) < o.h * .7)) continue;
      const k = v.k * b.size * 2.3 / prop.footprint.w;
      g.drawImage(v.image(prop, b.kind, b.x, b.y), X - prop.pivot.x * k, Y - prop.pivot.y * k, prop.w * k, prop.h * k); n++;
    }
    g.globalAlpha = was; return stats.drawn = n;
  }
  root.__SCRUB_V1__ = Object.freeze({ load, key, draw, stats: () => ({ ...stats }), rows: () => rows });
})(window);
