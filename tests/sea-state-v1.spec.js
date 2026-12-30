const { test, expect } = require('@playwright/test');
// The sea gets up in rain and in a dry blow and lies still in fog; ships roll in it. Display only.
test('the sea follows the weather, and nothing in the game changes by it', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=zee&licht=1&kaart=eilanden', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const S = __SEA_STATE_V1__, A = __SHIP_ART_V1__, W = __WEATHER_V1__, at = (kind, t) => { elapsed = t; W.receive({ kind, from: kind, blend: 1, wetness: 0, until: 1e9, nextRainAt: 1e9 }); return S.rough(); };
    const clear = at('clear', 30), cloud = at('overcast', 31), rain = at('rain', 32), fog = at('fog', 33), blow = at('clear', 315), after = at('clear', 400); at('rain', 40); const chip = document.getElementById('weather-indicator').textContent;
    const s = __SHIPS_V1__.launch('france', 'frigate', 3150, 2600), most = r => { S.hold(r); let h = 0; for (let t = 0; t < 40; t += .3) h = Math.max(h, Math.abs(A.motion(s, t).heel)); return h; }, still = most(0), wild = most(1);
    camera.x = 3150; camera.y = 2600; camera.zoom = .8; clampCamera(); const draw = async () => { for (let i = 0; i < 6; i++) { renderStableFrameV1(() => {}, performance.now()); await new Promise(done => setTimeout(done, 200)); } return A.heads(); };
    const pos = JSON.stringify([s.x, s.y, s.facing, s.hp]), storm = await draw(); S.hold(0); const calm = await draw(); S.hold(null);
    return { clear, cloud, rain, fog, blow, after, chip, still, wild, storm, calm, same: pos === JSON.stringify([s.x, s.y, s.facing, s.hp]) };
  });
  expect(r.fog).toBeLessThan(r.clear); expect(r.clear).toBeLessThan(.3); expect(r.cloud).toBeGreaterThan(r.clear); expect(r.rain).toBeGreaterThan(.8); expect(r.blow).toBeGreaterThan(.5); expect(r.after).toBeLessThan(.3);
  expect(r.chip).toContain('zee'); expect(r.wild).toBeGreaterThan(r.still * 5); expect(r.wild).toBeLessThan(.12); expect(r).toMatchObject({ storm: 1, calm: 0, same: true }); expect(errors).toEqual([]);
});
test('a map without a sea has no sea state', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=zee', { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  expect(await page.evaluate(() => [typeof window.__SEA_STATE_V1__, document.getElementById('weather-indicator').textContent.includes('zee')])).toEqual(['undefined', false]);
});
// Her hull stops at the waterline: the foot of the picture is gone, the rest of her is untouched.
test('a ship lies in the water at every heading', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=zee&licht=1&kaart=eilanden', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && ['frigate_fr_sail', 'transport_br_furled', 'boat_fr'].map(n => __SHIP_ART_V1__.afloat(n, 0)).every(Boolean), null, { timeout: 60_000 });
  const bad = await page.evaluate(() => ['frigate_fr_sail', 'transport_br_furled', 'boat_fr'].flatMap(name => Array.from({ length: 16 }, (_, d) => {
    const { image, line } = __SHIP_ART_V1__.afloat(name, d), g = image.getContext('2d'), solid = (x, y) => g.getImageData(Math.round(x), Math.round(y), 1, 1).data[3];
    return line.length > 3 && line.every(([x, y]) => y > 0 && (name === 'boat_fr' || solid(x, y + 6) === 0)) && line.some(([x, y]) => solid(x, y - 4) > 200) ? null : name + d;
  }).filter(Boolean)));
  expect(bad).toEqual([]);
});
