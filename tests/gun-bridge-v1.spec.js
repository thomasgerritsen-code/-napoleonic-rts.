'use strict';
const { test, expect } = require('@playwright/test');

// Guns and the river: a gun that waited for its turn stood for ever and held the bridge for all behind it.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=gun-bridge&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__DRY_ROUTE_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    requestAnimationFrame = () => 0; aiDevelop = aiMilitaryOrder = aiCommanderMilitaryOrderV1 = aiOrderReg = () => {};
    for (const u of units) if (u.side === 'britain') u.dead = true;
    window.battery = (x, y) => { const g = createUnit('france', 'artillery', x, y); g.x = g.targetX = x; g.y = g.targetY = y; const r = createArtilleryBatteryV06('france', g, [createUnit('france', 'infantry', x - 20, y - 12), createUnit('france', 'infantry', x - 20, y + 12)]); r.goal = null; return { r, g }; };
    window.send = (b, x, y) => { b.to = { x, y }; orderGroupPathV06(b.r, x, y, 'line', 0); };
    window.until = (list, max) => { let t = 0; const there = b => Math.hypot(b.g.x - b.to.x, b.g.y - b.to.y) < 70; while (t < max && !list.every(there)) { RTS_SIM.step(.1); t += .1; } return list.map(there); };
  });
  return errors;
}

test('guns from both banks take turns on a bridge and all get across', async ({ page }) => {
  test.setTimeout(120_000); const errors = await open(page);
  const r = await page.evaluate(() => {
    const c = WATER_CROSSINGS_V067.find(b => b.id === 'pont-grands-bois'), at = (a, p) => crossingPointV068(c, a, p);
    const list = [[-420, 60], [420, -60], [-520, 120], [520, 0]].map(([a, p]) => { const q = at(a, p); return battery(q.x, q.y); });
    __RTS_DEBUG__.tick(3);
    // Each goes over and then along the bank, not straight on.
    [[330, -420], [-330, 380], [330, 420], [-330, -380]].forEach(([a, p], i) => { const q = at(a, p); send(list[i], q.x, q.y); });
    const over = until(list, 260); for (let i = 0; i < 50; i++) RTS_SIM.step(.1);
    return { over, held: CROSSING_TRAFFIC_V068.get(c.id).holderIds.length };
  });
  expect(r).toEqual({ over: [true, true, true, true], held: 0 }); expect(errors).toEqual([]);
});

test('a gun against the rail of a bridge, or with a wheel in the water, finds its way on', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const out = {}, free = b => { __RTS_DEBUG__.tick(3); };
    const a = battery(1800, 2600); free(a); a.g.x = 1707.379; a.g.y = 2486.643; send(a, 1800, 2142); out.rail = until([a], 60)[0];
    let x = riverCurveXAtYV296(2300); while (waterAtV067(x, 2300)) x++;
    const b = battery(x + 120, 2300); free(b); b.g.x = x - 3; b.g.y = 2300; out.wet = waterAtV067(b.g.x, b.g.y); send(b, x + 260, 2100); out.bank = until([b], 60)[0];
    return out;
  });
  expect(r).toEqual({ rail: true, wet: true, bank: true });
});

test('a gun on the very bank gets its crew', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    let x = riverCurveXAtYV296(2300); while (waterAtV067(x, 2300)) x++;
    const b = battery(x + 6, 2300), [m, n] = regimentMembers(b.r).filter(u => u !== b.g); m.x = n.x = x + 60; m.y = 2280; n.y = 2320; let t = 0; while (!b.g.crewReadyV1 && t < 40) { RTS_SIM.step(.1); t += .1; } return b.g.crewReadyV1;
  });
  expect(r).toBe(true);
});
