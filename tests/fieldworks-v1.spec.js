const { test, expect } = require('@playwright/test');
// Fort parts (fieldworks-v1): walls dragged as a line, gates, cover, passage, battering and repair.
async function open(page, query = '') {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fieldworks' + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FIELDWORKS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  // An open field: no other soldiers, plenty of timber.
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    economies.france.wood = 3000; economies.france.iron = 300;
    window.F = __FIELDWORKS_V1__; window.X = 900; window.Y = 1100;
    window.wallOf = (x0, y0, x1, y1, side = 'france') => { const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 30), a = Math.atan2(y1 - y0, x1 - x0), out = [];
      for (let i = 0; i < n; i++) { const t = (i + .5) / n; out.push(F.make(side, 'fieldwall', x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, a, Math.hypot(x1 - x0, y1 - y0) / n + 2, true)); } return out; };
    window.run = (seconds, until) => { let t = 0; while (t < seconds && !until?.()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
  });
  return errors;
}
const screen = (page, x, y) => page.evaluate(([x, y]) => { let px = innerWidth / 2, py = innerHeight / 2;
  for (let i = 0; i < 40; i++) { const w = screenToWorld(px, py); px += (x - w.x) * camera.zoom; py += (y - w.y) * camera.zoom * .5; } return { x: px, y: py }; }, [x, y]);

test('peasants raise a dragged wall piece by piece and set a gate in it', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    window.w = [0, 1, 2, 3].map(i => createUnit('france', 'worker', X + i * 20, Y + 40)); selectedUnits.clear(); w.forEach(u => selectedUnits.add(u));
    selectedBuilding = null; actionSignature = ''; updateHud(true); camera.x = X + 40; camera.y = Y; camera.zoom = 1.5;
  });
  const button = page.locator('[data-action="build-fieldwall"]');
  await expect(button).toBeVisible();
  expect(await button.getAttribute('data-menu-group')).toBe('bouwen');
  // An integer order: a fraction is no CSS order and would put it before every group.
  expect(await button.evaluate(b => Number(b.style.order))).toBeGreaterThan(100);
  await button.click();
  const drag = async (a, b) => { const p = await screen(page, ...a), q = await screen(page, ...b); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2); await page.mouse.move(q.x, q.y); await page.mouse.up(); };
  await drag([840, 1020], [1020, 1020]);
  const first = await page.evaluate(() => ({ n: F.works().length, wood: economies.france.wood, chosen: selectedUnits.size, tasks: w.map(u => u.task) }));
  expect(first).toEqual({ n: 6, wood: 3000 - 6 * 12, chosen: 4, tasks: ['build', 'build', 'build', 'build'] });
  // The next line starts exactly at the end of the first one.
  await drag([1028, 1030], [1028, 1110]);
  const joined = await page.evaluate(() => { const [p] = F.ends(F.works()[6]), q = F.ends(F.works()[5])[1]; return Math.hypot(p.x - q.x, p.y - q.y); });
  expect(joined).toBeLessThan(4);
  const built = await page.evaluate(() => { const t = run(90, () => F.works().every(s => s.complete)); return { t, all: F.works().every(s => s.complete && s.hp === s.maxHp), n: F.works().length }; });
  expect(built.all).toBe(true); expect(built.n).toBe(9);
  await page.locator('[data-action="build-fieldgate"]').click();
  const g = await screen(page, 930, 1020); await page.mouse.click(g.x, g.y);
  const gate = await page.evaluate(() => { run(40, () => F.works().every(s => s.complete)); const s = F.works().find(s => s.type === 'fieldgate'); return { n: F.works().length, complete: s?.complete, length: s?.length, mode: F.mode(), iron: economies.france.iron }; });
  expect(gate.complete).toBe(true); expect(gate.n).toBe(8); expect(gate.length).toBeGreaterThan(55); expect(gate.mode).toBe(null); expect(gate.iron).toBe(290);
  expect(await page.evaluate(() => w.every(u => u.task !== 'build'))).toBe(true);
  await page.waitForFunction(() => __ISO_VIEW_V1__.stats().fieldworks === 8);
  expect(errors).toEqual([]);
});

test('a wall is refused through a building or without timber, and costs nothing then', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const u = createUnit('france', 'worker', X, Y), b = createBuilding('france', 'house', X, Y - 200, true), wood = economies.france.wood;
    const through = F.buildWall({ x: b.x - 120, y: b.y }, { x: b.x + 120, y: b.y }, [u]);
    economies.france.wood = 20; const poor = F.buildWall({ x: X, y: Y + 60 }, { x: X + 200, y: Y + 60 }, [u]);
    return { through, poor, kept: wood === 3000 && economies.france.wood === 20, n: F.works().length };
  });
  expect(r).toEqual({ through: 0, poor: 0, kept: true, n: 0 });
});

test('men behind their wall are covered from across it only, not from behind or against lobbed shells', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    wallOf(X - 90, Y, X + 90, Y);
    const loss = (vx, vy, sx, sy, troop, side = 'france') => {
      const v = createUnit(side, 'infantry', vx, vy); v.hp = v.maxHp = 1000;
      const p = { x: vx + (sx - vx) * .03, y: vy + (sy - vy) * .03, target: v, artillery: !!troop, troop, dead: false }; projectiles.length = 0; projectiles.push(p);
      applyDamage(v, 100, 0); projectiles.length = 0; v.dead = true; return Math.round(1000 - v.hp);
    };
    return { front: loss(X, Y + 20, X, Y - 180), thirdRank: loss(X, Y + 50, X + 20, Y - 180), rear: loss(X, Y + 20, X, Y + 200), far: loss(X, Y + 90, X, Y - 180), pastTheEnd: loss(X + 130, Y + 20, X + 130, Y - 180),
      howitzer: loss(X, Y + 20, X, Y - 180, 'howitzer'), enemyBehindIt: loss(X, Y + 20, X, Y - 180, null, 'britain') };
  });
  expect(r).toEqual({ front: 45, thirdRank: 45, rear: 100, far: 100, pastTheEnd: 100, howitzer: 100, enemyBehindIt: 100 });
});

test('the enemy climbs over slowly, own men go through the gate, and nobody is locked in', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const cross = (side, type, x) => { const u = createUnit(side, type, x, Y - 60); u.targetX = x; u.targetY = Y + 60; u.morale = 100; const t = run(60, () => u.y > Y + 50); const done = u.y > Y + 50; u.dead = true; return done ? t : null; };
    const open = { enemy: cross('britain', 'infantry', X), horse: cross('britain', 'cavalry', X) };
    wallOf(X - 150, Y, X - 30, Y); wallOf(X + 30, Y, X + 150, Y); F.make('france', 'fieldgate', X, Y, 0, 62, true);
    return { open, gateOwn: cross('france', 'infantry', X), gateEnemy: cross('britain', 'infantry', X), wallOwn: cross('france', 'infantry', X + 90), wallEnemy: cross('britain', 'infantry', X + 90), wallHorse: cross('britain', 'cavalry', X + 90) };
  });
  for (const v of [r.gateOwn, r.gateEnemy, r.wallOwn, r.wallEnemy, r.wallHorse]) expect(v).not.toBeNull();
  expect(r.gateOwn).toBeLessThan(r.open.enemy + 0.5);
  expect(r.wallOwn).toBeGreaterThan(r.gateOwn + 0.4);
  expect(r.wallEnemy).toBeGreaterThan(r.wallOwn + 0.4);
  expect(r.gateEnemy).toBeGreaterThan(r.gateOwn + 1);
  expect(r.wallHorse).toBeGreaterThan(r.open.horse + 1);
});

test('a regiment inside a closed fort marches out by its order', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    wallOf(X - 150, Y - 120, X + 150, Y - 120); wallOf(X + 150, Y - 120, X + 150, Y + 120); wallOf(X + 150, Y + 120, X - 150, Y + 120); wallOf(X - 150, Y + 120, X - 150, Y - 120);
    const us = []; for (let i = 0; i < 24; i++) us.push(createUnit('france', 'infantry', X - 60 + i % 12 * 11, Y + (i / 12 | 0) * 14));
    const reg = createRegiment('france', us); selectedUnits.clear(); us.forEach(u => selectedUnits.add(u)); issueMove(X, Y + 330);
    const t = run(90, () => us.every(u => u.y > Y + 160)); return { out: us.filter(u => u.y > Y + 160).length, t };
  });
  expect(r.out).toBe(24);
});

test('guns batter a piece to rubble, which covers no one until peasants rebuild it', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const pieces = wallOf(X - 90, Y, X + 90, Y), man = createUnit('france', 'infantry', X + 15, Y + 20); man.hp = man.maxHp = 1e6; man.morale = 100;
    const shell = () => { projectiles.push({ x: man.x, y: man.y - 60, target: man, side: 'britain', damage: 1, speed: 400, artillery: true, dead: false }); for (let i = 0; i < 20; i++) updateProjectiles(.03); };
    let shots = 0; while (!pieces.some(s => s.ruin) && shots < 30) { shell(); shots++; }
    const s = pieces.find(s => s.ruin), standing = pieces.filter(q => !q.ruin).length;
    const covered = !!(projectiles.push({ x: s.x, y: Y + 15, target: man, dead: false }), man.x = s.x, F.coverFor(man)); projectiles.length = 0;
    const wood = economies.france.wood, w = [createUnit('france', 'worker', X, Y + 60), createUnit('france', 'worker', X + 20, Y + 60)];
    const mended = F.repair(w); run(40, () => pieces.every(q => q.complete && !q.ruin));
    return { shots, ruined: !!s, standing, covered, mended, whole: pieces.every(q => q.complete && !q.ruin && q.hp === q.maxHp), paid: wood - economies.france.wood };
  });
  expect(r.ruined).toBe(true); expect(r.shots).toBe(7); expect(r.standing).toBe(5); expect(r.covered).toBe(false);
  expect(r.mended).toBeGreaterThan(0); expect(r.whole).toBe(true); expect(r.paid).toBeGreaterThanOrEqual(12);
});
