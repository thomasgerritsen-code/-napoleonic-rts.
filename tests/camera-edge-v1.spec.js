const { test, expect } = require('@playwright/test');
// The map fills the screen up to its own edge: no wide strip of bare paper, and all that lies on it can be brought clear of the bars.
for (const [name, viewport, map = ''] of [['desktop', { width: 1920, height: 1080 }], ['mountain pass', { width: 1920, height: 1080 }, '&kaart=bergpas'], ['phone', { width: 390, height: 844 }], ['phone on its side', { width: 844, height: 390 }]])
  test(`the camera stops at the edge of the map (${name})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/play.html?view=iso&test=rand&licht=1' + map, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
    const r = await page.evaluate(() => {
      window.requestAnimationFrame = () => 0; const out = [], hq = [];
      // The edge as it is drawn: hills by the north edge stand up over it, and count as map, not as paper.
      const drawnTop = () => { let top = Infinity; for (let y = 0; y < 1600; y += 20) top = Math.min(top, __ISO_VIEW_V1__.screenOf(camera.x, y).y); return top; };
      for (const zoom of [.42, .72, 1, 1.6]) {
        camera.zoom = zoom; camera.x = 4000; camera.y = -9e3; clampCamera(); const top = drawnTop(); camera.y = 9e4; clampCamera(); const foot = innerHeight / 2 - (WORLD.height - camera.y) * zoom / 2;
        out.push([top, foot, WORLD.height * zoom / 2 > innerHeight]); camera.y = 2500; clampCamera(); out.push(camera.y === 2500);
      }
      for (const b of buildings.filter(b => b.type === 'towncenter')) { camera.zoom = .72; camera.x = b.x; camera.y = b.y; clampCamera(); const p = worldToScreen(b.x, b.y); hq.push(p.y > 90 && p.y < innerHeight - 130); }
      return { out, hq };
    });
    for (const q of r.out) if (Array.isArray(q)) { if (q[2]) { expect(Math.abs(q[0] - 64)).toBeLessThan(4); expect(q[1]).toBeCloseTo(120, 0); } } else expect(q).toBe(true);
    expect(r.hq).toEqual([true, true]);
  });
