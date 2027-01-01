const { test, expect } = require('@playwright/test');
// Horses that stand: each does something of its own now and then. Drawing only.

test('a resting squadron does not stand like statues, and comes back to order when it rides', async ({ page }) => {
  const wrong = []; page.on('pageerror', e => wrong.push(e.message));
  const asked = []; page.on('request', r => { if (/_iso_cavrest_atlas/.test(r.url())) asked.push(r.url()); });
  await page.goto('/play.html?view=iso&test=1&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  expect(asked.length).toBe(0);      // nothing of it at the start
  await page.evaluate(() => {
    const men = Array.from({ length: 12 }, (_, i) => createUnit('france', 'cavalry', 4300 + i % 4 * 34, 1900 + (i >> 2) * 34)), o = createUnit('france', 'officer', 4400, 1880);
    __TROOPS_V1__.applyTroop(o, 'mounted'); window.REG = createCavalryRegimentV06('france', [...men, o]);
    camera.zoom = 1.3; lookAtPlace(4350, 1930); window.spot = () => JSON.stringify(units.map(u => [u.id, u.x, u.y])); window.was = spot();
    window.most = 0; window.least = 99; const draw = renderStableFrameV1;
    window.look = () => { draw(() => {}, performance.now()); const n = __ISO_VIEW_V1__.stats().resting || 0; most = Math.max(most, n); return n; };
  });
  await page.waitForFunction(() => look() >= 2, null, { timeout: 20000 });
  const r = await page.evaluate(() => ({ same: was === spot(), frames: __ISO_VIEW_V1__.stats().missing }));
  expect(r.same).toBe(true);
  expect(asked.length).toBeGreaterThan(0);
  const riding = await page.evaluate(() => { orderGroupPathV06(REG, 4900, 1930, 'line', 0); for (let i = 0; i < 40; i++) { RTS_SIM.step(.05); look(); } return look(); });
  expect(riding).toBeLessThanOrEqual(1);
  expect(wrong).toEqual([]);
});

test('a squadron is drawn opened out, never far, and in the melee every man where he is', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1');
  const r = await page.evaluate(() => {
    const C = __ARMY_CHARACTER_V1__, men = Array.from({ length: 12 }, (_, i) => createUnit('france', 'cavalry', 4300 + i * 30, 1900)), o = createUnit('france', 'officer', 4400, 1880);
    __TROOPS_V1__.applyTroop(o, 'mounted'); createCavalryRegimentV06('france', [...men, o]); men.forEach((u, i) => { u.x = 4300 + i * 30; u.y = 1900; });
    const shift = () => { C.begin(); return men.map(u => { const m = { moving: false }; for (let i = 0; i < 200; i++) C.drift(u, m, 0, .1, false); return m.ox; }); };
    const rest = shift(); men.forEach(u => { u.meleeActionUntil = elapsed + 5; }); const melee = shift();
    return { left: rest[0], right: rest[11], most: Math.max(...rest.map(Math.abs)), melee: Math.max(...melee.map(Math.abs)) };
  });
  expect(r.left).toBeLessThan(-15); expect(r.right).toBeGreaterThan(15);
  expect(r.most).toBeLessThan(42); expect(r.melee).toBeLessThan(7);
});

test('the army lab has horse that obeys', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1&lab=1');
  await page.waitForFunction(() => window.__ARMY_LAB_V1__);
  const r = await page.evaluate(() => {
    const reg = makeCavalryRegimentScenarioV062('france', 4300, 1900, 8); if (!reg) return null;
    const x = () => centroid(regimentMembers(reg)).x, a = x(); orderGroupPathV06(reg, 4800, 1900, 'line', 0); for (let i = 0; i < 100; i++) RTS_SIM.step(.05); return x() - a;
  });
  expect(r).toBeGreaterThan(100);
});
