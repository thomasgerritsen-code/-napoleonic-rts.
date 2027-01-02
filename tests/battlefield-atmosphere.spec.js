const {test,expect}=require('@playwright/test');
test.describe.configure({timeout:120000});
async function open(page){
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.__NRTS_HUMAN_BRITAIN__=true;window.atmoClock=10000;window.atmoRAF=true;performance.now=()=>atmoClock;
  const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(()=>{if(atmoRAF)fn(atmoClock);});
 });
 await page.goto('/?view=iso&test=battlefield-atmosphere');
 await page.waitForFunction(()=>window.__ISO_VIEW_V1__?.stats().assets.ready&&__ISO_VIEW_V1__.stats().assets.background===0);
 await page.evaluate(()=>{
  atmoRAF=false;window.atmoFrame=(ms=1000/60)=>{atmoClock+=ms;renderStableFrameV1(()=>{},atmoClock);return __ISO_VIEW_V1__.stats();};
 });return errors;
}
for(const mobile of[true,false])test(`cached ground dressing reuses tiles and stays bounded on ${mobile?'mobile':'desktop'}`,async({browser})=>{
 const context=await browser.newContext(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:{viewport:{width:1280,height:900}});
 try{
  const page=await context.newPage(),errors=await open(page);
  const r=await page.evaluate(()=>{
   camera.x=3900;camera.y=1800;camera.zoom=1.6;
   const scout=createUnit('france','infantry',3900,1800);scout.reload=100;scout.targetX=scout.x;scout.targetY=scout.y;RTS_SIM.step(.05);
   const before=JSON.stringify(units.map(u=>[u.id,u.x,u.y,u.hp,u.targetX,u.targetY]));
   for(let i=0;i<16;i++)atmoFrame();const warm=__ISO_VIEW_V1__.stats();
   for(let i=0;i<12;i++)atmoFrame();const reused=__ISO_VIEW_V1__.stats();
   const readonly=before===JSON.stringify(units.map(u=>[u.id,u.x,u.y,u.hp,u.targetX,u.targetY]));
   return{warm,reused,readonly};
  });
  expect(r.warm.groundDetailDraws).toBeGreaterThan(0);expect(r.warm.groundDetail.patches).toBeGreaterThan(0);
  expect(r.reused.groundDetail.builds).toBe(r.warm.groundDetail.builds);
  // Reused: the dressing tiles are not rebuilt, and the ground picture they are baked into is copied again.
  expect(r.reused.groundReuses).toBeGreaterThan(r.warm.groundReuses||0);expect(r.readonly).toBe(true);
  await page.screenshot({path:test.info().outputPath(mobile?'ground-detail-mobile.png':'ground-detail-desktop.png')});
  const rest=await page.evaluate(()=>{
   for(let i=0;i<50;i++){camera.x=300+(i*437)%7500;camera.y=300+(i*281)%4000;atmoFrame();}
   const travel=__ISO_VIEW_V1__.stats();camera.zoom=.65;const distant=atmoFrame();
   camera.zoom=1.6;__ISO_VIEW_V1__.setOverview(true);const overview=atmoFrame();
   resetGame();return{travel,distant,overview,reset:__ISO_VIEW_V1__.stats()};
  });
  expect(rest.travel.groundDetail.bytes).toBeLessThanOrEqual(rest.travel.groundDetail.maxBytes);expect(rest.travel.groundDetail.tiles).toBeLessThanOrEqual(rest.travel.groundDetail.maxTiles);
  expect(rest.distant.groundDetailDraws).toBe(0);expect(rest.overview.groundDetailDraws).toBe(0);expect(rest.reset.groundDetail.bytes).toBe(0);expect(rest.reset.groundDetail.tiles).toBe(0);
  if(!mobile){
   await page.setViewportSize({width:3840,height:2160});
   const wide=await page.evaluate(()=>{
    __ISO_VIEW_V1__.setOverview(false);camera.x=3900;camera.y=2200;camera.zoom=.9;
    for(let i=0;i<30;i++)atmoFrame();const a=__ISO_VIEW_V1__.stats();
    for(let i=0;i<12;i++)atmoFrame();return{a,b:__ISO_VIEW_V1__.stats()};
   });
   expect(wide.b.groundDetail.builds).toBe(wide.a.groundDetail.builds);expect(wide.b.groundDetail.bytes).toBeLessThanOrEqual(wide.b.groundDetail.maxBytes);
   console.log('GROUND_WIDE_REUSE',JSON.stringify({before:wide.a.groundDetail,after:wide.b.groundDetail,draws:wide.b.groundDetailDraws}));
  }
  console.log('GROUND_ATMOSPHERE',JSON.stringify({mobile,warm:r.warm.groundDetail,reused:r.reused.groundDetail,travel:rest.travel.groundDetail,readonly:r.readonly}));expect(errors).toEqual([]);
 }finally{await context.close();}
});
test('real musket hits create brief earth or wet-ground effects, wind advects powder smoke, hidden hits and melee do not',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
 try{
  const page=await context.newPage(),errors=await open(page);
  const r=await page.evaluate(()=>{
   __WEATHER_V1__.setWetness(0);camera.x=3950;camera.y=1800;camera.zoom=1.8;
   const u=createUnit('france','infantry',3900,1800),e=createUnit('britain','infantry',4000,1800);
   for(const a of[u,e]){a.hp=a.maxHp=10000;a.reload=100;a.targetX=a.x;a.targetY=a.y;}
   atmoFrame();u.reload=0;fire(u,e);u.reload=100;atmoFrame();const first=__ISO_VIEW_V1__.atmosphere().smoke[0];
   let dry=null;for(let i=0;i<100;i++){RTS_SIM.step(1/60);atmoFrame();const hit=__ISO_VIEW_V1__.atmosphere().hits.at(-1);if(hit){dry=hit;break;}}
   const drift=__ISO_VIEW_V1__.atmosphere().smoke[0],hp=e.hp;
   window.__dustActors={u,e};return{first,drift,dry,hp,wind:__MAP_AMBIENT_MOTION_V1__.currentWind()};
  });
  expect(r.hp).toBeLessThan(10000);expect(r.dry?.wet).toBe(false);expect(r.drift.driftX).toBeGreaterThan(0);expect(r.drift.driftY).toBeLessThan(0);expect(r.drift.radius).toBeGreaterThan(r.first.radius);
  await page.screenshot({path:test.info().outputPath('powder-smoke-and-hit-mobile.png')});
  const rest=await page.evaluate(()=>{
   const{u,e}=__dustActors;atmoFrame(800);__WEATHER_V1__.setWetness(1);
   const random=Math.random;Math.random=()=>.99;u.reload=0;try{fire(u,e);}finally{Math.random=random;}u.reload=100;atmoFrame();
   let wet=null;for(let i=0;i<100;i++){RTS_SIM.step(1/60);atmoFrame();wet=__ISO_VIEW_V1__.atmosphere().hits.at(-1);if(wet)break;}
   atmoFrame(1000);const expired=__ISO_VIEW_V1__.atmosphere().hits.length;
   const hidden=createUnit('britain','infantry',7800,4500);atmoFrame();const hiddenVisible=isVisibleToFrance(hidden);applyDamage(hidden,2,0);atmoFrame();const hiddenDust=__ISO_VIEW_V1__.atmosphere().hits.length;
   const a=createUnit('france','infantry',3900,1950),b=createUnit('britain','infantry',3914,1950);
   for(const q of[a,b]){q.hp=q.maxHp=10000;q.reload=100;q.attackMode='bayonet';q.targetX=q.x;q.targetY=q.y;}
   atmoFrame();const balls=projectiles.length;fire(a,b);atmoFrame();
   const meleeDust=__ISO_VIEW_V1__.atmosphere().hits.length,noBall=projectiles.length===balls;
   atmoFrame(10000);const faded=__ISO_VIEW_V1__.stats();resetGame();const reset=__ISO_VIEW_V1__.stats();
   return{wet,expired,hiddenVisible,hiddenDust,meleeDust,noBall,fadedSmoke:faded.smoke,resetSmoke:reset.smoke,resetDust:reset.hitDust};
  });
  expect(rest.wet?.wet).toBe(true);expect(rest.expired).toBe(0);expect(rest.hiddenVisible).toBe(false);expect(rest.hiddenDust).toBe(0);expect(rest.meleeDust).toBe(0);expect(rest.noBall).toBe(true);
  expect(rest.fadedSmoke).toBe(0);expect(rest.resetSmoke).toBe(0);expect(rest.resetDust).toBe(0);
  console.log('POWDER_AND_HITS',JSON.stringify({r,rest}));expect(errors).toEqual([]);
 }finally{await context.close();}
});

test('panning draws only the strips of ground that came in, without a seam; a pinch stretches the ground until it rests',async({page})=>{
  await page.setViewportSize({width:900,height:500});
  await page.goto('/play.html?view=iso&test=ground-strips');
  await page.waitForFunction(()=>window.__ISO_ASSETS_READY__===true,null,{timeout:90_000});
  const r=await page.evaluate(async()=>{
    paused=true;const wait=async n=>{for(let i=0;i<n;i++)await new Promise(r=>requestAnimationFrame(r));},stats=()=>({...__ISO_VIEW_V1__.stats()});
    // The baked ground is the picture laid in the game canvas at its own size.
    const base=CanvasRenderingContext2D.prototype.drawImage;let last=null;
    CanvasRenderingContext2D.prototype.drawImage=function(i,...a){if(this.canvas.id==='game'&&a.length===2&&i.width>canvas.width)last=[i,a[0],a[1]];return base.call(this,i,...a);};
    const shot=()=>{const[i,x,y]=last,c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');base.call(g,i,0,0);return{d:g.getImageData(0,0,c.width,c.height).data,w:c.width,h:c.height,x,y};};
    const dpr=canvas.width/innerWidth;camera.zoom=1.4;camera.x=2000;camera.y=2000;await wait(60);
    const a=stats();for(let i=0;i<40;i++){camera.x+=8/1.4/dpr;camera.y+=8/1.4/dpr;await wait(1);}await wait(30);const b=stats(),A=shot();
    camera.zoom*=1+1e-9;await wait(30);const B=shot(),ex=A.x-B.x,ey=A.y-B.y;let bad=0,n=0;
    for(let y=8;y<A.h-8;y+=2)for(let x=8;x<A.w-8;x+=2){const X=x+ex,Y=y+ey;if(X<0||Y<0||X>=B.w||Y>=B.h)continue;const i=(y*A.w+x)*4,j=(Y*B.w+X)*4;n++;if(Math.abs(A.d[i]-B.d[j])+Math.abs(A.d[i+1]-B.d[j+1])>30)bad++;}
    const c=stats();for(let i=0;i<20;i++){camera.zoom*=1.01;await wait(1);}const d=stats();
    return{strips:b.groundStrips-(a.groundStrips||0),bad,n,stretched:(d.groundStretches||0)-(c.groundStretches||0),baked:d.groundBakes-c.groundBakes};
  });
  expect(r.strips).toBeGreaterThan(0);expect(r.n).toBeGreaterThan(10000);expect(r.bad/r.n).toBeLessThan(.001);
  expect(r.stretched).toBeGreaterThan(0);expect(r.baked).toBeLessThan(12);
});

test('snow leaves no upright seams where the ground moved in, on a screen of an odd width in device pixels',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}),page=await context.newPage();
  await page.goto('/play.html?view=iso&test=snow-seam&licht=1');
  await page.waitForFunction(()=>window.__ISO_ASSETS_READY__===true&&__ISO_VIEW_V1__.stats().ground,null,{timeout:90_000});
  const r=await page.evaluate(async()=>{
    window.requestAnimationFrame=()=>0;window.isVisibleToFrance=()=>true;elapsed=860;__WEATHER_V1__?.set('clear',9999);let now=performance.now();const shot=()=>{now+=33;renderStableFrameV1(()=>draw(),now);};
    camera.zoom=1.03;lookAtPlace(1900,1500);for(let i=0;i<40;i++)shot();await new Promise(f=>setTimeout(f,800));for(let i=0;i<40;i++)shot();
    const from=__ISO_VIEW_V1__.stats().groundStrips||0;for(let i=0;i<14;i++){camera.x+=47.3;camera.y+=31.7;shot();shot();}
    const W=canvas.width,H=canvas.height,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');g.drawImage(canvas,0,0);const d=g.getImageData(0,0,W,H).data;let worst=0;
    for(let x=2;x<W-2;x++){let s=0;for(let y=0;y<H;y+=2){const i=(y*W+x)*4+1;s+=d[i]-(d[i-8]+d[i+8])/2;}worst=Math.max(worst,Math.abs(s/(H/2)));}
    return{worst,strips:__ISO_VIEW_V1__.stats().groundStrips-from,odd:(innerWidth+320)*W/innerWidth%1,snow:__ISO_VIEW_V1__.stats().seasons?.snow};
  });
  expect(r.snow).toBeGreaterThan(.5);expect(r.strips).toBeGreaterThan(4);expect(r.odd).toBeGreaterThan(0);expect(r.worst).toBeLessThan(6);await context.close();
});

test('powder smoke is a lit, woolly cloud with nothing cut off at its edge, and thins to a veil', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=rook&gpu=off'); await page.waitForFunction(() => window.__POWDER_SMOKE_ART_V1__, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    const A = __POWDER_SMOKE_ART_V1__, N = A.size, look = c => {
      const d = c.getContext('2d').getImageData(0, 0, N, N).data; let edge = 0, mass = 0, up = 0, upN = 0, low = 0, lowN = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, a = d[i + 3]; mass += a; if (!x || !y || x === N - 1 || y === N - 1) edge = Math.max(edge, a); if (a > 90) { if (y < N * .4) { up += d[i]; upN++; } else if (y > N * .6) { low += d[i]; lowN++; } } }
      return { edge, mass: mass / N / N, light: up / upN, shade: low / lowN };
    };
    return { billow: look(A.get('billow', .1)), veil: look(A.get('veil', .1)), same: A.get('billow', .1) === A.get('billow', .12), other: A.get('billow', .1) !== A.get('billow', .6) };
  });
  expect(r.billow.edge).toBeLessThan(6); expect(r.veil.edge).toBeLessThan(6); expect(r.billow.light).toBeGreaterThan(r.billow.shade + 8);
  expect(r.veil.mass).toBeLessThan(r.billow.mass); expect(r.same).toBe(true); expect(r.other).toBe(true);
});

test('a shower soaks the ground band by band, and leaves the same picture as painting it whole',async({page})=>{
  test.setTimeout(120_000);await page.setViewportSize({width:900,height:500});
  await page.goto('/play.html?view=iso&test=ground-bands');
  await page.waitForFunction(()=>window.__ISO_ASSETS_READY__===true,null,{timeout:90_000});
  const r=await page.evaluate(async()=>{
    paused=true;const wait=async n=>{for(let i=0;i<n;i++)await new Promise(r=>requestAnimationFrame(r));},stats=()=>({...__ISO_VIEW_V1__.stats()});
    const base=CanvasRenderingContext2D.prototype.drawImage;let last=null;
    CanvasRenderingContext2D.prototype.drawImage=function(i,...a){if(this.canvas.id==='game'&&a.length===2&&i.width>canvas.width)last=i;return base.call(this,i,...a);};
    const shot=()=>{const c=document.createElement('canvas');c.width=last.width;c.height=last.height;const g=c.getContext('2d');base.call(g,last,0,0);return g.getImageData(0,0,c.width,c.height).data;};
    camera.zoom=1.4;camera.x=2000;camera.y=2000;__WEATHER_V1__.setWetness(.30);await wait(110);
    const a=stats();__WEATHER_V1__.setWetness(.32);const t=performance.now();while(performance.now()-t<1100)await wait(1);await wait(40);const b=stats(),A=shot();
    camera.zoom*=1+1e-9;await wait(30);const B=shot();let bad=0;for(let i=0;i<A.length;i+=4)if(Math.abs(A[i]-B[i])+Math.abs(A[i+1]-B[i+1])>12)bad++;
    const c=stats();__WEATHER_V1__.setWetness(1);await wait(3);const d=stats();
    return{whole:b.groundBakes-a.groundBakes,bands:(b.groundFresh||0)-(a.groundFresh||0),bad:bad/(A.length/4),jump:d.groundBakes-c.groundBakes};
  });
  console.log('GROUND_BANDS',JSON.stringify(r));
  expect(r.whole).toBe(0);expect(r.bands).toBeGreaterThanOrEqual(8);expect(r.bad).toBeLessThan(.001);expect(r.jump).toBeGreaterThan(0);
});

test('the turn of a season is painted in steps that show, never whole at a stroke, and ends on the right colours',async({page})=>{
  test.setTimeout(120_000);await page.setViewportSize({width:390,height:844});
  await page.goto('/play.html?view=iso&test=season-steps&licht=1');
  await page.waitForFunction(()=>window.__ISO_ASSETS_READY__===true,null,{timeout:90_000});
  const r=await page.evaluate(async()=>{
    paused=true;const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=()=>0;const stats=()=>({...__ISO_VIEW_V1__.stats()});
    const base=CanvasRenderingContext2D.prototype.drawImage;let last=null;
    CanvasRenderingContext2D.prototype.drawImage=function(i,...a){if(this.canvas.id==='game'&&a.length===2&&i.width>canvas.width)last=i;return base.call(this,i,...a);};
    const clock=performance.now.bind(performance);let now=clock();performance.now=()=>now;
    const one=async()=>{now+=33;renderStableFrameV1(()=>{},now);await new Promise(f=>raf(f));};
    const shot=()=>{const c=document.createElement('canvas');c.width=last.width;c.height=last.height;const g=c.getContext('2d');base.call(g,last,0,0);return g.getImageData(0,0,c.width,c.height).data;};
    __WEATHER_V1__.setWetness(0);camera.zoom=1.1;camera.x=2000;camera.y=2000;elapsed=440;for(let i=0;i<60;i++)await one();
    const a=stats();let steps=0,key='';while(elapsed<482){elapsed+=1/15;const k=__SEASONS_V1__.state().groundTint;if(k!==key)steps++;key=k;await one();}const b=stats();
    for(let i=0;i<70;i++)await one();const A=shot();camera.zoom*=1+1e-9;for(let i=0;i<40;i++)await one();const B=shot();let bad=0;for(let i=0;i<A.length;i+=4)if(Math.abs(A[i]-B[i])+Math.abs(A[i+1]-B[i+1])>12)bad++;
    const w=q=>q.groundBakes-(q.groundStrips||0);return{steps,whole:w(b)-w(a),bands:(b.groundFresh||0)-(a.groundFresh||0),bad:bad/(A.length/4)};
  });
  expect(r.steps,JSON.stringify(r)).toBeGreaterThan(150);expect(r.whole).toBe(0);expect(r.bands).toBeGreaterThan(40);expect(r.bands).toBeLessThan(r.steps);expect(r.bad).toBeLessThan(.001);
});

test('zooming and panning paint the ground a piece a frame, and the pieces make the same picture',async({page})=>{
  test.setTimeout(120_000);await page.setViewportSize({width:900,height:500});
  await page.goto('/play.html?view=iso&test=ground-pieces');
  await page.waitForFunction(()=>window.__ISO_ASSETS_READY__===true,null,{timeout:90_000});
  const r=await page.evaluate(async()=>{
    paused=true;const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=()=>0;const pause=()=>new Promise(r=>raf(r)),stats=()=>({...__ISO_VIEW_V1__.stats()});
    const base=CanvasRenderingContext2D.prototype.drawImage;let last=null;
    // The ground picture goes onto the game's canvas at its own size when the view rests.
    CanvasRenderingContext2D.prototype.drawImage=function(i,...a){if(this.canvas.id==='game'&&a.length===2&&i.width>canvas.width)last=i;return base.call(this,i,...a);};
    let now=performance.now();const one=async()=>{now+=33;clampCamera();renderStableFrameV1(()=>{},now);await pause();};
    const shot=()=>{const c=document.createElement('canvas');c.width=last.width;c.height=last.height;const g=c.getContext('2d');base.call(g,last,0,0);return g.getImageData(0,0,c.width,c.height).data;};
    const off=(A,B)=>{let bad=0;for(let i=0;i<A.length;i+=4)if(Math.abs(A[i]-B[i])+Math.abs(A[i+1]-B[i+1])>12)bad++;return bad/(A.length/4);};
    camera.x=2400;camera.y=2200;camera.zoom=1.5;for(let i=0;i<50;i++)await one();
    const a=stats();let stretched=0;for(let i=0;i<45;i++){camera.zoom*=.987;await one();}stretched=stats().groundStretches-(a.groundStretches||0);
    for(let i=0;i<70;i++)await one();const pieces=stats().groundPieces-(a.groundPieces||0),A=shot();
    // A jump across the map paints the picture whole.
    camera.x+=3000;for(let i=0;i<40;i++)await one();camera.x-=3000;const before=stats();await one();const whole=stats().groundPieces===before.groundPieces;for(let i=0;i<40;i++)await one();const B=shot();
    // Panning: strips that came in out of sight are whole before they show.
    const c=stats();for(let i=0;i<30;i++){camera.x+=9;await one();}for(let i=0;i<30;i++)await one();const d=stats(),C=shot();
    return{stretched,pieces,whole,zoomed:off(A,B),strips:d.groundStrips-c.groundStrips,empty:(()=>{let n=0;for(let i=3;i<C.length;i+=4)if(C[i]<250)n++;return n;})()};
  });
  console.log('GROUND_PIECES',JSON.stringify(r));
  expect(r.stretched).toBeGreaterThan(30);expect(r.pieces).toBeGreaterThan(20);expect(r.whole).toBe(true);expect(r.zoomed).toBeLessThan(.002);expect(r.strips).toBeGreaterThan(0);expect(r.empty).toBe(0);
});
