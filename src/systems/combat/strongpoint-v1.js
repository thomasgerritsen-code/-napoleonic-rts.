'use strict';
// ---------- Strongpoint v1 (open map only, NRTS_CONFIG.strongpoint) ----------
// A village house held as a strongpoint. Foot soldiers sent onto a house go in
// by the door as far as there is room and fire from its walls; the rest of the
// regiment stands ready behind it and fills the gaps. Inside they are well
// covered, better still once loopholes are cut. Against it: it takes time to
// get in, no more men fit than there is wall, ordinary shells and storming
// parties count, and guns shoot the house to pieces, after which nobody can
// use it. Enough enemy foot at the walls breaks the door in and drives the
// garrison out; the regiment that did it takes the house itself. Any other order
// brings them out again.
// Told to, the garrison bars the door and boards the windows: the door holds three
// times as long, but nobody gets in to fill the gaps either, coming out takes a
// while, and every shell knocks part of it down.
// The stone houses in the yard of a fortress serve the same way, as its second
// line: a regiment driven off the ramparts goes there by itself once the enemy
// stands in the yard.
(function installStrongpointV1(root) {
  const cfg = root.NRTS_CONFIG?.strongpoint;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installStrongpointV1(root), { once: true }); return; }
  if (root.__STRONGPOINT_V1__ || !root.VILLAGE_SCENERY_V4) return;
  const houses = root.VILLAGE_SCENERY_V4.flatMap(v => v.houses || []), byId = new Map(houses.map(h => [h.id, h]));
  // Barracks, governor's house, chapel, forge and stores (fortress-v1, `houses`): name, which way the door looks, strength.
  const YARD = [['barracks', -1, 0, 900], ['governor', 0, 1, 800], ['chapel', 1, 0, 700], ['forge', 0, 1, 500], ['stores', 0, 1, 350]], yards = new Map();
  const forts = () => root.__FORTRESS_V1__?.forts() || [];
  function yardOf(f) {
    const key = f.pieces.find(Boolean)?.fortress ?? `${f.x}:${f.y}`; let list = yards.get(key);
    if (!list) yards.set(key, list = YARD.map(([kind, dx, dy, hp], i) => { const [x, y, w, h] = root.__FORTRESS_V1__.houses[i], house = { id: `${key}-${kind}`, kind, x: f.x + x, y: f.y + y, w: (w - 2) * 2 / cfg.scale, h: (h - 2) * 2 / cfg.scale, angle: 0, hp, out: { x: dx, y: dy } }; byId.set(house.id, house); return house; }));
    return list;
  }
  const TALLEST = cfg.tall + Math.ceil(Math.max(0, ...houses.map(h => (h.tall || 0) - cfg.tall)) / 6) * 6;
  const held = new Map();                       // house id -> { id, hp, cut, ruin, side }: only houses that were ever used or hit
  const stats = { orders: 0, entered: 0, left: 0, shells: 0, ruined: 0, fellBack: 0, forced: 0, taken: 0 }, say = text => { statusEl.textContent = text; }, cap = text => text[0].toUpperCase() + text.slice(1);
  const online = () => !!root.__ONLINE_MATCH_V1__?.active;
  const alive = u => !u.dead && !u.routing, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const NAME = { farmhouse: 'de hoeve', barn: 'de schuur', inn: 'de herberg', chapel: 'de kapel', barracks: 'de kazerne', governor: 'het gouverneurshuis', forge: 'de smederij', stores: 'het magazijn', mill: 'de molen', abbey: 'het klooster' }, nameOf = h => NAME[h.kind] || 'het huis';
  // Half length and width of the walls as drawn.
  const half = h => ({ a: h.w * cfg.scale / 2, b: h.h * cfg.scale / 2 });
  const local = (h, x, y) => { const c = Math.cos(h.angle), s = Math.sin(h.angle), dx = x - h.x, dy = y - h.y; return { u: dx * c + dy * s, v: -dx * s + dy * c }; };
  const world = (h, u, v) => { const c = Math.cos(h.angle), s = Math.sin(h.angle); return { x: h.x + u * c - v * s, y: h.y + u * s + v * c }; };
  function houseAt(x, y, room = 0) {
    for (const h of houses) { const far = h.solid ? h.w : 90; if (Math.abs(x - h.x) > far || Math.abs(y - h.y) > far) continue; const q = local(h, x, y), k = half(h); if (Math.abs(q.u) <= k.a + room && Math.abs(q.v) <= k.b + room) return h; }
    for (const f of forts()) if (Math.abs(x - f.x) < 420 && Math.abs(y - f.y) < 320) for (const h of yardOf(f)) { const k = half(h); if (Math.abs(x - h.x) <= k.a + room && Math.abs(y - h.y) <= k.b + room) return h; }
    return null;
  }
  // The house the player points at: as it is drawn, walls and roof, not only the ground it stands on.
  // (The picture rises towards the top of the map; of two houses behind each other the front one is seen.)
  function pointedAt(x, y) {
    if (!root.__ISO_VIEW_V1__?.isOn?.()) return houseAt(x, y);
    for (let up = TALLEST; up > 0; up -= 6) { const h = houseAt(x, y + up, 3); if (h && up <= (h.tall || cfg.tall)) return h; }
    return houseAt(x, y, 3);
  }
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['strongpoints', () => held, m => { forts().forEach(yardOf); held.clear(); for (const [id, s] of m) if (byId.has(id)) held.set(id, s); }]);
  const full = h => h.hp || cfg.hp;
  const stateOf = h => { let s = held.get(h.id); if (!s) held.set(h.id, s = { id: h.id, hp: full(h), cut: 0, ruin: false, side: null }); return s; };
  // The places along the walls, those on the side of the enemy first.
  function slots(h, facing) {
    const { a, b } = half(h), out = [], put = (n, f) => { for (let i = 0; i < n; i++) out.push(f(((i + .5) / n - .5) * 2)); };
    const wide = Math.max(cfg.spacing, 4 * (a + b) / cfg.most), nu = Math.max(2, Math.floor(2 * (a - 5) / wide)), nv = Math.max(1, Math.floor(2 * (b - 8) / wide));
    for (const k of [-1, 1]) { put(nu, t => ({ ...world(h, t * (a - 5), k * (b - 4)), facing: h.angle + k * Math.PI / 2 })); put(nv, t => ({ ...world(h, k * (a - 4), t * (b - 8)), facing: h.angle + (k < 0 ? Math.PI : 0) })); }
    return out.sort((p, q) => Math.cos(q.facing - facing) - Math.cos(p.facing - facing));
  }
  const door = h => { const { a, b } = half(h); if (h.out) return { x: h.x + h.out.x * (a + 11), y: h.y + h.out.y * (b + 11), facing: Math.atan2(h.out.y, h.out.x) }; let side = h.side > 0 ? -1 : 1; if (Number.isFinite(h.accessX)) { const q = local(h, h.accessX, h.accessY); if (Math.abs(q.v) > 1) side = Math.sign(q.v); } return { ...world(h, 0, side * (b + 7)), facing: h.angle + side * Math.PI / 2 }; };
  const inside = h => units.filter(u => !u.dead && u.housePost?.id === h.id);

  // ---- going in ----
  function take(reg, h, facing) {
    const enemy = facing ?? (() => { let best = null, bd = 1400; for (const r of regiments) if (!r.destroyed && r.side !== reg.side) { const c = centroid(regimentMembers(r).filter(alive)), d = dist(c, h); if (d < bd) { bd = d; best = c; } } return best ? Math.atan2(best.y - h.y, best.x - h.x) : reg.side === 'france' ? 0 : Math.PI; })();
    // The reserve stands behind the house, seen from the enemy.
    const back = Math.hypot((h.solid || h).w, (h.solid || h).h) / 2 + 34, way = door(h), want = h.out ? { x: way.x + h.out.x * 26, y: way.y + h.out.y * 26 } : { x: h.x - Math.cos(enemy) * back, y: h.y - Math.sin(enemy) * back }, goal = root.__VILLAGE_NAVIGATION_V7__?.nearestOpenPoint(want, 'infantry') || want;
    if (reg.side === 'france') {
      const keep = [...selectedUnits]; selectedUnits.clear(); for (const u of regimentMembers(reg)) selectedUnits.add(u);
      try { baseMoveFacing(goal.x, goal.y, enemy); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); }
    } else { reg.housePost = null; orderGroupPathV06(reg, goal.x, goal.y, 'line', enemy); }
    const end = reg.path ? reg.finalTarget : { x: reg.targetX, y: reg.targetY };
    reg.housePost = { id: h.id, x: end.x, y: end.y, facing: enemy }; stats.orders++;
  }
  const baseMoveFacing = issueMoveWithFacingV06;
  issueMoveWithFacingV06 = function issueFacingForgetsDriven(...args) { for (const reg of selectedRegiments()) { reg.fortDriven = reg.houseMark = null; calledOff(reg); } return baseMoveFacing(...args); };
  // A house in enemy hands: guns fire at it, foot goes for the door.
  const reach = gun => TYPES.artillery.range * (root.NRTS_CONFIG.troops?.kinds?.[gun.troop]?.range || 1), gunOf = reg => regimentMembers(reg).find(u => u.type === 'artillery' && !u.dead);
  function attack(h, x, y) {
    const regs = selectedRegiments().filter(r => r.side === 'france' && !r.destroyed), guns = regs.filter(r => r.kind === 'artillery' && gunOf(r)), foot = regs.filter(r => (r.kind || 'infantry') === 'infantry'); if (!guns.length && !foot.length) return false;
    guns.forEach((reg, i) => {
      const gun = gunOf(reg), d = dist(gun, h), far = reach(gun) * 0.85; reg.wallMark = null; reg.houseMark = h.id; if (d <= reach(gun) - 40) return;
      const a = Math.atan2(gun.y - h.y, gun.x - h.x), w = (i - (guns.length - 1) / 2) * 70; orderGroupPathV06(reg, h.x + Math.cos(a) * far - Math.sin(a) * w, h.y + Math.sin(a) * far + Math.cos(a) * w, 'line', a + Math.PI);
    });
    const way = door(h);
    foot.forEach((reg, i) => { const px = way.x + Math.cos(way.facing) * i * 34, py = way.y + Math.sin(way.facing) * i * 34; reg.housePost = null; orderGroupPathV06(reg, px, py, 'column', way.facing + Math.PI); raid(reg, h, px, py); });
    say([guns.length && `${guns.length === 1 ? 'Het kanon beschiet' : 'De kanonnen beschieten'} ${nameOf(h)}`, foot.length && `infanterie gaat de deur van ${nameOf(h)} forceren`].filter(Boolean).join(' · ').replace(/^./, c => c.toUpperCase()) + '.');
    const done = new Set([...guns, ...foot].map(r => r.id)), rest = [...selectedUnits].filter(u => !done.has(u.regimentId));
    if (rest.length) { const keep = [...selectedUnits]; selectedUnits.clear(); rest.forEach(u => selectedUnits.add(u)); try { baseMove(x, y); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); } }
    return true;
  }
  // On the way to the door with the bayonet: nobody halts to fire, and close to the house nobody turns back for a fright.
  const raids = new Map();
  function raid(reg, h, x, y) {
    calledOff(reg);
    const modes = new Map(regimentMembers(reg).filter(u => u.type !== 'drummer').map(u => [u, u.attackMode])); for (const u of modes.keys()) u.attackMode = 'bayonet';
    raids.set(reg, { h, modes, x, y, next: elapsed + 2 });
  }
  function calledOff(reg) { const r = raids.get(reg); if (!r) return; raids.delete(reg); for (const [u, mode] of r.modes) if (u.attackMode === 'bayonet') u.attackMode = mode; }
  function press() {
    for (const [reg, r] of raids) {
      if (reg.destroyed) { calledOff(reg); continue; }
      // Nobody left to fight for it: the first regiment there goes in, the others stand by.
      if (!inside(r.h).some(u => u.side !== reg.side)) {
        calledOff(reg); if (held.get(r.h.id)?.ruin || regiments.some(q => q !== reg && !q.destroyed && q.housePost?.id === r.h.id) || dist(centroid(regimentMembers(reg).filter(alive)), r.h) > 320) continue;
        take(reg, r.h); stats.taken++; say(`${cap(nameOf(r.h))} is verlaten: je regiment neemt het in.`); continue;
      }
      // A brush with the enemy on the way does not make them forget the house.
      if (!reg.path && elapsed > r.next && Math.hypot(centroid(regimentMembers(reg)).x - r.x, centroid(regimentMembers(reg)).y - r.y) > 80) { r.next = elapsed + 2; orderGroupPathV06(reg, r.x, r.y, 'column', door(r.h).facing + Math.PI); }
      for (const u of r.modes.keys()) if (!u.dead && !u.routing && u.morale < cfg.force.steady && dist(u, r.h) < cfg.force.from) u.morale = cfg.force.steady;
    }
  }
  const baseHalt = haltSelectedRegiments;
  haltSelectedRegiments = function haltCallsOffStorm(...args) { selectedRegiments().forEach(calledOff); return baseHalt(...args); };
  const baseNearest = nearestEnemyEntity;
  nearestEnemyEntity = function nearestOrInHouse(unit, range) {
    const reg = unit?.type === 'artillery' ? getRegiment(unit.regimentId) : null, h = reg?.houseMark && byId.get(reg.houseMark); if (!h) return baseNearest(unit, range);
    const foes = inside(h).filter(u => u.side !== unit.side); if (!foes.length) { reg.houseMark = null; return baseNearest(unit, range); }
    // On the way there it stops only for an enemy close by.
    const close = baseNearest(unit, Math.min(range, cfg.danger)); if (close) return close;
    return foes.filter(u => dist(u, unit) <= range).sort((a, b) => dist(a, unit) - dist(b, unit))[0] || null;
  };
  // Would a tap here be an order to go at a held house? (A single man in it is no target of his own.)
  const wants = (x, y) => { const h = online() || gameOver || !held.size ? null : pointedAt(x, y); return !!h && inside(h).some(u => u.side !== 'france') && selectedRegiments().some(r => r.side === 'france' && !r.destroyed && ['infantry', 'artillery'].includes(r.kind || 'infantry')); };
  function orderInto(x, y, h = online() || gameOver ? null : pointedAt(x, y)) {
    if (!h || online() || gameOver) return false;
    if (inside(h).some(u => u.side !== 'france')) return attack(h, x, y);
    const regs = selectedRegiments().filter(r => r.side === 'france' && !r.destroyed && (r.kind || 'infantry') === 'infantry'); if (!regs.length) return false;
    // Told once more to go where they are, or on their way: nothing changes.
    if (regs.some(r => r.housePost?.id === h.id && still(r, r.housePost))) { say(`Het regiment houdt ${nameOf(h)} al.`); return true; }
    const s = stateOf(h); if (s.ruin) { say(`Van ${nameOf(h)} staan alleen nog de muren: daar kan niemand meer in.`); return false; }
    take(regs[0], h); say(`Het regiment bezet ${nameOf(h)}. Eenmaal binnen hakken ze schietgaten; met de knop Barricaderen gaat de deur dicht.`);
    const rest = [...selectedUnits].filter(u => u.regimentId !== regs[0].id);
    if (rest.length) { const keep = [...selectedUnits]; selectedUnits.clear(); rest.forEach(u => selectedUnits.add(u)); try { baseMove(x, y); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); } }
    return true;
  }
  let baseMove = null;
  function ensureHook() {
    if (typeof issueMove !== 'function' || issueMove.strongpointV1) return;
    const base = baseMove = issueMove, hooked = function issueMoveIntoHouse(x, y) {
      if (orderInto(x, y)) return; for (const reg of selectedRegiments()) { reg.houseMark = null; calledOff(reg); }
      const r = base(x, y), loose = !online() && !gameOver && !selectedRegiments().length && [...selectedUnits].some(u => u.side === 'france' && u.type === 'infantry'), h = loose && pointedAt(x, y);
      if (h) say(`Losse soldaten kunnen ${nameOf(h)} niet bezetten: maak er eerst een regiment van.`); return r;
    };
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
    // A barred door has to be cleared before they can come out.
    if (s.bar > 0 && !s.ruin && !still(reg, p) && men.some(u => u.housePost && !u.routing)) { p.bar = false; s.bar = Math.max(0, s.bar - dt / cfg.barricade.clear); if (s.bar > 0) { if (reg.side === 'france') say(`Eerst gaat de barricade weg, dan komt het regiment uit ${nameOf(h)}.`); return; } }
    if (s.ruin || !still(reg, p)) { reg.housePost = null; for (const u of men) if (u.housePost) comeOut(u, h); return; }
    if (reg.side !== 'france' && !reg.path) { reg.targetX = p.x; reg.targetY = p.y; }
    const list = p.slots ||= slots(h, p.facing), used = new Set(), way = door(h); let going = 0;
    for (const u of men) if (u.housePost) { if (u.routing) comeOut(u, h); else if (u.housePost.n >= 0) used.add(u.housePost.n); }
    const near = !reg.path || dist(centroid(men), h) < (h.out ? 210 : 120); if (!near) return;
    if (inside(h).some(u => u.side !== reg.side)) return;
    const room = list.length - used.size, muskets = men.filter(u => u.type === 'infantry' && !u.housePost && !u.routing).sort((a, b) => dist(a, way) - dist(b, way));
    for (const u of muskets) {
      if (going >= room || s.bar >= 1) break; going++;
      if (dist(u, way) > 13) { u.targetX = way.x; u.targetY = way.y; continue; }
      if ((p.next ?? 0) > elapsed) continue; p.next = elapsed + cfg.enter;
      const n = list.findIndex((_, i) => !used.has(i)); if (n < 0) break; used.add(n);
      const at = list[n]; u.housePost = { id: h.id, n, x: at.x, y: at.y, facing: at.facing }; u.x = at.x; u.y = at.y; u.facing = at.facing; stats.entered++;
    }
    if (!used.size) return; s.side = reg.side;
    // Officer and drummer go in after them, to the middle of the house.
    if (used.size > 3 && !(s.bar >= 1)) men.filter(u => u.type !== 'infantry' && !u.housePost && !u.routing).forEach(u => {
      if (dist(u, way) > 13) { u.targetX = way.x; u.targetY = way.y; return; }
      const at = world(h, u.type === 'officer' ? 8 : -8, 0); u.housePost = { id: h.id, n: -1, ...at, facing: p.facing }; u.x = at.x; u.y = at.y; stats.entered++;
    });
    // The door first, then the loopholes: they have only so many hands.
    if (p.bar && !(s.bar >= 1)) { s.bar = Math.min(1, (s.bar || 0) + dt / cfg.barricade.seconds * Math.min(1, used.size / 6)); if (s.bar >= 1 && reg.side === 'france') say(`${cap(nameOf(h))} is gebarricadeerd: de deur houdt drie keer zo lang stand.`); return; }
    if (!p.bar && s.bar > 0) s.bar = Math.max(0, s.bar - dt / cfg.barricade.clear);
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
    if (s) { const c = s.cut >= 1 ? cfg.loopholes : cfg.cover; if (victim.housePost.n < 0) damage *= cfg.middle; damage *= c.damage; if (s.bar >= 1) damage *= cfg.barricade.damage; shock = Math.min(cfg.shockMost, shock * c.shock); }
    return baseDamage(victim, damage, shock, ...rest);
  };

  // ---- the guns against it ----
  function batter(h, damage) {
    const s = stateOf(h); if (s.ruin) return; s.hp -= damage; s.hitAt = elapsed; if (s.bar > 0) s.bar = Math.max(0, s.bar - cfg.barricade.shell); if (s.hp > 0) return;
    s.hp = 0; s.ruin = true; s.cut = s.bar = 0; stats.ruined++;
    for (const u of inside(h)) { comeOut(u, h); baseDamage(u, cfg.collapse, 14); }
    if (s.side) say(`${nameOf(h)[0].toUpperCase()}${nameOf(h).slice(1)} staat in brand en stort in!`);
  }
  // ---- the door ----
  // Enemy foot at the walls: with enough of them, and more than hold the house, it gives way in the end.
  function storm(s, dt) {
    const h = byId.get(s.id), men = inside(h); if (!men.length || s.ruin) { s.door = s.bar = 0; return; }
    const side = men[0].side, { a, b } = half(h); let n = 0; const at = new Map();
    for (const u of units) { if (u.side === side || u.dead || u.routing || u.type !== 'infantry' || Math.abs(u.x - h.x) > 220 || Math.abs(u.y - h.y) > 220) continue; const q = local(h, u.x, u.y); if (Math.abs(q.u) < a + cfg.force.reach && Math.abs(q.v) < b + cfg.force.reach) { n++; at.set(u.regimentId, (at.get(u.regimentId) || 0) + 1); } }
    s.door = n < cfg.force.least ? Math.max(0, (s.door || 0) - dt / 30) : (s.door || 0) + dt * Math.min(n, 45) / cfg.force.work * (n > men.length ? 1.5 : 1) / (1 + (s.bar || 0) * (cfg.barricade.work - 1));
    if (s.door < 1) return;
    s.door = s.cut = s.bar = 0; stats.forced++; const regs = new Set(men.map(u => getRegiment(u.regimentId))); for (const r of regs) if (r) r.housePost = null;
    for (const u of men) { comeOut(u, h); baseDamage(u, cfg.force.hurt, cfg.force.shock); }
    // Those who were sent to storm it go in and hold it.
    const first = [...raids].filter(([r, q]) => q.h === h && !r.destroyed).map(([r]) => r).sort((p, q) => (at.get(q.id) || 0) - (at.get(p.id) || 0))[0];
    if (first) { calledOff(first); take(first, h); stats.taken++; }
    say(side === 'france' ? `De vijand heeft de deur van ${nameOf(h)} ingeslagen!` : `De deur van ${nameOf(h)} is ingeslagen!${first ? ' Je regiment neemt het in.' : ' De bezetting wordt naar buiten gedreven.'}`);
  }
  const baseProjectiles = updateProjectiles;
  updateProjectiles = function updateProjectilesAtHouses(dt) {
    if (!held.size) return baseProjectiles(dt);
    const flying = []; for (const p of projectiles) if (p.artillery && !p.dead && p.target?.housePost) flying.push([p, p.target.housePost.id, p.target.x, p.target.y]);
    const r = baseProjectiles(dt);
    for (const [p, id, x, y] of flying) if (p.dead && Math.hypot(p.x - x, p.y - y) < 18) { stats.shells++; batter(byId.get(id), cfg.shell * (root.NRTS_CONFIG?.troops?.kinds?.[p.troop]?.works || 1)); }
    return r;
  };

  // The field commander does not call away a regiment that is on its way into a house or holds one, unless it is broken.
  const baseOrder = orderGroupPathV06;
  orderGroupPathV06 = function orderUnlessInHouse(reg, ...args) {
    if (reg?.housePost && reg.side !== 'france' && !root.__NRTS_HUMAN_BRITAIN__ && !reg.destroyed && !shaken(reg)) return false;
    return baseOrder(reg, ...args);
  };

  // ---- the second line of a fort ----
  const SHAKEN = new Set(['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming']);
  const shaken = reg => SHAKEN.has(root.__BATTLE_COHESION_V1__?.state?.(reg)?.phase);
  // The nearest sound house that nobody holds or is on his way to.
  function fallBack(reg) {
    if (reg.destroyed || reg.housePost || shaken(reg) || (reg.kind || 'infantry') !== 'infantry') return false;
    const men = regimentMembers(reg).filter(alive); if (men.length < 6) return false;
    const c = centroid(men), f = forts().find(q => q.side === reg.side && Math.abs(c.x - q.x) < 420 && Math.abs(c.y - q.y) < 320); if (!f) return false;
    const enemy = centroid(intruders(f)), free = yardOf(f).filter(h => !held.get(h.id)?.ruin && !inside(h).length && !regiments.some(r => !r.destroyed && r.housePost?.id === h.id)).sort((a, b) => dist(a, c) - dist(b, c))[0];
    if (!free) return false; reg.fortLost = reg.fortPost = reg.fortDriven = null; take(reg, free, Number.isFinite(enemy.x) ? Math.atan2(enemy.y - free.y, enemy.x - free.x) : null); stats.fellBack++; return true;
  }
  const intruders = f => units.filter(u => !u.dead && !u.routing && u.side !== f.side && u.type !== 'worker' && Math.abs(u.x - f.x) < 400 && Math.abs(u.y - f.y) < 300 && root.__FORTRESS_V1__.inward(u.x - f.x, u.y - f.y) > 60);
  let look = 0;
  function secondLine(dt) {
    if ((look += dt) < 1.5) return; look = 0;
    for (const f of forts()) {
      const driven = regiments.filter(r => r.side === f.side && r.fortDriven != null && !r.fortPost && !r.destroyed && elapsed - r.fortDriven < cfg.driven); if (!driven.length || intruders(f).length < cfg.intruders) continue;
      for (const reg of driven) if (fallBack(reg) && reg.side === 'france') say(`De vijand staat op de binnenplaats! Een regiment trekt zich terug in ${nameOf(byId.get(reg.housePost.id))}.`);
    }
  }

  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithStrongpoints(dt) {
    baseBuildings(dt); if ((clock += dt) < 0.2) return; const step = clock; clock = 0;
    for (const reg of regiments) if (reg.housePost) hold(reg, step);
    if (raids.size) press();
    for (const s of held.values()) storm(s, step);
    secondLine(step);
    if (held.size) for (const u of units) if (u.housePost && !u.dead && getRegiment(u.regimentId)?.housePost?.id !== u.housePost.id) comeOut(u, byId.get(u.housePost.id));
  };
  // Bar the door of the house a regiment holds, or is on its way to; or clear it again.
  function bar(reg, on = true) { const p = reg?.housePost; if (!p || online()) return false; p.bar = !!on; return true; }
  // The nearest house a regiment could go into: not a ruin, not taken by another of its side.
  function nearestFor(reg) {
    const c = centroid(regimentMembers(reg).filter(alive)); let best = null, bd = cfg.call;
    const all = houses.concat(...forts().filter(f => dist(f, c) < 900).map(yardOf));
    for (const h of all) { const d = dist(h, c); if (d >= bd || held.get(h.id)?.ruin || regiments.some(r => r !== reg && !r.destroyed && r.side === reg.side && r.housePost?.id === h.id)) continue; bd = d; best = h; }
    return best;
  }
  // Houses knocked about, for the smoke and flames: as buildings, with hit points.
  // A ruin burns for a while, then only smokes.
  const burning = () => { const out = []; for (const s of held.values()) if (s.hp < full(byId.get(s.id)) * .6) { const h = byId.get(s.id), k = h.out ? 1.5 : 1.2; out.push({ id: h.x | 0, x: h.x, y: h.y, w: h.w * k, h: h.out ? h.w * k : h.h * k, side: null, maxHp: full(h), hp: s.ruin ? elapsed - s.hitAt < cfg.burn ? 1 : full(h) * .45 : s.hp }); } return out; };
  const clear = () => { held.clear(); yards.clear(); raids.clear(); for (const id of byId.keys()) if (!houses.some(h => h.id === id)) byId.delete(id); clock = 0; };
  if (typeof resetGame === 'function') { const base = resetGame; resetGame = function resetGameClearingHouses(...args) { clear(); return base(...args); }; }

  const api = Object.freeze({ version: '1.0', config: cfg, houses, yard: yardOf, find: id => byId.get(id) || null, fallBack, burning, houseAt, pointedAt, nearestFor, bar, nameOf, take, orderInto, batter, door, slots, wants, inside, half, world,
    state: h => held.get(h.id) || null, held: () => held, stats: () => ({ ...stats, inside: units.filter(u => u.housePost && !u.dead).length }) });
  root.__STRONGPOINT_V1__ = api;
  root.NRTS?.subsystems?.register?.('strongpoint-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'village houses held as strongpoints: garrison, loopholes, battering' });
})(window);
