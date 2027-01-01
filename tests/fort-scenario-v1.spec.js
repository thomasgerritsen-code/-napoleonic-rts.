const { test, expect } = require('@playwright/test');
// "Verdedig het fort" (fort-scenario-v1).
async function open(page, query = '&scenario=verdedig') {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-scenario' + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  if (query) await page.waitForFunction(() => window.__FORT_SCENARIO_V1__);
  await page.evaluate(() => { window.S = window.__FORT_SCENARIO_V1__; window.tick = t => { for (let i = 0; i < t * 10; i++) __RTS_DEBUG__.tick(.1); }; window.foes = () => units.filter(u => !u.dead && u.side === 'britain'); });
  return errors;
}

test('it opens with a finished, manned fort, and an ordinary battle knows nothing of it', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => { const W = __FIELDWORKS_V1__.works(), n = t => W.filter(s => s.type === t).length;
    return { all: W.every(s => s.complete), gate: n('fieldgate'), tower: n('forttower'), guns: n('fieldbattery'), yard: n('fieldmagazine') + n('fieldpost'), walk: n('fieldwalk'), regs: regiments.map(q => q.kind || 'infantry').sort(), workers: units.filter(u => u.type === 'worker').length, foes: foes().length, wood: economies.france.wood }; });
  expect(r).toMatchObject({ all: true, gate: 1, tower: 0, guns: 16, yard: 2, regs: [...Array(4).fill('artillery'), ...Array(4).fill('infantry')], workers: 8, foes: 0, wood: 700 }); expect(r.walk).toBeGreaterThan(60);
  await expect(page.locator('#fortWaves')).toContainText('Golf 1/8 over'); expect(errors).toEqual([]);
  await open(page, ''); expect(await page.evaluate(() => [!!S, !!document.getElementById('fortWaves'), __FIELDWORKS_V1__.works().length])).toEqual([false, false, 0]);
});

test('waves come by themselves or on call, grow, and bring supplies when beaten', async ({ page }) => {
  const errors = await open(page);
  const early = await page.evaluate(() => { tick(20); const none = foes().length; tick(58); return [none, S.state().wave, foes().length]; });
  expect(early[0]).toBe(0); expect(early[1]).toBe(1); expect(early[2]).toBeGreaterThan(30);
  await expect(page.locator('#fortWaves')).toContainText('Golf 1/8');
  const r = await page.evaluate(() => { foes().forEach(u => { u.dead = true; }); tick(1); const first = { ...S.state() }, wood = economies.france.wood; document.querySelector('#fortWaves button').click(); const second = { ...S.state() }; foes().forEach(u => { u.dead = true; }); tick(1); return { first, wood, second, regs: regiments.filter(q => q.side === 'france' && !q.destroyed).length }; });
  expect(r.first).toMatchObject({ beaten: 1, phase: 'rust' }); expect(r.wood).toBe(960); expect(r.second).toMatchObject({ wave: 2, phase: 'aanval' }); expect(r.second.foes).toBeGreaterThan(early[2]); expect(r.regs).toBe(9); expect(errors).toEqual([]);
});

test('the last wave beaten is a victory; an enemy alone in the yard a defeat; again starts afresh', async ({ page }) => {
  const errors = await open(page);
  const won = await page.evaluate(() => { for (let i = 0; i < 8; i++) { S.launch(); foes().forEach(u => { u.dead = true; }); tick(1); } return [S.state().over, gameOver, messageEl.textContent]; });
  expect(won[0]).toBe('gewonnen'); expect(won[1]).toBe(true); expect(won[2]).toContain('HOUDT STAND');
  await page.locator('#fortWaves button', { hasText: 'Opnieuw' }).click();
  const lost = await page.evaluate(() => { const fresh = { ...S.state() }; S.launch(); for (const u of units) if (u.side === 'france' && u.type !== 'worker') { u.x = u.targetX = 3000; u.y = u.targetY = 2250; } const c = S.config.at;
    foes().slice(0, 8).forEach((u, i) => { u.x = c.x + i * 9; u.y = c.y; }); for (let i = 0; i < 30 && !S.state().over; i++) S.look(.5); return { fresh, over: S.state().over, say: messageEl.textContent }; });
  expect(lost.fresh).toMatchObject({ wave: 0, over: null, defenders: 132 }); expect(lost.over).toBe('verloren'); expect(lost.say).toContain('golf 1 van 8'); expect(errors).toEqual([]);
});

test('the rest of a spent wave turns back instead of standing about', async ({ page }) => {
  test.setTimeout(75_000);   // over a minute of battle, reckoned through
  await open(page);
  const r = await page.evaluate(() => { S.launch(); foes().slice(9).forEach(u => { u.dead = true; }); for (const u of foes()) u.regimentId = null; tick(33); const beaten = S.state().beaten; tick(40); return [beaten, foes().length, S.state().phase]; });
  expect(r[0]).toBe(1); expect(r[1]).toBe(0);
});

test('the horse of a later wave ride as a regiment', async ({ page }) => {
  await open(page);
  const n = await page.evaluate(() => { for (let i = 0; i < 8; i++) { S.launch(); if (regiments.some(q => q.side === 'britain' && q.kind === 'cavalry' && !q.destroyed)) return i + 1; foes().forEach(u => { u.dead = true; }); tick(1); } return 0; });
  expect(n).toBeGreaterThan(0);
});

test('the start menu opens it', async ({ page }) => {
  await page.goto('/'); await expect(page.locator('#startFort')).toHaveAttribute('href', /play\.html\?.*scenario=verdedig/);
});

test('the fort one has to take is on the map from the start, and bare turf lies before its gate', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=1&licht=1&scenario=verover'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__FORT_SCENARIO_V1__, null, { timeout: 60000 });
  const { x, y } = await page.evaluate(() => NRTS_CONFIG.fortScenario.at); await page.evaluate(([x, y]) => { camera.zoom = .8; lookAtPlace(x, y + 500); }, [x, y]);
  await page.waitForFunction(() => __FORTRESS_ART_V1__.ready(), null, { timeout: 20000 });
  const r = await page.evaluate(([x, y]) => { const G = __FORT_GLACIS_V1__; return { known: isExploredV06(x, y) && isExploredV06(x, y + 900), far: isExploredV06(x + 1900, y), laid: G.stats().laid, gate: G.bare(x, y + 600), field: G.bare(x - 300, y + 900), beyond: G.bare(x + 900, y + 600) }; }, [x, y]);
  expect(errors).toEqual([]); expect(r).toEqual({ known: true, far: false, laid: 1, gate: true, field: true, beyond: false });
});
test('an ordinary battle keeps its fields', async ({ page }) => {
  await page.goto('/play.html?view=iso&test=1&licht=1'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 }); expect(await page.evaluate(() => !!window.__FORT_GLACIS_V1__)).toBe(false);
});
