const { test, expect } = require('@playwright/test');

test('the fallen lie this way and that on the ground, and a shot hole is a lit pit with a wall of earth', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=slagveld&licht=1'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 90_000 });
  const r = await page.evaluate(() => {
    const R = __BATTLE_REMAINS_V1__, slopes = [], lengths = [];
    // A body lying straight across the screen, 40 px long, for many men and every fall.
    for (const fall of ['die', 'diefwd', 'dieside']) for (let id = 1; id < 200; id++) {
      const m = R.lies(id, fall + '_sw', 1); if (!m) { slopes.push(0); continue; }
      const tilt = { die: -6, diefwd: 2, dieside: 15 }[fall] * Math.PI / 180, x = 40 * Math.cos(tilt), y = 40 * Math.sin(tilt), X = m[0] * x + m[2] * y, Y = m[1] * x + m[3] * y;
      slopes.push(Math.atan(Y / X) * 180 / Math.PI); lengths.push(Math.hypot(X, Y) / 40);
    }
    // On his feet he is not turned; the horse of a rider is no man.
    const upright = R.lies(7, 'die_e', 0), other = R.lies(7, 'thrown_e', 1), same = JSON.stringify(R.lies(9, 'die_s', 1)) === JSON.stringify(R.lies(9, 'die_s', 1));
    // The hole: its light and its middle.
    const pits = Array.from({ length: 6 }, (_, i) => {
      const c = document.createElement('canvas'); c.width = 200; c.height = 120; const g = c.getContext('2d'); __FIELD_MARKS_V1__.crater(g, 100, 60, 44, 1, (i + .5) / 997);
      const d = g.getImageData(0, 0, 200, 120).data, L = (x, y) => { let s = 0, n = 0; for (let a = -3; a < 4; a++) for (let b = -3; b < 4; b++) { const o = ((y + b) * 200 + x + a) * 4; if (d[o + 3] > 120) { s += d[o] + d[o + 1] + d[o + 2]; n++; } } return n ? s / n / 3 : 0; };
      return { pit: L(97, 57), wall: L(113, 68), rim: d[(4 * 200 + 4) * 4 + 3] };
    });
    return { min: Math.min(...slopes), max: Math.max(...slopes), flat: slopes.filter(s => Math.abs(s) < 5).length / slopes.length, short: Math.min(...lengths), long: Math.max(...lengths), upright, other, same, pits };
  });
  console.log('FIELD', JSON.stringify(r));
  expect(r.min).toBeLessThan(-22); expect(r.max).toBeGreaterThan(22); expect(r.min).toBeGreaterThan(-48); expect(r.max).toBeLessThan(48); expect(r.flat).toBeLessThan(.45);
  expect(r.short).toBeGreaterThan(.45); expect(r.long).toBeLessThan(1.25); expect(r.upright).toBe(null); expect(r.other).toBe(null); expect(r.same).toBe(true);
  for (const p of r.pits) { expect(p.pit).toBeLessThan(70); expect(p.wall).toBeGreaterThan(p.pit * 1.25); expect(p.rim).toBe(0); }
  expect(errors).toEqual([]);
});
