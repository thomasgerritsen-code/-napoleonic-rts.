const { test, expect } = require('@playwright/test');
// Powder magazine and command post (fort-yard-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-yard', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_YARD_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.V = __FORT_YARD_V1__; window.X = 3700; window.Y = 2300; economies.france.wood = economies.france.iron = 5000;
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } tick(1.2); };
    window.tick = t => { for (let i = 0; i < t * 10; i++) __RTS_DEBUG__.tick(.1); };
    window.w = [createUnit('france', 'worker', X, Y + 90)];
    window.man = (x, y, type = 'infantry') => { const u = createUnit('france', type, x, y); u.targetX = x; u.targetY = y; return u; };
  });
  return errors;
}

test('the magazine supplies guns in reach and no others', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const s = V.build('fieldmagazine', { x: X, y: Y }, w), near = man(X + 150, Y, 'artillery'), far = man(X + 700, Y, 'artillery'), ammo = u => __CAVALRY_ARTILLERY_V1__.ammo(u);
    for (const u of [near, far]) { ammo(u).round = 5; ammo(u).grape = 2; }
    tick(5); const building = ammo(near).round; finish(); tick(20); const after = [ammo(near).round, ammo(near).grape, ammo(far).round];
    ammo(near).round = 23; tick(20); return { made: !!s, building, after, full: ammo(near).round, second: V.plan('fieldmagazine', { x: X, y: Y }, { x: X + 20, y: Y }).problem };
  });
  expect(r.made).toBe(true); expect(r.building).toBe(5); expect(r.after[0]).toBeGreaterThanOrEqual(9); expect(r.after[1]).toBeGreaterThan(3); expect(r.after[2]).toBe(5);
  expect(r.full).toBe(24); expect(r.second).toBeTruthy(); expect(errors).toEqual([]);
});

test('shot to pieces the magazine goes up and takes men and wall along, once; mended it works again', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    F.buildWall({ x: X - 60, y: Y + 70 }, { x: X + 60, y: Y + 70 }, w); w[0].x = w[0].targetX = X + 600; const s = V.build('fieldmagazine', { x: X, y: Y }, w); finish();
    for (const u of units) if (!u.dead) { u.x = u.targetX = X + 600; u.task = null; u.fieldworker = false; }
    const close = man(X + 45, Y), away = man(X + 260, Y), wall = F.works().filter(q => q.type === 'fieldwall'), hp = away.hp;
    F.batter(s, 60); tick(1); const first = V.stats().blasts; F.batter(s, 999); tick(1); const hurt = wall.filter(q => q.ruin || q.hp < q.maxHp).length, blasts = V.stats().blasts; tick(3);
    s.ruin = false; finish(); tick(1); return { first, blasts, again: V.stats().blasts, dead: close.dead, away: away.hp === hp, hurt, flashes: __GRENADES_V1__.bursts().length };
  });
  expect(r).toMatchObject({ first: 0, blasts: 1, again: 1, dead: true, away: true }); expect(r.hurt).toBeGreaterThan(1); expect(r.flashes).toBeGreaterThan(8); expect(errors).toEqual([]);
});

test('troops round the command post recover their morale sooner, and nobody walks through it', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    V.build('fieldpost', { x: X, y: Y }, w); finish(); const near = man(X + 120, Y), far = man(X + 900, Y); near.morale = far.morale = 40; tick(6);
    const walker = man(X - 100, Y + 2); walker.targetX = X + 100; let inside = 0; for (let i = 0; i < 300 && walker.x < X + 90; i++) { __RTS_DEBUG__.tick(.1); if (Math.hypot(walker.x - X, walker.y - Y) < 30) inside++; }
    return { gain: near.morale - 40, far: far.morale - 40, inside, through: walker.x > X + 80 };
  });
  expect(r.gain).toBeGreaterThan(r.far + 6); expect(r.inside).toBe(0); expect(r.through).toBe(true); expect(errors).toEqual([]);
});

test('both have a button and are put down with a tap', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { camera.x = X; camera.y = Y; camera.zoom = 1; selectedUnits.clear(); selectedUnits.add(w[0]); updateHud(true); renderDynamicActions(); document.querySelector('[data-action="build-fieldpost"]').click(); });
  await expect(page.locator('[data-action="build-fieldmagazine"]')).toHaveCount(1);
  const box = await page.locator('canvas').first().boundingBox(); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await page.evaluate(() => [F.works().map(s => s.type).join(), F.mode()])).toEqual(['fieldpost', null]);
});
