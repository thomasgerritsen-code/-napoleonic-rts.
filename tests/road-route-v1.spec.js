const { test, expect } = require('@playwright/test');
// A march goes by the road wherever that is quicker, stepping on and off it anywhere, in column of march.
test.describe.configure({ timeout: 120000 });
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&mode=singleplayer&test=weg&licht=1&gpu=off');
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__ROAD_ROUTE_V1__ && window.__ROAD_LANE_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 90000 });
  await page.evaluate(() => {
    requestAnimationFrame = () => 0; aiDevelop = aiMilitaryOrder = aiCommanderMilitaryOrderV1 = aiOrderReg = () => {}; elapsed = 10;
    window.walkTo = ([x, y], [X, Y]) => {
      const men = Array.from({ length: 12 }, (_, i) => createUnit('france', 'infantry', x + i % 4 * 16, y + (i >> 2) * 16)), reg = createRegiment('france', [...men, createUnit('france', 'officer', x - 14, y), createUnit('france', 'drummer', x - 24, y)]);
      selectedUnits.clear(); selectWholeRegiment(reg); const from = centroid(men); issueMove(X, Y);
      const straight = __ROAD_ROUTE_V1__.cost(from, [{ x: X, y: Y }], 'infantry') / TYPES.infantry.speed; let t = 0, road = 0, column = 0;
      for (; t < 120; t += .1) {
        RTS_SIM.step(.1); const live = men.filter(u => !u.dead), c = centroid(live), m = reg.marchV063; if (Math.hypot(c.x - X, c.y - Y) < 70) break;
        if (m && roadNetworkAtV066(m.anchorX, m.anchorY)) { road += .1; const side = live.map(u => Math.cos(m.marchFacing) * (u.y - c.y) - Math.sin(m.marchFacing) * (u.x - c.x)); if (Math.max(...side) - Math.min(...side) < 75) column += .1; }
      }
      return { t, straight, road: road / t, column: column / (road || 1) };
    };
  });
  return errors;
}
test('beside a road, far from any bend, a regiment steps onto it and marches there in column', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => [walkTo([4675, 2610], [3573, 2934]), walkTo([2798, 3573], [4742, 2127])]);
  for (const q of r) { expect(q.t).toBeLessThan(q.straight); expect(q.road).toBeGreaterThan(.5); expect(q.column).toBeGreaterThan(.8); }
  expect(errors).toEqual([]);
});
test('where the grass is quicker it goes straight, and the planner never picks a slower way', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const A = __ROAD_ROUTE_V1__, straight = walkTo([5168, 843], [5618, 455]); let chosen = 0, slower = 0; const cost = (a, p) => A.cost(a, p, 'infantry');
    for (let i = 0; i < 150; i++) {
      const a = { x: 300 + (i * 977) % 7000, y: 300 + (i * 613) % 4000 }, b = { x: a.x + (i * 389) % 1800 - 900, y: a.y + (i * 727) % 1600 - 800 }; if (b.x < 200 || b.y < 200 || b.y > WORLD.height - 200 || !Number.isFinite(cost(a, [b]))) continue;
      const path = buildRegimentPathV06(a, b); if (path.v065Plan?.reason !== 'quickest-way') continue; chosen++; if (cost(a, path) > cost(a, [b])) slower++;
    }
    return { straight, chosen, slower };
  });
  expect(r.straight.road).toBeLessThan(.2); expect(r.straight.t).toBeLessThan(r.straight.straight * 1.15); expect(r.chosen).toBeGreaterThan(10); expect(r.slower).toBe(0); expect(errors).toEqual([]);
});
