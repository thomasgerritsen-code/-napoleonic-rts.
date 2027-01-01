'use strict';
// ---------- v1.3.2: moving formation cohesion + friendly regiment passing ----------
(function installFormationTrafficV1(global){
  const nrts=global.NRTS;
  if(!nrts)throw new Error('NRTS runtime must load before formation traffic.');

  const stats={passingPairs:0,bridgePriorityYields:0,cohesionSlowdowns:0,overlapCorrections:0,lanes:0};
  const PASS_TTL=.72;
  const passOffsets=new WeakMap();
  // A deployed gun (about a ton and a half) is not shoved aside by passing men:
  // they step round it. Shoving it kept the battery limbering up, never firing.
  // On the open map a gun whose drive is over stands like a rock: a nudge made it
  // count as moving, and so the crew of the battery beside it kept shoving it along.
  const heavyGuns=!!window.NRTS_CONFIG?.troopPhysics;
  const anchored=x=>(x.type==='worker'&&x.resourceExhaustedStop)||(x.type==='artillery'&&(!x.batteryMovingV061||(heavyGuns&&!regFor(x)?.path)));

  function regFor(u){return u?.regimentId?getRegiment(u.regimentId):null;}
  function bridgeInfo(reg){
    const info=reg?.crossingTrafficV068;
    return info?.forcedColumn?info:null;
  }
  function bridgeRank(info){
    if(!info)return 0;
    if(info.state==='crossing')return 5;
    if(info.state==='clearing')return 4;
    if(info.state==='approach')return 3;
    if(info.state==='waiting')return 2;
    if(info.state==='queued')return 1;
    return 0;
  }
  function regDirection(reg){
    const march=reg?.marchV063;
    if(march&&Number.isFinite(march.marchFacing))return{x:Math.cos(march.marchFacing),y:Math.sin(march.marchFacing)};
    const members=reg?regimentMembers(reg):[];
    if(!members.length)return null;
    const moving=members.find(u=>Number.isFinite(u.targetX)&&Number.isFinite(u.targetY)&&Math.hypot(u.targetX-u.x,u.targetY-u.y)>3);
    if(!moving)return null;
    const dx=moving.targetX-moving.x,dy=moving.targetY-moving.y,d=Math.hypot(dx,dy)||1;
    return{x:dx/d,y:dy/d};
  }
  function setPassBias(reg,dir){
    if(!reg||!dir||bridgeInfo(reg))return;
    const amount=58;
    reg.formationTrafficV132={x:-dir.y*amount,y:dir.x*amount,until:elapsed+PASS_TTL,reason:'right-hand-pass'};
  }
  function clearExpiredBias(reg){
    if(reg?.formationTrafficV132&&reg.formationTrafficV132.until<=elapsed)reg.formationTrafficV132=null;
  }

  const previousApplyFormationTargets=applyFormationTargetsV063;
  applyFormationTargetsV063=function applyFormationTargetsTrafficV132(reg,centerX,centerY,offsets,facing,phase){
    clearExpiredBias(reg);
    const bias=reg?.formationTrafficV132;
    const info=bridgeInfo(reg);
    const bridgeYield=Boolean(bias?.reason==='bridge-yield'&&info&&['queued','waiting','approach'].includes(info.state));
    const wanted=bias&&(!info||bridgeYield)?bias:null;
    let offset=passOffsets.get(reg);
    if(!offset||elapsed<offset.at){offset={x:0,y:0,at:elapsed-1/60};passOffsets.set(reg,offset);}
    const dt=Math.max(0,Math.min(.1,elapsed-offset.at));offset.at=elapsed;
    const dx=(wanted?.x||0)-offset.x,dy=(wanted?.y||0)-offset.y,d=Math.hypot(dx,dy);
    const step=Math.min(1,90*dt/(d||1));offset.x+=dx*step;offset.y+=dy*step;
    // Enter and leave the passing lane at walking speed. Instantly adding and
    // removing 58 pixels made all followers brake and reverse at each contact.
    centerX+=offset.x;centerY+=offset.y;
    return previousApplyFormationTargets(reg,centerX,centerY,offsets,facing,phase);
  };

  function cohesion(reg){
    const members=regimentMembers(reg).filter(u=>u&&!u.dead&&!u.routing);
    if(!members.length)return{readiness:1,mean:0,p90:0};
    const errors=[];
    let ready=0,sum=0;
    for(const u of members){
      const d=Math.hypot((u.targetX??u.x)-u.x,(u.targetY??u.y)-u.y);
      errors.push(d);sum+=d;if(d<=24)ready++;
    }
    errors.sort((a,b)=>a-b);
    const p90=errors[Math.min(errors.length-1,Math.floor((errors.length-1)*.9))]||0;
    return{readiness:ready/members.length,mean:sum/members.length,p90};
  }

  const previousDesiredGroupSpeed=desiredGroupSpeedV064;
  desiredGroupSpeedV064=function desiredGroupSpeedFormationCohesionV132(reg,march,roadMarch){
    const base=previousDesiredGroupSpeed(reg,march,roadMarch);
    if(!(base>0)||!reg||reg.destroyed||!march?.v064||groupKindV06(reg)==='artillery')return base;
    const info=bridgeInfo(reg);
    if(info?.state==='waiting'||info?.state==='queued')return base;

    const c=cohesion(reg);
    const orderAge=Math.max(0,elapsed-(reg.formationTrafficOrderedAtV132??march.phaseStartedAt??elapsed));
    let factor=1;

    if(orderAge<2.0&&c.readiness<.76)factor=Math.min(factor,Math.max(.62,.72+c.readiness*.30));
    if(c.mean>42)factor=Math.min(factor,Math.max(.78,1-(c.mean-42)/220));
    if(c.p90>88)factor=Math.min(factor,.84);
    if((info?.state==='approach'||info?.state==='crossing')&&c.readiness<.58)factor=Math.min(factor,.78);

    const minimumFactor=(info?.state==='approach'||info?.state==='crossing') ? .62 : .74;
    factor=Math.max(minimumFactor,factor);
    if(factor<.985)stats.cohesionSlowdowns++;
    return base*factor;
  };

  function sameCrossing(a,b){return a&&b&&a.crossingId===b.crossingId;}
  function installBridgeYield(regLow,regHigh){
    const low=bridgeInfo(regLow),high=bridgeInfo(regHigh);
    if(!low||!high||!sameCrossing(low,high)||bridgeRank(low)>=bridgeRank(high))return false;
    const dir=regDirection(regLow);
    if(!dir)return false;
    regLow.formationTrafficV132={x:-dir.x*34,y:-dir.y*34,until:elapsed+.5,reason:'bridge-yield'};
    stats.bridgePriorityYields++;
    return true;
  }

  // Each pair of neighbours is judged once, where it is first met. A pair met
  // before was met from the other man, earlier in this pass, when this man was
  // among his neighbours: in a bucket of the last rebuild within one cell of the
  // cell he looked from. That is checked from three numbers on each man instead
  // of a Set of every pair met (most of them far apart): the same pairs, in the
  // same order, as the Set gave.
  const REACH2=(2*Math.max(...Object.values(TYPES).map(t=>Number(t.radius)||7))+2)**2;
  let overlapPass=0;
  const exactCells=typeof navRebuilds==='number'&&typeof NAV_CELL==='number';
  // The box the men of one bucket stand in now. A bucket whose box is out of
  // reach holds nobody to push: it is passed over whole (most of the nine are).
  // Where each of them stands is also kept in two plain rows of numbers, bucket
  // after bucket: that the most are out of reach is seen without looking them up.
  const REACH=Math.sqrt(REACH2)+1e-6;
  let atX=new Float64Array(1024),atY=new Float64Array(1024);
  function boxBuckets(){
    if(units.length>atX.length){atX=new Float64Array(units.length*2);atY=new Float64Array(units.length*2);}
    let n=0;
    for(const b of navBuckets.values()){
      b.from=n;
      let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for(let i=0;i<b.length;i++){const m=b[i],x=m.x,y=m.y;atX[n]=x;atY[n]=y;m.overlapSlot=n++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}
      b.x0=x0;b.y0=y0;b.x1=x1;b.y1=y1;
    }
  }
  // A man just shoved: his place is written down again, and the box grows with him.
  function shoved(m){
    if(!exactCells||m.navRebuild!==navRebuilds)return;
    atX[m.overlapSlot]=m.x;atY[m.overlapSlot]=m.y;
    const b=navColumns.get(m.navCx)?.get(m.navCy);if(!b)return;
    if(m.x<b.x0)b.x0=m.x;if(m.x>b.x1)b.x1=m.x;if(m.y<b.y0)b.y0=m.y;if(m.y>b.y1)b.y1=m.y;
  }
  // A gun on the move goes through its own infantry: they open a lane and close it again behind her. (Held
  // to the same rule as a man she was pushed back as far as she came, and stood between two regiments for good.)
  const lanes=!!window.NRTS_CONFIG?.troopPhysics;
  const rolling=g=>g.type==='artillery'&&!g.arrivedAtTarget&&Math.abs(g.targetX-g.x)+Math.abs(g.targetY-g.y)>24;
  function openLane(gun,man,overlap){
    const d=Math.hypot(gun.targetX-gun.x,gun.targetY-gun.y)||1,hx=(gun.targetX-gun.x)/d,hy=(gun.targetY-gun.y)/d;
    const off=(man.y-gun.y)*hx-(man.x-gun.x)*hy,way=off>.5?1:off<-.5?-1:man.id%2?1:-1,k=Math.min(1.2,overlap*.3)*way;
    man.x-=hy*k;man.y+=hx*k;shoved(man);stats.lanes++;
  }
  resolveUnitOverlaps=function resolveUnitOverlapsFormationTrafficV132(){
    if(exactCells)boxBuckets();
    const visited=exactCells?null:new Set(),pass=++overlapPass;
    for(const u of units){
      if(!u||u.dead)continue;
      if(exactCells){ u.overlapPass=pass; u.overlapCx=Math.floor(u.x/NAV_CELL); u.overlapCy=Math.floor(u.y/NAV_CELL); }
      const ru=Number(TYPES[u.type]?.radius)||7;
      for(let cell=0;cell<(exactCells?9:1);cell++){
      let men;
      if(exactCells){
        // The nine cells in the order nearbyNavUnits hands them out.
        men=navColumns.get(u.overlapCx+(cell/3|0)-1)?.get(u.overlapCy+cell%3-1);
        if(!men||men.x0-u.x>REACH||u.x-men.x1>REACH||men.y0-u.y>REACH||u.y-men.y1>REACH)continue;
      }else men=nearbyNavUnits(u);
      const from=exactCells?men.from:0;
      for(let at=0;at<men.length;at++){
        if(exactCells){const ax=atX[from+at]-u.x,ay=atY[from+at]-u.y;if(ax*ax+ay*ay>REACH2)continue;}
        const other=men[at];
        if(!other||other.dead||other===u)continue;
        // Out of reach whatever the two are: most neighbours are.
        if(!exactCells){const ax=other.x-u.x,ay=other.y-u.y;if(ax*ax+ay*ay>REACH2)continue;}
        if(exactCells){
          if(other.overlapPass===pass&&u.navRebuild===navRebuilds&&Math.abs(u.navCx-other.overlapCx)<=1&&Math.abs(u.navCy-other.overlapCy)<=1)continue;
        }else{
          // One number per pair (ids stay far below 2^26).
          const pair=u.id<other.id?u.id*67108864+other.id:other.id*67108864+u.id;
          if(visited.has(pair))continue;
          visited.add(pair);
        }
        let dx=other.x-u.x,dy=other.y-u.y;
        const minD=ru+(other.type===u.type?ru:Number(TYPES[other.type]?.radius)||7)+1.5;
        // Most neighbours stand well clear: a cheap test on squares (with a
        // margin, so no pair at the edge is decided by rounding); the rest are
        // measured and judged exactly as before.
        if(dx*dx+dy*dy>minD*minD*1.000001+1e-9)continue;
        let d=Math.hypot(dx,dy);
        if(d>=minD)continue;
        if(d<.001){const angle=((u.id*37+other.id*53)%360)*Math.PI/180;dx=Math.cos(angle);dy=Math.sin(angle);d=1;}
        const sameGroup=!!(u.regimentId&&u.regimentId===other.regimentId);
        const sameReg=sameGroup?getRegiment(u.regimentId):null;
        if(sameReg&&!sameReg.destroyed&&!u.routing&&!other.routing){
          if(typeof V071_STATS!=='undefined')V071_STATS.internalCollisionSkips++;
          continue;
        }
        const regA=regFor(u),regB=regFor(other);
        const friendly=u.side===other.side;
        const nx=dx/d,ny=dy/d,overlap=minD-d;

        if(lanes&&friendly&&(u.type==='artillery')!==(other.type==='artillery')){
          const gun=u.type==='artillery'?u:other,man=gun===u?other:u;
          if(rolling(gun)&&!man.routing&&!bridgeInfo(gun===u?regA:regB)){openLane(gun,man,overlap);continue;}
        }

        if(friendly&&regA&&regB&&regA.id!==regB.id){
          const infoA=bridgeInfo(regA),infoB=bridgeInfo(regB);
          if(infoA&&infoB&&sameCrossing(infoA,infoB)){
            const rankA=bridgeRank(infoA),rankB=bridgeRank(infoB);
            if(rankA!==rankB){
              const priority=rankA>rankB?regA:regB;
              const yielding=priority===regA?regB:regA;
              installBridgeYield(yielding,priority);
              if(priority===regA){other.x+=nx*overlap*.18;other.y+=ny*overlap*.18;}
              else{u.x-=nx*overlap*.18;u.y-=ny*overlap*.18;}
              shoved(u);shoved(other);
              stats.overlapCorrections++;
              continue;
            }
          }
          const dirA=regDirection(regA),dirB=regDirection(regB);
          if(dirA&&dirB){
            const dot=dirA.x*dirB.x+dirA.y*dirB.y;
            const cross=Math.abs(dirA.x*dirB.y-dirA.y*dirB.x);
            if(dot<.55||cross>.42){
              setPassBias(regA,dirA);setPassBias(regB,dirB);stats.passingPairs++;
              const fixedU=anchored(u),fixedOther=anchored(other);
              if(!fixedU){const k=fixedOther?.16:.08;u.x-=nx*overlap*k;u.y-=ny*overlap*k;}
              if(!fixedOther){const k=fixedU?.16:.08;other.x+=nx*overlap*k;other.y+=ny*overlap*k;}
              shoved(u);shoved(other);
              stats.overlapCorrections++;
              continue;
            }
          }
        }

        const softCombat=u.side!==other.side&&!!(regA?.engagementV069||regB?.engagementV069);
        const bothSettled=u.arrivedAtTarget&&other.arrivedAtTarget;
        const correction=overlap*(softCombat ? 0.10 : bothSettled ? 0.12 : 0.24);
        const stoppedU=anchored(u),stoppedOther=anchored(other);
        if(stoppedU&&!stoppedOther){
          other.x+=nx*correction*2;other.y+=ny*correction*2;
        }else if(stoppedOther&&!stoppedU){
          u.x-=nx*correction*2;u.y-=ny*correction*2;
        }else{
          u.x-=nx*correction;u.y-=ny*correction;
          other.x+=nx*correction;other.y+=ny*correction;
        }
        shoved(u);shoved(other);
        if(typeof navStats!=='undefined')navStats.overlapCorrections++;
        stats.overlapCorrections++;
      }
      }
    }
    if(typeof syncAllBatteryCrewV061==='function')syncAllBatteryCrewV061(0);
  };

  const previousOrderGroupPath=orderGroupPathV06;
  orderGroupPathV06=function orderGroupPathFormationTrafficV132(reg,x,y,formation=reg?.formation,finalFacing=null){
    if(reg){reg.formationTrafficV132=null;reg.formationTrafficOrderedAtV132=elapsed;}
    return previousOrderGroupPath(reg,x,y,formation,finalFacing);
  };

  const api=Object.freeze({version:'formation-traffic-v1',movingCohesion:true,rightHandPassing:true,bridgePriority:true,stats:()=>({...stats})});
  global.__FORMATION_TRAFFIC_V1__=api;
  nrts.subsystems.register('formation-traffic',api,{phase:'v1.3.2',legacyBridge:false,responsibility:'keep moving battalions in their selected field formation, allow friendly formations to pass, and protect active bridge traffic from queued formations'});
})(window);
