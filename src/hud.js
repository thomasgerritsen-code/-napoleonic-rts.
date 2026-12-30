'use strict';
// ---------- HUD/actions ----------
  // Phones and tablets have no right mouse button: tell them to tap.
  const hudCoarsePointerV1 = window.matchMedia ? window.matchMedia('(pointer:coarse)') : null;
  function hudTouchScreenV1() { return !!hudCoarsePointerV1?.matches; }

  function setHudText(el, text) {
    const next = String(text);
    if (el.textContent !== next) el.textContent = next;
  }

  function getActionSignature() {
    const buildingPart = selectedBuilding ? `${selectedBuilding.id}:${selectedBuilding.type}:${selectedBuilding.complete}` : '-';
    const selected = [...selectedUnits].filter(u => !u.dead);
    const typeCounts = {};
    selected.forEach(u => typeCounts[u.type] = (typeCounts[u.type] || 0) + 1);
    const typePart = Object.entries(typeCounts).sort().map(([k,v]) => `${k}:${v}`).join(',');
    const mountedPart = selected.filter(u => u.type === 'officer' && u.troop === 'mounted').map(u => u.id).sort().join(',');
    const regPart = [...new Set(selected.map(u => u.regimentId).filter(Boolean))].sort().join(',');
    const economyPart = `${Math.floor(economies.france.food)}:${Math.floor(economies.france.wood)}:${Math.floor(economies.france.iron)}:${Math.floor(economies.france.stone || 0)}:${MADE_GOODS.map(k => Math.floor(economies.france[k] || 0)).join(':')}:${elapsed>=120?'guns-open':'guns-locked'}:${populationUsed('france')}:${economies.france.popCap}`;
    return `${buildingPart}|${typePart}|mounted:${mountedPart}|${regPart}|economy:${economyPart}`;
  }

  function makeDynamicButton(action, html, disabled = false) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.action = action; b.dataset.dynamic = '1'; b.innerHTML = html; b.disabled = disabled;
    return b;
  }

  const GOODS_NAME = { stone: 'steen', gold: 'goud', bread: 'brood', planks: 'planken', steel: 'staal', leather: 'leer' };
  function trainingAvailability(type) {
    const info = TRAINING[type];
    const economy = economies.france;
    const popRequired = TYPES[type]?.pop || 0;
    const shortages = [];
    const loaves = Math.max(0, (economy.bread || 0) - (info.cost.bread || 0)), made = MADE_GOODS.filter(k => (info.cost[k] || 0) > (economy[k] || 0));
    if ((info.cost.food || 0) > economy.food + loaves) shortages.push('food');
    if ((info.cost.wood || 0) > economy.wood) shortages.push('wood');
    if ((info.cost.iron || 0) > economy.iron) shortages.push('iron');
    shortages.push(...made);
    if(type==='artillery' && elapsed<120) shortages.push('technology');
    if (populationUsed('france') + popRequired > economy.popCap) shortages.push('population');
    const reasons = [];
    if (shortages.includes('food')) reasons.push(`${Math.ceil((info.cost.food || 0) - economy.food - loaves)} eten`);
    if (shortages.includes('wood')) reasons.push(`${Math.ceil((info.cost.wood || 0) - economy.wood)} hout`);
    if (shortages.includes('iron')) reasons.push(`${Math.ceil((info.cost.iron || 0) - economy.iron)} ijzer`);
    for (const k of made) reasons.push(`${Math.ceil(info.cost[k] - (economy[k] || 0))} ${GOODS_NAME[k]}`);
    if (shortages.includes('technology')) reasons.push(`artillerie beschikbaar na 120 seconden`);
    if (shortages.includes('population')) reasons.push(`${popRequired} populatieruimte`);
    return { info, popRequired, shortages, reasons };
  }

  function makeTrainingButton(action, type, label) {
    const availability = trainingAvailability(type);
    const token = (amount, symbol, key) => amount
      ? `${availability.shortages.includes(key) ? '⚠ ' : ''}${amount} ${symbol}`
      : null;
    const costs = [
      token(availability.info.cost.food, GOODS_ICON.food, 'food'),
      token(availability.info.cost.wood, '🪵', 'wood'),
      token(availability.info.cost.iron, '⛏️', 'iron'),
      ...MADE_GOODS.map(k => token(availability.info.cost[k], GOODS_ICON[k], k)),
      token(availability.popRequired, '👥', 'population')
    ].filter(Boolean).join(' · ');
    const button = makeDynamicButton(action, `${label}<br><small>${costs}</small>`, availability.shortages.length > 0);
    button.dataset.shortage = availability.shortages.join(',');
    button.dataset.costFood = String(availability.info.cost.food || 0);
    button.dataset.costWood = String(availability.info.cost.wood || 0);
    button.dataset.costIron = String(availability.info.cost.iron || 0);
    button.dataset.costPopulation = String(availability.popRequired);
    const reason = availability.reasons.length
      ? `Niet beschikbaar: ${availability.reasons.join(' en ')} tekort.`
      : 'Beschikbaar.';
    button.title = reason;
    button.setAttribute('aria-label', `${label}. Kosten: ${costs.replaceAll('⚠ ', '')}. ${reason}`);
    return button;
  }

  let actionsBuiltAt = 0;
  const actionChoice = sig => sig.replace(/\|economy:.*$/, '').replace(/(?!mounted)\b([a-z]+):\d+(?=[,|])/g, '$1');
  function renderDynamicActions(force = false) {
    const sig = getActionSignature();
    if (!force && sig === actionSignature) return;
    // The same regiments with other numbers (a man fell, a sack of grain came in): twice a second at
    // most, or the buttons are built anew all battle long, now and then right under a finger. What a
    // building offers follows the stores at once.
    const choice = actionChoice(sig), now = performance.now();
    if (!force && actionSignature && !selectedBuilding && selectedRegiments().length && choice === actionChoice(actionSignature) && now - actionsBuiltAt < 500 && now >= actionsBuiltAt) return;
    actionSignature = sig; actionsBuiltAt = now;
    actionsEl.querySelectorAll('[data-dynamic="1"]').forEach(el => el.remove());
    const fragment = document.createDocumentFragment();

    if (selectedBuilding?.complete && selectedBuilding.side === 'france') {
      if (selectedBuilding.type === 'towncenter') {
        fragment.append(makeTrainingButton('train-worker', 'worker', 'Boer'));
      }
      if (selectedBuilding.type === 'barracks') {
        fragment.append(makeTrainingButton('train-infantry', 'infantry', 'Musketier'));
        fragment.append(makeTrainingButton('train-officer', 'officer', 'Officier'));
        fragment.append(makeTrainingButton('train-drummer', 'drummer', 'Drummer'));
      }
    }

    const group = [...selectedUnits].filter(u => !u.dead && !u.routing);
    const eligible = regimentEligibility(group);
    const hasLooseRegimentMaterial = group.some(u => ['infantry','officer','drummer'].includes(u.type) && !u.regimentId && !u.loose);
    if (hasLooseRegimentMaterial) {
      fragment.append(makeDynamicButton(
        'create-regiment',
        `Maak regiment<br><small>${eligible.infantry}/12 · O${eligible.officers} · D${eligible.drummers}</small>`,
        !eligible.canCreate
      ));
    }

    const selectedFrenchRegiments = selectedRegiments().filter(reg => reg.side === 'france' && !reg.destroyed);
    if (selectedFrenchRegiments.length) {
      fragment.append(makeDynamicButton('halt', 'Halt<br><small>stop mars</small>'));
    }

    if (group.some(u => u.type === 'infantry' || u.type === 'officer')) fragment.append(makeDynamicButton('bayonet', 'Bajonet<br><small>charge</small>'));
    if (group.some(u => u.type === 'cavalry')) fragment.append(makeDynamicButton('charge', 'Cavalerie<br><small>charge</small>'));
    if (group.some(u => u.type === 'artillery')) {
      const mode = group.find(u => u.type === 'artillery').artilleryMode;
      fragment.append(makeDynamicButton('artillery-mode', mode === 'round' ? 'Kanonkogel<br><small>→ kartets</small>' : 'Kartets<br><small>→ kogel</small>'));
    }

    actionsEl.prepend(fragment);
  }

  function updateActionVisuals() {
    const regs = selectedRegiments();
    const selectedMode = regs.length === 1 ? regs[0].formation : currentFormation;
    actionsEl.querySelectorAll('[data-formation]').forEach(btn => {
      const active = btn.dataset.formation === selectedMode;
      btn.classList.toggle('active', active);
      if (btn.getAttribute('aria-pressed') !== (active ? 'true' : 'false')) {
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    });
    actionsEl.querySelectorAll('[data-action^="build-"]').forEach(btn => {
      const active = btn.dataset.action === `build-${buildMode}`;
      btn.classList.toggle('active', active);
    });
  }

  function regimentOrderState(reg) {
    const members = regimentMembers(reg).filter(u => !u.dead && !u.routing);
    if (!members.length) return { moving: false, distance: 0 };
    const c = centroid(members);
    // Marching orders keep their destination in finalTarget (targetX is not set by them).
    const goal = reg.finalTarget && Number.isFinite(reg.finalTarget.x) ? reg.finalTarget : { x: reg.targetX, y: reg.targetY };
    const dx = (goal.x ?? c.x) - c.x;
    const dy = (goal.y ?? c.y) - c.y;
    const distance = Math.hypot(dx, dy);
    return { moving: distance > 42, distance };
  }

  function regimentTacticalMetrics(reg) {
    const members = regimentMembers(reg).filter(u => !u.dead);
    let hp = 0, maxHp = 0, routing = 0;
    for (const u of members) {
      hp += Math.max(0, Number(u.hp) || 0);
      maxHp += Math.max(1, Number(u.maxHp) || 1);
      if (u.routing) routing++;
    }
    return {
      hp,
      maxHp,
      strength: maxHp ? Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100))) : 0,
      morale: Math.max(0, Math.min(100, Math.round(Number(reg?.morale) || 0))),
      routing,
      members: members.length
    };
  }

  function selectionTacticalState(regs = selectedRegiments()) {
    if (!regs.length) return { state: 'neutral', strength: 0, morale: 0, routing: 0, reforming: 0, moving: 0, pressureReasons: [] };
    const metrics = regs.map(regimentTacticalMetrics);
    const totalHp = metrics.reduce((sum, m) => sum + m.hp, 0);
    const totalMaxHp = metrics.reduce((sum, m) => sum + m.maxHp, 0);
    const totalMembers = metrics.reduce((sum, m) => sum + m.members, 0);
    const strength = totalMaxHp ? Math.round((totalHp / totalMaxHp) * 100) : 0;
    const morale = totalMembers
      ? Math.round(metrics.reduce((sum, m) => sum + (m.morale * m.members), 0) / totalMembers)
      : Math.round(metrics.reduce((sum, m) => sum + m.morale, 0) / metrics.length);
    const routing = metrics.reduce((sum, m) => sum + m.routing, 0);
    const reforming = regs.filter(reg => reg?.postCrossingReformV1322).length;
    const moving = regs.filter(reg => regimentOrderState(reg).moving).length;
    const pressureReasons = [];
    if (strength < 55) pressureReasons.push('lage sterkte');
    if (morale < 45) pressureReasons.push('lage morale');
    if (routing) pressureReasons.push(`${routing} op de vlucht`);
    let state = 'steady';
    if (pressureReasons.length) state = 'pressured';
    else if (reforming) state = 'reforming';
    else if (moving) state = 'moving';
    return { state, strength, morale, routing, reforming, moving, pressureReasons };
  }

  function regimentReformLabel(reg) {
    const reform = reg?.postCrossingReformV1322;
    if (!reform) return null;
    const progress = Math.max(0, Math.min(100, Math.round((Number(reform.progress) || 0) * 100)));
    const cohesion = Math.max(0, Math.min(100, Math.round((Number(reform.readiness) || 0) * 100)));
    return `hergroepeert ${progress}% · cohesie ${cohesion}%`;
  }

  function regimentOrderLabel(reg) {
    const order = regimentOrderState(reg);
    const march=reg.marchV063;
    const traffic=reg.crossingTrafficV068;
    const roadColumn=groupKindV06(reg)==='infantry' && march?.v064 &&
      (traffic?.forcedColumn || march.locomotionV064==='road-march');
    const formation=roadColumn
      ? (traffic?.state==='waiting' ? 'Marscolonne 4 breed · wacht' : 'Marscolonne 4 breed')
      : formationLabel(reg.formation || 'line');
    const reform = regimentReformLabel(reg);
    if (!order.moving) return `${formation} · ${reform || 'positie ingenomen'}`;
    return `${formation} · ${reform ? `${reform} · ` : ''}marcheert · ${Math.max(1, Math.round(order.distance))} m te gaan`;
  }

  function pressureSummary(tactical) {
    return tactical.state === 'pressured' && tactical.pressureReasons.length
      ? ` · onder druk (${tactical.pressureReasons.join(', ')})`
      : '';
  }

  function selectionRegimentSummaryV144(regs = selectedRegiments(), tactical = selectionTacticalState(regs)) {
    if (regs.length === 1) {
      const reg = regs[0], members = regimentMembers(reg).filter(u => !u.dead);
      const officerAlive = members.some(u => u.id === reg.officerId);
      const drummerAlive = members.some(u => u.id === reg.drummerId);
      return `${reg.name} · ${members.filter(u => u.type === 'infantry').length} musketiers · O:${officerAlive ? '✓' : '✗'} D:${drummerAlive ? '✓' : '✗'} · sterkte ${tactical.strength}% · morale ${tactical.morale}%${pressureSummary(tactical)} · ${regimentOrderLabel(reg)}`;
    }
    if (regs.length > 1) {
      const moving = tactical.moving;
      const reforming = tactical.reforming;
      const formations = [...new Set(regs.map(reg => formationLabel(reg.formation || 'line')))];
      const formationText = formations.length === 1 ? formations[0] : 'gemengde formaties';
      const reformText = reforming ? ` · ${reforming} hergroepeert` : '';
      return `${regs.length} regimenten geselecteerd · ${formationText} · sterkte ${tactical.strength}% · morale ${tactical.morale}%${pressureSummary(tactical)}${reformText} · ${moving ? `${moving} marcheert` : 'positie ingenomen'}`;
    }
    return null;
  }

  function setSelectionDetails(text, tacticalState = 'neutral') {
    setHudText(selectionDetailsEl, text);
    if (selectionDetailsEl.title !== text) selectionDetailsEl.title = text;
    if (selectionDetailsEl.dataset.tacticalState !== tacticalState) selectionDetailsEl.dataset.tacticalState = tacticalState;
    if (selectionDetailsEl.getAttribute('aria-live') !== 'polite') selectionDetailsEl.setAttribute('aria-live', 'polite');
    if (selectionDetailsEl.getAttribute('aria-atomic') !== 'true') selectionDetailsEl.setAttribute('aria-atomic', 'true');
  }

  function updateHud(forceActions = false) {
    for (const u of [...selectedUnits]) if (u.dead) selectedUnits.delete(u);
    if (selectedBuilding?.dead) selectedBuilding = null;
    recalcPopCap('france'); recalcPopCap('britain');

    const frenchLiving = livingUnits('france');
    const britishLiving = livingUnits('britain');
    const frenchRegs = activeRegiments('france');
    const britishRegs = activeRegiments('britain');
    const selectedRegs = selectedRegiments();

    setHudText(foodEl, Math.floor(economies.france.food));
    setHudText(woodEl, Math.floor(economies.france.wood));
    setHudText(document.getElementById('iron'), Math.floor(economies.france.iron));
    setHudText(populationEl, `${populationUsed('france')}/${economies.france.popCap}`);
    setHudText(frenchCountEl, frenchLiving.length);
    setHudText(britishCountEl, britishLiving.length);
    setHudText(frenchRegimentsEl, frenchRegs.length);

    setHudText(aiEconomyEl, `Economie: 🍞 ${Math.floor(economies.britain.food)} · 🪵 ${Math.floor(economies.britain.wood)} · ⛏️ ${Math.floor(economies.britain.iron)} · 👥 ${populationUsed('britain')}/${economies.britain.popCap}`);
    setHudText(aiBuildingsEl, `Gebouwen: ${livingBuildings('britain').filter(b => b.complete).length} compleet`);
    setHudText(aiRegimentsEl, `Regimenten: ${britishRegs.length}`);
    setHudText(aiPlanEl, `Plan: ${aiPlan}`);

    if (selectedBuilding) {
      const b = selectedBuilding;
      setHudText(selectionTitleEl, BUILDINGS[b.type].label);
      if (!b.complete) setSelectionDetails(`In aanbouw · ${Math.floor(b.construction * 100)}%`);
      else if (b.type === 'tower' && window.__WATCHTOWER_V1__) {
        const level = window.__WATCHTOWER_V1__.levelOf(b);
        setSelectionDetails(`Niveau ${b.towerLevel || 1}/3 · ${level.label} · ${Math.max(0, Math.floor(b.hp))}/${b.maxHp} HP · bereik ${level.range}${b.towerUpgradeTo ? ` · Upgrade ${Math.floor(b.towerUpgradeProgress * 100)}%` : ''}`);
      }
      else if (b.queue.length) setSelectionDetails(`Productie: ${b.queue[0].label} · ${Math.floor(b.production * 100)}% · queue ${b.queue.length}`);
      else setSelectionDetails(`${Math.max(0, Math.floor(b.hp))}/${b.maxHp} HP`);
    } else if (selectedUnits.size) {
      const group = [...selectedUnits];
      const tactical = selectedRegs.length ? selectionTacticalState(selectedRegs) : null;
      const regSummary = tactical ? selectionRegimentSummaryV144(selectedRegs, tactical) : null;
      if (regSummary) {
        const reg = selectedRegs[0], rank = selectedRegs.length === 1 && window.__REGIMENT_EXPERIENCE__?.rankOf(reg);
        setHudText(selectionTitleEl, selectedRegs.length === 1 ? `${rank ? rank.label + ' · ' : ''}${reg.name}` : `${selectedRegs.length} regimenten`);
        const honours = rank ? `${window.__REGIMENT_EXPERIENCE__.summary(reg)} · ` : '';
        setSelectionDetails(honours + regSummary, tactical.state);
      } else {
        const workers = group.filter(u => u.type === 'worker').length;
        const inf = group.filter(u => u.type === 'infantry').length;
        const off = group.filter(u => u.type === 'officer').length;
        const drum = group.filter(u => u.type === 'drummer').length;
        setHudText(selectionTitleEl, group.length === 1 ? group[0].loose && window.__TROOPS_V1__?.kinds[group[0].troop]?.label || TYPES[group[0].type].label : `${group.length} eenheden`);
        setSelectionDetails(workers
          ? `${workers} boeren · ${hudTouchScreenV1() ? 'tik op een grondstof' : 'rechtsklik op grondstof'} om te verzamelen`
          : group.every(u => u.loose) ? 'Tik een vijand aan om te besluipen, of een toren om erin te klimmen'
          : `Losse troepen · musketiers ${inf} · officier ${off} · drummer ${drum}`);
      }
    } else {
      setHudText(selectionTitleEl, 'Niets geselecteerd');
      setSelectionDetails(window.NRTS_CONFIG?.regimentOrders ? `Voor regiment: 12 tot ${window.NRTS_CONFIG.regimentOrders.maxInfantry} musketiers + 1 officier + 1 drummer selecteren.` : 'Voor regiment: 12 musketiers + 1 officier + 1 drummer selecteren.');
    }

    renderDynamicActions(forceActions);
    updateActionVisuals();
  }
