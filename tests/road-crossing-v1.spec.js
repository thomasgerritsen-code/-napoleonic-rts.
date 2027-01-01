const { test, expect } = require('@playwright/test');
// A regiment that only crosses a road keeps its line; one that marches along it goes in column of fours.
test.describe.configure({ timeout: 120000 });
test('across a road in line, along a road in column', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&mode=singleplayer&test=over&licht=1&gpu=off');
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__ROAD_CROSSING_V1__ && window.__ROAD_COLUMN_V257__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 90000 });
  const r = await page.evaluate(() => {
    requestAnimationFrame = () => 0; aiDevelop = aiMilitaryOrder = aiCommanderMilitaryOrderV1 = aiOrderReg = () => {};
    const road = NRTS_ROAD_NETWORK_V7.find(r => r.id === 'route-de-grands-bois'), P = road.points;
    // The longest straight leg that lies clear of water, houses and other roads.
    let best = null;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], l = Math.hypot(b.x - a.x, b.y - a.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
      let clear = true; for (let d = -420; d <= 420; d += 30) { const q = { x: x + n.x * d, y: y + n.y * d }; if (waterAtV067(q.x, q.y) || Math.abs(d) > 90 && roadNetworkAtV066(q.x, q.y)) clear = false; }
      if (clear && (!best || l > best.l)) best = { a, b, l, x, y, n };
    }
    const walk = (from, to) => {
      const reg = createRegiment('france', [...Array.from({ length: 24 }, (_, i) => createUnit('france', 'infantry', from.x + i % 8 * 16 - 60, from.y + (i >> 3) * 16)), createUnit('france', 'officer', from.x - 80, from.y), createUnit('france', 'drummer', from.x - 80, from.y + 16)]);
      orderGroupPathV06(reg, to.x, to.y, 'line', null); let steps = 0, column = 0, touched = 0;
      for (let t = 0; t < 60 && reg.marchV063; t += .05) { RTS_SIM.step(.05); const m = reg.marchV063; if (!m) break; steps++; if (roadNetworkAtV066(m.anchorX, m.anchorY)) touched++; if (m.locomotionV064 === 'road-march' || __ROAD_COLUMN_V257__.owns(reg)) column++; }
      const c = centroid(regimentMembers(reg)), off = Math.hypot(c.x - to.x, c.y - to.y); for (const u of regimentMembers(reg)) u.dead = true; reg.destroyed = true;
      return { steps, column, touched, off };
    };
    if (!best) return null; const { a, b, x, y, n } = best;
    return { across: walk({ x: x - n.x * 380, y: y - n.y * 380 }, { x: x + n.x * 380, y: y + n.y * 380 }), along: walk(a, b), leg: best.l };
  });
  expect(r).not.toBeNull();
  expect(r.across.touched).toBeGreaterThan(3); expect(r.across.column).toBe(0); expect(r.across.off).toBeLessThan(60);
  expect(r.along.column).toBeGreaterThan(r.along.steps * .5); expect(r.along.off).toBeLessThan(60);
  expect(errors).toEqual([]);
});
