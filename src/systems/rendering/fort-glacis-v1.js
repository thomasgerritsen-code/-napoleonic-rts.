'use strict';
// ---------- Fort glacis v1 (fort scenarios) ----------
// No fort bears hedges and plough land before its gate: that ground is kept bare, so that nobody
// finds cover on it. The fields there are painted in the picture of the map. In the scenarios that
// stretch is laid over with turf from the same picture once, when it is loaded; what grows there
// beside the picture (crops, scrub, trees by the hedge) stays away. Display only.
(function installFortGlacisV1(root) {
  const cfg = root.NRTS_CONFIG?.fortScenario;
  if (!cfg?.at || root.__FORT_GLACIS_V1__ || !/^(verdedig|verover)$/.test(new URLSearchParams(root.location?.search || '').get('scenario') || '') || root.__BATTLE_MAP__) return;
  const G = cfg.glacis, { x: X, y: Y } = cfg.at, stats = { laid: 0, patches: 0 };
  const rnd = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  // 0 in the middle, 1 at the edge: a rounded block, a little uneven.
  const edge = (x, y) => { const u = (x - X - G.x) / G.rx, v = (y - Y - G.y) / G.ry, a = Math.atan2(v, u); return (u ** 4 + v ** 4) ** .25 * (1 + .05 * Math.sin(a * 5 + 1) + .03 * Math.sin(a * 11)); };
  const bare = (x, y) => edge(x, y) < .97;
  // `lift`: how far the relief has raised the picture at a place, in game px.
  function ground(img, meta, lift) {
    try {
      const c = document.createElement('canvas'), w = c.width = img.width, h = c.height = img.height, g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const q = w / meta.w, k = meta.pxPerM / meta.gamePxPerM * q, pad = (meta.padTop || 0) * q, v = (h - pad) / (meta.world?.h || WORLD.height), px = x => x * k, py = (x, y) => pad + y * v - lift(x, y) * k;
      // Tufts of clean grass from beside the field, each faded out at its rim, strewn close over one another.
      const layer = document.createElement('canvas'), x0 = Math.floor(px(X + G.x - G.rx * 1.1)), y0 = Math.floor(pad + (Y + G.y - G.ry * 1.1) * v - G.high * k); layer.width = Math.ceil(px(G.rx * 2.2)); layer.height = Math.ceil(G.ry * 2.2 * v + G.high * k);
      const l = layer.getContext('2d'), R = G.tuft * k, s = Math.ceil(R * 2), tuft = document.createElement('canvas'); tuft.width = tuft.height = s; const t = tuft.getContext('2d');
      const fade = t.createRadialGradient(R, R, R * .45, R, R, R); fade.addColorStop(0, '#000'); fade.addColorStop(1, 'rgba(0,0,0,0)');
      const [ax, ay, aw, ah] = G.from, step = R * .62;
      for (let j = 0, n = 0; j * step < layer.height + R; j++) for (let i = 0; i * step < layer.width + R; i++, n++) {
        const fx = px(X + ax) + rnd(i, j) * (px(aw) - s), fy = py(X + ax, Y + ay) + rnd(j, i + 50) * (ah * v - s);
        t.globalCompositeOperation = 'copy'; t.drawImage(img, fx, fy, s, s, 0, 0, s, s); t.globalCompositeOperation = 'destination-in'; t.fillStyle = fade; t.fillRect(0, 0, s, s);
        l.drawImage(tuft, (i + rnd(n, 3) - .5) * step - R, (j + rnd(n, 4) - .5) * step - R); stats.patches++;
      }
      // Run out into the land around.
      const d = l.getImageData(0, 0, layer.width, layer.height);
      for (let b = 0, i = 3; b < layer.height; b++) for (let a = 0; a < layer.width; a++, i += 4) { const x = (a + x0) / k, r = (b + y0 - pad) / v, y = r + lift(x, r + lift(x, r) * k / v) * k / v, e = edge(x, y); d.data[i] = d.data[i] * Math.max(0, Math.min(1, (1.03 - e) / .09 + (rnd(a >> 1, b >> 1) - .5) * .25)); }
      l.putImageData(d, 0, 0); g.drawImage(layer, x0, y0);
      // The road goes round the corner of the fort to its gate: trodden earth with two wheel ruts, dabbed on so that its rims are ragged.
      const P = G.track, n = P.length - 1, at = f => { const i = Math.min(n - 1, Math.floor(f)), u = f - i, q = o => P[Math.max(0, Math.min(n, i + o))], m = e => { const [a, b, d, z] = [q(-1)[e], q(0)[e], q(1)[e], q(2)[e]]; return .5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - z) * u * u + (3 * b - a - 3 * d + z) * u * u * u); }; return [X + m(0), Y + m(1)]; };
      const dab = (wide, off, size, colour, alpha, seed) => { for (let i = 0, N = n * 170; i <= N; i++) { const f = i / N * n, [x, y] = at(f), [x1, y1] = at(Math.min(n, f + .02)), [x2, y2] = at(Math.max(0, f - .02)), L = Math.hypot(x1 - x2, y1 - y2) || 1, o = off + (rnd(i, seed) - .5) * wide, tx = x - (y1 - y2) / L * o, ty = y + (x1 - x2) / L * o;
        g.globalAlpha = alpha * (.5 + rnd(i, seed + 1)); g.fillStyle = colour; g.beginPath(); g.ellipse(px(tx), py(tx, ty), size * k * (.6 + rnd(i, seed + 2)), size * k * (.35 + .5 * rnd(i, seed + 3)), 0, 0, 7); g.fill(); } };
      dab(46, 0, 11, '#8f7a4e', .26, 1); dab(36, 0, 10, '#a98f63', .42, 5); for (const o of [-11, 11]) { dab(7, o, 5, '#c0a67a', .5, 9 + o); dab(3, o + 4, 2.5, '#7c6541', .28, 40 + o); } dab(8, 0, 4, '#84894a', .35, 70); g.globalAlpha = 1;
      stats.laid++; return c;
    } catch (e) { console.warn('glacis', e); return img; }
  }
  root.__FORT_GLACIS_V1__ = Object.freeze({ ground, bare, edge, stats: () => ({ ...stats }) });
})(window);
