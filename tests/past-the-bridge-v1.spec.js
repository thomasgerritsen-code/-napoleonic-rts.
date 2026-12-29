const { test, expect } = require('@playwright/test');
// Horse over the river among other regiments: once over the bridge it does not turn back.
test('a cavalry regiment crosses the bridge once and rides on to its goal', async ({ page }) => {
  test.setTimeout(120_000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; let s = 1815; Math.random = () => { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; });
  await page.goto('/play.html?view=iso&gpu=off&test=past-the-bridge'); await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__PAST_THE_BRIDGE_V1__ && window.__TROOPS_V1__, null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    aiMilitaryOrder = () => {}; for (const u of units) if (u.type !== 'worker') u.dead = true;
    const mk = (kind, y) => { const us = []; for (let i = 0; i < (kind === 'cavalry' ? 10 : 24); i++) us.push(createUnit('france', kind, 850 + (i % 6) * 16, y + (i / 6 | 0) * 16)); const o = createUnit('france', 'officer', 834, y); if (kind === 'cavalry') { __TROOPS_V1__.applyTroop(o, 'mounted'); return createCavalryRegimentV06('france', [...us, o]); } return createRegiment('france', [...us, o, createUnit('france', 'drummer', 834, y + 16)]); };
    const all = [0, 1, 2, 3, 4].map(i => mk(i === 2 ? 'cavalry' : 'infantry', 1700 + i * 200)); all.forEach((q, i) => orderGroupPathV06(q, 2300, 1700 + i * 200, 'line'));
    const horse = all[2], at = () => centroid(regimentMembers(horse)); let far = 0, back = 0, t = 0;
    for (; t < 60; t += 1 / 30) { update(1 / 30); const x = at().x; far = Math.max(far, x); back = Math.max(back, far - x); if (!horse.path && Math.hypot(x - 2300, at().y - 2100) < 90) break; }
    return { t, back };
  });
  expect(r.t).toBeLessThan(45); expect(r.back).toBeLessThan(70); expect(errors).toEqual([]);
});
