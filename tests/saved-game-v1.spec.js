const { test, expect } = require('@playwright/test');
test.describe.configure({ timeout: 150000 });
const URL_ = '/play.html?view=iso&test=bewaar&bewaar=1&gpu=off&licht=1';
const ready = page => page.waitForFunction(() => window.__SAVED_GAME_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });

// Everything of a battle on the river map, played for a while so that every list has something in it.
async function play(page) {
  await page.goto(URL_); await ready(page);
  await page.evaluate(() => {
    Object.assign(economies.france, { food: 5000, wood: 5000, stone: 5000, planks: 500, steel: 500, bread: 500 });
    for (const [type, x, y] of [['barracks', 900, 1300], ['camp', 1500, 1800], ['hospital', 1500, 1500]]) createBuilding('france', type, x, y, true);
    __FORTRESS_V1__.raise('france', 4900, 2350, true);
    makeInfantryRegimentScenarioV062('france', 2300, 2300, 18); makeInfantryRegimentScenarioV062('britain', 2300, 2130, 18);
    window.marcher = makeInfantryRegimentScenarioV062('france', 1800, 1500, 18).id; orderGroupPathV06(getRegiment(marcher), 3300, 2500, 'column');
  });
  for (let i = 0; i < 12; i++) await page.evaluate(() => { for (let k = 0; k < 20; k++) RTS_SIM.step(.1); });
}
const count = page => page.evaluate(() => ({ units: units.length, buildings: buildings.length, resources: resources.length, regiments: regiments.length, works: __FIELDWORKS_V1__.works().length, wounded: __MEDICS_V1__.wounded().length,
  seen: exploredCells.size, elapsed: Math.round(elapsed), nextId, food: Math.round(economies.france.food), forts: __FORTRESS_V1__.forts().length, fronts: __TERRITORIES__.state().points.map(p => p.owner), carts: __ARMY_SUPPLY_V1__.all().length, homes: __VILLAGE_TRADES_V1__.villages().length }));

test('a battle is saved, opened again under its own address, and goes on', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await play(page); const before = await count(page); expect(before.works).toBeGreaterThan(100);
  expect(await page.evaluate(() => __SAVED_GAME_V1__.save(true))).toBe(true);
  expect(page.url()).toContain('hervat=slag-');
  await page.reload(); await ready(page); expect(await page.evaluate(() => __SAVED_GAME_V1__.ready)).toBe(true);
  expect(await count(page)).toEqual(before);
  // What points at one another does so again, and the marching regiment gets on.
  const linked = await page.evaluate(() => ({ men: regiments.every(r => r.destroyed || regimentMembers(r).length > 0), aims: units.every(u => !u.resourceTarget || resources.includes(u.resourceTarget)), marcher: regiments.filter(r => r.path && r.finalTarget?.x === 3300).length }));
  expect(linked).toEqual({ men: true, aims: true, marcher: 1 });
  const was = await page.evaluate(() => { const r = regiments.find(q => q.finalTarget?.x === 3300), c = centroid(regimentMembers(r)); return { x: c.x, id: r.id, food: economies.france.food }; });
  for (let i = 0; i < 6; i++) await page.evaluate(() => { for (let k = 0; k < 20; k++) RTS_SIM.step(.1); });
  const now = await page.evaluate(id => { const c = centroid(regimentMembers(getRegiment(id))); return { x: c.x, elapsed }; }, was.id);
  expect(now.x).toBeGreaterThan(was.x + 60); expect(now.elapsed).toBeGreaterThan(before.elapsed + 10);
  expect(await page.evaluate(() => __SAVED_GAME_V1__.stats().failed)).toBe(0); expect(errors).toEqual([]);
});

test('the menu offers the battle that was left, and can wipe it', async ({ page }) => {
  await page.goto('/?view=iso'); await expect(page.locator('#startSaved')).toBeHidden();
  await page.goto(`${URL_}&kaart=eilanden`); await ready(page);
  await page.evaluate(() => { for (let k = 0; k < 250; k++) RTS_SIM.step(.1); });
  await page.evaluate(() => document.getElementById('mainMenuButton').click());        // leaving saves it
  await expect(page.locator('#startResume')).toBeVisible();
  await expect(page.locator('#startResume')).toContainText('De Eilanden');
  const href = await page.locator('#startResume').getAttribute('href'); expect(href).toContain('kaart=eilanden'); expect(href).toContain('hervat=slag-');
  await page.locator('#startResume').click(); await ready(page); expect(await page.evaluate(() => __SAVED_GAME_V1__.ready)).toBe(true);
  expect(await page.evaluate(() => elapsed)).toBeGreaterThan(24);
  await page.goto('/?view=iso'); const bin = page.locator('.saved-first .saved-bin');
  await bin.click(); await expect(page.locator('#startResume')).toBeVisible(); await bin.click();
  await expect(page.locator('#startSaved')).toBeHidden();
});

test('a battle that cannot be read makes way for a new one, and a decided one is taken off the shelf', async ({ page }) => {
  await page.goto(URL_); await ready(page);
  await page.evaluate(() => NRTS_SAVED_GAMES.put({ id: 'slag-stuk', at: Date.now(), map: 'rivierdal', elapsed: 90 }, '{"format":1,"lists":{"units":[{}]}}'));
  await page.goto(`${URL_}&hervat=slag-stuk`); await ready(page);
  expect(await page.evaluate(() => __SAVED_GAME_V1__.ready)).toBe(false);
  expect(await page.evaluate(() => units.length)).toBeGreaterThan(5); expect(page.url()).not.toContain('hervat');
  await page.evaluate(() => { RTS_SIM.step(.1); return __SAVED_GAME_V1__.save(true); });
  expect(await page.evaluate(() => NRTS_SAVED_GAMES.list().length)).toBe(2);
  await page.evaluate(() => { gameOver = true; });
  await expect.poll(() => page.evaluate(() => NRTS_SAVED_GAMES.list().map(s => s.id))).toEqual(['slag-stuk']);
});
