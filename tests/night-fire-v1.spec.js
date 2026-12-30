const { test, expect } = require('@playwright/test');
// At night a shot flashes for a moment and a burning house glows; by day neither, and the battle itself is not touched.
test('shots and fires light up the night, not the day', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/play.html?view=iso&test=nachtvuur&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const look = () => page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const F = window.__NIGHT_FIRE_V1__, wait = ms => new Promise(ok => setTimeout(ok, ms));
    const b = buildings.find(q => q.side === 'france'); b.burning = .8; camera.x = b.x; camera.y = b.y; camera.zoom = 1; clampCamera();
    const at = async (hour, shoot) => {
      elapsed = ((hour - 8 + 24) % 24) * 25; await wait(120); renderStableFrameV1(() => {}, performance.now());
      if (shoot) for (let i = 0; i < 200; i++) F.shot(b.x + i % 20 * 6, b.y + 60, 0, i % 9 === 0, performance.now() / 1000);
      await wait(35); renderStableFrameV1(() => {}, performance.now()); return F.stats();
    };
    const before = JSON.stringify([b.hp, b.burning, units.length]);
    const day = await at(12, true), night = await at(23, true); await wait(400); renderStableFrameV1(() => {}, performance.now()); const after = F.stats();
    return { less: window.NRTS.reduceMotion, day, night, after, same: before === JSON.stringify([b.hp, b.burning, units.length]) };
  });
  const r = await look();
  await page.emulateMedia({ reducedMotion: 'reduce' }); const calm = await look();
  expect([r.less, calm.less]).toEqual([false, true]);
  expect(r.day).toMatchObject({ flashes: 0, fires: 0, waiting: 0 });
  expect(r.night.waiting).toBeGreaterThan(5); expect(r.night.waiting).toBeLessThanOrEqual(72); expect(r.night.fires).toBeGreaterThan(0);
  expect(r.after).toMatchObject({ flashes: 0, waiting: 0 }); expect(r.after.fires).toBeGreaterThan(0);
  expect(calm.night.flashes).toBe(0); expect(calm.night.fires).toBeGreaterThan(0); expect(r.same).toBe(true);
});
