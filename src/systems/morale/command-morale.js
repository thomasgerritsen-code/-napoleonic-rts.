'use strict';
(function installMoraleCommandV2(global){
  const nrts=global.NRTS;if(!nrts)throw new Error('NRTS required');
  const queued=[];
  const statusFor=m=>m>75?'STEADY':m>50?'SHAKEN':m>25?'WAVERING':'ROUTING';
  function officerFor(reg){return regimentMembers(reg).find(u=>u.id===reg.officerId&&!u.dead&&!u.routing)||null;}
  // The officers and the running men, picked out of all units once a step and not
  // twice for every regiment. Who joins or takes to his heels within the step is seen at once.
  const picked={at:-1,all:null,count:-1,last:null,routs:-1,officers:[],running:[]};
  function pick(){
    const p=picked,last=units[units.length-1];
    if(p.at!==elapsed||p.all!==units||p.count!==units.length||p.last!==last||p.routs!==routsBegun){
      p.at=elapsed;p.all=units;p.count=units.length;p.last=last;p.routs=routsBegun;p.officers=[];p.running=[];
      for(const u of units){if(u.dead)continue;if(u.type==='officer')p.officers.push(u);if(u.routing)p.running.push(u);}
    }
    return p;
  }
  function commandBonus(reg){const c=centroid(regimentMembers(reg));let best=Infinity;for(const o of pick().officers){if(o.type!=='officer'||o.dead||o.routing||o.side!==reg.side)continue;best=Math.min(best,Math.hypot(o.x-c.x,o.y-c.y));}return best<=260?1:best<=430?.5:0;}
  const oldRefresh=refreshRegiment;
  refreshRegiment=function(reg){oldRefresh(reg);if(!reg||reg.destroyed)return;reg.disciplineStatusV2=statusFor(reg.morale);reg.commandBonusV2=commandBonus(reg);const members=regimentMembers(reg);const c=centroid(members);let routed=0;for(const u of pick().running)if(u.routing&&!u.dead&&u.side===reg.side&&Math.hypot(u.x-c.x,u.y-c.y)<150)routed++;const most=global.NRTS_CONFIG?.steady&&global.__NERVE_V1__?.full(reg)?global.NRTS_CONFIG.steady.panic:Infinity;if(routed)members.forEach(u=>u.morale=Math.max(0,u.morale-Math.min(most,routed)*.025));};
  const oldIssue=issueMove;
  issueMove=function(x,y){const regs=selectedRegiments();if(!regs.length)return oldIssue(x,y);const tc=livingBuildings('france').find(b=>b.type==='towncenter');const c=centroid(regs.flatMap(regimentMembers));const distance=tc?Math.hypot(c.x-tc.x,c.y-tc.y):0;const bonus=Math.max(...regs.map(commandBonus));const delay=Math.max(.35,.75+distance/1100-bonus*.35);queued.push({executeAt:elapsed+delay,x,y,ids:regs.map(r=>r.id),formation:currentFormation});statusEl.textContent=`Order onderweg (${delay.toFixed(1)} s)`;};
  const oldUpdate=update;
  update=function(dt){oldUpdate(dt);for(let i=queued.length-1;i>=0;i--){const q=queued[i];if(elapsed<q.executeAt)continue;for(const id of q.ids){const reg=getRegiment(id);if(reg&&!reg.destroyed)arrangeRegiment(reg,q.x,q.y,reg.formation||q.formation);}queued.splice(i,1);}};
  const api=Object.freeze({statusFor,commandBonus,pending:()=>queued.map(q=>({...q})),commandRadius:260});
  nrts.subsystems.register('morale-command',api,{phase:'architecture-v2',legacyBridge:false,responsibility:'discipline states, local officer command radius and delayed battalion orders'});
  global.__MORALE_COMMAND_V2__=api;
})(window);
