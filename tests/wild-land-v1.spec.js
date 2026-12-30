const { test, expect } = require('@playwright/test');

test('wild land: fox, boar with young, pheasants, ducks and storks live near the screen, flee from men, and leave the battle alone', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=wildland&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const got = await page.evaluate(() => {
    const L = window.__WILD_LAND_V1__; L.build();
    const all = L.animals(), kinds = {}; for (const a of all) kinds[a.kind] = (kinds[a.kind] || 0) + 1;
    const wrong = all.filter(a => !!waterAtV067(a.x, a.y) !== !!L.KIND[a.kind].water).length;
    const before = JSON.stringify([units.map(u => [u.x, u.y, u.hp]), resources.map(r => r.amount), window.__WILDLIFE_V1__.animals()]);
    // A stork with a man walking up to it takes wing and comes down further off.
    const s = all.find(a => a.kind === 'stork'), from = [s.x, s.y], box = [s.x - 300, s.y - 300, s.x + 300, s.y + 300];
    const far = all.find(a => Math.hypot(a.x - s.x, a.y - s.y) > 1500), farAt = [far.x, far.y];
    units.push({ x: s.x - 60, y: s.y, side: 'france', id: -5 });
    let t = elapsed + 1, high = 0; for (let i = 0; i < 160; i++) { L.update(t += .1, box); high = Math.max(high, s.up); }
    units.pop();
    const flown = Math.hypot(s.x - from[0], s.y - from[1]);
    return { kinds, wrong, high, flown, still: far.x === farAt[0] && far.y === farAt[1],
      same: before === JSON.stringify([units.map(u => [u.x, u.y, u.hp]), resources.map(r => r.amount), window.__WILDLIFE_V1__.animals()]) };
  });
  for (const k of ['fox', 'boar', 'piglet', 'pheasant', 'drake', 'duck', 'stork']) expect(got.kinds[k] || 0).toBeGreaterThan(0);
  expect(got.wrong).toBe(0);
  expect(got.high).toBeGreaterThan(60);
  expect(got.flown).toBeGreaterThan(200);
  expect(got.still).toBe(true);
  expect(got.same).toBe(true);
  // The sheet comes when the first animal is in view.
  await page.evaluate(() => { isVisibleToFrance = () => true; const a = window.__WILD_LAND_V1__.animals().find(q => q.kind === 'duck'); camera.x = a.x; camera.y = a.y; camera.zoom = 1.5; clampCamera(); });
  await page.waitForFunction(() => window.__ISO_VIEW_V1__.stats().wildLand > 0, null, { timeout: 30_000 });
  expect(errors).toEqual([]);
});
