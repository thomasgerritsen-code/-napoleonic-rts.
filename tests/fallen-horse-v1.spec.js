const { test, expect } = require('@playwright/test');

// A troop of horse shot down lies this way and that, not as one row of copies.
test('horsemen of one troop fall in different directions', async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=1&licht=1&lab=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__ARMY_LAB_V1__, null, { timeout: 60000 });
  const r = await page.evaluate(async () => {
    const wait = ms => new Promise(f => setTimeout(f, ms));
    __ARMY_LAB_V1__.charge(); await wait(800);
    const horse = units.filter(u => !u.dead && u.side === 'france' && u.type === 'cavalry').slice(-10), c = centroid(horse); camera.x = c.x; camera.y = c.y; await wait(500);
    const facings = new Set(horse.map(u => Math.round(u.facing * 4 / Math.PI))).size; for (const u of horse) applyDamage(u, 999); await wait(600);
    const ids = new Set(horse.map(u => u.id)), down = __ISO_VIEW_V1__.corpses().filter(q => ids.has(q.id));
    return { men: horse.length, facings, down: down.length, ways: new Set(down.map(q => q.anim)).size };
  });
  console.log('FALLEN_HORSE', JSON.stringify(r));
  expect(r.down).toBeGreaterThan(4); expect(r.ways).toBeGreaterThan(2); expect(errors).toEqual([]);
});
