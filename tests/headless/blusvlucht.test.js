'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// Blusvlucht (blusvlucht/index.html): the rules, without a browser.
const load = name => import(pathToFileURL(path.join(__dirname, '..', '..', 'blusvlucht', 'js', name)));
const HANDS_OFF = { pitch: 0, roll: 0, yaw: 0, throttle: 0.7, assist: true, drop: false };
const calm = [0, 0, 0];

async function setup() {
  const [w, f, i, g, b] = await Promise.all(['world.mjs', 'flight.mjs', 'fire.mjs', 'game.mjs', 'bot.mjs'].map(load));
  return { ...w, ...f, ...i, ...g, ...b, world: w.createWorld() };
}
const ready = setup();

function fly(k, s, ctl, seconds, until) {
  for (let i = 0; i < seconds * 60 && !s.crashed; i++) { k.stepPlane(s, typeof ctl === 'function' ? ctl(s) : ctl, 1 / 60, k.world, calm); if (until?.(s)) return true; }
  return false;
}

test('hands off, the plane keeps flying level, with and without flight assist', async () => {
  const k = await ready;
  for (const assist of [true, false]) {
    const s = k.createPlane({ x: 4000, y: 300, z: 0, heading: 0, speed: 75, throttle: 0.6, water: 3000 });
    fly(k, s, { ...HANDS_OFF, throttle: 0.6, assist }, 30);
    assert.equal(s.crashed, null);
    assert.ok(Math.abs(s.p[1] - 300) < 70, `assist ${assist}: height ${s.p[1]}`);
    assert.ok(Math.abs(s.bank) < 0.1);
  }
});

test('holding climb with a full tank never stalls the assisted plane', async () => {
  const k = await ready, s = k.createPlane({ x: 4300, y: 100, z: 0, heading: Math.PI, speed: 60, throttle: 1, water: k.TANK });
  let slowest = 99;
  fly(k, s, { ...HANDS_OFF, throttle: 1, pitch: 1 }, 60, p => { slowest = Math.min(slowest, p.speed / p.stallSpeed); return false; });
  assert.equal(s.crashed, null);
  assert.ok(slowest > 1.02, `slowest ${slowest} x stall speed`);
  assert.ok(s.p[1] > 350);
});

test('full power and a pull on the stick lift off within the runway', async () => {
  const k = await ready, g = k.createGame('dorp', { world: k.world }), s = g.plane;
  assert.ok(fly(k, s, p => ({ ...HANDS_OFF, throttle: 1, pitch: p.speed > 38 ? 0.7 : 0 }), 40, p => !p.on && p.agl > 10));
  assert.ok(s.p[0] > k.RUNWAY.x - k.RUNWAY.len / 2, `lifted off at x ${s.p[0]}`);
});

test('holding the nose down over the lake is a gentle touchdown that fills the tank', async () => {
  const k = await ready, g = k.createGame('oefening', { world: k.world }), s = g.plane;
  s.p = [600, 90, k.LAKE.z]; s.v = [-60, 0, 0];
  for (let i = 0; i < 60 * 30 && s.water < k.TANK && !s.crashed; i++) g.step(1 / 60, { ...HANDS_OFF, pitch: -1, throttle: 0.6 });
  assert.equal(s.crashed, null);
  assert.equal(s.water, k.TANK);
  assert.equal(g.scoops, 1);
});

test('hitting the sea steeply or flying into a mountain costs a plane', async () => {
  const k = await ready;
  const dive = k.createPlane({ x: 4400, y: 200, z: 0, heading: 0, speed: 80 }); dive.v[1] = -40; dive.p[1] = 12;
  fly(k, dive, { ...HANDS_OFF, assist: false }, 5); assert.equal(dive.crashed, 'water');
  const g = k.createGame('oefening', { world: k.world }); Object.assign(g.plane, { p: [-600, 200, -600], v: [0, 0, -75], q: k.attitude(0) });
  for (let i = 0; i < 60 * 20 && !g.plane.crashed; i++) g.step(1 / 60, HANDS_OFF);
  assert.ok(g.plane.crashed); assert.equal(g.planes, k.PLANES - 1);
  for (let i = 0; i < 60 * 4; i++) g.step(1 / 60, HANDS_OFF);
  assert.equal(g.plane.crashed, null, 'a fresh plane takes over');
});

test('flown by hand: a stall drops the nose, and easing off brings the plane back', async () => {
  const k = await ready, s = k.createPlane({ x: 4300, y: 900, z: 0, heading: 0, speed: 72, throttle: 0 });
  assert.ok(fly(k, s, { ...HANDS_OFF, assist: false, throttle: 0, pitch: 0.6 }, 20, p => p.stalled && p.pitch < 0.05), 'the nose falls through in the stall');
  const top = s.p[1];
  assert.ok(fly(k, s, p => ({ ...HANDS_OFF, assist: false, throttle: 1, pitch: p.v[1] < 0 && p.speed > 52 && !p.stalled ? 0.35 : 0 }), 25, p => p.v[1] > 0 && !p.stalled), 'recovers');
  assert.ok(top - s.p[1] < 350, `lost ${top - s.p[1]} m`);
});

test('by hand a bank stays in when the stick is released; with assist the wings level', async () => {
  const k = await ready, end = {};
  for (const assist of [true, false]) {
    const s = k.createPlane({ x: 4300, y: 900, z: 0, heading: 0, speed: 75 });
    fly(k, s, { ...HANDS_OFF, assist, roll: 0.6 }, 1.5); assert.ok(s.bank > 0.4, `banked ${s.bank}`);
    fly(k, s, { ...HANDS_OFF, assist }, 3); end[assist] = s.bank;
  }
  assert.ok(Math.abs(end.true) < 0.05); assert.ok(end.false > 0.3);
});

test('dropping six tonnes makes the plane surge up', async () => {
  const k = await ready, rise = drop => {
    const s = k.createPlane({ x: 4300, y: 500, z: 0, heading: 0, speed: 72, throttle: 0.75, water: k.TANK }), c = { ...HANDS_OFF, assist: false, throttle: 0.75 };
    for (let i = 0; i < 60 * 7; i++) { if (drop && i > 60) s.water = Math.max(0, s.water - k.TANK / 168); k.stepPlane(s, c, 1 / 60, k.world, calm); }
    return s.p[1];
  };
  assert.ok(rise(true) > rise(false) + 8);
});

test('a parked plane rests on its wheels and a full bank after lift-off keeps the wingtip clear', async () => {
  const k = await ready, s = k.createGame('dorp', { world: k.world }).plane, x = s.p[0];
  fly(k, s, { ...HANDS_OFF, throttle: 0 }, 5);
  assert.equal(s.on, 'land'); assert.ok(Math.abs(s.p[0] - x) < 0.5); assert.ok(Math.abs(s.pitch) < 0.03);
  fly(k, s, p => ({ ...HANDS_OFF, throttle: 1, pitch: p.speed > 45 ? 0.6 : 0, roll: p.on ? 0 : 1 }), 24);
  assert.equal(s.crashed, null); assert.ok(s.agl > 15);
});

test('scooping matches a real CL-415: no skipping, some 410 m and 12 s, and drag builds up above 80 knots', async () => {
  const k = await ready;
  for (const [speed, throttle, assist] of [[38, 0.6, true], [50, 0.6, true], [62, 1, true], [38, 0.6, false], [50, 0.6, false], [62, 0.6, false]]) {
    const s = k.createPlane({ x: 4400, y: 2.2, z: 4000, heading: 0, speed, throttle }); s.v[1] = -1.5;
    let z0 = null, t = 0, air = 0;
    for (let i = 0; i < 60 * 20 && s.water < k.TANK; i++) {
      k.stepPlane(s, { ...HANDS_OFF, assist, throttle }, 1 / 60, k.world, [Math.sin(i / 40) * 2, Math.sin(i / 23) * 1.2, Math.cos(i / 31) * 2, 0]);
      if (z0 === null && s.on) z0 = s.p[2];
      if (z0 !== null) { t += 1 / 60; if (t > 1) air = Math.max(air, s.agl); s.water = Math.min(k.TANK, s.water + k.scoopRate(s) / 60); }
    }
    const run = z0 - s.p[2], name = `${speed} m/s, gas ${throttle}, assist ${assist}`;
    assert.equal(s.crashed, null, name); assert.equal(s.water, k.TANK, name);
    assert.ok(air < 0.3, `${name}: left the water by ${air} m`);
    assert.ok(run > 380 && run < 520, `${name}: ${run} m`); assert.ok(t > 7 && t < 14, `${name}: ${t} s`);
    if (speed === 62) assert.ok(s.speed < 56, `${name}: slowed to ${s.speed}`);
  }
});

test('pulling up with a full tank leaves the water once and does not fall back on it', async () => {
  const k = await ready;
  for (const speed of [36, 42, 50]) for (const pitch of [0.4, 1]) {
    const s = k.createPlane({ x: 4400, y: 1.5, z: 4000, heading: 0, speed, throttle: 0.7, water: k.TANK });
    fly(k, s, HANDS_OFF, 2);
    let off = false, back = 0;
    fly(k, s, { ...HANDS_OFF, throttle: 1, pitch }, 25, p => { if (!p.on) off = true; else if (off) back++; return false; });
    assert.ok(off && s.agl > 60, `${speed} m/s: at ${s.agl} m`); assert.equal(back, 0, `${speed} m/s, stick ${pitch}`);
  }
});

test('fire runs with the wind and water stops it', async () => {
  const k = await ready, { createFire } = await load('fire.mjs');
  const spread = wind => { let sum = 0; for (let seed = 1; seed <= 6; seed++) { const f = createFire(k.world, { wind, spread: 1, seed }); f.start(-1000, 1500, 6); const from = -1000; for (let i = 0; i < 300; i++) f.step(0.5); for (let c = 0; c < f.burnt.length; c++) if (f.burnt[c] || f.heat[c]) sum += k.world.cellPos(c).x - from; } return sum; };
  assert.ok(spread({ x: 7, z: 0 }) > spread({ x: -7, z: 0 }));
  const f = createFire(k.world, { wind: { x: 0, z: 0 }, seed: 3 }); f.start(-1000, 1500, 1);
  const [c] = f.burning, p = k.world.cellPos(c);
  assert.ok(f.douse(p.x, p.z, 1500, 60) > 0); assert.equal(f.burning.size, 0); assert.ok(f.wet[c] > 0.5);
});

test('the front of the fire creeps on between the cells instead of jumping', async () => {
  const k = await ready, { createFire } = await load('fire.mjs'), fire = createFire(k.world, { wind: { x: -5, z: 0 }, spread: 1, seed: 3 });
  fire.start(-1250, -350, 6); const spots = []; let moved = 0;
  for (let x = -1500; x <= -1000; x += 12) for (let z = -600; z <= -100; z += 12) if (k.world.forest[k.world.cellAt(x, z)] > 0) spots.push([x, z]);
  let before = spots.map(p => fire.ageAt(...p)); const passed = () => before.filter(a => a > 0).length, first = passed();
  for (let t = 0; t < 240; t++) {
    fire.step(0.5); const now = spots.map(p => fire.ageAt(...p)), fresh = now.filter((a, i) => a > 0 && before[i] <= 0).length;
    assert.ok(fresh < spots.length * 0.06, `${fresh} of ${spots.length} spots caught fire within half a second`); if (fresh) moved++; before = now;
  }
  assert.ok(passed() > first * 1.5, 'the front moved on'); assert.ok(moved > 100, `the front moved in only ${moved} of 240 steps`);
});

test('no fire goes out by itself: without water every mission stays unsolved', async () => {
  const k = await ready;
  for (const [id, m] of Object.entries(k.MISSIONS)) for (const seed of [11, 14]) {
    const f = k.createFire(k.world, { ...m, seed });
    for (const [x, z, n] of m.fires) f.start(x, z, n);
    f.step(840); assert.ok(f.burning.size > 0, `${id} ${seed}`);
  }
});

test('the ring on the ground shows where the water lands', async () => {
  const k = await ready, g = k.createGame('oefening', { world: k.world }), s = g.plane;
  const aim = g.aim(); g.events.length = 0;
  s.water = 80; g.step(1 / 60, { ...HANDS_OFF, drop: true });
  for (let i = 0; i < 60 * 14 && !g.events.some(e => e.type === 'land'); i++) g.step(1 / 60, HANDS_OFF);
  const hit = g.events.find(e => e.type === 'land');
  assert.ok(Math.hypot(hit.x - aim.x, hit.z - aim.z) < 25);
});

test('with the fire out, stopping on the runway ends the mission with a bonus', async () => {
  const k = await ready, g = k.createGame('oefening', { world: k.world }), s = g.plane, R = k.RUNWAY;
  g.fire.burning.clear(); g.step(1 / 60, HANDS_OFF); assert.ok(g.fireOutAt !== null);
  Object.assign(s, { p: [R.x + R.len / 2 + 260, R.h + 40, R.z], v: [-55, 0, 0], q: k.attitude(Math.PI * 1.5) });
  for (let i = 0; i < 60 * 60 && g.state !== 'over' && !s.crashed; i++) g.step(1 / 60, { ...HANDS_OFF, pitch: s.on ? 0 : -1, throttle: s.on ? 0 : 0.35, brake: !!s.on });
  assert.equal(s.crashed, null); assert.equal(g.result?.why, 'geland'); assert.ok(g.result.landed); assert.ok(g.result.stars >= 1);
});

// The autopilot has only the player's controls, so a mission it wins is winnable.
for (const [id, seed] of [['oefening', 11], ['dorp', 14], ['nacht', 11], ['zee', 14]]) test(`the autopilot wins ${id} without losing a plane or a house`, async () => {
  const k = await ready, g = k.createGame(id, { world: k.world, seed }), bot = k.createBot(g);
  for (let i = 0; i < 60 * 840 && g.state !== 'over'; i++) { g.step(1 / 60, bot()); if (g.fireOutAt !== null) g.finish(); }
  assert.ok(g.result?.won, `after ${g.time} s: ${g.fire.burning.size} cells burning`);
  assert.equal(g.planes, k.PLANES); assert.equal(g.result.lostHouses, 0); assert.ok(g.scoops >= 1); assert.ok(g.hit > 0);
});

test('the woods are planted the same way every time, on dry land and off the runway', async () => {
  const k = await ready, { plant, KINDS, SHRUB, DEAD } = await load('foliage.mjs'), a = plant(k.world), b = plant(k.world), R = k.RUNWAY;
  assert.ok(a.length > 60000); assert.deepEqual(a.slice(0, 500), b.slice(0, 500));
  for (const [x, , z, h, r, kind] of a) {
    if (k.world.surface(x, z).water) assert.fail(`tree in the water at ${x}, ${z}`);
    if (Math.abs(x - R.x) < R.len / 2 && Math.abs(z - R.z) < R.wid / 2 + 15) assert.fail(`tree on the runway at ${x}, ${z}`);
    if (!(h > 1 && h < 30 && r >= 0 && r < 1 && KINDS[kind] && kind !== DEAD)) assert.fail(`odd tree ${[h, r, kind]}`);
  }
  // The first part of the list, which phones use, is the same mix of trees.
  const shrubs = list => list.filter(t => t[5] === SHRUB).length / list.length;
  assert.ok(Math.abs(shrubs(a) - shrubs(a.slice(0, a.length * 0.45))) < 0.02);
});

test('the Blender models are whole: every triangle points at a real vertex', async () => {
  const read = (s, T) => { const b = Buffer.from(s, 'base64'); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  for (const file of ['plane', 'buildings', 'trees', 'trees-fine']) {
    const { default: models } = await load(`../assets/${file}.mjs`);
    for (const [name, m] of Object.entries(models)) {
      const n = read(m.p, Uint16Array).length / 4, index = read(m.i, n < 65536 ? Uint16Array : Uint32Array);
      assert.ok(index.length && index.length % 3 === 0, `${file}/${name} has triangles`);
      assert.ok(index.reduce((a, b) => Math.max(a, b), 0) < n, `${file}/${name} stays within its ${n} vertices`);
      assert.equal(read(m.n, Int8Array).length, n * 4); assert.equal(read(m.u, Uint16Array).length, n * 2);
    }
  }
});

test('the look follows the graphics chip, and the player has the last word', async () => {
  const { chooseLook } = await load('quality.mjs');
  const chip = (name, float = true, size = 16384) => ({ capabilities: { maxTextureSize: size }, getContext: () => ({ getExtension: e => e.startsWith('WEBGL_debug') ? { UNMASKED_RENDERER_WEBGL: 1 } : float ? {} : null, getParameter: () => name }) });
  const pick = (want, r, touch = false) => chooseLook(want, r, touch).name, nvidia = chip('ANGLE (NVIDIA, GeForce RTX 3060)');
  assert.equal(pick('auto', nvidia), 'max'); assert.equal(pick('auto', chip('ANGLE (Intel, UHD Graphics 620)')), 'hoog');
  assert.equal(pick('auto', chip('Apple GPU'), true), 'laag'); assert.equal(pick('auto', chip('Google SwiftShader')), 'laag');
  assert.equal(pick('laag', nvidia), 'laag'); assert.equal(pick('max', chip('Apple GPU'), true), 'max');
  // What the chip cannot draw is not offered, whatever was asked.
  assert.equal(pick('max', chip('old', false)), 'laag'); assert.equal(pick('max', chip('old', true, 2048)), 'hoog');
});

test('every mission has its own rules: a clock, a closed lake, a fire-raiser, one plane', async () => {
  const k = await ready, idle = (g, s) => { for (let i = 0; i < s * 10 && g.state !== 'over'; i++) g.step(0.1, HANDS_OFF); }, make = id => { const g = k.createGame(id, { world: k.world }); Object.assign(g.plane, { on: null }); return g; };
  const clock = make('klok'); clock.left = 3; clock.step(1, HANDS_OFF); assert.equal(clock.state, 'fly'); clock.step(2.5, HANDS_OFF); assert.equal(clock.result.why, 'tijd');
  const arson = make('stichter'); arson.fire.burning.clear(); arson.step(1 / 60, HANDS_OFF);
  assert.ok(arson.events.some(e => e.type === 'new')); assert.ok(arson.fire.burning.size); assert.equal(arson.fireOutAt, null, 'not over while more is to come');
  const last = k.createGame('storm', { world: k.world }); assert.equal(last.planes, 1); last.plane.crashed = 'ground'; last.planes = 0; idle(last, 6); assert.equal(last.result.why, 'planes');
  const scoop = id => { const g = k.createGame(id, { world: k.world }), L = k.LAKE; Object.assign(g.plane, { p: [L.x + 400, L.level + 1.6, L.z], v: [-40, 0, 0], q: k.attitude(Math.PI * 1.5), on: null, water: 0, throttle: 0.6 }); for (let i = 0; i < 180; i++) g.step(1 / 60, { ...HANDS_OFF, throttle: 0.7 }); return g; };
  assert.ok(scoop('oefening').plane.water > 500); const shut = scoop('zee'); assert.equal(shut.plane.water, 0); assert.ok(shut.events.some(e => e.type === 'closed'));
});

test('without flight assist there is room from the start to slow down, land on the water and fill up', async () => {
  const k = await ready;
  for (const id of ['oefening', 'zee']) {
    const g = k.createGame(id, { world: k.world }), s = g.plane, level = id === 'zee' ? 0 : k.LAKE.level; let touched = null;
    for (let i = 0; i < 60 * 150 && s.water < 6000 && !s.crashed; i++) {
      // Gas shut and flaps out, then down the path that the advice on screen gives; no more than a careful player does.
      if (s.on === 'water' && touched === null) touched = s.speed;
      const high = s.p[1] - level, shore = Math.max(0, s.p[0] + 300 - (id === 'zee' ? 500 : 900)), sink = s.on ? 0 : high < 12 ? -0.03 : high > 25 + shore * 0.1 || !shore ? -0.09 : 0, climb = Math.atan2(s.v[1], Math.hypot(s.v[0], s.v[2])), clamp = v => Math.max(-0.7, Math.min(0.7, v)); s.flapsWanted = s.on ? 0.6 : 1;
      g.step(1 / 60, { ...HANDS_OFF, assist: false, pitch: s.on ? 0.05 : clamp((sink - climb) * 5 - s.w[0] * 1.5), roll: clamp(-s.bank * 2), throttle: s.on ? 0.8 : s.speed < 41 ? 0.5 : 0 });
    }
    assert.ok(!s.crashed, `${id}: ${s.crashed} at ${s.p.map(Math.round)}`); assert.ok(touched && touched < 50, `${id}: touched down at ${touched} m/s`); assert.ok(s.water >= 6000, `${id}: ${s.water} litres`);
  }
});
