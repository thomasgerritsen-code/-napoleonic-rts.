const { test, expect } = require('@playwright/test');
// The square and the kneeling front rank (rank-poses-v1), the mast at a rally point (rally-mast-v1),
// the general store (storehouse-v1) and the green strips between the fields (greenery-data).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&gpu=off&test=ranks', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__STOREHOUSE_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    aiMilitaryOrder = () => {}; window.run = t => { for (let i = 0; i < t * 10; i++) __RTS_DEBUG__.tick(.1); };
    window.foot = (x, y, n = 36) => createRegiment('france', [...Array.from({ length: n }, (_, i) => createUnit('france', 'infantry', x + i % 12 * 14, y + (i / 12 | 0) * 14)), createUnit('france', 'officer', x, y + 60), createUnit('france', 'drummer', x + 12, y + 60)]);
  });
  return errors;
}

test('a square is two ranks deep, everyone looks outward and the outer rank kneels', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const reg = foot(2850, 2100); arrangeRegiment(reg, 2850, 2100, 'square', -.6); run(20);
    const men = regimentMembers(reg).filter(u => u.type === 'infantry'), c = centroid(men), now = performance.now() / 1000;
    const p = men.map(u => ({ ...__RANK_POSES_V1__.pose(u, now), out: Math.atan2(u.y - c.y, u.x - c.x), d: Math.hypot(u.x - c.x, u.y - c.y) }));
    const off = p.map(q => Math.abs(Math.atan2(Math.sin(q.facing - q.out), Math.cos(q.facing - q.out)))), mean = l => l.reduce((n, q) => n + q.d, 0) / l.length;
    const inside = regimentMembers(reg).filter(u => u.type !== 'infantry').every(u => Math.hypot(u.x - c.x, u.y - c.y) < 40);
    return { worst: Math.max(...off), knees: p.filter(q => q.kneel).length, n: men.length, outer: mean(p.filter(q => q.kneel)) > mean(p.filter(q => !q.kneel)), inside };
  });
  expect(r.worst).toBeLessThan(1.1); expect(r.knees).toBeGreaterThan(r.n * .4); expect(r.knees).toBeLessThan(r.n * .8); expect(r.outer).toBe(true); expect(r.inside).toBe(true); expect(errors).toEqual([]);
});

test('barracks, stable and foundry show a mast at their rally point', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { ['barracks', 'stable', 'foundry'].forEach((t, i) => { const q = createBuilding('france', t, 2590 + i * 260, 2040, true); q.rallyX = q.x; q.rallyY = q.y + 150; }); camera.x = 2850; camera.y = 2120; camera.zoom = 1.2; });
  await page.waitForFunction(() => __RALLY_MAST_V1__.stats().sheets === 3); expect(errors).toEqual([]);
});

test('every side starts with a store, peasants deliver there and to the nearest one; the town hall is the last resort', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const S = __STOREHOUSE_V1__, st = S.stores('france')[0], home = buildings.find(b => b.type === 'towncenter' && b.side === 'france'), start = ['france', 'britain'].map(s => S.stores(s).length), e = economies.france;
    const u = livingUnits('france').find(q => q.type === 'worker'), bush = nearestResource('food', st.x, st.y); for (const q of livingUnits('france')) if (q !== u && q.type === 'worker') stopWorkerAtCurrentPosition(q);
    assignWorkerToResource(u, bush); let where = null; const food = e.food; for (let i = 0; i < 1200 && !where; i++) { const had = u.carry; run(.1); if (had && !u.carry) where = { x: u.x, y: u.y }; }
    const at = where && Math.hypot(Math.max(0, Math.abs(where.x - st.x) - st.w / 2), Math.max(0, Math.abs(where.y - st.y) - st.h / 2)), gain = e.food - food;
    const second = createBuilding('france', 'storehouse', 2850, 2100, true), near = nearestTownCenter('france', 2900, 2200) === second; second.complete = false; const unbuilt = nearestTownCenter('france', 2900, 2200) === st;
    st.dead = second.dead = true; const last = nearestTownCenter('france', 2900, 2200) === home;
    e.wood = 500; selectedUnits.clear(); selectedUnits.add(u); updateHud(true); const b = document.querySelector('[data-action="build-storehouse"]'); return { start, at, gain, near, unbuilt, last, button: !!b && !b.disabled };
  });
  expect(r).toMatchObject({ start: [1, 1], near: true, unbuilt: true, last: true, button: true }); expect(r.at).toBeLessThan(40); expect(r.gain).toBeGreaterThan(0); expect(errors).toEqual([]);
});

test('hedges and trees stand between the fields, clear of the corn in use', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const G = __GREENERY__.rows, inField = G.filter(([x, y]) => __FIELD_SITES__.some(([a, b, t, half, , edge]) => { const u = (x - a) * Math.cos(t) + (y - b) * Math.sin(t), v = (y - b) * Math.cos(t) - (x - a) * Math.sin(t); return Math.abs(u) < half * .8 && v > edge[6] + 25 && v < edge[7] - 25; })).length;
    const near = [[316, 799], [7380, 4360]].map(([x, y]) => Math.min(...__FIELD_SITES__.map(f => Math.hypot(f[0] - x, f[1] - y))));
    return { n: G.length, inField, near };
  });
  expect(r.n).toBeGreaterThan(200); expect(r.inField).toBe(0); expect(Math.abs(r.near[0] - r.near[1])).toBeLessThan(80); expect(errors).toEqual([]);
});
