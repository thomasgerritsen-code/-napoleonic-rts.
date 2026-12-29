'use strict';
// Drawing of the cornfields in use (field-sites-v1) in the 2.5D view: the painted
// field gets standing corn on it, tuft by tuft in rows along its own bearing, ripe
// where it still stands, stubble with stooks where it was reaped and green where
// it comes up again. The tufts come from Blender (scripts/render-iso-field.py).
// They are laid out once and kept in a few strips from far to near, so men walk
// between them; a strip is drawn anew only when its corn has changed.
(function installFieldArt(root) {
  const Q = 1.5, STRIPS = 6, ALONG = 12, ACROSS = 10, STAGES = ['stubble', 'young', 'green', 'turning', 'ripe', 'stook'];
  const SOIL = [[186, 158, 94], [160, 152, 86], [150, 152, 80], [168, 148, 74], [178, 138, 60]];
  let set = null, loading = null;
  const made = new Map(), stats = { baked: 0, strips: 0 };
  function load(dir, loadImage) {
    return loading ||= fetch(dir + 'corn.json').then(r => r.json()).then(m => loadImage(dir + m.image).then(image => { m.image = image; set = m; }))
      .catch(e => { console.warn('field', e); setTimeout(() => { loading = null; }, 5000); });
  }
  // A field laid down without one of the map's own (tests, old saves): a plain plot.
  const plain = b => ({ x: b.x, y: b.y, angle: 0, half: b.w / 2, c: 1, s: 0, sides: [-b.h / 2, b.h / 2, -b.h / 2, b.h / 2] });
  function layout(b, v) {
    const F = root.__FIELD_SITES_V1__, s = F.of(b) || plain(b), mid = v.rise(s.x, s.y), tufts = [];
    const flat = (x, y) => [(x - s.x) * Q, ((y - s.y) * 0.5 - v.rise(x, y) + mid) * Q];
    let row = 0;
    const low = Math.min(...s.sides), high = Math.max(...s.sides);
    for (let w = low + 5; w < high; w += ACROSS, row++) for (let u = -s.half + 6 + (row & 1) * ALONG / 2, k = 0; u < s.half - 3; u += ALONG, k++) {
      const h = v.hash(row * 131 + k, 7 + s.x), g = v.hash(k * 57 + row, 11 + s.y), [v0, v1] = F.across(s, u); if (w < v0 + 3 + g * 5 || w > v1 - 3 - h * 5) continue;
      const p = F.point(s, u + (h - 0.5) * 6, w + (g - 0.5) * 4), [px, py] = flat(p.x, p.y);
      tufts.push({ u, y: p.y, px, py, pick: h, noise: (g - 0.5) * 0.16, stook: k % 5 === 2 && row % 5 === 2 });
    }
    tufts.sort((p, q) => p.y - q.y);
    const strips = [];
    for (let i = 0; i < STRIPS; i++) {
      const part = tufts.slice(Math.floor(tufts.length * i / STRIPS), Math.floor(tufts.length * (i + 1) / STRIPS)); if (!part.length) continue;
      const x = part.map(t => t.px), y = part.map(t => t.py), x0 = Math.min(...x) - 40, y0 = Math.min(...y) - 60;
      strips.push({ tufts: part, y: part[part.length >> 1].y, x0, y0, w: Math.ceil(Math.max(...x) + 40 - x0), h: Math.ceil(Math.max(...y) + 24 - y0), key: '', canvas: null });
    }
    return { b, s, strips, flat, ground: null, groundKey: '', relief: mid };
  }
  const stageOf = m => m < 0.06 ? 0 : m < 0.28 ? 1 : m < 0.48 ? 2 : m < 0.8 ? 3 : 4;
  // While it is being taken into use the corn comes up, tuft by tuft.
  const grown = b => b.complete === false ? Math.max(0, Math.min(1, b.construction || 0)) : 1;
  function bake(f, strip) {
    const F = root.__FIELD_SITES_V1__, b = f.b, done = grown(b); let key = '';
    for (const t of strip.tufts) {
      const m = b.complete === false ? 0.5 : F.ripeness(b, f.s, t.u); let q = stageOf(m > 0 && m < 1 ? m + t.noise : m);
      if (!q && t.stook && !b.scorched) q = 5;
      key += t.pick > done || b.scorched > .5 && q < 3 ? '-' : q;  // where fire went over it nothing stands
    }
    if (key === strip.key) return;
    strip.key = key; stats.baked++;
    const c = document.createElement('canvas'), k = Q * 22.5 / set.pxPerM, w = set.w * k, h = set.h * k; c.width = strip.w; c.height = strip.h;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    strip.tufts.forEach((t, i) => {
      if (key[i] === '-') return;
      const [line, n] = set.kinds[STAGES[key[i]]], x = t.px - strip.x0, y = t.py - strip.y0;
      if (key[i] === '4' || key[i] === '5') { g.fillStyle = 'rgba(40,34,12,.16)'; g.beginPath(); g.ellipse(x + 7, y + 2, 13, 5, 0.25, 0, 7); g.fill(); }
      g.drawImage(set.image, Math.floor(t.pick * 97 % n) * set.w, line * set.h, set.w, set.h, x - set.pivot.x * k, y - set.pivot.y * k, w, h);
    });
    strip.canvas = c;
  }
  // The earth under it, in slices along the field, over the painted ground.
  function floor(f, v) {
    const F = root.__FIELD_SITES_V1__, { s, b } = f, key = b.complete === false ? 'b' + Math.round(grown(b) * 6) : 'g' + Math.round(F.fill(b) * 24) + (b.scorched > 0 ? 'z' + Math.round(b.scorched * 6) : ''); if (key === f.groundKey) return;
    f.groundKey = key;
    const all = f.strips, x0 = Math.min(...all.map(t => t.x0)), y0 = Math.min(...all.map(t => t.y0)), w = Math.max(...all.map(t => t.x0 + t.w)) - x0, h = Math.max(...all.map(t => t.y0 + t.h)) - y0;
    const c = document.createElement('canvas'), n = 48; c.width = w; c.height = h; const g = c.getContext('2d'); g.translate(-x0, -y0);
    const edge = (u, k) => { const [a, z] = F.across(s, u), e = (v.hash(Math.round(u * 3) + k, 5 + s.x) - 0.5) * 7; const p = F.point(s, u, k ? z - 2 + e : a + 2 + e); return f.flat(p.x, p.y); };
    const strength = 0.62 * grown(b);
    for (let i = 0; i < n; i++) {
      const u0 = -s.half + 3 + (2 * s.half - 6) * i / n, u1 = u0 + (2 * s.half - 6) / n, m = b.complete === false ? 0.5 : F.ripeness(b, s, (u0 + u1) / 2), t = m * 4, j = Math.min(3, Math.floor(t)), e = t - j;
      const soot = (b.scorched || 0) * (1 - m) * .95, [r, q, l] = SOIL[j].map((a, z) => Math.round((a + (SOIL[j + 1][z] - a) * e) * (1 - soot) + [26, 22, 19][z] * soot)), P = [edge(u0, 0), edge(u1 + 0.3, 0), edge(u1 + 0.3, 1), edge(u0, 1)];
      g.fillStyle = `rgba(${r},${q},${l},${Math.min(.9, strength + soot * .3) * (i && i < n - 1 ? 1 : 0.5)})`; g.beginPath(); P.forEach((p, z) => z ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
    }
    // The drills it was sown in.
    g.strokeStyle = `rgba(92,70,34,${0.3 * grown(b)})`; g.lineWidth = 1.4; g.beginPath();
    for (let w0 = Math.min(...s.sides) + 5; w0 < Math.max(...s.sides); w0 += ACROSS) { let on = false;
      for (let i = 0; i <= 20; i++) { const u = -s.half + 5 + (2 * s.half - 10) * i / 20, [a, z] = F.across(s, u), ok = w0 > a + 4 && w0 < z - 4; if (!ok) { on = false; continue; } const p = F.point(s, u, w0), [x, y] = f.flat(p.x, p.y); if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true; } }
    g.stroke();
    f.ground = { canvas: c, x0, y0, w, h };
  }
  function fieldOf(b, v) {
    let f = made.get(b.id);
    if (!f || f.s.x !== b.x || f.s.y !== b.y) made.set(b.id, f = layout(b, v));
    f.b = b; return f;
  }
  const place = (f, t, v) => { const k = v.zoom / Q, [x, y] = v.at(f.s.x, f.s.y, 0); return [x + t.x0 * k, y + t.y0 * k, t.w * k, t.h * k]; };
  const seen = ([x, y, w, h]) => x < innerWidth && y < innerHeight && x + w > 0 && y + h > 0;
  function ground(g, b, v) {
    if (!set) return; const f = fieldOf(b, v); if (!f.strips.length) return;
    floor(f, v); const q = place(f, f.ground, v); if (seen(q)) g.drawImage(f.ground.canvas, ...q);
  }
  // One drawable for every strip; `paint(image, x, y, w, h)` is the view's sprite painter.
  function parts(b, v, paint) {
    if (!set) return [];
    const f = fieldOf(b, v), out = [];
    for (const t of f.strips) { const q = place(f, t, v); if (!seen(q)) continue;
      out.push({ gpu: true, y: t.y, box: [q[0], q[1], q[0] + q[2], q[1] + q[3]], draw: () => { bake(f, t); paint(t.canvas, ...q); stats.strips++; } }); }
    return out;
  }
  // The fields still free, lit up while one is being chosen.
  function choose(g, v, now) {
    const F = root.__FIELD_SITES_V1__; if (!F) return;
    g.save(); g.lineJoin = 'round';
    for (const s of F.sites) {
      const [x, y] = v.at(s.x, s.y, 0), r = Math.max(s.w, s.h) * v.zoom; if (x < -r || y < -r || x > innerWidth + r || y > innerHeight + r || !F.free(s)) continue;
      g.beginPath();
      for (let i = 0; i < 26; i++) { const k = i < 13 ? i : 25 - i, u = -s.half + 2 * s.half * k / 12, p = F.point(s, u, F.across(s, u)[i < 13 ? 0 : 1]), [a, b] = v.at(p.x, p.y, 0); if (i) g.lineTo(a, b); else g.moveTo(a, b); }
      g.closePath(); g.fillStyle = `rgba(255,226,130,${0.38 + 0.1 * Math.sin(now * 3)})`; g.fill();
      g.strokeStyle = 'rgba(60,42,12,.55)'; g.lineWidth = 6; g.stroke(); g.strokeStyle = '#ffe28a'; g.lineWidth = 3; g.stroke();
    }
    g.restore();
  }
  const forget = () => made.clear();
  root.NRTS?.events?.on?.('game:reset', forget);
  root.__FIELD_ART_V1__ = Object.freeze({ load, ready: () => !!set, ground, parts, choose, forget, stats: () => ({ ...stats, fields: made.size }) });
})(window);
