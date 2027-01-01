'use strict';
// ---------- DOM ----------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const foodEl = document.getElementById('food');
  const woodEl = document.getElementById('wood');
  const populationEl = document.getElementById('population');
  const frenchCountEl = document.getElementById('frenchCount');
  const britishCountEl = document.getElementById('britishCount');
  const frenchRegimentsEl = document.getElementById('frenchRegiments');
  const statusEl = document.getElementById('status');
  const selectionTitleEl = document.getElementById('selectionTitle');
  const selectionDetailsEl = document.getElementById('selectionDetails');
  const actionsEl = document.getElementById('actions');
  const messageEl = document.getElementById('message');
  const buildHintEl = document.getElementById('buildHint');
  const aiEconomyEl = document.getElementById('aiEconomy');
  const aiBuildingsEl = document.getElementById('aiBuildings');
  const aiRegimentsEl = document.getElementById('aiRegiments');
  const aiPlanEl = document.getElementById('aiPlan');

  // ---------- World/state ----------
  const WORLD = { width: 3200, height: 1850 };
  const camera = { x: 720, y: 900, zoom: 0.72 };
  const keys = new Set();
  const units = [];
  const buildings = [];
  const resources = [];
  const projectiles = [];
  const particles = [];
  const regiments = [];
  const selectedUnits = new Set();

  const economies = {
    france: { food: 1100, wood: 1100, iron: 0, popCap: 45 },
    britain: { food: 850, wood: 850, iron: 0, popCap: 35 }
  };

  let selectedBuilding = null;
  let nextId = 1;
  let nextRegimentId = 1;
  let lastTime = performance.now();
  let gameOver = false;
  let buildMode = null;
  let currentFormation = 'line';
  let actionSignature = '';
  let volleyClock = 0;
  let aiDecisionClock = 0;
  let aiAttackClock = 0;
  let elapsed = 0;
  let aiPlan = 'opbouwen';
  const drag = { active: false, startX: 0, startY: 0, x: 0, y: 0, moved: false };

  // ---------- Definitions ----------
  const TYPES = {
    worker:    { radius: 7,  speed: 72, hp: 65,  range: 12,  damage: 7,  reload: 1.1, projectileSpeed: 0,   pop: 1, label: 'Boer' },
    infantry:  { radius: 6,  speed: 57, hp: 100, range: 122, damage: 20, reload: 3.0, projectileSpeed: 410, pop: 1, label: 'Musketier' },
    officer:   { radius: 7,  speed: 60, hp: 125, range: 90,  damage: 24, reload: 2.6, projectileSpeed: 400, pop: 1, label: 'Officier' },
    drummer:   { radius: 7,  speed: 61, hp: 80,  range: 10,  damage: 5,  reload: 1.0, projectileSpeed: 0,   pop: 1, label: 'Drummer' },
    cavalry:   { radius: 9,  speed: 98, hp: 155, range: 18,  damage: 30, reload: 0.9, projectileSpeed: 0,   pop: 2, label: 'Cavalerie' },
    artillery: { radius: 11, speed: 31, hp: 195, range: 305, damage: 82, reload: 5.0, projectileSpeed: 280, pop: 3, label: 'Artillerie' }
  };

  const TRAINING = {
    worker:   { cost: { food: 50 }, time: 7 },
    infantry: { cost: { food: 80, wood: 20 }, time: 6 },
    officer:  { cost: { food: 160, wood: 60 }, time: 10 },
    drummer:  { cost: { food: 90, wood: 20 }, time: 7 }
  };

  const BUILDINGS = {
    towncenter: { w: 94, h: 78, hp: 1250, label: 'Hoofdkwartier', pop: 45 },
    barracks:   { w: 82, h: 60, hp: 850,  label: 'Kazerne', cost: { wood: 300 } },
    house:      { w: 56, h: 50, hp: 450,  label: 'Woning', cost: { wood: 120 }, pop: 15 },
    farm:       { w: 116, h: 88, hp: 450, label: 'Graanakker', cost: { wood: 180 } }
  };

  const COLORS = {
    grass: '#65784f',
    grid: 'rgba(255,255,255,.035)',
    france: '#244d9a',
    franceLight: '#a9c2f2',
    britain: '#a5322f',
    britainLight: '#f1aaa1',
    selected: '#f5dc70',
    regiment: '#f4d86d',
    smoke: 'rgba(232,227,211,.64)',
    tree: '#234b2b',
    tree2: '#38663c',
    food: '#b78d45'
  };

  // ---------- Basics ----------
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.floor(innerWidth * dpr);
    canvas.height = Math.floor(innerHeight * dpr);
    canvas.style.width = `${innerWidth}px`;
    canvas.style.height = `${innerHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', resize);
  resize();

  function sideDir(side) { return side === 'france' ? 1 : -1; }
  function opposite(side) { return side === 'france' ? 'britain' : 'france'; }
  function livingUnits(side) { return units.filter(u => !u.dead && u.side === side); }
  function livingBuildings(side) { return buildings.filter(b => !b.dead && b.side === side); }
  function getRegiment(id) { return regiments.find(r => r.id === id && !r.destroyed) || null; }
  function activeRegiments(side) { return regiments.filter(r => !r.destroyed && r.side === side && regimentMembers(r).length); }
  function regimentMembers(reg) {
    const ids = new Set(reg.memberIds);
    return units.filter(u => !u.dead && ids.has(u.id));
  }
  function populationUsed(side) {
    return livingUnits(side).reduce((sum, u) => sum + TYPES[u.type].pop, 0);
  }
  function recalcPopCap(side) {
    economies[side].popCap = livingBuildings(side)
      .filter(b => b.complete)
      .reduce((sum, b) => sum + (BUILDINGS[b.type].pop || 0), 0);
  }
  function formationLabel(mode) {
    return mode === 'square' ? 'Carré' : mode === 'column' ? 'Colonne' : 'Linie';
  }
  function centroid(group) {
    if (!group.length) return { x: camera.x, y: camera.y };
    let x = 0, y = 0;
    for (const u of group) { x += u.x; y += u.y; }
    return { x: x / group.length, y: y / group.length };
  }

  // Every unit has all its fields from the start, in this order, also those a later module fills in. A browser
  // reads objects of one shape many times faster than a crowd of men who each picked up their fields as they
  // went, or lost one again: so a field is emptied with `= undefined`, never with `delete`. A new field that
  // men get during a battle belongs in this list too. (Under 128 fields: past that a browser takes
  // the slow road for all of them. What only a few men ever get may stay out.)
  function blankUnit() {
    return {
      id: 0, kind: 'unit', side: 'france', type: 'infantry',
      x: 0, y: 0, targetX: 0, targetY: 0, facing: 0,
      hp: 0, maxHp: 0, reload: 0,
      dead: false, morale: 100, routing: false, recentHit: 0,
      regimentId: null, task: null, resourceTarget: null, returnResource: null,
      buildingTarget: null, carryType: null, carry: 0, gatherClock: 0,
      attackMode: 'fire', artilleryMode: 'round', chargeTimer: 0,
      navCx: undefined, navCy: undefined, navRebuild: undefined, overlapSlot: undefined, overlapPass: undefined, overlapCx: undefined,
      overlapCy: undefined, arrivedAtTarget: undefined, staminaV1: undefined, formationFacing: undefined, slotFollowerV071: undefined, marchingV064: undefined,
      roadTangentV133: undefined, lostSince: undefined, visionAt: undefined, visionX: undefined, visionY: undefined, visionEpoch: undefined,
      visionTroop: undefined, visionCached: undefined, troop: undefined, cartridges: undefined, musketReload: undefined, musketShotAt: undefined,
      volleyRank: undefined, volleyRanks: undefined, volleyFireAt: undefined, combatVisualV1: undefined, chargeMomentumV1: undefined, chargeFallAt: undefined,
      chargeFallUntil: undefined, chargeFallFacing: undefined, meleeStrikeAt: undefined, meleeAction: undefined, meleeActionAt: undefined, meleeActionUntil: undefined,
      meleeActionFacing: undefined, meleeVariant: undefined, fellV1: undefined, injuryLevel: undefined, bandagedAt: undefined, careUntil: undefined,
      cavalryTargetId: undefined, cavalryDisengageUntil: undefined, proximityEngagementV1: undefined, concealR2: undefined, localAvoidanceV2: undefined, navigationBridgeV2: undefined,
      waterCrossingIdV067: undefined, riverCrossingRecoveryV1: undefined, lakeWay: undefined, wallWay: undefined, ownWay: undefined, gateWay: undefined,
      gateOff: undefined, gateAt: undefined, fleeLast: undefined, fleeBridge: undefined, calmSince: undefined, fearAt: undefined,
      artilleryApproachV1: undefined, crewIds: undefined, crewReadyV1: undefined, artilleryAmmoV1: undefined, batteryMovingV061: undefined, standsSinceV1: undefined,
      farmId: undefined, mineId: undefined, mineSlot: undefined, lumberCampId: undefined, preferredResourceType: undefined, resourceExhaustedStop: undefined,
      lastConstructionId: undefined,
      misfiredAt: undefined, spawnSettling: undefined, loose: undefined, embarked: undefined, wallHeld: undefined, wallTry: undefined,
      wallShut: undefined, grenadeAt: undefined, threwAt: undefined, hewAtV1: undefined, spentUntilV1: undefined, housePost: undefined,
      bridgeFollowerSafetyV1: undefined, noBucketUntil: undefined, larderId: undefined, mending: undefined
    };
  }
  function createUnit(side, type, x, y) {
    const t = TYPES[type];
    const u = blankUnit();
    u.id = nextId++; u.side = side; u.type = type;
    u.x = x; u.y = y; u.targetX = x; u.targetY = y; u.facing = side === 'france' ? 0 : Math.PI;
    u.hp = t.hp; u.maxHp = t.hp; u.reload = Math.random() * t.reload;
    units.push(u);
    return u;
  }

  function createBuilding(side, type, x, y, complete = true) {
    const d = BUILDINGS[type];
    const b = {
      id: nextId++, kind: 'building', side, type, x, y, w: d.w, h: d.h,
      hp: complete ? d.hp : Math.round(d.hp * 0.15), maxHp: d.hp,
      complete, construction: complete ? 1 : 0.15, dead: false,
      queue: [], production: 0
    };
    buildings.push(b);
    return b;
  }

  function createResource(type, x, y, amount) {
    const r = {
      id: nextId++, kind: 'resource', type, x, y, amount, maxAmount: amount,
      radius: type === 'wood' ? 20 : 18, dead: false
    };
    resources.push(r);
    return r;
  }

  function spawnLine(side, type, x, y, count, cols = 12, spacing = 18) {
    const made = [];
    for (let i = 0; i < count; i++) {
      const col = i % cols, row = Math.floor(i / cols), dir = sideDir(side);
      made.push(createUnit(side, type, x + dir * col * spacing, y + row * spacing));
    }
    return made;
  }

  function createResourceClusters() {
    const clusters = [
      ['wood', 360, 540], ['wood', 470, 620], ['wood', 850, 430],
      ['food', 730, 610], ['food', 840, 690],
      ['wood', 1450, 410], ['wood', 1530, 1370], ['food', 1520, 880],
      ['wood', 2700, 520], ['wood', 2820, 650], ['wood', 2450, 1310],
      ['food', 2530, 690], ['food', 2720, 1110],
      ['iron', 1230, 1140], ['iron', 1460, 1500]
    ];
    for (const [type, cx, cy] of clusters) {
      const count = type === 'wood' ? 14 : type === 'iron' ? 6 : 7;
      for (let i = 0; i < count; i++) {
        // Ore veins use fixed local offsets so adding them does not perturb the
        // seeded historical movement/column simulation via Math.random().
        const x=type==='iron'?cx+(i%3-1)*46:cx+(Math.random()-.5)*150;
        const y=type==='iron'?cy+(Math.floor(i/3)-.5)*76:cy+(Math.random()-.5)*120;
        createResource(type,x,y,type==='wood'?220:type==='iron'?330:360);
      }
    }
  }

  function resetGame() {
    const previousElapsed = elapsed;
    const previousUnitCount = units.length;
    const previousRegimentCount = regiments.length;
    units.length = buildings.length = resources.length = projectiles.length = particles.length = regiments.length = 0;
    selectedUnits.clear();
    selectedBuilding = null;
    nextId = 1; nextRegimentId = 1;
    gameOver = false; buildMode = null; currentFormation = 'line';
    actionSignature = ''; volleyClock = 0; aiDecisionClock = 0; aiAttackClock = 0; elapsed = 0; aiPlan = 'opbouwen';
    window.NRTS?.events?.emit?.('game:reset', { previousElapsed, previousUnitCount, previousRegimentCount });

    economies.france.food = 1100; economies.france.wood = 1100; economies.france.iron = 0; economies.france.popCap = 45;
    economies.britain.food = 850; economies.britain.wood = 850; economies.britain.iron = 0; economies.britain.popCap = 35;
    camera.x = 720; camera.y = 900; camera.zoom = 0.72;
    messageEl.classList.add('hidden'); buildHintEl.classList.add('hidden');

    createBuilding('france', 'towncenter', 560, 900, true);
    for (let i = 0; i < 6; i++) createUnit('france', 'worker', 650 + (i % 3) * 24, 830 + Math.floor(i / 3) * 28);
    spawnLine('france', 'infantry', 700, 1010, 12, 12, 18);
    createUnit('france', 'officer', 805, 970);
    createUnit('france', 'drummer', 775, 970);
    spawnLine('france', 'cavalry', 660, 1130, 4, 4, 28);

    createBuilding('britain', 'towncenter', 2640, 900, true);
    for (let i = 0; i < 6; i++) createUnit('britain', 'worker', 2540 - (i % 3) * 24, 830 + Math.floor(i / 3) * 28);
    spawnLine('britain', 'infantry', 2460, 1030, 6, 6, 18);
    spawnLine('britain', 'cavalry', 2630, 1140, 3, 3, 28);

    createResourceClusters();

    recalcPopCap('france'); recalcPopCap('britain');
    autoAssignAIWorkers();
    updateHud(true);
    statusEl.textContent = 'Selecteer 12 musketiers + 1 officier + 1 drummer en maak een regiment.';
  }

  // ---------- Camera ----------
  function screenToWorld(sx, sy) {
    return { x: (sx - innerWidth / 2) / camera.zoom + camera.x, y: (sy - innerHeight / 2) / camera.zoom + camera.y };
  }
  function worldToScreen(wx, wy) {
    return { x: (wx - camera.x) * camera.zoom + innerWidth / 2, y: (wy - camera.y) * camera.zoom + innerHeight / 2 };
  }
  // The camera is clamped every simulation step, often right after the HUD has
  // changed the DOM; reading innerWidth there forces a layout each time (on a
  // phone a large part of the step). The size is kept from the resize event.
  let cameraViewW = innerWidth, cameraViewH = innerHeight;
  addEventListener('resize', () => { cameraViewW = innerWidth; cameraViewH = innerHeight; });
  // Bring a place on the field to the middle of the screen; the iso view reckons with the height of the ground.
  function lookAtPlace(x, y) { camera.x = x; camera.y = y; clampCamera(); }
  function clampCamera() {
    const halfW = cameraViewW / (2 * camera.zoom), halfH = cameraViewH / (2 * camera.zoom);
    camera.x = Math.max(halfW, Math.min(WORLD.width - halfW, camera.x));
    camera.y = Math.max(halfH, Math.min(WORLD.height - halfH, camera.y));
  }
