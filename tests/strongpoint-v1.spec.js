const { test, expect } = require('@playwright/test');
// A village house held as a strongpoint (strongpoint-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=strongpoint', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__STRONGPOINT_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true; aiMilitaryOrder = () => {}; elapsed = 700;
    window.P = __STRONGPOINT_V1__; window.H = P.houses.find(h => h.id === 'la-croix-v6-3');
    window.make = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + i % 12 * 14, y + (i / 12 | 0) * 16)); us.push(createUnit(side, 'officer', x, y + 40), createUnit(side, 'drummer', x + 14, y + 40)); return createRegiment(side, us); };
    window.men = r => regimentMembers(r).filter(u => !u.dead); window.choose = r => { selectedUnits.clear(); men(r).forEach(u => selectedUnits.add(u)); };
    window.run = (seconds, until) => { let t = 0; while (t < seconds && !until?.()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    window.fr = make('france', 34, H.x - 60, H.y - 220); choose(fr); issueMove(H.x + 5, H.y + 3);
  });
  return errors;
}

test('a regiment sent onto a house fills it, cuts loopholes, and comes out on another order', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const told = statusEl.textContent; run(60, () => P.state(H)?.cut >= 1); const room = P.slots(H, 0).length, within = P.inside(H), muskets = within.filter(u => u.type === 'infantry').length;
    const places = new Set(within.map(u => u.housePost.n + u.type)).size, close = within.every(u => P.houseAt(u.x, u.y) === H), apart = within.length, cut = P.state(H).cut, rest = men(fr).length - within.length;
    choose(fr); issueMove(H.x - 300, H.y - 100); run(1); const out = P.inside(H).length, stuck = men(fr).filter(u => __VILLAGE_NAVIGATION_V7__.resolveUnitPoint(u).corrected).length; run(25); const c = centroid(men(fr));
    return { told, room, muskets, places, close, apart, cut, rest, out, stuck, gone: Math.hypot(c.x - H.x, c.y - H.y) };
  });
  expect(r.told).toContain('de hoeve'); expect(r.muskets).toBe(r.room); expect(r.room).toBeLessThan(34); expect(r.places).toBe(r.apart);
  expect(r).toMatchObject({ close: true, cut: 1, out: 0, stuck: 0, rest: 34 - r.room }); expect(r.gone).toBeGreaterThan(150); expect(errors).toEqual([]);
});

test('walls and loopholes cover the men inside, who fire while the enemy is in the open', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    run(12); const u = P.inside(H).find(q => q.type === 'infantry'), free = createUnit('france', 'infantry', 3700, 2300), hurt = q => { q.hp = 100; q.morale = 100; applyDamage(q, 40, 0); return 100 - q.hp; };
    const open = hurt(free), early = hurt(u); run(40, () => P.state(H).cut >= 1); const late = hurt(u); men(fr).forEach(q => { q.hp = 100; q.morale = 100; });
    const br = make('britain', 24, H.x + 190, H.y + 60); orderGroupPathV06(br, H.x + 110, H.y + 30, 'line', Math.PI); run(60);
    return { open, early, late, holding: P.inside(H).length, before: men(br).filter(u => !u.routing && Math.hypot(u.x - H.x, u.y - H.y) < 170).length, fallen: 26 - units.filter(u => u.side === 'britain' && !u.dead && u.type !== 'worker').length };
  });
  expect(r.early).toBeLessThan(r.open * 0.7); expect(r.late).toBeLessThan(r.early); expect(r.fallen).toBeGreaterThan(2);
  // The attackers are driven off, or at least outnumbered by those who still hold the house.
  expect(r.holding).toBeGreaterThan(8); expect(r.before).toBeLessThan(r.holding);
});

test('guns shoot the house to a burning ruin: the men come out and nobody goes back in', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    run(60, () => P.state(H)?.cut >= 1); const x = H.x + 230, g = createUnit('britain', 'artillery', x, H.y + 10); createArtilleryBatteryV06('britain', g, [createUnit('britain', 'infantry', x + 20, H.y), createUnit('britain', 'infantry', x + 20, H.y + 14)]);
    run(40, () => { for (const u of men(fr)) { u.hp = 100; u.morale = 100; } g.hp = 500; return P.stats().shells > 0; }); const shelled = P.state(H).hp < P.config.hp;
    P.batter(H, 1000); run(1); const s = P.state(H), out = P.inside(H).length; choose(fr); issueMove(H.x, H.y); run(5);
    const burning = P.burning().length, again = P.inside(H).length, said = !!fr.housePost; resetGame(); return { shelled, ruin: s.ruin, out, burning, again, said, clean: P.held().size };
  });
  expect(r).toEqual({ shelled: true, ruin: true, out: 0, burning: 1, again: 0, said: false, clean: 0 }); expect(errors).toEqual([]);
});
