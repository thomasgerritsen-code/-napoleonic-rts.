'use strict';
// ---------- Architecture v2.1: collision-safe battlefield ecology ----------
(function installBattlefieldEcologyV1(global){
  const nrts=global.NRTS;
  if(!nrts) throw new Error('NRTS foundation runtime must load before battlefield ecology.');

  const cfg=global.NRTS_CONFIG?.world?.vegetation || {};
  const villageCfg=global.NRTS_CONFIG?.world?.village || {};
  const buildingPadding=cfg.buildingPadding ?? 18;
  const villageHousePadding=cfg.villageHousePadding ?? 12;
  const resourceGap=cfg.resourceGap ?? 8;
  const relocationStep=cfg.relocationStep ?? 22;
  const relocationRings=cfg.relocationRings ?? 18;
  const berryVillagePadding=villageCfg.berryExclusionPadding ?? 70;
  const baseVillageBerryMin=villageCfg.baseBerryMin ?? 5;
  const baseVillageBerryRadius=villageCfg.baseBerryRadius ?? 460;
  const baseVillageBerryTownRadius=villageCfg.baseBerryTownRadius ?? 260;
  const baseVillageBerryStartRadius=villageCfg.baseBerryStartRadius ?? 110;
  const baseVillageSearchRadius=villageCfg.baseVillageSearchRadius ?? 460;
  const baseVillageBerryAmount=villageCfg.baseBerryAmount ?? 360;
  // Food reserves scale to large armies without changing unit costs or worker speed.
  // Dispersed patches reward exploration instead of crowding both starting camps.
  const countrysideBerryAmount=villageCfg.countrysideBerryAmount ?? baseVillageBerryAmount;
  const countrysideSites=global.__BATTLE_MAP__?.berries||Object.freeze([
    [1100,1450],[1550,2400],[2150,3600],
    [2850,1100],[3900,2300],[4750,3650],
    [5500,1000],[6300,2400],[6900,3650]
  ]);
  const countrysidePerSite=5;
  let berrySeedEpoch=0, countrysideSeededEpoch=-1;
  nrts.events.on('game:reset',()=>{ berrySeedEpoch++; });
  const roadPadding=cfg.roadPadding ?? 8;

  function villageData(){
    return global.VILLAGE_SCENERY_V4 || global.__VILLAGE_SCENERY_V4_DATA__ || [];
  }
  function activeRoads(){
    return global.NRTS_ROAD_NETWORK_V7 || global.ROAD_NETWORK_V066 || [];
  }
  function houseRadius(h){
    return Number.isFinite(h?.plotRadius) ? h.plotRadius : Math.hypot(h?.w||0,h?.h||0)*.72+10;
  }
  function resourceRadius(type){
    return type==='wood' ? 22 : type==='iron' ? 22 : (cfg.berryRadius ?? 19);
  }
  function pointSegmentDistanceSq(px,py,ax,ay,bx,by){
    const dx=bx-ax,dy=by-ay;
    const lenSq=dx*dx+dy*dy;
    if(lenSq<=.0001){const ex=px-ax,ey=py-ay;return ex*ex+ey*ey;}
    const t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/lenSq));
    const qx=ax+t*dx,qy=ay+t*dy,ex=px-qx,ey=py-qy;
    return ex*ex+ey*ey;
  }
  // Each road's bounding box, kept per points array (rebuilt if its length changes).
  const roadBoxes=new WeakMap();
  function roadBox(points){
    let box=roadBoxes.get(points);
    if(!box||box.n!==points.length){
      box={n:points.length,x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity};
      for(const p of points){box.x0=Math.min(box.x0,p.x);box.y0=Math.min(box.y0,p.y);box.x1=Math.max(box.x1,p.x);box.y1=Math.max(box.y1,p.y);}
      roadBoxes.set(points,box);
    }
    return box;
  }
  function roadConflictAt(x,y,radius=0,padding=roadPadding){
    const rr=Math.max(0,Number(radius)||0);
    const pad=Math.max(0,Number(padding)||0);
    for(const road of activeRoads()){
      const points=road?.points||[];
      const halfWidth=Math.max(9,Number(road?.width)||9)*.5;
      const clearance=halfWidth+rr+pad;
      const clearanceSq=clearance*clearance;
      // Farther than the clearance from the road's box: no segment of it can be near.
      if(points.length>1){const box=roadBox(points);if(x<box.x0-clearance||x>box.x1+clearance||y<box.y0-clearance||y>box.y1+clearance)continue;}
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i];
        if(pointSegmentDistanceSq(x,y,a.x,a.y,b.x,b.y)<=clearanceSq)return true;
      }
    }
    return false;
  }
  function roadConflict(type,x,y){
    return roadConflictAt(x,y,resourceRadius(type),roadPadding);
  }
  // The raw river geometry also covers bridge decks (which waterAtV067
  // deliberately treats as traversable). All resource canopies must stay
  // entirely on dry ground with room for the harvesting worker.
  function riverbankConflict(type,x,y,radius=resourceRadius(type)){
    if(typeof riverHitV067!=='function' || typeof RIVER_NAV_HALF_WIDTH_V067==='undefined'){
      return typeof waterAtV067==='function' && waterAtV067(x,y);
    }
    const hit=riverHitV067(x,y);
    const bankPadding=type==='iron'?30:18;
    return !!hit && hit.distance < RIVER_NAV_HALF_WIDTH_V067+radius+bankPadding;
  }
  function oreShoreConflict(x,y){
    return riverbankConflict('iron',x,y);
  }
  function buildingConflict(type,x,y,padding=buildingPadding){
    const rr=resourceRadius(type);
    return buildings.some(b=>{
      if(!b||b.dead)return false;
      const hw=b.w*.5+rr+padding,hh=b.h*.5+rr+padding;
      return Math.abs(x-b.x)<hw && Math.abs(y-b.y)<hh;
    });
  }
  // Each village's houses' box grown by their largest radius (per houses array).
  const villageBoxes=new WeakMap();
  function villageBox(houses){
    let box=villageBoxes.get(houses);
    if(!box||box.n!==houses.length){
      box={n:houses.length,x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity,r:0};
      for(const h of houses){box.x0=Math.min(box.x0,h.x);box.y0=Math.min(box.y0,h.y);box.x1=Math.max(box.x1,h.x);box.y1=Math.max(box.y1,h.y);box.r=Math.max(box.r,houseRadius(h));}
      villageBoxes.set(houses,box);
    }
    return box;
  }
  function villageHouseConflict(type,x,y){
    const rr=resourceRadius(type);
    for(const village of villageData()){
      const houses=village.houses||[];
      // A village whose houses are all out of reach is not walked house by house.
      if(houses.length){const box=villageBox(houses),reach=rr+box.r+villageHousePadding+1;if(x<box.x0-reach||x>box.x1+reach||y<box.y0-reach||y>box.y1+reach)continue;}
      for(const h of houses){
        if(Math.hypot(x-h.x,y-h.y)<rr+houseRadius(h)+villageHousePadding)return true;
      }
    }
    return false;
  }
  function villageEnvelope(village){
    const houses=village.houses||[];
    if(!houses.length)return {x:village.x||0,y:village.y||0,radius:berryVillagePadding};
    const cx=Number.isFinite(village.x)?village.x:houses.reduce((s,h)=>s+h.x,0)/houses.length;
    const cy=Number.isFinite(village.y)?village.y:houses.reduce((s,h)=>s+h.y,0)/houses.length;
    let radius=0;
    for(const h of houses)radius=Math.max(radius,Math.hypot(h.x-cx,h.y-cy)+houseRadius(h));
    return {x:cx,y:cy,radius:radius+berryVillagePadding};
  }
  function insideVillage(x,y){
    return villageData().some(v=>{
      const e=villageEnvelope(v);
      return Math.hypot(x-e.x,y-e.y)<=e.radius;
    });
  }
  // During this module's own bulk placements (normalising, seeding berries) the
  // resources are kept in a grid of cells, grown as resources are added and
  // told of every move this module makes; a conflict then looks only at the
  // cells within reach (the test itself is unchanged). Outside those placements
  // - other modules may move resources - every resource is checked as before.
  const RES_CELL=96;
  let resGrid=new Map(),resIndexed=0,resLast=null,resFirst=null,resMaxRadius=0,gridDepth=0;
  function withResourceGrid(fn){
    if(gridDepth++===0){resGrid=new Map();resIndexed=0;resMaxRadius=0;}
    try{return fn();}finally{gridDepth--;}
  }
  function resourceGrid(){
    if(!gridDepth)return null;
    if(resources.length<resIndexed||(resIndexed&&(resources[resIndexed-1]!==resLast||resources[0]!==resFirst))){resGrid=new Map();resIndexed=0;resMaxRadius=0;}
    for(;resIndexed<resources.length;resIndexed++){
      const r=resources[resIndexed];if(!r||!Number.isFinite(r.x)||!Number.isFinite(r.y)){resGrid=null;break;}
      const key=Math.floor(r.x/RES_CELL)*100003+Math.floor(r.y/RES_CELL);
      let cell=resGrid.get(key);if(!cell)resGrid.set(key,cell=[]);cell.push(r);
      resMaxRadius=Math.max(resMaxRadius,resourceRadius(r.type));
    }
    if(!resGrid){resGrid=new Map();resIndexed=0;return null;}
    resLast=resources[resIndexed-1]||null;resFirst=resources[0]||null;
    return resGrid;
  }
  // A resource moved in place (normalizeExistingResources) changes cell.
  function resourceMoved(r,oldX,oldY){
    if(!resGrid||!resIndexed)return;
    const oldKey=Math.floor(oldX/RES_CELL)*100003+Math.floor(oldY/RES_CELL),cell=resGrid.get(oldKey),i=cell?cell.indexOf(r):-1;
    if(i<0){resGrid=new Map();resIndexed=0;resMaxRadius=0;return;}
    cell.splice(i,1);
    const key=Math.floor(r.x/RES_CELL)*100003+Math.floor(r.y/RES_CELL);
    let next=resGrid.get(key);if(!next)resGrid.set(key,next=[]);next.push(r);
  }
  function resourceConflict(type,x,y,ignore=null){
    const rr=resourceRadius(type),grid=resourceGrid();
    if(grid){
      const reach=rr+resMaxRadius+resourceGap,cx0=Math.floor((x-reach)/RES_CELL),cx1=Math.floor((x+reach)/RES_CELL),cy0=Math.floor((y-reach)/RES_CELL),cy1=Math.floor((y+reach)/RES_CELL);
      for(let cx=cx0;cx<=cx1;cx++)for(let cy=cy0;cy<=cy1;cy++){
        const cell=grid.get(cx*100003+cy);if(!cell)continue;
        for(const r of cell){
          if(!r||r.dead||r===ignore)continue;
          const other=resourceRadius(r.type);
          if(Math.hypot(x-r.x,y-r.y)<rr+other+resourceGap)return true;
        }
      }
      return false;
    }
    for(const r of resources){
      if(!r||r.dead||r===ignore)continue;
      const other=resourceRadius(r.type);
      if(Math.hypot(x-r.x,y-r.y)<rr+other+resourceGap)return true;
    }
    return false;
  }
  function validResourceSpot(type,x,y,ignore=null){
    const rr=resourceRadius(type);
    if(x<rr+16||y<rr+16||x>WORLD.width-rr-16||y>WORLD.height-rr-16)return false;
    if(riverbankConflict(type,x,y))return false;
    if(roadConflict(type,x,y)||buildingConflict(type,x,y)||villageHouseConflict(type,x,y))return false;
    if(type==='food'&&insideVillage(x,y))return false;
    return !resourceConflict(type,x,y,ignore);
  }
  // Guaranteed starting berries are a deliberate exception to the broad village
  // envelope. They may sit in open village-edge space, but never on a road, house,
  // gameplay building or another resource. This keeps them genuinely close to the
  // player's Town Center on small/mobile viewports.
  function validBaseBerrySpot(x,y){
    const rr=resourceRadius('food');
    if(x<rr+16||y<rr+16||x>WORLD.width-rr-16||y>WORLD.height-rr-16)return false;
    if(riverbankConflict('food',x,y,rr*1.16)||
      roadConflictAt(x,y,rr+7,roadPadding)||buildingConflict('food',x,y)||villageHouseConflict('food',x,y))return false;
    return !resourceConflict('food',x,y,null);
  }
  function baseBerryApproachClear(tc,x,y){
    const workerClearance=14;
    for(const b of buildings){
      if(!b||b.dead||b===tc)continue;
      const radius=Math.hypot(b.w||0,b.h||0)*.5+workerClearance;
      if(pointSegmentDistanceSq(b.x,b.y,tc.x,tc.y,x,y)<radius*radius)return false;
    }
    for(const village of villageData()){
      for(const h of village.houses||[]){
        const radius=houseRadius(h)+workerClearance;
        if(pointSegmentDistanceSq(h.x,h.y,tc.x,tc.y,x,y)<radius*radius)return false;
      }
    }
    return true;
  }
  function deterministicPhase(type,x,y){
    let seed=((Math.round(x)*73856093)^(Math.round(y)*19349663)^(type==='wood'?83492791:2654435761))>>>0;
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    return ((seed>>>0)/4294967296)*Math.PI*2;
  }
  function nearestEcologySpot(type,x,y,ignore=null){
    if(validResourceSpot(type,x,y,ignore))return{x,y};
    const phase=deterministicPhase(type,x,y);
    for(let ring=1;ring<=relocationRings;ring++){
      const radius=ring*relocationStep,steps=12+ring*2;
      for(let step=0;step<steps;step++){
        const a=phase+step/steps*Math.PI*2;
        const px=x+Math.cos(a)*radius,py=y+Math.sin(a)*radius;
        if(validResourceSpot(type,px,py,ignore))return{x:px,y:py};
      }
    }
    return null;
  }
  function stampResource(r,type,extra=null){
    if(!r)return null;
    r.radius=resourceRadius(type);
    r.visualKind=type==='food'?'berry-bush':type==='iron'?'embedded-ironstone':'deciduous-tree';
    r.ecologyV1=true;
    if(extra)Object.assign(r,extra);
    return r;
  }

  const previousCreateResource=createResource;
  createResource=function createResourceEcologyV1(type,x,y,amount){
    const safe=nearestEcologySpot(type,x,y,null);
    if(!safe)return null;
    return stampResource(previousCreateResource(type,safe.x,safe.y,amount),type);
  };

  // Initial resources are generated before Architecture-v2 world systems load. Normalize
  // them once and keep the same gameplay resource objects/amounts.
  let relocated=0,removed=0,roadRelocated=0,resetRelocated=0;
  function normalizeExistingResources(isReset=false){return withResourceGrid(()=>normalizeExistingResourcesNow(isReset));}
  function normalizeExistingResourcesNow(isReset=false){
    let moved=0;
    for(const r of [...resources]){
      if(!r||r.dead)continue;
      const startedOnRoad=roadConflict(r.type,r.x,r.y);
      const safe=nearestEcologySpot(r.type,r.x,r.y,r);
      if(!safe){r.dead=true;removed++;continue;}
      if(Math.hypot(safe.x-r.x,safe.y-r.y)>.5){
        moved++;relocated++;
        if(startedOnRoad)roadRelocated++;
      }
      const oldX=r.x,oldY=r.y;
      r.x=safe.x;r.y=safe.y;
      if(oldX!==r.x||oldY!==r.y)resourceMoved(r,oldX,oldY);
      stampResource(r,r.type);
    }
    if(isReset)resetRelocated+=moved;
    return moved;
  }
  normalizeExistingResources();

  function townCenters(){
    return buildings.filter(b=>b&&!b.dead&&b.complete&&b.type==='towncenter');
  }
  function nearestVillageForTownCenter(tc){
    let best=null,bestDistance=Infinity;
    for(const village of villageData()){
      const e=villageEnvelope(village);
      const d=Math.hypot(e.x-tc.x,e.y-tc.y);
      if(d<bestDistance){bestDistance=d;best={village,x:e.x,y:e.y,radius:e.radius,distance:d};}
    }
    return best&&bestDistance<=baseVillageSearchRadius?best:null;
  }
  function villageEdgeDistance(anchor,x,y){
    if(!anchor)return null;
    return Math.max(0,Math.hypot(x-anchor.x,y-anchor.y)-anchor.radius);
  }
  function localBerryNodes(tc){
    return resources.filter(r=>r&&!r.dead&&r.amount>0&&r.type==='food'&&
      r.localVillageBerry===true&&r.homeSide===tc.side&&
      Math.hypot(r.x-tc.x,r.y-tc.y)<=baseVillageBerryTownRadius);
  }
  function angleDistance(a,b){
    let d=a-b;
    while(d>Math.PI)d-=Math.PI*2;
    while(d<-Math.PI)d+=Math.PI*2;
    return Math.abs(d);
  }
  function localBerryCandidate(tc,anchor){
    const radialStep=16;
    const angleSteps=180;
    const homeAngle=anchor
      ? Math.atan2(tc.y-anchor.y,tc.x-anchor.x)
      : (tc.x<WORLD.width*.5?Math.PI:0);
    let best=null;

    // Town Center proximity is the hard gameplay guarantee. A nearby village only
    // influences which side of the base is preferred; it can never block a base
    // from receiving its own five berry bushes.
    for(let radius=baseVillageBerryStartRadius;radius<=baseVillageBerryTownRadius+.01;radius+=radialStep){
      for(let step=0;step<angleSteps;step++){
        const offset=(step%2===0?1:-1)*Math.ceil(step/2)/angleSteps*Math.PI*2;
        const a=homeAngle+offset;
        const x=tc.x+Math.cos(a)*radius;
        const y=tc.y+Math.sin(a)*radius;
        if(!validBaseBerrySpot(x,y)||!baseBerryApproachClear(tc,x,y))continue;
        const homeBias=angleDistance(a,homeAngle);
        const villageDistance=anchor?Math.hypot(x-anchor.x,y-anchor.y):0;
        const score=radius+homeBias*20+(anchor?villageDistance*.015:0);
        if(!best||score<best.score)best={x,y,score};
      }
    }
    return best?{x:best.x,y:best.y}:null;
  }
  // Create five reachable harvestable bushes at each of nine countryside
  // locations. Search a small ring around each site and reject roads, rivers,
  // village houses, buildings and other resources before creating an object.
  // Generate once per battle; depleted bushes do not respawn mid-battle.
  function ensureCountrysideBerries(){return withResourceGrid(()=>ensureCountrysideBerriesNow());}
  function ensureCountrysideBerriesNow(){
    if(countrysideSeededEpoch===berrySeedEpoch)return 0;
    let added=0;
    for(let siteIndex=0;siteIndex<countrysideSites.length;siteIndex++){
      const [cx,cy]=countrysideSites[siteIndex];
      for(let slot=0;slot<countrysidePerSite;slot++){
        let spot=null;
        // Large rivers and dense villages can fill the first few rings.
        // Search farther within the same countryside district rather than
        // silently skipping an entire food patch.
        for(let ring=0;ring<34&&!spot;ring++){
          const radius=65+ring*21;
          for(let step=0;step<24;step++){
            const angle=(slot*.61803398875+siteIndex*.173+step/24)*Math.PI*2;
            const x=cx+Math.cos(angle)*radius;
            const y=cy+Math.sin(angle)*radius;
            if(validResourceSpot('food',x,y)){spot={x,y};break;}
          }
        }
        if(!spot)continue;
        const bush=stampResource(
          previousCreateResource('food',spot.x,spot.y,countrysideBerryAmount),
          'food',{countrysideBerryPatch:siteIndex+1}
        );
        if(bush)added++;
      }
    }
    countrysideSeededEpoch=berrySeedEpoch;
    return added;
  }
  function countrysideBerryStats(){
    const bushes=resources.filter(r=>r&&!r.dead&&r.type==='food'&&r.countrysideBerryPatch);
    return {
      count:bushes.length,
      totalFood:bushes.reduce((sum,r)=>sum+r.amount,0),
      perSite:countrysideSites.map((_,i)=>
        bushes.filter(r=>r.countrysideBerryPatch===i+1).length)
    };
  }
  function ensureBaseVillageBerries(){return withResourceGrid(()=>ensureBaseVillageBerriesNow());}
  function ensureBaseVillageBerriesNow(){
    let added=0;
    for(const tc of townCenters()){
      const anchor=nearestVillageForTownCenter(tc);
      let local=localBerryNodes(tc);
      while(local.length<baseVillageBerryMin){
        const spot=localBerryCandidate(tc,anchor);
        if(!spot)break;
        const r=stampResource(previousCreateResource('food',spot.x,spot.y,baseVillageBerryAmount),'food',{
          localVillageBerry:true,
          homeSide:tc.side,
          villageName:anchor?.village?.name||null
        });
        if(!r)break;
        added++;
        local=localBerryNodes(tc);
      }
    }
    return added;
  }
  function centerCameraOnHomeBase(){
    const tc=townCenters().find(b=>b.side==='france');
    if(!tc)return false;
    camera.x=tc.x;
    camera.y=tc.y;
    if(typeof clampCamera==='function')clampCamera();
    return true;
  }
  function refreshBaseVillageAccess(){
    // Starting villages take placement priority over outlying food patches.
    const added=ensureBaseVillageBerries();
    const patchAdded=ensureCountrysideBerries();
    const centered=centerCameraOnHomeBase();
    return {added,patchAdded,centered};
  }
  function baseVillageBerryStats(){
    return townCenters().map(tc=>{
      const anchor=nearestVillageForTownCenter(tc);
      const local=localBerryNodes(tc);
      return{
        side:tc.side,
        villageName:anchor?.village?.name||null,
        count:local.length,
        insideVillageCount:local.filter(r=>insideVillage(r.x,r.y)).length,
        maxVillageDistance:anchor&&local.length?Math.max(...local.map(r=>Math.hypot(r.x-anchor.x,r.y-anchor.y))):null,
        maxVillageEdgeDistance:anchor&&local.length?Math.max(...local.map(r=>villageEdgeDistance(anchor,r.x,r.y))):null,
        maxTownDistance:local.length?Math.max(...local.map(r=>Math.hypot(r.x-tc.x,r.y-tc.y))):null,
        roadConflicts:local.filter(r=>roadConflictAt(r.x,r.y,resourceRadius('food')+7,roadPadding)).length,
        buildingConflicts:local.filter(r=>buildingConflict('food',r.x,r.y)).length,
        houseConflicts:local.filter(r=>villageHouseConflict('food',r.x,r.y)).length,
        blockedApproaches:local.filter(r=>!baseBerryApproachClear(tc,r.x,r.y)).length
      };
    });
  }

  const initialRefresh=refreshBaseVillageAccess();

  // Resource creation is too early: later reset work can still move a Town Center.
  // Both direct callers and the reset button dispatch through the current wrapper.
  const previousResetGame=resetGame;
  resetGame=function resetGameEcologyV1(...args){
    const result=previousResetGame(...args);
    // v06 repositions Britain and its old wood/berry clusters AFTER they
    // were spawned. Revalidate their final world positions against current
    // roads, riverbanks, bridge decks, buildings and other harvestable items.
    // Keep each resource object/id so worker assignments remain valid.
    normalizeExistingResources(true);
    refreshBaseVillageAccess();
    return result;
  };
  const api=Object.freeze({
    version:'battlefield-ecology-v1.10-large-army-base-berries',
    validSpot:validResourceSpot,
    nearestSafe:nearestEcologySpot,
    insideVillage,
    buildingConflict,
    villageHouseConflict,
    baseBerryApproachClear,
    roadConflict,
    roadConflictAt,
    resourceRadius,
    roadPadding,
    oreShoreConflict,
    riverbankConflict,
    treeBerryShoreExclusion:true,
    oreShoreExclusion:true,
    relocatedInitial:relocated,
    relocatedFromRoad:roadRelocated,
    removedInitial:removed,
    resetPostMoveNormalization:true,
    resetRelocated:()=>resetRelocated,
    berryVillageExclusion:true,
    berryVillageAccess:true,
    baseVillageBerryMin,
    baseVillageBerryRadius,
    baseVillageBerryTownRadius,
    baseVillageBerryStartRadius,
    addedInitialBaseVillageBerries:initialRefresh.added,
    centeredInitialCamera:initialRefresh.centered,
    centerCameraOnHomeBase,
    refreshBaseVillageAccess,
    ensureBaseVillageBerries,
    baseVillageBerryStats,
    countrysideBerryStats,
    countrysideBerryPatches:countrysideSites.length,
    countrysideBerryPerSite:countrysidePerSite,
    countrysideBerryAmount,
    resourceBuildingExclusion:true,
    resourceRoadExclusion:true,
    ironRiverbankExclusion:true,
    allResourceRiverbankExclusion:true
  });
  global.__BATTLEFIELD_ECOLOGY_V1__=api;
  nrts.subsystems.register('battlefield-ecology',api,{
    phase:'architecture-v2.1',legacyBridge:false,
    responsibility:'collision-safe harvestable large-army food with ten village berry bushes per Town Center and nine distant food patches; regenerate only on battle reset'
  });
})(window);
