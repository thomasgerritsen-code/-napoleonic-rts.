'use strict';
// Winter in the iso view: snow lying on roofs, yards, fences and hay, and the ice on the river.
// The snow pictures (scripts/render-iso-snow.py) cover the art exactly; each is fetched only when
// winter comes and the building it belongs to is on screen. Drawing only.
(function installSnowCover(root) {
  if (!root.NRTS_CONFIG?.seasons || root.__SNOW_COVER_V1__) return;
  const DIR = 'graphics-lab/assets/iso/snow/', REV = '?v=5', known = new WeakMap(), files = new Map();
  let loads = 0, draws = 0;
  // The art `image` is covered by the snow picture `name`.
  function register(image, name) { if (image) known.set(image, name); }
  // A worn or weathered copy wears the same snow as the art it was made from.
  function link(copy, image) { if (copy && copy !== image && known.has(image) && !known.has(copy)) known.set(copy, known.get(image)); }
  // A battered copy: snow only on what still stands of it.
  function mask(copy, image) { if (known.has(image) && !known.has(copy)) known.set(copy, { of: image, copy, made: null }); }
  // Forts are painted by the game itself, so no snow picture fits them: theirs is made from the drawing.
  // Turf turns white, and whatever looks up to the sky wears a cap; as `ground` all of it is covered.
  // Until it is ready the snow of the drawing it replaces will do.
  function frost(image, { ground = false, cap = 4, tiles = false, earth = false, join = earth, roofs = null, old = null } = {}) {
    if (!image || known.has(image)) return;
    const before = old && known.get(old); known.set(image, { frost: true, ground, cap, tiles, earth, join, roofs, made: null, before: before?.made || before?.before || null });
  }
  const jobs = []; let working = false, frosted = 0;
  function start(name, image) {
    name.asked = true; const size = image.width * image.height, k = size > 7e5 ? 0.5 : 1, c = document.createElement('canvas'); c.width = Math.max(1, Math.round(image.width * k)); c.height = Math.max(1, Math.round(image.height * k));
    jobs.push({ name, image, c, k, row: 0 }); if (!working) { working = true; setTimeout(work, 0); }
  }
  // A few milliseconds at a time.
  function work() {
    const end = performance.now() + 5;
    while (jobs.length && performance.now() < end) {
      const j = jobs[0], { c, name } = j;
      try {
        if (!j.data) { const g = j.g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(j.image, 0, 0, c.width, c.height); j.data = g.getImageData(0, 0, c.width, c.height); j.open = new Int16Array(c.width).fill(99); if (performance.now() > end) break; }
        whiten(j, end); if (j.row < c.height) break;
        j.g.putImageData(j.data, 0, 0); if (name.join) closed(j.g, c); name.made = c; name.before = null; frosted++;
      } catch (_) { name.failed = true; }
      jobs.shift();
    }
    if (jobs.length) setTimeout(work, 12); else working = false;
  }
  // A fort is cut in pieces: its snow reaches a hair over the cut, or the turf shows as a green line in every joint.
  function closed(g, c) {
    const was = document.createElement('canvas'); was.width = c.width; was.height = c.height; was.getContext('2d').drawImage(c, 0, 0);
    g.globalCompositeOperation = 'destination-over'; for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) g.drawImage(was, x, y); g.globalCompositeOperation = 'source-over';
  }
  function whiten(j, end) {
    const { data } = j.data, W = j.c.width, H = j.c.height, { ground, tiles, earth, roofs } = j.name, part = v => v < 0 ? 0 : v > 1 ? 1 : v, cap = j.name.cap * j.k, open = j.open;
    for (; j.row < H; j.row++) {
      if (!(j.row & 7) && performance.now() > end) return;
      // Roofs by their place in the picture: thatch has the colour of any timber beside it.
      const Y = j.row / j.k, here = roofs?.filter(q => Y >= q[1] && Y < q[1] + q[3]).map(q => [q[0] * j.k, (q[0] + q[2]) * j.k]), lies = x => { for (const q of here) if (x >= q[0] && x < q[1]) return 0.9; return 0; };
      for (let x = 0, i = j.row * W * 4; x < W; x++, i += 4) {
        const a = data[i + 3]; if (a < (earth ? 12 : 90) && !ground) { open[x] = 0; data[i + 3] = 0; continue; } if (!a) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2], light = (r * 0.3 + g * 0.55 + b * 0.15) / 255, under = open[x]++; if (open[x] > 200) open[x] = 200;
        const green = part((g - Math.max(r, b)) / Math.max(12, g) * 13), slate = 0.72 * part((b - r + 8) / 12) * part((r * 1.9 - b) / 20) * part((light - 0.16) * 9) * part((0.86 - light) * 5), roof = tiles ? 0.8 * part((r - b * 1.45) / 25) * part((r * 0.68 - g) / 12) : 0,
          // Trodden earth and boards are warmer than any stone beside them, turf in the shade is olive.
          path = earth ? Math.max(0.88 * part((r - b - 53) / 14) * part((g - r * 0.66) / 12), 0.92 * part((g - b - 14) / 14) * part((g - r * 0.92) / 6)) : 0, edge = under < cap ? 0.95 : under < cap * 1.8 ? 0.45 : 0;
        // Where the turf of a fort fades out into the field the snow is thicker than the turf, or its rim stays green.
        const w = ground ? 0.86 + 0.1 * Math.max(green, 1 - a / 255) : Math.max(green * 0.95, roofs ? Math.max(slate * 1.25, lies(x)) : slate, roof, path, edge), s = ground ? 0.66 + light * 0.62 : 0.74 + light * 0.36;
        data[i] = Math.min(255, 226 * s); data[i + 1] = Math.min(255, 235 * s); data[i + 2] = Math.min(255, 243 * s); data[i + 3] = (earth || ground ? Math.min(255, a * (ground ? 3 : 2)) : a) * w;
      }
    }
  }
  // How thick it lies. A fort is many drawings that overlap at the joints, so its snow closes sooner.
  const depth = (image, snow) => Math.min(1, snow * (known.get(image)?.frost ? 1.8 : 1.15));
  // For what is laid on the ground without the painter of the view: its snow over it.
  function lay(g, image, ...at) {
    const snow = root.__SEASONS_V1__?.state()?.snow || 0; if (snow <= 0.02) return;
    const white = over(image); if (!white) return;
    const alpha = g.globalAlpha; g.globalAlpha = alpha * depth(image, snow); g.drawImage(white, ...at); g.globalAlpha = alpha;
  }
  function over(image) {
    const name = known.get(image); if (!name) return null;
    if (name.frost) { if (!name.asked) start(name, image); const white = name.made || name.before; if (white) draws++; return white; }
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
  root.__SNOW_COVER_V1__ = Object.freeze({ version: '1.0', register, link, mask, source: image => known.get(image) || null, frost, lay, depth, over, args, ice,
    stats: () => ({ loads, draws, frosted, waiting: jobs.length, ready: [...files.values()].filter(f => f.image).length, failed: [...files].filter(([, f]) => f.failed).map(([n]) => n) }) });
})(window);
