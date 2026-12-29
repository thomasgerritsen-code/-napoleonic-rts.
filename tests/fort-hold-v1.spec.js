const { test, expect } = require('@playwright/test');
// Holding a breach: the barricade and the regiments behind it (fort-hold-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-hold', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_HOLD_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.H = __FORT_HOLD_V1__; window.X = 3700; window.Y = 2300; Object.assign(economies.france, { wood: 5000, iron: 500 });
    window.w = [createUnit('france', 'worker', X, Y + 90), createUnit('france', 'worker', X + 20, Y + 90)];
    // A wall with its yard below it, and two pieces shot out of the middle.
    const c = [[-240, 0], [240, 0], [240, 330], [-240, 330]].map(([x, y]) => ({ x: X + x, y: Y + y })); for (let i = 0; i < 4; i++) F.buildWall(c[i], c[(i + 1) % 4], w);
    for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } for (const u of w) { u.task = null; u.buildingTarget = null; u.fieldworker = false; u.targetX = u.x; u.targetY = u.y; }
    window.gap = F.works().filter(s => Math.abs(s.y - Y) < 2 && Math.abs(s.x - X) < 31); window.shoot = () => gap.forEach(s => F.batter(s, 1e4)); shoot();
    window.make = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + i % 10 * 14, y + (i / 10 | 0) * 16)); us.push(createUnit(side, 'officer', x, y + 40), createUnit(side, 'drummer', x + 14, y + 40)); return createRegiment(side, us); };
    window.run = (max, done) => { let t = 0; while (t < max && !done?.()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    window.pickRegs = (...regs) => { selectedUnits.clear(); for (const r of regs) for (const u of regimentMembers(r)) selectedUnits.add(u); };
    window.at = r => { const c = centroid(regimentMembers(r).filter(u => !u.dead)); return [Math.round(c.x - X), Math.round(c.y - Y)]; };
  });
  return errors;
}

test('peasants bar a breach: it slows the enemy, covers the men behind it, and gives way to the mended wall', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const cross = side => { const u = createUnit(side, 'infantry', X, Y - 60); u.targetX = X; u.targetY = Y + 70; u.morale = 100; const t = run(60, () => u.y > Y + 60); u.dead = true; return t; };
    const loss = () => { const v = createUnit('france', 'infantry', X, Y + 30); v.hp = v.maxHp = 1000; projectiles.length = 0; projectiles.push({ x: X, y: Y + 24, target: v, artillery: false, dead: false }); applyDamage(v, 100, 0); projectiles.length = 0; v.dead = true; return 1000 - v.hp; };
    const pieces = gap.length, free = cross('britain'), bare = loss(), away = H.build({ x: X + 400, y: Y - 200 }, w), wood = economies.france.wood, n = H.build({ x: X, y: Y }, w), cost = wood - economies.france.wood, again = H.build({ x: X, y: Y }, w);
    const t = run(60, () => H.parts().every(s => s.complete)); w.forEach(u => { u.x = X + 150; u.y = Y + 200; u.targetX = u.x; u.targetY = u.y; });
    const out = { pieces, free, bare, away, n, cost, again, t, foe: cross('britain'), cover: loss(), outer: H.parts().map(s => s.outer) };
    F.repair(w); run(90, () => gap.every(s => s.complete && !s.ruin)); run(1); return { ...out, left: H.parts().length, shut: gap.every(F.stands) };
  });
  expect(r).toMatchObject({ pieces: 2, away: 0, n: 2, cost: 16, again: 0, bare: 100, cover: 60, outer: [-1, -1], left: 0, shut: true });
  expect(r.t).toBeLessThan(40); expect(r.foe).toBeGreaterThan(r.free * 1.25);
  expect(errors).toEqual([]);
});

test('one tap posts a regiment behind the breach, which bars it, and a reserve that takes its place', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const a = make('france', 24, X - 60, Y + 130), b = make('france', 24, X - 60, Y + 230); pickRegs(a, b);
    issueMove(X + 5, Y + 4); const held = H.holds()[0]?.regs.slice(); run(60, () => H.parts().length && H.parts().every(s => s.complete));
    const out = { ids: [a.id, b.id], held, into: H.holds()[0].into, front: at(a), back: at(b), parts: H.parts().map(s => [s.complete, s.rough, s.maxHp]) };
    // The first regiment has suffered: the reserve comes up.
    regimentMembers(a).filter(u => u.type === 'infantry').slice(0, 15).forEach(u => { u.dead = true; }); run(25); out.after = H.holds()[0].regs.slice(); out.now = at(b); out.relieved = H.stats().relieved;
    // Another order ends it for him.
    pickRegs(b); issueMove(X + 120, Y + 250); run(1); out.left = H.holds()[0].regs; return out;
  });
  expect(r.held).toEqual(r.ids); expect(r.into.y).toBeCloseTo(1, 1);
  expect(r.front[1]).toBeGreaterThan(20); expect(r.front[1]).toBeLessThan(90); expect(r.back[1]).toBeGreaterThan(r.front[1] + 50);
  expect(r.parts).toEqual([[true, true, 102], [true, true, 102]]);
  expect(r.after).toEqual([r.ids[1], r.ids[0]]); expect(r.relieved).toBe(1); expect(r.now[1]).toBeLessThan(90); expect(r.left).toEqual([r.ids[0]]);
  expect(errors).toEqual([]);
});

test('a held breach costs the stormers more than an open one, but they clear it', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    H.build({ x: X, y: Y }, w); for (const s of H.parts()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } run(.5);
    const us = Array.from({ length: 16 }, (_, i) => { const u = createUnit('britain', 'infantry', X - 24 + i % 8 * 7, Y - 40 - (i / 8 | 0) * 14); u.targetX = u.x; u.targetY = Y + 160; return u; });
    const t = run(40, () => us.every(u => u.y > Y + 60)); return { t, inside: us.filter(u => u.y > Y + 60).length, hp: H.parts().map(s => s.hp / s.maxHp) };
  });
  expect(r.inside).toBe(16); expect(Math.min(...r.hp)).toBeLessThan(0.75);
});

test('the buttons: peasants get the barricade, infantry near a breach the order to hold it', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { selectedUnits.clear(); w.forEach(u => selectedUnits.add(u)); actionSignature = ''; updateHud(true); });
  await expect(page.locator('[data-action="build-fieldbarricade"]')).toBeEnabled();
  const ids = await page.evaluate(() => { const a = make('france', 20, X - 60, Y + 130); pickRegs(a); actionSignature = ''; updateHud(true); return [a.id]; });
  await expect(page.locator('[data-action="fort-hold"]')).toHaveCount(1);
  await page.evaluate(() => document.querySelector('[data-action="fort-hold"]').click());
  expect(await page.evaluate(() => H.holds()[0].regs)).toEqual(ids);
  await page.evaluate(() => { for (const s of gap) { s.ruin = false; s.complete = true; s.construction = 1; s.hp = s.maxHp; } run(1.5); actionSignature = ''; updateHud(true); });
  expect(await page.evaluate(() => H.holds().length)).toBe(0);
  await expect(page.locator('[data-action="fort-hold"]')).toHaveCount(0);
});
