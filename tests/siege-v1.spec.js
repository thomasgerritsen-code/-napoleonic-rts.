const { test, expect } = require('@playwright/test');
// The British before a walled enemy (siege-v1): a fort round the timber post, their next goal.
async function open(page, { guns = 2, garrison = 24, fort = true } = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=siege', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__SIEGE_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(({ guns, garrison, fort }) => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.Z = __SIEGE_V1__; window.X = 3807; window.Y = 2660; economies.france.wood = 5000;
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.ruin = false; s.construction = 1; s.hp = s.maxHp; } };
    const w = [createUnit('france', 'worker', X, Y)], c = [[-150, -120], [150, -120], [150, 120], [-150, 120]].map(([x, y]) => ({ x: X + x, y: Y + y }));
    if (fort) for (let i = 0; i < 4; i++) F.buildWall(c[i], c[(i + 1) % 4], w); finish(); w[0].dead = true;
    const make = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + i % 12 * 14, y + (i / 12 | 0) * 16)); us.push(createUnit(side, 'officer', x, y + 40), createUnit(side, 'drummer', x + 14, y + 40)); return createRegiment(side, us); };
    window.fr = garrison ? make('france', garrison, X - 60, Y - 10) : null; window.br = [0, 1].map(i => make('britain', 24, X + 600, Y - 230 + i * 440));
    window.guns = Array.from({ length: guns }, (_, i) => { const x = X + 560, y = Y - 40 + i * 80, g = createUnit('britain', 'artillery', x, y); createArtilleryBatteryV06('britain', g, [createUnit('britain', 'infantry', x + 20, y), createUnit('britain', 'infantry', x + 20, y + 12)]); return g; });
    elapsed = 400; AI_COMMANDER_V1.state = 'ATTACK'; AI_COMMANDER_V1.stateSince = elapsed;
    window.run = (seconds, until) => { let t = 0; while (t < seconds && !until?.()) { __RTS_DEBUG__.tick(.1); t += .1; if (Math.round(t * 10) % 30 === 0) aiMilitaryOrder(); } return t; };
    window.closest = () => Math.min(...br.map(r => { const c = centroid(regimentMembers(r)); return Math.hypot(Math.max(0, Math.abs(c.x - X) - 150), Math.max(0, Math.abs(c.y - Y) - 120)); }));
  }, { guns, garrison, fort });
  return errors;
}

test('guns breach the wall from beyond the towers while the infantry waits, then storms through', async ({ page }) => {
  const errors = await open(page, { garrison: 0 });
  const r = await page.evaluate(() => {
    let near = Infinity; const t = run(110, () => { if (Z.state()?.phase === 'guns') near = Math.min(near, closest()); return Z.state()?.phase === 'breach'; });
    const out = { t, near, phase: Z.state()?.phase, ruined: F.works().filter(s => s.ruin).length, gun: Math.min(...guns.map(g => Math.hypot(g.x - Z.state().x, g.y - Z.state().y))), dead: F.works().some(s => s.dead) };
    out.at = [Math.round(Z.state().x - X), Math.round(Z.state().y - Y)];
    run(45, () => closest() === 0); out.inside = closest(); return out;
  });
  expect(r.phase).toBe('breach'); expect(r.ruined).toBe(2); expect(r.dead).toBe(false); expect(r.at[0]).toBe(150);
  expect(r.gun).toBeGreaterThan(250); expect(r.near).toBeGreaterThan(350); expect(r.inside).toBe(0);
  expect(errors).toEqual([]);
});

test('a closed breach is shot open again', async ({ page }) => {
  await open(page, { garrison: 0 });
  const r = await page.evaluate(() => {
    run(110, () => Z.state()?.phase === 'breach'); finish(); run(2);
    const again = Z.state()?.phase; run(110, () => Z.state()?.phase === 'breach'); return { again, phase: Z.state()?.phase, breaches: Z.stats().breaches };
  });
  expect(r).toEqual({ again: 'guns', phase: 'breach', breaches: 2 });
});

test('without guns they wait for them, then climb over', async ({ page }) => {
  await open(page, { guns: 0, garrison: 0 });
  const r = await page.evaluate(() => { run(30); const waiting = { phase: Z.state()?.phase, near: closest() }; run(80, () => closest() === 0); return { waiting, inside: closest(), climbs: Z.stats().climbs, ruined: F.works().filter(s => s.ruin).length }; });
  expect(r.waiting.phase).toBe('guns'); expect(r.waiting.near).toBeGreaterThan(300);
  expect(r.climbs).toBe(1); expect(r.inside).toBe(0); expect(r.ruined).toBe(0);
});

test('without a wall there is no siege, and a retreat lifts one', async ({ page }) => {
  await open(page, { fort: false });
  expect(await page.evaluate(() => { run(12); return [Z.state(), Z.stats().sieges]; })).toEqual([null, 0]);
  await open(page);
  const r = await page.evaluate(() => {
    run(5); const on = !!Z.state(), held = orderGroupPathV06(br[0], X, Y, 'line'); AI_COMMANDER_V1.state = 'RETREAT'; Z.step(); const off = Z.state();
    AI_COMMANDER_V1.state = 'ATTACK'; Z.step(); const back = !!Z.state(); resetGame(); return { on, held, off, back, reset: Z.state() };
  });
  expect(r).toEqual({ on: true, held: false, off: null, back: true, reset: null });
});

test('a garrison driven off the walkway by gunfire rallies and mans it again, unless told otherwise', async ({ page }) => {
  await open(page, { guns: 0, garrison: 24, fort: true });
  const r = await page.evaluate(() => {
    for (const reg of br) for (const u of regimentMembers(reg)) u.dead = true;
    const P = __FORT_POSTS_V1__, w = [createUnit('france', 'worker', X, Y)], men = () => regimentMembers(fr).filter(u => !u.dead), up = () => men().filter(u => u.x > X + 60 && P.deckAt(u.x, u.y)).length, out = [];   // up: on the east rampart, where they were sent
    P.buildWalk({ x: X + 115, y: Y }, { x: X + 115, y: Y }, w); finish(); w[0].dead = true;
    const post = () => { selectedUnits.clear(); men().forEach(u => selectedUnits.add(u)); issueMove(X + 126, Y); run(12); }, scare = () => { for (const u of men()) { applyDamage(u, 30, 0); u.morale = 60; } run(1); };
    post(); out.push(up() > 15); scare(); out.push(!fr.fortPost); const wall = F.works().find(s => s.type === 'fieldwall' && s.x > X + 140);
    run(30, () => { wall.hitAt = elapsed; return false; }); out.push(!fr.fortPost); run(40, () => !!fr.fortPost); run(12); out.push(!!fr.fortPost, up() > 15);
    run(12); scare(); out.push(!fr.fortPost); selectedUnits.clear(); men().forEach(u => selectedUnits.add(u)); issueMove(X - 90, Y - 60); run(35); out.push(!fr.fortPost, up());
    return out;
  });
  expect(r).toEqual([true, true, true, true, true, true, true, 0]);
});
