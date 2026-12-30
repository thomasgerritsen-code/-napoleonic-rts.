const { test, expect } = require('@playwright/test'), fs = require('node:fs');
// The bushes of the hedges and commons are drawn sharp into the kept ground picture, never per frame.
test('the scrub lies in the ground picture and costs a standing frame nothing', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto('/play.html?view=iso&test=heg&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const Z = __SCRUB_V1__, V = __ISO_VIEW_V1__, wait = ms => new Promise(done => setTimeout(done, ms));
    const draw = async n => { for (let i = 0; i < n; i++) { clampCamera(); renderStableFrameV1(() => {}, performance.now()); await wait(70); } return { drawn: V.stats().scrub, bakes: V.stats().groundBakes }; };
    camera.x = 2600; camera.y = 2300; camera.zoom = 1; await draw(3); for (let i = 0; i < 80 && !Z.rows(); i++) await wait(50);
    const near = await draw(25), still = await draw(6); camera.zoom = .5; const far = await draw(4);
    camera.zoom = 1; await draw(4); const k0 = Z.key(1); createBuilding('france', 'house', 2700, 2350); const k1 = Z.key(1);
    const R = Z.rows(); let sorted = true; for (let i = 1; i < R.length; i++) if (R[i].y < R[i - 1].y) sorted = false;
    return { near, still, far, sorted, n: R.length, kinds: [...new Set(R.map(b => b.kind))].length, wet: R.filter(b => waterAtV067(b.x, b.y)).length, rekeyed: k1 === k0 + 1 };
  });
  expect(r.near.drawn).toBeGreaterThan(100); expect(r.still.bakes).toBe(r.near.bakes); expect(r.far.drawn).toBe(0);
  expect(r.sorted).toBe(true); expect(r.n).toBeGreaterThan(5000); expect(r.kinds).toBeGreaterThan(5); expect(r.wet).toBe(0); expect(r.rekeyed).toBe(true); expect(errors).toEqual([]);
});
test('every map has its scrub', async () => {
  for (const dir of ['game', 'maps/bergpas', 'maps/eilanden']) {
    const b = fs.readFileSync(`graphics-lab/assets/iso/${dir}/scrub.bin`); expect(b.length % 4).toBe(0); expect(b.length).toBeGreaterThan(8_000); expect(b.length).toBeLessThan(60_000);
  }
});
