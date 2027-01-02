'use strict';
// What a battle lights up at night: the flash of a volley, the longer tongue of a gun, and the glow of what burns.
// It is laid over the colour of the night with the lamps of lit-windows-v1, small and soft. By day it does nothing.
// Drawing only: a shot is told to it, never asked for. Who wants less motion gets the fires but not the flashes.
(function installNightFire(root) {
  if (root.__NRTS_SERVER__ || root.__NIGHT_FIRE_V1__) return;
  const MOST = 72, shots = [], stats = { flashes: 0, fires: 0 }; let glow = null;
  const night = () => root.__DAY_NIGHT_V1__?.state().night || 0;
  function light() {
    if (glow) return glow; glow = document.createElement('canvas'); glow.width = glow.height = 128; const g = glow.getContext('2d'), r = g.createRadialGradient(64, 64, 1, 64, 64, 62);
    r.addColorStop(0, 'rgba(255,244,205,1)'); r.addColorStop(.12, 'rgba(255,206,120,.75)'); r.addColorStop(.4, 'rgba(255,146,56,.26)'); r.addColorStop(1, 'rgba(255,120,30,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); return glow;
  }
  // `now` in seconds of the screen; angle: which way he fired.
  function shot(x, y, angle, gun, now) {
    if (night() < .2 || root.NRTS?.reduceMotion) return;
    if (shots.length >= MOST) shots.shift(); // No two muskets flash alike, and in a volley each a little less, or the line would be one bar of light.
    const own = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1; shots.push({ x, y, angle, gun, at: now, own });
  }
  // v: {at(x, y, metres up) -> [X, Y], m: a metre on the screen, now, seen(side, x, y)}
  function draw(v) {
    stats.flashes = stats.fires = 0; const dark = night(), L = root.__LIT_WINDOWS_V1__; if (dark < .1 || !L) { shots.length = 0; return; }
    const lay = (X, Y, w, h, k) => { if (X + w > 0 && Y + h > 0 && X - w < innerWidth && Y - h < innerHeight) { L.add(light(), [X - w, Y - h, w * 2, h * 2], k); return 1; } return 0; };
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i], age = v.now - s.at, life = s.gun ? .2 : .07 + .07 * s.own; if (age > life || age < 0) { shots.splice(i, 1); continue; }
      const far = (s.gun ? 34 : 24), [X, Y] = v.at(s.x + Math.cos(s.angle) * far, s.y + Math.sin(s.angle) * far, s.gun ? .9 : 1.35), r = v.m * (s.gun ? 3.6 : .5 + .75 * s.own * s.own) * (.7 + .3 * (1 - age / life));
      stats.flashes += lay(X, Y, r, r * .72, dark * (s.gun ? 1 : .25 + .6 * s.own) * (1 - age / life * .7));
    }
    const burn = (o, r, up) => { if (!v.seen(o.side || 'wild', o.x, o.y)) return; const [X, Y] = v.at(o.x, o.y, up), beat = .86 + .14 * Math.sin(v.now * 7.1 + o.id) * Math.sin(v.now * 3.3 + o.id * 2); stats.fires += lay(X, Y, r, r * .7, Math.min(1, o.burning * 1.4) * dark * .8 * beat); };
    for (const b of buildings) if (b.burning > 0 && !b.dead) burn(b, Math.max(b.w, b.h) / 22.5 * v.m * 1.25, 1.8);
    for (const r of root.__ARSON_V1__?.trees?.() || []) if (!r.dead) burn(r, v.m * 3.2, 1.6);
    // What is left of it glows on.
    for (const s of root.__BURNT_LAND_V1__?.glowing(elapsed) || []) burn(s, s.r / 22.5 * v.m * 1.2, .1);
  }
  root.__NIGHT_FIRE_V1__ = Object.freeze({ shot, draw, stats: () => ({ ...stats, waiting: shots.length }) });
})(window);
