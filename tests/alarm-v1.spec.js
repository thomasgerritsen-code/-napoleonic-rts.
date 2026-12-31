const { test, expect } = require('@playwright/test');
test.use({ trace: 'off' });
// An attack out of sight is told, once, and a tap or the space bar goes there.
const open = async page => {
  await page.goto('/play.html?view=iso&test=alarm&gpu=off&licht=1'); await page.waitForFunction(() => window.__ALARM_V1__ && window.RTS_SIM);
  await page.evaluate(() => {
    for (const f of ['aiMilitaryOrder', 'aiCommanderMilitaryOrderV1', 'aiOrderReg']) window[f] = () => {};
    window.house = createBuilding('france', 'house', 2200, 3400, true); window.foe = createUnit('britain', 'cavalry', 2300, 3420); window.own = createUnit('france', 'cavalry', 2100, 3420);
    camera.x = 800; camera.y = 900; camera.zoom = .8; clampCamera(); __ALARM_V1__.look(); __ALARM_V1__.look();
    window.kinds = () => __ALARM_V1__.notes().map(n => n.kind);
  });
};
test('a house attacked elsewhere brings a note that leads there; the same fight is told once, a fire again', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => kinds())).toEqual([]);
  // Wear without an enemy about is no attack.
  expect(await page.evaluate(() => { const b = createBuilding('france', 'house', 5200, 4300, true); __ALARM_V1__.look(); b.hp -= 10; __ALARM_V1__.look(); return kinds(); })).toEqual([]);
  expect(await page.evaluate(() => { house.hp -= 20; __ALARM_V1__.look(); return kinds(); })).toEqual(['building']);
  const note = page.locator('#alarms button'); await expect(note).toHaveText('Je woning wordt aangevallen'); await note.click();
  const there = await page.evaluate(() => [Math.hypot(camera.x - house.x, camera.y - house.y) < 300, kinds().length]); expect(there).toEqual([true, 0]);
  expect(await page.evaluate(() => { camera.x = 800; camera.y = 900; clampCamera(); house.hp -= 5; __ALARM_V1__.look(); return kinds(); })).toEqual([]);
  expect(await page.evaluate(() => { house.burning = .3; __ALARM_V1__.look(); return kinds(); })).toEqual(['fire']);
  await page.keyboard.press(' '); expect(await page.evaluate(() => Math.hypot(camera.x - house.x, camera.y - house.y) < 300)).toBe(true);
});
test('what one sees happen, and what happens to the enemy, needs no note', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => { camera.x = house.x; camera.y = house.y; clampCamera(); own.hp -= 5; __ALARM_V1__.look(); return kinds(); })).toEqual([]);
  expect(await page.evaluate(() => { camera.x = 800; camera.y = 900; clampCamera(); foe.hp -= 5; __ALARM_V1__.look(); return kinds(); })).toEqual([]);
  // A new battle starts with a clean sheet.
  expect(await page.evaluate(() => { const w = createUnit('france', 'worker', 6000, 900); createUnit('britain', 'cavalry', 6040, 900); __ALARM_V1__.look(); w.hp -= 5; __ALARM_V1__.look(); return kinds(); })).toEqual(['workers']);
  expect(await page.evaluate(() => { resetGame(); __ALARM_V1__.look(); return kinds(); })).toEqual([]);
});
