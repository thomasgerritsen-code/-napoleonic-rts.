'use strict';
// ---------- Strongpoint v1 (open map only, NRTS_CONFIG.strongpoint) ----------
// A village house held as a strongpoint. Foot soldiers sent onto a house go in
// by the door as far as there is room and fire from its walls; the rest of the
// regiment stands ready behind it and fills the gaps. Inside they are well
// covered, better still once loopholes are cut. Against it: it takes time to
// get in, no more men fit than there is wall, ordinary shells and storming
// parties count, and guns shoot the house to pieces, after which nobody can
// use it. Any other order brings them out again.
(function installStrongpointV1(root) {
  const cfg = root.NRTS_CONFIG?.strongpoint;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installStrongpointV1(root), { once: true }); return; }
  if (root.__STRONGPOINT_V1__ || !root.VILLAGE_SCENERY_V4) return;
  const houses = root.VILLAGE_SCENERY_V4.flatMap(v => v.houses || []), byId = new Map(houses.map(h => [h.id, h]));
  const held = new Map();                       // house id -> { id, hp, cut, ruin, side }: only houses that were ever used or hit
  const stats = { orders: 0, entered: 0, left: 0, shells: 0, ruined: 0 }, say = text => { statusEl.textContent = text; };
  const online = () => !!root.__ONLINE_MATCH_V1__?.active;
  const alive = u => !u.dead && !u.routing, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const NAME = { farmhouse: 'de hoeve', barn: 'de schuur', inn: 'de herberg', chapel: 'de kapel' }, nameOf = h => NAME[h.kind] || 'het huis';
  // Half length and width of the walls as drawn.
  const half = h => ({ a: h.w * cfg.scale / 2, b: h.h * cfg.scale / 2 });
  const local = (h, x, y) => { const c = Math.cos(h.angle), s = Math.sin(h.angle), dx = x - h.x, dy = y - h.y; return { u: dx * c + dy * s, v: -dx * s + dy * c }; };
  const world = (h, u, v) => { const c = Math.cos(h.angle), s = Math.sin(h.angle); return { x: h.x + u * c - v * s, y: h.y + u * s + v * c }; };
  function houseAt(x, y, room = 0) {
    for (const h of houses) { if (Math.abs(x - h.x) > 90 || Math.abs(y - h.y) > 90) continue; const q = local(h, x, y), k = half(h); if (Math.abs(q.u) <= k.a + room && Math.abs(q.v) <= k.b + room) return h; }
    return null;
  }
  const stateOf = h => { let s = held.get(h.id); if (!s) held.set(h.id, s = { id: h.id, hp: cfg.hp, cut: 0, ruin: false, side: null }); return s; };
  // The places along the walls, those on the side of the enemy first.
  function slots(h, facing) {
    const { a, b } = half(h), out = [], put = (n, f) => { for (let i = 0; i < n; i++) out.push(f(((i + .5) / n - .5) * 2)); };
    const nu = Math.max(2, Math.floor(2 * (a - 5) / cfg.spacing)), nv = Math.max(1, Math.floor(2 * (b - 8) / cfg.spacing));
    for (const k of [-1, 1]) { put(nu, t => ({ ...world(h, t * (a - 5), k * (b - 4)), facing: h.angle + k * Math.PI / 2 })); put(nv, t => ({ ...world(h, k * (a - 4), t * (b - 8)), facing: h.angle + (k < 0 ? Math.PI : 0) })); }
    return out.sort((p, q) => Math.cos(q.facing - facing) - Math.cos(p.facing - facing));
  }
  const door = h => { const { b } = half(h); let side = h.side > 0 ? -1 : 1; if (Number.isFinite(h.accessX)) { const q = local(h, h.accessX, h.accessY); if (Math.abs(q.v) > 1) side = Math.sign(q.v); } return { ...world(h, 0, side * (b + 7)), facing: h.angle + side * Math.PI / 2 }; };
  const inside = h => units.filter(u => !u.dead && u.housePost?.id === h.id);

  // ---- going in ----
  function take(reg, h, facing) {
    const enemy = facing ?? (() => { let best = null, bd = 1400; for (const r of regiments) if (!r.destroyed && r.side !== reg.side) { const c = centroid(regimentMembers(r).filter(alive)), d = dist(c, h); if (d < bd) { bd = d; best = c; } } return best ? Math.atan2(best.y - h.y, best.x - h.x) : reg.side === 'france' ? 0 : Math.PI; })();
    // The reserve stands behind the house, seen from the enemy.
    const back = Math.hypot(h.w, h.h) / 2 + 34, want = { x: h.x - Math.cos(enemy) * back, y: h.y - Math.sin(enemy) * back }, goal = root.__VILLAGE_NAVIGATION_V7__?.nearestOpenPoint(want, 'infantry') || want;
    if (reg.side === 'france') {
      const keep = [...selectedUnits]; selectedUnits.clear(); for (const u of regimentMembers(reg)) selectedUnits.add(u);
      try { baseMoveFacing(goal.x, goal.y, enemy); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); }
    } else orderGroupPathV06(reg, goal.x, goal.y, 'line', enemy);
    const end = reg.path ? reg.finalTarget : { x: reg.targetX, y: reg.targetY };
    reg.housePost = { id: h.id, x: end.x, y: end.y, facing: enemy }; stats.orders++;
  }
  const baseMoveFacing = issueMoveWithFacingV06;
  function orderInto(x, y) {
    if (online() || gameOver) return false;
    const h = houseAt(x, y); if (!h) return false;
    const regs = selectedRegiments().filter(r => r.side === 'france' && !r.destroyed && (r.kind || 'infantry') === 'infantry'); if (!regs.length) return false;
    const s = stateOf(h); if (s.ruin) { say(`Van ${nameOf(h)} staan alleen nog de muren: daar kan niemand meer in.`); return false; }
    if (inside(h).some(u => u.side !== 'france')) return false;              // held by the enemy: an ordinary advance, storm it
    take(regs[0], h); say(`Het regiment bezet ${nameOf(h)}. Eenmaal binnen hakken ze schietgaten.`);
    const rest = [...selectedUnits].filter(u => u.regimentId !== regs[0].id);
    if (rest.length) { const keep = [...selectedUnits]; selectedUnits.clear(); rest.forEach(u => selectedUnits.add(u)); try { baseMove(x, y); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); } }
    return true;
  }
  let baseMove = null;
  function ensureHook() {
    if (typeof issueMove !== 'function' || issueMove.strongpointV1) return;
    const base = baseMove = issueMove, hooked = function issueMoveIntoHouse(x, y) { if (orderInto(x, y)) return; return base(x, y); };
    Object.assign(hooked, base); hooked.strongpointV1 = true; issueMove = hooked;
  }
  ensureHook(); setInterval(ensureHook, 1000);

  function comeOut(u, h) {
    const p = h && root.__VILLAGE_NAVIGATION_V7__?.resolveUnitPoint({ x: u.x, y: u.y }).point; u.housePost = null; stats.left++;
    if (p) { u.x = p.x; u.y = p.y; }
  }
  // Another order, or driven off: the goal is no longer the place behind the house.
  function still(reg, p) {
    const goal = reg.path ? reg.finalTarget : { x: reg.targetX, y: reg.targetY };
    return !reg.destroyed && reg.formation !== 'square' && (!goal || dist(goal, p) < 3);
  }
  function hold(reg, dt) {
    const p = reg.housePost, h = byId.get(p.id), s = stateOf(h), men = regimentMembers(reg).filter(u => !u.dead);
    if (s.ruin || !still(reg, p)) { reg.housePost = null; for (const u of men) if (u.housePost) comeOut(u, h); return; }
    if (reg.side !== 'france' && !reg.path) { reg.targetX = p.x; reg.targetY = p.y; }
    const list = p.slots ||= slots(h, p.facing), used = new Set(), way = door(h); let going = 0;
    for (const u of men) if (u.housePost) { if (u.routing) comeOut(u, h); else if (u.housePost.n >= 0) used.add(u.housePost.n); }
    const near = !reg.path || dist(centroid(men), h) < 120; if (!near) return;
    if (inside(h).some(u => u.side !== reg.side)) return;
    const room = list.length - used.size, muskets = men.filter(u => u.type === 'infantry' && !u.housePost && !u.routing).sort((a, b) => dist(a, way) - dist(b, way));
    for (const u of muskets) {
      if (going >= room) break; going++;
      if (dist(u, way) > 13) { u.targetX = way.x; u.targetY = way.y; continue; }
      if ((p.next ?? 0) > elapsed) continue; p.next = elapsed + cfg.enter;
      const n = list.findIndex((_, i) => !used.has(i)); if (n < 0) break; used.add(n);
      const at = list[n]; u.housePost = { id: h.id, n, x: at.x, y: at.y, facing: at.facing }; u.x = at.x; u.y = at.y; u.facing = at.facing; stats.entered++;
    }
    if (!used.size) return; s.side = reg.side;
    // Officer and drummer go in after them, to the middle of the house.
    if (used.size > 3) men.filter(u => u.type !== 'infantry' && !u.housePost && !u.routing).forEach(u => {
      if (dist(u, way) > 13) { u.targetX = way.x; u.targetY = way.y; return; }
      const at = world(h, u.type === 'officer' ? 8 : -8, 0); u.housePost = { id: h.id, n: -1, ...at, facing: p.facing }; u.x = at.x; u.y = at.y; stats.entered++;
    });
    if (s.cut < 1) { s.cut = Math.min(1, s.cut + dt / cfg.cutSeconds * Math.min(1, used.size / 6)); if (s.cut >= 1 && reg.side === 'france') say(`De schietgaten in ${nameOf(h)} zijn klaar.`); }
  }

  // ---- inside ----
  // He stays at his place in the wall and does the rest as ever: seek, load, fire.
  const baseUnit = updateUnit;
  updateUnit = function updateUnitInHouse(u, dt) {
    const p = u.housePost; if (!p || u.dead) return baseUnit(u, dt);
    u.x = u.targetX = p.x; u.y = u.targetY = p.y; const r = baseUnit(u, dt);
    if (u.housePost && !u.routing) { u.x = u.targetX = p.x; u.y = u.targetY = p.y; u.morale = Math.min(100, u.morale + cfg.steady * dt); }
    return r;
  };
  const baseDamage = applyDamage;
  applyDamage = function applyDamageInHouse(victim, damage, shock = 8, ...rest) {
    const s = victim?.housePost && !root.__GRENADE_BLAST__ ? held.get(victim.housePost.id) : null;
    if (s) { const c = s.cut >= 1 ? cfg.loopholes : cfg.cover; if (victim.housePost.n < 0) damage *= cfg.middle; damage *= c.damage; shock = Math.min(cfg.shockMost, shock * c.shock); }
    return baseDamage(victim, damage, shock, ...rest);
  };

  // ---- the guns against it ----
  function batter(h, damage) {
    const s = stateOf(h); if (s.ruin) return; s.hp -= damage; s.hitAt = elapsed; if (s.hp > 0) return;
    s.hp = 0; s.ruin = true; s.cut = 0; stats.ruined++;
    for (const u of inside(h)) { comeOut(u, h); baseDamage(u, cfg.collapse, 14); }
    if (s.side) say(`${nameOf(h)[0].toUpperCase()}${nameOf(h).slice(1)} staat in brand en stort in!`);
  }
  const baseProjectiles = updateProjectiles;
  updateProjectiles = function updateProjectilesAtHouses(dt) {
    if (!held.size) return baseProjectiles(dt);
    const flying = []; for (const p of projectiles) if (p.artillery && !p.dead && p.target?.housePost) flying.push([p, p.target.housePost.id, p.target.x, p.target.y]);
    const r = baseProjectiles(dt);
    for (const [p, id, x, y] of flying) if (p.dead && Math.hypot(p.x - x, p.y - y) < 18) { stats.shells++; batter(byId.get(id), cfg.shell * (root.NRTS_CONFIG?.troops?.kinds?.[p.troop]?.works || 1)); }
    return r;
  };

  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithStrongpoints(dt) {
    baseBuildings(dt); if ((clock += dt) < 0.2) return; const step = clock; clock = 0;
    for (const reg of regiments) if (reg.housePost) hold(reg, step);
    if (held.size) for (const u of units) if (u.housePost && !u.dead && getRegiment(u.regimentId)?.housePost?.id !== u.housePost.id) comeOut(u, byId.get(u.housePost.id));
  };
  // Houses knocked about, for the smoke and flames: as buildings, with hit points.
  // A ruin burns for a while, then only smokes.
  const burning = () => { const out = []; for (const s of held.values()) if (s.hp < cfg.hp * .6) { const h = byId.get(s.id); out.push({ id: h.x | 0, x: h.x, y: h.y, w: h.w * 1.2, h: h.h * 1.2, side: null, maxHp: cfg.hp, hp: s.ruin ? elapsed - s.hitAt < cfg.burn ? 1 : cfg.hp * .45 : s.hp }); } return out; };
  const clear = () => { held.clear(); clock = 0; };
  if (typeof resetGame === 'function') { const base = resetGame; resetGame = function resetGameClearingHouses(...args) { clear(); return base(...args); }; }

  const api = Object.freeze({ version: '1.0', config: cfg, houses, burning, houseAt, take, orderInto, batter, door, slots, inside, half, world,
    state: h => held.get(h.id) || null, held: () => held, stats: () => ({ ...stats, inside: units.filter(u => u.housePost && !u.dead).length }) });
  root.__STRONGPOINT_V1__ = api;
  root.NRTS?.subsystems?.register?.('strongpoint-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'village houses held as strongpoints: garrison, loopholes, battering' });
})(window);
