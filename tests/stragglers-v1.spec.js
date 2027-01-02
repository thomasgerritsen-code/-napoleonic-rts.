const { test, expect } = require('@playwright/test');
// Men who lost their regiment find the way back (stragglers-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=stragglers', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__STRAGGLERS_V1__, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true;
    window.tick = s => { for (let i = 0; i < s * 10; i++) { __RTS_DEBUG__.tick(.1); for (const u of units) if (u.side === 'britain') u.dead = true; } };
    window.foot = (x, y, n = 24) => createRegiment('france', [...Array.from({ length: n }, (_, i) => createUnit('france', 'infantry', x + i % 12 * 14, y + (i / 12 | 0) * 14)), createUnit('france', 'officer', x, y + 60), createUnit('france', 'drummer', x + 12, y + 60)]);
  });
  return errors;
}

test('a man left behind across the river marches over the bridge to his place in the ranks', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const b = WATER_CROSSINGS_V067.find(c => c.id === 'pont-grands-bois'), g = foot(b.x + 420, b.y - 20), men = regimentMembers(g).slice(0, 3); tick(3);
    men.forEach((u, i) => { u.x = b.x - 330; u.y = b.y + 120 + i * 20; }); let wet = 0;
    for (let k = 0; k < 40; k++) { tick(1); wet = Math.max(wet, men.filter(u => waterAtV067(u.x, u.y) && !crossingAtV067(u.x, u.y)).length); }
    return { off: men.map(u => Math.round(Math.hypot(u.x - u.targetX, u.y - u.targetY))), east: men.every(u => u.x > b.x), wet, stats: __STRAGGLERS_V1__.stats() };
  });
  expect(r.east, JSON.stringify(r)).toBe(true); expect(Math.max(...r.off)).toBeLessThan(40); expect(r.stats.now).toBe(0); expect(errors).toEqual([]);
});

test('a broken regiment calms down, gathers at the mast and falls in again under its own name', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const X = 2850, Y = 2100, q = createBuilding('france', 'barracks', X, Y - 160, true); q.complete = true; q.rallyX = X; q.rallyY = Y;
    const g = foot(X + 500, Y + 100), name = g.name, men = regimentMembers(g); tick(1); for (const u of men) u.morale = 20; dissolveGroupV06(g, 'gebroken', true);
    const ran = men.filter(u => u.routing).length; tick(100);
    const now = regiments.find(s => !s.destroyed && s.side === 'france');
    return { ran, name, now: now?.name, n: now && regimentMembers(now).length, off: now && Math.hypot(now.targetX - X, now.targetY - Y), routing: men.filter(u => u.routing).length, stats: __STRAGGLERS_V1__.stats() };
  });
  expect(r.ran).toBeGreaterThan(20); expect(r.now, JSON.stringify(r)).toBe(r.name); expect(r.n).toBe(26); expect(r.off).toBeLessThan(200); expect(r.routing).toBe(0); expect(errors).toEqual([]);
});

test('too few to form up join a regiment of their kind; an order to a loose man goes before the mast', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const X = 2850, Y = 2100, q = createBuilding('france', 'barracks', X, Y - 160, true); q.complete = true; q.rallyX = X; q.rallyY = Y;
    const host = foot(X + 250, Y + 60), g = foot(X + 500, Y + 200, 12), men = regimentMembers(g); tick(1); men.slice(4, 12).forEach(u => { u.dead = true; });
    const free = men[0]; if (!g.destroyed) dissolveGroupV06(g, 'gebroken', true); for (const u of men) u.routing = false; tick(2);
    selectedUnits.clear(); selectedUnits.add(free); issueMove(X + 700, Y + 400); selectedUnits.clear(); tick(30);
    return { host: regimentMembers(host).filter(u => u.type === 'infantry').length, own: Math.hypot(free.x - X - 700, free.y - Y - 400), reg: free.regimentId, stats: __STRAGGLERS_V1__.stats() };
  });
  expect(r.host, JSON.stringify(r)).toBe(27); expect(r.own).toBeLessThan(60); expect(r.reg).toBeNull(); expect(errors).toEqual([]);
});

test('the ways back are looked up one at a time, and nobody is forgotten', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const X = 2850, Y = 2100, q = createBuilding('france', 'barracks', X, Y - 160, true); q.complete = true; q.rallyX = X; q.rallyY = Y;
    const g = foot(X + 900, Y + 100), men = regimentMembers(g); tick(1); dissolveGroupV06(g, 'gebroken', true); for (const u of men) u.routing = false;
    const base = buildRegimentPathV06; let now = 0, most = 0, all = 0; buildRegimentPathV06 = (...a) => { now++; return base(...a); };
    for (let i = 0; i < 300; i++) { now = 0; update(1 / 30); most = Math.max(most, now); all += now; }
    buildRegimentPathV06 = base; return { most, all, men: men.length, stats: __STRAGGLERS_V1__.stats() };
  });
  expect(r.most, JSON.stringify(r)).toBe(1); expect(r.stats.toMast).toBe(r.men); expect(errors).toEqual([]);
});
