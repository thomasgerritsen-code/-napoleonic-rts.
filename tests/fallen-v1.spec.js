const { test, expect } = require('@playwright/test');

// The fallen stayed in the list of units for the whole battle, and every step walked past them all.
test('a minute after his death a man leaves the list; his regiment, the result and a saved battle go on', async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&mode=singleplayer&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && document.readyState === 'complete' && window.__FALLEN_V1__ && window.__SAVED_GAME_V1__ && window.__BATTLE__, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
    const form = (side, x, y) => { const men = Array.from({ length: 30 }, () => createUnit(side, 'infantry', x, y)); men.push(createUnit(side, 'officer', x, y), createUnit(side, 'drummer', x, y)); const q = createRegiment(side, men); arrangeRegiment(q, x, y, 'line'); regimentMembers(q).forEach(u => { u.x = u.targetX; u.y = u.targetY; }); return q; };
    const A = form('france', 1500, 1500), B = form('britain', 5400, 1500); update(1 / 30);
    const order = units.map(u => u.id), fell = regimentMembers(A).filter(u => u.type === 'infantry').slice(4, 10), foe = regimentMembers(B)[0];
    for (const u of fell) applyDamage(u, 9999); selectedUnits.add(fell[0]);
    const run = s => { for (let i = 0; i < s * 30; i++) update(1 / 30); };
    run(40); const soon = fell.filter(u => units.includes(u)).length; run(40);
    const ids = new Set(units.map(u => u.id)), left = order.filter(id => ids.has(id));
    const out = { soon, late: fell.filter(u => units.includes(u)).length, dead: units.filter(u => u.dead).length, sameOrder: units.filter(u => order.includes(u.id)).every((u, i) => u.id === left[i]),
      men: regimentMembers(A).length, known: A.memberIds.length, chosen: selectedUnits.has(fell[0]), gone: __FALLEN_V1__.gone(fell[0].id), standing: __FALLEN_V1__.gone(foe.id), stats: __FALLEN_V1__.stats() };
    return out;
  });
  console.log('FALLEN', JSON.stringify(r));
  expect(r).toMatchObject({ soon: 6, late: 0, dead: 0, sameOrder: true, men: 26, known: 32, chosen: false, gone: true, standing: false });
  expect(errors).toEqual([]);
});

// The checks over all men run for the tests only.
test('a player\'s own game runs without the test checks', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  await page.goto('/play.html?view=iso&mode=singleplayer&licht=1&geluid=0');
  await page.waitForFunction(() => window.__GAME_HEALTH__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  expect(await page.evaluate(() => __GAME_HEALTH__.timerId)).toBe(null);
});
