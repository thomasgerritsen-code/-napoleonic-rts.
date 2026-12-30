const { test, expect } = require('@playwright/test');

test('shrubs: many kinds on the land, reed only on dry banks by the water, another look in autumn', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=shrubs&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && Object.keys(window.__ISO_VIEW_V1__.plantKinds()).length > 6, null, { timeout: 60_000 });
  const got = await page.evaluate(() => {
    const kinds = window.__ISO_VIEW_V1__.plantKinds(), S = window.__SHRUBS_V1__;
    const reeds = []; S.banks((x, y, kind) => { reeds.push([x, y, kind]); return true; });
    const near = reeds.filter(([x, y]) => { for (let a = 0; a < 6.3; a += .3) for (const r of [30, 60, 90]) if (waterAtV067(x + Math.cos(a) * r, y + Math.sin(a) * r)) return true; return false; });
    const autumn = { key: 'autumn', next: 'winter', blend: 0 }, P = window.__SEASONS_V1__.paletteFor;
    return { missing: S.KINDS.filter(k => !kinds[k]), same: S.kind('hedge', 1234, 2345) === S.kind('hedge', 1234, 2345),
      reeds: reeds.length, near: near.length, rose: P('dogrose', 10, 10, autumn), juniper: P('juniper', 10, 10, autumn) };
  });
  expect(got.missing).toEqual([]);
  expect(got.same).toBe(true);
  expect(got.reeds).toBeGreaterThan(20);
  expect(got.near).toBe(got.reeds);
  expect([got.rose, got.juniper]).toEqual(['autumn', 'base']);
  expect(errors).toEqual([]);
});
