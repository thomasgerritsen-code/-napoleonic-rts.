const { test, expect } = require('@playwright/test');
// The look of a strengthened wall (fort-ring-art-v1) and the snow on a fort (snow-cover-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-stone', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_DESIGN_V1__ && window.__SNOW_COVER_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.A = __FORT_RING_ART_V1__; economies.france.wood = economies.france.iron = 9000; isVisibleToFrance = () => true;
    livingUnits('france').filter(u => u.type === 'worker').forEach(u => selectedUnits.add(u)); __FORT_DESIGN_V1__.build('fort', { x: 3700, y: 2300 }, { x: 3700, y: 2300 });
    for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } selectedUnits.clear();
    window.walls = F.works().filter(s => s.type === 'fieldwall'); camera.x = walls.reduce((n, s) => n + s.x, 0) / walls.length; camera.y = walls.reduce((n, s) => n + s.y, 0) / walls.length; camera.zoom = 0.62; clampCamera();
    window.paintFrame = (n = 2) => { for (let i = 0; i < n; i++) { __RTS_DEBUG__.tick(.1); renderStableFrameV1(() => {}, performance.now()); } };
  });
  await page.waitForFunction(() => { paintFrame(); return A.ready() && A.stats().walls >= walls.length; }, null, { timeout: 30_000 });
  return errors;
}

test('scaffolds, then a heavy wall: each is drawn once, the gun place between two of them too', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const drawn = f => { const a = A.stats().walls; f(); paintFrame(3); return A.stats().walls - a; };
    const still = drawn(() => {}), scaffold = drawn(() => { for (const s of walls) s.upgrade = 1e-6; }), on = drawn(() => { for (const s of walls) s.upgrade = 0.5; });
    const heavy = drawn(() => { for (const s of walls) { s.upgrade = 0; s.level = 2; } }), after = drawn(() => {});
    return { still, scaffold, on, heavy, after, walls: walls.length, guns: F.works().filter(s => s.type === 'fieldbattery').length };
  });
  expect(r).toMatchObject({ still: 0, scaffold: r.walls, on: 0, after: 0 }); expect(r.guns).toBeGreaterThan(3); expect(r.heavy).toBeGreaterThanOrEqual(r.walls + r.guns); expect(errors).toEqual([]);
});

test('in winter a fort lies under snow, made bit by bit; not before', async ({ page }) => {
  const errors = await open(page);
  expect(await page.evaluate(() => { paintFrame(4); return [__SNOW_COVER_V1__.stats().frosted, __SNOW_COVER_V1__.stats().waiting]; })).toEqual([0, 0]);
  await page.evaluate(() => { for (let i = 0; i < 400 && !(__SEASONS_V1__.state().snow >= 0.9); i++) elapsed += 5; });
  await page.waitForFunction(() => { paintFrame(1); const s = __SNOW_COVER_V1__.stats(); return s.frosted > 20 && s.waiting === 0; }, null, { timeout: 40_000 });
  const r = await page.evaluate(() => {
    // Turf turns white, brick stays as it is, what is clear stays clear.
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 30; c.height = 40; g.fillStyle = '#6f8a3a'; g.fillRect(0, 10, 10, 30); g.fillStyle = '#8a4b35'; g.fillRect(10, 10, 10, 30);
    __SNOW_COVER_V1__.frost(c, { cap: 4 }); const first = __SNOW_COVER_V1__.over(c);
    return new Promise(done => setTimeout(() => { const d = __SNOW_COVER_V1__.over(c).getContext('2d'), a = (x, y) => d.getImageData(x, y, 1, 1).data[3]; done({ first: !!first, turf: a(5, 30), brick: a(15, 30), cap: a(15, 11), clear: a(25, 30) }); }, 300));
  });
  expect(r).toMatchObject({ first: false, brick: 0, clear: 0 }); expect(r.turf).toBeGreaterThan(200); expect(r.cap).toBeGreaterThan(200); expect(errors).toEqual([]);
});

test('snow covers the walks of the fortress, not its stone, its brick or the flag', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const tones = { path: '#b09465', shade: '#5a5a30', stone: '#72674c', arch: '#867657', brick: '#7a4030', flag: '#24315c', slate: '#5f6c78' }, names = Object.keys(tones);
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = names.length * 10; c.height = 30; names.forEach((n, i) => { g.fillStyle = tones[n]; g.fillRect(i * 10, 0, 10, 30); });
    __SNOW_COVER_V1__.frost(c, { earth: true, cap: 0 }); __SNOW_COVER_V1__.over(c);
    return new Promise(done => setTimeout(() => { const d = __SNOW_COVER_V1__.over(c).getContext('2d'); done(Object.fromEntries(names.map((n, i) => [n, d.getImageData(i * 10 + 5, 15, 1, 1).data[3]]))); }, 400));
  });
  for (const n of ['path', 'shade', 'slate']) expect(r[n], n).toBeGreaterThan(140); for (const n of ['stone', 'arch', 'brick', 'flag']) expect(r[n], n).toBeLessThan(30); expect(errors).toEqual([]);
});
