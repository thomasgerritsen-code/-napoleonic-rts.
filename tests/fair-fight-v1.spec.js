const { test, expect } = require('@playwright/test');
// The smallest regiment a player can form (12 men, officer, drummer) has the same courage and
// the same protection in line as the computer's of 18; and a loose man finds the bridge.
async function open(page) {
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; let q = 23; Math.random = () => { q = q * 16807 % 2147483647; return (q - 1) / 2147483646; }; });
  await page.goto('/play.html?view=iso&gpu=off&licht=1&test=fair');
  await page.waitForFunction(() => window.__NERVE_V1__ && window.__BATTLE_LINE_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; units.length = regiments.length = 0;
    window.make = (side, x, y, facing, n) => {
      const men = Array.from({ length: n }, () => createUnit(side, 'infantry', x, y)); men.push(createUnit(side, 'officer', x, y), createUnit(side, 'drummer', x, y));
      const reg = createRegiment(side, men); reg.facing = facing; arrangeRegiment(reg, x, y, 'line'); regimentMembers(reg).forEach(u => { u.x = u.targetX; u.y = u.targetY; }); return reg;
    };
  });
}

test('twelve men and eighteen lose as much life to the same volley, and as much courage for it', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => [12, 18, 36].map((n, k) => {
    const reg = make('france', 3700, 1500 + k * 500, 0, n), foe = createUnit('britain', 'infantry', 3860, 1500 + k * 500), men = regimentMembers(reg);
    const hp = men[0].hp, before = men.map(u => u.morale);
    // One man in six is hit.
    for (let i = 0; i < (n + 2) / 6; i++) dealCombatDamage(combatSourceFor(foe), men[i], 20, 8);
    return { side: __NERVE_V1__.side(reg, foe), lost: hp - men[0].hp, fear: men.reduce((s, u, i) => s + before[i] - u.morale, 0) / men.length };
  }));
  expect(r.map(q => q.side)).toEqual(['front', 'front', 'front']);
  expect(r[0].lost).toBeCloseTo(r[1].lost, 5); expect(r[1].lost).toBeCloseTo(r[2].lost, 5);
  expect(Math.abs(r[0].fear - r[1].fear)).toBeLessThan(2);
});

test('a small regiment that loses the fire fight steps back in order instead of falling apart', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const X = 3700, Y = 2300, f = make('france', X - 160, Y, 0, 12), b = make('britain', X + 160, Y, Math.PI, 18);
    orderGroupPathV06(f, X + 40, Y, 'line', 0); orderGroupPathV06(b, X - 40, Y, 'line', Math.PI);
    let back = null; const men = () => units.filter(u => u.side === 'france' && f.memberIds.includes(u.id) && !u.dead).length;
    for (let i = 0; i < 450 && back === null; i++) { __RTS_DEBUG__.tick(.1); if (f.destroyed || ['broken', 'withdrawing'].includes(f.cohesionPhase)) back = i / 10; }
    return { back, destroyed: f.destroyed, men: men() };
  });
  expect(r.destroyed).toBe(false);
  expect(r.back).toBeGreaterThan(12);
  expect(r.men).toBeGreaterThan(7);
});

test('horse and foot reach a rally point across the river, also when a house stands beyond the bridge', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const men = ['cavalry', 'cavalry', 'cavalry', 'infantry'].map((type, i) => {
      const u = createUnit('france', type, 900 + i * 22, 890 + i * 14); u.targetX = 2200 + i * 20; u.targetY = 400; u.arrivedAtTarget = false; return u;
    });
    for (let i = 0; i < 1100; i++) __RTS_DEBUG__.tick(.1);
    return men.map(u => Math.round(Math.hypot(u.x - 2200, u.y - 400)));
  });
  for (const d of r) expect(d).toBeLessThan(150);
});
