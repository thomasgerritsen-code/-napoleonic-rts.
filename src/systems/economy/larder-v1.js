'use strict';
// ---------- Larder v1 (open map, NRTS_CONFIG.larder) ----------
// Food that does not wait for the harvest: the lodge for the hunt, the hut of the fishermen on
// the river and the cattle farm. Less than a good field brings in summer, but they go on while
// snow lies. A few hands each; the builders stay to work there, and the household counts them
// with the food. The game shot is that of the land (wildlife-v1): it bolts at a shot, and comes
// back slowly where too much of it was taken. Under the ice the fish bite half as well, and in
// winter the cattle give less. Fish and game come in ready to eat (bread, crafts-v1), the grain has
// to go through a mill first; hides of game and cattle are the leather that better troops need.
(function installLarderV1(root) {
  const cfg = root.NRTS_CONFIG?.larder;
  if (!cfg || root.__LARDER_V1__ || !root.__WORK_SITE_NAV_V1__) return;
  const KINDS = cfg.kinds, is = b => !!b && Object.hasOwn(KINDS, b.type), stats = { fish: 0, meat: 0, milk: 0, leather: 0, stone: 0, gold: 0, shots: 0, bagged: 0 };
  for (const [type, k] of Object.entries(KINDS)) BUILDINGS[type] = { w: k.w, h: k.h, hp: k.hp, label: k.label, cost: { ...k.cost } };
  const { edgeDistance, approach, walk } = root.__WORK_SITE_NAV_V1__;
  const larder = root.NRTS_CONFIG.crafts ? 'bread' : 'food';
  const goodsOf = type => KINDS[type].goods || 'food';
  const winter = () => !!root.__WINTER_LAND_V1__?.barren();
  const at = id => buildings.find(b => b.id === id && !b.dead && b.complete && is(b)) || null;
  const handsAt = b => units.filter(u => !u.dead && u.larderId === b.id && (u.task === 'larder' || u.task === 'larder-deliver'));

  // Where the water lies nearest to a hut: the place on the bank to fish from.
  function bank(x, y) {
    for (let r = 40; r <= cfg.shore; r += 14) for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, c = Math.cos(a), s = Math.sin(a); if (!waterAtV067(x + c * r, y + s * r)) continue;
      const t = Math.max(0, r - 26); return { x: x + c * t, y: y + s * t };
    }
    return null;
  }
  const baseSpot = validBuildingSpot;
  validBuildingSpot = function validSpotOrLarder(type, x, y) { return baseSpot(type, x, y) && (type !== 'fishery' || !!bank(x, y)); };

  function assign(u, b) {
    if (!b?.complete || b.dead || !is(b) || !u || u.dead || u.type !== 'worker' || u.side !== b.side) return false;
    if (u.larderId === b.id && u.task === 'larder') return true;
    const others = handsAt(b).filter(v => v !== u); if (others.length >= KINDS[b.type].hands) return false;
    const taken = new Set(others.map(v => v.larderSlot)); let slot = 0; while (taken.has(slot)) slot++;
    u.mineId = undefined; u.lumberCampId = undefined;
    Object.assign(u, { larderId: b.id, larderSlot: slot, larderPrey: null, preferredResourceType: goodsOf(b.type), resourceTarget: null, returnResource: null, resourceExhaustedStop: false, buildingTarget: null, farmId: null, gatherClock: 0, task: u.carry > 0 ? 'larder-deliver' : 'larder' });
    return true;
  }
  // The nearest of them with work for one more, or null.
  function placeFor(u, goods = 'food') {
    let best = null, bd = goods === 'food' ? cfg.reach : Infinity;
    for (const b of buildings) {
      if (!is(b) || b.dead || !b.complete || b.side !== u.side || goodsOf(b.type) !== goods) continue;
      const d = Math.hypot(b.x - u.x, b.y - u.y); if (d < bd && handsAt(b).filter(v => v !== u).length < KINDS[b.type].hands) { bd = d; best = b; }
    }
    return best;
  }
  const spot = (u, b) => {
    const n = (u.larderSlot || 0) - (KINDS[b.type].hands - 1) / 2;
    if (b.type === 'fishery') { const p = bank(b.x, b.y); if (p) { const a = Math.atan2(p.y - b.y, p.x - b.x) + Math.PI / 2; return { x: p.x + Math.cos(a) * n * 24, y: p.y + Math.sin(a) * n * 24 }; } }
    return { x: b.x + n * 34, y: b.y + b.h / 2 + 34 };
  };
  const stop = u => { u.task = null; u.larderId = null; u.larderPrey = null; u.targetX = u.x; u.targetY = u.y; };

  // ---- the hunt ----
  const wild = () => root.__WILDLIFE_V1__;
  function prey(u, b) {
    const list = wild()?.animals() || [], old = list.find(a => a.id === u.larderPrey);
    if (old && Math.hypot(old.x - b.x, old.y - b.y) < cfg.hunt.range * 1.3) return old;
    const taken = new Set(units.filter(v => v !== u && v.larderPrey && !v.dead).map(v => v.larderPrey));
    let best = null, bd = Infinity;
    for (const a of list) {
      if (taken.has(a.id) || Math.hypot(a.x - b.x, a.y - b.y) > cfg.hunt.range) continue;
      const d = Math.hypot(a.x - u.x, a.y - u.y) + (a.kind === 'rabbit' ? cfg.hunt.small : 0);
      if (d < bd && !waterBetween(u, a)) { bd = d; best = a; }
    }
    u.larderPrey = best ? best.id : null; return best;
  }
  const waterBetween = (a, b) => typeof segmentCrossesBlockedWaterV067 === 'function' && segmentCrossesBlockedWaterV067(a.x, a.y, b.x, b.y);
  function hunt(u, b, dt) {
    const h = cfg.hunt;
    if (u.larderBagX !== undefined && u.larderBagX !== null) {     // fetches what he shot
      if (Math.hypot(u.x - u.larderBagX, u.y - u.larderBagY) > 12) { walk(u, u.larderBagX, u.larderBagY, dt); return; }
      u.carry = u.larderBag; u.carryType = larder; u.larderHide = cfg.hunt.hide[u.larderBag] || 0; stats.meat += u.larderBag; u.larderBagX = u.larderBagY = u.larderBag = null; u.task = 'larder-deliver'; return;
    }
    if (u.gatherClock < 0) { u.gatherClock += dt; return; }
    const a = prey(u, b); if (!a) { const p = spot(u, b); if (Math.hypot(p.x - u.x, p.y - u.y) > 12) walk(u, p.x, p.y, dt); return; }
    const d = Math.hypot(a.x - u.x, a.y - u.y);
    if (d > h.shot) { u.gatherClock = 0; walk(u, a.x, a.y, dt); return; }
    u.targetX = u.x; u.targetY = u.y; u.facing = Math.atan2(a.y - u.y, a.x - u.x);
    if ((u.gatherClock += dt) < h.aim) return;
    u.gatherClock = -h.load; u.larderPrey = null; stats.shots++;
    // Every third shot at a distance goes wide.
    const hit = (stats.shots * 7) % 10 < h.hits * 10, x = a.x, y = a.y, kind = a.kind;
    if (hit) { wild().take(a); stats.bagged++; u.larderBagX = x; u.larderBagY = y; u.larderBag = h.meat[kind] || h.meat.rabbit; u.gatherClock = 0; }
    const mate = wild().animals().find(q => q.herd === a.herd && a.herd >= 0) || (hit ? null : a); if (mate) wild().bolt(mate, u);
  }
  function work(u, dt) {
    const b = at(u.larderId); if (!b || b.side !== u.side) { if (u.carry > 0) deliver(u, dt); else stop(u); return; }
    if (b.type === 'hunt') { hunt(u, b, dt); return; }
    const k = KINDS[b.type], p = spot(u, b);
    if (Math.hypot(u.x - p.x, u.y - p.y) > 14) { walk(u, p.x, p.y, dt); return; }
    u.targetX = u.x; u.targetY = u.y; u.gatherClock = (u.gatherClock || 0) + dt * (winter() ? k.winter : 1);
    if (u.gatherClock < k.seconds) return;
    u.gatherClock = 0; u.carry = k.load; u.carryType = b.type === 'fishery' ? larder : goodsOf(b.type); u.larderHide = k.hide || 0; stats[k.goods || (b.type === 'fishery' ? 'fish' : 'milk')] += k.load; u.task = 'larder-deliver';
  }
  function deliver(u, dt) {
    const store = nearestTownCenter(u.side, u.x, u.y); if (!store) { stop(u); return; }
    if (edgeDistance(u, store) > 64) { const p = approach(u, store); walk(u, p.x, p.y, dt); return; }
    if (u.carryType && u.carry > 0) economies[u.side][u.carryType] = (economies[u.side][u.carryType] || 0) + u.carry;
    if (u.larderHide && larder === 'bread') { economies[u.side].leather = (economies[u.side].leather || 0) + u.larderHide; stats.leather += u.larderHide; } u.larderHide = 0;
    u.carry = 0; u.carryType = null; u.gatherClock = 0;
    if (at(u.larderId)) u.task = 'larder'; else stop(u);
  }
  const baseWorker = updateWorker;
  updateWorker = function updateWorkerOfLarder(u, dt) {
    if (u.task === 'larder') { work(u, dt); return; }
    if (u.task === 'larder-deliver') { deliver(u, dt); return; }
    const site = u.task === 'build' && is(u.buildingTarget) ? u.buildingTarget : null, r = baseWorker(u, dt);
    if (site?.complete && !u.mending && !site.dead && u.task !== 'larder' && !(u.task === 'build' && u.buildingTarget !== site)) assign(u, site);
    return r;
  };

  // The British keep cattle too, once the winter has to be thought of.
  const baseAI = autoAssignAIWorkers;
  autoAssignAIWorkers = function assignAIWithLarder(...args) {
    if (!root.__NRTS_SERVER__ && !root.__NRTS_HUMAN_BRITAIN__ && !gameOver && elapsed > cfg.aiFrom) {
      const own = buildings.find(b => !b.dead && b.side === 'britain' && b.type === 'ranch'), c = KINDS.ranch.cost;
      if (!own && economies.britain.wood > c.wood + 120 && economies.britain.food > (c.food || 0) + 60) aiBuild('ranch');
      else if (own?.complete && (winter() || (economies.britain.leather ?? 1e9) < (root.NRTS_CONFIG.crafts?.ai.leather || 0))) { const u = livingUnits('britain').find(v => v.type === 'worker' && !v.task && !v.carry); if (u) assign(u, own); }
    }
    return baseAI(...args);
  };

  function send(workers, goods) { let n = 0; for (const u of workers) { const b = placeFor(u, goods); if (b && assign(u, b)) n++; } return n; }
  root.__LARDER_V1__ = Object.freeze({ version: '1.0', config: cfg, is, assign, placeFor, handsAt, bank, send, stats: () => ({ ...stats }) });
  if (root.__NRTS_SERVER__) return;

  // ---- the buttons, and what each shows ----
  const ASSIGN = { 'larder-assign': ['food', 'Jacht, vis en vee', 'vlees, vis of melk'], 'stone-assign': ['stone', 'Steen hakken', 'steen'], 'gold-assign': ['gold', 'Goud delven', 'goud'] };
  const chosen = () => [...selectedUnits].filter(u => !u.dead && u.side === 'france' && u.type === 'worker');
  const baseActions = renderDynamicActions;
  renderDynamicActions = function renderActionsWithLarder(...args) {
    const r = baseActions.apply(this, args), hands = chosen();
    for (const [type, k] of Object.entries(KINDS)) {
      const action = 'build-' + type; let el = actionsEl.querySelector(`[data-action="${action}"]`);
      if (!hands.length) { el?.remove(); continue; }
      if (!el) { el = makeDynamicButton(action, `${k.label}<br><small>${goodsText(k.cost)}</small>`); delete el.dataset.dynamic; el.title = k.title; actionsEl.appendChild(el); }
      el.disabled = !canAfford('france', k.cost);
    }
    for (const [action, [goods, label]] of Object.entries(ASSIGN)) {
      let el = actionsEl.querySelector(`[data-action="${action}"]`);
      if (!hands.length || !buildings.some(b => is(b) && !b.dead && b.complete && b.side === 'france' && goodsOf(b.type) === goods)) { el?.remove(); continue; }
      if (!el) { el = makeDynamicButton(action, `${label}<br><small>boeren inzetten</small>`); delete el.dataset.dynamic; actionsEl.appendChild(el); }
      el.disabled = !placeFor(hands[0], goods);
    }
    return r;
  };
  actionsEl.addEventListener('click', e => {
    const el = e.target.closest('button'), a = el?.dataset.action; if (!a || el.disabled) return;
    if (ASSIGN[a]) {
      const run = () => { const n = send(chosen(), ASSIGN[a][0]); statusEl.textContent = n ? `${n} ${n === 1 ? 'boer zorgt' : 'boeren zorgen'} voor ${ASSIGN[a][2]}.` : 'Er is geen plaats meer: bouw er een bij.'; updateHud(true); return n > 0; };
      if (root.__COMMAND_GATEWAY_V1__) root.__COMMAND_GATEWAY_V1__.run('action', { action: a }, run); else run(); return;
    }
    const type = a.startsWith('build-') && a.slice(6); if (!type || !Object.hasOwn(KINDS, type)) return;
    startBuild(type); if (buildMode === type) statusEl.textContent = KINDS[type].hint;
  });
  const baseHud = updateHud;
  updateHud = function updateHudWithLarder(...args) {
    const r = baseHud.apply(this, args), b = selectedBuilding; if (!is(b) || b.dead) return r;
    const k = KINDS[b.type], n = handsAt(b).length;
    if (!b.complete) { setSelectionDetails(`${k.label} in aanbouw`); return r; }
    const game = b.type === 'hunt' ? (wild()?.animals() || []).filter(a => Math.hypot(a.x - b.x, a.y - b.y) < cfg.hunt.range).length : 0;
    setSelectionDetails(`${n} van ${k.hands} ${k.folk}${b.type === 'hunt' ? ` · ${game ? `${game} stuks wild in de buurt` : 'geen wild in de buurt: het komt langzaam terug'}` : winter() && k.cold ? ` · winter: ${k.cold}` : ''}`);
    return r;
  };
})(window);
