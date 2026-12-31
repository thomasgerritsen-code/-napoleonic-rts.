const { test, expect } = require('@playwright/test');
// Nobody walks through a standing wall (solid-walls-v1): a walled square with one gate.
async function open(page) {
  test.setTimeout(90_000);
  await page.goto('/play.html?view=iso&licht=1&test=solid-walls', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__SOLID_WALLS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    requestAnimationFrame = () => 0; aiDevelop = aiMilitaryOrder = () => {}; checkVictory = () => {};
    for (const u of units) u.dead = true;
    window.F = __FIELDWORKS_V1__; window.X = 3700; window.Y = 2300; economies.france.wood = 5000; economies.france.iron = 500;
    window.fort = (palisade = false) => {
      const w = [createUnit('france', 'worker', X, Y)], c = [[-180, -120], [180, -120], [180, 120], [-180, 120]].map(([x, y]) => ({ x: X + x, y: Y + y }));
      for (let i = 0; i < 4; i++) F.buildWall(c[i], c[(i + 1) % 4], w, palisade); F.buildGate(X + 180, Y + 10, w);
      for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } w[0].dead = true; for (let i = 0; i < 5; i++) __RTS_DEBUG__.tick(.1);
    };
    window.inside = u => Math.abs(u.x - X) < 172 && Math.abs(u.y - Y) < 112;
    // Steps straight across a piece that stands, other than their own gate.
    window.watch = (us, seconds) => {
      let over = 0;
      for (let i = 0; i < seconds * 10; i++) {
        const at = us.map(u => [u.x, u.y]); __RTS_DEBUG__.tick(.1);
        us.forEach((u, k) => { if (!u.dead && F.works().some(s => F.barrier(s) && F.stands(s) && !(s.type === 'fieldgate' && s.side === u.side) && Math.abs(s.x - u.x) < 60 && Math.abs(s.y - u.y) < 60 && F.crosses(s, ...at[k], u.x, u.y))) over++; });
      }
      return { over, inside: us.filter(u => !u.dead && inside(u)).length };
    };
    window.group = (side, type, y) => Array.from({ length: 6 }, (_, i) => createUnit(side, type, X - 30 + i % 3 * 20, y + (i / 3 | 0) * 18));
    window.send = (us, y) => us.forEach((u, i) => { u.targetX = X - 30 + i % 3 * 20; u.targetY = y; });
  });
}

test('peasants take the gate, out and in again', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => { fort(); const us = group('france', 'worker', Y); send(us, Y - 260); const out = watch(us, 25); send(us, Y); return { out, back: watch(us, 25) }; });
  expect(r.out).toEqual({ over: 0, inside: 0 }); expect(r.back).toEqual({ over: 0, inside: 6 });
});

test('men in flight run out by the gate too', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => { fort(); const us = group('france', 'infantry', Y); for (const u of us) routeUnit(u); send(us, Y - 330); return watch(us, 20); });
  expect(r.over).toBe(0);
});

test('horses and loose men of the enemy are stopped by wall, palisade and closed gate', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const out = []; for (const palisade of [false, true]) {
      F.works().length = 0; fort(palisade);
      for (const type of ['cavalry', 'infantry', 'worker']) { const us = group('britain', type, Y - 260); send(us, Y); out.push(watch(us, 14)); for (const u of us) u.dead = true; }
    }
    return out;
  });
  for (const one of r) expect(one).toEqual({ over: 0, inside: 0 });
});

test('a breach lets them in', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    fort(); for (const s of F.works().filter(s => Math.abs(s.x - X) < 50 && s.y < Y - 100)) F.batter(s, 99999);
    const us = group('britain', 'cavalry', Y - 260); send(us, Y); watch(us, 14); return us.filter(inside).length;
  });
  expect(r).toBeGreaterThan(3);
});
