'use strict';
// ---------- Ship art v1 (sea-v1.js, ships-v1.js) ----------
// The sea and what sails on it in the iso view: light on the swell, breakers on the beaches, wakes, the ships in
// sixteen headings under sail or with her sails furled, her boats plying to the shore, and the harbour's jetty.
// The sheets (scripts/render-iso-ships.py) are fetched with the first ship or harbour. Drawing only.
(function installShipArt(root) {
  const S = root.__SEA_V1__; if (!S || root.__SHIP_ART_V1__) return;
  const PPM = 128 / 3.1 * .75, REV = '?v=1', sheets = new Map(), LIFT = .866, SQ = .5, JETTY = .62;
  let from = '', get = null;
  const load = (folder, loadImage) => { from = folder; get = loadImage; };
  // A sheet of sixteen pictures, cut apart once so that each is drawn like any other piece of scenery.
  function sheet(name) {
    let s = sheets.get(name); if (s) return s.frames ? s : null; if (!get) return null;
    s = { frames: null }; sheets.set(name, s);
    Promise.all([fetch(from + name + '.json' + REV).then(r => r.json()), get(from + name + '.webp' + REV)]).then(([m, image]) => {
      s.frames = Array.from({ length: 16 }, (_, d) => { const c = document.createElement('canvas'); c.width = m.w; c.height = m.h; c.getContext('2d').drawImage(image, d % 4 * m.w, (d >> 2) * m.h, m.w, m.h, 0, 0, m.w, m.h); return c; });
      s.x = m.x; s.y = m.y; s.w = m.w; s.h = m.h;
    }).catch(error => console.warn('iso: schepen', error));
    return null;
  }
  let mirrors = 0;
  const headOf = a => ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16;
  const F = () => root.__SHIPS_V1__, side = s => (s.nativeSide || s.side) === 'france' ? 'fr' : 'br';
  // The picture that suits her heading as it looks on the ground, which the view squeezes: headings are worked out in the plane.
  function picture(name, V, x, y, a, scale, draw, bob = 0, sink = 0, heel = 0, turned = null) {
    const s = sheet(name); if (!s) return null;
    const [X, Y] = V.at(x, y, 0), k = V.scale(PPM) * scale, up = bob * k, cut = Math.max(1, Math.round(s.h - (s.h - s.y) * Math.min(1, sink * 4) - s.y * sink)), f = s.frames[headOf(a)];
    return { x: X, y: Y, k, box: [X - s.x * k, Y - s.y * k, X + (s.w - s.x) * k, Y + (s.h - s.y) * k], draw: () => {
      if (!sink && heel && turned) turned(X, Y - up, heel, f, X - s.x * k, Y - s.y * k - up, s.w * k, s.h * k);
      else if (!sink) draw(f, X - s.x * k, Y - s.y * k - up, s.w * k, s.h * k);
      else draw(f, 0, 0, s.w, cut, X - s.x * k, Y - cut * k + (sink < .25 ? (s.h - s.y) * (1 - sink * 4) * k : 0), s.w * k, cut * k);
    } };
  }
  const near = (V, x, y, W, H, m) => { const [X, Y] = V.at(x, y, 0); return X > -m && X < W + m && Y > -m && Y < H + m; };
  const shown = s => s.side === 'france' || isVisibleToFrance(s);

  // ---- on the water, under everything else ----
  const shore = S.islands.flatMap(({ shore: p }) => {
    const out = []; let run = 0;
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 24)); for (let k = 0; k < n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n, d = S.shoreward(x, y); out.push([x, y, d.x, d.y, run++]); } });
    out.push(null); return out;
  });
  // How wild it is now, and how far the swell has run: faster in a blow, without a jump when that changes.
  const wild = () => root.__SEA_STATE_V1__?.rough() || 0; let run = 0, ranAt = 0;
  function surf(g, V, t, W, H) {
    const r = wild();
    const z = V.zoom; if (z < .3) return; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#f3f8f4';
    // Two breakers after one another run in, rise and are spent on the sand; each stretch of beach at its own time.
    for (const wave of r > .45 ? [0, 1, 2] : [0, 1]) {
      let on = false, group = -1;
      const end = () => { if (on) g.stroke(); on = false; };
      for (const q of shore) {
        if (!q) { end(); continue; }
        const at = Math.floor(q[4] / 9), h = V.hash(at, 31 + wave), phase = (t * .16 + h + wave * (wave > 1 ? .27 : .5)) % 1;
        if (at !== group) { end(); group = at; }
        const off = 46 + 44 * r - (52 + 46 * r) * phase + Math.sin(q[4] * .9 + t) * 3, [X, Y] = V.at(q[0] - q[2] * off, q[1] - q[3] * off, 0);
        if (X < -40 || X > W + 40 || Y < -40 || Y > H + 40) { end(); continue; }
        if (!on) { on = true; g.globalAlpha = Math.sin(Math.PI * phase) * (.35 + .4 * phase) * (wave > 1 ? Math.min(1, (r - .45) * 5) : 1); g.lineWidth = Math.max(1, (1.2 + 3.4 * phase) * (1 + 1.3 * r) * z); g.beginPath(); g.moveTo(X, Y); } else g.lineTo(X, Y);
      }
      end();
    }
    g.globalAlpha = 1;
  }
  function swell(g, V, t, W, H, view) {
    // Light on the crests: short pale strokes that drift with the wind, come up and go. About as many at every zoom.
    const z = V.zoom, C = 88 / z, w = W / 2 / z + C, h = H / 2 / (z * SQ) + C, r = wild(); run += Math.max(0, Math.min(.2, t - ranAt)) * (1 + 2.2 * r); ranAt = t; const dx = run * 16, dy = run * 7;
    g.strokeStyle = '#d8ebec'; g.lineCap = 'round'; g.lineWidth = Math.max(1, 1.5 * z);
    for (let j = Math.floor((view.y - h - dy) / C); j < (view.y + h - dy) / C; j++) for (let i = Math.floor((view.x - w - dx) / C); i < (view.x + w - dx) / C; i++) {
      const a = V.hash(i * 31 + j, 41), b = V.hash(j * 57 + i, 42), glow = Math.sin(t * (.7 + a * .8) + b * 9); if (glow < .1) continue;
      const x = (i + a) * C + dx, y = (j + b) * C + dy; if (x < 0 || y < 0 || x > WORLD.width || y > WORLD.height || S.inland(x, y) > -50) continue;
      const l = (9 + a * 16) * (1 + r * .8) / Math.sqrt(z), [X0, Y0] = V.at(x - l, y + l * .5, 0), [X1, Y1] = V.at(x + l, y - l * .5, 0);
      g.globalAlpha = glow * (.3 + r * .15); g.beginPath(); g.moveTo(X0, Y0); g.quadraticCurveTo((X0 + X1) / 2, (Y0 + Y1) / 2 - 5 * z, X1, Y1); g.stroke();
    }
    g.globalAlpha = 1; heads = r > .3 ? seas(g, V, t, r, W, H) : 0;
  }
  // Heavy seas: two sheets of waves (scripts/make-sea-waves.py) that roll over the sea at their own pace. Where
  // they meet, crests rise and fall and break; the open water only, the beaches keep their breakers.
  const TILE = 512, rolls = {}; let heads = 0, deep = null;
  function roll(name) {
    if (rolls[name] === undefined && get) { rolls[name] = null; get(from.replace(/ships\/$/, 'sea/') + name + '.webp' + REV).then(image => { rolls[name] = image; }).catch(error => console.warn('iso: golven', error)); }
    return rolls[name];
  }
  function seas(g, V, t, r, W, H) {
    const water = roll('waves'), foam = roll('foam'); if (!water || !foam) return 0;
    // On a canvas of its own, coarser than the screen: moving water needs no more, and it is a quarter of the work.
    const q = V.light ? .55 : .8, w = Math.ceil(W * q), h = Math.ceil(H * q), z = V.zoom, [ox, oy] = V.at(0, 0, 0), [ex, ey] = V.at(WORLD.width, WORLD.height, 0);
    deep ||= document.createElement('canvas'); if (deep.width !== w || deep.height !== h) { deep.width = w; deep.height = h; } const c = deep.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h);
    const lay = (sheet, k, speed, alpha) => {
      const p = c.createPattern(sheet, 'repeat'), s = TILE * k, at = (o, v) => ((o + run * v * z) % s + s) % s; p.setTransform(new DOMMatrix([k * q, 0, 0, k * q, at(ox, speed) * q, at(oy, speed * .8) * q]));
      c.globalAlpha = alpha; c.fillStyle = p; c.fillRect(0, 0, w, h);
    };
    const rise = Math.min(1, (r - .3) / .6), k = 1.3 * z ** .8; lay(water, k, 15, .85 * rise); if (!V.light) lay(water, k * .61, 9, .4 * rise);
    if (r > .45) { const f = Math.min(1, (r - .45) / .45); lay(foam, k, 15, f); if (r > .75 && !V.light) lay(foam, k * .61, 9, (r - .75) * 2); }
    // Not over the land, nor right up to it: the islands are taken out, a little wider than they are.
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1; c.fillStyle = '#000'; c.beginPath(); let first = true, near = false;
    for (const a of shore) { if (!a) { c.closePath(); first = true; continue; } const [X, Y] = V.at(a[0] - a[2] * 34, a[1] - a[3] * 34, 0); if (first) c.moveTo(X * q, Y * q); else c.lineTo(X * q, Y * q); first = false; near = true; } if (near) c.fill();
    if (ox > 0) c.fillRect(0, 0, ox * q, h); if (oy > 0) c.fillRect(0, 0, w, oy * q); if (ex < W) c.fillRect(ex * q, 0, w, h); if (ey < H) c.fillRect(0, ey * q, w, h);
    g.globalAlpha = 1; g.drawImage(deep, 0, 0, w / q, h / q); return 1;
  }
  // How a ship lies in it: up and down, and rolling from side to side; steady for those who asked for calm.
  function motion(s, t) {
    if (root.NRTS?.reduceMotion || s.dead) return { bob: Math.sin(t * 1.1 + s.x * .01) * 1.6, heel: 0 }; const r = wild(), own = s.type === 'frigate' ? .75 : 1, seed = Number(String(s.id).replace(/\D/g, '')) * 1.7 || 0;
    return { bob: Math.sin(t * 1.1 + seed) * 1.6 * (1 + 7 * r * r) * own, heel: (Math.sin(t * .83 + seed) + .35 * Math.sin(t * 1.37 + seed * 2)) * (.006 + .062 * r * r) * own };
  }
  // Water thrown up as she puts her bow into a sea.
  function spray(g, V, s, t) {
    const r = wild(), dip = -Math.cos(motion(s, t).bob ? t * 1.1 + (Number(String(s.id).replace(/\D/g, '')) * 1.7 || 0) : 0); if (r < .45 || dip < .2 || s.dead) return;
    const c = Math.cos(s.facing), n = Math.sin(s.facing), half = F().kinds[s.type].half * .78, z = V.zoom; g.fillStyle = '#f2f8f7';
    for (let i = 0; i < 16; i++) { const a = V.hash(i, 53) * 2 - 1, u = V.hash(i, 54 + Math.floor(t * 1.1 / 6.28)), [X, Y] = V.at(s.x + c * half * (1 + u * .16) - n * a * 34, s.y + n * half * (1 + u * .16) + c * a * 34, 0); g.globalAlpha = (dip - .2) * r * .7 * (1 - u * .5); const w = (4 + u * 9) * z; g.beginPath(); g.ellipse(X, Y - dip * u * 16 * z, w, w * .55, 0, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  }
  // Herself in the water below her: torn to strips by the swell, and by her own way through it.
  function mirrored(g, V, s, t) {
    const M = root.__WATER_MIRROR_V1__; if (!M || s.dead || V.zoom < .4) return 0;
    const sail = s.pace > 9 || s.way.length > 0, a = `${s.type}_${side(s)}_`, m = sheet(a + (sail ? 'sail' : 'furled')) || sheet(a + (sail ? 'furled' : 'sail')); if (!m) return 0;
    const [X, Y] = V.at(s.x, s.y, 0), k = V.scale(PPM);
    // As far as the water goes: off a beach the masts do not lie on the sand.
    const long = m.y * .8 * k * .55 / (V.zoom * SQ); let clear = 0; while (clear < long && S.inland(s.x, s.y + clear + 24) < -8) clear += 24;
    const reach = .8 * Math.min(1, clear / long); if (reach < .06) return 0;
    return M.reflect(g, m.frames[headOf(s.facing)], m.w, m.y, X - m.x * k, Y + (m.h - m.y) * k * .3, k, M.still(t), { alpha: (.34 - .14 * Math.min(1, s.pace / 70)) * (1 - .8 * wild()), squash: .55, reach, seed: s.x });
  }
  function wake(g, V, s, t) {
    const pace = Math.min(1, s.pace / 70), c = Math.cos(s.facing), n = Math.sin(s.facing), half = F().kinds[s.type].half * .82, z = V.zoom, p = (a, b) => V.at(s.x + c * a - n * b, s.y + n * a + c * b, 0);
    // A darker water round the hull, then the foam: a moustache at the bow, and the track astern.
    g.fillStyle = 'rgba(16,40,52,.32)'; g.beginPath(); for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, q = p(Math.cos(a) * half * 1.02, Math.sin(a) * half * .4 + 8); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); } g.fill();
    if (pace < .08) return; g.strokeStyle = '#eef6f4'; g.lineCap = 'round';
    for (const e of [-1, 1]) for (let i = 0; i < 9; i++) {
      const u = i / 9, v = (i + .8) / 9, a = p(half * (.95 - u * 3.1), e * (6 + u * 92)), b = p(half * (.95 - v * 3.1), e * (6 + v * 92 + Math.sin(t * 3 + i) * 3)); g.globalAlpha = .6 * pace * (1 - u) ** 1.3; g.lineWidth = Math.max(1, (5 - 3 * u) * z); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
    // Churned water astern: patches of foam that spread and fade, broken up rather than in a row.
    g.fillStyle = '#e6f1ef';
    for (let i = 0; i < 26; i++) {
      const u = (i / 26 + t * .09) % 1, a = V.hash(i, 51) * 2 - 1, q = p(-half * (.92 + u * 2.4), a * (7 + u * 26)); g.globalAlpha = .34 * pace * (1 - u) ** 1.4; g.beginPath(); g.ellipse(q[0], q[1], (5 + u * 13 + V.hash(i, 52) * 5) * z, (2 + u * 5) * z, 0, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
  function water(g, V, t, W, H, view) {
    mirrors = 0; const calm = root.NRTS?.reduceMotion; surf(g, V, calm ? 3 : t, W, H); swell(g, V, calm ? 3 : t, W, H, view);
    const f = F(); if (!f) return;
    for (const s of f.ships()) {
      if (!shown(s) || !near(V, s.x, s.y, W, H, 420 * V.zoom)) continue;
      if (s.dead) {       // rings and bubbles where she went down
        const age = elapsed - s.sunkAt; g.strokeStyle = '#e8f2f0'; for (let i = 0; i < 4; i++) { const u = (age * .3 + i / 4) % 1, [X, Y] = V.at(s.x, s.y, 0); g.globalAlpha = .5 * (1 - u) * Math.min(1, (9 - age) / 3); g.lineWidth = 2 * V.zoom; g.beginPath(); g.ellipse(X, Y, (30 + u * 130) * V.zoom, (30 + u * 130) * V.zoom * SQ, 0, 0, 7); g.stroke(); } g.globalAlpha = 1; continue;
      }
      mirrors += mirrored(g, V, s, t); wake(g, V, s, t); if (!calm) spray(g, V, s, t);
      const picked = f.chosen() === s, [X, Y] = V.at(s.x, s.y, 0), r = f.kinds[s.type].half * V.zoom;
      if (picked) {
        g.strokeStyle = 'rgba(245,226,160,.9)'; g.lineWidth = Math.max(1.5, 2.4 * V.zoom); g.beginPath(); g.ellipse(X, Y, r * 1.12, r * 1.12 * SQ, 0, 0, 7); g.stroke();
        if (s.way.length) { g.setLineDash([9, 8]); g.lineWidth = 2; g.strokeStyle = 'rgba(245,226,160,.65)'; g.beginPath(); g.moveTo(X, Y); for (const q of s.way) { const [a, b] = V.at(q.x, q.y, 0); g.lineTo(a, b); } g.stroke(); g.setLineDash([]); }
      }
      if (picked || s.hp < s.maxHp) { const w = 74 * V.zoom + 16, y = Y + r * .5 + 8; g.fillStyle = 'rgba(20,16,10,.75)'; g.fillRect(X - w / 2 - 1, y - 1, w + 2, 6); g.fillStyle = s.side === 'france' ? '#5b8cf0' : '#e2604c'; g.fillRect(X - w / 2, y, w * Math.max(0, s.hp / s.maxHp), 4); }
    }
  }

  // ---- what stands up from it, among the rest of the scenery ----
  function parts(V, t, W, H, draw, plain, turned = null) {
    const f = F(), out = []; if (!f) return out;
    for (const s of f.ships()) {
      if (!shown(s) || !near(V, s.x, s.y, W, H, 520 * V.zoom)) continue;
      const sail = s.pace > 9 || s.way.length > 0, sink = s.dead ? Math.min(.98, (elapsed - s.sunkAt) / 8) : 0, name = `${s.type}_${side(s)}_${sail || s.dead ? 'sail' : 'furled'}`;
      const m = motion(s, t), p = picture(name, V, s.x, s.y, s.facing, 1, s.dead ? plain : draw, m.bob, sink, m.heel, turned) || picture(`${s.type}_${side(s)}_${sail ? 'furled' : 'sail'}`, V, s.x, s.y, s.facing, 1, draw);
      if (p) out.push({ gpu: true, y: s.y, cover: false, box: p.box, draw: p.draw });
      if (!s.cargo || s.job !== 'load' && s.job !== 'unload' || !s.beach) continue;
      // Her boats, there and back between the ship and the beach.
      for (const n of [0, 1]) {
        const u = (t / 7 + n / 2) % 1, go = u < .5 ? u * 2 : 2 - u * 2, e = s.beach.edge, a = s.beach.in, x0 = s.x + a.x * 34 - a.y * (n * 46 - 23), y0 = s.y + a.y * 34 + a.x * (n * 46 - 23), x1 = e.x - a.x * 22 - a.y * (n * 40 - 20), y1 = e.y - a.y * 22 + a.x * (n * 40 - 20), x = x0 + (x1 - x0) * go, y = y0 + (y1 - y0) * go;
        const b = picture('boat_' + side(s), V, x, y, Math.atan2(y1 - y0, x1 - x0) + (u < .5 ? 0 : Math.PI), .8, draw, Math.sin(t * 2 + n) * 1.2 * (1 + 2.5 * wild())); if (b) out.push({ gpu: true, y, cover: false, box: b.box, draw: b.draw });
      }
    }
    for (const b of buildings) {
      if (b.type !== f.HARBOUR || b.dead || !b.complete || b.side !== 'france' && !isVisibleToFrance(b) || !near(V, b.x, b.y, W, H, 420 * V.zoom)) continue;
      const q = f.berth(b); if (!q) continue; const x = q.edge.x, y = q.edge.y, p = picture('jetty', V, x, y, Math.atan2(-q.in.y, -q.in.x), JETTY, draw);
      if (p) out.push({ gpu: true, y: y - Math.max(0, q.in.y) * 90, cover: false, box: p.box, draw: p.draw });
    }
    return out;
  }
  root.__SHIP_ART_V1__ = Object.freeze({ version: '1.0', load, water, parts, mirrored: () => mirrors, heads: () => heads, motion, ready: () => [...sheets].filter(([, s]) => s.frames).map(([n]) => n) });
})(window);
