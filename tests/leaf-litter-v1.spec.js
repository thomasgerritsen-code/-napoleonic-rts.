const { test, expect } = require('@playwright/test');

// Fallen leaves (leaf-litter-v1): there in autumn, in the ready-made ground picture, and only drawing.
test('leaves gather under the trees in autumn, keep off the road and are gone in winter', async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=blad&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__LEAF_LITTER_V1__ && document.readyState === 'complete', null, { timeout: 60000 });
  await page.waitForFunction(() => __ISO_VIEW_V1__.stats().roadDetail > 0, null, { timeout: 30000 });
  const r = await page.evaluate(() => {
    paused = true; const season = NRTS_CONFIG.seasons.seasonSeconds, L = __LEAF_LITTER_V1__, out = {};
    const c = buildings.find(b => b.side === 'france' && b.type === 'towncenter'); camera.x = c.x + 430; camera.y = c.y + 30; camera.zoom = 1;
    const battle = () => JSON.stringify([units.map(u => [u.x, u.y, u.hp]), resources.map(q => [q.x, q.y, q.amount]), buildings.map(b => b.hp)]), before = battle();
    const look = at => { elapsed = at; const was = L.stats().drawn; for (let i = 0; i < 24; i++) window.renderStableFrameV1(() => {}, performance.now()); return L.stats().drawn - was; };
    out.summer = look(season * 1.5); out.early = look(season * 2.15); const much = L.amount(__SEASONS_V1__.state()); out.late = look(season * 2.65); out.more = L.amount(__SEASONS_V1__.state()) > much && much > 0;
    out.still = look(season * 2.65);          // nothing changes: the picture is used again
    out.winter = look(season * 3.5); out.zero = L.amount(__SEASONS_V1__.state()); out.paints = L.stats().paints; out.same = before === battle(); return out;
  });
  expect(r.summer).toBe(0); expect(r.early).toBeGreaterThan(5); expect(r.late).toBeGreaterThan(5); expect(r.more).toBe(true);
  expect(r.still).toBe(0); expect(r.winter).toBe(0); expect(r.zero).toBe(0); expect(r.paints).toBe(6); expect(r.same).toBe(true); expect(errors).toEqual([]);
});
