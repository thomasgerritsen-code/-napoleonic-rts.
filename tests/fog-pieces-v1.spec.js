const { test, expect } = require('@playwright/test');
// The veil over unseen ground is made in pieces and no oftener than it changes. Display only.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=mist&gl=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(async () => {
    window.requestAnimationFrame = () => 0; await new Promise(r => setTimeout(r, 300));
    camera.x = 3000; camera.y = 2400; camera.zoom = 1; clampCamera();
    window.frame = async (ms = 0) => { if (ms) await new Promise(r => setTimeout(r, ms)); renderStableFrameV1(() => {}, performance.now()); return __ISO_VIEW_V1__.stats(); };
    window.settle = async () => { for (let i = 0; i < 12; i++) await frame(60); };
    window.man = createUnit('france', 'infantry', 3000, 2400);
    window.pixels = () => ['iso-fog', 'iso-map'].map(id => { const c = document.getElementById(id), k = c.width / parseFloat(c.style.width), m = new DOMMatrix(getComputedStyle(c).transform);
      return c.getContext('2d').getImageData(-m.e / m.a * k, -m.f / m.a * k, innerWidth / m.a * k, innerHeight / m.a * k).data; });
  });
  return errors;
}
test('in pieces it becomes the same picture as all at once', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(async () => {
    await frame(); man.x += 160; markExploredV06(); await settle(); await frame(950); await settle(); const pieces = pixels();
    const g = document.getElementById('iso-fog').width; view_reset(); await frame(); const whole = pixels();
    function view_reset() { __ISO_VIEW_V1__.setOn(false); __ISO_VIEW_V1__.setOn(true); }
    return { g, off: pieces.map((a, k) => { let n = 0; for (let i = 0; i < a.length; i++) n = Math.max(n, Math.abs(a[i] - whole[k][i])); return n; }), drawn: pieces.map(a => a.some(v => v > 0)) };
  });
  expect(r.drawn).toEqual([true, true]); for (const n of r.off) expect(n).toBeLessThanOrEqual(3); expect(errors).toEqual([]);
});
test('men walking over known ground renew the shade, not the paper; with nothing unknown in view the map stays away', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(async () => {
    camera.zoom = .32; clampCamera(); await frame(); await settle(); await frame(950); await settle();      // so far off that the staff map lies over it
    man.x += 12; await frame(240); for (let i = 0; i < 4; i++) await frame(); const a = __ISO_VIEW_V1__.stats(); man.x += 12; await frame(240); await frame(); const b = __ISO_VIEW_V1__.stats(), map = document.getElementById('iso-map');
    const was = map.style.display, cells = [...exploredCells]; for (let x = -2; x < 90; x++) for (let y = -2; y < 90; y++) exploredCells.add(`${x},${y}`);
    camera.zoom = 1; clampCamera(); await settle(); const known = map.style.display, free = __ISO_VIEW_V1__.stats().paperFree;
    exploredCells.clear(); cells.forEach(c => exploredCells.add(c)); camera.zoom = .32; clampCamera(); await settle();
    return { shade: b.cloudBuilds - a.cloudBuilds, paper: b.paperBuilds - a.paperBuilds, was, known, free, back: map.style.display, paint: pixels()[1].some(v => v > 0) };
  });
  expect(r).toEqual({ shade: 1, paper: 0, was: 'block', known: 'none', free: true, back: 'block', paint: true }); expect(errors).toEqual([]);
});
test('the order buttons are not built anew for every number that changes, but at once for another choice', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const men = []; for (let i = 0; i < 12; i++) men.push(createUnit('france', 'infantry', 3000 + i * 12, 2450)); men.push(createUnit('france', 'officer', 3000, 2470), createUnit('france', 'drummer', 3020, 2470)); createRegiment('france', men);
    selectedUnits.clear(); men.forEach(u => selectedUnits.add(u)); actionSignature = ''; updateHud(true); const first = actionsEl.querySelector('[data-action="bayonet"]');
    economies.france.food += 5; updateHud(); const same = actionsEl.querySelector('[data-action="bayonet"]') === first;
    selectedUnits.clear(); updateHud(); return { same, gone: !actionsEl.querySelector('[data-action="bayonet"]') };
  });
  expect(r).toEqual({ same: true, gone: true });
});
