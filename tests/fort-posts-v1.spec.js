const { test, expect } = require('@playwright/test');
// What holds a fort (fort-posts-v1): walkways behind the wall, gun platforms, wall towers.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-posts', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_POSTS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    economies.france.wood = 3000; economies.france.iron = 500; Object.assign(economies.france, { planks: 500, steel: 200, stone: 0 });
    window.F = __FIELDWORKS_V1__; window.P = __FORT_POSTS_V1__; window.X = 1000; window.Y = 1330;
    window.run = (seconds, until) => { let t = 0; while (t < seconds && !until?.()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } };
    window.choose = list => { selectedUnits.clear(); list.forEach(u => selectedUnits.add(u)); };
    window.peasants = n => Array.from({ length: n }, (_, i) => createUnit('france', 'worker', X - 40 + i * 20, Y));
    // Two walls with a corner: along the north, then down the east side.
    window.corner = () => { const w = peasants(2); F.buildWall({ x: X - 180, y: Y - 120 }, { x: X + 180, y: Y - 120 }, w); F.buildWall({ x: X + 180, y: Y - 120 }, { x: X + 180, y: Y + 120 }, w); finish(); w.forEach(u => { u.dead = true; }); return w; };
    window.regiment = (n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit('france', 'infantry', x + i % 12 * 14, y + (i / 12 | 0) * 16)); us.push(createUnit('france', 'officer', x, y + 40), createUnit('france', 'drummer', x + 20, y + 40)); return createRegiment('france', us); };
  });
  return errors;
}

test('peasants build a walkway, a tower and a gun platform from the menu', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    corner(); const w = window.w = peasants(4); choose(w); selectedBuilding = null; actionSignature = ''; updateHud(true);
    const wood = economies.france.wood, inside = { x: X, y: Y - 85 };
    const walks = P.buildWalk(inside, inside, w), again = P.buildWalk(inside, inside, w), tower = P.buildTower({ x: X + 170, y: Y - 110 }, w), close = P.buildTower({ x: X + 150, y: Y - 120 }, w);
    const battery = P.buildBattery({ x: X + 150, y: Y + 30 }, w), paid = wood - economies.france.wood;
    run(150, () => F.works().every(s => s.complete));  run(1);   // and a moment to lay down the tools
    return { walks, again, close, tower: [tower.x, tower.y], inner: P.decks().map(d => Math.round(d.y) > Y - 120 && d.x < X + 180), paid, done: F.works().every(s => s.complete && s.hp === s.maxHp), idle: w.every(u => u.task !== 'build'), battery: !!battery };
  });
  expect(r.walks).toBe(12); expect(r.again).toBe(0); expect(r.close).toBe(null); expect(Math.hypot(r.tower[0] - 1180, r.tower[1] - 1210)).toBeLessThan(3); expect(r.battery).toBe(true);
  expect(r.inner.length).toBe(13); expect(r.inner.every(Boolean)).toBe(true);
  expect(r.paid).toBe(80 + 40); expect(r.done).toBe(true); expect(r.idle).toBe(true);
  await page.evaluate(() => window.__ACTION_MENU_V1__.openTab('vesting'));
  for (const a of ['build-fieldwalk', 'build-forttower', 'build-fieldbattery']) { const b = page.locator(`[data-action="${a}"]`); await expect(b).toBeVisible(); expect(await b.getAttribute('data-menu-group')).toBe('bouwen'); }
  expect(errors).toEqual([]);
});

test('a regiment ordered onto the walkway lines the parapet round the corner, and leaves on the next order', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const w = corner(); w.forEach(u => { u.dead = false; }); P.buildWalk({ x: X, y: Y - 85 }, { x: X, y: Y - 85 }, w); P.buildWalk({ x: X + 145, y: Y }, { x: X + 145, y: Y }, w); finish(); w.forEach(u => { u.dead = true; });
    const reg = window.reg = regiment(24, X - 60, Y), men = regimentMembers(reg).filter(u => u.type === 'infantry'); choose(regimentMembers(reg)); issueMove(X + 150, Y - 98);
    const settled = () => men.every(u => P.deckAt(u.x, u.y) && Math.hypot(u.x - u.targetX, u.y - u.targetY) < 3); const t = run(60, settled); run(12);
    const out = { t, up: men.filter(u => P.deckAt(u.x, u.y)).length, still: settled(), north: men.filter(u => Math.abs(u.facing + Math.PI / 2) < .1).length, east: men.filter(u => Math.abs(u.facing) < .1).length, trenches: __REGIMENT_ORDERS_V1__.trenches().length,
      apart: Math.min(...men.flatMap((a, i) => men.slice(i + 1).map(b => Math.hypot(a.x - b.x, a.y - b.y)))) };
    // Gaps are closed from the second row or the flanks.
    men.slice(0, 6).forEach(u => { u.dead = true; }); run(15); out.after = men.filter(u => !u.dead && P.deckAt(u.x, u.y)).length;
    camera.x = X + 60; camera.y = Y - 60; return out;
  });
  expect(r.up).toBe(24); expect(r.still).toBe(true); expect(r.north).toBeGreaterThan(5); expect(r.east).toBeGreaterThan(3); expect(r.north + r.east).toBe(24);
  expect(r.apart).toBeGreaterThan(9); expect(r.trenches).toBe(0); expect(r.after).toBe(18);
  await page.waitForFunction(() => __ISO_VIEW_V1__.stats().onWalls >= 18);
  const left = await page.evaluate(() => { choose(regimentMembers(reg)); issueMove(X - 60, Y + 60); run(40); return { post: reg.fortPost, up: regimentMembers(reg).filter(u => P.deckAt(u.x, u.y)).length }; });
  expect(left.post).toBeNull(); expect(left.up).toBe(0);
  expect(errors).toEqual([]);
});

test('from the walkway men shoot further and take less', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const w = corner(); w.forEach(u => { u.dead = false; }); P.buildWalk({ x: X, y: Y - 85 }, { x: X, y: Y - 85 }, w); finish(); w.forEach(u => { u.dead = true; });
    const shots = y => { const u = createUnit('france', 'infantry', X, y), e = createUnit('britain', 'infantry', X, y - TYPES.infantry.range * 1.1); e.hp = e.maxHp = 1e6; e.morale = 100; let n = 0;
      for (let i = 0; i < 80; i++) { e.x = X; e.y = e.targetY = y - TYPES.infantry.range * 1.1; e.targetX = X; e.reload = 9; u.x = u.targetX = X; u.y = u.targetY = y; const b = projectiles.length; u.reload = Math.min(u.reload, 0); __RTS_DEBUG__.tick(.1); if (projectiles.some(p => p.target === e)) n++; } u.dead = e.dead = true; projectiles.length = 0; return n; };
    const range = TYPES.infantry.range, up = shots(Y - 105), down = shots(Y - 30);
    const loss = y => { const v = createUnit('france', 'infantry', X + 40, y); v.hp = v.maxHp = 1000; projectiles.push({ x: X + 40, y: y - 5, target: v, dead: false }); applyDamage(v, 100, 0); projectiles.length = 0; v.dead = true; return Math.round(1000 - v.hp); };
    return { up, down, same: TYPES.infantry.range === range, onDeck: loss(Y - 105), behind: loss(Y - 74) };
  });
  expect(r.up).toBeGreaterThan(0); expect(r.down).toBe(0); expect(r.same).toBe(true); expect(r.onDeck).toBe(35); expect(r.behind).toBe(45);
});

test('a crewed gun takes the platform and faces out; a second finds it taken', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const w = corner(); w.forEach(u => { u.dead = false; }); const s = P.buildBattery({ x: X, y: Y - 85 }, w); finish(); w.forEach(u => { u.dead = true; });
    const battery = x => { const g = createUnit('france', 'artillery', x, Y + 20), reg = createArtilleryBatteryV06('france', g, [createUnit('france', 'infantry', x - 10, Y + 40), createUnit('france', 'infantry', x + 10, Y + 40)]); return { g, reg }; };
    const a = battery(X - 40), b = battery(X + 60); run(5); choose(regimentMembers(a.reg)); issueMove(s.x, s.y + 30); run(60, () => P.deckAt(a.g.x, a.g.y)); run(8);
    choose(regimentMembers(b.reg)); issueMove(s.x, s.y + 30); const told = statusEl.textContent; run(10);
    const e = createUnit('britain', 'infantry', X, Y - 330); e.hp = e.maxHp = 1e6; e.morale = 100; let fired = false; for (let i = 0; i < 150 && !fired; i++) { e.x = e.targetX = X; e.y = e.targetY = Y - 330; __RTS_DEBUG__.tick(.1); fired = projectiles.some(p => p.artillery && p.side === 'france'); }
    return { up: !!P.deckAt(a.g.x, a.g.y), facing: a.g.facing, post: !!a.reg.fortPost, bUp: !!P.deckAt(b.g.x, b.g.y), told, fired };
  });
  expect(r.up).toBe(true); expect(Math.abs(r.facing + Math.PI / 2)).toBeLessThan(.1); expect(r.post).toBe(true); expect(r.bUp).toBe(false); expect(r.told).toContain('plaats'); expect(r.fired).toBe(true);
  expect(errors).toEqual([]);
});

test('a wall tower sees and shoots by itself, and stops when it is battered down', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const w = corner(); w.forEach(u => { u.dead = false; }); const s = P.buildTower({ x: X - 180, y: Y - 120 }, w); w.forEach(u => { u.dead = true; });
    const e = createUnit('britain', 'infantry', s.x - 60, s.y - 200); e.hp = e.maxHp = 1e5; e.morale = 100; const keep = n => { for (let i = 0; i < n; i++) { e.x = e.targetX = s.x - 60; e.y = e.targetY = s.y - 200; e.reload = 9; __RTS_DEBUG__.tick(.1); } };
    keep(40); const building = P.stats().volleys; finish(); keep(80); const hurt = e.hp < e.maxHp, volleys = P.stats().volleys, piers = F.corners().some(c => Math.hypot(c.x - s.x, c.y - s.y) < 20);
    F.batter(s, 1e4); keep(60); return { building, volleys, hurt, after: P.stats().volleys, ruin: s.ruin, piers };
  });
  expect(r.building).toBe(0); expect(r.volleys).toBeGreaterThanOrEqual(2); expect(r.hurt).toBe(true); expect(r.after).toBe(r.volleys); expect(r.ruin).toBe(true); expect(r.piers).toBe(false);
});
