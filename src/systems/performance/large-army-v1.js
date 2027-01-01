'use strict';
// ---------- v1.3.2 large-army + 2D render performance authority ----------
(function installLargeArmyPerformance(global) {
  const nrts = global.NRTS;
  if (!nrts) throw new Error('NRTS foundation runtime must load before large-army performance authority.');

  const CELL = 160;
  // The iso view (NRTS_CONFIG.render, open map only) may draw sharper.
  const MAX_2D_DPR = Math.max(1.5, global.NRTS_CONFIG?.render?.mobileDprCap || 0, global.NRTS_CONFIG?.render?.desktopDprCap || 0);
  const LOD_UNIT_THRESHOLD = 360;
  const LOD_ZOOM_THRESHOLD = 0.82;
  const STATIC_TERRAIN_REFRESH_MS = 1000;
  const combatGrid = { france: new Map(), britain: new Map() };
  const combatBounds = Object.fromEntries(['france','britain'].map(side=>[side,{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity}]));
  const regimentById = new Map();
  const membersByRegiment = new Map();
  // Where each unit stands in units this step (dead ones too: units are never
  // removed during a battle), and each regiment's living members as last found.
  const unitSlot = new Map(), regimentEntry = new Map();
  let lastEntry = null;
  let memberMemo = new WeakMap(), frameNo = 0;
  const getRegimentBeforePerformanceV12 = getRegiment;
  const regimentMembersBeforePerformanceV12 = regimentMembers;
  const renderStats = {
    fullUnits:0,lodUnits:0,culledUnits:0,dprResizes:0,
    staticTerrainCaptures:0,staticTerrainHits:0,staticTerrainInvalidations:0,
    mobileZoomReprojections:0, mobileZoomRefreshes:0
  };
  let livingUnitCount = 0;
  let cameraFrame = { x:0, y:0, halfW:0, halfH:0, zoom:1 };

  const staticCanvas = document.createElement('canvas');
  staticCanvas.id = 'game-static';
  staticCanvas.setAttribute('aria-hidden', 'true');
  Object.assign(staticCanvas.style, {
    position:'fixed', inset:'0', zIndex:'0', pointerEvents:'none', cursor:'default'
  });
  const gameCanvas = document.getElementById('game');
  gameCanvas.insertAdjacentElement('afterend', staticCanvas);
  const staticCtx = staticCanvas.getContext('2d', { alpha:false });

  let staticTerrainKey = '';
  let staticTerrainCapturedAt = -Infinity;
  let mobileCapturedPose = null;

  const cellKey = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;

  // The ground a side's buildings stand on (or everyone's, side 'all'), as one box measured
  // again every step: a man in the field far from any of them need not go down the list.
  // Measured to their walls, with room for one that grows within the step. Everyone's is the box
  // of each side by itself: one box round both would hold all the open field between the towns.
  const builtBoxes = { frame: -1, count: -1, last: null, france: null, britain: null, other: null };
  const meets = (box, minX, minY, maxX, maxY) => maxX >= box[0] && minX <= box[2] && maxY >= box[1] && minY <= box[3];
  function buildingsNear(side, minX, minY, maxX, maxY) {
    const B = builtBoxes, last = buildings[buildings.length - 1];
    if (B.frame !== frameNo || B.count !== buildings.length || B.last !== last) {
      B.frame = frameNo; B.count = buildings.length; B.last = last;
      for (const k of ['france', 'britain', 'other']) B[k] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const b of buildings) {
        const box = b.side === 'france' || b.side === 'britain' ? B[b.side] : B.other, w = (b.w || 0) / 2 + 120, h = (b.h || 0) / 2 + 120;
        if (b.x - w < box[0]) box[0] = b.x - w; if (b.y - h < box[1]) box[1] = b.y - h; if (b.x + w > box[2]) box[2] = b.x + w; if (b.y + h > box[3]) box[3] = b.y + h;
      }
    }
    return side === 'france' || side === 'britain' ? meets(B[side], minX, minY, maxX, maxY)
      : meets(B.france, minX, minY, maxX, maxY) || meets(B.britain, minX, minY, maxX, maxY) || meets(B.other, minX, minY, maxX, maxY);
  }
  global.__BUILDINGS_NEAR_V1__ = buildingsNear;

  // The buildings that may have a wall within `reach` of a spot, in the order of the list. Most steps ask for
  // the few round one man, so the list is kept by cell; looked over once a step and made anew only when a building
  // came, went, moved or grew. With room for one that grows within the step; further than AROUND: the whole list.
  const AROUND = 100, AROUND_CELL = 128, AROUND_ROOM = AROUND + 40, NONE = Object.freeze([]), around = { frame: -1, last: null, marks: [], cells: new Map() };
  function buildingsAround(x, y, reach) {
    if (!(reach <= AROUND) || !Number.isFinite(x) || !Number.isFinite(y)) return buildings;
    const A = around, n = buildings.length;
    if (A.frame !== frameNo || A.marks.length !== n * 5 || A.last !== buildings[n - 1]) {
      const m = A.marks; let same = m.length === n * 5; A.frame = frameNo; A.last = buildings[n - 1];
      for (let i = 0, k = 0; same && i < n; i++) { const b = buildings[i]; same = m[k++] === b && m[k++] === b.x && m[k++] === b.y && m[k++] === b.w && m[k++] === b.h; }
      if (!same) {
        m.length = 0; A.cells.clear();
        for (const b of buildings) {
          m.push(b, b.x, b.y, b.w, b.h); const w = (b.w || 0) / 2 + AROUND_ROOM, h = (b.h || 0) / 2 + AROUND_ROOM;
          for (let cy = Math.floor((b.y - h) / AROUND_CELL); cy <= Math.floor((b.y + h) / AROUND_CELL); cy++) for (let cx = Math.floor((b.x - w) / AROUND_CELL); cx <= Math.floor((b.x + w) / AROUND_CELL); cx++) {
            const key = (cx + 32768) * 65536 + cy + 32768, list = A.cells.get(key); if (list) list.push(b); else A.cells.set(key, [b]);
          }
        }
      }
    }
    return A.cells.get((Math.floor(x / AROUND_CELL) + 32768) * 65536 + Math.floor(y / AROUND_CELL) + 32768) || NONE;
  }
  global.__BUILDINGS_AROUND_V1__ = buildingsAround;

  function prepareFrameIndexes() {
    combatGrid.france.clear();
    combatGrid.britain.clear();
    for(const bounds of Object.values(combatBounds)){
      bounds.minX=bounds.minY=Infinity;bounds.maxX=bounds.maxY=-Infinity;
    }
    regimentById.clear();
    membersByRegiment.clear();
    livingUnitCount = 0;
    unitSlot.clear(); frameNo++;
    for (let i = 0; i < units.length; i++) unitSlot.set(units[i].id, i);

    regimentEntry.clear(); lastEntry = null;
    for (let i = 0; i < regiments.length; i++) {
      const reg = regiments[i];
      if (!reg.destroyed) { regimentById.set(reg.id, reg); regimentEntry.set(reg.id, { id: reg.id, reg, slot: i }); }
    }

    for (const unit of units) {
      if (unit.dead) continue;
      livingUnitCount++;
      if (unit.regimentId) {
        let members = membersByRegiment.get(unit.regimentId);
        if (!members) membersByRegiment.set(unit.regimentId, members = []);
        members.push(unit);
      }
      if (unit.routing || unit.type === 'worker') continue;
      const sideGrid = combatGrid[unit.side];
      if (!sideGrid) continue;
      const bounds=combatBounds[unit.side],cx=Math.floor(unit.x/CELL),cy=Math.floor(unit.y/CELL),key=cx*4096+cy;
      bounds.minX=Math.min(bounds.minX,cx);bounds.maxX=Math.max(bounds.maxX,cx);
      bounds.minY=Math.min(bounds.minY,cy);bounds.maxY=Math.max(bounds.maxY,cy);
      let bucket = sideGrid.get(key);
      if (!bucket) { sideGrid.set(key, bucket = []); bucket.atX = []; bucket.atY = []; }
      bucket.push(unit); bucket.atX.push(unit.x); bucket.atY.push(unit.y);
    }
  }

  // Regiment IDs restart at 1 every battle. Cached references to a previous
  // battle are invalid even if a newly created group reuses the same ID.
  nrts.events.on('game:reset', () => {
    regimentById.clear();
    membersByRegiment.clear();
    unitSlot.clear(); regimentEntry.clear(); lastEntry = null; memberMemo = new WeakMap();
    combatGrid.france.clear();
    combatGrid.britain.clear();
    livingUnitCount = 0;
    for(const bounds of Object.values(combatBounds)){
      bounds.minX=bounds.minY=Infinity;bounds.maxX=bounds.maxY=-Infinity;
    }
  });

  getRegiment = function getRegimentCached(id) {
    // One man's update asks for the same regiment a dozen times running: the last answer is kept at hand.
    const entry = lastEntry !== null && lastEntry.id === id ? lastEntry : regimentEntry.get(id), reg = entry?.reg;
    // Guard commands executed between two simulation ticks after a reset.
    // Still in the list where this step found it (else look it up as before).
    if (reg && !reg.destroyed && (regiments[entry.slot] === reg || regiments.includes(reg))) { lastEntry = entry; return reg; }
    return getRegimentBeforePerformanceV12(id);
  };

  // The living units whose ids are in the regiment's memberIds, in units order -
  // exactly what core's regimentMembers returns. memberIds keeps the ids of the
  // fallen, so the old check (as many living members as ids) failed for every
  // regiment that had lost a man, and each call then walked all units. Now the
  // members are looked up by id and kept for the step until one of them falls
  // or memberIds changes; a unit created during the step falls back to the walk.
  const allAlive = list => { for (let i = 0; i < list.length; i++) if (list[i].dead) return false; return true; };
  regimentMembers = function regimentMembersCached(reg) {
    if (!reg || reg.destroyed) return [];
    // Frame indexes are snapshots, never authoritative for a newly formed or
    // modified group. Fall back to live units until the next frame rebuild.
    if (regimentById.get(reg.id) !== reg) return regimentMembersBeforePerformanceV12(reg);
    const ids = reg.memberIds, memo = memberMemo.get(reg);
    if (memo && memo.frame === frameNo && memo.ids === ids && memo.length === ids.length && allAlive(memo.list)) return memo.list;
    const slots = [];
    for (const id of ids) {
      const i = unitSlot.get(id);
      if (i === undefined && global.__FALLEN_V1__?.gone(id)) continue;
      if (i === undefined || units[i]?.id !== id) return regimentMembersBeforePerformanceV12(reg);
      slots.push(i);
    }
    slots.sort((a, b) => a - b);
    const list = [];
    for (let k = 0; k < slots.length; k++) {
      if (k && slots[k] === slots[k - 1]) continue;
      const u = units[slots[k]]; if (!u.dead) list.push(u);
    }
    memberMemo.set(reg, { frame: frameNo, ids, length: ids.length, list });
    return list;
  };

  // The nearest cells first: once a man is found, every cell that lies farther than he does is
  // skipped (STRAY: how far a man may have walked since the cells were filled this step). Of
  // two men equally far the one wins who stood first in the old order, row by row.
  const STRAY = 24;
  let cells = [];
  nearestEnemyEntity = function nearestEnemyEntitySpatial(unit, maxRange) {
    const enemySide = opposite(unit.side);
    const grid = combatGrid[enemySide];
    let best = null;
    let bestD2 = maxRange * maxRange;
    // Empty cells outside the enemy index cannot contain a candidate.
    const bounds=combatBounds[enemySide];
    const minX = Math.max(Math.floor((unit.x - maxRange) / CELL),bounds.minX);
    const maxX = Math.min(Math.floor((unit.x + maxRange) / CELL),bounds.maxX);
    const minY = Math.max(Math.floor((unit.y - maxRange) / CELL),bounds.minY);
    const maxY = Math.min(Math.floor((unit.y + maxRange) / CELL),bounds.maxY);

    let n = 0;
    for (let cy = minY; cy <= maxY; cy++) for (let cx = minX; cx <= maxX; cx++) {
      const bucket = grid.get(cx * 4096 + cy);
      if (!bucket) continue;
      const ox = Math.max(0, cx * CELL - unit.x, unit.x - (cx + 1) * CELL), oy = Math.max(0, cy * CELL - unit.y, unit.y - (cy + 1) * CELL);
      const far = Math.max(0, Math.hypot(ox, oy) - STRAY), c = cells[n] || (cells[n] = {});
      c.far = far * far; c.bucket = bucket; c.rank = n++;
    }
    // Who stood farther at the start of the step than he can have strayed is passed over by that alone.
    let bestRank = Infinity, within = (maxRange + STRAY) ** 2;
    for (let k = 0; k < n; k++) {
      let m = k; for (let j = k + 1; j < n; j++) if (cells[j].far < cells[m].far) m = j;
      const c = cells[m]; cells[m] = cells[k]; cells[k] = c;
      if (c.far > bestD2) break;
      const bucket = c.bucket, atX = bucket.atX, atY = bucket.atY;
      for (let i = 0; i < bucket.length; i++) {
        const sx = atX[i] - unit.x, sy = atY[i] - unit.y; if (sx * sx + sy * sy > within) continue;
        const other = bucket[i];
        if (other.dead || other.routing || other.type === 'worker') continue;
        const dx = other.x - unit.x, dy = other.y - unit.y, d2 = dx * dx + dy * dy;
        if (other.concealR2 && d2 > other.concealR2) continue;      // a hidden sharpshooter
        if (d2 < bestD2 || (best && d2 === bestD2 && c.rank < bestRank)) { bestD2 = d2; best = other; bestRank = c.rank; within = (Math.sqrt(d2) + STRAY + 1e-6) ** 2; }
      }
    }

    if (buildingsNear(enemySide, unit.x - maxRange, unit.y - maxRange, unit.x + maxRange, unit.y + maxRange)) for (const b of buildings) {
      if (b.dead || b.side !== enemySide || !b.complete || b.type === 'farm') continue;
      const dx = b.x - unit.x;
      const dy = b.y - unit.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = b;
      }
    }
    return best;
  };

  // Every man of a side who counts as a target, that may stand within reach of a spot.
  global.__ENEMIES_NEAR_V1__ = function enemiesNear(side, x, y, reach, out = []) {
    const grid = combatGrid[side], bounds = combatBounds[side]; out.length = 0;
    const r = reach + STRAY, minX = Math.max(Math.floor((x - r) / CELL), bounds.minX), maxX = Math.min(Math.floor((x + r) / CELL), bounds.maxX);
    const minY = Math.max(Math.floor((y - r) / CELL), bounds.minY), maxY = Math.min(Math.floor((y + r) / CELL), bounds.maxY);
    for (let cy = minY; cy <= maxY; cy++) for (let cx = minX; cx <= maxX; cx++) { const b = grid.get(cx * 4096 + cy); if (b) for (let i = 0; i < b.length; i++) out.push(b[i]); }
    return out;
  };

  const updateBeforePerformanceV12 = update;
  update = function updateLargeArmyPerformanceV12(dt) {
    prepareFrameIndexes();
    updateBeforePerformanceV12(dt);
  };

  function refreshCameraFrame() {
    const zoom = Math.max(.05, camera.zoom);
    cameraFrame = {
      x:camera.x,
      y:camera.y,
      zoom,
      halfW:innerWidth / (2 * zoom),
      halfH:innerHeight / (2 * zoom)
    };
  }

  function isOnCamera(x, y, margin = 100) {
    const f = cameraFrame;
    return x >= f.x - f.halfW - margin && x <= f.x + f.halfW + margin &&
      y >= f.y - f.halfH - margin && y <= f.y + f.halfH + margin;
  }

  function useUnitLod(unit) {
    return !selectedUnits.has(unit) && livingUnitCount > LOD_UNIT_THRESHOLD && camera.zoom < LOD_ZOOM_THRESHOLD;
  }

  function drawUnitLod(unit) {
    const radius = TYPES[unit.type]?.radius || 6;
    const sideColor = unit.side === 'france' ? COLORS.france : COLORS.britain;
    const facing = Number.isFinite(unit.facing) ? unit.facing : 0;
    const cos = Math.cos(facing), sin = Math.sin(facing);

    if (unit.type === 'cavalry') {
      ctx.fillStyle = '#493a2e';
      ctx.beginPath();ctx.ellipse(unit.x,unit.y,10,4.5,facing,0,Math.PI*2);ctx.fill();
      ctx.fillStyle = sideColor;ctx.beginPath();ctx.arc(unit.x+cos,unit.y+sin,3.2,0,Math.PI*2);ctx.fill();
    } else if (unit.type === 'artillery') {
      const px=-sin,py=cos;
      ctx.strokeStyle = '#3e3328';ctx.lineWidth = 3;
      ctx.beginPath();ctx.moveTo(unit.x-cos*9+px*2,unit.y-sin*9+py*2);ctx.lineTo(unit.x+cos*11-px*2,unit.y+sin*11-py*2);ctx.stroke();
      ctx.fillStyle = '#282522';ctx.beginPath();
      ctx.arc(unit.x-cos*4+px*5,unit.y-sin*4+py*5,3,0,Math.PI*2);
      ctx.arc(unit.x+cos*4+px*5,unit.y+sin*4+py*5,3,0,Math.PI*2);ctx.fill();
    } else {
      ctx.fillStyle = unit.routing ? '#777' : sideColor;
      ctx.beginPath();ctx.arc(unit.x,unit.y,Math.max(4,radius*.82),0,Math.PI*2);ctx.fill();
      ctx.strokeStyle = unit.side === 'france' ? COLORS.franceLight : COLORS.britainLight;
      ctx.lineWidth = 1.2;
      ctx.beginPath();ctx.moveTo(unit.x,unit.y);ctx.lineTo(unit.x+cos*(radius+4),unit.y+sin*(radius+4));ctx.stroke();
      if (unit.type === 'officer') {
        ctx.fillStyle = COLORS.selected;ctx.beginPath();ctx.arc(unit.x,unit.y,2,0,Math.PI*2);ctx.fill();
      }
    }
  }

  const drawUnitBeforePerformanceV12 = drawUnit;
  drawUnit = function drawUnitCameraCulledV12(unit) {
    if (unit.dead || !isOnCamera(unit.x, unit.y, 70)) {
      renderStats.culledUnits++;
      return;
    }
    if (useUnitLod(unit)) {
      renderStats.lodUnits++;
      // v304: far-away unselected infantry/cavalry/crew can be drawn in one
      // shared GPU batch; the familiar Canvas LOD remains the full fallback.
      if (!global.__GPU_UNITS_V304__?.enqueue?.(unit)) drawUnitLod(unit);
    } else {
      renderStats.fullUnits++;
      drawUnitBeforePerformanceV12(unit);
    }
  };

  const drawResourceBeforePerformanceV12 = drawResource;
  drawResource = function drawResourceCameraCulledV12(resource) {
    if (!resource.dead && isOnCamera(resource.x, resource.y, 45)) drawResourceBeforePerformanceV12(resource);
  };

  const drawBuildingBeforePerformanceV12 = drawBuilding;
  drawBuilding = function drawBuildingCameraCulledV12(building) {
    if (!building.dead && isOnCamera(building.x, building.y, Math.max(building.w || 0, building.h || 0) + 60)) {
      drawBuildingBeforePerformanceV12(building);
    }
  };

  const drawProjectileBeforePerformanceV12 = drawProjectile;
  drawProjectile = function drawProjectileCameraCulledV12(projectile) {
    if (projectile && isOnCamera(projectile.x, projectile.y, 30)) drawProjectileBeforePerformanceV12(projectile);
  };

  const ambientTerrain = global.__MAP_AMBIENT_MOTION_V1__;
  const drawStaticTerrainSource = ambientTerrain?.baseTerrainDraw || drawTerrain;
  const drawAmbientTerrainOverlay = ambientTerrain?.drawOverlay || null;
  const desktopTiles = global.__DESKTOP_TERRAIN_TILES_V301__ || null;

  function terrainCacheKey() {
    return [
      canvas.width, canvas.height,
      Math.round(camera.x * 100) / 100,
      Math.round(camera.y * 100) / 100,
      Math.round(camera.zoom * 10000) / 10000
    ].join(':');
  }

  function clearStaticTerrain() {
    staticCtx.setTransform(1,0,0,1,0,0);
    staticCtx.clearRect(0,0,staticCanvas.width,staticCanvas.height);
  }

  // v310: cheap, visual-only reprojection of the *existing* mobile
  // static layer between snapshots. This avoids redrawing an entire map
  // on each pinch pointer event; the simulation and hit testing still use
  // the real current camera. Force a fresh raster when uncovered borders
  // or the stored image becomes too stale.
  function reprojectMobileTerrain(now) {
    if (!mobileCapturedPose || now - staticTerrainCapturedAt > 95) return false;
    const scale = camera.zoom / mobileCapturedPose.zoom;
    if (!Number.isFinite(scale) || scale < .88 || scale > 1.14) return false;
    const dx = innerWidth * (1 - scale) / 2 +
      (mobileCapturedPose.x - camera.x) * camera.zoom;
    const dy = innerHeight * (1 - scale) / 2 +
      (mobileCapturedPose.y - camera.y) * camera.zoom;
    const right = dx + innerWidth * scale;
    const bottom = dy + innerHeight * scale;
    // Do not let the cached bitmap uncover a visible slice of the world.
    if (dx > 22 || dy > 22 || right < innerWidth - 22 ||
        bottom < innerHeight - 22) return false;
    staticCanvas.style.transformOrigin = '0 0';
    staticCanvas.style.transform =
      `translate(${dx}px, ${dy}px) scale(${scale})`;
    renderStats.mobileZoomReprojections++;
    return true;
  }

  drawTerrain = function drawTerrainCachedV132() {
    refreshCameraFrame();
    const now = performance.now();
    if (desktopTiles && !global.__MOBILE_RENDER_BUDGET_V1__?.state?.()?.mobile) {
      const previous = desktopTiles.stats();
      desktopTiles.draw(drawStaticTerrainSource, staticCtx);
      const latest = desktopTiles.stats();
      renderStats.staticTerrainCaptures += latest.misses - previous.misses;
      renderStats.staticTerrainHits += latest.hits - previous.hits;
      renderStats.staticTerrainInvalidations += latest.invalidations - previous.invalidations;
      // v308: animated current is not part of world-aligned terrain tiles.
      // Always draw its independent overlay, even when the GPU is disabled.
      global.__RIVER_FLOW_2D_V299__?.draw?.(typeof elapsed==='number'?elapsed:0);
      if (drawAmbientTerrainOverlay) drawAmbientTerrainOverlay();
      return;
    }
    const key = terrainCacheKey();
    const cameraChanged = key !== staticTerrainKey;
    const refreshExpired = now - staticTerrainCapturedAt >= STATIC_TERRAIN_REFRESH_MS;

    const mobile = !!global.__MOBILE_RENDER_BUDGET_V1__?.state?.()?.mobile;
    const preview = mobile && cameraChanged && !refreshExpired &&
      reprojectMobileTerrain(now);
    if (preview) {
      renderStats.staticTerrainHits++;
    } else if (cameraChanged || refreshExpired) {
      if (cameraChanged && staticTerrainKey) renderStats.staticTerrainInvalidations++;
      // Reset CSS projection before replacing the cached source pixels.
      staticCanvas.style.transform = 'none';
      clearStaticTerrain();
      drawStaticTerrainSource();
      staticCtx.drawImage(canvas, 0, 0, canvas.width, canvas.height);
      staticTerrainKey = key;
      staticTerrainCapturedAt = now;
      mobileCapturedPose = mobile
        ? { x:camera.x, y:camera.y, zoom:camera.zoom } : null;
      if (mobile) renderStats.mobileZoomRefreshes++;
      renderStats.staticTerrainCaptures++;
    } else {
      renderStats.staticTerrainHits++;
    }

    // The fallback desktop cache also omits animated current from its source.
    if (!global.__MOBILE_RENDER_BUDGET_V1__?.state?.()?.mobile)
      global.__RIVER_FLOW_2D_V299__?.draw?.(typeof elapsed==='number'?elapsed:0);
    if (drawAmbientTerrainOverlay) drawAmbientTerrainOverlay();
  };

  function resize2DCanvasForPerformance() {
    // Share the same DPR decision as the early budget installer: resizing must
    // not allocate a full Retina canvas twice (or undo the desktop pixel cap).
    const desiredDpr = Math.min(MAX_2D_DPR,
      global.__MOBILE_RENDER_BUDGET_V1__?.desiredDpr?.() ?? (devicePixelRatio || 1));
    const desiredWidth = Math.max(1, Math.floor(innerWidth * desiredDpr));
    const desiredHeight = Math.max(1, Math.floor(innerHeight * desiredDpr));
    const sameMain = canvas.width === desiredWidth && canvas.height === desiredHeight;
    const sameStatic = staticCanvas.width === desiredWidth && staticCanvas.height === desiredHeight;
    if (sameMain && sameStatic) return;

    canvas.width = desiredWidth;
    canvas.height = desiredHeight;
    canvas.style.width = `${innerWidth}px`;
    canvas.style.height = `${innerHeight}px`;
    ctx.setTransform(desiredDpr, 0, 0, desiredDpr, 0, 0);

    staticCanvas.width = desiredWidth;
    staticCanvas.height = desiredHeight;
    staticCanvas.style.width = `${innerWidth}px`;
    staticCanvas.style.height = `${innerHeight}px`;
    staticTerrainKey = '';
    staticTerrainCapturedAt = -Infinity;
    mobileCapturedPose = null;
    staticCanvas.style.transform = 'none';
    desktopTiles?.invalidate();
    renderStats.dprResizes++;
  }

  addEventListener('resize', resize2DCanvasForPerformance);
  resize2DCanvasForPerformance();
  refreshCameraFrame();

  const api = Object.freeze({
    version: 'large-army-v1.3.2',
    combatCellSize: CELL,
    prepareFrameIndexes,
    cameraCulling: true,
    cachedRegimentMembership: true,
    spatialCombatQueries: true,
    immediateLookupFallbacks: true,
    twoDDefault: true,
    maxCanvasDpr: MAX_2D_DPR,
    unitLod: true,
    unitLodThreshold: LOD_UNIT_THRESHOLD,
    unitLodZoomThreshold: LOD_ZOOM_THRESHOLD,
    staticTerrainCache: true,
    worldAlignedTerrainTiles: Boolean(desktopTiles),
    desktopTileCache: () => desktopTiles?.stats() || null,
    staticTerrainRefreshMs: STATIC_TERRAIN_REFRESH_MS,
    staticTerrainCanvasId: staticCanvas.id,
    livingUnitCount: () => livingUnitCount,
    renderStats: () => ({ ...renderStats })
  });
  global.__LARGE_ARMY_PERFORMANCE_V1__ = api;
  if (!nrts.subsystems.has('large-army-performance')) {
    nrts.subsystems.register('large-army-performance', api, {
      phase: 'v1.3.2',
      legacyBridge: false,
      responsibility: 'large-army combat query caching, viewport culling, static 2D battlefield caching, canvas scaling and density-aware unit rendering'
    });
  }
})(window);
