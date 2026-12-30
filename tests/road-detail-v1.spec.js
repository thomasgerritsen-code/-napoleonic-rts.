const { test, expect } = require('@playwright/test');
// Gravel on the roads and grass beside them: fixed places, not in the water, no grass on a road, none under snow, and only drawn when the ground is.
test('roads carry gravel and have grass along them, on every map', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 640 });
  for (const map of ['', 'bergpas', 'eilanden']) {
    await page.goto(`/play.html?view=iso&test=weg&licht=1&kaart=${map}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
    const r = await page.evaluate(async () => {
      window.requestAnimationFrame = () => 0; const D = window.__ROAD_DETAIL_V1__, wait = ms => new Promise(ok => setTimeout(ok, ms)), frame = async n => { for (let i = 0; i < n; i++) { renderStableFrameV1(() => {}, performance.now()); await wait(90); } };
      elapsed = 60; camera.x = 1130; camera.y = 1000; camera.zoom = 1.6; clampCamera(); await frame(6);
      const near = D.stats(), all = D.all(), first = JSON.stringify(all.slice(0, 50));
      const wet = all.filter(q => typeof waterAtV067 === 'function' && waterAtV067(q[0], q[1])).length;
      elapsed = 840; await frame(6); const winter = D.stats().drawn;
      elapsed = 60; camera.zoom = .5; clampCamera(); await frame(4); const far = D.stats().drawn;
      return { near, wet, winter, far, stones: all.filter(q => q[2] < 5).length, grass: all.filter(q => q[2] > 6).length, same: first === JSON.stringify(D.all().slice(0, 50)) };
    });
    expect(r.near.drawn, map).toBeGreaterThan(100); expect(r.near.placed, map).toBeLessThan(60_000); expect(r.wet, map).toBe(0);
    expect(r.stones, map).toBeGreaterThan(500); expect(r.grass, map).toBeGreaterThan(300); expect([r.far, r.same], map).toEqual([0, true]);
    if (!map) expect(r.winter).toBe(0);
  }
});
