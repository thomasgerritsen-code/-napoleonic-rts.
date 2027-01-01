'use strict';
// What lies and grows along the water, sharp, where the painted ground is soft from close by. On the sea: a line of
// weed and shells left by the tide, marram at the edge of the sand, boulders on the rocky stretches. By the river and
// the lakes: stands of reed and reed mace, sedge, stones, water lilies on the lakes. Everything has its fixed place,
// worked out a piece of the map at a time when it first comes in sight. It goes into the ground picture that
// iso-view-v1 keeps: a frame costs nothing extra.
(function installShoreDetail(root) {
  if (root.__NRTS_SERVER__ || root.__SHORE_DETAIL_V1__) return;
  const FROM = .6, CELL = 320, STEP = 7, SIZES = [1, 1.4, 2, 2.8, 4], stats = { placed: 0, drawn: 0, cold: 0, ms: 0 };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  // Slowly changing chance: thick here, bare there.
  const slow = (x, y, size, salt) => {
    const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), e = t => t * t * (3 - 2 * t), a = e(u - i), b = e(v - j), h = (p, q) => hash(p + salt * 17, q - salt * 5);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  const between = (x, a, b, c, d) => Math.max(0, Math.min(1, (x - a) / (b - a || 1), (d - x) / (d - c || 1)));
  // Game px from the water's edge: above nought ashore, below in the water.
  const ashore = (x, y) => typeof riverHitV067 === 'function' && typeof RIVER_NAV_HALF_WIDTH_V067 === 'number' ? (riverHitV067(x, y)?.distance ?? Infinity) - RIVER_NAV_HALF_WIDTH_V067 : Infinity;

  // Kinds: box (game px), foot (part of the box above the ground point), variants.
  const KIND = { pebble: [9, .5, 5], shell: [7, .5, 4], weed: [24, .5, 4], ripple: [44, .5, 3], marram: [34, .82, 5], boulder: [52, .62, 6], wetrock: [52, .62, 4], reed: [56, .88, 6], sedge: [26, .82, 4], lily: [22, .5, 4], floe: [34, .5, 5] };
  const LASTS = { boulder: 1, wetrock: 1, reed: .9, marram: .6, floe: 1 };      // what still shows when snow lies, and how much
  const cells = new Map(), pictures = new Map(); let warm;
  // Sand or rock: the painting knows. Read once, small.
  function readGround(ground) {
    warm = null; if (!root.__SEA_V1__ || !ground?.img) return;
    try {
      const w = Math.round(ground.img.width / 8), h = Math.round(ground.img.height / 8), c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(ground.img, 0, 0, w, h); warm = { w, h, k: ground.k / 8, pad: ground.pad / 8, d: g.getImageData(0, 0, w, h).data };
    } catch (_) { warm = null; }
  }
  function sandy(x, y, d) {
    if (!warm) return true; const s = root.__SEA_V1__.shoreward(x, y), q = 40 - Math.max(-20, Math.min(100, d)), X = Math.round((x + s.x * q) * warm.k), Y = Math.round(warm.pad + (y + s.y * q) * warm.k / 2);
    const i = (Math.max(0, Math.min(warm.h - 1, Y)) * warm.w + Math.max(0, Math.min(warm.w - 1, X))) * 4; return warm.d[i] > 182 && warm.d[i] - warm.d[i + 2] > 58;
  }
  function fill(ci, cj) {
    const out = [], sea = !!root.__SEA_V1__, cx = (ci + .5) * CELL, cy = (cj + .5) * CELL; if (ashore(cx, cy) > CELL * .72 + 140 || ashore(cx, cy) < -CELL * .72 - 60) return out;
    const n = Math.ceil(CELL / STEP), road = (x, y) => typeof roadNetworkAtV066 === 'function' && !!roadNetworkAtV066(x, y);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const gx = ci * n + i, gy = cj * n + j, x = ci * CELL + (i + hash(gx, gy)) * STEP, y = cj * CELL + (j + hash(gy, gx + 9)) * STEP;
      const d = ashore(x, y); if (!(d > -60 && d < 132)) continue;
      const r = hash(gx + 31, gy * 3), q = hash(gx * 5, gy + 77), size = hash(gy + 41, gx * 7); let kind = null, k = 1;
      if (sea) {
        const sand = sandy(x, y, d);
        if (sand) {
          const line = 17 + (slow(x, y, 90, 3) - .5) * 16, thick = slow(x, y, 130, 4);
          if (d > 7 && Math.abs(d - line) < 5.5 && r < .08 + thick * .42) { kind = q < .68 ? 'weed' : q < .86 ? 'shell' : 'pebble'; k = .55 + size * .6; }
          else if (r < .34 * between(d, 50, 92, 100, 130) * (.25 + slow(x, y, 70, 6) * 1.5)) { kind = 'marram'; k = .55 + size * .6; }
          else if (d > 24 && d < 66 && r > .985) { kind = 'ripple'; k = .7 + size * .6; }
          else if (d > 9 && d < 92 && r > .955) { kind = q < .3 ? 'shell' : 'pebble'; k = .5 + size ** 3; }
        } else {
          const thick = slow(x, y, 85, 8);
          if (d > -24 && d < 7 && r < .035 * (.3 + thick * 1.6)) { kind = 'wetrock'; k = .28 + size ** 2 * .62; }
          else if (r < .085 * between(d, 4, 12, 62, 104) * (.25 + thick * 1.7)) { kind = 'boulder'; k = .16 + size ** 3 * between(d, -9, 4, 20, 190) * .85; }
          else if (r > 1 - .2 * between(d, 5, 9, 78, 100)) { kind = 'pebble'; k = .5 + size ** 2 * 1.1; }
          else if (r > .42 && r < .42 + .24 * between(d, 46, 90, 98, 130)) { kind = 'marram'; k = .45 + size * .5; }
        }
      } else {
        const stand = slow(x, y, 105, 11), lake = Number.isFinite(root.__LAKES_V1__?.off(x, y) ?? Infinity);
        if (stand > .47 && r < .3 * between(d, -9, 1, 16, 34) * Math.min(1, (stand - .47) * 7)) { kind = 'reed'; k = .5 + size * .45; }
        else if (lake && d < -16 && d > -58 && slow(x, y, 75, 12) > .6 && r < .2) { kind = 'lily'; k = .6 + size * .6; }
        else if (r > .5 && r < .5 + .16 * between(d, 1, 8, 20, 44)) { kind = 'sedge'; k = .6 + size * .6; }
        else if (stand < .5 && r > 1 - .1 * between(d, -3, 3, 14, 26)) { kind = 'pebble'; k = .7 + size ** 2 * 1.5; }
      }
      // In winter alone: cakes of ice that the surf grinds round and pushes up against the shore.
      if (sea && !kind && d > -46 && d < 9 && hash(gx * 3, gy * 7) < .2 * between(d, -46, -8, 2, 9) * (.15 + slow(x, y, 110, 14) * 1.5)) { kind = 'floe'; k = .22 + size ** 2 * .7; }
      if (!kind || d > 0 && road(x, y)) continue;
      // What the tide leaves lies along the water: the way the shore runs, as it looks on the screen.
      let turn = 0; if (kind === 'weed' || kind === 'ripple') { const t = root.__SEA_V1__.shoreward(x, y); turn = Math.atan(t.x * -.5 / (Math.abs(t.y) > .05 ? t.y : .05)) + (q - .5) * .5; }
      out.push([x, y, kind, Math.floor(hash(gx + 3, gy + 5) * KIND[kind][2]), k, turn]); stats.placed++;
    }
    return out.sort((a, b) => a[1] - b[1]);
  }

  function picture(kind, way, scale, cold) {
    const id = kind + way + '@' + scale + (cold ? 'c' : ''); let c = pictures.get(id); if (c) return c;
    const [box, foot] = KIND[kind], S = Math.ceil(box * scale); c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.scale(S / box, S / box);
    const salt = kind.length * 31 + kind.charCodeAt(0) + way * 7, r = (i, k) => hash(salt + i * 3.1, k + .5), m = box / 2, f = box * foot, pick = (list, i, k) => list[Math.floor(r(i, k) * list.length)]; g.lineCap = 'round'; g.lineJoin = 'round';
    const oval = (x, y, a, b, turn, paint) => { g.fillStyle = paint; g.beginPath(); g.ellipse(x, y, a, b, turn, 0, 7); g.fill(); };
    if (kind === 'pebble') { const w = 1.3 + r(1, 1) * .8, h = w * .66; oval(m + w * .4, m + h * .5, w * 1.15, h * .9, 0, 'rgba(48,38,26,.4)'); oval(m, m, w, h, r(3, 1) - .5, ['#8f887a', '#a59c88', '#7b766c', '#b5a98f', '#95826b'][way]); oval(m - w * .25, m - h * .35, w * .5, h * .35, 0, 'rgba(244,238,220,.5)'); }
    else if (kind === 'shell') { const w = 1.3; oval(m + .5, m + .5, w * 1.1, w * .7, 0, 'rgba(90,66,40,.35)'); oval(m, m, w, w * .72, r(1, 1) * 3, ['#f6efe2', '#efd9c6', '#e4d5c8', '#f3e6d2'][way]); g.strokeStyle = 'rgba(160,120,96,.6)'; g.lineWidth = .35; g.beginPath(); g.moveTo(m - .7, m); g.lineTo(m + .8, m - .3); g.stroke(); }
    else if (kind === 'weed') for (let i = 0; i < 16; i++) {
      // Strands washed up over and through each other, a few bladders and crumbs between them.
      let x = m + (r(i, 2) - .5) * 15, y = m + (r(i, 3) - .5) * 5.5, a = (r(i, 4) - .5) * 1.6; const l = 1.2 + r(i, 5) * 1.5; g.strokeStyle = pick(['#4b4427', '#64552f', '#575a31', '#7a6840', '#8a7a50'], i, 6); g.globalAlpha = .4 + r(i, 9) * .35; g.lineWidth = .35 + r(i, 7) * .55;
      g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { const px = x, py = y; x += Math.cos(a) * l; y += Math.sin(a) * l * .7; a += (r(i, 10 + k) - .5) * 2.4; g.quadraticCurveTo(px + Math.cos(a) * l * .5, py + Math.sin(a) * l * .5, x, y); } g.stroke(); if (i % 3 === 0) oval(x, y, .6, .45, 0, '#4a4226');
    }
    else if (kind === 'ripple') for (let i = 0; i < 5; i++) {
      const y = m + (i - 2) * 3.4, l = 9 + r(i, 1) * 8, x = m + (r(i, 2) - .5) * 9; for (const [dy, paint] of [[0, 'rgba(112,82,46,.16)'], [-.9, 'rgba(255,246,218,.3)']]) { g.strokeStyle = paint; g.lineWidth = .9; g.beginPath(); g.moveTo(x - l, y + dy + 1); g.quadraticCurveTo(x - l / 3, y + dy - 1.6, x, y + dy); g.quadraticCurveTo(x + l / 2, y + dy + 1.5, x + l, y + dy); g.stroke(); }
    }
    else if (kind === 'floe') {
      const w = box * .33, h = w * (.46 + r(1, 1) * .1), ring = (k, dy) => { g.beginPath(); for (let i = 0; i <= 11; i++) { const a = i / 11 * 6.283, q = k * (.84 + r(i % 11, 2) * .26); g.lineTo(m + Math.cos(a) * w * q, m + dy + Math.sin(a) * h * q); } g.closePath(); g.fill(); };
      g.fillStyle = 'rgba(18,52,62,.32)'; ring(1.1, 2.2); g.fillStyle = '#9fbccb'; ring(1, 1.3); g.fillStyle = '#dfeaf0'; ring(1, 0); g.fillStyle = '#f6fafc'; ring(.8, -.3);
      g.strokeStyle = 'rgba(140,172,190,.55)'; g.lineWidth = .5; g.beginPath(); g.moveTo(m - w * .5, m + (r(2, 3) - .5) * h); g.lineTo(m + (r(3, 3) - .5) * w * .4, m + (r(4, 3) - .5) * h * .5); g.lineTo(m + w * .6, m + (r(5, 3) - .5) * h); g.stroke();
    }
    else if (kind === 'lily') {
      for (let i = 0; i < 6; i++) { const x = m + (r(i, 1) - .5) * 15, y = m + (r(i, 2) - .5) * 8, w = 1.9 + r(i, 3) * 1.5, a = r(i, 4) * 6; oval(x + .4, y + .6, w, w * .55, 0, 'rgba(14,34,40,.35)'); g.fillStyle = pick(['#5d7f45', '#6f8f4e', '#4f7040', '#83995a'], i, 5); g.beginPath(); g.moveTo(x, y); g.ellipse(x, y, w, w * .55, 0, a, a + 5.7); g.closePath(); g.fill(); g.strokeStyle = 'rgba(214,228,168,.5)'; g.lineWidth = .3; g.stroke(); }
      if (way < 2) { const x = m + 2, y = m - 1; for (let i = 0; i < 6; i++) oval(x + Math.cos(i * 1.05) * .9, y + Math.sin(i * 1.05) * .5 - .4, .8, .5, i * 1.05, '#f7f1ea'); oval(x, y - .5, .45, .35, 0, '#e8bf4a'); }
    }
    else if (kind === 'boulder' || kind === 'wetrock') {
      const wet = kind === 'wetrock', w = box * .3, h = w * (.62 + r(1, 1) * .28), N = 9, p = Array.from({ length: N }, (_, i) => { const a = i / N * 6.283 + (r(i, 2) - .5) * .4, k = .82 + r(i, 3) * .26; return [m + Math.cos(a) * w * k, f - h * .55 + Math.sin(a) * h * k]; });
      const shape = (list) => { g.beginPath(); list.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); };
      if (wet) { for (let i = 0; i < 9; i++) oval(m + (r(i, 11) - .5) * w * 2.3, f + h * .2 + (r(i, 12) - .5) * h * .7, w * (.2 + r(i, 13) * .3), h * .13, 0, 'rgba(236,246,240,.34)'); }
      else { oval(m + w * .34, f - h * .06, w * 1.08, h * .55, .08, 'rgba(36,30,26,.3)'); oval(m + w * .12, f + h * .02, w * .95, h * .42, 0, 'rgba(30,25,20,.32)'); }
      const tone = pick([['#aaa294', '#7d7668', '#4b463e'], ['#b3a791', '#857a66', '#504638'], ['#a09c96', '#736f6a', '#44423f']], 1, 4), q = g.createLinearGradient(m - w * .5, f - h * 1.5, m + w * .6, f + h * .4); q.addColorStop(0, tone[0]); q.addColorStop(.5, tone[1]); q.addColorStop(1, tone[2]); g.fillStyle = q; shape(p); g.fill();
      // Flat top towards the light, a dark face away from it, cracks and lichen.
      g.save(); shape(p); g.clip(); const t = p.map(([x, y]) => [m - w * .12 + (x - m) * .68, f - h * .84 + (y - f + h * .55) * .5]); g.fillStyle = 'rgba(232,224,204,.34)'; shape(t); g.fill();
      g.fillStyle = 'rgba(34,29,25,.24)'; g.beginPath(); g.moveTo(m + w * .25, f - h * .6); g.lineTo(m + w * 1.2, f - h * 1.1); g.lineTo(m + w * 1.1, f + h); g.lineTo(m + w * .05, f + h); g.closePath(); g.fill();
      for (let i = 0; i < 4; i++) { let x = m + (r(i, 5) - .5) * w * 1.3, y = f - h * (1.2 - r(i, 6) * .7); g.strokeStyle = 'rgba(36,31,27,.42)'; g.lineWidth = .5; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 3; k++) g.lineTo(x += (r(i, 7 + k) - .45) * w * .4, y += h * (.12 + r(i, 10 + k) * .18)); g.stroke(); }
      for (let i = 0; i < 9; i++) oval(m + (r(i, 14) - .5) * w * 1.5, f - h * (1.25 - r(i, 15) * .8), .5 + r(i, 16) * 1.1, .4 + r(i, 17) * .5, 0, r(i, 18) < .4 ? 'rgba(190,176,104,.35)' : 'rgba(60,55,48,.2)');
      if (cold) { g.fillStyle = '#eef3f8'; shape(t.map(([x, y], i) => [m - w * .04 + (x - m) * 1.22, y - h * .16 + (r(i, 19) - .5) * h * .22])); g.fill(); g.fillStyle = 'rgba(176,196,216,.5)'; g.beginPath(); g.ellipse(m + w * .35, f - h * .78, w * .5, h * .2, .2, 0, 7); g.fill(); }
      if (wet) { const d = g.createLinearGradient(0, f - h * .55, 0, f + h * .35); d.addColorStop(0, 'rgba(26,36,34,0)'); d.addColorStop(1, 'rgba(26,40,38,.72)'); g.fillStyle = d; g.fillRect(0, 0, box, box); }
      g.restore(); if (wet) for (let i = 0; i < 5; i++) { g.strokeStyle = 'rgba(244,250,246,.6)'; g.lineWidth = .9; g.beginPath(); g.ellipse(m, f - h * .1, w * (1 + i * .06), h * (.44 + i * .05), 0, .3 + r(i, 20) * 2, .8 + r(i, 20) * 2); g.stroke(); }
    }
    else if (kind === 'reed') {
      oval(m + 3, f, 12, 3.4, 0, 'rgba(22,30,14,.26)');
      const green = cold ? ['#b79f66', '#c9b27a', '#a58c57', '#d8c48e', '#8f7a4c'] : ['#54683a', '#66783f', '#788648', '#8c9450', '#a19a5a', '#475b34'];
      for (let i = 0; i < 30; i++) { const x = m + (r(i, 1) - .5) * 22, y = f + (r(i, 2) - .6) * 5, h = 19 + r(i, 3) * 23, lean = (r(i, 4) - .38) * h * .42; g.globalAlpha = .88; g.strokeStyle = pick(green, i, 5); g.lineWidth = .7 + r(i, 6) * .6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + lean * .15, y - h * .65, x + lean, y - h); g.stroke(); }
      for (let i = 0; i < 3 + way % 3; i++) { const x = m + (r(i, 31) - .5) * 17, y = f - 1, h = 30 + r(i, 32) * 11, lean = (r(i, 33) - .4) * 6; g.strokeStyle = cold ? '#a08a55' : '#7a7c46'; g.lineWidth = .7; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * .6, x + lean, y - h); g.stroke(); g.strokeStyle = '#5b3d24'; g.lineWidth = 1.9; g.beginPath(); g.moveTo(x + lean * .93, y - h * .97); g.lineTo(x + lean * .8, y - h * .83); g.stroke(); g.strokeStyle = 'rgba(176,128,82,.65)'; g.lineWidth = .5; g.beginPath(); g.moveTo(x + lean * .93 - .5, y - h * .96); g.lineTo(x + lean * .8 - .5, y - h * .84); g.stroke(); }
    }
    else {
      const dune = kind === 'marram', h0 = dune ? 11 : 8, many = dune ? 24 : 17, tones = cold ? ['#c2ae7c', '#d2c194', '#ab976a'] : dune ? ['#7d8a52', '#93985d', '#a9a56a', '#bdb47c', '#6b7c4a'] : ['#4f6836', '#627c40', '#778d4c', '#8b9a56']; oval(m + 2, f, box * .24, box * .07, 0, 'rgba(50,44,22,.24)');
      for (let i = 0; i < many; i++) { const a = (r(i, 1) - .5) * 2, x = m + a * box * .11, y = f + (r(i, 2) - .5) * 2, h = h0 * (.7 + r(i, 3) * .9), lean = (a + .25) * h * .62; g.globalAlpha = .9; g.strokeStyle = pick(tones, i, 4); g.lineWidth = .5 + r(i, 5) * .4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + lean * .25, y - h * .8, x + lean, y - h * (.95 - Math.abs(a) * .3)); g.stroke(); }
    }
    pictures.set(id, c); return c;
  }

  // How far down the snow comes by the sea: the waves wash a ragged strip of the beach clean. One line to an island, in game px.
  let edges = null;
  function snowline() {
    if (edges) return edges; const S = root.__SEA_V1__; if (!S) return edges = [];
    return edges = S.islands.map(({ shore }) => shore.flatMap(([ax, ay], n) => {
      const [bx, by] = shore[(n + 1) % shore.length], many = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 7));
      return Array.from({ length: many }, (_, i) => { const x = ax + (bx - ax) * i / many, y = ay + (by - ay) * i / many, t = S.shoreward(x, y), d = 9 + slow(x, y, 75, 21) * 20 + slow(x, y, 15, 22) * 9; return [x + t.x * d, y + t.y * d]; });
    }));
  }
  // The thin slush before it and the low step of the snow itself.
  function slush(g, zoom, v) {
    if (v.strength < .03) return; const was = g.globalAlpha; g.lineJoin = 'round';
    for (const line of snowline()) {
      g.beginPath(); let on = false; for (const [x, y] of [...line, line[0]]) { const X = v.sx(x); if (X < v.part[0] - 60 || X > v.part[2] + 60) { on = false; continue; } const Y = v.gy(x, y); if (on) g.lineTo(X, Y); else { g.moveTo(X, Y); on = true; } }
      for (const [wide, paint] of [[13, 'rgba(226,234,240,.28)'], [7, 'rgba(232,239,244,.4)'], [2.4, 'rgba(150,172,190,.3)']]) { g.globalAlpha = was * v.strength; g.strokeStyle = paint; g.lineWidth = wide * zoom; g.stroke(); }
    }
    g.globalAlpha = was;
  }

  // v as for road-detail-v1; ground: iso-view's painted ground. Called a second time over the snow (cold): what stands out of it.
  function draw(g, zoom, v, ground, cold = false) {
    if (zoom < FROM || v.strength < .03) return stats.drawn = 0; if (warm === undefined) readGround(ground);
    const at = zoom * v.dpr, scale = SIZES.find(s => s >= at * .92) || SIZES.at(-1), [x0, y0, x1, y1] = v.part, was = g.globalAlpha, c = i => Math.floor(i / CELL); let n = 0;
    const alpha = was * v.strength * Math.min(1, (zoom - FROM) / .25 + .25);
    for (let j = c(v.top - 30); j <= c(v.bottom + 60); j++) for (let i = c(v.left - 40); i <= c(v.right + 40); i++) {
      const id = i + j * 1000; let cell = cells.get(id); if (!cell) { const t = performance.now(); cells.set(id, cell = fill(i, j)); stats.ms = Math.max(stats.ms, performance.now() - t); }
      for (const [x, y, kind, way, size, turn] of cell) {
        const X = v.sx(x), [box, foot] = KIND[kind], d = box * zoom * size; if (X + d < x0 || X - d > x1) continue; const Y = v.gy(x, y); if (Y + d < y0 || Y - d > y1) continue;
        if (cold ? !LASTS[kind] : kind === 'floe') continue; g.globalAlpha = alpha * (cold ? LASTS[kind] : 1);
        if (turn) { g.save(); g.translate(X, Y); g.rotate(turn); g.drawImage(picture(kind, way, scale, cold), -d / 2, -d / 2, d, d); g.restore(); } else g.drawImage(picture(kind, way, scale, cold), X - d / 2, Y - d * foot, d, d);
        n++;
      }
    }
    g.globalAlpha = was; if (cold) return stats.cold = n; return stats.drawn = n;
  }
  root.__SHORE_DETAIL_V1__ = Object.freeze({ draw, snowline, slush, ashore, stats: () => ({ ...stats, pictures: pictures.size, cells: cells.size }), all: () => [...cells.values()].flat() });
})(window);
