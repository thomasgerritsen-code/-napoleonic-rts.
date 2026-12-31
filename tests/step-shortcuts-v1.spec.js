const { test, expect } = require('@playwright/test');

// The shortcuts in the work per man per step give the answers of the long way round.
async function field(page) {
  await page.goto('/play.html?view=iso&test=stap');
  await page.waitForFunction(() => window.__TARGET_SEARCH_CADENCE_V1__ && window.__TROOPS_V1__ && window.RTS_SIM);
  await page.evaluate(() => {
    resetGame(); isVisibleToFrance = () => true;
    for (const u of units) if (u.type !== 'worker') u.dead = true;
    window.troop = (side, x, y) => {
      const men = Array.from({ length: 24 }, (_, i) => createUnit(side, 'infantry', x + (i / 12 | 0) * 16, y + (i % 12 - 6) * 13));
      return createRegiment(side, [...men, createUnit(side, 'officer', x - 30, y), createUnit(side, 'drummer', x - 30, y + 16)]);
    };
  });
}

test('the nearest enemy is the one a look at everybody finds', async ({ page }) => {
  await field(page);
  const wrong = await page.evaluate(() => {
    for (let i = 0; i < 4; i++) { troop('france', 3500 + i * 40, 1300 + i * 260); troop('britain', 3680 + i * 25, 1330 + i * 260); }
    const out = [];
    for (let s = 0; s < 90; s++) {
      RTS_SIM.step(1 / 60);
      if (s % 15) continue;
      for (const u of units) {
        if (u.dead || u.routing || u.type === 'worker') continue;
        let best = null, bd = 30 * 30;
        for (const e of units) { if (e.dead || e.routing || e.type === 'worker' || e.side === u.side) continue; const d = (e.x - u.x) ** 2 + (e.y - u.y) ** 2; if (d < bd) { bd = d; best = e; } }
        const got = nearestEnemyEntity(u, 30);
        if (u.type !== 'cavalry' && (got?.id ?? null) !== (best?.id ?? null)) out.push([s, u.id, got?.id, best?.id]);
      }
    }
    return out;
  });
  expect(wrong).toEqual([]);
});

test('officer, drummer and running men count from the moment they fall or run', async ({ page }) => {
  await field(page);
  const r = await page.evaluate(() => {
    const reg = troop('france', 3500, 1500); RTS_SIM.step(1 / 60);
    const by = id => units.find(u => u.id === id), full = supportOf(reg);
    by(reg.drummerId).dead = true; const noDrum = supportOf(reg);
    by(reg.officerId).dead = true; const none = supportOf(reg);
    refreshRegiment(reg);          // the shock of the loss itself
    const men = regimentMembers(reg), before = men.map(u => u.morale = 80)[0];
    refreshRegiment(reg); const calm = men[0].morale;
    const runner = createUnit('france', 'infantry', 3520, 1500); runner.morale = 0; routeUnit(runner);
    if (!runner.routing) runner.routing = true;
    refreshRegiment(reg);
    return { full, noDrum, none, before, calm, shaken: men[0].morale };
  });
  expect(r.full).toBeCloseTo(1); expect(r.noDrum).toBeCloseTo(.55); expect(r.none).toBeCloseTo(-.5);
  expect(r.calm).toBe(80); expect(r.shaken).toBeLessThan(80);
});

test('a man crosses open field straight and still goes round a house put in his way', async ({ page }) => {
  await field(page);
  const r = await page.evaluate(() => {
    const walk = house => {
      const u = createUnit('france', 'infantry', 3500, 1500), goal = { x: 3900, y: 1500 };
      const b = house && createBuilding('france', 'house', 3700, 1500, true);
      let off = 0, inside = 0;
      for (let i = 0; i < 1200 && Math.hypot(goal.x - u.x, goal.y - u.y) > 6; i++) {
        elapsed += 1 / 60; moveToward(u, goal.x, goal.y, 1 / 60); off = Math.max(off, Math.abs(u.y - 1500));
        if (b && Math.abs(u.x - b.x) < b.w / 2 && Math.abs(u.y - b.y) < b.h / 2) inside++;
      }
      const left = Math.hypot(goal.x - u.x, goal.y - u.y); u.dead = true; if (b) b.dead = true; return { off, inside, left };
    };
    return { open: walk(false), house: walk(true) };
  });
  expect(r.open.left).toBeLessThan(7); expect(r.open.off).toBeLessThan(2);
  expect(r.house.left).toBeLessThan(7); expect(r.house.inside).toBe(0); expect(r.house.off).toBeGreaterThan(15);
});
