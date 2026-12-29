const { test, expect } = require('@playwright/test');
// Scaling ladders and brushwood (fort-storm-v1): a British regiment over a wall that stands.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-storm', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_STORM_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.D = __FORT_DITCH_V1__; window.L = __FORT_STORM_V1__; window.X = 3700; window.Y = 2300; Object.assign(economies.france, { wood: 9000, iron: 900 });
    window.w = [createUnit('france', 'worker', X, Y + 300)]; aiMilitaryOrder = () => {};
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } __RTS_DEBUG__.tick(.3); };
    window.line = x => { F.buildWall({ x: x - 150, y: Y }, { x: x + 150, y: Y }, w); finish(); D.build({ x, y: Y - 20 }, { x, y: Y - 20 }, w); finish(); w[0].x = w[0].targetX = X; w[0].y = w[0].targetY = Y + 400; w[0].task = null; };
    window.make = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x - 28 + i % 5 * 14, y + (i / 5 | 0) * 16)); us.push(createUnit(side, 'officer', x, y - 20), createUnit(side, 'drummer', x + 14, y - 20)); return createRegiment(side, us); };
    window.men = r => regimentMembers(r).filter(u => !u.dead && u.type === 'infantry');
    window.run = (max, done) => { let t = 0; while (t < max && !done?.()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    window.type = t => F.works().filter(s => s.type === t);
    window.storm = (x, ladders) => { const r = make('britain', 20, x, Y - 220); if (ladders) L.begin(r, { x, y: Y }, { nx: 0, ny: -1 }); orderGroupPathV06(r, x, Y + 130, 'column', Math.PI / 2); return r; };
  });
  return errors;
}

test('brushwood fills the ditch, ladders carry a regiment over the wall much sooner, and all is cleared away', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    line(X); const over = q => () => { for (const u of regimentMembers(q)) u.morale = 100; return men(q).filter(u => u.y > Y + 14).length >= 15; };
    const bare = storm(X, false), slow = run(90, over(bare)); regimentMembers(bare).forEach(u => { u.dead = true; }); run(.5);
    const q = storm(X, true), carried = L.loads().length || (run(.3), L.loads().length); let up = 0, filled = 0; const fast = run(90, () => { up = Math.max(up, L.ladders().filter(l => l.complete && !l.ruin).length); filled = Math.max(filled, type('fieldfascine').length); return over(q)(); });
    const open = !D.ditchAt(X, Y - 35); regimentMembers(q).forEach(u => { u.dead = true; }); run(L.config.stay + 15, () => !type('fieldladder').length && !type('fieldfascine').length); run(.5);
    return { slow, fast, carried, up, filled, open, left: type('fieldladder').length + type('fieldfascine').length, again: !!D.ditchAt(X, Y - 35), walls: type('fieldwall').every(F.stands) };
  });
  expect(r.carried).toBe(9); expect(r.up).toBe(3); expect(r.filled).toBeGreaterThan(1); expect(r.fast).toBeLessThan(r.slow * 0.75);
  expect(r).toMatchObject({ open: true, left: 0, again: true, walls: true });
  expect(errors).toEqual([]);
});

test('defenders behind the wall push the ladders over', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    line(X); const fr = make('france', 25, X, Y + 24); for (const u of regimentMembers(fr)) { u.maxHp = u.hp = 5000; }
    const q = storm(X, true); orderGroupPathV06 = () => false;      // as in a siege: no other orders
    let charging = 0; run(60, () => { if (L.ladders().length) charging = Math.max(charging, men(q).filter(u => u.attackMode === 'bayonet').length); for (const u of regimentMembers(q)) { u.morale = 100; if (!u.dead) u.hp = Math.max(u.hp, 60); } for (const u of regimentMembers(fr)) u.morale = 100; return L.stats().pushed > 0; }); return { ...L.stats(), charging };
  });
  expect(r.ladders).toBeGreaterThan(0); expect(r.pushed).toBeGreaterThan(0); expect(r.charging).toBeGreaterThan(8);
});

test('a siege: through the breach, and over the wall beside it with ladders', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    X = 3807; Y = 2660; const S = __SIEGE_V1__, c = [[-150, -210], [150, -210], [150, 210], [-150, 210]].map(([x, y]) => ({ x: X + x, y: Y + y })); for (let i = 0; i < 4; i++) F.buildWall(c[i], c[(i + 1) % 4], w); finish(); w[0].dead = true;
    const regs = [0, 1, 2, 3].map(i => make('britain', 20, X + 620, Y - 330 + i * 220)); elapsed = 400;
    const g = F.works().filter(s => Math.abs(s.x - X - 150) < 2).sort((a, b) => Math.abs(a.y - Y) - Math.abs(b.y - Y)).slice(0, 2);
    const guns = [0, 1].map(i => { const u = createUnit('britain', 'artillery', X + 560, Y - 40 + i * 80); createArtilleryBatteryV06('britain', u, [createUnit('britain', 'infantry', u.x + 20, u.y), createUnit('britain', 'infantry', u.x + 20, u.y + 10), createUnit('britain', 'infantry', u.x + 20, u.y - 10)]); return u; });
    aiStrategicTarget = () => ({ x: X, y: Y, kind: 'fort', id: 'fort', score: 0 }); aiChooseState = () => 'ATTACK'; Object.assign(AI_COMMANDER_V1, { state: 'ATTACK', stateSince: elapsed, target: { x: X, y: Y, kind: 'fort', id: 'fort' } });
    let flank = 0, ladders = 0; const inside = q => { const c = centroid(men(q)); return Math.abs(c.x - X) < 145 && Math.abs(c.y - Y) < 205; };
    run(240, () => { AI_COMMANDER_V1.state = 'ATTACK'; AI_COMMANDER_V1.target ||= { x: X, y: Y, kind: 'fort', id: 'fort' }; if (S.state()?.parts.some(p => p.stage === 'flank')) flank = 1; ladders = Math.max(ladders, L.ladders().length); return ladders && regs.filter(inside).length === 4; });
    return { state: S.state()?.phase, breaches: S.stats().breaches, flank, ladders, parties: L.stats().parties, inside: regs.filter(inside).length };
  });
  expect(r).toMatchObject({ breaches: 1, flank: 1 }); expect(r.parties).toBeGreaterThanOrEqual(1); expect(r.parties).toBeLessThanOrEqual(2);      // latecomers may bring their own ladders
  expect(r.ladders).toBeGreaterThan(0); expect(r.inside).toBe(4);
});
