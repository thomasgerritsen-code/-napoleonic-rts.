'use strict';
// ---------- Fire art v1 (?view=iso) ----------
// What arson-v1 sets alight: flames along the roof of a building, along the edge of the
// standing corn, and in the crowns of trees, with smoke drifting down the wind and a glow
// that lights up the ground at night. The flames are a sheet of four looping fires
// (scripts/make-iso-fire.py), fetched when the first one is lit.
(function installFireArtV1(root) {
  if (root.__FIRE_ART_V1__ || new URLSearchParams(location.search).get('view') !== 'iso') return;
  const N = 24, W = 112, H = 144, FOOT = 8, stats = { flames: 0, smoke: 0 };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  let sheet = null, glow = null, trees = [], treesAt = -9, loading = false;
  function load() {
    if (loading) return !!sheet; loading = true; const image = new Image(); image.onload = () => { sheet = image; }; image.src = 'graphics-lab/assets/iso/fire/flames.webp?build=vuur1';
    glow = document.createElement('canvas'); glow.width = glow.height = 128; const q = glow.getContext('2d'), r = q.createRadialGradient(64, 64, 2, 64, 64, 62);
    r.addColorStop(0, 'rgba(255,176,70,.6)'); r.addColorStop(.45, 'rgba(255,120,30,.22)'); r.addColorStop(1, 'rgba(255,90,10,0)'); q.fillStyle = r; q.fillRect(0, 0, 128, 128); return false;
  }
  // `v`: at(x, y, height in metres) -> screen, zoom, px a metre on screen, soot picture, light.
  // The first two rows of the sheet are narrow fires, the last two broad ones.
  function flame(g, X, Y, size, now, seed, alpha, broad = false) {
    if (!sheet) return; const n = Math.floor(now * (13 + 4 * hash(seed, 2)) + seed * N) % N, k = (broad ? 2 : 0) + (hash(seed, 9) > .5 ? 1 : 0), w = size * W / H * (.9 + .25 * hash(seed, 5)), flip = hash(seed, 11) > .5;
    g.globalAlpha = alpha; if (flip) { g.save(); g.translate(2 * X, 0); g.scale(-1, 1); }
    g.drawImage(sheet, n * W, k * H, W, H, X - w / 2, Y - size * (H - FOOT) / H, w, size); if (flip) g.restore(); stats.flames++;
  }
  function smoke(g, v, x, y, up, now, seed, heavy, n) {
    for (let i = 0; i < n; i++) {
      const age = (now * (.13 + seed * .04) + i / n + seed) % 1, rise = age * (6 + heavy * 6), px = x + v.wind.x * rise * 1.1 * v.ppm + (hash(i, seed * 50) - .5) * 14, py = y + v.wind.y * rise * 1.1 * v.ppm;
      const [X, Y] = v.at(px, py, up + rise), r = (.9 + age * 3.4) * v.m * (.7 + heavy * .5);
      g.globalAlpha = Math.min(1, age * 6) * (1 - age) * (.6 + heavy * .4) * v.thin; g.drawImage(v.soot, X - r, Y - r * .8, r * 2, r * 1.6); stats.smoke++;
    }
  }
  const off = (X, Y, r) => X < -r || X > innerWidth + r || Y < -r || Y > innerHeight + r;
  function light(g, v, X, Y, r, now, seed, strength) { g.globalAlpha = Math.min(1, strength * (.35 + v.night * .65) * (.85 + .15 * Math.sin(now * 9 + seed * 30))); g.drawImage(glow, X - r, Y - r * .6, r * 2, r * 1.2); }
  function draw(g, v, now) {
    stats.flames = stats.smoke = 0;
    const lit = buildings.filter(b => b.burning > 0 && !b.dead && v.seen(b));
    if (Math.abs(now - treesAt) > .4) { treesAt = now; trees = resources.filter(r => r.burning > 0 && !r.dead); }
    if (!lit.length && !trees.length) return;
    load();
    const many = v.light ? .55 : 1; g.save();
    for (const b of lit) {
      const seed = hash(b.id, 77), F = root.__FIELD_SITES_V1__, s = b.type === 'farm' && F?.of(b), [X, G] = v.at(b.x, b.y, 0), r = Math.max(b.w, b.h) * v.zoom; if (off(X, G, r + 200)) continue;
      if (s) {
        // Along the edge of what still stands, a few rows deep.
        const end = F.ripeness(b, s, s.half) < F.ripeness(b, s, -s.half) ? 1 : -1; let u = -s.half * end, step = s.half / 20;
        for (let i = 0; i < 40 && F.ripeness(b, s, u) > .5; i++) u += step * end;
        const [a, z] = F.across(s, Math.max(-s.half, Math.min(s.half, u))), n = Math.round(Math.max(5, (z - a) / 17) * many);
        const spots = []; for (let i = 0; i < n * 2; i++) { const e = hash(i, b.id), p = F.point(s, Math.max(-s.half, Math.min(s.half, u - end * (e * e * 46 - 8))), a + (z - a) * ((i + .5) / (n * 2))); spots.push([p, e, i]); }
        spots.sort((p, q) => p[0].y - q[0].y);
        for (const [p, e, i] of spots) if (i % 4 === 0) smoke(g, v, p.x, p.y, .8, now, e, .8, v.light ? 3 : 6);
        g.globalCompositeOperation = 'lighter'; const [lx, ly] = v.at(F.point(s, u, (a + z) / 2).x, F.point(s, u, (a + z) / 2).y, 0); light(g, v, lx, ly, (z - a) * v.zoom * .8, now, seed, .9);
        g.globalCompositeOperation = 'source-over';
        for (const [p, e] of spots) { const [x, y] = v.at(p.x, p.y, 0); flame(g, x, y, (1.1 + e * e * 1.7) * v.m * (.6 + b.burning * .5), now, e, .95, true); }
        continue;
      }
      const roof = Math.max(b.w, b.h) * v.zoom * .52, n = Math.round((3 + b.burning * 6) * many), wide = b.w * v.zoom * .42;
      for (let i = 0; i < 3; i++) smoke(g, v, b.x + (i - 1) * b.w * .22, b.y, roof / v.m / 1.05, now, hash(i, b.id), b.burning, Math.round((3 + b.burning * 5) * many));
      g.globalCompositeOperation = 'lighter'; light(g, v, X, G - roof * .35, r * (.9 + b.burning * .5), now, seed, .5 + b.burning * .5);
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < n; i++) {
        // First at one end of the roof, then all over it, and out at the windows.
        const e = hash(i, b.id + 7), x = X + (hash(b.id, 3) > .5 ? 1 : -1) * wide * (1 - 2 * e * Math.min(1, .25 + b.burning)), low = i % 4 === 3, y = G - roof * (low ? .22 : .62 + hash(i, 12) * .22 - Math.abs(x - X) / wide * .2);
        flame(g, x, y, (low ? 1.3 : 1.9 + hash(i, 4) * 1.8) * v.m * (.45 + b.burning * .65), now, hash(i, b.id + 21), .95, !low);
      }
    }
    for (const r of trees) {
      const [X, Y] = v.at(r.x, r.y, 0); if (off(X, Y, 160) || !v.seen({ side: 'wild', x: r.x, y: r.y })) continue;
      const seed = hash(r.id, 5), n = v.light ? 2 : 4; smoke(g, v, r.x, r.y, 3, now, seed, r.burning * .7, v.light ? 2 : 4);
      g.globalCompositeOperation = 'lighter'; light(g, v, X, Y - v.m, 3.4 * v.m, now, seed, .5 * r.burning);
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < n; i++) flame(g, X + (hash(i, r.id) - .5) * 1.5 * v.m, Y - (.1 + i * .62 * r.burning) * v.m, (2 + hash(r.id, i) * 1.6) * v.m * (.4 + r.burning * .6), now, hash(i + 9, r.id), .92, i % 2 === 0);
    }
    g.restore();
  }
  root.__FIRE_ART_V1__ = Object.freeze({ draw, load, ready: () => !!sheet, flame, stats: () => ({ ...stats }) });
})(window);
