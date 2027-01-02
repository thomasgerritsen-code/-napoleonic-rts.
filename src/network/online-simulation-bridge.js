'use strict';
// Transitional adapter: the server runs the existing simulation without drawing.
// Online clients only consume views; they never call the simulation update chain.
(function installOnlineSimulationBridge(root) {
  if (document.readyState !== 'complete') { addEventListener('load', () => installOnlineSimulationBridge(root), {once:true}); return; }
  const flip = side => side === 'france' ? 'britain' : side === 'britain' ? 'france' : side;
  const scalar = value => value === null || typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean';
  function copyScalars(obj) {
    const result={};
    for(const key of Object.keys(obj)){
      const value=obj[key];if(!scalar(value))continue;
      // Keep Object.fromEntries semantics for a literal data property.
      if(key==='__proto__')Object.defineProperty(result,key,{value,enumerable:true,writable:true,configurable:true});
      else result[key]=value;
    }
    return result;
  }
  const point = p => p ? {x:p.x,y:p.y,type:p.type,kind:p.kind,dead:!!p.dead} : null;
  const visibleKeys = ['id','kind','side','type','x','y','facing','hp','maxHp','dead','morale','routing',
    'regimentId','troop','shelteredIn','chargeTimer','reload','lastFireAt','firedAt','meleeStrikeAt','meleeAction','meleeActionAt','meleeActionUntil','meleeActionFacing','meleeVariant','chargeFallAt','chargeFallUntil','chargeFallFacing','misfiredAt','volleyRank','volleyRanks','volleyFireAt','musketShotAt','musketReload','injuryLevel','bandagedAt','careUntil','attackMode','artilleryMode'];
  const FORT = () => root.__FIELDWORKS_V1__?.works() || [];
  const workKeys = ['id','kind','type','side','x','y','w','h','angle','length','depth','size','hp','maxHp','construction','complete','dead','ruin','open',
    'palisade','level','upgrade','inner','outer','front','wall','filled','hitAt','blown','fortress','fx','fy','slice','height'];
  // What the parts of a fort work out from the list of pieces, worked out again.
  function fortsChanged() {
    root.__FORTRESS_V1__?.renew();
    if (root.__FORT_POSTS_V1__) root.__FORT_POSTS_V1__.decks();
    if (root.__FORT_DITCH_V1__) root.__FORT_DITCH_V1__.runs();
    const G = root.__FORT_GATES_V1__; if (G) for (const side of ['france','britain']) for (const foe of [false,true]) G.net(side,foe);
  }
  const pick = (obj,keys) => Object.fromEntries(keys.filter(k => scalar(obj[k])).map(k => [k,obj[k]]));

  const SHIPS = () => root.__SHIPS_V1__;

  if (root.__NRTS_SERVER__) {
    if(!root.NRTS_STATE_DELTA?.createEncoder)throw Error('Missing state delta codec');
    const deaths=new Map(),deadSeen=new WeakSet();
    // A fortress is a landmark: once a side has seen any of it, it knows the whole (never the men inside).
    const landmarks={france:new Set(),britain:new Set()};
    root.__NRTS_HUMAN_BRITAIN__ = true;
    // All strategic AI entry points, including building helpers, stay off in PvP.
    for (const name of ['aiDevelop','aiMilitaryOrder','aiCommanderMilitaryOrderV1','aiOrderReg','aiBuild','aiQueue','autoAssignAIWorkers']) {
      if (typeof root[name] === 'function') root[name] = () => false;
    }
    // The legacy input layer assumes a French local player. A synchronous input
    // scope presents Britain's objects as local only while applying its command.
    // No simulation tick or asynchronous callback runs inside this scope. Restore
    // every object in finally, including entities created by the command.
    function apply(side,command) {
      if(gameOver)return false;
      const swap = side === 'britain';
      const sideEntities=()=>[...units,...buildings,...regiments,...FORT(),...(root.__REGIMENT_ORDERS_V1__?.trenches()||[]),...(SHIPS()?.owned()||[])];
      const before = swap ? sideEntities() : [];
      const queueLength = command.buildingId ? buildings.find(b=>b.id===command.buildingId)?.queue.length : 0;
      const buildingCount=buildings.length,groupCount=regiments.length;
      if (command.type === 'gather' && !resources.some(r => r.id === command.data.resourceId && !r.dead)) return false;
      const troop = command.type === 'train-troop' && root.NRTS_CONFIG?.troops?.kinds[command.data.troop];
      if (troop && !(troop.sides || ['france','britain']).includes(side)) return false;
      if (swap) {
        for (const e of before) e.side=flip(e.side);
        [economies.france,economies.britain]=[economies.britain,economies.france];
        root.__VISION_EPOCH__=(root.__VISION_EPOCH__||0)+1;
      }
      if(swap&&FORT().length)fortsChanged();
      root.__NRTS_COMMAND_SIDE__=side;
      try {
        const result=root.__COMMAND_GATEWAY_V1__.applyAuthorized(command);
        if(['train','train-troop'].includes(command.type))return buildings.find(b=>b.id===command.buildingId)?.queue.length>queueLength;
        if(command.type==='build')return buildings.length>buildingCount;
        if(command.type==='create-regiment')return regiments.length>groupCount;
        return result;
      }
      finally {
        if (swap) {
          for (const e of sideEntities()) e.side=flip(e.side);
          for(const r of regiments.slice(groupCount))r.name=r.name?.replace(/^Franse /,'Britse ').replace(/^Frans /,'Brits ');
          [economies.france,economies.britain]=[economies.britain,economies.france];
          root.__VISION_EPOCH__=(root.__VISION_EPOCH__||0)+1;
          if(FORT().length)fortsChanged();
        }
        root.__NRTS_COMMAND_SIDE__=null;
      }
    }
    function snapshotFor(side) {
      for(const u of units){if(u.dead&&!deadSeen.has(u)){deadSeen.add(u);deaths.set(u.id,{u,at:elapsed});}else if(!u.dead){deaths.delete(u.id);deadSeen.delete(u);}}
      for(const [id,d]of deaths)if(elapsed-d.at>30)deaths.delete(id);
      while(deaths.size>512)deaths.delete(deaths.keys().next().value);
      // A snapshot is synchronous: sight ranges and positions do not change
      // while it is built. Reuse each watcher's range and each entity's result
      // only within this snapshot; the next side/tick gets fresh visibility.
      const watchers=[...units.filter(u=>!u.dead&&u.side===side),...buildings.filter(b=>!b.dead&&b.complete&&b.side===side),
        ...FORT().filter(s=>s.type==='forttower'&&s.complete&&!s.ruin&&s.side===side)]
        .concat((SHIPS()?.ships()||[]).filter(s=>!s.dead&&s.side===side))
        .concat(root.__FORTRESS_V1__?.watch(side)||[])
        .concat(root.__LANDMARKS_V1__?.watch(side)||[])
        .map(w=>({x:w.x,y:w.y,r2:visionRadius(w)**2}));
      const seen=new Map();
      const canSee=e=>{
        if(e.side===side)return true;
        if(seen.has(e))return seen.get(e);
        const visible=watchers.some(w=>(e.x-w.x)**2+(e.y-w.y)**2<=w.r2)||!!root.__BATTLE__?.hunted(e);
        seen.set(e,visible);return visible;
      };
      const visibleUnits=units.filter(u=>!u.dead&&canSee(u)), ids=new Set(visibleUnits.map(u=>u.id));
      const viewSide=e=>({...e,nativeSide:e.side,side:side==='britain'?flip(e.side):e.side});
      const unitViews=visibleUnits.map(u=>{
        const own=u.side===side, v=own?copyScalars(u):pick(u,visibleKeys);
        // Enemy destinations, tasks, economy and internal navigation are private.
        if (!own) {v.targetX=u.x;v.targetY=u.y;}
        if (own) for(const key of ['resourceTarget','buildingTarget','returnResource'])v[key]=point(u[key]);
        return viewSide(v);
      });
      const buildingViews=buildings.filter(b=>!b.dead&&canSee(b)).map(b=>{
        const own=b.side===side, v=own?copyScalars(b):pick(b,['id','kind','side','type','x','y','w','h','hp','maxHp','complete','construction','dead','towerLevel','burning','scorched']);
        v.queue=own?b.queue.map(copyScalars):[]; v.production=own?b.production:0;if(own&&b.yard?.length)v.yard=b.yard.map(copyScalars);
        return viewSide(v);
      });
      const groups=regiments.filter(r=>!r.destroyed&&r.memberIds.some(id=>ids.has(id))).map(r=>{
        const v=r.side===side?copyScalars(r):pick(r,['id','side','kind','name','formation','facing','morale','troop','destroyed','defend','rank','victories','cohesion','cohesionPhase','cohesionSince']);
        v.memberIds=r.memberIds.filter(id=>ids.has(id));
        v.crewIds=(r.crewIds||[]).filter(id=>ids.has(id));
        if(r.side===side){v.officerId=r.officerId;v.drummerId=r.drummerId;}
        return viewSide(v);
      });
      // Resource geography is public. Depletion is only revealed in vision.
      const resourceViews=resources.map(r=>({...copyScalars(r),amount:canSee(r)?r.amount:r.maxAmount,burning:canSee(r)&&r.burning||0,dead:canSee(r)?r.dead:false}));
      const shots=projectiles.filter(p=>canSee(p)).map(p=>({...copyScalars(p),side:side==='britain'?flip(p.side):p.side,target:canSee(p.target||p)?point(p.target):null}));
      const trenches=(root.__REGIMENT_ORDERS_V1__?.trenches()||[]).filter(canSee).map(t=>({...viewSide(copyScalars(t)),...(t.upgrade?{upgrade:pick(t.upgrade,['to','progress'])}:{})}));
      const known=landmarks[side];for(const s of FORT())if(s.fortress&&s.side!==side&&!known.has(s.fortress)&&canSee(s))known.add(s.fortress);
      const works=FORT().filter(s=>known.has(s.fortress)||canSee(s)).map(s=>viewSide(s.side===side?copyScalars(s):pick(s,workKeys)));
      const wounded=(root.__MEDICS_V1__?.wounded()||[]).filter(canSee).map(w=>({...viewSide(copyScalars(w)),u:viewSide(pick(w.u,visibleKeys))}));
      const woundedById=new Map(wounded.map(w=>[w.id,w]));
      const teams=(root.__MEDICS_V1__?.teams()||[]).filter(canSee).map(t=>({...viewSide(copyScalars(t)),target:woundedById.get(t.target?.id)||null}));
      const carts=(root.__ARMY_SUPPLY_V1__?.carts()||[]).filter(canSee).map(c=>viewSide(pick(c,['id','side','x','y','facing','moving','state','load'])));
      const animals=(root.__WILDLIFE_V1__?.animals()||[]).filter(canSee).map(a=>pick(a,['id','kind','x','y','facing','state']));
      const grenades={};
      for(const key of ['flying','bursts','scorches'])grenades[key]=(root.__GRENADES_V1__?.[key]()||[]).filter(g=>key==='flying'?canSee({x:g.x0,y:g.y0,side:g.side})&&canSee({x:g.x1,y:g.y1}):canSee(g)).map(copyScalars);
      // What guns did to the ground: the last shot holes, and canister sweeping it.
      const short=(v,n=10)=>Math.round(v*n)/n,shot={
        craters:(root.__BATTLE_DEPTH_V1__?.craters()||[]).slice(-40).filter(c=>elapsed-c.t<90&&canSee(c)).map(c=>[short(c.x,1),short(c.y,1),short(c.dx),short(c.dy),short(c.t,100)]),
        sprays:(root.__CAVALRY_ARTILLERY_V1__?.sprays()||[]).filter(c=>elapsed-c.t<2&&canSee(c)).map(c=>[short(c.x,1),short(c.y,1),short(c.a,100),short(c.t,100)])};
      const battle=root.__BATTLE__?.state();
      let winner=battle?.result?.winner||null;
      if(gameOver&&!winner){const alive=s=>buildings.some(b=>!b.dead&&b.side===s&&b.type==='towncenter')||units.some(u=>!u.dead&&u.side===s&&u.type!=='worker');winner=alive('france')?'france':alive('britain')?'britain':'draw';}
      return {elapsed,world:{...WORLD},economy:{...economies[side]},units:unitViews,buildings:buildingViews,groups,
        resources:resourceViews,projectiles:shots,trenches,works,wounded,teams,carts,villages:root.__VILLAGE_TRADES_V1__?.view(side,canSee)||[],ships:(SHIPS()?.view(side)||[]).filter(canSee).map(viewSide),camps:root.__CAMP_V1__?.view(side,canSee)||[],pits:root.__PITS_V1__?.view()||[],animals,grenades,shot,deaths:[...deaths.values()].filter(d=>canSee(d.u)).map(d=>d.u.id),weather:root.__WEATHER_V1__?.state(),territories:root.__TERRITORIES__?.state(),battle,gameOver,winner};
    }
    const authority=root.NRTS_MATCH_AUTHORITY.create({unit:id=>units.find(u=>u.id===id),building:id=>buildings.find(b=>b.id===id),world:()=>WORLD,
      apply,step:dt=>{for(let i=0;i<3&&!gameOver;i++)update(dt/3);},snapshotFor},{hz:20});
    authority.addPlayer('france','france');authority.addPlayer('britain','britain');
    const transport={france:null,britain:null};
    function advance(commands=[],running=true,snapshot=true,seconds=.05){
      const receipts=commands.map(c=>({side:c.side,...authority.submit(c.side,c.command)}));
      if(running)authority.advance(seconds);
      return {receipts,...(snapshot?{views:{france:authority.snapshotFor('france'),britain:authority.snapshotFor('britain')}}:{})};
    }
    root.__ONLINE_SIM_V1__=Object.freeze({
      advance,
      advanceTransport(commands=[],running=true,snapshot=true,seconds=.05,epochs={france:1,britain:1}){
        const result=advance(commands,running,false,seconds);
        if(!snapshot)return result;
        const packets={};
        for(const side of ['france','britain']){
          const epoch=epochs[side];
          if(!epoch){transport[side]=null;continue;}
          if(transport[side]?.epoch!==epoch)transport[side]={epoch,encoder:root.NRTS_STATE_DELTA.createEncoder()};
          packets[side]={epoch,packet:transport[side].encoder.encode(authority.snapshotFor(side))};
        }
        return {...result,packets};
      },
      stats:()=>authority.stats()
    });
    return;
  }

  const baseRegiment=getRegiment, baseMembers=regimentMembers;
  // The name exists from the start: asking a page for a name it does not have goes past every layer of it, and this
  // is asked thousands of times a step.
  if(!('__ONLINE_MATCH_V1__' in root))root.__ONLINE_MATCH_V1__=undefined;
  // Only a page that has joined a match asks the list of the server; nobody else pays for the question.
  getRegiment=function(id){const match=root.__ONLINE_MATCH_V1__;return match!==undefined&&match.active?regiments.find(r=>r.id===id&&!r.destroyed)||null:baseRegiment(id);};
  regimentMembers=function(r){return root.__ONLINE_MATCH_V1__?.active?units.filter(u=>!u.dead&&r.memberIds.includes(u.id)):baseMembers(r);};
  let initial=true, receivedAt=0, serverElapsed=0, snapshotTime=0;
  const positions=new Map(),targets=new Map();
  const remoteWounds=[],remoteTeams=[],remoteWoundById=new Map();let medicsInstalled=false;
  function reconcile(list,rows,blank){
    const map=new Map(list.map(e=>[e.id,e]));
    const keep=[];
    for(const row of rows){const obj=map.get(row.id)||(blank?blank():{});for(const key of Object.keys(obj))if(!(key in row)){if(blank)obj[key]=undefined;else delete obj[key];}Object.assign(obj,row);keep.push(obj);}
    list.splice(0,list.length,...keep);
  }
  function receive(view){
    const s=view.state, now=performance.now();
    const deadIds=new Set(s.deaths);for(const u of units)if(deadIds.has(u.id))u.dead=true;
    for(const u of units)positions.set(u.id,{x:u.x,y:u.y,facing:u.facing});
    reconcile(units,s.units,blankUnit);reconcile(buildings,s.buildings);reconcile(regiments,s.groups,blankRegiment);reconcile(resources,s.resources);
    if(root.__FIELDWORKS_V1__){const had=FORT().length;reconcile(FORT(),s.works||[]);if(had||FORT().length)fortsChanged();}
    targets.clear();for(const u of s.units)targets.set(u.id,u);
    projectiles.splice(0,projectiles.length,...s.projectiles);particles.length=0;
    const trenches=root.__REGIMENT_ORDERS_V1__?.trenches();if(trenches)trenches.splice(0,trenches.length,...s.trenches);
    const animals=root.__WILDLIFE_V1__?.animals();if(animals)animals.splice(0,animals.length,...s.animals);
    for(const key of ['flying','bursts','scorches']){const list=root.__GRENADES_V1__?.[key]();if(list)list.splice(0,list.length,...s.grenades[key]);}
    const holes=root.__BATTLE_DEPTH_V1__?.craters(),sprays=root.__CAVALRY_ARTILLERY_V1__?.sprays();
    if(holes)holes.splice(0,holes.length,...(s.shot?.craters||[]).map(([x,y,dx,dy,t])=>({x,y,dx,dy,t})));
    if(sprays)sprays.splice(0,sprays.length,...(s.shot?.sprays||[]).map(([x,y,a,t])=>({x,y,a,t})));
    root.__ARMY_SUPPLY_V1__?.receive(s.carts||[]);root.__VILLAGE_TRADES_V1__?.receive(s.villages);root.__CAMP_V1__?.receive(s.camps);SHIPS()?.receive(s.ships||[]);root.__PITS_V1__?.receive(s.pits);
    const M=root.__MEDICS_V1__;
    if(M){
      for(const w of s.wounded){const old=remoteWoundById.get(w.id)||{};Object.assign(old,w);remoteWoundById.set(w.id,old);}
      const woundIds=new Set(s.wounded.map(w=>w.id));for(const id of remoteWoundById.keys())if(!woundIds.has(id))remoteWoundById.delete(id);
      remoteWounds.splice(0,remoteWounds.length,...remoteWoundById.values());remoteTeams.splice(0,remoteTeams.length,...s.teams.map(t=>({...t,target:remoteWoundById.get(t.target?.id)||null})));
      if(!medicsInstalled){root.__MEDICS_V1__={...M,wounded:()=>remoteWounds,byId:id=>remoteWoundById.get(id)||null,isWounded:id=>remoteWoundById.has(id),teams:()=>remoteTeams};medicsInstalled=true;}
    }
    for(const id of positions.keys())if(!targets.has(id))positions.delete(id);
    for(const u of [...selectedUnits])if(!units.includes(u)||u.dead)selectedUnits.delete(u);
    if(!buildings.includes(selectedBuilding))selectedBuilding=null;
    Object.assign(WORLD,s.world);Object.assign(economies.france,s.economy);
    economies.britain={food:0,wood:0,iron:0,stone:0,gold:0,bread:0,planks:0,steel:0,leather:0,popCap:0};
    root.__WEATHER_V1__?.receive(s.weather);
    root.__TERRITORIES__?.receive(s.territories);
    serverElapsed=s.elapsed;receivedAt=now;snapshotTime=Math.min(160,Math.max(50,now-(snapshotTime?root.__ONLINE_MATCH_V1__.lastReceivedAt:now-100)));
    elapsed=s.elapsed;gameOver=s.gameOver;root.__VISION_EPOCH__=(root.__VISION_EPOCH__||0)+1;
    if(initial){const own=units.filter(u=>u.side==='france'),center=own.length?centroid(own):buildings.find(b=>b.side==='france'&&b.type==='towncenter');if(center){camera.x=center.x;camera.y=center.y;}selectedUnits.clear();initial=false;}
    root.__BATTLE__?.receive(s.battle,view.side);
    if(s.gameOver&&!s.battle?.result)showBattleOutcome(s.winner==='draw'?'GELIJKSPEL':s.winner===view.side?'OVERWINNING!':'NEDERLAAG','De online veldslag is afgelopen.');
    else messageEl.classList.add('hidden');
    // Positions arrive many times a second. Rebuilding every action button on
    // every packet can remove it between pointer-down and pointer-up (mobile in
    // particular). The HUD signature and subsystem hooks refresh changed actions.
    updateHud();
  }
  function frame(now,dt){
    const online=root.__ONLINE_MATCH_V1__, 
      // A frame's own time can lie just before the view that came in after it began: never step back beyond where a man was.
      t=Math.max(0,Math.min(1,(now-receivedAt)/Math.max(50,snapshotTime)));
    for(const u of units){const from=positions.get(u.id);const to=targets.get(u.id);if(!from||!to)continue;
      u.x=from.x+(to.x-from.x)*t;u.y=from.y+(to.y-from.y)*t;
      let angle=to.facing-from.facing;angle=Math.atan2(Math.sin(angle),Math.cos(angle));u.facing=from.facing+angle*t;
      u.renderPrevXV071=u.x;u.renderPrevYV071=u.y;u.renderPrevFacingV071=u.facing;
    }
    SHIPS()?.glide(t);
    elapsed=online.phase==='playing'?Math.max(0,serverElapsed-.1)+Math.min(.1,Math.max(0,now-receivedAt)/1000):serverElapsed;
    if(typeof V071_RENDER_ALPHA!=='undefined')V071_RENDER_ALPHA=1;
    const speed=520/camera.zoom*dt;
    if(keys.has('w')||keys.has('arrowup'))camera.y-=speed;if(keys.has('s')||keys.has('arrowdown'))camera.y+=speed;
    if(keys.has('a')||keys.has('arrowleft'))camera.x-=speed;if(keys.has('d')||keys.has('arrowright'))camera.x+=speed;
    clampCamera();
    if(typeof markExploredV06==='function')markExploredV06();
  }
  function reset(){
    initial=true;receivedAt=serverElapsed=snapshotTime=0;
    positions.clear();targets.clear();remoteWounds.length=remoteTeams.length=0;remoteWoundById.clear();
    units.length=buildings.length=regiments.length=resources.length=projectiles.length=particles.length=0;FORT().length=0;
    selectedUnits.clear();selectedBuilding=null;buildMode=null;keys.clear();elapsed=0;gameOver=false;
    root.__BATTLE__?.resetRemote();
    root.NRTS?.events?.emit?.('game:reset',{previousElapsed:0,previousUnitCount:0,previousRegimentCount:0});
    root.__VISION_EPOCH__=(root.__VISION_EPOCH__||0)+1;
  }
  root.__ONLINE_VIEW_V1__=Object.freeze({receive,frame,reset});
})(window);
