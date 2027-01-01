'use strict';
// ---------- Mending v1 (open map, NRTS_CONFIG.mending) ----------
// Farmers mend a building that was shot at or has burnt. Select it, or select farmers, and press
// Repareren; or right-click a damaged building with farmers chosen. It costs a share of what the
// building cost, paid as the work goes on. Afterwards every man goes back to his work
// (household-v1). Walls have their own button (fieldworks-v1). What a man mends stands in plain
// values with him, so it holds online and in a saved game.
(function installMendingV1(root) {
  const cfg = root.NRTS_CONFIG?.mending;
  if (!cfg || root.__MENDING_V1__ || typeof updateWorker !== 'function') return;
  const stats = { sent: 0, mended: 0, paid: 0 }, owed = new WeakMap();
  const damaged = (b, share = .995) => !!b && !b.dead && b.complete && b.maxHp > 0 && b.hp < b.maxHp * share;
  const price = b => BUILDINGS[b.type]?.cost || cfg.plain;
  const costOf = b => Object.fromEntries(Object.entries(price(b)).map(([g, n]) => [g, Math.ceil(n * cfg.cost * (1 - b.hp / b.maxHp))]).filter(([, n]) => n > 0));
  const crewOf = b => units.filter(u => !u.dead && u.mending && u.task === 'build' && u.buildingTarget === b);
  const say = (side, text) => { if (side === 'france') statusEl.textContent = text; };
  const label = b => (BUILDINGS[b.type]?.label || 'Gebouw');
  const gap = (u, b) => Math.hypot(Math.max(0, Math.abs(u.x - b.x) - b.w / 2), Math.max(0, Math.abs(u.y - b.y) - b.h / 2));

  function send(b, workers, all = false) {
    if (!damaged(b) || gameOver) return 0;
    const held = crewOf(b); let n = 0;
    for (const u of workers) {
      if (!u || u.dead || u.type !== 'worker' || u.side !== b.side || held.includes(u)) continue;
      if (held.length >= cfg.crew) break;
      u.task = 'build'; u.buildingTarget = b; u.mending = all ? 2 : 1; u.mendSlot = held.length; u.fieldworker = false; u.resourceExhaustedStop = false; u.gatherClock = 0;
      held.push(u); n++;
    }
    stats.sent += n; if (n) actionSignature = ''; return n;
  }
  // Without a choice of the player: the nearest men who are not building.
  const nearest = b => units.filter(u => !u.dead && u.type === 'worker' && u.side === b.side && u.task !== 'build' && !u.routing && !u.embarked && Math.hypot(u.x - b.x, u.y - b.y) < cfg.reach)
    .sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y)).slice(0, cfg.hands);
  function next(u, reach) {
    let best = null, bd = reach;
    for (const b of buildings) { if (b.side !== u.side || !damaged(b) || crewOf(b).length >= cfg.crew) continue; const d = Math.hypot(b.x - u.x, b.y - u.y); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  // Pays in whole numbers as it adds up.
  function pays(b, share) {
    const debt = owed.get(b) || {}, due = {}; owed.set(b, debt);
    for (const [g, n] of Object.entries(price(b))) { debt[g] = (debt[g] || 0) + n * cfg.cost * share; if (debt[g] >= 1) due[g] = Math.floor(debt[g]); }
    if (!canAfford(b.side, due)) { for (const [g, n] of Object.entries(price(b))) debt[g] -= n * cfg.cost * share; return false; }
    for (const [g, n] of Object.entries(due)) { debt[g] -= n; stats.paid += n; }
    pay(b.side, due); return true;
  }
  const stop = u => { u.task = null; u.buildingTarget = null; u.mending = 0; u.targetX = u.x; u.targetY = u.y; };
  function work(u, dt) {
    const b = u.buildingTarget;
    if (!damaged(b, .9999)) { const more = u.mending === 2 && next(u, cfg.onward); stop(u); if (more) send(more, [u], true); return; }
    const x = b.x + ((u.mendSlot || 0) - (cfg.crew - 1) / 2) * Math.min(18, b.w / cfg.crew), y = b.y + b.h / 2 + 9;
    if (Math.hypot(u.x - x, u.y - y) > 10 && !(gap(u, b) < 24 && u.arrivedAtTarget)) { u.targetX = x; u.targetY = y; u.arrivedAtTarget = false; moveToward(u, x, y, dt); if (Math.hypot(u.x - x, u.y - y) > 10) return; }
    u.targetX = u.x; u.targetY = u.y; u.arrivedAtTarget = true; u.facing = Math.atan2(b.y - u.y, b.x - u.x);
    if (b.burning > 0) return;      // first the fire (arson-v1)
    const share = Math.min(cfg.rate * dt, 1 - b.hp / b.maxHp);
    if (!pays(b, share)) { say(b.side, `Niet genoeg grondstoffen om verder te repareren: ${label(b).toLowerCase()}.`); stop(u); return; }
    b.hp = Math.min(b.maxHp, b.hp + b.maxHp * share);
    if (b.hp >= b.maxHp * .9999) { b.hp = b.maxHp; stats.mended++; say(b.side, `${label(b)} gerepareerd.`); actionSignature = ''; }
  }
  // (Loads before household-v1, so that it sees these men as builders and sends them back to their work.)
  const baseWorker = updateWorker;
  updateWorker = function updateWorkerMending(u, dt) {
    if (u.mending) { if (u.task === 'build' && u.buildingTarget?.complete) { work(u, dt); return; } u.mending = 0; }
    return baseWorker(u, dt);
  };

  // ---- the British steward ----
  // Once the French are gone he sends a few men to his worst hit building, one at a time, if it can be paid
  // and enough hands stay at work. (Online aiDevelop rests: there a player gives the orders.)
  const A = cfg.ai, worth = b => (b.type === 'towncenter' ? .5 : 1) * b.hp / b.maxHp;
  const quiet = b => !units.some(u => u.side === 'france' && !u.dead && u.type !== 'worker' && Math.hypot(u.x - b.x, u.y - b.y) < A.clear);
  function steward() {
    if (gameOver || elapsed < (steward.at ?? 0) && elapsed > (steward.at ?? 0) - A.every) return 0; steward.at = elapsed + A.every;
    const men = units.filter(u => u.side === 'britain' && u.type === 'worker' && !u.dead), busy = men.filter(u => u.mending && u.task === 'build');
    for (const u of busy) if (!quiet(u.buildingTarget)) stop(u);
    if (busy.length || men.length < A.least) return 0;
    const b = buildings.filter(b => b.side === 'britain' && damaged(b, A.below) && !(b.burning > 0) && quiet(b)).sort((p, q) => worth(p) - worth(q)).find(b => canAfford('britain', costOf(b)));
    return b ? send(b, nearest(b).slice(0, A.hands)) : 0;
  }
  const baseDevelop = aiDevelop;
  aiDevelop = function aiDevelopAndMend(...args) { const r = baseDevelop.apply(this, args); steward(); return r; };

  // ---- the button ----
  const chosen = () => [...selectedUnits].filter(u => !u.dead && u.side === 'france' && u.type === 'worker');
  function subject() {
    const b = selectedBuilding; if (b) return b.side === 'france' && damaged(b) ? b : null;
    const men = chosen(); return men.length ? next(men[0], cfg.reach) : null;
  }
  const baseActions = renderDynamicActions;
  renderDynamicActions = function renderActionsMending(...args) {
    const r = baseActions.apply(this, args), b = subject(); let el = actionsEl.querySelector('[data-action="building-repair"]');
    if (!b) { el?.remove(); return r; }
    if (!el) { el = makeDynamicButton('building-repair', ''); delete el.dataset.dynamic; actionsEl.prepend(el); }
    const busy = crewOf(b).length, cost = goodsText(costOf(b)), own = selectedBuilding === b;
    const html = own && busy ? `Wordt gerepareerd…<br><small>${Math.floor(b.hp / b.maxHp * 100)}% · ${busy} ${busy === 1 ? 'boer' : 'boeren'}</small>` : `Repareren<br><small>${own ? '' : label(b) + ' · '}${cost || 'gratis'}</small>`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.disabled = own && busy >= cfg.crew; el.title = 'Boeren herstellen de schade aan het gebouw. Daarna gaan ze terug naar hun werk.';
    return r;
  };
  function order() {
    const b = subject(); if (!b) return false;
    const men = chosen(), n = send(b, men.length ? men : nearest(b), !selectedBuilding);
    say('france', n ? `${n} ${n === 1 ? 'boer repareert' : 'boeren repareren'}: ${label(b).toLowerCase()}.` : crewOf(b).length ? 'Er wordt al aan dit gebouw gewerkt.' : 'Geen boeren in de buurt om te repareren.');
    updateHud(true); return n > 0;
  }
  actionsEl.addEventListener('click', e => {
    const el = e.target.closest('button[data-action="building-repair"]'); if (!el || el.disabled) return;
    if (root.__COMMAND_GATEWAY_V1__) root.__COMMAND_GATEWAY_V1__.run('action', { action: 'building-repair' }, order, selectedBuilding); else order();
  });
  const baseHud = updateHud; let shown = '';
  updateHud = function updateHudMending(...args) {
    const r = baseHud.apply(this, args), b = selectedBuilding, now = b && b.side === 'france' && b.complete && !b.dead ? b.id + ':' + Math.floor(b.hp / b.maxHp * 50) + ':' + crewOf(b).length : '';
    if (now !== shown) { shown = now; renderDynamicActions(true); }
    return r;
  };
  // Right-click with farmers chosen (v063-fixes). A field that is merely singed still takes them as farmers.
  function rightClick(b) {
    if (root.__ONLINE_MATCH_V1__?.active || b?.side !== 'france' || !damaged(b, b.type === 'farm' ? .6 : .97) || !chosen().length) return false;
    const n = send(b, chosen()); say('france', n ? `${n} ${n === 1 ? 'boer repareert' : 'boeren repareren'}: ${label(b).toLowerCase()}.` : 'Er wordt al aan dit gebouw gewerkt.'); updateHud(true); return true;
  }
  root.__MENDING_V1__ = Object.freeze({ version: '1.0', damaged, costOf, send, nearest, next, crewOf, rightClick, steward, stats: () => ({ ...stats }) });
})(window);
