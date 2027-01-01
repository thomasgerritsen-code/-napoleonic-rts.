const { test, expect } = require('@playwright/test');
// Farmers mend a damaged building, for a share of its price, and go back to their work.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=1&licht=1'); await page.waitForFunction(() => window.__MENDING_V1__ && window.__HOUSEHOLD_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  await page.evaluate(() => {
    aiMilitaryOrder = () => {}; window.tc = buildings.find(b => b.side === 'france' && b.type === 'towncenter'); Object.assign(economies.france, { food: 2000, wood: 2000, planks: 500, stone: 500, iron: 500 });
    window.make = (type, x, y) => { const b = createBuilding('france', type, tc.x + x, tc.y + y, true); b.complete = true; b.construction = 1; b.hp = b.maxHp; return b; };
    window.run = s => { for (let i = 0; i < s * 10; i++) RTS_SIM.step(.1); };
    window.men = () => units.filter(u => !u.dead && u.side === 'france' && u.type === 'worker');
    window.button = () => { actionSignature = ''; updateHud(true); return document.querySelector('[data-action="building-repair"]'); };
  });
  return errors;
}

test('the button at a damaged building sends farmers, who mend it, pay for it and go back to work', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const bush = nearestResource('food', tc.x, tc.y); men().forEach(u => assignWorkerToResource(u, bush)); run(1); const b = make('barracks', 190, 150), cost = BUILDINGS.barracks.cost; selectedUnits.clear(); selectedBuilding = b; const whole = !!button();
    b.hp = b.maxHp * .4; const M = __MENDING_V1__, asked = M.costOf(b), el = button(), text = el?.textContent, seen = el.getBoundingClientRect().width > 20; el.click(); const hands = M.crewOf(b), crew = hands.length;
    let hammer = 0, t = 0; for (; t < 90 && b.hp < b.maxHp; t++) { run(1); for (const u of M.crewOf(b)) if (u.arrivedAtTarget) hammer = Math.max(hammer, 1); }
    const s = M.stats(); run(8);
    return { whole, asked, text, seen, crew, t, hp: b.hp / b.maxHp, paid: s.paid, want: Object.values(asked).reduce((a, n) => a + n, 0), half: Object.values(cost).reduce((a, n) => a + n, 0) * .3, hammer, left: M.crewOf(b).length, back: hands.filter(u => u.task && !u.mending).length, gone: !button() };
  });
  console.log('MENDING', JSON.stringify(r)); expect(errors).toEqual([]);
  expect(r).toMatchObject({ whole: false, seen: true, crew: 3, hp: 1, hammer: 1, left: 0, back: 3, gone: true }); expect(r.text).toContain('Repareren');
  expect(Math.abs(r.paid - r.want)).toBeLessThanOrEqual(3); expect(r.t).toBeLessThan(60);
});

test('chosen farmers go from one damaged building to the next, and stop when the store is empty', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const M = __MENDING_V1__, a = make('house', 170, 160), b = make('house', 260, 160); a.hp = a.maxHp * .7; b.hp = b.maxHp * .8;
    const two = men().slice(0, 2); selectedBuilding = null; selectedUnits.clear(); two.forEach(u => selectedUnits.add(u)); button().click(); const sent = M.crewOf(a).length + M.crewOf(b).length;
    run(70); const both = [a.hp / a.maxHp, b.hp / b.maxHp];
    a.hp = a.maxHp * .3; for (const g of Object.keys(economies.france)) if (typeof economies.france[g] === 'number' && !/pop/i.test(g)) economies.france[g] = 0;
    const keep = autoAssignAIWorkers; M.send(a, two); for (const u of men()) if (!two.includes(u)) u.dead = true; for (const u of two) { u.carry = 0; u.x = a.x; u.y = a.y + 60; } run(14);
    return { sent, both, poor: a.hp / a.maxHp, left: M.crewOf(a).length, debt: Math.min(...Object.values(economies.france).filter(Number.isFinite)) };
  });
  console.log('MENDING2', JSON.stringify(r)); expect(errors).toEqual([]);
  expect(r.sent).toBe(2); expect(r.both).toEqual([1, 1]); expect(r.poor).toBeLessThan(.4); expect(r.left).toBe(0); expect(r.debt).toBeGreaterThanOrEqual(0);
});

test('a right-click with farmers on a damaged building mends it', async ({ page }) => {
  const errors = await open(page);
  const p = await page.evaluate(() => {
    window.h = make('barracks', 190, 150); h.hp = h.maxHp * .5; const two = men().slice(0, 2); selectedBuilding = null; selectedUnits.clear(); two.forEach(u => selectedUnits.add(u)); camera.zoom = 1.4; lookAtPlace(h.x, h.y); updateHud(true); return worldToScreen(h.x, h.y);
  });
  await page.mouse.click(p.x, p.y, { button: 'right' });
  expect(await page.evaluate(() => __MENDING_V1__.crewOf(h).length)).toBe(2);
  // And on one that is not finished: they go on building.
  await page.evaluate(() => { h.complete = false; h.construction = .5; men().forEach(u => { u.task = u.buildingTarget = null; u.mending = 0; }); }); await page.mouse.click(p.x, p.y, { button: 'right' });
  expect(await page.evaluate(() => men().filter(u => u.task === 'build' && u.buildingTarget === h).length)).toBe(2); expect(errors).toEqual([]);
});

test('the British mend their own worst hit building, but not under the eyes of the French', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    const M = __MENDING_V1__, b = buildings.find(b => b.side === 'britain' && b.complete && b.type !== 'farm'), all = units.filter(u => u.side === 'france' && u.type !== 'worker');
    economies.britain.wood = 2000; economies.britain.stone = 500; while (units.filter(u => u.side === 'britain' && u.type === 'worker').length < 6) units.push(createUnit('britain', 'worker', b.x + 90, b.y + 120));
    b.hp = b.maxHp * .5; const foe = createUnit('france', 'infantry', b.x + 300, b.y + 200); units.push(foe); M.steward.at = undefined; aiDevelop(); const watched = M.crewOf(b).length;
    foe.dead = true; M.steward.at = undefined; aiDevelop(); const sent = M.crewOf(b).length, t = elapsed;
    while (b.hp < b.maxHp && elapsed < t + 120) RTS_SIM.step(.05);
    return { watched, sent, whole: b.hp === b.maxHp, left: M.crewOf(b).length };
  });
  expect(r).toMatchObject({ watched: 0, sent: 2, whole: true });
});
