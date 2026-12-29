'use strict';
// A wounded man does not wait where he fell if he can help it. After a while on the ground
// he makes for the tents of his own side, or else simply away from the fighting, each in
// the way his wound allows: limping, hopping on one leg, on hands and knees, or hauling
// himself along by the arms. Some can only lie still. The bearers find him where he got to;
// whoever reaches the hospital alone is taken in there.
(function installWoundedWaysV1(root){
  if(!root.NRTS_CONFIG?.medics)return;
  if(document.readyState!=='complete'){addEventListener('load',()=>installWoundedWaysV1(root),{once:true});return;}
  const M=root.__MEDICS_V1__;if(!M||root.__WOUNDED_WAYS_V1__)return;
  // Share of the wounded, pace (px/s), how far without a hospital to go to, seconds at it and at rest.
  const WAYS=Object.freeze([
    {name:'limp',share:.27,pace:21,reach:300,go:7,rest:1.6},
    {name:'hop',share:.2,pace:16,reach:210,go:5,rest:2.2},
    {name:'knees',share:.22,pace:8.5,reach:110,go:6,rest:2},
    {name:'drag',share:.19,pace:4.6,reach:55,go:5,rest:3},
    {name:'still',share:1,pace:0,reach:0,go:1,rest:1}
  ]),byName=Object.fromEntries(WAYS.map(w=>[w.name,w]));
  const stats={limp:0,hop:0,knees:0,drag:0,still:0,arrived:0};
  const chance=(id,salt)=>((Math.imul(id*31+salt,2654435761)>>>0)%9973)/9973;
  function wayOf(id){let r=chance(id,5);for(const w of WAYS){if((r-=w.share)<0)return w.name;}return'still';}
  function goalOf(w){
    let best=null,near=1300;
    for(const h of M.hospitals(w.side)){const d=Math.hypot(h.x-w.x,h.y-w.y);if(d<near){near=d;best=h;}}
    if(best)return{x:best.x,y:best.y+best.h/2+18,hospital:best.id};
    const home=buildings.find(b=>!b.dead&&b.side===w.side&&b.type==='towncenter');
    return home?{x:home.x,y:home.y}:{x:w.side==='france'?60:WORLD.width-60,y:w.y};
  }
  const open=(a,b)=>b.x>30&&b.y>30&&b.x<WORLD.width-30&&b.y<WORLD.height-30&&!waterAtV067(b.x,b.y)&&
    !segmentCrossesBlockedWaterV067(a.x,a.y,b.x,b.y)&&!root.__STUCK_RECOVERY_V2__.segmentBlocked(a,b);
  // Which way next: straight on, or a little round what stands in the way.
  function look(w,way){
    const goal=goalOf(w),a=Math.atan2(goal.y-w.y,goal.x-w.x)+(chance(w.id,11)-.5)*(goal.hospital?.1:.7);
    w.toTents=!!goal.hospital;w.tents=goal.hospital||0;
    if(!goal.hospital&&(w.crept||0)>=way.reach)return false;
    for(const turn of [0,.6,-.6,1.2,-1.2]){
      const f=a+turn,p={x:w.x+Math.cos(f)*26,y:w.y+Math.sin(f)*26};
      if(open(w,p)){w.facing=f;return true;}
    }
    return false;
  }
  function move(w,dt){
    if(!w.way){w.way=wayOf(w.id);stats[w.way]++;w.wayAt=w.at+4+chance(w.id,3)*6;}
    const way=byName[w.way];
    if(!way.pace||w.team!=null||elapsed<w.wayAt){w.going=false;return;}
    const span=way.go+way.rest,at=(elapsed-w.wayAt)%span;
    if(at>way.go){w.going=false;return;}
    if(!(w.lookAt>elapsed)){w.lookAt=elapsed+1;w.free=look(w,way);}
    w.going=!!w.free;if(!w.going)return;
    w.up=true;const d=way.pace*dt;w.x+=Math.cos(w.facing)*d;w.y+=Math.sin(w.facing)*d;w.crept=(w.crept||0)+d;
    if(!w.toTents)return;
    const h=buildings.find(b=>b.id===w.tents&&!b.dead);
    if(h&&Math.hypot(h.x-w.x,h.y+h.h/2+18-w.y)<30){w.state='healing';w.until=elapsed+M.config.healSeconds;w.hospital=h.id;w.team=null;w.going=false;stats.arrived++;}
  }
  const baseBuildings=updateBuildings;
  updateBuildings=function updateWoundedWays(dt){
    const result=baseBuildings(dt);
    for(const w of M.wounded())if(w.state==='lying')move(w,dt);else w.going=false;
    return result;
  };
  root.NRTS.events.on('game:reset',()=>{for(const k of Object.keys(stats))stats[k]=0;});
  root.__WOUNDED_WAYS_V1__=Object.freeze({ways:WAYS,wayOf,stats:()=>({...stats})});
})(window);
