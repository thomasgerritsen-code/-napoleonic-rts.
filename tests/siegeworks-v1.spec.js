const { test, expect } = require('@playwright/test');
// What the British dig before a walled enemy (siegeworks-v1).
async function open(page, garrison = 0) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=siegeworks', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__SIEGEWORKS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(garrison => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.Z = __SIEGE_V1__; window.G = __SIEGEWORKS_V1__; window.X = 3807; window.Y = 2660; economies.france.wood = 5000;
    const w = [createUnit('france', 'worker', X, Y)], c = [[-150, -120], [150, -120], [150, 120], [-150, 120]].map(([x, y]) => ({ x: X + x, y: Y + y }));
    for (let i = 0; i < 4; i++) F.buildWall(c[i], c[(i + 1) % 4], w); for (const s of F.works()) { s.complete = true; s.construction = 1; s.maxHp = s.hp = 5000; } w[0].dead = true;
    window.make = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + i % 12 * 14, y + (i / 12 | 0) * 16)); us.push(createUnit(side, 'officer', x, y + 40), createUnit(side, 'drummer', x + 14, y + 40)); return createRegiment(side, us); };
    window.fr = garrison ? make('france', garrison, X - 60, Y - 10) : null; window.br = [0, 1].map(i => make('britain', 24, X + 600, Y - 230 + i * 440));
    window.guns = [0, 1].map(i => { const x = X + 560, y = Y - 40 + i * 80, g = createUnit('britain', 'artillery', x, y); createArtilleryBatteryV06('britain', g, [createUnit('britain', 'infantry', x + 20, y), createUnit('britain', 'infantry', x + 20, y + 12)]); return g; });
    elapsed = 400; AI_COMMANDER_V1.state = 'ATTACK'; AI_COMMANDER_V1.stateSince = elapsed;
    window.run = (seconds, until) => { let t = 0; while (t < seconds && !until?.()) { __RTS_DEBUG__.tick(.1); t += .1; if (Math.round(t * 10) % 30 === 0) aiMilitaryOrder(); } return t; };
    window.out = p => p.x - X - 150; window.depth = r => out(centroid(regimentMembers(r).filter(u => !u.dead)));
  }, garrison);
  return errors;
}

test('guns dig in with a gap for the muzzle, the infantry digs parallels ever nearer, and all of it goes in the end', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const first = run(60, () => G.stats().parallels >= 2), far = Math.min(...br.map(depth)); run(60, () => G.stats().parallels >= 4); const near = Math.max(...br.map(depth));
    const list = G.works(), battery = list.filter(s => guns.some(g => out(g) - out(s) > 25 && out(g) - out(s) < 45 && Math.abs(g.y - s.y) < 45)), free = Math.min(...guns.flatMap(g => battery.map(s => F.distanceTo(s, g.x - 34, g.y))));
    const slope = list.every(s => -Math.sin(s.angle) * s.outer < -0.2), pieces = list.length, wide = br.every(q => regimentMembers(q).filter(u => u.type === 'infantry').some(u => F.coverFor && list.some(s => Math.abs(out(s) - out(u)) < 56)));
    const stats = G.stats(), back = () => { AI_COMMANDER_V1.state = 'RETREAT'; return false; }; aiMilitaryOrder = () => {}; back(); Z.step(); run(G.config.remain - 10, back); const stay = G.works().length; run(20, back);
    return { first, far, near, n: battery.length, free, slope, pieces, wide, stay, left: F.works().filter(s => s.side === 'britain').length, stats };
  });
  expect(r.near).toBeLessThan(r.far - 40); expect(r.n).toBeGreaterThan(2); expect(r.free).toBeGreaterThan(15); expect(r.slope).toBe(true); expect(r.wide).toBe(true);
  expect(r.pieces).toBeLessThanOrEqual(44); expect(r.stats).toMatchObject({ batteries: 2, parallels: 4 }); expect(r.stay).toBe(r.pieces); expect(r.left).toBe(0);
  expect(errors).toEqual([]);
});

test('nobody there, nothing dug; and a sortie throws a deserted work down', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    run(60, () => G.works().some(s => out(s) > 300)); const s = G.works().find(q => out(q) > 300), was = s.construction, foe = br.flatMap(q => regimentMembers(q)); foe.forEach(u => { u.dead = true; }); run(6); const idle = s.construction - was;
    const us = []; for (let i = 0; i < 10; i++) us.push(createUnit('france', 'infantry', s.x - 20 + i % 5 * 8, s.y - 8 + (i / 5 | 0) * 14)); const whole = !s.ruin; run(15, () => s.ruin); return { idle, whole, ruin: s.ruin, slighted: G.stats().slighted };
  });
  expect(r.idle).toBeLessThan(0.1); expect(r).toMatchObject({ whole: true, ruin: true }); expect(r.slighted).toBeGreaterThan(0);
});

test('the stormers do not stick behind their own works: both regiments get in', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    run(60, () => G.stats().batteries >= 1 && G.stats().parallels >= 2); const dug = G.works().length; for (const s of F.works()) if (s.side === 'france') s.maxHp = s.hp = 60;
    const breach = run(60, () => Z.state()?.phase === 'breach'), inside = q => depth(q) < -10; let both = 0; run(60, () => { for (const q of br) for (const u of regimentMembers(q)) u.morale = 100; return both = br.every(inside); });
    return { dug, breach, both };
  });
  expect(r.dug).toBeGreaterThan(10); expect(r.breach).toBeLessThan(59); expect(r.both).toBe(true);
});
