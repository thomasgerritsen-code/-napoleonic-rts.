const { test, expect } = require('@playwright/test');
// In a fight the words over the regiments stand clear of each other, and a place's name gives way.
test('regiment words do not overlap and the name of the place moves out of the fight and back', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.__NRTS_HUMAN_BRITAIN__ = true; const base = CanvasRenderingContext2D.prototype.fillText; window.SAID = [];
    CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...a) { if (/^W\d/.test(t)) { const w = this.measureText(t).width / 2; SAID.push([t, x - w, y - 11, x + w, y]); if (SAID.length > 4) SAID.shift(); } return base.call(this, t, x, y, ...a); };
  });
  await page.goto('/play.html?view=iso&test=labels', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__TERRITORIES__?.state()?.points?.length === 3 && window.__BATTLE_COHESION_V1__, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    const wait = ms => new Promise(done => setTimeout(done, ms)), t = __TERRITORIES__.state().points[1], seen = () => __ISO_VIEW_V1__.stats().placeNames?.[t.label];
    for (const u of units) u.dead = true; isVisibleToFrance = () => true; camera.x = t.x; camera.y = t.y + 30; camera.zoom = 1; clampCamera(); await wait(500); const calm = seen();
    const mk = (side, x, y) => createRegiment(side, [...Array.from({ length: 24 }, (_, i) => createUnit(side, 'infantry', x + (i / 12 | 0) * 15, y + (i % 12 - 6) * 12)), createUnit(side, 'officer', x - 14, y), createUnit(side, 'drummer', x - 14, y + 14)]);
    const R = [mk('france', t.x - 30, t.y), mk('france', t.x - 20, t.y + 12), mk('britain', t.x + 20, t.y + 5), mk('britain', t.x + 30, t.y + 20)];
    window.__BATTLE_COHESION_V1__ = { ...__BATTLE_COHESION_V1__, label: reg => R.includes(reg) ? 'W' + R.indexOf(reg) + ' TREKT TERUG' : '' }; await wait(700);
    const words = [...SAID], fight = seen(); for (const u of units) u.dead = true; await wait(1900);
    let crossed = 0; for (let i = 0; i < words.length; i++) for (let j = 0; j < i; j++) { const a = words[i], b = words[j]; if (a[1] < b[3] && a[3] > b[1] && a[2] < b[4] && a[4] > b[2]) crossed++; }
    return { calm, fight, after: seen(), said: new Set(words.map(w => w[0])).size, crossed };
  });
  expect(r).toEqual({ calm: 'above', fight: 'below', after: 'above', said: 4, crossed: 0 }); expect(errors).toEqual([]);
});
