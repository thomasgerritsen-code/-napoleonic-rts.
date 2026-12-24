// Flight model of a twin-engined water bomber (sizes and power of a CL-415).
// A rigid body: each half of the wing, the tail, the propellers, the wheels and
// the hull push and turn it. Pilot and flight assist both work the same
// ailerons, elevator and rudder, so neither can do what the plane cannot.
// Body axes: x right, y up, -z forward. Pure logic.
//
// Tuned to published CL-415 figures (specification sheets, the USFS scooper
// plan and two Flight International test flights): stall 68 kt with flap, climb
// 7-8 m/s when full, best climb 110-135 kt, top speed about 200 kt; touch down
// at 70-80 kt, fill in 410 m and 12 s holding 75 kt on 80% power, steep drag on
// the water above 80 kt, lift off full at 85 kt; drop at 105-110 kt from
// 30-45 m, with a sudden surge upward. Roll rate is an estimate.
import { clamp, mix } from './world.mjs';

export const TANK = 6000;              // litres (and kilograms)
const SCOOP = TANK / 430;              // litres for every metre on the water
// Litres a second going in: the speed over the water presses it up the probes.
export const scoopRate = s => { const v = Math.hypot(s.v[0], s.v[2]); return s.on === 'water' && v > 26 && s.water < TANK ? SCOOP * v : 0; };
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

const SPAN = 28.6, CHORD = 3.5, ARM = 6;       // ARM: where half a wing's lift acts
// Turning effect of attitude, rotation and full rudder deflection (per radian).
const AERO = { rollBeta: -0.08, aileron: 0.075, pitchAlpha: -1.1, pitchRate: -18, elevator: 0.3, yawBeta: 0.11, yawRate: -0.2, rudder: 0.075, adverse: -0.012, side: -0.85 };
// Where the plane touches: [x, y, z, share of the weight].
const WHEELS = [[-1.7, -GEAR, 0.6, 0.46], [1.7, -GEAR, 0.6, 0.46], [0, -GEAR, -7.2, 0.08]];
const HULLS = [[0, -1.5, -6, 0.3], [-0.9, -1.5, 0.3, 0.3], [0.9, -1.5, 0.3, 0.3], [0, -0.7, 6, 0.1], [-12, 0, -0.2, 0.07], [12, 0, -0.2, 0.07]];
const FRAGILE = [[-14.3, 2.2, 0], [14.3, 2.2, 0], [0, -0.3, -9.9], [0, 1, 9.9]];

export function createPlane({ x, y, z, heading, speed = 0, throttle = 0.6, water = 0 }) {
  return {
    p: [x, y, z], v: [Math.sin(heading) * speed, 0, -Math.cos(heading) * speed], q: attitude(heading),
    w: [0, 0, 0], throttle, power: throttle, water, flaps: 0, flapsWanted: 0, trim: speed > 20 ? clamp(((EMPTY + water) * G / (0.5 * RHO * WING * speed * speed) - CL0) / CLA, -0.08, 0.17) : 0.03, on: null, skim: false, contact: 9, felt: EMPTY + water, crashed: null, stalled: false,
    ail: 0, el: 0, rud: 0, speed, bank: 0, pitch: 0, heading, alpha: 0, beta: 0, load: 1, pace: speed, agl: 0, surface: null, stallSpeed: 37
  };
}

// Lift of a wing at an angle: a straight line, a rounded top, then the stall.
function lift(alpha, flaps) {
  const base = CL0 + FLAP_LIFT * flaps;
  if (alpha < -0.2) return Math.max(-0.7, base - 1 + (alpha + 0.2) * 2);
  if (alpha <= STALL - 0.05) return base + CLA * alpha;
  const top = base + CLA * (STALL - 0.03), over = alpha - STALL + 0.05;
  return over < 0.05 ? top - 0.1 * (1 - over / 0.05) ** 2 : Math.max(0.7, top - (over - 0.05) * 3.5);
}

// ctl: pitch (+ = climb), roll (+ = right), yaw (+ = right), throttle 0..1,
// assist (hands off = level flight), brake. wind may carry a fourth number: a
// rolling gust. Returns nothing; changes s.
export function stepPlane(s, ctl, dt, world, wind) {
  const n = Math.max(1, Math.ceil(dt * 119));
  for (let i = 0; i < n && !s.crashed; i++) step(s, ctl, dt / n, world, wind);
}

function step(s, ctl, dt, world, wind) {
  const mass = EMPTY + s.water, weight = mass * G;
  const R = rotate(s.q, [1, 0, 0]), U = rotate(s.q, [0, 1, 0]), B = rotate(s.q, [0, 0, 1]);
  const inBody = v => [dot(v, R), dot(v, U), dot(v, B)];
  const air = [s.v[0] - wind[0], s.v[1] - wind[1], s.v[2] - wind[2]], [ax, ay, az] = inBody(air);
  const V = Math.max(1, Math.hypot(ax, ay, az)), pressure = 0.5 * RHO * V * V, dyn = pressure * WING, vf = Math.max(-az, 0.5);
  const alpha = Math.atan2(-ay, vf), beta = Math.atan2(ax, vf);
  const bank = Math.atan2(-R[1], U[1]), pitch = Math.asin(clamp(-B[1], -1, 1));
  const p = -s.w[2], q = s.w[0], r = -s.w[1];               // roll right, nose up, nose right
  const below = world.surface(s.p[0], s.p[2]), agl = s.p[1] - below.y - (below.water ? HULL : GEAR);

  s.throttle += clamp(ctl.throttle - s.throttle, -dt * 1.5, dt * 1.5);
  s.pace += (V - s.pace) * dt / 1.2;                        // airspeed without the gusts
  s.felt += (mass - s.felt) * dt / 3;                       // the assistant notices a drop late, so the plane surges
  s.power += (s.throttle - s.power) * dt * 1.1;             // propellers need a second to spool up
  const clean = Math.sqrt(weight / (0.5 * RHO * WING * (CL0 + CLA * (STALL - 0.03))));
  // Once on the water the assistant keeps it there until the pilot pulls up.
  if (ctl.pitch > 0.1 || !below.water || agl > 6) s.skim = false; else if (s.on === 'water') s.skim = true;
  if (ctl.assist) {
    const slow = V < clean * (s.flapsWanted ? 1.22 : 1.12), approach = below.water && agl < 120 && ctl.pitch < 0 && V < (s.flapsWanted ? 68 : 62);
    s.flapsWanted = s.skim ? 0.6 : slow || approach ? 1 : 0;
  }
  s.flaps += clamp(s.flapsWanted - s.flaps, -dt * 0.3, dt * 0.3);

  // --- air: each half of the wing meets the air at its own angle, so rolling is
  // damped, and one half can stall before the other.
  const cl0 = CL0 + FLAP_LIFT * s.flaps, sweep = (p - (wind[3] || 0)) * ARM / V;
  const near = Math.max(0.03, (agl + 3.5) / SPAN) * 16, cushion = near * near / (1 + near * near);   // ground effect
  const float = 1 + 0.09 * (1 - cushion);
  const wing = a => { const l = lift(a, s.flaps) * float; return [l, l * l / 21 * cushion + (a > STALL - 0.02 ? Math.min(0.6, (a - STALL + 0.02) * 3.5) : 0)]; };
  const [lL, dL] = wing(alpha - sweep), [lR, dR] = wing(alpha + sweep), cl = (lL + lR) / 2;
  const cd = 0.046 + 0.04 * s.flaps + 0.050 * (1 - s.power) + (dL + dR) / 2 + 0.5 * beta * beta;
  const thrust = s.power * Math.min(56000, 2.75e6 / V);
  const wash = pressure + thrust / 25 * 0.45;               // the propellers blow over the tail
  const up = cross(R, air.map(c => c / V)), force = [0, 1, 2].map(i => up[i] * dyn * cl - air[i] / V * dyn * cd - B[i] * thrust + R[i] * dyn * AERO.side * clamp(beta, -0.4, 0.4));
  force[1] -= weight;

  // Turning moments [nose up, nose right, right wing down] with the rudders neutral.
  const levelAlpha = clamp((weight / dyn - cl0) / CLA, -0.08, 0.17);
  if (!s.on && alpha < STALL * 0.7 && Math.abs(ctl.pitch) < 0.1) s.trim += (levelAlpha - s.trim) * dt / 3.5;     // the trim wheel follows slowly
  const qSc = dyn * CHORD, qSb = dyn * SPAN, sb = clamp(beta, -0.5, 0.5);
  const M = [
    qSc * (AERO.pitchAlpha * (alpha - s.trim) + AERO.pitchRate * q * CHORD / (2 * V) - 0.9 * Math.max(0, alpha - STALL + 0.02)) - (s.power - 0.6) * 9000,
    qSb * (AERO.yawBeta * sb + AERO.yawRate * r * SPAN / (2 * V)) + dyn / 2 * ARM * (dR - dL),
    qSb * (AERO.rollBeta * sb + cl * 0.12 * r * SPAN / (2 * V) + 0.008 * (1 - s.flaps) * clamp((alpha - STALL + 0.03) / 0.05, 0, 1)) + dyn / 2 * ARM * (lL - lR)   // without flap the right wing drops first
  ];
  const E = wash * WING * CHORD * AERO.elevator, Y = wash * WING * SPAN * AERO.rudder, A = qSb * AERO.aileron;
  const I = [mass * 14 + s.water * 2, mass * 22 + s.water * 2, mass * 12.8 + s.water];

  // --- the hands on the controls
  let el, ail, rud;
  if (ctl.assist) {
    // Wanted flight path -> wanted rotation -> the rudder angles that give it.
    const vv = Math.max(10, Math.hypot(...s.v)), gamma = Math.asin(clamp(s.v[1] / vv, -1, 1)), cb = Math.max(0.35, Math.cos(bank));
    let want = ctl.pitch * (ctl.pitch > 0 ? 0.3 : 0.32);
    // Too slow to climb: lower the nose before the wing stalls.
    if (!s.on) want = Math.min(want, Math.max(clamp((s.pace / s.stallSpeed - 1.12) * 0.75, -0.16, 0.3), agl < 12 && s.pace > s.stallSpeed ? 0.02 : -1));
    // Over water and the airfield, round out the descent.
    if (below.water || world.nearField(s.p[0], s.p[2])) want = Math.max(want, -(1.3 + Math.max(0, agl) * 0.26) / vv);
    if (s.skim) want = -(0.7 + Math.max(0, agl) * 0.5) / vv;
    const surge = clamp((s.felt - mass) / mass * 4, 0, 1);
    let load = clamp((Math.cos(gamma) + vv * clamp((1.2 - 0.9 * surge) * (want - gamma), -0.3, 0.3) / G) / cb, 0, 3);
    // Off the water only with speed to spare, or the plane drops back on it.
    const lifting = s.on && ctl.pitch > 0.1 && (s.on !== 'water' || s.pace > s.stallSpeed * 1.16);
    if (s.on && !lifting) load = 0.6;                        // part of the weight stays on the hull
    let a = clamp((load * s.felt * G / dyn - cl0) / CLA, s.on && !lifting ? -0.05 : -0.12, s.on && !lifting ? 0.09 : STALL * 0.82);
    if (ctl.pitch > 0 && agl < 7) a = Math.min(a, alpha + 0.15 - pitch);        // rotate gently, the tail is near the ground
    const turn = clamp(G * (load - Math.cos(gamma) * Math.cos(bank)) / vv, -0.4, 0.5);
    // Never steeper than the wing can carry at this speed, nor so steep near
    // the ground that a wingtip touches.
    const most = Math.min(Math.acos(clamp(1.25 * (s.stallSpeed / V) ** 2, 0.5, 0.95)), 0.1 + Math.max(0, agl) * 0.035);
    const wq = (s.on ? 0 : turn) + 2.6 * (a - alpha);
    const wp = s.on ? -bank * 3 : clamp(2 * (ctl.roll * most - bank), -0.7, 0.7);
    const wr = s.on ? clamp(ctl.yaw + ctl.roll, -1, 1) * 0.12 : G * Math.sin(bank) * Math.cos(gamma) / V + beta * 2 + ctl.yaw * 0.3;
    el = (I[0] * 5 * (wq - q) - M[0]) / Math.max(E, 2e4); rud = (I[1] * 5 * (wr - r) - M[1]) / Math.max(Y, 2e4); ail = (I[2] * 6 * (wp - p) - M[2]) / Math.max(A, 2e4);
    if (s.on === 'land' && !lifting) el = 0;
  } else {
    // By hand. Air loads make the controls heavier as the speed rises.
    const heavy = Math.min(1, (78 / V) ** 2);
    el = ctl.pitch * heavy; ail = ctl.roll * heavy; rud = ctl.yaw * heavy + (s.on ? ctl.roll * 0.5 : 0);
  }
  const move = (now, to) => now + clamp(clamp(to, -1, 1) - now, -dt * 5, dt * 5);
  s.el = move(s.el, el); s.ail = move(s.ail, ail); s.rud = move(s.rud, rud);
  M[0] += E * s.el; M[1] += Y * s.rud + qSb * AERO.adverse * s.ail * Math.max(0, cl); M[2] += A * s.ail * (alpha > STALL ? 0.45 : 1);

  // --- ground and water: springs under the wheels and the hull
  const omega = R.map((_, i) => R[i] * s.w[0] + U[i] * s.w[1] + B[i] * s.w[2]);
  const T = [M[0], -M[1], -M[2]];                            // about the body's x, y and z
  const push = (arm, f) => { for (let i = 0; i < 3; i++) force[i] += f[i]; const t = cross(arm, inBody(f)); for (let i = 0; i < 3; i++) T[i] += t[i]; };
  const place = b => R.map((_, i) => s.p[i] + R[i] * b[0] + U[i] * b[1] + B[i] * b[2]);
  const Fh = Math.hypot(B[0], B[2]) || 1, ahead = [-B[0] / Fh, -B[2] / Fh], aside = [-ahead[1], ahead[0]];
  let touched = null;
  if (agl < 9) {
    const vh = Math.hypot(s.v[0], s.v[2]), steer = clamp(ctl.yaw + ctl.roll, -1, 1), slope = below.water ? 0 : world.slope(s.p[0], s.p[2]);
    const runway = world.onRunway(s.p[0], s.p[2], 25), braking = ctl.brake || ctl.throttle < 0.05;
    for (const b of below.water ? HULLS : WHEELS) {
      const at = place(b), g = world.surface(at[0], at[2]), deep = g.y - at[1];
      // Water clings to a level hull that lifts off, so a gust does not make it
      // skip; raising the nose breaks it free.
      const wet = g.water ? clamp(1 + deep / 0.35, 0, 1) : deep > 0 ? 1 : 0;
      if (!wet || (deep <= 0 && s.on !== 'water')) continue;
      const turnV = cross(omega, at.map((c, i) => c - s.p[i])), v = s.v.map((c, i) => c + turnV[i]), sink = -v[1];
      if (!s.on && !touched) {
        if (slope > 0.16 || -s.v[1] > (g.water ? 7 : 5.5) || Math.abs(bank) > 0.42 || pitch < -0.2) { s.crashed = g.water ? 'water' : 'ground'; break; }
      } else if (slope > 0.16 || (s.on && s.on !== (g.water ? 'water' : 'land') && vh > 14)) { s.crashed = 'ground'; break; }
      touched = g.water ? 'water' : 'land';
      // At speed the hull rides up on the water; at rest it sinks in.
      const stiff = weight * b[3] / (g.water ? 0.45 : 0.22) * (g.water ? 1 + (vh / 28) ** 2 : 1);
      const pull = clamp(stiff * Math.max(0, deep) + sink * mass * b[3] * (g.water ? 9 * wet : 8), g.water && b[2] > -1 ? -0.35 * weight * b[3] * wet * clamp(1 - pitch / 0.07, 0, 1) : 0, weight * b[3] * 5), N = Math.max(0, pull);
      const along = v[0] * ahead[0] + v[2] * ahead[1], side = v[0] * aside[0] + v[2] * aside[1];
      let fa, fs;
      if (g.water) {
        // Most drag while ploughing at some 12 m/s, least while planing.
        const mu = 0.06 + 0.09 * Math.exp(-(((vh - 12) / 9) ** 2)) + clamp((vh - 41) / 45, 0, 0.4);
        fa = -clamp(along / 2, -1, 1) * mu * N; fs = -clamp(side / 3, -1, 1) * 0.45 * N;
      } else {
        const lead = b[2] < -5 ? Math.tan(steer * 0.55 / (1 + vh / 14)) : 0, mu = braking ? 0.34 : runway ? 0.018 : 0.045;
        fa = -clamp(along / 0.4, -1, 1) * mu * N; fs = -clamp((side - along * lead) / 0.6, -1, 1) * 0.75 * N;
      }
      push(b, [ahead[0] * fa + aside[0] * fs, pull, ahead[1] * fa + aside[1] * fs]);
    }
    if (below.water && touched) T[1] -= steer * weight * 0.35 * clamp(vh / 8, 0.15, 1) / (1 + vh / 25) + s.w[1] * mass * 25;   // water rudder
    // Scooped water has to be brought up to the plane's own speed.
    if (touched === 'water') { const f = -scoopRate({ ...s, on: touched }); if (f) push([0, -1.5, 0.3], [s.v[0] * f, 0, s.v[2] * f]); }
    for (const b of FRAGILE) {
      const at = place(b), g = world.surface(at[0], at[2]);
      if (at[1] < g.y - (g.water ? 0.4 : 0) && (!g.water || vh > 15)) s.crashed ||= g.water ? 'water' : 'ground';
    }
  }

  // --- motion
  const w = s.w, spin = cross(w, [I[0] * w[0], I[1] * w[1], I[2] * w[2]]);
  for (let i = 0; i < 3; i++) { w[i] = clamp(w[i] + (T[i] - spin[i]) / I[i] * dt, -3, 3); s.v[i] += force[i] / mass * dt; s.p[i] += s.v[i] * dt; }
  const d = mul(s.q, [w[0] * dt / 2, w[1] * dt / 2, w[2] * dt / 2, 0]), sum = s.q.map((c, i) => c + d[i]), len = Math.hypot(...sum);
  s.q = sum.map(c => c / len);

  const g = world.surface(s.p[0], s.p[2]), h = s.p[1] - g.y - (g.water ? HULL : GEAR), cell = world.cellAt(s.p[0], s.p[2]);
  if (!g.water && cell >= 0 && world.forest[cell] > 0.3 && h < 7 && !world.onRunway(s.p[0], s.p[2], 25)) s.crashed ||= 'trees';
  if (h < -1.2) s.crashed ||= g.water ? 'water' : 'ground';
  s.contact = touched ? 0 : s.contact + dt;                  // skipping over a wave is not a take-off
  if (touched) s.on = touched; else if (s.contact > 0.3 || h > 1) s.on = null;

  s.speed = V; s.alpha = alpha; s.beta = beta; s.bank = bank; s.pitch = pitch; s.agl = Math.max(0, h); s.surface = g;
  s.heading = (Math.atan2(-B[0], B[2]) + Math.PI * 2) % (Math.PI * 2);
  s.load = mix(s.load, dyn * cl / weight, Math.min(1, dt * 5));
  s.stallSpeed = Math.sqrt(weight / (0.5 * RHO * WING * (cl0 + CLA * (STALL - 0.03))));
  s.stalled = !s.on && (alpha > STALL * 0.93 || V < s.stallSpeed * 1.05);
}
