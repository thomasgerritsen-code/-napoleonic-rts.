'use strict';
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=ambachten');
  await page.waitForFunction(() => window.__CRAFTS_V1__ && window.__TOWN_V1__ && window.__TERRITORIES__?.state()?.points?.length === 3, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__NRTS_HUMAN_BRITAIN__ = true; window.C = window.__CRAFTS_V1__; window.E = economies.france; TERRAIN_WOODS.length = 0;
    window.go = seconds => { for (let i = 0; i < seconds * 10; i++) updateBuildings(.1); };
    window.put = (type, dx, dy) => createBuilding('france', type, 3700 + dx, 2300 + dy, true);
    window.stock = o => Object.assign(E, { food: 0, wood: 0, iron: 0, stone: 0, gold: 0, bread: 0, planks: 0, steel: 0, leather: 0 }, o);
    window.pick = b => { selectedUnits.clear(); selectedBuilding = b; actionSignature = ''; updateHud(true); };
    window.button = a => actionsEl.querySelector(`[data-action="${a}"]`);
  });
  return errors;
}

test('grain becomes bread, wood planks and ore steel, with some of the raw goods left alone', async ({ page }) => {
  const errors = await open(page);
  const out = await page.evaluate(() => {
    stock({ food: 1000, wood: 1000, iron: 200 }); go(20); const before = { ...E };
    const mill = put('mill', 0, 0), saw = put('sawmill', 250, 0); put('smithy', -250, 0); go(60); const minute = { ...E };
    pick(saw); const line = document.getElementById('selectionDetails').textContent; button('craft-pause').click(); const planks = E.planks; go(20); const idle = E.planks - planks;
    pick(saw); button('craft-pause').click(); go(20); const again = E.planks - planks;
    E.food = C.config.mill.keep.food; const bread = E.bread; go(20); const spared = E.bread - bread;
    E.food = 5000; E.bread = C.config.mill.room; go(20);
    return { before, minute, line, idle, again, spared, full: [E.bread, C.rests(mill)], room: C.config.mill.room };
  });
  expect(out.before).toMatchObject({ bread: 0, planks: 0, steel: 0 });
  expect(out.minute.bread).toBeGreaterThan(100); expect(out.minute.planks).toBeGreaterThan(24); expect(out.minute.steel).toBeGreaterThan(18);
  expect(Math.abs((1000 - out.minute.food) * 1.25 - out.minute.bread)).toBeLessThan(20);      // (the hamlet gives a little of its own)
  expect(out.line).toContain('planken');
  expect(out.idle).toBe(0); expect(out.again).toBeGreaterThan(4); expect(out.spared).toBe(0); expect(out.full).toEqual([out.room, 'vol']); expect(errors).toEqual([]);
});

test('every soldier needs bread and steel, the guard leather and gold too; the button tells where they come from', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    const T = window.__TROOPS_V1__, barracks = put('barracks', 0, 0); E.popCap = 90; stock({ food: 500, wood: 500, iron: 500 }); pick(barracks);
    const plain = [!button('train-infantry').disabled, button('train-guard').disabled, button('train-guard').title];
    stock({ food: 500, wood: 500, iron: 500, bread: 60, steel: 2 }); pick(barracks); const armed = !button('train-infantry').disabled;
    stock({ food: 500, wood: 500, iron: 500, bread: 200, steel: 50, leather: 20, gold: 20 }); pick(barracks); const before = { ...E }, cost = T.costOf('guard'); button('train-guard').click();
    const paid = Object.keys(cost).every(k => before[k] - E[k] === cost[k]);
    const rank = ['voltigeur', 'grenadier', 'guard'].map(k => Object.entries(T.costOf(k)).reduce((n, [g, q]) => n + (NRTS_CONFIG.town.worth[g] || 1) * q, 0));
    // A company of grenadiers and one gun, and the foundry they come from, ask for planks.
    return { plain, armed, paid, queued: barracks.queue.length, rank, gun: TRAINING.artillery.cost, foundry: BUILDINGS.foundry.cost };
  });
  expect(out.plain.slice(0, 2)).toEqual([false, true]); expect(out.armed).toBe(true); expect(out.plain[2]).toContain('staal (smederij)'); expect(out.paid).toBe(true); expect(out.queued).toBe(1);
  expect(out.rank[1]).toBeGreaterThan(out.rank[0]); expect(out.rank[2]).toBeGreaterThan(out.rank[1]); expect(out.gun.planks).toBeGreaterThan(0); expect(out.foundry.planks).toBeGreaterThan(0);
});

test('bread feeds the army first and stands in for grain; the market deals in made goods for gold', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    stock({ food: 30, wood: 50, bread: 100 }); const ok = canAfford('france', { food: 80, wood: 20 }), no = canAfford('france', { food: 80, bread: 60 }); pay('france', { food: 80, wood: 20 }); const paid = [E.food, E.bread, E.wood];
    const market = put('market', 0, 0); stock({ gold: 45, planks: 60 }); window.__TOWN_V1__.look(); pick(market);
    button('trade-gold-steel').click(); const bought = [E.gold, E.steel]; pick(market); button('trade-planks-gold').click();
    return { ok, no, paid, bought, sold: [E.planks, E.gold > bought[0]], hidden: !button('trade-steel-gold') };
  });
  expect(out).toMatchObject({ ok: true, no: false, paid: [0, 50, 30], sold: [10, true], hidden: true }); expect(out.bought[0]).toBe(25); expect(out.bought[1]).toBeGreaterThan(5);
});

test('fishermen bring food that is ready, hunters and the cattle farm leather too', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    window.__NRTS_HUMAN_BRITAIN__ = true; const men = units.filter(u => u.side === 'france' && u.type === 'worker').slice(0, 3), ranch = put('ranch', 0, 0); put('storehouse', 160, 0);
    men.forEach((u, i) => { u.x = 3700 + i * 14; u.y = 2370; }); stock({}); window.__LARDER_V1__.assign?.(men, ranch);
    selectedUnits.clear(); men.forEach(u => selectedUnits.add(u)); let n = 0; if (!men.some(u => u.larderId)) { selectedBuilding = null; actionSignature = ''; updateHud(true); button('larder-assign')?.click(); }
    while (!E.leather && n++ < 1500) update(.1); return { leather: E.leather, food: E.food };
  });
  expect(out.leather).toBeGreaterThan(0); expect(out.food).toBeGreaterThan(0);
});

test('the opening supply is enough for one regiment, and the great buildings are made of different goods', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    resetGame(); const E = economies.france, need = {}, add = (c, n) => { for (const [g, q] of Object.entries(c)) if (g in C.config.start) need[g] = (need[g] || 0) + q * n; };
    const start = { ...E }; add(TRAINING.infantry.cost, 12); add(TRAINING.officer.cost, 1); add(TRAINING.drummer.cost, 1); const one = Object.keys(need).every(g => E[g] >= need[g]), two = Object.keys(need).every(g => E[g] >= need[g] * 2);
    // Whoever has only wood, ore and grain can always begin again.
    const basic = ['lumbercamp', 'farm', 'mine', 'sawmill'].every(t => Object.keys(BUILDINGS[t].cost).every(g => ['wood', 'iron'].includes(g)));
    const kinds = Object.fromEntries(['house', 'barracks', 'stable', 'foundry', 'mill', 'smithy', 'church', 'market', 'tower'].map(t => [t, Object.keys(BUILDINGS[t].cost).length]));
    return { start, one, two, basic, kinds };
  });
  expect(out.one).toBe(true); expect(out.two).toBe(false); expect(out.basic).toBe(true); expect(out.start.stone).toBeGreaterThan(0);
  for (const n of Object.values(out.kinds)) expect(n).toBeGreaterThan(1);
});

test('the British live by the same rules: sawmill, smithy and mill stand early, and steel comes of it', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    window.__NRTS_HUMAN_BRITAIN__ = false; resetGame(); draw = () => {}; const at = {};
    for (let i = 0; i < 1500; i++) { update(.1); for (const b of buildings) if (b.side === 'britain' && b.complete) at[b.type] ??= elapsed; }
    return { at, made: C.stats().made };
  });
  for (const t of ['sawmill', 'smithy', 'mill']) expect(out.at[t]).toBeLessThan(120); expect(out.made.bread).toBeGreaterThan(50); expect(out.made.steel).toBeGreaterThan(0);
});
