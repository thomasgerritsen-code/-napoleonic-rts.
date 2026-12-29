const { test, expect } = require('@playwright/test');
// A house grows on its own plot instead of ever more small ones.
test('a house is enlarged twice, holds more people and keeps its damage', async ({ page }) => {
  test.setTimeout(90_000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&gpu=off&test=house-growth'); await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__HOUSE_GROWTH_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    const run = s => { for (let i = 0; i < s * 30; i++) update(1 / 30); }, cap = () => economies.france.popCap;
    economies.france.wood = 1000; const before = cap(), b = window.b = createBuilding('france', 'house', 700, 1250, true); recalcPopCap('france'); const one = cap(); b.hp = b.maxHp / 2;
    selectedUnits.clear(); selectedBuilding = b; actionSignature = ''; updateHud(true);
    return { base: one - before };
  });
  expect(r.base).toBe(15);
  const button = page.locator('[data-action="house-upgrade"]'); await expect(button).toContainText('Groot woonhuis'); await button.evaluate(b => b.click());
  const two = await page.evaluate(() => { const run = s => { for (let i = 0; i < s * 30; i++) update(1 / 30); }, was = economies.france.popCap, busy = b.houseGrowing; run(15); updateHud(true); return { busy, more: economies.france.popCap - was, level: b.houseLevel, share: Math.round(b.hp / b.maxHp * 10) / 10, max: b.maxHp }; });
  expect(two).toEqual({ busy: true, more: 15, level: 2, share: .5, max: 700 });
  await expect(button).toContainText('Herenhuis'); await button.evaluate(b => b.click());
  const three = await page.evaluate(() => { for (let i = 0; i < 23 * 30; i++) update(1 / 30); updateHud(true); const full = economies.france.popCap, again = __HOUSE_GROWTH_V1__.grow(b); b.dead = true; recalcPopCap('france'); return { level: b.houseLevel, again, lost: full - economies.france.popCap }; });
  expect(three).toEqual({ level: 3, again: false, lost: 50 }); expect(errors).toEqual([]);
});
