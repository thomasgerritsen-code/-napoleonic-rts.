const { test, expect } = require('@playwright/test');
// A battle one can read: men who are not copies of each other, small marks beside the bars, low smoke. Display only.
test('men load at their own pace and the shield of a braced regiment stands beside its bar', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=helder', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; await new Promise(done => setTimeout(done, 300)); TERRAIN_WOODS.length = 0;
    const men = []; for (let i = 0; i < 24; i++) men.push(createUnit('france', 'infantry', 3700 + (i % 12) * 13, 2300 + (i / 12 | 0) * 14));
    men.push(createUnit('france', 'officer', 3760, 2340), createUnit('france', 'drummer', 3780, 2340)); const reg = createRegiment('france', men);
    camera.x = 3760; camera.y = 2300; camera.zoom = 1; clampCamera();
    const draw = async () => { for (let i = 0; i < 3; i++) { renderStableFrameV1(() => {}, performance.now()); await new Promise(done => setTimeout(done, 200)); } };
    await draw(); const before = __ISO_VIEW_V1__.stats().stances || 0;
    const at = share => { for (const u of men) { u.musketReload = 4; u.reload = 4 * (1 - share); u.moving = false; } return men.slice(0, 24).map(u => __ISO_VIEW_V1__.frameOf(u.id)).filter(f => /^reload/.test(f[1])).map(f => f[2]); };
    const half = at(.5), done = at(1 - 1e-6); for (const u of men) u.reload = 0;
    const pos = JSON.stringify(units.map(u => [u.id, u.x, u.y])); reg.defend = true; await draw();
    return { n: half.length, kinds: new Set(half).size, end: Math.min(...done), shield: (__ISO_VIEW_V1__.stats().stances || 0) > before, same: pos === JSON.stringify(units.map(u => [u.id, u.x, u.y])) };
  });
  expect(r.n).toBeGreaterThan(15); expect(r.kinds).toBeGreaterThan(1); expect(r.end).toBeGreaterThanOrEqual(2);
  expect(r).toMatchObject({ shield: true, same: true }); expect(errors).toEqual([]);
});
