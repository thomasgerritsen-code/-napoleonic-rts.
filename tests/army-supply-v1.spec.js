const { test, expect } = require('@playwright/test');
// Cartridges, places to fill up and the ammunition carts (army-supply-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=supply', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__ARMY_SUPPLY_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker') u.dead = true;
    window.A = __ARMY_SUPPLY_V1__; window.C = A.config;
    window.tick = t => { for (let i = 0; i < t * 10; i++) __RTS_DEBUG__.tick(.1); };
    window.raise = (side, x, y) => { const m = []; for (let i = 0; i < 24; i++) m.push(createUnit(side, 'infantry', x + (i % 12 - 6) * 14, y + (i / 12 | 0) * 14)); m.push(createUnit(side, 'officer', x, y + 40), createUnit(side, 'drummer', x + 20, y + 40)); return createRegiment(side, m); };
    window.empty = reg => { for (const u of regimentMembers(reg)) if (u.type === 'infantry') u.cartridges = 0; };
    window.carts = side => A.carts().filter(c => c.side === side);
  });
  return errors;
}

test('every shot takes a cartridge; an empty pouch slows a man but never silences him', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const u = createUnit('france', 'infantry', 3700, 2300), e = createUnit('britain', 'infantry', 3700, 2200), out = [];
    const shoot = left => { u.cartridges = left; let n = 0, reload = 0; for (let i = 0; i < 40; i++) { const k = projectiles.length, had = u.cartridges ?? C.cartridges; u.cartridges = left; fire(u, e); if (projectiles.length > k) { n++; reload += u.reload; } } return { n, reload: reload / n, left: u.cartridges }; };
    for (const left of [C.cartridges, 3, 0]) out.push(shoot(left)); return { out, C: { ...C } };
  });
  const [full, low, none] = r.out;
  expect(full.left).toBe(r.C.cartridges - 1); expect(none.left).toBe(0); expect(none.n).toBeGreaterThan(20);
  expect(low.reload / full.reload).toBeGreaterThan(1.1); expect(none.reload / full.reload).toBeGreaterThan(2); expect(errors).toEqual([]);
});

test('by the town centre pouches and gun chests fill up again, out in the field they do not', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const tc = buildings.find(b => b.side === 'france' && b.type === 'towncenter'), men = [createUnit('france', 'infantry', tc.x + 130, tc.y + 150), createUnit('france', 'infantry', 3700, 2300)], gun = createUnit('france', 'artillery', tc.x + 170, tc.y + 170);
    for (const u of men) u.cartridges = 0; Object.assign(__CAVALRY_ARTILLERY_V1__.ammo(gun), { round: 0, grape: 0 }); tick(25);
    return { men: men.map(u => u.cartridges), full: C.cartridges, gun: { ...gun.artilleryAmmoV1 } };
  });
  expect(r.men).toEqual([r.full, 0]); expect(r.gun.round).toBeGreaterThan(3); expect(r.gun.grape).toBeGreaterThan(1); expect(errors).toEqual([]);
});

test('a cart drives to the regiment without cartridges, hands out, and goes back for more', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const reg = raise('france', 1100, 1300); tick(1.1); const start = carts('france').length; empty(reg); tick(2); const out = carts('france').filter(c => c.reg === reg.id).length, low = A.summary([reg]);
    let t = 0; while (reg.supply < .95 && t < 80) { tick(1); t++; } const served = [reg.supply, Math.min(...carts('france').map(c => c.load))]; tick(45);
    return { start, out, low, served, load: carts('france').map(c => c.load), states: carts('france').map(c => c.state), full: C.load, text: A.summary([reg]) };
  });
  expect(r).toMatchObject({ start: 2, out: 1, low: ' · munitie 0%' }); expect(r.served[0]).toBeGreaterThanOrEqual(.95); expect(r.served[1]).toBeLessThan(r.full * .5);
  expect(r.load).toEqual([r.full, r.full]); expect(r.states).toEqual(['idle', 'idle']); expect(errors).toEqual([]);
});

test('an unguarded cart is taken with its load; a guarded one is not', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    tick(1.1); const c = carts('france')[0], put = () => Object.assign(c, { x: 3700, y: 2300, route: null });
    const foe = raise('britain', 3700, 2320), guard = createUnit('france', 'cavalry', 3690, 2300); empty(foe); foe.supply = 0; guard.hp = guard.maxHp = 1e6;
    for (const u of [guard, ...regimentMembers(foe)]) u.reload = 99;   // no shots: a guard put to flight guards nothing
    put(); tick(1.1); const held = carts('france').includes(c); guard.dead = true; put(); tick(1.1); tick(1.1);
    const gone = !carts('france').includes(c), theirs = regimentMembers(foe).reduce((n, u) => n + (u.cartridges || 0), 0); for (const u of regimentMembers(foe)) u.dead = true; tick(C.replaceSeconds + 2);
    return { held, gone, theirs, back: carts('france').length };
  });
  expect(r).toMatchObject({ held: true, gone: true, back: 2 }); expect(r.theirs).toBeGreaterThan(300); expect(errors).toEqual([]);
});

test('the carts are drawn, and the pouches show over a regiment running low', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { tick(1.1); const c = carts('france')[0]; camera.x = c.x; camera.y = c.y; camera.zoom = 1; });
  await page.waitForFunction(() => __SUPPLY_ART_V1__.ready() && __ISO_VIEW_V1__.stats().carts > 0, null, { timeout: 15_000 }); expect(errors).toEqual([]);
});
