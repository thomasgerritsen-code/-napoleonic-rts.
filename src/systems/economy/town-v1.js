'use strict';
// ---------- Town v1 (open map, NRTS_CONFIG.town) ----------
// The settlement round the town hall grows from hamlet to village to market town. It wants people
// (houses) and what a town needs: a market, where one supply is exchanged for another; a parish
// church, that gives the troops near it their courage back; a corn mill, that makes more of every
// harvest; a smithy, with whose arms recruits are ready sooner. None of them needs peasants: the
// townsfolk work there. A grown settlement pays a contribution every minute, and trades better.
// What it is follows from the buildings standing, so it falls back when they burn, and it needs no
// words of its own online.
(function installTownV1(root) {
  const cfg = root.NRTS_CONFIG?.town;
  if (!cfg) return;
  const KINDS = cfg.kinds, GOODS = ['food', 'wood', 'iron'], MONEY = root.NRTS_CONFIG.pits ? ['stone', 'gold'] : [], lotOf = g => cfg.lots?.[g] || cfg.lot, is = b => !!b && Object.hasOwn(KINDS, b.type);
  for (const [type, k] of Object.entries(KINDS)) BUILDINGS[type] = { w: k.w, h: k.h, hp: k.hp, label: k.label, cost: { ...k.cost } };
  if (document.readyState !== 'complete') { addEventListener('load', () => installTownV1(root), { once: true }); return; }
  if (root.__TOWN_V1__) return;
  const stats = { trades: 0, gifts: 0, ai: 0 }, blank = () => ({ level: 0, has: {}, people: 0, short: [] });
  const state = { france: blank(), britain: blank() }, NAMES = { food: 'voedsel', wood: 'hout', iron: 'ijzer', stone: 'steen', gold: 'goud', bread: 'brood', planks: 'planken', steel: 'staal', leather: 'leer' };
  let clock = 0, aiAt = 0;

  // What stands, and what is still wanting for the next step.
  function survey(side) {
    const has = {}; let people = 0;
    for (const b of buildings) {
      if (b.dead || !b.complete || b.side !== side) continue;
      if (is(b)) has[b.type] = (has[b.type] || 0) + 1;
      else if (b.type === 'towncenter') people += cfg.hall;
      else if (b.type === 'house') people += root.__HOUSE_GROWTH_V1__?.levelOf(b).pop ?? 15;
    }
    const works = Object.keys(has).length; let level = 0;
    while (level + 1 < cfg.levels.length && people >= cfg.levels[level + 1].people && works >= cfg.levels[level + 1].works) level++;
    const next = cfg.levels[level + 1], short = [];
    if (next && people < next.people) short.push(`huizen voor ${next.people - people} mensen`);
    if (next && works < next.works) short.push(`nog ${next.works - works} van ${Object.entries(KINDS).filter(([t]) => !has[t]).map(([, k]) => k.label.toLowerCase()).join(', ')}`);
    return { level, has, people, short };
  }
  const have = (side, type) => !!state[side]?.has[type];
  const grain = side => !root.NRTS_CONFIG.crafts && have(side, 'mill') ? cfg.grain : 1;
  const rateOf = side => cfg.levels[state[side].level].trade;
  const gets = (side, from, to) => Math.floor(lotOf(from) * cfg.worth[from] / cfg.worth[to] * rateOf(side));
  function trade(side, from, to) {
    if (from === to || !have(side, 'market') || !(economies[side][from] >= lotOf(from))) return false;
    economies[side][from] -= lotOf(from); economies[side][to] += gets(side, from, to); stats.trades++; return true;
  }
  const tell = text => { if (typeof statusEl !== 'undefined' && !root.__NRTS_SERVER__) statusEl.textContent = text; };
  function look() {
    for (const side of ['france', 'britain']) {
      const was = state[side].level, now = state[side] = survey(side);
      if (side !== 'france' || now.level === was) continue;
      if (now.level > was) tell(`Je nederzetting is uitgegroeid tot ${cfg.levels[now.level].label}: de bewoners dragen nu elke minuut bij.`);
    }
  }
  function second(dt) {
    look();
    for (const side of ['france', 'britain']) {
      const gift = cfg.levels[state[side].level].gift;
      for (const g of GOODS) if (gift[g]) { economies[side][g] += gift[g] * dt / 60; stats.gifts += gift[g] * dt / 60; }
    }
    // The church: courage for the troops of its own side near it.
    const churches = buildings.filter(b => b.type === 'church' && b.complete && !b.dead);
    if (churches.length) for (const u of units) {
      if (u.dead || u.routing || u.type === 'worker' || !(u.morale < 100)) continue;
      for (const b of churches) if (b.side === u.side && Math.abs(u.x - b.x) < cfg.church.radius && Math.hypot(u.x - b.x, u.y - b.y) < cfg.church.radius) { u.morale = Math.min(100, u.morale + cfg.church.rest * dt); break; }
    }
    if (!root.__NRTS_HUMAN_BRITAIN__ && !root.__NRTS_SERVER__) steward();
  }
  // The British commander builds a town too, one work at a time and only from what he can spare; short of one supply he trades.
  function steward() {
    if (elapsed < cfg.ai.early || elapsed < aiAt) return;
    aiAt = elapsed + cfg.ai.every;
    const e = economies.britain;
    if (have('britain', 'market')) { const low = GOODS.find(g => e[g] < cfg.ai.low), much = [...GOODS].sort((a, b) => e[b] - e[a])[0]; if (low && e.gold > 80) trade('britain', 'gold', low); else if (MONEY.length && e.stone > cfg.ai.stone) trade('britain', 'stone', 'gold'); else if (low && e[much] > cfg.ai.much) trade('britain', much, low); }
    if (buildings.some(b => !b.dead && !b.complete && b.side === 'britain' && is(b))) return;
    const type = cfg.ai.order.find(t => !buildings.some(b => !b.dead && b.side === 'britain' && b.type === t)); if (!type) return;
    if (elapsed < cfg.ai.from && !cfg.ai.first.includes(type)) return;
    const c = KINDS[type].cost; if (e.wood < c.wood + (cfg.ai.first.includes(type) ? cfg.ai.little : cfg.ai.spare) || e.iron < (c.iron || 0) + (c.iron ? 60 : 0)) return;
    if (typeof aiBuild === 'function' && aiBuild(type)) stats.ai++;
  }
  const baseUpdate = updateBuildings;
  updateBuildings = function updateBuildingsWithTown(dt) {
    if (root.__ONLINE_MATCH_V1__?.active || gameOver) return baseUpdate(dt);
    // The smith's arms lie ready: recruits, horsemen and guns are done sooner.
    for (const b of buildings) if (b.queue?.length && b.complete && !b.dead && cfg.arms.includes(b.type) && have(b.side, 'smithy')) b.production += dt * (cfg.speed - 1) / b.queue[0].time;
    const r = baseUpdate(dt);
    if ((clock += dt) >= 1) { const step = clock; clock = 0; second(step); }
    return r;
  };
  if (typeof resetGame === 'function') { const base = resetGame; resetGame = function resetGameWithTown(...args) { state.france = blank(); state.britain = blank(); clock = aiAt = 0; return base(...args); }; }
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['town', () => 1, () => { for (const side of ['france', 'britain']) state[side] = survey(side); }]);
  root.__TOWN_V1__ = Object.freeze({ version: '1.0', config: cfg, is, survey, state: side => state[side], look, grain, gets, trade, gift: side => cfg.levels[state[side].level].gift, stats: () => ({ ...stats }) });

  // ---- the buttons ----
  const ownMarket = () => { const b = selectedBuilding; return b?.type === 'market' && !b.dead && b.complete && b.side === 'france' ? b : null; };
  // Everything can be sold for gold and bought with it; stone and what the works make go for gold only.
  const MADE = root.NRTS_CONFIG.crafts ? ['bread', 'planks', 'steel', 'leather'] : [];
  const PAIRS = [...GOODS.flatMap(a => GOODS.filter(b => b !== a).map(b => [a, b])), ...(MONEY.length ? [...GOODS, 'stone', ...MADE].flatMap(g => [[g, 'gold'], ['gold', g]]) : [])];
  const baseActions = renderDynamicActions;
  renderDynamicActions = function renderActionsWithTown(...args) {
    const r = baseActions.apply(this, args), hands = [...selectedUnits].some(u => !u.dead && u.side === 'france' && u.type === 'worker');
    for (const [type, k] of Object.entries(KINDS)) {
      const action = 'build-' + type; let el = actionsEl.querySelector(`[data-action="${action}"]`);
      if (!hands) { el?.remove(); continue; }
      if (!el) { el = makeDynamicButton(action, `${k.label}<br><small>${goodsText(k.cost)}</small>`); delete el.dataset.dynamic; el.title = k.title; actionsEl.appendChild(el); }
      el.disabled = !canAfford('france', k.cost);
    }
    const market = ownMarket(); if (market) look();
    for (const [a, b] of PAIRS) {
      const action = `trade-${a}-${b}`; let el = actionsEl.querySelector(`[data-action="${action}"]`);
      if (!market || (a === 'gold' || a === 'stone') && !(economies.france[a] >= 1) || MADE.includes(a) && !(economies.france[a] >= lotOf(a))) { el?.remove(); continue; }
      if (!el) { el = makeDynamicButton(action, ''); delete el.dataset.dynamic; el.title = `Ruil ${NAMES[a]} voor ${NAMES[b]} op de markt.`; actionsEl.appendChild(el); }
      const html = `${lotOf(a)} ${NAMES[a]}<br><small>→ ${gets('france', a, b)} ${NAMES[b]}</small>`; if (el.innerHTML !== html) el.innerHTML = html;
      el.disabled = !(economies.france[a] >= lotOf(a));
    }
    return r;
  };
  actionsEl.addEventListener('click', e => {
    const el = e.target.closest('button'), a = el?.dataset.action; if (!a || el.disabled) return;
    const swap = /^trade-(\w+)-(\w+)$/.exec(a);
    if (swap) {
      const market = ownMarket(); if (!market) return;
      const run = () => { look(); const n = gets('france', swap[1], swap[2]), ok = trade('france', swap[1], swap[2]); if (ok) tell(`Geruild: ${lotOf(swap[1])} ${NAMES[swap[1]]} voor ${n} ${NAMES[swap[2]]}.`); updateHud(true); return ok; };
      if (root.__COMMAND_GATEWAY_V1__) root.__COMMAND_GATEWAY_V1__.run('action', { action: a }, run, market); else run(); return;
    }
    const type = a.startsWith('build-') && a.slice(6); if (!type || !Object.hasOwn(KINDS, type)) return;
    startBuild(type); if (buildMode === type) statusEl.textContent = KINDS[type].title;
  });
  if (root.__NRTS_SERVER__) return;

  // ---- what each shows, and the settlement in the household panel ----
  const rank = () => { const s = state.france; return `${cfg.levels[s.level].label[0].toUpperCase()}${cfg.levels[s.level].label.slice(1)}, ${s.people} inwoners`; };
  const giftText = level => GOODS.filter(g => cfg.levels[level].gift[g]).map(g => `+${cfg.levels[level].gift[g]} ${NAMES[g]}`).join(', ');
  const baseHud = updateHud;
  updateHud = function updateHudWithTown(...args) {
    const r = baseHud.apply(this, args), b = selectedBuilding; if (!is(b) || b.dead) return r;
    setSelectionDetails(b.complete ? KINDS[b.type].does : `${KINDS[b.type].label} in aanbouw`);
    return r;
  };
  const panel = document.getElementById('householdPanel'); if (!panel) return;
  const box = document.createElement('div'); box.className = 'town'; panel.querySelector('.note').before(box);
  let shown = '';
  setInterval(() => {
    if (panel.hidden) return; if (root.__ONLINE_MATCH_V1__?.active) look();
    const s = state.france, next = cfg.levels[s.level + 1], gift = giftText(s.level);
    const html = `<strong>Je nederzetting: ${rank()}</strong><small>${gift ? `De bewoners dragen bij: ${gift} per minuut. ` : ''}${next ? `Wordt ${next.label} (${giftText(s.level + 1)} per minuut)${s.short.length ? ` met ${s.short.join(' en ')}` : ''}.` : 'Groter kan een stadje hier niet worden.'}</small>`;
    if (html !== shown) { shown = html; box.innerHTML = html; }
  }, 500);
})(window);
