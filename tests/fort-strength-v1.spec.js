const { test, expect } = require('@playwright/test');
// Strengthening in steps (fort-strength-v1) and the corner bastion (fort-bastion-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-strength', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_STRENGTH_V1__ && window.__FORT_BASTION_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.S = __FORT_STRENGTH_V1__; window.B = __FORT_BASTION_V1__; window.X = 3700; window.Y = 2300; economies.france.wood = economies.france.iron = 9000; Object.assign(economies.france, { stone: 0, planks: 3000, steel: 3000, leather: 3000, bread: 3000 });
    window.tick = t => { for (let i = 0; i < t * 10; i++) __RTS_DEBUG__.tick(.1); };
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } tick(1); };
    window.w = [createUnit('france', 'worker', X, Y - 90)]; window.of = t => F.works().filter(s => s.type === t);
  });
  return errors;
}

test('stakes become stone and stone a heavy wall; it stands meanwhile and keeps its damage', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    F.buildWall({ x: X - 60, y: Y }, { x: X + 60, y: Y }, w, true); const early = S.plan({ x: X, y: Y }, { x: X, y: Y }).problem; finish();
    const at = { x: X, y: Y }, wood = economies.france.wood, n = S.strengthen(at), cost = wood - economies.france.wood, twice = S.plan(at, at).problem; tick(5);
    const during = of('fieldwall').every(s => s.palisade && F.stands(s)); tick(12); const stone = of('fieldwall').map(s => [!!s.palisade, s.maxHp]);
    of('fieldwall')[0].hp = 150; S.strengthen(at); tick(21); const heavy = of('fieldwall').map(s => [s.level, s.maxHp, Math.round(s.hp)]), top = S.plan(at, at).problem;
    F.batter(of('fieldwall')[1], 9999); const ruin = of('fieldwall')[1]; return { early, n, cost, twice, during, stone, heavy, top, ruin: [ruin.level, ruin.maxHp] };
  });
  expect(r.early).toBe('eerst afbouwen'); expect(r).toMatchObject({ n: 4, cost: 36, during: true, twice: 'hier wordt al versterkt', top: 'dit is al zo sterk als het kan', ruin: [1, 300] });
  expect(r.stone).toEqual(Array(4).fill([false, 300])); expect(r.heavy[0]).toEqual([2, 540, 270]); expect(r.heavy[2]).toEqual([2, 540, 540]); expect(errors).toEqual([]);
});

test('a wall tower goes up two steps, fires on and gets more shots; a ruin costs the work in hand', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    F.buildWall({ x: X - 60, y: Y }, { x: X + 60, y: Y }, w); finish(); const t = __FORT_POSTS_V1__.buildTower({ x: X + 60, y: Y }, w); finish();
    const shots = () => { const e = createUnit('britain', 'infantry', X + 60, Y + 180); e.hp = e.maxHp = 1e6; e.targetX = e.x; e.targetY = e.y; t.reload = 0; const a = __FORT_POSTS_V1__.stats().shots; for (let i = 0; i < 4; i++) __RTS_DEBUG__.tick(.1); e.dead = true; return __FORT_POSTS_V1__.stats().shots - a; };
    const at = { x: t.x, y: t.y }, one = shots(); S.strengthen(at); const meanwhile = shots(); tick(26); const two = shots(); S.strengthen(at); tick(36); const three = shots(), hp = t.maxHp;
    const wall = of('fieldwall')[0]; S.strengthen({ x: X - 45, y: Y }); F.batter(wall, 9999); tick(25); return { one, meanwhile, two, three, hp, ruin: [wall.ruin, wall.maxHp, S.stats().busy] };
  });
  expect(r).toEqual({ one: 3, meanwhile: 3, two: 4, three: 5, hp: 1800, ruin: [true, 300, 0] }); expect(errors).toEqual([]);
});

test('a bastion takes the place of a corner: closed, with four gun places looking out', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const c = { x: X + 150, y: Y + 150 }; F.buildWall({ x: X - 150, y: Y + 150 }, c, w); F.buildWall(c, { x: X + 150, y: Y - 150 }, w); finish();
    const middle = B.plan({ x: X, y: Y + 150 }, { x: X, y: Y + 150 }).problem, n = B.build(c, w); finish();
    // Every end meets another, but for the two ends of the wall itself.
    const all = F.works().filter(F.barrier), loose = all.flatMap(s => F.ends(s).filter(e => !all.some(q => q !== s && F.ends(q).some(f => Math.hypot(e.x - f.x, e.y - f.y) < 12))));
    const guns = __FORT_POSTS_V1__.platforms(), out = guns.map(p => { const a = __FORT_POSTS_V1__.outward(p); return Math.cos(a) * 0.707 + Math.sin(a) * 0.707; });
    const tip = Math.max(...all.map(s => (s.x - c.x + s.y - c.y) / Math.SQRT2)), near = guns.some((p, i) => guns.some((q, j) => i < j && Math.hypot(p.x - q.x, p.y - q.y) < 45));
    return { middle, n, loose: loose.length, guns: guns.length, out, tip, near, again: !!B.plan(c, c).problem };
  });
  expect(r.middle).toBeTruthy(); expect(r.n).toBeGreaterThan(9); expect(r).toMatchObject({ loose: 2, guns: 4, near: false, again: true }); expect(r.tip).toBeGreaterThan(110);
  for (const o of r.out) expect(o).toBeGreaterThan(-0.72); expect(errors).toEqual([]);
});

test('both have a button for the peasants', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { F.buildWall({ x: X - 60, y: Y }, { x: X + 60, y: Y }, w); finish(); selectedUnits.clear(); selectedUnits.add(w[0]); updateHud(true); renderDynamicActions(); });
  for (const a of ['build-bastion', 'fort-strengthen']) await expect(page.locator(`[data-action="${a}"]`)).toHaveCount(1);
  await page.evaluate(() => window.__ACTION_MENU_V1__.openTab('vesting'));
  await expect(page.locator('[data-action="fort-strengthen"]')).toBeEnabled();
  await page.evaluate(() => { selectedUnits.clear(); updateHud(true); renderDynamicActions(); });
  await expect(page.locator('[data-action="fort-strengthen"]')).toBeHidden();
});
