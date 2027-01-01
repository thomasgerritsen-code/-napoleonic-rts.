const { test, expect } = require('@playwright/test');
// A regiment goes over the wall of a fort by its ladders only: nobody is set down behind it, nobody
// forgets his order while he waits, and inside the line closes up on its own side of the wall.
for (const dx of [150, -200]) test(`over the ladders and not through the wall (${dx})`, async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=1&licht=1&scenario=verover'); await page.waitForFunction(() => window.__FORT_SCENARIO_V1__ && window.__SOLID_WALLS_V1__, null, { timeout: 60000 });
  const r = await page.evaluate(dx => {
    const { x: X, y: Y } = NRTS_CONFIG.fortScenario.at, L = __FORT_STORM_V1__, B = __FORTRESS_V1__.size.B;
    const reg = regiments.filter(q => q.side === 'france' && (q.kind || groupKindV06(q)) === 'infantry')[1], men = regimentMembers(reg), c = centroid(men);
    for (const u of men) { u.x += X + dx - c.x; u.y += Y + 620 - c.y; } orderGroupPathV06(reg, X + dx, Y + 60, 'line', -Math.PI / 2);
    const last = new Map(); let early = 0, leap = 0, rungs = 0, top = 0, most = 0, indoors = 0;
    for (let i = 0; i < 560; i++) {
      RTS_SIM.step(.05); const up = L.ladders().some(l => l.complete); let inside = 0;
      for (const u of men) if (!u.dead) {
        const q = last.get(u), y = u.y - Y; if (q) { if (y < B + 60) leap = Math.max(leap, Math.hypot(u.x - q.x, u.y - q.y)); if (!up && y < B - 12) early++; }
        const k = L.climbing(u); if (k) { rungs++; top = Math.max(top, k.up); } if (y < B - 9) inside++; if (__FORTRESS_V1__.houses.some(([hx, hy, hw, hh]) => Math.abs(u.x - X - hx) < hw - 12 && Math.abs(y - hy) < hh - 12)) indoors++;
        last.set(u, { x: u.x, y: u.y });
      }
      most = Math.max(most, inside / Math.max(1, men.filter(u => !u.dead).length));
    }
    return { early, leap: Math.round(leap), rungs, top, most, indoors };
  }, dx);
  console.log('FORT_CLIMB', dx, JSON.stringify(r)); expect(errors).toEqual([]);
  expect(r.early).toBe(0); expect(r.leap).toBeLessThan(30); expect(r.rungs).toBeGreaterThan(50); expect(r.top).toBeGreaterThan(.8); expect(r.most).toBeGreaterThan(.85); expect(r.indoors).toBe(0);
});
