const { test, expect } = require('@playwright/test');
// The foundry's menu: one button a gun, however often the screen is drawn anew.
test('the foundry offers each gun once, in place, and says what is missing', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/play.html?view=iso&licht=1&test=foundry', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__CRAFTS_V1__ && window.__HOUSEHOLD_V1__ && document.readyState === 'complete');
  const r = await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
    const t = aiFrenchTC(), f = createBuilding('france', 'foundry', t.x + 330, t.y + 260, true), shown = () => [...actionsEl.querySelectorAll('[data-action^="train-"]')].filter(b => !b.classList.contains('menu-hidden')).map(b => b.dataset.action);
    const draw = () => { for (let i = 0; i < 12; i++) updateHud(); return shown(); }, small = a => actionsEl.querySelector(`[data-action="${a}"]`).textContent;
    selectedUnits.clear(); selectedBuilding = f; elapsed = 300; Object.assign(economies.france, { steel: 0 });
    const poor = draw(), missing = small('train-heavy12'), plain = small('train-artillery');
    Object.assign(economies.france, { food: 3000, wood: 3000, iron: 3000, steel: 3000, bread: 3000, planks: 3000, leather: 3000 });
    const rich = draw(); actionsEl.querySelector('[data-action="train-heavy12"]').click(); draw();
    return { poor, rich, missing, plain, queue: f.queue.map(q => q.troop), after: shown().length };
  });
  expect(r.poor.sort()).toEqual(['train-artillery', 'train-heavy12', 'train-horseart', 'train-howitzer']);
  expect(r.rich.sort()).toEqual(r.poor);
  expect(r.missing).toContain('staal'); expect(r.missing).toContain('Nog nodig'); expect(r.plain).toContain('Nog nodig');
  expect(r.queue).toEqual(['heavy12']); expect(r.after).toBe(4);
});
