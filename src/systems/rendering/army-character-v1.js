'use strict';
// An army of men, not of copies (drawing only; the simulation never sees this).
//  - Build: each man a little taller or shorter, broader or slimmer; grenadiers
//    were picked for their height, voltigeurs for being small and quick.
//  - Wear: one coat is faded and dusty, the next still dark; horses differ in shade.
//  - Dressing: a line at rest is nearly straight, on the march the files drift and
//    straggle, and after a halt the men shuffle back into line.
//  - Colours: every regiment on foot carries its flag near the middle; when the
//    bearer falls the man nearest to him takes it up.
(function installArmyCharacter(root) {
  const hash = (id, salt) => { let h = Math.imul((Number(id) || 0) + salt * 7919 + 13, 2654435761); h = Math.imul(h ^ h >>> 15, 2246822519); return ((h ^ h >>> 13) >>> 0) / 4294967296; };
  const spread = (id, salt) => hash(id, salt) + hash(id, salt + 1) - 1;             // -1..1, most men near the middle
  const TALL = { grenadier: .035, guard: .045, voltigeur: -.035, rifle: -.02 };
  // Reach of the drift in game px: standing, marching, running or fleeing.
  const DRIFT = { infantry: [3.2, 7, 9], cavalry: [6.5, 9, 13], drummer: [2, 4, 8], officer: [0, 0, 0] };

  const men = new Map();
  function traits(u) {
    let t = men.get(u.id);
    if (!t || t.troop !== u.troop) {
      if (men.size > 6000) men.clear();
      const horse = u.type === 'cavalry', high = 1 + spread(u.id, 31) * (horse ? .035 : .055) + (TALL[u.troop] || 0);
      men.set(u.id, t = { troop: u.troop, scaleY: high, scaleX: 1 + (high - 1) * .5 + spread(u.id, 35) * .03, wear: u.type === 'artillery' ? 0 : spread(u.id, 39) * (horse ? 1 : .9), a: hash(u.id, 43) * 6.283, b: hash(u.id, 44) * 6.283, pace: .7 + hash(u.id, 45) * .6 });
    }
    return t;
  }
  // A horse is longer than the place the game gives it, so a squadron stood in one heap. It is drawn opened out from
  // its middle: most at rest, less on the move, wide and ragged at the charge, not at all hand to hand, where every rider must be where he fights.
  const OPEN = [.5, .34, .45], middles = new Map();
  function middleOf(u) {
    let c = middles.get(u.regimentId); if (c !== undefined) return c;
    const reg = getRegiment(u.regimentId); c = null;
    if (reg && !reg.destroyed) { let x = 0, y = 0, n = 0; for (const m of regimentMembers(reg)) if (!m.routing) { x += m.x; y += m.y; n++; } if (n > 2) { c = { x: x / n, y: y / n, open: 1 }; let far = 0; for (const m of regimentMembers(reg)) if (!m.routing) far = Math.max(far, Math.hypot(m.x - c.x, m.y - c.y)); c.open = Math.min(1, 64 / (far || 1)); } }
    middles.set(u.regimentId, c); return c;
  }
  // The man's drift from his exact place, eased in m.ox, m.oy. 'still' holds him on it (a wall, a bridge, a trench).
  function drift(u, m, now, dt, still) {
    const reach = DRIFT[u.type];
    let x = 0, y = 0;
    if (reach && !still) {
      const t = traits(u), r = u.routing || u.chargeTimer > 0 ? reach[2] : m.moving ? reach[1] : reach[0];
      // Slow wander on the march; at rest he stands where he came to stand.
      const w = m.moving ? now * .5 * t.pace : 0;
      x = Math.cos(t.a + w) * r * (.45 + .55 * hash(u.id, 47)); y = Math.sin(t.b + w * .8) * r * (.45 + .55 * hash(u.id, 48));
      const c = u.type === 'cavalry' && u.regimentId && !u.routing && !(u.meleeActionUntil > elapsed) ? middleOf(u) : null, dx = c ? u.x - c.x : 0, dy = c ? u.y - c.y : 0;
      if (c) { const o = c.open * (u.chargeTimer > 0 ? OPEN[2] : m.moving ? OPEN[1] : OPEN[0]); x += dx * o; y += dy * o; }
    }
    const k = 1 - Math.exp(-dt / (still ? .15 : m.moving ? .8 : 1.1 * (traits(u).pace + .3)));
    m.ox = (m.ox || 0) + (x - (m.ox || 0)) * k; m.oy = (m.oy || 0) + (y - (m.oy || 0)) * k;
    return m;
  }

  // ---- the regiment's colours ----
  const bearers = new Map();                                                        // regiment id -> { id, x, y }
  function bearerOf(reg, members) {
    let b = bearers.get(reg.id);
    if (b) { const man = members.find(u => u.id === b.id); if (man && !man.dead && !man.routing) { b.x = man.x; b.y = man.y; return man; } }
    let cx = 0, cy = 0, n = 0;
    for (const u of members) if (u.type === 'infantry' && !u.dead && !u.routing) { cx += u.x; cy += u.y; n++; }
    if (n < 6) { bearers.delete(reg.id); return null; }
    if (b) { cx = b.x; cy = b.y; } else { cx /= n; cy /= n; }
    let best = null, bd = Infinity;
    for (const u of members) if (u.type === 'infantry' && !u.dead && !u.routing) { const d = (u.x - cx) ** 2 + (u.y - cy) ** 2; if (d < bd) { bd = d; best = u; } }
    if (b) stats.takenUp++;
    bearers.set(reg.id, { id: best.id, x: best.x, y: best.y }); return best;
  }
  const FRAMES = 8, W = 96, H = 128, POLE = 26;                                     // one picture: the pole's foot at (POLE, H - 4)
  const stats = { flags: 0, takenUp: 0 }, shown = new Set();
  let sheets = null;
  function cloth(side) {
    const c = document.createElement('canvas'); c.width = 60; c.height = 48; const g = c.getContext('2d');
    const N = root.__NATIONS_V1__, p = N?.prefix(side);
    if (N && p !== 'fr' && p !== 'br') { N.flag(g, side, 0, 0, 60, 48); g.strokeStyle = '#c39a45'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 57, 45); }
    else if (p ? p === 'fr' : side === 'france') { ['#27386f', '#e9e2cf', '#9c2f2c'].forEach((q, i) => { g.fillStyle = q; g.fillRect(i * 20, 0, 20, 48); });
      g.strokeStyle = '#c39a45'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 57, 45); g.fillStyle = '#b58c3c'; for (const y of [17, 23, 29]) g.fillRect(23, y, 14, 2);
    } else {
      const cross = (q, w, diagonal) => { g.strokeStyle = q; g.lineWidth = w; g.beginPath(); if (diagonal) { g.moveTo(0, 0); g.lineTo(60, 48); g.moveTo(60, 0); g.lineTo(0, 48); } else { g.moveTo(30, 0); g.lineTo(30, 48); g.moveTo(0, 24); g.lineTo(60, 24); } g.stroke(); };
      g.fillStyle = '#26345f'; g.fillRect(0, 0, 60, 48); cross('#e6dfcd', 10, true); cross('#98302d', 3.5, true); cross('#e6dfcd', 15); cross('#98302d', 9);
    }
    return c;
  }
  // The cloth in the wind, drawn once in strips: folds run from the pole outwards.
  function build() {
    sheets = {};
    for (const side of ['france', 'britain']) {
      const flag = cloth(side), c = document.createElement('canvas'); c.width = W * FRAMES; c.height = H; const g = c.getContext('2d');
      for (let f = 0; f < FRAMES; f++) {
        const x0 = f * W + POLE, ph = f / FRAMES * Math.PI * 2;
        g.fillStyle = '#4b3622'; g.fillRect(x0 - 1.5, 10, 3, H - 14); g.fillStyle = '#7c5b38'; g.fillRect(x0 - 1.5, 10, 1.2, H - 14);
        g.fillStyle = '#c8a24c';
        if (root.__NATIONS_V1__ ? root.__NATIONS_V1__.prefix(side) === 'fr' : side === 'france') { g.fillRect(x0 - 3.5, 8, 7, 3); g.beginPath(); g.moveTo(x0, 8); g.lineTo(x0 - 7, 0); g.lineTo(x0 - 1.5, 3); g.lineTo(x0, 1); g.lineTo(x0 + 1.5, 3); g.lineTo(x0 + 7, 0); g.closePath(); g.fill(); }
        else { g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + 3, 7); g.lineTo(x0, 11); g.lineTo(x0 - 3, 7); g.closePath(); g.fill(); }
        for (let i = 0; i < 60; i++) {
          const q = i / 60, wave = Math.sin(q * 6.5 - ph) * 4 * q, slope = Math.cos(q * 6.5 - ph), x = x0 + 1.5 + i * .97, y = 13 + wave + q * q * 9;
          g.drawImage(flag, i, 0, 1, 48, x, y, 1.4, 45 - q * 2);
          g.fillStyle = slope > 0 ? `rgba(255,244,214,${.2 * slope * (.3 + q)})` : `rgba(16,12,20,${-.42 * slope * (.3 + q)})`; g.fillRect(x, y, 1.1, 45 - q * 2);
        }
      }
      sheets[side] = c;
    }
  }
  // Lay his regiment's flag over the bearer: X, Y his feet on screen, s px per metre.
  function flag(draw, u, X, Y, s, now) {
    if (!sheets) build();
    const f = Math.floor(now * 7 + hash(u.regimentId?.length || 0, 3) * FRAMES + u.id % FRAMES) % FRAMES, k = s * 3.1 / H;
    draw(sheets[u.nativeSide || u.side] || sheets.britain, f * W, 0, W, H, X - POLE * k, Y - (H - 4) * k - s * .25, W * k, H * k);
    shown.add(u.id); stats.flags = shown.size;                                      // a bearer behind a tree is drawn once more over it
  }
  root.__ARMY_CHARACTER_V1__ = Object.freeze({ traits, drift, bearerOf, flag, begin() { shown.clear(); middles.clear(); stats.flags = 0; }, reset() { men.clear(); bearers.clear(); }, stats: () => ({ ...stats, bearers: bearers.size }) });
  root.NRTS?.events?.on?.('game:reset', () => { men.clear(); bearers.clear(); stats.takenUp = 0; });
})(window);
