'use strict';
// ---------- Living ground v1 ----------
// What happens on the grass of the iso view: tall tufts and reeds bend as the wind goes over them, and
// where troops march the grass is trodden to straw, or to mud when the ground is soaked. Drawing only:
// it reads where the men it is shown stand and never touches a unit or the dice of the game.
(function installLivingGround(root) {
  if (root.__LIVING_GROUND_V1__) return;
  const SQ = .5, LIFT = .866, CELL = 50, WEAR = 20, STEP = 24, FADE_EVERY = 25;
  const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

  // ---- trodden ground: one see-through picture of the whole map, a few points a frame ----
  let cv = null, g = null, q = .25, pad = 0, wear = null, cols = 0, box = null, fadedAt = 0, last = 0, dabs = [], wetNow = 0, made = 0;
  const at = new WeakMap();
  function reset() { if (cv) cv.width = cv.height = 0; cv = g = wear = box = null; dabs = []; tufts.clear(); fadedAt = last = 0; }
  function sheet(mobile, maxLift) {
    q = mobile ? .16 : .25; pad = Math.ceil(maxLift) + 20; cols = Math.ceil(WORLD.width / WEAR);
    cv = document.createElement('canvas'); cv.width = Math.ceil(WORLD.width * q); cv.height = Math.ceil((WORLD.height * SQ + pad) * q); g = cv.getContext('2d');
    wear = new Uint8Array(cols * Math.ceil(WORLD.height / WEAR)); box = null;
  }
  // A man, horse or gun in view, once a frame; a mark after every pace or so, never for a jump.
  function tread(u, height) {
    const p = at.get(u); if (!p) { at.set(u, { x: u.x, y: u.y }); return; }
    const dx = u.x - p.x, dy = u.y - p.y, d = dx * dx + dy * dy; if (d < STEP * STEP) return;
    p.x = u.x; p.y = u.y; if (d > 130 * 130) return;
    const heavy = u.type === 'artillery' ? 1.7 : u.type === 'cavalry' ? 1.35 : 1;
    dabs.push(u.x, u.y * SQ - height(u.x, u.y) * LIFT, heavy);
    if (wear) { const i = (u.y / WEAR | 0) * cols + (u.x / WEAR | 0); wear[i] = Math.min(255, wear[i] + 9 * heavy); }
  }
  function trodden(V, wet, now) {
    if (now < last - 1) reset(); last = now;
    if (dabs.length) {
      if (!cv) sheet(V.mobile, V.maxLift);
      // One path for all of this frame's steps: broken dabs, not discs.
      g.fillStyle = wet > .35 ? '#4d3c26' : '#8d7646'; g.globalAlpha = wet > .35 ? .3 : .24; g.beginPath();
      for (let i = 0; i < dabs.length; i += 3) for (let n = 0; n < 3; n++) {
        const a = hash(made, n) * 6.28, r = hash(n, made) * 11, x = (dabs[i] + Math.cos(a) * r) * q, y = (dabs[i + 1] + pad + Math.sin(a) * r * SQ) * q, s = (3.5 + hash(made + n, 5) * 6) * dabs[i + 2] * q; made = (made + 1) % 9973;
        g.moveTo(x + s, y); g.ellipse(x, y, s, s * .55, 0, 0, 7);
        if (!box) box = [x, y, x, y]; box[0] = Math.min(box[0], x - 6); box[1] = Math.min(box[1], y - 6); box[2] = Math.max(box[2], x + 6); box[3] = Math.max(box[3], y + 6);
      }
      g.fill(); g.globalAlpha = 1; dabs.length = 0;
    }
    if (!box) return 0;
    if (now - fadedAt > FADE_EVERY) {       // the grass gets up again, in some minutes
      if (fadedAt) { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = .06; g.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; for (let i = 0; i < wear.length; i++) if (wear[i]) wear[i] = wear[i] * .94 | 0; }
      fadedAt = now;
    }
    const X0 = V.sx(0), Y0 = V.sy(0) - pad * V.zoom, k = V.zoom / q;
    const a = Math.max(box[0], -X0 / k, 0), b = Math.max(box[1], -Y0 / k, 0), c = Math.min(box[2], (V.W - X0) / k, cv.width), d = Math.min(box[3], (V.H - Y0) / k, cv.height);
    if (c - a < 1 || d - b < 1 || V.snow > .9) return 0;
    V.ctx.globalAlpha = .85 * (1 - V.snow); V.ctx.drawImage(cv, a, b, c - a, d - b, X0 + a * k, Y0 + b * k, (c - a) * k, (d - b) * k); V.ctx.globalAlpha = 1;
    return 1;
  }

  // ---- tall grass and reeds ----
  const tufts = new Map(); let mask = null, maskOf = null, W4 = 0, H4 = 0;
  function readMask(cover) {
    maskOf = cover; mask = null; tufts.clear();
    try { W4 = cover.width; H4 = cover.height; const d = cover.getContext('2d').getImageData(0, 0, W4, H4).data; mask = new Uint8Array(W4 * H4); for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3]; } catch (_) {}
  }
  const grassy = (V, x, y) => { const c = x * V.k / 4 | 0, r = (V.pad + (y * SQ - V.height(x, y) * LIFT) * V.k) / 4 | 0; return c >= 0 && r >= 0 && c < W4 && r < H4 && mask[r * W4 + c] > 170; };
  function tuftIn(V, i, j) {
    const key = i * 4096 + j; let t = tufts.get(key); if (t !== undefined) return t;
    if (tufts.size > 5000) tufts.clear();
    const x = (i + hash(i, j)) * CELL, y = (j + hash(j, i + 7)) * CELL; t = null;
    if (hash(i + 3, j) < .52 && grassy(V, x, y) && grassy(V, x + 20, y) && grassy(V, x - 20, y) && grassy(V, x, y + 26) && grassy(V, x, y - 26)) t = { x, y, n: 9 + (hash(i, j + 5) * 6 | 0), h: 13 + hash(j, i) * 11, c: hash(i + 9, j) < .4 ? 0 : hash(i + 9, j) < .75 ? 1 : 2, s: hash(i, j + 11) };
    tufts.set(key, t); return t;
  }
  function grass(V, t, wind) {
    const alpha = Math.min(1, (V.zoom - .8) / .25) * (1 - V.snow * .75); if (alpha <= .03 || !V.cover) return 0;
    if (maskOf !== V.cover) readMask(V.cover); if (!mask) return 0;
    const z = V.zoom, a = V.back(-30, -30), b = V.back(V.W + 30, V.H + 60), cap = V.mobile ? 60 : 260, lots = [[], [], [], []];
    let n = 0;
    outer: for (let j = Math.floor(a.y / CELL); j <= b.y / CELL; j++) for (let i = Math.floor(a.x / CELL); i <= b.x / CELL; i++) {
      const p = tuftIn(V, i, j); if (!p) continue; if (V.mobile && p.s > .42) continue;
      const tread = wear ? wear[(p.y / WEAR | 0) * cols + (p.x / WEAR | 0)] || 0 : 0; if (tread > 90) continue;
      lots[p.c].push(p); if (++n >= cap) break outer;
    }
    const G = root.__RIVER_GEOMETRY_V296__, half = typeof RIVER_NAV_HALF_WIDTH_V067 === 'number' ? RIVER_NAV_HALF_WIDTH_V067 : 0;
    if (G && half) for (let j = Math.floor(a.y / 34); j <= b.y / 34 && lots[3].length < 60; j++) for (const side of [-1, 1]) {
      if (hash(j, side + 40) > .34) continue; const y = (j + hash(j, 41)) * 34, x = G.centerAt(y) + side * (half * (.92 + hash(j, 42 + side) * .3)); if (x < a.x || x > b.x) continue;
      lots[3].push({ x, y, n: 5, h: 20 + hash(j, 44) * 12, c: 3, s: hash(j, 45 + side) });
    }
    const g = V.ctx, dir = wind.x < 0 ? -1 : 1, force = .35 + Math.min(1.6, wind.strength ?? 1) * .5, sheet = bent(V.snow > .4 ? 2 : V.autumn ? 1 : 0), k = z / FINE; let drawn = 0;
    g.globalAlpha = alpha * .9;
    lots.forEach((lot, c) => { for (const p of lot) {
      const X = V.sx(p.x), Y = V.sy(p.y) - V.height(p.x, p.y) * LIFT * z; if (X < -40 || X > V.W + 40 || Y < -10 || Y > V.H + 50) continue;
      // A gust runs over the field: neighbours bend one after the other.
      const w = Math.sin(t * 1.5 - p.x * .011 * dir - p.y * .006), lean = force * (.25 + .5 * Math.max(0, w) ** 2) + Math.sin(t * 3.1 + p.s * 9) * .05, at = Math.max(0, Math.min(BENDS - 1, Math.round(lean / LEAN * (BENDS - 1)))), big = p.h / 24 * k, flip = dir < 0;
      if (flip) { g.save(); g.translate(X, 0); g.scale(-1, 1); g.translate(-X, 0); }
      g.drawImage(sheet, at * TW, (c * SHAPES + (p.s * 41 | 0) % SHAPES) * TH, TW, TH, X - TW * .4 * big, Y - TH * .88 * big, TW * big, TH * big); if (flip) g.restore(); drawn++;
    } });
    g.globalAlpha = 1; return drawn;
  }
  // The tufts, drawn once: a row for every colour and shape, a column for every step further over in the wind.
  const FINE = 2.4, TW = 132, TH = 78, BENDS = 14, SHAPES = 3, LEAN = 1.15, sheets = [];
  function bent(season) {
    if (sheets[season]) return sheets[season];
    const cv = sheets[season] = document.createElement('canvas'); cv.width = TW * BENDS; cv.height = TH * SHAPES * 4; const g = cv.getContext('2d');
    // To each colour: the blades behind in the shade, those in the middle, the few that catch the sun.
    const paint = [[['#3f5723', '#5c7631', '#8a9c4c'], ['#566b2b', '#76893a', '#a5ad5a'], ['#7d7c3c', '#a09a50', '#c6bd78'], ['#4c6030', '#6b7c3a', '#98a158']], [['#7c6530', '#a0843f', '#c9ae66'], ['#6d6030', '#8a7838', '#b3a05c'], ['#94793c', '#bb9d54', '#dcc487'], ['#76643a', '#978044', '#bea868']], [['#948a66', '#b5aa84', '#d8cfae'], ['#877c59', '#a5986f', '#cabf9a'], ['#a0966f', '#c4ba95', '#e2dabc'], ['#82744b', '#a09062', '#c6b88e']]][season];
    for (let c = 0; c < 4; c++) for (let q = 0; q < SHAPES; q++) for (let b = 0; b < BENDS; b++) {
      const lean = b / (BENDS - 1) * LEAN, X = (b + .4) * TW, Y = (c * SHAPES + q + .88) * TH, reed = c === 3, foot = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      foot.addColorStop(0, 'rgba(24,30,10,.3)'); foot.addColorStop(1, 'rgba(24,30,10,0)'); g.save(); g.translate(X + 2, Y + 1); g.scale(11 * FINE, 3 * FINE); g.fillStyle = foot; g.fillRect(-1, -1, 2, 2); g.restore();
      for (const [layer, n, tall] of [[0, reed ? 7 : 15, .86], [1, reed ? 7 : 14, 1], [2, reed ? 3 : 6, .94]]) {
        g.fillStyle = paint[c][layer]; g.beginPath();
        for (let k = 0; k < n; k++) {
          // A blade is broad at the foot and ends in a point; the outer ones are shorter and hang further over.
          const a = hash(k + layer * 20, q * 9 + c), u = (k + .2 + a * .6) / n - .5, v = hash(k * 3 + 1, q * 5 + c + layer), h = 24 * (.4 + v * .66) * (1 - Math.abs(u) * .75) * tall * FINE, w = (reed ? .62 : .42 + a * .2) * FINE;
          const x = X + u * 13 * FINE, y = Y + (a - .5) * 4 * FINE, tip = Math.max(-.95, Math.min(1.35, lean + u * 1.15 + (v - .5) * .5)) * h, top = y - h * (1 - Math.min(.34, Math.abs(tip / h) * .26));
          g.moveTo(x - w, y); g.quadraticCurveTo(x + tip * .18 - w * .7, y - h * .62, x + tip, top); g.quadraticCurveTo(x + tip * .18 + w * .7, y - h * .55, x + w, y);
        }
        g.fill();
      }
    }
    return cv;
  }

  // ---- puddles in the ruts of a soaked road; into the baked ground, so only when it is made ----
  function ruts(g, V, roads, wet) {
    const a = Math.min(1, (wet - .35) * 2.2); if (a <= 0 || !roads) return 0; let n = 0;
    for (const [ri, r] of roads.entries()) for (let i = 1; i < r.points.length; i++) {
      const [x0, y0] = r.points[i - 1], [x1, y1] = r.points[i], len = Math.hypot(x1 - x0, y1 - y0); if (!len) continue; const ex = (x1 - x0) / len, ey = (y1 - y0) / len;
      for (let s = 20, k = 0; s < len; s += 58, k++) {
        const h = hash(ri * 57 + i, k); if (h > .5) continue; const side = h < .25 ? -15.5 : 15.5, x = x0 + ex * s - ey * side, y = y0 + ey * s + ex * side, X = V.sx(x), Y = V.sy(y) - V.height(x, y) * LIFT * V.zoom;
        if (X < -40 || X > V.W + 40 || Y < -20 || Y > V.H + 20) continue;
        const l = (12 + hash(k, i + ri) * 22) * V.zoom, slope = Math.atan2(ey * SQ, ex), w = 5.2 * V.zoom * (Math.abs(ex) * SQ + Math.abs(ey));
        // Mud first, then water lying in it: a few pools run together, never a neat oval.
        const pool = (grow, thick) => { g.beginPath(); for (let m = 0; m < 4; m++) { const o = (m / 3 - .5) * l * 1.5, f = .45 + hash(k * 4 + m, ri + i) * .55, c = (hash(m, k + i) - .5) * w, px = X + Math.cos(slope) * o, py = Y + Math.sin(slope) * o + c; g.moveTo(px + l * .5 * f * grow, py); g.ellipse(px, py, l * .5 * f * grow, w * f * thick, slope, 0, 7); } g.fill(); };
        g.globalAlpha = a * .16; g.fillStyle = '#3a2f20'; pool(1.5, 2.1); pool(1.25, 1.6); g.globalAlpha = a * .3; g.fillStyle = '#5d5a52'; pool(1.05, 1.1); g.fillStyle = '#93a0a4'; pool(.86, .8); n++;
      }
    }
    g.globalAlpha = 1; return n;
  }

  // ---- the sky in the water: pale patches going down the river and over the lakes ----
  let glow = null;
  function sky(V, t) {
    if (V.zoom < .4 || (root.__RIVER_ICE_V1__?.cover() || 0) > .3) return 0;
    if (!glow) { glow = document.createElement('canvas'); glow.width = glow.height = 64; const c = glow.getContext('2d'), d = c.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, 'rgba(226,238,240,1)'); d.addColorStop(.5, 'rgba(216,232,236,.45)'); d.addColorStop(1, 'rgba(210,228,234,0)'); c.fillStyle = d; c.fillRect(0, 0, 64, 64); }
    const g = V.ctx, z = V.zoom; let n = 0;
    const patch = (x, y, l, w, slope, a) => { const X = V.sx(x), Y = V.sy(y) - V.height(x, y) * LIFT * z; if (X < -200 || X > V.W + 200 || Y < -120 || Y > V.H + 120) return; g.save(); g.translate(X, Y); g.rotate(slope); g.globalAlpha = a; g.drawImage(glow, -l * z, -w * z, 2 * l * z, 2 * w * z); g.restore(); n++; };
    const G = root.__RIVER_GEOMETRY_V296__, a = V.back(0, -60), b = V.back(V.W, V.H + 60), gap = 230;
    if (G) for (let k = Math.floor((a.y - t * 7) / gap); k * gap + t * 7 < b.y + gap; k++) {
      const y = k * gap + t * 7 + hash(k, 71) * 90, T = G.tangentAt(y), x = G.centerAt(y) + (hash(k, 72) - .5) * 26; patch(x, y, 58 + hash(k, 73) * 34, 7, Math.atan2(T.y * SQ, T.x), .1 + hash(k, 74) * .13);
    }
    for (const l of root.__LAKES_V1__?.lakes || []) for (let i = 0; i < 5; i++) {
      const u = (t * .006 + hash(i, l.x) + i * .2) % 1, x = l.x + (u - .5) * 300, y = l.y + (hash(i, l.y) - .5) * 130; if (root.__LAKES_V1__.off(x, y) > -60) continue; patch(x, y, 70, 9, 0, .2 * Math.sin(u * Math.PI));
    }
    g.globalAlpha = 1; return n;
  }
  root.__LIVING_GROUND_V1__ = Object.freeze({ version: '1.0', tread, trodden, grass, ruts, sky, reset, wearAt: (x, y) => wear ? wear[(y / WEAR | 0) * cols + (x / WEAR | 0)] || 0 : 0 });
})(window);
