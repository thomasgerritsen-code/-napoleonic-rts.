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
  const stats={front:0,back:0,flank:0,shock:0,horse:0,square:0,steady:0,caught:0,away:0};
  // null for a small or loose group; otherwise where the blow comes from.
  // Men who joined later count too: a regiment filled up to 36 has the courage of 36.
  const size=reg=>Math.max(reg.initialStrength||0,reg.memberIds?.length||0);
  const full=reg=>!!reg&&!reg.destroyed&&groupKindV06(reg)==='infantry'&&(reg.initialStrength||0)>=FULL;
  // Horse against horse: a mounted regiment used to scatter with ten of its thirteen riders
  // still in the saddle, seconds after the first blow. Against foot it depends on what they ride at: a square turns them
  // almost at once, a line that faces them after a few empty saddles, a line taken in the flank hardly. Turned, they
  // gallop out of reach and rally (battle-cohesion-v1); two men down used to be the end of the whole regiment.
  const HORSE=8;
  const squadron=reg=>!!reg&&!reg.destroyed&&groupKindV06(reg)==='cavalry'&&(reg.initialStrength||0)>=HORSE;
  const mounted=(reg,source)=>source?.type==='cavalry'&&squadron(reg);
  // What the loss of officer or drummer does to it: the full blow only to a small group.
  const lead=reg=>full(reg)?.35:squadron(reg)?.4:1;
  function ridden(reg,source){
    const foot=source.regimentId?getRegiment(source.regimentId):null;if(!foot||foot.destroyed)return'caught';
    if(foot.formation==='square')return'square';
    const a=centroid(regimentMembers(foot)),b=centroid(regimentMembers(reg)),way=foot.facing??0,dx=b.x-a.x,dy=b.y-a.y;
    return dx*Math.cos(way)+dy*Math.sin(way)>Math.hypot(dx,dy)*.5?'steady':'caught';
  }
  function side(reg,source){
    if(mounted(reg,source))return'horse';
    if(squadron(reg)&&source&&Number.isFinite(source.x))return BACK.includes(reg.cohesionPhase)?'away':source.type==='infantry'||source.type==='officer'?ridden(reg,source):'steady';
    if(!full(reg)||!source||!Number.isFinite(source.x))return null;
    const c=centroid(regimentMembers(reg)),dx=source.x-c.x,dy=source.y-c.y,d=Math.hypot(dx,dy);
    if(d<45)return'shock';
    // Men stepping back in order know where the fire comes from: no surprise in the rear.
    if(BACK.includes(reg.cohesionPhase))return'back';
    if(reg.formation==='square')return'front';
    const way=reg.engagementV069?.heading??reg.marchV063?.marchFacing??reg.facing??0;
    return dx*Math.cos(way)+dy*Math.sin(way)>d*.12?'front':'flank';
  }
  const HARD={front:1,back:.45,flank:1.9,shock:1.6,horse:.8,square:3.2,steady:2.4,caught:.7,away:.5};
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
      reg.nerveV1 = undefined;
      const lost=Math.max(0,Math.min(hp,hp-victim.hp))/Math.max(1,victim.maxHp);
      const fear=lost/size(reg)*PER_LOSS*HARD[from];
      men.forEach((u,i)=>{
        if(u.dead||u.morale>=before[i])return;
        u.morale=Math.max(u.morale,before[i]-(u===victim?fear+4:fear));
      });
    }
  };
  root.NRTS.events.on('game:reset',()=>{for(const k of Object.keys(stats))stats[k]=0;});
  root.__NERVE_V1__=Object.freeze({side,full,squadron,lead,stats:()=>({...stats})});
})(window);
