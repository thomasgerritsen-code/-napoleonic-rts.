'use strict';
// ---------- Trench art v1 (regiment-orders-v1, drawn by iso-view-v1) ----------
// What a trench and its bank are made of: dug earth with clods and pebbles, sides that are ragged instead of
// ruled, and torn sods where the spoil runs out into the grass. Two small pictures (scripts/make-earth.py),
// fetched with the first trench; until they are there the view paints it in plain colours. Drawing only.
(function installTrenchArt(root) {
  if (root.__TRENCH_ART_V1__) return;
  const W = 96, H = 56; let asked = false, soil = null, clods = null, pattern = null, owner = null;
  const chance = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  function ready(folder, loadImage) {
    if (!asked) {
      asked = true; const get = name => loadImage(folder + name + '.webp?v=1');
      Promise.all([get('earth'), get('clods')]).then(([a, b]) => { soil = a; clods = b; }).catch(error => console.warn('iso: loopgraaf', error));
    }
    return soil && clods ? api : null;
  }
  // The soil lies on the ground, so the view squeezes it; it stays put when the camera moves.
  function fill(g, shape, pts, X, Y, z) {
    if (owner !== g) { owner = g; pattern = g.createPattern(soil, 'repeat'); }
    const k = .62 * z; pattern.setTransform(new DOMMatrix([k, 0, 0, k * .7, X, Y])); shape(pts, pattern); return true;
  }
  // Loose heaps along a line: 'green' is the share with grass in them.
  function edge(g, pts, z, seed, green, p = 1, size = 1) {
    const step = 9 * z * size; let left = 0, n = 0; const alpha = g.globalAlpha;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      for (; left < l; left += step) {
        const a = chance(seed, ++n), b = chance(seed + 5, n), kind = Math.floor(b * 4) + (chance(seed + 9, n) < green ? 4 + 4 * (a > .5) : 0), w = (20 + 15 * a) * z * size, h = w * H / W, x = x0 + (x1 - x0) * left / l, y = y0 + (y1 - y0) * left / l;
        g.globalAlpha = alpha * Math.min(1, .4 + p) * (.8 + .2 * b); g.drawImage(clods, kind % 4 * W, (kind >> 2) * H, W, H, x - w / 2 + (b - .5) * 5 * z, y - h * .6 + (a - .5) * 4 * z, w, h);
      }
      left -= l;
    }
    g.globalAlpha = alpha;
  }
  // The sun stands to the upper left. In a cut that runs up the screen the left wall throws its shadow over
  // the floor and the right wall takes the light; across = how much it runs that way (0 to 1).
  function sideLight(g, shape, pts, across, dark, light) {
    if (across < .15) return; let l = Infinity, r = -Infinity; for (const q of pts) { l = Math.min(l, q[0]); r = Math.max(r, q[0]); }
    const s = g.createLinearGradient(l, 0, r, 0); s.addColorStop(0, `rgba(18,12,8,${dark * across})`); s.addColorStop(.42, `rgba(18,12,8,${dark * .75 * across})`); s.addColorStop(.62, `rgba(18,12,8,${dark * .12 * across})`); s.addColorStop(1, `rgba(238,206,150,${light * across})`); shape(pts, s);
  }
  function wall(g, shape, lip, X, Y, z, top, bottom, nx = 0) {
    fill(g, shape, lip, X, Y, z); const s = g.createLinearGradient(0, top, 0, bottom);
    s.addColorStop(0, 'rgba(44,30,17,.28)'); s.addColorStop(.5, 'rgba(38,26,15,.55)'); s.addColorStop(1, 'rgba(38,26,15,.4)'); g.fillStyle = s; g.fillRect(-1e4, top - 2, 2e4, bottom - top + 4); sideLight(g, shape, lip, Math.abs(nx), .55, .3);
  }
  // The floor: trodden, a little darker than the bank, darkest under the wall that keeps the sun off it.
  function bed(g, shape, pts, X, Y, z, seed, nx = 0) {
    fill(g, shape, pts, X, Y, z); let top = Infinity, low = -Infinity; for (const q of pts) { top = Math.min(top, q[1]); low = Math.max(low, q[1]); }
    const s = g.createLinearGradient(0, top, 0, low); s.addColorStop(0, 'rgba(34,24,15,.62)'); s.addColorStop(.35, 'rgba(40,29,18,.36)'); s.addColorStop(1, 'rgba(46,33,20,.24)'); shape(pts, s); sideLight(g, shape, pts, Math.abs(nx), .5, .08);
    edge(g, pts, z, seed + 17, 0, 1, .7);
  }
  // The bank: its face to the trench in shade, its crest uneven, the slope to the enemy running out in sods.
  function bank(g, shape, { inner, ridge, outer }, crest, foot, X, Y, z, seed, near, p, nx = 0) {
    g.save(); const slope = [...ridge, ...outer.slice().reverse()], face = [...inner, ...ridge.slice().reverse()];
    // What it keeps from the sun beyond its foot.
    g.save(); g.translate((5 + 9 * Math.max(0, nx)) * z, 3 * z); shape(slope, 'rgba(24,28,34,.26)'); g.restore();
    const behind = near < 0, front = () => {
      fill(g, shape, slope, X, Y, z); const s = g.createLinearGradient(crest[0], crest[1], foot[0], foot[1]);
      s.addColorStop(0, near < 0 ? 'rgba(60,44,28,.25)' : 'rgba(214,184,132,.3)'); s.addColorStop(.35, 'rgba(120,96,64,0)'); s.addColorStop(1, 'rgba(50,40,24,.34)'); shape(slope, s);
      // Seen from the side: a slope to the left lies in the sun, one to the right in its own shade.
      if (Math.abs(nx) > .15) { const k = Math.abs(nx), q = g.createLinearGradient(crest[0], crest[1], foot[0], foot[1]); if (nx > 0) { q.addColorStop(0, `rgba(28,20,13,${.5 * k})`); q.addColorStop(1, `rgba(28,20,13,${.1 * k})`); } else { q.addColorStop(0, `rgba(244,212,154,${.4 * k})`); q.addColorStop(1, `rgba(60,46,28,${.12 * k})`); } shape(slope, q); }
      edge(g, outer, z, seed + 31, .8, p, 1.15); edge(g, outer.map((q, i) => [q[0] * .5 + ridge[i][0] * .5, q[1] * .5 + ridge[i][1] * .5]), z, seed + 47, .25, p, .8);
    }, back = () => { fill(g, shape, face, X, Y, z); shape(face, nx > .15 ? `rgba(240,208,150,${.3 * nx})` : nx < -.15 ? `rgba(28,20,13,${.34 - .2 * nx})` : behind ? 'rgba(40,28,17,.12)' : 'rgba(34,24,15,.5)'); };
    if (behind) { front(); back(); } else { back(); front(); }
    edge(g, ridge.slice(1, -1), z, seed + 61, .12, p, .72); g.restore();
  }
  const api = Object.freeze({ ready, fill, edge, wall, bed, bank }); root.__TRENCH_ART_V1__ = api;
})(window);
