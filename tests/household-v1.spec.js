const { test, expect, devices } = require('@playwright/test');
const boot = async page => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=household');
  await page.waitForFunction(() => window.__HOUSEHOLD_V1__ && window.__RTS_DEBUG__, null, { timeout: 60_000 });
  await page.evaluate(() => {
    v05PeaceMode = true;
    window.home = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    window.hands = () => units.filter(u => u.side === 'france' && u.type === 'worker' && !u.dead);
    window.run = s => { for (let i = 0; i < s * 20; i++) RTS_SIM.step(.05); };
    window.site = type => { for (let r = 180; r < 700; r += 20) for (let a = 0; a < 24; a++) { const x = home.x + Math.cos(a * Math.PI / 12) * r, y = home.y + Math.sin(a * Math.PI / 12) * r; if (validBuildingSpot(type, x, y) && __UNIT_PLACEMENT__.clear({ x, y }, 'worker')) return { x, y }; } };
  });
  return errors;
};

test('a peasant hands over his load at any side of the house, corners too', async ({ page }) => {
  const errors = await boot(page);
  const r = await page.evaluate(() => {
    const w = home.w / 2, h = home.h / 2, spots = [[w + 12, h + 12], [-w - 12, h + 12], [w + 12, -h - 12], [-w - 12, -h - 12], [w + 14, 0], [0, h + 14]];
    const near = spots.map(([dx, dy]) => atDeliveryYard({ x: home.x + dx, y: home.y + dy }, home)), far = atDeliveryYard({ x: home.x + w + 90, y: home.y }, home);
    // Twelve men around one house keep bringing food in: none stands waiting with a full load.
    for (let i = 0; i < 6; i++) createUnit('france', 'worker', home.x + 130 + i * 16, home.y + 110);
    hands().forEach(u => __HOUSEHOLD_V1__.sendToWork(u, 'food'));
    run(20); const a = economies.france.food; run(40); const b = economies.france.food;
    return { near, far, rate: (b - a) * 1.5 };
  });
  expect(r.near).toEqual([true, true, true, true, true, true]); expect(r.far).toBe(false); expect(r.rate).toBeGreaterThan(1200);
  expect(errors).toEqual([]);
});

test('new peasants find work, a chosen rally point is obeyed, and a field feeds three pairs of hands', async ({ page }) => {
  const errors = await boot(page);
  const r = await page.evaluate(() => {
    const H = __HOUSEHOLD_V1__, before = hands().length; economies.france.food = economies.france.wood = 4000;
    const c = __LUMBER_V1__.findSite('france'); createBuilding('france', 'lumbercamp', c.x, c.y, true); const f = site('farm'); createBuilding('france', 'farm', f.x, f.y, true);
    H.employ(); const employed = H.count('france');
    selectedBuilding = home; queuePlayerUnit('worker'); queuePlayerUnit('worker'); run(17);
    const trained = H.count('france'), added = hands().length - before;
    finishRallyPlacementV06(home.x + 300, home.y + 200, home); selectedBuilding = home; queuePlayerUnit('worker'); run(9);
    const rallied = H.count('france');
    hands().forEach(u => __FARMING_V314__.assignWorker(u, buildings.find(b => b.type === 'farm' && b.side === 'france')));
    hands().slice(3).forEach(u => stopWorkerAtCurrentPosition(u)); run(15); const a = economies.france.food; run(40);
    return { employed, trained, added, rallied, field: (economies.france.food - a) * 1.5 };
  });
  expect(r.employed.idle).toBe(0); expect(r.employed.food).toBeGreaterThan(r.employed.wood); expect(r.employed.wood).toBeGreaterThan(0);
  expect(r.added).toBe(2); expect(r.trained.idle).toBe(0); expect(r.rallied.idle).toBe(1);
  expect(r.field).toBeGreaterThan(330);
  expect(errors).toEqual([]);
});

test('builders finish the whole wall first and then go back to their work; one sent away stays there', async ({ page }) => {
  const errors = await boot(page);
  const r = await page.evaluate(() => {
    const F = __FIELDWORKS_V1__, H = __HOUSEHOLD_V1__, men = hands().slice(0, 3); economies.france.wood = 3000;
    men.forEach(u => H.sendToWork(u, 'food'));
    let from; for (let r = 200; r < 700 && !from; r += 20) for (let a = 0; a < 24 && !from; a++) { const x = home.x + Math.cos(a * Math.PI / 12) * r, y = home.y + Math.sin(a * Math.PI / 12) * r, wood = economies.france.wood; if (F.buildWall({ x, y }, { x: x + 180, y }, men)) from = { x, y }; }
    let early = 0; for (let i = 0; i < 2400 && !F.works().every(s => s.complete); i++) { RTS_SIM.step(.05); if (men.some(u => u.task === 'gather')) early++; }
    const pieces = F.works().length, done = F.works().every(s => s.complete); run(2);
    const back = men.map(u => H.jobOf(u));
    const b = site('house'), one = men[0], house = createBuilding('france', 'house', b.x, b.y, false);
    Object.assign(one, { task: 'build', buildingTarget: house, targetX: b.x, targetY: b.y }); run(1);
    selectedUnits.clear(); selectedBuilding = null; selectedUnits.add(one); const tx = one.x + 120, ty = one.y + 160; issueMove(tx, ty); house.complete = true; run(12);
    return { early, pieces, done, back, away: Math.hypot(one.x - tx, one.y - ty) };
  });
  expect(r.pieces).toBeGreaterThan(4); expect(r.done).toBe(true); expect(r.early).toBe(0); expect(r.back).toEqual(['food', 'food', 'food']); expect(r.away).toBeLessThan(60);
  expect(errors).toEqual([]);
});

for (const [name, device] of [['computer', null], ['phone', devices['Pixel 7']]]) test(`the household panel shows income and moves peasants on a ${name}`, async ({ browser }) => {
  const context = await browser.newContext({ ...(device || { viewport: { width: 1280, height: 720 } }), baseURL: test.info().project.use.baseURL });
  try {
    const page = await context.newPage(), errors = await boot(page), press = s => device ? page.locator(s).tap() : page.locator(s).click();
    const chip = page.locator('#idleWorkers'); await expect(chip).toHaveText('6 boeren zonder werk');
    // On a phone the number stands on the button Boeren, and the panel opens from the menu.
    const panel = page.locator('#householdPanel');
    if (device) { await expect(page.locator('[data-go="boeren"] i')).toHaveText('6'); await press('[data-go="boeren"]'); } else await press('#idleWorkers');
    expect(await page.evaluate(() => selectedUnits.size)).toBe(6);
    if (device) { await press('#mobileMenuBtn'); await press('#phoneMenu [data-for="householdPanel"]'); }
    await expect(panel).toBeVisible();
    await press('#householdPanel [data-do="employ"]'); await expect(chip).toBeHidden();
    await expect(panel.locator('tr[data-kind="food"] b')).toHaveText('6');
    await expect(panel.locator('tr[data-kind="wood"] [data-do="more"]')).toBeDisabled();
    await page.evaluate(() => { const c = __LUMBER_V1__.findSite('france'); createBuilding('france', 'lumbercamp', c.x, c.y, true); });
    await expect(panel.locator('tr[data-kind="wood"] [data-do="more"]')).toBeEnabled();
    await press('#householdPanel tr[data-kind="wood"] [data-do="more"]');
    await expect(panel.locator('tr[data-kind="wood"] b')).toHaveText('1'); await expect(panel.locator('tr[data-kind="food"] b')).toHaveText('5');
    await expect.poll(() => page.evaluate(() => { run(1); return __HOUSEHOLD_V1__.income().food; }), { timeout: 30_000, intervals: [450] }).toBeGreaterThan(100);
    await press('#householdPanel tr[data-kind="wood"] [data-do="less"]'); await expect(panel.locator('tr[data-kind="wood"] b')).toHaveText('0');
    await press('#householdPanel [data-do="close"]'); await expect(panel).toBeHidden();
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});
