const { test, expect } = require('@playwright/test'), fs = require('node:fs');
// Clods, stalks and cabbages lie in the kept ground picture: near by only, gone under the snow, free for a standing frame.
test('the painted fields show what grows on them', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto('/play.html?view=iso&test=akker&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const C = __CROP_DETAIL_V1__, V = __ISO_VIEW_V1__, wait = ms => new Promise(done => setTimeout(done, ms));
    const draw = async n => { for (let i = 0; i < n; i++) { clampCamera(); renderStableFrameV1(() => {}, performance.now()); await wait(70); } return { drawn: V.stats().crops, bakes: V.stats().groundBakes, tiles: C.stats().kept }; };
    elapsed = 60; camera.x = 3300; camera.y = 2620; camera.zoom = 1.3; await draw(3); for (let i = 0; i < 80 && !C.stats().metres; i++) await wait(50);
    const near = await draw(25), still = await draw(6); let water = 0, field = 0;
    for (let y = 11; y < WORLD.height; y += 45) for (let x = 11; x < WORLD.width; x += 45) if (C.at(x, y)) { field++; if (waterAtV067(x, y)) water++; }
    const kinds = new Set(); for (let y = 11; y < WORLD.height; y += 22) for (let x = 11; x < WORLD.width; x += 22) kinds.add(C.at(x, y));
    elapsed = 800; await draw(4); const snow = C.stats().drawn, before = C.draw(document.createElement('canvas').getContext('2d'), 1.3, { strength: 0 });
    return { near, still, water, field, metres: C.stats().metres, snow, before, kinds: kinds.size };
  });
  expect(r.near.drawn).toBeGreaterThan(100); expect(r.near.tiles).toBeLessThan(80); expect(r.still.bakes).toBe(r.near.bakes);
  expect(r.metres).toBeGreaterThan(10_000); expect(r.field).toBeGreaterThan(500); expect(r.water).toBe(0); expect(r.before).toBe(0); expect(r.snow).toBe(0); expect(r.kinds).toBe(9);
  expect(errors).toEqual([]);
});
test('every map tells what grows on its fields', async () => {
  for (const dir of ['game', 'maps/bergpas', 'maps/eilanden']) expect(fs.statSync(`graphics-lab/assets/iso/${dir}/crops.png`).size).toBeLessThan(12_000);
});
