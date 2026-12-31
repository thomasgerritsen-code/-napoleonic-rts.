'use strict';
// A real mast at the rally point of a barracks, a stable and a foundry: a pole on a stone
// foot with the colours of its side waving from it, and on the cloth and at the foot what
// falls in there (muskets, a horseshoe, a cannon). Drawing only; the rally point itself is
// the game's own (rallyX/rallyY) and is set and dragged as before.
(function installRallyMastV1(root) {
  if (!root.NRTS_CONFIG?.troops || root.__RALLY_MAST_V1__) return;
  const KINDS = { barracks: 0, stable: 1, foundry: 2 }, FRAMES = 8, W = 190, H = 300, POLE = 46, FOOT = 272, TALL = 246, METRES = 4.9, APART = 34;
  const stats = { drawn: 0, sheets: 0 }, sheets = {}; let placed = [];
  function badge(g, kind, x, y, r) {
    g.save(); g.translate(x, y); g.fillStyle = '#f4ecd6'; g.strokeStyle = '#b48a34'; g.lineWidth = r * .16; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = g.fillStyle = '#2b2620'; g.lineCap = 'round';
    if (kind === 'barracks') for (const d of [-1, 1]) {        // crossed muskets
      g.lineWidth = r * .13; g.beginPath(); g.moveTo(-d * r * .55, r * .6); g.lineTo(d * r * .55, -r * .6); g.stroke();
      g.lineWidth = r * .27; g.beginPath(); g.moveTo(-d * r * .55, r * .6); g.lineTo(-d * r * .28, r * .3); g.stroke();
    } else if (kind === 'stable') {                               // a horseshoe
      g.lineWidth = r * .26; g.beginPath(); g.arc(0, -r * .06, r * .46, Math.PI * .78, Math.PI * 2.22); g.lineTo(r * .3, r * .56); g.moveTo(-r * .34, r * .26); g.lineTo(-r * .3, r * .56); g.stroke();
    } else {                                                     // a gun on its wheel
      g.beginPath(); g.moveTo(-r * .62, r * .02); g.lineTo(r * .66, -r * .44); g.lineTo(r * .72, -r * .24); g.lineTo(-r * .5, r * .3); g.fill();
      g.lineWidth = r * .13; g.beginPath(); g.moveTo(-r * .1, r * .2); g.lineTo(-r * .78, r * .56); g.stroke();
      g.fillStyle = '#f4ecd6'; g.beginPath(); g.arc(r * .08, r * .24, r * .33, 0, 7); g.fill(); g.lineWidth = r * .11; g.stroke();
      g.lineWidth = r * .07; g.beginPath(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; g.moveTo(r * .08 + Math.cos(a) * r * .3, r * .24 + Math.sin(a) * r * .3); g.lineTo(r * .08 - Math.cos(a) * r * .3, r * .24 - Math.sin(a) * r * .3); } g.stroke();
    }
    g.restore();
  }
  function cloth(g, side, kind, x, y, w, h, phase) {
    // Strips one pixel wide, each lifted by the wave and shaded on its slope.
    const tail = kind === 'stable' ? .3 : 0, flat = document.createElement('canvas'); flat.width = w; flat.height = h;
    const c = flat.getContext('2d');
    const N = root.__NATIONS_V1__, p = N?.prefix(side);
    if (N && p !== 'fr' && p !== 'br') N.flag(c, side, 0, 0, w, h);
    else if (p ? p === 'fr' : side === 'france') ['#26376e', '#f1eee3', '#b2272d'].forEach((q, i) => { c.fillStyle = q; c.fillRect(i * w / 3, 0, w / 3 + 1, h); });
    else {
      c.fillStyle = '#23356f'; c.fillRect(0, 0, w, h);
      const line = (q, t, pts) => { c.strokeStyle = q; c.lineWidth = t; c.beginPath(); for (const [a, b, e, f] of pts) { c.moveTo(a * w, b * h); c.lineTo(e * w, f * h); } c.stroke(); };
      line('#f1eee3', h * .2, [[0, 0, 1, 1], [1, 0, 0, 1]]); line('#b8272d', h * .07, [[0, 0, 1, 1], [1, 0, 0, 1]]);
      line('#f1eee3', h * .32, [[.5, 0, .5, 1], [0, .5, 1, .5]]); line('#b8272d', h * .19, [[.5, 0, .5, 1], [0, .5, 1, .5]]);
    }
    badge(c, kind, w * .5, h * .5, h * .3);
    c.strokeStyle = '#c79a3c'; c.lineWidth = 4; c.strokeRect(1, 1, w - 2, h - 2);
    if (tail) { c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.moveTo(w, h * .08); c.lineTo(w * (1 - tail), h * .5); c.lineTo(w, h * .92); c.fill(); }
    for (let i = 0; i < w; i++) {
      const u = i / w, a = u * 7.4 - phase, lift = Math.sin(a) * 6.5 * Math.min(1, u * 2.4) + u * u * 9, light = Math.cos(a) * Math.min(1, u * 2.4);
      g.drawImage(flat, i, 0, 1, h, x + i * .97, y + lift, 1.4, h);
      g.globalCompositeOperation = 'source-atop'; g.globalAlpha = Math.abs(light) * .24; g.fillStyle = light > 0 ? '#fff6da' : '#0c1020'; g.fillRect(x + i * .97, y + lift, 1.4, h); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
  }
  function foot(g, kind) {
    // Shadow, a ring of field stones round the pole, and the gear of the arm beside it.
    g.fillStyle = 'rgba(20,18,8,.3)'; g.beginPath(); g.ellipse(POLE + 16, FOOT + 3, 40, 12, 0, 0, 7); g.fill();
    for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283, x = POLE + Math.cos(a) * 17, y = FOOT + Math.sin(a) * 8; g.fillStyle = ['#8f8878', '#a39c8a', '#7b7567'][i % 3]; g.beginPath(); g.ellipse(x, y, 6.6, 5, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,248,225,.28)'; g.beginPath(); g.ellipse(x - 1.4, y - 1.8, 3.6, 2, 0, 0, 7); g.fill(); }
    g.fillStyle = '#6f5a3c'; g.beginPath(); g.ellipse(POLE, FOOT - 2, 13, 6, 0, 0, 7); g.fill();
    const X = POLE + 38, Y = FOOT + 2; g.lineCap = 'round';
    if (kind === 'barracks') {
      for (const [d, t] of [[-9, 0], [-3, 1], [4, 0], [10, 1]]) { g.strokeStyle = t ? '#6b4526' : '#7d5230'; g.lineWidth = 3; g.beginPath(); g.moveTo(X + d, Y); g.lineTo(X + d * .12, Y - 42); g.stroke(); g.strokeStyle = '#c9ccd0'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X + d * .12, Y - 42); g.lineTo(X - d * .16, Y - 55); g.stroke(); }
    } else if (kind === 'stable') {
      g.strokeStyle = '#6b4a2c'; g.lineWidth = 4; g.beginPath(); g.moveTo(X - 14, Y); g.lineTo(X - 14, Y - 24); g.moveTo(X + 22, Y + 2); g.lineTo(X + 22, Y - 22); g.stroke(); g.lineWidth = 3.4; g.strokeStyle = '#855f3a'; g.beginPath(); g.moveTo(X - 17, Y - 21); g.lineTo(X + 25, Y - 19); g.stroke();
      g.fillStyle = '#c9a552'; g.beginPath(); g.ellipse(X + 4, Y + 1, 12, 7, 0, 0, 7); g.fill(); g.strokeStyle = '#e3c983'; g.lineWidth = 1; for (let i = -8; i < 10; i += 3) { g.beginPath(); g.moveTo(X + 4 + i, Y + 3); g.lineTo(X + 4 + i * 1.25, Y - 5); g.stroke(); }
    } else for (const [dx, dy] of [[-9, 0], [0, 1], [9, 0], [-4.5, -7], [4.5, -7], [0, -14]]) { const q = g.createRadialGradient(X + dx - 2, Y + dy - 3, .5, X + dx, Y + dy, 5.6); q.addColorStop(0, '#8b8f95'); q.addColorStop(1, '#23262b'); g.fillStyle = q; g.beginPath(); g.arc(X + dx, Y + dy, 5.4, 0, 7); g.fill(); }
  }
  function sheet(side, kind) {
    const key = side + kind; if (sheets[key]) return sheets[key];
    const s = document.createElement('canvas'); s.width = W * FRAMES; s.height = H; const g = s.getContext('2d');
    for (let f = 0; f < FRAMES; f++) {
      const one = document.createElement('canvas'); one.width = W; one.height = H; const c = one.getContext('2d');
      cloth(c, side, kind, POLE + 2, FOOT - TALL + 8, kind === 'stable' ? 112 : 98, 60, f / FRAMES * 6.283);
      c.globalCompositeOperation = 'destination-over'; foot(c, kind); c.globalCompositeOperation = 'source-over';
      const q = c.createLinearGradient(POLE - 3, 0, POLE + 4, 0); q.addColorStop(0, '#d9cfb8'); q.addColorStop(.45, '#a98d63'); q.addColorStop(1, '#5d4529');
      c.fillStyle = q; c.beginPath(); c.moveTo(POLE - 2.2, FOOT - TALL); c.lineTo(POLE + 2.2, FOOT - TALL); c.lineTo(POLE + 3.8, FOOT); c.lineTo(POLE - 3.8, FOOT); c.fill();
      c.fillStyle = '#d8ac45'; c.beginPath(); c.arc(POLE, FOOT - TALL - 4, 5.4, 0, 7); c.fill(); c.fillStyle = '#fbe6a6'; c.beginPath(); c.arc(POLE - 1.6, FOOT - TALL - 6, 1.8, 0, 7); c.fill();
      g.drawImage(one, f * W, 0);
    }
    stats.sheets++; return sheets[key] = s;
  }
  const stands = b => !b.dead && b.complete && b.type in KINDS && Number.isFinite(b.rallyX) && Number.isFinite(b.rallyY);
  // One mast for the depth list: sx/sy its foot on screen, s the screen px per metre. Points in one place get their masts side by side.
  function drawable(b, X, Y, s, now, draw) {
    let n = 0; for (const q of placed) if (Math.abs(q.rallyX - b.rallyX) < APART && Math.abs(q.rallyY - b.rallyY) < APART) n++;
    placed.push(b); X += n * METRES * s * .52;
    const k = METRES * s / TALL, f = (Math.floor(now * 9) + b.id * 3) % FRAMES || 0;
    return { gpu: true, y: b.rallyY, area: [X - POLE * k, Y - FOOT * k, X + (W - POLE) * k, Y + (H - FOOT) * k], draw() { draw(sheet(b.nativeSide || b.side, b.type), Math.abs(f) * W, 0, W, H, X - POLE * k, Y - FOOT * k, W * k, H * k); stats.drawn++; } };
  }
  root.__RALLY_MAST_V1__ = Object.freeze({ version: '1.0', METRES, stands, drawable, begin() { stats.drawn = 0; placed = []; }, stats: () => ({ ...stats }) });
})(window);
