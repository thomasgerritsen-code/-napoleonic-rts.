const { test, expect } = require('@playwright/test');
// Trees and shrubs lose their leaves in winter, evergreens carry snow, and in spring all is green again.
test('trees and shrubs stand bare in winter and only then', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=kaal&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const T = __BARE_TREES_V1__, wait = ms => new Promise(done => setTimeout(done, ms));
    const at = async t => { elapsed = t; for (let i = 0; i < 6; i++) { renderStableFrameV1(() => {}, performance.now()); await wait(90); } return T.stats(); };
    const spring = await at(10), units0 = JSON.stringify(units.map(u => [u.x, u.y, u.hp]));
    await at(500); for (let i = 0; i < 60 && T.stats().loaded < 22; i++) await wait(100);
    const autumn = await at(500), winter = await at(850), again = await at(970), after = await at(971);
    return { spring, autumn, winter, again, after, corn: T.image('field_ripe', 'winter'), leaf: T.image('oak', 'autumn'), same: units0 === JSON.stringify(units.map(u => [u.x, u.y, u.hp])) };
  });
  expect(r.spring).toEqual({ swaps: 0, loaded: 0 }); expect(r.autumn).toEqual({ swaps: 0, loaded: 22 }); expect(r.winter.swaps).toBeGreaterThan(5); expect(r.after.swaps).toBe(r.again.swaps);
  expect(r.corn).toBeNull(); expect(r.leaf).toBeNull(); expect(r.same).toBe(true); expect(errors).toEqual([]);
});
test('every winter plant has the frame of its leafy picture', async () => {
  const fs = require('node:fs'), props = JSON.parse(fs.readFileSync('graphics-lab/assets/iso/props/props.json')).props, shrubs = JSON.parse(fs.readFileSync('graphics-lab/assets/iso/shrubs/shrubs.json')).props;
  const LADEN = new Set(['gorse', 'juniper', 'reed', 'heather']), files = fs.readdirSync('graphics-lab/assets/iso/bare').map(f => f.replace('.webp', '')); expect(files.length).toBe(22);
  for (const k of files) {
    const b = fs.readFileSync(`graphics-lab/assets/iso/bare/${k}.webp`); expect(b.length).toBeLessThan(60_000); expect(b.toString('latin1', 12, 16)).toBe('VP8X');
    expect([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]).toEqual(props[k] ? [props[k].w, props[k].h] : LADEN.has(k) ? shrubs[k].src.slice(2) : [shrubs[k].w, shrubs[k].h]);
  }
});
