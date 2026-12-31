const { test, expect } = require('@playwright/test');

async function town(page, light) {
  await page.goto(`/play.html?view=iso&licht=${light}&test=haard`);
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__HEARTH_SMOKE_V1__ && document.readyState === 'complete');
  await page.evaluate(() => {
    const c = buildings.find(b => b.side === 'france' && b.type === 'towncenter'); camera.x = c.x + 60; camera.y = c.y + 20; camera.zoom = 1.1;
    window.look = () => {                 // one frame, and every plume drawn in it
      const plain = CanvasRenderingContext2D.prototype.drawImage, seen = [];
      CanvasRenderingContext2D.prototype.drawImage = function (i, ...a) { if (i.width === 2048 && i.height === 192 && a.length === 8) seen.push({ frame: a[0] / 64, coal: a[1] > 0, x: a[4] + a[6] / 2, y: a[5] + a[7] * 91 / 96 }); return plain.call(this, i, ...a); };
      const before = JSON.stringify([elapsed, units.map(u => [u.x, u.y, u.hp]), buildings.map(b => b.hp)]);
      try { window.renderStableFrameV1(() => {}, performance.now()); } finally { CanvasRenderingContext2D.prototype.drawImage = plain; }
      return { seen, same: before === JSON.stringify([elapsed, units.map(u => [u.x, u.y, u.hp]), buildings.map(b => b.hp)]) };
    };
    window.__town = c;
  });
}

test('light mode: the chimneys of town hall and village smoke, one picture each, straight from the chimney', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await town(page, 1);
  await page.waitForFunction(() => look().seen.length >= 4);
  const r = await page.evaluate(() => {
    const now = look(), S = __ISO_VIEW_V1__.stats(), hall = now.seen.filter(p => Math.abs(p.x - 520) < 14 && Math.abs(p.y - 207) < 14).length;
    __town.hp = __town.maxHp * .4; const hurt = look().seen.length; __town.hp = __town.maxHp;
    camera.zoom = .4; const far = look().seen.length; camera.zoom = 1.1;
    return { n: now.seen.length, same: now.same, hall, puffs: S.chimneySmoke || 0, max: __HEARTH_SMOKE_V1__.max, hurt, far };
  });
  expect(r.n).toBeLessThanOrEqual(r.max); expect(r.puffs).toBe(0); expect(r.same).toBe(true);
  expect(r.hall).toBe(1);                     // the left chimney of the town hall, where it stands on the screen
  expect(r.hurt).toBeLessThan(r.n);           // shot up it has its own dark smoke (drawBuildingDamage)
  expect(r.far).toBe(0); expect(errors).toEqual([]);
});

test('the plume turns with the clock and is painted once', async ({ page }) => {
  await town(page, 1);
  await page.waitForFunction(() => look().seen.length >= 4);
  const r = await page.evaluate(async () => {
    const frames = new Set(); for (let i = 0; i < 8; i++) { frames.add(look().seen[0].frame); await new Promise(f => setTimeout(f, 90)); }
    return { frames: frames.size, paints: __HEARTH_SMOKE_V1__.stats().paints };
  });
  expect(r.frames).toBeGreaterThan(2); expect(r.paints).toBeLessThan(3);
});
