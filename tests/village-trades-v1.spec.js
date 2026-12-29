const { test, expect } = require('@playwright/test');
// The villages work for the side that holds them, and their carts bring it home.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&gpu=off&test=village-trades'); await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__VILLAGE_TRADES_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => { aiMilitaryOrder = () => {}; for (const u of units) u.dead = true; });
  return errors;
}
test('a village works for the side that holds it: goods come in by cart, a thief takes them', async ({ page }) => {
  test.setTimeout(90_000); const errors = await open(page);
  const r = await page.evaluate(() => {
    const V = __VILLAGE_TRADES_V1__, run = s => { for (let i = 0; i < s * 30; i++) update(1 / 30); }, own = side => V.villages().filter(v => v.side === side).map(v => v.name);
    const start = { fr: own('france'), br: own('britain') }, wood = economies.france.wood; run(75); const gained = economies.france.wood - wood, trips = V.stats().trips;
    // An empty village: a soldier alone in it wins it over, with an enemy beside him nothing changes.
    const free = V.villages().find(v => v.name === 'La Croix'), a = createUnit('france', 'infantry', free.x, free.y); a.morale = 60; run(4); const half = { side: free.side, claim: free.claim }; run(7);
    const won = free.side; run(10); const courage = a.morale; const b = createUnit('britain', 'infantry', free.x + 60, free.y); b.reload = a.reload = 1e9; run(2); const uneasy = free.uneasy, kept = free.side;
    a.dead = b.dead = true;
    // A cart on the road is robbed by an enemy who gets to it.
    const from = V.villages().find(v => v.side === 'france'); for (let i = 0; i < 60 && !from.cart; i++) run(1);
    for (let i = 0; i < 40 && from.cart?.state !== 'out'; i++) run(1);
    const iron = { ...economies.britain }, c = from.cart; createUnit('britain', 'infantry', c.x + 20, c.y); run(1.2);
    return { start, gained, trips, half, won, courage, uneasy, kept, robbed: V.stats().robbed, loot: economies.britain.food + economies.britain.wood - iron.food - iron.wood, gone: !from.cart };
  });
  expect(r.start.fr).toEqual(['St.-Martin']); expect(r.start.br).toEqual(['Les Postes du Midi']); expect(r.gained).toBeGreaterThan(8); expect(r.trips).toBeGreaterThan(0);
  expect(r.half).toEqual({ side: null, claim: 'france' }); expect(r.won).toBe('france'); expect(r.courage).toBeGreaterThan(64); expect(r.uneasy).toBe(true); expect(r.kept).toBe('france');
  expect(r.robbed).toBe(1); expect(r.gone).toBe(true); expect(r.loot).toBeGreaterThan(10); expect(errors).toEqual([]);
});
test('the villagers are at their trade, the panel names the villages and a village in peace grows', async ({ page }) => {
  test.setTimeout(90_000); const errors = await open(page);
  await page.evaluate(() => { const v = __VILLAGE_TRADES_V1__.villages().find(q => q.side === 'france'); v.peace = 239; for (let i = 0; i < 90; i++) update(1 / 30); camera.x = v.x; camera.y = v.y; camera.zoom = 1.2; clampCamera(); __RURAL_LIFE_V1__.update(elapsed); });
  const r = await page.evaluate(() => { const g = __RURAL_LIFE_V1__.groups().filter(q => q.kind === 'village'), v = __VILLAGE_TRADES_V1__.villages().find(q => q.side === 'france'); return { n: g.length, states: [...new Set(g.flatMap(q => q.animals.map(a => a.trade + ':' + a.work)))].sort(), level: v.level, food: __VILLAGE_TRADES_V1__.yieldOf(v).wood }; });
  // Every village has its mill, smithy and wood yard, off the road; stalls come as it grows.
  const w = await page.evaluate(() => { const I = __RURAL_LIFE_V1__.items().filter(i => i.late), v = __VILLAGE_TRADES_V1__.villages().find(q => q.side === 'france'), own = I.filter(i => i.village === v && i.prop === 'market');
    const seen = l => { v.level = l; return own.filter(i => i.when()).length; }, out = { mills: I.filter(i => i.prop === 'windmill').length, smithies: I.filter(i => i.prop === 'smithy').length, road: I.filter(i => roadNetworkAtV066(i.x, i.y)).length, stalls: [seen(0), seen(1), seen(2)] }; v.level = 1; return out; });
  expect(w).toMatchObject({ mills: 9, road: 0, stalls: [0, 1, 2] }); expect(w.smithies).toBeGreaterThan(7);
  await page.waitForFunction(() => __ISO_VIEW_V1__.stats().dressing > 0);
  // Nobody in a village is dressed like a peasant of the fields: each wears the clothes of the trade.
  const dress = await page.evaluate(() => [...new Set(__RURAL_LIFE_V1__.groups().filter(q => q.kind === 'village').flatMap(q => q.animals.map(a => a.kind)))].sort());
  expect(dress).toEqual(['baker', 'craftsman', 'innkeeper', 'priest', 'smith', 'townswoman']);
  await page.waitForFunction(() => { __RURAL_LIFE_V1__.update(elapsed += .05); return ['frvs', 'frvw', 'frvt'].every(k => __ISO_VIEW_V1__.atlasKeys().includes(k)); }, null, { timeout: 30_000 });
  expect(r.n).toBe(9); expect(r.states).toContain('smith:build'); expect(r.states).toContain('woodcutter:work'); expect(r.states).toContain('farmer:farm'); expect(r.level).toBe(1); expect(r.food).toBeCloseTo(18 * 1.3, 1);
  await page.click('.topbar .resources'); await expect(page.locator('#householdPanel .villages')).toContainText('1 van 9'); await expect(page.locator('#householdPanel [data-village]')).toContainText('St.-Martin');
  expect(errors).toEqual([]);
});
