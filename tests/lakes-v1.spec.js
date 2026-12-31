'use strict';
const { test, expect } = require('@playwright/test');

async function open(page, map) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`/play.html?view=iso&test=meren&kaart=${map}`);
  await page.waitForFunction(() => window.__LAKES_V1__ && window.__TERRITORIES__?.state()?.points?.length === 3, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__NRTS_HUMAN_BRITAIN__ = true; TERRAIN_WOODS.length = 0; window.L = window.__LAKES_V1__; window.lake = L.lakes[0];
    window.go = (seconds, each) => { for (let i = 0; i < seconds * 10; i++) { update(.1); each?.(); } };
    window.top_ = Math.min(...lake.shore.map(p => p[1])); window.bottom = Math.max(...lake.shore.map(p => p[1]));
    window.regiment = (x, y) => createRegiment('france', [...Array.from({ length: 18 }, (_, i) => createUnit('france', 'infantry', x + i % 6 * 18, y + Math.floor(i / 6) * 18)), createUnit('france', 'officer', x, y + 60), createUnit('france', 'drummer', x + 20, y + 60)]);
  });
  return errors;
}

for (const map of ['rivierdal', 'bergpas']) test(`${map}: a lake for each side, and everything beside it stays dry`, async ({ page }) => {
  const errors = await open(page, map);
  const land = await page.evaluate(() => {
    const homes = ['france', 'britain'].map(side => buildings.find(b => b.side === side && b.type === 'towncenter'));
    return {
      far: homes.map((h, i) => Math.hypot(h.x - L.lakes[i].x, h.y - L.lakes[i].y)), wet: [...buildings, ...resources, ...units, ...window.__FIELD_SITES__.map(f => ({ x: f[0], y: f[1] })), ...window.__PASTURES__.pastures.map(p => ({ x: p[0], y: p[1] }))].filter(o => L.off(o.x, o.y) < 20).length,
      road: L.lakes.some(l => l.shore.some(p => roadNetworkAtV066(p[0], p[1]))), house: validBuildingSpot('house', lake.x, lake.y), water: waterAtV067(lake.x, lake.y), beside: waterAtV067(lake.x, top_ - 40)
    };
  });
  expect(land).toMatchObject({ wet: 0, road: false, house: false, water: true, beside: false });
  expect(land.far[0] / land.far[1]).toBeGreaterThan(.9); expect(land.far[0] / land.far[1]).toBeLessThan(1.1);
  expect(errors).toEqual([]);
});

test('troops and peasants go round a lake and draw up on its bank', async ({ page }) => {
  const errors = await open(page, 'rivierdal');
  const out = await page.evaluate(() => {
    const reg = regiment(lake.x - 40, top_ - 150), man = createUnit('france', 'worker', lake.x, top_ - 60); let wet = 0, came = false;
    man.targetX = lake.x; man.targetY = bottom + 60; orderGroupPathV06(reg, lake.x, bottom + 170, 'line');
    go(60, () => { if ([man, ...regimentMembers(reg)].some(u => L.off(u.x, u.y) < 0)) wet++; came ||= Math.hypot(man.x - lake.x, man.y - bottom - 60) < 20; });   // (the regiment drawing up beside him may edge him aside again)
    const c = centroid(regimentMembers(reg)), there = Math.hypot(c.x - lake.x, c.y - bottom - 170) < 40;
    orderGroupPathV06(reg, lake.x, lake.y, 'line'); go(20);
    return { wet, there, came, dry: regimentMembers(reg).every(u => L.off(u.x, u.y) > 0), bridge: man.waterCrossingIdV067 || null };
  });
  expect(out).toEqual({ wet: 0, there: true, came: true, dry: true, bridge: null }); expect(errors).toEqual([]);
});

test('fishermen work from the bank of a lake', async ({ page }) => {
  await open(page, 'bergpas');
  const out = await page.evaluate(() => {
    let hut = null; for (let k = 0; k < 40 && !hut; k++) { const p = L.ashore(lake.x + Math.cos(k * .157) * 150, lake.y + Math.sin(k * .157) * 100, 60); if (validBuildingSpot('fishery', p.x, p.y)) hut = createBuilding('france', 'fishery', p.x, p.y, true); }
    const men = units.filter(u => u.side === 'france' && u.type === 'worker').slice(0, 2); men.forEach((u, i) => { u.x = hut.x + 40 + i * 12; u.y = hut.y + 60; window.__LARDER_V1__.assign(u, hut); }); go(40);
    return { off: L.off(hut.x, hut.y), fish: window.__LARDER_V1__.stats().fish, wet: men.some(u => L.off(u.x, u.y) < 0) };
  });
  expect(out.off).toBeLessThan(170); expect(out.fish).toBeGreaterThan(0); expect(out.wet).toBe(false);
});

test('in winter the lake bears a regiment; when it thaws everyone walks off', async ({ page }) => {
  const errors = await open(page, 'rivierdal');
  const out = await page.evaluate(() => {
    const until = f => { let n = 0; while (!f() && n++ < 6000) elapsed += 1; }, season = () => window.__SEASONS_V1__.state(), ice = window.__RIVER_ICE_V1__;
    until(() => season().key === 'winter' && ice.safe()); update(.1);
    const open_ = segmentCrossesBlockedWaterV067(lake.x, top_ - 80, lake.x, bottom + 80), reg = regiment(lake.x - 40, lake.y - 30); go(2); const onIce = L.off(centroid(regimentMembers(reg)).x, centroid(regimentMembers(reg)).y) < 0;
    until(() => !ice.safe()); go(40); const men = regimentMembers(reg);
    return { frozen: !open_, onIce, off: men.length, dry: men.every(u => L.off(u.x, u.y) > 0), near: Math.hypot(centroid(men).x - lake.x, centroid(men).y - lake.y) < 500 };
  });
  expect(out).toEqual({ frozen: true, onIce: true, off: 20, dry: true, near: true }); expect(errors).toEqual([]);
});

test('the islands have the sea and no lakes', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=meren&kaart=eilanden');
  await page.waitForFunction(() => window.__SEA_V1__, null, { timeout: 60000 });
  expect(await page.evaluate(() => [window.__LAKES_V1__, window.__LAKE_ART_V1__].every(x => x === undefined))).toBe(true);
});
