'use strict';
// The general store (open map): grain, iron and berries go to the nearest store of their side,
// no longer to the town hall. Every side starts with one beside its town hall; more of them near
// the fields or a mine save the peasants the walk. A camp's timber goes to its own yard or to a
// store, whichever is nearer. Without any store standing the town hall takes the goods in.
(function installStorehouseV1(root) {
  const cfg = root.NRTS_CONFIG?.storehouse;
  if (!cfg || root.__STOREHOUSE_V1__ || typeof nearestTownCenter !== 'function') return;
  const TYPE = 'storehouse', stats = { founded: 0, aiBuilt: 0 };
  BUILDINGS[TYPE] = { w: cfg.w, h: cfg.h, hp: cfg.hp, label: 'Opslagplaats', cost: { ...cfg.cost } };
  const stores = side => buildings.filter(b => !b.dead && b.type === TYPE && (!side || b.side === side));
  function nearest(side, x, y) {
    let best = null, bd = Infinity;
    for (const b of buildings) {
      if (b.type !== TYPE || b.dead || !b.complete || b.side !== side) continue;
      const d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  const townHall = nearestTownCenter;
  nearestTownCenter = function nearestStore(side, x, y) { return nearest(side, x, y) || townHall(side, x, y); };

  // A free spot beside the town hall, on the side where the food grows.
  function spotFor(side) {
    const home = townHall(side, 0, 0); if (!home) return null;
    const bush = nearestResource('food', home.x, home.y), to = bush ? Math.atan2(bush.y - home.y, bush.x - home.x) : sideDir(side) > 0 ? Math.PI : 0;
    for (let r = cfg.from; r <= cfg.from + 260; r += 40) for (let i = 0; i < 16; i++) {
      const a = to + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 8, x = Math.round(home.x + Math.cos(a) * r), y = Math.round(home.y + Math.sin(a) * r);
      if (Math.min(x, y, WORLD.width - x, WORLD.height - y) > 180 && validBuildingSpot(TYPE, x, y)) return { x, y };
    }
    return null;
  }
  // One for each side at the start of a game (balanced-start.js).
  function found(side) {
    if (stores(side).length) return null;
    const p = spotFor(side), b = p && createBuilding(side, TYPE, p.x, p.y, true); if (b) stats.founded++;
    return b;
  }
  const baseFind = findBuildLocation;
  findBuildLocation = function findBuildLocationWithStore(side, type, index = 0) { return type === TYPE ? spotFor(side) : baseFind(side, type, index); };

  // The computer puts a lost store up again.
  const baseAI = autoAssignAIWorkers;
  autoAssignAIWorkers = function assignAIWithStore(...args) {
    if (!root.__NRTS_SERVER__ && !root.__NRTS_HUMAN_BRITAIN__ && !gameOver) {
      const own = stores('britain'), hands = () => livingUnits('britain').filter(u => u.type === 'worker' && u.task !== 'build' && !u.carry).slice(-2);
      if (!own.length && elapsed > 5 && canAfford('britain', BUILDINGS[TYPE].cost)) {
        const p = spotFor('britain'), w = hands(); if (p && w.length && constructBuilding('britain', TYPE, p.x, p.y, w)) stats.aiBuilt++;
      }
      const open = own.find(b => !b.complete);
      if (open && !units.some(u => !u.dead && u.task === 'build' && u.buildingTarget === open)) for (const u of hands()) Object.assign(u, { task: 'build', buildingTarget: open, targetX: open.x, targetY: open.y });
    }
    return baseAI(...args);
  };
  root.__STOREHOUSE_V1__ = Object.freeze({ version: '1.0', nearest, stores, found, stats: () => ({ ...stats }) });
  if (root.__NRTS_SERVER__) return;

  // ---- building it, and what it shows ----
  function ensureButton() {
    const farm = actionsEl.querySelector('[data-action="build-farm"]');
    let b = actionsEl.querySelector('[data-action="build-storehouse"]');
    if (!farm) { b?.remove(); return; }
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.dataset.action = 'build-storehouse';
      b.innerHTML = `Opslagplaats<br><small>${goodsText(BUILDINGS[TYPE].cost)}</small>`;
      b.title = 'Hier leveren de boeren graan en ijzer af. Bouw er een bij je akkers of mijn: dat scheelt lopen.';
      farm.after(b);
    }
    b.disabled = !canAfford('france', BUILDINGS[TYPE].cost);
  }
  const baseActions = renderDynamicActions;
  renderDynamicActions = function renderActionsWithStore(...args) { const r = baseActions.apply(this, args); ensureButton(); return r; };
  ensureButton();
  actionsEl.addEventListener('click', e => {
    const b = e.target.closest('button[data-action="build-storehouse"]'); if (!b || b.disabled) return;
    startBuild(TYPE);
    if (buildMode === TYPE) statusEl.textContent = 'Plaats de opslagplaats dicht bij je akkers of mijn: de boeren leveren dan daar af.';
  });
  const baseHud = updateHud;
  updateHud = function updateHudWithStore(...args) {
    const r = baseHud.apply(this, args), b = selectedBuilding;
    if (b?.type === TYPE && !b.dead) {
      const e = economies[b.side];
      let bringing = 0; for (const u of units) if (!u.dead && u.side === b.side && u.type === 'worker' && u.carry > 0 && nearest(b.side, u.x, u.y) === b) bringing++;
      setSelectionDetails(b.complete ? `Voorraad: ${Math.floor(e.food)} voedsel · ${Math.floor(e.wood)} hout · ${Math.floor(e.iron)} ijzer · ${bringing} boer${bringing === 1 ? '' : 'en'} met lading` : 'Opslagplaats in aanbouw');
    }
    return r;
  };
})(window);
