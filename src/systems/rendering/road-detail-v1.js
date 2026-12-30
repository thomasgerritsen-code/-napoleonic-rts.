'use strict';
// Gravel, hoof prints and grass along the painted roads, which close by were soft beside the sharp fields.
// Everything has its fixed place, worked out once per map from the roads themselves; nothing lies in the water
// and no grass where another road crosses. It goes into the ground picture that iso-view-v1 keeps: a frame costs nothing extra.
(function installRoadDetail(root) {
  if (root.__NRTS_SERVER__ || root.__ROAD_DETAIL_V1__) return;
  const FROM = .6, CELL = 320, SIZES = [1, 1.4, 2, 2.8, 4], stats = { placed: 0, drawn: 0 };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  let known = null, cells = null; const pictures = new Map();
  const wet = (x, y) => typeof waterAtV067 === 'function' && !!waterAtV067(x, y);
  // Pebble 0-4, print 5-6, grass 7-11. Sizes in game px: a stone is a fist or two, grass knee high at most.
  function place(roads) {
    known = roads; cells = new Map(); stats.placed = 0;
    const lines = []; for (const [k, r] of roads.entries()) for (let i = 1; i < r.points.length; i++) { const [ax, ay] = r.points[i - 1], [bx, by] = r.points[i], l = Math.hypot(bx - ax, by - ay); if (l) lines.push({ k, i, ax, ay, ex: (bx - ax) / l, ey: (by - ay) / l, l, half: r.width / 2, main: r.cls === 'chaussee' }); }
    const onOther = (x, y, own) => lines.some(q => { if (q.k === own.k && Math.abs(q.i - own.i) !== 1) return false; if (q === own) return false; const s = (x - q.ax) * q.ex + (y - q.ay) * q.ey; return s > -q.half * .5 && s < q.l + q.half * .5 && Math.abs((x - q.ax) * -q.ey + (y - q.ay) * q.ex) < q.half * 1.02; });
    const put = (x, y, sort, size) => { if (wet(x, y)) return; const id = Math.floor(x / CELL) + Math.floor(y / CELL) * 1000; let c = cells.get(id); if (!c) cells.set(id, c = []); c.push([x, y, sort, size]); stats.placed++; };
    for (const q of lines) {
      const seed = q.k * 57 + q.i; let n = 0;
      for (let s = 0; s < q.l; s += q.main ? 3.6 : 5.2, n++) {
        // Stones are thrown out of the tracks: most lie on the shoulders and on the crown, few where the wheels go.
        const a = hash(seed, n), b = hash(n, seed + 3), c = hash(seed + 9, n * 2), w = q.half, o = (a < .62 ? (b < .5 ? -1 : 1) * w * (.62 + .3 * c) : (c - .5) * w * .42), x = q.ax + q.ex * s - q.ey * o, y = q.ay + q.ey * s + q.ex * o;
        put(x, y, Math.floor(b * 997) % 5, .5 + .95 * hash(n, seed + 5) ** 4);
        if (hash(n, seed + 11) < .07) { const t = (hash(seed, n + 7) - .5) * w * 1.1; put(q.ax + q.ex * s - q.ey * t, q.ay + q.ey * s + q.ex * t, 5 + (n & 1), 1); }
      }
      for (let s = 0, m = 0; s < q.l; s += 4.4, m++) for (const side of [-1, 1]) {
        // Thick here, bare there: how thick changes slowly along the road, else it would be a hem.
        const u = s / 62, f = u - Math.floor(u), full = (hash(Math.floor(u), seed + side * 3) * (1 - f) + hash(Math.floor(u) + 1, seed + side * 3) * f) * 1.25 - .3;
        if (hash(m * 2 + side, seed + 21) > full) continue; const o = side * q.half * (.94 + .42 * hash(m, seed + side) ** 1.5), x = q.ax + q.ex * s - q.ey * o, y = q.ay + q.ey * s + q.ex * o;
        if (!onOther(x, y, q)) put(x, y, 7 + Math.floor(hash(m, seed + side * 5) * 5), .7 + .6 * hash(seed + side, m));
      }
    }
    for (const c of cells.values()) c.sort((p, q) => p[1] - q[1]);
  }
  function picture(sort, scale) {
    const id = sort + scale * 1000; let c = pictures.get(id); if (c) return c;
    const S = Math.ceil(16 * scale); c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = (i, k) => hash(sort * 17 + i, k), m = S / 2; g.lineCap = 'round';
    if (sort < 5) {
      const w = scale * (1.1 + .5 * r(1, 1)), h = w * (.62 + .15 * r(2, 1)); g.fillStyle = 'rgba(48,36,22,.42)'; g.beginPath(); g.ellipse(m + w * .4, m + h * .45, w * 1.15, h * .85, 0, 0, 7); g.fill();
      g.fillStyle = ['#8d8371', '#a0947d', '#7c7566', '#b0a48b', '#94826a'][sort]; g.beginPath(); g.ellipse(m, m, w, h, r(3, 1) - .5, 0, 7); g.fill();
      g.fillStyle = 'rgba(240,230,205,.5)'; g.beginPath(); g.ellipse(m - w * .25, m - h * .35, w * .5, h * .35, 0, 0, 7); g.fill();
    } else if (sort < 7) { g.strokeStyle = 'rgba(70,50,30,.22)'; g.lineWidth = scale * .8; g.beginPath(); g.ellipse(m, m, scale * 1.5, scale, sort === 5 ? .4 : 2.2, .6, 5.2); g.stroke(); }
    else for (let i = 0; i < 9; i++) { const x = m + (r(i, 2) - .5) * scale * 6, y = m + (r(i, 3) - .3) * scale * 2, h = scale * (3 + 3.4 * r(i, 4)), lean = (r(i, 5) - .4) * h * .7;
      g.strokeStyle = ['#4d6433', '#627c40', '#768e4e', '#8c9c60', '#a39f68'][Math.floor(r(i, 6) * 5)]; g.lineWidth = Math.max(.7, scale * .55); g.globalAlpha = .75; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + lean * .3, y - h * .6, x + lean, y - h); g.stroke(); }
    pictures.set(id, c); return c;
  }
  // v as for crop-detail-v1.
  function draw(g, zoom, v, roads) {
    if (!roads?.length || zoom < FROM || v.strength < .03) return stats.drawn = 0; if (known !== roads) { const t = performance.now(); place(roads); stats.ms = performance.now() - t; }
    const at = zoom * v.dpr, scale = SIZES.find(s => s >= at * .92) || SIZES.at(-1), by = zoom / scale, [x0, y0, x1, y1] = v.part, was = g.globalAlpha, c = i => Math.floor(i / CELL); let n = 0;
    g.globalAlpha = was * v.strength * Math.min(1, (zoom - FROM) / .25 + .25);
    for (let j = c(v.top); j <= c(v.bottom); j++) for (let i = c(v.left - 20); i <= c(v.right + 20); i++) for (const [x, y, sort, size] of cells.get(i + j * 1000) || []) {
      const X = v.sx(x), Y = v.gy(x, y), r = 8 * zoom * size; if (X + r < x0 || X - r > x1 || Y + r < y0 || Y - r > y1) continue;
      const p = picture(sort, scale), d = p.width * by * size; g.drawImage(p, X - d / 2, Y - d / 2, d, d); n++;
    }
    g.globalAlpha = was; return stats.drawn = n;
  }
  root.__ROAD_DETAIL_V1__ = Object.freeze({ draw, stats: () => ({ ...stats, pictures: pictures.size }), all: () => [...(cells?.values() || [])].flat() });
})(window);
