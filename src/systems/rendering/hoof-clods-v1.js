'use strict';
// Turf that the hooves of galloping horse throw up: clods that fly back in an arc, tumble, and lie still for a
// moment. Dark earth with a green side; mud when it is wet, white lumps in the snow. Drawing only.
(function installHoofClods(root) {
  if (root.__NRTS_SERVER__ || root.__HOOF_CLODS_V1__) return;
  const MAX = root.__LIGHT_MODE__?.on ? 70 : 150, LIE = .5, G = 9.4, clods = [];
  // A stride's worth from one horse. (x, y) in game px, (hx, hy) the way he rides, speed in game px/s, ppm px per metre.
  function throwUp(x, y, hx, hy, speed, now, ppm, seed) {
    for (let i = 0; i < 2; i++) {
      const a = (seed * 7.13 + i * .37) % 1, b = (seed * 3.71 + i * .61) % 1, c = (seed * 11.3 + i * .23) % 1;
      const up = 2.1 + 2.3 * a, back = -.25 * speed + (b - .5) * 1.6 * ppm, side = (c - .5) * 2.6 * ppm;
      clods.push({ x: x - hx * .8 * ppm + (b - .5) * .5 * ppm, y: y - hy * .8 * ppm + (a - .5) * .5 * ppm, vx: hx * back - hy * side, vy: hy * back + hx * side, up, born: now, air: 2 * up / G, size: .035 + .075 * c * c, green: a > .55 });
    }
    if (clods.length > MAX) clods.splice(0, clods.length - MAX);
  }
  // view: { sx, gy, zoom, ppm, lift }; ground: 'dry', 'wet' or 'snow'.
  function draw(ctx, now, view, ground) {
    let n = 0, keep = 0;
    for (const c of clods) {
      const t = now - c.born; if (t < 0 || t > c.air + LIE) continue; clods[keep++] = c;
      const fly = Math.min(t, c.air), x = c.x + c.vx * fly, y = c.y + c.vy * fly, high = Math.max(0, c.up * fly - G / 2 * fly * fly), r = c.size * view.ppm * view.zoom;
      const X = view.sx(x), Y = view.gy(x, y); if (X < -9 || Y < -9 || X > innerWidth + 9 || Y > innerHeight + 40) continue;
      ctx.globalAlpha = t > c.air ? 1 - (t - c.air) / LIE : 1;
      const spin = t < c.air ? Math.abs(Math.sin(t * 17 + c.size * 90)) * .5 + .5 : .6, top = Y - high * view.lift * view.ppm * view.zoom;
      // A torn lump with five corners; some have the sod still on, a ragged edge of grass.
      const turn = (t < c.air ? t * 9 : c.air * 9) + c.size * 70, corner = k => { const a = turn + k * 1.257, q = r * (.72 + .5 * Math.abs(Math.sin(c.size * 400 + k * 2.1))); return [X + Math.cos(a) * q, top + Math.sin(a) * q * spin]; };
      ctx.fillStyle = ground === 'snow' ? '#eef3f8' : ground === 'wet' ? '#3d3222' : '#57452e'; ctx.beginPath(); for (let k = 0; k < 5; k++) ctx.lineTo(...corner(k)); ctx.closePath(); ctx.fill();
      if (ground !== 'snow' && c.green) { const a = corner(0), b = corner(1); ctx.fillStyle = '#75863f'; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo((a[0] + b[0]) / 2 + (a[0] - X) * .7, (a[1] + b[1]) / 2 + (a[1] - top) * .7); ctx.lineTo(...b); ctx.closePath(); ctx.fill(); }
      n++;
    }
    clods.length = keep; ctx.globalAlpha = 1; return n;
  }
  root.__HOOF_CLODS_V1__ = Object.freeze({ throwUp, draw, reset() { clods.length = 0; }, count: () => clods.length });
})(window);
