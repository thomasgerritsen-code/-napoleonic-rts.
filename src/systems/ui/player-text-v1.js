'use strict';
// Spelerteksten. Older layers still write their developer release notes
// ("v0.7.1: vloeiende bataljonsmars ...") into the status line when a battle
// starts, and the enemy panel shows the AI's strategy in English. The player
// sees a starting tip and Dutch words instead; the game state (aiPlan,
// aiStrategyV06) is untouched, only what is shown changes.
// Also keeps the side panels and the Overzicht button clear of the top bar
// on a computer screen, says why a farmer's work button is still grey, and
// speaks of tapping (not clicking) when a building is placed on a phone.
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
  // Building names that still have their English label (BUILDINGS[type].label)
  // when a game message names them: "Barracks wordt gebouwd."
  const BUILDING_WORDS = [
    [/\bArtillery Foundry\b/g, 'Geschutsgieterij'], [/\bTown Center\b/g, 'Hoofdkwartier'],
    [/\bBarracks\b/g, 'Kazerne'], [/\bHouse\b/g, 'Woning'], [/\bStable\b/g, 'Stal']
  ];
  const dutch = text => BUILDING_WORDS.reduce((t, [word, nl]) => t.replace(word, nl), String(text));
  const state = { tipsShown: 0, plansTranslated: 0, overviewPlaced: 0, overviewTop: null };

  function tidyStatus() {
    const text = statusEl.textContent;
    if (DEV_NOTE.test(text)) { statusEl.textContent = START_TIP; state.tipsShown++; return; }
    const shown = dutch(text);
    if (shown !== text) statusEl.textContent = shown;
  }
  tidyStatus();
  new MutationObserver(tidyStatus).observe(statusEl, { childList: true, characterData: true, subtree: true });

  let lastPlaced = 0;
  const planEl = typeof aiPlanEl !== 'undefined' ? aiPlanEl : document.getElementById('aiPlan');
  function tidyPlan() {
    if (!planEl) return;
    const text = planEl.textContent;
    let shown = text;
    for (const [word, nl] of PLAN_WORDS) shown = shown.replace(word, nl);
    shown = dutch(shown);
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
      const low = Math.ceil(bar.getBoundingClientRect().bottom), top = `${document.body.classList.contains('period') ? low : Math.max(84, low + 8)}px`;
      for (const side of [panel, document.querySelector('.hud.help')]) if (side && side.style.top !== top) side.style.top = top;
      // Low screens (a 1024×640 laptop): the side panels end above the bottom
      // bar and scroll instead of running under it. Only a panel that has to
      // scroll takes the mouse; otherwise clicks pass through to the map.
      const floor = document.querySelector('.hud.bottombar');
      const bottom = floor && floor.getClientRects().length ? floor.getBoundingClientRect().top : root.innerHeight;
      const max = `${Math.max(48, Math.floor(bottom - parseInt(top, 10) - 8))}px`;
      for (const side of [panel, document.querySelector('.hud.help')]) {
        if (!side) continue;
        if (side.style.maxHeight !== max) { side.style.maxHeight = max; side.style.overflowY = 'auto'; }
        const scrolls = side.scrollHeight > side.clientHeight + 1 ? 'auto' : '';
        if (side.style.pointerEvents !== scrolls) side.style.pointerEvents = scrolls;
      }
    }
    // A fixed panel has no offsetParent: look at its box and style instead.
    const visible = panel && panel.getClientRects().length > 0 && getComputedStyle(panel).visibility !== 'hidden';
    if (desk?.matches && visible) button.style.top = `${Math.round(panel.getBoundingClientRect().bottom + 8)}px`;
    else button.style.top = '58px';
    // Tablets and phones held sideways show the enemy panel too, but there
    // Overzicht and Gebieden keep their place at the top right: the panel goes
    // under them, and scrolls if the screen is too low for all of it.
    if (!desk?.matches && visible) {
      const above = [button, document.getElementById('territoriesButton')]
        .filter(e => e && e.getClientRects().length)
        .reduce((low, e) => Math.max(low, e.getBoundingClientRect().bottom), 76);
      const top = Math.round(above + 8);
      if (panel.style.top !== `${top}px`) panel.style.top = `${top}px`;
      const floor = document.querySelector('.hud.bottombar');
      const room = (floor && floor.getClientRects().length ? floor.getBoundingClientRect().top : root.innerHeight) - top - 8;
      const max = `${Math.max(48, Math.floor(room))}px`;
      if (panel.style.maxHeight !== max) { panel.style.maxHeight = max; panel.style.overflowY = 'auto'; }
    } else if (!desk?.matches && panel?.style.maxHeight) { panel.style.maxHeight = ''; panel.style.overflowY = ''; panel.style.pointerEvents = ''; }
    const help = document.querySelector('.hud.help');
    if (!desk?.matches && help?.style.maxHeight) { help.style.maxHeight = ''; help.style.overflowY = ''; help.style.pointerEvents = ''; }
    state.overviewTop = button.style.top;
  }
  function watchOverview() {
    placeOverview();
    const panel = document.querySelector('.hud.objective');
    if (root.ResizeObserver) {
      // The bottom bar grows when a selection brings more buttons.
      const watch = new ResizeObserver(placeOverview);
      for (const el of [panel, document.querySelector('.hud.bottombar')]) if (el) watch.observe(el);
    }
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

  // Placing a building on a phone: there is no mouse and no Esc key, and the
  // hint has to lie above the clock and the Overzicht button.
  const touch = root.matchMedia ? root.matchMedia('(pointer:coarse)') : null;
  const buildHint = typeof buildHintEl !== 'undefined' ? buildHintEl : document.getElementById('buildHint');
  const TAP_HINT = 'Tik op het terrein om te bouwen';
  function tidyBuildHint() {
    if (!buildHint || !touch?.matches) return;
    if (/^Klik op het terrein om te bouwen/.test(buildHint.textContent)) buildHint.textContent = TAP_HINT;
  }
  if (buildHint) {
    tidyBuildHint();
    new MutationObserver(tidyBuildHint).observe(buildHint, { childList: true, characterData: true, subtree: true });
    const style = document.createElement('style');
    style.textContent = '@media (pointer:coarse){#buildHint.build-hint{z-index:46}}';
    document.head.appendChild(style);
  }

  // The Stal button of a farmer's build menu still read "Stable".
  function tidyMenu() {
    const stable = typeof actionsEl !== 'undefined' && actionsEl?.querySelector('[data-action="build-stable"]');
    const first = stable?.firstChild;
    if (first?.nodeType === 3 && first.textContent.trim() === 'Stable') first.textContent = 'Stal';
  }
  if (typeof renderDynamicActions === 'function') {
    const renderBeforeMenuText = renderDynamicActions;
    renderDynamicActions = function renderWithMenuText(...args) {
      const result = renderBeforeMenuText.apply(this, args);
      tidyMenu();
      return result;
    };
  }
  tidyMenu();

  // "Hier kun je niet bouwen." gets its reason, from the placement rules
  // (src/systems/world/building-placement.js). Placement itself is unchanged.
  const SPOT_REASON = {
    edge: 'te dicht bij de rand van de kaart', building: 'er staat al een gebouw',
    river: 'te dicht bij de rivier', road: 'de weg moet vrij blijven', village: 'te dicht bij het dorp', field: 'kies een akker die oplicht'
  };
  const REFUSED = 'Hier kun je niet bouwen.';
  function refusedWhy(type, x, y) {
    const why = SPOT_REASON[root.__BUILD_PLACEMENT_V2__?.blocker?.(type, x, y)];
    return why ? `Hier kun je niet bouwen: ${why}.` : REFUSED;
  }
  if (typeof placeBuilding === 'function') {
    const placeBeforeReasons = placeBuilding;
    const placeWithReasons = function placeBuildingWithReasons(type, x, y, ...rest) {
      const result = placeBeforeReasons.call(this, type, x, y, ...rest);
      if (statusEl.textContent === REFUSED) statusEl.textContent = refusedWhy(type, x, y);
      return result;
    };
    // Other layers mark this function (command gateway): keep their marks.
    placeBuilding = Object.assign(placeWithReasons, placeBeforeReasons);
  }

  root.__PLAYER_TEXT__ = Object.freeze({ START_TIP, TAP_HINT, state: () => ({ ...state }), placeOverview, workHint, dutch, refusedWhy });
})(window);
