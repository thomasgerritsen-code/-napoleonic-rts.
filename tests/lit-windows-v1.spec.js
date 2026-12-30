const { test, expect } = require('@playwright/test'), fs = require('node:fs');
// Windows light up at dusk, over the night's colour; by day nothing is drawn or fetched.
test('windows burn at dusk, most houses go to bed, and by day there is nothing', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=ramen&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const L = __LIT_WINDOWS_V1__, wait = ms => new Promise(done => setTimeout(done, ms));
    for (let a = -2; a < 100; a++) for (let b = -2; b < 100; b++) exploredCells.add(a + ',' + b);
    camera.x = 560; camera.y = 950; camera.zoom = 1; const world = () => JSON.stringify(buildings.map(b => [b.x, b.y, b.hp])), before = world();
    const at = async h => { elapsed = (h + 16) % 24 * 25; for (let i = 0; i < 12; i++) { clampCamera(); renderStableFrameV1(() => {}, performance.now()); await wait(80); } const el = document.getElementById('iso-lamps'); return { ...L.stats(), lamps: __ISO_VIEW_V1__.stats().lamps, shown: !!el && el.style.display === 'block' }; };
    const noon = await at(12), evening = await at(21.5), el = document.getElementById('iso-lamps');
    const order = el.compareDocumentPosition(document.getElementById('iso-grade-night')) & Node.DOCUMENT_POSITION_PRECEDING;
    const d = el.getContext('2d').getImageData(0, 0, el.width, el.height).data; let bright = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 90 && d[i] > 200 && d[i + 2] < 190) bright++;
    const late = await at(2), again = await at(12), lights = h => { const S = __DAY_NIGHT_V1__.at((h + 16) % 24 * 25); let n = 0; for (let i = 0; i < 100; i++) if (L.strength(i / 100, false, S) > .5) n++; return n; };
    return { noon, evening, late, again, order: !!order, bright, size: [el.width, el.height, innerWidth], houses: [13, 21.5, 2, 5, 9].map(lights), watch: L.strength(.9, true, __DAY_NIGHT_V1__.at(18 * 25)), names: L.names(), same: before === world() };
  });
  expect(r.noon).toEqual({ loads: 0, draws: 0, ready: 0, lamps: 0, shown: false }); expect(r.evening.lamps).toBeGreaterThan(3); expect(r.evening.shown).toBe(true);
  expect(r.bright).toBeGreaterThan(10); expect(r.order).toBe(true); expect(r.size[0]).toBe(Math.ceil(r.size[2] / 3)); expect(r.again.shown).toBe(false);
  expect(r.houses[0]).toBe(0); expect(r.houses[1]).toBe(100); expect(r.houses[2]).toBe(30); expect(r.houses[3]).toBeGreaterThan(r.houses[2]); expect(r.houses[4]).toBe(0); expect(r.watch).toBeGreaterThan(.9);
  expect(fs.readdirSync('graphics-lab/assets/iso/lit').map(f => f.replace('.webp', '')).sort()).toEqual([...r.names].sort()); expect(r.same).toBe(true); expect(errors).toEqual([]);
});
