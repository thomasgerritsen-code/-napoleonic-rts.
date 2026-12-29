'use strict';
// How much a full regiment can take. Its courage follows the men it really loses: from the
// front it gives way after about a third of them, sooner under fire from the flank or the
// rear or in a charge. (Before, every single ball that hit frightened everybody near it, so
// 38 men ran with two of them down.) It holds for every infantry regiment, from the smallest
// that can be formed (12 men): a higher bar would favour the side that forms larger ones.
// A frontal fire fight between two lines also costs fewer men per volley: most balls miss.
// Guns, towers and grenades keep their full effect.
(function installNerveV1(root){
  if(!root.NRTS_CONFIG?.troopPhysics)return;
  if(document.readyState!=='complete'){addEventListener('load',()=>installNerveV1(root),{once:true});return;}
  const FULL=12,LINE_FIRE=.36,PER_LOSS=110,BACK=['broken','withdrawing','regrouping','threatened','reforming'];
  const stats={front:0,back:0,flank:0,shock:0};
  // null for a small or loose group; otherwise where the blow comes from.
  // Men who joined later count too: a regiment filled up to 36 has the courage of 36.
  const size=reg=>Math.max(reg.initialStrength||0,reg.memberIds?.length||0);
  const full=reg=>!!reg&&!reg.destroyed&&groupKindV06(reg)==='infantry'&&(reg.initialStrength||0)>=FULL;
  function side(reg,source){
    if(!full(reg)||!source||!Number.isFinite(source.x))return null;
    const c=centroid(regimentMembers(reg)),dx=source.x-c.x,dy=source.y-c.y,d=Math.hypot(dx,dy);
    if(d<45)return'shock';
    // Men stepping back in order know where the fire comes from: no surprise in the rear.
    if(BACK.includes(reg.cohesionPhase))return'back';
    if(reg.formation==='square')return'front';
    const way=reg.engagementV069?.heading??reg.marchV063?.marchFacing??reg.facing??0;
    return dx*Math.cos(way)+dy*Math.sin(way)>d*.12?'front':'flank';
  }
  const HARD={front:1,back:.45,flank:1.9,shock:1.6};
  const baseDamage=applyDamage;
  applyDamage=function damageWithNerve(victim,damage,...rest){
    const reg=victim?.kind==='unit'&&!victim.dead&&victim.regimentId?getRegiment(victim.regimentId):null;
    const source=combatDamageSource,from=reg?side(reg,source):null;
    if(!from)return baseDamage(victim,damage,...rest);
    stats[from]++;
    if((from==='front'||from==='back')&&source.type==='infantry'&&damage>0&&damage<40&&Math.hypot(source.x-victim.x,source.y-victim.y)>60)damage*=LINE_FIRE;
    const men=regimentMembers(reg),before=men.map(u=>u.morale),hp=victim.hp;
    reg.nerveV1=.18*HARD[from];
    try{return baseDamage(victim,damage,...rest);}
    finally{
      delete reg.nerveV1;
      const lost=Math.max(0,Math.min(hp,hp-victim.hp))/Math.max(1,victim.maxHp);
      const fear=lost/size(reg)*PER_LOSS*HARD[from];
      men.forEach((u,i)=>{
        if(u.dead||u.morale>=before[i])return;
        u.morale=Math.max(u.morale,before[i]-(u===victim?fear+4:fear));
      });
    }
  };
  root.NRTS.events.on('game:reset',()=>{for(const k of Object.keys(stats))stats[k]=0;});
  root.__NERVE_V1__=Object.freeze({side,full,stats:()=>({...stats})});
})(window);
