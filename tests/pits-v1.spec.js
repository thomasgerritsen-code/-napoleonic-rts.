const { test, expect } = require('@playwright/test');

test('a quarry and a gold mine stand on their own places, stone pays for walls and gold for the troops', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=pits&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__PITS_V1__?.sites().length > 0, null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    const P = window.__PITS_V1__, L = window.__LARDER_V1__, e = economies.france, out = {}; e.wood = 3000; e.iron = 500;
    const ws = livingUnits('france').filter(u => u.type === 'worker'), h = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    out.sites = P.sites().map(s => s.goods).sort().join(); out.dry = P.sites().every(s => !waterAtV067(s.x, s.y));
    const s = P.nearest('stone', h.x, h.y), g = P.nearest('gold', h.x, h.y);
    out.off = !!constructBuilding('france', 'quarry', s.x + 300, s.y, ws); out.wrong = !!constructBuilding('france', 'goldmine', s.x, s.y, ws);
    out.house = validBuildingSpot('house', s.x, s.y);
    const Q = constructBuilding('france', 'quarry', s.x + 25, s.y, ws.slice(0, 3)), G = constructBuilding('france', 'goldmine', g.x, g.y, ws.slice(3, 6));
    out.snapped = Q.x === s.x && Q.y === s.y; out.twice = validBuildingSpot('quarry', s.x, s.y);
    for (let i = 0; i < 1500; i++) RTS_SIM.step(.1);
    out.done = Q.complete && G.complete; out.hands = [L.handsAt(Q).length, L.handsAt(G).length]; out.stone = e.stone; out.gold = e.gold;
    out.count = window.__HOUSEHOLD_V1__.count('france');
    // One stone for two wood, in masonry only.
    Object.assign(e, { stone: 10, wood: 100 }); pay('france', { wood: 12, mason: true }); out.wall = [e.stone, e.wood];
    pay('france', { wood: 12 }); out.plain = [e.stone, e.wood];
    e.wood = 0; out.can = [canAfford('france', { wood: 8, mason: true }), canAfford('france', { wood: 10, mason: true })];
    // The pay: gold goes, courage comes back.
    const men = Array.from({ length: 10 }, (_, i) => createUnit('france', 'infantry', h.x + 300 + i * 20, h.y + 300)); men.forEach(u => { u.morale = 40; });
    e.gold = 0; for (const b of [Q, G]) b.dead = true; ws.forEach(u => { u.carry = 0; });
    for (let i = 0; i < 100; i++) RTS_SIM.step(.1); const poor = men[0].morale; men.forEach(u => { u.morale = 40; }); e.gold = 100;
    for (let i = 0; i < 100; i++) RTS_SIM.step(.1); out.pay = [men[0].morale - poor, 100 - e.gold];
    // The market sells and buys for gold.
    createBuilding('france', 'market', h.x + 200, h.y + 520, true); window.__TOWN_V1__.look(); e.gold = 100; e.wood = 0;
    out.trade = window.__TOWN_V1__.trade('france', 'gold', 'wood'); out.after = [e.gold, e.wood];
    out.free = !P.taken(P.sites().find(q => q === s));
    return out;
  });
  expect(r.sites).toBe('gold,gold,gold,stone,stone'); expect(r.dry).toBe(true);
  expect([r.off, r.wrong, r.house, r.twice]).toEqual([false, false, false, false]);
  expect(r.snapped).toBe(true); expect(r.done).toBe(true); expect(r.hands).toEqual([3, 3]);
  expect(r.stone).toBeGreaterThan(40); expect(r.gold).toBeGreaterThan(20); expect(r.count).toMatchObject({ stone: 3, gold: 3 });
  expect(r.wall).toEqual([4, 100]); expect(r.plain).toEqual([4, 88]); expect(r.can).toEqual([true, false]);
  expect(r.pay[0]).toBeGreaterThan(2); expect(r.pay[1]).toBeGreaterThan(.2); expect(r.pay[1]).toBeLessThan(2);
  expect(r.trade).toBe(true); expect(r.after).toEqual([80, 60]); expect(r.free).toBe(true);
  expect(errors).toEqual([]);
});

test('the button leads to the nearest place, and the commands reach the server', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=pits2&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__PITS_V1__?.sites().length > 0, null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    selectedUnits.clear(); for (const u of livingUnits('france').filter(u => u.type === 'worker')) selectedUnits.add(u); selectedBuilding = null; actionSignature = ''; updateHud(true);
    economies.france.wood = 900; economies.france.iron = 200; actionSignature = ''; updateHud(true); camera.x = 300; camera.y = 700; camera.zoom = 1.4;
    const b = actionsEl.querySelector('[data-action="build-goldmine"]'); b.click();
    const s = window.__PITS_V1__.nearest('gold', camera.x, camera.y);
    return { mode: buildMode, near: Math.hypot(camera.x - s.x, camera.y - s.y), text: b.textContent };
  });
  expect(r.mode).toBe('goldmine'); expect(r.near).toBeLessThan(400); expect(r.text).toContain('Goudmijn');
  const { normalize, VERSION } = require('../src/network/command-protocol.js');
  const cmd = (type, data, buildingId = null) => normalize({ v: VERSION, seq: 1, type, unitIds: [1], buildingId, data }).ok;
  expect([cmd('build', { buildingType: 'quarry', x: 1, y: 1 }), cmd('action', { action: 'gold-assign' }), cmd('action', { action: 'stone-assign' }), cmd('action', { action: 'trade-gold-wood' }, 4), cmd('action', { action: 'trade-gold-house' }, 4)]).toEqual([true, true, true, true, false]);
});

test('the British open a quarry and then a gold mine, and spend the stone on a third tower', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=pits3&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__PITS_V1__?.sites().length > 0, null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    const e = economies.britain, c = window.__PITS_V1__.config, own = type => buildings.filter(b => b.side === 'britain' && b.type === type && !b.dead), out = {};
    aiMilitaryOrder = () => {}; const h = own('towncenter')[0]; for (let i = 0; i < 6; i++) createUnit('britain', 'worker', h.x - 60 + i * 20, h.y - 110);
    const steps = (n, until) => { let t = 0; for (; t < n && !until?.(); t++) { e.wood = Math.max(e.wood, 900); e.iron = Math.max(e.iron, 200); e.planks = Math.max(e.planks, 200); e.steel = Math.max(e.steel, 200); RTS_SIM.step(.1); } return t; };
    elapsed = c.aiStone - 5; steps(1500, () => own('quarry')[0]?.complete); out.quarry = own('quarry').filter(b => b.complete).length; out.goldYet = own('goldmine').length;
    elapsed = Math.max(elapsed, c.aiFrom); steps(1500, () => own('goldmine')[0]?.complete && e.stone > 0); out.gold = own('goldmine').filter(b => b.complete).length; out.stone = e.stone > 0;
    for (const b of own('tower')) b.dead = true; const spot = window.__PITS_V1__.nearest('gold', 4000, 2500); createBuilding('britain', 'tower', spot.x + 200, spot.y); createBuilding('britain', 'tower', spot.x + 300, spot.y);
    e.stone = 0; for (const b of own('quarry')) b.dead = true; steps(80); out.two = own('tower').length; e.stone = 200; e.wood = 900; steps(80); out.three = own('tower').length; out.paid = e.stone < 200;
    return out;
  });
  expect(r).toEqual({ quarry: 1, goldYet: 0, gold: 1, stone: true, two: 2, three: 3, paid: true }); expect(errors).toEqual([]);
});
