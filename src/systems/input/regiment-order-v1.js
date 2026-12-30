'use strict';
// A whole regiment with one tap (open map). The barracks (or the stable, for horse) takes the
// order, trains the men, the officer and the drummer one after another as the stores allow, and
// lets them fall in as a regiment at the mast. A second tap on the order calls it off; men
// already trained stay. The order lies with the building in plain values, so it holds online.
(function installRegimentOrder(root) {
  const cfg = root.NRTS_CONFIG?.quickRegiment;
  if (!cfg || !root.NRTS_CONFIG?.troops) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installRegimentOrder(root), { once: true }); return; }
  const troops = root.__TROOPS_V1__;
  if (root.__REGIMENT_ORDER_V1__ || !troops) return;
  const HORSE = 6, AHEAD = 3, stats = { ordered: 0, formed: 0, cancelled: 0 };
  // What a regiment of this branch is made of: [unit type, kind, number].
  const crewOf = (b, kind) => b.type === 'stable' ? [['officer', 'mounted', 1], ['cavalry', kind, HORSE]] : [['officer', '', 1], ['drummer', '', 1], ['infantry', kind, cfg.men]];
  const sizeOf = b => crewOf(b, '').reduce((n, c) => n + c[2], 0);
  const priceOf = (type, kind) => kind ? troops.costOf(kind) : TRAINING[type].cost;
  const reach = b => Math.max(cfg.barracksReach, 320), mast = b => ({ x: b.rallyX ?? b.x, y: b.rallyY ?? b.y + b.h });
  const free = (b, type, kind) => { const p = mast(b); return units.filter(u => !u.dead && !u.routing && !u.regimentId && u.side === b.side && u.type === type && troops.kindOf(u) === kind && Math.hypot(u.x - p.x, u.y - p.y) < reach(b)).sort((x, y) => x.id - y.id); };
  const waiting = (b, type, kind) => b.queue.filter(q => q.type === type && (q.troop || '') === kind).length;
  const busy = b => !!b && b.regimentOrder === true;

  function progress(b) {
    const crew = crewOf(b, b.regimentKind || ''); let ready = 0;
    for (const [type, kind, n] of crew) ready += Math.min(n, free(b, type, kind).length);
    return { ready, total: sizeOf(b) };
  }
  function place(b, kind = '') {
    if (busy(b)) { b.regimentOrder = false; stats.cancelled++; statusEl.textContent = 'De opleiding van het regiment is gestopt.'; return true; }
    b.regimentOrder = true; b.regimentKind = kind; b.regimentWaits = ''; stats.ordered++;
    statusEl.textContent = `Een heel regiment in opleiding: ${sizeOf(b)} man. Het vormt zich vanzelf bij de vlag.`;
    work(b); return true;
  }
  // Puts the next men in the queue, a few ahead, as far as the stores and the houses reach.
  function work(b) {
    const crew = crewOf(b, b.regimentKind || ''); let whole = true; b.regimentWaits = '';
    for (const [type, kind, n] of crew) {
      const have = free(b, type, kind).length; if (have < n) whole = false;
      for (let i = have + waiting(b, type, kind); i < n; i++) {
        if (b.queue.length >= AHEAD) return;
        const price = priceOf(type, kind);
        if (populationUsed(b.side) + b.queue.reduce((s, q) => s + TYPES[q.type].pop, 0) + TYPES[type].pop > economies[b.side].popCap) { b.regimentWaits = 'huizen'; return; }
        if (!canAfford(b.side, price)) { b.regimentWaits = 'voorraad'; return; }
        pay(b.side, price);
        const t = kind && troops.kinds[kind];
        b.queue.push({ type, label: t ? t.label : TYPES[type].label, time: TRAINING[type].time * (t?.time || 1), ...(kind ? { troop: kind } : {}) });
      }
    }
    if (whole) fallIn(b, crew);
  }
  function fallIn(b, crew) {
    const men = crew.flatMap(([type, kind, n]) => free(b, type, kind).slice(0, n)), p = mast(b);
    const reg = b.type === 'stable' ? createCavalryRegimentV06(b.side, men) : createRegiment(b.side, men);
    if (!reg) return;
    const foe = buildings.find(q => !q.dead && q.side !== b.side && q.type === 'towncenter');
    arrangeFacingRegimentV146(reg, p.x, p.y, 'line', foe ? Math.atan2(foe.y - p.y, foe.x - p.x) : reg.facing || 0);
    b.regimentOrder = false; stats.formed++;
    if (b.side === 'france') { statusEl.textContent = `${reg.name} staat klaar bij de vlag.`; actionSignature = ''; }
  }
  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithRegimentOrders(dt) {
    const r = baseBuildings(dt);
    clock += dt; if (clock < .5) return r; clock = 0;
    for (const b of buildings) if (busy(b) && !b.dead && b.complete) work(b);
    return r;
  };

  // ---- the button ----
  const own = () => { const b = selectedBuilding; return b && !b.dead && b.complete && b.side === 'france' && (b.type === 'barracks' || b.type === 'stable') ? b : null; };
  const side = () => root.__NRTS_COMMAND_SIDE__ || root.__ONLINE_MATCH_V1__?.side || 'france';
  const kindsFor = b => ['', ...Object.keys(troops.kinds).filter(k => { const t = troops.kinds[k]; return t.base === (b.type === 'stable' ? 'cavalry' : 'infantry') && !t.max && (t.sides || ['france', 'britain']).includes(side()); })];
  const baseRender = renderDynamicActions;
  renderDynamicActions = function renderWithRegimentOrder(...args) {
    baseRender.apply(this, args);
    const b = own(); if (!b) return;
    // The one order takes the place of the row of loose steps.
    for (const a of ['train-missing', 'train-cavalry-missing', 'auto-regiment']) actionsEl.querySelector(`[data-action="${a}"]`)?.remove();
    const put = (action, html, title, on) => {
      let el = actionsEl.querySelector(`[data-action="${action}"]`);
      if (!el) { el = makeDynamicButton(action, ''); actionsEl.appendChild(el); }
      if (el.innerHTML !== html) el.innerHTML = html; el.title = title; el.classList.toggle('active', !!on);
    };
    if (busy(b)) {
      const p = progress(b), why = b.regimentWaits === 'huizen' ? ' · te weinig woonruimte' : b.regimentWaits === 'voorraad' ? ' · wacht op voorraad' : '';
      put('train-regiment', `Regiment in opleiding<br><small>${p.ready}/${p.total}${why} · tik om te stoppen</small>`, 'De mannen worden na elkaar opgeleid zodra er voorraad is. Tik om te stoppen; wie klaar is, blijft.', true);
      return;
    }
    for (const kind of kindsFor(b)) {
      const t = kind && troops.kinds[kind], name = t ? troops.nameOf(kind, side())[1] : b.type === 'stable' ? 'ruiters' : 'musketiers';
      const total = {}; for (const [type, k, n] of crewOf(b, kind)) for (const [what, v] of Object.entries(priceOf(type, k))) total[what] = (total[what] || 0) + v * n;
      const price = ALL_GOODS.filter(k => total[k]).map(k => `${total[k]} ${{ food: 'voedsel', wood: 'hout', iron: 'ijzer', stone: 'steen', bread: 'brood', planks: 'planken', steel: 'staal', leather: 'leer', gold: 'goud' }[k]}`).join(' · ');
      put('train-regiment' + (kind && '-' + kind), `Heel regiment<br><small>${name}</small>`, `Leidt in één keer ${sizeOf(b)} man op, met officier${b.type === 'stable' ? ' te paard' : ' en tamboer'}. Samen ${price}, betaald terwijl het vordert.`);
    }
  };
  actionsEl.addEventListener('click', e => {
    const el = e.target.closest('button[data-action^="train-regiment"]'), b = own(); if (!el || el.disabled || !b) return;
    const action = el.dataset.action, run = () => { const ok = place(b, action.slice('train-regiment-'.length)); actionSignature = ''; updateHud(true); return ok; };
    if (root.__COMMAND_GATEWAY_V1__) root.__COMMAND_GATEWAY_V1__.run('action', { action }, run, b); else run();
  });
  let seen = 0;
  const baseHud = updateHud;
  updateHud = function updateHudWithRegimentOrder(...args) { if (elapsed < seen || elapsed - seen > 1) { seen = elapsed; if (own()) actionSignature = ''; } return baseHud.apply(this, args); };
  root.__REGIMENT_ORDER_V1__ = Object.freeze({ version: '1.0', place, progress, sizeOf, stats: () => ({ ...stats }) });
})(window);
