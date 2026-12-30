const { test, expect } = require('@playwright/test');
// The year and the army: a whole regiment with one tap, nothing grows in the snow, soldiers
// eat from the store, and the battle is only won when nothing of the enemy is left.
async function open(page) {
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; let q = 11; Math.random = () => { q = q * 16807 % 2147483647; return (q - 1) / 2147483646; }; });
  await page.goto('/play.html?view=iso&gpu=off&licht=1&test=year');
  await page.waitForFunction(() => window.__REGIMENT_ORDER_V1__ && window.__WINTER_LAND_V1__ && window.__RATIONS_V1__ && window.__BATTLE__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
}

test('one tap at the barracks raises a whole regiment, paid as the stores allow', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const b = createBuilding('france', 'barracks', 900, 1300, true), e = economies.france;
    e.popCap = 200; e.food = 600; e.wood = 300;
    selectedUnits.clear(); selectedBuilding = b; actionSignature = ''; updateHud(true);
    const press = () => document.querySelector('[data-action="train-regiment"]').click();
    press();
    for (let i = 0; i < 700; i++) __RTS_DEBUG__.tick(.1);
    const waits = b.regimentWaits, early = regiments.filter(q => q.side === 'france').length;
    Object.assign(e, { food: 4000, wood: 2000, stone: 0, planks: 3000, steel: 3000, leather: 3000, bread: 3000 });
    for (let i = 0; i < 2200 && b.regimentOrder; i++) __RTS_DEBUG__.tick(.1);
    const reg = regiments.filter(q => q.side === 'france').pop(), men = reg ? regimentMembers(reg) : [];
    // A second order can be called off.
    press(); const on = b.regimentOrder; selectedBuilding = b; actionSignature = ''; updateHud(true); press();
    return { waits, early, order: men.filter(u => u.type === 'infantry').length, staff: men.filter(u => u.type !== 'infantry').map(u => u.type).sort(), on, off: b.regimentOrder };
  });
  expect(r.waits).toBe('voorraad'); expect(r.early).toBe(0);
  expect(r.order).toBe(18); expect(r.staff).toEqual(['drummer', 'officer']);
  expect(r.on).toBe(true); expect(r.off).toBe(false);
});

test('the stable raises a cavalry regiment in the same way', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const b = createBuilding('france', 'stable', 900, 1300, true), e = economies.france;
    Object.assign(e, { popCap: 200, food: 9000, wood: 9000, iron: 900, stone: 0, planks: 3000, steel: 3000, leather: 3000, bread: 3000 });
    selectedUnits.clear(); selectedBuilding = b; actionSignature = ''; updateHud(true);
    document.querySelector('[data-action="train-regiment-hussar"]').click();
    for (let i = 0; i < 2200 && b.regimentOrder; i++) __RTS_DEBUG__.tick(.1);
    const reg = regiments.filter(q => q.side === 'france').pop(), men = reg ? regimentMembers(reg) : [];
    return { riders: men.filter(u => u.type === 'cavalry' && u.troop === 'hussar').length, officer: men.some(u => u.troop === 'mounted') };
  });
  expect(r.riders).toBe(6); expect(r.officer).toBe(true);
});

test('in the snow no corn grows and no bush is picked; in spring the peasants go back to the land', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const W = __WINTER_LAND_V1__, home = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    const s = __FIELD_SITES_V1__.nearest(home.x, home.y), b = createBuilding('france', 'farm', s.x, s.y, true);
    const men = units.filter(u => u.side === 'france' && u.type === 'worker'); __FARMING_V314__.assignWorker(men[0], b);
    const bush = resources.filter(q => q.type === 'food' && !q.dead).sort((p, q) => Math.hypot(p.x - home.x, p.y - home.y) - Math.hypot(q.x - home.x, q.y - home.y))[0];
    assignWorkerToResource(men[1], bush);
    const go = n => { for (let i = 0; i < n * 10; i++) __RTS_DEBUG__.tick(.1); };
    elapsed = 240 * 2 + 100; b.cropStock = 20; const a0 = b.cropStock; men[0].x = home.x; go(1); const autumn = b.cropStock - a0;
    elapsed = 240 * 3 + 60; go(20); const food = economies.france.food, stock = b.cropStock, left = bush.amount; go(40);
    const winter = { barren: W.barren(), grown: b.cropStock - stock, picked: left - bush.amount, brought: economies.france.food > food, near: nearestResource('food', home.x, home.y) };
    elapsed = 240 * 4 + 5; const spring = W.growth(); go(30);
    return { autumn, winter, spring, back: men[0].task?.startsWith('farm') && men[0].farmId === b.id, bush: ['gather', 'return'].includes(men[1].task) && (men[1].resourceTarget || men[1].returnResource).type === 'food' };
  });
  expect(r.autumn).toBeGreaterThan(4);
  expect(r.winter).toEqual({ barren: true, grown: 0, picked: 0, brought: false, near: null });
  expect(r.spring).toBeGreaterThan(.5); expect(r.back).toBe(true); expect(r.bush).toBe(true);
});

test('soldiers eat from the store, and lose heart when it is empty', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    for (const u of units) if (u.type === 'worker') { u.task = null; u.preferredResourceType = null; u.resourceExhaustedStop = true; }
    const men = Array.from({ length: 30 }, (_, i) => createUnit('france', 'infantry', 1000 + i * 20, 1300)), e = economies.france;
    const go = n => { for (let i = 0; i < n * 4; i++) __RTS_DEBUG__.tick(.25); };
    e.food = 500; e.bread = 0; go(60); const eaten = 500 - e.food, calm = men[0].morale;
    e.food = 0; go(140); const low = men[0].morale; e.food = 500; go(5);
    return { eaten, rate: __RATIONS_V1__.perMinute('france'), calm, low, alive: men.every(u => !u.dead), hungry: __RATIONS_V1__.hungry('france') };
  });
  expect(r.eaten).toBeGreaterThan(100); expect(r.eaten).toBeLessThan(140); expect(r.rate).toBe(60);
  expect(r.low).toBeLessThan(r.calm - 10); expect(r.low).toBeGreaterThanOrEqual(60); expect(r.alive).toBe(true); expect(r.hungry).toBe(false);
});

test('the battle ends only when the last building and the last soldier are gone', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const foe = side => ({ b: buildings.filter(q => q.side === side && !q.dead), u: units.filter(q => q.side === side && !q.dead && q.type !== 'worker') });
    createUnit('britain', 'infantry', 7000, 4200); createBuilding('britain', 'house', 7000, 4000, true);
    const kill = e => { e.dead = true; e.hp = 0; }, over = () => { checkVictory(); return gameOver; }, all = foe('britain'), out = [];
    kill(all.b.find(q => q.type === 'towncenter')); out.push(over()); const last = __BATTLE__.state().last.britain;
    all.u.forEach(kill); out.push(over()); all.b.forEach(kill); out.push(over());
    return { out, last, winner: __BATTLE__.state().result?.winner };
  });
  expect(r.out).toEqual([false, false, true]); expect(r.last.buildings).toBeGreaterThan(0); expect(r.last.troops).toBeGreaterThan(0); expect(r.winner).toBe('france');
});
