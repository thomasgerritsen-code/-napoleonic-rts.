'use strict';
(function installCavalryArtilleryV1(global){
  const nrts=global.NRTS;if(!nrts)throw new Error('NRTS required');
  function ammo(u){if(!u.artilleryAmmoV1)u.artilleryAmmoV1={round:24,grape:10};return u.artilleryAmmoV1;}
  const oldUpdate=update;update=function(dt){for(const u of units){if(u.dead||u.type!=='cavalry')continue;const moving=Math.hypot((u.targetX??u.x)-u.x,(u.targetY??u.y)-u.y)>5;u.chargeMomentumV1=Math.max(0,Math.min(1,(u.chargeMomentumV1||0)+(u.chargeTimer>0&&moving?dt*.45:-dt*.7)));}oldUpdate(dt);};
  // Men this close get canister without being told, as long as there is any; else the ball. Walls and houses always get the ball.
  const CLOSE=125;
  function load(gun,enemy,a){const chosen=gun.artilleryMode==='grape'?'grape':'round';if(chosen==='round'&&a.grape>0&&enemy?.kind==='unit'&&Math.hypot(enemy.x-gun.x,enemy.y-gun.y)<CLOSE)return'grape';return chosen==='grape'&&a.grape<=0?'round':chosen;}
  // Where canister swept the ground, for the picture: the gun, its direction, the moment.
  const sprays=[];
  function fireGun(gun,enemy,shoot){
    const a=ammo(gun),mode=load(gun,enemy,a),chosen=gun.artilleryMode,before=gun.reload;if(a[mode]<=0){gun.reload=.6;return;}
    gun.artilleryMode=mode;let r;try{r=shoot(gun,enemy);}finally{gun.artilleryMode=chosen;}
    // A gun still being laid does not fire (troop-traits-v1): that costs no round.
    if(gun.reload>before){a[mode]--;if(mode==='grape'){sprays.push({x:gun.x,y:gun.y,a:gun.facing,t:elapsed});if(sprays.length>16)sprays.shift();}}
    return r;
  }
  const oldFire=fire;fire=function(unit,enemy){if(unit.type==='artillery')return fireGun(unit,enemy,oldFire);if(unit.type==='cavalry'&&unit.chargeTimer>0){unit.reload=TYPES.cavalry.reload;unit.facing=Math.atan2(enemy.y-unit.y,enemy.x-unit.x);let factor=1.4+1.5*(unit.chargeMomentumV1||0);const reg=enemy.regimentId?getRegiment(enemy.regimentId):null;if(reg?.formation==='square')factor*=.35;else if(reg){const members=regimentMembers(reg),c=centroid(members),attack=Math.atan2(unit.y-c.y,unit.x-c.x),front=reg.facing||0;const flank=Math.abs(Math.sin(attack-front));factor*=1+flank*.65;}dealCombatDamage(combatSourceFor(unit),enemy,TYPES.cavalry.damage*factor,20+20*(unit.chargeMomentumV1||0));spawnImpact(enemy.x,enemy.y,4);unit.chargeMomentumV1*=.35;return;}return oldFire(unit,enemy);};
  const oldToggle=toggleArtillery;toggleArtillery=function(){const group=[...selectedUnits].filter(u=>!u.dead&&u.type==='artillery');if(!group.length)return oldToggle();const current=group[0].artilleryMode==='grape'?'grape':'round';const next=current==='round'?'grape':'round';group.forEach(u=>u.artilleryMode=next);statusEl.textContent=`${next==='grape'?'Kartets':'Ronde kogel'} geselecteerd · munitie ${group.reduce((s,u)=>s+ammo(u)[next],0)}`;actionSignature='';updateHud(true);};
  const api=Object.freeze({ammo,sprays:()=>sprays,momentum:u=>u.chargeMomentumV1||0,chargeVsSquare:.35});nrts.subsystems.register('cavalry-artillery-tactics',api,{phase:'architecture-v2',legacyBridge:false,responsibility:'cavalry charge momentum, square counterplay and finite artillery ammunition'});global.__CAVALRY_ARTILLERY_V1__=api;
})(window);
