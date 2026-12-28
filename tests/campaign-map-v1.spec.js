const { test, expect } = require('@playwright/test');
test('unseen ground shows the staff map, seen ground the country; the minimap uses both; panels fold', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 760 });
  await page.goto('/play.html?view=iso&test=campaign-map'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true);
  await page.waitForFunction(() => window.__ISO_VIEW_V1__.stats().mapSheets === 1 && window.__ISO_VIEW_V1__.stats().fogCells > 0);
  const r = await page.evaluate(() => {
    const el = document.getElementById('iso-map'), g = el.getContext('2d'), box = el.getBoundingClientRect(), k = el.width / box.width;
    // How opaque the map lies over a point of the ground.
    const paper = (x, y) => { const s = worldToScreen(x, y); return g.getImageData(Math.round((s.x - box.x) * k), Math.round((s.y - box.y) * k), 1, 1).data[3]; };
    const man = units.find(u => u.side === 'france' && !u.dead);
    return { here: paper(man.x, man.y), beyond: paper(-120, man.y), mini: [minimap.width, minimap.height] };
  });
  expect(r.here).toBe(0); expect(r.beyond).toBe(255); expect(r.mini).toEqual([528, 330]);
  // The minimap: paper in the far corner, a blue mark at the French headquarters.
  const mini = await page.evaluate(() => { drawMinimap(); const hq = buildings.find(b => b.side === 'france'), p = miniPoint(hq.x, hq.y), at = (x, y) => [...miniCtx.getImageData(x, y, 1, 1).data]; return { hq: at(p.x, p.y), corner: at(500, 180) }; });
  expect(mini.hq[2]).toBeGreaterThan(mini.hq[0] + 60); expect(mini.corner[0]).toBeGreaterThan(mini.corner[2] + 20);
  const help = page.locator('.hud.help'), line = help.locator('span').first();
  await expect(line).toBeHidden(); await help.locator('.panel-fold').click(); await expect(line).toBeVisible(); await help.locator('.panel-fold').click(); await expect(line).toBeHidden();
  // A peasant's buttons lie on tabs, so the bar stays low.
  await page.evaluate(() => { selectedUnits.clear(); selectedUnits.add(units.find(u => u.side === 'france' && u.type === 'worker')); updateHud(true); });
  await expect(page.locator('[data-action="build-house"]')).toBeVisible(); await expect(page.locator('[data-action="build-fieldwall"]')).toBeHidden();
  await page.locator('.menu-tab[data-tab="vesting"]').click();
  await expect(page.locator('[data-action="build-fieldwall"]')).toBeVisible(); await expect(page.locator('[data-action="build-house"]')).toBeHidden();
  expect((await page.locator('.hud.bottombar').boundingBox()).height).toBeLessThan(260);
  expect(errors).toEqual([]);
});
