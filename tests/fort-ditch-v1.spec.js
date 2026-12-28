const { test, expect } = require('@playwright/test');
// The dry ditch before the walls (fort-ditch-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-ditch', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_DITCH_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.D = __FORT_DITCH_V1__; window.X = 3700; window.Y = 2300; economies.france.wood = 9000; economies.france.iron = 900;
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; s.dug = undefined; } __RTS_DEBUG__.tick(.3); };
    window.w = [createUnit('france', 'worker', X, Y)];
    window.run = (max, done) => { let t = 0; while (t < max && !done()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    window.square = () => { const c = [[-180, -120], [180, -120], [180, 120], [-180, 120]].map(([x, y]) => ({ x: X + x, y: Y + y })); for (let i = 0; i < 4; i++) F.buildWall(c[i], c[(i + 1) % 4], w); finish(); F.buildGate(X + 180, Y + 10, w); finish(); };
  });
  return errors;
}

test('one tap digs a ditch round the whole fort, outside, with a bridge at the gate', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    square(); const wood = economies.france.wood, n = D.build({ x: X, y: Y - 110 }, { x: X, y: Y - 110 }, w), cost = wood - economies.france.wood; finish();
    const mid = (D.config.from + D.config.to) / 2, run = D.runs()[0];
    return { n, cost, again: D.plan({ x: X, y: Y - 110 }, { x: X, y: Y - 110 }).problem, runs: D.runs().length, closed: run.closed, inside: F.works().filter(s => s.type === 'fieldditch' && Math.abs(s.x - X) < 180 && Math.abs(s.y - Y) < 120).length,
      side: !!D.ditchAt(X, Y - 120 - mid), corner: !!D.ditchAt(X - 180 - mid, Y - 120 - mid), court: !!D.ditchAt(X, Y - 120 + mid), bridges: D.bridges().length, onBridge: !!D.ditchAt(D.bridges()[0].x, D.bridges()[0].y) };
  });
  expect(r.n).toBeGreaterThan(30); expect(r.cost).toBe(r.n * 5); expect(r.again).toBeTruthy();
  expect(r).toMatchObject({ runs: 1, closed: true, inside: 0, side: true, corner: true, court: false, bridges: 1, onBridge: false });
  expect(errors).toEqual([]);
});

test('it holds up a storm, horses most of all, and a breach fills it', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    F.buildWall({ x: X - 150, y: Y }, { x: X + 150, y: Y }, w); finish(); D.build({ x: X, y: Y - 20 }, { x: X, y: Y - 20 }, w); finish();
    const cross = (type, x, from, to) => { const u = createUnit('britain', type, x, Y + from); u.targetX = x; u.targetY = Y + to; u.morale = 100; const s = Math.sign(to - from), t = run(60, () => (u.y - Y - to) * s > -4); u.dead = true; return t; };
    const open = cross('infantry', X + 400, -70, -14), foot = cross('infantry', X + 30, -70, -14), horseOpen = cross('cavalry', X + 400, -70, -14), horse = cross('cavalry', X + 30, -70, -14);
    const s = F.works().find(q => q.type === 'fieldwall' && Math.abs(q.x - X - 15) < 16); F.batter(s, 9999); __RTS_DEBUG__.tick(.3);
    const breach = cross('infantry', s.x, -70, -14); const ditchHp = F.works().filter(q => q.type === 'fieldditch').every(q => q.hp === q.maxHp);
    F.repair(w); s.construction = 1; s.complete = true; s.hp = s.maxHp; __RTS_DEBUG__.tick(.3); return { open, foot, horseOpen, horse, breach, ditchHp, dugOut: !!D.ditchAt(s.x, Y - 35) };
  });
  expect(r.foot).toBeGreaterThan(r.open * 1.6); expect(r.horse).toBeGreaterThan(r.horseOpen * 2.5);
  expect(r.breach).toBeLessThan(r.open + 0.4); expect(r.ditchHp).toBe(true); expect(r.dugOut).toBe(true);
});

test('digging takes longer than building, and the peasants finish it', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const line = [{ x: X - 30, y: Y }, { x: X + 30, y: Y }], type = t => F.works().filter(s => s.type === t);
    w.push(createUnit('france', 'worker', X + 20, Y + 20)); F.buildWall(...line, w); const wall = run(60, () => type('fieldwall').every(s => s.complete));
    D.build({ x: X, y: Y - 20 }, { x: X, y: Y - 20 }, w); const n = type('fieldditch').length, ditch = run(90, () => type('fieldditch').every(s => s.complete)); return { wall, n, ditch };
  });
  expect(r.n).toBe(2); expect(r.ditch).toBeLessThan(60); expect(r.ditch).toBeGreaterThan(r.wall * 1.4);
});

test('own troops go out over the bridge and not through the ditch', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    square(); D.build({ x: X, y: Y - 110 }, { x: X, y: Y - 110 }, w); finish(); w[0].dead = true;
    const us = Array.from({ length: 24 }, (_, i) => createUnit('france', 'infantry', X - 80 + i % 12 * 14, Y - 10 + (i / 12 | 0) * 16)); us.push(createUnit('france', 'officer', X, Y + 40), createUnit('france', 'drummer', X + 14, Y + 40)); createRegiment('france', us); __RTS_DEBUG__.tick(.3);
    const go = (x, y) => { selectedUnits.clear(); us.forEach(u => selectedUnits.add(u)); issueMove(X + x, Y + y); selectedUnits.clear(); let wet = 0; const there = () => { for (const u of us) if (D.ditchAt(u.x, u.y)) wet++; const c = centroid(us); return Math.hypot(c.x - X - x, c.y - Y - y) < 45; }; const t = run(80, there); return { t, wet }; };
    return { out: go(0, -330), back: go(0, 0) };
  });
  expect(r.out.t).toBeLessThan(75); expect(r.back.t).toBeLessThan(75);
  expect(r.out.wet + r.back.wet).toBeLessThan(700);      // of some 12000 man-steps
});
