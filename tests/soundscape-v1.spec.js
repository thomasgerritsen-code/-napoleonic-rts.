const { test, expect } = require('@playwright/test');
const bank = require('../src/systems/audio/sound-bank-v1.js');

test('every sound can be made: heard, never too loud, and loops close without a click', () => {
  for (const name of bank.names) for (let v = 0; v < bank.count(name); v++) {
    const { data, loop, rate } = bank.make(name, v); let peak = 0, power = 0, step = 0;
    for (let i = 0; i < data.length; i++) { const x = data[i]; if (!Number.isFinite(x)) throw new Error(`${name} ${v}: not a number`); peak = Math.max(peak, Math.abs(x)); power += x * x; if (i) step = Math.max(step, Math.abs(x - data[i - 1])); }
    expect(peak, name).toBeLessThanOrEqual(1); expect(Math.sqrt(power / data.length), name).toBeGreaterThan(.015); expect(data.length / rate, name).toBeLessThan(14);
    if (loop) expect(Math.abs(data[0] - data.at(-1)), name).toBeLessThanOrEqual(step); else expect(Math.abs(data.at(-1)), name).toBeLessThan(.02);
  }
});

test('silent until the player touches the field; then shots, guns and the land are heard, and the button is obeyed and remembered', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&licht=1&geluid=1'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  expect(await page.evaluate(() => __SOUNDSCAPE_V1__.stats())).toMatchObject({ on: false, ready: 0, played: {} });
  await page.mouse.click(550, 62); await page.waitForFunction(() => __SOUNDSCAPE_V1__.isOn() && __SOUNDSCAPE_V1__.stats().ready > 50, null, { timeout: 30000 });
  await page.waitForFunction(() => __SOUNDSCAPE_V1__.stats().loops.wind > 0, null, { timeout: 10000 });
  // Fired as the game does it: the reload clock jumps up.
  await page.evaluate(() => { const x = camera.x, y = camera.y; window.lot = [createUnit('france', 'infantry', x, y), createUnit('france', 'artillery', x + 60, y), createUnit('france', 'cavalry', x + 90, y + 50)]; units.push(...lot); });
  await page.waitForTimeout(500); await page.evaluate(() => { for (const u of lot) u.reload += 9; });
  await page.waitForFunction(() => { const p = __SOUNDSCAPE_V1__.stats().played; return p.musket && p.cannon && p.steel; }, null, { timeout: 10000 });
  // Far away is softer and duller, to the right is right.
  const at = await page.evaluate(() => [__SOUNDSCAPE_V1__.place(camera.x, camera.y), __SOUNDSCAPE_V1__.place(camera.x + 3000, camera.y)]);
  expect(at[1].gain).toBeLessThan(at[0].gain * .5); expect(at[1].cut).toBeLessThan(at[0].cut); expect(at[1].pan).toBeGreaterThan(.5);
  // A whole volley stays a handful of sounds.
  const more = await page.evaluate(() => { const n = __SOUNDSCAPE_V1__.stats().played.musket; for (let i = 0; i < 200; i++) __SOUNDSCAPE_V1__.shot({ x: camera.x, y: camera.y }, 'musket', true); return __SOUNDSCAPE_V1__.stats().played.musket - n; }); expect(more).toBeGreaterThan(3); expect(more).toBeLessThanOrEqual(7);
  const button = page.locator('#topdown-audio-toggle'); await expect(button).toHaveAttribute('aria-pressed', 'true'); await button.click(); await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => [__SOUNDSCAPE_V1__.isOn(), localStorage.getItem('nrts-sound-on')])).toEqual([false, '0']); expect(errors).toEqual([]);
});

test('the volume has sliders: under the button on a computer, in the menu on a phone; kept for next time', async ({ browser }) => {
  test.setTimeout(120000);
  for (const phone of [false, true]) {
    const page = await browser.newPage(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1200, height: 800 } }), errors = []; page.on('pageerror', e => errors.push(e.message));
    const ready = async () => { await page.goto('/play.html?view=iso&licht=1&geluid=1'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 }); }; await ready();
    if (phone) await page.locator('#mobileMenuBtn').click(); else await page.locator('#topdown-audio-toggle').hover();
    const slider = page.locator(`${phone ? '#phoneMenu' : '#soundPanel'} [data-volume=battle]`); await expect(slider).toBeVisible(); const box = await slider.boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(phone ? 390 : 1200);
    await slider.fill('0'); await page.evaluate(() => __SOUNDSCAPE_V1__.setOn(true)); await page.waitForTimeout(700);
    expect(await page.evaluate(() => { const b = __SOUNDSCAPE_V1__.tap().bus; return [b.battle.gain.value < .01, b.land.gain.value > .5]; })).toEqual([true, true]);
    await ready(); expect(await page.evaluate(() => __SOUND_VOLUME_V1__.values())).toEqual({ all: 60, battle: 0, land: 60 }); expect(errors).toEqual([]); await page.close();
  }
});

test('the sound sleeps with the page and a touch on the field of a phone wakes it; by hand it is switched on with a roll of the drum', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), errors = []; page.on('pageerror', e => errors.push(e.message));
  // As an iPhone has it: sound with the silent switch on only as playback; and a choice kept by the first version is no choice.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } }); localStorage.setItem('nrts-sound', '0'); });
  await page.goto('/play.html?view=iso&licht=1&geluid=1'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  const S = k => page.evaluate(k => __SOUNDSCAPE_V1__[k](), k); expect(await S('isOn')).toBe(false);
  await page.touchscreen.tap(195, 420); await page.waitForFunction(() => __SOUNDSCAPE_V1__.loud(), null, { timeout: 20000 }); expect(await page.evaluate(() => navigator.audioSession.type)).toBe('playback');
  await page.evaluate(() => __SOUNDSCAPE_V1__.tap().ctx.suspend()); expect([await S('isOn'), await S('loud')]).toEqual([true, false]);
  await page.touchscreen.tap(195, 420); await page.waitForFunction(() => __SOUNDSCAPE_V1__.loud(), null, { timeout: 20000 });
  const press = async () => { await page.locator('#mobileMenuBtn').click(); await page.locator('#phoneMenu [data-for=topdown-audio-toggle]').click(); };
  await press(); expect(await S('isOn')).toBe(false); expect(await page.evaluate(() => navigator.audioSession.type)).toBe('auto');
  await press(); await page.waitForFunction(() => __SOUNDSCAPE_V1__.isOn() && __SOUNDSCAPE_V1__.stats().played.roll > 0, null, { timeout: 20000 });
  expect(await page.evaluate(() => localStorage.getItem('nrts-sound-on'))).toBe('1'); expect(errors).toEqual([]); await page.close();
});
