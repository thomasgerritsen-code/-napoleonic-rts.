const { test, expect } = require('@playwright/test');
const fs = require('fs');
// Turf on the fortress (scripts/turf-iso-fortress.py) and snow that closes over its joints.
test.use({ viewport: { width: 1000, height: 640 } });
test('the banks wear turf, run out softly into the yard, and the snow leaves no joints open', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  expect(JSON.parse(fs.readFileSync('graphics-lab/assets/iso/fortress/fortress.json', 'utf8')).turf).toBe(1);
  await page.goto('/play.html?view=iso&test=1&licht=1&scenario=verdedig'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__FORT_SCENARIO_V1__, null, { timeout: 60000 });
  await page.evaluate(() => { const c = centroid(units.filter(u => u.side === 'france')); camera.zoom = 1; lookAtPlace(c.x, c.y); });
  await page.waitForFunction(() => __FORTRESS_ART_V1__.ready(), null, { timeout: 30000 });
  const r = await page.evaluate(async () => {
    const m = __FORTRESS_ART_V1__.meta(), read = (im, x, y, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(im, x, y, w, h, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
    const [, x, y, w, h] = m.parts['body:29'], d = read(m.sheets.body, x, y, w, h);
    // How much neighbouring points of the bank differ: smooth felt has next to nothing.
    let rough = 0, n = 0, soft = 0; for (let i = 0; i < d.length - 4; i += 4) { if (d[i + 3] > 20 && d[i + 3] < 235) soft++; if (d[i + 3] > 250 && d[i + 7] > 250) { rough += Math.abs(d[i + 1] - d[i + 5]); n++; } }
    // In the snow: along the near cut of this piece the white reaches as far as the turf.
    elapsed = 860; let white = null; for (let i = 0; i < 200 && !white; i++) { const q = __SNOW_COVER_V1__.over(m.sheets.body); if (q && q.width) white = q; await new Promise(f => setTimeout(f, 50)); }
    const k = white.width / m.sheets.body.width, s = read(white, 0, 0, white.width, white.height); let bare = 0, edge = 0;
    for (let c = 20; c < w - 20; c++) { let last = -1; for (let j = 0; j < h; j++) if (d[(j * w + c) * 4 + 3] > 200) last = j; if (last < 0) continue; edge++; const X = Math.round((x + c) * k), Y = Math.floor((y + last) * k); if (s[(Y * white.width + X) * 4 + 3] < 120) bare++; }
    return { rough: rough / n, soft, edge, bare };
  });
  console.log('FORTRESS_TURF', JSON.stringify(r)); expect(errors).toEqual([]);
  expect(r.rough).toBeGreaterThan(3); expect(r.soft).toBeGreaterThan(300); expect(r.edge).toBeGreaterThan(50); expect(r.bare / r.edge).toBeLessThan(.08);
});

test('snow lies on every roof in the yard, thatch and tiles too, and not on the timber below', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1&scenario=verdedig'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__FORT_SCENARIO_V1__, null, { timeout: 60000 });
  await page.evaluate(() => { const c = centroid(units.filter(u => u.side === 'france')); camera.zoom = 1; lookAtPlace(c.x, c.y); }); await page.waitForFunction(() => __FORTRESS_ART_V1__.ready(), null, { timeout: 30000 });
  const r = await page.evaluate(async () => {
    const m = __FORTRESS_ART_V1__.meta(), im = m.sheets.yard; elapsed = 860; let q = null; for (let i = 0; i < 200 && !q?.width; i++) { q = __SNOW_COVER_V1__.over(im); await new Promise(f => setTimeout(f, 50)); }
    const k = q.width / im.width, c = document.createElement('canvas'); c.width = q.width; c.height = q.height; const g = c.getContext('2d'); g.drawImage(q, 0, 0);
    const white = (x, y, w, h) => { const d = g.getImageData(Math.round(x * k), Math.round(y * k), Math.round(w * k), Math.round(h * k)).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n / (d.length / 4); };
    return { thatch: white(25, 425, 170, 85), tiles: white(720, 65, 135, 70), chapel: white(470, 115, 155, 75), slate: white(240, 75, 170, 90), timber: white(35, 530, 150, 30) };
  });
  console.log('FORTRESS_ROOFS', JSON.stringify(r)); for (const k of ['thatch', 'tiles', 'chapel', 'slate']) expect(r[k], k).toBeGreaterThan(.95); expect(r.timber).toBeLessThan(.1);
});
