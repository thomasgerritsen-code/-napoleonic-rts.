const { test, expect } = require('@playwright/test');
// Between drawn frames the last picture moves along with the camera (frame-warp-v1). Display only.
async function open(page, extra) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=warp' + extra, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  // The test turns the frames itself.
  await page.evaluate(async () => { window.requestAnimationFrame = () => 0; await new Promise(r => setTimeout(r, 200)); camera.x = 1300; camera.y = 900; camera.zoom = 1; clampCamera();
    window.drawn = () => { const n = __FRAME_WARP_V1__.stats().held; renderStableFrameV1(() => {}, performance.now()); return __FRAME_WARP_V1__.stats().held === n; }; if (!drawn()) drawn(); });
  return errors;
}
test('a moved picture is the picture a drawn frame gives, and everything returns to its place', async ({ page }) => {
  const errors = await open(page, '&warp=1');
  const r = await page.evaluate(() => {
    const game = document.getElementById('game'), k = game.width / innerWidth, cut = () => game.getContext('2d').getImageData(200 * k, 150 * k, 300 * k, 200 * k).data;
    const off = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) n += Math.abs(a[i] - b[i]); return n / (a.length / 4); };
    const before = cut(), state = JSON.stringify([elapsed, units.length]); camera.x += 20; camera.y += 12; __FRAME_WARP_V1__.between();
    const warped = cut(), at = __FRAME_WARP_V1__.stats().at; if (!drawn()) drawn(); const real = cut();
    return { at, still: off(before, real), warped: off(warped, real), left: ['iso-gl', 'iso-fx', 'iso-top', 'iso-sky'].map(i => document.getElementById(i)?.style.transform || ''), same: state === JSON.stringify([elapsed, units.length]) };
  });
  expect(r.at.x).toBeCloseTo(-20, 0); expect(r.warped).toBeLessThan(r.still / 4); expect(r.left).toEqual(['', '', '', '']); expect(r.same).toBe(true); expect(errors).toEqual([]);
});
test('zooming, a long way or standing still is never a moved picture, and never two in a row', async ({ page }) => {
  await open(page, '&warp=1');
  const r = await page.evaluate(() => {
    const W = __FRAME_WARP_V1__, tries = f => { while (!drawn()); const n = W.stats().between; f(); W.between(); return W.stats().between - n; };
    const out = { still: tries(() => {}), zoom: tries(() => { camera.zoom = 1.1; }), far: tries(() => { camera.x += 300; }), near: tries(() => { camera.x += 10; }) };
    let held = 0, row = 0; for (let i = 0; i < 12; i++) { camera.x += 6; if (drawn()) row = 0; else { held++; if (++row > 1) out.twice = true; } } return { ...out, twice: !!out.twice, held: held <= 6 };
  });
  expect(r).toEqual({ still: 0, zoom: 0, far: 0, near: 1, twice: false, held: true });
});
test('?warp=0 leaves it off', async ({ page }) => {
  await open(page, '&warp=0');
  expect(await page.evaluate(() => { camera.x += 10; __FRAME_WARP_V1__.between(); return [__FRAME_WARP_V1__.enabled, __FRAME_WARP_V1__.stats().between, __FRAME_WARP_V1__.hold()]; })).toEqual([false, 0, false]);
});
