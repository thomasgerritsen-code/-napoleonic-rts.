'use strict';
// Winter in the iso view: snow lying on roofs, yards, fences and hay, and the ice on the river.
// The snow pictures (scripts/render-iso-snow.py) cover the art exactly; each is fetched only when
// winter comes and the building it belongs to is on screen. Drawing only.
(function installSnowCover(root) {
  if (!root.NRTS_CONFIG?.seasons || root.__SNOW_COVER_V1__) return;
  const DIR = 'graphics-lab/assets/iso/snow/', REV = '?v=2', known = new WeakMap(), files = new Map();
  let loads = 0, draws = 0;
  // The art `image` is covered by the snow picture `name`.
  function register(image, name) { if (image) known.set(image, name); }
  // A worn or weathered copy wears the same snow as the art it was made from.
  function link(copy, image) { if (copy && copy !== image && known.has(image) && !known.has(copy)) known.set(copy, known.get(image)); }
  // A battered copy: snow only on what still stands of it.
  function mask(copy, image) { if (known.has(image) && !known.has(copy)) known.set(copy, { of: image, copy, made: null }); }
  function over(image) {
    const name = known.get(image); if (!name) return null;
    if (name.of) {
      if (name.made) return name.made;
      const snow = over(name.of); if (!snow) return null;
      const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = c.getContext('2d');
      g.drawImage(snow, 0, 0, c.width, c.height); g.globalCompositeOperation = 'destination-in'; g.drawImage(image, 0, 0); return name.made = c;
    }
    let f = files.get(name);
    if (!f) {
      f = { image: null }; files.set(name, f); loads++;
      const im = new Image(); im.decoding = 'async';
      im.onload = () => { f.image = im; }; im.onerror = () => { f.failed = true; };
      im.src = DIR + name + '.webp' + REV;
    }
    if (f.image) draws++;
    return f.image;
  }
  // The same drawImage arguments for the snow picture, whatever its size.
  function args(snow, image, a) {
    if (a.length !== 8) return a;
    const kx = snow.width / image.width, ky = snow.height / image.height;
    return [a[0] * kx, a[1] * ky, a[2] * kx, a[3] * ky, a[4], a[5], a[6], a[7]];
  }

  // The ice, laid into the ground picture. It grows from both banks until it meets.
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  function ice(g, { sx, gy, zoom, W, H, cover }) {
    const R = root.__RIVER_GEOMETRY_V296__, half = typeof RIVER_NAV_HALF_WIDTH_V067 === 'number' ? RIVER_NAV_HALF_WIDTH_V067 * .62 : 0;
    if (!R || !half || !(cover > 0)) return 0;
    const P = R.samples, row = [], edge = 120;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], Y = gy(p.x, p.y); if (Y < -edge || Y > H + edge) continue;
      const X = sx(p.x); if (X < -half * zoom - edge || X > W + half * zoom + edge) continue;
      const t = R.tangentAt(p.y); row.push({ p, i, n: { x: t.y, y: -t.x }, t });
    }
    if (row.length < 2) return 0;
    const at = (q, u) => { const x = q.p.x + q.n.x * u, y = q.p.y + q.n.y * u; return [sx(x), gy(x, y)]; };
    const wobble = q => 3 * Math.sin(q.p.y * .021) + 2 * Math.sin(q.p.y * .057 + 1);
    const band = (a, b, paint) => {
      g.beginPath();
      row.forEach((q, k) => { const c = at(q, a(q)); if (k) g.lineTo(...c); else g.moveTo(...c); });
      for (let k = row.length - 1; k >= 0; k--) g.lineTo(...at(row[k], b(row[k])));
      g.closePath(); g.fillStyle = paint; g.fill();
    };
    g.save(); g.globalCompositeOperation = 'source-over';
    const open = Math.max(0, 1 - cover * 1.05);
    for (const s of open > 0 ? [-1, 1] : [0]) {
      const outer = q => (s || -1) * (half + wobble(q)), inner = q => s ? s * open * (half + wobble(q)) : half + wobble(q);
      g.globalAlpha = 1;
      band(outer, inner, '#b7cbd6');
      // Clear dark ice midstream, white frozen snow along the banks.
      g.globalAlpha = .55; band(outer, q => s ? s * Math.max(open, .72) * half : -.72 * half, '#eef4f7');
      if (!s) { band(q => .72 * half, inner, '#eef4f7'); g.globalAlpha = .35; band(q => -.3 * half + wobble(q) * 2, q => .3 * half + wobble(q) * 2, '#9db7c6'); }
    }
    if (zoom > .35) {
      // Drifts of snow blown over it, and cracks. Fixed to the river, so they stay put.
      g.lineCap = 'round';
      for (const q of row) {
        const a = hash(q.i, 3), b = hash(q.i, 4), c = hash(q.i, 5), free = open * half + 6;
        if (a < .5) {
          const u = (b * 2 - 1) * half * .8; if (Math.abs(u) < free) continue;
          const [X, Y] = at(q, u), r = (5 + c * 13) * zoom;
          g.globalAlpha = (.35 + c * .35) * cover; g.fillStyle = '#f7fafb'; g.beginPath(); g.ellipse(X, Y, r * 1.7, r * .5, (c - .5) * .5, 0, 7); g.fill();
        } else if (a > .8 && cover > .8) {
          let u = (b * 2 - 1) * half * .7, along = 0;
          g.globalAlpha = .5; g.strokeStyle = c > .5 ? '#eaf2f6' : '#7f9cad'; g.lineWidth = Math.max(.7, 1.1 * zoom); g.beginPath(); g.moveTo(...at(q, u));
          for (let k = 1; k <= 4; k++) { u += (hash(q.i, 10 + k) - .5) * 26; along += 6 + hash(q.i, 20 + k) * 9; const x = q.p.x + q.n.x * u + q.t.x * along, y = q.p.y + q.n.y * u + q.t.y * along; g.lineTo(sx(x), gy(x, y)); }
          g.stroke();
        }
      }
    }
    g.restore(); return row.length;
  }
  root.__SNOW_COVER_V1__ = Object.freeze({ version: '1.0', register, link, mask, over, args, ice,
    stats: () => ({ loads, draws, ready: [...files.values()].filter(f => f.image).length, failed: [...files].filter(([, f]) => f.failed).map(([n]) => n) }) });
})(window);
