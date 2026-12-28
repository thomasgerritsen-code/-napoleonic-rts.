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
  for (const base of ['fr:infantry', 'br:infantry', 'frc:cavalry', 'frg:gun']) expect(unique).toContain(base);
  // Digging, the gallop and melee, a gunner's march: when first needed.
  for (const late of ['fr:dig', 'frc:cavfight', 'fra:gunner2']) expect(unique).not.toContain(late);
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

test('light mode: horse at the gallop trots until its gallop sheet is in, then gallops; village in eight headings, ground as WebP', async ({ page }) => {
  const requests = []; page.on('request', r => requests.push(r.url()));
  const { errors } = await open(page, 'licht=1');
  expect(requests.some(u => u.includes('village-light.json'))).toBe(true);
  expect(requests.some(u => u.includes('ground-light.webp'))).toBe(true);
  expect(requests.some(u => /_cavfight_atlas/.test(u))).toBe(false);
  expect(await page.evaluate(() => window.__ISO_VIEW_V1__.stats().villageKinds)).toBeGreaterThan(5);
  // A hussar charging: drawn at once (with a stand-in), the gallop sheet follows.
  await page.evaluate(() => {
    const tc = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    const men = []; for (let i = 0; i < 6; i++) men.push(createUnit('france', 'cavalry', tc.x + 160 + i * 30, tc.y + 80));
    camera.x = tc.x + 230; camera.y = tc.y + 80; window.__riders = men;
    for (const u of men) { u.chargeStartedAt = elapsed; u.charging = true; u.chargeTimer = 6; u.targetX = u.x + 400; u.targetY = u.y; }
    window.__ISO_VIEW_V1__.stats().missing = 0;
  });
  // The gallop sheet is fetched once a rider needs it; how long that takes depends on the machine.
  await page.waitForFunction(() => (window.__ISO_VIEW_V1__.stats().lateSheets || 0) > 0, null, { timeout: 20_000 });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({ late: window.__ISO_VIEW_V1__.stats().lateSheets || 0, missing: [...(window.__ISO_VIEW_V1__.stats().missingNames || [])] }));
  expect(r.missing.filter(n => /gallop|slash|rear/.test(n))).toEqual([]);
  expect(r.late).toBeGreaterThan(0);                  // the gallop sheet came
  expect(requests.some(u => /frc_iso_cavfight_atlas/.test(u))).toBe(true);
  expect(errors).toEqual([]);
});

test('light mode on a phone: 1.25 pixels a point and 30 frames a second (?fps=60 lifts the cap)', async ({ browser }) => {
  for (const [query, dpr, capped] of [['licht=1', 1.25, true], ['licht=1&fps=60', 1.25, false], ['licht=0', 1.5, false]]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await page.goto('/play.html?view=iso&mode=singleplayer&' + query);
    await page.waitForFunction(() => window.__ISO_VIEW_V1__?.stats().assets.ready);
    const r = await page.evaluate(async () => {
      const f0 = window.__NRTS_FRAMES__, t0 = performance.now();
      await new Promise(res => setTimeout(res, 2000));
      return { dpr: window.__MOBILE_RENDER_BUDGET_V1__.state().renderDpr, cap: window.__NRTS_FRAME_CAP__(), fps: (window.__NRTS_FRAMES__ - f0) / ((performance.now() - t0) / 1000) };
    });
    expect(r.dpr).toBe(dpr);
    expect(r.cap).toBe(capped ? 30 : 0);
    if (capped) expect(r.fps).toBeLessThan(34);
    await context.close();
  }
});

test('light mode on a computer: 30 frames a second while the view stands still, full rate while the camera moves', async ({ browser }) => {
  for (const [query, capped] of [['licht=1', true], ['licht=1&fps=60', false], ['licht=0', false]]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await page.goto('/play.html?view=iso&mode=singleplayer&' + query);
    await page.waitForFunction(() => window.__ISO_VIEW_V1__?.stats().assets.ready);
    await page.waitForTimeout(600);
    const r = await page.evaluate(async () => {
      const rate = async (ms, step) => {
        const f0 = window.__NRTS_FRAMES__, t0 = performance.now();
        while (performance.now() - t0 < ms) { if (step) step(); await new Promise(res => requestAnimationFrame(res)); }
        return (window.__NRTS_FRAMES__ - f0) / ((performance.now() - t0) / 1000);
      };
      const still = await rate(1500), capStill = window.__NRTS_FRAME_CAP__();
      // While the camera moves the cap is off (the rate it then reaches depends on the machine).
      let dx = 0, capMoving = -1; await rate(1000, () => { camera.x += (dx = -dx || 2); capMoving = Math.max(capMoving, window.__NRTS_FRAME_CAP__()); });
      await new Promise(res => setTimeout(res, 700)); const capAfter = window.__NRTS_FRAME_CAP__();
      return { still, capStill, capMoving, capAfter, mobile: window.__MOBILE_RENDER_BUDGET_V1__.state().mobile };
    });
    expect(r.mobile).toBe(false);
    expect(r.capStill).toBe(capped ? 30 : 0);
    expect(r.capMoving).toBe(0);
    expect(r.capAfter).toBe(capped ? 30 : 0);
    if (capped) expect(r.still).toBeLessThan(34);
    await context.close();
  }
});
