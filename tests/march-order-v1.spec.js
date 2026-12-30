const { test, expect } = require('@playwright/test');
// Marches that come to rest: along a road, beside the river, back over a bridge, and into a crowded place.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=march-order', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__ROAD_LANE_V1__ && window.__BANK_ORDERS_V1__ && window.__FREE_SPOT_V1__ && window.__FORT_DESIGN_V1__, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true;
    window.tick = s => { for (let i = 0; i < s * 10; i++) { __RTS_DEBUG__.tick(.1); for (const u of units) if (u.side === 'britain') u.dead = true; } };
    window.foot = (x, y) => createRegiment('france', [...Array.from({ length: 36 }, (_, i) => createUnit('france', 'infantry', x + i % 12 * 12, y + (i / 12 | 0) * 12)), createUnit('france', 'officer', x, y + 60), createUnit('france', 'drummer', x + 12, y + 60)]);
    window.send = (r, x, y) => { selectedUnits.clear(); regimentMembers(r).forEach(u => selectedUnits.add(u)); issueMove(x, y); selectedUnits.clear(); };
    // How far the busiest man walks in this many seconds.
    window.busiest = (men, s) => { const w = men.map(u => [u.x, u.y, 0]); for (let k = 0; k < s * 10; k++) { tick(.1); men.forEach((u, i) => { w[i][2] += Math.hypot(u.x - w[i][0], u.y - w[i][1]); w[i][0] = u.x; w[i][1] = u.y; }); } return Math.round(Math.max(...w.map(q => q[2]))); };
  });
  return errors;
}

test('a regiment on the road keeps to it, bend after bend', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const at = { x: 2325, y: 900 }, line = [[2300, 900], [2350, 1180], [2350, 1430]], g = foot(at.x - 60, at.y); let worst = 0;
    const off = p => Math.min(...line.slice(1).map((b, i) => { const a = line[i], l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = Math.max(0, Math.min(1, ((p.x - a[0]) * (b[0] - a[0]) + (p.y - a[1]) * (b[1] - a[1])) / l)); return Math.hypot(p.x - a[0] - (b[0] - a[0]) * t, p.y - a[1] - (b[1] - a[1]) * t); }));
    const path = __ROAD_LANE_V1__.lay([{ x: 2320, y: 953 }, { x: 2340, y: 1020 }, { x: 2360, y: 1140 }, { x: 2325, y: 1260 }, { x: 2370, y: 1380 }, { x: 2350, y: 1430 }]);
    send(g, 2350, 1400); for (let i = 0; i < 12; i++) { tick(.5); worst = Math.max(worst, off(centroid(regimentMembers(g)))); }
    return { laid: Math.max(...path.map(off)), end: path.at(-1), worst };
  });
  expect(r.laid).toBeLessThan(1); expect(r.end).toEqual({ x: 2350, y: 1430 }); expect(r.worst).toBeLessThan(35); expect(errors).toEqual([]);
});

test('sent into the river it draws up on the bank, and stands still there', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const y = 2300, mid = riverCurveXAtYV296(y), g = foot(mid + 500, y), h = foot(mid + 500, y + 300); send(g, mid + 5, y); send(h, mid + 80, y + 300); tick(25);
    const men = [...regimentMembers(g), ...regimentMembers(h)];
    return { moved: __BANK_ORDERS_V1__.stats().moved, east: men.every(u => u.x > riverCurveXAtYV296(u.y)), wet: men.filter(u => waterAtV067(u.x, u.y)).length, walk: busiest(men, 8), bridge: __BANK_ORDERS_V1__.dry(WATER_CROSSINGS_V067[3].x, WATER_CROSSINGS_V067[3].y, { x: 0, y: 0 }).x === WATER_CROSSINGS_V067[3].x };
  });
  expect(r).toMatchObject({ moved: 2, east: true, wet: 0, bridge: true }); expect(r.walk).toBeLessThan(40); expect(errors).toEqual([]);
});

test('over the bridge and back again, it is not drawn to the bridge for ever', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const b = WATER_CROSSINGS_V067.find(c => c.id === 'pont-grands-bois'), g = foot(b.x + 330, b.y - 30); send(g, b.x - 330, b.y); tick(4); send(g, b.x + 260, b.y + 330); tick(26);
    const c = centroid(regimentMembers(g)); return { away: Math.hypot(c.x - b.x - 260, c.y - b.y - 330), walk: busiest(regimentMembers(g), 6) };
  });
  expect(r.away).toBeLessThan(110); expect(r.walk).toBeLessThan(60); expect(errors).toEqual([]);
});

test('a man whose place is taken stops beside it instead of circling', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const X = 3700, Y = 2300, still = Array.from({ length: 5 }, (_, i) => createUnit('france', 'infantry', X + i * 17, Y)), men = still.map((u, i) => createUnit('france', 'infantry', X + 20 + i * 17, Y + 160));
    for (const u of still) { u.targetX = u.x; u.targetY = u.y; } men.forEach((u, i) => { u.targetX = still[i].x; u.targetY = still[i].y; }); tick(8);
    return { walk: busiest(men, 8), near: Math.round(Math.max(...men.map(u => Math.hypot(u.x - u.targetX, u.y - u.targetY)))) };
  });
  expect(r.walk).toBeLessThan(90); expect(r.near).toBeLessThan(60); expect(errors).toEqual([]);
});

test('a fortress and a barracks slide to the nearest free ground', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    for (const k of ['wood', 'iron', 'food', 'planks', 'steel', 'stone']) economies.france[k] = 9000; const V = __FORTRESS_V1__, road = NRTS_ROAD_NETWORK_V7.find(q => q.name === 'Chaussée du Sud').points; let fits = 0, all = 0, far = 0;
    for (let x = 900; x < 7400; x += 500) for (let y = 900; y < 4200; y += 500) { all++; const p = V.plan({ x, y }, { x, y }); if (!p.problem) { fits++; far = Math.max(far, Math.hypot(p.x - x, p.y - y)); } }
    let at = null; for (const [i, a] of road.entries()) { const b = road[i + 1]; if (b && !at) { const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; if (!validBuildingSpot('house', m.x, m.y) && __FREE_SPOT_V1__.near('t', m.x, m.y, 150, (x, y) => !validBuildingSpot('house', x, y))) at = m; } }
    selectedUnits.clear(); selectedUnits.add(createUnit('france', 'worker', at.x, at.y)); const n = buildings.length; placeBuilding('house', at.x, at.y); const h = buildings.at(-1);
    return { share: fits / all, far, built: buildings.length - n, aside: Math.hypot(h.x - at.x, h.y - at.y) };
  });
  expect(r.share).toBeGreaterThan(.9); expect(r.far).toBeLessThanOrEqual(1500); expect(r.built).toBe(1); expect(r.aside).toBeGreaterThan(10); expect(r.aside).toBeLessThan(180); expect(errors).toEqual([]);
});
