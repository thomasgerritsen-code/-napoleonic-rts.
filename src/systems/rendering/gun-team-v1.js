'use strict';
// The rest of the men who serve a gun. In the game a battery is a gun and two gunners; on the field there stood
// a whole team round every piece. Here are the others, drawn only: one with the rammer who steps in front of the
// muzzle after each shot, one who fetches the charge from the chest behind, and the man in charge at the trail.
// They walk from place to place, follow the gun when it moves and run off when nobody is left to serve it.
// Nothing in the game knows them: they cannot be chosen, hit or counted.
(function installGunTeam(root) {
  if (root.__NRTS_SERVER__ || root.__GUN_TEAM_V1__) return;
  const WALK = 46, RUN = 74, LEAVE = 1.6, teams = new Map();
  // Places round the gun in game px: [forward along the barrel, to its right].
  const REST = [[17, 31], [-62, -17], [-84, 12]], MARCH = [[-46, 17], [-60, -15], [-78, 3]], CHEST = [-76, -24];
  // Where each should be, and what he does there, 't' seconds after the last shot.
  function duty(who, t, moving) {
    if (moving) return { at: MARCH[who], does: 'idle', look: 0 };
    if (who === 0) return t > .5 && t < 3.3 ? { at: [53, 11], does: 'ram', look: Math.PI } : { at: REST[0], does: 'ready', look: 0 };
    if (who === 1) return t > .3 && t < 2.7 ? { at: [36, -21], does: 'load', look: Math.PI * .8 } : { at: REST[1], does: t < 6 && t > 4.4 ? 'load' : 'idle', look: t < 6 ? Math.PI : 0 };
    return { at: REST[2], does: t > 3.4 && t < 5.4 ? 'aim' : t < .6 ? 'touch' : 'idle', look: 0 };
  }
  const place = (x, y, facing, [f, s]) => [x + Math.cos(facing) * f - Math.sin(facing) * s, y + Math.sin(facing) * f + Math.cos(facing) * s];
  // guns: [{ id, x, y, facing, moving, since, crew, ok }] for the batteries in sight; ok: there is room for men round it.
  // Returns what is to be drawn: [{ x, y, facing, does, walking, step, alpha, team }] and the chests.
  function update(guns, now) {
    const men = [], chests = [], seen = new Set();
    // A gun that was shot to pieces: its men run.
    const lost = []; for (const [id, T] of teams) if (T.gun?.u?.dead && !guns.some(g => g.id === id)) { if (T.men.every(m => m.gone >= 1) || now - T.last > 3) teams.delete(id); else lost.push({ ...T.gun, crew: 0, moving: false }); }
    for (const g of lost.length ? guns.concat(lost) : guns) {
      seen.add(g.id); let T = teams.get(g.id);
      const serve = g.ok && g.crew > 0;
      if (!T) { if (!serve) continue; teams.set(g.id, T = { last: now, still: g.moving ? 0 : 9, men: REST.map((_, i) => { const [x, y] = place(g.x, g.y, g.facing, duty(i, 99, g.moving).at); return { x, y, facing: g.facing, gone: 0, step: 0, walking: false }; }) }); }
      const dt = Math.max(0, Math.min(.25, now - T.last)); T.last = now; T.still = g.moving ? 0 : T.still + dt; T.gun = g;
      T.men.forEach((m, i) => {
        // One hand fewer at the gun: the man in charge takes his place, so he is no longer seen behind it.
        const stays = serve && (g.crew > 1 || i < 2), d = stays ? duty(i, g.since, g.moving) : { at: [-190, (i - 1) * 40], does: 'idle', look: Math.PI };
        m.gone = Math.max(0, Math.min(1, m.gone + (stays ? -dt * 2 : dt / LEAVE)));
        let [x, y] = place(g.x, g.y, g.facing, d.at); const dx = x - m.x, dy = y - m.y, far = Math.hypot(dx, dy);
        if (far > 400) { m.x = x; m.y = y; return; }
        const go = Math.min(far, (stays && far < 90 ? WALK : RUN) * dt); const off = far > 2.5; m.walking = off || stays && g.moving;
        if (far > .01) { m.x += dx / far * go; m.y += dy / far * go; m.step += go; }
        m.facing = off ? Math.atan2(dy, dx) : g.facing + d.look; m.does = d.does;
        if (m.gone < 1) men.push({ x: m.x, y: m.y, facing: m.facing, does: m.does, walking: m.walking, step: m.step, alpha: 1 - m.gone, gun: g, who: i });
      });
      const k = Math.min(1, Math.max(0, (T.still - 1.2) * 1.5)) * (serve ? 1 : 0); if (k > 0) { const [x, y] = place(g.x, g.y, g.facing, CHEST); chests.push({ x, y, alpha: k, gun: g }); }
    }
    for (const [id, T] of teams) if (!seen.has(id) && now - T.last > 3 || now < T.last) teams.delete(id);
    return { men, chests };
  }
  // The chest with the charges and the bucket for the sponge, drawn once; box 30 by 24 game px, foot at (15, 18).
  let chest = null;
  function chestPicture() {
    if (chest) return chest; const S = 5; chest = document.createElement('canvas'); chest.width = 30 * S; chest.height = 24 * S; const g = chest.getContext('2d'); g.scale(S, S);
    const face = (paint, ...p) => { g.fillStyle = paint; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
    g.fillStyle = 'rgba(24,28,16,.34)'; g.beginPath(); g.ellipse(16.5, 18.6, 12, 3.2, 0, 0, 7); g.fill();
    face('#566236', [4, 11], [14, 13], [14, 20], [4, 18]); face('#3d4727', [14, 13], [20, 10], [20, 17], [14, 20]); face('#8b9658', [4, 11], [10, 5.6], [20, 7.4], [20, 10], [14, 13]); face('#6f7a45', [4, 11], [10, 8.2], [20, 10], [14, 13]);
    // (Open: the lid leans back, inside lie the cartridges.)
    face('#2a2a1a', [5.6, 10.7], [10.4, 8.7], [18.2, 10.1], [13.8, 12.2]); for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#e7dfc8' : '#d5cbb0'; g.beginPath(); g.ellipse(8.4 + i * 1.8, 10 + i % 2 * .6, .95, .7, 0, 0, 7); g.fill(); }
    g.strokeStyle = '#26281c'; g.lineWidth = .5; for (const x of [6.6, 11.2]) { g.beginPath(); g.moveTo(x, 11.6 + (x - 4) * .1); g.lineTo(x, 18.4 + (x - 4) * .2); g.stroke(); }
    face('#4d3a25', [22.4, 14], [27, 14], [26.4, 19], [23, 19]); g.fillStyle = '#7f98a0'; g.beginPath(); g.ellipse(24.7, 14, 2.3, .9, 0, 0, 7); g.fill(); g.strokeStyle = '#2b2118'; g.beginPath(); g.ellipse(24.7, 16.4, 2.1, .7, 0, 0, 3.14); g.stroke();
    return chest;
  }
  root.__GUN_TEAM_V1__ = Object.freeze({ update, chestPicture, duty, reset: () => teams.clear(), count: () => teams.size });
})(window);
