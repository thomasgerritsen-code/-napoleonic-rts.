'use strict';
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; let q = 23; Math.random = () => { q = q * 16807 % 2147483647; return (q - 1) / 2147483646; }; });
  await page.goto('/play.html?view=iso&gpu=off&licht=1&test=linie');
  await page.waitForFunction(() => window.__STEADY_LINE_V1__ && window.__COME_TO_AID_V1__ && window.__TERRITORIES__?.state()?.points?.length === 3, null, { timeout: 60000 });
  await page.evaluate(() => {
    for (const n of ['aiMilitaryOrder', 'aiCommanderMilitaryOrderV1', 'aiOrderReg']) if (typeof window[n] === 'function') window[n] = () => false;
    for (const u of units) u.dead = true; units.length = regiments.length = 0; TERRAIN_WOODS.length = 0;
    window.make = (side, x, y, facing, n = 24) => {
      const men = Array.from({ length: n }, () => createUnit(side, 'infantry', x, y)); men.push(createUnit(side, 'officer', x, y), createUnit(side, 'drummer', x, y));
      const reg = createRegiment(side, men); reg.facing = facing; arrangeRegiment(reg, x, y, 'line'); regimentMembers(reg).forEach(u => { u.x = u.targetX; u.y = u.targetY; }); return reg;
    };
    window.run = s => { for (let i = 0; i < s * 20; i++) update(.05); };
  });
  return errors;
}

test('the men of a full regiment stay in the ranks, and without officer and drummer it still steps back in order', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const reg = make('france', 3700, 2300, 0), men = regimentMembers(reg), loose = createUnit('france', 'infantry', 3700, 2900);
    men[3].morale = 5; loose.morale = 5; make('britain', 3700, 2480, 0); run(.1); const kept = !men[3].routing, ran = loose.routing;
    for (const u of men) if (u.type !== 'infantry') u.dead = true; for (const u of men) u.morale = 45;
    let phase = null; for (let i = 0; i < 60 && !phase; i++) { run(.1); if (['broken', 'withdrawing'].includes(reg.cohesionPhase)) phase = reg.cohesionPhase; }
    return { kept, ran, phase, gone: reg.destroyed };
  });
  expect(r.kept).toBe(true); expect(r.ran).toBe(true); expect(r.gone).toBe(false); expect(r.phase).not.toBeNull(); expect(errors).toEqual([]);
});

test('a line in a fire fight keeps its front between two enemies', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const reg = make('france', 3600, 2300, 0); make('britain', 3860, 2210, Math.PI); make('britain', 3860, 2400, Math.PI); orderGroupPathV06(reg, 3720, 2300, 'line', 0);
    let turned = 0, last = null; let fought = 0; for (let i = 0; i < 500; i++) { update(.05); if (reg.destroyed || reg.cohesionPhase === 'broken') break; fought++; if (i > 160) { if (last !== null) turned += Math.abs(Math.atan2(Math.sin(reg.facing - last), Math.cos(reg.facing - last))); last = reg.facing; } }
    return { fought, turned, wheels: __STEADY_LINE_V1__.stats().wheels };
  });
  expect(r.fought).toBeGreaterThan(300); expect(r.turned).toBeLessThan(1.6); expect(r.wheels).toBeLessThan(2);
});

test('an order past or behind it never takes a firing line through the enemy', async ({ page }) => {
  await open(page);
  const go = (x, y) => page.evaluate(([x, y]) => {
    for (const u of units) u.dead = true; units.length = regiments.length = 0;
    const foe = make('france', 3600, 2300, 0), reg = make('britain', 3790, 2300, Math.PI); orderGroupPathV06(reg, 3600, 2300, 'line', Math.PI); run(1.5);
    const from = centroid(regimentMembers(reg)).x; orderGroupPathV06(reg, x, y, 'line', Math.PI);
    let least = Infinity; for (let i = 0; i < 200 && !reg.destroyed && !foe.destroyed; i++) { update(.05); if (!reg.cohesionPhase || reg.cohesionPhase === 'steady') least = Math.min(least, centroid(regimentMembers(reg)).x); }
    return { from, least, to: centroid(regimentMembers(reg)).x };
  }, [x, y]);
  const aside = await go(3830, 2420), back = await go(4300, 2300);
  expect(aside.from - aside.least).toBeLessThan(60); expect(aside.least).toBeGreaterThan(3660);
  expect(back.from - back.least).toBeLessThan(30); expect(back.to).toBeGreaterThan(back.from + 100);
});

test('an idle regiment helps its neighbour; one that defends or was told to halt stays', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => [null, 'defend', 'halt'].map((how, k) => {
    for (const u of units) u.dead = true; units.length = regiments.length = 0;
    const friend = make('france', 3700, 2200, 0), idle = make('france', 3560, 2520, 0); make('britain', 3860, 2200, Math.PI); orderGroupPathV06(friend, 3720, 2200, 'line', 0);
    if (how === 'defend') idle.defend = true; if (how === 'halt') { selectedUnits.clear(); regimentMembers(idle).forEach(u => selectedUnits.add(u)); haltSelectedRegiments(); }
    const a = centroid(regimentMembers(idle)); run(14); const b = centroid(regimentMembers(idle)); return Math.round(Math.hypot(a.x - b.x, a.y - b.y));
  }));
  expect(r[0]).toBeGreaterThan(80); expect(r[1]).toBeLessThan(20); expect(r[2]).toBeLessThan(20);
});

test('a standing regiment turns to the enemy who fires at its flank', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => { const reg = make('france', 3700, 2300, 0), foe = make('britain', 3700, 2600, -Math.PI / 2); reg.defend = true; orderGroupPathV06(foe, 3700, 2470, 'line', -Math.PI / 2); run(12); const c = centroid(regimentMembers(reg)); return { facing: reg.facing, moved: Math.hypot(c.x - 3700, c.y - 2300) }; });
  expect(Math.abs(r.facing - Math.PI / 2)).toBeLessThan(.5); expect(r.moved).toBeLessThan(60);
});

test('the computer pays for its elite like the player', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    window.__NRTS_HUMAN_BRITAIN__ = false; const rnd = Math.random; Math.random = () => .01; const out = [];
    for (const leather of [5, 500]) { Object.assign(economies.britain, { food: 5000, wood: 5000, bread: 5000, steel: 500, leather }); const reg = make('britain', 6000, 2300, Math.PI, 18); out.push({ troop: reg.troop, paid: leather - economies.britain.leather }); }
    Math.random = rnd; return out;
  });
  expect(r[0]).toEqual({ troop: null, paid: 0 }); expect(r[1].troop).toBe('grenadier'); expect(r[1].paid).toBe(18);
});

// At the edge of musket range a regiment used to lose its enemy and find him again with every step: some
// 540 times in this fight, each time with the line swinging to him and back.
test('regiments keep the enemy they are fighting', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/play.html?view=iso&test=1&licht=1&lab=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__STEADY_LINE_V1__ && window.__ARMY_LAB_V1__, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    __ARMY_LAB_V1__.setAI(false); __ARMY_LAB_V1__.charge(); const was = new Map(); let changes = 0, met = 0;
    for (let i = 0; i < 1200; i++) {
      RTS_SIM.step(.05);
      for (const q of regiments) {
        if (q.destroyed || groupKindV06(q) !== 'infantry') continue;
        const e = q.engagementV069?.enemyGroupId || 0; if (e) met++; if (was.has(q.id) && was.get(q.id) !== e) changes++; was.set(q.id, e);
      }
    }
    return { changes, met, kept: __STEADY_LINE_V1__.stats().kept, dead: units.filter(u => u.dead).length };
  });
  console.log('KEEP_CONTACT', JSON.stringify(r));
  expect(r.met).toBeGreaterThan(4000); expect(r.kept).toBeGreaterThan(0);
  expect(r.changes).toBeLessThan(160);
});
