const { test, expect } = require('@playwright/test');

// Two regiments that halted to fire on one spot close off sideways until they stand beside each other;
// one in a trench stays where it is and the other makes room.
for (const dug of [false, true]) test(dug ? 'a regiment in a trench is not moved out of it' : 'two firing regiments come to stand side by side', async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=1&licht=1&lab=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__FIRE_LINE_V1__ && window.__ARMY_LAB_V1__, null, { timeout: 60000 });
  const r = await page.evaluate(dug => {
    __ARMY_LAB_V1__.setAI(false);
    for (const u of units) u.dead = true; for (const q of regiments) q.destroyed = true;
    const form = (side, x, y, facing) => {
      const men = Array.from({ length: 24 }, () => createUnit(side, 'infantry', x, y)), q = createRegiment(side, [...men, createUnit(side, 'officer', x, y), createUnit(side, 'drummer', x, y)]);
      q.facing = facing; orderGroupPathV06(q, x + Math.cos(facing) * 70, y, 'line', facing);
      for (const u of regimentMembers(q)) { const o = finalFormationOffsetsV063(q, 'line').get(u.id), c = Math.cos(facing), s = Math.sin(facing); u.x = x + o.ox * c - o.oy * s; u.y = y + o.ox * s + o.oy * c; u.hp = 1e6; }
      return q;
    };
    const A = form('france', 4900, 1700, 0), B = form('france', 4900, 1730, 0), E = [form('britain', 5110, 1600, Math.PI), form('britain', 5110, 1830, Math.PI)];
    if (dug) A.trenchClaim = { id: -1, at: elapsed };
    const mid = q => centroid(regimentMembers(q).filter(u => u.type === 'infantry'));
    const mixed = () => { const C = regimentMembers(B); return regimentMembers(A).filter(u => C.some(v => (u.x - v.x) ** 2 + (u.y - v.y) ** 2 < 225)).length; };
    const first = mixed(), a0 = A.marchV063.anchorY; let end = 0, fire = 0;
    for (let i = 0; i < 1000; i++) { RTS_SIM.step(.05); if (dug && A.trenchClaim) A.trenchClaim.at = elapsed; if (A.engagementV069?.mode === 'fire' && B.engagementV069?.mode === 'fire') fire++; if (i >= 800) end = Math.max(end, mixed()); }
    return { first, end, fire, moved: Math.abs((A.marchV063?.anchorY ?? a0) - a0), a: mid(A), b: mid(B), foe: E.map(q => mid(q).x | 0), stats: __FIRE_LINE_V1__.stats() };
  }, dug);
  console.log('FIRE_LINE', dug, JSON.stringify(r));
  expect(r.first).toBeGreaterThan(10); expect(r.fire).toBeGreaterThan(400);
  expect(r.end).toBeLessThan(5); expect(r.b.y - r.a.y).toBeGreaterThan(100);
  if (dug) expect(r.moved).toBeLessThan(1);
  expect(errors).toEqual([]);
});
