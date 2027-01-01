const { test, expect } = require('@playwright/test');

// Regiments on the same road march one behind the other, and are no later for it.
test('four regiments on one road do not walk through each other', async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=1&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__MARCH_FILE_V1__, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    v05PeaceMode = true; const R = [];
    for (let k = 0; k < 4; k++) {
      const cx = 2600, cy = 1500 + k * 300, men = Array.from({ length: 24 }, () => createUnit('france', 'infantry', cx, cy));
      const q = createRegiment('france', [...men, createUnit('france', 'officer', cx, cy), createUnit('france', 'drummer', cx, cy)]), slots = finalFormationOffsetsV063(q, 'line');
      for (const u of regimentMembers(q)) { const o = slots.get(u.id); u.x = u.targetX = cx + o.ox; u.y = u.targetY = cy + o.oy; }
      q.facing = 0; R.push(q);
    }
    selectedBuilding = null; selectedUnits.clear(); for (const q of R) for (const u of regimentMembers(q)) selectedUnits.add(u);
    issueMoveWithFacingV06(5200, 3300, null);
    let worst = 0, mixed = 0, road = 0, t0 = elapsed, done = null;
    for (let i = 0; i < 560 && done === null; i++) {
      RTS_SIM.step(.25); if (i % 8) continue;
      for (let a = 0; a < 4; a++) for (let c = a + 1; c < 4; c++) {
        const C = regimentMembers(R[c]), n = regimentMembers(R[a]).filter(u => C.some(v => (u.x - v.x) ** 2 + (u.y - v.y) ** 2 < 225)).length;
        worst = Math.max(worst, n); if (n > 4) mixed++;
      }
      road = Math.max(road, R.filter(q => q.movementPhaseV063 === 'road-marching').length);
      if (!R.some(q => q.marchV063)) done = elapsed - t0;
    }
    return { worst, mixed, road, done, held: __MARCH_FILE_V1__.stats().held, dead: R.flatMap(q => regimentMembers(q)).filter(u => u.dead).length };
  });
  console.log('MARCH_FILE', JSON.stringify(r));
  expect(r.road).toBeGreaterThan(2); expect(r.held).toBeGreaterThan(0);
  expect(r.mixed).toBe(0); expect(r.done).not.toBeNull(); expect(r.done).toBeLessThan(105);
  expect(errors).toEqual([]);
});
