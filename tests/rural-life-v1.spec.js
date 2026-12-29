const { test, expect } = require('@playwright/test');

async function open(page, extra = '') {
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&test=rural' + extra);
  await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 45000 });
}

test('flocks and herds stand on dry open grass, off the roads and out of the corn', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const L = __RURAL_LIFE_V1__; L.items(); let wet = 0, road = 0, corn = 0, n = 0;
    for (const g of L.groups()) if (g.kind !== 'gang') for (const a of g.animals) {   // the villagers start at their work, beside the road
      n++; if (waterAtV067(a.x, a.y)) wet++; if (roadNetworkAtV066(a.x, a.y)) road++;
      if (__FIELD_SITES_V1__.sites.some(s => __FIELD_SITES_V1__.inside(s, a.x, a.y))) corn++;
    }
    return { n, wet, road, corn, kinds: [...new Set(L.groups().map(g => g.kind))].sort(), props: [...new Set(L.items().filter(i => !i.late).map(i => i.prop))].sort() };
  });
  expect(r.n).toBeGreaterThan(90);
  expect(r).toMatchObject({ wet: 0, road: 0, corn: 0, kinds: ['flock', 'gang', 'herd', 'village'] });
  expect(r.props).toEqual(['haycart', 'scarecrow', 'sheepfold', 'stooks', 'trough', 'wayside_cross']);
});

test('troops send the people home and the cattle aside, and quiet brings them back', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const L = __RURAL_LIFE_V1__; L.items(); let now = elapsed;
    const run = s => { for (let i = 0; i < s * 10; i++) L.update(now += 0.1); };
    // Broad daylight, and nobody near: only the troops placed here count.
    for (const u of units) { u.x = 60; u.y = 60; }
    run(5);
    const g = L.groups().find(q => q.kind === 'flock' && q.x > 2000 && q.home), men = g.animals.filter(a => a.kind === 'shepherd'), sheep = g.animals.filter(a => a.kind !== 'shepherd');
    const before = { man: { x: men[0].x, y: men[0].y }, away: men[0].away, calls: 0 };
    const u = createUnit('france', 'infantry', 60, 60), at = { x: 60, y: 60 };
    const random = Math.random; Math.random = () => { before.calls++; return random(); };
    u.x = g.x - 120; u.y = g.y;
    const middle = () => sheep.reduce((s, a) => s + a.x, 0) / sheep.length, was = middle(); run(4);
    const away = middle() - was, fled = Math.hypot(men[0].x - before.man.x, men[0].y - before.man.y); run(60);
    const inside = men[0].away; Object.assign(u, at); run(200); Math.random = random;
    return { before, away, fled, inside, back: Math.hypot(men[0].x - men[0].hx, men[0].y - men[0].hy), out: !men[0].away, frights: L.stats().frights };
  });
  expect(r.before.away).toBe(false);
  expect(r.fled).toBeGreaterThan(120);
  expect(r.away).toBeGreaterThan(20);
  expect(r.inside).toBe(true);
  expect(r.out).toBe(true);
  expect(r.back).toBeLessThan(60);
  // It lives beside the battle: it draws no lots from the simulation's hat.
  expect(r.before.calls).toBe(0);
});

test('a field taken into use shows the player\'s own peasants, not the harvest folk', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const L = __RURAL_LIFE_V1__; L.items(); const g = L.groups().find(q => q.kind === 'gang'), was = L.taken(g.site);
    createBuilding('france', 'farm', g.site.x, g.site.y, true);
    return { was, now: L.taken(g.site) };
  });
  expect(r).toEqual({ was: false, now: true });
});

test('the flock is drawn where the player can see it, and in light mode with one coat to a kind', async ({ page }) => {
  await open(page, '&licht=0');
  const look = () => page.evaluate(() => {
    const L = __RURAL_LIFE_V1__; L.items(); const g = L.groups().find(q => q.kind === 'flock');
    createUnit('france', 'infantry', g.x - 200, g.y);
    camera.x = g.x; camera.y = g.y; camera.zoom = 1.2; __RTS_DEBUG__.tick(0.1);
  });
  await look();
  await expect.poll(() => page.evaluate(() => { __RTS_DEBUG__.tick(0.1); return __ISO_VIEW_V1__.stats().rural; }), { timeout: 30000 }).toBeGreaterThan(5);
  await open(page, '&licht=1');
  expect(await page.evaluate(() => __LIGHT_MODE__.on)).toBe(true);
  // Nothing fetched before there is something to see.
  expect(await page.evaluate(() => __ISO_VIEW_V1__.atlasKeys().filter(k => /^(w|frs|frf)/.test(k)))).toEqual([]);
  await look();
  await expect.poll(() => page.evaluate(() => { __RTS_DEBUG__.tick(0.1); return __ISO_VIEW_V1__.stats().rural; }), { timeout: 30000 }).toBeGreaterThan(5);
  expect(await page.evaluate(() => __ISO_VIEW_V1__.atlasKeys().filter(k => /^(wsd|wcd|wds)/.test(k)))).toEqual([]);
});
