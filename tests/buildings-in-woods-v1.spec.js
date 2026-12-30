'use strict';
const { test, expect } = require('@playwright/test');

// A building in a wood, with stock trees before it and men behind it, is as plain to see as one in the open.
test('buildings are not lost among the trees', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=bomen&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && document.readyState === 'complete', null, { timeout: 60000 });
  const out = await page.evaluate(async () => {
    window.isVisibleToFrance = () => true;
    const V = window.__ISO_VIEW_V1__, w = TERRAIN_WOODS[2], x = w.x + w.w / 2, y = w.y + w.h / 2;
    camera.x = x; camera.y = y; camera.zoom = 1; clampCamera();
    const frame = async () => { await new Promise(r => setTimeout(r, 200)); renderStableFrameV1(() => {}, performance.now()); };
    await frame(); const wood = V.plants(x, y, 400, 400), b = createBuilding('france', 'barracks', x, y, true); b.complete = true; b.construction = 1;
    await frame(); const after = V.plants(b.x, b.y, 45, 60), left = V.plants(x, y, 400, 400);
    for (let i = 0; i < 6; i++) { const u = createUnit('france', 'infantry', b.x, b.y - 60); u.x = u.targetX = u.renderPrevXV071 = b.x - 30 + i * 12; u.y = u.targetY = u.renderPrevYV071 = b.y - b.h / 2 - 6; }
    await frame(); const s = V.stats(); return { after, wood: wood > left && left > wood / 3, behind: s.readabilityOverlays, faded: s.fadedBuildings };
  });
  expect(out).toMatchObject({ after: 0, wood: true, behind: expect.any(Number), faded: 0 });
  expect(out.behind).toBeGreaterThan(2);
  expect(errors).toEqual([]);
});
