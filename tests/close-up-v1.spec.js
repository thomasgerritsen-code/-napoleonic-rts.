const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { let q = 23; Math.random = () => { q = q * 16807 % 2147483647; return (q - 1) / 2147483646; }; });
  await page.goto('/play.html?view=iso&test=1&licht=1&lab=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__FIRE_LINE_V1__ && window.__ARMY_LAB_V1__, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0; __ARMY_LAB_V1__.setAI(false);
    for (const u of units) u.dead = true; for (const q of regiments) q.destroyed = true;
    window.form = (side, x, y, facing, on = 70) => {
      const men = Array.from({ length: 24 }, () => createUnit(side, 'infantry', x, y)), q = createRegiment(side, [...men, createUnit(side, 'officer', x, y), createUnit(side, 'drummer', x, y)]);
      q.facing = facing; if (on) orderGroupPathV06(q, x + Math.cos(facing) * on, y, 'line', facing);
      for (const u of regimentMembers(q)) { const o = finalFormationOffsetsV063(q, 'line').get(u.id), c = Math.cos(facing), s = Math.sin(facing); u.x = x + o.ox * c - o.oy * s; u.y = y + o.ox * s + o.oy * c; u.hp = 1e6; if (!on) { u.targetX = u.x; u.targetY = u.y; } }
      return q;
    };
  });
  return errors;
}

// Regiments that meet askew halted because their middles were near enough, with nobody in range, and waited there for good.
test('two lines that meet askew walk up until they can fire; one told to hold its ground does not', async ({ page }) => {
  test.setTimeout(90000); const errors = await open(page);
  const run = hold => page.evaluate(hold => {
    for (const u of units) u.dead = true; for (const q of regiments) q.destroyed = true;
    const A = form('france', 4900, 1600, 0), B = form('britain', 5090, 1845, Math.PI), last = new Map(); let shots = 0, held = 0, gap = Infinity; A.defend = B.defend = hold;
    const at = { ...A.marchV063 };
    for (const q of [A, B]) q.engagementLockV070 = { enemyGroupId: q === A ? B.id : A.id, lockedAt: elapsed };
    for (let i = 0; i < 500; i++) {
      RTS_SIM.step(.05); if (A.engagementV069?.mode === 'fire') held++;
      if (i % 20 === 0) for (const a of regimentMembers(A)) for (const b of regimentMembers(B)) gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y));
      for (const u of units) if (!u.dead && u.type === 'infantry') { if (u.reload > (last.get(u.id) ?? 1e9) + .5) shots++; last.set(u.id, u.reload); }
    }
    return { shots, held, gap: Math.round(gap), closing: __FIRE_LINE_V1__.stats().closing, moved: Math.round(Math.hypot((A.marchV063?.anchorX ?? at.anchorX) - at.anchorX, (A.marchV063?.anchorY ?? at.anchorY) - at.anchorY)) };
  }, hold);
  const free = await run(false); console.log('CLOSE_UP', JSON.stringify(free));
  expect(free.closing).toBeGreaterThan(0); expect(free.shots).toBeGreaterThan(30); expect(free.gap).toBeGreaterThan(90); expect(free.gap).toBeLessThan(200);
  const before = free.closing, hold = await run(true); console.log('HOLD', JSON.stringify(hold)); expect(hold.closing).toBe(before);
  expect(errors).toEqual([]);
});

// The men took no step while an enemy was within musket range, and the order was then taken for carried out.
test('a regiment in a fire fight that is ordered away goes, and one ordered on fights on', async ({ page }) => {
  test.setTimeout(90000); const errors = await open(page);
  const run = (x, y) => page.evaluate(([x, y]) => {
    for (const u of units) u.dead = true; for (const q of regiments) q.destroyed = true;
    const B = form('britain', 5090, 1700, Math.PI), A = form('france', 4900, 1700, 0); for (let i = 0; i < 80; i++) RTS_SIM.step(.05);
    const mode = A.engagementV069?.mode, from = centroid(regimentMembers(A)); selectedUnits.clear(); regimentMembers(A).forEach(u => selectedUnits.add(u)); issueMove(x, y); selectedUnits.clear();
    const leaving = __BREAK_CONTACT_V1__.leaving(A); for (let i = 0; i < 300; i++) RTS_SIM.step(.05);
    const to = centroid(regimentMembers(A)); return { mode, leaving, dx: Math.round(to.x - from.x), dy: Math.round(to.y - from.y), men: regimentMembers(A).length, left: Math.round(Math.hypot(to.x - x, to.y - y)) };
  }, [x, y]);
  const back = await run(4500, 1700), aside = await run(4750, 2000), on = await run(5400, 1700); console.log('AWAY', JSON.stringify({ back, aside, on }));
  expect(back).toMatchObject({ mode: 'fire', leaving: true, men: 26 }); expect(back.dx).toBeLessThan(-250);
  expect(aside).toMatchObject({ mode: 'fire', leaving: true }); expect(aside.left).toBeLessThan(60);
  expect(on).toMatchObject({ mode: 'fire', leaving: false }); expect(on.dx).toBeLessThan(140); expect(errors).toEqual([]);
});
