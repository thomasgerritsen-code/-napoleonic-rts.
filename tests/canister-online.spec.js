const{test,expect}=require('@playwright/test');
const{readyPlayers}=require('./helpers/online-ready');
const{createServer}=require('../server/index');
test.use({trace:'off'});
test('both online players see the shot holes and the canister of guns in their sight',async({browser})=>{
 test.setTimeout(120000);let app,simulation;const contexts=[],errors=[];
 const host={healthy:()=>true,close:async()=>{},create:async()=>{
  const c=await browser.newContext();contexts.push(c);await c.addInitScript(()=>window.__NRTS_SERVER__=true);simulation=await c.newPage();simulation.on('pageerror',e=>errors.push(e.message));await simulation.goto(`http://127.0.0.1:${app.address.port}/play.html?view=iso&test=canister-authority`);await simulation.waitForFunction(()=>window.__ONLINE_SIM_V1__&&window.__BATTLE_DEPTH_V1__&&window.__CAVALRY_ARTILLERY_V1__);
  return{close:()=>c.close(),advance:(commands,running,snapshot,seconds,epochs)=>simulation.evaluate(v=>JSON.parse(JSON.stringify(__ONLINE_SIM_V1__.advanceTransport(v.commands,v.running,v.snapshot,v.seconds,v.epochs))),{commands,running,snapshot,seconds,epochs})};
 }};
 try{
  app=await createServer({port:0,bind:'127.0.0.1',simulationHost:host,allowedOrigins:'http://127.0.0.1:4173'});
  const ca=await browser.newContext(),cb=await browser.newContext();contexts.push(ca,cb);const a=await ca.newPage(),b=await cb.newPage();for(const p of[a,b])p.on('pageerror',e=>errors.push(e.message));
  await a.goto('/?view=iso&gpu=off&server='+encodeURIComponent(`ws://127.0.0.1:${app.address.port}/multiplayer`));await a.click('#startMultiplayer');await a.click('#onlineHost');await expect.poll(()=>a.inputValue('#onlineRoom'),{timeout:40000}).toMatch(/^[A-Z2-9]{8}$/);await b.goto(await a.inputValue('#onlineInvite'));await readyPlayers(a,b);
  for(const p of[a,b])await p.waitForFunction(()=>__ONLINE_MATCH_V1__.phase==='playing');
  // Two sturdy men facing each other, and what a gun would leave between them.
  await simulation.evaluate(()=>{for(const[s,x]of[['france',3700],['britain',3900]]){const u=createUnit(s,'worker',x,2300);u.hp=u.maxHp=1e5;}
   __BATTLE_DEPTH_V1__.craters().push({x:3800,y:2310,dx:1,dy:0,t:elapsed},{x:7600,y:4700,dx:1,dy:0,t:elapsed});
   window.__spray=setInterval(()=>{const l=__CAVALRY_ARTILLERY_V1__.sprays();l.splice(0,l.length,{x:3750,y:2300,a:.25,t:elapsed});},50);});
  for(const p of[a,b]){
   await expect.poll(()=>p.evaluate(()=>__BATTLE_DEPTH_V1__.craters().map(c=>[c.x,c.y,c.dx])),{timeout:20000}).toEqual([[3800,2310,1]]);
   await expect.poll(()=>p.evaluate(()=>__CAVALRY_ARTILLERY_V1__.sprays().map(c=>[c.x,c.y,c.a])[0]),{timeout:20000}).toEqual([3750,2300,.25]);
  }
  expect(errors).toEqual([]);
 }finally{await app?.close();await Promise.all(contexts.map(c=>c.close().catch(()=>{})));}
});
