const { test, expect } = require('@playwright/test');
// The men round a gun besides the two the game knows, and the chest behind it: drawing only.

test('a battery in sight has its whole team, and the game knows nothing of them', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    const draw = () => renderStableFrameV1(() => {}, performance.now());
    const gun = createUnit('france', 'artillery', 4300, 1900), two = [0, 1].map(i => createUnit('france', 'infantry', 4280, 1880 + i * 40));
    createArtilleryBatteryV06('france', gun, two); camera.zoom = 1.4; lookAtPlace(4300, 1900);
    for (let i = 0; i < 40; i++) RTS_SIM.step(.05);
    const before = JSON.stringify(units.map(u => [u.id, u.x, u.y, u.hp])), n = units.length; draw(); draw();
    const team = __ISO_VIEW_V1__.stats().gunTeam, same = before === JSON.stringify(units.map(u => [u.id, u.x, u.y, u.hp])) && n === units.length;
    camera.zoom = .3; draw(); return { team, same, far: __ISO_VIEW_V1__.stats().gunTeam };
  });
  expect(r.team).toBe(3);
  expect(r.same).toBe(true);
  expect(r.far).toBe(0);      // seen from far away they are left out
});

test('they serve the gun after a shot, follow it, and run when nobody is left', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1');
  const r = await page.evaluate(() => {
    const G = __GUN_TEAM_V1__; G.reset(); let now = 0, out; const gun = { id: 1, x: 1000, y: 1000, facing: 0, moving: false, since: 99, crew: 2, ok: true };
    const run = s => { for (let i = 0; i < s * 20; i++) { now += .05; gun.since += .05; out = G.update([gun], now); } return out; };
    run(3); const rest = out.men.map(m => m.does), chest = out.chests.length;
    gun.since = 0; run(2); const ram = { ...out.men[0] };
    run(6); const back = { ...out.men[0] };
    gun.moving = true; for (let i = 0; i < 200; i++) { gun.x += 1.5; run(.05); } const marching = out.men.every(m => m.walking && m.x < gun.x), packed = out.chests.length;
    gun.moving = false; run(4); gun.crew = 1; run(3); const one = out.men.length; gun.crew = 0; run(3); const none = out.men.length + out.chests.length;
    gun.crew = 2; run(4); gun.u = { dead: true }; for (let i = 0; i < 10; i++) out = G.update([], now += .05); const fleeing = out.men.filter(m => m.walking).length;
    for (let i = 0; i < 60; i++) out = G.update([], now += .05); return { fleeing, rest, chest, ram, back, marching, packed, one, none, left: G.count() };
  });
  expect(r.rest).toEqual(['ready', 'idle', 'idle']);
  expect(r.chest).toBe(1);
  expect(r.ram.does).toBe('ram'); expect(r.ram.x).toBeGreaterThan(1040);
  expect(r.back.x).toBeLessThan(1025);
  expect(r.marching).toBe(true); expect(r.packed).toBe(0);
  expect(r.one).toBe(2); expect(r.none).toBe(0); expect(r.fleeing).toBe(3); expect(r.left).toBe(0);
});
