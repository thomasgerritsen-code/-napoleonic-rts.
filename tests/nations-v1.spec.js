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
  expect(r.looks).toEqual(['pr', 'pr', 'pr6', 'pr7', 'pr5', 'prw', 'prck', 'prg']);
  expect(r.troop).toBe('Fuseliers'); expect(r.sides).toEqual(['britain', 'france']);
  expect(failed).toEqual([]);
});

test('with the names turned round every text turns once', async ({ page }) => {
  await open(page, '&land=brittannie&tegen=frankrijk');
  const text = await page.evaluate(() => new Promise(done => { statusEl.textContent = 'Britse ruiters, Franse linie, Frankrijk'; setTimeout(() => done(statusEl.textContent), 100); }));
  expect(text).toBe('Franse ruiters, Britse linie, Groot-Brittannië');
});

for (const [land, tegen, a, b] of [['pruisen', 'oostenrijk', 'pr', 'at'], ['rusland', 'ottomanen', 'ru', 'ot']]) test(`${land} and ${tegen} have their own cuirassiers and lancers`, async ({ page }) => {
  const failed = [], errors = []; page.on('response', r => { if (r.status() >= 400) failed.push(new URL(r.url()).pathname); }); page.on('pageerror', e => errors.push(e.message));
  await open(page, `&land=${land}&tegen=${tegen}`);
  await page.evaluate(() => {
    paused = true; units.length = 0; camera.x = 3700; camera.y = 2300; camera.zoom = 1;
    window.riders = ['france', 'britain'].flatMap((side, i) => ['cuirassier', 'lancer', 'hussar'].map((troop, j) => { const u = createUnit(side, 'cavalry', 3600 + j * 90, 2260 + i * 80); u.troop = troop; return u; }));
  });
  // Their sheets come once such a rider is in sight; until then he rides as light horse.
  await expect.poll(() => page.evaluate(() => riders.map(u => __ISO_VIEW_V1__.frameOf(u.id)?.[0])), { timeout: 30000 }).toEqual([a + 'ck', a + 'cl', a + 'c', b + 'ck', b + 'cl', b + 'c']);
  expect(failed).toEqual([]); expect(errors).toEqual([]);
});

test('grenadiers, guard and pioneers of the later nations each have their own uniform', async ({ page }) => {
  const failed = [], came = new Set(); page.on('response', r => { if (r.status() >= 400) failed.push(new URL(r.url()).pathname); const m = /\/(\w+)_iso_infantry_atlas/.exec(r.url()); if (m) came.add(m[1]); });
  await open(page, '&land=rusland&tegen=oostenrijk');
  await page.evaluate(() => { paused = true; units.length = 0; camera.zoom = 1; for (const [i, side] of ['france', 'britain'].entries()) for (const [j, troop] of ['grenadier', 'guard', 'sapper'].entries()) { const u = createUnit(side, 'infantry', camera.x + j * 30 - 30, camera.y + i * 40 - 20); u.troop = troop; } window.isVisibleToFrance = () => true; });
  await expect.poll(() => ['ru4', 'ru6', 'ru7', 'at4', 'at6', 'at7'].filter(k => !came.has(k)), { timeout: 30000 }).toEqual([]);
  expect(failed).toEqual([]);
});

test('each country drives its own supply cart', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const dir = 'graphics-lab/assets/iso/field/', set = await (await fetch(dir + 'supply.json')).json(), out = {};
    for (const p of ['fr', 'br', 'pr', 'at', 'ru', 'ot']) { const i = new Image(); i.src = dir + set[p]; await i.decode(); out[p] = [set[p], i.width === set.w * (set.walk + 1), i.height === set.h * 8]; }
    return out;
  });
  for (const p of ['fr', 'br', 'pr', 'at', 'ru', 'ot']) expect(r[p]).toEqual([`supply_${p}.webp`, true, true]);
  const asked = new Set(); page.on('request', q => { const m = q.url().match(/supply_\w+\.webp/); if (m) asked.add(m[0]); });
  await open(page, '&land=rusland&tegen=ottomanen');
  await page.evaluate(() => { window.isVisibleToFrance = () => true; for (let i = 0; i < 300; i++) update(1 / 30); });
  for (const side of ['france', 'britain']) {
    await page.evaluate(side => { const c = __ARMY_SUPPLY_V1__.carts().find(c => c.side === side); camera.zoom = 1; lookAtPlace(c.x, c.y); }, side);
    await expect.poll(() => asked.size, { timeout: 15000 }).toBe(side === 'france' ? 1 : 2);
  }
  expect([...asked].sort()).toEqual(['supply_ot.webp', 'supply_ru.webp']);
});

test('each country sails its own ships', async ({ page }) => {
  test.setTimeout(90000);
  const failed = [], asked = new Set();
  page.on('response', r => { const m = r.url().match(/iso\/ships\/(\w+)\.(webp|json)/); if (m) { asked.add(m[1]); if (r.status() >= 400) failed.push(m[0]); } });
  await page.goto('/index.html');
  const sheets = await page.evaluate(async () => {
    const bad = [], dir = 'graphics-lab/assets/iso/ships/';
    for (const p of ['fr', 'br', 'pr', 'at', 'ru', 'ot']) for (const k of [`boat_${p}`, `transport_${p}_sail`, `transport_${p}_furled`, `frigate_${p}_sail`, `frigate_${p}_furled`]) {
      const m = await (await fetch(dir + k + '.json')).json(), i = new Image(); i.src = dir + k + '.webp'; await i.decode(); if (i.width !== m.w * 4 || i.height !== m.h * 4) bad.push(k);
    }
    return bad;
  });
  expect(sheets).toEqual([]); asked.clear();
  await open(page, '&kaart=eilanden&land=oostenrijk&tegen=ottomanen');
  await page.evaluate(() => { window.isVisibleToFrance = () => true; const F = window.__SHIPS_V1__; F.launch('france', 'transport', 3000, 1500); F.launch('britain', 'frigate', 3200, 1500); camera.zoom = .6; lookAtPlace(3100, 1500); });
  await expect.poll(() => [...asked].filter(k => /^transport_at_|^frigate_ot_/.test(k)).length, { timeout: 30000 }).toBeGreaterThan(1);
  expect([...asked].filter(k => /_(fr|br)(_|$)/.test(k))).toEqual([]); expect(failed).toEqual([]);
});

test('each country has its own fort: towers, commander\'s tent and the flag over the gate', async ({ page }) => {
  const fs = require('fs'), dir = 'graphics-lab/assets/iso/fieldworks/', art = JSON.parse(fs.readFileSync(dir + 'fieldworks.json', 'utf8')).sheets;
  for (const p of ['pr', 'at', 'ru', 'ot']) {
    expect(Object.keys(art['tower_' + p].frames)).toEqual(['tower_' + p, `tower_${p}2`, `tower_${p}3`]); expect(Object.keys(art['post_' + p].frames)).toEqual(['post_' + p]);
    for (const k of ['tower_', 'post_']) { expect(art[k + p].late).toBe(true); expect(fs.existsSync(dir + art[k + p].image)).toBe(true); }      // fetched only when such a fort stands on the map
  }
  const errors = [], asked = new Set(); page.on('pageerror', e => errors.push(e.message)); page.on('request', r => { const m = /fieldworks\/((?:tower|post)_\w+)\.webp/.exec(r.url()); if (m) asked.add(m[1]); });
  await page.goto('/play.html?view=iso&test=nations&land=rusland&tegen=ottomanen', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_DESIGN_V1__ && window.__FORTRESS_ART_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  expect([...asked]).toEqual([]);
  const flag = await page.evaluate(() => {
    const X = 2850, Y = 2100; for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    Object.assign(economies.france, { wood: 9000, iron: 9000, stone: 9000, planks: 3000, steel: 3000, leather: 3000, bread: 3000 });
    __FORT_DESIGN_V1__.build('fort', { x: X, y: Y }, { x: X, y: Y - 100 }, [createUnit('france', 'worker', X, Y + 330)]);
    for (const s of __FIELDWORKS_V1__.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } for (let i = 0; i < 12; i++) __RTS_DEBUG__.tick(.1);
    camera.zoom = 1; lookAtPlace(X, Y);
    const gate = side => ({ id: 1, type: 'fieldgate', side, complete: true, hp: 9, maxHp: 9 }); return ['france', 'britain'].map(s => __FORTRESS_ART_V1__.shown({ pieces: [gate(s), gate(s), gate(s)] }, 1, 1).pop());
  });
  expect(flag).toEqual(['flag_ru:1', 'flag_ot:1']);
  await expect.poll(() => [...asked].sort(), { timeout: 30_000 }).toEqual(['post_ru', 'tower_ru']);
  expect(errors).toEqual([]);
});

test('each country has its own peasants, and only theirs are fetched', async ({ page }) => {
  const fs = require('fs'), dir = 'graphics-lab/assets/sprites/iso/';
  const names = JSON.stringify(Object.keys(JSON.parse(fs.readFileSync(dir + 'frw_iso_worker_atlas.json', 'utf8')).animations)).replaceAll('frw_', '');
  for (const p of ['pr', 'at', 'ru', 'ot']) {
    const sheet = JSON.parse(fs.readFileSync(`${dir}${p}w_iso_worker_atlas.json`, 'utf8'));
    expect(JSON.stringify(Object.keys(sheet.animations)).replaceAll(p + 'w_', '')).toBe(names); for (const f of [sheet.meta.image, sheet.meta.half.image]) expect(fs.existsSync(dir + f)).toBe(true);
  }
  const asked = new Set(); page.on('request', r => { const m = /iso\/(\w+)_iso_worker_atlas\.json/.exec(r.url()); if (m) asked.add(m[1]); });
  await open(page, '&land=rusland&tegen=oostenrijk');
  expect([...asked].sort()).toEqual(['atw', 'ruw']);
  expect(await page.evaluate(() => [__ISO_VIEW_V1__.stats().workerSprites, __RURAL_LIFE_V1__.sheet('reaper')])).toEqual([true, ['ruw']]);
});
