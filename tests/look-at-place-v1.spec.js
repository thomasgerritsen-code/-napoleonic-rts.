const { test, expect } = require('@playwright/test');

// Men on a hill are drawn higher than the flat map has them; whatever brings the camera to a place must reckon with it.
test('the camera jumps to the place itself, on a mountain too', async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto('/play.html?view=iso&test=1&licht=1&kaart=bergpas');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    const V = __ISO_VIEW_V1__, out = { off: 0, hidden: 0, n: 0, high: 0 }; camera.zoom = 1;
    for (let y = 100; y < WORLD.height; y += 150) for (let x = 300; x < WORLD.width - 300; x += 150) {
      lookAtPlace(x, y); const q = V.screenOf(x, y); out.n++;
      if (y > 900 && y < WORLD.height - 900) out.off = Math.max(out.off, Math.hypot(q.x - innerWidth / 2, q.y - innerHeight / 2));
      if (q.y < 50 || q.y > innerHeight) out.hidden++;
      camera.y = y; out.high = Math.max(out.high, innerHeight / 2 - V.screenOf(x, y).y);
    }
    // The minimap brings up what was pressed.
    const box = minimap.getBoundingClientRect(); let worst = { lift: 0 };
    for (let y = 1200; y < 3800; y += 100) for (let x = 600; x < 7400; x += 100) { camera.x = x; camera.y = y; const lift = innerHeight / 2 - V.screenOf(x, y).y; if (lift > worst.lift) worst = { x, y, lift }; }
    minimap.style.display = 'block'; const b = minimap.getBoundingClientRect();
    minimap.dispatchEvent(new MouseEvent('click', { clientX: b.left + worst.x / WORLD.width * b.width, clientY: b.top + worst.y / WORLD.height * b.height }));
    out.mini = Math.abs(V.screenOf(worst.x, worst.y).y - innerHeight / 2); out.lift = worst.lift;
    return out;
  });
  console.log('LOOK_AT', JSON.stringify(r));
  expect(r.high).toBeGreaterThan(200);      // there are mountains here
  expect(r.off).toBeLessThan(2); expect(r.hidden).toBe(0); expect(r.mini).toBeLessThan(60);     // one pixel of the small map is some thirty on the field
  expect(errors).toEqual([]);
});
