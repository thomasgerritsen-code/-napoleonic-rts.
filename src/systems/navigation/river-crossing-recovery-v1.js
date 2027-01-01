'use strict';
// ---------- Architecture v2.1: local river / crossing stall recovery ----------
// Owns only short-range recovery around rivers, bridges and fords. It never
// replaces the regiment's selected crossing or final route.
(function installRiverCrossingRecoveryV1(global){
  if(!global.NRTS||typeof moveToward!=='function')return;
  const cfg=global.NRTS_CONFIG?.navigation?.bridge||{};
  const unitStallSeconds=Math.max(.7,Number(cfg.unitStallSeconds)||1.15);
  const groupStallSeconds=Math.max(.8,Number(cfg.stallSeconds)||1.35);
  const movementEpsilon=Math.max(.08,Number(cfg.stallMovementEpsilon)||.35);
  const axisProgressEpsilon=Math.max(.35,Number(cfg.axisProgressEpsilon)||1.25);
  const recoveryDuration=.95,nearRadius=560,unitContextRadius=300;
  const unitState=new Map(),groupState=new Map();
  const stats={unitRecoveries:0,groupRecoveries:0,axisStallRecoveries:0,blockedTargetRecoveries:0,blockedSegmentContexts:0,bridgeRecoveries:0,fordRecoveries:0,unsafeRecoveryRejected:0,maxUnitStallSeconds:0,maxGroupStallSeconds:0,maxAxisNoProgressSeconds:0,unitContextRecoveries:0};
  function livingMembers(reg){return reg?regimentMembers(reg).filter(u=>!u.dead):[];}
  // On the deck itself the nearest bank says nothing about the way he is going: past the middle it is
  // the far one, and a gun was sent back and forth over the middle of the bridge without end.
  function crossingUnderWay(reg,c,x,y,goal){
    const q=local(c,x,y);if(Math.abs(q.along)>c.length*.5+10||Math.abs(q.perp)>c.width*.5+6)return null;
    const info=reg?.crossingTrafficV068,side=info?.crossingId===c.id&&info.state!=='clearing'?info.initialSide:goal?-Math.sign(local(c,goal.x,goal.y).along-q.along):0;
    return side?{crossingId:c.id,initialSide:side,entered:true,state:'crossing',forcedColumn:true}:null;
  }
  function inferredInfo(reg,c,x,y,goal){const underWay=crossingUnderWay(reg,c,x,y,goal);if(underWay)return underWay;const final=reg.finalTarget||{x:reg.targetX,y:reg.targetY},side=Math.sign(bankSideV067(x,y)),finalSide=Math.sign(bankSideV067(final?.x??c.x,final?.y??c.y));return{crossingId:c.id,initialSide:side||(finalSide?-finalSide:-1),entered:side&&finalSide?side===finalSide:false,state:'approach',forcedColumn:true};}
  function activeCrossing(reg){
    const info=reg?.crossingTrafficV068;if(info?.forcedColumn&&['approach','crossing','clearing'].includes(info.state)){const c=WATER_CROSSINGS_V067.find(x=>x.id===info.crossingId);if(c)return{c,info};}
    const members=livingMembers(reg);if(!members.length)return null;const center=centroid(members),cleared=reg?.crossingClearedV068 instanceof Set?reg.crossingClearedV068:new Set();let best=null;
    for(const route of reg?.routeCrossingsV067||[]){if(!route?.id||cleared.has(route.id))continue;const c=WATER_CROSSINGS_V067.find(x=>x.id===route.id);if(!c)continue;const d=Math.hypot(center.x-c.x,center.y-c.y);if(d<=nearRadius&&(!best||d<best.d))best={c,d};}
    return best?{c:best.c,info:inferredInfo(reg,best.c,center.x,center.y)}:null;
  }
  function blockedTargetCrossingContext(reg,u){
    if(!Number.isFinite(u?.targetX)||!Number.isFinite(u?.targetY))return null;
    if(!segmentCrossesBlockedWaterV067(u.x,u.y,u.targetX,u.targetY))return null;
    const hit=typeof segmentWaterCrossingV067==='function'?segmentWaterCrossingV067(u.x,u.y,u.targetX,u.targetY):null;
    if(hit?.crossing){stats.blockedSegmentContexts++;return{c:hit.crossing,info:inferredInfo(reg,hit.crossing,u.x,u.y,{x:u.targetX,y:u.targetY}),blockedSegment:true};}
    const mx=(u.x+u.targetX)*.5,my=(u.y+u.targetY)*.5;let best=null;
    for(const c of WATER_CROSSINGS_V067){const d=Math.hypot(mx-c.x,my-c.y);if(!best||d<best.d)best={c,d};}
    if(best?.c&&best.d<=nearRadius){stats.blockedSegmentContexts++;return{c:best.c,info:inferredInfo(reg,best.c,u.x,u.y,{x:u.targetX,y:u.targetY}),blockedSegment:true,fallback:true};}
    return null;
  }
  function unitCrossingContext(reg,u,prior,groupContext){
    const blocked=blockedTargetCrossingContext(reg,u);if(blocked)return blocked;
    if(groupContext&&Math.hypot(u.x-groupContext.c.x,u.y-groupContext.c.y)<=nearRadius)return groupContext;
    if(prior?.crossingId){const remembered=WATER_CROSSINGS_V067.find(c=>c.id===prior.crossingId);if(remembered&&Math.hypot(u.x-remembered.x,u.y-remembered.y)<=nearRadius)return{c:remembered,info:inferredInfo(reg,remembered,u.x,u.y),remembered:true};}
    let best=null,bestD=Infinity;for(let i=0;i<WATER_CROSSINGS_V067.length;i++){const c=WATER_CROSSINGS_V067[i],dx=u.x-c.x,dy=u.y-c.y;if(dx>unitContextRadius||dx<-unitContextRadius||dy>unitContextRadius||dy<-unitContextRadius)continue;const d=Math.hypot(dx,dy);if(d<=unitContextRadius&&(!best||d<bestD)){best=c;bestD=d;}}return best?{c:best,info:inferredInfo(reg,best,u.x,u.y),inferred:true}:null;
  }
  function local(c,x,y){return typeof crossingLocalV068==='function'?crossingLocalV068(c,x,y):crossingLocalArchitectureV2(c,x,y);}
  function point(c,along,perp=0){return typeof crossingPointV068==='function'?crossingPointV068(c,along,perp):crossingPointArchitectureV2(c,along,perp);}
  function passageHalfWidth(c){return Math.max(8,c.width*.5-5);}
  function forwardProgress(c,info,x,y){const q=local(c,x,y),direction=info?.initialSide>0?-1:1;return q.along*direction;}
  function groupProgressPoint(reg,center){const march=reg?.marchV063;return march?.v064&&Number.isFinite(march.anchorX)&&Number.isFinite(march.anchorY)?{x:march.anchorX,y:march.anchorY}:center;}
  function safeRecoveryTarget(c,initialSide,x,y,entered=false){const q=local(c,x,y),direction=initialSide>0?-1:1,lateralLimit=passageHalfWidth(c),centered=Math.max(-lateralLimit*.45,Math.min(lateralLimit*.45,q.perp));const approachEdge=c.length*.5+20,portal=Math.max(20,c.length*.5-14);let along=q.along;if(Math.abs(q.perp)>lateralLimit){along+=direction*22;return point(c,along,0);}const progress=q.along*direction;if(!entered&&progress<-portal+3)along=direction*-portal;else if(progress<portal-3)along+=direction*34;else along=Math.max(-approachEdge,Math.min(approachEdge,along+direction*42));return point(c,along,centered);}
  function targetIsSafe(u,target){return!!target&&Number.isFinite(target.x)&&Number.isFinite(target.y)&&!waterAtV067(target.x,target.y)&&!segmentCrossesBlockedWaterV067(u.x,u.y,target.x,target.y);}
  function assignUnitRecovery(u,c,info,reason,unitOwned=false){const target=safeRecoveryTarget(c,info.initialSide,u.x,u.y,!!info.entered);if(!targetIsSafe(u,target)){const q=local(c,u.x,u.y),centered=point(c,q.along,0);if(!targetIsSafe(u,centered)){stats.unsafeRecoveryRejected++;return false;}u.riverCrossingRecoveryV1={x:centered.x,y:centered.y,crossingId:c.id,until:elapsed+recoveryDuration,reason};}else u.riverCrossingRecoveryV1={x:target.x,y:target.y,crossingId:c.id,until:elapsed+recoveryDuration,reason};u.localAvoidanceV2=null;u.arrivedAtTarget=false;stats.unitRecoveries++;if(unitOwned)stats.unitContextRecoveries++;if(reason==='blocked-target')stats.blockedTargetRecoveries++;if(c.type==='ford')stats.fordRecoveries++;else stats.bridgeRecoveries++;return true;}
  function recoverGroupAnchor(reg,c,info,reason='group-stall'){const march=reg?.marchV063;if(!march?.v064||!Array.isArray(reg.path))return false;if(global.__DRY_ROUTE_V1__?.beside(reg,c,info)){stats.groupRecoveries++;return true;}const target=safeRecoveryTarget(c,info.initialSide,march.anchorX,march.anchorY,!!info.entered),previous={x:march.anchorX,y:march.anchorY};if(segmentCrossesBlockedWaterV067(previous.x,previous.y,target.x,target.y)||waterAtV067(target.x,target.y)){stats.unsafeRecoveryRejected++;return false;}const remaining=reg.path.slice(Math.max(0,reg.pathIndex||0));reg.path=[target,...remaining.filter((p,i)=>i>0||Math.hypot(p.x-target.x,p.y-target.y)>2)];reg.pathIndex=0;march.marchFacing=Math.atan2(target.y-march.anchorY,target.x-march.anchorX);march.speedV064=Math.max(12,Math.min(Number(march.speedV064)||12,crossingSpeedCapV067(groupKindV06(reg),c)));if(!reg.navigationV2)reg.navigationV2={};reg.navigationV2.bridgeLastRecoveryAt=elapsed;reg.navigationV2.bridgeStallSeconds=0;reg.navigationV2.bridgeRecoveryReason=reason;stats.groupRecoveries++;if(reason==='axis-stall')stats.axisStallRecoveries++;if(c.type==='ford')stats.fordRecoveries++;else stats.bridgeRecoveries++;return true;}
  function sampleRegiment(reg,dt){
    if(!reg||reg.destroyed)return;const members=livingMembers(reg);if(!members.length)return;const center=centroid(members),groupContext=activeCrossing(reg);
    // A regiment ordered to wait in a bridge queue has no forward-axis movement
    // by design. Do not add recovery waypoints or preserve its old stall timer.
    const queueHold=!!(reg.crossingTrafficV068?.forcedColumn&&
      ['queued','waiting'].includes(reg.crossingTrafficV068.state));
    if(queueHold)groupState.delete(reg.id);
    if(groupContext&&!queueHold){
      const{c,info}=groupContext,progressPoint=groupProgressPoint(reg,center),progress=forwardProgress(c,info,progressPoint.x,progressPoint.y);let gs=groupState.get(reg.id);
      if(!gs||gs.crossingId!==c.id){gs={crossingId:c.id,x:progressPoint.x,y:progressPoint.y,stall:0,lastRecovery:-999,maxProgress:progress,lastProgressAt:elapsed};groupState.set(reg.id,gs);}
      else{
        const moved=Math.hypot(progressPoint.x-gs.x,progressPoint.y-gs.y);gs.x=progressPoint.x;gs.y=progressPoint.y;
        if(progress>gs.maxProgress+axisProgressEpsilon){gs.maxProgress=progress;gs.lastProgressAt=elapsed;gs.stall=0;}
        else gs.stall=elapsed-gs.lastProgressAt;
        stats.maxGroupStallSeconds=Math.max(stats.maxGroupStallSeconds,gs.stall);stats.maxAxisNoProgressSeconds=Math.max(stats.maxAxisNoProgressSeconds,gs.stall);
        const movingDemand=info.state!=='clearing'&&reg.marchV063?.v064&&((reg.path?.length||0)>0||!reg.marchV063?.arrived);
        const lateralJitterWithoutProgress=moved>movementEpsilon&&gs.stall>=groupStallSeconds;
        if(movingDemand&&gs.stall>=groupStallSeconds&&elapsed-gs.lastRecovery>.65){if(recoverGroupAnchor(reg,c,info,'axis-stall')){const recoveredPoint=groupProgressPoint(reg,center);gs.lastRecovery=elapsed;gs.lastProgressAt=elapsed;gs.maxProgress=forwardProgress(c,info,recoveredPoint.x,recoveredPoint.y);gs.x=recoveredPoint.x;gs.y=recoveredPoint.y;}gs.stall=0;}
        else if(!movingDemand&&!lateralJitterWithoutProgress)gs.stall=0;
      }
    }else groupState.delete(reg.id);
    for(const u of members){
      const hasTarget=Number.isFinite(u.targetX)&&Number.isFinite(u.targetY),targetDistance=hasTarget?Math.hypot(u.targetX-u.x,u.targetY-u.y):0;
      const targetBlocked=hasTarget&&segmentCrossesBlockedWaterV067(u.x,u.y,u.targetX,u.targetY),prior=unitState.get(u.id),context=unitCrossingContext(reg,u,prior,groupContext);if(!context){unitState.delete(u.id);continue;}const{c,info}=context;let s=prior;
      if(!s||s.crossingId!==c.id){s={crossingId:c.id,x:u.x,y:u.y,stall:0,lastRecovery:-999};unitState.set(u.id,s);}else{const moved=Math.hypot(u.x-s.x,u.y-s.y);s.x=u.x;s.y=u.y;s.stall=moved<=movementEpsilon?s.stall+dt:0;stats.maxUnitStallSeconds=Math.max(stats.maxUnitStallSeconds,s.stall);}
      const behindAnchor=Math.hypot(u.x-center.x,u.y-center.y)>48,movementDemand=targetDistance>14&&!u.arrivedAtTarget,stalledNearCrossing=!queueHold&&movementDemand&&behindAnchor&&s.stall>=unitStallSeconds;
      if((targetBlocked||stalledNearCrossing)&&elapsed-s.lastRecovery>.55){if(assignUnitRecovery(u,c,info,targetBlocked?'blocked-target':'stalled-follower',!groupContext))s.lastRecovery=elapsed;s.stall=0;}
      if(!movementDemand&&!targetBlocked&&s.stall>unitStallSeconds)s.stall=0;
    }
  }
  const previousMoveToward=moveToward;
  moveToward=function moveTowardWithRiverCrossingRecoveryV1(u,tx,ty,dt,speed=TYPES[u.type].speed){const r=u?.riverCrossingRecoveryV1;if(r&&elapsed<=r.until){const d=Math.hypot(u.x-r.x,u.y-r.y);if(d>5){u.arrivedAtTarget=false;return previousMoveToward(u,r.x,r.y,dt,speed);}u.riverCrossingRecoveryV1=null;}else if(r)u.riverCrossingRecoveryV1=null;return previousMoveToward(u,tx,ty,dt,speed);};
  const previousUpdate=update;update=function updateWithRiverCrossingRecoveryV1(dt){if(dt>0&&!gameOver)for(const reg of regiments)sampleRegiment(reg,dt);previousUpdate(dt);};
  const api=Object.freeze({version:'river-crossing-recovery-v1.5',localOnly:true,preservesSelectedCrossing:true,unitRecovery:true,laggingUnitContext:true,blockedSegmentContext:true,movementDemandGuard:true,groupAnchorRecovery:true,axisProgressRecovery:true,stats:()=>({...stats,trackedUnits:unitState.size,trackedGroups:groupState.size})});global.__RIVER_CROSSING_RECOVERY_V1__=api;
  if(global.NRTS.subsystems.has('river-crossing-recovery'))global.NRTS.services?.provide?.('river-crossing-recovery','src/systems/navigation/river-crossing-recovery-v1.js',api,{generation:27,legacyBridge:false});else global.NRTS.subsystems.register('river-crossing-recovery',api,{phase:'architecture-v2.1',legacyBridge:false,responsibility:'recover stalled battalions and lagging followers locally around rivers, bridges and fords using cumulative forward-axis anchor progress so lateral bridge-mouth jitter cannot mask a deadlock'});
})(window);
