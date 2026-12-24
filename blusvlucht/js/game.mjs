// One mission: the plane, its water, the fire, the village and the score.
// Pure logic; main.mjs draws it, bot.mjs can fly it.
import { createWorld, LAKE, RUNWAY, HALF, clamp, rng } from './world.mjs';
import { createFire } from './fire.mjs';
import { createPlane, stepPlane, attitude, TANK, scoopRate } from './flight.mjs';

// Where to scoop when the lake is closed: open sea, south of the airfield.
export const SEA = { x: -300, z: 3700, level: 0 };
// Besides wind and fires a mission can have:
//   later: [[seconds, x, z, cells]]  fires that start on the way
//   clock: seconds to get everything out     sea: the lake is closed
//   planes: fewer than three                 sky: a mood from scene.mjs
export const MISSIONS = {
  oefening: {
    name: 'Oefenvlucht', brief: 'Klein brandje bij het meer. Je hangt al in de lucht.', air: true,
    wind: { x: -1.5, z: 1 }, spread: 0.75, spotting: 0, fires: [[-1250, -350, 7]], limit: [0.003, 0.01], bumps: 0.3
  },
  klok: {
    name: 'Tegen de klok', brief: 'Twee brandjes bij zonsondergang. Je hebt acht minuten.', air: true, sky: 'avond', clock: 480,
    wind: { x: 2, z: -1.5 }, spread: 0.6, spotting: 0, fires: [[1150, 900, 4], [-1250, -350, 4]], limit: [0.0025, 0.006], bumps: 0.4
  },
  dorp: {
    name: 'Het dorp', brief: 'Stijg op en houd het vuur weg bij de huizen.', air: false,
    wind: { x: -5, z: -0.4 }, spread: 0.72, spotting: 0, fires: [[-1480, 1050, 9]], limit: [0.007, 0.025], bumps: 0.7
  },
  nacht: {
    name: 'Nachtvlucht', brief: 'Alleen de maan en de gloed van het vuur wijzen de weg.', air: true, sky: 'nacht',
    wind: { x: -2.5, z: 2 }, spread: 0.65, spotting: 0, fires: [[1100, 1100, 8]], limit: [0.003, 0.015], bumps: 0.4
  },
  zee: {
    name: 'Zout water', brief: 'Het meer is gesloten: schep op zee, tussen de golven.', air: false, sea: true,
    wind: { x: 2.5, z: -3 }, spread: 0.6, spotting: 0, fires: [[-900, 2000, 8]], limit: [0.0035, 0.015], bumps: 0.6
  },
  stichter: {
    name: 'De brandstichter', brief: 'Net geblust en er brandt weer iets. Waar slaat hij nu toe?', air: true,
    wind: { x: -2, z: -2 }, spread: 0.6, spotting: 0, fires: [[-1250, -350, 4]], later: [[80, 1100, 1000, 4], [180, 900, -900, 4], [300, -1300, 1500, 4]], limit: [0.004, 0.02], bumps: 0.5
  },
  mistral: {
    name: 'Mistral', brief: 'Harde wind, drie branden en vonken die overslaan.', air: false,
    wind: { x: -4.5, z: 6 }, spread: 0.48, spotting: 0.0001, fires: [[-1500, -500, 8], [900, -900, 8], [1700, 900, 6]], limit: [0.015, 0.04], bumps: 1.3
  },
  storm: {
    name: 'Het laatste toestel', brief: 'Storm op komst en nog maar één vliegtuig. Niet neerstorten.', air: false, sky: 'storm', planes: 1,
    wind: { x: 6, z: -5 }, spread: 0.45, spotting: 0.00008, fires: [[-1250, -350, 7], [900, 1000, 7]], limit: [0.005, 0.025], bumps: 1.7
  }
};
export const PLANES = 3;
const DROP = TANK / 2.4;               // some 120 m of forest at drop speed

export function createGame(id, { world = createWorld(), seed = 11 } = {}) {
  const m = MISSIONS[id], rand = rng(seed + 99), fleet = m.planes || PLANES, later = [...(m.later || [])];
  const fire = createFire(world, { wind: m.wind, spread: m.spread, spotting: m.spotting, seed });
  for (const [x, z, n] of m.fires) fire.start(x, z, n);
  const events = [];
  const houses = world.houses.map(h => ({ ...h, damage: 0, lost: false }));
  const gust = [0, 0, 0, 0], gustTo = [0, 0, 0, 0];     // the fourth rolls the plane
  let gustClock = 0, houseClock = 0, pour = 0;

  // In line with the water and far enough out to slow down and sink by hand: that takes 1.5 to 2 km.
  const spawnAir = () => createPlane({ x: m.sea ? SEA.x + 3300 : 3500, y: m.sea ? 150 : 205, z: m.sea ? SEA.z : LAKE.z, heading: Math.PI * 1.5, speed: 60, throttle: 0.45 });
  const spawnRunway = () => { const s = createPlane({ x: RUNWAY.x + RUNWAY.len / 2 - 60, y: RUNWAY.h + 2.3, z: RUNWAY.z, heading: Math.PI * 1.5, throttle: 0 }); s.on = 'land'; return s; };

  const g = {
    id, mission: m, world, fire, houses, events, plane: m.air ? spawnAir() : spawnRunway(), parcels: [],
    time: 0, state: 'fly', planes: fleet, left: m.clock ?? null, downFor: 0, dropped: 0, hit: 0, drops: 0, scoops: 0, scooping: false, dropping: false,
    landed: false, fireOutAt: null, outside: false, gust, result: null
  };
  const say = (type, data = {}) => events.push({ type, ...data });

  function stepDrop(dt, wanted) {
    const s = g.plane, was = g.dropping;
    g.dropping = wanted && s.water > 0 && !s.on && !s.crashed;
    if (g.dropping && !was) { g.drops++; say('drop'); }
    if (was && !g.dropping && s.water <= 0) say('empty');
    if (g.dropping) { const l = Math.min(s.water, DROP * dt); s.water -= l; g.dropped += l; pour += l; }
    if (pour > 100 || (pour > 0 && (!g.dropping || s.water <= 0))) {
      g.parcels.push({ p: [s.p[0], s.p[1] - 1.5, s.p[2]], v: [s.v[0] * 0.94, s.v[1] - 2, s.v[2] * 0.94], l: pour, from: s.p[1], age: 0 });
      pour = 0;
    }
  }
  function moveParcel(o, dt) {
    const k = 0.55 * dt;
    o.v[0] += (m.wind.x - o.v[0]) * k; o.v[2] += (m.wind.z - o.v[2]) * k; o.v[1] += (-9.81 - o.v[1] * 0.28) * dt;
    for (let i = 0; i < 3; i++) o.p[i] += o.v[i] * dt;
    o.age += dt;
  }
  function stepParcels(dt) {
    for (const o of g.parcels) {
      moveParcel(o, dt);
      const s = world.surface(o.p[0], o.p[2]);
      if (o.p[1] > s.y + 3) continue;
      o.done = true;
      const fall = o.from - s.y;
      // Best from 30-45 m. Higher, the water drifts apart and much of it never lands.
      const l = o.l * clamp(1.17 - fall / 300, 0.25, 1);
      const hit = s.water ? 0 : fire.douse(o.p[0], o.p[2], l, 58 + fall * 0.16);
      g.hit += hit;
      say('land', { x: o.p[0], y: s.y, z: o.p[2], hit, water: s.water });
    }
    if (g.parcels.length) g.parcels = g.parcels.filter(o => !o.done);
  }
  // Where water released right now would land (the ring on the ground).
  g.aim = () => {
    const s = g.plane, o = { p: [...s.p], v: [s.v[0] * 0.94, s.v[1] - 2, s.v[2] * 0.94], age: 0 };
    while (o.age < 14) { moveParcel(o, 0.08); const f = world.surface(o.p[0], o.p[2]); if (o.p[1] <= f.y + 3) return { x: o.p[0], y: f.y, z: o.p[2], water: f.water, fall: s.p[1] - f.y }; }
    return null;
  };

  function stepHouses() {
    for (const h of houses) {
      if (h.lost) continue;
      const heat = fire.heatNear(h.x, h.z, 130), k = world.cellAt(h.x, h.z);
      h.damage = clamp(h.damage + (heat > 0.1 ? heat * 0.022 * (1 - fire.wet[k]) : -0.01), 0, 1);
      if (h.damage >= 1) { h.lost = true; say('house', { x: h.x, y: h.y, z: h.z }); }
    }
  }

  // Somebody lights the next one; at once when there is nothing left to put out.
  function arson() {
    if (!later.length || later[0][0] > g.time && fire.burning.size) return;
    const [, x, z, n] = later.shift(); fire.start(x, z, n); say('new', { x, z });
  }

  function finish(won, why) {
    if (g.result) return;
    const lostShare = fire.lostTrees() / fire.trees, lostHouses = houses.filter(h => h.lost).length;
    let stars = 0;
    if (won) stars = 1 + (lostHouses === 0 && lostShare < m.limit[1] ? 1 : 0) + (lostHouses === 0 && lostShare < m.limit[0] && g.planes === fleet ? 1 : 0);
    const aim = g.dropped ? g.hit / g.dropped : 0;
    const score = won ? Math.round(5000 * (1 - clamp(lostShare / m.limit[1] / 1.5, 0, 1)) + 100 * (houses.length - lostHouses) + 2500 * aim + 500 * (g.planes - 1) + (g.landed ? 1000 : 0)) : 0;
    g.result = { won, why, stars, score, lostShare, lostHouses, houses: houses.length, aim, time: g.time, drops: g.drops, scoops: g.scoops, landed: g.landed, planes: g.planes };
    g.state = 'over'; say('over', { won });
  }
  g.finish = () => { if (g.fireOutAt !== null) finish(true, 'uit'); };

  g.step = (dt, ctl) => {
    if (g.state === 'over') return;
    g.time += dt;
    const s = g.plane;

    // Bumpy air: a slow random breeze, and hot rising air above the fire.
    gustClock -= dt;
    if (gustClock <= 0) { gustClock = 0.5 + rand() * 0.9; for (let i = 0; i < 3; i++) gustTo[i] = (rand() - 0.5) * 5 * m.bumps * (i === 1 ? 0.8 : 1); gustTo[3] = (rand() - 0.5) * 0.2 * m.bumps; }
    const hot = s.agl < 260 ? Math.min(5, fire.heatNear(s.p[0], s.p[2], 170)) * (1 - s.agl / 260) : 0;
    for (let i = 0; i < 3; i++) gust[i] += (gustTo[i] + (i === 1 ? hot * 1.1 : 0) - gust[i]) * Math.min(1, dt * 1.8);
    gust[3] += (gustTo[3] * (1 + hot * 0.5) - gust[3]) * Math.min(1, dt * 2.5);
    g.hot = hot;

    if (s.crashed) {
      g.downFor += dt;
      if (g.downFor > 3.6) {
        if (g.planes <= 0) return finish(false, 'planes');
        g.downFor = 0; g.plane = spawnAir(); say('respawn');
      }
    } else {
      // Far out at sea the plane turns back by itself.
      const far = Math.hypot(s.p[0], s.p[2]);
      g.outside = far > HALF + 900;
      let c = ctl;
      if (far > HALF + 2200) {
        const home = Math.atan2(-s.p[0], s.p[2]), off = Math.atan2(Math.sin(home - s.heading), Math.cos(home - s.heading));
        c = { ...ctl, assist: true, roll: clamp(off * 1.5, -0.8, 0.8), pitch: s.p[1] < 200 ? 0.3 : 0 };
      }
      const was = s.on;
      stepPlane(s, c, dt, world, [m.wind.x + gust[0], gust[1], m.wind.z + gust[2], gust[3]]);
      if (s.crashed) { g.planes--; g.dropping = g.scooping = false; g.downFor = 0; say('crash', { why: s.crashed }); }
      else {
        if (s.on && !was) say('touch', { on: s.on });
        const rate = scoopRate(s), closed = m.sea && s.surface?.y > 1, scoop = rate > 0 && !closed;
        if (rate > 0 && closed && !g.closed) say('closed'); g.closed = rate > 0 && closed;
        if (scoop && !g.scooping) say('scoop');
        if (scoop) { s.water = Math.min(TANK, s.water + rate * dt); if (s.water >= TANK) { g.scoops++; say('full'); } }
        g.scooping = scoop;
        stepDrop(dt, ctl.drop);
      }
    }
    stepParcels(dt);
    fire.step(dt); arson();
    houseClock += dt;
    if (houseClock > 0.5) { houseClock -= 0.5; stepHouses(); }

    if (g.left !== null && g.fireOutAt === null) { g.left = Math.max(0, g.left - dt); if (!g.left && fire.burning.size) return finish(false, 'tijd'); }
    if (!fire.burning.size && !later.length && g.fireOutAt === null) { g.fireOutAt = g.time; say('out'); }
    if (g.fireOutAt !== null && s.on === 'land' && s.speed < 4 && world.onRunway(s.p[0], s.p[2], 30)) { g.landed = true; finish(true, 'geland'); }
    if (houses.every(h => h.lost)) finish(false, 'dorp');
    else if (fire.lostTrees() / fire.trees > 0.4) finish(false, 'bos');
  };
  return g;
}
export { TANK, LAKE, RUNWAY };
