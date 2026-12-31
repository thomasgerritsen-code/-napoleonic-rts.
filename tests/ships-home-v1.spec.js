'use strict';
const { test, expect } = require('@playwright/test');

// What is left of a British landing goes home, and a ship is not kept waiting for ever.
async function open(page) {
  await page.goto('/play.html?view=iso&test=schepen-thuis&licht=1&kaart=eilanden');
  await page.waitForFunction(() => window.__SHIPS_V1__ && window.__SEA_V1__ && document.readyState === 'complete', null, { timeout: 60000 });
  await page.evaluate(() => {
    resetGame(); requestAnimationFrame = () => 0; window.F = window.__SHIPS_V1__;
    aiMilitaryOrder = () => {}; aiCommanderMilitaryOrderV1 = () => {}; aiOrderReg = () => {};
    window.home = F.nearestIsle(aiBritishTC().x, aiBritishTC().y);
    window.go = (seconds, until) => { for (let i = 0; i < seconds * 10; i++) { RTS_SIM.step(.1); if (until?.()) return i / 10; } return seconds; };
  });
}

test('survivors left on the French island are fetched home between two attacks', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  const r = await page.evaluate(() => {
    const men = Array.from({ length: 6 }, (_, i) => createUnit('britain', 'infantry', 2650 + i * 16, 2350));
    const abroad = () => men.filter(u => !u.dead && F.nearestIsle(u.x, u.y) !== home).length, before = abroad();
    // Not one of them is counted for a new regiment at home.
    const counted = freeUnits('britain', 'infantry').filter(u => men.includes(u)).length;
    const b = F.beachNear(F.nearestIsle(men[0].x, men[0].y), men[0]); F.launch('britain', 'transport', b.anchor.x + 300, b.anchor.y);
    AI_COMMANDER_V1.state = 'DEFEND'; aiChooseState = () => 'DEFEND';
    const t = go(420, () => { if (Math.round(elapsed * 10) % 20 === 0) aiDevelop(); return !abroad() && men.every(u => units.includes(u)); });
    return { before, counted, t, abroad: abroad(), fetched: F.stats().fetched };
  });
  expect(r.before).toBe(6); expect(r.counted).toBe(0); expect(r.fetched).toBeGreaterThan(0); expect(r.abroad).toBe(0); expect(r.t).toBeLessThan(420);
});

test('a ship does not wait for ever for troops that stay away', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const men = Array.from({ length: 18 }, (_, i) => createUnit('france', 'infantry', 1500 + i % 6 * 18, 1500 + Math.floor(i / 6) * 18));
    const reg = createRegiment('france', [...men, createUnit('france', 'officer', 1500, 1560), createUnit('france', 'drummer', 1520, 1560)]);
    const ship = F.launch('france', 'transport', 3000, 1500);
    orderGroupPathV06(reg, 4000, 2400, 'line', 0);
    const asked = F.passages().length;
    // Held where it stands, as a garrison is.
    const at = men.map(u => [u, u.x, u.y]);
    const t = go(240, () => { for (const [u, x, y] of at) { u.x = x; u.y = y; } const c = regimentMembers(reg); for (const u of c) if (!men.includes(u)) { u.x = 1500; u.y = 1560; } return !F.passages().length; });
    return { asked, t, job: ship.job, given: F.stats().given };
  });
  expect(r.asked).toBe(1); expect(r.given).toBe(1); expect(r.job).toBe('idle'); expect(r.t).toBeGreaterThan(60); expect(r.t).toBeLessThan(240);
});

test('troops held up on the way to the beach keep their passage', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const men = Array.from({ length: 18 }, (_, i) => createUnit('france', 'infantry', 1500 + i % 6 * 18, 1500 + Math.floor(i / 6) * 18));
    const reg = createRegiment('france', [...men, createUnit('france', 'officer', 1500, 1560), createUnit('france', 'drummer', 1520, 1560)]);
    orderGroupPathV06(reg, 4000, 2400, 'line', 0);
    const p = F.passages()[0]; orderGroupPathV06(reg, p.beach.x, p.beach.y, 'column', 0); const kept = F.passages().includes(p);
    orderGroupPathV06(reg, 1700, 1500, 'line', 0); return { kept, after: F.passages().length };
  });
  expect(r).toEqual({ kept: true, after: 0 });
});
