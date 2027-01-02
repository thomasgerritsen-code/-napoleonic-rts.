'use strict';
const { test, expect } = require('@playwright/test');

async function open(page, query = '') {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`/play.html?view=iso&test=kaarten${query}`);
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__TERRITORIES__?.state()?.points?.length === 3, null, { timeout: 60000 });
  return errors;
}

test('the first map is untouched, and an unknown map falls back to it', async ({ page }) => {
  await open(page, '&kaart=nergens');
  expect(await page.evaluate(() => ({ map: window.__BATTLE_MAP__, woods: TERRAIN_WOODS.length, first: { ...TERRAIN_WOODS[0] }, river: RIVER_NAME_V067, pace: window.__MOUNTAIN_PACE_V1__,
    bridge: WATER_CROSSINGS_V067[0].id, hills: TERRAIN_HILLS.length }))).toEqual({ map: null, woods: 13, first: { x: 250, y: 390, w: 720, h: 430 }, river: 'Ruisseau de la Campagne', pace: undefined, bridge: 'pont-chaussee', hills: 12 });
});

test('the forts keep the first map, and online every map is played', async ({ page }) => {
  for (const [query, map] of [['view=iso&mode=singleplayer&scenario=verdedig&kaart=bergpas', null], ['view=iso&mode=multiplayer&kaart=eilanden', 'eilanden'], ['view=iso&mode=multiplayer&kaart=bergpas', 'bergpas']]) {
    await page.goto(`/play.html?${query}`, { waitUntil: 'domcontentloaded' });
    expect(await page.evaluate(() => window.__BATTLE_MAP__?.id ?? null)).toBe(map);
  }
});

test('the mountain pass is a whole battlefield of its own', async ({ page }) => {
  const errors = await open(page, '&kaart=bergpas');
  const land = await page.evaluate(() => {
    const homes = ['france', 'britain'].map(side => buildings.find(b => b.side === side && b.type === 'towncenter'));
    const wet = o => waterAtV067(o.x, o.y) && !crossingAtV067(o.x, o.y);
    const steep = o => window.__MOUNTAIN_PACE_V1__.steep(o.x, o.y);
    return {
      map: window.__BATTLE_MAP__.id, bridges: WATER_CROSSINGS_V067.length,
      onBridge: WATER_CROSSINGS_V067.every(c => RIVER_POINTS_V067.some(p => p.x === c.x && p.y === c.y)),
      wet: [...buildings, ...resources, ...units].filter(wet).length, homesSteep: homes.filter(steep).length,
      stock: homes.map(h => ['wood', 'food', 'iron'].map(type => resources.filter(r => r.type === type && Math.hypot(r.x - h.x, r.y - h.y) < 1300).length)),
      fields: homes.map(h => window.__FIELD_SITES__.filter(f => Math.hypot(f[0] - h.x, f[1] - h.y) < 1500).length),
      villages: VILLAGE_SCENERY_V4.length,
      fair: window.__TERRITORIES__.state().points.map(p => Math.hypot(p.x - homes[0].x, p.y - homes[0].y) / Math.hypot(p.x - homes[1].x, p.y - homes[1].y))
    };
  });
  expect(land).toMatchObject({ map: 'bergpas', bridges: 4, onBridge: true, wet: 0, homesSteep: 0 });
  for (const [wood, food, iron] of land.stock) { expect(wood).toBeGreaterThan(20); expect(food).toBeGreaterThan(15); expect(iron).toBeGreaterThan(0); }
  for (const fields of land.fields) expect(fields).toBeGreaterThan(4);
  expect(land.villages).toBe(9);
  for (const share of land.fair) { expect(share).toBeGreaterThan(.9); expect(share).toBeLessThan(1.1); }
  expect(errors).toEqual([]);
});

test('armies march through the passes, not over the tops', async ({ page }) => {
  await open(page, '&kaart=bergpas');
  const out = await page.evaluate(() => {
    const { steep } = window.__MOUNTAIN_PACE_V1__, share = {};
    for (const kind of ['infantry', 'cavalry', 'artillery']) {
      planningGroupKindV065 = kind;
      const from = { x: 700, y: 1050 }, path = buildRegimentPathV06(from, { x: 7100, y: 4200 });
      planningGroupKindV065 = null;
      let hard = 0, all = 0, at = from;
      for (const p of path) { const d = Math.hypot(p.x - at.x, p.y - at.y); for (let i = 0; i < d; i += 20) { const x = at.x + (p.x - at.x) * i / d, y = at.y + (p.y - at.y) * i / d; all++; if (steep(x, y) && !roadNetworkAtV066(x, y)) hard++; } at = p; }
      share[kind] = hard / all;
    }
    const top = { x: 2280, y: 1720 };
    return { share, pace: ['infantry', 'cavalry', 'artillery'].map(type => terrainSpeedMultiplierV06({ ...top, type })) };
  });
  for (const share of Object.values(out.share)) expect(share).toBeLessThan(.03);
  expect(out.pace).toEqual([.62, .42, .3]);
});

test('the islands lie in the sea, alike for both sides', async ({ page }) => {
  const errors = await open(page, '&kaart=eilanden');
  const land = await page.evaluate(() => {
    const S = window.__SEA_V1__, F = window.__SHIPS_V1__, homes = ['france', 'britain'].map(side => buildings.find(b => b.side === side && b.type === 'towncenter'));
    return {
      isles: S.islands.length, homes: homes.map(h => S.islandAt(h.x, h.y)), posts: window.__TERRITORIES__.state().points.map(p => S.islandAt(p.x, p.y)).sort(),
      wet: [...buildings, ...resources, ...units].filter(o => S.wet(o.x, o.y)).length, onIslets: resources.filter(r => S.islandAt(r.x, r.y) > 2).length,
      stock: homes.map(h => ['wood', 'food', 'iron'].map(type => resources.filter(r => r.type === type && Math.hypot(r.x - h.x, r.y - h.y) < 1500).length)),
      fields: homes.map(h => window.__FIELD_SITES__.filter(f => Math.hypot(f[0] - h.x, f[1] - h.y) < 1500).length),
      over: segmentCrossesBlockedWaterV067(2300, 1500, 4000, 2500), along: segmentCrossesBlockedWaterV067(700, 1000, 1200, 2300)
    };
  });
  expect(land).toMatchObject({ isles: 5, homes: [1, 2], posts: [3, 4, 5], wet: 0, over: true, along: false });
  for (const [wood, food, iron] of land.stock) { expect(wood).toBeGreaterThan(15); expect(food).toBeGreaterThan(5); expect(iron).toBeGreaterThan(0); }
  for (const fields of land.fields) expect(fields).toBeGreaterThan(3);
  expect(errors).toEqual([]);
});

test('the start menu offers the maps and remembers the choice', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('input[value=rivierdal]')).toBeChecked();
  expect(await page.locator('#startSingleplayer').getAttribute('href')).not.toContain('kaart=');
  await page.locator('input[value=bergpas]').check({ force: true });
  await page.reload();
  await expect(page.locator('input[value=bergpas]')).toBeChecked();
  expect(await page.locator('#startSingleplayer').getAttribute('href')).toContain('kaart=bergpas');
  expect(await page.locator('#startLab').getAttribute('href')).toContain('kaart=bergpas');
  expect(await page.locator('#startFort').getAttribute('href')).not.toContain('kaart=');
  expect(await page.locator('#startMultiplayer').getAttribute('href')).toContain('kaart=bergpas');
});

test('the flocks graze on the pastures of their own map, not in the sea', async ({ page }) => {
  for (const map of ['eilanden', 'bergpas']) {
    await open(page, `&kaart=${map}`);
    expect(await page.evaluate(() => { const own = window.__PASTURES__.pastures, g = window.__RURAL_LIFE_V1__.groups, herds = (typeof g === 'function' ? g() : g).filter(q => (q.kind === 'flock' || q.kind === 'herd') && !q.farm);
      return { flocks: herds.length === own.length, own: herds.every(q => own.some(p => p[0] === q.x && p[1] === q.y)), wet: herds.flatMap(q => q.animals).filter(a => waterAtV067(a.x, a.y)).length }; })).toEqual({ flocks: true, own: true, wet: 0 });
  }
});
