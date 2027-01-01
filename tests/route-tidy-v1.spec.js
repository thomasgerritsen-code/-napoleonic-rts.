const { test, expect } = require('@playwright/test');
// A march does not go past its goal and turn about to it, and never gives up a dry way for a short one.
test.describe.configure({ timeout: 120000 });
test('a march is laid to its goal without doubling back before it', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&mode=singleplayer&test=haak&licht=1&gpu=off');
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__ROUTE_TIDY_V1__ && window.__ROAD_COLUMN_V257__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 90000 });
  const r = await page.evaluate(() => {
    requestAnimationFrame = () => 0; aiDevelop = aiMilitaryOrder = aiCommanderMilitaryOrderV1 = aiOrderReg = () => {};
    const sharp = (a, b, c) => { const d = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 1.4; };
    const form = (x, y) => createRegiment('france', [...Array.from({ length: 12 }, (_, i) => createUnit('france', 'infantry', x + i % 4 * 16, y + (i >> 2) * 16)), createUnit('france', 'officer', x - 20, y), createUnit('france', 'drummer', x - 20, y + 16)]);
    const gone = reg => { for (const u of regimentMembers(reg)) u.dead = true; reg.destroyed = true; };
    let n = 0, hooks = 0, wet = 0;
    for (let i = 0; i < 60; i++) {
      const a = { x: 400 + (i * 977) % 6800, y: 400 + (i * 613) % 3600 }, b = { x: a.x + (i * 389) % 1800 - 900, y: a.y + (i * 727) % 1600 - 800 };
      if (b.x < 300 || b.y < 300 || b.y > WORLD.height - 300 || b.x > WORLD.width - 300 || waterAtV067(a.x, a.y) || waterAtV067(b.x, b.y)) continue;
      const reg = form(a.x, a.y); orderGroupPathV06(reg, b.x, b.y, 'line', null);
      const p = [{ x: reg.marchV063.anchorX, y: reg.marchV063.anchorY }, ...reg.path], e = p.length - 1; n++;
      if (e > 1 && sharp(p[e - 2], p[e - 1], p[e])) hooks++;
      for (let k = 1; k <= e; k++) if (segmentCrossesBlockedWaterV067(p[k - 1].x, p[k - 1].y, p[k].x, p[k].y)) wet++;
      gone(reg);
    }
    // A point that leads round a house stays; the same point over open grass goes.
    const T = __ROUTE_TIDY_V1__, here = { x: 5940, y: 1140 }, open = T.tidy(here, [{ x: 5820, y: 1020 }, { x: 5876, y: 1034 }], 'infantry');
    createBuilding('france', 'house', 5905, 1085, true); const round = T.tidy(here, [{ x: 5820, y: 1020 }, { x: 5876, y: 1034 }], 'infantry');
    return { n, hooks, wet, open: open.length, round: round.length };
  });
  expect(r.n).toBeGreaterThan(30); expect(r.hooks).toBeLessThanOrEqual(2); expect(r.wet).toBe(0);
  expect(r.open).toBe(1); expect(r.round).toBe(2); expect(errors).toEqual([]);
});
