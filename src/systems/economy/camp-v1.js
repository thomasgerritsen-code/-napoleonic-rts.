'use strict';
// ---------- Tent camp v1 (open map, NRTS_CONFIG.camp) ----------
// A camp of tents to hold a piece of land with, far from the town: a pass, a bridge, a coast.
// It gives room for more men. A peasant brings bread by cart from the nearest store; as long as
// there is bread, the troops in camp eat from it, get their courage back, fill their pouches and
// see to light wounds. With the enemy at the tents nobody rests, and a cart without guard is his
// who reaches it. A camp can be dug in: a redoubt of earth round it, its way in towards home, to
// be built out with the works of a fort. What lies in store stands with the building, so it
// holds online.
(function installCampV1(root) {
  const cfg = root.NRTS_CONFIG?.camp, TYPE = 'camp';
  if (!cfg || root.__CAMP_V1__ || typeof updateBuildings !== 'function') return;
  BUILDINGS[TYPE] = { w: cfg.w, h: cfg.h, hp: cfg.hp, label: 'Tentenkamp', cost: { ...cfg.cost } };
  if (document.readyState !== 'complete') { addEventListener('load', () => install(), { once: true }); return; }
  install();

  function install() {
  if (root.__CAMP_V1__ || !root.__MEDICS_V1__?.step) return;
  const stats = { trips: 0, brought: 0, robbed: 0, eaten: 0 }, fed = new Set();
  const online = () => !!root.__ONLINE_MATCH_V1__?.active, other = side => side === 'france' ? 'britain' : 'france';
  let carts = [], clock = 0;
  const camps = side => buildings.filter(b => b.type === TYPE && !b.dead && (!side || b.side === side));
  const tell = (side, text) => { if (side === 'france' && !root.__NRTS_SERVER__) statusEl.textContent = text; };
  const gate = b => ({ x: b.x, y: b.y + b.h / 2 + 14 });
  const storeFor = c => { const b = nearestTownCenter(c.side, c.x, c.y); return b && { x: b.x, y: b.y + b.h / 2 + 34 }; };

  // ---- the cart: empty to the store, loaded back to the tents ----
  function drive(c, b, dt) {
    const out = c.state === 'out';
    if (c.state === 'wait') { c.moving = false; load(c, b); return; }
    if (!c.goal || elapsed >= c.lookAt) { c.goal = out ? gate(b) : storeFor(c); c.lookAt = elapsed + 5; }
    if (!c.goal) { c.moving = false; return; }
    const there = root.__MEDICS_V1__.step(c, c.goal.x, c.goal.y, dt, cfg.speed), left = Math.hypot(c.x - c.goal.x, c.y - c.goal.y);
    // Through the last few steps between tents and works the sacks are carried.
    if (!there && left > (out ? cfg.reach : 10)) return;
    c.goal = null; c.route = null; c.moving = false;
    if (!out) { c.state = 'wait'; return; }
    b.campFood = Math.min(cfg.keep, (b.campFood || 0) + c.load); stats.brought += c.load; c.load = 0; c.state = 'back';
  }
  function load(c, b) {
    const e = economies[c.side]; if ((b.campFood || 0) > cfg.keep - cfg.load || e.food < cfg.load) return;
    e.food -= cfg.load; c.load = cfg.load; c.state = 'out'; stats.trips++;
  }
  function robbed(c) {
    const near = (side, r) => { for (const u of units) if (u.side === side && !u.dead && !u.routing && u.type !== 'worker' && Math.abs(u.x - c.x) < r && Math.hypot(u.x - c.x, u.y - c.y) < r) return true; return false; };
    if (!c.load || !near(other(c.side), cfg.capture) || near(c.side, cfg.guard)) return;
    economies[other(c.side)].food += c.load; c.gone = elapsed + cfg.replaceSeconds; stats.robbed++;
    tell(c.side, 'De kar met brood voor het tentenkamp is door de vijand geplunderd.'); tell(other(c.side), 'Een vijandelijke broodkar is buitgemaakt.');
  }
  function second(dt) {
    const all = buildings.filter(b => b.type === TYPE && !b.dead && b.complete); fed.clear();
    carts = carts.filter(c => all.some(b => b.id === c.camp) && !(c.gone && elapsed >= c.gone));
    for (const b of all) if (!carts.some(c => c.camp === b.id)) { const g = gate(b); carts.push({ id: 960 + b.id % 1000, camp: b.id, side: b.side, x: g.x, y: g.y, facing: 0, moving: false, state: 'back', load: 0 }); }
    for (const c of carts) if (!c.gone) robbed(c);
    if (!all.length) return;
    const near = all.map(() => []), uneasy = all.map(() => false);
    for (const u of units) {
      if (u.dead || u.type === 'worker') continue;
      for (let i = 0; i < all.length; i++) {
        const b = all[i], dx = u.x - b.x, dy = u.y - b.y; if (Math.abs(dx) > cfg.alarm || Math.abs(dy) > cfg.alarm) continue;
        const d = Math.hypot(dx, dy); if (u.side !== b.side) { if (d < cfg.alarm && !u.routing) uneasy[i] = true; continue; }
        if (d < cfg.radius && !u.routing && !fed.has(u.id)) { near[i].push(u); if (b.campFood > 0) fed.add(u.id); }
      }
    }
    all.forEach((b, i) => {
      b.campMen = near[i].length; b.campAlarm = uneasy[i];
      if (!(b.campFood > 0)) return;
      const eaten = Math.min(b.campFood, near[i].length * (root.NRTS_CONFIG.rations?.foodPerMinute || 0) * dt / 60); b.campFood -= eaten; stats.eaten += eaten;
      if (uneasy[i]) return;
      for (const u of near[i]) {
        if (u.morale < 100) u.morale = Math.min(100, u.morale + cfg.rest * dt);
        const top = u.maxHp * cfg.healTo; if (u.hp < top) u.hp = Math.min(top, u.hp + cfg.heal * dt);
      }
    });
  }
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithCamps(dt) {
    const r = baseBuildings(dt); if (online() || gameOver) return r;
    for (const c of carts) { if (c.gone) continue; const b = buildings.find(q => q.id === c.camp && !q.dead); if (b) drive(c, b, dt); }
    if ((clock += dt) >= 1) { const step = clock; clock = 0; second(step); }
    return r;
  };
  const baseCap = recalcPopCap;
  recalcPopCap = function recalcPopCapWithCamps(side) { baseCap(side); for (const b of buildings) if (b.type === TYPE && !b.dead && b.complete && b.side === side) economies[side].popCap += cfg.pop; };
  const baseSpot = validBuildingSpot;
  validBuildingSpot = function validSpotOrCamp(type, x, y) { return baseSpot(type, x, y) && (type !== TYPE || camps().every(b => Math.hypot(b.x - x, b.y - y) > cfg.apart)); };
  root.NRTS?.events?.on?.('game:reset', () => { carts = []; fed.clear(); clock = 0; });

  // ---- digging it in ----
  const works = b => (root.__FIELDWORKS_V1__?.works() || []).filter(s => s.side === b.side && !s.ruin && Math.abs(s.x - b.x) <= cfg.fort / 2 + 20 && Math.abs(s.y - b.y) <= cfg.fort / 2 + 20 && root.__FIELDWORKS_V1__.barrier(s));
  function hands(b) {
    const free = units.filter(u => !u.dead && u.type === 'worker' && u.side === b.side && u.task !== 'build').sort((p, q) => (p.task ? 1 : 0) - (q.task ? 1 : 0) || Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y));
    return free.slice(0, cfg.diggers);
  }
  // Its back towards home, on the four winds: there the way in is, for men and carts.
  function front(b) {
    const h = nearestTownCenter(b.side, b.x, b.y) || { x: b.x - 100, y: b.y }, turn = Math.round(Math.atan2(b.y - h.y, b.x - h.x) / (Math.PI / 2)) * Math.PI / 2;
    return { x: b.x + Math.cos(turn) * 60, y: b.y + Math.sin(turn) * 60 };
  }
  const plan = b => root.__FORT_EARTH_V1__?.plan('redoubt', { x: b.x, y: b.y }, front(b), [], cfg.fort);
  function digIn(b) {
    if (!b?.complete || b.dead || works(b).length || online()) return 0;
    const men = hands(b); if (!men.length) { tell(b.side, 'Er is geen boer vrij om te graven.'); return 0; }
    return root.__FORT_EARTH_V1__?.build('redoubt', { x: b.x, y: b.y }, front(b), men, cfg.fort) || 0;
  }

  // Pouches fill up here too (army-supply-v1).
  const depots = side => camps(side).filter(b => b.complete && b.campFood > 0 && !b.campAlarm).map(b => ({ x: b.x, y: b.y + b.h / 2 + 30, cx: b.x, cy: b.y, r: cfg.radius }));
  const live = () => carts.filter(c => !c.gone);
  const view = (side, seen) => live().filter(seen).map(c => ({ id: c.id, side: side === 'britain' ? other(c.side) : c.side, x: c.x, y: c.y, facing: c.facing, moving: c.moving }));
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['camp', () => carts, list => { carts = list; }]);
  root.__CAMP_V1__ = Object.freeze({ version: '1.0', config: cfg, camps, carts: live, fed: u => fed.has(u.id), depots, digIn, works, view, receive: list => { carts = list || []; }, stats: () => ({ ...stats }) });
  if (root.__NRTS_SERVER__) return;

  // ---- the buttons, and what the camp shows ----
  const chosen = () => { const b = selectedBuilding; return b && b.type === TYPE && !b.dead && b.complete && b.side === 'france' ? b : null; };
  function buttons() {
    const store = actionsEl.querySelector('[data-action="build-storehouse"]'); let el = actionsEl.querySelector('[data-action="build-camp"]');
    if (!store) el?.remove();
    else {
      if (!el) {
        el = document.createElement('button'); el.type = 'button'; el.dataset.action = 'build-camp'; el.innerHTML = `Tentenkamp<br><small>${cfg.cost.wood} 🪵 · +${cfg.pop} plaatsen</small>`;
        el.title = 'Voor soldaten ver van huis, bij een brug, pas of kust: ze rusten, eten en laden er bij. Een boer brengt het brood met een kar.'; store.after(el);
      }
      el.disabled = !canAfford('france', BUILDINGS[TYPE].cost);
    }
    const b = chosen(); let dig = actionsEl.querySelector('[data-action="camp-fort"]');
    if (!b || works(b).length || !root.__FORT_EARTH_V1__) { dig?.remove(); return; }
    if (!dig) { dig = makeDynamicButton('camp-fort', ''); delete dig.dataset.dynamic; actionsEl.appendChild(dig); }
    const p = plan(b), html = `Veldfort eromheen<br><small>${root.__FIELDWORKS_V1__.costText(p.cost)}</small>`; if (dig.innerHTML !== html) dig.innerHTML = html;
    dig.disabled = !!p.problem; dig.title = p.problem ? `Kan hier niet: ${p.problem}.` : 'Boeren graven een aarden wal rond de tenten, met de ingang naar huis. Daarna bouw je het uit met een gracht, geschut en palissaden.';
  }
  const baseActions = renderDynamicActions;
  renderDynamicActions = function renderActionsWithCamp(...args) { const r = baseActions.apply(this, args); buttons(); return r; };
  actionsEl.addEventListener('click', e => {
    const el = e.target.closest('button[data-action="build-camp"], button[data-action="camp-fort"]'); if (!el || el.disabled) return;
    if (el.dataset.action === 'camp-fort') { digIn(chosen()); updateHud(true); return; }
    startBuild(TYPE); if (buildMode === TYPE) statusEl.textContent = 'Plaats het tentenkamp waar je land wilt verdedigen: bij een brug, een pas of aan de kust.';
  });
  const baseHud = updateHud;
  updateHud = function updateHudWithCamp(...args) {
    const r = baseHud.apply(this, args), b = chosen(); if (!b) return r;
    const food = Math.floor(b.campFood || 0);
    setSelectionDetails(`Brood: ${food} van ${cfg.keep} · ${b.campMen || 0} soldaten in het kamp${b.campAlarm ? ' · alarm: vijand dichtbij, niemand rust!' : food ? ' · ze rusten uit, eten en vullen patronen aan' : ' · geen brood: wacht op de kar uit de opslag'}`); buttons();
    return r;
  };
  }
})(window);
