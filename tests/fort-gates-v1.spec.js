const { test, expect } = require('@playwright/test');
// Own troops and their own walls (fort-gates-v1): a walled square with one gate, in the east.
async function open(page, gate = true) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-gates', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_GATES_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(gate => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.X = 3700; window.Y = 2300; economies.france.wood = 5000; economies.france.iron = 500;
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } };
    const w = [createUnit('france', 'worker', X, Y)], c = [[-180, -120], [180, -120], [180, 120], [-180, 120]].map(([x, y]) => ({ x: X + x, y: Y + y }));
    for (let i = 0; i < 4; i++) F.buildWall(c[i], c[(i + 1) % 4], w); if (gate) F.buildGate(X + 180, Y + 10, w); finish(); w[0].dead = true;
    window.soldiers = (type, n) => Array.from({ length: n }, (_, i) => createUnit('france', type, X - 80 + i % 12 * 14, Y - 10 + (i / 12 | 0) * 16));
    // Walks there; returns how it went: seconds, who arrived, and man-steps on top of the wall.
    window.go = (us, x, y, max = 60) => {
      selectedUnits.clear(); us.forEach(u => selectedUnits.add(u)); issueMove(X + x, Y + y); selectedUnits.clear(); let t = 0, onWall = 0, viaGate = 0;
      const there = () => { const c = centroid(us); return Math.hypot(c.x - X - x, c.y - Y - y) < 45 && us.every(u => Math.hypot(u.x - u.targetX, u.y - u.targetY) < 14); };
      while (t < max && !there()) { __RTS_DEBUG__.tick(.1); t += .1; for (const u of us) { const s = F.workAt(u.x, u.y); if (s?.type === 'fieldgate') viaGate++; else if (s) onWall++; } }
      return { t, there: there(), onWall, viaGate, inside: us.filter(u => Math.abs(u.x - X) < 170 && Math.abs(u.y - Y) < 110).length };
    };
  }, gate);
  return errors;
}

test('a regiment goes out through the gate, round the corner, and back in', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const us = [...soldiers('infantry', 24), createUnit('france', 'officer', X, Y + 40), createUnit('france', 'drummer', X + 14, Y + 40)]; createRegiment('france', us);
    __RTS_DEBUG__.tick(.3); return { out: go(us, 0, -300), back: go(us, 0, 0) };
  });
  expect(r.out.there).toBe(true); expect(r.out.inside).toBe(0); expect(r.out.viaGate).toBeGreaterThan(20);
  expect(r.back.there).toBe(true); expect(r.back.inside).toBeGreaterThan(20);
  // Out of some 5000 man-steps; before, every man climbed over.
  expect(r.out.onWall + r.back.onWall).toBeLessThan(260);
  expect(errors).toEqual([]);
});

test('horses and a gun take the gate as well', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const horse = soldiers('cavalry', 8); __RTS_DEBUG__.tick(.3); const a = go(horse, 0, 260);
    const gun = createUnit('france', 'artillery', X, Y), crew = [createUnit('france', 'infantry', X + 20, Y), createUnit('france', 'infantry', X + 20, Y + 12)]; createArtilleryBatteryV06('france', gun, crew);
    const path = (go([gun, ...crew], 330, 0, 40), [Math.round(gun.x - X), Math.round(gun.y - Y)]); return { a, path };
  });
  expect(r.a.there).toBe(true); expect(r.a.viaGate).toBeGreaterThan(5); expect(r.a.onWall).toBeLessThan(80);
  expect(Math.hypot(r.path[0] - 330, r.path[1])).toBeLessThan(60);
});

test('a ring closed without a gate gets one, and a breach serves as a way through', async ({ page }) => {
  await open(page, false);
  const r = await page.evaluate(() => {
    const us = soldiers('infantry', 6), G = __FORT_GATES_V1__, from = { x: X, y: Y }, to = { x: X, y: Y - 300 };
    const none = G.way('france', from, to); for (let i = 0; i < 10; i++) __RTS_DEBUG__.tick(.1); const gates = F.works().filter(s => s.type === 'fieldgate').length, out = go(us, 0, -300);
    for (const s of F.works()) if (s.type === 'fieldgate') s.type = 'fieldwall'; for (const s of F.works()) s.gateless = 1;
    F.works().filter(s => Math.abs(s.y - Y) < 40 && s.x > X).forEach(s => F.batter(s, 9999)); __RTS_DEBUG__.tick(.3);
    const via = G.way('france', from, to); return { none, gates, out, via: via && via[0].x > X + 100, back: go(us, 0, 0), foe: G.way('britain', from, to) };
  });
  expect(r.none).toBeNull(); expect(r.gates).toBe(1); expect(r.out.there).toBe(true); expect(r.out.viaGate).toBeGreaterThan(0); expect(r.out.onWall).toBeLessThan(8);
  expect(r.via).toBe(true); expect(r.back.there).toBe(true); expect(r.back.onWall).toBeLessThan(40); expect(r.foe).toBeNull();
});

test('a gun in the yard of a fortress goes round its houses, and halts beside one it is sent into', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=fort-guns&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORTRESS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    requestAnimationFrame = () => 0; aiDevelop = aiMilitaryOrder = aiCommanderMilitaryOrderV1 = aiOrderReg = () => {};
    for (const u of units) if (u.side === 'britain') u.dead = true;
    const V = __FORTRESS_V1__, X = 4900, Y = 2350;
    for (let i = resources.length - 1; i >= 0; i--) if (V.inward(resources[i].x - X, resources[i].y - Y) > -190) resources.splice(i, 1);
    V.raise('france', X, Y, true); __RTS_DEBUG__.tick(1);
    const gun = createUnit('france', 'artillery', X - 271, Y + 264), battery = createArtilleryBatteryV06('france', gun, [createUnit('france', 'infantry', X - 291, Y + 250), createUnit('france', 'infantry', X - 291, Y + 278)]);
    __RTS_DEBUG__.tick(2);
    const go = (x, y) => { orderGroupPathV06(battery, X + x, Y + y, 'line', 0); let t = 0; while (battery.path && t < 90) { RTS_SIM.step(.1); t += .1; } for (let i = 0; i < 60; i++) RTS_SIM.step(.1); return { arrived: !battery.path, x: Math.round(gun.x - X), y: Math.round(gun.y - Y) }; };
    const [hx, hy, hw, hh] = V.houses[0];
    return { behind: go(-293, -56), indoors: go(hx, hy), house: { hx, hy, hw, hh } };
  });
  // Before, it stood against the first house for ever.
  expect(r.behind.arrived).toBe(true); expect(Math.hypot(r.behind.x + 293, r.behind.y + 56)).toBeLessThan(70);
  const { hx, hy, hw, hh } = r.house;
  expect(r.indoors.arrived).toBe(true); expect(Math.abs(r.indoors.x - hx) < hw && Math.abs(r.indoors.y - hy) < hh).toBe(false);
  expect(Math.max(Math.abs(r.indoors.x - hx) - hw, Math.abs(r.indoors.y - hy) - hh)).toBeLessThan(90);
});
