'use strict';
// What a battle leaves on the ground, and the ground itself from close by (iso view).
//   grain    - the fine grass and grit laid over the painted ground when zoomed in
//   crater   - a shot hole: thrown-out earth, a lip that catches the light, a dark pit
//   scorch   - the soot of a grenade
//   blood    - an uneven pool instead of a plain oval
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
    // Blades in tufts, darker at the foot and lighter where they catch the sun.
    for (let i = 0; i < 1500; i++) {
      const X = rnd() * GRAIN, Y = rnd() * GRAIN, light = rnd() < .5, n = 2 + (rnd() * 3 | 0), a = .1 + rnd() * .16;
      for (let k = 0; k < n; k++) { const ox = (rnd() - .5) * 7, h = 2.2 + rnd() * 3.8, lean = (rnd() - .4) * 3; wrap(X, Y, 14, (x, y) => { g.strokeStyle = light ? `rgba(250,244,190,${a})` : `rgba(18,24,6,${a * 1.15})`; g.lineWidth = .7 + (k % 2) * .4; g.beginPath(); g.moveTo(x + ox, y); g.quadraticCurveTo(x + ox, y - h * .6, x + ox + lean, y - h); g.stroke(); }); }
    }
    for (let i = 0; i < 2600; i++) { const s = .5 + rnd() * 1.1; g.fillStyle = rnd() < .5 ? `rgba(20,18,6,${.1 + rnd() * .16})` : `rgba(255,248,214,${.1 + rnd() * .16})`; g.fillRect(rnd() * (GRAIN - 2), rnd() * (GRAIN - 2), s, s * .8); }
    return c;
  }
  // Over the whole baked ground (g in screen points); ox, oy: where the world's corner lies.
  function grain(g, ox, oy, zoom, w, h, alpha) {
    if (alpha <= .02) return;
    const p = g.createPattern(grainTile(), 'repeat'), k = Math.max(.62, zoom * .72), size = GRAIN * k, mod = v => ((v % size) + size) % size - size;
    p.setTransform(new DOMMatrix([k, 0, 0, k, mod(ox), mod(oy)]));
    const old = g.globalAlpha; g.globalAlpha = alpha; g.fillStyle = p; g.fillRect(0, 0, w, h); g.globalAlpha = old;
  }

  // ---- shot holes and soot ----
  const CW = 192, CH = 112, KINDS = 6; let craterSheet = null;
  function craters() {
    if (craterSheet) return craterSheet;
    const c = craterSheet = sheet(CW * KINDS, CH * 2), g = c.getContext('2d'), rnd = dice(1809);
    for (let i = 0; i < KINDS; i++) {
      const x = CW * i + CW / 2, y = CH / 2, R = 44;
      g.save(); g.beginPath(); g.rect(CW * i, 0, CW, CH); g.clip();
      // Earth thrown out in rays, thick by the hole and thin at the ends.
      for (let k = 0; k < 26; k++) { const a = rnd() * TAU, r0 = R * .5, r1 = R * (1 + rnd() * .95), w = 2 + rnd() * 5, dx = Math.cos(a), dy = Math.sin(a) * .55; g.fillStyle = `rgba(${72 + rnd() * 34 | 0},${54 + rnd() * 24 | 0},34,${.2 + rnd() * .25})`; g.beginPath(); g.moveTo(x + dx * r0 - dy * w, y + dy * r0 + dx * w * .5); g.lineTo(x + dx * r1, y + dy * r1); g.lineTo(x + dx * r0 + dy * w, y + dy * r0 - dx * w * .5); g.fill(); }
      const soil = g.createRadialGradient(x, y, R * .3, x, y, R * 1.15); soil.addColorStop(0, 'rgba(78,58,37,.95)'); soil.addColorStop(.62, 'rgba(92,70,45,.8)'); soil.addColorStop(1, 'rgba(92,70,45,0)');
      g.save(); g.translate(0, y * .44); g.scale(1, .56); g.fillStyle = soil; blob(g, x, y, R * 1.02, 1, .13, rnd); g.fill(); g.restore();
      // The lip: lit towards the sun (upper left), in shade on the far side.
      for (let k = 0; k < 5; k++) { g.lineWidth = 3 + k * 2.4; g.strokeStyle = 'rgba(166,137,95,.13)'; g.beginPath(); g.ellipse(x, y, R * .6, R * .33, 0, Math.PI * (.85 + k * .02), Math.PI * (1.7 - k * .02)); g.stroke(); g.strokeStyle = 'rgba(34,23,13,.12)'; g.beginPath(); g.ellipse(x, y + 1, R * .62, R * .35, 0, -Math.PI * .12, Math.PI * .68); g.stroke(); }
      // The pit: its near wall dark, the far wall catching some light.
      for (let k = 0; k < 9; k++) { const q = 1 - k / 9; g.fillStyle = `rgba(${30 - k * 2},${20 - k},${12 - k * .7},.2)`; blob(g, x - R * .05 * (1 - q), y - R * .04 * (1 - q), R * (.14 + .38 * q), .54, .1, rnd); g.fill(); }
      for (let k = 0; k < 26; k++) { const a = rnd() * TAU, r = R * (.62 + rnd() * .85), px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * .56, s = 1 + rnd() * 2.3; g.fillStyle = 'rgba(20,13,7,.45)'; g.beginPath(); g.ellipse(px + s * .5, py + s * .4, s, s * .6, 0, 0, TAU); g.fill(); g.fillStyle = rnd() < .5 ? '#7b5f3e' : '#5b442b'; g.beginPath(); g.ellipse(px, py, s, s * .75, 0, 0, TAU); g.fill(); }
      g.restore(); g.save(); g.beginPath(); g.rect(CW * i, CH, CW, CH); g.clip();
      const Y = CH * 1.5; for (let k = 0; k < 16; k++) { const a = rnd() * TAU, d = R * (.2 + rnd() * .55), r = R * (.16 + rnd() * .24); g.fillStyle = `rgba(24,18,13,${.07 + rnd() * .1})`; blob(g, x + Math.cos(a) * d, Y + Math.sin(a) * d * .55, r, .55, .22, rnd); g.fill(); }
      const soot = g.createRadialGradient(x, 0, 0, x, 0, R); soot.addColorStop(0, 'rgba(22,17,12,.6)'); soot.addColorStop(.5, 'rgba(26,20,14,.32)'); soot.addColorStop(1, 'rgba(26,20,14,0)');
      g.translate(0, Y); g.scale(1, .55); g.fillStyle = soot; g.fillRect(x - R, -R, 2 * R, 2 * R); g.restore();
    }
    return c;
  }
  const mark = (g, row, x, y, r, alpha, seed) => { const k = r / 44, i = Math.abs(Math.floor(seed * 997)) % KINDS, old = g.globalAlpha; g.globalAlpha = old * alpha; g.drawImage(craters(), i * CW, row * CH, CW, CH, x - CW / 2 * k, y - CH / 2 * k, CW * k, CH * k); g.globalAlpha = old; };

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
    if (side === 'france') { g.fillStyle = '#3f61b5'; g.fillRect(L - flag - 1, T, 3, h); g.fillStyle = '#f4ecd9'; g.fillRect(L - flag + 2, T, 3, h); g.fillStyle = '#b03a2e'; g.fillRect(L - flag + 5, T, 3, h); }
    else { g.fillStyle = '#b8342a'; g.fillRect(L - flag - 1, T, 9, h); g.fillStyle = '#f4ecd9'; g.fillRect(L - flag + 2, T, 2, h); g.fillRect(L - flag - 1, T + (h >> 1), 9, 1); }
    const f = Math.max(0, Math.min(1, share)), n = Math.round((W - 1) * f), hue = 8 + f * 82;
    g.fillStyle = `hsl(${hue},${62 - f * 12}%,${40 + f * 4}%)`; g.fillRect(L, T, n, h); g.fillStyle = 'rgba(255,246,210,.28)'; g.fillRect(L, T, n, Math.max(1, h >> 1));
  }
  root.__FIELD_MARKS_V1__ = Object.freeze({ version: '1.0', grain, crater: (g, x, y, r, a, seed) => mark(g, 0, x, y, r, a, seed), scorch: (g, x, y, r, a, seed) => mark(g, 1, x, y, r, a, seed), blood, plaque });
})(window);
