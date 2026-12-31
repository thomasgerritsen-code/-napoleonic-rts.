'use strict';
// ---------- Economy ----------
  // Masonry (cost.mason): one stone stands for two wood, as far as there is stone (pits-v1).
  const stoneFor = (e, cost) => cost.mason ? Math.min(Math.floor(e.stone || 0), Math.ceil(cost.wood / 2)) : 0;
  // Stone where nothing else will do, what is made of the raw goods (crafts-v1), and gold: asked for as they are.
  const MADE_GOODS = ['stone', 'bread', 'planks', 'steel', 'leather', 'gold'], ALL_GOODS = ['food', 'wood', 'iron', ...MADE_GOODS];
  const GOODS_ICON = { food: '🌾', bread: '🥖', wood: '🪵', planks: '🪚', iron: '⛏️', steel: '🗡️', leather: '👞', gold: '🪙', stone: '🧱' };
  const goodsText = cost => ALL_GOODS.filter(k => cost[k]).map(k => `${cost[k]} ${GOODS_ICON[k]}`).join(' · ');
  // What the player is told when he cannot pay: how much of what, and where it comes from (crafts-v1).
  const shortageText = cost => { const s = window.__CRAFTS_V1__?.short('france', cost); return s ? `Nog nodig: ${s}.` : 'Niet genoeg grondstoffen.'; };
  // Bread feeds a recruit as well as grain does: it makes up for the food that is short.
  function canAfford(side, cost) {
    const e = economies[side];
    return (!cost.food || e.food + Math.max(0, (e.bread || 0) - (cost.bread || 0)) >= cost.food) && (!cost.wood || e.wood >= cost.wood - stoneFor(e, cost) * 2) && (!cost.iron || e.iron >= cost.iron) && MADE_GOODS.every(k => !cost[k] || (e[k] || 0) >= cost[k]);
  }
  function pay(side, cost) {
    const e = economies[side];
    if (cost.food) { const loaves = Math.min(Math.max(0, cost.food - e.food), Math.max(0, (e.bread || 0) - (cost.bread || 0))); if (loaves) e.bread -= loaves; e.food -= cost.food - loaves; }
    if (cost.wood) { const stone = stoneFor(e, cost); if (stone) e.stone -= stone; e.wood -= Math.max(0, cost.wood - stone * 2); }
    if (cost.iron) e.iron -= cost.iron;
    for (const k of MADE_GOODS) if (cost[k]) e[k] = (e[k] || 0) - cost[k];
  }

  function nearestTownCenter(side, x, y) {
    let best = null, bestD = Infinity;
    for (const b of buildings) {
      if (b.dead || !b.complete || b.side !== side || b.type !== 'towncenter') continue;
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  // Supplies are handed over at the wall, on any side of the house: measured from its
  // middle, a man at a corner never arrived and held up everyone behind him.
  function atDeliveryYard(u, tc) {
    const dx = Math.max(0, Math.abs(u.x - tc.x) - (tc.w || 0) / 2), dy = Math.max(0, Math.abs(u.y - tc.y) - (tc.h || 0) / 2);
    return Math.hypot(dx, dy) <= 34 || Math.hypot(tc.x - u.x, tc.y - u.y) <= 62;
  }

  function nearestResource(type, x, y, excluded = null) {
    let best = null, bestD = Infinity;
    for (const r of resources) {
      if (r.dead || r.amount <= 0 || r.type !== type || r === excluded) continue;
      const d = Math.hypot(r.x - x, r.y - y);
      if (d < bestD) { bestD = d; best = r; }
    }
    return best;
  }

  function assignWorkerToResource(worker, resource) {
    if (!worker || !resource) return;
    worker.resourceExhaustedStop = false;
    worker.task = 'gather';
    worker.resourceTarget = resource;
    worker.returnResource = resource;
    worker.preferredResourceType = resource.type;
    worker.targetX = resource.x; worker.targetY = resource.y;
  }

  function stopWorkerAtCurrentPosition(worker) {
    worker.task = null;
    worker.resourceTarget = null;
    worker.returnResource = null;
    worker.resourceExhaustedStop = true;
    worker.targetX = worker.x;
    worker.targetY = worker.y;
    worker.arrivedAtTarget = true;
  }

  function reassignFrenchWorkerToSameResource(worker, exhaustedResource = null) {
    if (!worker || (worker.side !== 'france' && !(worker.side === 'britain' && window.__NRTS_HUMAN_BRITAIN__))) return false;
    const resourceType = worker.preferredResourceType || exhaustedResource?.type || worker.returnResource?.type;
    const replacement = resourceType
      ? nearestResource(resourceType, worker.x, worker.y, exhaustedResource)
      : null;
    if (replacement) {
      assignWorkerToResource(worker, replacement);
      return true;
    }
    stopWorkerAtCurrentPosition(worker);
    return false;
  }

  function autoAssignAIWorkers() {
    if (window.__NRTS_HUMAN_BRITAIN__) return;
    // In the opening minutes the AI builds its food/wood economy. Iron mining
    // begins later, preventing a free early artillery technology jump.
    const allWorkers=livingUnits('britain').filter(u=>u.type==='worker');
    const miners=allWorkers.filter(u=>u.preferredResourceType==='iron' && u.task==='gather');
    if(elapsed>=70 && economies.britain.iron < 700 && miners.length<2) {
      const candidates=allWorkers.filter(u=>u.task==='gather' &&
        u.preferredResourceType!=='iron' && u.carry===0);
      const ore=nearestResource('iron',allWorkers[0]?.x||0,allWorkers[0]?.y||0);
      if(ore && candidates.length)assignWorkerToResource(candidates[0],ore);
    }
    const aiWorkers = livingUnits('britain').filter(u => u.type === 'worker' && !u.task);
    aiWorkers.forEach((u, i) => {
      const preferred = elapsed>=70 && economies.britain.iron<700 &&
         livingUnits('britain').filter(w=>w.type==='worker'&&w.preferredResourceType==='iron').length<2
         ? 'iron' : i%2===0 ? 'food' : 'wood';
      assignWorkerToResource(u, nearestResource(preferred, u.x, u.y) || nearestResource('food',u.x,u.y) || nearestResource('wood',u.x,u.y));
    });
  }

  function updateWorker(u, dt) {
    if (!u.task) {
      if (u.resourceExhaustedStop) {
        // Collision separation may have adjusted the worker after the resource
        // update. Keep an exhausted worker anchored at that safe position
        // instead of making it walk back toward a stale pre-separation target.
        u.targetX = u.x;
        u.targetY = u.y;
        u.arrivedAtTarget = true;
        return;
      }
      moveToward(u, u.targetX, u.targetY, dt);
      if (u.side === 'britain' && !window.__NRTS_HUMAN_BRITAIN__) {
        const preferred = u.preferredResourceType==='iron' ? 'iron' : economies.britain.wood < economies.britain.food ? 'wood' : 'food';
        assignWorkerToResource(u, nearestResource(preferred, u.x, u.y));
      }
      return;
    }

    if (u.task === 'gather') {
      const r = u.resourceTarget;
      if (!r || r.dead || r.amount <= 0) {
        if ((u.side === 'france' || window.__NRTS_HUMAN_BRITAIN__) && reassignFrenchWorkerToSameResource(u, r)) return;
        u.task = null; u.resourceTarget = null;
        if (u.side === 'britain') autoAssignAIWorkers();
        return;
      }
      if (Math.hypot(r.x - u.x, r.y - u.y) > r.radius + 11) {
        moveToward(u, r.x, r.y, dt); return;
      }
      u.gatherClock += dt;
      if (u.gatherClock >= 0.45) {
        u.gatherClock = 0;
        const take = Math.min(5, r.amount, 25 - u.carry);
        r.amount -= take; u.carry += take; u.carryType = r.type;
        if (r.amount <= 0) r.dead = true;
        if (u.carry >= 25 || r.dead) { u.returnResource = r; u.task = 'return'; }
      }
      return;
    }

    if (u.task === 'return') {
      const tc = nearestTownCenter(u.side, u.x, u.y);
      if (!tc) { u.task = null; return; }
      if (!atDeliveryYard(u, tc)) {
        moveToward(u, tc.x, tc.y, dt); return;
      }
      if (u.carryType) economies[u.side][u.carryType] += u.carry;
      u.carry = 0; u.carryType = null;
      if (u.returnResource && !u.returnResource.dead) {
        u.resourceTarget = u.returnResource; u.task = 'gather';
      } else {
        if ((u.side === 'france' || window.__NRTS_HUMAN_BRITAIN__) && reassignFrenchWorkerToSameResource(u, u.returnResource)) return;
        u.task = null; u.resourceTarget = null;
        if (u.side === 'britain') autoAssignAIWorkers();
      }
      return;
    }

    if (u.task === 'build') {
      const b = u.buildingTarget;
      if (!b || b.dead || b.complete) { u.task = null; u.buildingTarget = null; return; }
      if (Math.hypot(b.x - u.x, b.y - u.y) > Math.max(b.w, b.h) * 0.75) {
        moveToward(u, b.x, b.y, dt); return;
      }
      b.construction += dt * 0.20;
      b.hp = Math.min(b.maxHp, b.maxHp * b.construction);
      if (b.construction >= 1) {
        b.construction = 1; b.complete = true; b.hp = b.maxHp;
        u.task = null; u.buildingTarget = null;
        recalcPopCap(b.side);
        actionSignature = '';
        if (b.side === 'france') statusEl.textContent = `${BUILDINGS[b.type].label} voltooid.`;
        else aiPlan = `${BUILDINGS[b.type].label} voltooid`;
      }
    }
  }

  function findBuildLocation(side, type, index = 0) {
    const tc = livingBuildings(side).find(b => b.type === 'towncenter');
    if (!tc) return null;
    const dir = sideDir(side);
    const offsets = type === 'barracks'
      ? [[dir * 180, 140], [dir * 240, -160], [dir * 300, 200]]
      : [[dir * 120, -150], [dir * 160, 190], [dir * 230, -220], [dir * 260, 260]];
    const off = offsets[index % offsets.length];
    return { x: tc.x + off[0], y: tc.y + off[1] };
  }

  function validBuildingSpot(type, x, y) {
    const def = BUILDINGS[type];
    if (x < 100 || y < 100 || x > WORLD.width - 100 || y > WORLD.height - 100) return false;
    return !buildings.some(b => !b.dead && Math.abs(b.x - x) < (b.w + def.w) * 0.75 && Math.abs(b.y - y) < (b.h + def.h) * 0.75);
  }

  function constructBuilding(side, type, x, y, workers) {
    const cost = BUILDINGS[type].cost;
    if (!canAfford(side, cost) || !validBuildingSpot(type, x, y)) return null;
    pay(side, cost);
    const b = createBuilding(side, type, x, y, false);
    workers.filter(u => !u.dead).forEach((u, i) => {
      u.task = 'build'; u.buildingTarget = b;
      u.targetX = x + (i - workers.length / 2) * 13;
      u.targetY = y + BUILDINGS[type].h * 0.7;
    });
    return b;
  }

  function startBuild(type) {
    const workers = [...selectedUnits].filter(u => !u.dead && u.type === 'worker');
    if (!workers.length) { statusEl.textContent = 'Selecteer eerst één of meer boeren.'; return; }
    if (!canAfford('france', BUILDINGS[type].cost)) { statusEl.textContent = shortageText(BUILDINGS[type].cost); return; }
    buildMode = type; buildHintEl.classList.remove('hidden'); updateActionVisuals();
  }

  function placeBuilding(type, x, y) {
    const workers = [...selectedUnits].filter(u => !u.dead && u.type === 'worker');
    if (!workers.length) return;
    if (!validBuildingSpot(type, x, y)) { statusEl.textContent = 'Hier kun je niet bouwen.'; return; }
    const b = constructBuilding('france', type, x, y, workers);
    if (!b) { statusEl.textContent = shortageText(BUILDINGS[type].cost); return; }
    buildMode = null; buildHintEl.classList.add('hidden');
    statusEl.textContent = `${BUILDINGS[type].label} wordt gebouwd.`;
    updateHud(true);
  }

  function queueUnitForBuilding(side, building, type) {
    if (!building || building.dead || !building.complete || building.side !== side || !TRAINING[type]) return false;
    const requiredBuilding = type==='worker'?'towncenter':type==='cavalry'?'stable':type==='artillery'?'foundry':'barracks';
    if(building.type!==requiredBuilding) return false;
    if(type==='artillery' && elapsed<120) return false;
    const info = TRAINING[type];
    if (!canAfford(side, info.cost)) return false;
    if (populationUsed(side) + TYPES[type].pop > economies[side].popCap) return false;
    pay(side, info.cost);
    building.queue.push({ type, label: TYPES[type].label, time: info.time });
    return true;
  }

  function queuePlayerUnit(type) {
    if (!selectedBuilding) return;
    if (!queueUnitForBuilding('france', selectedBuilding, type)) {
      if (populationUsed('france') + (TYPES[type]?.pop || 0) > economies.france.popCap) statusEl.textContent = 'Er is geen plaats voor meer mensen: bouw een woning of breid er een uit.';
      else if (type === 'artillery' && elapsed < 120) statusEl.textContent = 'De gieterij levert pas na twee minuten kanonnen.';
      else statusEl.textContent = shortageText(TRAINING[type]?.cost || {});
      return;
    }
    statusEl.textContent = `${TYPES[type].label} toegevoegd aan productie.`;
    updateHud();
  }

  function updateBuildings(dt) {
    for (const b of buildings) {
      if (b.dead || !b.complete || !b.queue.length) continue;
      b.production += dt / b.queue[0].time;
      if (b.production < 1) continue;
      const item = b.queue[0];
      if (populationUsed(b.side) + TYPES[item.type].pop > economies[b.side].popCap) {
        b.production = 0.99; continue;
      }
      b.queue.shift(); b.production = 0;
      const u = createUnit(b.side, item.type, b.x + sideDir(b.side) * b.w, b.y + b.h * 0.7);
      if (b.side === 'france') statusEl.textContent = `${TYPES[item.type].label} is klaar.`;
      else aiPlan = `${TYPES[item.type].label} getraind`;
      if (u.type === 'worker' && u.side === 'britain') autoAssignAIWorkers();
    }
  }
