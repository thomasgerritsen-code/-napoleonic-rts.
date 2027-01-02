'use strict';
// What a battle leaves on the ground, and the ground itself from close by (iso view).
//   grain    - fine grass, or grit and clods on roads and ploughland, laid over the painted
//              ground when zoomed in; the colours of the ground say what grows where
//   crater   - a shot hole: thrown-out earth, a lip that catches the light, a dark pit
//   scorch   - the soot of a grenade
//   blood    - an uneven pool instead of a plain oval
//   earth    - a ball striking the ground: a column of soil and clods, eight pictures
//   fire     - a shell or grenade bursting: a ball of flame that turns to smoke, eight pictures
//   flame    - the tongue of fire at a gun's muzzle
//   plaque   - the morale of a regiment, a small framed gauge with its colours
// Each is painted once on a sheet and only copied after that: no cost per frame.
(function installFieldMarksV1(root) {
  if (root.__FIELD_MARKS_V1__ || typeof document === 'undefined') return;
  const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const dice = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const TAU = Math.PI * 2;
  // An uneven round: n points on an oval (flat = height over width), each a bit in or out.
  function blob(g, x, y, r, flat, rough, rnd, turn = 0, n = 13) {
    const p = Array.from({ length: n }, (_, i) => { const a = i / n * TAU, q = r * (1 - rough + rnd() * rough * 2), ex = Math.cos(a) * q, ey = Math.sin(a) * q * flat; return [x + ex * Math.cos(turn) - ey * Math.sin(turn), y + ex * Math.sin(turn) + ey * Math.cos(turn)]; });
    g.beginPath(); g.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
    for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
    g.closePath();
  }

  // ---- the ground from close by ----
  const GRAIN = 512; let grainSheet = null;
  function grainTile() {
    if (grainSheet) return grainSheet;
    const c = grainSheet = sheet(GRAIN, GRAIN), g = c.getContext('2d'), rnd = dice(71); g.lineCap = 'round';
    // Drawn again over each edge it crosses, so the tile repeats without a seam.
    const wrap = (x, y, m, f) => { for (const dx of x < m ? [0, GRAIN] : x > GRAIN - m ? [0, -GRAIN] : [0]) for (const dy of y < m ? [0, GRAIN] : y > GRAIN - m ? [0, -GRAIN] : [0]) f(x + dx, y + dy); };
    for (let i = 0; i < 90; i++) { const r = 14 + rnd() * 34, dark = rnd() < .55, a = .05 + rnd() * .06; wrap(rnd() * GRAIN, rnd() * GRAIN, 50, (x, y) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, dark ? `rgba(24,26,8,${a})` : `rgba(255,244,196,${a})`); q.addColorStop(1, dark ? 'rgba(24,26,8,0)' : 'rgba(255,244,196,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }); }
    // Turf: some thousands of short blades standing in clumps, thick here and thin there. All blades of one
    // colour go in one stroke, from the shade at the foot to the tips in the sun: the sheet is made at once.
    const waves = (x, y) => Math.sin((x * 3 + y * 2) / GRAIN * TAU) + Math.sin((x * 2 - y * 5) / GRAIN * TAU + 1.3) + Math.sin((x * 7 + y * 4) / GRAIN * TAU + 4) * .7;
    for (const [colour, width, n, lift, far] of [['rgba(20,30,8,.2)', 1.4, 2300, 0, 1], ['rgba(44,62,14,.3)', 1.2, 2600, 1, 1.15], ['rgba(128,146,48,.34)', 1, 2400, 1.5, 1.1], ['rgba(220,222,132,.36)', .9, 1700, 2, 1], ['rgba(255,248,196,.34)', .8, 650, 2.5, .9]]) {
      g.strokeStyle = colour; g.lineWidth = width; g.beginPath();
      for (let i = 0; i < n; i++) {
        const X = rnd() * GRAIN, Y = rnd() * GRAIN, thick = (waves(X, Y) + 2.7) / 5.4; if (rnd() > .25 + thick) continue;
        const h = (2.6 + rnd() * 4.6) * (.7 + thick * .6) * far, lean = (rnd() - .38) * h * .8;
        wrap(X, Y - lift, 12, (x, y) => { g.moveTo(x, y); g.quadraticCurveTo(x, y - h * .6, x + lean, y - h); });
      }
      g.stroke();
    }
    for (let i = 0; i < 2600; i++) { const s = .5 + rnd() * 1.1; g.fillStyle = rnd() < .5 ? `rgba(20,18,6,${.1 + rnd() * .16})` : `rgba(255,248,214,${.1 + rnd() * .16})`; g.fillRect(rnd() * (GRAIN - 2), rnd() * (GRAIN - 2), s, s * .8); }
    return c;
  }
  // Bare earth: small stones with a lit and a shaded side, crumbs, short cracks.
  let gritSheet = null;
  function gritTile() {
    if (gritSheet) return gritSheet;
    const c = gritSheet = sheet(GRAIN, GRAIN), g = c.getContext('2d'), rnd = dice(1812), at = () => 6 + rnd() * (GRAIN - 12);
    for (let i = 0; i < 2600; i++) { const s = .5 + rnd() * 1.3; g.fillStyle = rnd() < .55 ? `rgba(40,26,12,${.1 + rnd() * .2})` : `rgba(255,240,206,${.1 + rnd() * .2})`; g.fillRect(at(), at(), s * 1.4, s * .8); }
    for (let i = 0; i < 260; i++) { const x = at(), y = at(), s = 1 + rnd() * 2, a = .22 + rnd() * .3; g.fillStyle = `rgba(30,20,10,${a})`; g.beginPath(); g.ellipse(x + s * .5, y + s * .4, s * 1.2, s * .6, 0, 0, TAU); g.fill(); g.fillStyle = `rgba(${196 + rnd() * 40 | 0},${178 + rnd() * 30 | 0},${142 + rnd() * 30 | 0},${a + .1})`; g.beginPath(); g.ellipse(x, y, s, s * .62, 0, 0, TAU); g.fill(); }
    return c;
  }
  // From the painted map: [where grass grows, where the earth is bare] as see-through masks a
  // quarter its size (water is neither, nor is the pale foam of the surf). null when the browser will not let the picture be read.
  function covers(img) {
    try {
      const w = Math.round(img.width / 4), h = Math.round(img.height / 4), out = [sheet(w, h), sheet(w, h)], cs = out.map(c => c.getContext('2d')), clamp = v => Math.max(0, Math.min(1, v));
      cs[0].drawImage(img, 0, 0, w, h); const grass = cs[0].getImageData(0, 0, w, h), bare = cs[1].createImageData(w, h), G = grass.data, B = bare.data;
      for (let i = 0; i < G.length; i += 4) { const r = G[i], gr = G[i + 1], b = G[i + 2], k = (r - gr) / (r + gr + 1), dry = (b - r) / (b + r + 1) < -.015; G[i + 3] = dry ? 255 * clamp((.045 - k) / .05) * clamp((165 - b) / 25) : 0; B[i + 3] = dry ? 255 * clamp((k - .045) / .04) : 0; }
      cs[0].putImageData(grass, 0, 0); cs[1].putImageData(bare, 0, 0); return out;
    } catch (_) { return null; }
  }
  // Over the whole baked ground (g in screen points at dpr to the pixel); ox, oy: where the
  // world's corner lies; lay(g, mask) draws a mask over the map just as the ground was drawn;
  // part: the piece of the picture that is wanted (device pixels).
  let sieve = null;
  function grain(g, ox, oy, zoom, w, h, alpha, masks, lay, dpr, part) {
    if (alpha <= .02 || !masks) return;
    sieve ||= sheet(1, 1); const W = part.w, H = part.h; if (sieve.width < W || sieve.height < H) { sieve.width = Math.max(W, sieve.width); sieve.height = Math.max(H, sieve.height); }
    const s = sieve.getContext('2d'), old = g.globalAlpha; s.save(); s.setTransform(1, 0, 0, 1, 0, 0); s.beginPath(); s.rect(0, 0, W, H); s.clip();
    masks.forEach((mask, i) => {
      s.setTransform(dpr, 0, 0, dpr, -part.x, -part.y); s.globalCompositeOperation = 'source-over'; s.clearRect(0, 0, w, h); strew(s, i ? gritTile() : grainTile(), ox, oy, zoom, w, h);
      s.globalCompositeOperation = 'destination-in'; lay(s, mask); g.globalAlpha = alpha; g.drawImage(sieve, 0, 0, W, H, part.x / dpr, part.y / dpr, W / dpr, H / dpr);
    });
    s.restore(); g.globalAlpha = old;
  }
  // Close by the blades do not grow with the zoom: they would become fat loose dashes, and soft ones.
  function strew(g, tile, ox, oy, zoom, w, h) {
    const p = g.createPattern(tile, 'repeat'), k = Math.max(.62, Math.min(.8, zoom * .72)), size = GRAIN * k, mod = v => ((v % size) + size) % size - size;
    p.setTransform(new DOMMatrix([k, 0, 0, k, mod(ox), mod(oy)]));
    g.fillStyle = p; g.fillRect(0, 0, w, h);
  }

  // ---- shot holes and soot ----
  const CW = 192, CH = 112, KINDS = 6; let craterSheet = null;
  // A hole as a small landscape: a pit, the earth heaped round it and thrown out in tongues, lit by the sun from the upper left.
  function hole(R, rnd) {
    const c = sheet(CW, CH), g = c.getContext('2d'), out = g.createImageData(CW, CH), D = out.data, N = 64, rough = Array.from({ length: N * N }, rnd);
    const at = (x, y) => rough[(y & N - 1) * N + (x & N - 1)], noise = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y; return (at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v; };
    const w = Array.from({ length: 5 }, (_, i) => [i + 2, rnd() * TAU, .05 / (1 + i * .35)]), t = Array.from({ length: 13 }, () => [rnd() * TAU, .1 + rnd() * .16, .5 + rnd() * .85]);
    // What only hangs on the direction is worked out once for every way out.
    const WAYS = 512, edges = new Float32Array(WAYS), fars = new Float32Array(WAYS);
    for (let i = 0; i < WAYS; i++) {
      const a = i / WAYS * TAU - Math.PI; let edge = .62, far = .28; for (const [n, p, s] of w) edge += Math.sin(a * n + p) * s;
      for (const [b, wide, long] of t) { const off = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); if (off < wide) far = Math.max(far, long * (1 - off / wide)); }
      edges[i] = edge; fars[i] = far;
    }
    const H = new Float32Array(CW * CH), A = new Float32Array(CW * CH);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const gx = (x - CW / 2) / R, gy = (y - CH / 2) / (R * .56), way = Math.floor((Math.atan2(gy, gx) + Math.PI) / TAU * WAYS) % WAYS, edge = edges[way], far = fars[way], r = Math.sqrt(gx * gx + gy * gy), q = r / edge;
      if (r - edge >= far) continue;
      const n = noise(x * .16, y * .28) * .6 + noise(x * .42 + 9, y * .74) * .4;
      const over = (r - edge) / far;
      H[y * CW + x] = (-.34 * Math.exp(-((q / .62) ** 2)) + .17 * Math.exp(-(((q - 1.02) / .34) ** 2))) + (n - .5) * .085;
      A[y * CW + x] = over <= 0 ? 1 : Math.max(0, Math.min(1, (1 - over) * 1.25 - (1 - n) * .8));
    }
    for (let y = 1; y < CH - 1; y++) for (let x = 1; x < CW - 1; x++) {
      const i = y * CW + x; if (A[i] <= 0) continue; const h = H[i], dx = (H[i + 1] - H[i - 1]) * R * .5, dy = (H[i + CW] - H[i - CW]) * R * .5 * .56;
      // Slopes that face the sun are light; the deeper, the darker and damper.
      const sun = Math.max(.45, Math.min(1.32, .92 + dx * .5 + dy * .6)), deep = Math.max(.4, 1 + Math.min(0, h) * 2), n = noise(x * .5 + 31, y * .8 + 7) * .22 + .89, l = sun * deep * n;
      D[i * 4] = 112 * l; D[i * 4 + 1] = 85 * l; D[i * 4 + 2] = 55 * l; D[i * 4 + 3] = 242 * A[i] * A[i] * (3 - 2 * A[i]);
    }
    g.putImageData(out, 0, 0); return c;
  }
  function craters() {
    if (craterSheet) return craterSheet;
    const c = craterSheet = sheet(CW * KINDS, CH * 2), g = c.getContext('2d'), rnd = dice(1809);
    for (let i = 0; i < KINDS; i++) {
      const x = CW * i + CW / 2, y = CH / 2, R = 44;
      g.save(); g.beginPath(); g.rect(CW * i, 0, CW, CH); g.clip();
      g.drawImage(hole(R, rnd), CW * i, 0);
      for (let k = 0; k < 26; k++) { const a = rnd() * TAU, r = R * (.62 + rnd() * .85), px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * .56, s = 1 + rnd() * 2.3; g.fillStyle = 'rgba(20,13,7,.45)'; g.beginPath(); g.ellipse(px + s * .5, py + s * .4, s, s * .6, 0, 0, TAU); g.fill(); g.fillStyle = rnd() < .5 ? '#7b5f3e' : '#5b442b'; g.beginPath(); g.ellipse(px, py, s, s * .75, 0, 0, TAU); g.fill(); }
      g.restore(); g.save(); g.beginPath(); g.rect(CW * i, CH, CW, CH); g.clip();
      const Y = CH * 1.5; for (let k = 0; k < 16; k++) { const a = rnd() * TAU, d = R * (.2 + rnd() * .55), r = R * (.16 + rnd() * .24); g.fillStyle = `rgba(24,18,13,${.07 + rnd() * .1})`; blob(g, x + Math.cos(a) * d, Y + Math.sin(a) * d * .55, r, .55, .22, rnd); g.fill(); }
      const soot = g.createRadialGradient(x, 0, 0, x, 0, R); soot.addColorStop(0, 'rgba(22,17,12,.6)'); soot.addColorStop(.5, 'rgba(26,20,14,.32)'); soot.addColorStop(1, 'rgba(26,20,14,0)');
      g.translate(0, Y); g.scale(1, .55); g.fillStyle = soot; g.fillRect(x - R, -R, 2 * R, 2 * R); g.restore();
    }
    return c;
  }
  const mark = (g, row, x, y, r, alpha, seed) => { const k = r / 44, i = Math.abs(Math.floor(seed * 997)) % KINDS, old = g.globalAlpha; g.globalAlpha = old * alpha; g.drawImage(craters(), i * CW, row * CH, CW, CH, x - CW / 2 * k, y - CH / 2 * k, CW * k, CH * k); g.globalAlpha = old; };

  // ---- bursts: eight pictures each, foot in the middle of the lower edge less FOOT ----
  const FW = 160, FH = 200, FOOT = 40, STEPS = 8; let burstSheet = null, flameSheet = null;
  function bursts() {
    if (burstSheet) return burstSheet;
    const c = burstSheet = sheet(FW * STEPS, FH * 2), g = c.getContext('2d');
    const soft = (x, y, r, rgb, a, flat = 1) => { if (a <= .01 || r < 1) return; g.save(); g.translate(x, y); g.scale(1, flat); const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(.55, `rgba(${rgb},${a * .55})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); };
    for (let f = 0; f < STEPS; f++) {
      const t = (f + .6) / STEPS, X = FW * f + FW / 2, Y = FH - FOOT, fade = 1 - t * t;
      g.save(); g.beginPath(); g.rect(FW * f, 0, FW, FH); g.clip();
      // Soil: a dark spout, wider and thinner as it falls back, and clods on their own arcs.
      let rnd = dice(88);
      for (let i = 0; i < 26; i++) { const up = rnd(), out = (rnd() - .5) * (1.5 - up), v = 60 + up * 95, h = v * 2.6 * t * (1.05 - t), r = (7 + rnd() * 13) * (.6 + t); soft(X + out * 62 * Math.sqrt(t), Y - Math.max(0, h), r, rnd() < .5 ? '92,70,45' : '120,96,64', .5 * fade); }
      soft(X, Y, 52 * (.5 + t * .7), '128,106,76', .5 * fade, .42);
      for (let i = 0; i < 30; i++) { const a = rnd() * TAU, out = (12 + rnd() * 58) * t, v = 40 + rnd() * 130, h = v * 2.8 * t * (1 - t), s = 1.4 + rnd() * 3.2, x = X + Math.cos(a) * out, y = Y + Math.sin(a) * out * .5 - h; g.globalAlpha = Math.min(1, 2.2 * (1 - t)); g.fillStyle = rnd() < .5 ? '#3c2a19' : '#5d4529'; g.beginPath(); g.ellipse(x, y, s, s * .8, a, 0, TAU); g.fill(); g.globalAlpha = 1; }
      g.restore(); g.save(); g.beginPath(); g.rect(FW * f, FH, FW, FH); g.clip();
      // Fire: a white heart, orange lobes, then soot and sparks.
      const Q = Y + FH; rnd = dice(99); const hot = Math.max(0, 1 - t * 1.75), open = .35 + .65 * Math.sqrt(t);
      soft(X, Q, 66 * open, '255,176,84', .55 * hot, .45);
      for (let i = 0; i < 16; i++) { const a = rnd() * TAU, d = rnd() * 34 * open, y = Q - 14 - rnd() * 26 * open - t * 26; soft(X + Math.cos(a) * d, y + Math.sin(a) * d * .7, (12 + rnd() * 14) * open, '58,50,44', .55 * Math.min(1, t * 2.4) * fade); }
      for (let i = 0; i < 14; i++) { const a = rnd() * TAU, d = rnd() * 27 * open, r = (10 + rnd() * 15) * open; soft(X + Math.cos(a) * d, Q - 18 - 14 * t + Math.sin(a) * d * .75, r, rnd() < .5 ? '255,138,40' : '255,196,92', .8 * hot); }
      soft(X, Q - 18, 26 * open, '255,250,226', Math.max(0, 1 - t * 2.6));
      for (let i = 0; i < 22; i++) { const a = rnd() * TAU, d = (18 + rnd() * 58) * Math.sqrt(t), h = (20 + rnd() * 70) * 2.4 * t * (1.1 - t), x = X + Math.cos(a) * d, y = Q - 12 + Math.sin(a) * d * .5 - h; g.strokeStyle = `rgba(255,${160 + rnd() * 80 | 0},90,${.95 * Math.max(0, 1 - t * 1.2)})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(a) * 6, y - Math.sin(a) * 3 + 5 * (1 - t)); g.stroke(); }
      g.restore();
    }
    return c;
  }
  // t runs 0..1 over the burst; m: pixels to a metre on the screen, size in metres across.
  const burst = (g, row, x, y, m, size, t, seed) => { const f = Math.min(STEPS - 1, Math.max(0, Math.floor(t * STEPS))), k = m * size / FW, flip = seed > .5 ? -1 : 1; g.save(); g.translate(x, y); g.scale(flip, 1); g.drawImage(bursts(), f * FW, row * FH, FW, FH, -FW / 2 * k, -(FH - FOOT) * k, FW * k, FH * k); g.restore(); };
  // The flame of a gun (dx, dy: the way it points on the screen, length 1 = level ground across).
  function flame(g, x, y, dx, dy, length, alpha) {
    if (!flameSheet) {
      const c = flameSheet = sheet(192, 96), h = c.getContext('2d'), rnd = dice(1805); h.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 34; i++) { const u = rnd(), px = 18 + u * 140, py = 48 + (rnd() - .5) * 44 * u, r = 9 + (1 - Math.abs(u - .35)) * 15, q = h.createRadialGradient(px, py, 0, px, py, r), a = .5 * (1 - u * .75); q.addColorStop(0, `rgba(255,${210 - u * 110 | 0},${130 - u * 100 | 0},${a})`); q.addColorStop(1, 'rgba(255,90,20,0)'); h.fillStyle = q; h.fillRect(px - r, py - r, 2 * r, 2 * r); }
      const q = h.createRadialGradient(26, 48, 0, 26, 48, 34); q.addColorStop(0, 'rgba(255,252,232,1)'); q.addColorStop(1, 'rgba(255,220,140,0)'); h.fillStyle = q; h.fillRect(0, 10, 70, 76);
    }
    const old = g.globalAlpha, k = length / 192, stretch = Math.hypot(dx, dy); g.save(); g.globalAlpha = old * alpha; g.translate(x, y); g.rotate(Math.atan2(dy, dx)); g.drawImage(flameSheet, -14 * k, -48 * k, 192 * k * stretch, 96 * k); g.restore();
  }

  // One pool on a cell of the caller's sheet: the wet edge (row 0) or its dark middle (row 1).
  function blood(g, x, y, r, turn, dark, seed) {
    const rnd = dice(seed * 31 + (dark ? 7 : 1)); g.fillStyle = dark ? 'rgb(43,7,5)' : 'rgb(88,20,15)';
    // Laid in thin coats, so that the edge soaks away into the ground.
    const old = g.globalAlpha; g.globalAlpha = .34; for (let k = 0; k < 5; k++) { blob(g, x, y, r * (.86 - k * .07), .46, .16, rnd, turn, 11); g.fill(); } g.globalAlpha = old;
    if (dark) return;
    for (let i = 0; i < 6; i++) { const a = rnd() * TAU, q = r * (.72 + rnd() * .22), s = 1 + rnd() * 2.2; g.beginPath(); g.ellipse(x + Math.cos(a) * q, y + Math.sin(a) * q * .55, s, s * .6, 0, 0, TAU); g.fill(); }
  }

  // ---- a regiment's morale ----
  function plaque(g, x, y, w, h, share, side) {
    const L = Math.round(x - w / 2), T = Math.round(y), W = Math.round(w), flag = 9;
    g.fillStyle = 'rgba(10,8,5,.45)'; g.fillRect(L - flag - 3, T - 1, W + flag + 6, h + 4);
    g.fillStyle = '#c8a45c'; g.fillRect(L - flag - 3, T - 2, W + flag + 5, h + 4);
    g.fillStyle = '#141b2d'; g.fillRect(L - flag - 2, T - 1, W + flag + 3, h + 2);
    const N = root.__NATIONS_V1__;
    if (N && !N.usual) N.flag(g, side, L - flag - 1, T, 9, h);   // the two countries that play (nations-v1.js)
    else if (side === 'france') { g.fillStyle = '#3f61b5'; g.fillRect(L - flag - 1, T, 3, h); g.fillStyle = '#f4ecd9'; g.fillRect(L - flag + 2, T, 3, h); g.fillStyle = '#b03a2e'; g.fillRect(L - flag + 5, T, 3, h); }
    else { g.fillStyle = '#b8342a'; g.fillRect(L - flag - 1, T, 9, h); g.fillStyle = '#f4ecd9'; g.fillRect(L - flag + 2, T, 2, h); g.fillRect(L - flag - 1, T + (h >> 1), 9, 1); }
    const f = Math.max(0, Math.min(1, share)), n = Math.round((W - 1) * f), hue = 8 + f * 82;
    g.fillStyle = `hsl(${hue},${62 - f * 12}%,${40 + f * 4}%)`; g.fillRect(L, T, n, h); g.fillStyle = 'rgba(255,246,210,.28)'; g.fillRect(L, T, n, Math.max(1, h >> 1));
  }
  root.__FIELD_MARKS_V1__ = Object.freeze({ version: '1.2', warm: () => { craters(); }, grain, covers, crater: (g, x, y, r, a, seed) => mark(g, 0, x, y, r, a, seed), scorch: (g, x, y, r, a, seed) => mark(g, 1, x, y, r, a, seed), blood, plaque, flame,
    earth: (g, x, y, m, size, t, seed) => burst(g, 0, x, y, m, size, t, seed), fire: (g, x, y, m, size, t, seed) => burst(g, 1, x, y, m, size, t, seed) });
})(window);
