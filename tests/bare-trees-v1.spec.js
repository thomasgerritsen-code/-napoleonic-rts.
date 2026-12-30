const { test, expect } = require('@playwright/test');
// Leaf trees lose their leaves in winter, evergreens do not, and in spring all is green again.
test('leaf trees stand bare in winter and only then', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=kaal&licht=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  const r = await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; const T = __BARE_TREES_V1__, wait = ms => new Promise(done => setTimeout(done, ms));
    const at = async t => { elapsed = t; for (let i = 0; i < 6; i++) { renderStableFrameV1(() => {}, performance.now()); await wait(90); } return T.stats(); };
    const spring = await at(10), units0 = JSON.stringify(units.map(u => [u.x, u.y, u.hp]));
    await at(500); for (let i = 0; i < 60 && T.stats().loaded < 6; i++) await wait(100);
    const autumn = await at(500), winter = await at(850), again = await at(970), after = await at(971);
    return { spring, autumn, winter, again, after, evergreen: T.image('spruce', 'winter'), leaf: T.image('oak', 'autumn'), same: units0 === JSON.stringify(units.map(u => [u.x, u.y, u.hp])) };
  });
  expect(r.spring).toEqual({ swaps: 0, loaded: 0 }); expect(r.autumn).toEqual({ swaps: 0, loaded: 6 }); expect(r.winter.swaps).toBeGreaterThan(5); expect(r.after.swaps).toBe(r.again.swaps);
  expect(r.evergreen).toBeNull(); expect(r.leaf).toBeNull(); expect(r.same).toBe(true); expect(errors).toEqual([]);
});
test('every bare tree has the frame of its leafy picture', async () => {
  const fs = require('node:fs'), props = JSON.parse(fs.readFileSync('graphics-lab/assets/iso/props/props.json')).props;
  for (const k of ['oak', 'beech', 'birch', 'poplar', 'willow', 'hazel']) {
    const b = fs.readFileSync(`graphics-lab/assets/iso/bare/${k}.webp`); expect(b.length).toBeLessThan(60_000); expect(b.toString('latin1', 12, 16)).toBe('VP8X');
    expect([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]).toEqual([props[k].w, props[k].h]);
  }
});
