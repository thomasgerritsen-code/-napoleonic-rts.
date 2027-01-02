const { test, expect } = require('@playwright/test');

// One order to several regiments: each its own place, together on the way.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; let s = 1815; Math.random = () => { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; });
  await page.goto('/play.html?view=iso&test=army&gpu=off&licht=1');
  await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__ARMY_ORDER_V1__ && window.__TROOPS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; TERRAIN_WOODS.length = 0;
    window.mk = (side, kind, n, x, y) => {
      if (kind === 'artillery') { const g = createUnit(side, 'artillery', x, y); return createArtilleryBatteryV06(side, g, [0, 1].map(i => createUnit(side, 'infantry', x - 14, y + 12 * i))); }
      const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, kind, x - (i % 2) * 16, y + ((i >> 1) - n / 4) * 14));
      const o = createUnit(side, 'officer', x - 30, y); if (kind === 'cavalry') { __TROOPS_V1__.applyTroop(o, 'mounted'); return createCavalryRegimentV06(side, [...us, o]); }
      return createRegiment(side, [...us, o, createUnit(side, 'drummer', x - 30, y + 14)]);
    };
    window.run = t => { for (let i = 0; i < t * 30; i++) update(1 / 30); };
    window.pick = regs => { selectedUnits.clear(); for (const r of regs) regimentMembers(r).forEach(u => selectedUnits.add(u)); };
    window.slot = r => { const s = __ARMY_ORDER_V1__.armies().map(a => a.slots.get(r.id)).find(Boolean); return { x: s.x, y: s.y }; };
    window.mid = r => centroid(regimentMembers(r).filter(u => !u.dead));
  });
  return errors;
}

test('several regiments march off together and stand beside each other, horse on the wings', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    // Chosen out of their order on the field: the places follow the field, not the choice.
    const c = mk('france', 'infantry', 24, 3300, 2500), a = mk('france', 'infantry', 36, 3300, 1800), b = mk('france', 'infantry', 24, 3300, 2150), h = mk('france', 'cavalry', 12, 3300, 2720), g = mk('france', 'artillery', 0, 3260, 1990);
    run(1); pick([c, h, a, g, b]); issueMove(4100, 2250);
    const goal = Object.fromEntries(Object.entries({ a, b, c, h, g }).map(([k, r]) => [k, { ...slot(r), w: __ARMY_ORDER_V1__.width(r) }]));
    const to = new Map([a, b, c, h, g].map(r => [r, slot(r)])); let lead = 0; for (let i = 0; i < 60; i++) { run(.25); if (mid(b).x < 3900) lead = Math.max(lead, mid(h).x - Math.max(mid(a).x, mid(b).x, mid(c).x)); }
    run(20);
    const foot = [a, b, c].map(r => { const ys = regimentMembers(r).filter(u => u.type === 'infantry').map(u => u.y); return [Math.min(...ys), Math.max(...ys)]; });
    return { goal, lead, foot, off: [a, b, c, h, g].map(r => Math.hypot(mid(r).x - to.get(r).x, mid(r).y - to.get(r).y)), alone: (pick([b]), issueMove(3900, 2250), __ARMY_ORDER_V1__.armies().every(q => !q.slots.has(b.id))) };
  });
  const { a, b, c, h, g } = r.goal;
  expect(a.y).toBeLessThan(b.y); expect(b.y).toBeLessThan(c.y);
  expect(b.y - a.y).toBeGreaterThan((a.w + b.w) / 2); expect(c.y - b.y).toBeGreaterThan((b.w + c.w) / 2);
  expect(h.y).toBeGreaterThan(c.y + c.w / 2); expect(h.x).toBeLessThan(c.x - 30);
  expect(g.y).toBeGreaterThan(a.y); expect(g.y).toBeLessThan(c.y);
  expect(r.lead).toBeLessThan(110);
  for (const d of r.off) expect(d).toBeLessThan(45);
  expect(r.foot[0][1]).toBeLessThan(r.foot[1][0]); expect(r.foot[1][1]).toBeLessThan(r.foot[2][0]);
  expect(r.alone).toBe(true);
  expect(errors).toEqual([]);
});

test('on an attack the guns stay back and the horse goes in once the lines are firing', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const own = [mk('france', 'infantry', 24, 3400, 2150), mk('france', 'infantry', 24, 3400, 2400), mk('france', 'cavalry', 12, 3380, 2620), mk('france', 'artillery', 0, 3360, 2275)];
    const foe = [mk('britain', 'infantry', 24, 4000, 2150), mk('britain', 'infantry', 24, 4000, 2400)]; for (const f of foe) for (const u of regimentMembers(f)) u.maxHp = u.hp = 4000;
    run(1); pick(own); issueMoveWithFacingV06(3830, 2275, 0);
    const back = slot(own[0]).x - slot(own[3]).x, S = __ARMY_ORDER_V1__.stats; let fired = null, charged = null;
    for (let i = 0; i < 200 && charged == null; i++) { run(.2); if (fired == null && own.slice(0, 2).some(r => r.engagementV069?.enemyGroupId)) fired = i * .2; if (S().charges) charged = i * .2; }
    return { back, fired, charged };
  });
  expect(r.back).toBeGreaterThan(80);
  expect(r.fired).not.toBeNull(); expect(r.charged).toBeGreaterThan(r.fired + 2);
  expect(errors).toEqual([]);
});

test('horse thrown back by horse rallies and rides at its order again, two times at most', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    aiMilitaryOrder = () => {};
    const A = mk('france', 'cavalry', 12, 3400, 2300), B = mk('britain', 'cavalry', 12, 3800, 2300), C = __BATTLE_COHESION_V1__; run(.6);
    orderGroupPathV06(A, 3800, 2300, 'line', 0);
    // The clash itself is left to chance elsewhere: here only what comes after being thrown back.
    const clash = () => { for (let i = 0; i < 400 && mid(A).x < 3620; i++) run(.1); for (const u of regimentMembers(A)) u.morale = 40; for (let i = 0; i < 150 && C.state(A).phase !== 'broken' && C.state(A).phase !== 'withdrawing'; i++) { run(.1); for (const u of regimentMembers(A)) u.morale = Math.min(u.morale, 40); } return C.state(A).phase; };
    const heal = () => { for (const u of [...regimentMembers(A), ...regimentMembers(B)]) u.hp = u.maxHp; };
    const out = { phases: [], rides: [] };
    for (let n = 0; n < 3; n++) { out.phases.push(clash()); heal(); for (let i = 0; i < 300 && C.state(A).phase !== 'ready'; i++) { run(.1); heal(); for (const u of regimentMembers(A)) u.morale = Math.max(u.morale, 62); } out.rides.push(C.stats().again); if (n < 2) out.goal = [Math.round(A.finalTarget.x), Math.round(A.finalTarget.y)]; }
    const at = mid(A); run(8); out.rest = Math.hypot(mid(A).x - at.x, mid(A).y - at.y) < 60; return out;
  });
  expect(errors).toEqual([]);
  expect(r.phases.every(p => ['broken', 'withdrawing'].includes(p))).toBe(true);
  expect(r).toMatchObject({ rides: [1, 2, 2], goal: [3800, 2300], rest: true });
});

test('horse against horse: a fight, not a flight at the first blow', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    aiMilitaryOrder = () => {};      // the enemy's commander would call his riders home after the first clash
    const A = mk('france', 'cavalry', 12, 3400, 2300), B = mk('britain', 'cavalry', 12, 3950, 2300); run(.6);
    orderGroupPathV06(A, 3950, 2300, 'line', 0); orderGroupPathV06(B, 3400, 2300, 'line', Math.PI);
    const alive = r => r.memberIds.filter(id => units.some(u => u.id === id && !u.dead)).length;
    let least = 26; for (let i = 0; i < 480 && !A.destroyed && !B.destroyed; i++) { run(.25); least = alive(A) + alive(B); }
    return { least, over: A.destroyed || B.destroyed };
  });
  expect(r.over).toBe(true); expect(r.least).toBeLessThan(23);
  expect(errors).toEqual([]);
});
