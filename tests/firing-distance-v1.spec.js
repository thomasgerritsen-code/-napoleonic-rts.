const { test, expect } = require('@playwright/test');

// Lines that march on each other halt where their muskets reach, and a battery fights as one.
test('marching lines halt within musket range and both sides fire', async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=1&licht=1&lab=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__ARMY_LAB_V1__, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    __ARMY_LAB_V1__.setAI(true); __ARMY_LAB_V1__.charge(); const shots = { france: 0, britain: 0 }, last = new Map();
    const guns = () => regiments.filter(q => q.side === 'britain' && q.kind === 'artillery' && !q.destroyed).map(q => centroid(regimentMembers(q))), start = guns();
    for (let i = 0; i < 200; i++) {
      RTS_SIM.step(.25);
      for (const u of units) if (u.type === 'infantry') { const was = last.get(u.id); if (was !== undefined && u.reload > was + .5) shots[u.side]++; last.set(u.id, u.reload); }
    }
    const foot = s => units.filter(u => !u.dead && u.side === s && u.type === 'infantry'); let gap = Infinity;
    for (const a of foot('france')) for (const b of foot('britain')) gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y));
    return { shots, gap, range: TYPES.infantry.range, away: Math.max(...guns().map((p, i) => p.x - start[i].x)) };
  });
  console.log('FIRING_DISTANCE', JSON.stringify(r));
  expect(r.gap).toBeLessThan(r.range); expect(r.shots.france).toBeGreaterThan(150); expect(r.shots.britain).toBeGreaterThan(100);
  expect(r.away).toBeLessThan(150);     // the British guns did not drive off home
  expect(errors).toEqual([]);
});
