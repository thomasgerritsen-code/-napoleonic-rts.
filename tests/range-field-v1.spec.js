const { test, expect } = require('@playwright/test');
// The field of fire of the chosen regiments: a light shape that looks as before. Display only.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=bereik&gl=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__TROOPS_V1__, null, { timeout: 60_000 });
  await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; await new Promise(r => setTimeout(r, 200));
    for (const u of units) if (u.type !== 'worker') u.dead = true;
    const men = []; for (let i = 0; i < 48; i++) men.push(createUnit('france', 'infantry', 3600 + (i % 3) * 14, 2100 + (i / 3 | 0) * 13));
    selectedUnits.clear(); men.forEach(u => selectedUnits.add(u)); window.men = men;
    camera.x = 3600; camera.y = 2200; camera.zoom = 1; clampCamera();
    window.shapes = []; const F = ctx.fill, K = ctx.stroke;
    ctx.fill = function (p) { if (p instanceof Path2D) shapes.push(['fill', p]); return F.apply(this, arguments); };
    ctx.stroke = function (p) { if (p instanceof Path2D) shapes.push(['stroke', p]); return K.apply(this, arguments); };
    window.shot = () => { shapes.length = 0; renderStableFrameV1(() => {}, performance.now()); return { ...__ISO_VIEW_V1__.stats() }; };
  });
  return errors;
}
test('the field covers what every man reaches, and no more', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const s = shot(), field = shapes.find(x => x[0] === 'fill')[1], R = TYPES.infantry.range * (__TROOPS_V1__.kinds[men[0].troop]?.range || 1), SQ = 0.5;
    const g = document.createElement('canvas').getContext('2d'), at = men.map(u => __ISO_VIEW_V1__.screenOf(u.x, u.y)); let wrong = 0, inside = 0, outside = 0;
    for (let y = 0; y < innerHeight; y += 12) for (let x = 0; x < innerWidth; x += 12) {
      const d = Math.min(...at.map(p => Math.hypot(p.x - x, (p.y - y) / SQ))), on = g.isPointInPath(field, x, y);
      if (d < R - 6) { inside++; if (!on) wrong++; } else if (d > R + 2) { outside++; if (on) wrong++; }
    }
    return { wrong, inside, outside, rings: s.rangeRings, arcs: s.rangeArcs, R };
  });
  expect(r.rings).toBe(48); expect(r.inside).toBeGreaterThan(200); expect(r.outside).toBeGreaterThan(200);
  expect(r.wrong).toBe(0); expect(r.arcs).toBeLessThan(60); expect(errors).toEqual([]);
});
test('it is worked out anew when the men walk or the zoom changes, not when the camera pans', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const wait = () => new Promise(r => setTimeout(r, 200)), built = async f => { const n = shot().rangeBuilds; f(); await wait(); return shot().rangeBuilds - n; };
    shot(); await wait();
    return { still: await built(() => {}), pan: await built(() => { camera.x += 40; }), walk: await built(() => men.forEach(u => u.x += 20)), zoom: await built(() => { camera.zoom = 1.2; }) };
  });
  expect(r).toEqual({ still: 0, pan: 0, walk: 1, zoom: 1 });
});
