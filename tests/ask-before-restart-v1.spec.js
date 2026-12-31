'use strict';
const { test, expect } = require('@playwright/test');

async function open(page, extra = '') {
  await page.goto('/play.html?view=iso&test=zeker&licht=1' + extra);
  await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__RURAL_LIFE_V1__ && document.readyState === 'complete' && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
}

test('a battle under way is not thrown away at one touch', async ({ page }) => {
  await open(page);
  const reset = page.locator('#resetBtn');
  await page.evaluate(() => __RTS_DEBUG__.tick(.1)); await reset.click();
  expect(await page.evaluate(() => elapsed)).toBeLessThan(1);          // just begun: at once
  await page.evaluate(() => { for (let i = 0; i < 650; i++) RTS_SIM.step(.1); });
  await reset.click();
  await expect(reset).toHaveText('Slag opgeven?');
  expect(await page.evaluate(() => elapsed)).toBeGreaterThan(60);
  await expect(reset).toHaveText('Nieuwe slag', { timeout: 6000 });      // not answered: the battle goes on
  await reset.click(); await reset.click();
  expect(await page.evaluate(() => elapsed)).toBeLessThan(5);
  await expect(reset).toHaveText('Nieuwe slag');
});

test('everyone who walks about a town has a picture, the man of the sawmill too', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page);
  const without = await page.evaluate(() => {
    const h = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    ['sawmill', 'mill', 'smithy', 'market', 'church', 'house'].forEach((t, i) => { const b = createBuilding('france', t, h.x - 420 + i * 170, h.y + 320); b.complete = true; b.progress = 1; });
    const L = __RURAL_LIFE_V1__;
    for (let i = 0; i < 300; i++) { RTS_SIM.step(.1); L.update(elapsed); }
    const folk = L.groups().filter(g => g.dweller).flatMap(g => g.animals.map(a => [g.dweller.type, a.kind]));
    return { sawmill: folk.some(f => f[0] === 'sawmill'), none: folk.filter(f => !L.sheet(f[1], true)) };
  });
  expect(without).toEqual({ sawmill: true, none: [] }); expect(errors).toEqual([]);
});
