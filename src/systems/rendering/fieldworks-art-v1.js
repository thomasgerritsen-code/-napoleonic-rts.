'use strict';
// Drawing of the fieldworks (fieldworks-v1) in the 2.5D view: a field-stone
// wall with an earth foot, a timber gate, rubble, and the line being dragged.
// All procedural, no picture to load. `v` is the view: at(wx, wy, metres up)
// gives a screen point, zoom the scale, hash a fixed 0..1 number.
(function installFieldworksArt(root) {
  const HALF = 6, WALL = 1.25, GATE = 2.5;
  function poly(g, pts, fill) { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); }
  // Corners of a block along the piece: u from..to (px along), v (px across), up in metres.
  function block(g, s, v, u0, u1, half, low, high, tones) {
    const c = Math.cos(s.angle), n = Math.sin(s.angle), at = (u, w, h) => v.at(s.x + c * u - n * w, s.y + n * u + c * w, h);
    // The long side and the end that face the viewer (the south).
    const side = c >= 0 ? half : -half, end = n >= 0 ? u1 : u0;
    poly(g, [at(end, -half, low), at(end, half, low), at(end, half, high), at(end, -half, high)], tones[1]);
    poly(g, [at(u0, side, low), at(u1, side, low), at(u1, side, high), at(u0, side, high)], tones[0]);
    poly(g, [at(u0, -half, high), at(u1, -half, high), at(u1, half, high), at(u0, half, high)], tones[2]);
    return { at, side };
  }
  const STONE = ['#8d8371', '#766c5c', '#b5aa92'], TIMBER = ['#74522f', '#5f4225', '#94703f'];
  function wall(g, s, v) {
    const L = s.length / 2, worn = s.complete ? 1 - s.hp / s.maxHp : 0, up = WALL * Math.max(0.12, s.complete ? 1 - worn * 0.35 : s.construction);
    // Bank of earth along the foot.
    const c = Math.cos(s.angle), n = Math.sin(s.angle), foot = (u, w) => v.at(s.x + c * u - n * w, s.y + n * u + c * w, 0);
    poly(g, [foot(-L, -HALF - 4), foot(L, -HALF - 4), foot(L, HALF + 4), foot(-L, HALF + 4)], 'rgba(96,78,50,.75)');
    const { at, side } = block(g, s, v, -L, L, HALF, 0, up, STONE);
    if (v.zoom < 0.7) return;
    // Courses of stone, staggered; the same stones every frame.
    g.strokeStyle = 'rgba(52,45,35,.55)'; g.lineWidth = Math.max(0.6, 0.7 * v.zoom); g.beginPath();
    for (let row = 1; row < 3; row++) { const a = at(-L, side, up * row / 3), b = at(L, side, up * row / 3); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) {
      const u = -L + (i + 0.5 * (row % 2) + 0.25 + v.hash(s.id * 5 + row, i) * 0.35) * s.length / 4; if (u > L) continue;
      const a = at(u, side, up * row / 3), b = at(u, side, up * (row + 1) / 3); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
    }
    g.stroke();
    // Knocked about: dark gaps in the crest.
    for (let i = 0; i < Math.floor(worn * 5); i++) {
      const u = (v.hash(s.id, i + 11) - 0.5) * s.length * 0.8, a = at(u - 3, side, up), b = at(u + 3, side, up), d = at(u, side, up * 0.55);
      poly(g, [a, b, d], '#4d4436');
    }
  }
  function gate(g, s, v) {
    const L = s.length / 2, up = GATE * Math.max(0.12, s.complete ? 1 : s.construction), post = 4.5;
    const c = Math.cos(s.angle), n = Math.sin(s.angle), at = (u, w, h) => v.at(s.x + c * u - n * w, s.y + n * u + c * w, h);
    // Farther post first, so the nearer one covers the door.
    const posts = n >= 0 ? [[-L, -L + post * 2], [L - post * 2, L]] : [[L - post * 2, L], [-L, -L + post * 2]];
    block(g, s, v, posts[0][0], posts[0][1], HALF + 1, 0, up, STONE);
    if (s.complete || s.construction > 0.6) for (const e of [-1, 1]) {
      // Two leaves, swung inwards when the gate stands open.
      const hinge = e * (L - post * 2), reach = L - post * 2, far = s.open ? [hinge, -reach] : [0, 0], high = up * 0.8;
      poly(g, [at(hinge, 0, 0), at(far[0], far[1], 0), at(far[0], far[1], high), at(hinge, 0, high)], TIMBER[e < 0 ? 0 : 1]);
      if (v.zoom < 0.7) continue;
      g.strokeStyle = 'rgba(40,26,12,.7)'; g.lineWidth = Math.max(0.6, 0.8 * v.zoom); g.beginPath();
      for (let i = 1; i < 4; i++) { const u = hinge + (far[0] - hinge) * i / 4, w = far[1] * i / 4, a = at(u, w, 0), b = at(u, w, high); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
      for (const q of [0.25, 0.75]) { const a = at(hinge, 0, high * q), b = at(far[0], far[1], high * q); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
      g.stroke();
    }
    block(g, s, v, posts[1][0], posts[1][1], HALF + 1, 0, up, STONE);
    if (s.complete) block(g, s, v, -L, L, 3, up, up + 0.22, TIMBER);
  }
  function rubble(g, s, v) {
    const c = Math.cos(s.angle), n = Math.sin(s.angle);
    for (let i = 0; i < 9; i++) {
      const u = (v.hash(s.id, i) - 0.5) * s.length, w = (v.hash(i, s.id + 3) - 0.5) * 26, [x, y] = v.at(s.x + c * u - n * w, s.y + n * u + c * w, 0), r = (1.8 + v.hash(s.id + i, 5) * 2.6) * v.zoom;
      g.fillStyle = i % 3 ? '#857b69' : '#5d5344'; g.beginPath(); g.ellipse(x, y - r * 0.4, r, r * 0.7, i, 0, 7); g.fill();
    }
  }
  const draw = (g, s, v) => (s.ruin ? rubble : s.type === 'fieldgate' ? gate : wall)(g, s, v);
  // The line under the finger: green where it can be built, red where not.
  function preview(g, p, v) {
    if (!p) return;
    // The words for it (pieces, cost, or what is in the way) stand in the build hint.
    const parts = p.pieces ? p.pieces.map(q => ({ ...q, angle: p.angle })) : p.gate ? [p.gate] : [], bad = p.pieces ? !!p.problem : !p.gate;
    for (const s of parts) {
      const c = Math.cos(s.angle), n = Math.sin(s.angle), L = s.length / 2 - 1, at = (u, w) => v.at(s.x + c * u - n * w, s.y + n * u + c * w, 0);
      poly(g, [at(-L, -HALF), at(L, -HALF), at(L, HALF), at(-L, HALF)], bad ? 'rgba(214,60,44,.6)' : 'rgba(120,205,96,.6)');
    }
  }
  root.__FIELDWORKS_ART_V1__ = Object.freeze({ draw, preview });
})(window);
