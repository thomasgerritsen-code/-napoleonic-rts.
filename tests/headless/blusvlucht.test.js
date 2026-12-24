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
  const [w, f, g, b] = await Promise.all(['world.mjs', 'flight.mjs', 'game.mjs', 'bot.mjs'].map(load));
  return { ...w, ...f, ...g, ...b, world: w.createWorld() };
}
const ready = setup();

function fly(k, s, ctl, seconds, until) {
  for (let i = 0; i < seconds * 60 && !s.crashed; i++) { k.stepPlane(s, typeof ctl === 'function' ? ctl(s) : ctl, 1 / 60, k.world, calm); if (until?.(s)) return true; }
  return false;
}

test('hands off, the plane keeps flying level, with and without flight assist', async () => {
  const k = await ready;
  for (const assist of [true, false]) {
    const s = k.createPlane({ x: 4000, y: 300, z: 0, heading: 0, speed: 75, throttle: 0.7, water: 3000 });
    fly(k, s, { ...HANDS_OFF, assist }, 30);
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

test('fire runs with the wind and water stops it', async () => {
  const k = await ready, { createFire } = await load('fire.mjs');
  const spread = wind => { let sum = 0; for (let seed = 1; seed <= 6; seed++) { const f = createFire(k.world, { wind, spread: 1, seed }); f.start(-1000, 1500, 6); const from = -1000; for (let i = 0; i < 300; i++) f.step(0.5); for (let c = 0; c < f.burnt.length; c++) if (f.burnt[c] || f.heat[c]) sum += k.world.cellPos(c).x - from; } return sum; };
  assert.ok(spread({ x: 7, z: 0 }) > spread({ x: -7, z: 0 }));
  const f = createFire(k.world, { wind: { x: 0, z: 0 }, seed: 3 }); f.start(-1000, 1500, 1);
  const [c] = f.burning, p = k.world.cellPos(c);
  assert.ok(f.douse(p.x, p.z, 1500, 60) > 0); assert.equal(f.burning.size, 0); assert.ok(f.wet[c] > 0.5);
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
for (const [id, seed] of [['oefening', 11], ['dorp', 14]]) test(`the autopilot wins ${id} without losing a plane or a house`, async () => {
  const k = await ready, g = k.createGame(id, { world: k.world, seed }), bot = k.createBot(g);
  for (let i = 0; i < 60 * 840 && g.state !== 'over'; i++) { g.step(1 / 60, bot()); if (g.fireOutAt !== null) g.finish(); }
  assert.ok(g.result?.won, `after ${g.time} s: ${g.fire.burning.size} cells burning`);
  assert.equal(g.planes, k.PLANES); assert.equal(g.result.lostHouses, 0); assert.ok(g.scoops >= 1); assert.ok(g.hit > 0);
});
