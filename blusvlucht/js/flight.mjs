// Flight model of a twin-engined water bomber (sizes and power of a CL-415).
// Lift, drag, thrust and weight act on the plane; the controls turn it.
// Body axes: x right, y up, -z forward. Pure logic.
import { clamp, mix } from './world.mjs';

export const TANK = 6000;              // litres (and kilograms)
const G = 9.81, RHO = 1.2, WING = 100, EMPTY = 13800;
const CL0 = 0.35, CLA = 5, STALL = 0.27, FLAP_LIFT = 0.55;
export const GEAR = 2.3, HULL = 1.5;   // height of the plane's centre on wheels and on water

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function rotate(q, v) {
  const [x, y, z, w] = q, t = cross([x, y, z], v).map(c => 2 * c), u = cross([x, y, z], t);
  return [v[0] + w * t[0] + u[0], v[1] + w * t[1] + u[1], v[2] + w * t[2] + u[2]];
}
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
// heading: 0 = north (-z), clockwise; pitch: nose up; bank: right wing down.
export function attitude(heading, pitch = 0, bank = 0) {
  const s = Math.sin, c = Math.cos;
  return mul(mul([0, s(-heading / 2), 0, c(heading / 2)], [s(pitch / 2), 0, 0, c(pitch / 2)]), [0, 0, s(-bank / 2), c(bank / 2)]);
}

export function createPlane({ x, y, z, heading, speed = 0, throttle = 0.6, water = 0 }) {
  return {
    p: [x, y, z], v: [Math.sin(heading) * speed, 0, -Math.cos(heading) * speed], q: attitude(heading),
    w: [0, 0, 0], throttle, water, flaps: 0, flapsWanted: 0, on: null, crashed: null, stalled: false,
    speed, bank: 0, pitch: 0, heading, alpha: 0, load: 1, agl: 0, surface: null
  };
}

function lift(alpha, flaps) {
  const base = CL0 + FLAP_LIFT * flaps, top = base + CLA * STALL;
  if (alpha > STALL) return Math.max(0.6, top - (alpha - STALL) * 6);
  if (alpha < -0.2) return base - 1;
  return base + CLA * alpha;
}

// ctl: pitch (+ = climb), roll (+ = right), yaw (+ = right), throttle 0..1,
// assist (hands off = level flight), brake. Returns nothing; changes s.
export function stepPlane(s, ctl, dt, world, wind) {
  if (s.crashed) return;
  const mass = EMPTY + s.water;
  const R = rotate(s.q, [1, 0, 0]), U = rotate(s.q, [0, 1, 0]), F = rotate(s.q, [0, 0, -1]);
  const air = [s.v[0] - wind[0], s.v[1] - wind[1], s.v[2] - wind[2]];
  if (s.on) { air[0] = s.v[0]; air[2] = s.v[2]; }             // no weathercocking while rolling
  const V = Math.max(1, Math.hypot(...air)), dyn = 0.5 * RHO * V * V * WING;
  const vf = dot(air, F), alpha = Math.atan2(-dot(air, U), Math.max(vf, 0.5)), beta = Math.atan2(dot(air, R), Math.max(vf, 0.5));
  const bank = Math.atan2(-R[1], U[1]), pitch = Math.asin(clamp(F[1], -1, 1));

  s.throttle += clamp(ctl.throttle - s.throttle, -dt * 0.6, dt * 0.6);
  const clean = Math.sqrt(mass * G / (0.5 * RHO * WING * (CL0 + CLA * STALL)));
  if (ctl.assist) s.flapsWanted = V < clean * (s.flapsWanted ? 1.45 : 1.3) ? 1 : 0;
  s.flaps += clamp(s.flapsWanted - s.flaps, -dt * 0.35, dt * 0.35);

  const below = world.surface(s.p[0], s.p[2]), clear = below.water ? HULL : GEAR;
  const agl = s.p[1] - below.y - clear;
  const auth = clamp(V / 45, 0, 1);

  // --- controls -> wanted turning rates (p roll right, q pitch up, r yaw right)
  let p, q, r;
  const levelLoad = mass * G / dyn, cl0 = CL0 + FLAP_LIFT * s.flaps;
  if (ctl.assist) {
    const vv = Math.max(10, Math.hypot(...s.v)), gamma = Math.asin(clamp(s.v[1] / vv, -1, 1)), cb = Math.max(0.35, Math.cos(bank));
    let want = ctl.pitch * (ctl.pitch > 0 ? 0.3 : 0.32);
    // Too slow to climb: the assistant lowers the nose before the wing stalls.
    if (!s.on) want = Math.min(want, clamp((V / clean - 1.12) * 0.75, -0.16, 0.3));
    // Over water and the runway the assistant rounds out the descent.
    if (below.water || world.nearField(s.p[0], s.p[2])) want = Math.max(want, -(1.4 + Math.max(0, agl) * 0.28) / vv);
    let rate = clamp(1.5 * (want - gamma), -0.35, 0.35);
    let n = clamp((Math.cos(gamma) + vv * rate / G) / cb, 0, 3);
    if (s.on && ctl.pitch < 0.1) n = 0.72;                    // stay on the water while scooping
    const a = clamp((n * levelLoad - cl0) / CLA, -0.12, STALL * 0.87);
    q = clamp(G * (n - Math.cos(gamma) * Math.cos(bank)) / vv, -0.4, 0.5) * (s.on ? 0 : 1) + 3 * (a - alpha);
    p = clamp(2.4 * (ctl.roll * 1.02 - bank), -0.95, 0.95) * auth;
    r = G * Math.sin(bank) / V + beta * 1.6 + ctl.yaw * 0.22;
  } else {
    const trim = clamp((levelLoad - cl0) / CLA, -0.1, 0.2);
    q = ctl.pitch * 0.62 * auth + 1.1 * (trim - alpha);
    p = ctl.roll * 1.25 * auth + bank * 0.02;
    r = ctl.yaw * 0.35 * auth + beta * 1.4;
    if (alpha > STALL) { p += Math.sin(s.p[0] * 0.05) * 0.5; q -= 0.5; }
  }
  if (s.on) {
    const steer = clamp(ctl.yaw + ctl.roll, -1, 1) * 0.35 * clamp(V / 12, 0, 1) / (1 + V / 45);
    p = -bank * 4; r = steer;
    if (V < 25) q = -pitch * 2;
  }
  const lag = Math.min(1, dt * 6);
  s.w[0] += (q - s.w[0]) * lag; s.w[1] += (-r - s.w[1]) * lag; s.w[2] += (-p - s.w[2]) * lag;
  const d = mul(s.q, [s.w[0] * dt / 2, s.w[1] * dt / 2, s.w[2] * dt / 2, 0]);
  s.q = s.q.map((c, i) => c + d[i]);
  const len = Math.hypot(...s.q); s.q = s.q.map(c => c / len);

  // --- forces
  const cl = lift(alpha, s.flaps);
  const cd = 0.046 + 0.022 * s.flaps + cl * cl / 21 + (alpha > STALL ? 0.25 : 0) + 0.5 * beta * beta;
  const along = air.map(c => c / V), upDir = cross(R, along);
  const thrust = s.throttle * Math.min(62000, 3.7e6 / V), side = -dyn * 0.9 * clamp(beta, -0.4, 0.4);
  const acc = [0, 1, 2].map(i => (upDir[i] * dyn * cl - along[i] * dyn * cd + F[i] * thrust + R[i] * side) / mass);
  acc[1] -= G;
  if (s.on) {
    const vh = Math.hypot(s.v[0], s.v[2]);
    const mu = s.on === 'water' ? 0.07 + 0.05 * clamp(1 - vh / 30, 0, 1) + clamp((vh - 48) / 200, 0, 0.12) : (ctl.brake || ctl.throttle < 0.05) ? 0.32 : 0.02;
    const f = Math.min(mu * G, vh / dt);
    if (vh > 0.01) { acc[0] -= s.v[0] / vh * f; acc[2] -= s.v[2] / vh * f; }
    // Keel and wheels: no sliding sideways.
    const sl = dot(s.v, R) * Math.min(1, dt * 4); s.v[0] -= R[0] * sl; s.v[2] -= R[2] * sl;
  }
  for (let i = 0; i < 3; i++) { s.v[i] += acc[i] * dt; s.p[i] += s.v[i] * dt; }

  // --- ground and water
  const g = world.surface(s.p[0], s.p[2]), h = s.p[1] - g.y - (g.water ? HULL : GEAR);
  const runway = world.onRunway(s.p[0], s.p[2], 25);
  const cell = world.cellAt(s.p[0], s.p[2]);
  if (!g.water && cell >= 0 && world.forest[cell] > 0.3 && h < 7 && !runway) s.crashed = 'trees';
  if (h <= 0) {
    const sink = -s.v[1], steep = !g.water && world.slope(s.p[0], s.p[2]) > 0.16;
    if (steep) s.crashed = 'ground';
    else if (!s.on && (sink > (g.water ? 7 : 5.5) || Math.abs(bank) > 0.42 || pitch < -0.2)) s.crashed = g.water ? 'water' : 'ground';
    else if (s.on && s.on !== (g.water ? 'water' : 'land') && Math.hypot(...s.v) > 14) s.crashed = 'ground';
    s.p[1] -= h; s.v[1] = Math.max(0, s.v[1]); s.on = g.water ? 'water' : 'land';
  } else if (h > (s.on ? 0.6 : 0)) s.on = null;
  else if (s.on && !g.water && s.v[1] < 1) { s.p[1] -= Math.min(h, dt * 2); }

  s.speed = V; s.alpha = alpha; s.bank = bank; s.pitch = pitch; s.agl = Math.max(0, h); s.surface = g;
  s.heading = (Math.atan2(F[0], -F[2]) + Math.PI * 2) % (Math.PI * 2);
  s.load = mix(s.load, dyn * cl / (mass * G), Math.min(1, dt * 5));
  s.stallSpeed = Math.sqrt(mass * G / (0.5 * RHO * WING * (CL0 + FLAP_LIFT * s.flaps + CLA * STALL)));
  s.stalled = !s.on && (alpha > STALL * 0.95 || V < s.stallSpeed * 1.06);
}
