'use strict';
// ---------- House growth v1 (open map, NRTS_CONFIG.houses) ----------
// A house is enlarged instead of building ever more small ones: from a cottage to a large
// dwelling to a town house, on the same plot. The people stay in it meanwhile. The British
// commander enlarges his houses too once he has a few. What a house is stands in plain
// values with the building, so it holds online.
(function installHouseGrowthV1(root) {
  const cfg = root.NRTS_CONFIG?.houses;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installHouseGrowthV1(root), { once: true }); return; }
  if (root.__HOUSE_GROWTH_V1__ || typeof recalcPopCap !== 'function') return;
  const stats = { started: 0, grown: 0, ai: 0 }, last = cfg.levels.length;
  const levelOf = b => cfg.levels[(b?.houseLevel || 1) - 1];
  const extra = b => levelOf(b).pop - cfg.levels[0].pop;
  const can = b => !!b && !b.dead && b.complete && b.type === 'house' && !b.houseGrowing && (b.houseLevel || 1) < last;

  function grow(b) {
    if (!can(b) || gameOver) return false;
    const next = cfg.levels[b.houseLevel || 1]; if (!canAfford(b.side, next.cost)) return false;
    pay(b.side, next.cost); b.houseGrowing = true; b.houseProgress = 0; stats.started++;
    if (b.side === 'france') { statusEl.textContent = `De woning wordt uitgebreid tot ${next.label.toLowerCase()} (${next.seconds} s).`; actionSignature = ''; }
    return true;
  }
  const baseCap = recalcPopCap;
  recalcPopCap = function recalcPopCapWithHouses(side) {
    baseCap(side); let n = 0;
    for (const b of buildings) if (b.houseLevel > 1 && !b.dead && b.complete && b.side === side && b.type === 'house') n += extra(b);
    economies[side].popCap += n;
  };
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithHouses(dt) {
    const r = baseBuildings(dt);
    for (const b of buildings) {
      if (!b.houseGrowing || b.dead) continue;
      const next = cfg.levels[b.houseLevel || 1]; b.houseProgress = Math.min(1, b.houseProgress + dt / next.seconds);
      if (b.houseProgress < 1) continue;
      // Damage stays: enlarging is no free repair.
      b.hp = Math.max(1, b.hp / b.maxHp * next.hp); b.maxHp = next.hp; b.houseLevel = (b.houseLevel || 1) + 1; b.houseGrowing = false; b.houseProgress = 0; stats.grown++;
      recalcPopCap(b.side);
      if (b.side === 'france') { statusEl.textContent = `${next.label} klaar: plaats voor ${next.pop} mensen.`; actionSignature = ''; }
    }
    return r;
  };
  if (typeof aiBuild === 'function') {
    const base = aiBuild;
    aiBuild = function aiBuildOrEnlarge(type, ...args) {
      if (type === 'house' && !root.__NRTS_HUMAN_BRITAIN__) {
        const own = buildings.filter(b => !b.dead && b.side === 'britain' && b.type === 'house');
        if (own.length >= cfg.aiFrom && !own.some(b => b.houseGrowing)) { const b = own.find(can); if (b && grow(b)) { stats.ai++; return true; } }
      }
      return base.call(this, type, ...args);
    };
  }

  // ---- the button ----
  const own = () => { const b = selectedBuilding; return b && !b.dead && b.complete && b.type === 'house' && b.side === 'france' ? b : null; };
  function ensureButton() {
    const b = own(); let el = actionsEl.querySelector('[data-action="house-upgrade"]');
    if (!b) { el?.remove(); return; }
    if (!el) { el = makeDynamicButton('house-upgrade', ''); delete el.dataset.dynamic; actionsEl.appendChild(el); }
    const level = b.houseLevel || 1, next = cfg.levels[level];
    const html = b.houseGrowing ? `Wordt uitgebreid…<br><small>${next.label} · ${Math.floor(b.houseProgress * 100)}%</small>`
      : next ? `Uitbreiden<br><small>${next.label} · ${next.pop} mensen · ${goodsText(next.cost)}</small>` : `${levelOf(b).label}<br><small>${levelOf(b).pop} mensen · grootste huis</small>`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.disabled = !can(b) || !canAfford('france', next.cost);
    el.title = next ? `Van ${levelOf(b).pop} naar ${next.pop} mensen op dezelfde plek. De bewoners blijven er tijdens het werk.` : 'Dit huis kan niet verder groeien.';
  }
  const baseRender = renderDynamicActions;
  renderDynamicActions = function renderActionsWithHouses(...args) { const r = baseRender.apply(this, args); ensureButton(); return r; };
  actionsEl.addEventListener('click', e => {
    const el = e.target.closest('button[data-action="house-upgrade"]'), b = own(); if (!el || el.disabled || !b) return;
    const run = () => { const ok = grow(b); updateHud(true); return ok; };
    if (root.__COMMAND_GATEWAY_V1__) root.__COMMAND_GATEWAY_V1__.run('action', { action: 'house-upgrade' }, run, b); else run();
  });
  const baseHud = updateHud;
  updateHud = function updateHudWithHouses(...args) {
    const r = baseHud.apply(this, args), b = own();
    if (b) { ensureButton(); setHudText(selectionTitleEl, levelOf(b).label); }
    return r;
  };
  root.__HOUSE_GROWTH_V1__ = Object.freeze({ version: '1.0', grow, can, levelOf, stats: () => ({ ...stats }) });
})(window);
