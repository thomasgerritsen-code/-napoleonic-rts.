const { test, expect } = require('@playwright/test');

// A march order must bring the whole regiment to its goal, also from the awkward places beside a bridge.
async function open(page, map = '') {
  await page.goto('/play.html?view=iso&test=dry-route&licht=1' + (map ? '&kaart=' + map : ''));
  await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__DRY_ROUTE_V1__ && document.readyState === 'complete', null, { timeout: 60000 });
}
const march = (page, job) => page.evaluate(({ kind, from, to, formation, face, seconds }) => {
  resetGame(); requestAnimationFrame = () => 0;
  aiDevelop = () => {}; aiMilitaryOrder = () => {}; aiCommanderMilitaryOrderV1 = () => {}; aiOrderReg = () => {};
  for (const u of units) if (u.side === 'britain') u.dead = true;
  const men = [];
  if (kind === 'cavalry') {
    for (let i = 0; i < 12; i++) men.push(createUnit('france', 'cavalry', from[0] + i % 4 * 22 - 33, from[1] + (i / 4 | 0) * 24 - 24));
    const o = createUnit('france', 'officer', from[0], from[1] - 45); __TROOPS_V1__.applyTroop(o, 'mounted'); men.push(o);
  } else if (kind === 'gun') {
    men.push(createUnit('france', 'artillery', ...from), createUnit('france', 'infantry', from[0] - 20, from[1] - 15), createUnit('france', 'infantry', from[0] - 20, from[1] + 15));
  } else {
    for (let i = 0; i < 24; i++) men.push(createUnit('france', 'infantry', from[0] + i % 6 * 14 - 40, from[1] + (i / 6 | 0) * 14 - 20));
    men.push(createUnit('france', 'officer', from[0], from[1] - 30), createUnit('france', 'drummer', from[0] + 20, from[1] - 30));
  }
  const reg = kind === 'cavalry' ? createCavalryRegimentV06('france', men) : kind === 'gun' ? createArtilleryBatteryV06('france', men[0], men.slice(1)) : createRegiment('france', men);
  orderGroupPathV06(reg, from[0] + 20, from[1], 'line', face);
  for (let i = 0; i < 80; i++) RTS_SIM.step(.1);
  orderGroupPathV06(reg, to[0], to[1], formation, face);
  let t = 0; const there = u => Math.hypot(u.x - to[0], u.y - to[1]) < 190;
  for (; t < seconds && !men.every(there); t++) for (let i = 0; i < 10; i++) RTS_SIM.step(.1);
  return { t, left: men.filter(u => !there(u)).map(u => [u.type, u.x | 0, u.y | 0]), wet: men.filter(u => waterAtV067(u.x, u.y)).length };
}, { formation: 'line', face: 0, seconds: 130, ...job });

test('a route leg through the river is replaced by one over dry land', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const a = { x: 1500, y: 1620 }, b = { x: 1380, y: 1500 };
    const wet = (p, q) => segmentCrossesBlockedWaterV067(p.x, p.y, q.x, q.y);
    const path = __DRY_ROUTE_V1__.mend(a, [b]); let from = a, bad = 0;
    for (const p of path || []) { if (wet(from, p)) bad++; from = p; }
    return { before: wet(a, b), bad, n: path?.length || 0, end: path?.at(-1) };
  });
  expect(r.before).toBe(true); expect(r.n).toBeGreaterThan(1); expect(r.bad).toBe(0);
  expect(r.end).toMatchObject({ x: 1380, y: 1500 });
});

test('infantry drawn up on the bank beside a bridge finds its way over it', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  expect(await march(page, { from: [1897, 2667], to: [902, 3739] })).toMatchObject({ left: [], wet: 0 });
});

test('a gun crosses a bridge at one go and does not go back and forth over the middle', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  expect(await march(page, { kind: 'gun', from: [1385, 2636], to: [1903, 2288], seconds: 60 })).toMatchObject({ left: [], wet: 0 });
  expect(await march(page, { kind: 'gun', from: [3274, 1804], to: [3968, 2049], seconds: 70 })).toMatchObject({ left: [], wet: 0 });
});

test('cavalry coming along the bank crosses the narrow bridges of the mountain pass', async ({ page }) => {
  test.setTimeout(150000);
  await open(page, 'bergpas');
  expect(await march(page, { kind: 'cavalry', from: [4397, 3324], to: [3694, 3341] })).toMatchObject({ left: [], wet: 0 });
  expect(await march(page, { kind: 'cavalry', from: [4322, 2255], to: [3448, 3125] })).toMatchObject({ left: [], wet: 0 });
});
