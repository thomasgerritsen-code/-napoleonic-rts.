const { test, expect } = require('@playwright/test');

async function openV070(page) {
  const pageErrors=[];
  page.on('pageerror', e=>pageErrors.push(e.message));
  await page.addInitScript(() => {
    let seed=314159265;
    Math.random=()=>{ seed=(seed*16807)%2147483647; return (seed-1)/2147483646; };
  });
  // `input.js` exposes the test/debug facade whenever a `test` query key is
  // present.  Use a non-legacy value so v0.7 remains the production solver
  // instead of entering the historical `test=1` v0.6.9 compatibility mode.
  await page.goto('/?test=v070&v070=1', {waitUntil:'networkidle'});
  await page.waitForFunction(() => Boolean(
    window.RTS_SIM?.step &&
    window.__RTS_DEBUG__?.motionSystemV070 &&
    window.__RTS_DEBUG__?.villageSystemV070 &&
    window.__RTS_DEBUG__?.motionStatsV070
  ));
  return pageErrors;
}

async function motion(page,id){ return page.evaluate(id=>window.__RTS_DEBUG__.motionSystemV070(id),id); }

function memberStep(a,b) {
  const previous=new Map(a.members.map(u=>[u.id,u]));
  let max=0;
  for(const u of b.members){
    const p=previous.get(u.id);
    if(p) max=Math.max(max,Math.hypot(u.x-p.x,u.y-p.y));
  }
  return max;
}

test('legacy v0.7 motion and villages remain available in the production build', async ({page},testInfo) => {
  const errors=await openV070(page);
  const version=await page.evaluate(()=>window.RTS_VERSION);
  await expect(page).toHaveTitle(`Napoleonic RTS v${version}`);
  await expect(page.locator('.version')).toHaveText(`v${version}`);
  const villages=await page.evaluate(()=>window.__RTS_DEBUG__.villageSystemV070());
  expect(villages.labelsVisible).toBe(false);
  expect(villages.junctionStyle).toBe('flared-beaten-earth');
  // v1.3.29 enlarged the map with more villages; the original six must remain.
  expect(villages.villages.length).toBeGreaterThanOrEqual(6);
  for(const name of ['Les Quatre Chemins','St.-Martin','La Croix','Bois-Hameau','Ferme du Sud','Ferme de l’Est'])expect(villages.villages.map(v=>v.name)).toContain(name);
  const houses=villages.villages.flatMap(v=>v.houses);
  expect(houses.length).toBeGreaterThanOrEqual(45);
  expect(Math.min(...villages.villages.map(v=>v.houses.length))).toBeGreaterThanOrEqual(7);
  expect(houses.reduce((s,h)=>s+h.w,0)/houses.length).toBeGreaterThan(31);
  expect(Math.min(...houses.map(h=>h.roadClearance))).toBeGreaterThanOrEqual(14);
  expect(villages.villages.find(v=>v.name==='Les Quatre Chemins').junctionRoadCount).toBeGreaterThanOrEqual(6);
  await testInfo.attach('v070-roadside-villages',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
  expect(errors).toEqual([]);
});

test('same-road retarget is continuous, forward-only and never teleports soldiers to new slots', async ({page}) => {
  const errors=await openV070(page);
  await page.evaluate(()=>window.__RTS_DEBUG__.setPeaceMode(true));
  const id=await page.evaluate(()=>window.__RTS_DEBUG__.createFreshInfantryRegiment('france',650,900));
  await page.evaluate(()=>window.RTS_SIM.step(.9));
  await page.evaluate(id=>{window.__RTS_DEBUG__.selectRegiment(id);window.__RTS_DEBUG__.orderSelectedWithFacing(1280,900,0);},id);
  await page.evaluate(()=>window.RTS_SIM.step(1.1));
  const before=await motion(page,id);
  await page.evaluate(id=>{window.__RTS_DEBUG__.selectRegiment(id);window.__RTS_DEBUG__.orderSelectedWithFacing(1750,895,0);},id);

  const samples=[];
  let previous=before;
  let maxObservedMemberStep=0;
  for(let i=0;i<18;i++){
    await page.evaluate(()=>window.RTS_SIM.step(.08));
    const current=await motion(page,id);
    maxObservedMemberStep=Math.max(maxObservedMemberStep,memberStep(previous,current));
    samples.push(current);
    previous=current;
  }

  const xs=[before.centroid.x,...samples.map(s=>s.centroid.x)];
  for(let i=1;i<xs.length;i++) expect(xs[i]).toBeGreaterThanOrEqual(xs[i-1]-1.0);
  expect(xs[xs.length-1]).toBeGreaterThan(xs[0]+25);
  expect(maxObservedMemberStep).toBeLessThan(168*.08+.1); // the pace of a man who catches up (march-lab-live)
  expect(samples[samples.length-1].centroidAnchorError).toBeLessThan(25);
  expect(samples[samples.length-1].maxSlotError).toBeLessThan(40);

  const stats=await page.evaluate(()=>window.__RTS_DEBUG__.motionStatsV070());
  expect(stats.solver).toBe('continuous-dt');
  expect(stats.snappedMembers).toBe(0);
  expect(stats.teleportViolations).toBe(0);
  expect(errors).toEqual([]);
});

test('road marching advances smoothly with bounded per-soldier motion and coherent slots', async ({page},testInfo) => {
  const errors=await openV070(page);
  await page.evaluate(()=>window.__RTS_DEBUG__.setPeaceMode(true));
  const id=await page.evaluate(()=>window.__RTS_DEBUG__.createFreshInfantryRegiment('france',700,900));
  await page.evaluate(id=>{window.__RTS_DEBUG__.selectRegiment(id);window.__RTS_DEBUG__.orderSelectedWithFacing(1600,895,0);},id);
  await page.evaluate(()=>window.RTS_SIM.step(1.5));

  const samples=[];
  let previous=await motion(page,id);
  let maxObservedMemberStep=0;
  for(let i=0;i<24;i++){
    await page.evaluate(()=>window.RTS_SIM.step(.1));
    const current=await motion(page,id);
    maxObservedMemberStep=Math.max(maxObservedMemberStep,memberStep(previous,current));
    samples.push(current);
    previous=current;
  }

  expect(samples.every(s=>s.road==='Grande Chaussée')).toBe(true);
  expect(maxObservedMemberStep).toBeLessThan(168*.1+.1);
  expect(Math.max(...samples.map(s=>s.maxSlotError))).toBeLessThan(45);
  expect(Math.max(...samples.map(s=>s.centroidAnchorError ?? 0))).toBeLessThan(28);

  const deltas=[];
  for(let i=1;i<samples.length;i++) deltas.push(Math.hypot(samples[i].centroid.x-samples[i-1].centroid.x,samples[i].centroid.y-samples[i-1].centroid.y));
  const mean=deltas.reduce((a,b)=>a+b,0)/deltas.length;
  const sd=Math.sqrt(deltas.reduce((s,d)=>s+(d-mean)**2,0)/deltas.length);
  expect(mean).toBeGreaterThan(3.2);
  expect(sd/mean).toBeLessThan(.25);

  const stats=await page.evaluate(()=>window.__RTS_DEBUG__.motionStatsV070());
  expect(stats.solver).toBe('continuous-dt');
  expect(stats.continuousFrames).toBeGreaterThan(20);
  expect(stats.continuousMemberSamples).toBeGreaterThan(200);
  expect(stats.snappedMembers).toBe(0);
  expect(stats.teleportViolations).toBe(0);
  expect(stats.maxStepRatio).toBeLessThanOrEqual(1.01);
  await testInfo.attach('v070-continuous-road-march',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
  expect(errors).toEqual([]);
});

test('enemy interaction keeps one battalion lock without teleporting the combat formation', async ({page},testInfo) => {
  const errors=await openV070(page);
  await page.evaluate(()=>window.__RTS_DEBUG__.setPeaceMode(true));
  const ids=await page.evaluate(()=>{
    const french=window.__RTS_DEBUG__.createFreshInfantryRegiment('france',1030,1120);
    const british=window.__RTS_DEBUG__.createFreshInfantryRegiment('britain',1230,1120);
    return {french,british};
  });
  await page.evaluate(()=>window.RTS_SIM.step(1.5));
  await page.evaluate(({french})=>{
    window.__RTS_DEBUG__.setRegimentBayonetV069(french);
    window.__RTS_DEBUG__.selectRegiment(french);
    window.__RTS_DEBUG__.orderSelectedWithFacing(1280,1120,0);
  },ids);
  const engaged=[];
  for(let i=0;i<40;i++){
    await page.evaluate(()=>window.RTS_SIM.step(.1));
    const s=await motion(page,ids.french);
    if(s.engagement) engaged.push(s);
  }
  expect(engaged.length).toBeGreaterThan(8);
  expect(engaged.every(s=>s.engagement.stableGroupLock===true)).toBe(true);
  expect(new Set(engaged.map(s=>s.engagement.enemyGroupId)).size).toBe(1);
  expect(engaged[0].engagement.enemyGroupId).toBe(ids.british);
  // Contact acquisition can briefly retarget slots while the battalion turns.
  // Require the settled combat formation to meet the strict cohesion bound;
  // the motion stats below still guard the entire manoeuvre against snapping.
  expect(engaged[engaged.length-1].maxSlotError).toBeLessThan(45);
  const headings=engaged.map(s=>s.engagement.heading);
  const turnJumps=headings.slice(1).map((h,i)=>Math.abs(Math.atan2(Math.sin(h-headings[i]),Math.cos(h-headings[i]))));
  expect(Math.max(...turnJumps)).toBeLessThan(.10);
  const drummer=await page.evaluate(id=>window.__RTS_DEBUG__.drummerRoleV069(id),ids.french);
  expect(drummer.attackMode).toBe('support');
  expect(drummer.actualLocal.ox).toBeLessThan(0);
  const stats=await page.evaluate(()=>window.__RTS_DEBUG__.motionStatsV070());
  expect(stats.snappedMembers).toBe(0);
  expect(stats.teleportViolations).toBe(0);
  await testInfo.attach('v070-stable-bayonet-contact',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
  expect(errors).toEqual([]);
});

test('explicit retreat order breaks fire contact long enough for the battalion to move', async ({page}) => {
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.addInitScript(() => {
    let seed=314159265;
    Math.random=()=>{ seed=(seed*16807)%2147483647; return (seed-1)/2147483646; };
  });
  await page.goto('/?test=v070&v070=1', {waitUntil:'networkidle'});
  await page.waitForFunction(() => Boolean(window.RTS_SIM?.step && window.__RTS_DEBUG__?.motionSystemV070));
  await page.evaluate(()=>window.__RTS_DEBUG__.setPeaceMode(true));
  const ids=await page.evaluate(()=>{
    const french=window.__RTS_DEBUG__.createFreshInfantryRegiment('france',1030,1120);
    const british=window.__RTS_DEBUG__.createFreshInfantryRegiment('britain',1230,1120);
    window.__RTS_DEBUG__.selectRegiment(french);
    window.__RTS_DEBUG__.orderSelectedWithFacing(1280,1120,0);
    window.RTS_SIM.step(3);
    return {french,british};
  });
  const before=await motion(page,ids.french);
  expect(before.engagement?.mode).toBe('fire');

  await page.evaluate(id=>{
    window.__RTS_DEBUG__.selectRegiment(id);
    window.__RTS_DEBUG__.orderSelectedWithFacing(1000,1120,Math.PI);
  },ids.french);
  await expect(page.locator('#status')).toContainText('Contact wordt verbroken');
  await page.evaluate(()=>window.RTS_SIM.step(1.5));

  const after=await motion(page,ids.french);
  expect(after.engagement).toBeNull();
  const engagementLock=await page.evaluate(id=>getRegiment(id)?.engagementLockV070 ?? null,ids.french);
  expect(engagementLock).toBeNull();
  expect(after.centroid.x).toBeLessThan(before.centroid.x-20);

  await page.evaluate(()=>window.RTS_SIM.step(1.1));
  await page.evaluate(id=>{
    window.__RTS_DEBUG__.selectRegiment(id);
    window.__RTS_DEBUG__.orderSelectedWithFacing(1180,1120,0);
    window.RTS_SIM.step(1.5);
  },ids.french);
  const reacquired=await motion(page,ids.french);
  expect(reacquired.engagement?.mode).toBe('fire');
  expect(reacquired.engagement?.enemyGroupId).toBe(ids.british);
  expect(reacquired.engagement?.stableGroupLock).toBe(true);
  expect(errors).toEqual([]);
});
