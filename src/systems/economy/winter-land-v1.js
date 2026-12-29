'use strict';
// The land through the year (open map): the corn comes up slowly in spring, well in summer and
// best at harvest time. While snow lies no corn grows and no bush bears, for both
// sides. The peasants bring in what they carry, cut wood for as long as it lasts and go back
// to their own field or bush in spring; without a camp in reach they wait at home.
(function installWinterLand(root) {
  if (!root.NRTS_CONFIG?.seasons || !root.NRTS_CONFIG?.economy) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installWinterLand(root), { once: true }); return; }
  if (root.__WINTER_LAND_V1__ || !root.__SEASONS_V1__ || !root.__FARMING_V314__) return;
  const SNOW = .5, WAIT = 130, farms = root.__FARMING_V314__;
  const stats = { toWood: 0, waiting: 0, back: 0 };
  const barren = () => root.__SEASONS_V1__.state().snow > SNOW;
  // How fast the corn comes up: slowly in spring, well in summer, best at harvest time.
  const PACE = { spring: .8, summer: 1.1, autumn: 1.5, winter: 0 };
  function growth() {
    if (barren()) return 0;
    const s = root.__SEASONS_V1__.state(); return PACE[s.key] * (1 - s.blend) + PACE[s.next] * s.blend;
  }
  const onLand = u => u.task === 'farm' || (u.task === 'gather' && u.resourceTarget?.type === 'food');

  const baseNearest = nearestResource;
  nearestResource = function nearestInSeason(type, ...rest) { return type === 'food' && barren() ? null : baseNearest(type, ...rest); };
  const baseGather = assignGather;
  assignGather = function gatherInSeason(r) {
    if (r?.type !== 'food' || !barren()) return baseGather(r);
    statusEl.textContent = 'In de winter hangen er geen bessen aan de struiken.'; return false;
  };

  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsInSeason(dt) {
    const corn = buildings.filter(b => b.type === 'farm' && !b.dead && b.complete && Number.isFinite(b.cropStock)).map(b => [b, b.cropStock]);
    const r = baseBuildings(dt), pace = growth();
    if (pace !== 1) for (const [b, stock] of corn) if (b.cropStock > stock || pace > 1) b.cropStock = Math.min(b.cropCapacity || Infinity, stock + (b.cropStock - stock) * pace);
    return r;
  };

  function rest(u, dt) {
    const home = nearestTownCenter(u.side, u.x, u.y); if (!home) return;
    if (Math.hypot(home.x - u.x, home.y - u.y) > WAIT + home.w / 2) moveToward(u, home.x, home.y, dt);
  }
  function backToLand(u) {
    if (u.carry > 0) return;      // first brings in his wood
    const farm = u.winterFarm, bush = u.winterBush; u.winterFarm = u.winterBush = null;
    if (u.task && !(u.task === 'gather' && u.resourceTarget?.type === 'wood')) return;      // given other work meanwhile
    const field = farm && farms.getFarm(farm), r = bush && resources.find(q => q.id === bush && !q.dead && q.amount > 0);
    if (field ? farms.assignWorker(u, field) : r ? (assignWorkerToResource(u, r), true) : false) stats.back++;
  }
  const baseWorker = updateWorker;
  updateWorker = function updateWorkerInSeason(u, dt) {
    if (!barren()) { if (u.winterFarm || u.winterBush) backToLand(u); return baseWorker(u, dt); }
    if (!onLand(u)) return baseWorker(u, dt);
    if (u.carry > 0) { if (u.task === 'farm') u.task = 'farm-deliver'; else { u.returnResource = u.resourceTarget; u.task = 'return'; } return baseWorker(u, dt); }
    // Asks for wood once in a while, not every step.
    if (!(u.winterAskAt > elapsed)) {
      u.winterAskAt = elapsed + 4;
      const farm = u.task === 'farm' ? u.farmId : null, bush = farm ? null : u.resourceTarget.id;
      const larder = root.__LARDER_V1__?.placeFor(u);
      if (larder && root.__LARDER_V1__.assign(u, larder) || root.__HOUSEHOLD_V1__?.sendToWork(u, 'wood')) { u.winterFarm = farm; u.winterBush = bush; stats.toWood++; return; }
      stats.waiting++;
    }
    rest(u, dt);
  };
  root.NRTS?.events?.on?.('game:reset', () => { for (const k of Object.keys(stats)) stats[k] = 0; told = ''; });

  // ---- what the player hears and reads ----
  let told = '';
  function tell() {
    const s = root.__SEASONS_V1__.state(), key = barren() ? 'winter' + s.year : s.key === 'autumn' && s.progress > .45 ? 'autumn' + s.year : '';
    if (!key || key === told) return; told = key;
    statusEl.textContent = key.startsWith('winter') ? 'Er ligt sneeuw: er groeit geen graan en er zijn geen bessen tot het voorjaar.' : 'De winter komt eraan: leg nu voedsel aan. In de sneeuw groeit er niets.';
  }
  const baseHud = updateHud;
  updateHud = function updateHudInSeason(...args) {
    const r = baseHud.apply(this, args);
    if (!root.__NRTS_SERVER__ && !gameOver) tell();
    if (selectedBuilding?.type === 'farm' && selectedBuilding.complete) {
      const s = root.__SEASONS_V1__.state(), b = selectedBuilding;
      setSelectionDetails(barren() ? `Winter: er groeit geen graan · ${Math.floor(b.cropStock || 0)} blijft staan tot het voorjaar`
        : `Graan ${Math.floor(b.cropStock || 0)}/${b.cropCapacity} · ${units.filter(u => !u.dead && u.farmId === b.id && (u.task === 'farm' || u.task === 'farm-deliver')).length} boeren · ${{ spring: 'lente: groeit rustig', summer: 'zomer: groeit goed', autumn: 'herfst: volle oogst', winter: 'de sneeuw smelt' }[s.key]}`);
    }
    return r;
  };
  root.__WINTER_LAND_V1__ = Object.freeze({ version: '1.0', barren, growth, stats: () => ({ ...stats }) });
})(window);
