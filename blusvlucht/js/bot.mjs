// A simple autopilot: scoop from the lake, fly to the fire, drop, repeat.
// It flies the demo behind the menu and proves in the tests that every
// mission can be won with the player's own controls.
import { LAKE as HOME, clamp } from './world.mjs';
import { SEA } from './game.mjs';
import { TANK } from './flight.mjs';

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ASIDE = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.4, -2.4];

export function createBot(g) {
  const LAKE = g.mission.sea ? SEA : HOME;
  let phase = 'scoop', side = 0, target = null, away = 0, final = false, think = 0, turn = 0, aside = 0, plane = null;
  return function control() {
    const s = g.plane, [x, y, z] = s.p, w = g.world, V = Math.max(40, s.speed);
    const c = { pitch: 0, roll: 0, yaw: 0, throttle: 0.75, assist: true, drop: false };
    if (s !== plane) { plane = s; phase = s.water > 3000 ? 'fire' : 'scoop'; side = 0; target = null; }
    if (s.crashed) return c;
    // Metres it can climb in t seconds: a full plane does half as well, until
    // the water goes over the fire.
    const rise = (t, d) => { const m = t * V, full = 0.115 - 0.05 * s.water / TANK; return phase === 'fire' && m > d ? d * full + (m - d) * 0.115 : m * full; };
    if (s.on === 'land') { c.throttle = 1; c.pitch = s.speed > 50 ? 0.6 : 0; return c; }

    // Tries courses to the left and right of the goal, 22 s ahead, and takes the
    // straightest one that needs no steeper climb than the plane can fly.
    const steer = (tx, tz, gap) => {
      const bearing = Math.atan2(tx - x, -(tz - z)), goal = Math.hypot(tx - x, tz - z);
      if (think-- <= 0) {
        think = 15;
        let best = Infinity;
        for (const o of ASIDE) {
          let px = x, pz = z, h = s.heading, low = 0;
          const rate = 9.81 * 0.65 / V;
          for (let t = 1; t <= 22; t++) {
            h += clamp(wrap(bearing + o - h), -rate, rate) * Math.min(1, t / 3);
            px += Math.sin(h) * V; pz -= Math.cos(h) * V;
            if (Math.hypot(px - tx, pz - tz) < 150) break;
            low = Math.max(low, w.surface(px, pz).y + 45 - (y + rise(t, goal)));
          }
          const cost = Math.abs(o) + low * 0.08 + Math.abs(o - aside) * 0.35;
          if (cost < best) { best = cost; turn = o; }
        }
        aside = turn;
      }
      c.roll = clamp(wrap(bearing + aside - s.heading) * 1.6, -0.75, 0.75);
      const vh = Math.hypot(s.v[0], s.v[2]), yaw = 9.81 * Math.tan(s.bank) / V;
      let need = -Infinity, h = s.heading, px = x, pz = z;
      for (let t = 0; t <= 22; t++) {
        need = Math.max(need, w.surface(px, pz).y + gap - rise(t, goal) * 0.8);
        if (t < 8) h += yaw;
        px += Math.sin(h) * vh; pz -= Math.cos(h) * vh;
      }
      c.pitch = clamp((need - y) / 45, -0.7, 1);
      if (need - y > 15) c.throttle = 1;
      return Math.hypot(tx - x, tz - z);
    };

    if (phase === 'scoop' && s.water >= TANK) { phase = 'fire'; target = null; }
    if (phase === 'fire' && s.water < 900 && !g.dropping) { phase = 'scoop'; side = 0; }
    if (phase === 'scoop') {
      if (!side) { side = x > LAKE.x ? 1 : -1; final = false; }
      const off = (x - LAKE.x) * side, dz = z - LAKE.z;        // off: metres before the middle
      if (!final) {
        if (steer(LAKE.x + side * 2700, LAKE.z, 110) < 550) final = true;
        c.throttle = Math.max(c.throttle === 1 ? 1 : 0, s.speed > 60 ? 0.25 : 0.8);
      } else {
        // Aim at a point on the centre line well ahead: that lines the plane up.
        const ahead = LAKE.x + side * (off - 650), line = LAKE.z - dz * 0.9;
        if (off > 900) { steer(ahead, line, clamp((off - 850) * 0.13, 16, 110)); }
        else { c.roll = clamp(wrap(Math.atan2(ahead - x, z - line) - s.heading) * 1.6, -0.6, 0.6); c.pitch = -0.6; }
        if (c.throttle < 1 || off < 900) c.throttle = s.on ? (s.speed > 42 ? 0.6 : 0.85) : s.speed > (s.agl > 25 ? 50 : 42) ? 0 : 0.6;
        if (off < 1000 && Math.abs(dz) > 210) { final = false; side = 0; }
        else if (off < -480) { if (s.water > 3000) { phase = 'fire'; target = null; } else side = 0; }
      }
    } else {
      if (!target || !g.fire.burning.has(target.k)) target = g.fire.nearest(x + s.v[0] * 8, z + s.v[2] * 8);
      if (!target) { steer(LAKE.x + 1500, LAKE.z - 900, 150); return c; }
      const d = Math.hypot(target.x - x, target.z - z), off = Math.abs(wrap(Math.atan2(target.x - x, -(target.z - z)) - s.heading));
      if (d < 900 && off > 0.8) away = 60 * 9;                 // too tight: fly on, then turn
      if (away > 0) { away--; steer(x + s.v[0] * 40, z + s.v[2] * 40, 110); }
      else steer(target.x, target.z, d < 1300 && off < 0.5 ? 50 : 110);
      if (c.throttle < 1) c.throttle = s.speed > (d < 1500 ? 62 : 78) ? 0.4 : 0.9;
      const a = g.aim(), k = a && !a.water && a.fall < 180 ? w.cellAt(a.x, a.z) : -1;
      c.drop = k >= 0 && g.fire.heat[k] > 0.05 || (g.dropping && s.water < TANK * 0.3);
    }
    return c;
  };
}
