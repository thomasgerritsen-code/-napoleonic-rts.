const { test, expect } = require('@playwright/test');
// Idle regiments help a neighbour in a fight; an order to hold goes before (come-to-aid-v1).
async function open(page) {
  await page.addInitScript(() => { let s = 7; Math.random = () => { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; });
  await page.goto('/play.html?view=iso&test=aid', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__COME_TO_AID_V1__ && window.__TERRITORIES__?.state()?.points?.length === 3, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const n of ['aiMilitaryOrder', 'aiCommanderMilitaryOrderV1', 'aiOrderReg']) if (typeof window[n] === 'function') window[n] = () => false;
    for (const u of units) u.dead = true; TERRAIN_WOODS.length = 0;
    window.foot = (side, x, y) => { const d = side === 'france' ? -1 : 1, us = [];
      for (let i = 0; i < 24; i++) us.push(createUnit(side, 'infantry', x + d * (i / 12 | 0) * 15, y + (i % 12 - 6) * 13));
      const r = createRegiment(side, [...us, createUnit(side, 'officer', x + d * 30, y), createUnit(side, 'drummer', x + d * 30, y + 14)]); r.facing = side === 'france' ? 0 : Math.PI; return r; };
    window.horse = (side, x, y) => { const us = []; for (let i = 0; i < 12; i++) us.push(createUnit(side, 'cavalry', x + (i / 6 | 0) * 22, y + (i % 6 - 3) * 18));
      const o = createUnit(side, 'officer', x - 25, y); __TROOPS_V1__.applyTroop(o, 'mounted'); return createCavalryRegimentV06(side, [...us, o]); };
    window.run = s => { for (let i = 0; i < s * 30; i++) update(1 / 30); }; window.at = r => centroid(regimentMembers(r).filter(u => !u.dead));
  });
}
test('idle horse rides at enemy riders among a neighbour; halted horse stays where it is', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const line = foot('france', 3700, 2300), near = horse('france', 3480, 2200), held = horse('france', 3480, 2420);
    selectedUnits.clear(); regimentMembers(held).forEach(u => selectedUnits.add(u)); haltSelectedRegiments(); selectedUnits.clear();
    const from = at(near), stay = at(held); horse('britain', 3790, 2300);
    let most = 0, moved = 0; for (let i = 0; i < 16; i++) { run(.5); if (!near.destroyed) most = Math.max(most, Math.hypot(at(near).x - from.x, at(near).y - from.y)); if (!held.destroyed) moved = Math.max(moved, Math.hypot(at(held).x - stay.x, at(held).y - stay.y)); }
    return { rode: __COME_TO_AID_V1__.stats().rode, most, moved, line: !line.destroyed };
  });
  expect(r.rode).toBe(1); expect(r.most).toBeGreaterThan(100); expect(r.moved).toBeLessThan(45);
});
test('horse before the front of a firing line, or facing a square, does not charge by itself', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    foot('france', 3700, 2300); horse('france', 3480, 2300); const foe = foot('britain', 3840, 2300); run(8); const front = __COME_TO_AID_V1__.stats().rode;
    foe.formation = 'square'; run(4); return { front, square: __COME_TO_AID_V1__.stats().rode };
  });
  expect(r).toEqual({ front: 0, square: 0 });
});
test('an idle regiment 500 away comes to help; one told to defend does not', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    foot('france', 3700, 2300); foot('britain', 3840, 2300); const idle = foot('france', 3700, 1800), keep = foot('france', 3700, 2800); keep.defend = true;
    const a = at(idle); run(4); const b = at(keep); run(9); return { came: at(idle).y - a.y, kept: Math.hypot(at(keep).x - b.x, at(keep).y - b.y) };
  });
  expect(r.came).toBeGreaterThan(120); expect(r.kept).toBeLessThan(20);
});
test('two helpers make the line longer, one on each wing, and do not walk into their neighbour', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const line = foot('france', 3700, 2300); foot('britain', 3860, 2300); const a = foot('france', 3460, 2240), b = foot('france', 3460, 2360);
    run(14); const c = at(line); return { sent: __COME_TO_AID_V1__.stats().sent, north: at(a).y - c.y, south: at(b).y - c.y, ahead: Math.max(at(a).x, at(b).x) - c.x };
  });
  expect(r.sent).toBe(2); expect(r.north).toBeLessThan(-85); expect(r.south).toBeGreaterThan(85); expect(r.ahead).toBeLessThan(70);
});
