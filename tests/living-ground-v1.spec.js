const { test, expect } = require('@playwright/test');
// Grass that bends, ground trodden by those who march over it, puddles in the ruts, sky in the water. Display only.
for (const light of [1, 0]) test(`marching men tread the grass, and nothing in the game changes by it (licht=${light})`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`/play.html?view=iso&test=grond&licht=${light}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; await new Promise(done => setTimeout(done, 300)); TERRAIN_WOODS.length = 0;
    const L = __LIVING_GROUND_V1__, draw = async (n = 1) => { for (let i = 0; i < n; i++) { renderStableFrameV1(() => {}, performance.now()); await new Promise(done => setTimeout(done, 70)); } };
    const men = []; for (let i = 0; i < 24; i++) men.push(createUnit('france', 'infantry', 3400 + (i % 12) * 13, 2200 + (i / 12 | 0) * 14));
    camera.x = 3550; camera.y = 2220; camera.zoom = 1.2; clampCamera(); await draw(4);
    const before = L.wearAt(3600, 2207), tufts = __ISO_VIEW_V1__.stats().tufts;
    for (let k = 0; k < 14; k++) { for (const u of men) { u.x += 26; u.moving = true; } elapsed += .4; await draw(); }
    const after = L.wearAt(3600, 2207), trodden = __ISO_VIEW_V1__.stats().trodden, pos = JSON.stringify(units.map(u => [u.id, u.x, u.y, u.hp]));
    for (const u of men) u.moving = false; await draw(3); const same = pos === JSON.stringify(units.map(u => [u.id, u.x, u.y, u.hp]));
    // A jump leaves no trail.
    const far = men[0], x = far.x, y = far.y; far.moving = true; far.x = 3300; far.y = 2400; await draw(2); const jump = L.wearAt(3300, 2400); far.x = x; far.y = y;
    // In some minutes the grass is up again.
    for (let i = 0; i < 80; i++) { elapsed += 26; await (i % 8 ? Promise.resolve() : draw()); L.trodden({ ctx: canvas.getContext('2d'), sx: () => 0, sy: () => 0, zoom: 1, W: 9, H: 9, snow: 0 }, 0, elapsed); }
    const later = L.wearAt(3600, 2207); elapsed = 1; await draw(2);
    return { before, after, trodden, tufts, same, jump, later, fresh: L.wearAt(3700, 2207) };
  });
  expect(r.before).toBe(0); expect(r.after).toBeGreaterThan(0); expect(r.trodden).toBe(1); expect(r.tufts).toBeGreaterThan(10);
  expect(r.same).toBe(true); expect(r.jump).toBe(0); expect(r.later).toBeLessThan(r.after); expect(r.fresh).toBe(0); expect(errors).toEqual([]);
});
