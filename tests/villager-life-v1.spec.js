const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=villagers&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__IDLE_FOLK_V1__, null, { timeout: 60_000 });
  return errors;
}

test('the people keep hours: a noon rest on the field, a word when they meet, home at dusk one by one and out again', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await open(page);
  const got = await page.evaluate(() => {
    const R = window.__RURAL_LIFE_V1__, men = () => R.groups().filter(g => g.kind !== 'herd' && g.kind !== 'flock').flatMap(g => g.animals).filter(a => !/cow|sheep/.test(a.kind));
    // Shift the clock to an hour and let the people live from there, dry weather, nobody near.
    window.__WEATHER_V1__.set?.('clear'); units.length = 0; elapsed = 1; R.update(elapsed);
    const cycle = NRTS_CONFIG.dayNight.cycleSeconds, until = h => { const t = ((h - NRTS_CONFIG.dayNight.startHour + 24) % 24) / 24 * cycle; while (elapsed % cycle < t - .1 || elapsed % cycle > t + 1) { elapsed += .1; R.update(elapsed); if (Math.floor(elapsed * 10) % 300 === 0) window.__WEATHER_V1__.set?.('clear'); } };
    until(12.9); const rest = men().filter(a => a.pausing).length;
    until(14.5); const back = men().filter(a => a.pausing).length, talks = R.stats().talks;
    let some = false; for (let h = 17.5; h < 23.5; h += .25) { until(h % 24); const n = men(), i = n.filter(a => a.away).length; if (i > 3 && i < n.length - 3) some = true; }
    const night = men().filter(a => a.away).length / men().length;
    until(9); return { rest, back, talks, some, night, morning: men().filter(a => a.away).length };
  });
  expect(got.rest).toBeGreaterThan(2);
  expect(got.back).toBe(0);
  expect(got.talks).toBeGreaterThan(2);
  expect(got.some).toBe(true);
  expect(got.night).toBeGreaterThan(.95);
  expect(got.morning).toBe(0);
  expect(errors).toEqual([]);
});

test('peasants without work stand spread out, stroll near their place, stand still when chosen and obey at once', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await open(page);
  const got = await page.evaluate(() => {
    const folk = units.filter(u => u.side === 'france' && u.type === 'worker'), at = folk.map(u => [u.x, u.y]);
    const gaps = folk.map((u, i) => Math.min(...folk.filter((_, j) => j !== i).map(o => Math.hypot(o.x - u.x, o.y - u.y)))), rows = new Set(folk.map(u => Math.round(u.y))).size;
    const chosen = folk[0]; selectedUnits.add(chosen); const spot = [chosen.x, chosen.y];
    for (let i = 0; i < 900; i++) window.__RTS_DEBUG__.tick(.1);
    const far = Math.max(...folk.map((u, i) => Math.hypot(u.x - at[i][0], u.y - at[i][1]))), moved = folk.filter((u, i) => Math.hypot(u.x - at[i][0], u.y - at[i][1]) > 5).length;
    const still = Math.hypot(chosen.x - spot[0], chosen.y - spot[1]);
    // An order while he strolls.
    let u = null; for (let i = 0; i < 900 && !u; i++) { window.__RTS_DEBUG__.tick(.1); u = folk.find(q => window.__IDLE_FOLK_V1__.strolling(q)); }
    const goal = [u.x + 150, u.y + 60]; u.targetX = goal[0]; u.targetY = goal[1]; for (let i = 0; i < 60; i++) window.__RTS_DEBUG__.tick(.1);
    return { n: folk.length, gap: Math.min(...gaps), rows, far, moved, still, left: Math.hypot(u.x - goal[0], u.y - goal[1]) };
  });
  expect(got.n).toBe(6);
  expect(got.gap).toBeGreaterThan(20);
  expect(got.rows).toBeGreaterThan(3);
  expect(got.moved).toBeGreaterThan(1);
  expect(got.far).toBeLessThan(80);
  expect(got.still).toBeLessThan(8);
  expect(got.left).toBeLessThan(40);
  expect(errors).toEqual([]);
});
