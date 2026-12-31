const { test, expect } = require('@playwright/test');

test('a gun takes canister for men close by, the ball for men far off, and wastes nothing while it is being laid', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=canister'); await page.waitForFunction(() => window.__CAVALRY_ARTILLERY_V1__ && window.__TROOP_TRAITS_V1__ && document.readyState === 'complete');
  const run = (distance, seconds) => page.evaluate(({ distance, seconds }) => {
    requestAnimationFrame = () => 0; for (const n of ['aiMilitaryOrder', 'aiDevelop', 'aiCommanderMilitaryOrderV1', 'aiOrderReg']) window[n] = () => {}; resetGame();
    const X = 2300, Y = 3500, gun = createUnit('france', 'artillery', X, Y), crew = [createUnit('france', 'infantry', X - 20, Y + 20), createUnit('france', 'infantry', X - 20, Y - 20)];
    createArtilleryBatteryV06('france', gun, crew); const foe = []; for (let i = 0; i < 24; i++) foe.push(createUnit('britain', 'infantry', X + distance + (i / 12 | 0) * 16, Y - 90 + i % 12 * 16));
    let shots = 0, last = gun.reload; for (let i = 0; i < seconds * 10; i++) { for (const u of foe) u.reload = 999; RTS_SIM.step(.1); if (gun.reload > last + 1) shots++; last = gun.reload; }
    const box = __CAVALRY_ARTILLERY_V1__.ammo(gun);
    return { shots, ball: 24 - box.round, canister: 10 - box.grape, mode: gun.artilleryMode, hurt: foe.filter(u => u.dead || u.hp < 100).length };
  }, { distance, seconds });
  const near = await run(90, 6), far = await run(230, 12);
  expect(near.canister).toBeGreaterThan(0); expect(near.ball).toBe(0); expect(near.hurt).toBeGreaterThan(3);
  expect(far.ball).toBeGreaterThan(0); expect(far.canister).toBe(0);
  for (const r of [near, far]) { expect(r.ball + r.canister).toBe(r.shots); expect(r.mode).toBe('round'); }
});
