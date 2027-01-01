const { test, expect } = require('@playwright/test');

// The list by cell must hold every building the whole list would give, in the same order, also after one is built, grows, moves or falls.
test('the buildings round a spot are the ones of the whole list, in its order', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1');
  await page.waitForFunction(() => window.__BUILDINGS_AROUND_V1__ && document.readyState === 'complete');
  const got = await page.evaluate(() => {
    let s = 5; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, types = ['house', 'tower', 'farm', 'barracks', 'storehouse'];
    const wrong = []; let hits = 0, seen = 0;
    const check = when => {
      window.__RTS_DEBUG__.tick(1 / 30);
      for (let i = 0; i < 1500; i++) {
        const x = rnd() * 2200 - 100, y = rnd() * 2200 - 100, r = [5, 27, 60, 81, 100, 140][i % 6], near = list => list.filter(b => Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.y - y) < b.h / 2 + r).map(b => b.id).join();
        const some = window.__BUILDINGS_AROUND_V1__(x, y, r), want = near(buildings); hits += want ? 1 : 0; seen += some.length; if (near(some) !== want) wrong.push([when, x, y, r]);
      }
    };
    for (let i = 0; i < 60; i++) createBuilding('france', types[i % 5], rnd() * 2000, rnd() * 2000, true);
    check('built'); const b = buildings[buildings.length - 9];
    b.w += 30; b.h += 30; check('grown'); b.x += 400; check('moved'); b.dead = true; buildings.splice(buildings.indexOf(b), 1); check('gone');
    createBuilding('france', 'house', 900, 900, true); check('new');
    return { wrong: wrong.slice(0, 3), hits, share: seen / 7500 / buildings.length };
  });
  expect(got.wrong).toEqual([]);
  expect(got.hits).toBeGreaterThan(500);
  expect(got.share).toBeLessThan(.4);
});
