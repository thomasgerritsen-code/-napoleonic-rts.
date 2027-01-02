'use strict';
// ---------- Crumble v1 (iso view, display only) ----------
// A building that is hit loses what is hit: holes break in its walls on the side the shot came from, the roof
// falls in piece by piece, rubble gathers at its foot, and stones and dust fly at every blow. When it falls it
// goes down in a cloud and its broken walls stay standing until something else is built there. All of it is
// drawn from the hit points the battle keeps, so mending closes the holes again, the last one first, and a
// loaded or online battle shows the same. A damaged picture is baked once for every step of the damage.
(function installCrumble(root) {
  if (root.__CRUMBLE_V1__ || root.__NRTS_SERVER__ || !root.NRTS_CONFIG?.buildingUpgrades && !root.NRTS_CONFIG?.wildlife) return;
  const coarse = root.matchMedia?.('(pointer:coarse)').matches;
  const STEPS = 12, KEEP = coarse ? 8 : 18, SIZE = coarse ? 240 : 320, RUIN = 420, FALL = 1.3;
  const SOFT = new Set(['camp', 'hospital', 'farm']), TENT = new Set(['camp', 'hospital']);     // canvas and corn do not crumble, but a tent comes down
  const GUTTED = 9;              // fire takes the roof and the floors, and leaves more of the walls than a gun does
  const memory = new Map();      // building id -> { b, hp, hits: [[u, v]], from, prop, at }
  const pictures = new Map(), ruins = [], bits = [], clouds = [], stats = { baked: 0, holes: 0, ruins: 0, bits: 0, bakeMs: 0 };
  let last = 0, bakedAt = -1;
  const dice = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const stepOf = b => b.dead ? STEPS : Math.max(0, Math.min(STEPS - 1, Math.ceil((1 - b.hp / b.maxHp - .04) * STEPS)));

  // ---- the picture with its damage ----
  // hits: where each blow fell, u over the width and v over the height of the building, 0..1 from the top left.
  function bake(image, src, id, hits, step, big = 1) {
    const t0 = performance.now(), [ix, iy, iw, ih] = src, k = Math.min(1, SIZE * big / iw), W = Math.round(iw * k), H = Math.round(ih * k), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, ix, iy, iw, ih, 0, 0, W, H);
    const pic = g.getImageData(0, 0, W, H), d = pic.data;
    const topOf = new Int16Array(W).fill(-1), footOf = new Int16Array(W).fill(-1); let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let y = 0, q = 3; y < H; y++) for (let x = 0; x < W; x++, q += 4) if (d[q] > 200) { if (topOf[x] < 0) topOf[x] = y; footOf[x] = y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 <= x0) return c;
    const w = x1 - x0, h = y1 - y0, loss = step / STEPS, rough = (x, y, s) => Math.sin(x * .13 + s * 7.1) * .5 + Math.sin(y * .17 + x * .05 + s * 3.7) * .5 + Math.sin(x * .41 - y * .33 + s) * .35;
    // Colours of the building itself, for its rubble.
    const colours = []; for (let i = 0; i < 26; i++) { const x = x0 + Math.floor(dice(id, i + 900) * w), y = y0 + Math.floor((.3 + dice(id, i + 950) * .6) * h), q = (y * W + x) * 4; if (d[q + 3] > 200 && d[q] + d[q + 1] + d[q + 2] > 150) colours.push([d[q], d[q + 1], d[q + 2]]); }
    if (!colours.length) colours.push([150, 138, 118]);
    const put = (q, r, gg, b, a = 255) => { d[q] = r; d[q + 1] = gg; d[q + 2] = b; d[q + 3] = a; };
    // Holes: the wall is gone and it is dark inside; along the edge the broken stone is light.
    const holes = [];
    for (let i = 0; i < Math.min(step, 11); i++) {
      const [u, v] = hits[i], x = x0 + u * w, foot = footOf[Math.max(0, Math.min(W - 1, Math.round(x)))], head = topOf[Math.max(0, Math.min(W - 1, Math.round(x)))]; if (foot < 0) continue;
      const y = head + (foot - head) * v, r = w / big * (.04 + dice(id, i + 20) * .035 + (step - i) * .0045); holes.push([x, y, r]);
      for (let py = Math.max(0, Math.floor(y - r * 1.5)); py <= Math.min(H - 1, y + r * 1.5); py++) for (let px = Math.max(0, Math.floor(x - r * 1.5)); px <= Math.min(W - 1, x + r * 1.5); px++) {
        const q = (py * W + px) * 4; if (d[q + 3] < 200) continue;
        const e = Math.hypot(px - x, (py - y) * .9) / r + rough(px * 60 / w * 2, py * 60 / w * 2, i + id % 13) * .22;
        if (e > 1.12) continue;
        if (e > .9) { const lit = px - x + (py - y) < 0 ? 1.28 : .7; put(q, Math.min(255, d[q] * lit + 14), Math.min(255, d[q + 1] * lit + 11), Math.min(255, d[q + 2] * lit + 6)); continue; }
        // Inside: the back of the room in shadow, a floor beam, fallen stone at the bottom.
        const low = (py - y) / r, beam = Math.abs(low + .15 + (px - x) / r * .12) < .07, stone = low > .45 && rough(px * 3, py * 3, i) > -.1;
        const m = stone ? .5 : beam ? .3 : .13; put(q, d[q] * m * .7 + (stone ? 34 : 9), d[q + 1] * m * .68 + (stone ? 30 : 8), d[q + 2] * m * .66 + (stone ? 25 : 8));
      }
    }
    // The roof falls in, deeper as it gets worse: open sky where it was, broken rafters, a ragged top to the wall.
    const fall = Math.max(0, (loss - .3) / .7), centre = .3 + dice(id, 5) * .4;
    if (fall > 0) for (let x = x0; x <= x1; x++) {
      if (topOf[x] < 0) continue;
      const u = (x - x0) / w, tall = footOf[x] - topOf[x], wide = Math.max(0, 1 - Math.abs(u - centre) / (.16 + fall * .75));
      const deep = tall * Math.min(.8, fall * (.35 + .55 * Math.sqrt(wide)) * (wide > 0 ? 1 : .15) + (fall > .9 ? .05 : 0)) + rough(x * 90 / w, 3, id % 17) * h * .035 * Math.min(1, fall * 4); if (deep < 1) continue;
      const edge = topOf[x] + deep, bay = Math.max(12, Math.round(w / 9)), rafters = fall < .97 && (x + id) % bay < Math.max(2, w / 120) && dice(id, (x + id) / bay | 0) < .6;
      // The soft rim of the outline goes with it.
      for (let e = x === x0 ? -3 : 0; e <= (x === x1 ? 3 : 0); e++) for (let y = Math.max(0, topOf[x] - 4), X = Math.max(0, Math.min(W - 1, x + e)); y < edge; y++) { const q = (y * W + X) * 4 + 3; if (d[q] < 200) d[q] = 0; }
      for (let y = topOf[x]; y < edge + 5 && y <= footOf[x]; y++) {
        const q = (y * W + x) * 4; if (d[q + 3] < 200) continue;
        if (y < edge) { if (rafters && y > edge - tall * .22 * (.3 + dice(id, (x + id) / bay | 0) * .8)) put(q, 52, 39, 28); else if (y > edge - tall * .05 && rough(x * 2, y * 2, 4) > 0) put(q, d[q] * .3, d[q + 1] * .28, d[q + 2] * .26); else d[q + 3] = 0; }
        else { const lit = y < edge + 2 ? 1.25 : .8; put(q, Math.min(255, d[q] * lit), Math.min(255, d[q + 1] * lit), Math.min(255, d[q + 2] * lit)); }
      }
    }
    // Soot and dust over what still stands.
    if (loss > .25) { const grey = Math.min(.5, (loss - .25) * .7); for (let q = 0; q < d.length; q += 4) if (d[q + 3] > 200) { const m = (d[q] + d[q + 1] + d[q + 2]) / 3; for (let j = 0; j < 3; j++) d[q + j] = (d[q + j] * (1 - grey) + m * grey) * (1 - grey * .35); } }
    g.putImageData(pic, 0, 0);
    // Cracks from the holes.
    g.save(); g.globalCompositeOperation = 'source-atop'; g.lineCap = 'round';
    holes.forEach(([x, y, r], i) => { for (let n = 0; n < 3; n++) { let a = dice(id, i * 9 + n) * 6.28, px = x + Math.cos(a) * r * .9, py = y + Math.sin(a) * r * .9; g.strokeStyle = 'rgba(28,22,18,.62)'; g.lineWidth = Math.max(.8, w / 260); g.beginPath(); g.moveTo(px, py);
      for (let s = 0; s < 4; s++) { a += (dice(id, i * 31 + n * 7 + s) - .5) * 1.5; px += Math.cos(a) * r * .34; py += Math.sin(a) * r * .34; g.lineTo(px, py); } g.stroke(); } });
    g.restore();
    // Rubble at the foot: under the holes and, once the roof goes, all along the wall.
    const stones = Math.round(step * step * .55 + step * 5);
    const heap = []; for (let i = 0; i < stones; i++) {
      const hole = holes[i % Math.max(1, holes.length)], along = hole && dice(id, i + 300) < 1 - fall * .75 ? (hole[0] - x0) / w + (dice(id, i + 340) - .5) * .16 : dice(id, i + 380), x = Math.round(x0 + Math.max(0, Math.min(1, along)) * w), foot = footOf[Math.max(0, Math.min(W - 1, x))]; if (foot < 0) continue;
      heap.push([x, foot + (dice(id, i + 420) * 1.5 - 1 - fall * dice(id, i + 460) * 1.6) * h * .05, w / big * (.007 + dice(id, i + 500) ** 2 * .02), colours[i % colours.length], i]);
    }
    heap.sort((a, b) => a[1] - b[1]);
    for (const [x, y, r, [cr, cg, cb], i] of heap) {
      const t = dice(id, i + 540) * 1.2 - .6, m = .7 + dice(id, i + 580) * .4, tone = q => `rgb(${cr * q | 0},${cg * q | 0},${cb * q | 0})`;
      g.fillStyle = 'rgba(20,18,12,.3)'; g.beginPath(); g.ellipse(x + r * .5, y + r * .5, r * 1.5, r * .6, 0, 0, 7); g.fill();
      g.save(); g.translate(x, y); g.rotate(t);
      if (i % 6 === 5) { g.fillStyle = '#4a3625'; g.fillRect(-r * 2.6, -r * .3, r * 5.2, r * .65); g.fillStyle = '#6d5237'; g.fillRect(-r * 2.6, -r * .3, r * 5.2, r * .25); }
      else { g.fillStyle = tone(m * .62); g.fillRect(-r, -r * .65, r * 2, r * 1.3); g.fillStyle = tone(m * 1.12); g.fillRect(-r, -r * .65, r * 1.9, r * .6); }
      g.restore();
    }
    stats.baked++; stats.bakeMs += performance.now() - t0; return c;
  }
  // The picture for this step of damage; at most one is made a frame, meanwhile the one before stays.
  function picture(key, image, src, id, hits, step, big) {
    const old = pictures.get(key);
    if (old && old.step === step && old.image === image) { pictures.delete(key); pictures.set(key, old); return old.c; }
    if (bakedAt === stats.frame) return old?.image === image ? old.c : null;
    bakedAt = stats.frame;
    let c; try { c = bake(image, src, id, hits, step, big); } catch (_) { return null; }
    if (old) { old.c.width = old.c.height = 0; pictures.delete(key); }
    pictures.set(key, { step, image, c });
    while (pictures.size > KEEP) { const k = pictures.keys().next().value, p = pictures.get(k); p.c.width = p.c.height = 0; pictures.delete(k); }
    return c;
  }
  function hitsOf(m, id, step) {
    while (m.hits.length < Math.min(step, 11)) { const i = m.hits.length; m.hits.push(place(m.from, id, i)); }
    m.hits.length = Math.max(0, Math.min(m.hits.length, Math.max(step, 0))); return m.hits;
  }
  // Where a blow lands: towards the side it came from, on the wall when from the front, on the roof when from behind.
  function place(from, id, i) {
    const a = dice(id, i + 60), b = dice(id, i + 90); if (from === null || from === undefined) return [.14 + a * .72, .4 + b * .42];
    return [Math.max(.1, Math.min(.9, .5 + Math.cos(from) * .3 + (a - .5) * .34)), Math.sin(from) > -.25 ? .5 + b * .34 : .14 + b * .3];
  }

  // ---- watching the buildings ----
  function watch(now, seen) {
    stats.frame = (stats.frame || 0) + 1;
    const dt = Math.min(.1, Math.max(0, now - last)); if (now < last - 1) { memory.clear(); ruins.length = bits.length = clouds.length = 0; } last = now;
    for (const p of projectiles) { const b = p.target; if (b?.kind === 'building') { const m = memory.get(b.id), dx = p.x - b.x, dy = p.y - b.y; if (m && Math.abs(dx) + Math.abs(dy) > 12) m.from = Math.atan2(dy, dx); } }
    for (const b of buildings) {
      if (SOFT.has(b.type) && !TENT.has(b.type)) continue; let m = memory.get(b.id);
      if (!m || m.b !== b) { if (b.dead) continue; memory.set(b.id, m = { b, hp: b.hp, hits: [], from: null, hitAt: -9 }); continue; }
      if (b.dead) { if (!m.gone) { m.gone = true; collapse(m, now, seen(b)); } continue; }
      if (b.hp < m.hp - .01 && b.complete !== false && now - m.hitAt > .12 && !SOFT.has(b.type)) { m.hitAt = now; if (seen(b)) chips(m, b, Math.min(1, (m.hp - b.hp) / b.maxHp * 14)); }
      m.hp = b.hp;
    }
    if (memory.size > buildings.length + 40) for (const [id, m] of memory) if (!buildings.includes(m.b)) { if (!m.gone && m.hp < m.b.maxHp * .4) { m.gone = true; collapse(m, now, seen(m.b)); } memory.delete(id); }
    for (let i = ruins.length - 1; i >= 0; i--) { const r = ruins[i]; if (now - r.at > RUIN || buildings.some(q => !q.dead && q !== r.b && Math.abs(q.x - r.b.x) < (q.w + r.b.w) / 2 && Math.abs(q.y - r.b.y) < (q.h + r.b.h) / 2)) ruins.splice(i, 1); }
    for (let i = bits.length - 1; i >= 0; i--) { const q = bits[i]; q.t += dt; if (q.t > q.life) { bits.splice(i, 1); continue; } if (q.up > 0 || q.vu > 0) { q.x += q.vx * dt; q.y += q.vy * dt; q.up += q.vu * dt; q.vu -= 210 * dt; q.turn += q.spin * dt; if (q.up < 0) { q.up = 0; if (q.vu < -50) { q.vu *= -.3; q.vx *= .5; q.vy *= .5; } else q.vu = 0; } } }
    for (let i = clouds.length - 1; i >= 0; i--) { clouds[i].t += dt; if (clouds[i].t > clouds[i].life) clouds.splice(i, 1); }
  }
  const room = () => coarse ? 60 : 160;
  function stone(x, y, up, push, from, big) {
    if (bits.length >= room()) return; const a = (from ?? Math.random() * 6.28) + (Math.random() - .5) * 1.8, v = push * (.4 + Math.random());
    bits.push({ x, y, up, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vu: 14 + Math.random() * 60 * big, r: .06 + Math.random() * .12 * big, turn: Math.random() * 6, spin: (Math.random() - .5) * 14, t: 0, life: 2.2 + Math.random() * 2, tone: 95 + Math.random() * 85 | 0, wood: Math.random() < .22 }); stats.bits++;
  }
  const cloud = (x, y, up, r, life) => { if (clouds.length < room() / 2) clouds.push({ x, y, up, r, life, t: 0 }); };
  function chips(m, b, force) {
    const [u, v] = place(m.from, b.id, m.hits.length), x = b.x + (u - .5) * b.w * 1.1, y = b.y + b.h * .3, up = (1 - v) * b.h * .75 + 6, n = Math.round(3 + force * 9);
    for (let i = 0; i < n; i++) stone(x + (Math.random() - .5) * 8, y, up, 26 + force * 24, m.from ?? Math.PI / 2, .5 + force * .7);
    for (let i = 0; i < 2 + force * 3; i++) cloud(x + (Math.random() - .5) * 12, y, up + (Math.random() - .5) * 8, 7 + force * 9, 1.1 + Math.random() * .8);
  }
  const copy = c => { if (!c?.width) return null; const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); return o; };
  function collapse(m, now, near) {
    const b = m.b; if (!m.prop) return;
    if (SOFT.has(b.type)) { ruins.push({ b, prop: m.prop, k: m.k, m, at: now, soft: true }); stats.ruins++; if (ruins.length > 24) ruins.shift(); if (near) for (let i = 0; i < 9; i++) cloud(b.x + (Math.random() - .5) * b.w, b.y + Math.random() * b.h * .4, Math.random() * 8, 12 + Math.random() * 10, 1.4 + Math.random()); return; }
    ruins.push({ b, prop: m.prop, k: m.k, m, at: now, last: copy(pictures.get(b.id)?.c) || m.prop.image }); stats.ruins++; if (ruins.length > 24) ruins.shift(); if (!near) return;
    for (let i = 0; i < 44; i++) stone(b.x + (Math.random() - .5) * b.w, b.y + (Math.random() - .2) * b.h * .5, Math.random() * b.h * .7, 40, null, 1.3);
    for (let i = 0; i < 16; i++) cloud(b.x + (Math.random() - .5) * b.w * 1.3, b.y + (Math.random() - .3) * b.h * .6, Math.random() * b.h * .5, 20 + Math.random() * 22, 2 + Math.random() * 2);
  }

  // ---- for the view ----
  // The prop of a building as it now is. k is its scale on the map (screen scale / zoom).
  function look(b, prop, k) {
    const m = memory.get(b.id); if (!m) return prop; m.prop = prop; m.k = k; if (SOFT.has(b.type)) return prop;
    const step = b.complete === false ? 0 : stepOf(b); if (step < 1) { m.hits.length = 0; return prop; }
    const c = picture(b.id, prop.image, [0, 0, prop.image.width, prop.image.height], b.id, hitsOf(m, b.id, step), step); if (!c) return prop;
    root.__SNOW_COVER_V1__?.mask?.(c, prop.image);
    return m.shown?.image === c && m.shown.from === prop ? m.shown.prop : (m.shown = { image: c, from: prop, prop: { ...prop, image: c } }).prop;
  }
  // A house of a village (strongpoint-v1): its frame on a sheet, how much is gone, 0..1. `big`: so many houses wide is it.
  const village = new Map();
  function house(id, number, image, src, gone, big = 1) {
    const step = Math.max(0, Math.min(STEPS - 1, Math.ceil((gone - .04) * STEPS))); if (step < 1) return null;
    let m = village.get(id); if (!m) village.set(id, m = { hits: [], from: null });
    return picture('h' + id + ':' + src[0], image, src, number, hitsOf(m, number, step), step, big);
  }
  // Canvas on the ground: the tents pressed flat over their poles, in folds, trodden and soiled.
  const HEAP = .42;
  function heap(r) {
    if (r.flat) return r.flat; const { image } = r.prop, w = image.width, h = image.height, o = document.createElement('canvas'); o.width = w; o.height = h; const g = o.getContext('2d');
    // Slack canvas: column by column it sinks a little more or less, and slides aside.
    const wave = (v, a, b) => Math.sin(v * a + r.b.id) * .6 + Math.sin(v * b + 2 * r.b.id) * .4, s = document.createElement('canvas'); s.width = w; s.height = h; const q = s.getContext('2d');
    for (let x = 0; x < w; x++) q.drawImage(image, x, 0, 1, h, x, wave(x / w, 21, 47) * h * .06, 1, h);
    for (let y = 0; y < h; y++) g.drawImage(s, 0, y, w, 1, wave(y / h, 13, 31) * w * .03, y, w, 1);
    if (r.b.type === 'hospital') g.clearRect(0, 0, w, h * .18);      // its flag came down too
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(78,62,42,.24)'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
    // Folds: a broad soft shadow with light along its upper side.
    for (let i = 0; i < 26; i++) { const x = dice(r.b.id, i + 200) * w, y = dice(r.b.id, i + 300) * h, l = w * (.08 + dice(r.b.id, i + 400) * .14), up = h * .22 * (dice(r.b.id, i + 500) - .5); for (const [dy, tone, thick] of [[0, 'rgba(48,37,24,.16)', .03], [h * .012, 'rgba(40,30,20,.2)', .012], [-h * .03, 'rgba(255,248,228,.2)', .01]]) { g.strokeStyle = tone; g.lineWidth = w * thick; g.beginPath(); g.moveTo(x, y + dy); g.quadraticCurveTo(x + l * .5, y + dy + up, x + l, y + dy + up * .3); g.stroke(); } }
    root.__SNOW_COVER_V1__?.link?.(o, image); return r.flat = o;
  }
  // Fallen buildings: { b, image, prop, k, fall } with fall 0..1 while it comes down.
  function fallen() {
    const out = []; for (const r of ruins) { if (r.soft) { const fall = Math.min(1, (last - r.at) / 1.6); out.push({ b: r.b, at: r.at, burnt: r.b.burning > 0, image: fall < .5 ? r.prop.image : heap(r), prop: r.prop, k: r.k, fall, low: 1 - (1 - HEAP) * fall * fall * (3 - 2 * fall), old: Math.max(0, Math.min(1, (last - r.at - RUIN + 20) / 20)) }); continue; } const burnt = r.b.burning > 0, step = burnt ? GUTTED : STEPS, c = picture('r' + r.b.id, r.prop.image, [0, 0, r.prop.image.width, r.prop.image.height], r.b.id, hitsOf(r.m, r.b.id, step), step); if (!c) continue; root.__SNOW_COVER_V1__?.mask?.(c, r.prop.image); const B = burnt && root.__BURNT_LAND_V1__; out.push({ b: r.b, at: r.at, burnt, image: B ? B.charred(c, r.b.id) : c, whole: r.last, prop: r.prop, k: r.k, fall: Math.min(1, (last - r.at) / FALL), old: Math.max(0, Math.min(1, (last - r.at - RUIN + 20) / 20)) }); } return out;
  }
  function draw(ctx, { sx, gy, zoom, ppm, lift, dust }) {
    for (const q of clouds) { const a = q.t / q.life, r = q.r * (.5 + a * 1.2) * zoom; ctx.globalAlpha = Math.min(1, q.t * 9) * (1 - a) * .8; ctx.drawImage(dust, sx(q.x) - r, gy(q.x, q.y) - (q.up + a * 9) * zoom - r * .8, r * 2, r * 1.6); }
    for (const q of bits) {
      const X = sx(q.x), Y = gy(q.x, q.y) - q.up * zoom, r = Math.max(.7, q.r * ppm * zoom); ctx.globalAlpha = Math.min(1, (q.life - q.t) * 2);
      ctx.save(); ctx.translate(X, Y); ctx.rotate(q.turn); ctx.fillStyle = q.wood ? '#5d452f' : `rgb(${q.tone},${q.tone * .93 | 0},${q.tone * .82 | 0})`; if (q.wood) ctx.fillRect(-r * 2, -r * .35, r * 4, r * .7); else { ctx.fillRect(-r, -r * .7, r * 2, r * 1.4); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(-r, r * .1, r * 2, r * .6); } ctx.restore();
    }
    ctx.globalAlpha = 1; return bits.length + clouds.length;
  }
  root.__CRUMBLE_V1__ = Object.freeze({ watch, look, house, fallen, draw, step: stepOf, STEPS, stats: () => ({ ...stats, pictures: pictures.size, ruins: ruins.length, flying: bits.length }) });
})(window);
