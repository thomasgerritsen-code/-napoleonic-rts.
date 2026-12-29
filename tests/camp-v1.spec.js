const { test, expect } = require('@playwright/test');
// Tent camps (camp-v1): bread by cart, rest and rations for the troops, and a redoubt round it.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&test=kamp', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__CAMP_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.run = t => { for (let i = 0; i < t * 10; i++) update(.1); };
    window.spot = (() => { const h = buildings.find(b => b.type === 'towncenter' && b.side === 'france'); for (let r = 420; r < 900; r += 40) for (let i = 0; i < 24; i++) { const x = Math.round(h.x + Math.cos(i * Math.PI / 12) * r), y = Math.round(h.y + Math.sin(i * Math.PI / 12) * r); if (x > 300 && y > 300 && validBuildingSpot('camp', x, y)) { const p = __FORT_EARTH_V1__.plan('redoubt', { x, y }, { x: x + 60, y }, [], 200); if (!p.problem) return { x, y }; } } })();
  });
  return errors;
}

test('a camp gets its bread by cart, and troops rest and eat there', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await open(page);
  const r = await page.evaluate(() => {
    economies.france.food = 1000; const cap0 = economies.france.popCap;
    const camp = createBuilding('france', 'camp', spot.x, spot.y, true); recalcPopCap('france');
    const men = Array.from({ length: 6 }, (_, i) => createUnit('france', 'infantry', spot.x - 60 + i * 20, spot.y + 90));
    men.forEach(u => { u.morale = 40; u.hp = u.maxHp * .3; u.cartridges = 0; });
    run(5); const empty = { food: camp.campFood || 0, fed: __CAMP_V1__.fed(men[0]), cart: __CAMP_V1__.carts().length };
    run(75); const full = { food: camp.campFood, fed: __CAMP_V1__.fed(men[0]), morale: Math.min(...men.map(u => u.morale)), hp: men[0].hp / men[0].maxHp, balls: men[0].cartridges, ...__CAMP_V1__.stats() };
    const foe = createUnit('britain', 'infantry', spot.x + 250, spot.y); foe.reload = 1e9; run(1.2); const alarm = camp.campAlarm;
    return { pop: economies.france.popCap - cap0, empty, full, alarm };
  });
  expect(r.pop).toBe(10); expect(r.empty).toEqual({ food: 0, fed: false, cart: 1 });
  expect(r.full.fed).toBe(true); expect(r.full.food).toBeGreaterThan(20); expect(r.full.morale).toBeGreaterThan(50); expect(r.full.hp).toBeGreaterThan(.4); expect(r.full.balls).toBeGreaterThan(0); expect(r.full.eaten).toBeGreaterThan(0);
  expect(r.alarm).toBe(true); expect(errors).toEqual([]);
});

test('the enemy takes an unguarded cart; the camp is dug in with one button', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await open(page);
  const r = await page.evaluate(() => {
    economies.france.food = 1000; economies.france.wood = 1000;
    units.forEach(u => { if (u.side === 'britain' && u.type === 'worker') u.dead = true; });      // what they bring home is not counted here
    const camp = createBuilding('france', 'camp', spot.x, spot.y, true); run(1.2);
    const cart = __CAMP_V1__.carts()[0]; for (let i = 0; i < 600 && !cart.load; i++) run(.2); run(3);
    const had = economies.britain.food, thief = createUnit('britain', 'cavalry', cart.x + 15, cart.y); run(1.1); thief.dead = true;
    const robbed = { taken: economies.britain.food - had, carts: __CAMP_V1__.carts().length };
    selectedUnits.clear(); selectedBuilding = camp; updateHud(true); renderDynamicActions();
    const b = document.querySelector('[data-action="camp-fort"]'); const could = !!b && !b.disabled; b?.click();
    const pieces = __CAMP_V1__.works(camp).length, men = units.filter(u => u.type === 'worker' && u.side === 'france' && u.task === 'build').length;
    for (const s of __FIELDWORKS_V1__.works()) { s.construction = 1; s.complete = true; s.hp = s.maxHp; } run(1); renderDynamicActions();
    for (let i = 0; i < 700 && !__CAMP_V1__.stats().brought; i++) run(.2);
    return { robbed, could, pieces, men, again: !!document.querySelector('[data-action="camp-fort"]'), brought: __CAMP_V1__.stats().brought };
  });
  expect(r.robbed).toEqual({ taken: 40, carts: 0 }); expect(r.could).toBe(true); expect(r.pieces).toBeGreaterThan(8); expect(r.men).toBeGreaterThan(0);
  expect(r.again).toBe(false); expect(r.brought).toBeGreaterThan(0); expect(errors).toEqual([]);
  await page.evaluate(() => { for (let i = 0; i < 6; i++) createUnit('france', 'infantry', spot.x - 60 + i * 24, spot.y + 60); camera.x = spot.x; camera.y = spot.y; camera.zoom = 1.3; clampCamera(); run(.2); });
  await page.waitForFunction(() => !!__ISO_VIEW_V1__.view?.props?.camp_fr || performance.now() > 1e6, null, { timeout: 4000 }).catch(() => {});
  if (process.env.SHOT) { await page.waitForTimeout(2500); await page.screenshot({ path: process.env.SHOT }); }
});
