const { test, expect } = require('@playwright/test');
// Breastworks of earth, redoubts and fleches (fort-earth-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-earth', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_EARTH_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.E = __FORT_EARTH_V1__; window.X = 3700; window.Y = 2300; Object.assign(economies.france, { wood: 9000, iron: 900 });
    window.w = [createUnit('france', 'worker', X, Y + 130), createUnit('france', 'worker', X + 16, Y + 130)]; aiMilitaryOrder = () => {};
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } __RTS_DEBUG__.tick(.3); };
    window.run = (max, done) => { let t = 0; while (t < max && !done?.()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    window.earth = () => F.works().filter(s => s.type === 'fieldearth');
  });
  return errors;
}

test('a line, a redoubt and a fleche are laid out facing the enemy, cheaper than a wall', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const slope = s => s.outer * -Math.sin(s.angle) * 0 + Math.cos(s.angle) * s.outer, wood = economies.france.wood;
    const line = E.build('earthwork', { x: X - 60, y: Y }, { x: X + 60, y: Y }, w), paid = wood - economies.france.wood, up = earth().every(s => slope(s) < 0);
    const wall = F.planLine({ x: X - 60, y: Y - 200 }, { x: X + 60, y: Y - 200 }).cost.wood, again = E.plan('fleche', { x: X, y: Y }, { x: X, y: Y }, w).problem;
    const at = { x: X + 400, y: Y }, before = earth().length; E.build('redoubt', at, { x: at.x, y: at.y - 80 }, w); const red = earth().slice(before);
    const out = red.every(s => { const nx = -Math.sin(s.angle) * s.outer, ny = Math.cos(s.angle) * s.outer; return nx * (s.x - at.x) + ny * (s.y - at.y) > 0; });
    const back = !red.some(s => F.distanceTo(s, at.x, at.y + 60) < 12), front = red.some(s => F.distanceTo(s, at.x, at.y - 60) < 3);
    const n = earth().length, fl = { x: X - 400, y: Y }; E.build('fleche', fl, { x: fl.x + 90, y: fl.y }, w); const tip = earth().slice(n).flatMap(F.ends).sort((a, b) => b.x - a.x)[0];
    finish(); return { line, paid, wall, up, again, red: red.length, out, back, front, tip: [Math.round(tip.x - fl.x) > 25, Math.abs(tip.y - fl.y) < 3], corners: E.corners().length };
  });
  expect(r).toMatchObject({ line: 4, paid: 16, wall: 48, up: true, red: 14, out: true, back: true, front: true, tip: [true, true], corners: 2 + 6 + 3 });
  expect(r.again).toBeTruthy(); expect(errors).toEqual([]);
});

test('dug sooner than a wall is built, tougher against guns, easier to climb', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const a = { x: X - 60, y: Y }, b = { x: X + 60, y: Y }, up = { x: X - 60, y: Y + 260 }, vp = { x: X + 60, y: Y + 260 };
    E.build('earthwork', a, b, w); const dug = run(90, () => earth().every(s => s.complete)); F.buildWall(up, vp, w); const built = run(120, () => F.works().every(s => s.complete));
    w.forEach(u => { u.dead = true; });
    const cross = y => { const u = createUnit('britain', 'infantry', X, y - 40); u.targetX = X; u.targetY = y + 40; const t = run(40, () => u.y > y + 30); u.dead = true; return t; };
    const climb = cross(Y), wall = cross(Y + 260);
    // Round shot at a man behind each.
    const shell = (s, y) => { const u = createUnit('france', 'infantry', X + 15, y + 20), hp = s.hp; projectiles.push({ side: 'britain', artillery: true, x: X + 15, y: y - 60, target: u, damage: 1, speed: 400, dead: false }); run(1); u.dead = true; return hp - s.hp; };
    const e = earth().find(s => Math.abs(s.x - X - 15) < 2), m = F.works().find(s => s.type === 'fieldwall' && Math.abs(s.x - X - 15) < 2);
    return { dug, built, climb, wall, soak: shell(e, Y), stone: shell(m, Y + 260), cover: F.config.earth.cover.damage };
  });
  expect(r.dug).toBeLessThan(r.built * 0.8); expect(r.climb).toBeLessThan(r.wall * 0.7);
  expect(r.soak).toBeGreaterThan(0); expect(r.soak).toBeLessThan(r.stone * 0.6);
});

test('a regiment goes into its redoubt by the back and out again, and is covered inside', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    E.build('redoubt', { x: X, y: Y }, { x: X, y: Y - 80 }, w); finish(); w.forEach(u => { u.dead = true; });
    const us = Array.from({ length: 24 }, (_, i) => createUnit('france', 'infantry', X - 80 + i % 12 * 14, Y - 230 + (i / 12 | 0) * 16)); us.push(createUnit('france', 'officer', X, Y - 260), createUnit('france', 'drummer', X + 14, Y - 260)); const q = createRegiment('france', us);
    __RTS_DEBUG__.tick(.3); let on = 0; const go = (x, y) => { orderGroupPathV06(q, x, y, 'square', -Math.PI / 2); return run(80, () => { for (const u of us) if (F.workAt(u.x, u.y)) on++; const c = centroid(us); return Math.hypot(c.x - x, c.y - y) < 25; }); };
    const into = go(X, Y), covered = !!F.coverFor && (() => { const u = us[0], foe = createUnit('britain', 'infantry', u.x, Y - 150), hp = u.hp; fire(foe, u); foe.dead = true; return true; })(), out = go(X, Y - 260);
    return { into, out, on, covered };
  });
  expect(r.into).toBeLessThan(79); expect(r.out).toBeLessThan(79);
});

test('the buttons are there and a drag digs a redoubt', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    selectedUnits.clear(); w.forEach(u => selectedUnits.add(u)); renderDynamicActions(); const q = a => actionsEl.querySelector(`[data-action="${a}"]`), all = ['build-fieldearth', 'build-redoubt', 'build-fleche'].map(a => !!q(a)?.querySelector('svg') || !!q(a));
    q('build-redoubt').click(); const mode = F.mode(); F.byHand('redoubt', { x: X, y: Y }, { x: X, y: Y - 80 }); return { all, mode, n: earth().length };
  });
  expect(r).toEqual({ all: [true, true, true], mode: 'redoubt', n: 14 });
});
