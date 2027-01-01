'use strict';
// ---------- Regiments ----------
  function officerCanLead(unit, kind = 'infantry') {
    if (unit?.type !== 'officer') return false;
    const mounted = unit.troop === 'mounted';
    // The older 2D test map has no mounted training; the playable iso army does.
    if (kind === 'cavalry') return window.NRTS_CONFIG?.troops?.kinds?.mounted ? mounted : !mounted;
    return kind === 'infantry' && !mounted;
  }

  function freeUnits(side, type) {
    return livingUnits(side).filter(u => u.type === type && !u.regimentId && !u.loose && !u.routing);
  }

  function regimentEligibility(group) {
    const free = group.filter(u => !u.dead && !u.routing && !u.regimentId && !u.loose);
    const infantry = free.filter(u => u.type === 'infantry');
    const officers = free.filter(u => officerCanLead(u, 'infantry'));
    const drummers = free.filter(u => u.type === 'drummer');
    return {
      infantry: infantry.length,
      officers: officers.length,
      drummers: drummers.length,
      canCreate: infantry.length >= 12 && officers.length >= 1 && drummers.length >= 1
    };
  }

  function normalizeFacing(angle) {
    if (!Number.isFinite(angle)) return -Math.PI / 2;
    let result = angle;
    while (result > Math.PI) result -= Math.PI * 2;
    while (result <= -Math.PI) result += Math.PI * 2;
    return result;
  }

  function rotateFormationOffset(ox, oy, facing) {
    // Local formation coordinates use -Y as the front. Rotating by facing + 90deg
    // makes that front axis point exactly along the regiment's world-space facing.
    const theta = normalizeFacing(facing) + Math.PI / 2;
    const c = Math.cos(theta), s = Math.sin(theta);
    return { ox: ox * c - oy * s, oy: ox * s + oy * c };
  }

  function regimentMoveSpacing(reg) {
    const mode = reg?.formation || 'line';
    if (mode === 'line') return 340;
    if (mode === 'square') return 190;
    return 150;
  }

  // All fields of a regiment from the start, as with blankUnit in core.js, for the same reason.
  function blankRegiment() {
    return {
      id: 0, side: 'france', name: '', memberIds: null, officerId: null, drummerId: null, formation: 'line', facing: 0,
      morale: 100, destroyed: false, targetX: 0, targetY: 0, formedAt: 0, formedInfantryCount: 0,
      kind: undefined, crewIds: undefined, initialStrength: undefined, brokenReason: undefined, targetFacing: undefined, troop: undefined,
      engagementV069: undefined, engagementLockV070: undefined, manualDisengageUntilV070: undefined, disciplineStatusV2: undefined, disciplineV1: undefined, commandBonusV2: undefined,
      bracedAt: undefined, supply: undefined, supplyTold: undefined, stanceCheckAt: undefined, stanceLast: undefined, folkHunt: undefined,
      formationTrafficV132: undefined, formationTrafficOrderedAtV132: undefined, artilleryBridgeHoldV068: undefined, crossingTrafficV068: undefined, crossingClearedV068: undefined, path: undefined,
      pathIndex: undefined, finalTarget: undefined, finalFacing: undefined, routePlanV065: undefined, routeRoadsV066: undefined, routeCrossingsV067: undefined,
      villageNavigationV7: undefined, navigationV2: undefined, leavingFor: undefined, cohesionPhase: undefined, cohesion: undefined, cohesionSince: undefined,
      trenchCheckAt: undefined, trenchLast: undefined, trenchStill: undefined, trenchId: undefined, marchV063: undefined, movementPhaseV063: undefined,
      kinematicV070: undefined, kinematicEnableAtV070: undefined, kinematicCommandV070: undefined, crewApproachV1: undefined, fortWatch: undefined, fortWatchFree: undefined,
      fortPost: undefined, fortOrder: undefined, fortHold: undefined, defend: undefined, aiOrderDisciplineV1322: undefined, proximityEngagementV1: undefined,
      nerveV1: undefined, orderlyFallbackV289: undefined, regroupV290: undefined, officerLost: undefined, drummerLost: undefined, brokenAt: undefined,
      victories: undefined, rank: undefined,
      postCrossingReformV1322: undefined, housePost: undefined, houseMark: undefined, skirmish: undefined, wallMark: undefined, wallSince: undefined,
      wallSeen: undefined, stormAgain: undefined, fortLost: undefined, fortDriven: undefined, fortTry: undefined, careAt: undefined,
      trenchClaim: undefined, customName: undefined, reformedAt: undefined, roundBridgeAt: undefined
    };
  }

  function createRegiment(side, candidateUnits, name = null) {
    const free = candidateUnits.filter(u => !u.dead && u.side === side && !u.routing && !u.regimentId && !u.loose);
    const infantry = free.filter(u => u.type === 'infantry').slice(0, 36);
    const officer = free.find(u => officerCanLead(u, 'infantry'));
    const drummer = free.find(u => u.type === 'drummer');
    if (infantry.length < 12 || !officer || !drummer) return null;

    const members = [...infantry, officer, drummer];
    const reg = Object.assign(blankRegiment(), {
      id: nextRegimentId++,
      side,
      name: name || `${side === 'france' ? 'Frans' : 'Brits'} Regiment ${nextRegimentId - 1}`,
      memberIds: members.map(u => u.id),
      officerId: officer.id,
      drummerId: drummer.id,
      formation: 'line',
      facing: -Math.PI / 2,
      morale: 100,
      destroyed: false,
      targetX: centroid(members).x,
      targetY: centroid(members).y,
      formedAt: elapsed,
      formedInfantryCount: infantry.length
    });
    members.forEach(u => { u.regimentId = reg.id; u.morale = Math.max(u.morale, 90); });
    regiments.push(reg);
    arrangeFacingRegimentV146(reg, reg.targetX, reg.targetY, 'line', reg.facing);
    return reg;
  }

  function refreshRegiment(reg) {
    if (!reg || reg.destroyed) return;
    const members = regimentMembers(reg);
    if (!members.length) { reg.destroyed = true; return; }

    const officerAlive = members.some(u => u.id === reg.officerId && !u.dead);
    const drummerAlive = members.some(u => u.id === reg.drummerId && !u.dead);
    const average = members.reduce((s, u) => s + u.morale, 0) / members.length;
    reg.morale = Math.max(0, Math.min(100, average + (officerAlive ? 5 : -20) + (drummerAlive ? 5 : -8)));

    if (!officerAlive && !reg.officerLost) {
      reg.officerLost = true;
      members.forEach(u => { u.morale = Math.max(0, u.morale - 25); });
    }
    if (!drummerAlive && !reg.drummerLost) {
      reg.drummerLost = true;
      members.forEach(u => { u.morale = Math.max(0, u.morale - 10); });
    }

    const combatMembers = members.filter(u => ['infantry','officer','drummer'].includes(u.type));
    if (combatMembers.length < 5) reg.destroyed = true;
  }

  // Open map: a square two full ranks deep, officer and drummer inside; nobody shares a
  // place, and there is a front rank to kneel. Null where the old square still holds.
  function squareOffsets(infantry, officer, drummer) {
    if (!window.NRTS_CONFIG?.troopPhysics || infantry.length < 24) return null;
    const result = new Map(), wide = Math.ceil((infantry.length + 16) / 8), gap = 18;
    const ring = (n, count, from) => {
      const h = (n - 1) * gap / 2, all = 4 * (n - 1);
      for (let i = 0; i < count; i++) {
        const k = i * all / count, face = Math.floor(k / (n - 1)), t = -h + (k - face * (n - 1)) * gap;
        const [ox, oy] = face === 0 ? [h, t] : face === 1 ? [-t, h] : face === 2 ? [-h, -t] : [t, -h];
        result.set(infantry[from + i].id, { ox, oy });
      }
    };
    const outer = Math.min(infantry.length, 4 * (wide - 1));
    ring(wide, outer, 0); ring(wide - 2, infantry.length - outer, outer);
    if (officer) result.set(officer.id, { ox: 0, oy: 0 });
    if (drummer) result.set(drummer.id, { ox: -18, oy: 0 });
    return result;
  }

  function regimentRoleOffsets(reg, mode) {
    const members = regimentMembers(reg);
    if (reg.kind === 'cavalry') {
      const riders = members.filter(u => u.type === 'cavalry');
      const result = new Map();
      const files = mode === 'column' ? Math.min(3, Math.max(2, riders.length)) : Math.max(2, Math.ceil(riders.length / 2));
      riders.forEach((u, i) => result.set(u.id, { ox: (i % files - (files - 1) / 2) * 29, oy: Math.floor(i / files) * 31 }));
      const officer = members.find(u => u.id === reg.officerId);
      if (officer) result.set(officer.id, { ox: 0, oy: -22 });
      return result;
    }
    const infantry = members.filter(u => u.type === 'infantry');
    const officer = members.find(u => u.id === reg.officerId);
    const drummer = members.find(u => u.id === reg.drummerId);
    const two = mode === 'square' && squareOffsets(infantry, officer, drummer); if (two) return two;
    const result = new Map();

    let cols, sx = 18, sy = 19;
    if (mode === 'line') cols = Math.min(18, infantry.length);
    else if (mode === 'column') { cols = Math.min(4, infantry.length); sx = 19; sy = 18; }
    else cols = Math.max(4, Math.ceil(Math.sqrt(infantry.length)));

    const rows = Math.max(1, Math.ceil(infantry.length / cols));
    infantry.forEach((u, i) => {
      const row = Math.floor(i / cols), col = i % cols;
      let ox = (col - (cols - 1) / 2) * sx;
      let oy = (row - (rows - 1) / 2) * sy;
      if (mode === 'square' && infantry.length >= 12) {
        const side = Math.ceil(Math.sqrt(infantry.length));
        const perimeter = Math.max(4, side * 4 - 4), k = i % perimeter, s = (side - 1) * sx;
        if (k < side) { ox = -s / 2 + k * sx; oy = -s / 2; }
        else if (k < side * 2 - 1) { ox = s / 2; oy = -s / 2 + (k - side + 1) * sy; }
        else if (k < side * 3 - 2) { ox = s / 2 - (k - (side * 2 - 1) + 1) * sx; oy = s / 2; }
        else { ox = -s / 2; oy = s / 2 - (k - (side * 3 - 2) + 1) * sy; }
      }
      result.set(u.id, { ox, oy });
    });

    if (officer) result.set(officer.id, { ox: 0, oy: mode === 'column' ? -rows * sy / 2 - 18 : -rows * sy / 2 - 20 });
    if (drummer) result.set(drummer.id, { ox: -22, oy: mode === 'column' ? -rows * sy / 2 - 18 : -rows * sy / 2 - 20 });
    return result;
  }

  function arrangeFacingRegimentV146(reg, x, y, mode = reg.formation || 'line', facing = reg.facing ?? -Math.PI / 2) {
    if (!reg || reg.destroyed) return;
    reg.formation = mode;
    reg.facing = normalizeFacing(facing);
    reg.targetX = x; reg.targetY = y;
    const offsets = regimentRoleOffsets(reg, mode);
    for (const u of regimentMembers(reg)) {
      const local = offsets.get(u.id) || { ox: 0, oy: 0 };
      const o = rotateFormationOffset(local.ox, local.oy, reg.facing);
      u.task = null; u.resourceTarget = null;
      u.targetX = Math.max(20, Math.min(WORLD.width - 20, x + o.ox));
      u.targetY = Math.max(20, Math.min(WORLD.height - 20, y + o.oy));
    }
  }

  // Keep the established global API for legacy callers, while all v146 movement paths
  // use the version-bound helper above so later legacy scripts cannot replace its behavior.
  function arrangeRegiment(reg, x, y, mode = reg.formation || 'line', facing = reg.facing ?? -Math.PI / 2) {
    return arrangeFacingRegimentV146(reg, x, y, mode, facing);
  }

  function selectedRegiments() {
    const ids = [...new Set([...selectedUnits].map(u => u.regimentId).filter(Boolean))];
    return ids.map(getRegiment).filter(Boolean);
  }

  function selectWholeRegiment(reg) {
    if (!reg) return;
    selectedBuilding = null;
    selectedUnits.clear();
    regimentMembers(reg).forEach(u => selectedUnits.add(u));
  }

  function makePlayerRegiment() {
    const group = [...selectedUnits];
    const eligibility = regimentEligibility(group);
    if (!eligibility.canCreate) {
      statusEl.textContent = `Regiment vereist 12 musketiers + 1 officier te voet + 1 drummer (nu ${eligibility.infantry}/${eligibility.officers}/${eligibility.drummers}).`;
      return;
    }
    const reg = createRegiment('france', group);
    if (!reg) return;
    selectWholeRegiment(reg);
    currentFormation = 'line';
    actionSignature = '';
    statusEl.textContent = `${reg.name} gevormd: officier en drummer toegewezen.`;
    updateHud(true);
  }

  function applyFormationNow(mode) {
    currentFormation = mode;
    const regs = selectedRegiments();
    if (regs.length) {
      for (const reg of regs) {
        const c = centroid(regimentMembers(reg));
        arrangeFacingRegimentV146(reg, c.x, c.y, mode, reg.facing);
      }
      statusEl.textContent = `${formationLabel(mode)} toegepast op ${regs.length} regiment${regs.length > 1 ? 'en' : ''}.`;
    } else {
      const group = [...selectedUnits].filter(u => !u.dead && !u.routing);
      commandLooseFormation(group, centroid(group).x, centroid(group).y, mode);
      statusEl.textContent = group.length ? `${formationLabel(mode)} toegepast op losse troepen.` : `Formatie ingesteld op ${formationLabel(mode)}.`;
    }
    updateHud();
  }

  function commandLooseFormation(group, x, y, mode) {
    if (!group.length) return;
    const n = group.length;
    let cols = mode === 'line' ? Math.min(24, n) : mode === 'column' ? Math.min(4, Math.ceil(Math.sqrt(n))) : Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols), sx = 18, sy = 19;
    group.forEach((u, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      u.resourceExhaustedStop = false;
      u.targetX = x + (col - (cols - 1) / 2) * sx;
      u.targetY = y + (row - (rows - 1) / 2) * sy;
      u.task = null;
    });
  }


  function haltSelectedRegiments() {
    const regs = selectedRegiments().filter(reg => reg.side === 'france' && !reg.destroyed);
    if (!regs.length) return 0;

    for (const reg of regs) {
      const members = regimentMembers(reg).filter(unit => !unit.dead && !unit.routing);
      if (!members.length) continue;
      const center = centroid(members);

      // Cancel every active movement authority without rebuilding or changing formation.
      reg.path = null;
      reg.pathIndex = 0;
      reg.marchV063 = null;
      reg.finalTarget = { x: center.x, y: center.y };
      reg.finalFacing = null;
      reg.targetX = center.x;
      reg.targetY = center.y;
      reg.targetFacing = reg.facing;
      reg.movementPhaseV063 = 'halted';
      reg.formationTrafficV132 = null;
      reg.postCrossingReformV1322 = null;

      const crossingId = reg.crossingTrafficV068?.crossingId;
      if (crossingId && typeof CROSSING_TRAFFIC_V068 !== 'undefined') {
        const crossing = CROSSING_TRAFFIC_V068.get(crossingId);
        if (crossing) {
          crossing.holderIds = (crossing.holderIds || []).filter(id => id !== reg.id);
          crossing.queue = (crossing.queue || []).filter(id => id !== reg.id);
        }
      }
      reg.crossingTrafficV068 = null;

      for (const unit of members) {
        unit.targetX = unit.x;
        unit.targetY = unit.y;
        unit.arrivedAtTarget = true;
        if (Number.isFinite(unit.vx)) unit.vx = 0;
        if (Number.isFinite(unit.vy)) unit.vy = 0;
      }
    }

    statusEl.textContent = `${regs.length} regiment${regs.length > 1 ? 'en' : ''} houdt halt.`;
    updateHud(true);
    return regs.length;
  }

  function issueMove(x, y) {
    const regs = selectedRegiments();
    const regimentMemberIds = new Set();
    regs.forEach(r => regimentMembers(r).forEach(u => regimentMemberIds.add(u.id)));

    if (regs.length) {
      const groupCenter = centroid(regs.flatMap(regimentMembers));
      const dx = x - groupCenter.x, dy = y - groupCenter.y;
      const facing = Math.hypot(dx, dy) > 2 ? Math.atan2(dy, dx) : (regs[0].facing ?? -Math.PI / 2);
      const perpX = -Math.sin(facing), perpY = Math.cos(facing);
      const spacing = Math.max(...regs.map(regimentMoveSpacing));
      regs.forEach((reg, i) => {
        const lateral = (i - (regs.length - 1) / 2) * spacing;
        arrangeFacingRegimentV146(reg, x + perpX * lateral, y + perpY * lateral, reg.formation, facing);
      });
    }

    const loose = [...selectedUnits].filter(u => !u.dead && !u.routing && !regimentMemberIds.has(u.id));
    if (loose.length) commandLooseFormation(loose, x, y, currentFormation);

    if (regs.length || loose.length) {
      statusEl.textContent = regs.length
        ? `${regs.length} regiment${regs.length > 1 ? 'en' : ''} marcheert richting doel in ${formationLabel(regs[0].formation).toLowerCase()}.`
        : `${loose.length} losse eenheden verplaatsen.`;
    }
  }
