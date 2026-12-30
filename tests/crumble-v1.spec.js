const { test, expect } = require('@playwright/test');

test('a building crumbles where it is hit, is whole again when mended, and leaves broken walls when it falls', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=crumble&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__CRUMBLE_V1__, null, { timeout: 60_000 });
  const frame = () => page.evaluate(() => { window.__RTS_DEBUG__.tick(.1); renderStableFrameV1(() => {}, performance.now()); });
  await page.evaluate(() => { window.B = createBuilding('france', 'barracks', 3700, 2300, true); isVisibleToFrance = () => true; camera.x = B.x; camera.y = B.y; camera.zoom = 1.2; clampCamera(); });
  // The solid pixels of its picture, left and right half.
  const solid = () => page.evaluate(() => {
    const prop = window.__ISO_VIEW_V1__.prop("barracks_fr"), now = window.__CRUMBLE_V1__.look(B, prop, 1), c = document.createElement('canvas'); c.width = 200; c.height = 200;
    const g = c.getContext('2d'); g.drawImage(now.image, 0, 0, 200, 200); const d = g.getImageData(0, 0, 200, 200).data, dark = [0, 0]; let full = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { full++; if (d[i] + d[i + 1] + d[i + 2] < 60) dark[i / 4 % 200 < 100 ? 0 : 1]++; }
    return { full, dark, same: now === prop };
  });
  await frame(); const whole = await solid(); expect(whole.same).toBe(true);
  // Shot at from the left: the holes break on the left.
  await page.evaluate(() => { projectiles.push({ x: B.x - 90, y: B.y + 30, target: B, side: 'britain', damage: 0, speed: 1, dead: false }); });
  await frame(); await page.evaluate(() => { B.hp = B.maxHp * .75; }); await frame(); await frame(); const hit = await solid();
  expect(hit.same).toBe(false);
  expect(hit.dark[0] - whole.dark[0]).toBeGreaterThan(60);
  expect(hit.dark[0] - whole.dark[0]).toBeGreaterThan((hit.dark[1] - whole.dark[1]) * 2);
  expect((await page.evaluate(() => window.__CRUMBLE_V1__.stats())).bits).toBeGreaterThan(0);
  // Nearly down: the roof is gone.
  await page.evaluate(() => { B.hp = B.maxHp * .1; }); await frame(); await frame(); const low = await solid(); expect(low.full).toBeLessThan(whole.full * .8);
  // Mended: whole again.
  await page.evaluate(() => { B.hp = B.maxHp; }); await frame(); await frame(); expect((await solid()).same).toBe(true);
  // Down: the ruin stays, until something is built on it.
  await page.evaluate(() => { B.hp = 0; B.dead = true; }); for (let i = 0; i < 20; i++) await frame();
  expect(await page.evaluate(() => window.__ISO_VIEW_V1__.stats().ruins)).toBe(1);
  await page.evaluate(() => { createBuilding('france', 'house', 3700, 2300, true); }); await frame(); await frame();
  expect(await page.evaluate(() => window.__CRUMBLE_V1__.stats().ruins)).toBe(0);
  expect(errors).toEqual([]);
});
