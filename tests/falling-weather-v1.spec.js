'use strict';
const { test, expect } = require('@playwright/test');

async function open(page, licht = 1) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`/play.html?view=iso&test=falling&licht=${licht}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && document.readyState === 'complete', null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0; window.sky = { rain: 0, snow: 0 };
    const S = __SEASONS_V1__, W = __WEATHER_V1__;
    window.__SEASONS_V1__ = Object.freeze({ ...S, state: () => ({ ...S.state(), snow: sky.snow }) });
    window.__WEATHER_V1__ = Object.freeze({ ...W, state: () => ({ ...W.state(), rain: sky.rain }) });
    let at = performance.now();
    window.look = (rain, snow, n = 4) => {
      Object.assign(sky, { rain, snow }); for (let i = 0; i < n; i++) renderStableFrameV1(() => {}, at += 40);
      return [0, 1].map(i => { const e = document.getElementById(`iso-falling-${i}`); return e && { display: e.style.display, at: e.style.transform, over: e.getBoundingClientRect().left <= 0 && e.getBoundingClientRect().top <= 0 && e.getBoundingClientRect().right >= innerWidth && e.getBoundingClientRect().bottom >= innerHeight }; });
    };
  });
  return errors;
}

test('in light mode rain and snow come down on two sheets that are painted once and only shifted', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const F = __FALLING_WEATHER_V1__, out = {}; out.dry = look(0, 0); out.a = look(1, 0); out.kind = F.stats().showing; const p = F.stats().painted; out.b = look(1, 0, 30); out.repaint = F.stats().painted - p;
    out.snow = look(1, 1); out.cold = F.stats().showing; out.after = look(0, 1); out.particles = __ISO_VIEW_V1__.stats().precipitationParticles;
    F.draw({ rain: 1, snow: 0, wind: 1, now: 9, width: innerWidth, height: innerHeight }); const c = document.getElementById('iso-falling-0'), g = c.getContext('2d'), px = (x, y) => [...g.getImageData(x, y, 40, 40).data].join();
    out.seamless = px(100, 100) === px(356, 100) && px(100, 100) === px(100, 356); out.ink = g.getImageData(0, 0, 256, 256).data.some(v => v > 0);
    __ISO_VIEW_V1__.setOn(false); look(1, 0, 1); out.off = c.style.display; return out;
  });
  expect(r.dry).toEqual([null, null]); expect(r.kind).toBe('rain'); expect(r.cold).toBe('snow'); expect(r.repaint).toBe(0);
  for (const i of [0, 1]) { expect(r.a[i]).toMatchObject({ display: 'block', over: true }); expect(r.b[i].over).toBe(true); expect(r.b[i].at).not.toBe(r.a[i].at); expect(r.after[i].display).toBe('none'); }
  expect(r).toMatchObject({ particles: 0, seamless: true, ink: true, off: 'none' }); expect(errors).toEqual([]);
});

test('the full mode keeps its own drops', async ({ page }) => {
  await open(page, 0);
  const r = await page.evaluate(() => ({ sheets: look(1, 0), drops: __ISO_VIEW_V1__.stats().rainDrops }));
  expect(r.sheets).toEqual([null, null]); expect(r.drops).toBeGreaterThan(0);
});
