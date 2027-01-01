'use strict';
// An army eats (open map): every soldier takes his ration from the store of his side. With an
// empty store nobody dies, but hungry men lose heart: their courage sinks to a floor, so they
// break sooner in battle, until there is bread again.
(function installRations(root) {
  const cfg = root.NRTS_CONFIG?.rations;
  if (!cfg || root.__RATIONS_V1__) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installRations(root), { once: true }); return; }
  const SIDES = ['france', 'britain'];
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['rations', () => ({ owed, hungry }), s => { ({ owed, hungry } = s); }]);
  let clock = 0, owed = { france: 0, britain: 0 }, hungry = { france: 0, britain: 0 }, told = -1e9;
  const soldiers = side => { let n = 0; for (const u of units) if (!u.dead && u.side === side && u.type !== 'worker') n++; return n; };
  const perMinute = side => Math.round(soldiers(side) * cfg.foodPerMinute * 10) / 10;
  function meal(dt) {
    // The battles for a fort and those of the campaign bring their own: nobody could bake there.
    if (root.__FORT_SCENARIO_V1__ || root.__CAMPAIGN_V1__) return;
    const n = { france: 0, britain: 0 };
    // Whoever lies in a tent camp eats what the cart brought there (camp-v1).
    const camp = root.__CAMP_V1__;
    for (const u of units) if (!u.dead && u.type !== 'worker' && u.side in n && !camp?.fed(u)) n[u.side]++;
    for (const side of SIDES) {
      owed[side] += n[side] * cfg.foodPerMinute * dt / 60;
      const want = Math.floor(owed[side]), e = economies[side], loaves = Math.min(want, Math.floor(e.bread || 0)), more = root.NRTS_CONFIG.crafts?.porridge || 1, eaten = loaves + Math.min(want - loaves, Math.max(0, Math.floor(e.food / more)));
      // Bread first, and what the fishermen and hunters bring; then the grain is boiled to porridge, which feeds half as well.
      owed[side] -= want; if (loaves) e.bread -= loaves; e.food -= (eaten - loaves) * more;
      // A cartload stays the hunger for as long as it lasts; only half a minute of bread in store ends it.
      if (e.food + (e.bread || 0) >= n[side] * cfg.foodPerMinute / 2) hungry[side] = 0;
      else if (want) hungry[side] = eaten < want ? hungry[side] + dt : Math.max(0, hungry[side] - dt);
      else if (hungry[side]) hungry[side] += dt;
    }
    if (hungry.france <= cfg.grace && hungry.britain <= cfg.grace) return;
    // Nobody stays braver than his stomach allows; the longer without bread, the lower.
    const most = {}; for (const side of SIDES) most[side] = hungry[side] > cfg.grace ? Math.max(cfg.floor, 100 - (hungry[side] - cfg.grace) * cfg.moralePerSecond) : 100;
    for (const u of units) if (!u.dead && u.type !== 'worker' && u.morale > most[u.side] && !camp?.fed(u)) u.morale = most[u.side];
  }
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithRations(dt) {
    const r = baseBuildings(dt);
    clock += dt; if (clock >= 1) { meal(clock); clock = 0; }
    return r;
  };
  root.NRTS?.events?.on?.('game:reset', () => { clock = 0; owed = { france: 0, britain: 0 }; hungry = { france: 0, britain: 0 }; told = -1e9; });
  const baseHud = updateHud;
  updateHud = function updateHudWithRations(...args) {
    const r = baseHud.apply(this, args);
    if (!root.__NRTS_SERVER__ && !gameOver && !root.__FORT_SCENARIO_V1__ && !root.__CAMPAIGN_V1__ && elapsed - told > 60 && economies.france.food + (economies.france.bread || 0) < 1 && soldiers('france')) { told = elapsed; statusEl.textContent = 'De voorraad voedsel is op: je soldaten hebben honger en verliezen de moed.'; }
    return r;
  };
  root.__RATIONS_V1__ = Object.freeze({ version: '1.0', perMinute, hungry: side => hungry[side] > cfg.grace });
})(window);
