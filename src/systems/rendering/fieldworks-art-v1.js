'use strict';
// Drawing of the fieldworks (fieldworks-v1) in the 2.5D view. The stones come
// from the same Blender studio as the houses, bridges and towers
// (scripts/render-iso-fieldworks.py); the sheets load when the first wall is
// planned. `v` is the view: at(wx, wy, metres up) gives a screen point, zoom
// the scale, scale(pxPerM) the size of a sprite.
(function installFieldworksArt(root) {
  const HALF = 6, SUN = 0.345 * 22.5;   // px of shadow per metre of height, to the lower right
  const ROUND = new Set(['forttower', 'fieldguerite']), RIM = Array.from({ length: 14 }, (_, k) => [Math.cos(k * Math.PI / 7), Math.sin(k * Math.PI / 7)]);
  const HEIGHT = { fieldwall: 1.2, fieldgate: 1.9, pier: 1.6, fieldbattery: 1.1, fieldwalk: 0.6, platform: 0.45, forttower: 4.6, ditchbridge: 0.12, fieldabatis: 0.2, fieldcheval: 0.15, fieldmagazine: 1.7, fieldpost: 1.7, fieldbarricade: 0.7, fieldearth: 0.6, fieldlookout: 3.2, fieldguerite: 3.4 };
  const N = root.__NATIONS_V1__, land = s => N ? N.prefix(s) : (s.nativeSide || s.side) === 'britain' ? 'br' : 'fr', later = p => p !== 'fr' && p !== 'br';      // these have a sheet of their own
  const REV = '?build=land1';      // places and sheets belong together
  let set = null, loading = null;
  function poly(g, pts, fill) { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); }
  // A sheet marked `late` is fetched when first drawn.
  let fetchLate = () => {};
  function load(dir, loadImage) {
    fetchLate = q => { q.asked = true; loadImage(dir + q.image + REV).then(image => { root.__SNOW_COVER_V1__?.frost(image); q.image = image; q.late = false; }).catch(() => { setTimeout(() => { q.asked = false; }, 5000); }); };
    return loading ||= fetch(dir + 'fieldworks.json' + REV).then(r => r.json()).then(m => Promise.all(Object.values(m.sheets).filter(q => !q.late).map(q => loadImage(dir + q.image + REV).then(image => { root.__SNOW_COVER_V1__?.frost(image); q.image = image; }))).then(() => { set = m; }))
      .catch(e => { console.warn('fieldworks', e); setTimeout(() => { loading = null; }, 5000); });
  }
  // Do its points turn away from us at the heading it is drawn with (half a turn only)?
  const away = s => (s.outer < 0) !== !!(Math.floor(Math.round(s.angle / Math.PI * set.headings) / set.headings) & 1);
  function frameOf(s) {
    if (s.type === 'pier') return s.heavy ? ['heavy', 'heavypier'] : ['wall', 'pier'];
    if (s.type === 'forttower' && s.level > 1 && !s.ruin) { const sheet = 'tower_' + land(s); return [sheet, sheet + s.level]; }
    if (s.type === 'forttower' && s.complete && !s.ruin) { const sheet = 'tower_' + land(s); return [later(land(s)) ? sheet : 'tower', sheet]; }
    if (s.type === 'forttower') return ['tower', s.ruin ? 'towerruin' : s.construction < 0.4 ? 'towerlow' : 'towermid'];
    if (s.type === 'fieldmagazine') return ['yard', s.ruin ? 'magazineruin' : s.construction < 0.6 ? 'magazinelow' : 'magazine'];
    if (s.type === 'fieldpost' && !s.ruin && s.construction >= 0.6) { const sheet = 'post_' + land(s); return [later(land(s)) ? sheet : 'yard', sheet]; }
    if (s.type === 'fieldpost') return ['yard', s.ruin ? 'postruin' : 'postlow'];
    if (s.type === 'lookoutfront') return ['sniper', 'lookoutfront'];
    if (s.type === 'fieldlookout' || s.type === 'fieldguerite') { const f = s.type.slice(5); return ['sniper', s.ruin ? f + 'ruin' : s.complete || s.construction > 0.7 ? f : f + 'low']; }
    if (s.type === 'ditchbridge') return ['bridge', 'bridge'];
    if (s.type === 'fieldabatis') return ['obstacle', s.ruin ? 'wreck' : !s.complete && s.construction < 0.6 ? 'abatislow' : away(s) ? 'abatis' : 'abatisback'];
    if (s.type === 'fieldcheval') return ['obstacle', s.ruin ? 'wreck' : !s.complete && s.construction < 0.6 ? 'chevallow' : 'cheval'];
    if (s.type === 'earthcorner') return ['mound', 'mound'];
    if (s.type === 'fieldearth') { if (s.ruin) return ['earth', 'earthruin']; const f = !s.complete && s.construction < 0.6 ? 'earthlow' : s.hp < s.maxHp * 0.6 && s.complete ? 'earthworn' : 'earth'; return ['earth', away(s) ? f : f + 'back']; }
    if (s.type === 'stormload') return ['storm', s.ladder ? 'carried' : 'fascinelow'];
    if (s.type === 'fieldfascine') return ['storm', 'fascine'];
    if (s.type === 'fieldladder') { const f = s.long ? 'longladder' : 'ladder'; return s.ruin ? ['storm', 'fascinelow'] : [s.long ? 'longladder' : 'storm', away(s) ? f : f + 'back']; }
    if (s.type === 'fieldbarricade') return s.ruin ? ['obstacle', 'wreck'] : ['breach', !s.complete && s.construction < 0.6 ? 'barricadelow' : away(s) ? 'barricade' : 'barricadeback'];
    if (s.palisade) return ['palisade', s.ruin ? 'pal_rubble' : !s.complete ? s.construction < 0.5 ? 'pal_low' : 'pal_a' : s.hp < s.maxHp * 0.6 ? 'pal_worn' : s.id & 1 ? 'pal_a' : 'pal_b'];
    if (s.ruin) return ['wall', 'rubble'];
    if (s.type === 'fieldwalk') return ['walk', s.complete ? 'walk' : 'walklow'];
    if (s.type === 'platform') return ['battery', s.complete ? 'platform' : 'platformlow'];
    if (s.type === 'fieldbattery') return ['battery', s.complete || s.construction > 0.5 ? 'battery' : 'batterylow'];
    if (s.type === 'fieldgate') return ['gate', !s.complete && s.construction < 0.6 ? 'posts' : s.open ? 'open' : 'closed'];
    if (!s.complete) return ['wall', s.construction < 0.4 ? 'low' : s.construction < 0.8 ? 'mid' : 'a'];
    if (s.level === 2) return ['heavy', s.hp < s.maxHp * 0.6 ? 'heavyworn' : 'heavy'];
    return ['wall', s.hp < s.maxHp * 0.6 ? 'worn' : (s.id * 7 >> 2) % 3 ? 'a' : 'b'];
  }
  // On a slope a piece bends with the ground, so it meets its neighbours
  // without a step: every column of the sprite is shifted by the ground under
  // it. The top is stretched from its far to its near edge; the face below
  // keeps its height. Ground does not move, so each piece is bent once.
  const TOP = { a: 1.27, b: 1.27, heavy: 1.45, heavyworn: 1.45, worn: 1.27, mid: 0.71, low: 0.32, closed: 2.14, open: 2.14, posts: 1.14, rubble: 0.1, battery: 1.35, batterylow: 0.42, walk: 0.65, walklow: 0.6, platform: 0.5, platformlow: 0.45, bridge: 0.1, pal_a: 1.55, pal_b: 1.55, pal_worn: 1.55, pal_low: 0.8, pal_rubble: 0.1, abatis: 0.7, abatisback: 0.7, abatislow: 0.3, cheval: 0.6, chevallow: 0.6, wreck: 0.1, barricade: 0.9, barricadeback: 0.9, barricadelow: 0.4, earth: 1.05, earthback: 1.05, earthworn: 0.9, earthwornback: 0.9, earthlow: 0.45, earthlowback: 0.45, earthruin: 0.1, fascine: 0.5 }, PPM = 22.5;
  const bent = new WeakMap(), stats = { bent: 0, ditchSheets: 0 };
  function bend(s, sheet, frame, fx, fy, v, ppm) {
    const [a, b] = [-0.5, 0.5].map(e => v.rise(s.x + Math.cos(s.angle) * s.length * e, s.y + Math.sin(s.angle) * s.length * e)), mid = v.rise(s.x, s.y);
    if (Math.max(Math.abs(a - mid), Math.abs(b - mid)) < 0.3) return null;
    const key = frame + fx + ':' + fy + ':' + s.x + ':' + s.y, old = bent.get(s);
    if (old?.key === key) return old;
    const n = set.headings, angle = Math.round(s.angle / Math.PI * n) / n * Math.PI, c = Math.cos(angle), q = Math.sin(angle), k = ppm / PPM;
    const L = s.length / 2 + 1, W = s.depth ? s.depth / 2 + 1 : sheet === set.sheets.obstacle ? 16 : s.type === 'fieldearth' ? 24 : s.type === 'fieldgate' ? 8.5 : 7.5, pad = Math.ceil(Math.max(Math.abs(a - mid), Math.abs(b - mid)) * k) + 4;
    const canvas = document.createElement('canvas'); canvas.width = sheet.w; canvas.height = sheet.h + pad * 2;
    const g = canvas.getContext('2d'), high = TOP[frame] * 0.866 * ppm, cx = Math.abs(c) * L + Math.abs(q) * W;
    // Ground offset (sprite pixels, up) below a point of the footprint.
    const shift = (x, y) => { const u = Math.max(-L, Math.min(L, x * c + y * q)); return (v.rise(s.x + c * u, s.y + q * u) - mid) * k; };
    for (let col = 0; col < sheet.w; col++) {
      const x = Math.max(-cx + 0.01, Math.min(cx - 0.01, (col + 0.5 - sheet.pivot.x) / k));
      // The stretch of ground (far y0 to near y1) the piece covers in this column.
      let y0 = -1e9, y1 = 1e9;
      for (const [along, across, half] of [[c, q, L], [-q, c, W]]) {
        if (Math.abs(across) < 1e-6) continue;
        const p = (-half - x * along) / across, r = (half - x * along) / across; y0 = Math.max(y0, Math.min(p, r)); y1 = Math.min(y1, Math.max(p, r));
      }
      if (y1 < y0) y0 = y1 = (y0 + y1) / 2;
      // A bank of earth is not equally high all through: what this column shows of it.
      let top = high; if (s.type === 'fieldearth') { const w = ((y0 + y1) / 2 * c - x * q) * s.outer; top *= w > 6 ? Math.max(0, (25 - w) / 19) : w > -4 ? 1 : w > -14 ? 0.33 : 0; }
      const far = shift(x, y0), near = shift(x, y1), r0 = Math.max(0, Math.floor(sheet.pivot.y + y0 * 0.5 * k - top) - 3), r1 = Math.min(sheet.h, Math.max(r0 + 1, Math.round(sheet.pivot.y + y1 * 0.5 * k - top)));
      if (r0) g.drawImage(sheet.image, fx + col, fy, 1, r0, col, pad - far, 1, r0);
      const from = r0 + pad - far, to = r1 + pad - near;
      if (to > from) g.drawImage(sheet.image, fx + col, fy + r0, 1, r1 - r0, col, from, 1, to - from + 0.5);
      if (r1 < sheet.h) g.drawImage(sheet.image, fx + col, fy + r1, 1, sheet.h - r1, col, to, 1, sheet.h - r1);
    }
    root.__SNOW_COVER_V1__?.frost(canvas, { old: old?.canvas });
    const made = { key, canvas, pad }; bent.set(s, made); stats.bent++; return made;
  }
  // `paint(image, sx, sy, sw, sh, dx, dy, dw, dh)`: the view's own sprite painter.
  function draw(paint, s, v) {
    if (!set) return false;
    if (root.__FORT_RING_ART_V1__?.draw(paint, s, v)) return true;
    let [name, frame] = frameOf(s), sheet = set.sheets[name]; if (!sheet) return false;
    if (sheet.late) {
      if (!sheet.asked) fetchLate(sheet);
      // Its scaffolding stands there until the picture is in.
      if (s.type === 'forttower') [sheet, frame] = [set.sheets.tower, 'towermid']; else if (s.type === 'fieldpost') [sheet, frame] = [set.sheets.yard, 'postlow']; else return false;
    }
    const n = sheet.frames[frame].length;
    const [fx, fy] = sheet.frames[frame][((Math.round(s.angle / Math.PI * n) % n) + n) % n], k = v.scale(set.pxPerM), [x, y] = v.at(s.x, s.y, -(s.sunk || 0));
    const slope = s.type === 'pier' || s.type === 'stormload' || s.type === 'fieldladder' || sheet.frames[frame].length === 1 ? null : bend(s, sheet, frame, fx, fy, v, set.pxPerM);
    if (slope) { const h = sheet.h + slope.pad * 2; paint(slope.canvas, 0, 0, sheet.w, h, x - sheet.pivot.x * k, y - (sheet.pivot.y + slope.pad) * k, sheet.w * k, h * k); return true; }
    paint(sheet.image, fx, fy, sheet.w, sheet.h, x - sheet.pivot.x * k, y - sheet.pivot.y * k, sheet.w * k, sheet.h * k);
    return true;
  }
  // One shadow for all of them together, so joints do not darken twice.
  function shadows(g, list, v) {
    if (!set || !list.length) return;
    g.fillStyle = 'rgba(16,20,10,.42)'; g.beginPath();
    for (const s of list) {
      if (root.__FORT_RING_ART_V1__?.earth(s)) continue;      // it lies on the sheet of its fort
      const c = Math.cos(s.angle), n = Math.sin(s.angle), L = s.length / 2 + 1, W = s.type === 'forttower' || s.type === 'fieldmagazine' || s.type === 'fieldpost' || s.type === 'fieldlookout' || s.type === 'fieldguerite' ? s.length / 2 * (s.type === 'forttower' ? 1 : 0.8) : s.depth ? s.depth / 2 : s.type === 'pier' ? 8 : HALF, up = s.ruin ? 0.25 : (HEIGHT[s.type] || 1) * (s.complete ? 1 : Math.max(0.2, s.construction)), d = up * SUN, pts = [];
      // Towers are round, and the roof of a tent slopes: neither throws the shadow of a box.
      const foot = ROUND.has(s.type) ? RIM.map(([a, b]) => [a * L * 0.92, b * L * 0.92]) : [[-L, -W], [L, -W], [L, W], [-L, W]];
      if (s.type === 'fieldpost') { for (const [u, w, h] of [[-0.62, -0.5, 0.45], [0.62, -0.5, 0.45], [0.62, 0.45, 0.45], [-0.62, 0.45, 0.45], [-0.62, 0, 1], [0.62, 0, 1]]) { const x = s.x + (c * u - n * w) * L, y = s.y + (n * u + c * w) * L; pts.push([x, y], [x + d * h, y + d * h]); } }
      else for (const [u, w] of foot) { const x = s.x + c * u - n * w, y = s.y + n * u + c * w; pts.push([x, y], [x + d, y + d]); }
      hull(pts).forEach((p, i) => { const q = v.at(p[0], p[1], 0); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
      g.closePath();
    }
    g.fill();
  }
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = list => { const h = []; for (const p of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
    return [...half(pts), ...half([...pts].reverse())];
  }
  // ---- the dry ditch (fort-ditch-v1): a cut along the foot of the wall ----
  // A line `d` out from the wall, mitred at the corners.
  function offset(run, d) {
    const p = run.points, n = p.length, out = [], last = n - 1;
    const normal = (a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / l, (b.x - a.x) / l]; };
    for (let i = 0; i < n; i++) {
      const before = i ? normal(p[i - 1], p[i]) : run.closed ? normal(p[last - 1], p[last]) : normal(p[0], p[1]);
      const after = i < last ? normal(p[i], p[i + 1]) : run.closed ? normal(p[0], p[1]) : before;
      const x = before[0] + after[0], y = before[1] + after[1], k = Math.min(2.2, 2 / Math.max(0.2, x * x + y * y));
      out.push({ x: p[i].x + x * k * d, y: p[i].y + y * k * d });
    }
    return out;
  }
  const lines = new WeakMap();
  function lineOf(run, d) { let m = lines.get(run); if (!m) lines.set(run, m = new Map()); if (!m.has(d)) m.set(d, offset(run, d)); return m.get(d); }
  // Drawn once on a sheet of its own, again only when it changes or the zoom
  // has come to rest; every other frame just lays that sheet on the ground.
  const sheets = new WeakMap();
  function ditches(g, runs, cfg, v, w, h) {
    for (const run of runs) {
      const p0 = run.points[0], [ax, ay] = v.at(p0.x, p0.y, 0);
      let key = '', m = sheets.get(run); for (const d of run.pieces) key += (d.filled ? 'f' : '') + Math.round(d.construction * 12) + ',';
      const still = m?.zoom === v.zoom, moved = m && !still && m.seen !== v.zoom;
      if (m) m.seen = v.zoom;
      if (!m || m.key !== key || (!still && !moved)) {
        const x = [], y = []; for (const p of lineOf(run, cfg.to + 14)) { const q = v.at(p.x, p.y, 0); x.push(q[0] - ax); y.push(q[1] - ay); }
        const x0 = Math.min(0, ...x) - 24, y0 = Math.min(0, ...y) - 24, W = Math.max(0, ...x) + 24 - x0, H = Math.max(0, ...y) + 24 - y0, k = Math.min(g.getTransform().a || 1, Math.sqrt(4e6 / (W * H)), 4000 / Math.max(W, H));
        const canvas = document.createElement('canvas'); root.__SNOW_COVER_V1__?.frost(canvas, { ground: true, old: m?.canvas }); canvas.width = Math.ceil(W * k); canvas.height = Math.ceil(H * k);
        const c = canvas.getContext('2d'); c.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
        paintDitch(c, run, cfg, { at: (wx, wy, up) => { const q = v.at(wx, wy, up); return [q[0] - ax, q[1] - ay]; }, zoom: v.zoom, hash: v.hash });
        sheets.set(run, m = { key, canvas, x0, y0, W: canvas.width / k, H: canvas.height / k, zoom: v.zoom, seen: v.zoom }); stats.ditchSheets++;
      }
      const f = v.zoom / m.zoom, X = ax + m.x0 * f, Y = ay + m.y0 * f;
      if (X < w && Y < h && X + m.W * f > 0 && Y + m.H * f > 0) { g.drawImage(m.canvas, X, Y, m.W * f, m.H * f); root.__SNOW_COVER_V1__?.lay(g, m.canvas, X, Y, m.W * f, m.H * f); }
    }
  }
  function paintDitch(g, run, cfg, v) {
    const SLOPE = 8, { from, to, depth } = cfg;
    // An end that does not close narrows and runs out into the grass.
    const L = d => {
      const q = lineOf(run, d); if (run.closed || run.pieces.length < 3) return q;
      const m = lineOf(run, (from + to) / 2), end = i => ({ x: m[i].x + (q[i].x - m[i].x) * 0.3, y: m[i].y + (q[i].y - m[i].y) * 0.3 }); return q.map((p, i) => i && i < q.length - 1 ? p : end(i));
    }, a0 = L(from), b0 = L(to), a1 = L(from + SLOPE), b1 = L(to - SLOPE), rim0 = L(from - 5), rim1 = L(to + 9), S = p => v.at(p.x, p.y, 0);
    const cut = new Path2D(), rim = new Path2D(), bed = new Path2D(), shade = new Path2D(), faces = new Map(), fill = new Path2D(), stones = [new Path2D(), new Path2D()], tufts = [new Path2D(), new Path2D()], foot = new Path2D(), sods = new Path2D(), streaks = new Path2D(), clods = new Path2D(), lips = new Path2D();
    const quad = (path, ...q) => { path.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) path.lineTo(q[i][0], q[i][1]); path.closePath(); };
    run.pieces.forEach((d, i) => {
      const j = i + 1;
      const deep = depth * Math.min(1, d.construction), last = run.pieces.length, level = !run.closed && last > 2, low = (p, e) => v.at(p.x, p.y, -deep * (level && (e === 0 && i === 0 || e === 1 && j === last) ? 0 : 1)), A0 = S(a0[i]), A1 = S(a0[j]), B0 = S(b0[i]), B1 = S(b0[j]);
      quad(rim, S(rim0[i]), S(rim0[j]), S(rim1[j]), S(rim1[i])); quad(cut, A0, A1, B1, B0);
      quad(bed, low(a1[i], 0), low(a1[j], 1), low(b1[j], 1), low(b1[i], 0));
      // Both banks; the one on the near side falls below its own lip and is cut off.
      for (const [p, q, r, t, s] of [[a0[i], a0[j], a1[j], a1[i], 1], [b0[i], b0[j], b1[j], b1[i], -1]]) {
        const l = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / l * s, ny = (q.x - p.x) / l * s, sun = Math.round((-nx - ny) * 2) / 2;
        if (!faces.has(sun)) faces.set(sun, new Path2D()); quad(faces.get(sun), S(p), S(q), low(r, 1), low(t, 0));
        // Turf along the top of the bank, damp soil at its foot, runnels down it.
        const P = S(p), Q = S(q), R = low(r, 1), T = low(t, 0), on = (e, k) => { const x0 = P[0] + (Q[0] - P[0]) * e, y0 = P[1] + (Q[1] - P[1]) * e; return [x0 + (T[0] + (R[0] - T[0]) * e - x0) * k, y0 + (T[1] + (R[1] - T[1]) * e - y0) * k]; };
        quad(foot, on(0, 0.62), on(1, 0.62), R, T);
        sods.moveTo(P[0], P[1]); for (let k = 0; k <= 6; k++) { const o = on(k / 6, k % 6 ? 0.12 + 0.3 * v.hash(d.id + s, k + 33) : 0.2); sods.lineTo(o[0], o[1]); } sods.lineTo(Q[0], Q[1]); sods.closePath();
        for (let k = 0; k < 5; k++) { const e = v.hash(d.id + s, k + 60), o = on(e, 0.25), m = on(e, 0.6 + 0.35 * v.hash(d.id, k + 71)); streaks.moveTo(o[0], o[1]); streaks.lineTo(m[0], m[1]); }
        if (sun < 0) { const e = 13 * -sun; quad(shade, low(t, 0), low(r, 1), low({ x: r.x + nx * e, y: r.y + ny * e }, 1), low({ x: t.x + nx * e, y: t.y + ny * e }, 0)); }
      }
      lips.moveTo(A0[0], A0[1]); lips.lineTo(A1[0], A1[1]); lips.moveTo(B0[0], B0[1]); lips.lineTo(B1[0], B1[1]);
      if (d.filled) quad(fill, S(a0[i]), S(a0[j]), v.at(b0[j].x, b0[j].y, -0.15), v.at(b0[i].x, b0[i].y, -0.15));
      const mix = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
      for (let k = 0; k < (d.filled ? 26 : 7); k++) {
        const e = v.hash(d.id, k), c = v.hash(d.id, k + 50), s = v.hash(d.id, k + 90), q = mix(mix(a0[i], a0[j], e), mix(b0[i], b0[j], e), d.filled ? c : 0.25 + c * 0.5), [x, y] = v.at(q.x, q.y, d.filled ? 0 : -deep), r = (d.filled ? 1.1 + s * 2.1 : 1 + s * 1.7) * v.zoom;
        const path = d.filled ? stones[k & 1] : clods; path.moveTo(x + r, y); path.ellipse(x, y, r, r * 0.65, 0, 0, 7);
      }
      // Grass hanging over the edges, spoil thrown out on the far side.
      for (let k = 0; k < 8; k++) {
        const e = v.hash(d.id, k + 7), tuft = tufts[k >> 1 & 1], q = k % 2 ? mix(a0[i], a0[j], e) : mix(b0[i], b0[j], e), [x, y] = v.at(q.x, q.y, 0), t = (1.2 + 2.2 * v.hash(d.id, k + 21)) * v.zoom;
        tuft.moveTo(x - t * 0.5, y + 1); tuft.lineTo(x - t * 0.8, y - t * 0.8); tuft.moveTo(x, y + 1); tuft.lineTo(x + t * 0.1, y - t * 1.1); tuft.moveTo(x + t * 0.5, y + 1); tuft.lineTo(x + t, y - t * 0.6);
      }
    });
    g.fillStyle = 'rgba(104,88,56,.42)'; g.fill(rim, 'nonzero');
    g.save(); g.clip(cut, 'nonzero');
    g.fillStyle = '#57492f'; g.fill(cut, 'nonzero');
    g.fillStyle = '#5b5232'; g.fill(bed, 'nonzero');
    g.fillStyle = 'rgba(24,18,10,.34)'; g.fill(shade, 'nonzero');
    for (const [sun, path] of [...faces].sort((p, q) => q[0] - p[0])) { const k = 0.86 + sun * 0.17; g.fillStyle = `rgb(${132 * k | 0},${106 * k | 0},${70 * k | 0})`; g.fill(path, 'nonzero'); }
    g.fillStyle = 'rgba(38,28,16,.3)'; g.fill(foot, 'nonzero');
    g.strokeStyle = 'rgba(48,36,20,.35)'; g.lineWidth = Math.max(0.6, 0.9 * v.zoom); g.stroke(streaks);
    g.fillStyle = 'rgba(74,84,42,.85)'; g.fill(sods, 'nonzero');
    g.fillStyle = 'rgba(142,120,82,.5)'; g.fill(clods);
    g.fillStyle = '#7d6a4a'; g.fill(fill, 'nonzero');
    g.fillStyle = '#6f675a'; g.fill(stones[0]); g.fillStyle = '#a0988a'; g.fill(stones[1]);
    g.restore();
    g.strokeStyle = 'rgba(150,132,90,.35)'; g.lineWidth = Math.max(0.6, 0.9 * v.zoom); g.stroke(lips);
    g.lineWidth = Math.max(0.6, 0.7 * v.zoom); g.strokeStyle = 'rgba(66,80,36,.8)'; g.stroke(tufts[0]); g.strokeStyle = 'rgba(98,108,54,.75)'; g.stroke(tufts[1]);
  }
  // The cut round a man standing in it, on screen: its near edge hides his legs.
  function lip(d, cfg, v) {
    const c = Math.cos(d.angle), n = Math.sin(d.angle), L = d.length / 2 + 30, W = (cfg.to - cfg.from) / 2;
    // The ditch of a fortress is wider than the one a player digs.
    const far = d.fortress ? -43 : -W, near = d.fortress ? 26 : W;
    return [[-L, far], [L, far], [L, near], [-L, near]].map(([u, w]) => v.at(d.x + c * u - n * w, d.y + n * u + c * w, 0));
  }
  // The line under the finger: green where it can be built, red where not.
  function preview(g, p, v) {
    if (!p) return;
    // The words for it (pieces, cost, or what is in the way) stand in the build hint.
    const parts = p.pieces ? p.pieces.map(q => ({ angle: p.angle, ...q })) : p.gate ? [p.gate] : [], bad = p.pieces ? !!p.problem : !p.gate;
    for (const s of parts) {
      const c = Math.cos(s.angle), n = Math.sin(s.angle), L = s.length / 2 - 1, HALF = (s.depth || 12) / 2, at = (u, w) => v.at(s.x + c * u - n * w, s.y + n * u + c * w, 0);
      poly(g, [at(-L, -HALF), at(L, -HALF), at(L, HALF), at(-L, HALF)], bad ? 'rgba(214,60,44,.6)' : 'rgba(120,205,96,.6)');
    }
  }
  root.__FIELDWORKS_ART_V1__ = Object.freeze({ load, draw, ditches, lip, shadows, preview, ready: () => !!set, stats: () => ({ ...stats }) });
})(window);
