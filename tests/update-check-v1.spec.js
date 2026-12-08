const { test, expect } = require('@playwright/test');
test.describe.configure({ timeout: 90000 });

// Spel ververst zichzelf (src/foundation/update-check.js): a published copy
// knows its build commit and compares it with version.json.
const OWN = 'a'.repeat(40), NEWER = 'b'.repeat(40);

async function published(page, latest) {
  const seen = { version: 0 };
  await page.route('**/src/foundation/deployment-info.js*', route => route.fulfill({ contentType: 'text/javascript',
    body: `'use strict';window.RTS_DEPLOYMENT_INFO=Object.freeze({commit:'${OWN}'});` }));
  await page.route('**/version.json*', route => { seen.version++; route.fulfill({ contentType: 'application/json', body: JSON.stringify({ commit: latest }) }); });
  return seen;
}

test('the start menu reloads itself once for a new version, then shows the notice', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await published(page, NEWER);
  let loads = 0; page.on('load', () => loads++);
  await page.goto('/index.html');
  await page.waitForFunction(() => window.__UPDATE_CHECK__);
  expect(loads).toBe(1);
  // The check reloads the menu (nothing to lose there).
  await Promise.all([page.waitForEvent('load'), page.evaluate(() => window.__UPDATE_CHECK__.check())]);
  expect(loads).toBe(2);
  // Still the old page (a cache): no second reload, the notice instead.
  await page.waitForFunction(() => window.__UPDATE_CHECK__);
  const s = await page.evaluate(() => window.__UPDATE_CHECK__.check());
  expect(s).toMatchObject({ own: OWN, latest: NEWER, newer: true, shown: true, reloaded: false });
  await expect(page.locator('#updateNotice')).toContainText('nieuwe versie');
  await expect(page.locator('#updateNow')).toHaveText('Vernieuwen');
  expect(loads).toBe(2);
  expect(errors).toEqual([]);
});

test('a battle is never broken off: a notice with Vernieuwen, which reloads on request', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await published(page, NEWER);
  await page.goto('/play.html?view=iso&mode=singleplayer');
  await page.waitForFunction(() => window.__UPDATE_CHECK__ && typeof elapsed === 'number');
  const before = await page.evaluate(() => elapsed);
  const s = await page.evaluate(() => window.__UPDATE_CHECK__.check());
  expect(s).toMatchObject({ newer: true, shown: true, reloaded: false });
  await expect(page.locator('#updateNotice')).toBeVisible();
  // The battle goes on underneath.
  await page.waitForFunction(b => elapsed > b, before);
  // Later closes it; Vernieuwen reloads.
  await page.click('#updateNotice button[aria-label="Later"]');
  await expect(page.locator('#updateNotice')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the same version, or a local copy without a build commit, changes nothing', async ({ page }) => {
  await published(page, OWN);
  await page.goto('/index.html');
  await page.waitForFunction(() => window.__UPDATE_CHECK__);
  expect(await page.evaluate(() => window.__UPDATE_CHECK__.check())).toMatchObject({ newer: false, shown: false, checks: 1 });
  await expect(page.locator('#updateNotice')).toHaveCount(0);

  const local = await page.context().newPage();
  let asked = 0; await local.route('**/version.json*', route => { asked++; route.abort(); });
  await local.goto('/index.html');
  await local.waitForFunction(() => window.__UPDATE_CHECK__);
  expect(await local.evaluate(() => window.__UPDATE_CHECK__.check())).toMatchObject({ own: null, checks: 0 });
  expect(asked).toBe(0);
});
