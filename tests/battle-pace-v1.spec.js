const { test, expect } = require('@playwright/test');
// A big battle must not turn into slow motion.
test('the cells searched for a target hold every enemy that a search over all men finds', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&gpu=off&test=pace'); await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__ENEMIES_NEAR_V1__, null, { timeout: 60_000 });
  const wrong = await page.evaluate(() => {
    let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, wood = TERRAIN_WOODS[0], out = [];
    for (const u of units) u.dead = true; for (const b of buildings) b.dead = true;
    const cx = wood.x + (wood.w || 0) / 2, cy = wood.y + (wood.h || 0) / 2;
    for (let i = 0; i < 160; i++) createUnit(i % 2 ? 'france' : 'britain', i % 7 ? 'infantry' : 'cavalry', cx + (rnd() - .5) * 900, cy + (rnd() - .5) * 700);
    units.forEach((u, i) => { if (!u.dead && i % 11 === 0) u.routing = true; });
    // The indexes are filled at the start of a step; men take a pace after that.
    const base = resolveUnitOverlaps; let done = false;
    resolveUnitOverlaps = function () { if (!done) { done = true; const los = __TACTICAL_TERRAIN_V1__?.lineOfSight || window.NRTS.subsystems.get?.('tactical-terrain')?.lineOfSight;
      for (const u of units) if (!u.dead) for (const r of [60, 122, 180, 305]) {
        let best = null, d = r * r; for (const o of units) if (!o.dead && !o.routing && o.type !== 'worker' && o.side !== u.side) { const q = (o.x - u.x) ** 2 + (o.y - u.y) ** 2; if (q < d && (!los || los(u, o))) { d = q; best = o; } }
        const near = __ENEMIES_NEAR_V1__(opposite(u.side), u.x, u.y, r); if (best && !near.includes(best)) out.push(['grid', u.id, best.id, r]);
      } } return base.apply(this, arguments); };
    __RTS_DEBUG__.tick(.03); return { done, out: out.slice(0, 5) };
  });
  expect(wrong).toEqual({ done: true, out: [] }); expect(errors).toEqual([]);
});
test('when the steps grow dear the battle takes fewer, longer ones, and goes back when it eases', async ({ page }) => {
  await page.goto('/play.html?view=iso&licht=1&mode=singleplayer&play=1'); await page.waitForFunction(() => window.__SIM_PACE_V1__ && window.NRTS_CONFIG, null, { timeout: 60_000 });
  const r = await page.evaluate(() => { const P = __SIM_PACE_V1__, a = P.step(); for (let i = 0; i < 200; i++) P.weigh(20); const b = P.step(); for (let i = 0; i < 300; i++) P.weigh(1); return [a, b, P.step()]; });
  expect(r[0]).toBeCloseTo(1 / 30, 5); expect(r[1]).toBeCloseTo(1 / 20, 5); expect(r[2]).toBeCloseTo(1 / 30, 5);
  await page.goto('/play.html?view=iso&test=pace'); await page.waitForFunction(() => window.__SIM_PACE_V1__);
  expect(await page.evaluate(() => { for (let i = 0; i < 200; i++) __SIM_PACE_V1__.weigh(20); return __SIM_PACE_V1__.step(); })).toBeCloseTo(1 / 60, 5);
});
test('the commander sends his regiments one a step instead of all in one', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&licht=1&mode=singleplayer&play=1'); await page.waitForFunction(() => window.__ORDER_PACING_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    const P = __ORDER_PACING_V1__, regs = [];
    for (let g = 0; g < 5; g++) { const us = [], y = 1500 + g * 220; for (let i = 0; i < 14; i++) us.push(createUnit('britain', 'infantry', 5200 + i * 14, y)); regs.push(createRegiment('britain', [...us, createUnit('britain', 'officer', 5180, y), createUnit('britain', 'drummer', 5180, y + 18)])); }
    // As the commander does, whatever he has in mind at this moment.
    const inner = regs.map(q => () => orderGroupPathV06(q, 4200, 2400, 'line'));
    aiMilitaryOrder(); const first = P.waiting(), steps = []; for (let i = 0; i < first + 2; i++) { update(1 / 30); steps.push(P.waiting()); }
    inner[0](); return { first, steps, moved: regs.some(q => q.path?.length), direct: regs[0].path?.length > 0 };
  });
  expect(r.first).toBeGreaterThan(1); expect(r.steps.at(-1)).toBe(0); r.steps.forEach((n, i) => expect(n).toBeGreaterThanOrEqual(r.first - 1 - i)); expect(r.moved).toBe(true); expect(r.direct).toBe(true); expect(errors).toEqual([]);
});

test('what every man asks thousands of times a step is asked cheaply', async ({ page }) => {
  await page.goto('/play.html?view=iso&licht=1&mode=singleplayer&play=1'); await page.waitForFunction(() => window.__ORDER_PACING_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 90000 });
  const r = await page.evaluate(() => {
    // The name of an online match exists, empty, outside one; and the commander's state is known without weighing both armies.
    const own = Object.prototype.hasOwnProperty.call(window, '__ONLINE_MATCH_V1__'), C = window.__AI_COMMANDER_V1__; let weighed = 0;
    const base = aiSideStrength; aiSideStrength = side => { weighed++; return base(side); };
    const phase = C.phase(), cheap = weighed, same = C.state().state === phase; aiSideStrength = base;
    return { own, empty: window.__ONLINE_MATCH_V1__ === undefined, cheap, same, weighed };
  });
  expect(r).toEqual({ own: true, empty: true, cheap: 0, same: true, weighed: 2 });
});
