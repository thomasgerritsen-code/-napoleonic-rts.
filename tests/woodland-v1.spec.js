const { test, expect } = require('@playwright/test');
// Every wood on the map is wood to be cut, and a logging camp can stand at each of them (woodland-v1).
async function open(page, map = '') {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=woodland' + map, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__WOODLAND_V1__ && window.__BUILD_GHOST_V1__ && window.__ISO_VIEW_V1__?.stats().assets.ready, null, { timeout: 60_000 });
  return errors;
}
for (const map of ['', '&kaart=bergpas', '&kaart=eilanden']) test(`each wood has timber and takes a camp ${map || 'on the usual map'}`, async ({ page }) => {
  const errors = await open(page, map);
  const r = await page.evaluate(() => {
    economies.france.wood = 9000; for (const k in economies.france) if (typeof economies.france[k] === 'number' && k !== 'popCap') economies.france[k] = Math.max(economies.france[k], 2000);
    const at = w => [w.x + w.w / 2, w.y + w.h / 2], man = livingUnits('france').find(u => u.type === 'worker'); selectedUnits.clear(); selectedUnits.add(man);
    return TERRAIN_WOODS.map(w => {
      const trees = resources.filter(q => q.type === 'wood' && !q.dead && pointInRectV06(q.x, q.y, w)).length, [x, y] = at(w), n = buildings.length;
      // Told to come right in the middle of the wood.
      const g = __BUILD_GHOST_V1__.look('lumbercamp', x, y); placeBuilding('lumbercamp', x, y); const b = buildings.slice(n).find(q => q.type === 'lumbercamp');
      return { trees, round: !!w.round, ok: g.ok, why: g.why, built: !!b, same: !!b && Math.hypot(b.x - g.x, b.y - g.y) < 1, far: b ? Math.round(Math.hypot(b.x - x, b.y - y)) : null, reach: b ? resources.filter(q => q.type === 'wood' && Math.hypot(q.x - b.x, q.y - b.y) <= __LUMBER_V1__.radius).length : 0 };
    });
  });
  // On an island one's own peasants have to be there first: the woods of the home island count.
  const mine = r.filter(w => !/eiland/.test(w.why || '')); expect(mine.length).toBe(map.includes('eilanden') ? 4 : r.length); for (const w of r) expect(w.trees).toBeGreaterThan(w.round ? 6 : 9);
  for (const w of mine) { expect(w.ok, JSON.stringify(r)).toBe(true); expect(w.built).toBe(true); expect(w.same).toBe(true); expect(w.reach).toBeGreaterThanOrEqual(3); }
  expect(errors).toEqual([]);
});

test('a second and a third camp can come at the same wood, and peasants fell in a wood that was scenery before', async ({ page }) => {
  test.setTimeout(120_000); const errors = await open(page);
  const r = await page.evaluate(() => {
    economies.france.wood = 9000; const w = TERRAIN_WOODS[3], men = livingUnits('france').filter(u => u.type === 'worker').slice(0, 4), out = { camps: 0 };
    for (const u of units) if (u.side === 'britain') u.dead = true;
    men.forEach((u, i) => { u.x = u.targetX = w.x + w.w / 2 + i * 20; u.y = u.targetY = w.y + w.h + 90; }); selectedUnits.clear(); for (const u of men) selectedUnits.add(u);
    for (const f of [.2, .5, .85]) { const n = buildings.length; placeBuilding('lumbercamp', w.x + w.w * f, w.y + w.h * .8); if (buildings.slice(n).some(b => b.type === 'lumbercamp')) out.camps++; }
    const before = economies.france.wood; for (let i = 0; i < 1500 && economies.france.wood <= before; i++) __RTS_DEBUG__.tick(.1);
    out.gain = economies.france.wood - before; resetGame(); out.again = resources.filter(q => q.woodland).length;
    return out;
  });
  expect(r.camps, JSON.stringify(r)).toBe(3); expect(r.gain).toBeGreaterThan(0); expect(r.again).toBeGreaterThan(30); expect(errors).toEqual([]);
});

test('a battle kept from before gets timber in its woods when it is taken up again', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=woodland&bewaar=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__WOODLAND_V1__ && window.__SAVED_GAME_V1__ && window.__ISO_VIEW_V1__?.stats().assets.ready, null, { timeout: 60_000 });
  await page.evaluate(async () => { const own = resources.filter(r => !r.woodland); resources.length = 0; resources.push(...own); for (let i = 0; i < 40; i++) __RTS_DEBUG__.tick(.1); await __SAVED_GAME_V1__.save(true); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__WOODLAND_V1__ && window.__SAVED_GAME_V1__?.stats().loaded === 1, null, { timeout: 60_000 });
  await page.waitForFunction(() => resources.filter(r => r.woodland).length > 30);
});

test('a battle kept from before the copses gets those, and its old woods stay as they were cut', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=woodland&bewaar=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__WOODLAND_V1__ && window.__SAVED_GAME_V1__ && window.__ISO_VIEW_V1__?.stats().assets.ready, null, { timeout: 60_000 });
  const count = () => page.evaluate(() => { const in_ = w => resources.filter(r => r.woodland && !r.dead && pointInRectV06(r.x, r.y, w)).length; return [TERRAIN_WOODS.slice(0, 5).map(in_), TERRAIN_WOODS.slice(5).map(in_)]; });
  const whole = await count(); expect(whole[1].length).toBe(8);
  await page.evaluate(async () => {
    const own = resources.filter(r => !r.woodland || TERRAIN_WOODS.slice(0, 5).some(w => pointInRectV06(r.x, r.y, w)) && !pointInRectV06(r.x, r.y, TERRAIN_WOODS[3])); resources.length = 0; resources.push(...own);
    const i = __SAVED_PARTS__.findIndex(p => p[0] === 'woods'); __SAVED_PARTS__.splice(i, 1); for (let k = 0; k < 40; k++) __RTS_DEBUG__.tick(.1); await __SAVED_GAME_V1__.save(true);
  });
  const again = async () => { await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.__WOODLAND_V1__ && window.__SAVED_GAME_V1__?.stats().loaded === 1, null, { timeout: 60_000 }); await page.waitForTimeout(300); return count(); };
  const back = await again(); expect(back[1]).toEqual(whole[1]); expect(back[0][3]).toBe(0); expect(back[0][4]).toBe(whole[0][4]);
  // Kept once more, now with the copses in it: nothing is planted twice, nor again where it was cut.
  await page.evaluate(async () => { const own = resources.filter(r => !pointInRectV06(r.x, r.y, TERRAIN_WOODS[6])); resources.length = 0; resources.push(...own); for (let k = 0; k < 40; k++) __RTS_DEBUG__.tick(.1); await __SAVED_GAME_V1__.save(true); });
  const third = await again(); expect(third[1][1]).toBe(0); expect(third[1][2]).toBe(whole[1][2]);
});

test('a wood makes way for what is built in it: a house and a fortress', async ({ page }) => {
  const errors = await open(page, '&kaart=bergpas');
  const r = await page.evaluate(() => {
    for (const k of ['wood', 'iron', 'food', 'planks', 'steel', 'stone']) economies.france[k] = 9000;
    const standing = (x, y, rx, ry) => resources.filter(q => q.type === 'wood' && !q.dead && Math.abs(q.x - x) < rx && Math.abs(q.y - y) < ry).length, out = {};
    const t = resources.find(q => q.woodland && validBuildingSpot('house', q.x, q.y)), h = createBuilding('france', 'house', t.x, t.y, false);
    out.house = { built: !!h, left: standing(h.x, h.y, h.w / 2, h.h / 2), dead: t.dead };
    selectedUnits.clear(); selectedUnits.add(livingUnits('france').find(u => u.type === 'worker'));
    const w = TERRAIN_WOODS[6], p = __FORTRESS_V1__.plan({ x: w.x + 320, y: w.y + 210 }, { x: w.x + 320, y: w.y + 210 }), before = standing(p.x, p.y, 200, 200);
    out.fort = { problem: p.problem, before, made: !!__FORTRESS_V1__.build(p), left: standing(p.x, p.y, 200, 200) }; return out;
  });
  expect(r.house, JSON.stringify(r)).toEqual({ built: true, left: 0, dead: true }); expect(r.fort.problem).toBeNull(); expect(r.fort.before).toBeGreaterThan(0); expect(r.fort.made).toBe(true); expect(r.fort.left).toBe(0); expect(errors).toEqual([]);
});
