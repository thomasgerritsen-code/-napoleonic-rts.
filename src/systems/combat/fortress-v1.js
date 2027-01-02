'use strict';
// ---------- Fortress v1 (open map only, NRTS_CONFIG.fieldworks.fortress) ----------
// A complete bastioned fort placed as one: ramparts of earth behind a stone
// scarp, four bastions with embrasures, a gatehouse, a ditch, a glacis and a yard
// with its buildings. Every stretch of it is an ordinary piece of fieldworks-v1
// (wall, embrasure, gate, walkway, ditch), so cover, breaches, sieges, repair
// and routes through the gate work as they do for a wall the player laid.
// What is new here: the plan, building it, how high the ground is inside it, and
// that men walk round its houses. The pictures: rendering/fortress-art-v1.js.
(function installFortressV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks?.fortress;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortressV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || !root.__FORT_POSTS_V1__ || root.__FORTRESS_V1__) return;
  const PPM = 22.5, say = text => { statusEl.textContent = text; };

  // ---- the plan, by the same numbers as scripts/render-iso-fortress.py ----
  const A = 540, B = 420, G = 120, FL = 72, S = 130, FACE = [52, 52, 52, 62, 0];
  const OUT = 9, DITCH = 78, WAY = 106, GLACIS = 200, PARAPET = 13, DECK = 78, FOOT = 138;
  const UP = 2.7, DEEP = 1.25, CREST = 0.42, CASEMATES = 372;
  // Houses of the yard: middle and half sizes; and where the magazine and the post stand.
  const HOUSES = [[318, -20, 56, 134], [-312, 116, 78, 58], [-318, -128, 76, 48], [-170, 236, 54, 42], [196, 226, 64, 42], [-120, -40, 18, 16]];
  const YARD = { fieldmagazine: [212, -196], fieldpost: [-190, -120] };
  const outline = [];
  const PIECES = (() => {
    const out = [];
    const run = (p, q, lengths, kinds) => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / d, uy = (q[1] - p[1]) / d, rest = d - lengths.reduce((n, v) => n + v, 0);
      let t = 0; outline.push(p);
      lengths.forEach((v, i) => { const n = v || rest; out.push({ x: p[0] + ux * (t + n / 2), y: p[1] + uy * (t + n / 2), angle: Math.atan2(uy, ux), length: n, kind: kinds[i] }); t += n; });
    };
    const guns = ['wall', 'wall', 'wall', 'gun', 'wall'], quarter = (sx, sy) => ({ fx: [sx * (A - G), sy * B], sx: [sx * (A - G), sy * (B + FL)], tip: [sx * (A + S), sy * (B + S)], sy: [sx * (A + FL), sy * (B - G)], fy: [sx * A, sy * (B - G)] });
    const ne = quarter(1, -1), se = quarter(1, 1), sw = quarter(-1, 1), nw = quarter(-1, -1), many = n => Array(n).fill(60), plain = n => Array(n).fill('wall');
    const bastion = (q, first) => {
      const [a, b] = first ? [['fx', 'sx'], ['sy', 'fy']] : [['fy', 'sy'], ['sx', 'fx']];
      run(q[a[0]], q[a[1]], [0], ['flank']); run(q[a[1]], q.tip, [...FACE].reverse(), [...guns].reverse());
      run(q.tip, q[b[0]], FACE, guns); run(q[b[0]], q[b[1]], [0], ['flank']);
    };
    const n = 2 * (A - G) / 60, e = 2 * (B - G) / 60, half = (n - 2) / 2;
    run(nw.fx, ne.fx, many(n), plain(n)); bastion(ne, true);
    run(ne.fy, se.fy, many(e), plain(e)); bastion(se, false);
    run(se.fx, sw.fx, [...many(half), 30, 60, 30, ...many(half)], [...plain(half), 'pier', 'gate', 'pier', ...plain(half)]); bastion(sw, true);
    run(sw.fy, nw.fy, many(e), plain(e)); bastion(nw, false);
    return out.map(Object.freeze);
  })();
  const GATE = PIECES.findIndex(p => p.kind === 'gate'), REACH = { x: A + S + GLACIS, y: B + S + GLACIS };

  // ---- how far a spot lies inside the wall line, and which piece is nearest ----
  const CELL = 10, COLS = Math.ceil(REACH.x * 2 / CELL) + 1, ROWS = Math.ceil(REACH.y * 2 / CELL) + 1;
  let grid = null;
  function survey() {
    const far = new Float32Array(COLS * ROWS), who = new Uint8Array(COLS * ROWS), lines = PIECES.map(p => [p.x, p.y, Math.cos(p.angle), Math.sin(p.angle), p.length / 2]);
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const x = i * CELL - REACH.x, y = j * CELL - REACH.y; let best = Infinity, at = 0, inside = false;
      for (let k = 0; k < lines.length; k++) { const [px, py, c, n, h] = lines[k], u = (x - px) * c + (y - py) * n, w = (y - py) * c - (x - px) * n, over = Math.max(0, Math.abs(u) - h), d = over * over + w * w; if (d < best) { best = d; at = k; } }
      for (let k = 0; k < outline.length; k++) { const [x0, y0] = outline[k], [x1, y1] = outline[(k + 1) % outline.length]; if (y0 > y !== y1 > y && x < (x1 - x0) * (y - y0) / (y1 - y0) + x0) inside = !inside; }
      far[j * COLS + i] = (inside ? 1 : -1) * Math.sqrt(best); who[j * COLS + i] = at;
    }
    return grid = { far, who };
  }
  // Signed distance (inside > 0) at a spot seen from the middle of the yard.
  function inward(x, y) {
    const { far } = grid || survey(), fi = (x + REACH.x) / CELL, fj = (y + REACH.y) / CELL, i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= COLS - 1 || j >= ROWS - 1) return -GLACIS;
    const u = fi - i, v = fj - j, k = j * COLS + i;
    return (far[k] * (1 - u) + far[k + 1] * u) * (1 - v) + (far[k + COLS] * (1 - u) + far[k + COLS + 1] * u) * v;
  }
  const nearest = (x, y) => (grid || survey()).who[Math.max(0, Math.min(ROWS - 1, Math.round((y + REACH.y) / CELL))) * COLS + Math.max(0, Math.min(COLS - 1, Math.round((x + REACH.x) / CELL)))];
  const clamp = v => Math.max(0, Math.min(1, v)), smooth = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * (3 - 2 * t); };

  // ---- the forts that stand, kept from the list of works ----
  let forts = [], seen = -1, lastWork = null;
  function refresh() {
    const works = F.works();
    if (works.length === seen && works.at(-1) === lastWork) return forts;
    seen = works.length; lastWork = works.at(-1) || null;
    const by = new Map();
    for (const s of works) if (s.fortress) {
      let f = by.get(s.fortress); if (!f) by.set(s.fortress, f = { id: s.fortress, x: s.fx, y: s.fy, side: s.side, pieces: [] });
      if (s.slice !== undefined && F.barrier(s)) f.pieces[s.slice] = s;
    }
    return forts = [...by.values()].filter(f => f.pieces.length);
  }
  // Online the pieces of a list come, go and change hands without its length telling: look again when they did.
  let mark = '';
  function renew() {
    const n = new Map(); for (const s of F.works()) if (s.fortress) { const k = s.fortress + s.side; n.set(k, (n.get(k) || 0) + 1); }
    const now = [...n].join('|'); if (now !== mark) { mark = now; seen = -1; } return refresh();
  }
  // How many a side may have; the one at the controls is always 'france' here, also when the server builds for the British player.
  const own = () => refresh().filter(f => f.side === 'france').length;
  const fortAt = (x, y) => { for (const f of refresh()) if (Math.abs(x - f.x) < REACH.x && Math.abs(y - f.y) < REACH.y) return f; return null; };

  // Height in metres of the finished rampart, or of a breach, at a spot of the plan.
  function profile(f, x, y) {
    const d = inward(x, y);
    if (Math.abs(x) < 27 && y > B - 100) return y < B + DITCH + 8 ? 0.05 : 0;     // the road: passage and bridge
    if (d > FOOT || d < -GLACIS) return 0;
    if (d < -DITCH) return CREST * smooth(WAY - 5, WAY + 3, -d) * (1 - smooth(WAY + 6, GLACIS, -d));
    const s = f.pieces[nearest(x, y)], up = s && !s.ruin && (s.complete || s.construction >= 0.5);
    if (s?.ruin) return Math.max(0.05, 1.05 * Math.exp(-(((d - 18) / 42) ** 2))) - (d < -OUT ? DEEP * 0.35 * smooth(-22, -50, d) : 0);
    if (d < -OUT) return -DEEP;
    if (!up) return d < FOOT - 26 ? 0.9 : 0;
    if (y < 0 && Math.abs(x) < CASEMATES && B + y > DECK) return 0;
    return d < DECK ? UP : UP * (1 - (d - DECK) / (FOOT - DECK));
  }
  const heightAt = (x, y) => { const f = forts.length || F.works().length ? fortAt(x, y) : null; return f ? profile(f, x - f.x, y - f.y) * PPM : 0; };
  // The ground under a fort is levelled: its hills fade out towards the glacis.
  function level(x, y, h, natural) {
    for (const f of forts) {
      const dx = x - f.x, dy = y - f.y; if (Math.abs(dx) >= REACH.x || Math.abs(dy) >= REACH.y) continue;
      const w = smooth(-GLACIS + 4, -GLACIS + 72, inward(dx, dy)); if (!w) continue;
      return h + (natural(f.x, f.y) - h) * w;
    }
    return h;
  }

  // ---- placing it ----
  function blocked(x, y) {
    if (own() >= cfg.max) return cfg.max === 1 ? 'er is al een vesting' : `hoogstens ${cfg.max} vestingen`;
    if (x < REACH.x || y < REACH.y || x > WORLD.width - REACH.x || y > WORLD.height - REACH.y) return 'te dicht bij de rand van de kaart';
    for (const p of PIECES) { const c = Math.cos(p.angle), n = Math.sin(p.angle), why = F.blocked(x + p.x + n * DITCH, y + p.y - c * DITCH); if (why) return why; }
    const within = (q, m = 0) => inward(q.x - x, q.y - y) > -DITCH - m;
    if (buildings.some(b => !b.dead && within(b, Math.max(b.w, b.h) / 2))) return 'er staat een gebouw';
    if (resources.some(r => (r.amount ?? 1) > 0 && !r.woodland && within(r, 10))) return 'er ligt een bos, akker of mijn';
    if (F.works().some(s => !s.ruin && within(s, 10))) return 'er staat al een verdedigingswerk';
    for (const v of root.VILLAGE_SCENERY_V4 || []) for (const h of v.houses || []) if (within(h, 40)) return 'er staat een dorp';
    if (typeof riverHitV067 === 'function') for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const hit = riverHitV067(x + i / 4 * REACH.x, y + j / 4 * REACH.y); if (hit && hit.distance < RIVER_NAV_HALF_WIDTH_V067 + 40) return 'er loopt een rivier'; }
    return null;
  }
  function plan(a, b) {
    // Not here? Then as near as it does fit.
    const spot = own() < cfg.max && root.__FREE_SPOT_V1__?.near('fortress', b.x, b.y, cfg.slide, blocked, F.works().length); if (spot) b = spot;
    const pieces = PIECES.map(p => ({ x: b.x + p.x, y: b.y + p.y, angle: p.angle, length: p.length }));
    const problem = blocked(b.x, b.y) || (canAfford('france', cfg.cost) ? null : `niet genoeg grondstoffen, ${F.costText(cfg.cost)} nodig`);
    return { x: b.x, y: b.y, pieces, cost: cfg.cost, name: cfg.label, problem };
  }
  const TYPE = { wall: 'fieldwall', pier: 'fieldwall', gate: 'fieldgate', gun: 'fieldbattery', flank: 'fieldbattery' };
  const strength = s => Math.round((s.type === 'fieldgate' ? cfg.gateHp : cfg.hp * s.length / 60));
  let count = 0;
  function raise(side, x, y, complete = false) {
    const id = `vesting-${++count}`, own = { fortress: id, fx: x, fy: y }, made = [];
    root.__WOODLAND_V1__?.fell(r => inward(r.x - x, r.y - y) > -DITCH - 10);
    PIECES.forEach((p, i) => {
      const s = F.make(side, TYPE[p.kind], x + p.x, y + p.y, p.angle, p.length, complete, { ...own, slice: i, level: 2, inner: 1 });
      s.maxHp = strength(s); s.hp = complete ? s.maxHp : s.maxHp * 0.05; made.push(s);
      F.make(side, 'fieldditch', x + p.x + Math.sin(p.angle) * 35, y + p.y - Math.cos(p.angle) * 35, p.angle, p.length, true, { ...own, outer: -1, front: s.id });
    });
    for (const [type, [dx, dy]] of Object.entries(YARD)) F.make(side, type, x + dx, y + dy, 0, F.config.yard[type === 'fieldpost' ? 'post' : 'magazine'].size, complete, { ...own });
    seen = -1; refresh(); decks(); return made;
  }
  function build(p, workers = F.chosenWorkers()) {
    if (!workers.length || gameOver) return null;
    if (F.online()) return null;             // the server builds; fieldworks-v1 sends it there
    const q = plan(p, p); if (q.problem) { say(`Vesting kan hier niet: ${q.problem}.`); return null; }
    pay('france', cfg.cost); const made = raise('france', q.x, q.y);
    F.assign(workers); updateHud(true); say(`De vesting is uitgezet (${F.costText(cfg.cost)}). Hoe meer boeren, hoe sneller de wallen er staan.`);
    return made;
  }

  // ---- the rampart is a walkway as soon as its wall stands, and falls with it ----
  function decks() {
    const works = F.works(), walks = new Map(); let gone = null;
    for (const s of works) if (s.fortress && s.type === 'fieldwalk') walks.set(s.wall, s);
    for (const f of refresh()) for (const s of f.pieces) {
      if (!s || PIECES[s.slice].kind !== 'wall') continue;
      const deck = walks.get(s.id), up = s.complete && !s.ruin;
      if (up && !deck) { const w = F.config.walk, n = Math.sin(s.angle), c = Math.cos(s.angle); const q = F.make(s.side, 'fieldwalk', s.x - n * w.offset, s.y + c * w.offset, s.angle, s.length, true, { fortress: s.fortress, fx: s.fx, fy: s.fy, depth: w.depth, inner: 1, wall: s.id }); q.height = UP; }
      else if (deck && s.ruin) (gone ||= new Set()).add(deck);
      if (s.ruin || !s.complete) s.maxHp = strength(s);
    }
    if (gone) for (let i = works.length - 1; i >= 0; i--) if (gone.has(works[i])) works.splice(i, 1);
  }
  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithFortress(dt) {
    baseBuildings(dt);
    if (!F.works().length && !forts.length) return;
    if ((clock += dt) < 0.25) return; clock = 0; refresh(); if (forts.length) decks();
  };
  // A march through the yard goes round its houses: no way point lies indoors, and no leg runs through a wall.
  const ROUND = 38, NEAR = 14, within = ([hx, hy, hw, hh], x, y, m) => Math.abs(x - hx) < hw + m && Math.abs(y - hy) < hh + m;
  function crosses([hx, hy, hw, hh], a, b) {
    let from = 0, to = 1;
    for (const [p, d, half] of [[a.x - hx, b.x - a.x, hw + NEAR], [a.y - hy, b.y - a.y, hh + NEAR]]) {
      if (Math.abs(d) < 1e-6) { if (Math.abs(p) >= half) return false; continue; }
      const t = (-half - p) / d, q = (half - p) / d; from = Math.max(from, Math.min(t, q)); to = Math.min(to, Math.max(t, q)); if (from >= to) return false;
    }
    return true;
  }
  function cornersRound(h, a, b) {
    const [hx, hy, hw, hh] = h, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: hx + i * (hw + ROUND), y: hy + j * (hh + ROUND) })), ways = [];
    for (let i = 0; i < 4; i++) { ways.push([c[i]]); ways.push([c[i], c[(i + 1) % 4]]); ways.push([c[i], c[(i + 3) % 4]]); }
    let best = null, least = Infinity;
    for (const way of ways) {
      const line = [a, ...way, b]; let cost = 0;
      for (let i = 1; i < line.length; i++) { cost += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y); for (const o of HOUSES) if (crosses(o, line[i - 1], line[i]) && !within(o, a.x, a.y, NEAR) && !within(o, b.x, b.y, NEAR)) cost += o === h ? 1e4 : 600; }
      if (cost < least) { least = cost; best = way; }
    }
    return least < 1e4 ? best : null;
  }
  function roundHouses(f, start, path) {
    const last = path[path.length - 1], line = [{ x: start.x - f.x, y: start.y - f.y }]; let changed = false;
    for (const p of path) {
      const q = { ...p, x: p.x - f.x, y: p.y - f.y };
      if (p !== last && HOUSES.some(h => within(h, q.x, q.y, NEAR))) { changed = true; continue; }
      for (let n = 0; n < 4; n++) {
        const a = line[line.length - 1], h = HOUSES.filter(o => !within(o, q.x, q.y, 0) && crosses(o, a, q)).sort((m, o) => Math.hypot(m[0] - a.x, m[1] - a.y) - Math.hypot(o[0] - a.x, o[1] - a.y))[0];
        const way = h && cornersRound(h, a, q); if (!way) break; line.push(...way); changed = true;
      }
      line.push(q);
    }
    return changed ? line.slice(1).map(q => ({ ...q, x: q.x + f.x, y: q.y + f.y })) : path;
  }
  // Sent indoors, a gun would be on its way for ever and never lay: it goes to the wall on the side it comes from.
  function beforeDoor(p, from) {
    for (const f of forts) for (const [hx, hy, hw, hh] of HOUSES) {
      const x = p.x - f.x - hx, y = p.y - f.y - hy, w = hw + 30, h = hh + 30; if (Math.abs(x) >= w || Math.abs(y) >= h) continue;
      const dx = from.x - p.x, dy = from.y - p.y, tx = dx ? ((dx > 0 ? w : -w) - x) / dx : Infinity, ty = dy ? ((dy > 0 ? h : -h) - y) / dy : Infinity, t = Math.min(tx, ty);
      return t < 1 ? { ...p, x: p.x + dx * t, y: p.y + dy * t } : null;
    }
    return null;
  }
  const basePath = orderGroupPathV06;
  orderGroupPathV06 = function orderRoundHouses(reg, ...args) {
    const r = basePath(reg, ...args); if (!forts.length || !Array.isArray(reg?.path) || !reg.path.length) return r;
    const start = centroid(regimentMembers(reg)), given = reg.path;
    for (const f of forts) if ([start, ...reg.path].some(p => Math.abs(p.x - f.x) < A && Math.abs(p.y - f.y) < B)) reg.path = roundHouses(f, start, reg.path);
    // A gun holds the first point of the old way as its goal, and that may lie indoors.
    if (groupKindV06(reg) === 'artillery') {
      const last = beforeDoor(reg.path[reg.path.length - 1], reg.path[reg.path.length - 2] || start);
      if (last) { reg.path = [...reg.path.slice(0, -1), last]; reg.finalTarget = { x: last.x, y: last.y }; }
      if (reg.path !== given) { reg.pathIndex = 0; setGroupWaypointV06(reg); }
    }
    return r;
  };
  // Along the wall to the corner that is the shorter way round, for a man or gun whose goal lies behind the house.
  function roundCorner(u, dt, side, way, tx, ty, ox, oy, hw, hh) {
    const [along, goal, half] = side ? [oy, ty, hh + 9] : [ox, tx, hw + 9], ahead = side ? tx - ox : ty - oy;
    if (ahead * way >= -hw * 0.2 || Math.hypot(tx - ox, ty - oy) < 12) return;
    const turn = Math.abs(half - along) + Math.abs(half - goal) <= Math.abs(half + along) + Math.abs(half + goal) ? 1 : -1, step = (u.speed || 40) * dt;
    if (side) u.y += step * turn; else u.x += step * turn;
  }
  // Nobody walks through a house of the yard.
  const baseUnit = updateUnit;
  updateUnit = function updateUnitInFortress(u, dt) {
    const r = baseUnit(u, dt);
    if (!forts.length || u.dead || u.housePost) return r;
    for (const f of forts) {
      const dx = u.x - f.x, dy = u.y - f.y; if (Math.abs(dx) > A - FOOT || Math.abs(dy) > B - DECK) continue;
      for (const [hx, hy, hw, hh] of HOUSES) {
        const ox = dx - hx, oy = dy - hy, ex = hw + 7 - Math.abs(ox), ey = hh + 7 - Math.abs(oy); if (ex <= 0 || ey <= 0) continue;
        const side = ex < ey, way = side ? (ox < 0 ? -1 : 1) : (oy < 0 ? -1 : 1);
        const most = Math.max(3, (u.speed || 40) * dt * 1.6); if (side) u.x += Math.min(ex, most) * way; else u.y += Math.min(ey, most) * way;
        // Sent to a spot indoors: beside the wall will do.
        if (Math.abs(u.targetX - f.x - hx) < hw + 7 && Math.abs(u.targetY - f.y - hy) < hh + 7) { if (side) u.targetX = f.x + hx + (hw + 9) * way; else u.targetY = f.y + hy + (hh + 9) * way; }
        else roundCorner(u, dt, side, way, u.targetX - f.x - hx, u.targetY - f.y - hy, ox, oy, hw, hh);
      }
    }
    return r;
  };
  // Whether a spot of the map lies inside one of its houses.
  const indoors = (x, y) => { for (const f of forts) for (const [hx, hy, hw, hh] of HOUSES) if (Math.abs(x - f.x - hx) < hw + 6 && Math.abs(y - f.y - hy) < hh + 6) return true; return false; };
  const sentries = f => [[0, 0], [-A, -B], [A, -B], [-A, B], [A, B], [0, -B], [0, B]].map(([x, y]) => ({ kind: 'fortress-sentry', side: f.side, x: f.x + x, y: f.y + y }));
  const watch = side => refresh().filter(f => f.side === side && f.pieces.some(s => s.complete && !s.ruin)).flatMap(sentries);
  // Sentries on the ramparts: its owner sees the whole of it and the ground before it.
  if (typeof frenchVisionSources === 'function' && typeof visionRadius === 'function') {
    const eyes = new WeakMap(), sources = frenchVisionSources, radius = visionRadius;
    frenchVisionSources = function frenchVisionFromFortress() {
      const list = sources(); if (!forts.length) return list;
      const more = [];
      for (const f of forts) {
        if (f.side !== 'france' || !f.pieces.some(s => s.complete && !s.ruin)) continue;
        if (!eyes.has(f)) eyes.set(f, sentries(f));
        more.push(...eyes.get(f));
      }
      return more.length ? [...list, ...more] : list;
    };
    visionRadius = function visionRadiusFromFortress(e) { return e?.kind === 'fortress-sentry' ? cfg.sight : radius(e); };
  }
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['fortress', () => count, n => { count = n; seen = -1; refresh(); }]);
  root.NRTS?.events?.on?.('game:reset', () => { forts = []; seen = -1; });

  F.addTool('fortress', { action: 'build-fortress', html: `Vesting<br><small>${F.costText(cfg.cost)}</small>`, cost: cfg.cost, able: () => own() < cfg.max, plan, place: (a, b) => !!build(b),
    title: 'Complete vesting: wallen, vier bastions met schietgaten, poortgebouw, gracht, kazernes en kruitmagazijn. Groot en duur, maar een leger houdt haar lang.',
    hint: 'Tik een plek aan; de vesting schuift naar vrije grond', intro: 'Tik aan waar de vesting moet komen. Past zij daar niet, dan schuift zij naar de dichtstbijzijnde vrije plek. De poort komt aan de onderkant.' });

  const api = Object.freeze({ version: '1.0', config: cfg, pieces: PIECES, gate: GATE, houses: HOUSES, reach: REACH, size: { A, B, G, S, DITCH, GLACIS, FOOT, DECK }, forts: refresh, renew, fortAt, indoors, heightAt, level, inward, watch, plan, build, raise,
    covers: (x, y, margin = GLACIS - 60) => { const f = forts.length ? fortAt(x, y) : null; return !!f && inward(x - f.x, y - f.y) > -margin; } });
  root.__FORTRESS_V1__ = api;
  root.NRTS?.subsystems?.register?.('fortress-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'a complete bastioned fort: plan, building, heights and yard' });
})(window);
