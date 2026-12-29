const { test, expect } = require('@playwright/test');
// Men that differ in build and coat, files that drift on the march, regimental colours (army-character-v1).
async function open(page, extra = '') {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=army' + extra, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__ARMY_CHARACTER_V1__, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; const X = 2850, Y = 2100, m = [];
    for (let i = 0; i < 40; i++) m.push(createUnit('france', 'infantry', X + i % 20 * 12, Y + (i / 20 | 0) * 12));
    m.push(createUnit('france', 'officer', X, Y + 40), createUnit('france', 'drummer', X + 12, Y + 40)); window.reg = createRegiment('france', m); camera.x = X + 100; camera.y = Y; camera.zoom = 1.2;
  });
  await page.waitForTimeout(1200); return errors;
}

test('men differ in build and wear, and always in the same way', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const C = __ARMY_CHARACTER_V1__, all = Array.from({ length: 400 }, (_, i) => C.traits({ id: i + 1, type: 'infantry' })), h = all.map(t => t.scaleY), w = all.map(t => t.wear);
    const mean = k => Array.from({ length: 400 }, (_, i) => C.traits({ id: 9000 + i + (k ? 1000 : 0), type: 'infantry', troop: k })).reduce((s, t) => s + t.scaleY, 0) / 400;
    const one = { ...C.traits({ id: 5, type: 'infantry' }) }; C.reset(); const again = C.traits({ id: 5, type: 'infantry' });
    return { low: Math.min(...h), high: Math.max(...h), wear: Math.max(...w) - Math.min(...w), same: one.scaleY === again.scaleY && one.wear === again.wear, tall: mean('grenadier') > mean('') + .02, small: mean('voltigeur') < mean('') - .02 };
  });
  expect(r.low).toBeGreaterThan(.93); expect(r.low).toBeLessThan(.97); expect(r.high).toBeLessThan(1.07); expect(r.high).toBeGreaterThan(1.03);
  expect(r).toMatchObject({ same: true, tall: true, small: true }); expect(r.wear).toBeGreaterThan(1); expect(errors).toEqual([]);
});

test('a marching file drifts more than a resting one, a man on a wall stays put, and no place in the game changes', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const C = __ARMY_CHARACTER_V1__, far = (moving, still) => { let max = 0; for (let id = 1; id < 60; id++) { const m = { moving }; for (let t = 0; t < 12; t += .05) C.drift({ id, type: 'infantry' }, m, t, .05, still); max = Math.max(max, Math.hypot(m.ox, m.oy)); } return max; };
    const before = regimentMembers(reg).map(u => [u.x, u.y]); return { rest: far(false), march: far(true), wall: far(true, true), before: JSON.stringify(before) };
  });
  expect(r.rest).toBeLessThan(5); expect(r.march).toBeGreaterThan(r.rest * 1.4); expect(r.march).toBeLessThan(10); expect(r.wall).toBe(0);
  const drift = await page.evaluate(() => regimentMembers(reg).every(u => !('ox' in u))); expect(drift).toBe(true); expect(errors).toEqual([]);
});

for (const gl of ['', '&gl=1']) test(`a regiment carries its colours and picks them up when the bearer falls${gl}`, async ({ page }) => {
  const errors = await open(page, gl);
  const r = await page.evaluate(async () => {
    const C = __ARMY_CHARACTER_V1__, wait = t => new Promise(f => setTimeout(f, t)), men = () => regimentMembers(reg).filter(u => !u.dead && u.type === 'infantry');
    const flags = C.stats().flags, first = C.bearerOf(reg, men()); first.dead = true; first.hp = 0; const x = first.x, y = first.y; await wait(700);
    const next = C.bearerOf(reg, men()), near = men().every(u => Math.hypot(u.x - x, u.y - y) >= Math.hypot(next.x - x, next.y - y) - .5);
    const out = { flags, other: next.id !== first.id, near, up: C.stats().takenUp, still: C.stats().flags }; for (const u of men().slice(4)) u.dead = true; await wait(500); return { ...out, few: C.stats().flags };
  });
  expect(r).toEqual({ flags: 1, other: true, near: true, up: 1, still: 1, few: 0 }); expect(errors).toEqual([]);
});
