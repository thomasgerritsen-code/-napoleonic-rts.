const { test, expect } = require('@playwright/test');
// Ships and bridges mirrored in the water below them. Display only.
const open = async (page, extra) => {
  await page.goto('/play.html?view=iso&test=spiegel' + extra, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; window.__drawV1 = async n => { for (let i = 0; i < n; i++) { renderStableFrameV1(() => {}, performance.now()); await new Promise(done => setTimeout(done, 200)); } }; });
};
test('a ship at sea stands in the water below her, one off a beach does not lie on the sand', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message)); await open(page, '&kaart=eilanden');
  const r = await page.evaluate(async () => {
    const F = __SHIPS_V1__, s = F.launch('france', 'frigate', 3150, 2600), look = async () => { camera.x = s.x; camera.y = s.y; camera.zoom = .9; clampCamera(); await __drawV1(8); return __SHIP_ART_V1__.mirrored(); };
    const sea = await look(), at = [s.x, s.y].join(); s.dead = true; s.sunkAt = elapsed; const sunk = await look(); s.dead = false;
    let y = 0; for (let q = 300; q < 4700 && !y; q += 10) if (__SEA_V1__.inland(1500, q) < -8 && __SEA_V1__.inland(1500, q + 20) > -8) y = q; s.x = 1500; s.y = y; const beach = y ? await look() : 0;
    return { sea, sunk, beach, at };
  });
  expect(r.sea).toBe(1); expect(r.sunk).toBe(0); expect(r.beach).toBe(0); expect(errors).toEqual([]);
});
test('a bridge is mirrored in the river, not in the ice', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message)); await open(page, '');
  const r = await page.evaluate(async () => {
    camera.x = 1550; camera.y = 1480; camera.zoom = 1.1; clampCamera(); await __drawV1(5); const open = __ISO_VIEW_V1__.stats().mirrors;
    const M = __WATER_MIRROR_V1__, b = [{ prop: { image: document.createElement('canvas'), w: 90, h: 40, pivot: { x: 45, y: 30 } }, X: 200, Y: 200, k: 1, y: 1430 }], V = { zoom: 1, W: 800, H: 600, sx: x => x - 1300, sy: y => y / 2 - 500, height: () => 0 };
    const g = document.createElement('canvas').getContext('2d'), flows = M.bridges(g, V, b, 1), old = window.__RIVER_ICE_V1__; let ice = 0;
    window.__RIVER_ICE_V1__ = { cover: () => 1 }; ice = M.bridges(g, V, b, 1); window.__RIVER_ICE_V1__ = old; return { open, flows, ice };
  });
  expect(r.open).toBeGreaterThan(0); expect(r.flows).toBe(1); expect(r.ice).toBe(0); expect(errors).toEqual([]);
});
