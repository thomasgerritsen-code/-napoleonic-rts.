'use strict';
// ---------- Campaign map v1 ----------
// The staff map of the battlefield, drawn by hand from the game's own map data
// (graphics-lab/assets/iso/game/gamemap.json): paper, hachured hills, roads,
// river, woods and villages with their names. The iso view lays it over ground
// nobody has seen yet, in the same plane as the ground, so a road on the map
// runs on in the country; the minimap uses the same sheet seen from above.
// Drawn once per map, in ink on a canvas: no image to load.
(function installCampaignMap(root) {
  const INK = '#4b3622', PAPER = '#dfcda3';
  const rand = seed => { let s = seed >>> 0; return () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 >>> 0; const t = Math.imul(s ^ s >>> 13, 3266489917); return ((t ^ t >>> 16) >>> 0) / 4294967296; }; };
  // A tile of laid paper: fibres, foxing, the faint lines of the mould.
  let paperTile = null;
  function paper() {
    if (paperTile) return paperTile;
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), rnd = rand(1812); g.fillStyle = PAPER; g.fillRect(0, 0, N, N);
    const wrap = (x, y, r, draw) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) if (x + dx > -r && x + dx < N + r && y + dy > -r && y + dy < N + r) draw(x + dx, y + dy); };
    for (let i = 0; i < 26; i++) {
      const x = rnd() * N, y = rnd() * N, r = 24 + rnd() * 60, dark = rnd() < 0.55, a = 0.05 + rnd() * 0.07;
      wrap(x, y, r, (px, py) => { const f = g.createRadialGradient(px, py, 0, px, py, r); f.addColorStop(0, dark ? `rgba(146,112,62,${a})` : `rgba(255,246,216,${a * 1.7})`); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(px - r, py - r, 2 * r, 2 * r); });
    }
    g.strokeStyle = 'rgba(120,92,52,.05)'; g.lineWidth = 1; g.beginPath(); for (let y = 0.5; y < N; y += 4) { g.moveTo(0, y); g.lineTo(N, y); } g.stroke();
    for (let i = 0; i < 420; i++) { const x = rnd() * N, y = rnd() * N, a = rnd() * 7, l = 2 + rnd() * 7; g.strokeStyle = rnd() < 0.5 ? 'rgba(92,66,34,.10)' : 'rgba(255,248,224,.20)'; wrap(x, y, 10, (px, py) => { g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); g.stroke(); }); }
    return paperTile = c;
  }
  // `v`: { width, height, at(wx, wy) -> [px, py] on the sheet, relief(wx, wy) in game px or null,
  //        k: sheet px per game px across, squash: down against across, margin: [x0, y0, x1, y1] of the paper }
  function draw(g, data, v) {
    const rnd = rand(1815), { k } = v, W = v.width, H = v.height, world = data.world;
    const line = pts => { pts.forEach((p, i) => { const [x, y] = v.at(p[0], p[1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); };
    const curve = pts => {      // through the points, rounded
      const q = pts.map(p => v.at(p[0], p[1])); g.moveTo(q[0][0], q[0][1]);
      for (let i = 1; i < q.length - 1; i++) g.quadraticCurveTo(q[i][0], q[i][1], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2);
      g.lineTo(q.at(-1)[0], q.at(-1)[1]);
    };
    g.fillStyle = g.createPattern(paper(), 'repeat'); g.fillRect(0, 0, W, H);
    g.lineCap = 'round'; g.lineJoin = 'round';
    // Folded in the saddlebag for years: a soft hollow along each fold, and the paper worn pale in
    // patches where it creased. No hard line: in the field the sheet is seen many times larger.
    const wear = rand(1796), soft = (x0, y0, x1, y1, rgb, a) => { const f = g.createLinearGradient(x0, y0, x1, y1); for (const [at, q] of [[0, 0], [.25, .3], [.5, 1], [.75, .3], [1, 0]]) f.addColorStop(at, `rgba(${rgb},${a * q})`); return f; };
    const fold = (len, down, at) => {
      const put = (from, l, o, half, rgb, a) => { g.fillStyle = down ? soft(at + o - half, 0, at + o + half, 0, rgb, a) : soft(0, at + o - half, 0, at + o + half, rgb, a); if (down) g.fillRect(at + o - half, from, 2 * half, l); else g.fillRect(from, at + o - half, l, 2 * half); };
      put(0, len, 0, 13, '96,68,34', .16);
      for (let from = 0; from < len;) { const l = 14 + wear() * 60, a = wear(); if (a > .35) put(from, l, (wear() - .5) * 3, 2.5 + wear() * 2, '255,248,224', (a - .3) * .4); from += l * (.6 + wear() * .8); }
    };
    for (let i = 1; i < 8; i++) fold(H, true, W * i / 8);
    for (let i = 1; i < 3; i++) fold(W, false, H * i / 3);
    // Hachures: short strokes down the slope, closer and heavier where it is steep.
    if (v.relief) {
      const step = 34, paths = [new Path2D(), new Path2D(), new Path2D()];
      for (let y = 30; y < world.h; y += step) for (let x = 30; x < world.w; x += step) {
        const wx = x + (rnd() - .5) * 20, wy = y + (rnd() - .5) * 20, h = v.relief(wx, wy), dx = (v.relief(wx + 24, wy) - h) / 24, dy = (v.relief(wx, wy + 24) - h) / 24, slope = Math.hypot(dx, dy);
        if (slope < 0.055) continue;
        const l = 24 + Math.min(26, slope * 90), ax = -dx / slope * l / 2, ay = -dy / slope * l / 2, a = v.at(wx - ax, wy - ay), b = v.at(wx + ax, wy + ay), p = paths[slope > .24 ? 2 : slope > .13 ? 1 : 0];
        p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]);
      }
      paths.forEach((p, i) => { g.strokeStyle = `rgba(104,76,44,${[.26, .36, .48][i]})`; g.lineWidth = Math.max(.5, [1.3, 1.9, 2.7][i] * k); g.stroke(p); });
    }
    // Open fields, a few furlongs of ruled lines.
    g.strokeStyle = 'rgba(118,96,54,.24)'; g.lineWidth = Math.max(.5, 1.6 * k); g.beginPath();
    for (let i = 0; i < 46; i++) {
      const cx = 200 + rnd() * (world.w - 400), cy = 200 + rnd() * (world.h - 400), a = rnd() * 3, n = 6 + rnd() * 9 | 0, l = 90 + rnd() * 120;
      for (let j = 0; j < n; j++) { const o = (j - n / 2) * 20, x = cx - Math.sin(a) * o, y = cy + Math.cos(a) * o; line([[x - Math.cos(a) * l / 2, y - Math.sin(a) * l / 2], [x + Math.cos(a) * l / 2, y + Math.sin(a) * l / 2]]); }
    }
    g.stroke();
    // Woods: a green wash and little trees, each with its shade.
    for (const w of data.woods) {
      const trees = []; g.fillStyle = 'rgba(112,128,66,.30)';
      for (let i = 0; i < w.w * w.h / 1900; i++) { const x = w.x + rnd() * w.w, y = w.y + rnd() * w.h; trees.push([x, y]); const [px, py] = v.at(x, y), r = (34 + rnd() * 26) * k; if (i % 3 === 0) { g.beginPath(); g.ellipse(px, py, r, r * v.squash, 0, 0, 7); g.fill(); } }
      trees.sort((a, b) => a[1] - b[1]);
      for (const [x, y] of trees) {
        const [px, py] = v.at(x, y), r = (10 + rnd() * 6) * k; g.fillStyle = 'rgba(60,48,26,.35)'; g.beginPath(); g.ellipse(px + r * .8, py + r * .25, r * 1.1, r * .4, 0, 0, 7); g.fill();
        g.fillStyle = '#8f9a5c'; g.strokeStyle = INK; g.lineWidth = Math.max(.5, 1.7 * k); g.beginPath(); g.arc(px, py - r, r, 0, 7); g.fill(); g.stroke();
        g.fillStyle = 'rgba(58,62,30,.5)'; g.beginPath(); g.arc(px + r * .32, py - r * .8, r * .55, 0, 7); g.fill();
      }
    }
    // The sea: everything outside the shores in blue, the coast inked, water lines following it.
    if (data.sea) {
      const f = v.frame(0), coast = new Path2D(), trace = p => { p.shore.forEach((q, i) => { const [x, y] = v.at(q[0], q[1]); if (i) coast.lineTo(x, y); else coast.moveTo(x, y); }); coast.closePath(); };
      data.sea.islands.forEach(trace); const sea = new Path2D(coast); sea.rect(f[0], f[1], f[2] - f[0], f[3] - f[1]);
      g.fillStyle = '#a9bdb5'; g.fill(sea, 'evenodd'); g.save(); g.clip(sea, 'evenodd');
      [[150, .16], [100, .24], [58, .34], [26, .5]].forEach(([w, a]) => { g.strokeStyle = `rgba(86,118,126,${a * .35})`; g.lineWidth = w * 2 * k; g.stroke(coast); g.strokeStyle = `rgba(75,54,34,${a})`; g.globalCompositeOperation = 'source-over'; });
      g.restore(); g.strokeStyle = INK; g.lineWidth = Math.max(.9, 6 * k); g.stroke(coast);
    }
    // The river: a blue wash between two inked banks, water lines along them.
    const river = data.river.points.filter((_, i, a) => i % 4 === 0 || i === a.length - 1), rw = data.river.width * 1.5;
    const stream = (width, style) => { g.strokeStyle = style; g.lineWidth = width * k; g.beginPath(); curve(river); g.stroke(); };
    if (data.lakes) for (const { shore } of data.lakes) {
      const p = new Path2D(); shore.forEach((q, i) => { const [x, y] = v.at(q[0], q[1]); if (i) p.lineTo(x, y); else p.moveTo(x, y); }); p.closePath();
      g.fillStyle = '#a9bdb5'; g.fill(p); g.save(); g.clip(p); for (const [w, a] of [[60, .18], [30, .34]]) { g.strokeStyle = `rgba(75,54,34,${a})`; g.lineWidth = w * 2 * k; g.globalAlpha = .5; g.stroke(p); } g.restore(); g.strokeStyle = INK; g.lineWidth = Math.max(.9, 5 * k); g.stroke(p);
    }
    g.lineCap = 'butt'; if (!data.sea) { stream(rw * 1.75, 'rgba(116,146,150,.20)'); stream(rw + 9, INK); stream(rw, '#a9bdb5'); stream(rw * .62, '#9db4b0'); stream(rw * .56, '#a9bdb5'); } g.lineCap = 'round';
    // Roads: two lines with paper between; tracks as dashes.
    const roads = [...data.roads].sort((a, b) => (a.cls === 'chaussee') - (b.cls === 'chaussee')), wide = r => (r.cls === 'chaussee' ? 34 : 22) * k;
    // A road that ends at the edge of the map goes on over it: no round end where land and paper meet.
    const over = ([x, y], [px, py]) => { if (x > 110 && y > 110 && x < WORLD.width - 110 && y < WORLD.height - 110) return []; const l = Math.hypot(x - px, y - py) || 1; return [[x + (x - px) / l * 420, y + (y - py) / l * 420]]; };
    const onward = P => [...over(P[0], P[1]), ...P, ...over(P.at(-1), P.at(-2))];
    const road = (r, width, style, dash) => { g.setLineDash(dash || []); g.strokeStyle = style; g.lineWidth = width; g.beginPath(); curve(onward(r.points)); g.stroke(); g.setLineDash([]); };
    for (const r of roads) if (r.cls === 'track') road(r, Math.max(.8, 6 * k), INK, [22 * k, 16 * k]); else road(r, wide(r) + Math.max(1.4, 8 * k), INK);
    for (const r of roads) if (r.cls !== 'track') road(r, wide(r), r.cls === 'chaussee' ? '#ecdcb4' : '#e4d3aa');
    for (const b of data.bridges) {
      const c = Math.cos(b.angle), s = Math.sin(b.angle); g.strokeStyle = INK; g.lineWidth = Math.max(1, 7 * k); g.beginPath();
      for (const e of [-1, 1]) { const o = 30 * e, L = rw * .8; line([[b.x - c * L - s * o, b.y - s * L + c * o], [b.x + c * L - s * o, b.y + s * L + c * o]]); } g.stroke();
    }
    // Villages in carmine, as the engineers had them.
    for (const h of data.houses) {
      const c = Math.cos(h.angle), s = Math.sin(h.angle), at = (u, w) => v.at(h.x + c * u - s * w, h.y + s * u + c * w), a = h.w * .62, b = Math.max(h.h * .62, 16), q = [at(-a, -b), at(a, -b), at(a, b), at(-a, b)];
      g.fillStyle = 'rgba(60,40,22,.4)'; g.beginPath(); q.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0] + 5 * k, p[1] + 5 * k)); g.fill();
      g.fillStyle = '#b4543f'; g.strokeStyle = '#54231a'; g.lineWidth = Math.max(.6, 3 * k); g.beginPath(); q.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath(); g.fill(); g.stroke();
      if (h.kind === 'chapel') { const [px, py] = v.at(h.x, h.y); g.strokeStyle = INK; g.lineWidth = Math.max(.8, 5 * k); g.beginPath(); g.moveTo(px, py - 8 * k); g.lineTo(px, py - 58 * k); g.moveTo(px - 13 * k, py - 42 * k); g.lineTo(px + 13 * k, py - 42 * k); g.stroke(); }
    }
    if (v.names !== false) {
      const write = (text, x, y, size, style = 'italic', spread = 0, angle = 0) => {
        g.save(); g.translate(x, y); g.rotate(angle); g.font = `${style} ${size}px Georgia, "Times New Roman", serif`; if ('letterSpacing' in g) g.letterSpacing = `${spread}px`; g.textAlign = 'center';
        g.strokeStyle = 'rgba(226,208,166,.85)'; g.lineWidth = size * .22; g.strokeText(text, 0, 0); g.fillStyle = INK; g.fillText(text, 0, 0); g.restore();
      };
      // A name moves up or down until it is clear of the names already written.
      const taken = [], title = titlePlace(data), box = (x, y, a, b) => { const [px, py] = v.at(x, y); taken.push([px - a * k, py - b * k, px + a * k, py + b * k]); };
      box(...title, 580, 250); box(world.w - 640, 760, 250, 300);
      const place = (text, x, y, size, ...style) => {
        g.font = `${style[0] || ''} ${size}px Georgia, serif`; const w = g.measureText(text).width / 2 + size * .4 + (style[1] || 0) * text.length / 2, h = size * .7;
        for (const d of [0, -1.6, 1.6, -3.2, 3.2, 4.8]) { const b = [x - w, y + d * size - h, x + w, y + d * size + h];
          if (taken.some(t => b[0] < t[2] && t[0] < b[2] && b[1] < t[3] && t[1] < b[3])) continue;
          taken.push(b); write(text, x, y + d * size, size, ...style); return; }
      };
      for (const p of data.villages) { const [x, y] = v.at(p.x, p.y); place(p.name, x, y - 150 * k, 62 * k); }
      const names = ['Bois du Moulin', 'Bois de la Rivière', 'Bois St.-Jean', 'Le Grand Bois', 'Bois des Loups'];
      data.woods.forEach((w, i) => { const [x, y] = v.at(w.x + w.w / 2, w.y + w.h / 2); place(names[i % names.length], x, y, 54 * k, 'italic', 5 * k); });
      if (data.sea) for (const [x, y] of [[3130, 1500], [4900, 3560]]) { const [px, py] = v.at(x, y); place('La Manche', px, py, 74 * k, 'italic', 12 * k); }
      for (const { name, shore } of data.lakes || []) { const [px, py] = v.at(shore.reduce((s, q) => s + q[0], 0) / shore.length, shore.reduce((s, q) => s + q[1], 0) / shore.length); place(name, px, py, 40 * k, 'italic', 3 * k); }
      if (!data.sea) { const mid = river[Math.floor(river.length * .72)], next = river[Math.floor(river.length * .72) + 4], a = v.at(mid[0], mid[1]), b = v.at(next[0], next[1]);
      write('La Rivière', a[0] - 85 * k, a[1], 56 * k, 'italic', 9 * k, Math.atan2(b[1] - a[1], b[0] - a[0])); }
      rose(g, ...v.at(world.w - 640, 760), 230 * k);
      cartouche(g, ...v.at(...title), 560 * k, k);
    }
    // The neat line round the map, with its scale of blocks.
    const f0 = v.frame(-26), f1 = v.frame(-62);
    for (const [f, w] of [[f0, 5], [f1, 12]]) { g.strokeStyle = INK; g.lineWidth = Math.max(.8, w * k); g.strokeRect(f[0], f[1], f[2] - f[0], f[3] - f[1]); }
    g.fillStyle = INK; const cell = 250 * k, th = Math.max(1, (f0[0] - f1[0]) * .5);
    for (let x = f0[0], i = 0; x < f0[2]; x += cell, i++) if (i & 1) { const w = Math.min(cell, f0[2] - x); g.fillRect(x, f0[1] - th * 1.5, w, th); g.fillRect(x, f0[3] + th * .5, w, th); }
    for (let y = f0[1], i = 0; y < f0[3]; y += cell, i++) if (i & 1) { const h = Math.min(cell, f0[3] - y); g.fillRect(f0[0] - th * 1.5, y, th, h); g.fillRect(f0[2] + th * .5, y, th, h); }
  }
  function rose(g, x, y, r) {
    g.save(); g.translate(x, y); g.strokeStyle = INK; g.lineWidth = Math.max(.7, r * .014);
    for (const q of [.62, .68]) { g.beginPath(); g.arc(0, 0, r * q, 0, 7); g.stroke(); }
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, l = i % 4 === 0 ? 1 : i % 2 === 0 ? .72 : .45, w = i % 4 === 0 ? .16 : .1;
      g.save(); g.rotate(a); for (const s of [1, -1]) { g.beginPath(); g.moveTo(0, -r * l); g.lineTo(s * r * w, -r * w); g.lineTo(0, 0); g.closePath(); g.fillStyle = s > 0 ? INK : '#e9d8ae'; g.fill(); g.stroke(); } g.restore();
    }
    g.fillStyle = INK; g.font = `${r * .3}px Georgia, serif`; g.textAlign = 'center'; g.fillText('N', 0, -r * 1.08); g.restore();
  }
  // The title stands where it covers least: no village, few roads, no water. In the lower right as
  // it always did when that is free.
  function titlePlace(data) {
    const W = data.world.w, H = data.world.h, home = [W - 1260, H - 640], points = [];
    for (const h of data.houses) points.push([h.x, h.y, 6]);
    for (const q of data.villages) points.push([q.x, q.y, 20]);
    for (const w of data.woods) points.push([w.x + w.w / 2, w.y + w.h / 2, 20]);
    for (const l of data.lakes || []) for (const q of l.shore) points.push([q[0], q[1], 3]);
    if (data.sea) for (const l of data.sea.islands) for (const q of l.shore) points.push([q[0], q[1], .5]); else for (const q of data.river.points) points.push([q[0], q[1], 1]);
    for (const r of data.roads) for (let i = 1; i < r.points.length; i++) { const [a, b] = [r.points[i - 1], r.points[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 60); for (let j = 0; j < n; j++) points.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, 1]); }
    const cost = (x, y) => points.reduce((n, q) => n + (Math.abs(q[0] - x) < 680 && Math.abs(q[1] - y) < 620 ? q[2] : 0), Math.hypot(x - home[0], y - home[1]) / 2500) + (Math.abs(x - W + 640) < 850 && Math.abs(y - 760) < 900 ? 40 : 0);
    let best = home, least = cost(...home);
    for (let y = 640; y <= H - 640; y += 120) for (let x = 760; x <= W - 760; x += 160) { const c = cost(x, y); if (c < least) { least = c; best = [x, y]; } }
    return best;
  }
  function cartouche(g, x, y, w, k) {
    const h = w * .42; g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(238,222,182,.92)'; g.strokeStyle = INK; g.lineWidth = Math.max(1, 7 * k); g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, 7); g.fill(); g.stroke();
    g.lineWidth = Math.max(.6, 3 * k); g.beginPath(); g.ellipse(0, 0, w * .955, h * .92, 0, 0, 7); g.stroke();
    g.fillStyle = INK; g.textAlign = 'center'; g.font = `${w * .125}px Georgia, serif`; g.fillText('CARTE', 0, -h * .38); g.font = `italic ${w * .085}px Georgia, serif`; g.fillText('du Théâtre de la Guerre', 0, -h * .06);
    g.font = `italic ${w * .055}px Georgia, serif`; g.fillText('levée par les ingénieurs-géographes', 0, h * .2);
    const l = w * .9, y0 = h * .42; for (let i = 0; i < 5; i++) { g.fillStyle = i & 1 ? '#e9d8ae' : INK; g.fillRect(-l / 2 + l * i / 5, y0, l / 5, h * .07); g.lineWidth = Math.max(.5, 2 * k); g.strokeRect(-l / 2 + l * i / 5, y0, l / 5, h * .07); }
    g.fillStyle = INK; g.font = `${w * .045}px Georgia, serif`; g.fillText('Échelle de 100 Toises', 0, h * .66); g.restore();
  }
  // The map from above for the minimap: country seen before in colour, the rest on paper.
  let flat = null;
  function minimapSheet(data, w, h) {
    if (flat && flat.width === w && flat.height === h && flat.data === data) return flat;
    flat = document.createElement('canvas'); flat.width = w; flat.height = h; flat.data = data;
    const k = w / data.world.w, q = h / data.world.h, big = document.createElement('canvas'); big.width = w * 3; big.height = h * 3;
    draw(big.getContext('2d'), data, { width: w * 3, height: h * 3, at: (x, y) => [x * k * 3, y * q * 3], k: k * 3 * 1.7, squash: 1, names: false, frame: o => [-99, -99, w * 3 + 99, h * 3 + 99] });
    const g = flat.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, w, h); return flat;
  }
  root.__CAMPAIGN_MAP_V1__ = Object.freeze({ draw, titlePlace, paper, minimapSheet, INK, PAPER });
})(window);
