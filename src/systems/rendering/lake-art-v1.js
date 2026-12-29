'use strict';
// ---------- Lake art v1 (lakes-v1.js) ----------
// What moves on the lakes in the iso view: light on the ripples, rings where a fish rises, and in winter the ice.
// The shores, the reeds and the water itself are painted in the ground. Drawing only.
(function installLakeArt(root) {
  const L = root.__LAKES_V1__; if (!L || root.__LAKE_ART_V1__) return;
  const SQ = .5;
  const shown = (V, l, W, H) => { const [X, Y] = V.at(l.x, l.y, 0), r = 420 * V.zoom; return X > -r && X < W + r && Y > -r && Y < H + r; };
  function water(g, V, t, W, H) {
    if (root.NRTS?.reduceMotion) t = 3; const z = V.zoom; let drawn = 0; if ((root.__RIVER_ICE_V1__?.cover() || 0) > .3) return 0;
    g.lineCap = 'round';
    for (const l of L.lakes) {
      if (!shown(V, l, W, H)) continue; g.strokeStyle = '#dcebea'; g.lineWidth = Math.max(1, 1.3 * z);
      for (let j = -5; j <= 5; j++) for (let i = -6; i <= 6; i++) {
        const a = V.hash(i * 31 + j + l.x, 61), b = V.hash(j * 57 + i + l.y, 62), glow = Math.sin(t * (.5 + a * .7) + b * 9); if (glow < .15) continue;
        const x = l.x + (i + a - .5) * 46 + Math.sin(t * .2 + b * 6) * 8, y = l.y + (j + b - .5) * 40; if (L.off(x, y) > -22) continue;
        const w = 6 + a * 12, [X0, Y0] = V.at(x - w, y + w * .2, 0), [X1, Y1] = V.at(x + w, y - w * .2, 0);
        g.globalAlpha = glow * .28; g.beginPath(); g.moveTo(X0, Y0); g.quadraticCurveTo((X0 + X1) / 2, (Y0 + Y1) / 2 - 3 * z, X1, Y1); g.stroke(); drawn++;
      }
      // A fish rises: rings that widen and are gone.
      for (let n = 0; n < 3; n++) {
        const turn = t / (7 + n * 2.3) + n * .37, k = Math.floor(turn), u = (turn - k) * 4; if (u > 1) continue;
        const a = V.hash(k * 7 + n, 63) * 6.28, r = Math.sqrt(V.hash(k * 5 + n, 64)) * 150, x = l.x + Math.cos(a) * r, y = l.y + Math.sin(a) * r * .7; if (L.off(x, y) > -26) continue;
        const [X, Y] = V.at(x, y, 0); for (const q of [u, u - .25]) if (q > 0) { g.globalAlpha = .5 * (1 - u); g.beginPath(); g.ellipse(X, Y, 26 * q * z, 26 * q * z * SQ, 0, 0, 7); g.stroke(); }
      }
    }
    g.globalAlpha = 1; return drawn;
  }
  const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
  // Closes from the banks inward; clear dark ice in the middle, snow blown over it.
  function ice(g, at, zoom, cover, W, H) {
    if (!(cover > 0)) return 0; let n = 0;
    for (const l of L.lakes) {
      const [X, Y] = at(l.x, l.y), r = 420 * zoom; if (X < -r || X > W + r || Y < -r || Y > H + r) continue; n++;
      const ring = k => { l.shore.forEach((p, i) => { const q = at(l.x + (p[0] - l.x) * k, l.y + (p[1] - l.y) * k); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); };
      const open = Math.max(0, 1 - cover * 1.05), band = (inner, paint, alpha) => { g.globalAlpha = alpha; g.fillStyle = paint; g.beginPath(); ring(1); if (inner > .02) ring(inner); g.fill('evenodd'); };
      g.save(); g.globalCompositeOperation = 'source-over'; band(open, '#b7cbd6', 1); band(Math.max(open, .74), '#eef4f7', .55); band(Math.max(open, .88), '#f6f9fb', .6);
      for (let i = 0; i < 26; i++) {
        const a = hash(i, l.x) * 6.28, d = Math.sqrt(hash(i, 5)) * .85; if (d < open + .1) continue; const x = l.x + Math.cos(a) * d * 210, y = l.y + Math.sin(a) * d * 140; if (L.off(x, y) > -14) continue; const [U, V] = at(x, y);
        if (i % 3) { g.globalAlpha = (.3 + hash(i, 6) * .35) * cover; g.fillStyle = '#f7fafb'; const s = (7 + hash(i, 7) * 18) * zoom; g.beginPath(); g.ellipse(U, V, s * 1.8, s * .5, (hash(i, 8) - .5) * .5, 0, 7); g.fill(); }
        else if (cover > .8 && zoom > .35) { g.globalAlpha = .5; g.strokeStyle = i % 2 ? '#eaf2f6' : '#7f9cad'; g.lineWidth = Math.max(.7, 1.1 * zoom); g.beginPath(); g.moveTo(U, V); let px = x, py = y; for (let k = 1; k <= 4; k++) { px += (hash(i, 10 + k) - .3) * 34; py += (hash(i, 20 + k) - .5) * 30; if (L.off(px, py) > -10) break; const q = at(px, py); g.lineTo(q[0], q[1]); } g.stroke(); }
      }
      g.restore();
    }
    return n;
  }
  root.__LAKE_ART_V1__ = Object.freeze({ version: '1.0', water, ice });
})(window);
