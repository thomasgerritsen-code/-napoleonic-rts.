'use strict';
// Drawing of the fieldworks (fieldworks-v1) in the 2.5D view. The stones come
// from the same Blender studio as the houses, bridges and towers
// (scripts/render-iso-fieldworks.py); the sheets load when the first wall is
// planned. `v` is the view: at(wx, wy, metres up) gives a screen point, zoom
// the scale, scale(pxPerM) the size of a sprite.
(function installFieldworksArt(root) {
  const HALF = 6, SUN = 0.345 * 22.5;   // px of shadow per metre of height, to the lower right
  const HEIGHT = { fieldwall: 1.2, fieldgate: 1.9, pier: 1.6, fieldbattery: 1.1, fieldwalk: 0.6, platform: 0.45, forttower: 4.6 };
  let set = null, loading = null;
  function poly(g, pts, fill) { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); }
  function load(dir, loadImage) {
    return loading ||= fetch(dir + 'fieldworks.json').then(r => r.json()).then(m => Promise.all(Object.values(m.sheets).map(q => loadImage(dir + q.image).then(image => { q.image = image; }))).then(() => { set = m; }))
      .catch(e => { console.warn('fieldworks', e); setTimeout(() => { loading = null; }, 5000); });
  }
  function frameOf(s) {
    if (s.type === 'pier') return ['wall', 'pier'];
    if (s.type === 'forttower') return ['tower', s.ruin ? 'towerruin' : s.complete ? s.side === 'britain' ? 'tower_br' : 'tower_fr' : s.construction < 0.4 ? 'towerlow' : 'towermid'];
    if (s.ruin) return ['wall', 'rubble'];
    if (s.type === 'fieldwalk') return ['walk', s.complete ? 'walk' : 'walklow'];
    if (s.type === 'platform') return ['battery', s.complete ? 'platform' : 'platformlow'];
    if (s.type === 'fieldbattery') return ['battery', s.complete || s.construction > 0.5 ? 'battery' : 'batterylow'];
    if (s.type === 'fieldgate') return ['gate', !s.complete && s.construction < 0.6 ? 'posts' : s.open ? 'open' : 'closed'];
    if (!s.complete) return ['wall', s.construction < 0.4 ? 'low' : s.construction < 0.8 ? 'mid' : 'a'];
    return ['wall', s.hp < s.maxHp * 0.6 ? 'worn' : (s.id * 7 >> 2) % 3 ? 'a' : 'b'];
  }
  // On a slope a piece bends with the ground, so it meets its neighbours
  // without a step: every column of the sprite is shifted by the ground under
  // it. The top is stretched from its far to its near edge; the face below
  // keeps its height. Ground does not move, so each piece is bent once.
  const TOP = { a: 1.27, b: 1.27, worn: 1.27, mid: 0.71, low: 0.32, closed: 2.14, open: 2.14, posts: 1.14, rubble: 0.1, battery: 1.35, batterylow: 0.42, walk: 0.65, walklow: 0.6, platform: 0.5, platformlow: 0.45 }, PPM = 22.5;
  const bent = new WeakMap(), stats = { bent: 0 };
  function bend(s, sheet, frame, fx, fy, v, ppm) {
    const [a, b] = [-0.5, 0.5].map(e => v.rise(s.x + Math.cos(s.angle) * s.length * e, s.y + Math.sin(s.angle) * s.length * e)), mid = v.rise(s.x, s.y);
    if (Math.max(Math.abs(a - mid), Math.abs(b - mid)) < 0.3) return null;
    const key = frame + fx + ':' + fy + ':' + s.x + ':' + s.y, old = bent.get(s);
    if (old?.key === key) return old;
    const n = set.headings, angle = Math.round(s.angle / Math.PI * n) / n * Math.PI, c = Math.cos(angle), q = Math.sin(angle), k = ppm / PPM;
    const L = s.length / 2 + 1, W = s.depth ? s.depth / 2 + 1 : s.type === 'fieldgate' ? 8.5 : 7.5, pad = Math.ceil(Math.max(Math.abs(a - mid), Math.abs(b - mid)) * k) + 4;
    const canvas = document.createElement('canvas'); canvas.width = sheet.w; canvas.height = sheet.h + pad * 2;
    const g = canvas.getContext('2d'), top = TOP[frame] * 0.866 * ppm, cx = Math.abs(c) * L + Math.abs(q) * W;
    // Ground offset (sprite pixels, up) below a point of the footprint.
    const shift = (x, y) => { const u = Math.max(-L, Math.min(L, x * c + y * q)); return (v.rise(s.x + c * u, s.y + q * u) - mid) * k; };
    for (let col = 0; col < sheet.w; col++) {
      const x = Math.max(-cx + 0.01, Math.min(cx - 0.01, (col + 0.5 - sheet.pivot.x) / k));
      // The stretch of ground (far y0 to near y1) the piece covers in this column.
      let y0 = -1e9, y1 = 1e9;
      for (const [along, across, half] of [[c, q, L], [-q, c, W]]) {
        if (Math.abs(across) < 1e-6) continue;
        const p = (-half - x * along) / across, r = (half - x * along) / across; y0 = Math.max(y0, Math.min(p, r)); y1 = Math.min(y1, Math.max(p, r));
      }
      if (y1 < y0) y0 = y1 = (y0 + y1) / 2;
      const far = shift(x, y0), near = shift(x, y1), r0 = Math.max(0, Math.floor(sheet.pivot.y + y0 * 0.5 * k - top) - 3), r1 = Math.min(sheet.h, Math.max(r0 + 1, Math.round(sheet.pivot.y + y1 * 0.5 * k - top)));
      if (r0) g.drawImage(sheet.image, fx + col, fy, 1, r0, col, pad - far, 1, r0);
      const from = r0 + pad - far, to = r1 + pad - near;
      if (to > from) g.drawImage(sheet.image, fx + col, fy + r0, 1, r1 - r0, col, from, 1, to - from + 0.5);
      if (r1 < sheet.h) g.drawImage(sheet.image, fx + col, fy + r1, 1, sheet.h - r1, col, to, 1, sheet.h - r1);
    }
    const made = { key, canvas, pad }; bent.set(s, made); stats.bent++; return made;
  }
  // `paint(image, sx, sy, sw, sh, dx, dy, dw, dh)`: the view's own sprite painter.
  function draw(paint, s, v) {
    if (!set) return false;
    const [name, frame] = frameOf(s), sheet = set.sheets[name], n = sheet.frames[frame].length;
    const [fx, fy] = sheet.frames[frame][((Math.round(s.angle / Math.PI * n) % n) + n) % n], k = v.scale(set.pxPerM), [x, y] = v.at(s.x, s.y, 0);
    const slope = s.type === 'pier' || s.type === 'forttower' ? null : bend(s, sheet, frame, fx, fy, v, set.pxPerM);
    if (slope) { const h = sheet.h + slope.pad * 2; paint(slope.canvas, 0, 0, sheet.w, h, x - sheet.pivot.x * k, y - (sheet.pivot.y + slope.pad) * k, sheet.w * k, h * k); return true; }
    paint(sheet.image, fx, fy, sheet.w, sheet.h, x - sheet.pivot.x * k, y - sheet.pivot.y * k, sheet.w * k, sheet.h * k);
    return true;
  }
  // One shadow for all of them together, so joints do not darken twice.
  function shadows(g, list, v) {
    if (!set || !list.length) return;
    g.fillStyle = 'rgba(16,20,10,.42)'; g.beginPath();
    for (const s of list) {
      const c = Math.cos(s.angle), n = Math.sin(s.angle), L = s.length / 2 + 1, W = s.type === 'forttower' ? s.length / 2 : s.depth ? s.depth / 2 : s.type === 'pier' ? 8 : HALF, up = s.ruin ? 0.25 : (HEIGHT[s.type] || 1) * (s.complete ? 1 : Math.max(0.2, s.construction)), d = up * SUN, pts = [];
      for (const [u, w] of [[-L, -W], [L, -W], [L, W], [-L, W]]) { const x = s.x + c * u - n * w, y = s.y + n * u + c * w; pts.push([x, y], [x + d, y + d]); }
      hull(pts).forEach((p, i) => { const q = v.at(p[0], p[1], 0); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
      g.closePath();
    }
    g.fill();
  }
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = list => { const h = []; for (const p of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
    return [...half(pts), ...half([...pts].reverse())];
  }
  // The line under the finger: green where it can be built, red where not.
  function preview(g, p, v) {
    if (!p) return;
    // The words for it (pieces, cost, or what is in the way) stand in the build hint.
    const parts = p.pieces ? p.pieces.map(q => ({ angle: p.angle, ...q })) : p.gate ? [p.gate] : [], bad = p.pieces ? !!p.problem : !p.gate;
    for (const s of parts) {
      const c = Math.cos(s.angle), n = Math.sin(s.angle), L = s.length / 2 - 1, HALF = (s.depth || 12) / 2, at = (u, w) => v.at(s.x + c * u - n * w, s.y + n * u + c * w, 0);
      poly(g, [at(-L, -HALF), at(L, -HALF), at(L, HALF), at(-L, HALF)], bad ? 'rgba(214,60,44,.6)' : 'rgba(120,205,96,.6)');
    }
  }
  root.__FIELDWORKS_ART_V1__ = Object.freeze({ load, draw, shadows, preview, ready: () => !!set, stats: () => ({ ...stats }) });
})(window);
