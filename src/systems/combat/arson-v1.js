'use strict';
// ---------- Arson v1 (open map only, NRTS_CONFIG.arson) ----------
// Foot and horse can set the enemy's land on fire. A tap on one of his buildings or cornfields
// sends them to it; enough men beside it for a while, and it burns:
//   - a building burns down by itself unless somebody puts it out. Peasants near by leave their
//     work and come with buckets, but not while enemy soldiers stand at the fire;
//   - a cornfield burns off from the edge where it stands; the field itself remains and grows again;
//   - standing trees (the button "Bos in brand", with trees close by) carry the fire on to their
//     neighbours, down the wind the furthest. Who stands among them is burnt.
// Rain makes lighting slow and puts fires out, snow and wet ground slow them down.
// A regiment of either side that stands undisturbed beside an enemy building does it unasked.
// Musket balls and sabres do little to a house and nothing to a field: that takes fire, or guns.
(function installArsonV1(root) {
  const cfg = root.NRTS_CONFIG?.arson;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installArsonV1(root), { once: true }); return; }
  if (root.__ARSON_V1__ || typeof applyDamage !== 'function' || typeof updateWorker !== 'function') return;
  const TICK = .5, stats = { ordered: 0, lit: 0, saved: 0, burnt: 0, trees: 0, spread: 0 };
  let parties = [], houses = new Set(), trees = new Map(), black = [], clock = 0;
  const online = () => !!root.__ONLINE_MATCH_V1__?.active;
  const say = text => { if (typeof statusEl !== 'undefined' && statusEl) statusEl.textContent = text; };
  const nameOf = b => b.type === 'farm' ? 'de graanakker' : `${/^(Woning|Kazerne|Stal|Schuur|Boerderij|Mijn|Markt|Kerk|Toren|Smederij)/.test(BUILDINGS[b.type]?.label || '') ? 'de' : 'het'} ${(BUILDINGS[b.type]?.label || 'gebouw').toLowerCase()}`;
  const big = s => s[0].toUpperCase() + s.slice(1);
  const canBurn = b => b && !b.dead && b.complete !== false && !cfg.proof.includes(b.type) && !(b.burning > 0);
  const fields = () => root.__FIELD_SITES_V1__;
  // Distance to the walls of a building, or to the edge of a field.
  function gap(b, x, y) {
    const s = b.type === 'farm' && fields()?.of(b); if (s) { for (const r of [0, 20, cfg.reach]) if (fields().inside(s, x, y, r)) return r; return Infinity; }
    return Math.hypot(Math.max(0, Math.abs(x - b.x) - (b.w || 0) / 2), Math.max(0, Math.abs(y - b.y) - (b.h || 0) / 2));
  }
  const sky = () => root.__WEATHER_V1__?.state() || { rain: 0, wetness: 0 };
  const snow = () => root.__SEASONS_V1__?.state?.().snow || 0;
  // 1 on a dry day, less on wet ground or in the snow.
  const dry = () => Math.max(.15, 1 - sky().wetness * .5 - snow() * .4);
  const soldier = u => !u.dead && !u.routing && ['infantry', 'cavalry', 'officer'].includes(u.type);

  // ---- the order ----
  function targetAt(x, y, side) {
    let best = null, bd = 14;
    for (const b of buildings) {
      if (b.side === side || !canBurn(b) || typeof isVisibleToFrance === 'function' && b.side === 'britain' && !isVisibleToFrance(b)) continue;
      const d = gap(b, x, y); if (d < bd || d === 0 && b.type !== 'farm') { bd = d; best = b; if (!d && b.type !== 'farm') break; }
    }
    return best;
  }
  const leave = us => { const gone = new Set(us); for (const p of parties) p.men = p.men.filter(u => !gone.has(u)); parties = parties.filter(p => p.men.length); };
  function send(us, target) {
    leave(us); parties.push({ target, side: us[0].side, men: us.slice(), work: 0 }); stats.ordered++;
  }
  // Where to go: just outside the wall or the edge of the corn, on the side they come from.
  function beside(b, c) {
    const s = b.type === 'farm' && fields()?.of(b), a = Math.atan2(c.y - b.y, c.x - b.x), step = 6; let r = 0;
    if (s) { while (r < 900 && fields().inside(s, b.x + Math.cos(a) * r, b.y + Math.sin(a) * r)) r += step; r += 10; }
    else r = Math.min((b.w || 40) / 2 / Math.max(.01, Math.abs(Math.cos(a))), (b.h || 40) / 2 / Math.max(.01, Math.abs(Math.sin(a)))) + 26;
    return { x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r, a: a + Math.PI };
  }
  let sending = false;
  function order(x, y) {
    if (online() || gameOver || typeof buildMode !== 'undefined' && buildMode) return false;
    const us = [...selectedUnits].filter(u => soldier(u) && u.side === 'france'); if (us.length < cfg.least) return false;
    const b = targetAt(x, y, 'france'); if (!b) return false;
    // An enemy soldier under the finger is what was meant.
    if (units.some(u => !u.dead && u.side !== 'france' && u.type !== 'worker' && Math.hypot(u.x - x, u.y - y) < 22)) return false;
    return burn(us, b);
  }
  function burn(us, b) {
    const c = centroid(us), to = beside(b, c); sending = true;
    try { issueMoveWithFacingV06(to.x, to.y, to.a); } finally { sending = false; }
    send(us, b); say(`Uw soldaten gaan ${nameOf(b)} in brand steken.`); return true;
  }
  function ensureHook() {
    if (typeof issueMove !== 'function' || issueMove.arsonV1) return;
    const base = issueMove, hooked = function issueMoveOrBurn(x, y, ...rest) { if (order(x, y)) return; if (!online()) { leave(selectedUnits); drop(selectedUnits); } return base(x, y, ...rest); };
    Object.assign(hooked, base); hooked.arsonV1 = true; issueMove = hooked;
  }
  ensureHook(); setInterval(ensureHook, 1000);
  const baseFacing = issueMoveWithFacingV06;
  issueMoveWithFacingV06 = Object.assign(function issueFacingLeavesFire(...args) { if (!sending && parties.length) leave(selectedUnits); return baseFacing(...args); }, baseFacing);

  // ---- fire ----
  function ignite(b, strength = cfg.start) {
    if (!canBurn(b)) return false;
    b.burning = strength; b.unburnt = undefined; b.scorched = b.type === 'farm' ? 1 : 0; houses.add(b); stats.lit++;
    if (b.side === 'france') say(`Brand! ${big(nameOf(b))} staat in brand. Boeren in de buurt komen blussen.`);
    else if (typeof isVisibleToFrance !== 'function' || isVisibleToFrance(b)) say(`${big(nameOf(b))} van de vijand staat in brand!`);
    return true;
  }
  const quench = b => { b.burning = 0; houses.delete(b); for (const u of units) if (u.bucket === b.id) u.bucket = null; };
  const foesBy = b => units.some(u => soldier(u) && u.side !== b.side && Math.hypot(u.x - b.x, u.y - b.y) < cfg.guard + Math.max(b.w || 0, b.h || 0) / 2);
  function crew(b) {
    const held = units.filter(u => u.bucket === b.id && !u.dead);
    if (b.type === 'farm' || foesBy(b)) { held.forEach(u => { u.bucket = null; }); return 0; }
    if (held.length < cfg.crew) {
      const near = units.filter(u => u.type === 'worker' && u.side === b.side && !u.dead && !u.routing && !u.bucket && !u.hidden && !((u.noBucketUntil || 0) > elapsed) && Math.hypot(u.x - b.x, u.y - b.y) < cfg.call)
        .sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y)).slice(0, cfg.crew - held.length);
      near.forEach(u => { u.bucket = b.id; held.push(u); });
    }
    return held.filter(u => gap(b, u.x, u.y) < 40).length;
  }
  function burnHouse(b, dt) {
    if (b.dead) { houses.delete(b); stats.burnt++; return; }
    const w = sky(), hands = crew(b);
    b.burning = Math.min(1, b.burning + (cfg.grow * dry() - w.rain * cfg.rain - hands * cfg.bucket) * dt);
    if (b.burning <= 0) { quench(b); stats.saved++; if (b.side === 'france') say(`De brand is geblust: ${nameOf(b)} staat er nog.`); return; }
    if (b.type === 'farm') {
      // Nothing grows in the fire.
      b.cropStock = b.unburnt = Math.max(0, Math.min(b.unburnt ?? Infinity, b.cropStock || 0) - (b.cropCapacity || 240) * cfg.corn * (.4 + b.burning) * dt);
      // Nothing left standing: the field is lost to its owner, and lies black for a while.
      if (b.cropStock <= 0) { quench(b); stats.burnt++; black.push({ id: 'z' + b.id, type: 'farm', side: 'france', x: b.x, y: b.y, w: b.w, h: b.h, complete: true, cropStock: 0, cropCapacity: b.cropCapacity || 240, scorched: 1, at: elapsed }); applyDamage(b, b.hp + 1, 0); }
      return;
    }
    applyDamage(b, b.maxHp * cfg.eat * Math.min(1, 700 / b.maxHp) * b.burning * dt, 0);
    if (b.dead || b.hp <= 0) return;
    // Sparks on a roof close by.
    if (b.burning > .7) for (const o of buildings) {
      if (o === b || o.type === 'farm' || !canBurn(o)) continue;
      const d = Math.hypot(Math.max(0, Math.abs(o.x - b.x) - (o.w + b.w) / 2), Math.max(0, Math.abs(o.y - b.y) - (o.h + b.h) / 2));
      if (d < cfg.leap && Math.random() < cfg.sparks * dry() * (1 - w.rain) * dt && ignite(o)) stats.spread++;
    }
  }
  const standing = r => r?.type === 'wood' && !r.dead && r.amount > 0 && !(r.burning > 0);
  const near = (x, y, reach) => resources.filter(r => standing(r) && Math.hypot(r.x - x, r.y - y) < reach);
  function lightTree(r, blaze) { r.burning = .1; trees.set(r, { since: elapsed, blaze }); blaze.n++; stats.trees++; }
  function lightWood(c) {
    const some = near(c.x, c.y, cfg.wood).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y)).slice(0, 3), blaze = { n: 0 };
    some.forEach(r => lightTree(r, blaze)); return some.length;
  }
  function burnTrees(dt) {
    if (!trees.size) return;
    const w = sky(), wind = root.__MAP_AMBIENT_MOTION_V1__?.currentWind?.() || { x: .7, y: -.3 }, wl = Math.hypot(wind.x, wind.y) || 1, keen = cfg.catch * dry() * (1 - w.rain);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [r, t] of [...trees]) {
      const age = elapsed - t.since;
      if (r.dead) { trees.delete(r); continue; }
      r.burning = Math.min(1, r.burning + (.12 - w.rain * .3) * dt);
      if (r.burning <= 0) { r.burning = 0; trees.delete(r); continue; }
      x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x); y1 = Math.max(y1, r.y);
      if (age > cfg.treeSeconds) { r.amount = 0; r.dead = true; r.burning = 0; r.charred = elapsed; trees.delete(r); continue; }
      if (age > 5 && t.blaze.n < cfg.most && keen > 0) for (const o of near(r.x, r.y, cfg.jump)) {
        const d = Math.hypot(o.x - r.x, o.y - r.y) || 1, along = ((o.x - r.x) * wind.x + (o.y - r.y) * wind.y) / d / wl;
        if (Math.random() < keen * (1 + along * .8) * dt) { lightTree(o, t.blaze); if (t.blaze.n >= cfg.most) break; }
      }
    }
    if (!trees.size) return;
    const hot = [...trees.keys()];
    for (const u of units) {
      if (u.dead || u.x < x0 - 30 || u.x > x1 + 30 || u.y < y0 - 30 || u.y > y1 + 30) continue;
      if (hot.some(r => Math.hypot(r.x - u.x, r.y - u.y) < 28)) applyDamage(u, cfg.heat * dt, 1);
    }
  }

  // ---- the men with the torches ----
  function workOf(p, dt) {
    const b = p.target; p.men = p.men.filter(soldier);
    if (!p.men.length || !canBurn(b)) return false;
    const hands = p.men.filter(u => gap(b, u.x, u.y) <= cfg.reach && !getRegiment(u.regimentId)?.engagementV069?.enemyGroupId).length;
    if (hands >= Math.min(cfg.least, p.men.length)) p.work += Math.min(cfg.hands, hands) * dt * (1 - sky().rain * .7) * dry();
    else if (p.work) p.work = Math.max(0, p.work - dt);
    if (p.work < cfg.work) return true;
    ignite(b); return false;
  }
  // A regiment with nobody to fight and nowhere to go, beside something of the enemy's.
  function idle() {
    for (const reg of regiments) {
      if (reg.destroyed || (reg.kind || 'infantry') === 'artillery' || reg.path?.length || reg.fortPost || reg.housePost || reg.engagementV069?.enemyGroupId || parties.some(p => p.men.some(u => u.regimentId === reg.id))) continue;
      const us = regimentMembers(reg).filter(soldier); if (us.length < cfg.least) continue;
      const c = centroid(us), b = buildings.find(q => q.side !== reg.side && canBurn(q) && gap(q, c.x, c.y) < cfg.beside && us.filter(u => gap(q, u.x, u.y) <= cfg.reach).length >= cfg.least);
      if (b && !units.some(u => soldier(u) && u.side !== reg.side && Math.hypot(u.x - c.x, u.y - c.y) < cfg.guard)) parties.push({ target: b, side: reg.side, men: us, work: 0 });
    }
  }
  const baseDamage = applyDamage;
  applyDamage = function damageToWalls(victim, damage, ...rest) {
    if (victim?.kind === 'building' && victim.complete !== false && !cfg.proof.includes(victim.type) && ['infantry', 'officer', 'cavalry', 'drummer'].includes(combatDamageSource?.type)) damage *= victim.type === 'farm' ? 0 : cfg.musket;
    return baseDamage(victim, damage, ...rest);
  };
  let slow = 0;
  const baseUpdate = update;
  update = function updateFires(dt, ...rest) {
    const r = baseUpdate(dt, ...rest);
    if (online() || gameOver || (clock += dt) < TICK) return r;
    const t = clock; clock = 0;
    if (parties.length) parties = parties.filter(p => workOf(p, t));
    for (const b of [...houses]) burnHouse(b, t);
    burnTrees(t);
    if ((slow += t) >= 2) { slow = 0; idle(); black = black.filter(q => (q.scorched = 1 - (elapsed - q.at) / cfg.black) > 0 && elapsed >= q.at); for (const b of buildings) if (b.scorched > 0 && !(b.burning > 0) && b.type === 'farm') b.scorched = Math.max(0, Math.min(b.scorched, 1.25 - (b.cropStock || 0) / (b.cropCapacity || 240) * 2.5)); }
    return r;
  };
  // A peasant with a bucket: to the fire, and round it while it burns.
  const baseWorker = updateWorker;
  updateWorker = function updateWorkerAtFire(u, dt) {
    if (!u.bucket) return baseWorker(u, dt);
    const b = buildings.find(q => q.id === u.bucket);
    if (!b || b.dead || !(b.burning > 0)) { u.bucket = null; return baseWorker(u, dt); }
    const a = u.id * 2.399963, rx = (b.w || 50) / 2 + 20, ry = (b.h || 50) / 2 + 16;
    moveToward(u, b.x + Math.cos(a) * rx, b.y + Math.sin(a) * ry, dt, TYPES.worker.speed * 1.25);
    if (gap(b, u.x, u.y) < 40) u.facing = Math.atan2(b.y - u.y, b.x - u.x);
  };
  // Who is given other work by the player puts the bucket down.
  const drop = us => { for (const u of us) if (u?.bucket) { u.bucket = null; u.noBucketUntil = elapsed + 25; } };
  root.NRTS?.events?.on?.('command:applied', ({ command }) => { if (command?.unitIds?.length && units.some(u => u.bucket)) { const ids = new Set(command.unitIds); drop(units.filter(u => u.bucket && ids.has(u.id))); } });

  // ---- the button for what the enemy has standing near ----
  // The nearest building or field of his in sight; another one is burnt by a tap on it.
  let found = { at: -9, key: '', b: null };
  const torches = () => { const us = [...selectedUnits].filter(u => soldier(u) && u.side === 'france'); return us.length < cfg.least || online() || gameOver ? null : us; };
  function houseBeside() {
    const us = torches(); if (!us) return null;
    const c = centroid(us), key = `${c.x >> 5},${c.y >> 5}`;
    if (key !== found.key || elapsed - found.at > 1 || elapsed < found.at) {
      let best = null, bd = cfg.see;
      for (const b of buildings) { if (b.side !== 'britain' || Math.abs(b.x - c.x) > bd + 90 || !canBurn(b) || typeof isVisibleToFrance === 'function' && !isVisibleToFrance(b)) continue; const d = Math.hypot(b.x - c.x, b.y - c.y); if (d < bd) { bd = d; best = b; } }
      found = { at: elapsed, key, b: best };
    }
    return found.b && !found.b.dead && !parties.some(p => p.target === found.b && p.men.includes(us[0])) ? found.b : null;
  }
  function burnHouseBeside() { const us = torches(), b = houseBeside(); return !!b && burn(us, b); }
  // ---- the button for a wood ----
  let seen = { at: -9, key: '', n: 0 };
  function woodBeside() {
    const us = [...selectedUnits].filter(u => soldier(u) && u.side === 'france'); if (us.length < cfg.least) return null;
    const c = centroid(us), key = `${c.x >> 4},${c.y >> 4}`;
    if (key !== seen.key || elapsed - seen.at > 2 || elapsed < seen.at) seen = { key, at: elapsed, n: near(c.x, c.y, cfg.wood).length };
    return seen.n >= 3 ? c : null;
  }
  function burnWood() {
    if (online() || gameOver) return false; const c = woodBeside(); if (!c) return false;
    if (sky().rain > .5) { say('In deze regen wil het bos niet branden.'); return false; }
    const n = lightWood(c); seen.at = -9; if (n) say('Het bos staat in brand! Haal uw mannen weg: de wind draagt het vuur verder.'); return n > 0;
  }
  if (typeof renderDynamicActions === 'function') {
    const base = renderDynamicActions;
    renderDynamicActions = function renderArsonAction(...args) {
      const r = base.apply(this, args), can = woodBeside(), near = houseBeside(); let b = actionsEl.querySelector('[data-action="burn-house"]');
      if (!near) b?.remove();
      else {
        if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.action = 'burn-house'; b.innerHTML = 'In brand steken<br><small></small>'; b.title = 'Uw soldaten gaan naar dit gebouw of deze akker en steken het in brand. Een ander doel kiest u door erop te tikken.'; actionsEl.appendChild(b); }
        const text = nameOf(near), small = b.querySelector('small'); if (small && small.textContent !== text) small.textContent = text;
      }
      b = actionsEl.querySelector('[data-action="burn-wood"]');
      if (!can) { b?.remove(); return r; }
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.action = 'burn-wood'; b.innerHTML = 'Bos in brand<br><small>let op de wind</small>'; b.title = 'Steekt de bomen naast uw soldaten in brand. De wind draagt het vuur verder; bij regen dooft het.'; actionsEl.appendChild(b); }
      return r;
    };
  }
  actionsEl.addEventListener('click', e => { if (e.target.closest('button[data-action="burn-house"]') && burnHouseBeside()) actionSignature = ''; });
  actionsEl.addEventListener('click', e => { if (e.target.closest('button[data-action="burn-wood"]') && !online() && burnWood()) actionSignature = ''; });

  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['arson', () => ({ parties, houses, trees, black }), s => { ({ parties, houses, trees, black } = s); }]);
  root.NRTS?.events?.on?.('game:reset', () => { parties = []; houses = new Set(); trees = new Map(); black = []; clock = slow = 0; for (const k of Object.keys(stats)) stats[k] = 0; });
  const api = Object.freeze({ version: '1.0', config: cfg, canBurn, targetAt, order, ignite, lightWood, burnWood, gap, parties: () => parties, burning: () => [...houses], black: () => black, trees: () => [...trees.keys()], stats: () => ({ ...stats }) });
  root.__ARSON_V1__ = api;
  root.NRTS?.subsystems?.register?.('arson-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'setting buildings, cornfields and woods on fire, and putting fires out' });
})(window);
