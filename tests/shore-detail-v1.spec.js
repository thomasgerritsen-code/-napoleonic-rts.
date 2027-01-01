// What lies and grows along the water (shore-detail-v1).
const { test, expect } = require('@playwright/test');
async function open(page, map) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=shore&licht=1&kaart=' + map, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__SHORE_DETAIL_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => { window.look = (x, y, zoom) => { camera.zoom = zoom; lookAtPlace(x, y); for (let i = 0; i < 4; i++) renderStableFrameV1(() => {}, performance.now()); }; });
  return errors;
}
// Near a place (or everywhere): how many of each kind, and how far from the water.
const kinds = (page, at) => page.evaluate(at => { const n = {}; for (const [x, y, kind] of __SHORE_DETAIL_V1__.all()) { if (at && Math.hypot(x - at[0], y - at[1]) > 420) continue; const c = n[kind] ||= { n: 0, road: 0, low: Infinity, high: -Infinity }, d = __SHORE_DETAIL_V1__.ashore(x, y); c.n++; c.low = Math.min(c.low, d); c.high = Math.max(c.high, d); if (d > 0 && roadNetworkAtV066(x, y)) c.road++; } return n; }, at);

test('by river and lake: reed at the edge, lilies on the lake, nothing on a road, and only once', async ({ page }) => {
  const errors = await open(page, 'rivierdal');
  await page.evaluate(() => look(425, 1800, .4)); expect(await page.evaluate(() => __SHORE_DETAIL_V1__.stats().drawn)).toBe(0);
  await page.evaluate(() => look(425, 1800, 1.3)); const lake = await kinds(page);
  expect(lake.reed.n).toBeGreaterThan(20); expect(lake.reed.low).toBeGreaterThan(-12); expect(lake.reed.high).toBeLessThan(40); expect(lake.lily.high).toBeLessThan(-10); expect(lake.boulder).toBeUndefined();
  const before = await page.evaluate(() => JSON.stringify(__SHORE_DETAIL_V1__.all())); await page.evaluate(() => { for (let i = 0; i < 5; i++) renderStableFrameV1(() => {}, performance.now()); });
  expect(await page.evaluate(() => JSON.stringify(__SHORE_DETAIL_V1__.all()))).toBe(before);
  await page.evaluate(() => look(riverCenterXAtYV067(1700), 1700, 1.3));
  const all = await kinds(page); expect(all.reed.n).toBeGreaterThan(lake.reed.n); for (const k of Object.values(all)) expect(k.road).toBe(0);
  expect(errors).toEqual([]);
});

test('by the sea: weed and marram on the sand, boulders on the rocks, some of it above the snow', async ({ page }) => {
  const errors = await open(page, 'eilanden');
  await page.evaluate(() => look(1300, 300, 1.3)); const sand = await kinds(page, [1300, 300]);
  expect(sand.weed.n).toBeGreaterThan(15); expect(sand.weed.low).toBeGreaterThan(5); expect(sand.marram.low).toBeGreaterThan(40); expect(sand.reed).toBeUndefined();
  await page.evaluate(() => look(150, 1400, 1.3)); const rock = await kinds(page, [150, 1400]);
  expect(rock.boulder.n).toBeGreaterThan((sand.boulder?.n || 0) + 15); expect(rock.boulder.low).toBeGreaterThan(0); expect(rock.wetrock.high).toBeLessThan(8);
  const cold = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 600; const g = c.getContext('2d'), v = { sx: x => x, gy: (x, y) => (y - 1100) / 2, dpr: 1, part: [0, 0, 600, 600], left: 0, right: 600, top: 1100, bottom: 1900 }, D = __SHORE_DETAIL_V1__;
    return [D.draw(g, 1, { ...v, strength: 1 }, null), D.draw(g, 1, { ...v, strength: 0 }, null, true), D.draw(g, 1, { ...v, strength: 1 }, null, true)];
  });
  expect(cold[1]).toBe(0); expect(cold[2]).toBeGreaterThan(20); expect(cold[2]).toBeLessThan(cold[0]); expect(errors).toEqual([]);
});

test('in winter the sea keeps a strip of beach clear, with cakes of ice before it', async ({ page }) => {
  const errors = await open(page, 'eilanden'); await page.evaluate(() => look(150, 1400, 1.3)); const near = await kinds(page, [150, 1400]);
  expect(near.floe.n).toBeGreaterThan(10); expect(near.floe.high).toBeLessThan(10);
  const r = await page.evaluate(() => {
    const D = __SHORE_DETAIL_V1__, lines = D.snowline(), far = lines.flat().map(([x, y]) => D.ashore(x, y));
    const counted = () => { const g = document.createElement('canvas').getContext('2d'); let n = 0; const real = g.drawImage; g.drawImage = function (...a) { n++; return real.apply(this, a); }; return [g, () => n]; };
    const v = { sx: x => x, gy: (x, y) => (y - 1100) / 2, dpr: 1, part: [0, 0, 600, 600], left: 0, right: 600, top: 1100, bottom: 1900, strength: 1 }, [g, count] = counted(), drawn = D.draw(g, 1, v, null);
    return { islands: lines.length === __SEA_V1__.islands.length, low: Math.min(...far), high: Math.max(...far), same: D.snowline() === lines, drawn, count: count() };
  });
  expect(r.islands && r.same).toBe(true); expect(r.low).toBeGreaterThan(2); expect(r.high).toBeLessThan(50); expect(r.drawn).toBe(r.count); expect(errors).toEqual([]);
});
