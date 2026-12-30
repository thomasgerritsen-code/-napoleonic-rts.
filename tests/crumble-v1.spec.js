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

test('tents do not crumble: struck down they sink to a heap of canvas, which stays a while', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=crumble-tents&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__CRUMBLE_V1__, null, { timeout: 60_000 });
  const draw = n => page.evaluate(n => { for (let i = 0; i < n; i++) { __RTS_DEBUG__.tick(.1); camera.x = C.x; camera.y = C.y; camera.zoom = 1.2; clampCamera(); renderStableFrameV1(() => {}, performance.now()); } }, n);
  await page.evaluate(() => { isVisibleToFrance = () => true; const h = buildings.find(b => b.side === 'france' && b.type === 'towncenter'); window.C = createBuilding('france', 'camp', h.x + 260, h.y + 330, true); });
  await expect.poll(async () => { await draw(1); return page.evaluate(() => !!__ISO_VIEW_V1__.prop('camp_fr')); }, { timeout: 30_000 }).toBe(true);
  await draw(2); await page.evaluate(() => { C.hp = C.maxHp * .4; }); await draw(3);
  const hurt = await page.evaluate(() => { const p = __ISO_VIEW_V1__.prop('camp_fr'); return [__CRUMBLE_V1__.look(C, p, 1) === p, __CRUMBLE_V1__.stats().bits]; }); expect(hurt).toEqual([true, 0]);
  await page.evaluate(() => { C.hp = 0; C.dead = true; }); await draw(6); const half = await page.evaluate(() => __CRUMBLE_V1__.fallen()[0].low); await draw(14);
  const r = await page.evaluate(() => { const f = __CRUMBLE_V1__.fallen()[0]; return { low: f.low, other: f.image !== f.prop.image, n: __ISO_VIEW_V1__.stats().ruins }; });
  expect(half).toBeLessThan(1); expect(half).toBeGreaterThan(r.low); expect(r.low).toBeCloseTo(.42, 2); expect(r.other).toBe(true); expect(r.n).toBe(1); expect(errors).toEqual([]);
});
