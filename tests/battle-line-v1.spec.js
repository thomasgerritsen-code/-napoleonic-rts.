const { test, expect } = require('@playwright/test');
// Two regiments that meet stop in line at musket range, never walk through each other, hold
// for a real part of a minute, and the beaten one goes back to its own side in good order.
const open = async (page, human = true) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(human => { if (human) window.__NRTS_HUMAN_BRITAIN__ = true; let seed = 1815; Math.random = () => { seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646; }; }, human);
  await page.goto('/play.html?view=iso&gpu=off&test=battle-line');
  await page.waitForFunction(() => window.__BATTLE_LINE_V1__ && window.__NERVE_V1__ && window.__WOUNDED_WAYS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; units.length = regiments.length = 0;
    window.make = (side, x, y, facing, formation = 'line') => {
      const men = Array.from({ length: 36 }, () => createUnit(side, 'infantry', x, y)); men.push(createUnit(side, 'officer', x, y), createUnit(side, 'drummer', x, y));
      const reg = createRegiment(side, men); reg.facing = facing; arrangeRegiment(reg, x, y, formation); regimentMembers(reg).forEach(u => { u.x = u.targetX; u.y = u.targetY; }); return reg;
    };
    window.mid = reg => { const m = regimentMembers(reg).filter(u => !u.dead && !u.routing); return m.length ? centroid(m) : null; };
    window.run = (s, each) => { for (let i = 0; i < s * 10; i++) { __RTS_DEBUG__.tick(.1); each?.(i / 10); } };
  });
  return errors;
};

test('two regiments marching at each other deploy, halt at musket range and never pass through', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const X = 3700, Y = 2300, a = make('france', X - 330, Y, 0), b = make('britain', X + 200, Y, Math.PI, 'column');
    orderGroupPathV06(a, X + 260, Y, 'line', 0); orderGroupPathV06(b, X - 320, Y, 'column', Math.PI);
    let crossed = false, moved = 0, last = null, formation = null, brokeAt = null;
    run(45, t => {
      const p = mid(a), q = mid(b); if (!a.destroyed && !b.destroyed && p && q && p.x > q.x) crossed = true;
      if (t > 6 && t < 9 && p) { if (last) moved += Math.hypot(p.x - last.x, p.y - last.y); last = p; formation = b.formation; }
      if (brokeAt === null && [a, b].some(g => g.destroyed || ['broken', 'withdrawing'].includes(g.cohesionPhase))) brokeAt = t;
    });
    return { crossed, moved, formation, brokeAt, halts: __BATTLE_LINE_V1__.stats().halts };
  });
  console.log('BATTLE_LINE', JSON.stringify(r));
  expect(r.crossed).toBe(false); expect(r.moved).toBeLessThan(25); expect(r.formation).toBe('line'); expect(r.halts).toBeGreaterThan(1);
  expect(r.brokeAt === null || r.brokeAt > 10).toBe(true); expect(errors).toEqual([]);
});

test('courage follows the losses: fire from behind costs far more than from the front', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const lost = from => {
      const reg = make('france', 3700, 2300, 0), men = regimentMembers(reg), before = men.reduce((n, u) => n + u.morale, 0);
      const shooter = createUnit('britain', 'infantry', 3700 + from * 110, 2300);
      for (let i = 0; i < 6; i++) dealCombatDamage(combatSourceFor(shooter), men[i], 20, 10);
      const now = men.reduce((n, u) => n + u.morale, 0); for (const u of units) u.dead = true; units.length = regiments.length = 0; return (before - now) / men.length;
    };
    return { front: lost(1), rear: lost(-1) };
  });
  expect(r.front).toBeGreaterThan(0); expect(r.front).toBeLessThan(6); expect(r.rear).toBeGreaterThan(r.front * 2); expect(errors).toEqual([]);
});

test('the wounded make for the rear, each in his own way, and reach the tents alone', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const M = __MEDICS_V1__, W = __WOUNDED_WAYS_V1__, X = 3700, Y = 2300, list = [];
    for (let i = 0; i < 60; i++) { const u = createUnit('france', 'infantry', X + i % 10 * 16, Y + (i / 10 | 0) * 16); u.dead = true; const w = M.wound(u); list.push({ w, x: w.x, y: w.y }); }
    run(30);
    const far = {}; for (const { w, x, y } of list) far[w.way] = Math.max(far[w.way] || 0, Math.hypot(w.x - x, w.y - y));
    const near = M.wound(Object.assign(createUnit('france', 'infantry', X, Y + 260), { dead: true })); near.way = 'limp'; near.wayAt = elapsed;
    const h = createBuilding('france', 'hospital', X + 130, Y + 260, true); h.medTeams = []; run(25);
    return { far, arrived: W.stats().arrived, state: near.state };
  });
  console.log('WOUNDED', JSON.stringify(r));
  expect(Object.keys(r.far).sort()).toEqual(['drag', 'hop', 'knees', 'limp', 'still']);
  expect(r.far.limp).toBeGreaterThan(r.far.hop); expect(r.far.hop).toBeGreaterThan(r.far.knees); expect(r.far.knees).toBeGreaterThan(r.far.drag); expect(r.far.drag).toBeGreaterThan(20); expect(r.far.still).toBe(0);
  expect(r.arrived).toBeGreaterThan(0); expect(r.state).toBe('healing'); expect(errors).toEqual([]);
});

test("the computer's line in a fire fight does not turn its back to gather elsewhere", async ({ page }) => {
  const errors = await open(page, false);
  const r = await page.evaluate(() => {
    const X = 3700, Y = 2300; make('france', X - 90, Y - 110, 0); make('france', X - 90, Y + 110, 0);
    const lines = [make('britain', X + 110, Y - 110, Math.PI), make('britain', X + 110, Y + 110, Math.PI)]; let back = 0;
    const beaten = g => g.destroyed || ['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming'].includes(g.cohesionPhase);
    const faced = g => regiments.some(f => f.side === 'france' && !beaten(f) && regimentMembers(f).some(v => regimentMembers(g).some(u => Math.hypot(u.x - v.x, u.y - v.y) < 170)));
    let faces = 0; run(22, () => { for (const g of lines) if (!beaten(g) && faced(g) && ++faces && Math.cos(g.facing) > -.6) back++; });
    return { faces, back, stood: __BATTLE_LINE_V1__.stats().stoodFast };
  });
  console.log('STOOD', JSON.stringify(r));
  expect(r.faces).toBeGreaterThan(20); expect(r.back).toBe(0); expect(errors).toEqual([]);
});
