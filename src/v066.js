'use strict';
// ---------- Napoleonic RTS v0.6.6: historically inspired road network ----------

const V066_VERSION = '0.6.6';
document.title = `Napoleonic RTS v${V066_VERSION}`;
const v066VersionBadge = document.querySelector('.version');
if (v066VersionBadge) v066VersionBadge.textContent = `v${V066_VERSION}`;

// v282: transform historic river/roads together; no unconnected bridge mouths.
const STRATEGIC_LATITUDES_V282=Object.freeze([
  [0,0],[900,900],[1065,1430],[1280,1920],[1700,2540],
  [3050,3050],[4580,4580],[5000,5000]
]);
function strategicLatitudeV282(y){
  const p=STRATEGIC_LATITUDES_V282;
  for(let i=1;i<p.length;i++){
    if(y>p[i][0])continue;
    const [ax,ay]=p[i-1], [bx,by]=p[i];
    return ay+(by-ay)*(y-ax)/Math.max(1,bx-ax);
  }
  return p[p.length-1][1]+(y-p[p.length-1][0]);
}
const ROAD_NETWORK_V066 = globalThis.__BATTLE_MAP__ ? Object.freeze(globalThis.__BATTLE_MAP__.roads.map(r => Object.freeze({ ...r, points:Object.freeze(r.points.map(([x,y])=>Object.freeze({x,y}))) }))) : Object.freeze([
  { id:'grande-chaussee', name:'Grande Chaussée', roadClass:'chaussee', width:78, points:[[70,930],[420,915],[700,900],[1050,895],[1350,900],[1620,895],[1900,890],[2200,895],[2500,900],[2820,895],[3150,900],[3450,920],[3740,955]] },
  { id:'route-du-nord', name:'Route du Nord', roadClass:'chaussee', width:66, points:[[1910,55],[1885,300],[1875,540],[1885,720],[1900,890],[1930,1120],[1980,1390],[2040,1640],[2110,1900],[2180,2160]] },
  { id:'route-sud-ouest', name:'Route du Sud-Ouest', roadClass:'chaussee', width:60, points:[[180,2040],[410,1840],[650,1650],[900,1510],[1160,1430],[1390,1360],[1600,1240],[1760,1080],[1900,890]] },
  { id:'route-nord-est', name:'Route du Nord-Est', roadClass:'chaussee', width:60, points:[[1900,890],[2140,775],[2390,665],[2640,565],[2920,470],[3220,360],[3500,270],[3760,205]] },
  { id:'chemin-de-la-crete-ouest', name:'Chemin de la Crête Ouest', roadClass:'secondary', width:48, points:[[120,1165],[390,1145],[690,1125],[990,1105],[1260,1085],[1510,1065],[1760,1045],[1850,980],[1900,890]] },
  { id:'chemin-de-la-crete-est', name:'Chemin de la Crête Est', roadClass:'secondary', width:48, points:[[1900,890],[2070,990],[2320,1040],[2600,1070],[2890,1090],[3170,1120],[3450,1160],[3720,1210]] },
  { id:'chemin-du-bois', name:'Chemin du Bois', roadClass:'secondary', width:44, points:[[700,900],[620,790],[560,665],[545,545],[590,430],[690,330],[830,250]] },
  { id:'chemin-des-fermes-est', name:'Chemin des Fermes Est', roadClass:'secondary', width:44, points:[[2820,895],[2910,1040],[3000,1210],[3110,1390],[3240,1580],[3410,1750],[3630,1920],[3780,2020]] },
  { id:'chemin-des-fermes-sud', name:'Chemin des Fermes Sud', roadClass:'secondary', width:42, points:[[650,1650],[930,1680],[1220,1690],[1510,1710],[1780,1690],[2040,1640],[2300,1650],[2580,1660],[2870,1640],[3240,1580]] },
  { id:'voie-du-moulin', name:'Voie du Moulin', roadClass:'track', width:26, points:[[390,1145],[330,1320],[350,1490],[470,1640],[650,1650]] },
  { id:'voie-de-la-ferme', name:'Voie de la Ferme', roadClass:'track', width:26, points:[[1260,1085],[1170,920],[1090,760],[1000,620],[890,520]] },
  { id:'voie-du-verger', name:'Voie du Verger', roadClass:'track', width:24, points:[[2320,1040],[2440,1210],[2500,1390],[2520,1540],[2580,1660]] },
  { id:'voie-de-la-lisiere', name:'Voie de la Lisière', roadClass:'track', width:24, points:[[2390,665],[2530,790],[2650,900],[2760,1010],[2890,1090]] },
  // v281: an entirely new southern theatre, not merely an empty map boundary.
  // The new crossings are more than 1,000 units apart, with long, sparse roads.
  { id:'route-de-grands-bois', name:'Route des Grands Bois', roadClass:'chaussee', width:66, points:[[650,1650],[780,2000],[1030,2430],[1450,2810],[1690,3040],[1900,3050],[2300,3050],[2750,2930],[3360,2710],[4110,2450],[4870,2200]] },
  { id:'chaussee-du-sud', name:'Chaussée du Sud', roadClass:'chaussee', width:68, points:[[180,4580],[750,4520],[1320,4540],[1920,4565],[2250,4580],[2930,4590],[3650,4540],[4400,4440],[5220,4310],[6200,4210],[7390,4000]] },
  { id:'route-de-la-vallee-ouest', name:'Route de la Vallée Ouest', roadClass:'secondary', width:44, points:[[1030,2430],[850,3000],[800,3550],[750,4100],[750,4520]] },
  { id:'route-de-la-colline-sud', name:'Route de la Colline Sud', roadClass:'secondary', width:46, points:[[2300,3050],[2750,3420],[2960,3850],[3100,4200],[2930,4590]] },
  { id:'route-de-l-est-lointain', name:'Route de l’Est Lointain', roadClass:'secondary', width:48, points:[[3780,2020],[4110,2450],[4400,2950],[5000,3350],[5750,3700],[6200,4210]] }
].map(r => Object.freeze({ ...r, points:Object.freeze(r.points.map(([x,y])=>Object.freeze({x,y:strategicLatitudeV282(y)}))) })));

// Guns need a road most of all: on the open map they roll along it as much faster as the men march.
const GUNS_ON_ROAD_V1 = window.NRTS_CONFIG?.movement?.gunsOnRoad || { chaussee:30, secondary:26, track:22 };
const ROAD_CLASS_SPEEDS_V066 = Object.freeze({
  chaussee: Object.freeze({ infantry:56, cavalry:90, artillery:GUNS_ON_ROAD_V1.chaussee }),
  secondary: Object.freeze({ infantry:49, cavalry:80, artillery:GUNS_ON_ROAD_V1.secondary }),
  track: Object.freeze({ infantry:42, cavalry:70, artillery:GUNS_ON_ROAD_V1.track })
});
const ROAD_CLASS_PRIORITY_V066 = Object.freeze({ chaussee:3, secondary:2, track:1 });
const ROAD_HAMLETS_V066 = globalThis.__BATTLE_MAP__ ? globalThis.__BATTLE_MAP__.villages : Object.freeze([
  {name:'Les Quatre Chemins',x:1900,y:890},{name:'St.-Martin',x:700,y:900},{name:'La Croix',x:2820,y:895},
  {name:'Bois-Hameau',x:590,y:430},{name:'Ferme du Sud',x:650,y:1650},{name:'Ferme de l’Est',x:3240,y:1580},
  {name:'Les Grands Bois',x:1450,y:2810},{name:'Pont du Sud',x:3650,y:4540},
  {name:'La Colline',x:2960,y:3850},{name:'Camp de l’Est',x:5000,y:3350}
].map(h=>Object.freeze({...h,y:strategicLatitudeV282(h.y)})));

function clampV066(v,min,max){return Math.max(min,Math.min(max,v));}
function closestPointOnSegmentV066(px,py,a,b){const vx=b.x-a.x,vy=b.y-a.y,len2=vx*vx+vy*vy;if(len2<=.0001)return{x:a.x,y:a.y,t:0,distance:Math.hypot(px-a.x,py-a.y)};const t=clampV066(((px-a.x)*vx+(py-a.y)*vy)/len2,0,1),x=a.x+vx*t,y=a.y+vy*t;return{x,y,t,distance:Math.hypot(px-x,py-y)};}
function roadNetworkAtV066(x,y){let best=null;for(const road of ROAD_NETWORK_V066){for(let i=1;i<road.points.length;i++){const hit=closestPointOnSegmentV066(x,y,road.points[i-1],road.points[i]);if(hit.distance>road.width/2)continue;const priority=ROAD_CLASS_PRIORITY_V066[road.roadClass]||0,score=hit.distance/Math.max(1,road.width/2)-priority*.08;if(!best||score<best.score)best={...hit,road,segmentIndex:i-1,score};}}return best;}
function roadSpeedV066(kind,roadOrClass){const roadClass=typeof roadOrClass==='string'?roadOrClass:roadOrClass?.roadClass,speeds=ROAD_CLASS_SPEEDS_V066[roadClass]||ROAD_CLASS_SPEEDS_V066.secondary;if(kind==='cavalry')return speeds.cavalry;if(kind==='artillery')return speeds.artillery;return speeds.infantry;}
function nearestStrategicRoadPointV066(point,kind='infantry'){const already=roadNetworkAtV066(point.x,point.y);if(already)return{x:point.x,y:point.y,road:already.road,distance:0};let best=null;for(const road of ROAD_NETWORK_V066){if(road.roadClass==='track')continue;const speed=roadSpeedV066(kind,road);for(let i=1;i<road.points.length;i++){const hit=closestPointOnSegmentV066(point.x,point.y,road.points[i-1],road.points[i]),score=hit.distance/Math.max(1,speed);if(!best||score<best.score)best={x:hit.x,y:hit.y,road,distance:hit.distance,score};}}return best||{x:point.x,y:point.y,road:null,distance:0};}
// Most of the land has neither wood nor hill near: a coarse grid knows where that is so, and the lists
// are gone through only elsewhere. Made anew when a wood or hill was added.
const plainGroundV066={woods:-1,hills:-1,cols:0,rows:0,cells:null};
function plainGroundAtV066(x,y){
  const g=plainGroundV066;
  if(g.woods!==TERRAIN_WOODS.length||g.hills!==TERRAIN_HILLS.length){
    g.woods=TERRAIN_WOODS.length;g.hills=TERRAIN_HILLS.length;g.cols=Math.ceil(WORLD.width/100);g.rows=Math.ceil(WORLD.height/100);g.cells=new Uint8Array(g.cols*g.rows).fill(1);
    const mark=(x0,y0,x1,y1)=>{for(let j=Math.max(0,Math.floor(y0/100-.01));j<=Math.min(g.rows-1,Math.floor(y1/100+.01));j++)for(let i=Math.max(0,Math.floor(x0/100-.01));i<=Math.min(g.cols-1,Math.floor(x1/100+.01));i++)g.cells[j*g.cols+i]=0;};
    for(const w of TERRAIN_WOODS)mark(w.x,w.y,w.x+w.w,w.y+w.h);
    for(const h of TERRAIN_HILLS)mark(h.x-h.rx,h.y-h.ry,h.x+h.rx,h.y+h.ry);
  }
  const i=Math.floor(x/100),j=Math.floor(y/100);
  return i>=0&&j>=0&&i<g.cols&&j<g.rows&&g.cells[j*g.cols+i]===1;
}
function fieldSpeedFactorV066(x,y,kind){if(plainGroundAtV066(x,y))return 1;if(TERRAIN_WOODS.some(w=>pointInRectV06(x,y,w))){if(kind==='cavalry')return .66;if(kind==='artillery')return .70;return .88;}if(TERRAIN_HILLS.some(h=>pointInEllipseV06(x,y,h)))return kind==='artillery'?.80:.90;return 1;}

terrainAtV06=function terrainAtV066(x,y){if(roadNetworkAtV066(x,y))return'road';if(plainGroundAtV066(x,y))return'open';if(TERRAIN_HILLS.some(h=>pointInEllipseV06(x,y,h)))return'hill';if(TERRAIN_WOODS.some(w=>pointInRectV06(x,y,w)))return'woods';return'open';};
roadAtV064=function roadAtV066(x,y){return Boolean(roadNetworkAtV066(x,y));};
terrainSpeedMultiplierV06=function terrainSpeedMultiplierV066(u){const road=roadNetworkAtV066(u.x,u.y)?.road;if(road){const q=window.NRTS_CONFIG?.movement?.roadMultipliers||{chaussee:1.24,secondary:1.13,track:1.05};return q[road.roadClass]||q.track;}if(TERRAIN_WOODS.some(w=>pointInRectV06(u.x,u.y,w))){if(u.type==='cavalry')return .66;if(u.type==='artillery')return .70;if(u.type==='worker')return .94;return .88;}if(TERRAIN_HILLS.some(h=>pointInEllipseV06(u.x,u.y,h)))return u.type==='artillery'?.80:.90;return 1;};

pathStatsV065=function pathStatsV066(start,points,kind='infantry'){const fieldSpeed=groupTravelSpeedsV065(kind).field;let previous={x:start.x,y:start.y},distance=0,roadDistance=0,time=0;const roadNames=new Set(),classDistance={chaussee:0,secondary:0,track:0};for(const p of points){const dx=p.x-previous.x,dy=p.y-previous.y,segment=Math.hypot(dx,dy);if(segment<.001){previous=p;continue;}const samples=Math.max(1,Math.ceil(segment/32)),sampleDistance=segment/samples;for(let i=0;i<samples;i++){const t=(i+.5)/samples,sx=previous.x+dx*t,sy=previous.y+dy*t,hit=roadNetworkAtV066(sx,sy);distance+=sampleDistance;if(hit){roadDistance+=sampleDistance;roadNames.add(hit.road.name);classDistance[hit.road.roadClass]=(classDistance[hit.road.roadClass]||0)+sampleDistance;time+=sampleDistance/roadSpeedV066(kind,hit.road);}else time+=sampleDistance/Math.max(1,fieldSpeed*fieldSpeedFactorV066(sx,sy,kind));}previous=p;}return{distance,roadDistance,roadShare:distance?roadDistance/distance:0,time,roadNames:[...roadNames],classDistance};};
roadAccessPointV065=function roadAccessPointV066(point){const a=nearestStrategicRoadPointV066(point,planningGroupKindV065||'infantry');return{x:a.x,y:a.y};};
desiredGroupSpeedV064=function desiredGroupSpeedV066(reg,march,roadMarch){const members=regimentMembers(reg);if(!members.length)return 0;const kind=groupKindV06(reg),hit=roadNetworkAtV066(march.anchorX,march.anchorY);let base=hit?roadSpeedV066(kind,hit.road):groupTravelSpeedsV065(kind).field*fieldSpeedFactorV066(march.anchorX,march.anchorY,kind),meanError=0;for(const u of members)meanError+=Math.hypot(u.x-u.targetX,u.y-u.targetY);meanError/=members.length;return base*clampV064(1-Math.max(0,meanError-18)/170,.58,1);};

function roadsUsedByPathV066(path){const result=new Map();if(!path?.length)return[];for(const p of path){const hit=roadNetworkAtV066(p.x,p.y);if(hit)result.set(hit.road.id,hit.road);}return[...result.values()].map(r=>({id:r.id,name:r.name,roadClass:r.roadClass}));}
const orderGroupPathV065ForV066=orderGroupPathV06;orderGroupPathV06=function orderGroupPathV066(reg,x,y,formation=reg.formation,finalFacing=null){orderGroupPathV065ForV066(reg,x,y,formation,finalFacing);if(!reg||reg.destroyed)return;reg.routeRoadsV066=roadsUsedByPathV066(reg.path);};
const issueMoveWithFacingV065ForV066=issueMoveWithFacingV06;issueMoveWithFacingV06=function issueMoveWithFacingV066(x,y,finalFacing=null){issueMoveWithFacingV065ForV066(x,y,finalFacing);const groups=selectedRegiments();if(!groups.length)return;const names=[...new Set(groups.flatMap(r=>(r.routeRoadsV066||[]).map(x=>x.name)))];if(names.length>1)statusEl.textContent=`Marsroute gebruikt ${names.slice(0,3).join(' → ')}${names.length>3?'…':''}.`;else if(names.length===1)statusEl.textContent=`Marsroute volgt ${names[0]}.`;};

function drawRoadPolylineV066(road){const pts=road.points;if(pts.length<2)return;const trace=()=>{ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i].x,pts[i].y);};ctx.save();ctx.lineCap='round';ctx.lineJoin='round';if(road.roadClass==='chaussee'){ctx.strokeStyle='rgba(75,64,48,.58)';ctx.lineWidth=road.width+12;trace();ctx.stroke();ctx.strokeStyle='rgba(196,181,145,.92)';ctx.lineWidth=road.width;trace();ctx.stroke();ctx.strokeStyle='rgba(235,222,186,.28)';ctx.lineWidth=2;ctx.setLineDash([22,18]);trace();ctx.stroke();}else if(road.roadClass==='secondary'){ctx.strokeStyle='rgba(89,70,48,.48)';ctx.lineWidth=road.width+7;trace();ctx.stroke();ctx.strokeStyle='rgba(170,143,100,.80)';ctx.lineWidth=road.width;trace();ctx.stroke();ctx.strokeStyle='rgba(112,84,55,.22)';ctx.lineWidth=3;ctx.setLineDash([30,22]);trace();ctx.stroke();}else{ctx.strokeStyle='rgba(118,84,52,.58)';ctx.lineWidth=road.width;ctx.setLineDash([24,10]);trace();ctx.stroke();ctx.strokeStyle='rgba(202,167,112,.30)';ctx.lineWidth=Math.max(2,road.width*.28);ctx.setLineDash([18,16]);trace();ctx.stroke();}ctx.restore();}
function drawHamletsV066(){ctx.save();for(const h of ROAD_HAMLETS_V066){ctx.fillStyle='rgba(92,70,48,.80)';ctx.fillRect(h.x-17,h.y-13,12,10);ctx.fillRect(h.x+4,h.y-9,14,11);ctx.fillRect(h.x-3,h.y+5,11,9);ctx.fillStyle='rgba(226,210,170,.62)';ctx.font=`${Math.max(9,11/camera.zoom)}px serif`;ctx.textAlign='center';ctx.fillText(h.name,h.x,h.y-22);}ctx.restore();ctx.textAlign='start';}
drawTerrain=function drawTerrainV066(){ctx.fillStyle=COLORS.grass;ctx.fillRect(0,0,WORLD.width,WORLD.height);ctx.strokeStyle=COLORS.grid;ctx.lineWidth=1/camera.zoom;for(let x=0;x<WORLD.width;x+=100){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,WORLD.height);ctx.stroke();}for(let y=0;y<WORLD.height;y+=100){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(WORLD.width,y);ctx.stroke();}ctx.save();for(const w of TERRAIN_WOODS){ctx.fillStyle='rgba(37,67,38,.18)';ctx.fillRect(w.x,w.y,w.w,w.h);}for(const h of TERRAIN_HILLS){ctx.fillStyle='rgba(171,151,101,.17)';ctx.beginPath();ctx.ellipse(h.x,h.y,h.rx,h.ry,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='rgba(210,193,143,.24)';ctx.lineWidth=8;ctx.beginPath();ctx.ellipse(h.x,h.y,h.rx*.72,h.ry*.72,0,0,Math.PI*2);ctx.stroke();}ctx.restore();for(const cls of['track','secondary','chaussee'])for(const road of ROAD_NETWORK_V066)if(road.roadClass===cls)drawRoadPolylineV066(road);drawHamletsV066();};
const drawMinimapV065ForV066=drawMinimap;drawMinimap=function drawMinimapV066(){drawMinimapV065ForV066();miniCtx.save();miniCtx.lineCap='round';miniCtx.lineJoin='round';for(const road of ROAD_NETWORK_V066){miniCtx.strokeStyle=road.roadClass==='chaussee'?'rgba(224,207,163,.72)':road.roadClass==='secondary'?'rgba(188,153,103,.55)':'rgba(159,118,73,.42)';miniCtx.lineWidth=road.roadClass==='chaussee'?1.7:road.roadClass==='secondary'?1.1:.7;for(let i=1;i<road.points.length;i++){const a=road.points[i-1],b=road.points[i],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;if(typeof isExploredV06==='function'&&!isExploredV06(mx,my))continue;const ma=miniPoint(a.x,a.y),mb=miniPoint(b.x,b.y);miniCtx.beginPath();miniCtx.moveTo(ma.x,ma.y);miniCtx.lineTo(mb.x,mb.y);miniCtx.stroke();}}const viewW=innerWidth/camera.zoom/WORLD.width*minimap.width,viewH=innerHeight/camera.zoom/WORLD.height*minimap.height,c=miniPoint(camera.x,camera.y);miniCtx.strokeStyle='#f3df83';miniCtx.lineWidth=1.4;miniCtx.strokeRect(c.x-viewW/2,c.y-viewH/2,viewW,viewH);miniCtx.restore();};

const resetGameV065ForV066=resetGame;resetGame=function resetGameV066(){resetGameV065ForV066();statusEl.textContent='v0.6.6: Napoleontisch wegenstelsel met chaussées, lokale wegen, kruispunten en karrensporen.';};
