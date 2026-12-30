const { test, expect } = require('@playwright/test');
// Abatis, chevaux de frise and the palisade (fort-obstacles-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-obstacles', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_OBSTACLES_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.O = __FORT_OBSTACLES_V1__; window.X = 3700; window.Y = 2300; economies.france.wood = 5000; economies.france.iron = 500; Object.assign(economies.france, { stone: 0, planks: 3000, steel: 3000, leather: 3000, bread: 3000 });
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } __RTS_DEBUG__.tick(.3); };
    window.w = [createUnit('france', 'worker', X, Y + 90)];
    window.run = (max, done) => { let t = 0; while (t < max && !done()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    window.cross = (side, type, x) => { const u = createUnit(side, type, x, Y - 60); u.targetX = x; u.targetY = Y + 60; u.morale = 100; const t = run(60, () => u.y > Y + 50); u.dead = true; return t; };
    window.type = t => F.works().filter(s => s.type === t);
  });
  return errors;
}

test('an abatis holds up foot soldiers, chevaux de frise stop horses, own men pass easier', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const open = { foot: cross('britain', 'infantry', X), horse: cross('britain', 'cavalry', X) }, wood = economies.france.wood;
    const n = O.build('abatis', { x: X - 66, y: Y }, { x: X + 66, y: Y }, w), cost = wood - economies.france.wood; O.build('cheval', { x: X + 200, y: Y }, { x: X + 332, y: Y }, w); finish();
    return { open, n, cost, outer: type('fieldabatis').map(s => s.outer), abatis: cross('britain', 'infantry', X), own: cross('france', 'infantry', X + 40), cheval: cross('britain', 'infantry', X + 266), horse: cross('britain', 'cavalry', X + 266), again: O.plan('abatis', { x: X - 66, y: Y }, { x: X + 66, y: Y }).problem };
  });
  expect(r.n).toBe(3); expect(r.cost).toBe(42); expect(r.outer).toEqual([-1, -1, -1]); expect(r.again).toBeTruthy();
  expect(r.abatis).toBeGreaterThan(r.open.foot * 1.4); expect(r.own).toBeLessThan(r.abatis - 0.5);
  expect(r.cheval).toBeGreaterThan(r.open.foot + 0.3); expect(r.horse).toBeGreaterThan(r.open.horse * 2.5);
  expect(errors).toEqual([]);
});

test('the enemy clears a way, and the peasants mend it', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    O.build('cheval', { x: X - 22, y: Y }, { x: X + 22, y: Y }, w); finish(); const s = type('fieldcheval')[0];
    const us = Array.from({ length: 12 }, (_, i) => createUnit('britain', 'infantry', X - 18 + i * 3, Y - 4)); for (const u of us) { u.targetX = u.x; u.targetY = Y + 5; }
    const t = run(30, () => { for (const u of us) { u.y = Math.max(Y - 6, Math.min(Y + 6, u.y)); u.x = Math.max(X - 18, Math.min(X + 18, u.x)); u.targetY = u.y > Y ? Y - 40 : Y + 40; } return s.ruin; }); us.forEach(u => { u.dead = true; });
    const free = !O.at(X, Y); w[0].x = X; w[0].y = Y + 20; F.repair(w); run(40, () => s.complete && !s.ruin); return { t, ruin: s.ruin, free, back: !!O.at(X, Y) };
  });
  expect(r.t).toBeGreaterThan(2); expect(r.t).toBeLessThan(29); expect(r).toMatchObject({ free: true, ruin: false, back: true });
});

test('a palisade is cheap and quick but weaker than stone, and takes a gate and a ditch', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const time = pal => { const y = Y + (pal ? 0 : 200); w[0].x = X; w[0].y = y + 15; w[0].task = null; const wood = economies.france.wood; F.buildWall({ x: X - 60, y }, { x: X + 60, y }, w, pal); const cost = wood - economies.france.wood; return { cost, t: run(90, () => type('fieldwall').every(s => s.complete)) }; };
    const wood = time(true), stone = time(false), mine = type('fieldwall').filter(s => s.palisade), hp = mine[0].maxHp, stoneHp = type('fieldwall').find(s => !s.palisade).maxHp;
    const loss = y => { const v = createUnit('france', 'infantry', X, y + 20); v.hp = v.maxHp = 1000; const p = { x: X, y: y + 14, target: v, artillery: false, dead: false }; projectiles.length = 0; projectiles.push(p); applyDamage(v, 100, 0); projectiles.length = 0; v.dead = true; return Math.round(1000 - v.hp); };
    const cover = [loss(Y), loss(Y + 200)];
    const ditch = __FORT_DITCH_V1__.build({ x: X - 40, y: Y - 10 }, { x: X - 40, y: Y - 10 }, w), gate = !!F.buildGate(X + 45, Y, w); return { wood, stone, hp, stoneHp, cover, ditch, gate };
  });
  expect(r.wood.cost).toBeLessThan(r.stone.cost); expect(r.wood.t).toBeLessThan(r.stone.t * 0.85); expect(r.hp).toBeLessThan(r.stoneHp / 2);
  expect(r.cover).toEqual([65, 45]); expect(r.ditch).toBe(4); expect(r.gate).toBe(true);
});

test('the buttons are there and a line is laid by dragging', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { camera.x = X; camera.y = Y; camera.zoom = 1; selectedUnits.clear(); selectedUnits.add(w[0]); updateHud(true); if (typeof renderDynamicActions === 'function') renderDynamicActions(); });
  for (const a of ['build-palisade', 'build-fieldabatis', 'build-fieldcheval', 'build-fieldditch']) await expect(page.locator(`[data-action="${a}"]`)).toHaveCount(1);
  await page.evaluate(() => document.querySelector('[data-action="build-fieldabatis"]').click());
  const box = await page.locator('canvas').first().boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx - 60, cy); await page.mouse.down(); await page.mouse.move(cx + 60, cy + 4, { steps: 4 }); await page.mouse.up();
  expect(await page.evaluate(() => type('fieldabatis').length)).toBeGreaterThan(1);
});
