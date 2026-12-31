const { test, expect } = require('@playwright/test');
// The British commander holds village houses: outposts and rearguards (outposts-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=outposts', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__OUTPOSTS_V1__ && window.__HOUSEHOLD_V1__, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; aiDevelop = () => {}; elapsed = 210;
    window.O = __OUTPOSTS_V1__; window.P = __STRONGPOINT_V1__; window.tc = side => buildings.find(b => b.side === side && b.type === 'towncenter');
    window.make = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + i % 8 * 14, y + (i / 8 | 0) * 16)); us.push(createUnit(side, 'officer', x, y + 50), createUnit(side, 'drummer', x + 14, y + 50)); return createRegiment(side, us); };
    window.men = r => regimentMembers(r).filter(u => !u.dead);
    window.run = (seconds, until) => { let t = 0; while (t < seconds && !until?.()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    window.command = (state, before) => { AI_COMMANDER_V1.state = before || state; const choose = aiChooseState; aiChooseState = () => AI_COMMANDER_V1.state; aiMilitaryOrder(); AI_COMMANDER_V1.state = state; aiMilitaryOrder(); aiChooseState = choose; };
  });
  return errors;
}

test('with a regiment to spare the British hold a house on the road, and the others attack without it', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const B = tc('britain'), regs = [0, 1, 2].map(i => make('britain', 24, B.x - 500, B.y - 410 + i * 160)); command('DEFEND'); const kept = O.posts().length;
    regs.push(make('britain', 24, B.x - 500, B.y + 70)); command('DEFEND'); const post = O.posts()[0], h = post.house, counted = aiRegs().length;
    const took = run(90, () => P.inside(h).filter(u => u.type === 'infantry').length > 8), F = tc('france'), round = Math.hypot(h.x - B.x, h.y - B.y) + Math.hypot(h.x - F.x, h.y - F.y) - Math.hypot(B.x - F.x, B.y - F.y);
    aiMilitaryOrder(); run(4); const stays = P.inside(h).length;
    // The guns nearly bring it down: they come out before it falls.
    P.batter(h, P.config.hp * .75); command('DEFEND'); run(1);
    return { kept, posts: 1, counted, took, stays, round, near: Math.hypot(h.x - B.x, h.y - B.y), out: P.inside(h).length, ruin: P.state(h).ruin, back: aiRegs().length, again: O.posts().some(q => q.house === h) };
  });
  expect(r.kept).toBe(0); expect(r.counted).toBe(3); expect(r.took).toBeLessThan(88); expect(r.stays).toBeGreaterThan(8); expect(r.round).toBeLessThan(900); expect(r.near).toBeGreaterThan(850);
  expect(r).toMatchObject({ out: 0, ruin: false, again: false }); expect(errors).toEqual([]);
});

test('a broken-off wave leaves a rearguard in a house, which follows when it is quiet', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const h = P.houses.find(q => q.id === 'la-croix-v6-3'), a = make('britain', 24, h.x + 120, h.y + 130); make('britain', 24, h.x + 500, h.y + 200);
    const fr = make('france', 24, h.x - 800, h.y); command('REGROUP', 'ATTACK'); const post = O.posts()[0]; const t = run(60, () => P.inside(post.house).length > 6), within = P.inside(post.house).length;
    for (const u of men(fr)) u.dead = true; const gone = run(60, () => { AI_COMMANDER_V1.state = 'REGROUP'; return !O.posts().length; }); run(2);
    return { kind: post.kind, mine: post.reg === a, t, within, gone, left: P.inside(post.house).length, stats: O.stats() };
  });
  expect(r.kind).toBe('rear'); expect(r.t).toBeLessThan(58); expect(r.within).toBeGreaterThan(6); expect(r.gone).toBeLessThan(58); expect(r.left).toBe(0); expect(r.stats.rearguards).toBe(1); expect(errors).toEqual([]);
});

test('no outposts while the headquarters is in danger, against a fort, or for a human Britain', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const B = tc('britain'); for (let i = 0; i < 4; i++) make('britain', 24, B.x - 500, B.y - 250 + i * 160);
    window.__NRTS_HUMAN_BRITAIN__ = true; command('DEFEND'); const human = O.posts().length; window.__NRTS_HUMAN_BRITAIN__ = false;
    const foe = make('france', 12, B.x - 450, B.y - 350); command('DEFEND'); const danger = O.posts().length; for (const u of men(foe)) u.dead = true;
    command('DEFEND'); const calm = O.posts().length; __FORTRESS_V1__.raise('france', 4900, 2350, true); command('DEFEND'); const fort = O.posts().length; resetGame(); return { human, danger, calm, fort, reset: O.posts().length };
  });
  expect(r).toEqual({ human: 0, danger: 0, calm: 1, fort: 0, reset: 0 }); expect(errors).toEqual([]);
});

test('with a fight coming on one regiment takes the house beside it, the others go on', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const h = P.houses.find(q => q.id === 'la-croix-v6-3'), regs = [0, 1].map(i => make('britain', 24, h.x + 150 + i * 160, h.y + 60 + i * 60)), fr = make('france', 24, h.x - 420, h.y); aiOrderReg = () => {};
    command('ATTACK'); const two = O.posts().length; regs.push(make('britain', 24, h.x + 420, h.y + 200)); elapsed += 30; command('ATTACK'); const post = O.posts()[0], t = run(60, () => P.inside(post.house).filter(u => u.type === 'infantry').length > 6);
    const out = { two, kind: post.kind, near: regs.includes(post.reg) && Math.hypot(post.house.x - h.x, post.house.y - h.y) < 400, t, others: aiRegs().length }; elapsed += 30; command('ATTACK'); out.one = O.posts().length;
    for (const u of men(fr)) u.dead = true; out.gone = run(60, () => { AI_COMMANDER_V1.state = 'ATTACK'; return !O.posts().length; }); return out;
  });
  expect(r).toMatchObject({ two: 0, kind: 'fight', near: true, others: 2, one: 1 }); expect(r.t).toBeLessThan(58); expect(r.gone).toBeLessThan(58); expect(errors).toEqual([]);
});
