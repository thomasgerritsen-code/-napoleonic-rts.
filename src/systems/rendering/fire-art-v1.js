'use strict';
// ---------- Fire art v1 (?view=iso) ----------
// What arson-v1 sets alight: flames along the roof of a building, along the edge of the
// standing corn, and in the crowns of trees, with smoke drifting down the wind and a glow
// that lights up the ground at night. The flames are a sheet of four looping fires
// (scripts/make-iso-fire.py), fetched when the first one is lit.
// A house on fire, lit by torches or shot to pieces: the roof goes black, it glows from within, flames
// of all sizes stand in that glow, sparks fly, and over it rises a column of black smoke, lit from below.
(function installFireArtV1(root) {
  if (root.__FIRE_ART_V1__ || new URLSearchParams(location.search).get('view') !== 'iso') return;
  const N = 24, W = 112, H = 144, FOOT = 8, stats = { flames: 0, smoke: 0 };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  let sheet = null, glow = null, trees = [], treesAt = -9, loading = false;
  function load() {
    if (loading) return !!sheet; loading = true; const image = new Image(); image.onload = () => { sheet = image; }; image.src = 'graphics-lab/assets/iso/fire/flames.webp?build=vuur2';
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
  // Black billows: the lit, woolly clouds of the powder smoke, tarred; 'hot' ones have the fire under them.
  const tarred = {};
  function billow(seed, hot) {
    const art = root.__POWDER_SMOKE_ART_V1__; if (!art) return null;
    const n = Math.floor(seed * art.shapes) % art.shapes, key = n + (hot ? 'h' : ''); if (tarred[key]) return tarred[key];
    // Small, and drawn large: soft at the edge.
    const N = 48, c = tarred[key] = document.createElement('canvas'), q = c.getContext('2d'), pic = art.get('billow', (n + .5) / art.shapes); c.width = c.height = N;
    q.imageSmoothingQuality = 'high'; q.drawImage(pic, 0, 0, N, N);
    q.globalCompositeOperation = 'multiply'; q.fillStyle = '#48423d'; q.fillRect(0, 0, N, N);
    if (hot) { const l = q.createLinearGradient(0, N * .5, 0, N * .95); l.addColorStop(0, 'rgba(255,120,30,0)'); l.addColorStop(1, 'rgba(255,128,36,.75)'); q.globalCompositeOperation = 'source-over'; q.fillStyle = l; q.fillRect(0, 0, N, N); }
    // (multiply and the glow also filled the air round the cloud)
    q.globalCompositeOperation = 'destination-in'; q.drawImage(pic, 0, 0, N, N); return c;
  }
  // It goes straight up at first and leans over with the wind the higher it gets. (X, Y): its foot on the screen.
  function column(g, v, X, Y, now, seed, heavy, n, wide, hot) {
    const high = (4.5 + heavy * 5) * v.m, lean = v.wind.x * high * .5, back = v.wind.y * high * .1, speed = .11 + seed * .03;
    // The oldest first: new smoke rolls up in front of it.
    const turn = (now * speed + seed) * n, first = Math.floor(turn);
    for (let i = n - 1; i >= 0; i--) {
      const id = first - i, age = (i + turn - first) / n, s = hash(id, seed * 50 + 3), up = age ** .9;
      const r = (.95 + age * 2.1) * v.m * (.7 + heavy * .45) * (.8 + s * .4), x = X + (s - .5) * wide * (1 - age * .4) + lean * age ** 1.5, y = Y - up * high + back * age;
      const pic = billow(s, hot && age < .16) || v.soot;
      g.globalAlpha = Math.min(1, age * 9) * Math.min(1, (1 - age) * 1.7) * (.55 + heavy * .4) * v.thin; g.drawImage(pic, x - r, y - r, r * 2, r * 2); stats.smoke++;
    }
  }
  function sparks(g, v, X, Y, now, seed, wide, n) {
    for (let i = 0; i < n; i++) {
      const s = hash(i, seed * 90), t = now * (.45 + s * .4) + s * 7, age = t % 1, k = hash(Math.floor(t), i + seed * 40), d = Math.max(1, v.zoom * (1.1 + k * .9) * (1 - age * .5));
      const x = X + (k - .5) * wide + v.wind.x * age * age * 3.5 * v.m + Math.sin(now * 5 + i * 2) * .18 * v.m, y = Y - age * (2.5 + k * 4) * v.m;
      g.globalAlpha = (1 - age) * .95; g.fillStyle = age < .45 ? '#ffd98a' : '#ff8a2a'; g.fillRect(x - d / 2, y - d / 2, d, d);
    }
  }
  // (X, G): the middle of its foot on the screen; `fire` 0..1. What is left of its height: a shot-up house has lost its roof (crumble-v1).
  const standing = b => 1 - .62 * Math.max(0, Math.min(1, ((1 - b.hp / b.maxHp) - .3) / .7));
  function house(g, v, b, X, G, fire, now) {
    load(); const seed = hash(b.id || 0, 77), size = Math.max(b.w || 40, b.h || 40), wide = (b.w || 40) * v.zoom * .5, top = size * v.zoom * .62 * standing(b), side = hash(b.id || 0, 3) > .5 ? 1 : -1;
    // First at one end of the roof, then all over it.
    const over = Math.min(1, .3 + fire), cx = X + side * wide * .55 * (1 - over), half = wide * (.3 + .7 * over), few = v.light ? .7 : 1, big = size > 70;
    g.globalAlpha = .3 + fire * .35; g.drawImage(v.soot, cx - half * 1.15, G - top * 1.1, half * 2.3, top * .95);
    column(g, v, cx, G - top * .85 - v.m * .5, now, seed, .35 + fire * .65, Math.round((11 + fire * 7) * few), half * 1.1, true);
    g.globalCompositeOperation = 'lighter'; light(g, v, X, G - top * .3, size * v.zoom * (.9 + fire * .6), now, seed, .45 + fire * .5);
    // The fire inside, by day as well: the flames stand in it.
    g.globalAlpha = (.5 + fire * .4) * (.88 + .12 * Math.sin(now * 11 + seed * 30)); g.drawImage(glow, cx - half * 1.35, G - top * 1.25, half * 2.7, top * 1.35);
    g.globalCompositeOperation = 'source-over';
    const n = Math.round((5 + fire * (big ? 11 : 7)) * few);
    for (let i = 0; i < n; i++) {
      // From the back to the front; the tall ones in the middle of it, the small ones all along and at the windows.
      const e = (i + .5) / n, h = hash(i, (b.id || 0) + 7), u = ((i * .618 + seed) % 1) * 2 - 1, low = i % 4 === 3, tall = !low && i % 3 === 0;
      const x = cx + u * half * (.66 + .2 * standing(b)), y = G - top * (low ? .3 + h * .15 : .95 - e * .42 - Math.abs(u) * .16);
      flame(g, x, y + v.m * .25, (low ? .9 + h * .4 : tall ? 2.1 + h * 1.2 : 1 + h * .9) * v.m * (.55 + fire * .6) * (big ? 1.15 : 1), now, hash(i, (b.id || 0) + 21), .96, !low && h > .3);
    }
    // Their feet melt together.
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = .28 + fire * .2; g.drawImage(glow, cx - half, G - top * .95, half * 2, top * .7);
    sparks(g, v, cx, G - top * .9, now, seed, half * 1.5, Math.round((4 + fire * 9) * few)); g.globalCompositeOperation = 'source-over'; return n;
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
        for (const [p, e, i] of spots) if (i % 4 === 0) { const [x, y] = v.at(p.x, p.y, .9); column(g, v, x, y, now, e, .2, v.light ? 4 : 6, 1.4 * v.m, true); }
        g.globalCompositeOperation = 'lighter'; const [lx, ly] = v.at(F.point(s, u, (a + z) / 2).x, F.point(s, u, (a + z) / 2).y, 0); light(g, v, lx, ly, (z - a) * v.zoom * .8, now, seed, .9);
        g.globalCompositeOperation = 'source-over';
        for (const [p, e] of spots) { const [x, y] = v.at(p.x, p.y, 0); flame(g, x, y, (1.1 + e * e * 1.7) * v.m * (.6 + b.burning * .5), now, e, .95, true); }
        continue;
      }
      if (b.type === 'farm') {
        // Corn sown outside the painted fields: all over it, low.
        const n = Math.round((6 + b.burning * 8) * many); column(g, v, X, G - v.m, now, seed, .2 + b.burning * .3, Math.round(10 * many) + 3, b.w * v.zoom * .7, true);
        g.globalCompositeOperation = 'lighter'; light(g, v, X, G, r * .8, now, seed, .8); g.globalCompositeOperation = 'source-over';
        for (let i = 0; i < n; i++) { const e = hash(i, b.id + 7), [x, y] = v.at(b.x + (((i * .618 + seed) % 1) - .5) * b.w * .9, b.y + ((i + .5) / n - .5) * b.h * .8, 0); flame(g, x, y, (1.1 + e * e * 1.7) * v.m * (.6 + b.burning * .5), now, e, .95, true); }
        continue;
      }
      house(g, v, b, X, G, b.burning, now);
    }
    for (const r of trees) {
      const [X, Y] = v.at(r.x, r.y, 0); if (off(X, Y, 160) || !v.seen({ side: 'wild', x: r.x, y: r.y })) continue;
      const seed = hash(r.id, 5), n = v.light ? 2 : 4; column(g, v, X, Y - 2.6 * v.m, now, seed, r.burning * .6, v.light ? 4 : 6, v.m, true);
      g.globalCompositeOperation = 'lighter'; light(g, v, X, Y - v.m, 3.4 * v.m, now, seed, .5 * r.burning);
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < n; i++) flame(g, X + (hash(i, r.id) - .5) * 1.5 * v.m, Y - (.1 + i * .62 * r.burning) * v.m, (2 + hash(r.id, i) * 1.6) * v.m * (.4 + r.burning * .6), now, hash(i + 9, r.id), .92, i % 2 === 0);
    }
    g.restore();
  }
  root.__FIRE_ART_V1__ = Object.freeze({ draw, house, column, load, ready: () => !!sheet, flame, stats: () => ({ ...stats }) });
})(window);
