const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

async function openNavigationV2(page) {
  const pageErrors=[];
  page.on('pageerror', error=>pageErrors.push(error.message));
  await page.addInitScript(() => {
    let seed=135791357;
    Math.random=()=>{ seed=(seed*16807)%2147483647; return (seed-1)/2147483646; };
  });
  await page.goto('/?test=v071', {waitUntil:'networkidle'});
  await page.waitForFunction(() => Boolean(
    window.RTS_SIM?.version &&
    window.__RTS_DEBUG__?.setPeaceMode && window.__ROAD_COLUMN_V257__ &&
    window.NRTS_NAVIGATION_V2?.active &&
    window.NRTS?.subsystems.has('navigation') &&
    window.NRTS_ROAD_INDEX_V2 &&
    window.NRTS_ROAD_GRAPH_V2
  ));
  return pageErrors;
}

test('Architecture v2.1 owns road lookup and route planning without legacy v066 runtime patches', async ({page}) => {
  const errors=await openNavigationV2(page);
  const nav=await page.evaluate(() => ({
    diagnostics:window.NRTS.diagnostics.snapshot().subsystems.find(s=>s.name==='navigation'),
    stats:window.NRTS.subsystems.get('navigation').stats(),
    road:window.NRTS.subsystems.get('navigation').roadAt(1500,900)?.road?.name || null,
    bridge:window.NRTS.subsystems.get('navigation').crossingAt(1500,900)?.name || null,
    config:window.NRTS_CONFIG.navigation,
    retired:window.NRTS_LEGACY_MANIFEST.retiredFromRuntime
  }));

  expect(nav.diagnostics.meta.phase).toBe('architecture-v2.1');
  expect(nav.diagnostics.meta.legacyBridge).toBe(false);
  expect(nav.stats.roadIndex.segments).toBeGreaterThan(20);
  expect(nav.stats.roadGraph.nodes).toBeGreaterThan(20);
  expect(['Grande Chaussée','Chaussée du Grand Pont']).toContain(nav.road);
  expect(nav.bridge).toBe('Pont de la Chaussée');
  expect(nav.config.bridge.centerlineTolerance).toBeGreaterThan(0);
  expect(nav.config.bridge.columnFormStartClearance).toBe(110);
  expect(nav.config.bridge.columnFormFullClearance).toBe(12);
  expect(nav.retired).toEqual(expect.arrayContaining(['src/v066-road-index.js','src/v066-route-fixes.js']));

  // The game page (index.html is the v1.4.7 start menu).
  const html=fs.readFileSync(path.join(process.cwd(),'play.html'),'utf8');
  expect(html).toContain('src/systems/navigation/road-index.js');
  expect(html).toContain('src/systems/navigation/route-planner.js');
  expect(html).toContain('src/systems/navigation/bridge-corridors.js');
  expect(html).toContain('src/systems/navigation/bridge-route-resolver.js');
  expect(html).toContain('src/systems/navigation/bridge-safety.js');
  expect(html).not.toMatch(/<script[^>]+src=["']src\/v066-road-index\.js/);
  expect(html).not.toMatch(/<script[^>]+src=["']src\/v066-route-fixes\.js/);
  expect(errors).toEqual([]);
});

test('bridge column stays wide outside staging range and forms four compact files before the deck', async ({page}) => {
  const errors=await openNavigationV2(page);
  const result=await page.evaluate(() => {
    window.__RTS_DEBUG__.setPeaceMode(true);
    const c=WATER_CROSSINGS_V067.find(item=>item.id==='pont-chaussee');
    const side=-1;
    const far=crossingPointV068(c,side*(c.length/2+360),120);
    const mid=crossingPointV068(c,side*(c.length/2+180),120);
    const near=crossingPointV068(c,side*(c.length/2+10),120);
    const id=window.__RTS_DEBUG__.createFreshInfantryRegiment('france',far.x,far.y);
    const reg=getRegiment(id);
    window.__RTS_DEBUG__.selectRegiment(id);
    window.__RTS_DEBUG__.orderSelectedWithFacing(c.x+400,c.y,0);
    const march=reg.marchV063;
    const info={crossingId:c.id,crossingName:c.name,state:'approach',queuePosition:0,initialSide:side,entered:false,forcedColumn:true};
    reg.crossingTrafficV068=info;

    const mapSpan=offsetMap=>{
      const offsets=[...(offsetMap?.values?.()||[])];
      if(!offsets.length)return 0;
      const ys=offsets.map(offset=>Number(offset.oy)||0);
      return Math.max(...ys)-Math.min(...ys);
    };
    const slotSpan=()=>mapSpan(march.slotOffsetsV064);

    march.anchorX=far.x; march.anchorY=far.y; march.slotOffsetsV064=null;
    const roadMarch=roadAtV064(far.x,far.y);
    const normalDesired=roadMarch?marchColumnOffsetsV063(reg):finalFormationOffsetsV063(reg,reg.formation);
    const normalSpan=mapSpan(normalDesired);
    // Four infantry files fit Pont de la Chaussée with 15-unit lateral spacing.
    const bridgeSpan=45;

    for(let i=0;i<120;i++) forceBridgeColumnTargetsV068(reg,march,info);
    const farSpan=slotSpan();

    march.anchorX=mid.x; march.anchorY=mid.y;
    for(let i=0;i<120;i++) forceBridgeColumnTargetsV068(reg,march,info);
    const midSpan=slotSpan();

    march.anchorX=near.x; march.anchorY=near.y;
    for(let i=0;i<120;i++) forceBridgeColumnTargetsV068(reg,march,info);
    const nearSpan=slotSpan();

    return {farSpan,midSpan,nearSpan,normalSpan,bridgeSpan,roadMarch,config:window.NRTS_CONFIG.navigation.bridge};
  });

  expect(result.farSpan).toBeGreaterThanOrEqual(result.normalSpan*0.90);
  expect(result.midSpan).toBeGreaterThanOrEqual(result.farSpan*0.95);
  expect(result.nearSpan).toBeLessThan(result.farSpan*0.85);
  expect(result.nearSpan).toBeLessThanOrEqual(result.bridgeSpan*1.12);
  expect(result.nearSpan).toBeGreaterThanOrEqual(result.bridgeSpan*0.93);
  expect(result.config.columnFormStartClearance).toBeGreaterThan(result.config.columnFormFullClearance);
  expect(errors).toEqual([]);
});

test('angled battalion order is wired to the production bridge corridor', async ({page}) => {
  const errors=await openNavigationV2(page);
  const result=await page.evaluate(() => {
    window.__RTS_DEBUG__.setPeaceMode(true);
    const nav=window.NRTS.subsystems.get('navigation');
    const corridor=nav.bridgeCorridor('pont-chaussee',-1);
    const start={x:corridor.approach.x-85,y:corridor.approach.y-90};
    const target={x:corridor.clear.x+140,y:corridor.clear.y+80};
    const id=window.__RTS_DEBUG__.createFreshInfantryRegiment('france',start.x,start.y);
    window.__RTS_DEBUG__.selectRegiment(id);
    window.__RTS_DEBUG__.orderSelectedWithFacing(target.x,target.y,0);

    const reg=getRegiment(id);
    const initialPath=(reg?.path||[]).slice(Math.max(0,reg?.pathIndex||0));
    const initialPathHasApproach=initialPath.some(p=>Math.hypot(p.x-corridor.approach.x,p.y-corridor.approach.y)<=2.5);
    const before=groupAnchorV068(reg);
    for(let i=0;i<8;i++) window.RTS_SIM.step(.05);
    const after=groupAnchorV068(reg);
    const navState=nav.bridgeState(id);

    return {
      corridor,
      initialPathHasApproach,
      corridorIds:navState?.corridors?.map(c=>c.id)||[],
      moved:before&&after?Math.hypot(after.x-before.x,after.y-before.y):0,
      inWater:after?waterAtV067(after.x,after.y):false
    };
  });

  expect(result.corridorIds).toContain('pont-chaussee');
  expect(result.initialPathHasApproach).toBe(true);
  expect(result.moved).toBeGreaterThan(0);
  expect(result.inWater).toBe(false);
  expect(errors).toEqual([]);
});

test('loose infantry activates production bridge navigation without entering water', async ({page}) => {
  const errors=await openNavigationV2(page);
  const result=await page.evaluate(() => {
    window.__RTS_DEBUG__.setPeaceMode(true);
    const nav=window.NRTS.subsystems.get('navigation');
    const corridor=nav.bridgeCorridor('pont-chaussee',-1);
    const start={x:corridor.approach.x-70,y:corridor.approach.y-72};
    const target={x:corridor.clear.x+125,y:corridor.clear.y+70};
    const u=createUnit('france','infantry',start.x,start.y);
    let activated=null;

    for(let i=0;i<120;i++){
      if(i%4===0) rebuildSpatialHash();
      moveToward(u,target.x,target.y,1/60,TYPES.infantry.speed);
      if(u.navigationBridgeV2){
        activated={...u.navigationBridgeV2};
        break;
      }
    }

    const result={
      activated,
      inWater:waterAtV067(u.x,u.y),
      waterCrossingId:u.waterCrossingIdV067||null
    };
    u.dead=true;
    return result;
  });

  expect(result.activated?.crossingId).toBe('pont-chaussee');
  expect(['approach','entry','exit','clear']).toContain(result.activated?.phase);
  expect(result.inWater).toBe(false);
  expect(result.waterCrossingId).toBe('pont-chaussee');
  expect(errors).toEqual([]);
});
