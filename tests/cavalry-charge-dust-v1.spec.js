const { test, expect } = require('@playwright/test');
// A troop at the charge: a cloud of dust behind it and turf from the hooves. Drawing only.

test('clods fly back from the hooves, come down, lie a moment and are gone; never too many', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1');
  const r = await page.evaluate(() => {
    const H = __HOOF_CLODS_V1__, c = document.createElement('canvas').getContext('2d'), view = { sx: x => x, gy: (x, y) => y, zoom: 1, ppm: 12, lift: .8 };
    H.reset(); H.throwUp(300, 200, 1, 0, 70, 10, 12, .4); const start = H.draw(c, 10.1, view, 'dry'), late = H.draw(c, 12.5, view, 'dry'), left = H.count();
    for (let i = 0; i < 500; i++) H.throwUp(300, 200, 1, 0, 70, 20, 12, i / 500); const most = H.count(); H.reset(); return { start, late, left, most, none: H.count() };
  });
  expect(r.start).toBe(2); expect(r.late).toBe(0); expect(r.left).toBe(0);
  expect(r.most).toBeLessThanOrEqual(70); expect(r.none).toBe(0);
});

test('at the charge there are clods and dust; at a walk neither', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    let clock = performance.now() / 1000 + 5; performance.now = () => clock * 1000;
    const riders = [0, 1, 2, 3].map(i => createUnit('france', 'cavalry', 4300, 1860 + i * 34));
    const ride = (speed, charge) => { let dust = 0, clods = 0; for (let i = 0; i < 60; i++) { clock += 1 / 30; for (const u of riders) { u.x += speed / 30; u.targetX = u.x; u.chargeTimer = charge ? 5 : 0; } camera.zoom = 1.3; lookAtPlace(riders[0].x, 1900); renderStableFrameV1(() => {}, clock * 1000); const s = __ISO_VIEW_V1__.stats(); dust = Math.max(dust, s.hoofDust); clods = Math.max(clods, s.clods); } return { dust, clods }; };
    __WEATHER_V1__.set('clear', 9999); const walk = ride(25, false), charge = ride(70, true); return { walk, charge };
  });
  expect(r.walk).toEqual({ dust: 0, clods: 0 });
  expect(r.charge.dust).toBeGreaterThan(5); expect(r.charge.clods).toBeGreaterThan(5);
});
