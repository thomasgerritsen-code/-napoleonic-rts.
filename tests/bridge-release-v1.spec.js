const { test, expect } = require('@playwright/test');
// A gun whose way ends on a bridge does not hold that bridge for ever against the army behind it.
test('a battery that halts on the bridge leaves it by its next order, and the regiment behind it comes over', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/play.html?view=iso&licht=1&test=bridge-release', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__BATTLE_PLAN_V1__ && document.readyState === 'complete', null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    requestAnimationFrame = () => 0; aiDevelop = aiMilitaryOrder = () => {}; checkVictory = () => {}; for (const u of units) u.dead = true;
    const c = WATER_CROSSINGS_V067.find(q => q.id === 'pont-crete'), run = s => { for (let i = 0; i < s * 10; i++) __RTS_DEBUG__.tick(.1); };
    const gun = createUnit('france', 'artillery', c.x + 230, c.y), battery = createArtilleryBatteryV06('france', gun, [0, 1].map(i => createUnit('france', 'infantry', gun.x + 40, c.y + i * 20)));
    const us = Array.from({ length: 20 }, (_, i) => createUnit('france', 'infantry', c.x + 480 + (i / 10 | 0) * 16, c.y - 70 + i % 10 * 14));
    const reg = createRegiment('france', [...us, createUnit('france', 'officer', c.x + 520, c.y), createUnit('france', 'drummer', c.x + 520, c.y + 14)]);
    run(1); orderGroupPathV06(battery, c.x + 25, c.y, 'line', Math.PI); run(25);
    const parked = { on: Math.abs(gun.x - c.x) < c.length / 2, holds: !!battery.crossingTrafficV068 };
    orderGroupPathV06(reg, c.x - 420, c.y + 60, 'line', Math.PI); run(3);
    orderGroupPathV06(battery, c.x - 330, c.y - 160, 'line', Math.PI); run(60);
    return { parked, gun: gun.x < c.x - 150, over: us.filter(u => !u.dead && u.x < c.x - 150).length };
  });
  expect(r.parked).toEqual({ on: true, holds: false }); expect(r.gun).toBe(true); expect(r.over).toBeGreaterThan(17);
});
