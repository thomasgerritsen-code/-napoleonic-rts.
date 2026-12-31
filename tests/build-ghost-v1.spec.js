const { test, expect, devices } = require('@playwright/test');
// The silhouette of a building about to be placed (build-ghost-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&licht=1&test=ghost');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__BUILD_GHOST_V1__ && document.readyState === 'complete', null, { timeout: 60_000 });
  const spots = await page.evaluate(() => {
    window.G = __BUILD_GHOST_V1__; for (const u of units) if (u.side === 'france' && u.type === 'worker') selectedUnits.add(u); startBuild('house');
    const c = buildings.find(b => b.type === 'towncenter' && b.side === 'france'); camera.zoom = .9; camera.x = c.x + 60; camera.y = c.y + 140; let good, bad;
    for (let y = 180; y < innerHeight - 250; y += 20) for (let x = 60; x < innerWidth - 60; x += 24) { const w = screenToWorld(x, y), g = G.look('house', w.x, w.y); if (g.ok && g.moved < 1) good ||= [x, y]; if (!g.ok) bad ||= [x, y]; }
    return { good, bad, mode: buildMode };
  });
  expect(spots.mode).toBe('house'); expect(spots.good).toBeTruthy();
  return { errors, ...spots };
}

test('mouse: green where it can come, red with the reason where it cannot; a click builds it where it stood', async ({ page }) => {
  const { errors, good, bad } = await open(page);
  await page.mouse.move(...good); await expect.poll(() => page.evaluate(() => G.view()?.ok)).toBe(true);
  if (bad) { await page.mouse.move(...bad); await expect.poll(() => page.evaluate(() => G.view()?.ok)).toBe(false); expect(await page.evaluate(() => G.view().why)).toMatch(/\w{4}/); }
  const r = await page.evaluate(() => { const c = buildings.find(b => b.type === 'towncenter' && b.side === 'france'), far = G.look('mine', c.x, c.y), field = __FIELD_SITES_V1__.sites.find(s => __FIELD_SITES_V1__.free(s)), f = G.look('farm', field.x + 10, field.y); return { mine: [far.ok, far.why], field: [f.x === field.x, f.w === field.w] }; });
  expect(r.mine).toEqual([false, 'een mijn moet op ijzergrond']); expect(r.field).toEqual([true, true]);
  await page.mouse.move(...good); await page.waitForTimeout(100);
  const at = await page.evaluate(() => [G.view().x, G.view().y]); await page.mouse.click(...good);
  const b = await page.evaluate(() => { const q = buildings.at(-1); return [q.type, q.x, q.y, buildMode, G.view()]; });
  expect(b[0]).toBe('house'); expect(Math.hypot(b[1] - at[0], b[2] - at[1])).toBeLessThan(3); expect(b[3]).toBe(null); expect(b[4]).toBe(null); expect(errors).toEqual([]);
});

test.describe('phone', () => {
  const { defaultBrowserType, ...phone } = devices['iPhone 13']; test.use(phone);
  test('a tap only puts the silhouette down; "Bouw hier" builds', async ({ page }) => {
    const { errors, good } = await open(page), count = () => page.evaluate(() => buildings.length), before = await count();
    // Not even on the silhouette that stands in the middle from the start.
    const mid = await page.evaluate(() => { const g = G.view(), s = worldToScreen(g.x, g.y); return [s.x, s.y]; }); await page.touchscreen.tap(...mid); expect(await count()).toBe(before);
    await page.touchscreen.tap(...good); await expect.poll(() => page.evaluate(() => G.view()?.ok)).toBe(true); expect(await count()).toBe(before);
    const go = page.locator('#buildGhostBar .go'); await expect(go).toHaveText('Bouw hier'); await go.tap();
    expect(await count()).toBe(before + 1); await expect(go).toBeHidden(); expect(errors).toEqual([]);
  });
});
