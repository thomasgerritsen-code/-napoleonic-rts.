const { test, expect } = require('@playwright/test');
test.describe.configure({ timeout: 150000 });

// The WebGL scene (?gl=1): the depth-sorted scene is drawn by the graphics chip
// into a page layer of its own, with nothing copied back into a 2D canvas; what
// is still drawn by hand is laid in only where it is drawn.
async function open(page, query) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.glClock = 10000; window.glRAF = true; performance.now = () => glClock;
    const raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = fn => raf(() => { if (glRAF) fn(glClock); });
  });
  await page.goto(`/play.html?view=iso&mode=singleplayer&test=gl-scene${query}`);
  await page.waitForFunction(() => window.__ISO_VIEW_V1__?.stats().assets.ready && __ISO_VIEW_V1__.stats().assets.background === 0 && __ISO_VIEW_V1__.stats().ground);
  await page.evaluate(() => {
    glRAF = false;
    window.glFrame = () => { glClock += 50; renderStableFrameV1(() => {}, glClock); return __ISO_VIEW_V1__.stats(); };
    // Workers and the AI stand still: only what is placed here is in the picture.
    for (const u of units) u.dead = true;
    const tc = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    const men = []; for (let i = 0; i < 16; i++) men.push(createUnit('france', 'infantry', tc.x + 200 + (i % 8) * 18, tc.y + Math.floor(i / 8) * 20));
    men.push(createUnit('france', 'officer', tc.x + 170, tc.y)); createRegiment('france', men);
    camera.x = tc.x + 150; camera.y = tc.y + 40; camera.zoom = 1;
    for (let i = 0; i < 80; i++) glFrame();
  });
  return errors;
}
// One frame and, in the same task, the picture as the eye sees it: the canvases in page order.
const frameAndPicture = () => {
  const s = glFrame(), game = document.getElementById('game'), out = document.createElement('canvas');
  out.width = 300; out.height = 200; const g = out.getContext('2d');
  for (const id of ['game', 'iso-gl', 'iso-fx']) {
    const c = document.getElementById(id); if (c && getComputedStyle(c).display !== 'none') g.drawImage(c, 0, 0, game.width, game.height, 0, 0, 300, 200);
  }
  return { scene: s.glScene, gl: window.__ISO_GL_SCENE_V1__?.stats(), pixels: Array.from(g.getImageData(0, 0, 300, 200).data) };
};

test('the WebGL scene draws the battlefield as the canvas does, laying in hand drawing only where it is', async ({ page }) => {
  // One page (the woods are laid out afresh on every load): the same frame with the WebGL scene and without.
  const errors = await open(page, '&gl=1');
  const before = await page.evaluate(() => window.__ISO_GL_SCENE_V1__.stats());
  const on = await page.evaluate(frameAndPicture);
  await page.evaluate(() => { __ISO_GL_SCENE_V1__.setPaused(true); glClock -= 50; });
  const off = await page.evaluate(frameAndPicture);
  expect(on.scene).toBe(true); expect(off.scene).toBe(false);
  expect(on.gl.active).toBe(true); expect(on.gl.lastError).toBeNull();
  expect(on.gl.sprites - before.sprites).toBeGreaterThan(20);
  // Hand drawing is laid in by its own small area, never the whole screen at a time.
  const inserts = on.gl.inserts - before.inserts, pixels = on.gl.insertPixels - before.insertPixels;
  if (inserts) expect(pixels / inserts).toBeLessThan(900 * 600 * 0.25);
  // The same picture: few pixels differ by more than a trace.
  let differ = 0, sum = 0;
  for (let i = 0; i < on.pixels.length; i += 4) {
    const d = Math.abs(on.pixels[i] - off.pixels[i]) + Math.abs(on.pixels[i + 1] - off.pixels[i + 1]) + Math.abs(on.pixels[i + 2] - off.pixels[i + 2]);
    sum += d; if (d > 60) differ++;
  }
  const n = on.pixels.length / 4;
  console.log('GL vs canvas', JSON.stringify({ differ: differ / n, mean: sum / n / 3, inserts, pixels }));
  expect(differ / n).toBeLessThan(0.01);
  expect(sum / n / 3).toBeLessThan(2);
  expect(errors).toEqual([]);
});

test('without a graphics chip a computer keeps the canvas: the WebGL scene stays off and its layers hidden', async ({ page }) => {
  const errors = await open(page, '');
  const r = await page.evaluate(() => ({ scene: glFrame().glScene, display: getComputedStyle(document.getElementById('iso-gl')).display, active: window.__ISO_GL_SCENE_V1__.active() }));
  expect(r).toEqual({ scene: false, display: 'none', active: false });
  expect(errors).toEqual([]);
});

test('on a phone wounded men, a trench and a whole fort stay a handful of copies to the chip a frame', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const measure = page => page.evaluate(async () => {
    const wait = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
    paused = true; await wait(60);
    const S = __ISO_GL_SCENE_V1__, a = S.stats(); await wait(10); const b = S.stats(), n = b.frames - a.frames;
    return { active: b.active, copies: (b.inserts - a.inserts) / n, uploads: b.uploads - a.uploads, fallbacks: b.fallbacks - a.fallbacks, sprites: (b.sprites - a.sprites) / n, bytes: b.bytes, budget: b.budget };
  });
  // Ten wounded and a regiment in its trench. (Each man used to be a copy of the whole screen.)
  const field = await context.newPage();
  await field.goto('/play.html?view=iso&test=gl-cost&licht=1');
  await field.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 90_000 });
  const lying = await field.evaluate(() => {
    const O = __REGIMENT_ORDERS_V1__, X = 3700, Y = 2300, us = [];
    for (let i = 0; i < 14; i++) us.push(createUnit('france', 'infantry', X + (i % 7) * 20, Y + (i < 7 ? 0 : 18)));
    us.push(createUnit('france', 'officer', X - 20, Y)); us.push(createUnit('france', 'drummer', X - 20, Y + 10));
    const reg = createRegiment('france', us); arrangeFacingRegimentV146(reg, X, Y, 'line', Math.PI / 2); selectWholeRegiment(reg); O.toggleDefend();
    for (let k = 0; k < 45; k++) __RTS_DEBUG__.tick(1);
    for (let i = 0; i < 10; i++) __MEDICS_V1__.wounded().push({ id: 9000 + i, u: us[0], side: 'france', x: X - 120 + i * 24, y: Y + 110, state: 'lying', since: elapsed, t: 0 });
    camera.x = X; camera.y = Y; camera.zoom = .7; return O.trenches().length;
  });
  expect(lying).toBe(1);
  const f = await measure(field); expect(f.active).toBe(true);
  expect(await field.evaluate(() => __ISO_VIEW_V1__.stats().wounded)).toBeGreaterThanOrEqual(10); expect(f.copies).toBeLessThanOrEqual(1);
  // The cut and its bank are kept as two pictures, painted once; while men still dig a new pair comes now and then.
  const kept = await field.evaluate(() => __TRENCH_PICTURES_V1__.stats()); expect(kept.kept).toBe(2);
  expect((await measure(field)).copies).toBeLessThanOrEqual(1);
  expect((await field.evaluate(() => __TRENCH_PICTURES_V1__.stats())).painted).toBe(kept.painted);
  await field.evaluate(() => { __REGIMENT_ORDERS_V1__.trenches()[0].progress = .603; }); await measure(field);
  await field.evaluate(() => { __REGIMENT_ORDERS_V1__.trenches()[0].progress = .607; }); await measure(field);
  expect((await field.evaluate(() => __TRENCH_PICTURES_V1__.stats())).painted).toBe(kept.painted + 2);
  // While the zoom moves they are stretched, and nothing is painted by hand or anew for each frame; at rest they are sharp again.
  const zoomed = await field.evaluate(() => {
    const T = __TRENCH_PICTURES_V1__, G = __ISO_GL_SCENE_V1__; let now = performance.now() + 5000; const one = () => { now += 33; renderStableFrameV1(() => {}, now); };
    for (let i = 0; i < 20; i++) one(); const a = T.stats(), g = G.stats();
    for (let i = 0; i < 40; i++) { camera.zoom *= 1.015; one(); } const b = T.stats(), h = G.stats(); for (let i = 0; i < 20; i++) one(); const c = T.stats(); one();
    return { moving: b.painted - a.painted, stretched: b.stretched - a.stretched, copies: (h.inserts - g.inserts) / 40, byHand: h.fallbacks - g.fallbacks, rest: T.stats().stretched - c.stretched, kept: c.kept };
  });
  expect(zoomed.moving).toBeLessThanOrEqual(4); expect(zoomed.stretched).toBeGreaterThan(50); expect(zoomed.copies).toBeLessThanOrEqual(1); expect(zoomed.byHand).toBe(0); expect(zoomed.rest).toBe(0); expect(zoomed.kept).toBe(2);
  await field.close();
  // A fort is a hundred little pieces: they share the chip's memory and stay in it.
  const fort = await context.newPage();
  await fort.goto('/play.html?view=iso&test=gl-fort&scenario=verdedig&licht=1');
  await fort.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__FORT_SCENARIO_V1__, null, { timeout: 90_000 });
  await fort.waitForTimeout(1500);
  await fort.evaluate(() => { camera.x = 4900; camera.y = 2350; camera.zoom = .45; });
  const v = await measure(fort);
  expect(v.sprites).toBeGreaterThan(80); expect(v.fallbacks).toBe(0); expect(v.uploads).toBe(0); expect(v.copies).toBeLessThanOrEqual(3); expect(v.bytes).toBeLessThan(v.budget);
  await context.close();
});

test('a layer with nothing on it is not laid over the field', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await page.goto('/play.html?view=iso&test=1&licht=1&gl=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && document.readyState === 'complete' && window.__FORT_PLACE_V1__ && window.__FACING_ARROW_V1__);
  const shown = id => page.evaluate(id => document.getElementById(id).style.display !== 'none', id);
  expect(await shown('fort-place-layer')).toBe(false);
  expect(await shown('facing-arrow-layer')).toBe(false);
  const fx = await page.evaluate(() => {
    const S = window.__ISO_GL_SCENE_V1__, out = [], frame = draw => { S.beginFrame(innerWidth, innerHeight, 1, performance.now()); S.show(true); if (draw) { S.fxCtx.fillStyle = '#fff'; S.fxCtx.fillRect(5, 5, 9, 9); } S.settleFx(); return [S.fx.style.display !== 'none', S.fxCtx.getImageData(8, 8, 1, 1).data[3]]; };
    for (let i = 0; i < 25; i++) frame(false); out.push(frame(false)); out.push(frame(true)); out.push(frame(false)); for (let i = 0; i < 25; i++) frame(false); out.push(frame(false)); return out;
  });
  expect(fx).toEqual([[false, 0], [true, 255], [true, 0], [false, 0]]);
});

test('the chip cuts a man in a trench off along the line of its near bank, as a clip would', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await page.goto('/play.html?view=iso&test=1&licht=1&gl=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && document.readyState === 'complete');
  const worst = await page.evaluate(() => {
    const S = window.__ISO_GL_SCENE_V1__, red = document.createElement('canvas'), out = document.createElement('canvas'), g = out.getContext('2d');
    red.width = 700; red.height = 90; const r = red.getContext('2d'); r.fillStyle = '#f00'; r.fillRect(0, 0, 700, 90); out.width = 300; out.height = 200;
    // Over the picture, through its top and its foot, and ending within it (beside the line nothing is cut).
    const line = [[30, 150], [60, 90], [100, 20], [140, 60], [150, 200], [200, 100]], at = (x, y) => {
      if (x < 20 || x >= 270 || y < 40 || y >= 130) return false; if (x < 30 || x > 200) return true;
      const i = line.findIndex((p, k) => x >= p[0] && x <= line[k + 1][0]), [a, b] = [line[i], line[i + 1]]; return y < a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
    };
    S.beginFrame(innerWidth, innerHeight, 1, performance.now()); S.show(true);
    S.cut(line); S.draw(red, [20, 40, 250, 90]); S.cut(null); S.flush(); g.drawImage(S.layer, 0, 0);
    const d = g.getImageData(0, 0, 300, 200).data; let wrong = 0;
    for (let y = 0; y < 200; y++) for (let x = 0; x < 300; x++) { const in4 = [[-1, -1], [2, -1], [-1, 2], [2, 2]].map(q => at(x + q[0], y + q[1])); if (in4.every(v => v === in4[0]) && (d[(y * 300 + x) * 4 + 3] > 128) !== in4[0]) wrong++; }
    return wrong;
  });
  expect(worst).toBeLessThan(40);
});
