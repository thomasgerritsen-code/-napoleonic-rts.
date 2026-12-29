const { test, expect } = require('@playwright/test');
// Winter covers the land in snow and closes the river; a road is worth marching along.
async function open(page, q = '') {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&gpu=off&test=winter' + q);
  await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__RIVER_ICE_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.regiment = (x, y, kind = 'infantry') => {
      const men = Array.from({ length: kind === 'cavalry' ? 6 : 12 }, (_, i) => createUnit('france', kind, x + i % 4 * 16, y + (i >> 2) * 16)), o = createUnit('france', 'officer', x - 14, y);
      if (kind === 'cavalry') { __TROOPS_V1__.applyTroop(o, 'mounted'); return { men, reg: createCavalryRegimentV06('france', [...men, o]) }; }
      return { men, reg: createRegiment('france', [...men, o, createUnit('france', 'drummer', x - 24, y)]) };
    };
    window.march = ({ men, reg }, x, y, seconds) => {
      selectedUnits.clear(); selectWholeRegiment(reg); issueMove(x, y); let bridge = false;
      for (let t = 0; t < seconds; t += .1) { __RTS_DEBUG__.tick(.1); if (men.some(u => crossingAtV067(u.x, u.y))) bridge = true; const c = centroid(men); if (Math.hypot(c.x - x, c.y - y) < 90) return { t, bridge }; }
      return { t: null, bridge };
    };
  });
  return errors;
}
test('an army crosses the frozen river anywhere, and by the bridge once it has thawed', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const y = 3800, x = riverCenterXAtYV067(y); elapsed = 780; __RTS_DEBUG__.tick(.1);
    const out = { cover: __RIVER_ICE_V1__.cover(), house: validBuildingSpot('house', x, y), ice: march(regiment(x - 330, y, 'cavalry'), x + 330, y, 20) };
    elapsed = 1090; __RTS_DEBUG__.tick(.1); out.open = waterAtV067(x, y); out.bridge = march(regiment(x - 330, y, 'cavalry'), x + 330, y, 70); return out;
  });
  expect(r.cover).toBe(1); expect(r.house).toBeFalsy(); expect(r.ice.bridge).toBe(false); expect(r.ice.t).toBeLessThan(12);
  expect(r.open).toBe(true); expect(r.bridge.bridge).toBe(true); expect(r.bridge.t).toBeGreaterThan(r.ice.t * 2); expect(errors).toEqual([]);
});
test('when the ice cracks a regiment on it goes ashore before it breaks', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const y = 3800, x = riverCenterXAtYV067(y); elapsed = 912; const { men } = regiment(x - 20, y); let cracked = null, wet = 0;
    for (let i = 0; i < 300; i++) {
      __RTS_DEBUG__.tick(.1); const s = __RIVER_ICE_V1__; if (cracked === null && s.bears() && !s.safe()) cracked = i;
      if (!s.bears()) wet = Math.max(wet, men.filter(u => waterAtV067(u.x, u.y)).length);
    }
    return { cracked, wet, off: Math.abs(centroid(men).x - x), alive: men.every(u => !u.dead), stats: __RIVER_ICE_V1__.stats() };
  });
  expect(r.cracked).not.toBeNull(); expect(r.wet).toBeLessThan(4); expect(r.off).toBeGreaterThan(80); expect(r.alive).toBe(true); expect(r.stats.broke).toBe(1); expect(errors).toEqual([]);
});
test('snow lies on roofs, land and river, and only winter fetches its pictures', async ({ page }) => {
  const errors = await open(page), asked = []; page.on('request', q => { if (q.url().includes('/iso/snow/')) asked.push(q.url()); });
  const look = when => page.evaluate(async when => {
    const t = buildings.find(b => b.side === 'france' && b.type === 'towncenter'); elapsed = when; camera.x = t.x; camera.y = t.y; camera.zoom = 1; clampCamera();
    if (when > 700) for (let i = 0; i < 100 && !__SNOW_COVER_V1__.stats().ready; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 400)); return __SNOW_COVER_V1__.stats();
  }, when);
  const summer = await look(300); expect(summer.loads).toBe(0); expect(asked).toEqual([]);
  const winter = await look(790); expect(winter.ready).toBeGreaterThan(0); expect(winter.draws).toBeGreaterThan(0); expect(winter.failed).toEqual([]);
  const ice = await page.evaluate(async () => { const c = WATER_CROSSINGS_V067[0]; camera.x = c.x; camera.y = c.y + 200; clampCamera(); await new Promise(r => setTimeout(r, 400)); return __ISO_VIEW_V1__.stats().ice; });
  expect(ice).toBeGreaterThan(10); expect(errors).toEqual([]);
});
test('a regiment and a battery march much faster along the chaussée than over the fields', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page);
  const r = await page.evaluate(() => {
    elapsed = 10; let best = null;
    for (const q of NRTS_ROAD_NETWORK_V7) if (q.roadClass === 'chaussee') for (let i = 0; i + 1 < q.points.length; i++) { const a = q.points[i], b = q.points[i + 1], d = Math.hypot(b.x - a.x, b.y - a.y); if (!segmentWaterCrossingV067(a.x, a.y, b.x, b.y) && (!best || d > best.d)) best = { a, b, d }; }
    const { a, b, d } = best, L = Math.min(800, d), to = { x: a.x + (b.x - a.x) / d * L, y: a.y + (b.y - a.y) / d * L };
    return { road: march(regiment(a.x, a.y), to.x, to.y, 40).t / L, field: march(regiment(3500, 2300), 4300, 2300, 40).t / 800, guns: roadSpeedV066('artillery', 'chaussee') / TYPES.artillery.speed };
  });
  expect(r.field / r.road).toBeGreaterThan(1.45); expect(r.guns).toBeGreaterThan(1.5); expect(errors).toEqual([]);
});
