'use strict';
// ---------- Architecture v2: building placement ----------
(function installBuildingPlacement(global) {
  const nrts = global.NRTS;
  if (!nrts) throw new Error('NRTS foundation runtime must load before building placement.');
  const activeRoadNetwork = global.NRTS_ROAD_NETWORK_V7 || ROAD_NETWORK_V066;

  function footprintRadius(type) {
    const def = BUILDINGS[type];
    return Math.hypot(def.w, def.h) * 0.5;
  }

  function villageStructures() {
    const villages = global.VILLAGE_SCENERY_V4 || global.__VILLAGE_SCENERY_V4_DATA__ || [];
    const result = [];
    for (const village of villages) {
      for (const house of village.houses || []) result.push(house);
    }
    return result;
  }

  function villageStructureRadius(house) {
    if (Number.isFinite(house?.plotRadius)) return house.plotRadius;
    return Math.hypot(house?.w || 0, house?.h || 0) * .75 + 8;
  }

  function roadClearanceForBuilding(type, x, y) {
    const radius = footprintRadius(type);
    let nearest = Infinity;
    for (const road of activeRoadNetwork) {
      for (let i = 1; i < road.points.length; i++) {
        const hit = closestPointOnSegmentV066(x, y, road.points[i - 1], road.points[i]);
        nearest = Math.min(nearest, hit.distance - road.width * 0.5 - radius);
      }
    }
    return nearest;
  }

  function villageClearanceForBuilding(type, x, y) {
    const radius = footprintRadius(type);
    let nearest = Infinity;
    for (const house of villageStructures()) {
      const clearance = Math.hypot(x-house.x,y-house.y) - radius - villageStructureRadius(house);
      nearest = Math.min(nearest,clearance);
    }
    return nearest;
  }

  function clearOfRoad(type, x, y, margin = 10) {
    return roadClearanceForBuilding(type, x, y) >= margin;
  }

  function clearOfVillage(type, x, y, margin = 14) {
    return villageClearanceForBuilding(type, x, y) >= margin;
  }

  function clearOfRiver(type,x,y) {
    if (typeof riverHitV067 !== 'function' ||
        typeof RIVER_NAV_HALF_WIDTH_V067 !== 'number') {
      return typeof waterAtV067 !== 'function' || !waterAtV067(x,y);
    }
    const hit=riverHitV067(x,y);
    return !hit || hit.distance >= RIVER_NAV_HALF_WIDTH_V067+footprintRadius(type)+18;
  }

  function clearPlacement(type,x,y) {
    return clearOfRiver(type,x,y) &&
      clearOfRoad(type,x,y,10) && clearOfVillage(type,x,y,14);
  }

  function nearestPlacementSafePosition(type, x, y) {
    if (clearPlacement(type,x,y)) return { x, y };
    for (let ring = 1; ring <= 18; ring++) {
      const radius = ring * 24;
      for (let step = 0; step < 32; step++) {
        const angle = step / 32 * Math.PI * 2;
        const px = x + Math.cos(angle) * radius;
        const py = y + Math.sin(angle) * radius;
        if (px < 100 || py < 100 || px > WORLD.width - 100 || py > WORLD.height - 100) continue;
        if (clearPlacement(type,px,py)) return { x:px, y:py };
      }
    }
    return null;
  }

  const previousValidBuildingSpot = validBuildingSpot;
  validBuildingSpot = function validBuildingSpotV2(type, x, y) {
    return previousValidBuildingSpot(type, x, y) && clearPlacement(type,x,y);
  };

  // Which of the rules above keeps a spot free, so the player can be told
  // why ("de weg moet vrij blijven"). The rules themselves are unchanged:
  // null means the spot is either fine or refused by a later, special rule.
  function placementBlocker(type, x, y) {
    const def = BUILDINGS[type];
    if (!def) return null;
    if (x < 100 || y < 100 || x > WORLD.width - 100 || y > WORLD.height - 100) return 'edge';
    if (buildings.some(b => !b.dead && Math.abs(b.x - x) < (b.w + def.w) * 0.75 && Math.abs(b.y - y) < (b.h + def.h) * 0.75)) return 'building';
    if (!clearOfRiver(type, x, y)) return 'river';
    if (!clearOfRoad(type, x, y, 10)) return 'road';
    if (!clearOfVillage(type, x, y, 14)) return 'village';
    return null;
  }
  global.__BUILD_PLACEMENT_V2__ = Object.freeze({ blocker: placementBlocker,
    // The same without the buildings: river, roads, villages and the edge of the map.
    land: (type, x, y) => !(x < 100 || y < 100 || x > WORLD.width - 100 || y > WORLD.height - 100) && clearPlacement(type, x, y) });

  const previousCreateBuilding = createBuilding;
  createBuilding = function createBuildingPlacementSafe(side, type, x, y, complete = true) {
    const safe = nearestPlacementSafePosition(type, x, y);
    if (safe) return previousCreateBuilding(side, type, safe.x, safe.y, complete);
    // v284: the expanded historic road network can occupy every placement-search
    // ring around an OLD scenario anchor (notably Britain's pre-relocation anchor).
    // Never silently skip a starting town center: a reset without both capitals
    // breaks the game. British buildings are subsequently moved to the far SE
    // camp by resetGameV06; this fallback only preserves the essential spawn.
    const essentialTownCenter = type === 'towncenter' && complete &&
      !livingBuildings(side).some(b => b.type === 'towncenter');
    if (essentialTownCenter) return previousCreateBuilding(side, type, x, y, complete);
    return null;
  };

  const previousFindBuildLocation = findBuildLocation;
  findBuildLocation = function findBuildLocationV2(side, type, index = 0) {
    const tc = livingBuildings(side).find(b => b.type === 'towncenter');
    if (!tc) return null;
    const preferred = previousFindBuildLocation(side, type, index);
    if (preferred && validBuildingSpot(type, preferred.x, preferred.y)) return preferred;

    const dir = sideDir(side);
    for (let ring = 0; ring < 10; ring++) {
      const radius = 150 + ring * 55;
      for (let step = 0; step < 24; step++) {
        const angle = (step / 24) * Math.PI * 2 + (dir < 0 ? Math.PI : 0);
        const px = tc.x + Math.cos(angle) * radius;
        const py = tc.y + Math.sin(angle) * radius;
        if (validBuildingSpot(type, px, py)) return { x:px, y:py };
      }
    }
    return null;
  };

  // Initial scenario buildings are created before this subsystem loads. Normalize them once
  // so startup buildings obey the same road + village exclusion invariant as later construction.
  for (const b of buildings) {
    if (b.dead || clearPlacement(b.type,b.x,b.y)) continue;
    const safe = nearestPlacementSafePosition(b.type,b.x,b.y);
    if (safe) { b.x = safe.x; b.y = safe.y; }
  }

  nrts.subsystems.register('building-placement', Object.freeze({
    validSpot: (...args) => validBuildingSpot(...args),
    roadClearance: roadClearanceForBuilding,
    villageClearance: villageClearanceForBuilding,
    clearOfRoad,
    clearOfVillage,
    clearOfRiver,
    riverShoreClearance:true,
    nearestSafe: nearestPlacementSafePosition,
    villageObstacleCount: villageStructures().length,
    roadCount: activeRoadNetwork.length,
    battlefieldV7: Boolean(global.NRTS_ROAD_NETWORK_V7)
  }), {
    phase: 'architecture-v2',
    legacyBridge: false,
    responsibility: 'building footprint placement with active-road and village scenery exclusion'
  });
})(window);
