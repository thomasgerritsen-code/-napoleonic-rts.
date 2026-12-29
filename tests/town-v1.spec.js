'use strict';
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=nederzetting');
  await page.waitForFunction(() => window.__TOWN_V1__ && window.__TERRITORIES__?.state()?.points?.length === 3, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__NRTS_HUMAN_BRITAIN__ = true; window.T = window.__TOWN_V1__; window.E = economies.france; TERRAIN_WOODS.length = 0;
    window.go = seconds => { for (let i = 0; i < seconds * 10; i++) update(.1); };
    window.put = (type, dx, dy) => createBuilding('france', type, 3700 + dx, 2300 + dy, true);
  });
  return errors;
}

test('a settlement grows from hamlet to village to market town, pays its share, and falls back when it burns', async ({ page }) => {
  const errors = await open(page);
  const out = await page.evaluate(() => {
    const levels = [], see = () => { go(1.2); levels.push(T.state('france').level); };
    see(); for (let i = 0; i < 3; i++) put('house', -300 + i * 90, 150); see();
    put('market', 0, 0); see(); const church = put('church', -230, -130); see();
    for (let i = 0; i < 4; i++) put('house', -300 + i * 90, 250); put('mill', 250, -150); see(); put('smithy', 190, 60); see();
    const wood = E.wood; go(30); const gain = E.wood - wood;
    church.hp = 0; church.dead = true; see();
    return { levels, gain, gift: T.config.levels[2].gift.wood, enemy: T.state('britain').level };
  });
  expect(out.levels).toEqual([0, 0, 0, 1, 1, 2, 1]);
  expect(out.gain).toBeGreaterThan(out.gift * .45); expect(out.enemy).toBe(0); expect(errors).toEqual([]);
});

test('on the market one supply buys another, never at a profit', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    const market = put('market', 0, 0); Object.assign(E, { food: 250, wood: 0, iron: 0 }); T.look();
    selectedUnits.clear(); selectedBuilding = market; updateHud(true);
    const press = a => { const b = actionsEl.querySelector(`[data-action="${a}"]`), on = !!b && !b.disabled; b?.click(); return on; };
    const pressed = [press('trade-food-wood'), press('trade-food-iron'), press('trade-food-wood')], left = { food: E.food, wood: E.wood, iron: E.iron };
    let best = 0; for (const level of T.config.levels) for (const a of ['food', 'wood', 'iron']) for (const b of ['food', 'wood', 'iron']) if (a !== b) best = Math.max(best, level.trade * level.trade);
    selectedBuilding = null; updateHud(true);
    return { pressed, left, best, gone: !actionsEl.querySelector('[data-action^="trade-"]'), enemy: T.trade('britain', 'food', 'wood') };
  });
  expect(out).toMatchObject({ pressed: [true, true, false], left: { food: 50, wood: 60, iron: 30 }, gone: true, enemy: false }); expect(out.best).toBeLessThan(1);
});

test('the mill makes more of the harvest, the smithy speeds training, the church gives courage back', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    const barracks = put('barracks', 300, 250), time = () => { E.food = E.wood = E.iron = 2000; E.popCap = 90; queueUnitForBuilding('france', barracks, 'infantry'); const from = elapsed; let n = 0; while (barracks.queue.length && n++ < 900) update(.1); return elapsed - from; };
    const plain = time(), grain = T.grain('france'); put('smithy', 190, 60); put('mill', 250, -150); go(1.2); const armed = time();
    const near = createUnit('france', 'infantry', 3600, 2300), far = createUnit('france', 'infantry', 3000, 2900); put('church', -230, -130); near.morale = far.morale = 40; go(20);
    return { ratio: plain / armed, grain: [grain, T.grain('france')], near: near.morale, far: far.morale };
  });
  expect(out.ratio).toBeGreaterThan(1.15); expect(out.ratio).toBeLessThan(1.35); expect(out.grain).toEqual([1, 1.25]); expect(out.near).toBeGreaterThan(out.far + 8);
});

test('peasants build a church, and townsfolk come to live round it', async ({ page }) => {
  const errors = await open(page);
  const out = await page.evaluate(() => {
    const men = units.filter(u => u.side === 'france' && u.type === 'worker').slice(0, 3); men.forEach((u, i) => { u.x = 3600 + i * 14; u.y = 2360; });
    Object.assign(E, { wood: 500, iron: 100 }); selectedUnits.clear(); selectedBuilding = null; men.forEach(u => selectedUnits.add(u)); updateHud(true);
    const buttons = ['market', 'mill', 'smithy', 'church'].every(t => actionsEl.querySelector(`[data-action="build-${t}"]`));
    const site = constructBuilding('france', 'church', 3700, 2250, men); let n = 0; while (!site.complete && n++ < 1500) update(.1);
    put('house', -200, 120); put('market', 220, 120); const life = window.__RURAL_LIFE_V1__; for (let i = 0; i < 60; i++) { elapsed += .1; life.update(elapsed); }
    return { buttons, built: site.complete, wood: E.wood, folk: life.groups().filter(g => g.dweller).flatMap(g => g.animals.map(a => a.kind)).sort() };
  });
  expect(out.buttons).toBe(true); expect(out.built).toBe(true); expect(out.wood).toBeLessThan(500);
  expect(out.folk).toEqual(expect.arrayContaining(['innkeeper', 'priest'])); expect(out.folk.length).toBe(3); expect(errors).toEqual([]);
});
