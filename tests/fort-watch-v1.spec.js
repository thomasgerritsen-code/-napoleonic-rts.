const { test, expect } = require('@playwright/test');
// A fortress behaves as one: walls hold regiments, the garrison mans them by itself, height counts.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&gpu=off&test=fort-watch'); await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__FORT_WATCH_V1__, null, { timeout: 60_000 });
  await page.evaluate(() => {
    const V = __FORTRESS_V1__; let s = null;
    for (let y = 1100; y < 4200 && !s; y += 100) for (let x = 2600; x < 6500; x += 100) { const q = V.plan({ x, y }, { x, y }); if (!q.problem || /grondstof/.test(q.problem)) { s = { x: q.x, y: q.y }; break; } }
    window.SPOT = s; V.raise('france', s.x, s.y, true);
    window.mk = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + (i % 6) * 15, y + (i / 6 | 0) * 15)); return createRegiment(side, [...us, createUnit(side, 'officer', x - 15, y), createUnit(side, 'drummer', x - 15, y + 15)]); };
    window.run = (sec, stop) => { for (let t = 0; t < sec; t += .1) { __RTS_DEBUG__.tick(.1); if (stop?.()) return t; } return null; }; window.men = r => regimentMembers(r).filter(u => !u.dead);
    window.inside = u => __FORTRESS_V1__.inward(u.x - SPOT.x, u.y - SPOT.y) > 0; run(1);
  });
  return errors;
}
test('its own regiment leaves the fortress by the gate, however far round that is', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const reg = mk('france', 18, SPOT.x + 60, SPOT.y + 60), us = men(reg); selectedUnits.clear(); selectWholeRegiment(reg); issueMove(SPOT.x, SPOT.y - 900);
    let gate = 0, wall = 0; for (let t = 0; t < 70; t += .1) { const was = us.map(inside); __RTS_DEBUG__.tick(.1); us.forEach((u, i) => { if (was[i] !== inside(u)) Math.abs(u.x - SPOT.x) < 40 && u.y > SPOT.y + 300 ? gate++ : wall++; }); }
    return { gate, wall, there: us.filter(u => u.y < SPOT.y - 500).length, all: us.length };
  });
  expect(r.wall).toBe(0); expect(r.gate).toBeGreaterThanOrEqual(r.all); expect(r.there).toBeGreaterThanOrEqual(r.all - 2); expect(errors).toEqual([]);
});
test('at the alarm the garrison mans the walls, and stands down when the enemy has gone', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const a = mk('france', 18, SPOT.x - 60, SPOT.y + 40), b = mk('france', 18, SPOT.x + 80, SPOT.y + 40); run(4); const calm = [a, b].filter(q => q.fortPost).length, was = centroid(men(a));
    const foe = mk('britain', 18, SPOT.x, SPOT.y - 640); run(3); const alarm = [a, b].filter(q => q.fortPost).length;
    selectedUnits.clear(); selectWholeRegiment(b); issueMove(SPOT.x + 80, SPOT.y + 60); run(4); const mine = !b.fortPost;
    run(30, () => men(a).filter(u => __FORT_POSTS_V1__.deckAt(u.x, u.y)).length > 14); const up = men(a).filter(u => __FORT_POSTS_V1__.deckAt(u.x, u.y)).length;
    selectedUnits.clear(); selectWholeRegiment(a); updateHud(true); const card = document.querySelector('#troopCard')?.textContent || '';
    for (const u of men(foe)) u.dead = true; run(45, () => !a.fortPost && !a.path); const c = centroid(men(a));
    return { calm, alarm, mine, up, card, back: Math.hypot(c.x - was.x, c.y - was.y), post: !!a.fortPost };
  });
  expect(r.calm).toBe(0); expect(r.alarm).toBe(2); expect(r.mine).toBe(true); expect(r.up).toBeGreaterThan(14); expect(r.card).toContain('Op de wal');
  expect(r.post).toBe(false); expect(r.back).toBeLessThan(60); expect(errors).toEqual([]);
});
test('an enemy regiment is held by the wall until its ladders stand', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const foe = mk('britain', 24, SPOT.x - 40, SPOT.y - 620); orderGroupPathV06(foe, SPOT.x, SPOT.y - 60, 'line', Math.PI / 2);
    let early = 0; const S = __FORT_STORM_V1__, t = run(80, () => { if (!S.stats().ladders) early = Math.max(early, men(foe).filter(u => __FORTRESS_V1__.inward(u.x - SPOT.x, u.y - SPOT.y) > 40).length); return men(foe).filter(u => u.y > SPOT.y - 230).length > 15; });
    return { early, t, held: __FIELDWORKS_V1__.stats().held || 0, ladders: S.stats().ladders };
  });
  expect(r.early).toBe(0); expect(r.held).toBeGreaterThan(20); expect(r.ladders).toBeGreaterThan(0); expect(r.t).not.toBeNull(); expect(errors).toEqual([]);
});
test('from the rampart the muskets reach farther: an enemy line at its own range is hit and cannot answer', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const a = mk('france', 18, SPOT.x, SPOT.y - 120); run(1);
    const wall = __FORT_POSTS_V1__.decks().filter(d => d.type === 'fieldwalk').sort((p, q) => p.y - q.y)[0]; selectedUnits.clear(); selectWholeRegiment(a); issueMove(wall.x, wall.y); run(45, () => men(a).filter(u => __FORT_REACH_V1__.factor(u) > 1).length > 12); run(6);
    const up = men(a).filter(u => u.type === 'infantry' && __FORT_REACH_V1__.factor(u) > 1), top = Math.min(...up.map(u => u.y)), mid = up.reduce((s, u) => s + u.x, 0) / up.length;
    const foe = mk('britain', 18, mid - 40, top - 260); for (const u of men(foe)) { u.targetX = u.x; u.targetY = u.y; u.hp = 1000; u.morale = 100; } foe.facing = Math.PI / 2;
    orderGroupPathV06 = (base => (reg, ...rest) => reg === foe ? false : base(reg, ...rest))(orderGroupPathV06);   // the commander would send it on
    updateUnit = (base => (u, dt) => { if (u.side === 'britain') { u.targetX = u.x; u.targetY = u.y; u.morale = 100; } return base(u, dt); })(updateUnit);
    const before = __RANK_VOLLEY_V1__.stats().shots, own = up.reduce((s, u) => s + u.hp, 0); run(12);
    return { up: up.length, factor: __FORT_REACH_V1__.factor(up[0]), down: __FORT_REACH_V1__.factor(foe && men(foe)[0]), hurt: men(foe).reduce((s, u) => s + 1000 - u.hp, 0), own: own - up.reduce((s, u) => s + u.hp, 0), shots: __RANK_VOLLEY_V1__.stats().shots - before, range: TYPES.infantry.range };
  });
  expect(r).toMatchObject({ factor: 1.5, down: 1, own: 0, range: 200 }); expect(r.up).toBeGreaterThan(12); expect(r.hurt).toBeGreaterThan(40); expect(r.shots).toBeGreaterThan(8); expect(errors).toEqual([]);
});
