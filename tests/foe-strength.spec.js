const {test,expect}=require('@playwright/test');
test.describe.configure({timeout:90000});

test('the menu passes on how strong the computer plays, and remembers it',async({page})=>{
  await page.goto('/?view=iso');const foe=()=>page.evaluate(()=>['startSingleplayer','startMultiplayer','startFort','startLearn'].map(id=>new URL(document.getElementById(id).href).searchParams.get('vijand')));
  expect(await foe()).toEqual([null,null,null,null]);
  await page.locator('input[name="vijand"][value="rustig"]').check();
  expect(await foe()).toEqual(['rustig',null,null,null]);await expect(page.locator('#foeStory')).toContainText('Rustig');
  await page.reload();expect(await foe()).toEqual(['rustig',null,null,null]);
  await page.evaluate(()=>localStorage.setItem('nrts-vijand','geducht'));
  await page.reload();expect(await foe()).toEqual(['geducht',null,null,null]);
});

test('a calm opponent comes later with a smaller army, a formidable one sooner with a larger',async({browser})=>{
  const read=async query=>{const page=await browser.newPage();try{await page.goto('/play.html?view=iso&test=foe'+query);await page.waitForFunction(()=>window.__AI_PRESSURE_V1__&&document.readyState==='complete');
    return await page.evaluate(()=>{resetGame();const a=NRTS_CONFIG.ai;return {level:a.level,wave:__AI_PRESSURE_V1__.stats().nextWaveAt,regs:a.desiredInfantryRegiments,interval:a.pressure.interval,wood:economies.britain.wood};});}finally{await page.close();}};
  const [plain,calm,fierce,online]=await Promise.all([read('&mode=singleplayer'),read('&mode=singleplayer&vijand=rustig'),read('&mode=singleplayer&vijand=geducht'),read('&vijand=geducht')]);
  expect(plain).toMatchObject({level:'gewoon',regs:4,interval:180,wood:1100});
  expect(calm.level).toBe('rustig');expect(calm.regs).toBeLessThan(plain.regs);expect(calm.wave).toBeGreaterThan(plain.wave+100);
  expect(fierce.level).toBe('geducht');expect(fierce.regs).toBeGreaterThan(plain.regs);expect(fierce.interval).toBeLessThan(plain.interval);expect(fierce.wood).toBeGreaterThan(plain.wood);
  // Only a battle against the computer asks for it.
  expect(online.level).toBe('gewoon');
});

test('a calm opponent stops training when its army is full, men at sea included',async({page})=>{
  await page.goto('/play.html?view=iso&test=foe&mode=singleplayer&vijand=rustig');await page.waitForFunction(()=>window.__AI_PRESSURE_V1__&&document.readyState==='complete');
  expect(await page.evaluate(()=>{
    resetGame();const most=NRTS_CONFIG.ai.mostMen,b=createBuilding('britain','barracks',7000,4000,true);Object.assign(economies.britain,{food:9000,wood:9000,iron:9000,bread:9000,steel:9000,leather:9000,planks:9000,popCap:900});recalcPopCap=()=>{economies.britain.popCap=900;};
    const first=aiQueue('infantry','barracks');for(let i=0;i<most-1;i++)createUnit('britain','infantry',6500+i%20*24,4200+Math.floor(i/20)*24);
    const full=aiQueue('infantry','barracks'),worker=aiQueue('worker','towncenter');return {first,full,worker,most};
  })).toEqual({first:true,full:false,worker:true,most:56});
});
