const {test,expect}=require('@playwright/test');
test.describe.configure({timeout:120000});
// What fifteen horsemen do to thirty foot, and what is left of their regiment half a minute later.
async function charge(page,how){
  await page.goto('/play.html?view=iso&test=cavalry');await page.waitForFunction(()=>window.__NERVE_V1__&&window.__BATTLE_COHESION_V1__&&document.readyState==='complete');
  return page.evaluate(how=>{
    resetGame();requestAnimationFrame=()=>0;for(const n of ['aiMilitaryOrder','aiDevelop','aiCommanderMilitaryOrderV1','aiOrderReg'])window[n]=()=>{};
    let seed=7;Math.random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
    const X=3700,Y=2300,foot=[];for(let i=0;i<30;i++)foot.push(createUnit('britain','infantry',X+420+i%6*16,Y+(i/6|0)*16));foot.push(createUnit('britain','officer',X+420,Y-20),createUnit('britain','drummer',X+440,Y-20));
    const line=createRegiment('britain',foot);orderGroupPathV06(line,X+420,Y,how==='square'?'square':'line',how==='flank'?-Math.PI/2:Math.PI);
    const horse=[];for(let i=0;i<14;i++)horse.push(createUnit('france','cavalry',X-60+i%4*30,Y+(i/4|0)*30));const officer=createUnit('france','officer',X-80,Y+30);__TROOPS_V1__.applyTroop(officer,'mounted');horse.push(officer);
    const reg=createCavalryRegimentV06('france',horse),run=n=>{for(let i=0;i<n;i++){__REGIMENT_ORDERS_V1__.trenches().length=0;RTS_SIM.step(.1);}};run(60);
    orderGroupPathV06(reg,X+420,Y,'line',0);const phases=new Set();for(let i=0;i<40;i++){run(10);phases.add(reg.cohesionPhase);}
    return {destroyed:reg.destroyed,members:regimentMembers(reg).length,turned:phases.has('withdrawing'),phase:reg.cohesionPhase,killed:foot.filter(u=>u.dead).length};
  },how);
}
test('a line in front throws the horse back; they gallop off, rally and are a regiment again',async({page})=>{
  const r=await charge(page,'front');expect(r).toMatchObject({destroyed:false,turned:true});expect(['ready','steady']).toContain(r.phase);expect(r.members).toBeGreaterThan(8);
});
test('a square costs the horse more than it costs the foot, but not the whole regiment',async({page})=>{
  const r=await charge(page,'square');expect(r).toMatchObject({destroyed:false,turned:true});expect(r.killed).toBeLessThan(3);
});
test('a line taken in the flank is ridden down',async({page})=>{
  const r=await charge(page,'flank');expect(r.killed).toBeGreaterThan(4);
});
