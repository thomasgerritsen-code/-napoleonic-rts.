const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
test.describe.configure({ timeout: 120000 });

// Sneller opstarten: the start menu fetches the battle in the background while
// the player chooses (src/menu/start-menu.js, src/menu/warm-list.json).
const ROOT = path.join(__dirname, '..');
const listed = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/menu/warm-list.json'), 'utf8')).files;
const playHtml = fs.readFileSync(path.join(ROOT, 'play.html'), 'utf8');

test('the warm list holds every picture, data file and late script a light start needs first', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  const fetched = [];
  page.on('request', request => {
    const type = request.resourceType(), url = new URL(request.url());
    if (type === 'document' || type === 'stylesheet' || url.origin !== new URL(baseURL).origin) return;
    const file = url.pathname.slice(1) + url.search;
    if (type === 'script' && playHtml.includes(`"${file}"`)) return;
    fetched.push(file);
  });
  await page.goto('/play.html?view=iso&mode=singleplayer&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 90000 });
  const missing = [...new Set(fetched)].filter(file => !listed.includes(file));
  // When this fails, run: node scripts/make-warm-list.js
  expect(missing).toEqual([]);
  for (const file of listed) expect((await page.request.head('/' + file)).status(), file).toBe(200);
  await context.close();
});

test('the start menu warms the battle in lichte modus, and the battle then starts from the cache', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  await page.goto('/index.html?licht=1');
  await page.waitForFunction(() => window.__START_WARMUP__?.done, null, { timeout: 60000 });
  const warmed = await page.evaluate(() => window.__START_WARMUP__.files);
  const play = await page.locator('#startSingleplayer').getAttribute('href');
  expect(warmed).toContain(new URL(play, page.url()).href);
  expect(warmed.some(href => href.includes('src/systems/rendering/iso-view-v1.js'))).toBe(true);
  expect(warmed.some(href => href.endsWith('ground-light.webp'))).toBe(true);
  expect(await page.locator('link[rel=prefetch]').count()).toBe(warmed.length);

  // Let the prefetches land, then start: the scripts and sheets come from the cache.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await page.waitForTimeout(6000);
  let cached = 0, network = 0;
  cdp.on('Network.responseReceived', e => {
    if (!/\/(src|graphics-lab)\//.test(e.response.url)) return;
    if (e.response.fromPrefetchCache || e.response.fromDiskCache || e.response.fromMemoryCache) cached++; else network++;
  });
  await page.evaluate(() => window.__LIGHT_MODE__.save(true));
  await page.click('#startSingleplayer');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 90000 });
  expect(cached).toBeGreaterThan(200);
  expect(network).toBeLessThan(cached / 10);
  await context.close();
});

test('nothing is warmed for the full mode or when the device saves data', async ({ browser }) => {
  for (const [query, init] of [['', null], ['?licht=1', () => Object.defineProperty(navigator, 'connection', { value: { saveData: true } })]]) {
    const context = await browser.newContext();
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    await page.goto('/index.html' + query);
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => window.__START_WARMUP__.started)).toBe(false);
    expect(await page.locator('link[rel=prefetch]').count()).toBe(0);
    await context.close();
  }
});
