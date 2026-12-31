const { test, expect } = require('@playwright/test');
// Folk in war v1: soldiers attack enemy peasants, peasants flee indoors and go back to work, British horse raids.
test.describe.configure({ timeout: 120_000 });

async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&licht=1&test=boer', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FOLK_IN_WAR_V1__ && window.issueMove?.isoAttackV1 && document.readyState === 'complete');
  // An empty field; make(): a regiment of foot or horse.
  await page.evaluate(() => {
    for (const u of units) u.dead = true; aiDevelop = () => {}; checkVictory = () => {}; elapsed = 200;
    window.hallOf = side => buildings.find(b => b.type === 'towncenter' && b.side === side);
    window.run = seconds => { for (let i = 0; i < seconds * 10; i++) __RTS_DEBUG__.tick(.1); };
    window.peasants = (side, x, y, n = 5) => Array.from({ length: n }, (_, i) => Object.assign(createUnit(side, 'worker', x + i % 3 * 20, y + (i / 3 | 0) * 20), { resourceExhaustedStop: true }));
    window.make = (side, type, x, y) => {
      const us = []; for (let i = 0; i < (type === 'cavalry' ? 8 : 14); i++) us.push(createUnit(side, type, x + i % 2 * 20, y - 50 + (i >> 1) * 18));
      const o = createUnit(side, 'officer', x - 24, y); us.push(o);
      if (type === 'cavalry') { o.troop = 'mounted'; return createCavalryRegimentV06(side, us); }
      us.push(createUnit(side, 'drummer', x - 24, y + 14)); return createRegiment(side, us);
    };
  });
  return errors;
}

test('a click on a British peasant is an attack that hits him', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(async () => {
    aiMilitaryOrder = () => {}; const F = hallOf('france'), w = peasants('britain', F.x + 760, F.y), reg = make('france', 'infantry', F.x + 530, F.y);
    run(.1); selectedUnits.clear(); for (const u of regimentMembers(reg)) selectedUnits.add(u); camera.x = F.x + 600; camera.y = F.y;
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    issueMove(w[0].x, w[0].y); const hunting = !!reg.folkHunt; run(8); const fallen = w.filter(u => u.dead).length;
    __FOLK_IN_WAR_V1__.begin(reg, 30); issueMove(F.x + 300, F.y); return { hunting, fallen, after: !!reg.folkHunt };
  });
  expect(r.hunting).toBe(true); expect(r.fallen).toBeGreaterThan(0); expect(r.after).toBe(false); expect(errors).toEqual([]);
});

test('soldiers fire at soldiers first and pass peasants by on the march', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    aiMilitaryOrder = () => {}; const F = hallOf('france'), x = F.x + 700, w = peasants('france', x + 90, F.y, 1)[0], reg = make('britain', 'infantry', x, F.y), man = regimentMembers(reg)[0];
    run(.1); const range = TYPES.infantry.range, alone = nearestEnemyEntity(man, range)?.type, watch = nearestEnemyEntity(man, 180)?.type ?? null;
    reg.path = [{ x: x - 500, y: F.y }]; elapsed += 1; const marching = nearestEnemyEntity(man, range)?.type ?? null; reg.path = null;
    createUnit('france', 'infantry', x + 130, F.y); run(.1); elapsed += 1; const both = nearestEnemyEntity(man, range)?.type;
    return { alone, watch, marching, both };
  });
  expect(r).toEqual({ alone: 'worker', watch: null, marching: null, both: 'infantry' });
});

test('peasants flee indoors, are safe there and take up their work again', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    aiMilitaryOrder = () => {}; const F = hallOf('france'), w = peasants('france', F.x + 230, F.y, 3), tree = nearestResource('food', F.x, F.y);
    for (const u of w) { u.resourceExhaustedStop = false; assignWorkerToResource(u, tree); u.x = F.x + 230; }
    run(.1); const work = w.map(u => u.task); const foe = createUnit('britain', 'cavalry', F.x + 340, F.y); foe.reload = 999;
    let inside = 0; for (let i = 0; i < 12 && inside < 3; i++) { run(1); foe.reload = 999; inside = Math.max(inside, w.filter(u => u.shelteredIn).length); }
    const one = w.find(u => u.shelteredIn), hp = one?.hp; if (one) applyDamage(one, 50); const safe = !!one && one.hp === hp;
    foe.dead = true; run(14); return { inside, safe, out: w.every(u => !u.shelteredIn && !u.fleeing), before: work.every(Boolean), task: w.every(u => !!u.task) };
  });
  expect(r).toEqual({ inside: 3, safe: true, out: true, before: true, task: true });
});

test('an order goes before fear', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    aiMilitaryOrder = () => {}; const F = hallOf('france'), u = peasants('france', F.x + 420, F.y, 1)[0], foe = createUnit('britain', 'cavalry', F.x + 540, F.y); foe.reload = 999;
    run(1.5); const fled = !!u.fleeing; u.targetX = F.x + 420; u.targetY = F.y + 200; run(.5); return { fled, now: !!u.fleeing };
  });
  expect(r).toEqual({ fled: true, now: false });
});

test('British horse rides out after peasants who work alone, and goes home again', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    window.requestAnimationFrame = () => 0; const F = hallOf('france'), B = hallOf('britain'), a = Math.atan2(B.y - F.y, B.x - F.x);
    const w = peasants('france', F.x + Math.cos(a) * 700, F.y + Math.sin(a) * 700), reg = make('britain', 'cavalry', F.x + Math.cos(a) * 1500, F.y + Math.sin(a) * 1500);
    elapsed = 700; const phases = new Set(); for (let i = 0; i < 100; i++) { run(1); const p = __FOLK_IN_WAR_V1__.raid().phase; if (p) phases.add(p); if (p === 'home') break; }
    return { phases: [...phases], fled: __FOLK_IN_WAR_V1__.stats().fled, raids: __FOLK_IN_WAR_V1__.stats().raids };
  });
  expect(r.phases).toEqual(['ride', 'hunt', 'home']); expect(r.fled).toBeGreaterThan(0); expect(r.raids).toBe(1); expect(errors).toEqual([]);
});
