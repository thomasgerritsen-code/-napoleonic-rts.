'use strict';
(function expose(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.NRTS_BATTLE_STATE=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const sides=['france','britain'];
  // holdSeconds 0: holding the areas brings supplies, not victory. 'last' tells what a side
  // without headquarters still has, so that the other can hunt it down.
  function create({holdSeconds=120}={}){
    let controlSide=null,heldSeconds=0,result=null,last={france:null,britain:null};
    const hadHome=new Set(),troops=(units,side)=>units.reduce((n,u)=>n+(u.side===side&&!u.dead&&u.hp>0&&u.type!=='worker'?1:0),0);
    const seenUnits=new Set(),lostUnits=new Set(),lostBuildings=new Set();
    const stats=Object.fromEntries(sides.map(side=>[side,{trained:0,unitsLost:0,buildingsLost:0,unitsRemaining:0,buildingsRemaining:0,territories:0}]));
    const clone=value=>JSON.parse(JSON.stringify(value));
    function observe(units,buildings,initial=false){
      if(result)return;
      for(const side of sides){stats[side].unitsRemaining=0;stats[side].buildingsRemaining=0;}
      for(const u of units){
        if(!stats[u.side])continue;
        if(!seenUnits.has(u.id)){seenUnits.add(u.id);if(!initial)stats[u.side].trained++;}
        if(!u.dead&&u.hp>0)stats[u.side].unitsRemaining++;
        else if(!lostUnits.has(u.id)){lostUnits.add(u.id);stats[u.side].unitsLost++;}
      }
      for(const b of buildings){
        if(!stats[b.side])continue;
        if(b.type==='towncenter')hadHome.add(b.side);
        if(!b.dead&&b.hp>0)stats[b.side].buildingsRemaining++;
        else if(!lostBuildings.has(b.id)){lostBuildings.add(b.id);stats[b.side].buildingsLost++;}
      }
    }
    function finish(winner,reason,elapsed,territories){
      if(result)return clone(result);
      for(const side of sides)stats[side].territories=(territories?.points||[]).filter(p=>p.owner===side).length;
      result={winner,reason,elapsed,stats:clone(stats)};return clone(result);
    }
    function elimination(units,buildings,elapsed,territories){
      if(result)return clone(result);
      observe(units,buildings);
      // Beaten only when nothing is left: no building and no soldier. (Peasants are no soldiers.)
      const defeated=side=>hadHome.has(side)&&!stats[side].buildingsRemaining&&!troops(units,side);
      last=Object.fromEntries(sides.map(side=>[side,hadHome.has(side)&&!buildings.some(b=>b.side===side&&b.type==='towncenter'&&!b.dead&&b.hp>0)?{buildings:stats[side].buildingsRemaining,troops:troops(units,side)}:null]));
      const f=defeated('france'),b=defeated('britain');
      return f||b?finish(f&&b?'draw':f?'britain':'france','elimination',elapsed,territories):null;
    }
    function territoryStep(dt,territories,elapsed){
      if(!holdSeconds||result||!Number.isFinite(dt)||dt<=0)return result?clone(result):null;
      const points=territories?.points||[];
      const side=points.length===3&&sides.includes(points[0].owner)&&points.every(p=>p.owner===points[0].owner&&p.incomeActive&&!p.contested&&!p.claim)?points[0].owner:null;
      // Start at zero on the first fully secured sample: capture time never
      // counts toward holding the three areas. A challenge resets, not pauses.
      heldSeconds=side&&side===controlSide?Math.min(holdSeconds,heldSeconds+dt):0;controlSide=side;
      return side&&heldSeconds+1e-9>=holdSeconds?finish(side,'territories',elapsed,territories):null;
    }
    function state(){return{holdSeconds,controlSide,heldSeconds,last:clone(last),result:result?clone(result):null};}
    // What a side without headquarters has left, to look at only (asked for every unit in every frame).
    const left=side=>last[side];
    // What a saved battle keeps of it, and takes up again.
    const sets={hadHome,seenUnits,lostUnits,lostBuildings};
    function keep(){return{controlSide,heldSeconds,last,stats,...sets};}
    function load(k){controlSide=k.controlSide;heldSeconds=k.heldSeconds;last=k.last;result=null;Object.assign(stats,k.stats);for(const n of Object.keys(sets)){sets[n].clear();for(const v of k[n])sets[n].add(v);}}
    return Object.freeze({observe,elimination,territoryStep,state,left,keep,load});
  }
  return Object.freeze({create});
});
