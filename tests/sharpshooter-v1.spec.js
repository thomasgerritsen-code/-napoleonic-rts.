const { test, expect } = require('@playwright/test');
// Sharpshooters: outside the regiments, far and slow, hidden until they fire, officers first.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&test=sharpshooter'); await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__SHARPSHOOTER_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; aiMilitaryOrder = () => {}; window.X = 3700; window.Y = 2300;
    window.run = (s, until) => { for (let t = 0; t < s; t += .1) { __RTS_DEBUG__.tick(.1); if (until?.()) return t; } return null; };
    window.shot = (side, x, y) => { const u = createUnit(side, 'infantry', x, y); __TROOPS_V1__.applyTroop(u, 'sharpshooter'); return u; };
    window.reg = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + (i % 6) * 15, y + (i / 6 | 0) * 15)); return createRegiment(side, [...us, createUnit(side, 'officer', x - 15, y), createUnit(side, 'drummer', x - 15, y + 15)]); };
  });
  return errors;
}
test('a sharpshooter is trained alone, joins no regiment, and serves no gun', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const b = createBuilding('france', 'barracks', 900, 1100, true); Object.assign(economies.france, { food: 9000, wood: 9000, iron: 900, popCap: 300 }); selectedUnits.clear(); selectedBuilding = b; actionSignature = ''; updateHud(true);
    const button = !!document.querySelector('[data-action="train-sharpshooter"]'), whole = !!document.querySelector('[data-action="train-regiment-sharpshooter"]'), ok = __TROOPS_V1__.trainTroop('sharpshooter', b); run(60, () => !b.queue.length);
    const u = units.find(q => !q.dead && q.troop === 'sharpshooter'); for (let i = 0; i < 13; i++) shot('france', X + i * 14, Y); const list = units.filter(q => !q.dead && q.troop === 'sharpshooter'), o = createUnit('france', 'officer', X, Y + 20), d = createUnit('france', 'drummer', X, Y + 34), gun = createUnit('france', 'artillery', X, Y + 60);
    return { button, whole, ok, trained: !!u, loose: u?.loose, reg: !!createRegiment('france', [...list, o, d]), crew: !!createArtilleryBatteryV06('france', gun, list), free: __RTS_DEBUG__ && list.every(q => !q.regimentId), more: __TROOPS_V1__.trainTroop('sharpshooter', b) };
  });
  expect(r).toEqual({ button: true, whole: false, ok: true, trained: true, loose: true, reg: false, crew: false, free: true, more: false }); expect(errors).toEqual([]);
});
test('sent at an enemy he stalks into range unseen, picks the officer, and only the shot betrays him', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const foe = reg('britain', 18, X, Y), men = regimentMembers(foe), officer = men.find(u => u.type === 'officer'), us = [shot('france', X - 620, Y), shot('france', X - 620, Y + 30)];
    updateUnit = (base => (u, dt) => { if (u.side === 'britain') { u.targetX = u.x; u.targetY = u.y; } return base(u, dt); })(updateUnit); isVisibleToFrance = () => true;
    selectedUnits.clear(); us.forEach(u => selectedUnits.add(u)); issueMove(men[4].x, men[4].y); const said = statusEl.textContent, marked = us.every(u => u.sharpMark);
    run(40, () => us.every(u => Math.hypot(u.x - men[4].x, u.y - men[4].y) < 345)); const from = Math.min(...us.map(u => Math.hypot(u.x - men[4].x, u.y - men[4].y)));
    const hid = us.map(u => { u.concealR2 = 130 * 130; return nearestEnemyEntity(men[4], 500) === null; }); const fell = run(45, () => officer.dead), lost = us.filter(u => u.dead).length, others = men.filter(u => u.dead && u.type === 'infantry').length;
    const shots = __SHARPSHOOTER_V1__.stats().shots, seen = us.some(u => u.concealR2 === 0); us.forEach(u => { u.reload = 60; }); run(7); const hidden = us.every(u => u.concealR2 > 0), kneels = us.every(u => __SHARPSHOOTER_V1__.kneels(u));
    return { said, marked, from, fell, lost, others, shots, seen, hidden, kneels };
  });
  expect(r.said).toContain('besluipen'); expect(r).toMatchObject({ marked: true, lost: 0, seen: true, hidden: true, kneels: true }); expect(r.from).toBeGreaterThan(250); expect(r.fell).not.toBeNull(); expect(r.others).toBeLessThan(3); expect(r.shots).toBeLessThan(14); expect(errors).toEqual([]);
});
test('a hidden British sharpshooter is not seen from afar but found close by, and horsemen are his end', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const s = shot('britain', X, Y); s.reload = 60; run(5); const watcher = createUnit('france', 'drummer', X - 260, Y); run(.3); const far = isVisibleToFrance(s); watcher.x = watcher.targetX = X - 90; run(.3); const close = isVisibleToFrance(s);
    watcher.dead = true; const riders = [0, 1, 2].map(i => createUnit('france', 'cavalry', X - 70, Y - 20 + i * 20)); riders.forEach(u => { u.targetX = X; u.targetY = Y; }); const end = run(20, () => s.dead);
    return { far, close, end: end !== null };
  });
  expect(r).toEqual({ far: false, close: true, end: true }); expect(errors).toEqual([]);
});
test('they wear green and go down on one knee', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { for (let i = 0; i < 3; i++) shot('france', X - 60 + i * 60, Y); shot('britain', X + 150, Y + 260).reload = 90; run(6); const m = units.filter(u => !u.dead && u.loose && u.side === 'france'); camera.x = m[1].x; camera.y = m[1].y; camera.zoom = 1.4; clampCamera(); });
  await page.waitForFunction(() => { __RTS_DEBUG__.tick(.05); return __ISO_VIEW_V1__.atlasKeys().includes('fr8'); }, null, { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => { __RTS_DEBUG__.tick(.4); return __ISO_VIEW_V1__.stats().kneeling || 0; }), { timeout: 30_000, intervals: [150] }).toBeGreaterThan(0); expect(errors).toEqual([]);
});
