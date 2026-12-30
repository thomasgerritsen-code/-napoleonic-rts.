const { test, expect } = require('@playwright/test');
// Horses of one squadron differ in colour; the pictures are the same, the graphics chip dyes the hair.
test('a squadron rides bays, blacks, greys and chestnuts, each horse always the same', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=vacht&licht=1&gl=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const wait = ms => new Promise(done => setTimeout(done, ms));
    TERRAIN_WOODS.length = 0; units.length = 0; const horses = []; for (let i = 0; i < 24; i++) horses.push(createUnit('france', 'cavalry', 3500 + (i % 8) * 60, 2180 + (i / 8 | 0) * 110));
    for (const h of horses) { h.facing = 0; h.targetX = h.x; h.targetY = h.y; }
    for (let a = -2; a < 100; a++) for (let b = -2; b < 100; b++) exploredCells.add(a + ',' + b);
    camera.x = 3710; camera.y = 2290; camera.zoom = 1.5; clampCamera(); const el = document.getElementById('iso-gl'), copy = document.createElement('canvas');
    const look = () => { renderStableFrameV1(() => {}, performance.now()); copy.width = el.width; copy.height = el.height; const g = copy.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0); return g.getImageData(0, 0, copy.width, copy.height).data; };
    for (let i = 0; i < 14; i++) { look(); await wait(120); }
    // What part of the picture is black hair, brown hair or grey hair.
    const count = d => { const n = { black: 0, brown: 0, grey: 0 }; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 250) continue; const [a, b, c] = [d[i], d[i + 1], d[i + 2]], hi = Math.max(a, b, c), lo = Math.min(a, b, c); if (hi < 45) n.black++; else if (a > b * 1.25 && b > c * 1.1) n.brown++; else if (hi - lo < 16 && hi > 120) n.grey++; } return n; };
    const first = count(look()); await wait(120); const again = count(look());
    return { first, again, gl: __ISO_VIEW_V1__.stats().gl?.failed || false, drawn: horses.length };
  });
  console.log(JSON.stringify(r));
  expect(r.first.black).toBeGreaterThan(300); expect(r.first.grey).toBeGreaterThan(150); expect(r.first.brown).toBeGreaterThan(1000);
  expect(Math.abs(r.first.black - r.again.black)).toBeLessThan(r.first.black * .15); expect(errors).toEqual([]);
});
