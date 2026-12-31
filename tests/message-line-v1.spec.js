const { test, expect, devices } = require('@playwright/test');
test.describe.configure({ timeout: 120000 });
const phone = { ...devices['iPhone 13'] }; delete phone.defaultBrowserType;

for (const [name, options] of [['computer', { viewport: { width: 1280, height: 760 } }], ['phone', phone]]) {
  test(`what the game answers can be read on a ${name}`, async ({ browser }) => {
    const context = await browser.newContext(options), page = await context.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
    try {
      await page.goto('/play.html?view=iso&mode=singleplayer&licht=1&gpu=off');
      await page.waitForFunction(() => window.__MESSAGE_LINE_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 90000 });
      const line = page.locator('#messageLine');
      // Too poor for a barracks: how much is short, and where it comes from.
      await page.evaluate(() => { economies.france.planks = 0; economies.france.wood = 150; economies.france.stone = 0; selectedUnits.add(units.find(u => u.side === 'france' && u.type === 'worker')); startBuild('barracks'); });
      await expect(line).toBeVisible(); await expect(line).toContainText(/^Nog nodig: \d+ hout \(houthakkers\)/);
      const box = await line.boundingBox(), size = page.viewportSize(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(size.width); expect(box.y).toBeGreaterThan(40);
      // Nothing under it is blocked, and it goes away by itself.
      expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [box.x + box.width / 2, box.y + box.height / 2])).not.toBe('messageLine');
      await page.evaluate(() => { statusEl.textContent = 'Kazerne gebouwd.'; }); await expect(line).toHaveText('Kazerne gebouwd.');
      await expect(line).toBeHidden({ timeout: 6000 });
      // The same words from a clock do not bring it back time and again.
      const shown = await page.evaluate(() => { const n = __MESSAGE_LINE_V1__.stats().shown; statusEl.textContent = 'Regen.'; return n; });
      for (let i = 0; i < 4; i++) { await page.waitForTimeout(120); await page.evaluate(() => { statusEl.textContent = 'Regen.'; }); }
      expect(await page.evaluate(() => __MESSAGE_LINE_V1__.stats().shown)).toBe(shown + 1); expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}

test('rally masts in one place stand side by side', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=masten&gpu=off'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 90000 });
  const xs = await page.evaluate(() => { const M = __RALLY_MAST_V1__, b = (type, x) => ({ id: 1, type, side: 'france', rallyX: x, rallyY: 500 }); M.begin(); return [b('barracks', 500), b('stable', 505), b('foundry', 900)].map(q => M.drawable(q, q.rallyX, 300, 10, 0, () => {}).area[0]); });
  expect(xs[1] - xs[0]).toBeGreaterThan(20); expect(Math.abs(xs[2] - xs[0] - 400)).toBeLessThan(1);
});
