const { test, expect } = require('@playwright/test');

// Six countries (nations-v1): the simulation keeps its two sides, the picture and the words follow the choice.
const open = async (page, query) => {
  await page.goto('/play.html?view=iso&test=1&licht=1' + query);
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__ISO_VIEW_V1__, null, { timeout: 60000 });
};

test('the menu passes both countries on and never the same twice', async ({ page }) => {
  await page.goto('/index.html');
  await page.check('input[name="land"][value="rusland"]', { force: true });
  await page.check('input[name="tegen"][value="ottomanen"]', { force: true });
  for (const id of ['startSingleplayer', 'startMultiplayer', 'startFort', 'startAssault', 'startLab', 'startLearn']) {
    const url = new URL(await page.locator('#' + id).evaluate(a => a.href));
    expect([url.searchParams.get('land'), url.searchParams.get('tegen')]).toEqual(['rusland', 'ottomanen']);
  }
  await page.check('input[name="land"][value="ottomanen"]', { force: true });
  await expect(page.locator('input[name="tegen"][value="ottomanen"]')).toBeDisabled();
  await expect(page.locator('input[name="tegen"][value="frankrijk"], input[name="tegen"][value="brittannie"]').and(page.locator(':checked'))).toHaveCount(1);
  await page.reload();
  await expect(page.locator('input[name="land"][value="ottomanen"]')).toBeChecked();
});

test('the usual battle stays France against Great Britain', async ({ page }) => {
  await open(page, '');
  const r = await page.evaluate(() => { const N = window.__NATIONS_V1__; return { usual: N.usual, own: N.sides.france.id, foe: N.sides.britain.id, text: N.text('De Britten'), looks: [N.look('fr', '6'), N.look('br', '6')] }; });
  expect(r).toEqual({ usual: true, own: 'frankrijk', foe: 'brittannie', text: 'De Britten', looks: ['fr6', 'br6'] });
});

test('another country brings its soldiers, buildings and names', async ({ page }) => {
  test.setTimeout(90000);
  const failed = []; page.on('response', r => { if (r.status() >= 400) failed.push(new URL(r.url()).pathname); });
  await open(page, '&land=pruisen&tegen=ottomanen');
  const r = await page.evaluate(() => {
    const N = window.__NATIONS_V1__, V = window.__ISO_VIEW_V1__;
    statusEl.textContent = 'De Britten vallen je Franse linie aan.';
    return new Promise(done => setTimeout(() => done({
      props: ['townhall_pr', 'barracks_pr', 'cottage_pr', 'townhall_ot', 'barracks_ot', 'cottage_ot'].map(k => V.hasProp(k)), foreign: V.hasProp('townhall_ru'),
      status: statusEl.textContent, page: document.body.innerText.match(/Britse|Franse/)?.[0] || null, looks: ['', '2', '6', '7', '8', 'w', 'ck', 'g12'].map(s => N.look('pr', s)),
      troop: window.__TROOPS_V1__?.nameOf('voltigeur', 'france')[1], sides: [...new Set(units.map(u => u.side))].sort() }), 100));
  });
  expect(r.props).toEqual(Array(6).fill(true)); expect(r.foreign).toBe(false);
  expect(r.status).toBe('De Ottomanen vallen je Pruisische linie aan.'); expect(r.page).toBeNull();
  expect(r.looks).toEqual(['pr', 'pr', 'pr4', 'pr4', 'pr5', 'frw', 'prc', 'prg']);
  expect(r.troop).toBe('Fuseliers'); expect(r.sides).toEqual(['britain', 'france']);
  expect(failed).toEqual([]);
});

test('with the names turned round every text turns once', async ({ page }) => {
  await open(page, '&land=brittannie&tegen=frankrijk');
  const text = await page.evaluate(() => new Promise(done => { statusEl.textContent = 'Britse ruiters, Franse linie, Frankrijk'; setTimeout(() => done(statusEl.textContent), 100); }));
  expect(text).toBe('Franse ruiters, Britse linie, Groot-Brittannië');
});
