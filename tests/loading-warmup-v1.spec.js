const { test, expect } = require('@playwright/test');

// The soldiers' sheets are on the graphics chip before the field is shown, and the shortcuts
// in the simulation's lookups give the same answers as going down the whole list.
test('soldier sheets are on the chip at the start and the map title covers no village', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=warm&licht=1&gl=1');
  const uploads = await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && __ISO_GL_SCENE_V1__.stats().uploads).then(h => h.jsonValue());
  expect(uploads).toBeGreaterThan(40);
  const r = await page.evaluate(() => {
    const M = __ISO_VIEW_V1__.mapSources().data, [x, y] = __CAMPAIGN_MAP_V1__.titlePlace(M);
    const covered = M.houses.filter(h => ((h.x - x) / 560) ** 2 + ((h.y - y) / 470) ** 2 < 1).length;
    const P = RIVER_SMOOTH_POINTS_V296, ys = [...P.map(p => p.y), NaN, -1e9, 1e9]; for (let i = 0; i < 5000; i++) ys.push(i * 1.1 - 200);
    const wrong = ys.filter(v => { let lo = 0, hi = P.length - 1; while (hi - lo > 1) { const m = hi + lo >> 1; if (P[m].y < v) lo = m; else hi = m; } return lo !== riverRowV067(v); }).length;
    const b = buildings.find(q => q.side === 'france'); update(.05);
    const near = __BUILDINGS_NEAR_V1__('france', b.x, b.y, b.x, b.y), far = __BUILDINGS_NEAR_V1__('france', b.x + 4000, b.y + 1500, b.x + 4010, b.y + 1510);
    // One built within the step counts at once.
    createBuilding('france', 'house', b.x + 4000, b.y + 1500, true);
    return { covered, wrong, near, far, fresh: __BUILDINGS_NEAR_V1__('france', b.x + 4000, b.y + 1500, b.x + 4010, b.y + 1510) };
  });
  expect(r).toEqual({ covered: 0, wrong: 0, near: true, far: false, fresh: true });
});
