const { test, expect, devices } = require('@playwright/test');
// Cornfields: the player takes a field of the landscape into use (field-sites-v1, field-art-v1).
const boot = async page => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fields');
  await page.waitForFunction(() => window.__FIELD_SITES_V1__ && window.__HOUSEHOLD_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    v05PeaceMode = true; window.S = __FIELD_SITES_V1__; window.home = side => buildings.find(b => b.side === side && b.type === 'towncenter');
    window.men = units.filter(u => u.side === 'france' && u.type === 'worker'); window.run = s => { for (let i = 0; i < s * 20; i++) RTS_SIM.step(.05); };
  });
  return errors;
};

for (const [name, device] of [['computer', null], ['phone', devices['Pixel 7']]]) test(`on a ${name} the fields light up and a tap takes one into use, nowhere else`, async ({ browser }) => {
  const context = await browser.newContext({ ...(device || { viewport: { width: 1280, height: 720 } }), baseURL: test.info().project.use.baseURL });
  try {
    const page = await context.newPage(), errors = await boot(page);
    await page.evaluate(() => { selectedUnits.clear(); men.forEach(u => selectedUnits.add(u)); selectedBuilding = null; startBuild('farm'); });
    await expect(page.locator('#buildHint')).toContainText('Kies een akker die oplicht');
    // One lies in view, or the map went to it.
    const s = await page.evaluate(() => { const s = S.sites.filter(q => S.free(q)).sort((a, b) => Math.hypot(a.x - camera.x, a.y - camera.y) - Math.hypot(b.x - camera.x, b.y - camera.y))[0]; return { x: s.x, y: s.y, seen: Math.abs(s.x - camera.x) < innerWidth / 2 / camera.zoom && Math.abs(s.y - camera.y) < innerHeight / camera.zoom }; });
    expect(s.seen).toBe(true);
    const no = await page.evaluate(() => { placeBuilding('farm', home('france').x + 90, home('france').y + 90); return { n: buildings.filter(b => b.type === 'farm').length, wood: economies.france.wood, text: statusEl.textContent }; });
    expect(no).toEqual({ n: 0, wood: 1100, text: 'Hier kun je niet bouwen: kies een akker die oplicht.' });
    await page.evaluate(s => { camera.x = s.x; camera.y = s.y; }, s); await page.waitForTimeout(400);
    const at = await page.evaluate(s => { let px = innerWidth / 2, py = innerHeight / 2; for (let i = 0; i < 40; i++) { const w = screenToWorld(px, py); px += (s.x - w.x) * camera.zoom; py += (s.y - w.y) * camera.zoom * .5; } return { x: px, y: py }; }, s);
    if (device) { await page.touchscreen.tap(at.x, at.y); await page.locator('#buildGhostBar .go').tap(); } else await page.mouse.click(at.x, at.y);
    await expect.poll(() => page.evaluate(() => { const b = buildings.find(q => q.type === 'farm'); return b && [b.x, b.y, economies.france.wood]; })).toEqual([s.x, s.y, 920]);
    expect(await page.evaluate(() => { const b = buildings.find(q => q.type === 'farm'); return S.free(S.of(b)); })).toBe(false);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('men reap from within, from the end nearest home, and the corn is drawn as it stands', async ({ page }) => {
  const errors = await boot(page);
  const r = await page.evaluate(() => {
    const s = S.nearest(home('france').x, home('france').y), b = createBuilding('france', 'farm', s.x, s.y, true), stock = b.cropStock; window.B = b;
    men.slice(0, 3).forEach(u => __FARMING_V314__.assignWorker(u, b)); let reaping = 0, within = 0;
    for (let i = 0; i < 1600; i++) { RTS_SIM.step(.05); for (const u of men.slice(0, 3)) if (u.task === 'farm' && u.gatherClock > 0) { reaping++; if (S.inside(s, u.x, u.y, 20)) within++; } }
    b.cropStock = 200; const tc = home('france'), end = q => { const p = S.point(s, q * s.half * .9, 0); return { d: Math.hypot(p.x - tc.x, p.y - tc.y), ripe: S.ripeness(b, s, q * s.half * .9) }; };
    const ends = [end(-1), end(1)].sort((p, q) => p.d - q.d); camera.x = s.x; camera.y = s.y; camera.zoom = 1.2;
    return { stock, reaping, share: within / reaping, near: ends[0].ripe, far: ends[1].ripe, food: economies.france.food };
  });
  expect(r.stock).toBe(240); expect(r.reaping).toBeGreaterThan(100); expect(r.share).toBeGreaterThan(0.9); expect(r.near).toBe(0); expect(r.far).toBe(1); expect(r.food).toBeGreaterThan(1100);
  await page.waitForFunction(() => __FIELD_ART_V1__.ready() && __FIELD_ART_V1__.stats().baked >= 6);
  // Nothing is drawn anew while the corn stands as it was.
  await page.evaluate(() => { B.cropCapacity = B.cropStock = 400; }); await page.waitForTimeout(600);
  const baked = await page.evaluate(() => __FIELD_ART_V1__.stats().baked); await page.waitForTimeout(500);
  expect(await page.evaluate(() => __FIELD_ART_V1__.stats().baked)).toBe(baked);
  expect(errors).toEqual([]);
});

test('the British farm the fields of the landscape too, and soldiers walk through the corn', async ({ page }) => {
  const errors = await boot(page);
  const r = await page.evaluate(() => {
    const tc = home('britain'); economies.britain.wood = 1000; const built = aiBuild('farm'), b = buildings.find(q => q.type === 'farm' && q.side === 'britain');
    const s = S.nearest(1000, 1160), f = createBuilding('france', 'farm', s.x, s.y, true), u = createUnit('france', 'infantry', s.x - 190, s.y); u.targetX = s.x + 150; u.targetY = s.y; let within = 0;
    for (let i = 0; i < 400; i++) { RTS_SIM.step(.05); if (S.inside(s, u.x, u.y)) within++; }
    return { built, onField: !!b && !!S.of(b), far: b && Math.hypot(b.x - tc.x, b.y - tc.y), within, left: Math.hypot(u.x - s.x - 150, u.y - s.y) };
  });
  expect(r.built).toBe(true); expect(r.onField).toBe(true); expect(r.far).toBeLessThan(500); expect(r.within).toBeGreaterThan(20); expect(r.left).toBeLessThan(40);
  expect(errors).toEqual([]);
});

test('a field further off feeds as well, and the free fields light up over the mist', async ({ page }) => {
  const errors = await boot(page);
  const food = await page.evaluate(() => {
    const tc = home('france'), s = S.sites.filter(q => S.free(q) && Math.hypot(q.x - tc.x, q.y - tc.y) > 700).sort((a, b) => Math.hypot(a.x - tc.x, a.y - tc.y) - Math.hypot(b.x - tc.x, b.y - tc.y))[0];
    const b = createBuilding('france', 'farm', s.x, s.y, true); men.slice(0, 3).forEach(u => __FARMING_V314__.assignWorker(u, b)); run(30);
    const before = economies.france.food; run(60); return economies.france.food - before;
  });
  expect(food).toBeGreaterThan(270);
  const glow = () => page.evaluate(() => { const c = document.getElementById('iso-top'); if (c.style.display === 'none') return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 400) if (d[i] > 200 && d[i + 2] < 170 && d[i + 3] > 60) n++; return n; });
  // In the mist, away from every man.
  await page.evaluate(() => { const s = S.nearest(3000, 3000, Infinity); camera.x = s.x; camera.y = s.y; }); await page.waitForTimeout(400);
  const flags = await glow();   // the flag of a territory may stand there
  await page.evaluate(() => { buildMode = 'farm'; }); await expect.poll(glow).toBeGreaterThan(flags + 100);
  expect(errors).toEqual([]);
});
