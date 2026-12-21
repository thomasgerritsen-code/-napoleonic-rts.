'use strict';
// Spelerteksten. Older layers still write their developer release notes
// ("v0.7.1: vloeiende bataljonsmars ...") into the status line when a battle
// starts, and the enemy panel shows the AI's strategy in English. The player
// sees a starting tip and Dutch words instead; the game state (aiPlan,
// aiStrategyV06) is untouched, only what is shown changes.
// Also keeps the side panels and the Overzicht button clear of the top bar
// on a computer screen, and says why a farmer's work button is still grey.
(function installPlayerText(root) {
  if (root.__PLAYER_TEXT__ || typeof statusEl === 'undefined' || !statusEl) return;
  const START_TIP = 'Zet je boeren aan het werk en bouw een kazerne.';
  const DEV_NOTE = /^v\d+(\.\d+)+[a-z]?:/i;
  // Words the AI layers use internally, as the player reads them.
  const PLAN_WORDS = [
    [/\baggressive\b/g, 'aanvallend'], [/\bbalanced\b/g, 'afwachtend'], [/\bdefensive\b/g, 'verdedigend'],
    [/AI ontwikkeling: worker\b/g, 'boer trainen'], [/AI ontwikkeling: infantry\b/g, 'musketier trainen'],
    [/AI ontwikkeling: officer\b/g, 'officier trainen'], [/AI ontwikkeling: drummer\b/g, 'drummer trainen'],
    [/AI ontwikkeling: barracks\b/g, 'kazerne bouwen'], [/AI ontwikkeling: house\b/g, 'woning bouwen'],
    [/\bBarracks\b/g, 'Kazerne'], [/\bHouse\b/g, 'Woning'], [/\bTown Center\b/g, 'Hoofdkwartier']
  ];
  const state = { tipsShown: 0, plansTranslated: 0, overviewPlaced: 0, overviewTop: null };

  function tidyStatus() {
    if (DEV_NOTE.test(statusEl.textContent)) { statusEl.textContent = START_TIP; state.tipsShown++; }
  }
  tidyStatus();
  new MutationObserver(tidyStatus).observe(statusEl, { childList: true, characterData: true, subtree: true });

  let lastPlaced = 0;
  const planEl = typeof aiPlanEl !== 'undefined' ? aiPlanEl : document.getElementById('aiPlan');
  function tidyPlan() {
    if (!planEl) return;
    const text = planEl.textContent;
    let shown = text;
    for (const [word, dutch] of PLAN_WORDS) shown = shown.replace(word, dutch);
    if (shown === text) return;
    planEl.textContent = shown;
    state.plansTranslated++;
  }
  // The HUD rewrites the plan on every update, so translate right after it.
  if (planEl && typeof updateHud === 'function') {
    const updateHudBeforePlayerText = updateHud;
    updateHud = function updateHudPlayerText(...args) {
      const result = updateHudBeforePlayerText.apply(this, args);
      tidyPlan();
      // The HUD panels show after loading without changing size: check the
      // Overzicht place now and then (at most once a second).
      const now = performance.now();
      if (now - lastPlaced > 1000) { lastPlaced = now; placeOverview(); }
      return result;
    };
    tidyPlan();
  }

  // Computer screen: the top bar ends at "Geluid aan" and the enemy panel sits
  // under it on the right, so the Overzicht button goes just below that panel.
  // Phones keep the button's own place (the panel is hidden there).
  const desk = root.matchMedia ? root.matchMedia('(pointer:fine) and (min-width:861px)') : null;
  function placeOverview() {
    const button = document.getElementById('isoOverviewToggle');
    if (!button) return;
    state.overviewPlaced++;
    lastPlaced = performance.now();
    const panel = document.querySelector('.hud.objective');
    // The top bar wraps to two rows (wind, weather, Gebieden) on most computer
    // screens; the side panels start under it instead of covering the wind.
    const bar = document.querySelector('header.topbar');
    if (desk?.matches && bar) {
      const top = `${Math.max(84, Math.round(bar.getBoundingClientRect().bottom + 8))}px`;
      for (const side of [panel, document.querySelector('.hud.help')]) if (side && side.style.top !== top) side.style.top = top;
    }
    // A fixed panel has no offsetParent: look at its box and style instead.
    const visible = panel && panel.getClientRects().length > 0 && getComputedStyle(panel).visibility !== 'hidden';
    if (desk?.matches && visible) button.style.top = `${Math.round(panel.getBoundingClientRect().bottom + 8)}px`;
    else button.style.top = '58px';
    state.overviewTop = button.style.top;
  }
  function watchOverview() {
    placeOverview();
    const panel = document.querySelector('.hud.objective');
    if (panel && root.ResizeObserver) new ResizeObserver(placeOverview).observe(panel);
    root.addEventListener('resize', placeOverview);
    desk?.addEventListener?.('change', placeOverview);
  }
  if (document.readyState === 'complete') watchOverview();
  else root.addEventListener('load', watchOverview, { once: true });

  // Werkknoppen of a selected farmer (Werk op akker, Werk in mijn, Hout hakken)
  // are grey until there is a place to work; say why instead of "boeren
  // inzetten". What the buttons do is unchanged.
  const own = type => typeof buildings === 'undefined' ? [] : buildings.filter(b => b.type === type && b.side === 'france' && !b.dead);
  function workHint(action) {
    if (action === 'farm-assign') return own('farm').length ? 'akker wordt nog gebouwd' : 'bouw eerst een akker';
    if (action === 'mine-assign') {
      const mines = own('mine');
      return !mines.length ? 'bouw eerst een mijn' : mines.some(b => b.complete) ? 'mijn is uitgeput' : 'mijn wordt nog gebouwd';
    }
    if (action === 'lumber-assign') {
      const camps = own('lumbercamp');
      return !camps.length ? 'bouw eerst een kamp' : camps.some(b => b.complete) ? 'geen bomen bij je kamp' : 'kamp wordt nog gebouwd';
    }
    return null;
  }
  const WORK_ACTIONS = ['farm-assign', 'mine-assign', 'lumber-assign'];
  function explainWork() {
    if (typeof actionsEl === 'undefined' || !actionsEl) return;
    for (const action of WORK_ACTIONS) {
      const button = actionsEl.querySelector(`[data-action="${action}"]`);
      const small = button?.querySelector('small');
      if (!small) continue;
      if (!('usual' in button.dataset)) button.dataset.usual = small.textContent;
      const text = button.disabled ? workHint(action) : button.dataset.usual;
      if (small.textContent !== text) { small.textContent = text; state.workHints++; }
      const title = button.disabled ? `Nog niet mogelijk: ${text}` : '';
      if (button.title !== title) button.title = title;
    }
  }
  state.workHints = 0;
  if (typeof renderDynamicActions === 'function') {
    const renderBeforeWorkHints = renderDynamicActions;
    renderDynamicActions = function renderWithWorkHints(...args) {
      const result = renderBeforeWorkHints.apply(this, args);
      explainWork();
      return result;
    };
  }

  root.__PLAYER_TEXT__ = Object.freeze({ START_TIP, state: () => ({ ...state }), placeOverview, workHint });
})(window);
