const { test, expect, devices } = require('@playwright/test');
test.describe.configure({ timeout: 90000 });

// Blusvlucht (blusvlucht/index.html): the page around the rules that
// tests/headless/blusvlucht.test.js covers.
async function open(page, query = '') {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/blusvlucht/index.html' + query);
  await page.waitForFunction(() => window.__BLUS__ && document.getElementById('loading').hidden, null, { timeout: 60000 });
  return errors;
}
const plane = page => page.evaluate(() => { const g = window.__BLUS__.game, s = g.plane; return { x: s.p[0], y: s.p[1], speed: s.speed, bank: s.bank, water: s.water, throttle: s.throttle, crashed: s.crashed, on: s.on, dropped: g.dropped, time: g.time }; });

test('the menu shows a flying plane, a mission starts and the world is drawn', async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByRole('heading', { name: 'Blusvlucht' })).toBeVisible();
  await page.getByRole('button', { name: /Oefenvlucht/ }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#hint')).toContainText('water');
  await page.waitForFunction(() => window.__BLUS__.game.time > 0.5);
  const s = await page.evaluate(() => ({ tri: window.__BLUS__.renderer.info.render.triangles, burning: window.__BLUS__.game.fire.burning.size }));
  expect(s.tri).toBeGreaterThan(100000); expect(s.burning).toBeGreaterThan(3);
  expect(errors).toEqual([]);
});

test('the keyboard flies: gas on the runway, banking, dropping, camera and pause', async ({ page }) => {
  const errors = await open(page, '?missie=dorp');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__BLUS__.game.plane.speed > 12, null, { timeout: 40000 });
  await page.keyboard.up('KeyW');
  expect((await plane(page)).throttle).toBeGreaterThan(0.5);
  // On to the air, with a full tank over the island.
  await page.evaluate(() => { const s = window.__BLUS__.game.plane; s.on = null; s.p = [1500, 420, 600]; s.v = [-75, 0, 0]; s.water = 6000; });
  await page.keyboard.down('ArrowRight'); await page.keyboard.down('Space');
  await page.waitForFunction(() => window.__BLUS__.game.plane.bank > 0.3 && window.__BLUS__.game.dropped > 500, null, { timeout: 40000 });
  await page.keyboard.up('ArrowRight'); await page.keyboard.up('Space');
  await page.keyboard.press('KeyC');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Pauze' })).toBeVisible();
  const held = (await plane(page)).time; await page.waitForTimeout(400); expect((await plane(page)).time).toBe(held);
  await page.getByRole('button', { name: 'Verder vliegen' }).click();
  await page.waitForFunction(t => window.__BLUS__.game.time > t, held);
  expect(errors).toEqual([]);
});

test('the mouse can steer: its place is the stick, the button drops, the wheel is the gas', async ({ page }) => {
  const errors = await open(page);
  await page.getByLabel('Sturen met muis').first().check();
  await page.getByRole('button', { name: /Oefenvlucht/ }).click();
  await page.evaluate(() => { const s = window.__BLUS__.game.plane; s.p[1] = 450; s.water = 6000; });
  const { width, height } = page.viewportSize(), before = await page.evaluate(() => window.__BLUS__.input.ctl.throttle);
  await page.mouse.move(width / 2 - height * 0.35, height / 2);
  await page.waitForFunction(() => window.__BLUS__.game.plane.bank < -0.3, null, { timeout: 40000 });
  await page.mouse.down(); await page.waitForFunction(() => window.__BLUS__.game.dropped > 200, null, { timeout: 40000 }); await page.mouse.up();
  await page.mouse.wheel(0, -100);
  await page.waitForFunction(t => window.__BLUS__.input.ctl.throttle > t, before);
  expect(errors).toEqual([]);
});

test('with the fire out you can finish, see your stars and find them in the menu', async ({ page }) => {
  const errors = await open(page, '?missie=oefening');
  await page.evaluate(() => { const g = window.__BLUS__.game; g.fire.burning.clear(); g.fire.heat.fill(0); });
  await page.getByRole('button', { name: 'Afronden' }).click();
  await expect(page.getByRole('heading', { name: 'Brand meester' })).toBeVisible();
  await expect(page.locator('#overStars')).toHaveText('★★★');
  await page.locator('#over').getByRole('button', { name: 'Menu' }).click();
  await expect(page.locator('#go-oefening .best')).toContainText('★★★');
  expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
  const { defaultBrowserType, ...phone } = devices['Pixel 7 landscape'];
  test.use(phone);
  test('the stick, the gas and the drop button work, and nothing overlaps', async ({ page }) => {
    const errors = await open(page, '?missie=oefening');
    await page.evaluate(() => { const s = window.__BLUS__.game.plane; s.p[1] = 450; s.water = 6000; });
    const box = await page.locator('#stick').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - box.width * 0.45, y);
    await page.waitForFunction(() => window.__BLUS__.game.plane.bank < -0.3, null, { timeout: 40000 });
    await page.mouse.up();
    const d = await page.locator('#dropBtn').boundingBox();
    await page.mouse.move(d.x + 40, d.y + 40); await page.mouse.down();
    await page.waitForFunction(() => window.__BLUS__.game.dropped > 200, null, { timeout: 40000 });
    await page.mouse.up();
    const hits = await page.evaluate(() => {
      const r = ['stick', 'dropBtn', 'gasBox', 'status', 'panel', 'chart', 'tools', 'hint'].map(id => [id, document.getElementById(id).getBoundingClientRect()]), bad = [];
      for (const [a, p] of r) { if (p.left < 0 || p.top < 0 || p.right > innerWidth || p.bottom > innerHeight) bad.push(a + ' off screen'); for (const [b, q] of r) if (a < b && p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) bad.push(a + '/' + b); }
      return bad;
    });
    expect(hits).toEqual([]);
    expect(errors).toEqual([]);
  });
});
