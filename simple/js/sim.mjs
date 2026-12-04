// The battle itself: regiments of men in formation, their orders, musketry,
// cannon, charges and melee, morale and flight. No drawing here.
import { WORLD, rng } from './world.mjs';
import { SCENARIOS, TYPES, T } from './scenarios.mjs';

export const KINDS = {
  // Men are drawn about twice life size (see render.js), so files stand two metres apart.
  inf: { speed: 3.4, run: 5.6, range: 85, gap: 2.0, rankGap: 2.6, ranks: 2, reload: 5.5, aim: 1.0 },
  cav: { speed: 6.5, run: 12, range: 0, gap: 3.8, rankGap: 4.6, ranks: 2 },
  gun: { speed: 2.4, run: 3, range: 380, gap: 15, rankGap: 0, ranks: 1, reload: 7.5, aim: 0.6 },
};
const HOME = { fr: 1, br: -1 };          // the side of the field each army comes from (south / north)
let nextId = 1;

export function newGame(world, seed = 1812, scenarioId = 'veldslag') {
  const scenario = SCENARIOS[scenarioId] || SCENARIOS.veldslag;
  const game = { world, time: 0, speed: 1, units: [], regs: [], corpses: [], smoke: [], effects: [], selected: new Set(),
    over: null, rand: rng(seed + 3), aiClock: 2.5, messages: [], stats: { volleys: 0, kills: 0 },
    scenario: scenarioId, goal: scenario.goal, attacker: scenario.attacker,
    // The wind (metres a second) carries the powder smoke; sounds wait here for the speakers.
    wind: { x: 0.9, y: -0.35 }, sounds: [] };
  // France comes from the south and faces north, Britain from the north.
  for (const side of ['fr', 'br']) {
    const face = side === 'fr' ? -Math.PI / 2 : Math.PI / 2;
    for (const [kind, type, name, fx, fy, extra] of scenario.armies[side]) {
      const count = kind === 'inf' ? 24 : kind === 'cav' ? 10 : 2;
      const r = addRegiment(game, side, kind, name, WORLD.w * fx, WORLD.h * fy, face, count, type);
      if (extra?.reserve) r.reserve = true;
      r.home = { x: r.x, y: r.y, facing: face };
    }
  }
  return game;
}

export function addRegiment(game, side, kind, name, x, y, facing, count, type = { inf: 'line', cav: 'hussars', gun: 'foot' }[kind]) {
  const reg = { id: nextId++, side, kind, type, name, x, y, facing, formation: TYPES[type]?.formation || 'line', dest: null, target: null, charging: false,
    morale: 100, routing: false, state: 'ready', stateT: 0, lastHit: -99, faceCooldown: 0, units: [], start: 0, enemy: null, seekT: 0, melee: false };
  const add = (type, hp = 1) => {
    const u = { id: nextId++, side, type, reg, x, y, facing, hp, anim: 'idle', animT: Math.random() * 2, speed: 0, seed: Math.random() };
    reg.units.push(u); game.units.push(u); return u;
  };
  for (let i = 0; i < count; i++) add(kind, kind === 'gun' ? 4 : 1);
  if (kind === 'inf') { add('officer'); add('drummer'); add('ensign'); }
  reg.start = reg.units.length;
  const slots = slotsOf(reg);
  reg.units.forEach((u, i) => { u.x = slots[i].x; u.y = slots[i].y; });
  game.regs.push(reg);
  return reg;
}

// Where each man of the regiment stands: its formation around the centre.
export function slotsOf(reg, cx = reg.x, cy = reg.y, facing = reg.facing) {
  const K = KINDS[reg.kind], fx = Math.cos(facing), fy = Math.sin(facing), rx = -fy, ry = fx;
  if (reg.kind === 'inf' && reg.formation === 'square' && !reg.routing && !reg.narrow) return squareSlots(reg, cx, cy, facing);
  const ranks = reg.kind === 'inf' && reg.formation === 'column' ? 1 : K.ranks;
  const body = reg.units.filter(u => u.type === reg.kind);
  let files = reg.kind === 'inf' && reg.formation === 'column' ? 6 : Math.max(1, Math.ceil(body.length / ranks));
  if (reg.narrow) files = Math.min(files, reg.narrow);          // over a bridge or a ford: a narrow column
  const n = body.length;
  const rows = Math.ceil(n / files), spread = reg.routing ? 2.6 : 1;
  const out = [];
  let i = 0;
  for (const u of reg.units) {
    let lat, dep;
    if (u.type === reg.kind) {
      const file = i % files, rank = Math.floor(i / files); i++;
      // Open order: the tirailleurs spread out, each a little off his file.
      const open = reg.formation === 'open' && !reg.routing && !reg.narrow ? 2.3 : 1;
      lat = (file - (files - 1) / 2) * K.gap * spread * open;
      dep = (rank - (rows - 1) / 2) * (reg.formation === 'column' ? K.gap * 1.3 : K.rankGap) * spread * open;
      if (reg.routing) { lat += (u.seed - 0.5) * 6; dep += (((u.seed * 97) % 1) - 0.5) * 6; }
      else if (open > 1) { lat += (u.seed - 0.5) * 3; dep += (((u.seed * 97) % 1) - 0.5) * 3; }
    } else if (u.type === 'officer') { lat = 0; dep = -(rows / 2 + 1.6) * K.rankGap - 1; }
    else if (u.type === 'ensign') { lat = -2.2; dep = -(rows / 2 + 1.2) * K.rankGap - 0.6; }
    else { lat = 2.2; dep = -(rows / 2 + 1.6) * K.rankGap - 1; }
    out.push({ x: cx + rx * lat + fx * dep, y: cy + ry * lat + fy * dep });
  }
  return out;
}

// A square: the men on four faces, each facing out; officer and drummer inside.
function squareSlots(reg, cx, cy, facing) {
  const men = reg.units.filter(u => u.type === 'inf'), per = Math.max(1, Math.ceil(men.length / 4));
  const half = Math.max(3, (per - 1) * KINDS.inf.gap * 0.75 / 2 + 2.4), out = [];
  let i = 0;
  for (const u of reg.units) {
    if (u.type !== 'inf') { out.push({ x: cx + (u.type === 'drummer' ? 1.5 : u.type === 'ensign' ? 0 : -1.5), y: cy + (u.type === 'ensign' ? 1.2 : 0), facing }); continue; }
    const face = Math.floor(i / per) % 4, k = i % per; i++;
    const a = facing + face * Math.PI / 2, nx = Math.cos(a), ny = Math.sin(a), tx = -ny, ty = nx;
    const along = per > 1 ? (k / (per - 1) - 0.5) * 2 * (half - 1.2) : 0;
    out.push({ x: cx + nx * half + tx * along, y: cy + ny * half + ty * along, facing: a });
  }
  return out;
}

const alive = reg => reg.units.length > 0;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const angleDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const enemiesOf = (game, side) => game.regs.filter(r => r.side !== side && alive(r));

// ---- orders (from the player or the computer) ----
export function orderMove(reg, x, y, facing = null) {
  if (reg.routing || !alive(reg)) return;
  x = Math.max(8, Math.min(WORLD.w - 8, x)); y = Math.max(8, Math.min(WORLD.h - 8, y));
  reg.dest = { x, y, facing }; reg.target = null; reg.charging = false;
}
export function orderAttack(reg, enemy) {
  if (reg.routing || !alive(reg) || !enemy) return;
  if (reg.kind === 'cav') { orderCharge(reg, enemy); return; }
  reg.target = enemy; reg.charging = false; reg.dest = null;
}
export function orderCharge(reg, enemy, game = null) {
  if (reg.routing || !alive(reg) || reg.kind === 'gun') return false;
  enemy = enemy || reg.target || reg.enemy;
  if (!enemy || !alive(enemy)) return false;
  if (game && reg.kind === 'cav' && enemy.kind === 'inf' && enemy.formation !== 'square' && !(reg.target === enemy && reg.charging))
    say(game, `${reg.name} chargeert ${enemy.name}! Carré vormen?`, enemy.side, 'warn');
  reg.target = enemy; reg.charging = true; reg.dest = null;
  return true;
}
export function orderHalt(reg) { reg.dest = null; reg.target = null; reg.charging = false; }
export const FORMATIONS = {
  // pace, how easily hit, how they fire, how they take a charge
  line: { name: 'Linie', pace: 1 },
  column: { name: 'Colonne', pace: 1.25 },
  square: { name: 'Carré', pace: 0.35 },
  open: { name: 'Open orde', pace: 1.1 },
};
export function setFormation(reg, f) {
  if (reg.kind !== 'inf' || reg.routing || !FORMATIONS[f]) return;
  reg.formation = f;
}
export function toggleFormation(reg) { setFormation(reg, reg.formation === 'line' ? 'column' : 'line'); }

function nearestEnemy(game, reg, maxD = Infinity, steady = false) {
  let best = null, bd = maxD;
  for (const e of game.regs) {
    if (e.side === reg.side || !alive(e) || (steady && e.routing)) continue;
    const d = dist(reg, e); if (d < bd) { bd = d; best = e; }
  }
  return best;
}

// ---- the step ----
export function step(game, dt) {
  if (game.over) return;
  game.time += dt;
  for (const reg of game.regs) if (alive(reg)) regimentStep(game, reg, dt);
  for (const u of game.units) manStep(game, u, dt);
  separate(game);
  melee(game, dt);
  for (const e of game.effects) e.t += dt;
  game.effects = game.effects.filter(e => e.t < e.life);
  if (game.sounds.length > 120) game.sounds.splice(0, game.sounds.length - 120);
  // The wind turns slowly; smoke drifts with it and spreads.
  const wa = Math.atan2(game.wind.y, game.wind.x) + Math.sin(game.time * 0.02) * dt * 0.05;
  const ws = 0.6 + 0.5 * (1 + Math.sin(game.time * 0.031));
  game.wind.x = Math.cos(wa) * ws; game.wind.y = Math.sin(wa) * ws;
  for (const s of game.smoke) { s.t += dt; s.x += (s.vx + game.wind.x) * dt; s.y += (s.vy + game.wind.y) * dt; s.r += dt * 1.6; }
  game.smoke = game.smoke.filter(s => s.t < s.life);
  if (game.smoke.length > 420) game.smoke.splice(0, game.smoke.length - 420);
  for (const c of game.corpses) {
    c.t += dt;
    // A wounded man crawls a few metres back towards his own lines, then lies still.
    if (c.crawl && c.t < c.crawl.time) { c.x += c.crawl.dx * dt; c.y += c.crawl.dy * dt; }
  }
  if (game.corpses.length > 600) game.corpses.splice(0, game.corpses.length - 600);
  game.regs = game.regs.filter(alive);
  for (const r of game.selected) if (!alive(r)) game.selected.delete(r);
  judge(game);
}

function regimentStep(game, reg, dt) {
  const K = KINDS[reg.kind];
  reg.stateT -= dt; reg.faceCooldown -= dt; reg.seekT -= dt;
  // The centre is where the men are (they lag behind when hurried).
  const body = reg.units;
  let mx = 0, my = 0; for (const u of body) { mx += u.x; my += u.y; }
  reg.cx = mx / body.length; reg.cy = my / body.length;
  // Morale: back up when not under fire; break below a quarter; rally once safe.
  const quiet = game.time - reg.lastHit > 4;
  // A battalion that has lost half its men does not get its full nerve back.
  const ceiling = 100 * (0.4 + 0.6 * body.length / Math.max(1, reg.start));
  if (quiet && !reg.melee && reg.morale < ceiling) reg.morale = Math.min(ceiling, reg.morale + dt * (reg.routing ? 2.5 : 1.2));
  const near = nearestEnemy(game, { x: reg.cx, y: reg.cy, side: reg.side }, 110, true);
  if (!reg.routing && reg.morale < 25) {
    reg.routing = true; reg.dest = null; reg.target = null; reg.charging = false; reg.state = 'ready';
    say(game, `${reg.name} slaat op de vlucht!`, reg.side);
  } else if (reg.routing && reg.morale >= Math.min(50, ceiling - 2) && !near) {
    reg.routing = false; reg.formation = 'line'; reg.x = reg.cx; reg.y = reg.cy; reg.dest = null;
    const e = nearestEnemy(game, reg); if (e) reg.facing = angleTo(reg, e);
    say(game, `${reg.name} verzamelt zich weer.`, reg.side);
  }
  if (reg.routing) {
    // Away from the nearest foe and towards home.
    const e = nearestEnemy(game, reg, 400);
    let ax = 0, ay = HOME[reg.side];
    if (e) { const d = dist(reg, e) || 1; ax += (reg.x - e.x) / d * 1.2; ay += (reg.y - e.y) / d * 1.2; }
    let len = Math.hypot(ax, ay) || 1;
    // Over the river only by a crossing.
    const goal = via(game, reg, { x: reg.x + ax / len * 80, y: reg.y + ay / len * 80 });
    ax = goal.x - reg.x; ay = goal.y - reg.y; len = Math.hypot(ax, ay) || 1;
    const sp = Math.min(len, K.run * 0.8 * dt * game.world.paceAt(reg.x, reg.y, true));
    reg.facing = Math.atan2(ay, ax);
    reg.x = clamp(reg.x + ax / len * sp, 6, WORLD.w - 6); reg.y = clamp(reg.y + ay / len * sp, 6, WORLD.h - 6);
    reg.moving = true; return;
  }
  // Who to fight: the ordered target, else the nearest in reach.
  if (reg.target && (!alive(reg.target) || reg.target.routing && !reg.charging)) reg.target = null;
  if (reg.seekT <= 0) { reg.seekT = 0.5; reg.enemy = reg.target || nearestEnemy(game, reg, Math.max(K.range * 1.15, 40), true) || nearestEnemy(game, reg, Math.max(K.range * 1.15, 40)); }
  const enemy = reg.enemy && alive(reg.enemy) ? reg.enemy : null;
  const pace = (reg.kind === 'inf' ? FORMATIONS[reg.formation].pace : 1) * T(reg, 'pace') * game.world.paceAt(reg.x, reg.y, reg.formation === 'column' || reg.kind !== 'inf');
  let moveTo = reg.dest, speed = K.speed * pace;
  if (reg.charging && reg.target) {
    const t = reg.target, tx = t.cx ?? t.x, ty = t.cy ?? t.y;
    moveTo = { x: tx, y: ty }; speed = K.run * game.world.paceAt(reg.x, reg.y, false);
    if (t.routing && dist({ x: reg.cx, y: reg.cy }, { x: tx, y: ty }) > 30) { reg.charging = false; reg.target = null; reg.dest = null; moveTo = null; }
  } else if (reg.target && K.range) {
    const t = reg.target, d = dist(reg, t);
    const R = reachOf(game, reg, t);
    if (d > R * 0.92) { const a = angleTo(t, reg); moveTo = { x: t.x + Math.cos(a) * R * 0.75, y: t.y + Math.sin(a) * R * 0.75, facing: a + Math.PI }; }
  }
  reg.moving = false;
  reg.narrow = 0;
  if (moveTo) {
    // Across the river: first to a crossing, over it, then on.
    const goal = moveTo, way = via(game, reg, goal);
    const d = way === goal ? dist(reg, goal) : dist(reg, way) + 1;
    // Wait for the men to keep up: a formation is only as fast as its stragglers.
    const lag = Math.hypot(reg.cx - reg.x, reg.cy - reg.y), k = lag > 6 ? 0.45 : 1;
    if (d > 0.6) {
      const a = angleTo(reg, way);
      if (d > 4 || reg.charging) reg.facing = turnToward(reg.facing, a, dt * (reg.kind === 'cav' ? 3 : 1.6));
      const sp = Math.min(d, speed * k * dt);
      reg.x += Math.cos(a) * sp; reg.y += Math.sin(a) * sp; reg.moving = true;
    } else if (reg.dest === goal) {
      if (goal.facing != null) reg.facing = goal.facing;
      reg.dest = null;
    }
    if (!reg.moving && goal.facing != null) reg.facing = turnToward(reg.facing, goal.facing, dt * 2);
  }
  // On (or about to step onto) a crossing: close up into a narrow column.
  const c = game.world.crossingAt?.(reg.x, reg.y) || (reg.via && dist(reg, reg.via) < 26 ? reg.via.crossing : null);
  if (c) reg.narrow = c.w < 16 ? (reg.kind === 'inf' ? 4 : 2) : (reg.kind === 'inf' ? 8 : 4);
  // Standing, with a foe in reach outside its front: wheel to face it.
  if (!reg.moving && enemy && K.range && reg.faceCooldown <= 0 && reg.formation !== 'square') {
    const a = angleTo(reg, enemy), d = dist(reg, enemy);
    if (d < K.range * 1.1 && Math.abs(angleDiff(reg.facing, a)) > 0.6) { reg.facing = a; reg.faceCooldown = 3; }
  }
  if (K.range) fire(game, reg, enemy, dt);
}

function fire(game, reg, enemy, dt) {
  const K = KINDS[reg.kind];
  const arc = reg.formation === 'square' || Math.abs(angleDiff(reg.facing, angleTo(reg, enemy || reg))) < 0.9;
  const inReach = enemy && !reg.moving && !reg.charging && dist(reg, enemy) < reachOf(game, reg, enemy) && arc;
  if (reg.state === 'ready') { if (inReach) { reg.state = 'aim'; reg.stateT = K.aim + game.rand() * 0.4; } return; }
  if (reg.state === 'aim') {
    if (!inReach) { reg.state = 'ready'; return; }
    if (reg.stateT > 0) return;
    reg.state = 'reload'; reg.stateT = K.reload * T(reg, 'reload') * (0.9 + game.rand() * 0.25); reg.firedAt = game.time;
    game.stats.volleys++;
    if (reg.kind === 'gun') cannonade(game, reg, enemy); else volley(game, reg, enemy);
    return;
  }
  if (reg.state === 'reload' && reg.stateT <= 0) reg.state = 'ready';
}

// The next point on the way to `to`: the point itself on the same bank, else
// the near end of the nearest crossing, then its far end.
function via(game, reg, to) {
  const w = game.world, R = w.river;
  reg.via = null;
  if (!R) return to;
  const from = w.bank(reg.x, reg.y), there = w.bank(to.x, to.y);
  const on = w.crossingAt(reg.x, reg.y);
  if (from === there && !on) return to;
  if (on && from === there) return to;
  const c = on || R.crossings.reduce((b, k) => (!b || Math.abs(k.x - reg.x) + Math.abs(k.x - to.x) < Math.abs(b.x - reg.x) + Math.abs(b.x - to.x) ? k : b), null);
  const ry = R.y(c.x), near = { x: c.x, y: ry + from * (R.half + 12) }, far = { x: c.x, y: ry - from * (R.half + 12) };
  const lined = Math.abs(reg.x - c.x) < c.w / 2 - 1;
  const p = on || (lined && dist(reg, near) < 6) ? far : near;
  reg.via = { ...p, crossing: c };
  return reg.via;
}

// How far a regiment's fire carries at that foe: further from higher ground,
// a little further in open order.
export function reachOf(game, reg, enemy) {
  const K = KINDS[reg.kind];
  if (!K.range) return 0;
  const dh = game.world.heightAt(reg.x, reg.y) - game.world.heightAt(enemy.x, enemy.y);
  return K.range * T(reg, 'range') * (1 + Math.max(0, Math.min(0.25, dh / 24))) * (reg.formation === 'open' ? 1.1 : 1);
}
// How likely a foe there is hit: its formation and the cover it stands in.
export function exposure(game, reg) {
  const f = reg.kind !== 'inf' ? (reg.kind === 'cav' ? 0.8 : 1) : reg.formation === 'column' ? 1.3 : reg.formation === 'square' ? 1.5 : reg.formation === 'open' ? 0.55 : 1;
  return f * T(reg, 'armour') * (1 - game.world.coverAt(reg.cx ?? reg.x, reg.cy ?? reg.y));
}

function volley(game, reg, enemy) {
  const shooters = reg.units.filter(u => u.type === 'inf');
  // A column fires with its head only, a square with the face towards the foe.
  const toward = angleTo(reg, enemy);
  const firing = reg.formation === 'column' ? shooters.slice(0, 6)
    : reg.formation === 'square' ? shooters.filter(u => Math.abs(angleDiff(u.facing, toward)) < 1.0) : shooters;
  const d = dist(reg, enemy), R = reachOf(game, reg, enemy);
  const dh = game.world.heightAt(reg.x, reg.y) - game.world.heightAt(enemy.x, enemy.y);
  const pHit = 0.085 * T(reg, 'acc') * (1.25 - d / R * 0.7) * exposure(game, enemy) * (reg.formation === 'open' ? 0.75 : 1) * (1 + Math.max(0, Math.min(0.2, dh / 30)));
  let hits = 0;
  game.sounds.push({ kind: 'volley', x: reg.x, y: reg.y, n: firing.length });
  for (const u of firing) {
    u.anim = 'fire'; u.animT = 0;
    puff(game, u, 1.8 + game.rand());
    if (game.rand() < pHit) hits++;
  }
  enemy.lastHit = game.time; enemy.morale -= 2.5 * (1 - game.world.coverAt(enemy.cx ?? enemy.x, enemy.cy ?? enemy.y) * 0.6);
  for (let i = 0; i < hits; i++) {
    const victim = pick(game, enemy, reg);
    if (victim) hurt(game, victim, 1);
  }
}

function cannonade(game, reg, enemy) {
  const guns = reg.units.filter(u => u.type === 'gun');
  for (const gun of guns) {
    gun.anim = 'fire'; gun.animT = 0;
    const a = angleTo(gun, enemy);
    for (let i = 0; i < 4; i++) game.smoke.push(smokeAt(game, gun.x + Math.cos(a) * (2 + i * 1.5), gun.y + Math.sin(a) * (2 + i * 1.5), 3 + game.rand() * 2, 5));
    const d = dist(gun, enemy), spread = 4 + d * 0.035;
    const ix = (enemy.cx ?? enemy.x) + (game.rand() - 0.5) * spread * 2, iy = (enemy.cy ?? enemy.y) + (game.rand() - 0.5) * spread;
    // The ball's flight (for the eye), its strike on the ground, and the sounds.
    const flight = Math.min(0.9, 0.15 + d / 900);
    game.effects.push({ kind: 'ball', x0: gun.x, y0: gun.y, x1: ix, y1: iy, t: 0, life: flight });
    game.effects.push({ kind: 'dirt', x: ix, y: iy, t: -flight, life: 0.9 });
    game.sounds.push({ kind: 'cannon', x: gun.x, y: gun.y }, { kind: 'impact', x: ix, y: iy, delay: flight });
    // The ball ploughs through whoever stands about where it lands.
    const cover = game.world.coverAt(ix, iy), dense = enemy.formation === 'square' || enemy.formation === 'column';
    const struck = enemy.units.filter(v => Math.hypot(v.x - ix, v.y - iy) < (dense ? 5.5 : 4.5)).slice(0, (enemy.formation === 'open' ? 1 : dense ? 4 : 3) + T(reg, 'struck', 0));
    for (const v of struck) if (game.rand() >= cover) hurt(game, v, v.type === 'gun' ? 1 : 2);
    enemy.lastHit = game.time; enemy.morale -= 4;
  }
}

// The one the bullet finds: most likely a man in the front rank facing the shooter.
function pick(game, reg, from) {
  if (!reg.units.length) return null;
  const a = angleTo(reg, from), fx = Math.cos(a), fy = Math.sin(a);
  let best = null, bs = -Infinity;
  for (const u of reg.units) {
    const s = (u.x - reg.x) * fx + (u.y - reg.y) * fy + game.rand() * 6;
    if (s > bs) { bs = s; best = u; }
  }
  return best;
}

function hurt(game, u, dmg) {
  if (u.dead) return;
  u.hp -= dmg;
  if (u.hp > 0) return;
  u.dead = true; game.stats.kills++;
  const reg = u.reg;
  reg.units = reg.units.filter(v => v !== u);
  game.units = game.units.filter(v => v !== u);
  reg.morale -= ((u.type === 'officer' ? 14 : 0) + 120 / Math.max(10, reg.start)) * T(reg, 'moraleLoss');
  reg.lastHit = game.time;
  const c = { x: u.x, y: u.y, side: u.side, type: u.type, unitType: reg.type, facing: u.facing, t: 0, variant: Math.floor(u.seed * 3) };
  if (u.type === 'inf' && game.rand() < 0.3) {
    const a = Math.atan2(HOME[u.side], 0) + (game.rand() - 0.5);
    c.crawl = { time: 3 + game.rand() * 4, dx: Math.cos(a) * 0.55, dy: Math.sin(a) * 0.55 };
    c.facing = a;
  }
  game.corpses.push(c);
  if (!reg.units.length) say(game, `${reg.name} is vernietigd.`, reg.side);
}

function puff(game, u, size) {
  const a = u.facing;
  game.smoke.push(smokeAt(game, u.x + Math.cos(a) * 1.4, u.y + Math.sin(a) * 1.4, size, 3.2 + game.rand() * 1.5));
}
function smokeAt(game, x, y, r, life) {
  return { x, y, z: 1.4, r, life, t: 0, vx: (game.rand() - 0.5) * 0.5, vy: (game.rand() - 0.5) * 0.4, flash: true };
}

// Each man walks to his place in the formation.
function manStep(game, u, dt) {
  const reg = u.reg;
  u.animT += dt;
  if (!reg.slots || reg.slotTime !== game.time) { reg.slots = slotsOf(reg); reg.slotTime = game.time; reg.slotIndex = new Map(reg.units.map((v, i) => [v, i])); }
  const slot = reg.slots[reg.slotIndex.get(u)];
  if (!slot) return;
  const K = KINDS[reg.kind], dx = slot.x - u.x, dy = slot.y - u.y, d = Math.hypot(dx, dy);
  const max = (reg.charging || reg.routing ? K.run : K.speed) * 1.35;
  const sp = Math.min(d, max * dt);
  if (d > 0.05) { u.x += dx / d * sp; u.y += dy / d * sp; }
  u.speed = sp / dt;
  const moving = u.speed > 0.4;
  if (moving && d > 0.3) u.facing = turnToward(u.facing, Math.atan2(dy, dx), dt * 8);
  else u.facing = turnToward(u.facing, slot.facing ?? reg.facing, dt * 5);
  // What he is doing, for the picture.
  const busy = (u.anim === 'fire' && u.animT < 0.45) || (u.anim === 'thrust' && u.animT < 0.5) || (u.anim === 'slash' && u.animT < 0.5);
  if (busy) return;
  let anim;
  if (u.type === 'gun') anim = moving ? 'roll' : 'idle';
  else if (u.type === 'cav') anim = reg.charging ? 'gallop' : moving ? (u.speed > KINDS.cav.speed * 0.9 ? 'trot' : 'walk') : 'idle';
  else if (u.type === 'officer' || u.type === 'drummer' || u.type === 'ensign') anim = moving ? 'march' : reg.state === 'aim' || reg.melee ? 'command' : 'idle';
  else if (reg.routing) anim = 'rout';
  else if (reg.charging && moving) anim = 'charge';
  else if (moving) anim = 'march';
  else if (reg.state === 'aim') anim = 'aim';
  else if (reg.state === 'reload' && game.time - reg.firedAt < 4) anim = 'reload';
  else anim = 'idle';
  if (anim !== u.anim) { u.anim = anim; u.animT = 0; }
}

// Men do not stand in one another, nor in a house.
function separate(game) {
  const cell = 4, grid = new Map();
  for (const u of game.units) {
    const k = Math.floor(u.x / cell) * 4096 + Math.floor(u.y / cell);
    let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(u);
  }
  const rad = u => u.type === 'cav' ? 1.7 : u.type === 'gun' ? 2.4 : 0.8;
  for (const u of game.units) {
    const cx = Math.floor(u.x / cell), cy = Math.floor(u.y / cell);
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const c = grid.get((cx + ox) * 4096 + cy + oy); if (!c) continue;
      for (const v of c) {
        if (v.id <= u.id) continue;
        const min = rad(u) + rad(v), dx = v.x - u.x, dy = v.y - u.y, d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2), push = (min - d) / 2, nx = dx / d, ny = dy / d;
        u.x -= nx * push; u.y -= ny * push; v.x += nx * push; v.y += ny * push;
      }
    }
    const R = game.world.river;
    if (R && game.world.inWater(u.x, u.y)) {
      const ry = R.y(u.x); u.y = ry + (u.y < ry ? -1 : 1) * (R.half + 0.3);
    }
    for (const h of game.world.houses) {
      const dx = u.x - h.x, dy = u.y - h.y, d = Math.hypot(dx, dy);
      if (d < h.r && d > 0) { u.x = h.x + dx / d * h.r; u.y = h.y + dy / d * h.r; }
    }
    u.x = clamp(u.x, 2, WORLD.w - 2); u.y = clamp(u.y, 2, WORLD.h - 2);
  }
}

// Hand to hand: men within reach of a foe strike; the charge shocks.
function melee(game, dt) {
  for (const reg of game.regs) reg.melee = false;
  for (const a of game.regs) {
    if (!alive(a) || !a.charging || !a.target || !alive(a.target)) continue;
    const b = a.target;
    if (dist({ x: a.cx, y: a.cy }, { x: b.cx ?? b.x, y: b.cy ?? b.y }) > 28) continue;
    let contact = 0;
    // Horse against a square breaks on the bayonets; against tirailleurs or a
    // line caught in the open it rides them down; trees spoil a charge.
    const horse = a.kind === 'cav', sq = b.formation === 'square', open = b.formation === 'open';
    const woods = game.world.inWood(b.cx ?? b.x, b.cy ?? b.y);
    const strike = (horse ? 1.1 : 0.55) * T(a, 'melee') * (b.routing ? 1.6 : 1) * (horse && sq ? 0.2 * T(a, 'vsSquare') : horse && open ? 1.4 : 1) * (horse && woods ? 0.5 : 1);
    const back = (horse ? 0.28 : 0.45) * T(b, 'melee') * (horse && sq ? 1.8 / T(a, 'vsSquare') : 1) / T(a, 'armour');
    for (const u of a.units) {
      for (const v of b.units) {
        if (Math.abs(u.x - v.x) > 3.6 || Math.abs(u.y - v.y) > 3.6) continue;
        contact++;
        if (game.rand() < dt * strike) {
          u.anim = u.type === 'cav' ? 'slash' : 'thrust'; u.animT = 0; hurt(game, v, 1);
        }
        if (!b.routing && game.rand() < dt * (v.type === 'inf' ? back : 0.5)) {
          v.anim = v.type === 'cav' ? 'slash' : 'thrust'; v.animT = 0; hurt(game, u, 1);
        }
        break;
      }
    }
    if (contact) {
      a.melee = b.melee = true; a.lastHit = b.lastHit = game.time;
      if (!a.shocked || a.shocked !== b) {
        a.shocked = b; game.sounds.push({ kind: 'clash', x: b.cx ?? b.x, y: b.cy ?? b.y });
        b.morale -= (horse ? (sq ? 4 * T(a, 'vsSquare') - 4 : open ? 34 : b.formation === 'column' ? 18 : 26) : 14) * T(a, 'shock') * T(b, 'moraleLoss');
      }
      b.morale -= dt * (sq ? 0.4 : 1.5); a.morale -= dt * (horse && sq ? 5 : 1.0);
    }
    if (b.routing && contact === 0 && a.kind === 'cav') { a.charging = false; a.target = null; a.shocked = null; }
  }
}

function judge(game) {
  // Holding out: the defender wins once the time is up with men still standing.
  const goal = game.goal;
  if (goal?.type === 'hold' && game.time >= goal.seconds) {
    const winner = goal.side;
    if (game.regs.some(r => r.side === winner && r.kind !== 'gun' && !r.routing)) { end(game, winner); return; }
  }
  for (const side of ['fr', 'br']) {
    // Guns alone do not hold a field, nor do the last few men of a broken
    // regiment: beaten when no foot or horse stands at a fifth of its strength.
    const standing = game.regs.filter(r => r.side === side && r.kind !== 'gun' && !r.routing && r.units.length >= r.start * 0.2);
    if (!standing.length) {
      end(game, side === 'fr' ? 'br' : 'fr');
      return;
    }
  }
}
function end(game, winner) {
  game.over = { winner, time: game.time };
  // The winners cheer.
  for (const u of game.units) if (u.side === winner && u.type === 'inf' && !u.reg.routing) { u.anim = 'cheer'; u.animT = u.seed; }
  game.sounds.push({ kind: 'end', winner, x: 0, y: 0, global: true });
}

export function say(game, text, side, kind = 'info') { game.messages.push({ text, side, kind, at: game.time }); }
export function turnToward(a, b, max) { const d = angleDiff(a, b); return a + Math.max(-max, Math.min(max, d)); }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export { dist, angleTo, angleDiff, alive };
