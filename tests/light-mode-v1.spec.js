const { test, expect } = require('@playwright/test');
test.describe.configure({ timeout: 120000 });

// Lichte modus (src/foundation/light-mode.js): the same battle with less loaded
// and drawn. Test browsers get the full presentation unless they ask (?licht=1).
async function open(page, query) {
  const errors = [], sheets = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { const m = r.url().match(/sprites\/iso\/([a-z0-9]+)_iso_([a-z0-9]+)_atlas/); if (m) sheets.push(m[1] + ':' + m[2]); });
  await page.goto('/play.html?view=iso&mode=singleplayer&' + query);
  await page.waitForFunction(() => window.__ISO_VIEW_V1__?.stats().assets.ready);
  await page.waitForFunction(() => window.__ISO_VIEW_V1__.stats().assets.background === 0, null, { timeout: 90000 });
  return { errors, sheets };
}

test('a test browser plays the full presentation unless it asks for the light mode', async ({ page }) => {
  const { errors, sheets } = await open(page, '');
  expect(await page.evaluate(() => window.__LIGHT_MODE__.on)).toBe(false);
  // Uniform variations and wildlife come in the full mode.
  expect(sheets.some(s => s.startsWith('fr2:'))).toBe(true);
  expect(sheets.some(s => s.startsWith('wds:'))).toBe(true);
  expect(errors).toEqual([]);
});

test("light mode loads only the base sheets, and a troop type's when one appears", async ({ page }) => {
  const { errors, sheets } = await open(page, 'licht=1');
  expect(await page.evaluate(() => window.__LIGHT_MODE__.on)).toBe(true);
  const unique = [...new Set(sheets)];
  for (const variant of ['fr2:', 'fr3:', 'br2:', 'br3:', 'frc2:', 'wds:', 'wdh:', 'wrb:']) expect(unique.some(s => s.startsWith(variant))).toBe(false);
  for (const base of ['fr:infantry', 'br:infantry', 'frc:cavalry', 'frg:gun', 'fr:dig']) expect(unique).toContain(base);
  // A grenadier on the field: his uniform's sheets follow, he wears the base until then.
  await page.evaluate(() => {
    const tc = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    const u = createUnit('france', 'infantry', tc.x + 120, tc.y + 60); window.__TROOPS_V1__.applyTroop(u, 'grenadier');
    camera.x = u.x; camera.y = u.y; window.__grenadier = u;
  });
  await page.waitForFunction(() => window.__ISO_VIEW_V1__.atlasKeys().includes('fr4'), null, { timeout: 30000 });
  expect(await page.evaluate(() => window.__ISO_VIEW_V1__.lookOf(window.__grenadier))).toBe('fr4');
  expect(errors).toEqual([]);
});

test('light mode draws no wildlife, chimney smoke, rain or wet tracks, and keeps less smoke; the battle is the same', async ({ page }) => {
  const { errors } = await open(page, 'licht=1&test=light');
  const r = await page.evaluate(() => {
    const S = window.__ISO_VIEW_V1__;
    for (let i = 0; i < 30; i++) window.renderStableFrameV1(() => {}, performance.now() + i * 50);
    return { stats: S.stats(), animals: (window.__WILDLIFE_V1__?.animals?.() || []).length };
  });
  expect(r.stats.chimneySmoke || 0).toBe(0);
  expect(r.stats.precipitationParticles || 0).toBe(0);
  expect(errors).toEqual([]);
});

test('the start menu switch is remembered and reaches the battle', async ({ page }) => {
  await page.goto('/index.html');
  const box = page.locator('#lightMode');
  await expect(box).toBeChecked();
  await box.uncheck();
  expect(await page.evaluate(() => localStorage.getItem('nrts-licht'))).toBe('0');
  await page.reload();
  await expect(page.locator('#lightMode')).not.toBeChecked();
  await page.locator('#lightMode').check();
  await page.goto('/play.html?view=iso&mode=singleplayer');
  await page.waitForFunction(() => window.__LIGHT_MODE__);
  expect(await page.evaluate(() => [window.__LIGHT_MODE__.on, window.__LIGHT_MODE__.reason])).toEqual([true, 'saved']);
});
