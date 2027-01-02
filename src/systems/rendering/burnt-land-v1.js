'use strict';
// ---------- Burnt land v1 (iso view, drawing only) ----------
// What a fire leaves (arson-v1). A tree that burns loses its crown and stays standing as a black trunk, some of
// them broken off; the earth round it is scorched and grey with ash. A building that burnt down leaves black
// walls instead of stone-coloured ones, on black ground. Both glow and smoke for a while after the flames are
// gone. In time the weather takes it all away, and whoever builds there clears it.
// The trunks are the bare trees of winter (bare-trees-v1), blackened once; the smoke is the plume of the chimneys.
(function installBurntLand(root) {
  if (root.__BURNT_LAND_V1__ || root.__NRTS_SERVER__ || !root.NRTS_CONFIG?.arson) return;
  const STAY = 420, FADE = 25, CROWN = [5, 16], GLOW = 55, SMOKE = { tree: 80, house: 170 }, PLUMES = 9, TAU = Math.PI * 2;
  const stats = { spots: 0, trunks: 0, smoke: 0, glowing: 0 };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let spots = [], at = -9, patches = null, ember = null; const lit = new WeakMap(), trunks = new Map(), walls = new WeakMap();

  // ---- pictures, each made once ----
  // Soot over whatever is solid in a picture; what is see-through (its shadow) stays as it is. `ash`: how much of it
  // is grey instead of black.
  function soot(g, w, h, seed, ash) {
    const pic = g.getImageData(0, 0, w, h), d = pic.data;
    for (let y = 0, q = 0; y < h; y++) for (let x = 0; x < w; x++, q += 4) {
      if (d[q + 3] < 120) continue;
      const l = (d[q] * .3 + d[q + 1] * .59 + d[q + 2] * .11) / 255, n = Math.sin(x * .09 + seed * 9) + Math.sin(y * .13 + x * .04 + seed * 5) + .7 * Math.sin(x * .31 - y * .23 + seed), k = Math.max(.08, l * (.52 + ash * Math.max(0, n) * .34));
      d[q] = 16 + k * 176; d[q + 1] = 14 + k * 166; d[q + 2] = 13 + k * 158;
    }
    g.putImageData(pic, 0, 0);
  }
  // A pine or a fir burns down to its pole: stubs of branches round a straight trunk. (x, y): its foot.
  function pole(g, x, y, tall, seed) {
    const wide = tall * .042; g.lineCap = 'round';
    g.fillStyle = 'rgba(30,38,66,.3)'; g.beginPath(); g.ellipse(x + tall * .13, y + tall * .035, tall * .15, tall * .022, .25, 0, TAU); g.fill();
    for (let i = 0; i < 26; i++) {
      if (hash(i, seed + 8) < .34) continue; const e = (i + hash(i, seed + 5) * .8) / 26, up = tall * (.2 + e * .74), side = i % 2 ? 1 : -1, long = tall * .13 * (1 - e * .75) * (.35 + hash(i, seed) * .8);
      g.strokeStyle = hash(seed, i) > .6 ? '#3a3532' : '#1d1a19'; g.lineWidth = Math.max(1, wide * .28 * (1 - e * .5)); g.beginPath(); g.moveTo(x, y - up); g.lineTo(x + side * long, y - up + long * (hash(i, seed + 3) * 1.1 - .25)); g.stroke();
    }
    g.fillStyle = '#1b1817'; g.beginPath(); g.moveTo(x - wide, y); g.quadraticCurveTo(x - wide * .6, y - tall * .3, x - wide * .12, y - tall); g.lineTo(x + wide * .2, y - tall * .985); g.quadraticCurveTo(x + wide * .7, y - tall * .3, x + wide, y); g.quadraticCurveTo(x, y + wide * .5, x - wide, y); g.fill();
    // Light along its left side, and the cracked scales of the char.
    g.strokeStyle = 'rgba(122,114,108,.75)'; g.lineWidth = Math.max(1, wide * .3); g.beginPath(); g.moveTo(x - wide * .72, y - wide); g.quadraticCurveTo(x - wide * .42, y - tall * .3, x - wide * .06, y - tall * .95); g.stroke();
    g.strokeStyle = 'rgba(84,78,74,.6)'; g.lineWidth = 1; for (let i = 0; i < 26; i++) { const up = tall * i / 30, r = wide * .8 * (1 - i / 34); g.beginPath(); g.moveTo(x - r * .5, y - up); g.lineTo(x + r * hash(i, seed), y - up - wide * .2); g.stroke(); }
  }
  // The trunk a tree of this kind leaves, as large as the tree's own picture: whole, or broken off at a height.
  const NEEDLES = new Set(['pine', 'spruce', 'juniper']);
  function trunk(kind, prop, x, y) {
    const shape = Math.floor(hash(x, y) * 4), key = kind + shape, have = trunks.get(key); if (have) return have;
    const needles = NEEDLES.has(kind), bare = needles ? null : root.__BARE_TREES_V1__?.image(kind, 'winter'); if (!needles && !bare) return null;
    const c = sheet(prop.w, prop.h), g = c.getContext('2d', { willReadFrequently: true }), foot = prop.pivot.y, tall = foot * (needles ? shape ? .74 : .9 : 1);
    if (needles) pole(g, prop.pivot.x, foot, tall, shape + 1);
    else {
      g.drawImage(bare, 0, 0, prop.w, prop.h);
      // The fine twigs are gone: what is thin keeps holes.
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 150; i++) { const a = hash(i, shape + 20) * TAU, r = Math.sqrt(hash(i, shape + 40)) * prop.w * .5; g.globalAlpha = .9; g.beginPath(); g.ellipse(prop.pivot.x + Math.cos(a) * r, foot * .42 + Math.sin(a) * r * .8, 4 + hash(i, 7) * 11, 3 + hash(i, 8) * 8, a, 0, TAU); g.fill(); }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
    if (shape > 1) {
      // Broken off: nothing above a jagged edge.
      const cut = foot - tall * (shape === 2 ? .52 : .2); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(0, 0); g.lineTo(prop.w, 0);
      for (let i = 0; i <= 60; i++) g.lineTo(prop.w * (1 - i / 60), cut + (hash(i, shape) - .5) * tall * .07); g.closePath(); g.fill(); g.globalCompositeOperation = 'source-over';
    }
    if (!needles) soot(g, prop.w, prop.h, shape, .7);
    trunks.set(key, c); return c;
  }
  // Walls that burnt: the picture of the ruin (crumble-v1) blackened, made anew only when that one changes.
  // Soot lies in streaks up the wall, thickest at the top and the holes; the broken edge is pale with ash.
  function charred(image, seed) {
    let c = walls.get(image); if (c) return c;
    c = sheet(image.width, image.height); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0); 
    const w = c.width, h = c.height, pic = g.getImageData(0, 0, w, h), d = pic.data, s = seed % 17;
    for (let x = 0; x < w; x++) for (let y = 0, deep = -1; y < h; y++) {
      const q = (y * w + x) * 4; if (d[q + 3] < 200) { if (deep > h * .03) deep = -1; continue; } deep++;
      const l = d[q] * .3 + d[q + 1] * .59 + d[q + 2] * .11, streak = Math.sin(x * .23 + s) * .5 + Math.sin(x * .61 + s * 3) * .3 + Math.sin(x * .09 + y * .05 + s) * .4, k = Math.max(.3, Math.min(.84, .5 + streak * .22 - deep / h * .9));
      const edge = deep < 2 && l > 26 ? 34 : 0, grey = l * .8 + 6;
      for (let j = 0; j < 3; j++) d[q + j] = Math.min(255, (d[q + j] * .45 + grey * .55) * (1 - k) + (20 - j) * k + edge);
    }
    g.putImageData(pic, 0, 0); walls.set(image, c); return c;
  }
  // Scorched earth: black in the middle, ragged at the edge, with flakes of ash.
  function patch(n) {
    if (!patches) patches = [0, 1, 2].map(k => {
      const W = 256, H = 144, c = sheet(W, H), g = c.getContext('2d');
      for (let i = 0; i < 90; i++) {
        const a = hash(i, k + 1) * TAU, far = Math.sqrt(hash(i, k + 11)), r = (34 - far * 22) * (.6 + hash(i, k + 21) * .7), x = W / 2 + Math.cos(a) * far * (W / 2 - 26), y = H / 2 + Math.sin(a) * far * (H / 2 - 16);
        const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, `rgba(34,29,26,${.36 - far * .16})`); s.addColorStop(1, 'rgba(38,33,30,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (let i = 0; i < 420; i++) { const a = hash(i, k + 31) * TAU, far = Math.sqrt(hash(i, k + 41)) * .88, s = .8 + hash(i, k + 51) * 1.8; g.fillStyle = hash(i, k + 61) < .6 ? `rgba(184,178,170,${.16 + hash(i, 5) * .34})` : `rgba(10,8,7,${.3 + hash(i, 6) * .4})`; g.fillRect(W / 2 + Math.cos(a) * far * (W / 2 - 14), H / 2 + Math.sin(a) * far * (H / 2 - 10), s * 1.5, s * .8); }
      return c;
    });
    return patches[n % 3];
  }
  function embers() {
    if (ember) return ember; ember = sheet(128, 72); const g = ember.getContext('2d');
    for (let i = 0; i < 46; i++) { const a = hash(i, 71) * TAU, far = Math.sqrt(hash(i, 72)), r = 2 + hash(i, 73) * 7, x = 64 + Math.cos(a) * far * 50, y = 36 + Math.sin(a) * far * 26, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, `rgba(255,${150 + hash(i, 74) * 70 | 0},60,${.5 + hash(i, 75) * .4})`); s.addColorStop(.35, 'rgba(240,90,20,.3)'); s.addColorStop(1, 'rgba(200,50,10,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
    return ember;
  }

  // ---- what lies burnt ----
  const covered = (x, y, own) => buildings.some(b => !b.dead && b !== own && b.type !== 'farm' && Math.abs(b.x - x) < b.w / 2 + 12 && Math.abs(b.y - y) < b.h / 2 + 12);
  const left = age => age < 0 ? 0 : Math.max(0, Math.min(1, (STAY - age) / FADE));
  // Looked through once a second; `ruins`: the fallen buildings of crumble-v1.
  function watch(now, ruins) {
    for (const r of root.__ARSON_V1__?.trees() || []) if (!lit.has(r)) lit.set(r, now);
    if (now - at < 1 && now >= at) return; at = now; spots = [];
    for (const r of resources) if (r.charred !== undefined && left(now - r.charred) > 0 && !covered(r.x, r.y)) spots.push({ x: r.x, y: r.y, r: 92, since: r.charred, id: r.id | 0, tree: r });
    for (const q of ruins) if (q.burnt) spots.push({ x: q.b.x, y: q.b.y, r: Math.max(q.b.w, q.b.h) * .92, since: q.at, id: q.b.id | 0, house: true });
    // Where many burnt side by side the patches lie over one another: each a little thinner.
    for (const s of spots) { let n = 1; for (const q of spots) if (q !== s && Math.abs(q.x - s.x) < 80 && Math.abs(q.y - s.y) < 80) n++; s.thin = Math.max(.66, 1 / Math.sqrt(n)); }
    stats.spots = spots.length;
  }
  // How a tree of the wood stands while and after it burns: null when nothing is the matter with it, else
  // { crown, trunk }, how much of either shows. `r`: the tree of the game it burns with.
  const LOOK = { crown: 1, trunk: 0 };
  function look(r, now) {
    if (r.charred !== undefined) { LOOK.crown = 0; LOOK.trunk = covered(r.x, r.y) ? 0 : left(now - r.charred); return LOOK; }
    if (!(r.burning > 0)) return null;
    const age = now - (lit.get(r) ?? now); if (age < CROWN[0]) return null;
    LOOK.crown = Math.max(0, 1 - (age - CROWN[0]) / CROWN[1]); LOOK.trunk = 1; return LOOK;
  }
  // v: at(x, y, metres up) -> [X, Y], zoom, m (a metre on the screen), seen(side, x, y)
  function ground(g, v, now) {
    stats.glowing = stats.trunks = 0; if (!spots.length) return; const was = g.globalAlpha;
    for (const s of spots) {
      const [X, Y] = v.at(s.x, s.y, 0), w = s.r * v.zoom; if (X < -w || X > innerWidth + w || Y < -w || Y > innerHeight + w || !v.seen(s.x, s.y)) continue;
      const age = now - s.since, turn = s.id % 2 ? -1 : 1; g.globalAlpha = was * left(age) * s.thin * (s.house ? .8 : 1);
      g.save(); g.translate(X, Y); g.scale(turn, 1); g.drawImage(patch(s.id), -w, -w * .56, w * 2, w * 1.12);
      const heat = 1 - age / (s.house ? GLOW * 1.8 : GLOW);
      if (heat > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = was * s.thin * heat * (.62 + .2 * Math.sin(now * 2.1 + s.id) + .1 * Math.sin(now * 5.3 + s.id * 2)); g.drawImage(embers(), -w * .5, -w * .28, w, w * .56); stats.glowing++; }
      g.restore();
    }
    g.globalAlpha = was;
  }
  // Wisps: the newest first, and thinner as it cools. `add`: a plume of hearth-smoke-v1.
  function smoke(v, now, add) {
    let n = 0; stats.smoke = 0; if (!spots.length || !add) return;
    for (let i = spots.length - 1; i >= 0 && n < PLUMES; i--) {
      const s = spots[i], age = now - s.since, life = s.house ? SMOKE.house : SMOKE.tree; if (age < 0 || age > life || !v.seen(s.x, s.y)) continue;
      const own = hash(s.id, 81); if (!s.house && own > .72) continue;
      for (let k = 0; k < (s.house ? 2 : 1) && n < PLUMES; k++) {
        const [X, Y] = v.at(s.x + (hash(s.id, 82 + k) - .5) * s.r * .8, s.y + (hash(s.id, 92 + k) - .5) * s.r * .3, .2); if (X < -80 || X > innerWidth + 80 || Y < 0 || Y > innerHeight + 120) continue;
        add(X, Y, v.zoom * (s.house ? 1.5 : 1.1) * (.45 + .55 * (1 - age / life)), (own + k * .41) % 1, s.house && k === 0); n++;
      }
    }
    stats.smoke = n;
  }
  // What still glows, for the colour of the night (night-fire-v1).
  const glowing = now => spots.filter(s => now - s.since < GLOW).map(s => ({ id: s.id, x: s.x, y: s.y, burning: (1 - (now - s.since) / GLOW) * s.thin * .5, r: s.r }));
  root.NRTS?.events?.on?.('game:reset', () => { spots = []; at = -9; });
  root.__BURNT_LAND_V1__ = Object.freeze({ version: '1.0', watch, look, trunk, charred, ground, smoke, glowing, drew: () => { stats.trunks++; }, stays: STAY, stats: () => ({ ...stats }) });
  root.NRTS?.subsystems?.register?.('burnt-land-v1', root.__BURNT_LAND_V1__, { phase: 'rendering', legacyBridge: false, responsibility: 'black trunks, walls and earth where a fire has been, glowing and smoking for a while' });
})(window);
