'use strict';
// Drawing of the stone walls a player lays, as one fort (combat/fort-ring-v1.js),
// in the 2.5D view. In this view the face of a wall is a parallelogram whatever
// its length and angle, so it is not put together from pictures of pieces: the
// material (scripts/make-fort-skin.py, the colours of the fortress) is laid on
// whole faces, that meet exactly at every corner and follow the hills. Yard,
// paths and the earth of the rampart are one sheet on the ground. Both are
// drawn once and kept until something changes. `v` is the view of fieldworks-art-v1.
(function installFortRingArt(root) {
  const PPM = 22.5, LIFT = 0.866, TILE = 62, FINE = 2.4;    // tile pixels per metre; canvas pixels per game pixel
  const TILES = { stone: [0, 0, 512, 192], brick: [0, 192, 512, 64], turf: [0, 256, 256, 256], path: [256, 256, 256, 256], plank: [512, 0, 256, 128], slate: [512, 128, 256, 128] };
  const OUT = 8, IN = 6, DECK = 42, GUNDECK = 64, SLOPE = 17, HIGH = 1.5, LOW = 1.2, HEAVY = 2.05, GATE = 2.6, ARCH = 1.8, SILL = 0.8;
  let skin = null, loading = null; const stats = { walls: 0, sheets: 0 };
  function load(dir, loadImage) {
    return loading ||= loadImage(dir + 'skin.webp').then(image => {
      const made = {};
      for (const [name, [x, y, w, h]] of Object.entries(TILES)) { const c = made[name] = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(image, x, y, w, h, 0, 0, w, h); }
      made.ashlar = dressed(made.stone); skin = made;
    }).catch(e => { console.warn('fort skin', e); setTimeout(() => { loading = null; }, 5000); });
  }
  const hash = (a, b) => { let h = Math.imul(Math.round(a) * 374761393 + b * 668265263, 1274126177) >>> 0; h ^= h >>> 13; return (Math.imul(h, 1103515245) >>> 0) / 4294967296; };
  // Dressed blocks in even courses, laid over the grain of the rough stone: the strengthened walls.
  function dressed(stone) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), W = 64, H = 26; c.width = W * 8; c.height = H * 8;
    g.drawImage(stone, 0, 0, stone.width, stone.height, 0, 0, c.width, c.height);
    for (let y = 0; y < 8; y++) for (let x = -1; x < 8; x++) {
      const X = x * W + (y & 1) * W / 2, Y = y * H, k = hash((x + 8) % 8 + 1, y + 70); g.fillStyle = ['rgba(196,178,138,.66)', 'rgba(178,160,122,.68)', 'rgba(206,190,152,.66)', 'rgba(164,147,114,.7)'][k * 4 | 0]; g.fillRect(X, Y, W, H);
      g.fillStyle = 'rgba(255,248,222,.4)'; g.fillRect(X + 2, Y + 2, W - 4, 2); g.fillStyle = 'rgba(44,34,16,.62)'; g.fillRect(X, Y + H - 2, W, 2.6); g.fillRect(X + W - 2, Y, 2.6, H);
    }
    return c;
  }
  const ring = () => root.__FORT_RING_V1__;

  // ---- lines beside the wall ----
  function ways(line) {
    if (line.ways) return line.ways;
    const p = line.points, n = p.length - 1, t = []; let run = 0; const start = [];
    for (let i = 0; i < n; i++) { const dx = p[i + 1].x - p[i].x, dy = p[i + 1].y - p[i].y, l = Math.hypot(dx, dy) || 1; t.push({ x: dx / l, y: dy / l, l, nx: dy / l, ny: -dx / l }); start.push(run); run += l; }
    return line.ways = { t, start, at: new Map() };
  }
  // The line `d` px out from the wall (inward: negative), mitred at the corners.
  function beside(line, d) {
    const w = ways(line); let q = w.at.get(d); if (q) return q;
    const p = line.points, n = w.t.length; q = [];
    for (let i = 0; i <= n; i++) {
      const a = w.t[i ? i - 1 : line.closed ? n - 1 : 0], b = w.t[i < n ? i : line.closed ? 0 : n - 1], x = a.nx + b.nx, y = a.ny + b.ny, k = Math.min(2.4, 2 / Math.max(0.2, x * x + y * y));
      q.push({ x: p[i].x + x * k * d, y: p[i].y + y * k * d });
    }
    w.at.set(d, q); return q;
  }
  const mix = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });

  // ---- how high a piece stands ----
  const built = s => s.complete ? 1 : Math.max(0.12, s.construction);
  // Of dressed stone: a strengthened wall, and the gun place that stands between two of them.
  const strongAt = (line, i) => { const s = line.pieces[i]; return !!s && !s.ruin && (s.level === 2 || s.type === 'fieldbattery' && s.complete && [-1, 1].every(way => { const j = next(line, i, way); return j >= 0 && line.pieces[j].level === 2; })); };
  function high(line, i) {
    const s = line.pieces[i]; if (!s || s.palisade) return 0;
    if (s.ruin) return 0.25;
    return (s.type === 'fieldgate' ? GATE : strongAt(line, i) ? HEAVY : line.closed || s.type === 'fieldbattery' || line.decks?.has(s.id) ? HIGH : LOW) * built(s);
  }
  const next = (line, i, way) => { const n = line.pieces.length, j = i + way; return line.closed ? (j + n) % n : j < 0 || j >= n ? -1 : j; };

  // ---- one piece of wall on a canvas of its own ----
  const kept = new WeakMap();
  function keyOf(line, i) {
    const s = line.pieces[i], beside = j => j < 0 ? 0 : Math.round(high(line, j) * 10);
    return `${Math.round((line.decks?.get(s.id)?.up || 0) * 20)},${s.x | 0},${s.y | 0},${s.length | 0},${Math.round(high(line, i) * 20)},${s.ruin ? 1 : 0}${s.complete && s.hp < s.maxHp * 0.6 ? 1 : 0}${s.complete ? 1 : 0}${strongAt(line, i) ? 1 : 0}${s.upgrade > 0 ? 1 : 0}${s.open ? 1 : 0}${s.side[0]}${line.closed ? 1 : 0},${beside(next(line, i, -1))},${beside(next(line, i, 1))},${line.pieces.length}`;
  }
  function piece(line, i, v) {
    const s = line.pieces[i], key = keyOf(line, i), old = kept.get(s);
    if (old?.key === key) return old;
    const w = ways(line), t = w.t[i], gate = s.type === 'fieldgate' && !s.ruin, H = high(line, i), out = gate ? OUT + 3 : strongAt(line, i) ? OUT + 3 : OUT, inn = gate ? IN + 6 : IN;
    const R = [v.rise(line.points[i].x, line.points[i].y), v.rise(line.points[i + 1].x, line.points[i + 1].y)], mid = v.rise(s.x, s.y);
    // Screen place (game px, from the foot of the piece's middle) of a point `u` along, on the outer or inner line, `up` metres high.
    const spot = (u, off, up) => { const e = beside(line, off), q = mix(e[i], e[i + 1], u); return [q.x - s.x, (q.y - s.y) * 0.5 - (R[0] + (R[1] - R[0]) * u - mid) - up * LIFT * PPM]; }, at = (u, outer, up) => spot(u, outer ? out : -inn, up);
    const heavy = !gate && strongAt(line, i), edge = heavy || s.upgrade > 0 ? 18 : 9;
    const spots = [0, 1].flatMap(u => [at(u, true, 0), at(u, false, 0)]), rise = (gate ? GATE + 3.4 : Math.max(H, 0.6)) * LIFT * PPM + 6;
    const x0 = Math.min(...spots.map(p => p[0])) - edge, x1 = Math.max(...spots.map(p => p[0])) + edge, y0 = Math.min(...spots.map(p => p[1])) - rise, y1 = Math.max(...spots.map(p => p[1])) + (edge > 9 ? 13 : 7);
    const canvas = document.createElement('canvas'); canvas.width = Math.ceil((x1 - x0) * FINE); canvas.height = Math.ceil((y1 - y0) * FINE);
    const g = canvas.getContext('2d'); g.setTransform(FINE, 0, 0, FINE, -x0 * FINE, -y0 * FINE);
    const c = { g, s, t, at, spot, out, inn, heavy, i, L: t.l, run: w.start[i], thick: out + inn, H, foot: line.decks?.get(s.id)?.up || 0 };
    if (s.ruin) ruin(c); else if (gate) portal(c, line, i); else wall(c, line, i);
    if (s.upgrade > 0) scaffold(c);
    root.__SNOW_COVER_V1__?.frost(canvas, { cap: gate ? 5 : 0, old: old?.canvas });
    const made = { key, canvas, x: x0, y: y0, w: canvas.width / FINE, h: canvas.height / FINE }; kept.set(s, made); stats.walls++; return made;
  }
  // A parallelogram a-b (top, left to right) down to d, covered with a tile: `long` and `deep` in metres.
  function face(g, tile, a, b, d, long, deep, from = 0, top = 0, bleed = 0.35) {
    if (deep <= 0 || long <= 0) return;
    const W = long * TILE, D = deep * TILE; g.save(); g.transform((b[0] - a[0]) / W, (b[1] - a[1]) / W, (d[0] - a[0]) / D, (d[1] - a[1]) / D, a[0], a[1]);
    const e = bleed * W / Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
    if (typeof tile === 'string' && skin[tile]) { const m = skin[tile], fx = ((from * TILE) % m.width + m.width) % m.width, fy = (top * TILE) % m.height; g.translate(-fx, -fy); g.fillStyle = g.createPattern(m, 'repeat'); g.fillRect(fx - e, fy, W + 2 * e, D); }
    else { g.fillStyle = tile; g.fillRect(-e, 0, W + 2 * e, D); }
    g.restore();
  }
  function flat(g, tile, pts, tint = 0) {
    g.save(); g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.lineWidth = 0.7; g.lineJoin = 'round';
    if (skin[tile]) { const m = g.createPattern(skin[tile], 'repeat'), k = PPM / TILE; m.setTransform(new DOMMatrix([k, 0, 0, k * 0.5, 0, 0])); g.fillStyle = g.strokeStyle = m; } else g.fillStyle = g.strokeStyle = tile;
    g.fill(); g.stroke(); if (tint) { g.fillStyle = tint < 0 ? `rgba(18,16,8,${-tint})` : `rgba(255,244,206,${tint})`; g.fill(); }
    g.restore();
  }
  // Light from the upper left: how much a face looking (nx, ny) is lit or shaded.
  const light = (nx, ny) => -nx * 0.2 + (ny > 0 ? -0.02 : 0);
  const shade = (g, k, ...f) => { if (Math.abs(k) > 0.015) face(g, k < 0 ? `rgba(20,16,8,${-k * 1.5})` : `rgba(255,240,200,${k})`, ...f, 0, 0); };
  // The face of the wall towards us between u0 and u1, from `low` to `top` metres.
  function front(c, u0, u1, low, top, plain) {
    const { g, t, at, L } = c, outer = t.ny > 0, show = outer || !c.foot; if (Math.abs(t.ny) < 0.02 || top <= low) return;
    // Left to right on the screen.
    const flip = (at(u1, outer, 0)[0] < at(u0, outer, 0)[0]), [a, b] = flip ? [u1, u0] : [u0, u1], long = (u1 - u0) * L / PPM, from = (flip ? -(c.run + u1 * L) : c.run + u0 * L) / PPM;
    const strip = (tile, h1, h0, skip = 0) => face(g, tile, at(a, outer, h1), at(b, outer, h1), at(a, outer, h0), long, h1 - h0, from, skip);
    if (c.heavy) { strong(c, u0, u1, low, top, plain, a, b, long, from, strip); return; }
    const brick = plain ? 0 : Math.min(top - low, show ? 0.42 : top - low);
    strip('stone', top - brick, low, 0.1); if (brick) strip('brick', top, top - brick);
    shade(g, light(outer ? t.nx : -t.nx, 1), at(a, outer, top), at(b, outer, top), at(a, outer, low), long, top - low);
    if (brick && show) { strip('#c9b88f', top - brick, top - brick - 0.075); strip('rgba(24,18,8,.38)', top - brick - 0.075, top - brick - 0.14); }
    // Damp at the foot.
    if (low < 0.1) { strip('rgba(40,36,16,.22)', Math.min(top, 0.42), low); strip('rgba(34,34,14,.3)', Math.min(top, 0.18), low); }
  }
  // A strengthened wall: dressed blocks on a sloping foot, a cordon under the parapet and piers against the pressure of the earth.
  const FOOT = 0.62, BATTER = 5;
  function strong(c, u0, u1, low, top, plain, a, b, long, from, strip) {
    const { g, t, at, spot, out } = c, outer = t.ny > 0, k = light(outer ? t.nx : -t.nx, 1), foot = outer && top > FOOT ? FOOT : low;
    strip('ashlar', top, foot); shade(g, k, at(a, outer, top), at(b, outer, top), at(a, outer, foot), long, top - foot);
    if (outer && foot) {
      const f = [spot(a, out, foot), spot(b, out, foot), spot(a, out + BATTER, 0)]; face(g, 'ashlar', ...f, long, foot + 0.1, from, 0.2); shade(g, k + 0.03, ...f, long, foot + 0.1);
      strip('rgba(255,246,214,.35)', foot + 0.03, foot - 0.02); face(g, 'rgba(38,34,14,.3)', spot(a, out + BATTER - 1.6, 0.2), spot(b, out + BATTER - 1.6, 0.2), spot(a, out + BATTER, 0), long, 0.2);
    }
    if (plain) return;
    const cord = Math.min(top - 0.42, HEAVY - 0.42); if (cord < foot + 0.2) return;
    strip('rgba(24,18,8,.42)', cord - 0.09, cord - 0.19); strip('#d9cba7', cord, cord - 0.1); strip('rgba(255,250,228,.55)', cord, cord - 0.035);
  }
  // One pier: its front, the side we see, and the sloping cap.
  function pier(c, u, wide) {
    const { g, t, spot, out, run, L } = c; if (t.ny < 0.05) return;
    const e = wide / 2 / L, top = 1.28, far = out + BATTER + 1.5, near = out - 0.5, [a, b] = spot(1, out, 0)[0] < spot(0, out, 0)[0] ? [u + e, u - e] : [u - e, u + e], long = wide / PPM, k = light(t.nx, 1);
    const side = t.x > 0 ? (t.y > 0 ? b : a) : (t.y > 0 ? a : b), s = [spot(side, near, top), spot(side, far, top - 0.1), spot(side, near, 0)];
    if (Math.abs(t.y) > 0.08) { face(g, 'ashlar', ...s, 0.35, top, run / PPM); face(g, 'rgba(22,17,8,.42)', ...s, 0.35, top); }
    const f = [spot(a, far, top - 0.1), spot(b, far, top - 0.1), spot(a, far, 0)]; face(g, 'ashlar', ...f, long, top - 0.1, run / PPM, 0.1); shade(g, k + 0.05, ...f, long, top - 0.1);
    const cap = [spot(a, near, top + 0.24), spot(b, near, top + 0.24), spot(a, far + 0.6, top - 0.12)]; face(g, '#c9b98f', ...cap, long, 0.3); shade(g, k, ...cap, long, 0.3);
    face(g, 'rgba(24,18,8,.4)', spot(a, far, top - 0.14), spot(b, far, top - 0.14), spot(a, far, top - 0.22), long, 0.08);
  }
  // Long and short stones where the wall turns.
  function quoins(c, u, top) {
    const { g, t, at, L } = c, outer = t.ny > 0; if (Math.abs(t.ny) < 0.05) return;
    for (let h = FOOT, n = 0; h < top - 0.6; h += 0.21, n++) { const w = (n & 1 ? 6 : 10) / L, e = u ? u - w : w, [a, b] = at(u, outer, 0)[0] < at(e, outer, 0)[0] ? [u, e] : [e, u]; face(g, n % 3 ? '#cbbb92' : '#d8caa4', at(a, outer, h + 0.2), at(b, outer, h + 0.2), at(a, outer, h), w * L / PPM, 0.2, 0, 0, 0); face(g, 'rgba(40,30,14,.45)', at(a, outer, h + 0.03), at(b, outer, h + 0.03), at(a, outer, h), w * L / PPM, 0.03, 0, 0, 0); }
  }
  // Poles and boards against a wall that is being strengthened.
  function scaffold(c) {
    const { g, t, spot, out, inn, H } = c, off = t.ny > 0 ? out + 9 : -inn - 7, up = Math.max(1.5, H + 0.3); g.lineCap = 'round';
    const line = (p, q, w, tone) => { for (const [d, s] of [[0.5, 'rgba(24,16,6,.55)'], [0, tone]]) { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.moveTo(p[0] + d, p[1] + d); g.lineTo(q[0] + d, q[1] + d); g.stroke(); } };
    line(spot(0.1, off, 0), spot(0.9, off, up * 0.72), 0.9, '#8a6a42');
    for (const h of [up * 0.42, up * 0.78]) line(spot(0, off - 2, h), spot(1, off - 2, h), 2.6, '#b08c5a');
    for (const u of [0.06, 0.94]) line(spot(u, off, 0), spot(u, off, up), 1.5, '#7b5b36');
  }
  // The end of a stretch that stands higher than what comes after it.
  function end(c, u, way, low, top) {
    const { g, t, at, thick } = c; if (t.y * way < 0.02 || top - low < 0.04) return;
    const a = at(u, true, top), b = at(u, false, top), [l, r] = a[0] < b[0] ? [true, false] : [false, true], f = [at(u, l, top), at(u, r, top), at(u, l, low), thick / PPM, top - low];
    face(g, c.heavy ? 'ashlar' : 'stone', ...f, 0, 0.3, 0.1); shade(g, light(t.x * way, 1) - 0.05, ...f);
  }
  function lid(c, u0, u1, top, tile, tint) { const { at, g } = c; flat(g, tile, [at(u0, true, top), at(u1, true, top), at(u1, false, top), at(u0, false, top)], tint); }
  // Stretches of one piece, each of its own height: [u0, u1, height, rough].
  function stretches(c, list, before, after) {
    const order = c.t.y >= 0 ? list.map((_, k) => k) : list.map((_, k) => list.length - 1 - k);
    for (const k of order) {
      const [u0, u1, top, rough] = list[k];
      end(c, u0, -1, k ? list[k - 1][2] : before, top); end(c, u1, 1, k < list.length - 1 ? list[k + 1][2] : after, top);
      front(c, u0, u1, c.t.ny > 0 ? 0 : Math.min(c.foot, top - 0.1), top, rough); lid(c, u0, u1, top, rough ? '#a39372' : 'turf', rough ? 0 : 0.05);
      if (rough) continue;
      if (c.heavy) { const { g, spot, out, inn } = c, band = (p, q, tone) => flat(g, tone, [spot(u0, p, top), spot(u1, p, top), spot(u1, q, top), spot(u0, q, top)]); band(out, out - 3.4, '#cdbd94'); band(-inn, -inn + 2.6, '#bfae86'); }
      else crest(c, u0, u1, top);
    }
  }
  // The edges of the top: a light brim, and grass that hangs over it.
  function crest(c, u0, u1, top) {
    const { g, at, t, L } = c, outer = t.ny > 0, n = Math.max(2, Math.round((u1 - u0) * L / 2.4));
    const p = at(u0, outer, top), q = at(u1, outer, top);
    g.strokeStyle = 'rgba(208,188,138,.6)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
    if (Math.abs(t.ny) < 0.1) return;
    for (const [tone, w] of [['rgba(84,104,42,.95)', 0], ['rgba(134,152,70,.9)', 1]]) {
      g.strokeStyle = tone; g.lineWidth = 0.75; g.beginPath();
      for (let k = w; k < n; k += 2) { const e = (k + hash(c.run + k, 3)) / n, x = p[0] + (q[0] - p[0]) * e, y = p[1] + (q[1] - p[1]) * e, l = 0.8 + 2.1 * hash(c.run + k, 9); g.moveTo(x, y - 0.8); g.lineTo(x + (hash(k, c.run) - 0.5) * 1.6, y + l); }
      g.stroke();
    }
  }
  function tufts(c, u0, u1) {
    const { g, at, t, L } = c, outer = t.ny > 0; if (Math.abs(t.ny) < 0.1) return;
    g.lineWidth = 0.8;
    for (let k = 0, n = Math.round((u1 - u0) * L / 5); k < n; k++) { const u = u0 + (u1 - u0) * (k + hash(c.run + k, 5)) / n, p = at(u, outer, 0), h = 1.4 + 2.4 * hash(c.run, k + 40); g.strokeStyle = k & 1 ? 'rgba(78,96,42,.9)' : 'rgba(118,134,62,.9)'; g.beginPath(); for (const j of [-1, 0, 1]) { g.moveTo(p[0] + j, p[1] + 1); g.lineTo(p[0] + j * 1.9, p[1] + 1 - h); } g.stroke(); }
  }
  function wall(c, line, i) {
    const { s, H } = c, a = next(line, i, -1), b = next(line, i, 1), before = a < 0 ? 0 : high(line, a), after = b < 0 ? 0 : high(line, b), list = [];
    if (!s.complete) for (let k = 0; k < 4; k++) list.push([k / 4, (k + 1) / 4, H * (0.82 + 0.3 * hash(s.id, k)), true]);
    else if (s.type === 'fieldbattery') list.push([0, 0.38, H], [0.38, 0.62, SILL], [0.62, 1, H]);
    else if (s.hp < s.maxHp * 0.6) for (let k = 0; k < 5; k++) { const broken = k && k < 4 && hash(s.id, k + 5) > 0.35; list.push([k / 5, (k + 1) / 5, H * (broken ? 0.58 + 0.25 * hash(s.id, k) : 1), broken]); }
    else list.push([0, 1, H]);
    stretches(c, list, before, after);
    if (c.heavy && s.complete) {
      const w = ways(line).t, turns = j => j >= 0 && Math.abs(w[i].x * w[j].y - w[i].y * w[j].x) > 0.2;
      if (a < 0 || turns(a)) quoins(c, 0, H); if (b < 0 || turns(b)) quoins(c, 1, H);
      if (s.type === 'fieldwall' && i % 2 && s.hp >= s.maxHp * 0.6) pier(c, 0.5, 9);
    } else tufts(c, 0, 1);
    if (s.complete && s.hp < s.maxHp * 0.6) stones(c, 9, 5);
  }
  function stones(c, count, spread) {
    const { g, at, s, t } = c, outer = t.ny > 0;
    for (let k = 0; k < count; k++) { const p = at(hash(s.id, k + 20), k % 3 ? outer : !outer, 0), r = 0.9 + 1.9 * hash(s.id, k + 60), x = p[0] + (hash(s.id, k + 80) - 0.5) * spread, y = p[1] + (hash(s.id, k + 90) - 0.3) * spread; g.fillStyle = 'rgba(30,24,12,.4)'; g.beginPath(); g.ellipse(x + 0.8, y + 0.6, r, r * 0.6, 0, 0, 7); g.fill(); g.fillStyle = ['#a3926f', '#8d7c5c', '#b5a580', '#8a4b35'][k & 3]; g.beginPath(); g.ellipse(x, y, r, r * 0.68, hash(k, s.id) * 3, 0, 7); g.fill(); }
  }
  function ruin(c) {
    const { s } = c; stretches(c, Array.from({ length: 6 }, (_, k) => [k / 6, (k + 1) / 6, 0.07 + 0.36 * hash(s.id, k + 11) * (k > 1 && k < 4 ? 0.3 : 1), true]), 0.25, 0.25); stones(c, 26, 13);
  }

  // ---- the gate: a stone portal with a slate roof and the flag ----
  function portal(c, line, i) {
    const { g, s, t, at, H, L } = c, a = next(line, i, -1), b = next(line, i, 1), before = a < 0 ? 0 : high(line, a), after = b < 0 ? 0 : high(line, b);
    if (!s.complete) { stretches(c, [[0, 0.24, H, true], [0.24, 0.76, 0.06, true], [0.76, 1, H * 0.85, true]], before, after); return; }
    const P0 = 0.25, P1 = 0.75, outer = t.ny > 0;
    end(c, 0, -1, before, H); end(c, 1, 1, after, H);
    // Inside of the passage: the far reveal, then the leaves of the door.
    end(c, P0, 1, 0, ARCH); end(c, P1, -1, 0, ARCH);
    if (Math.abs(t.ny) > 0.02) {
      const flip = at(1, outer, 0)[0] < at(0, outer, 0)[0], [l, r] = flip ? [1, 0] : [0, 1], W = L / PPM * TILE, D = H * TILE, p = at(l, outer, H), q = at(r, outer, H), d = at(l, outer, 0);
      const into = () => g.transform((q[0] - p[0]) / W, (q[1] - p[1]) / W, (d[0] - p[0]) / D, (d[1] - p[1]) / D, p[0], p[1]);
      const x0 = W * P0, x1 = W * P1, sp = D - ARCH * TILE, half = (x1 - x0) / 2, hole = () => { g.moveTo(x0, D); g.lineTo(x0, sp + half * 0.7); g.ellipse(x0 + half, sp + half * 0.7, half, half * 0.7, 0, Math.PI, 0); g.lineTo(x1, D); g.closePath(); };
      g.save(); into(); g.beginPath(); hole(); g.clip();
      if (s.open) { const e = g.createLinearGradient(0, sp, 0, D); e.addColorStop(0, 'rgba(14,11,7,.92)'); e.addColorStop(1, 'rgba(14,11,7,.3)'); g.fillStyle = e; g.fillRect(x0, sp, x1 - x0, D - sp); for (const x of [x0, x1 - 11]) { g.fillStyle = '#5b3f27'; g.fillRect(x, sp, 11, D - sp); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + (x === x0 ? 8 : 0), sp, 3, D - sp); } }
      else {
        g.save(); g.translate(x0, D); g.rotate(-Math.PI / 2); g.fillStyle = g.createPattern(skin.plank, 'repeat'); g.fillRect(0, 0, D - sp, x1 - x0); g.restore(); g.fillStyle = 'rgba(40,20,8,.42)'; g.fillRect(x0, sp, x1 - x0, D - sp);
        g.fillStyle = '#23201d'; for (const y of [D - 20, D - 62]) g.fillRect(x0, y, x1 - x0, 5); g.fillRect(x0 + half - 1.5, sp, 3, D - sp); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x0, sp, x1 - x0, 14);
      }
      g.restore();
      g.save(); into(); g.beginPath(); g.rect(-0.5, 0, W + 1, D); hole(); g.fillStyle = g.createPattern(skin.stone, 'repeat'); g.fill('evenodd'); const k = light(outer ? t.nx : -t.nx, 1); if (Math.abs(k) > 0.015) { g.fillStyle = k < 0 ? `rgba(20,16,8,${-k * 1.5})` : `rgba(255,240,200,${k})`; g.fill('evenodd'); }
      // Dressed corner stones, the arch, a keystone, and the cornice under the roof.
      for (const x of [0, W]) for (let y = 12, n = 0; y < D - 4; y += 15, n++) { const w = n & 1 ? 15 : 22; g.fillStyle = 'rgba(30,22,10,.35)'; g.fillRect(x ? W - w - 1 : 0, y + 1, w + 1, 14); g.fillStyle = n % 3 ? '#cbbb95' : '#d8c9a5'; g.fillRect(x ? W - w : 0, y, w, 13.4); }
      g.strokeStyle = 'rgba(40,30,14,.5)'; g.lineWidth = 11; g.beginPath(); hole(); g.save(); g.clip('nonzero'); g.restore(); g.beginPath(); g.moveTo(x0 - 3, D); g.lineTo(x0 - 3, sp + half * 0.7); g.ellipse(x0 + half, sp + half * 0.7, half + 3, half * 0.7 + 3, 0, Math.PI, 0); g.lineTo(x1 + 3, D); g.lineWidth = 9; g.stroke(); g.strokeStyle = '#cdbd98'; g.lineWidth = 6.5; g.stroke();
      g.fillStyle = '#e0d2ae'; g.fillRect(x0 + half - 6, sp - 11, 12, 15); g.fillStyle = 'rgba(30,22,10,.4)'; g.fillRect(-0.5, 10, W + 1, 3); g.fillStyle = '#d3c39d'; g.fillRect(-0.5, 0, W + 1, 10);
      g.fillStyle = 'rgba(36,32,14,.25)'; g.fillRect(-0.5, D - 14, x0, 14); g.fillRect(x1, D - 14, W - x1, 14);
      g.restore();
    }
    roof(c); flag(c);
  }
  // The roof of the gate wears the colour of the towers of its country: dark slate, green copper, green boards, lead.
  const ROOF = { pr: 'rgba(48,56,70,.42)', at: 'rgba(92,160,136,.62)', ru: 'rgba(58,128,76,.66)', ot: 'rgba(196,208,218,.42)' };
  function roof(c) {
    const tint = ROOF[root.__NATIONS_V1__?.prefix(c.s)];
    const { g, at, t, H } = c, o = 0.05, top = H + 1.05, mid = (u, up) => { const a = at(u, true, up), b = at(u, false, up); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    const over = (u, outer) => { const p = at(u, outer, H), m = mid(u, H); return [p[0] + (p[0] - m[0]) * 0.22, p[1] + (p[1] - m[1]) * 0.22 + 0.8]; };
    const A = over(-o, true), B = over(1 + o, true), C = over(1 + o, false), D = over(-o, false), R0 = mid(0.24, top), R1 = mid(0.76, top);
    const S = 1.5;
    const sides = [
      { pts: [R0, R1, B, A], n: [t.nx, t.ny], a: A, b: B, r: mid(0, top) },
      { pts: [R1, R0, D, C], n: [-t.nx, -t.ny], a: C, b: D, r: mid(1, top) },
      { pts: [R0, A, D], n: [-t.x, -t.y], a: D, b: A, r: R0, tri: true },
      { pts: [R1, C, B], n: [t.x, t.y], a: B, b: C, r: R1, tri: true }
    ];
    sides.sort((p, q) => (p.a[1] + p.b[1]) - (q.a[1] + q.b[1]));
    for (const q of sides) {
      const up = q.tri ? [q.r[0] - (q.b[0] - q.a[0]) / 2, q.r[1] - (q.b[1] - q.a[1]) / 2] : q.r, far = [up[0] + q.b[0] - q.a[0], up[1] + q.b[1] - q.a[1]];
      const pts = q.pts; let turn = 0; pts.forEach((p, j) => { const r = pts[(j + 1) % pts.length]; turn += p[0] * r[1] - r[0] * p[1]; });
      if (turn > 0) continue;      // it looks away from us
      const wide = Math.max(0.4, (q.tri ? c.thick * 1.25 : c.L * 1.1) / PPM);
      g.save(); g.beginPath(); pts.forEach((p, j) => j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fillStyle = '#5f6c78'; g.fill(); g.strokeStyle = '#4b5661'; g.lineWidth = 0.8; g.stroke(); g.clip();
      face(g, 'slate', up, far, q.a, wide, S); if (tint) { g.fillStyle = tint; g.fill(); } shade(g, light(q.n[0], 1) + 0.06, up, far, q.a, wide, S); g.restore();
    }
    g.strokeStyle = '#8b98a3'; g.lineWidth = 1; g.beginPath(); g.moveTo(...R0); g.lineTo(...R1); g.stroke();
  }
  function flag(c) {
    const { g, at, H, s } = c, a = at(0.5, true, H + 1), b = at(0.5, false, H + 1), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, h = 1.9 * LIFT * PPM, w = 17, d = 10.5;
    g.strokeStyle = '#d8d2c4'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h); g.stroke();
    const wave = u => Math.sin(u * 5) * 0.9, band = (u0, u1, v0, v1, tone) => { g.fillStyle = tone; g.beginPath(); for (let k = 0; k <= 5; k++) { const u = u0 + (u1 - u0) * k / 5; g.lineTo(x + u * w, y - h + v0 * d + wave(u)); } for (let k = 5; k >= 0; k--) { const u = u0 + (u1 - u0) * k / 5; g.lineTo(x + u * w, y - h + v1 * d + wave(u)); } g.fill(); };
    const N = root.__NATIONS_V1__, p = N ? N.prefix(s) : (s.nativeSide || s.side) === 'france' ? 'fr' : 'br';
    if (p === 'ru') ['#efeee8', '#2a4a8c', '#b3262b'].forEach((tone, k) => band(0, 1, k / 3, (k + 1) / 3, tone));
    else if (p === 'ot') { band(0, 1, 0, 1, '#b3262b'); band(0.3, 0.44, 0.25, 0.75, '#f4f1e8'); band(0.56, 0.66, 0.4, 0.6, '#f4f1e8'); }
    else if (p === 'pr' || p === 'at') { band(0, 1, 0, 1, p === 'pr' ? '#efece2' : '#e2b02e'); if (p === 'pr') { band(0, 1, 0, 0.13, '#1a1a1c'); band(0, 1, 0.87, 1, '#1a1a1c'); } band(0.45, 0.55, 0.22, 0.76, '#1a1a1c'); band(0.32, 0.68, 0.32, 0.52, '#1a1a1c'); }
    else if (p === 'fr') ['#24315c', '#efeee8', '#b02a2e'].forEach((tone, k) => band(k / 3, (k + 1) / 3, 0, 1, tone));
    else { band(0, 1, 0, 1, '#22336b'); band(0, 1, 0.34, 0.66, '#f2efe6'); band(0.4, 0.6, 0, 1, '#f2efe6'); band(0, 1, 0.42, 0.58, '#c0282d'); band(0.45, 0.55, 0, 1, '#c0282d'); }
  }

  // ---- yard, paths and rampart: one sheet on the ground ----
  const sheets = new WeakMap(), byShape = new Map();
  function sheetOf(line, v) {
    const decks = decksOf(line), yard = ring().yard(line);
    if (!yard && !decks.size) return null;
    let key = yard ? 'y' : 'n'; line.pieces.forEach((s, i) => { const d = decks.get(s.id); key += `${Math.round(line.points[i].x)},${Math.round(line.points[i].y)}${s.type[5]}${s.ruin ? 'r' : ''}${d ? Math.round(d.up * 20) : ''};`; });
    const old = sheets.get(line); if (old?.key === key) return old;
    const same = byShape.get(key); if (same) { sheets.set(line, same); return same; }
    const pad = 62, [bx0, by0, bx1, by1] = line.box, x0 = bx0 - pad, x1 = bx1 + pad;
    // Screen height in this sheet: half the way down the map, less the rise of the ground.
    const W = (x, y, up = 0) => [x, y - 2 * v.rise(x, y) - 2 * up * LIFT * PPM];
    let y0 = Infinity, y1 = -Infinity; for (const p of line.points) { const q = W(p.x, p.y)[1]; y0 = Math.min(y0, q); y1 = Math.max(y1, q); } y0 -= pad + 30; y1 += pad;
    const k = Math.min(FINE, Math.sqrt(3.6e6 / ((x1 - x0) * (y1 - y0) / 2)), 4000 / (x1 - x0)), canvas = document.createElement('canvas'); canvas.width = Math.ceil((x1 - x0) * k); canvas.height = Math.ceil((y1 - y0) / 2 * k);
    const g = canvas.getContext('2d'); g.setTransform(k, 0, 0, k / 2, -x0 * k, -y0 * k / 2); g.lineJoin = g.lineCap = 'round';
    const tile = name => { const p = g.createPattern(skin[name], 'repeat'); p.setTransform(new DOMMatrix([PPM / TILE, 0, 0, PPM / TILE, 0, 0])); return p; }, paints = { turf: tile('turf'), path: tile('path'), plank: tile('plank') };
    const trail = pts => { g.beginPath(); pts.forEach((p, j) => j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); }, course = line.points.map(p => W(p.x, p.y));
    // A stroke with a soft edge.
    const soft = (style, wide, blur, alpha, steps = 6) => { g.strokeStyle = style; for (let n = 0; n < steps; n++) { g.globalAlpha = 1 - (1 - alpha) ** (1 / (steps - n) * (n + 1) / steps * 1.6); g.lineWidth = wide + blur * (1 - 2 * n / (steps - 1)); g.stroke(); } g.globalAlpha = 1; };
    const w = ways(line), n = line.pieces.length;
    // Trodden earth along the outside of the wall.
    trail(course); soft(paints.path, 44, 22, 0.55);
    if (yard) {
      const cx = line.points.reduce((a, p) => a + p.x, 0) / line.points.length, cy = line.points.reduce((a, p) => a + p.y, 0) / line.points.length;
      const gates = line.pieces.map((s, j) => [s, w.t[j]]).filter(([s]) => s.type === 'fieldgate');
      for (const [s, t] of gates) { trail([W(s.x, s.y), W(s.x + t.nx * 64, s.y + t.ny * 64)]); soft(paints.path, 34, 16, 0.8); }
      g.save(); trail(course); g.closePath(); g.clip();
      g.fillStyle = paints.turf; g.globalAlpha = 0.94; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.globalAlpha = 1;
      const size = Math.sqrt(line.area), plain = Math.min(size * 0.16, 74);
      // The road along the foot of the rampart, from the gate to the middle, and the place where the men fall in.
      trail(course); soft(paints.path, 2 * (DECK + SLOPE + 13), 20, 0.85);
      for (const [s, t] of gates) { trail([W(s.x, s.y), W(s.x - t.nx * 78, s.y - t.ny * 78), W(cx, cy)]); soft(paints.path, 30, 14, 0.9); }
      const [mx, my] = W(cx, cy); g.beginPath(); g.ellipse(mx, my, plain, plain, 0, 0, 7); g.fillStyle = paints.path; soft(paints.path, 10, 16, 0.8); g.globalAlpha = 0.45; g.fill(); g.globalAlpha = 1;
      g.restore();
    }
    rampart(g, line, decks, W, paints);
    root.__SNOW_COVER_V1__?.frost(canvas, { ground: true, old: old?.canvas });
    const made = { key, canvas, x: x0, y: y0 / 2, w: canvas.width / k, h: canvas.height / k }; sheets.set(line, made);
    if (byShape.size > 12) byShape.clear(); byShape.set(key, made); stats.sheets++; return made;
  }
  // The earth behind each piece of this line: { up, deep, gun }. `walks`: the walkways by their wall, gathered once a frame.
  let walks = new Map();
  function decksOf(line) {
    const out = new Map(), cfg = root.__FIELDWORKS_V1__.config;
    for (const s of line.pieces) {
      const d = walks.get(s.id);
      if (d) out.set(s.id, { up: cfg.walk.height * built(d), deep: DECK });
      else if (s.type === 'fieldbattery' && !s.ruin) out.set(s.id, { up: cfg.battery.height * built(s), deep: GUNDECK, gun: true });
    }
    return line.decks = out;
  }
  function rampart(g, line, decks, W, paints) {
    if (!decks.size) return;
    const { t } = ways(line), n = t.length, p = line.points, off = (q, d, e) => [q.x - e.nx * d, q.y - e.ny * d];
    const area = pts => { g.beginPath(); pts.forEach((q, j) => j ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); }, cover = (style, edge = 1.2) => { g.fillStyle = g.strokeStyle = style; g.lineWidth = edge; g.fill(); g.stroke(); };
    const list = line.pieces.map((s, i) => ({ s, i, e: t[i], d: decks.get(s.id) })).filter(q => q.d), up = q => q.d.up;
    const quad = (q, d0, h0, d1, h1) => [[p[q.i], d0, h0], [p[q.i + 1], d0, h0], [p[q.i + 1], d1, h1], [p[q.i], d1, h1]].map(([c, d, h]) => W(...off(c, d, q.e), h));
    // At a corner that points inward the earth fans out round it.
    const fan = (q, d, h) => { const j = q.i + 1 < n ? q.i + 1 : line.closed ? 0 : -1; if (j < 0) return null; const e = t[j], turn = q.e.x * e.y - q.e.y * e.x; if (turn > -0.05 || !decks.get(line.pieces[j].id)) return null; const c = p[q.i + 1], a = Math.atan2(-q.e.ny, -q.e.nx), b = a + Math.atan2(turn, q.e.x * e.x + q.e.y * e.y), pts = [W(c.x, c.y, h)]; for (let k = 0; k <= 5; k++) { const f = a + (b - a) * k / 5; pts.push(W(c.x + Math.cos(f) * d, c.y + Math.sin(f) * d, h)); } return pts; };
    const tint = k => k < 0 ? `rgba(18,20,6,${-k})` : `rgba(255,240,180,${k})`;
    // The slopes, the farthest first; then all the tops as one.
    const sides = [];
    for (const q of [...list].sort((a, b) => a.s.y - b.s.y)) {
      const outer = fan(q, q.d.deep + SLOPE, 0); if (outer) { area(outer); cover(paints.turf); g.fillStyle = tint(-0.05); g.fill(); }
      area(quad(q, q.d.deep - 1, up(q), q.d.deep + SLOPE, 0)); cover(paints.turf); g.fillStyle = tint(q.e.nx * 0.13 - 0.05); g.fill();
      for (const way of [-1, 1]) {
        const j = next(line, q.i, way), other = j < 0 ? null : decks.get(line.pieces[j].id); if (other && other.deep >= q.d.deep) continue;
        // The bank slopes down to that side too: to the ground, or into the lower slope of the neighbour. It rounds its own corner.
        const e = q.e, m = p[way > 0 ? q.i + 1 : q.i], b = t[(q.i + way + n) % n], run = SLOPE * 1.2, h = up(q), deep = q.d.deep, tone = e.x * way * 0.13 - e.y * way * 0.1; if (j >= 0 && Math.abs(b.x * e.y - b.y * e.x) > 0.2) continue;
        const put = (d, along, z) => W(m.x - e.nx * d + e.x * way * along, m.y - e.ny * d + e.y * way * along, z), from = other ? other.deep : 0;
        sides.push([[put(from, 0, h), put(deep, 0, h), put(deep, run, 0), put(other ? from + SLOPE : 0, run, 0)], tone], [[put(deep, 0, h), put(deep, run, 0), put(deep + SLOPE * 0.72, run * 0.72, 0), put(deep + SLOPE, 0, 0)], (tone + e.nx * 0.13 - 0.05) / 2]);
      }
    }
    for (const [pts, tone] of sides) { area(pts); cover(paints.turf); g.fillStyle = tint(tone); g.fill(); }
    for (const q of list) { const f = fan(q, q.d.deep, up(q)); if (f) { area(f); cover(paints.turf); area(fan(q, q.d.deep - 13, up(q))); cover(paints.path); } area(quad(q, 0, up(q), q.d.deep, up(q))); cover(paints.path); }
    // Grass along the inner edge, and under the parapet where nobody walks.
    for (const q of list) { for (const [d0, d1, a] of [[q.d.deep - 7, q.d.deep + 0.9, 1], [q.d.deep - 12, q.d.deep - 6, 0.45]]) { if (covered(q, line, list, d1)) continue; g.globalAlpha = a; area(quad(q, d0, up(q), d1, up(q))); g.fillStyle = paints.turf; g.fill(); } g.globalAlpha = 1; }
    for (const q of list) if (q.d.gun && q.s.complete) {
      // The timber bed of the gun, planks across.
      const c = p[q.i], L = q.e.l, k = PPM / TILE, o = W(...off({ x: c.x + q.e.x * L * 0.2, y: c.y + q.e.y * L * 0.2 }, 12, q.e), up(q) + 0.05); g.save(); g.transform(q.e.x, q.e.y, -q.e.nx, -q.e.ny, o[0], o[1]);
      const wide = L * 0.6, deep = GUNDECK - 24; g.fillStyle = 'rgba(30,20,8,.4)'; g.fillRect(-1.5, -1, wide + 4, deep + 4); const m = g.createPattern(skin.plank, 'repeat'); m.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0])); g.fillStyle = m; g.fillRect(0, 0, wide, deep); g.restore();
    }
  }
  // Does this strip of the inner edge lie under the earth of another stretch?
  function covered(q, line, list, d) {
    const c = line.points, x = (c[q.i].x + c[q.i + 1].x) / 2 - q.e.nx * d, y = (c[q.i].y + c[q.i + 1].y) / 2 - q.e.ny * d;
    return list.some(r => { if (r === q) return false; const a = c[r.i], u = (x - a.x) * r.e.x + (y - a.y) * r.e.y, w = -((x - a.x) * r.e.nx + (y - a.y) * r.e.ny); return u > 0 && u < r.e.l && w > 0 && w < r.d.deep - 2; });
  }
  function ground(g, v, w, h) {
    if (!skin || !ring()) return;
    walks = new Map(); for (const s of root.__FIELDWORKS_V1__.works()) if (s.type === 'fieldwalk' && !s.fortress && !s.ruin) walks.set(s.wall, s);
    for (const line of ring().lines()) {
      if (line.side === 'britain' && typeof isVisibleToFrance === 'function' && !line.pieces.some(s => isVisibleToFrance(s))) continue;
      const m = sheetOf(line, v); if (!m) continue;
      const p = line.points[0], [ax, ay] = v.at(p.x, p.y, 0), z = v.zoom, X = ax + (m.x - p.x) * z, Y = ay + (m.y - p.y / 2 + v.rise(p.x, p.y)) * z;
      if (X < w && Y < h && X + m.w * z > 0 && Y + m.h * z > 0) { g.drawImage(m.canvas, X, Y, m.w * z, m.h * z); root.__SNOW_COVER_V1__?.lay(g, m.canvas, X, Y, m.w * z, m.h * z); }
    }
  }
  // The earth and planks behind a wall of ours lie on the sheet.
  const OWN = new Set(['fieldwall', 'fieldgate', 'fieldbattery']), earth = s => !!ring() && (s.type === 'platform' ? !!ring().place(s.battery.id) : s.type === 'fieldwalk' && !!ring().place(s.wall));
  // Is this one of ours, and drawn? Called by fieldworks-art-v1 for every work.
  function draw(paint, s, v) {
    if (!ring()) return false;
    if (s.type === 'pier' || earth(s)) return true;           // the corners meet by themselves
    const at = OWN.has(s.type) && !s.palisade && ring().place(s.id); if (!at) return false;
    if (!skin) return true;                                   // in a moment
    const m = piece(at.line, at.i, v), [x, y] = v.at(s.x, s.y, 0), z = v.zoom;
    paint(m.canvas, 0, 0, m.canvas.width, m.canvas.height, x + m.x * z, y + m.y * z, m.w * z, m.h * z); return true;
  }
  root.__FORT_RING_ART_V1__ = Object.freeze({ load, ready: () => !!skin, ground, draw, earth, stats: () => ({ ...stats }) });
})(window);
