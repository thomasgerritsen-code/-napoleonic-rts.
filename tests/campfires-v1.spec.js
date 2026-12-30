const { test, expect } = require('@playwright/test');
// A resting regiment lights fires at night, and only the picture knows about them.
test('a regiment at rest lights its fires after dark, and they go out when it marches', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=kampvuur&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const F = __CAMPFIRES_V1__, wait = ms => new Promise(done => setTimeout(done, ms)); TERRAIN_WOODS.length = 0;
    const men = []; for (let i = 0; i < 24; i++) men.push(createUnit('france', 'infantry', 3560 + (i % 12) * 16, 2300 + (i / 12 | 0) * 18));
    men.push(createUnit('france', 'officer', 3640, 2270), createUnit('france', 'drummer', 3660, 2335)); const reg = createRegiment('france', men); units.splice(0, units.length, ...men); for (const u of men) u.reload = 0; F.reset();   // fresh men are still loading
    for (let a = -2; a < 100; a++) for (let b = -2; b < 100; b++) exploredCells.add(a + ',' + b);
    camera.x = 3650; camera.y = 2320; camera.zoom = 1; clampCamera();
    // The clock alone is moved here: the men stand where they stand.
    const see = async (hour, seconds) => { const from = (hour + 16) % 24 * 25; for (let s = 0; s <= seconds; s++) { elapsed = from + s; renderStableFrameV1(() => {}, performance.now()); await wait(75); } return { ...F.stats(), lit: F.camps().filter(c => c.fires && !c.out).length }; };
    const world = () => JSON.stringify(units.map(u => [u.id, u.x, u.y, u.hp, u.targetX])), before = world();
    const day = await see(12, 18); F.reset(); const early = await see(21, 8), camped = await see(21.4, 22), same = before === world();
    for (const u of men) u.x += 60; const from = elapsed; const marching = []; for (let s = 1; s < 10; s++) { elapsed = from + s; renderStableFrameV1(() => {}, performance.now()); await wait(75); marching.push(F.stats().fires); }
    return { day, early, camped, marching, same, reg: !!reg };
  });
  expect(r.day.fires).toBe(0); expect(r.early.fires).toBe(0); expect(r.camped).toEqual({ fires: 2, camps: 1, lit: 1 }); expect(r.same).toBe(true);
  expect(r.marching.at(-1)).toBe(0); expect(errors).toEqual([]);
});
