'use strict';
// ---------- Ships v1 (a map in the sea: sea-v1.js) ----------
// Transports and frigates, built at a harbour on the coast. An order to another island needs no more than the
// order: the regiment marches to the shore, a free transport fetches it, sails across, lands it on the beach
// nearest the goal, and it marches on. The same for loose men, and for the British commander.
// Ships are no units: they have a list and a chart of their own. Men aboard are off the field (out of `units`
// and `regiments`) until they land; they still count for the population and for who is beaten, and go down
// with their ship. A frigate fires broadsides at ships and at what stands near the shore; cannon and muskets
// ashore fire back.
(function installShips(root) {
  const S = root.__SEA_V1__;
  if (!S || root.__SHIPS_V1__) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installShips(root), { once: true }); return; }
  const KINDS = Object.freeze({
    transport: Object.freeze({ label: 'Transportschip', hp: 460, speed: 74, turn: .8, half: 130, hold: 44, cost: Object.freeze({ wood: 220 }), time: 32 }),
    frigate: Object.freeze({ label: 'Fregat', hp: 950, speed: 88, turn: .7, half: 170, hold: 0, cost: Object.freeze({ wood: 380, food: 120 }), time: 55, guns: 6, reload: 7, sea: 520, shore: 350, ball: 52 })
  });
  const cfg = Object.freeze({ most: 6, sight: 560, deep: 125, anchor: 118, board: .16, gather: 250, patience: 25, idle: 60, repair: 9, hit: 105 });
  const HARBOUR = 'harbour';
  BUILDINGS[HARBOUR] = { w: 96, h: 66, hp: 620, label: 'Haven', cost: { wood: 200 } };
  let ships = [], passages = [], drowned = [], nextShip = 1, chosen = null, clock = 0;
  const stats = { built: 0, sunk: 0, boarded: 0, landed: 0, broadsides: 0, crossings: 0, ai: 0, fetched: 0, given: 0 };
  root.NRTS?.events?.on?.('game:reset', () => { ships = []; passages = []; drowned = []; chosen = null; clock = 0; });
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['ships', () => ({ drowned, nextShip }), s => { drowned = s.drowned; nextShip = s.nextShip; }]);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), afloat = side => ships.filter(s => !s.dead && (!side || s.side === side));
  const say = (side, text) => { if (side === 'france') statusEl.textContent = text; };
  const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  // ---- the coast: beaches all round every island, each with an anchorage before it ----
  const beaches = S.islands.map(({ shore }, n) => {
    const list = []; let run = 0;
    shore.forEach((p, i) => {
      const q = shore[(i + shore.length - 1) % shore.length]; run += Math.hypot(p[0] - q[0], p[1] - q[1]); if (run < 70) return; run = 0;
      let x = p[0], y = p[1]; for (let k = 0; k < 14 && S.inland(x, y) < 46; k++) { const d = S.shoreward(x, y); x += d.x * 10; y += d.y * 10; }
      let ax = p[0], ay = p[1]; for (let k = 0; k < 26 && S.inland(ax, ay) > -cfg.anchor; k++) { const d = S.shoreward(ax, ay); ax -= d.x * 10; ay -= d.y * 10; }
      if (S.inland(x, y) < 40 || S.inland(ax, ay) > -cfg.anchor + 12 || ax < 90 || ay < 90 || ax > WORLD.width - 90 || ay > WORLD.height - 90) return;
      const d = S.shoreward(p[0], p[1]);
      list.push({ isle: n + 1, x, y, edge: { x: p[0] + d.x * (S.WET + 8), y: p[1] + d.y * (S.WET + 8) }, anchor: { x: ax, y: ay }, in: d });
    });
    return list;
  });
  // (For a ship, `from`, one before which no other lies or is bound for.)
  function beachNear(isle, to, from = null) {
    let best = null, bd = Infinity;
    for (const b of beaches[isle - 1] || []) {
      if (from?.kind === 'ship' && ships.some(o => o !== from && !o.dead && dist(o.way.length ? o.way[o.way.length - 1] : o, b.anchor) < 270)) continue; const d = dist(b, to) + (from ? dist(b.anchor, from) * .25 : 0); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  // The place itself where it is dry ground of that island, else the nearest beach of it.
  function landNear(x, y, isle) {
    if (!(S.inland(x, y) > 0 && S.islandAt(x, y, 0) === isle)) { const b = beachNear(isle, { x, y }); if (b) { x = b.x; y = b.y; } }
    for (let i = 0; i < 8 && S.inland(x, y) < 66; i++) { const d = S.shoreward(x, y); x += d.x * 10; y += d.y * 10; }
    return { x, y };
  }
  const nearestIsle = (x, y) => S.islandAt(x, y, 60) || beaches.reduce((best, list, i) => list.reduce((m, b) => { const d = Math.hypot(b.x - x, b.y - y); return d < m.d ? { d, i: i + 1 } : m; }, best), { d: Infinity, i: 1 }).i;

  // ---- the chart: a coarse grid of deep water ----
  const G = 80, GW = Math.floor(WORLD.width / G), GH = Math.floor(WORLD.height / G), open = new Uint8Array(GW * GH), at = i => ({ x: (i % GW + .5) * G, y: (Math.floor(i / GW) + .5) * G });
  for (let i = 0; i < open.length; i++) { const p = at(i); open[i] = S.inland(p.x, p.y) < -cfg.deep && p.x > 60 && p.y > 60 && p.x < WORLD.width - 60 && p.y < WORLD.height - 60 ? 1 : 0; }
  const clear = (a, b) => S.clearWay(a.x, a.y, b.x, b.y, d => -d - (cfg.anchor - 22));
  function cellNear(p) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < open.length; i++) if (open[i]) { const c = at(i), d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function course(from, to) {
    if (clear(from, to)) return [to];
    const a = cellNear(from), b = cellNear(to), cost = new Float32Array(open.length).fill(Infinity), prev = new Int32Array(open.length).fill(-1), goal = at(b); let front = [a]; cost[a] = 0;
    while (front.length) {
      let k = 0, kd = Infinity; front.forEach((i, n) => { const d = cost[i] + dist(at(i), goal); if (d < kd) { kd = d; k = n; } });
      const i = front[k]; front[k] = front[front.length - 1]; front.pop(); if (i === b) break;
      const x = i % GW, y = Math.floor(i / GW);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const u = x + dx, v = y + dy, j = v * GW + u; if (!dx && !dy || u < 0 || v < 0 || u >= GW || v >= GH || !open[j]) continue;
        const c = cost[i] + G * Math.hypot(dx, dy); if (c < cost[j] - .01) { if (cost[j] === Infinity) front.push(j); cost[j] = c; prev[j] = i; }
      }
    }
    if (cost[b] === Infinity) return [to];
    const way = [to]; for (let i = b; i >= 0; i = prev[i]) way.unshift(at(i));
    // Straight where the water is clear.
    const out = []; let here = from, n = 0;
    while (n < way.length) { let m = way.length - 1; while (m > n && !clear(here, way[m])) m--; out.push(way[m]); here = way[m]; n = m + 1; }
    return out;
  }

  // ---- ships ----
  function launch(side, type, x, y) {
    const k = KINDS[type], ship = { id: 'ship-' + nextShip++, kind: 'ship', side, type, x, y, facing: side === 'france' ? 0 : Math.PI, hp: k.hp, maxHp: k.hp, way: [], pace: 0, job: 'idle', cargo: null, dead: false, reload: 0, volley: [], morale: 100 };
    ships.push(ship); stats.built++; return ship;
  }
  const busy = s => s.job === 'fetch' || s.job === 'load' || s.job === 'unload' || s.job === 'carry';
  function sail(ship, to, job = 'sail') { ship.way = course(ship, to); ship.job = job; }
  const drop = ship => { for (const p of passages) if (p.ship === ship) p.ship = null; };
  function steer(ship, dt) {
    const k = KINDS[ship.type], to = ship.way[0]; let want = 0;
    if (to) {
      const d = dist(ship, to), turn = angleTo(ship.facing, Math.atan2(to.y - ship.y, to.x - ship.x));
      ship.facing += Math.max(-k.turn * dt, Math.min(k.turn * dt, turn));
      want = k.speed * Math.max(.18, Math.cos(turn)) * (ship.way.length === 1 ? Math.min(1, .22 + d / 220) : 1);
      // There; or as near as the others at anchor allow. Held up on the way: a new course.
      if (d < (ship.way.length === 1 ? 12 : 60)) ship.way.shift();
      if (ship.goal !== to || d < ship.best - 6) { ship.goal = to; ship.best = d; ship.held = 0; } else ship.held += dt;
      const last = ship.way.length === 1;
      if (last && d < 160 && ship.held > 5) ship.way.shift(); else if (ship.held > 22 && ship.way.length) { ship.goal = null; ship.way = course(ship, ship.way[ship.way.length - 1]); }
    }
    ship.pace += Math.max(-40 * dt, Math.min(24 * dt, want - ship.pace));
    let vx = Math.cos(ship.facing) * ship.pace, vy = Math.sin(ship.facing) * ship.pace;
    // Give way to one another, and keep off the shoals.
    for (const o of ships) { if (o === ship || o.dead) continue; const d = dist(o, ship) || 1, room = (k.half + KINDS[o.type].half) * .78; if (d < room) { const f = (1 - d / room) * 60; vx += (ship.x - o.x) / d * f; vy += (ship.y - o.y) / d * f; } }
    const shoal = S.inland(ship.x, ship.y) + cfg.anchor - 14; if (shoal > 0) { const g = S.shoreward(ship.x, ship.y), f = Math.min(80, shoal * 3); vx -= g.x * f; vy -= g.y * f; }
    ship.x = Math.max(60, Math.min(WORLD.width - 60, ship.x + vx * dt)); ship.y = Math.max(60, Math.min(WORLD.height - 60, ship.y + vy * dt));
  }

  // ---- who crosses ----
  const places = u => u.type === 'artillery' ? 4 : u.type === 'cavalry' ? 2 : 1;
  const living = men => men.filter(u => !u.dead && u.hp > 0);
  const manOf = p => p.reg ? regimentMembers(p.reg) : living(p.men);
  const passageOf = (reg, men) => passages.find(p => reg ? p.reg === reg : p.men && men.some(u => p.men.includes(u)));
  function book(side, reg, men, to) {
    const own = reg ? regimentMembers(reg).filter(u => !u.dead) : living(men); if (!own.length) return false;
    const c = centroid(own), isle = nearestIsle(c.x, c.y), old = passageOf(reg, own);
    if (old && old.toIsle === to.isle) { old.to = to; return true; }
    if (old) cancel(old);
    const beach = beachNear(isle, c); if (!beach) return false;
    // More than one ship holds: in parties.
    if (!reg) { let part = [], n = 0; const parts = [part]; for (const u of own) { if (n + places(u) > KINDS.transport.hold) { part = []; parts.push(part); n = 0; } part.push(u); n += places(u); } parts.forEach(m => passages.push({ side, reg: null, men: m, to, toIsle: to.isle, beach, ship: null, since: elapsed })); }
    else passages.push({ side, reg, men: null, to, toIsle: to.isle, beach, ship: null, since: elapsed });
    if (reg) order(reg, beach.x, beach.y, 'column', Math.atan2(-beach.in.y, -beach.in.x)); else loose(own, beach.x, beach.y, 'column');
    if (!afloat(side).some(s => s.type === 'transport')) say(side, 'Daarvoor is een transportschip nodig: bouw een haven aan de kust. De troepen wachten op het strand.');
    else say(side, 'De troepen gaan naar het strand; een transportschip haalt ze op.');
    return true;
  }
  function cancel(p) { passages = passages.filter(q => q !== p); if (p.ship) { p.ship.way = []; p.ship.job = 'idle'; } }
  function assignShips() {
    for (const p of passages) {
      if (p.ship) continue;
      let best = null, bd = Infinity;
      for (const s of ships) if (!s.dead && s.side === p.side && s.type === 'transport' && !s.cargo && (s.job === 'idle' || s === p.wish && !busy(s))) { const d = dist(s, p.beach.anchor) - (s === p.wish ? 1e5 : 0); if (d < bd) { bd = d; best = s; } }
      if (best) { p.ship = best; p.sent = elapsed; p.lying = null; sail(best, p.beach.anchor, 'fetch'); }
    }
  }
  function stepPassages() {
    passages = passages.filter(p => { if (manOf(p).length && !(p.reg && p.reg.destroyed)) return true; if (p.ship) { p.ship.job = 'idle'; p.ship.way = []; } return false; });
    assignShips();
    for (const p of [...passages]) {
      const s = p.ship; if (!s || s.job !== 'fetch' || s.way.length) continue;
      const men = manOf(p).filter(u => !u.routing), near = men.filter(u => dist(u, p.beach) < cfg.gather).length;
      if (!near) {
        // She lies off an empty beach. After a while the order is given once more, after a second while she is let go:
        // a regiment told off to hold a house in the meantime kept one of the three British ships for the whole game.
        p.lying ??= elapsed; const keeps = p.side === 'britain' && !root.__NRTS_HUMAN_BRITAIN__ && p.reg?.housePost;
        const c = men.length ? centroid(men) : null, coming = c && p.at && dist(c, p.beach) < p.at - 20; if (coming || !p.at) p.at = c ? dist(c, p.beach) : 1e9; if (coming) p.lying = elapsed;
        if (keeps || elapsed - p.lying > cfg.idle * (p.again ? 1 : .5)) {
          if (keeps || p.again) { cancel(p); stats.given++; say(p.side, 'De troepen kwamen niet op het strand; het transportschip wacht niet langer.'); }
          else { p.again = true; p.lying = elapsed; if (p.reg) order(p.reg, p.beach.x, p.beach.y, 'column', Math.atan2(-p.beach.in.y, -p.beach.in.x)); else loose(men, p.beach.x, p.beach.y, 'column'); }
        }
        continue;
      }
      p.ready ??= elapsed; if (near < men.length * .9 && elapsed - p.ready < cfg.patience) continue;
      // Off the field: a regiment in boats takes no orders and holds no line.
      passages = passages.filter(q => q !== p);
      if (p.reg) { for (const u of regimentMembers(p.reg)) if (u.routing) u.regimentId = null; const i = regiments.indexOf(p.reg); if (i >= 0) regiments.splice(i, 1); p.reg.path = null; }
      s.cargo = { reg: p.reg, ids: p.reg ? [...p.reg.memberIds] : null, waiting: men, men: [], to: p.to, side: p.side }; s.beach = p.beach; s.job = 'load'; s.clock = 0; s.since = elapsed;
      for (const u of men) { selectedUnits.delete(u); u.task = null; }
      say(p.side, `${p.reg ? p.reg.name : 'De troepen'} ${p.reg ? 'gaat' : 'gaan'} aan boord.`);
    }
  }
  const atHarbour = s => buildings.some(b => b.type === HARBOUR && !b.dead && b.complete && b.side === s.side && dist(b, s) < 420);
  function load(s, dt) {
    const c = s.cargo, e = s.beach.edge; c.waiting = living(c.waiting); s.clock += dt * (atHarbour(s) ? 2 : 1);
    let next = null, nd = Infinity;
    for (const u of c.waiting) { u.targetX = e.x; u.targetY = e.y; const d = dist(u, e); if (d < nd) { nd = d; next = u; } }
    if (next && s.clock >= cfg.board && (nd < 60 || elapsed - s.since > 45)) {
      s.clock = 0; c.waiting = c.waiting.filter(u => u !== next); c.men.push(next); next.embarked = true; const i = units.indexOf(next); if (i >= 0) units.splice(i, 1); selectedUnits.delete(next); stats.boarded++;
    }
    if (c.waiting.length) return;
    if (!c.men.length) { s.cargo = null; s.job = 'idle'; return; }
    if (c.to) carry(s, c.to); else { s.job = 'idle'; if (chosen === s) updateHud(true); }
  }
  function carry(s, to) {
    s.cargo.to = to; s.beach = beachNear(to.isle, to, s); if (!s.beach) { s.job = 'idle'; return; }
    sail(s, s.beach.anchor, 'carry'); stats.crossings++;
  }
  function unload(s, dt) {
    const c = s.cargo, b = s.beach; s.clock += dt * (atHarbour(s) ? 2 : 1); c.ashore ||= [];
    if (c.men.length && s.clock >= cfg.board) {
      s.clock = 0; const u = c.men.shift(), n = c.ashore.length, row = Math.floor(n / 8), col = n % 8 - 3.5;
      u.x = b.edge.x + col * 5; u.y = b.edge.y; u.targetX = b.x + b.in.x * (30 + row * 20) - b.in.y * col * 19; u.targetY = b.y + b.in.y * (30 + row * 20) + b.in.x * col * 19;
      if (S.wet(u.targetX, u.targetY)) { u.targetX = b.x; u.targetY = b.y; }
      u.facing = Math.atan2(b.in.y, b.in.x); u.vx = u.vy = 0; u.embarked = false; units.push(u); c.ashore.push(u); stats.landed++;
      if (!c.men.length) s.since = elapsed;
    }
    if (c.men.length || elapsed - s.since < 4) return;
    const men = living(c.ashore), to = c.to;
    if (c.reg && men.length) {
      const reg = c.reg; reg.memberIds = c.ids.filter(id => men.some(u => u.id === id)); reg.destroyed = false; for (const u of men) u.regimentId = reg.id;
      reg.facing = Math.atan2(b.in.y, b.in.x); regiments.push(reg);
      if (to) order(reg, to.x, to.y, to.formation, to.facing);
    } else if (men.length && to) loose(men, to.x, to.y, 'line');
    say(s.side, `${c.reg ? c.reg.name + ' is' : 'De troepen zijn'} geland.`);
    for (const u of men) u.landedAt = elapsed;
    s.cargo = null; s.job = 'idle'; if (s.side === 'britain') takeBack(s);
  }

  // ---- damage ----
  function hurt(ship, amount) {
    if (ship.dead) return; ship.hp -= amount; ship.recentHit = 2; if (ship.hp > 0) return;
    ship.dead = true; ship.sunkAt = elapsed; ship.hp = 0; stats.sunk++; drop(ship); if (chosen === ship) chosen = null;
    const c = ship.cargo; if (c) {
      // Close under the shore some get away; the rest go down with her.
      const isle = nearestIsle(ship.x, ship.y), b = beachNear(isle, ship), aboard = living([...c.men]), saved = b && dist(b, ship) < 330 ? Math.floor(aboard.length * .4) : 0;
      aboard.forEach((u, i) => {
        if (i < saved) { u.x = b.edge.x + (i % 6 - 2.5) * 9; u.y = b.edge.y; u.targetX = b.x; u.targetY = b.y; u.regimentId = null; u.morale = 35; units.push(u); }
        else { u.dead = true; u.hp = 0; drowned.push(u); }
      });
      for (const u of [...c.waiting, ...(c.ashore || [])]) if (!u.dead) u.regimentId = null;
      ship.cargo = null;
    }
    say(ship.side, `Een ${KINDS[ship.type].label.toLowerCase()} is gezonken!`); if (ship.side !== 'france') say('france', `Een Brits ${KINDS[ship.type].label.toLowerCase()} is gezonken!`);
  }
  const shots = updateProjectiles;
  updateProjectiles = function updateProjectilesAtSea(dt) {
    for (const p of projectiles) {
      if (p.dead || p.target?.kind !== 'ship' || p.target.dead) continue;
      if (Math.hypot(p.target.x - p.x, p.target.y - p.y) > Math.max(14, p.speed * dt + 2)) continue;
      p.dead = true; hurt(p.target, p.artillery ? p.damage * (.4 + Math.random() * .2) : p.damage * .035);
      if (p.artillery) { spawnImpact(p.x, p.y, 9); spawnSmoke(p.x, p.y, 6); }
    }
    return shots(dt);
  };
  function enemyShip(side, p, range) { let best = null, bd = range; for (const s of ships) if (!s.dead && s.side !== side) { const d = dist(s, p); if (d < bd) { bd = d; best = s; } } return best; }
  const nearest = nearestEnemyEntity;
  nearestEnemyEntity = function nearestEnemyOrShip(unit, range, ...rest) { return nearest(unit, range, ...rest) || (ships.length && unit && (unit.type === 'artillery' || unit.type === 'infantry') ? enemyShip(unit.side, unit, range) : null); };
  // ---- online (online-simulation-bridge.js): the authority has the ships, the players see them and send their orders ----
  const online = () => !!root.__ONLINE_MATCH_V1__?.active;
  const send = (s, order, more = {}, men = []) => { root.__ONLINE_MATCH_V1__.send({ type: 'ship', unitIds: men.map(u => u.id), buildingId: null, data: { order, ship: s.id, ...more } }); say('france', 'Bevel aan het schip gegeven.'); return true; };
  // An order come in from the player whose turn it is; his things are the French ones for as long as it lasts.
  function obey({ order, ship, x, y }) {
    const s = ships.find(q => q.id === ship); if (!s || s.dead || s.side !== 'france') return false;
    if (order === 'sail') return command(s, x, y); if (order === 'board') return board(s); if (order === 'land') return land(s); return halt(s);
  }
  const KEYS = ['id', 'kind', 'side', 'type', 'x', 'y', 'facing', 'hp', 'maxHp', 'pace', 'dead', 'sunkAt', 'recentHit'];
  // What a player may know of a ship: of the enemy's what is to be seen of her.
  const view = side => ships.map(s => {
    const v = {}; for (const k of KEYS) if (s[k] !== undefined) v[k] = s[k]; const c = s.cargo, own = s.side === side; v.way = [];
    if (own) { v.job = s.job; v.way = s.way.map(p => ({ x: p.x, y: p.y })); } else { v.job = s.job === 'load' || s.job === 'unload' ? s.job : 'idle'; if (s.way.length) v.way = [{ x: s.x, y: s.y }]; }
    if (c && (own || v.job !== 'idle')) { v.cargo = own ? { reg: c.reg ? { name: c.reg.name } : null, men: c.men.map(u => ({ type: u.type, side: 'france' })) } : { reg: null, men: [] }; if (s.beach) v.beach = { edge: s.beach.edge, in: s.beach.in }; }
    return v;
  });
  function receive(rows) {
    const old = new Map(ships.map(s => [s.id, s]));
    ships = rows.map(r => { const s = old.get(r.id) || { x: r.x, y: r.y, facing: r.facing }, from = { x: s.x, y: s.y, facing: s.facing }; for (const k of Object.keys(s)) delete s[k]; return Object.assign(s, r, { from, seen: { x: r.x, y: r.y, facing: r.facing } }); });
    if (chosen && (chosen.dead || !ships.includes(chosen))) chosen = null;
  }
  // Between two views she glides from the one place to the other.
  function glide(t) { for (const s of ships) if (s.from && s.seen) { const a = s.from, b = s.seen; s.x = a.x + (b.x - a.x) * t; s.y = a.y + (b.y - a.y) * t; s.facing = a.facing + angleTo(a.facing, b.facing) * t; } }
  const owned = () => [...ships, ...passages, ...ships.flatMap(s => s.cargo ? [s.cargo] : [])];

  function shoreTarget(s, range) {
    let best = null, bd = range;
    for (const u of units) { if (u.dead || u.side === s.side || u.routing) continue; const d = dist(u, s) + (u.type === 'worker' ? 90 : 0); if (d < bd) { bd = d; best = u; } }
    if (best) return best;
    for (const b of buildings) { if (b.dead || b.side === s.side || b.type === 'farm') continue; const d = dist(b, s) - 40; if (d < bd) { bd = d; best = b; } }
    return best;
  }
  function gunnery(s, dt) {
    const k = KINDS[s.type]; if (!k.guns) return;
    for (const g of s.volley) if ((g.at -= dt) <= 0 && !g.fired) {
      g.fired = true; if (s.target?.dead) continue;
      const along = (g.i - (k.guns - 1) / 2) * k.half * .24, x = s.x + Math.cos(s.facing) * along + Math.cos(g.side) * 26, y = s.y + Math.sin(s.facing) * along + Math.sin(g.side) * 26, t = s.target; if (!t) continue;
      // Half of them at the mark, the rest about it.
      const mark = t.kind !== 'unit' || g.i % 2 ? t : { kind: 'ground', x: t.x + (Math.random() - .5) * 80, y: t.y + (Math.random() - .5) * 60, dead: false };
      projectiles.push({ x, y, target: mark, side: s.side, source: combatSourceFor(s), damage: k.ball, speed: 330, artillery: true, dead: false }); spawnSmoke(x, y, 9);
    }
    s.volley = s.volley.filter(g => !g.fired); s.reload -= dt; if (s.reload > 0 || s.volley.length) return;
    const t = enemyShip(s.side, s, k.sea) || shoreTarget(s, k.shore); s.target = t; if (!t) { s.reload = .8; return; }
    const to = Math.atan2(t.y - s.y, t.x - s.x), off = angleTo(s.facing, to);
    if (Math.abs(Math.sin(off)) < .5) { if (!s.way.length) s.facing += k.turn * .5 * dt * (Math.abs(off) < Math.PI / 2 ? -Math.sign(off || 1) : Math.sign(off)); return; }
    s.reload = k.reload; stats.broadsides++; const side = s.facing + Math.sign(Math.sin(off)) * Math.PI / 2;
    for (let i = 0; i < k.guns; i++) s.volley.push({ i, side, at: i * .13 + Math.random() * .08 });
  }
  function chase(s) {
    const p = s.prey; if (!p || p.dead) { s.prey = null; s.job = 'idle'; s.way = []; return; }
    if (dist(s, p) < KINDS[s.type].sea * .7) { s.way = []; return; }
    if (!s.way.length || !(s.turned > elapsed)) { s.turned = elapsed + 3; s.way = course(s, p); }
  }

  // ---- every step ----
  function keepAshore() {
    // Nobody walks into the sea: a goal in the water becomes the shore before it, and whoever is wet steps back.
    for (const u of units) {
      if (u.dead) continue;
      if (S.wet(u.targetX, u.targetY)) { const isle = S.islandAt(u.x, u.y, 60) || nearestIsle(u.x, u.y); let x = Math.max(30, Math.min(WORLD.width - 30, u.targetX)), y = Math.max(30, Math.min(WORLD.height - 30, u.targetY)); for (let i = 0; i < 8 && S.inland(x, y) < S.WET + 6; i++) { const g = S.shoreward(x, y); x += g.x * 16; y += g.y * 16; } if (S.inland(x, y) < S.WET || S.islandAt(x, y, 20) !== isle) { const b = beachNear(isle, { x, y }); if (b) { x = b.x; y = b.y; } } u.targetX = x; u.targetY = y; }
      const d = S.inland(u.x, u.y); if (d < S.WET) { const g = S.shoreward(u.x, u.y), k = Math.min(6, S.WET - d); u.x += g.x * k; u.y += g.y * k; }
    }
  }
  function yards(dt) {
    for (const b of buildings) {
      if (b.type !== HARBOUR || b.dead || !b.complete || !b.yard?.length) continue;
      const j = b.yard[0]; j.left -= dt; if (j.left > 0) continue;
      const beach = berth(b); if (!beach) continue; b.yard.shift(); const s = launch(b.side, j.type, beach.anchor.x, beach.anchor.y); s.facing = Math.atan2(beach.in.x, -beach.in.y);
      say(b.side, `${KINDS[j.type].label} te water gelaten.`);
    }
  }
  // Before the head of the jetty (ship-art-v1), further out than off a beach.
  const berth = b => { if (b.berth) return b.berth; const q = beachNear(nearestIsle(b.x, b.y), b); if (!q) return null; let { x, y } = q.anchor; for (let i = 0; i < 12 && S.inland(x, y) > -215; i++) { const g = S.shoreward(x, y); x -= g.x * 10; y -= g.y * 10; } return b.berth = { ...q, anchor: { x, y } }; };
  const step = update;
  update = function updateWithShips(dt, ...rest) {
    const r = step(dt, ...rest); if (gameOver || !(dt > 0)) return r;
    if (ships.length || passages.length) {
      if (passages.length) stepPassages();
      for (const s of ships) {
        if (s.dead) continue; s.recentHit = Math.max(0, (s.recentHit || 0) - dt);
        if (s.job === 'attack') chase(s);
        steer(s, dt);
        if (s.job === 'sail' && !s.way.length) s.job = 'idle';
        else if (s.job === 'carry' && !s.way.length) { s.job = 'unload'; s.clock = 0; s.since = elapsed; }
        else if (s.job === 'load') load(s, dt); else if (s.job === 'unload') unload(s, dt);
        gunnery(s, dt);
        if (s.hp < s.maxHp && s.pace < 4 && atHarbour(s)) s.hp = Math.min(s.maxHp, s.hp + cfg.repair * dt);
      }
      if (ships.some(s => s.dead && elapsed - s.sunkAt > 9)) ships = ships.filter(s => !s.dead || elapsed - s.sunkAt <= 9);
    }
    yards(dt); keepAshore();
    if (chosen && (clock += dt) > .5) { clock = 0; updateHud(); }
    return r;
  };

  // ---- orders ----
  const C = typeof AI_COMMANDER_V1 !== 'undefined' ? AI_COMMANDER_V1 : null, attacking = () => ['ADVANCE', 'ATTACK', 'FLANK'].includes(C?.state);
  // Where an order leads: the island meant and dry ground on it. The British commander points at open water at times: then his target's island is meant.
  function goal(side, x, y, own) {
    let isle = S.islandAt(x, y, 60);
    if (side === 'britain' && !root.__NRTS_HUMAN_BRITAIN__) { if (attacking() && C.target) isle = nearestIsle(C.target.x, C.target.y); else if (!isle) isle = own; }
    isle ||= own; return { ...landNear(x, y, isle), isle };
  }
  const orderOn = orderGroupPathV06, order = (reg, ...a) => orderOn(reg, ...a);
  orderGroupPathV06 = Object.assign(function orderOverSea(reg, x, y, formation = reg?.formation, facing = null, ...rest) {
    const men = reg && !reg.destroyed ? regimentMembers(reg) : []; if (!men.length || !Number.isFinite(x + y)) return orderOn(reg, x, y, formation, facing, ...rest);
    const c = centroid(men), own = nearestIsle(c.x, c.y), g = goal(reg.side, x, y, own), old = passageOf(reg);
    // Held up on the way to the beach it is set going again (stuck-recovery) with that same beach as its goal: the ship still comes.
    if (old && g.isle === own && Math.hypot(x - old.beach.x, y - old.beach.y) < 60) return orderOn(reg, x, y, formation, facing, ...rest);
    if (g.isle === own) { if (old) { if (reg.side === 'britain' && attacking()) return true; cancel(old); } return orderOn(reg, g.x, g.y, formation, facing, ...rest); }
    if (reg.side === 'britain' && !root.__NRTS_HUMAN_BRITAIN__) {
      // Overseas between two attacks: stand where they are. And no crossing without a ship.
      if (['MASS', 'REGROUP'].includes(C?.state) || !afloat('britain').some(s => s.type === 'transport')) return false;
    }
    return book(reg.side, reg, null, { ...g, formation, facing });
  }, orderOn);
  const looseOn = commandLooseFormation, loose = (...a) => looseOn(...a);
  commandLooseFormation = Object.assign(function looseOverSea(group, x, y, mode, ...rest) {
    const men = living(group || []); if (!men.length) return looseOn(group, x, y, mode, ...rest);
    const side = men[0].side, by = new Map(); for (const u of men) { const i = nearestIsle(u.x, u.y); (by.get(i) || by.set(i, []).get(i)).push(u); }
    for (const [own, part] of by) {
      const g = goal(side, x, y, own), old = passageOf(null, part);
      if (g.isle === own) { if (old) cancel(old); looseOn(part, g.x, g.y, mode, ...rest); continue; }
      if (side === 'britain' && !root.__NRTS_HUMAN_BRITAIN__ && (!attacking() || !afloat('britain').some(s => s.type === 'transport') || part.length < 4 && !part.some(u => u.type === 'artillery'))) continue;
      book(side, null, part, { ...g, formation: mode, facing: null });
    }
  }, looseOn);
  const shipAt = (x, y, side) => { let best = null, bd = 1; for (const s of ships) { if (s.dead || side && s.side !== side || s.side !== 'france' && !isVisibleToFrance(s)) continue; const dx = x - s.x, dy = y - s.y, c = Math.cos(s.facing), n = Math.sin(s.facing), a = (dx * c + dy * n) / KINDS[s.type].half, b = (-dx * n + dy * c) / 62, up = Math.hypot(dx / 70, (dy + 110) / 130), d = Math.min(Math.hypot(a, b), up); if (d < bd) { bd = d; best = s; } } return best; };
  function choose(s) { chosen = s; selectedUnits.clear(); selectedBuilding = null; actionSignature = ''; updateHud(true); }
  function command(s, x, y) {
    if (online()) return send(s, 'sail', { x: Math.max(0, Math.min(WORLD.width, x)), y: Math.max(0, Math.min(WORLD.height, y)) });
    const foe = shipAt(x, y, 'britain');
    if (foe && KINDS[s.type].guns) { s.prey = foe; s.job = 'attack'; s.way = []; s.turned = 0; say('france', 'Het fregat zet de achtervolging in.'); return true; }
    if (s.job === 'load' || s.job === 'unload') { say('france', 'Het schip is nog bezig met de sloepen.'); return true; }
    const isle = S.inland(x, y) > -40 ? S.islandAt(x, y, 60) : 0; drop(s); s.prey = null;
    if (isle && s.cargo) { carry(s, { ...landNear(x, y, isle), isle, formation: 'line', facing: null }); say('france', 'Het schip brengt de troepen aan land.'); return true; }
    let p = { x, y }; if (isle) p = beachNear(isle, p, null).anchor; else for (let i = 0; i < 20 && S.inland(p.x, p.y) > -cfg.anchor; i++) { const g = S.shoreward(p.x, p.y); p = { x: p.x - g.x * 10, y: p.y - g.y * 10 }; }
    sail(s, p); say('france', `${KINDS[s.type].label} vaart uit.`); return true;
  }
  // The chosen regiment (or loose men) go aboard this ship and stay there until she is told where to land.
  function board(s) {
    if (s.type !== 'transport' || s.cargo || s.dead) { say('france', s.cargo ? 'Dit schip is al vol.' : 'Een fregat neemt geen troepen mee.'); return false; }
    const reg = selectedRegiments().find(r => r.side === 'france'), men = [...selectedUnits].filter(u => !u.dead && u.side === 'france' && !u.regimentId); if (!reg && !men.length) return false;
    if (online()) return send(s, 'board', {}, reg ? regimentMembers(reg) : men);
    const own = reg ? regimentMembers(reg) : men, c = centroid(own), isle = nearestIsle(c.x, c.y), old = passageOf(reg, own); if (old) cancel(old);
    drop(s); const beach = beachNear(isle, c, s), p = { side: 'france', reg: reg || null, men: reg ? null : men.slice(0, KINDS.transport.hold), to: null, toIsle: 0, beach, ship: s, since: elapsed };
    passages.push(p); if (reg) order(reg, beach.x, beach.y, 'column', null); else loose(men, beach.x, beach.y, 'column');
    sail(s, beach.anchor, 'fetch'); say('france', 'Het schip komt naar het strand om ze aan boord te nemen.'); return true;
  }
  function land(s) {
    if (!s.cargo || s.job === 'load' || s.job === 'unload') return false; if (online()) return send(s, 'land');
    const b = beachNear(nearestIsle(s.x, s.y), s); return !!b && command(s, b.x, b.y);
  }
  function halt(s) { if (!s.way.length || s.job === 'fetch') return false; if (online()) return send(s, 'halt'); s.way = []; s.prey = null; s.job = 'idle'; return true; }
  let touch = false; addEventListener('pointerdown', e => { touch = e.pointerType === 'touch'; }, true);
  const pick = selectPoint;
  selectPoint = function selectPointAtSea(x, y, add) {
    const s = shipAt(x, y, 'france');
    if (s) { if (touch && [...selectedUnits].some(u => !u.dead) && board(s)) return; choose(s); return; }
    // On a phone a tap is the order as well.
    if (touch && chosen && !chosen.dead && !unitAt(x, y, 'france') && !landBuildingAt(x, y, 'france')) { command(chosen, x, y); return; }
    chosen = null; return pick(x, y, add);
  };
  const box = selectBox; selectBox = function selectBoxAshore(...a) { chosen = null; return box(...a); };
  // A finger looks for something of ours under it before it gives an order: a ship counts.
  const landBuildingAt = buildingAt; buildingAt = function buildingOrShipAt(x, y, side = null) { return landBuildingAt(x, y, side) || (touch && side === 'france' && !buildMode ? shipAt(x, y, 'france') : null); };
  function hookMove(name) {
    const base = root[name]; if (typeof base !== 'function' || base.shipsV1) return;
    root[name] = Object.assign(function moveOrSail(x, y, ...rest) {
      if (chosen && !selectedUnits.size) { command(chosen, x, y); return; }
      const s = selectedUnits.size ? shipAt(x, y, 'france') : null; if (s && board(s)) return;
      return base(x, y, ...rest);
    }, base, { shipsV1: true });
  }
  const hooks = () => { hookMove('issueMove'); hookMove('issueMoveWithFacingV06'); }; hooks(); setInterval(hooks, 1000);
  (root.__BUILD_SNAP__ ||= {})[HARBOUR] = (x, y) => site(x, y);
  (root.__BUILD_CHECKS__ ||= []).push((type, x, y, hands) => hands.length && !S.wet(x, y) && nearestIsle(x, y) !== nearestIsle(hands[0].x, hands[0].y) ? 'breng eerst boeren met een schip naar dit eiland' : null);
  const place = placeBuilding;
  placeBuilding = function placeBuildingAshore(type, x, y) {
    const hands = [...selectedUnits].filter(u => !u.dead && u.type === 'worker');
    if (type === HARBOUR) { const q = site(x, y); if (q) { x = q.x; y = q.y; } }
    if (hands.length && !S.wet(x, y) && nearestIsle(x, y) !== nearestIsle(hands[0].x, hands[0].y)) { say('france', 'Breng eerst boeren met een schip naar dit eiland.'); return; }
    return place(type, x, y);
  };

  // ---- the harbour: at the water's edge, wherever that is near the tap ----
  function site(x, y) {
    const isle = S.islandAt(x, y, 160); if (!isle) return null;
    return [...beaches[isle - 1]].filter(b => Math.hypot(b.x - x, b.y - y) < 330).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).map(b => { let p = { x: b.x, y: b.y }; for (let i = 0; i < 8 && S.inland(p.x, p.y) < 80; i++) p = { x: p.x + b.in.x * 8, y: p.y + b.in.y * 8 }; return p; }).find(p => validBuildingSpot(HARBOUR, p.x, p.y)) || null;
  }
  const spot = validBuildingSpot;
  validBuildingSpot = function validSpotByTheSea(type, x, y, ...rest) {
    const d = BUILDINGS[type], land = S.inland(x, y);
    if (type === HARBOUR ? land < 45 || land > 125 : land < Math.hypot(d?.w || 0, d?.h || 0) / 2 + 34) return false;
    return spot(type, x, y, ...rest);
  };
  const find = findBuildLocation;
  findBuildLocation = function findBuildLocationByTheSea(side, type, index = 0) {
    if (type !== HARBOUR) return find(side, type, index);
    const home = buildings.find(b => !b.dead && b.side === side && b.type === 'towncenter'); if (!home) return null;
    const mid = { x: WORLD.width / 2, y: WORLD.height / 2 }, list = [...beaches[nearestIsle(home.x, home.y) - 1]].sort((a, b) => dist(a, home) + dist(a, mid) * .35 - dist(b, home) - dist(b, mid) * .35);
    for (let i = index * 3; i < list.length; i++) { const p = site(list[i].x, list[i].y); if (p) return p; } return null;
  };
  function lay(b, type) {
    const k = KINDS[type]; if (!k || !b || b.type !== HARBOUR || b.dead || !b.complete) return false;
    const n = afloat(b.side).length + buildings.reduce((q, h) => q + (h.side === b.side && !h.dead && h.yard?.length || 0), 0);
    if (n >= cfg.most) { say(b.side, `Meer dan ${cfg.most} schepen kan de vloot niet bemannen.`); return false; }
    if (!canAfford(b.side, k.cost)) { say(b.side, shortageText(k.cost)); return false; }
    pay(b.side, k.cost); (b.yard ||= []).push({ type, left: k.time }); return true;
  }

  // ---- nobody finds the way over the sea on foot ----
  const seek = nearestResource;
  nearestResource = function nearestResourceAshore(type, x, y, ...rest) { const r = seek(type, x, y, ...rest); return r && nearestIsle(r.x, r.y) !== nearestIsle(x, y) ? null : r; };
  const gather = assignGather;
  assignGather = function assignGatherAshore(r, ...rest) { const u = [...selectedUnits].find(q => q.type === 'worker' && !q.dead); if (u && r && nearestIsle(u.x, u.y) !== nearestIsle(r.x, r.y)) return false; return gather(r, ...rest); };

  // ---- men aboard count ----
  const aboard = side => ships.flatMap(s => s.cargo && (!side || s.side === side) ? s.cargo.men : []);
  const used = populationUsed; populationUsed = function populationWithCrews(side) { let n = used(side); for (const u of aboard(side)) n += TYPES[u.type].pop; return n; };
  const eyes = frenchVisionSources, radius = visionRadius;
  frenchVisionSources = function frenchVisionFromShips() { const list = eyes(), own = afloat('france'); return own.length ? [...list, ...own] : list; };
  visionRadius = function visionRadiusFromShip(e) { return e?.kind === 'ship' ? cfg.sight : radius(e); };

  // ---- the British fleet ----
  let plannedAt = 0;
  function fleet() {
    if (root.__NRTS_HUMAN_BRITAIN__ || root.__NRTS_SERVER__ || gameOver || elapsed < plannedAt) return false; plannedAt = elapsed + 2; let saving = false;
    const e = economies.britain, port = buildings.find(b => !b.dead && b.side === 'britain' && b.type === HARBOUR), own = afloat('britain'), yard = port?.yard?.length || 0;
    const barracks = buildings.some(b => !b.dead && b.complete && b.side === 'britain' && b.type === 'barracks');
    if (!port) { if (barracks && e.wood >= BUILDINGS[HARBOUR].cost.wood) { if (aiBuild(HARBOUR)) stats.ai++; } return false; }
    if (port.complete && !yard) {
      const carriers = own.filter(s => s.type === 'transport').length, guns = own.length - carriers, regs = activeRegiments('britain').length;
      if (carriers < Math.min(4, 1 + Math.floor(regs / 2))) { if (!lay(port, 'transport')) saving = carriers < 2 && (e.wood > KINDS.transport.cost.wood * .4 || regs >= 5); } else if (guns < (elapsed > 900 ? 2 : elapsed > 420 ? 1 : 0)) lay(port, 'frigate');
    }
    for (const s of own) {
      if (busy(s)) continue;
      if (s.type === 'transport') { if (s.job === 'idle' && port.complete && dist(s, berth(port).anchor) > 500 && !passages.some(p => p.side === 'britain')) sail(s, berth(port).anchor); continue; }
      if (s.job === 'attack' && s.prey && !s.prey.dead) continue;
      // Not a wreck of her: home for repairs below a third. Else after enemy ships, else with the transports, else before the coast attacked.
      if (s.hp < s.maxHp / 3) { if (s.job === 'idle' && dist(s, berth(port).anchor) > 300) sail(s, berth(port).anchor); continue; }
      const prey = enemyShip('britain', s, 1500), charge = own.find(q => q.job === 'carry');
      if (prey) { s.prey = prey; s.job = 'attack'; s.turned = 0; }
      else if (charge && dist(charge, s) > 420) sail(s, { x: charge.x, y: charge.y });
      else if (s.job === 'idle' && attacking() && C.target) { const b = beachNear(nearestIsle(C.target.x, C.target.y), C.target); if (b && dist(b.anchor, s) > 250 && dist(b, C.target) < 700) sail(s, b.anchor); }
    }
    fetchHome(); return saving;
  }
  // After a landing that failed: between two attacks the ships fetch who is left over there, the men without
  // a regiment and the regiments below half their strength. (They stood on the beach for the rest of the game.)
  let fetchedAt = 0;
  const strays = home => units.filter(u => u.side === 'britain' && !u.dead && !u.regimentId && !u.routing && u.type !== 'worker' && !(elapsed - u.landedAt < 240) && nearestIsle(u.x, u.y) !== home && !passageOf(null, [u]));
  // A ship that has just put her men ashore goes back empty: whoever is left over near by goes with her.
  function takeBack(s) {
    const tc = !root.__NRTS_HUMAN_BRITAIN__ && !root.__NRTS_SERVER__ && aiBritishTC(); if (!tc) return; const home = nearestIsle(tc.x, tc.y), isle = nearestIsle(s.x, s.y); if (isle === home) return;
    const near = strays(home).filter(u => nearestIsle(u.x, u.y) === isle && dist(u, s) < 1500), first = near.sort((a, b) => dist(a, s) - dist(b, s))[0]; if (!first) return;
    const part = near.filter(u => dist(u, first) < 700).slice(0, 12);
    if (book('britain', null, part, { ...landNear(tc.x, tc.y + 260, home), isle: home, formation: 'line', facing: null })) { const p = passageOf(null, part); p.wish = p.ship = s; p.sent = elapsed; sail(s, p.beach.anchor, 'fetch'); stats.fetched++; }
  }
  // And only men on his own island make up his new regiments and gun crews.
  const atHome = list => { const tc = !root.__NRTS_HUMAN_BRITAIN__ && list.length ? aiBritishTC() : null; if (!tc) return list; const home = nearestIsle(tc.x, tc.y); return list.filter(u => nearestIsle(u.x, u.y) === home); };
  const free = freeUnits, bare = uncrewedArtilleryV06;
  freeUnits = function freeUnitsAtHome(side, ...a) { const list = free(side, ...a); return side === 'britain' ? atHome(list) : list; };
  uncrewedArtilleryV06 = function uncrewedAtHome(side, ...a) { const list = bare(side, ...a); return side === 'britain' ? atHome(list) : list; };
  function fetchHome() {
    if (elapsed < fetchedAt - 9) fetchedAt = 0;
    if (elapsed < fetchedAt || attacking()) return; fetchedAt = elapsed + 8;
    const tc = aiBritishTC(); if (!tc) return; const home = nearestIsle(tc.x, tc.y), to = { ...landNear(tc.x, tc.y + 260, home), isle: home, formation: 'line', facing: null };
    let free = afloat('britain').filter(s => s.type === 'transport' && s.job === 'idle' && !s.cargo).length - passages.filter(p => p.side === 'britain' && !p.ship).length;
    const abroad = p => nearestIsle(p.x, p.y) !== home;
    for (const reg of activeRegiments('britain')) {
      if (free <= 0) return; const men = regimentMembers(reg); if (!men.length || men.length > (reg.initialStrength || 26) / 2 || passageOf(reg)) continue;
      if (abroad(centroid(men)) && book('britain', reg, null, to)) { free--; stats.fetched++; }
    }
    const left = strays(home);
    while (left.length && free > 0) {
      const first = left[0], isle = nearestIsle(first.x, first.y), part = left.filter(u => nearestIsle(u.x, u.y) === isle && dist(u, first) < 900).slice(0, 24);
      for (const u of part) left.splice(left.indexOf(u), 1);
      if (book('britain', null, part, to)) { free--; stats.fetched++; }
    }
  }
  const develop = aiDevelop; aiDevelop = function aiDevelopWithFleet(...a) { return fleet() ? undefined : develop(...a); };
  // Every other attack goes for the French island itself, not for one of the posts.
  const strategic = aiStrategicTarget;
  aiStrategicTarget = function aiStrategicTargetOverSea() {
    const t = strategic(); if (t?.kind !== 'control-point' || (root.__AI_PRESSURE_V1__?.stats().waves || 0) % 2 || afloat('britain').filter(s => s.type === 'transport').length < 2) return t;
    const home = buildings.find(b => !b.dead && b.side === 'france' && b.type === 'towncenter') || buildings.find(b => !b.dead && b.side === 'france'); if (!home) return t;
    return { x: home.x, y: home.y, kind: 'towncenter', id: home.id, score: 0 };
  };
  // No attack over the sea before there is a ship for it.
  const chooseState = aiChooseState;
  aiChooseState = function aiChooseStateAtSea(regs) {
    const next = chooseState(regs); if (next !== 'MASS' || C.state === 'MASS') return next;
    const home = aiBritishTC(), t = aiStrategicTarget(); return home && t && nearestIsle(home.x, home.y) !== nearestIsle(t.x, t.y) && !afloat('britain').some(s => s.type === 'transport') ? 'DEFEND' : next;
  };

  const api = Object.freeze({ version: '1.0', kinds: KINDS, config: cfg, HARBOUR, ships: () => ships, passages: () => passages, aboard, drowned: () => drowned, chosen: () => chosen, choose, launch, command, board, lay, course, beachNear, nearestIsle, berth, hurt, site, shipAt, obey, view, receive, glide, owned, stats: () => ({ ...stats }) });
  root.__SHIPS_V1__ = api;
  root.NRTS?.subsystems?.register?.('ships-v1', api, { phase: 'naval', legacyBridge: false, responsibility: 'ships, crossings, harbours and fighting at sea' });

  // ---- buttons and what they show ----
  const price = goodsText;
  const button = (action, show, html, able, title) => {
    let el = actionsEl.querySelector(`[data-action="${action}"]`); if (!show) { el?.remove(); return; }
    if (!el) { el = makeDynamicButton(action, html); delete el.dataset.dynamic; el.title = title; actionsEl.appendChild(el); } el.disabled = !able;
  };
  const actions = renderDynamicActions;
  renderDynamicActions = function renderActionsAtSea(...args) {
    const r = actions.apply(this, args), hands = [...selectedUnits].some(u => !u.dead && u.side === 'france' && u.type === 'worker'), port = selectedBuilding?.type === HARBOUR && selectedBuilding.side === 'france' && selectedBuilding.complete && !selectedBuilding.dead, s = chosen && !chosen.dead ? chosen : null, c = BUILDINGS[HARBOUR].cost;
    button('build-' + HARBOUR, hands, `Haven<br><small>${price(c)}</small>`, canAfford('france', c), 'Aan de kust. Hier bouw je transportschepen en fregatten; schepen worden er hersteld en er gaan twee keer zo snel troepen aan boord.');
    for (const [type, k] of Object.entries(KINDS)) button('train-' + type, port, `${k.label}<br><small>${price(k.cost)}</small>`, canAfford('france', k.cost), type === 'transport' ? 'Brengt een regiment of 44 losse mannen naar een ander eiland.' : 'Zes kanonnen per zijde: tegen schepen en tegen alles wat dicht bij de kust staat.');
    button('ship-land', !!s?.cargo && s.job !== 'load', 'Hier aan land<br><small>dichtstbijzijnde strand</small>', s?.job !== 'unload', 'Zet de troepen op het dichtstbijzijnde strand.');
    button('ship-halt', !!s?.way.length && s.job !== 'fetch', 'Halt', true, 'Voor anker.');
    return r;
  };
  actionsEl.addEventListener('click', e => {
    const el = e.target.closest('button'), a = el?.dataset.action; if (!a || el.disabled) return;
    if (a === 'build-' + HARBOUR) { startBuild(HARBOUR); if (buildMode === HARBOUR) say('france', 'Tik de kust aan: de haven komt aan het water.'); }
    else if (a.startsWith('train-') && KINDS[a.slice(6)]) { if (lay(selectedBuilding, a.slice(6))) say('france', `${KINDS[a.slice(6)].label} op stapel gezet.`); updateHud(true); }
    else if (a === 'ship-land' && chosen) { land(chosen); updateHud(true); }
    else if (a === 'ship-halt' && chosen) { halt(chosen); updateHud(true); }
  });
  const JOBS = { idle: 'ligt voor anker', sail: 'onder zeil', fetch: 'gaat troepen halen', load: 'neemt troepen aan boord', carry: 'brengt troepen over', unload: 'zet troepen aan land', attack: 'valt aan' };
  const hud = updateHud;
  updateHud = function updateHudAtSea(...args) {
    if (chosen && (chosen.dead || selectedUnits.size || selectedBuilding)) chosen = null;
    const r = hud.apply(this, args), b = selectedBuilding;
    if (chosen) {
      const k = KINDS[chosen.type], c = chosen.cargo; setHudText(selectionTitleEl, k.label);
      setSelectionDetails(`${Math.ceil(chosen.hp)}/${chosen.maxHp} HP · ${JOBS[chosen.job]}${c ? ` · aan boord: ${c.reg ? c.reg.name : 'losse mannen'} (${c.men.length})` : k.hold ? ' · leeg: tik met een regiment op dit schip, of stuur het regiment naar een ander eiland' : ''}`);
    } else if (b?.type === HARBOUR && !b.dead && b.complete) {
      const j = b.yard?.[0]; setSelectionDetails(j ? `Op stapel: ${KINDS[j.type].label} · ${Math.floor((1 - j.left / KINDS[j.type].time) * 100)}%${b.yard.length > 1 ? ` · nog ${b.yard.length - 1}` : ''}` : 'Bouw een schip. Stuur daarna een regiment naar een ander eiland: het schip haalt het vanzelf op.');
    }
    return r;
  };
})(window);
