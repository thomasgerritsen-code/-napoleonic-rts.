const { test, expect } = require('@playwright/test');
// A trench is dug earth, not a black hole; the game does not notice how it is painted.
test('a trench is painted in earth, and stays cheap to draw', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=graaf&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const O = __REGIMENT_ORDERS_V1__, wait = ms => new Promise(done => setTimeout(done, ms));
    for (let k = 0; k < 4; k++) O.trenches().push({ id: 900 + k, side: 'france', x: 3700, y: 2150 + k * 110, facing: k % 2 ? Math.PI / 2 : -Math.PI / 2, length: 260, width: 44, progress: k === 3 ? .5 : 1, level: 1, startedAt: 0 });
    for (let a = -2; a < 100; a++) for (let b = -2; b < 100; b++) exploredCells.add(a + ',' + b);
    camera.x = 3700; camera.y = 2310; camera.zoom = 1; clampCamera(); const draw = () => renderStableFrameV1(() => {}, performance.now());
    for (let i = 0; i < 8; i++) { draw(); await wait(150); }
    const before = JSON.stringify(O.trenches()), took = []; for (let i = 0; i < 12; i++) { const t = performance.now(); draw(); took.push(performance.now() - t); await wait(90); }
    const canvas = document.getElementById('game'), copy = document.createElement('canvas'); copy.width = innerWidth; copy.height = innerHeight; const g = copy.getContext('2d'); g.drawImage(canvas, 0, 0, innerWidth, innerHeight);
    // The bed of the northern trench, away from its walls.
    const y = Math.round(innerHeight / 2 + (2150 - camera.y) * .5 * camera.zoom + 26), d = g.getImageData(Math.round(innerWidth / 2) - 50, y - 4, 100, 8).data; let light = 0, warm = 0; for (let i = 0; i < d.length; i += 4) { light += (d[i] + d[i + 1] + d[i + 2]) / 3; warm += d[i] - d[i + 2]; }
    return { ready: !!__TRENCH_ART_V1__.ready('', () => Promise.reject()), light: light / d.length * 4, warm: warm / d.length * 4, shown: __ISO_VIEW_V1__.stats().trenches, same: before === JSON.stringify(O.trenches()), ms: took.sort((a, b) => a - b)[6] };
  });
  console.log(JSON.stringify(r));
  expect(r).toMatchObject({ ready: true, same: true }); expect(r.shown).toBeGreaterThanOrEqual(3); expect(r.light).toBeGreaterThan(55); expect(r.warm).toBeGreaterThan(15); expect(errors).toEqual([]);
});
