'use strict';
const { test, expect } = require('@playwright/test');

// The stock in the strip above the field, on phones from 320 px wide: nothing of it falls off the end.
for (const [name, width, height] of [['320', 320, 568], ['375', 375, 667], ['390', 390, 664], ['750 lying down', 750, 342]]) {
  test(`all the stock and the size of the army fit on a phone ${name} wide`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }), page = await context.newPage();
    await page.goto('/play.html?view=iso&mode=singleplayer&test=strook&licht=1');
    await page.waitForFunction(() => window.__RTS_DEBUG__ && document.body.classList.contains('phone-ui') && document.readyState === 'complete', null, { timeout: 60000 });
    for (const stock of [900, 9999, 12345]) {
      await page.evaluate(stock => {
        requestAnimationFrame = () => 0;
        for (const k in economies.france) if (k !== 'popCap') economies.france[k] = stock;
        updateHud(true); document.getElementById('population').textContent = '138/145';
      }, stock);
      await page.waitForTimeout(60);
      const seen = await page.evaluate(() => {
        const strip = document.querySelector('.topbar .resources'), r = strip.getBoundingClientRect();
        return { food: document.getElementById('food').textContent, off: [...strip.children].filter(e => { const c = e.getBoundingClientRect(); return c.width && c.right > r.right + 1; }).map(e => e.textContent.trim()) };
      });
      expect(seen).toEqual({ food: stock > 9999 ? '12k' : String(stock), off: [] });
    }
    await context.close();
  });
}
