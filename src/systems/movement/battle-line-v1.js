'use strict';
// How a regiment moves once the enemy is close. The speed model used to forget the halt, so
// two lines that had stopped to fire kept walking at half pace, straight through each other.
// Now: deploy before contact, close at a slow cadence, stand still to fire, never walk
// through an enemy regiment, and turn away cleanly when the order points to the rear.
(function installBattleLineV1(root){
  if(!root.NRTS_CONFIG?.troopPhysics||typeof groupCenterV070!=='function')return;
  if(document.readyState!=='complete'){addEventListener('load',()=>installBattleLineV1(root),{once:true});return;}
  const STAND=84,CADENCE=26,KEEP=52,SHORT=90,LOOK=340,RANGE=185;
  let gaps=new WeakMap();
  const stats={halts:0,deployed:0,barred:0,turnedAway:0,stoodFast:0};
  const recovering=reg=>['broken','withdrawing','regrouping','threatened','reforming'].includes(reg.cohesionPhase);
  const inTraffic=reg=>reg.crossingTrafficV068&&reg.crossingTrafficV068.state!=='clearing';
  // Direction of the road still ahead, whatever way the men happen to face.
  function course(reg,march){
    const w=reg.path?.[reg.pathIndex];
    return w?Math.atan2(w.y-march.anchorY,w.x-march.anchorX):march.marchFacing;
  }
  // Real distance between the two nearest men. Looked up four times a second at most: an
  // estimate from the width of a line is far off as soon as the lines stand at an angle.
  function between(reg,other){
    let seen=gaps.get(reg);if(!seen)gaps.set(reg,seen=new Map());
    const old=seen.get(other.id);if(old&&elapsed-old.at<.25&&elapsed>=old.at)return old.gap;
    let best=Infinity;const foes=regimentMembers(other).filter(u=>!u.dead&&!u.routing);
    for(const u of regimentMembers(reg)){
      if(u.dead||u.routing||u.type==='drummer')continue;
      for(const v of foes){const dx=v.x-u.x,dy=v.y-u.y,d=dx*dx+dy*dy;if(d<best)best=d;}
    }
    best=Math.sqrt(best);seen.set(other.id,{gap:best,at:elapsed});return best;
  }
  // The nearest enemy regiment lying across the way: its distance front to front.
  function ahead(reg,march,heading){
    const own={x:march.anchorX,y:march.anchorY};let best=null;
    for(const other of regiments){
      if(!other||other.destroyed||other.side===reg.side||groupKindV06(other)==='artillery')continue;
      // Most are far off: that is seen by where the regiment marches, before its men are counted.
      const m=other.marchV063;if(m&&Math.hypot(m.anchorX-own.x,m.anchorY-own.y)>LOOK)continue;
      const c=groupCenterV070(other);if(!c)continue;
      const dx=c.x-own.x,dy=c.y-own.y,d=Math.hypot(dx,dy);
      if(d>LOOK||d<1||(dx*Math.cos(heading)+dy*Math.sin(heading))<d*.4)continue;
      const a=Math.atan2(dy,dx),gap=between(reg,other);
      if(!best||gap<best.gap)best={reg:other,gap,heading:a};
    }
    return best;
  }
  function deploy(reg){
    if(reg.formation!=='column')return;
    reg.formation='line';stats.deployed++;
  }
  const baseSpeed=desiredGroupSpeedV064;
  desiredGroupSpeedV064=function speedInContact(reg,march,...rest){
    const speed=baseSpeed(reg,march,...rest);
    if(!(speed>0)||groupKindV06(reg)!=='infantry'||inTraffic(reg)||recovering(reg))return speed;
    const e=reg.engagementV069,bayonet=e?.mode==='bayonet',way=course(reg,march);
    if(e?.enemyGroupId&&!bayonet&&Math.cos(e.heading-way)<-.2){
      // Past the end of its march by a few paces only: it stands and fires.
      const end=reg.path?.[reg.path.length-1];if(end&&Math.hypot(end.x-march.anchorX,end.y-march.anchorY)<SHORT)return 0;
      // Ordered to the rear: break contact for good instead of halting again every step.
      reg.manualDisengageUntilV070=elapsed+1;stats.turnedAway++;return speed;
    }
    if(bayonet){
      // At them until the points cross; men in a house or on a rampart are reached by going in, not by halting.
      const foe=getRegiment(e.enemyGroupId);
      if(!foe||foe.destroyed||foe.housePost||foe.fortPost)return speed;
      const gap=between(reg,foe);return gap<=14?0:speed*clampV064(.55+(gap-14)/160,.55,1);
    }
    const front=ahead(reg,march,way);
    if(front&&front.gap<230)deploy(reg);
    if(e?.enemyGroupId){
      deploy(reg);
      // The way the men actually face decides what counts as flank or rear.
      if(march.phase==='combat-halt')reg.facing=march.marchFacing;
      const foe=getRegiment(e.enemyGroupId),gap=Math.min(foe&&!foe.destroyed?between(reg,foe):e.frontGap,front?.gap??Infinity);
      if(gap<=STAND){if(!march.stoodV1){march.stoodV1=true;stats.halts++;}return 0;}
      march.stoodV1=false;return Math.min(speed,CADENCE);
    }
    if(front){
      if(front.gap<KEEP){stats.barred++;return 0;}
      if(front.gap<230)return Math.min(speed,CADENCE+(front.gap-KEEP)*.2);
    }
    return speed;
  };
  // The computer's commander plans in two strokes (gather, then attack), and the first one made
  // a firing line turn its back on the enemy. A line at musket range now stands fast: it takes
  // an order towards the enemy or a general retreat, nothing else. Breaking is up to its courage.
  function engaged(reg){
    if(!reg||reg.destroyed||groupKindV06(reg)!=='infantry'||reg.housePost||reg.fortPost||recovering(reg)||inTraffic(reg))return null;
    const own=groupCenterV070(reg);if(!own)return null;let best=null;
    for(const foe of regiments){
      if(!foe||foe.destroyed||foe.side===reg.side||foe.housePost||foe.fortPost||groupKindV06(foe)!=='infantry'||recovering(foe))continue;
      const c=groupCenterV070(foe);if(!c||Math.hypot(c.x-own.x,c.y-own.y)>LOOK)continue;
      const gap=between(reg,foe),near=gap+Math.hypot(c.x-own.x,c.y-own.y)*.2;if(gap<=RANGE&&(!best||near<best.near))best={gap,near,heading:Math.atan2(c.y-own.y,c.x-own.x),own,at:c};
    }
    return best;
  }
  const baseCommand=root.aiMilitaryOrder;
  if(typeof baseCommand==='function')root.aiMilitaryOrder=function commandInContact(...args){
    const order=root.orderGroupPathV06;
    root.orderGroupPathV06=function orderUnlessEngaged(reg,x,y,...rest){
      if(root.__AI_COMMANDER_V1__?.state?.().state!=='RETREAT'){
        const e=engaged(reg);
        if(e){
          if(Math.cos(Math.atan2(y-e.own.y,x-e.own.x)-e.heading)<.7){stats.stoodFast++;return false;}
          // At long range almost every ball misses: an attack goes on until the halt at good range.
          if(e.gap>STAND+16&&['ATTACK','FLANK'].includes(root.__AI_COMMANDER_V1__?.state?.().state))return order.call(this,reg,e.at.x,e.at.y,'line',e.heading);
        }
      }
      return order.call(this,reg,x,y,...rest);
    };
    try{return baseCommand.apply(this,args);}finally{root.orderGroupPathV06=order;}
  };
  root.NRTS.events.on('game:reset',()=>{gaps=new WeakMap();for(const k of Object.keys(stats))stats[k]=0;});
  root.__BATTLE_LINE_V1__=Object.freeze({ahead,engaged,stats:()=>({...stats})});
})(window);
