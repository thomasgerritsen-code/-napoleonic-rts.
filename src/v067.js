'use strict';
// ---------- Napoleonic RTS v0.6.7: river barriers, bridges and fords ----------

const V067_VERSION = '0.6.7';
document.title = `Napoleonic RTS v${V067_VERSION}`;
const v067VersionBadge = document.querySelector('.version');
if (v067VersionBadge) v067VersionBadge.textContent = `v${V067_VERSION}`;

const RIVER_NAME_V067 = globalThis.__BATTLE_MAP__?.river || 'Ruisseau de la Campagne';
const RIVER_VISUAL_WIDTH_V067 = 58;
const RIVER_NAV_HALF_WIDTH_V067 = 72;
const RIVER_POINTS_V067 = globalThis.__BATTLE_MAP__ ? Object.freeze(globalThis.__BATTLE_MAP__.riverPoints.map(([x,y])=>Object.freeze({x,y}))) : Object.freeze([
  {x:1510,y:0},{x:1490,y:260},{x:1475,y:520},{x:1490,y:760},
  {x:1500,y:900},{x:1510,y:1065},{x:1420,y:1160},{x:1530,y:1280},
  {x:1580,y:1450},{x:1645,y:1700},{x:1665,y:1950},{x:1700,y:2200},
  {x:1780,y:2650},{x:1900,y:3050},{x:2000,y:3550},
  {x:2140,y:4070},{x:2250,y:4580},{x:2300,y:5000}
].map(p=>Object.freeze({...p,y:strategicLatitudeV282(p.y)})));

const WATER_CROSSINGS_V067 = globalThis.__BATTLE_MAP__ ? globalThis.__BATTLE_MAP__.crossings : Object.freeze([
  Object.freeze({id:'pont-chaussee',name:'Pont de la Chaussée',type:'bridge',material:'stone',x:1500,y:900,angle:0,length:270,width:112}),
  Object.freeze({id:'pont-crete',name:'Pont de la Crête',type:'bridge',material:'wood',x:1510,y:1065,angle:-0.08,length:250,width:98}),
  Object.freeze({id:'pont-fermes',name:'Pont des Fermes',type:'bridge',material:'wood',x:1645,y:1700,angle:-0.074,length:270,width:98}),
  Object.freeze({id:'pont-grands-bois',name:'Pont des Grands Bois',type:'bridge',material:'wood',x:1900,y:3050,angle:0,length:270,width:112}),
  Object.freeze({id:'pont-du-sud',name:'Pont du Sud',type:'bridge',material:'stone',x:2250,y:4580,angle:0,length:270,width:118})
].map(c=>Object.freeze({...c,y:strategicLatitudeV282(c.y)})));

// v296: one shared continuous, y-monotone river shape. Every original knot
// remains fixed, particularly the five bridge mouths and their road nodes.
// Fixed sample spacing makes the exact same geometry available to navigation,
// water/riverbank exclusions, the minimap and 2D/3D renderers.
const RIVER_SAMPLE_STEP_V296=20;
// What belongs to a reach between two knots is reckoned once.
const riverReachesV296=RIVER_POINTS_V067.slice(0,-1).map((a,lo)=>{
  const knots=RIVER_POINTS_V067,b=knots[lo+1],dy=Math.max(1,b.y-a.y),p=knots[Math.max(0,lo-1)],n=knots[Math.min(knots.length-1,lo+2)];
  return {a,b,dy,d0:(b.x-p.x)/Math.max(1,b.y-p.y),d1:(n.x-a.x)/Math.max(1,n.y-a.y),longReach:Math.min(1,Math.max(0,(dy-145)/260)),bend:Math.sin((lo+1)*1.731)};
});
function riverCurveXAtYV296(y){
  const knots=RIVER_POINTS_V067, yy=Math.max(knots[0].y,Math.min(knots[knots.length-1].y,y));
  let lo=0,hi=knots.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(knots[mid].y<=yy)lo=mid;else hi=mid;}
  const reach=riverReachesV296[lo],a=reach.a,b=reach.b,dy=reach.dy,d0=reach.d0,d1=reach.d1,longReach=reach.longReach,t=(yy-a.y)/dy;
  // Hermite is C1 and goes precisely through every knot.
  const t2=t*t,t3=t2*t;
  const base=(2*t3-3*t2+1)*a.x+(t3-2*t2+t)*dy*d0+
    (-2*t3+3*t2)*b.x+(t3-t2)*dy*d1;
  // Additional gentle internal bend only on long rural reaches; do not
  // shift known bridge nodes or their immediate approach sections.
  if(!longReach)return base;
  let nearestCrossing=Infinity;for(let i=0;i<WATER_CROSSINGS_V067.length;i++)nearestCrossing=Math.min(nearestCrossing,Math.abs(yy-WATER_CROSSINGS_V067[i].y));
  const safety=Math.min(1,Math.max(0,(nearestCrossing-95)/100));
  return base+8*longReach*safety*Math.sin(2*Math.PI*t)*reach.bend;
}
const RIVER_SMOOTH_POINTS_V296=Object.freeze((()=>{
  const samples=[],knots=RIVER_POINTS_V067;
  for(let i=0;i<knots.length-1;i++){
    const a=knots[i],b=knots[i+1],steps=Math.max(1,Math.ceil((b.y-a.y)/RIVER_SAMPLE_STEP_V296));
    for(let j=0;j<steps;j++){
      const y=a.y+(b.y-a.y)*j/steps;
      samples.push(Object.freeze({x:riverCurveXAtYV296(y),y}));
    }
  }
  const last=knots[knots.length-1];samples.push(Object.freeze({...last}));
  return samples;
})());
// Immutable river geometry: reuse segment arithmetic and allocate only the
// final closest hit, rather than fifteen temporary hits for each water query.
const riverSegmentsV067=Object.freeze(RIVER_SMOOTH_POINTS_V296.slice(0,-1).map((a,i)=>{
  const b=RIVER_SMOOTH_POINTS_V296[i+1],vx=b.x-a.x,vy=b.y-a.y;
  return Object.freeze({x:a.x,y:a.y,vx,vy,len2:vx*vx+vy*vy});
}));
// The river point just above a height: a table by height says where to begin, a few steps
// forward give the same index as a search through the whole river.
const riverRowV067=(()=>{
  const points=RIVER_SMOOTH_POINTS_V296,n=points.length,y0=points[0].y,cell=Math.max(1,(points[n-1].y-y0)/(2*n)),start=new Int32Array(2*n+2);
  for(let i=0,lo=0;i<start.length;i++){while(lo<n-2&&points[lo+1].y<y0+(i-1)*cell)lo++;start[i]=lo;}
  const ys=Float64Array.from(points,p=>p.y),top=start.length-1;
  return y=>{
    const i=(y-y0)/cell;if(!(i>0))return 0;
    let lo=start[i<top?i|0:top];while(lo<n-2&&ys[lo+1]<y)lo++;
    return lo;
  };
})();
function riverHitV067(x,y){
  const points=RIVER_SMOOTH_POINTS_V296;
  // The centerline is strictly increasing in y, so only neighboring
  // segments can be closest.
  const lo=riverRowV067(y);
  // Squared distances while comparing; the closest one's distance is then
  // measured exactly as before (Math.hypot), so every output bit stays.
  let bestIndex=-1,bestX=0,bestY=0,bestT=0,best2=Infinity;
  const first=Math.max(0,lo-7),last=Math.min(points.length-2,lo+7);
  for(let i=first;i<=last;i++){
    const s=riverSegmentsV067[i];
    const t=s.len2<=.0001?0:Math.max(0,Math.min(1,((x-s.x)*s.vx+(y-s.y)*s.vy)/s.len2));
    const px=s.len2<=.0001?s.x:s.x+s.vx*t,py=s.len2<=.0001?s.y:s.y+s.vy*t;
    const dx=x-px,dy=y-py,d2=dx*dx+dy*dy;
    if(bestIndex<0||d2<best2){bestIndex=i;bestX=px;bestY=py;bestT=t;best2=d2;}
  }
  return bestIndex<0?null:{x:bestX,y:bestY,t:bestT,distance:Math.hypot(x-bestX,y-bestY),segmentIndex:bestIndex};
}
// Exact quick answer for points far from the river. riverHitV067 only measures
// the segments around the binary-search index; every one of their points has an
// x within that window's [min,max], so a point farther than `reach` outside it
// horizontally is farther than `reach` from all of them. Most units, houses and
// route samples are far from the water, and most river queries end here.
const riverWindowV067=(()=>{
  const points=RIVER_SMOOTH_POINTS_V296,n=points.length,min=new Float64Array(n),max=new Float64Array(n);
  for(let lo=0;lo<n;lo++){
    let a=Infinity,b=-Infinity;
    for(let i=Math.max(0,lo-7);i<=Math.min(n-1,lo+8);i++){a=Math.min(a,points[i].x);b=Math.max(b,points[i].x);}
    min[lo]=a;max[lo]=b;
  }
  return {min,max};
})();
function riverFarV067(x,y,reach){
  const lo=riverRowV067(y);
  return x<riverWindowV067.min[lo]-reach||x>riverWindowV067.max[lo]+reach;
}
// How many of the next points along a line, 12 px apart, cannot lie in the river either. Exact:
// the search looks at the river up to riverSpanV067 above and below a point, so within that
// reach its distance is the true one, and a step brings the water no nearer than its own length.
const riverSpanV067=(()=>{
  const p=RIVER_SMOOTH_POINTS_V296;let span=Infinity;
  for(let i=7;i<p.length;i++)span=Math.min(span,p[i].y-p[i-7].y);
  return span;
})();
function drySamplesV067(distance){return Math.max(0,Math.floor((Math.min(distance,riverSpanV067)-RIVER_NAV_HALF_WIDTH_V067-1)/12));}
function crossingPassageContainsV067(c,x,y){
  const dx=x-c.x,dy=y-c.y,cos=Math.cos(c.angle),sin=Math.sin(c.angle);
  const along=dx*cos+dy*sin,perp=-dx*sin+dy*cos;
  return Math.abs(along)<=c.length/2&&Math.abs(perp)<=c.width/2;
}
function crossingAtV067(x,y){
  if(riverFarV067(x,y,RIVER_NAV_HALF_WIDTH_V067+28))return null;
  const raw=riverHitV067(x,y);
  if(!raw||raw.distance>RIVER_NAV_HALF_WIDTH_V067+28)return null;
  return WATER_CROSSINGS_V067.find(c=>crossingPassageContainsV067(c,x,y))||null;
}
function waterAtV067(x,y){
  if(riverFarV067(x,y,RIVER_NAV_HALF_WIDTH_V067))return false;
  const hit=riverHitV067(x,y);
  if(!hit||hit.distance>RIVER_NAV_HALF_WIDTH_V067)return false;
  return !WATER_CROSSINGS_V067.some(c=>crossingPassageContainsV067(c,x,y));
}
function riverCenterXAtYV067(y){return riverCurveXAtYV296(y);}
function riverTangentAtV296(y){
  const dy=12;
  const dx=riverCurveXAtYV296(y+dy)-riverCurveXAtYV296(y-dy);
  const d=Math.hypot(dx,dy*2)||1;
  return {x:dx/d,y:dy*2/d};
}
function riverBankAtV296(x,y){
  const hit=riverHitV067(x,y);
  const signed=x-riverCurveXAtYV296(y);
  return {distance:hit.distance,side:signed<0?-1:1,
    wet:hit.distance<=RIVER_NAV_HALF_WIDTH_V067,
    bankDistance:hit.distance-RIVER_NAV_HALF_WIDTH_V067};
}
window.__RIVER_GEOMETRY_V296__=Object.freeze({
  version:'river-geometry-v296',
  samples:RIVER_SMOOTH_POINTS_V296,
  sampleSpacing:RIVER_SAMPLE_STEP_V296,
  knots:RIVER_POINTS_V067,
  crossingCount:WATER_CROSSINGS_V067.length,
  centerAt:riverCurveXAtYV296,
  tangentAt:riverTangentAtV296,
  bankAt:riverBankAtV296,
  sharedNavigation:true,
  originalBridgeAnchors:true
});
function bankSideV067(x,y){return x-riverCenterXAtYV067(y);}
function segmentWaterCrossingV067(ax,ay,bx,by){
  const distance=Math.hypot(bx-ax,by-ay),samples=Math.max(1,Math.ceil(distance/12));
  let touchesRiver=false,crossing=null,blocked=false;
  for(let i=0;i<=samples;i++){
    const t=i/samples,x=ax+(bx-ax)*t,y=ay+(by-ay)*t;
    if(riverFarV067(x,y,RIVER_NAV_HALF_WIDTH_V067))continue;
    const raw=riverHitV067(x,y);
    if(!raw||raw.distance>RIVER_NAV_HALF_WIDTH_V067){if(raw)i+=drySamplesV067(raw.distance);continue;}
    touchesRiver=true;
    const c=WATER_CROSSINGS_V067.find(item=>crossingPassageContainsV067(item,x,y));
    if(c)crossing=c;else blocked=true;
  }
  return touchesRiver?{crossing,blocked}:null;
}
// Boolean movement checks need neither a full route report nor repeated tests of
// the exact same segment. Keep the original sampler for route/crossing metadata.
// Kept by a number out of the four ends, in plain rows: the ends are compared whole, so a clash only costs a look.
const WATER_SEGMENT_SLOTS_V1=512,WATER_SEGMENT_ENDS_V1=new Float64Array(WATER_SEGMENT_SLOTS_V1*4).fill(NaN),WATER_SEGMENT_WET_V1=new Uint8Array(WATER_SEGMENT_SLOTS_V1),WATER_SEGMENT_STATS_V1={queries:0,hits:0,samples:0};
function segmentCrossesBlockedWaterV067(ax,ay,bx,by){
  WATER_SEGMENT_STATS_V1.queries++;
  if(!(Number.isFinite(ax)&&Number.isFinite(ay)&&Number.isFinite(bx)&&Number.isFinite(by)))return false;
  // Exact early answer for the common case, a step far from the river: every point
  // of the segment lies within half its length of the middle, so when the middle
  // is farther than that plus the river's half width, no point can be in the water.
  const half=Math.hypot(bx-ax,by-ay)/2;
  if(riverFarV067((ax+bx)/2,(ay+by)/2,RIVER_NAV_HALF_WIDTH_V067+half+1)){WATER_SEGMENT_STATS_V1.far=(WATER_SEGMENT_STATS_V1.far||0)+1;return false;}
  const mid=riverHitV067((ax+bx)/2,(ay+by)/2);
  if(!mid||mid.distance>RIVER_NAV_HALF_WIDTH_V067+half+1){WATER_SEGMENT_STATS_V1.far=(WATER_SEGMENT_STATS_V1.far||0)+1;return false;}
  const slot=((ax*257+ay*8191+bx*31+by*1021)*16|0)&WATER_SEGMENT_SLOTS_V1-1,ends=WATER_SEGMENT_ENDS_V1,at=slot*4;
  if(ends[at]===ax&&ends[at+1]===ay&&ends[at+2]===bx&&ends[at+3]===by){WATER_SEGMENT_STATS_V1.hits++;return WATER_SEGMENT_WET_V1[slot]===1;}
  const distance=Math.hypot(bx-ax,by-ay),samples=Math.max(1,Math.ceil(distance/12));
  let blocked=false;
  for(let i=0;i<=samples;i++){
    const t=i/samples,x=ax+(bx-ax)*t,y=ay+(by-ay)*t;if(riverFarV067(x,y,RIVER_NAV_HALF_WIDTH_V067))continue;
    const raw=riverHitV067(x,y);WATER_SEGMENT_STATS_V1.samples++;if(raw&&raw.distance>RIVER_NAV_HALF_WIDTH_V067){i+=drySamplesV067(raw.distance);continue;}
    if(raw&&!WATER_CROSSINGS_V067.some(c=>crossingPassageContainsV067(c,x,y))){blocked=true;break;}
  }
  ends[at]=ax;ends[at+1]=ay;ends[at+2]=bx;ends[at+3]=by;WATER_SEGMENT_WET_V1[slot]=blocked?1:0;return blocked;
}
window.NRTS?.events?.on?.('game:reset',()=>WATER_SEGMENT_ENDS_V1.fill(NaN));
window.__WATER_SEGMENT_CACHE_V1__=Object.freeze({stats:()=>({...WATER_SEGMENT_STATS_V1,entries:WATER_SEGMENT_ENDS_V1.reduce((n,v,i)=>n+(i%4===0&&v===v?1:0),0),budget:WATER_SEGMENT_SLOTS_V1})});
function crossingDelayV067(c,kind='infantry'){
  if(!c)return 0;
  if(c.type==='ford')return kind==='artillery'?7.5:kind==='cavalry'?3.2:3.8;
  return kind==='artillery'?1.5:kind==='cavalry'?1.0:.8;
}
function crossingSpeedCapV067(kind='infantry',crossing){
  if(!crossing)return Infinity;
  if(crossing.type==='ford')return kind==='artillery'?12:kind==='cavalry'?36:28;
  return kind==='artillery'?18:kind==='cavalry'?52:38;
}
function nearestCrossingV067(x,y,tx,ty,kind='infantry'){
  let best=null;
  for(const c of WATER_CROSSINGS_V067){
    const distance=Math.hypot(c.x-x,c.y-y)+Math.hypot(tx-c.x,ty-c.y);
    const score=distance+crossingDelayV067(c,kind)*42;
    if(!best||score<best.score)best={crossing:c,score};
  }
  return best?.crossing||WATER_CROSSINGS_V067[0];
}
function crossingBankPointV067(c,side){
  const direction=side>=0?1:-1,reach=RIVER_NAV_HALF_WIDTH_V067+58;
  return{x:c.x+Math.cos(c.angle)*reach*direction,y:c.y+Math.sin(c.angle)*reach*direction};
}

// Make the river a true A* barrier. The old building blocker remains authoritative too.
const pathBlockedV066ForV067=pathBlockedV06;
pathBlockedV06=function pathBlockedV067(c){
  if(pathBlockedV066ForV067(c))return true;
  const p=pathCenterV06(c);
  return waterAtV067(p.x,p.y);
};

// Terrain reports water away from designated crossings, while bridges/fords retain their road terrain.
const terrainAtV066ForV067=terrainAtV06;
terrainAtV06=function terrainAtV067(x,y){return waterAtV067(x,y)?'water':terrainAtV066ForV067(x,y);};

const terrainSpeedMultiplierV066ForV067=terrainSpeedMultiplierV06;
terrainSpeedMultiplierV06=function terrainSpeedMultiplierV067(u){
  const c=crossingAtV067(u.x,u.y);
  if(c){
    if(c.type==='ford'){
      if(u.type==='artillery')return .46;
      if(u.type==='cavalry')return .62;
      if(u.type==='worker')return .68;
      return .72;
    }
    if(u.type==='artillery')return .82;
    if(u.type==='cavalry')return .90;
    if(u.type==='worker')return .90;
    return 1;
  }
  if(waterAtV067(u.x,u.y))return .18;
  return terrainSpeedMultiplierV066ForV067(u);
};

// Route-graph Dijkstra now rejects road edges that would cross the river anywhere except a bridge/ford.
roadGraphRouteV066=function roadGraphRouteV067(startNode,goalNode,kind){
  if(!startNode||!goalNode)return null;
  const dist=new Map([[startNode.key,0]]),previous=new Map(),open=new Set([startNode.key]);
  let iterations=0;
  while(open.size&&iterations++<5000){
    let current=null,currentCost=Infinity;
    for(const key of open){const d=dist.get(key)??Infinity;if(d<currentCost){current=key;currentCost=d;}}
    if(current===goalNode.key)break;
    open.delete(current);
    const node=ROAD_GRAPH_V066.get(current);if(!node)continue;
    for(const edge of node.edges){
      const target=ROAD_GRAPH_V066.get(edge.to);if(!target)continue;
      const crossing=segmentWaterCrossingV067(node.x,node.y,target.x,target.y);
      if(crossing?.blocked)continue;
      const travel=edge.distance/Math.max(1,roadSpeedV066(kind,edge.road))+crossingDelayV067(crossing?.crossing,kind);
      const tentative=currentCost+travel;
      if(tentative>=(dist.get(edge.to)??Infinity))continue;
      dist.set(edge.to,tentative);previous.set(edge.to,{from:current,edge,crossing:crossing?.crossing||null});open.add(edge.to);
    }
  }
  if(!dist.has(goalNode.key))return null;
  const steps=[];let key=goalNode.key;
  while(key!==startNode.key){
    const prev=previous.get(key);if(!prev)return null;
    const node=ROAD_GRAPH_V066.get(key);steps.push({x:node.x,y:node.y,road:prev.edge.road,crossing:prev.crossing});key=prev.from;
  }
  steps.reverse();
  return{points:steps.map(s=>({x:s.x,y:s.y})),roads:steps.map(s=>s.road),crossings:steps.map(s=>s.crossing).filter(Boolean),time:dist.get(goalNode.key)};
};

// Include bridge/ford delay in travel-time comparisons so a nearby ford is not always preferred.
const pathStatsV066ForV067=pathStatsV065;
pathStatsV065=function pathStatsV067(start,points,kind='infantry'){
  const stats=pathStatsV066ForV067(start,points,kind),seen=new Set();
  let previous={x:start.x,y:start.y},delay=0;
  for(const p of points||[]){
    const hit=segmentWaterCrossingV067(previous.x,previous.y,p.x,p.y),c=hit?.crossing;
    if(c&&!seen.has(c.id)){seen.add(c.id);delay+=crossingDelayV067(c,kind);}
    previous=p;
  }
  return{...stats,time:stats.time+delay,crossingDelay:delay,crossings:[...seen]};
};

const desiredGroupSpeedV066ForV067=desiredGroupSpeedV064;
desiredGroupSpeedV064=function desiredGroupSpeedV067(reg,march,roadMarch){
  const base=desiredGroupSpeedV066ForV067(reg,march,roadMarch),c=crossingAtV067(march.anchorX,march.anchorY);
  return c?Math.min(base,crossingSpeedCapV067(groupKindV06(reg),c)):base;
};

function routeCrossingsForPathV067(start,path){
  const used=new Map();let previous={x:start.x,y:start.y};
  for(const p of path||[]){
    const hit=segmentWaterCrossingV067(previous.x,previous.y,p.x,p.y);
    if(hit?.crossing)used.set(hit.crossing.id,hit.crossing);
    previous=p;
  }
  return[...used.values()].map(c=>({id:c.id,name:c.name,type:c.type,material:c.material}));
}

const orderGroupPathV066ForV067=orderGroupPathV06;
orderGroupPathV06=function orderGroupPathV067(reg,x,y,formation=reg.formation,finalFacing=null){
  const members=regimentMembers(reg),start=members.length?centroid(members):{x:reg.targetX||x,y:reg.targetY||y};
  orderGroupPathV066ForV067(reg,x,y,formation,finalFacing);
  if(!reg||reg.destroyed)return;
  reg.routeCrossingsV067=routeCrossingsForPathV067(start,reg.path||[]);
};

// Prevent group-anchor corner cutting across the water barrier.
const updateGroupPathsV066ForV067=updateGroupPathsV06;
updateGroupPathsV06=function updateGroupPathsV067(){
  const before=new Map();
  for(const reg of regiments){const m=reg.marchV063;if(m)before.set(reg.id,{x:m.anchorX,y:m.anchorY});}
  updateGroupPathsV066ForV067();
  for(const reg of regiments){
    const old=before.get(reg.id),m=reg.marchV063;if(!old||!m)continue;
    if(segmentCrossesBlockedWaterV067(old.x,old.y,m.anchorX,m.anchorY)){
      m.anchorX=old.x;m.anchorY=old.y;
      if(Number.isFinite(m.speedV064))m.speedV064*=.35;
    }
  }
};

function looseCrossingTargetV067(u,tx,ty){
  const currentSide=bankSideV067(u.x,u.y),targetSide=bankSideV067(tx,ty);
  if(currentSide*targetSide>=0||Math.abs(targetSide)<RIVER_NAV_HALF_WIDTH_V067*.35){u.waterCrossingIdV067=null;return{x:tx,y:ty,detour:false};}
  let crossing=WATER_CROSSINGS_V067.find(c=>c.id===u.waterCrossingIdV067);
  if(!crossing){crossing=nearestCrossingV067(u.x,u.y,tx,ty,u.type==='artillery'?'artillery':u.type==='cavalry'?'cavalry':'infantry');u.waterCrossingIdV067=crossing.id;}
  const entry=crossingBankPointV067(crossing,currentSide),exit=crossingBankPointV067(crossing,targetSide);
  const inPassage=crossingPassageContainsV067(crossing,u.x,u.y);
  if(!inPassage&&Math.hypot(u.x-entry.x,u.y-entry.y)>34)return{x:entry.x,y:entry.y,detour:true,crossing};
  return{x:exit.x,y:exit.y,detour:true,crossing};
}

// Loose soldiers/workers get a simple crossing detour; regiment members trust the formal group path.
const moveTowardV066ForV067=moveToward;
moveToward=function moveTowardV067(u,tx,ty,dt,speed=TYPES[u.type].speed){
  const reg=u.regimentId?getRegiment(u.regimentId):null;
  const target=reg?{x:tx,y:ty,detour:false}:looseCrossingTargetV067(u,tx,ty);
  const ox=u.x,oy=u.y,result=moveTowardV066ForV067(u,target.x,target.y,dt,speed);
  if(segmentCrossesBlockedWaterV067(ox,oy,u.x,u.y)){
    u.x=ox;u.y=oy;u.arrivedAtTarget=false;return false;
  }
  return target.detour?false:result;
};

// Clicking directly in deep water redirects the order to the nearest legal crossing.
const issueMoveWithFacingV066ForV067=issueMoveWithFacingV06;
issueMoveWithFacingV06=function issueMoveWithFacingV067(x,y,finalFacing=null){
  let adjusted=false,crossing=null;
  if(waterAtV067(x,y)){crossing=nearestCrossingV067(x,y,x,y,'infantry');x=crossing.x;y=crossing.y;adjusted=true;}
  issueMoveWithFacingV066ForV067(x,y,finalFacing);
  if(adjusted)statusEl.textContent=`Water blokkeert de positie; order verplaatst naar ${crossing.name}.`;
};

function drawRiverV067(){
  const trace=()=>{ctx.beginPath();ctx.moveTo(RIVER_SMOOTH_POINTS_V296[0].x,RIVER_SMOOTH_POINTS_V296[0].y);for(let i=1;i<RIVER_SMOOTH_POINTS_V296.length;i++)ctx.lineTo(RIVER_SMOOTH_POINTS_V296[i].x,RIVER_SMOOTH_POINTS_V296[i].y);};
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  ctx.strokeStyle='rgba(45,54,47,.55)';ctx.lineWidth=RIVER_VISUAL_WIDTH_V067+16;trace();ctx.stroke();
  ctx.strokeStyle='rgba(70,119,139,.86)';ctx.lineWidth=RIVER_VISUAL_WIDTH_V067;trace();ctx.stroke();
  ctx.strokeStyle='rgba(166,204,207,.33)';ctx.lineWidth=3;ctx.setLineDash([18,24]);trace();ctx.stroke();ctx.restore();
}
function drawCrossingsV067(){
  ctx.save();
  for(const c of WATER_CROSSINGS_V067){
    ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.angle);
    if(c.type==='ford'){
      ctx.fillStyle='rgba(173,151,111,.64)';ctx.beginPath();ctx.ellipse(0,0,c.length*.34,c.width*.28,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='rgba(222,207,164,.62)';ctx.lineWidth=4;ctx.setLineDash([12,10]);ctx.beginPath();ctx.moveTo(-c.length*.38,0);ctx.lineTo(c.length*.38,0);ctx.stroke();
    }else{
      ctx.fillStyle=c.material==='stone'?'rgba(174,164,139,.96)':'rgba(142,104,65,.96)';ctx.fillRect(-c.length*.38,-c.width*.30,c.length*.76,c.width*.60);
      ctx.strokeStyle='rgba(70,58,44,.78)';ctx.lineWidth=4;ctx.strokeRect(-c.length*.38,-c.width*.30,c.length*.76,c.width*.60);
      ctx.strokeStyle='rgba(232,216,177,.34)';ctx.lineWidth=2;
      for(let x=-c.length*.32;x<c.length*.34;x+=22){ctx.beginPath();ctx.moveTo(x,-c.width*.27);ctx.lineTo(x,c.width*.27);ctx.stroke();}
    }
    ctx.restore();
    ctx.fillStyle='rgba(226,219,188,.78)';ctx.font=`${Math.max(9,10/camera.zoom)}px serif`;ctx.textAlign='center';ctx.fillText(c.name,c.x,c.y-38);
  }
  ctx.restore();ctx.textAlign='start';
}

drawTerrain=function drawTerrainV067(){
  ctx.fillStyle=COLORS.grass;ctx.fillRect(0,0,WORLD.width,WORLD.height);
  ctx.strokeStyle=COLORS.grid;ctx.lineWidth=1/camera.zoom;
  for(let x=0;x<WORLD.width;x+=100){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,WORLD.height);ctx.stroke();}
  for(let y=0;y<WORLD.height;y+=100){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(WORLD.width,y);ctx.stroke();}
  ctx.save();
  for(const w of TERRAIN_WOODS){ctx.fillStyle='rgba(37,67,38,.18)';ctx.fillRect(w.x,w.y,w.w,w.h);}
  for(const h of TERRAIN_HILLS){ctx.fillStyle='rgba(171,151,101,.17)';ctx.beginPath();ctx.ellipse(h.x,h.y,h.rx,h.ry,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='rgba(210,193,143,.24)';ctx.lineWidth=8;ctx.beginPath();ctx.ellipse(h.x,h.y,h.rx*.72,h.ry*.72,0,0,Math.PI*2);ctx.stroke();}
  ctx.restore();
  drawRiverV067();
  for(const cls of['track','secondary','chaussee'])for(const road of ROAD_NETWORK_V066)if(road.roadClass===cls)drawRoadPolylineV066(road);
  drawHamletsV066();drawCrossingsV067();
};

const drawMinimapV066ForV067=drawMinimap;
drawMinimap=function drawMinimapV067(){
  drawMinimapV066ForV067();miniCtx.save();miniCtx.lineCap='round';miniCtx.lineJoin='round';
  miniCtx.strokeStyle='rgba(92,151,174,.88)';miniCtx.lineWidth=2.1;
  for(let i=1;i<RIVER_SMOOTH_POINTS_V296.length;i++){
    const a=RIVER_SMOOTH_POINTS_V296[i-1],b=RIVER_SMOOTH_POINTS_V296[i],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
    if(typeof isExploredV06==='function'&&!isExploredV06(mx,my))continue;
    const ma=miniPoint(a.x,a.y),mb=miniPoint(b.x,b.y);miniCtx.beginPath();miniCtx.moveTo(ma.x,ma.y);miniCtx.lineTo(mb.x,mb.y);miniCtx.stroke();
  }
  for(const c of WATER_CROSSINGS_V067){if(typeof isExploredV06==='function'&&!isExploredV06(c.x,c.y))continue;const p=miniPoint(c.x,c.y);miniCtx.fillStyle=c.type==='ford'?'rgba(218,192,137,.95)':'rgba(236,221,177,.95)';miniCtx.fillRect(p.x-1.6,p.y-1.6,3.2,3.2);}
  const viewW=innerWidth/camera.zoom/WORLD.width*minimap.width,viewH=innerHeight/camera.zoom/WORLD.height*minimap.height,c=miniPoint(camera.x,camera.y);
  miniCtx.strokeStyle='#f3df83';miniCtx.lineWidth=1.4;miniCtx.strokeRect(c.x-viewW/2,c.y-viewH/2,viewW,viewH);miniCtx.restore();
};

const resetGameV066ForV067=resetGame;
resetGame=function resetGameV067(){resetGameV066ForV067();statusEl.textContent='v0.6.7: rivierbarrière actief — bruggen en voorden bepalen waar legers kunnen oversteken.';};
