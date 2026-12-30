const { test, expect } = require('@playwright/test');
// The fog in a big battle: only the rim's circles are drawn, and only the view with a little room round it.
test('a marching regiment rebuilds little of the fog, and panning still finds it whole', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fog-window', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    const wait = ms => new Promise(done => setTimeout(done, ms)), V = () => __ISO_VIEW_V1__.stats(), us = [];
    for (const u of units) if (u.type !== 'worker') u.dead = true;
    for (let i = 0; i < 48; i++) us.push(createUnit('france', 'infantry', 3400 + (i / 12 | 0) * 14, 2300 + (i % 12) * 13));
    camera.x = 3600; camera.y = 2300; camera.zoom = 1; clampCamera(); await wait(1200);
    const mask = () => { const c = document.querySelector('#iso-fog'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 8; return n; };
    const builds = V().cloudBuilds; for (const u of us) u.x += 60; await wait(900);
    const moved = { builds: V().cloudBuilds - builds, rims: V().fogRims, sources: V().fogSources }, veil = mask();
    camera.x += 900; clampCamera(); await wait(600); return { moved, veil, panned: mask() };
  });
  expect(r.moved.builds).toBeGreaterThan(0); expect(r.moved.sources).toBeGreaterThan(48); expect(r.moved.rims).toBeLessThan(r.moved.sources / 2);
  expect(r.veil).toBeGreaterThan(1000); expect(r.panned).toBeGreaterThan(1000); expect(errors).toEqual([]);
});
