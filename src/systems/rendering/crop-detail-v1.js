'use strict';
// Clods, stalks and stubble on the painted fields. The rendered ground shows its fields as soft stripes; close by
// one misses what they are made of. Beside the ground lies what grows on every square metre (crops.png, from
// export-field-sites.py --crops), and on each comes a small drawing of it, made here once in a few sizes and used
// all over the map; a few at a time, while nothing else is asked of the browser. They go into the ground picture that iso-view-v1 keeps, so a frame costs nothing extra.
(function installCropDetail(root) {
  if (root.__NRTS_SERVER__ || root.__CROP_DETAIL_V1__) return;
  const M = 22.5, FROM = .55, SORTS = 3, TURNS = 6, SIZES = [1, 1.4, 2, 2.8, 4], stats = { metres: 0, drawn: 0, tiles: 0 };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  let map = null, asked = '', scale = 0, waiting = 0; const tiles = new Map();
  function load(url) {
    if (asked === url) return; asked = url; const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      map = { w: im.width, h: im.height, d: g.getImageData(0, 0, im.width, im.height).data }; stats.metres = 0; for (let i = 0; i < map.d.length; i += 4) if (map.d[i]) stats.metres++; };
    im.src = url;
  }
  const key = () => map ? 1 : 0;
  // [how many to the metre, height on the screen in metres, dark, light, head]; upright crops.
  const STALKS = { 1: [26, .30, '#8a6826', '#ecd48c', '#f3e0a4'], 2: [26, .28, '#55692a', '#a9ba62', '#c9ca7e'], 3: [15, .13, '#4c6a2a', '#94bd55', ''], 4: [17, .09, '#41602f', '#7ea257', '#c08a9b'], 5: [22, .22, '#56704a', '#93ad72', '#93a4c8'], 6: [20, .10, '#836a35', '#ecd9a0', ''] };
  // One square metre at this size, with room round it. `turn` only matters to earth thrown up in furrows.
  function tile(kind, sort, turn) {
    const id = Math.round(scale * 10) * 10000 + kind * 1000 + sort * 100 + turn; let t = tiles.get(id); if (t) return t;
    const m = M * scale, pad = Math.ceil(m * .4), W = Math.ceil(m) + 2 * pad, H = Math.ceil(m / 2) + 2 * pad; t = document.createElement('canvas'); t.width = W; t.height = H; t.pad = pad;
    const g = t.getContext('2d'), seed = kind * 31 + sort * 7 + turn * 3, r = (i, q) => hash(seed + i * 1.37, q), at = i => [pad + r(i, 1) * m, pad + r(i, 2) * m / 2];
    g.lineCap = 'round';
    if (kind === 7) {            // plough: clods, the light from the left above
      const a = turn / TURNS * Math.PI, slope = Math.atan2(Math.sin(a) / 2, Math.cos(a));
      for (let i = 0; i < 26; i++) { const [x, y] = at(i), q = m * (.018 + .055 * r(i, 3) ** 3), l = q * (1 + .7 * r(i, 4)), s = slope + (r(i, 6) - .5) * 1.5;
        g.fillStyle = 'rgba(46,30,18,.5)'; g.beginPath(); g.ellipse(x + q * .45, y + q * .4, l, q * .7, s, 0, 7); g.fill();
        g.fillStyle = r(i, 5) < .4 ? 'rgba(158,124,86,.75)' : 'rgba(124,93,62,.8)'; g.beginPath(); g.ellipse(x, y, l * .85, q * .6, s, 0, 7); g.fill(); }
    } else if (kind === 8) {     // cabbages
      for (let i = 0; i < 4; i++) { if (r(i, 7) < .1) continue; const x = pad + ((i & 1) + .5 + (r(i, 1) - .5) * .5) * m / 2, y = pad + ((i >> 1) + .5 + (r(i, 2) - .5) * .5) * m / 4, q = m * (.13 + .06 * r(i, 3));
        g.fillStyle = 'rgba(34,28,14,.38)'; g.beginPath(); g.ellipse(x + q * .4, y + q * .3, q * 1.15, q * .72, 0, 0, 7); g.fill();
        // Loose leaves all round, a pale heart.
        for (let e = 0; e < 7; e++) { const a = e * .9 + r(i, 4) * 6, far = q * (.55 + .15 * r(e, i)); g.fillStyle = ['#56754a', '#6c8c58', '#7f9d69'][(e + i) % 3]; g.beginPath(); g.ellipse(x + Math.cos(a) * far, y + Math.sin(a) * far * .6 - q * .12, q * .5, q * .3, a, 0, 7); g.fill(); }
        g.fillStyle = '#9db884'; g.beginPath(); g.ellipse(x - q * .05, y - q * .22, q * .42, q * .3, 0, 0, 7); g.fill(); }
    } else {
      const [n, high, dark, pale, head] = STALKS[kind], list = []; for (let i = 0; i < n; i++) list.push([...at(i), i]); list.sort((p, q) => p[1] - q[1]);
      for (const [x, y, i] of list) { const h = m * high * (.65 + .6 * r(i, 3)), lean = (r(i, 4) - .35) * h * .55;
        g.lineWidth = Math.max(.7, m * .022); g.strokeStyle = dark; g.globalAlpha = .7; g.beginPath(); g.moveTo(x + g.lineWidth, y); g.lineTo(x + lean + g.lineWidth, y - h * .85); g.stroke();
        g.strokeStyle = pale; g.globalAlpha = .85; g.beginPath(); g.moveTo(x, y - h * .25); g.lineTo(x + lean, y - h); g.stroke();
        if (head && r(i, 5) < .6) { g.strokeStyle = head; g.globalAlpha = .95; g.lineWidth = Math.max(1, m * .042); g.beginPath(); g.moveTo(x + lean * .85, y - h * .85); g.lineTo(x + lean * 1.12, y - h * 1.12); g.stroke(); } }
    }
    tiles.set(id, t); stats.tiles++; return t;
  }
  // The other pictures of this size are made in spare moments, so that no pan or zoom waits for them.
  const later = f => typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 60);
  function prepare(size) {
    if (waiting) return; const list = [];
    for (let kind = 1; kind <= 8; kind++) for (let sort = 0; sort < SORTS; sort++) for (let turn = 0; turn < (kind === 7 ? TURNS : 1); turn++) if (!tiles.has(Math.round(size * 10) * 10000 + kind * 1000 + sort * 100 + turn)) list.push([kind, sort, turn]);
    if (!list.length) return; waiting = 1; const some = () => { const was = scale; scale = size; for (const q of list.splice(0, 3)) tile(...q); scale = was; if (list.length) later(some); else waiting = 0; }; later(some);
  }
  const sizeFor = at => SIZES.find(s => s >= at * .92) || SIZES.at(-1);
  // v: {sx, gy, dpr, strength, part: [x0, y0, x1, y1] on the screen, left/right/top/bottom: the same in game px}
  function draw(g, zoom, v) {
    if (!map || zoom < FROM || v.strength < .03) return stats.drawn = 0; scale = sizeFor(zoom * v.dpr); prepare(scale); const by = zoom / scale;
    const [x0, y0, x1, y1] = v.part, c = i => Math.floor(i / M), m = M * zoom, was = g.globalAlpha; let n = 0; g.globalAlpha = was * v.strength * Math.min(1, (zoom - FROM) / .15 + .3);
    for (let j = Math.max(0, c(v.top)); j <= Math.min(map.h - 1, c(v.bottom)); j++) for (let i = Math.max(0, c(v.left) - 1); i <= Math.min(map.w - 1, c(v.right) + 1); i++) {
      const q = (j * map.w + i) * 4, kind = map.d[q]; if (!kind || root.__FORT_GLACIS_V1__?.bare((i + .5) * M, (j + .5) * M)) continue;
      const X = v.sx(i * M), Y = v.gy((i + .5) * M, (j + .5) * M) - m / 4; if (X < x0 - m * 1.5 || X > x1 + m || Y < y0 - m || Y > y1 + m) continue;
      const t = tile(kind, Math.floor(hash(i, j) * SORTS), kind === 7 ? Math.round(map.d[q + 1] / 256 * TURNS) % TURNS : 0), p = t.pad * by;
      g.drawImage(t, X - p, Y - p, t.width * by, t.height * by); n++;
    }
    g.globalAlpha = was; return stats.drawn = n;
  }
  root.__CROP_DETAIL_V1__ = Object.freeze({ load, key, draw, stats: () => ({ ...stats, kept: tiles.size }), at: (x, y) => map ? map.d[(Math.floor(y / M) * map.w + Math.floor(x / M)) * 4] : -1 });
})(window);
