const { test, expect } = require('@playwright/test');
// Look-outs and sentry boxes for the sharpshooters (sniper-nest-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&test=nest'); await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__SNIPER_NEST_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; window.X = 3700; window.Y = 2300; window.N = __SNIPER_NEST_V1__; window.F = __FIELDWORKS_V1__; isVisibleToFrance = () => true;
    window.rifle = (side, x, y) => { const u = createUnit(side, 'infantry', x, y); __TROOPS_V1__.applyTroop(u, 'sharpshooter'); return u; };
    window.run = (sec, stop) => { for (let t = 0; t < sec; t += .1) { __RTS_DEBUG__.tick(.1); if (stop?.()) return t; } return null; };
    window.pick = (...us) => { selectedUnits.clear(); for (const u of us) selectedUnits.add(u); };
  });
  return errors;
}
test('two of them climb a look-out, shoot farther and are hit less; a third finds no room, another order brings them down', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const s = F.make('france', 'fieldlookout', X, Y, 0, 40, true), us = [0, 1, 2].map(i => rifle('france', X - 70, Y + i * 18)); pick(...us); issueMove(X, Y - 60);
    const up = run(20, () => us.filter(u => u.nestUp).length === 2) != null; run(1); const [a, b] = us.filter(u => u.nestUp), out = { up, third: !us.find(u => u !== a && u !== b).nest, high: N.heightOf(a) > 50, apart: Math.abs(a.x - b.x) };
    const hurt = u => { u.hp = u.maxHp = 200; const h = u.hp; applyDamage(u, 40, 0); return h - u.hp; }; out.less = hurt(a) / hurt(us.find(u => u !== a && u !== b));
    // Farther than his rifle carries on the ground.
    const reach = TYPES.infantry.range * __TROOPS_V1__.kinds.sharpshooter.range, e = createUnit('britain', 'officer', X + reach * 1.18, Y); e.hp = e.maxHp = 5000; for (const u of us) { u.reload = 0; u.morale = 100; }
    us.find(u => u !== a && u !== b).dead = true; const n = __SHARPSHOOTER_V1__.stats().shots; run(4); out.shots = __SHARPSHOOTER_V1__.stats().shots - n; out.stay = !!a.nestUp;
    e.dead = true; pick(a); issueMove(X - 200, Y + 60); run(6); out.down = !a.nest && a.x < X - 60; out.other = !!b.nestUp;
    // Shot from under him.
    const hp = b.hp; F.batter(s, 9999); run(1); out.fell = !b.nest && b.hp < hp; return out;
  });
  expect(r).toMatchObject({ up: true, third: true, high: true, stay: true, down: true, other: true, fell: true }); expect(r.apart).toBeGreaterThan(12); expect(r.less).toBeLessThan(.75); expect(r.shots).toBeGreaterThan(0); expect(errors).toEqual([]);
});
test('the workers raise a look-out, and a stone sentry box on the end of a wall', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    economies.france.wood = economies.france.iron = 5000; Object.assign(economies.france, { stone: 0, planks: 3000, steel: 3000, leather: 3000, bread: 3000 }); const w = [0, 1, 2, 3].map(i => createUnit('france', 'worker', X - 60 + i * 12, Y + 50)); pick(...w); const wall = F.make('france', 'fieldwall', X, Y, 0, 30, true);
    const on = N.build('fieldguerite', { x: X + 16, y: Y }, w), bad = N.plan('fieldguerite', null, { x: X + 200, y: Y }).problem; const free = N.build('fieldlookout', { x: X + 120, y: Y + 60 }, w);
    run(90, () => on?.complete && free?.complete); const u = rifle('france', X + 40, Y + 40); pick(u); issueMove(on.x, on.y); run(10, () => u.nestUp);
    return { at: on && [Math.round(on.x - wall.x), Math.round(on.y - wall.y)], bad: !!bad, done: on?.complete && free?.complete, up: !!u.nestUp, hidden: N.hidden(u), left: 5000 - economies.france.wood };
  });
  expect(r).toMatchObject({ at: [15, 0], bad: true, done: true, up: true, hidden: true }); expect(r.left).toBeGreaterThanOrEqual(100); expect(errors).toEqual([]);
});
test('the four boxes of a fortress take one man each, by one button, and he shoots out of it', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const V = __FORTRESS_V1__; let s = null; for (let y = 1100; y < 4200 && !s; y += 100) for (let x = 2600; x < 6500; x += 100) { const q = V.plan({ x, y }, { x, y }); if (!q.problem || /grondstof/.test(q.problem)) { s = q; break; } }
    V.raise('france', s.x, s.y, true); run(1); const n = N.list().length, us = [0, 1, 2, 3, 4].map(i => rifle('france', s.x - 40 + i * 20, s.y + 30)); pick(...us); actionSignature = ''; renderDynamicActions(); const b = document.querySelector('[data-action="fort-man"]'); b?.click();
    run(70, () => us.filter(u => u.nestUp).length === 4); const up = us.filter(u => u.nestUp), u = up[0], m = up.length && N.of(u); if (!m) return { n, up: up.length, button: !!b };
    const a = Math.atan2(m.y - s.y, m.x - s.x), e = createUnit('britain', 'officer', m.x + Math.cos(a) * 330, m.y + Math.sin(a) * 330); e.hp = e.maxHp = 9000; u.reload = 0; const k = __SHARPSHOOTER_V1__.stats().shots; run(5);
    return { n, up: up.length, button: !!b, boxes: new Set(up.map(q => q.nest)).size, high: N.heightOf(u) > 60, shots: __SHARPSHOOTER_V1__.stats().shots - k };
  });
  expect(r).toMatchObject({ n: 4, up: 4, button: true, boxes: 4, high: true }); expect(r.shots).toBeGreaterThan(0); expect(errors).toEqual([]);
});
