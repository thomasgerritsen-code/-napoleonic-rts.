'use strict';
// The household of the army (NRTS_CONFIG.economy): who works where, and what comes in.
// - A new peasant goes to work by himself where hands are short, unless the player
//   chose a rally point; a builder returns to his work when the building stands.
//   This runs with the authority, so it holds for both players online.
// - A panel under the supplies shows stock, income a minute and hands for each
//   supply, and moves peasants with a tap. It gives ordinary work orders.
(function installHousehold(root) {
  const cfg = root.NRTS_CONFIG?.economy;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installHousehold(root), { once: true }); return; }
  const farms = root.__FARMING_V314__, wood = root.__LUMBER_V1__, mines = root.__MINES_V1__;
  if (root.__HOUSEHOLD_V1__ || !farms || !wood || !mines) return;
  const KINDS = ['food', 'wood', 'iron', ...(root.__PITS_V1__ ? ['stone', 'gold'] : [])], stats = { sent: 0, returned: 0, steward: 0 };
  const human = side => side === 'france' || !!root.__NRTS_HUMAN_BRITAIN__;
  const workersOf = side => units.filter(u => !u.dead && u.type === 'worker' && u.side === side);
  // What a peasant is doing: food, wood, iron, build or idle.
  const jobOf = u => !u.task ? 'idle' : u.task === 'build' ? 'build' : KINDS.includes(u.preferredResourceType) ? u.preferredResourceType : 'idle';
  function count(side) {
    const n = { build: 0, idle: 0 }; for (const k of KINDS) n[k] = 0;
    for (const u of workersOf(side)) n[jobOf(u)]++;
    return n;
  }
  // The nearest field with room for another pair of hands; failing that, bushes near home.
  function foodFor(u) {
    // Hunt, river and cattle (larder-v1) go on in winter; otherwise they come after an empty field.
    const spare = root.__LARDER_V1__?.placeFor(u), larder = spare ? { larder: spare } : null;
    if (root.__WINTER_LAND_V1__?.barren()) return larder;
    const at = new Map();
    for (const v of units) if (v !== u && !v.dead && v.farmId && (v.task === 'farm' || v.task === 'farm-deliver')) at.set(v.farmId, (at.get(v.farmId) || 0) + 1);
    const fields = buildings.filter(b => b.type === 'farm' && b.side === u.side && b.complete && !b.dead)
      .sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y));
    const field = fields.find(b => (at.get(b.id) || 0) < cfg.perFarm);
    if (field) return { field };
    if (larder) return larder;
    const home = nearestTownCenter(u.side, u.x, u.y), bush = home && nearestResource('food', home.x, home.y);
    if (bush && Math.hypot(bush.x - home.x, bush.y - home.y) < cfg.bushes) return { bush };
    return fields.length ? { field: fields[0] } : null;
  }
  const pitFor = (u, kind) => { const b = root.__LARDER_V1__?.placeFor(u, kind); return b ? { larder: b } : null; };
  const placeFor = (u, kind) => kind === 'food' ? foodFor(u) : kind === 'wood' ? wood.nearestTree(u.side, u.x, u.y) : kind !== 'iron' ? pitFor(u, kind) : mines.nearestMine(u.side, u.x, u.y);
  function sendToWork(u, kind) {
    const place = placeFor(u, kind); if (!place) return false;
    if (place.larder) return root.__LARDER_V1__.assign(u, place.larder);
    if (place.field) return farms.assignWorker(u, place.field);
    if (place.bush) { u.farmId = null; assignWorkerToResource(u, place.bush); return true; }
    return !!assignWorkerToResource(u, place);
  }
  // Where hands are shortest, counting each supply by its weight.
  function shortest(u, n = count(u.side), kinds = KINDS.filter(k => placeFor(u, k))) {
    return [...kinds].sort((a, b) => n[a] / cfg.share[a] - n[b] / cfg.share[b])[0] || null;
  }

  // ---- by themselves (authority) ----
  const baseRally = finishRallyPlacementV06;
  finishRallyPlacementV06 = function finishRallyOfHousehold(x, y, b = rallyPlacementBuilding) { const done = baseRally(x, y, b); if (done && b) b.rallyChosen = true; return done; };
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithHousehold(dt) {
    const from = units.length, r = baseBuildings(dt);
    for (let i = from; i < units.length; i++) {
      const u = units[i]; if (u.type !== 'worker' || !human(u.side)) continue;
      if (buildings.some(b => b.type === 'towncenter' && b.side === u.side && !b.dead && b.rallyChosen)) continue;
      const kind = shortest(u); if (kind && sendToWork(u, kind)) stats.sent++;
    }
    if (builders.size) buildersBack();
    return r;
  };
  // Builders and their site. A wall hands out its pieces one by one (fieldworks-v1), so a
  // man goes back to his work only when no next piece waits for him.
  const builders = new Map();
  const baseWorker = updateWorker;
  updateWorker = function updateWorkerOfHousehold(u, dt) {
    if (u.task === 'build' && u.buildingTarget && human(u.side)) builders.set(u, u.buildingTarget);
    return baseWorker(u, dt);
  };
  function buildersBack() {
    for (const [u, site] of builders) {
      if (!u.dead && (u.task === 'build' || (!u.task && u.fieldworker))) continue;
      builders.delete(u);
      // Sent elsewhere or halted by the player, he stays there.
      if (u.dead || u.task || !site.complete || site.dead || u.resourceExhaustedStop || Math.hypot((u.targetX ?? u.x) - u.x, (u.targetY ?? u.y) - u.y) > 60) continue;
      // At a fort far from home he waits for the next order rather than cross the map.
      const near = KINDS.filter(k => { const p = placeFor(u, k), at = p && (p.larder || p.field || p.bush || p); return at && Math.hypot(at.x - u.x, at.y - u.y) < cfg.bushes; });
      const kind = near.includes(u.preferredResourceType) ? u.preferredResourceType : near.length ? shortest(u, count(u.side), near) : null;
      if (kind && sendToWork(u, kind)) stats.returned++;
    }
  }

  // A walking order ends his work: he goes there and stays, instead of turning back to the bushes.
  const baseLoose = commandLooseFormation;
  commandLooseFormation = function commandLooseOfHousehold(group, ...args) {
    for (const u of group) if (u.type === 'worker' && human(u.side)) { u.preferredResourceType = u.resourceTarget = u.returnResource = u.farmId = u.lumberCampId = u.larderId = null; u.fieldworker = false; }
    return baseLoose(group, ...args);
  };

  // The British do not hoard iron: with enough in store a miner goes back to the fields
  // or the wood (campaign-pressure-v1 divides the others between those two).
  const baseDevelop = aiDevelop;
  let steward = 0;
  aiDevelop = function aiDevelopWithSteward(...args) {
    const r = baseDevelop.apply(this, args), e = economies.britain;
    if (gameOver || root.__NRTS_HUMAN_BRITAIN__ || e.iron <= cfg.ironEnough || (elapsed >= steward && elapsed - steward < 5)) return r;
    steward = elapsed;
    const miner = workersOf('britain').find(u => !u.carry && jobOf(u) === 'iron');
    if (miner && sendToWork(miner, e.food <= e.wood ? 'food' : 'wood')) stats.steward++;
    return r;
  };

  const api = { version: '1.0', count, jobOf, sendToWork, shortest, stats: () => ({ ...stats }) };
  root.__HOUSEHOLD_V1__ = api;
  if (root.__NRTS_SERVER__) return;

  // ---- income: what was carried in over the last minute, and the held depots ----
  const carried = new Map(), brought = [];
  let since = elapsed;
  function watch() {
    if (elapsed < since) { since = elapsed; carried.clear(); brought.length = 0; }
    for (const u of units) {
      if (u.type !== 'worker' || u.side !== 'france' || u.dead) continue;
      const was = carried.get(u.id), now = u.carry || 0;
      if (was && now < was.n) brought.push({ at: elapsed, kind: was.kind, n: was.n * (was.field ? root.__TOWN_V1__?.grain('france') ?? 1 : 1) });
      if (now) carried.set(u.id, { n: now, kind: u.carryType, field: !!u.farmId }); else carried.delete(u.id);
    }
    while (brought.length && elapsed - brought[0].at > 60) brought.shift();
  }
  function income() {
    const span = Math.max(15, Math.min(60, elapsed - since)), sum = Object.fromEntries(KINDS.map(k => [k, 0]));
    for (const b of brought) if (b.kind in sum) sum[b.kind] += b.n * 60 / span;
    for (const p of root.__TERRITORIES__?.state()?.points || []) if (p.owner === 'france' && p.incomeActive) sum[p.resource] += p.rate * 60;
    for (const [k, n] of Object.entries(root.__TOWN_V1__?.gift('france') || {})) sum[k] += n;
    return sum;
  }

  // ---- orders from the panel: ordinary work orders, so the server takes them too ----
  function order(us, kind) {
    if (!us.length) return false;
    if (!root.__ONLINE_MATCH_V1__?.active) return us.filter(u => sendToWork(u, kind)).length > 0;
    const place = placeFor(us[0], kind); if (!place) return false;
    const kept = [...selectedUnits], keptBuilding = selectedBuilding;
    selectedUnits.clear(); selectedBuilding = null; us.forEach(u => selectedUnits.add(u));
    try {
      if (!place.field && !place.larder) return assignGather(place.bush || place) !== false;
      actionSignature = ''; updateHud(true);
      const button = actionsEl.querySelector(`[data-action="${place.larder ? kind === 'food' ? 'larder' : kind : 'farm'}-assign"]`); if (!button || button.disabled) return false;
      button.click(); return true;
    } finally { selectedUnits.clear(); kept.forEach(u => { if (!u.dead) selectedUnits.add(u); }); selectedBuilding = keptBuilding; actionSignature = ''; updateHud(true); }
  }
  const at = kind => workersOf('france').filter(u => jobOf(u) === kind);
  function more(kind) {
    const n = count('france'), idle = at('idle');
    const from = idle.length ? 'idle' : KINDS.filter(k => k !== kind && n[k]).sort((a, b) => n[b] / cfg.share[b] - n[a] / cfg.share[a])[0];
    const place = from && at(from).sort((a, b) => (a.carry || 0) - (b.carry || 0))[0];
    return !!place && order([place], kind);
  }
  function less(kind) {
    const u = at(kind).sort((a, b) => (a.carry || 0) - (b.carry || 0))[0]; if (!u) return false;
    const n = count('france'); n[kind] = Infinity; const to = shortest(u, n);
    return !!to && to !== kind && order([u], to);
  }
  function employ() {
    let sent = 0; const n = count('france');
    for (const u of at('idle')) { const kind = shortest(u, n); if (kind && order([u], kind)) { n[kind]++; sent++; } }
    if (typeof statusEl !== 'undefined') statusEl.textContent = sent ? `${sent} ${sent === 1 ? 'boer gaat' : 'boeren gaan'} aan het werk.` : 'Er is nog geen werk: bouw een graanakker of een houthakkerskamp.';
    return sent;
  }

  // ---- the panel ----
  const bar = document.querySelector('.topbar .resources'); if (!bar) return;
  const NAMES = { food: ['Voedsel', 'bouw een graanakker'], wood: ['Hout', 'bouw een houthakkerskamp'], iron: ['IJzer', 'bouw een ijzermijn'], stone: ['Steen', ''], gold: ['Goud', ''] };
  const panel = document.createElement('section'); panel.id = 'householdPanel'; panel.hidden = true; panel.setAttribute('aria-label', 'Huishouding');
  panel.innerHTML = `<header><strong>Huishouding</strong><button type="button" data-do="close" aria-label="Sluiten">×</button></header>
    <button type="button" data-do="employ"></button><table><thead><tr><th></th><th>Voorraad</th><th>Per minuut</th><th>Boeren</th></tr></thead><tbody>${KINDS.map(k => `<tr data-kind="${k}"><th>${NAMES[k][0]}</th><td class="stock"></td><td class="rate"></td>
      <td class="hands"><button type="button" data-do="less" aria-label="Boer weg bij ${NAMES[k][0].toLowerCase()}">−</button><b></b><button type="button" data-do="more" aria-label="Boer erbij voor ${NAMES[k][0].toLowerCase()}">+</button></td></tr>`).join('')}</tbody></table>
    <p class="note"></p>`;
  const idleChip = document.createElement('button'); idleChip.id = 'idleWorkers'; idleChip.type = 'button'; idleChip.hidden = true;
  document.body.append(panel, idleChip);
  // Clear of the top bar, which takes two lines on a small laptop, and beside the help panel.
  const help = document.querySelector('.hud.help'), topbar = bar.closest('.topbar'), place = (k, v) => document.documentElement.style.setProperty(k, Math.round(v) + 'px');
  if (root.ResizeObserver) {
    const seen = new ResizeObserver(() => { const h = help?.getBoundingClientRect(); place('--topbar-end', topbar.getBoundingClientRect().bottom); place('--help-end', h?.width ? h.right : 2); });
    seen.observe(topbar); if (help) seen.observe(help);
  }
  bar.tabIndex = 0; bar.setAttribute('role', 'button'); bar.setAttribute('aria-expanded', 'false'); bar.title = 'Huishouding: opbrengst en verdeling van de boeren';
  const toggle = on => { panel.hidden = !on; bar.setAttribute('aria-expanded', String(on)); draw(); };
  bar.addEventListener('click', () => toggle(panel.hidden));
  bar.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(panel.hidden); } });
  panel.addEventListener('click', e => {
    const b = e.target.closest('button'), kind = b?.closest('tr')?.dataset.kind; if (!b) return;
    ({ close: () => toggle(false), more: () => more(kind), less: () => less(kind), employ })[b.dataset.do]();
    draw();
  });
  idleChip.addEventListener('click', () => {
    const us = at('idle'); if (!us.length) return;
    selectedBuilding = null; selectedUnits.clear(); us.forEach(u => selectedUnits.add(u));
    camera.x = us.reduce((s, u) => s + u.x, 0) / us.length; camera.y = us.reduce((s, u) => s + u.y, 0) / us.length;
    if (typeof clampCamera === 'function') clampCamera();
    actionSignature = ''; updateHud(true); toggle(true);
  });
  const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  function draw() {
    const n = count('france');
    idleChip.hidden = !n.idle || gameOver; set(idleChip, `${n.idle} ${n.idle === 1 ? 'boer' : 'boeren'} zonder werk`);
    if (panel.hidden) return;
    const come = income(), any = workersOf('france')[0], missing = [];
    for (const k of KINDS) {
      const row = panel.querySelector(`tr[data-kind="${k}"]`), open = !!any && !!placeFor(any, k);
      if (!open && NAMES[k][1] && !(k === 'food' && root.__WINTER_LAND_V1__?.barren())) missing.push(NAMES[k][1]);
      set(row.querySelector('.stock'), String(Math.floor(economies.france[k]))); set(row.querySelector('.rate'), `+${Math.round(come[k])}`); set(row.querySelector('b'), String(n[k]));
      row.querySelector('[data-do="more"]').disabled = !open || KINDS.reduce((s, q) => s + n[q], n.idle) - n[k] < 1; row.querySelector('[data-do="less"]').disabled = !n[k];
    }
    const eats = root.__RATIONS_V1__?.perMinute('france') || 0, pay = economies.france.gold > 0 ? root.__PITS_V1__?.perMinute('france') || 0 : 0;
    set(panel.querySelector('.note'), [eats ? `Het leger eet ${Math.round(eats)} voedsel per minuut` : '', pay ? `De soldij kost ${Math.max(1, Math.round(pay))} goud per minuut: betaalde troepen vinden sneller hun moed terug` : '', root.__WINTER_LAND_V1__?.barren() ? 'Winter: geen graan en geen bessen' : '', n.build ? `${n.build} aan het bouwen` : '', missing.length ? `Meer werk? Laat boeren ${missing.map(m => m.replace('bouw ', '')).join(' of ')} bouwen.` : ''].filter(Boolean).join(' · '));
    const go = panel.querySelector('[data-do="employ"]'); go.hidden = !n.idle; set(go, `Zet ${n.idle} ${n.idle === 1 ? 'boer' : 'boeren'} aan het werk`);
  }
  setInterval(() => { watch(); draw(); }, 400);
  Object.assign(api, { income, more, less, employ, idle: () => at('idle'), open: () => toggle(true) });
})(window);
