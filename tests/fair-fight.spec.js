const {test,expect}=require('@playwright/test');
test.describe.configure({timeout:150000});
// Two regiments of foot a side, the same men and muskets: neither flag may be worth more than the other. (The British
// commander's regiments braced by themselves, the player's only at the press of a button: 35 men were left against 8.)
test('equal lines, equal chances: neither side wins them all, with the British commander on the defensive',async({page})=>{
  await page.goto('/play.html?view=iso&test=fair');await page.waitForFunction(()=>window.__REGIMENT_ORDERS_V1__&&window.__NERVE_V1__&&document.readyState==='complete');
  const r=await page.evaluate(()=>{
    requestAnimationFrame=()=>0;for(const n of ['aiMilitaryOrder','aiDevelop','aiCommanderMilitaryOrderV1','aiOrderReg'])window[n]=()=>{};
    let seed=11;Math.random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};const X=3600,Y=2300,sum={france:0,britain:0},wins={france:0,britain:0};
    const inf=(s,x,y,f)=>{const u=[];for(let i=0;i<24;i++)u.push(createUnit(s,'infantry',x+i%6*16,y+(i/6|0)*16));u.push(createUnit(s,'officer',x,y-20),createUnit(s,'drummer',x+20,y-20));const q=createRegiment(s,u);for(const m of u)__TROOPS_V1__.applyTroop&&(m.troop=null);orderGroupPathV06(q,x,y,'line',f);return q;};
    for(let n=0;n<8;n++){
      resetGame();AI_COMMANDER_V1.state='DEFEND';const west=n%2?'britain':'france',east=n%2?'france':'britain',W=[],E=[];
      for(let i=0;i<2;i++){W.push(inf(west,X-180,Y-110+i*220,0));E.push(inf(east,X+300,Y-110+i*220,Math.PI));}
      const run=k=>{for(let i=0;i<k;i++){__REGIMENT_ORDERS_V1__.trenches().length=0;RTS_SIM.step(.1);}},left=s=>units.filter(u=>!u.dead&&!u.routing&&u.side===s&&u.type!=='worker').length;run(60);
      const go=(A,B)=>{for(const q of A){if(q.destroyed||q.cohesionPhase&&q.cohesionPhase!=='steady')continue;const c=centroid(regimentMembers(q)),e=B.filter(z=>!z.destroyed).map(z=>centroid(regimentMembers(z))).sort((a,b)=>Math.hypot(a.x-c.x,a.y-c.y)-Math.hypot(b.x-c.x,b.y-c.y))[0];if(!e)continue;const d=Math.hypot(e.x-c.x,e.y-c.y);if(d<170)continue;const a=Math.atan2(e.y-c.y,e.x-c.x);orderGroupPathV06(q,c.x+Math.cos(a)*(d-140),c.y+Math.sin(a)*(d-140),'line',a);}};
      for(let t=0;t<60;t++){if(t%8===0){if(t%16){go(W,E);go(E,W);}else{go(E,W);go(W,E);}}run(10);if(!left('france')||!left('britain'))break;}
      const f=left('france'),b=left('britain');sum.france+=f;sum.britain+=b;if(f>b)wins.france++;else if(b>f)wins.britain++;
    }
    return {sum,wins};
  });
  expect(r.wins.france).toBeGreaterThan(0);expect(r.wins.britain).toBeGreaterThan(0);
  expect(r.sum.france/Math.max(1,r.sum.britain)).toBeGreaterThan(.45);expect(r.sum.britain/Math.max(1,r.sum.france)).toBeGreaterThan(.45);
});

test('grenadiers beat an equal regiment of the line more often than not, but never for nothing',async({page})=>{
  await page.goto('/play.html?view=iso&test=fair');await page.waitForFunction(()=>window.__REGIMENT_ORDERS_V1__&&window.__GRENADES_V1__&&window.__NERVE_V1__&&document.readyState==='complete');
  const r=await page.evaluate(()=>{
    requestAnimationFrame=()=>0;window.__NRTS_HUMAN_BRITAIN__=true;for(const n of ['aiMilitaryOrder','aiDevelop','aiCommanderMilitaryOrderV1','aiOrderReg'])window[n]=()=>{};
    let seed=5;Math.random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};const X=2300,Y=3500,out=[];
    const inf=(s,x,f,kind)=>{const u=[];for(let i=0;i<24;i++){const m=createUnit(s,'infantry',x+i%6*16,Y+(i/6|0)*16);if(kind)__TROOPS_V1__.applyTroop(m,kind);u.push(m);}u.push(createUnit(s,'officer',x,Y-20),createUnit(s,'drummer',x+20,Y-20));const q=createRegiment(s,u);orderGroupPathV06(q,x,Y,'line',f);return q;};
    for(let n=0;n<5;n++){
      resetGame();const me=n%2?'britain':'france',A=inf(me,X-150,0,'grenadier'),B=inf(me==='france'?'britain':'france',X+250,Math.PI);
      const run=k=>{for(let i=0;i<k;i++){__REGIMENT_ORDERS_V1__.trenches().length=0;RTS_SIM.step(.1);}},left=q=>q.destroyed?0:regimentMembers(q).length;run(60);
      for(let t=0;t<90&&!A.destroyed&&!B.destroyed;t++){if(t%8===0&&(!A.cohesionPhase||A.cohesionPhase==='steady')){const a=centroid(regimentMembers(A)),b=centroid(regimentMembers(B)),d=Math.hypot(b.x-a.x,b.y-a.y),w=Math.atan2(b.y-a.y,b.x-a.x);if(d>175)orderGroupPathV06(A,a.x+Math.cos(w)*(d-150),a.y+Math.sin(w)*(d-150),'line',w);}run(10);}
      out.push([left(A),left(B)]);
    }
    return out;
  });
  expect(r.reduce((n,q)=>n+q[0],0)).toBeGreaterThan(r.reduce((n,q)=>n+q[1],0));
  for(const [own] of r)expect(own).toBeLessThan(24);
});
