const { test, expect } = require('@playwright/test');

// A battle of the campaign, held still: the test itself moves the clock.
async function battle(page, query, before) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(seed => { if (seed && !localStorage.getItem('nrts-veldtocht')) localStorage.setItem('nrts-veldtocht', JSON.stringify(seed)); }, before || null);
  await page.goto('/play.html?view=iso&test=1&licht=1&mode=singleplayer&' + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__CAMPAIGN_V1__ && window.__RTS_DEBUG__?.tick, null, { timeout: 60_000 });
  await page.evaluate(() => { window.C = __CAMPAIGN_V1__; window.run = s => { for (let i = 0; i < s * 10; i++) __RTS_DEBUG__.tick(.1); }; window.kill = (side, keep = 0) => { let n = 0; for (const u of units) if (!u.dead && u.side === side && n++ >= keep) { u.hp = 0; u.dead = true; } }; });
  return errors;
}

test('the map in the menu opens the battles one after another and keeps the medals', async ({ page }) => {
  await page.goto('/'); await page.locator('#startCampaign').click();
  await expect(page.locator('#campaignMap')).toBeVisible(); await expect(page.locator('.vt-pin')).toHaveCount(6);
  await expect(page.locator('#campaignGo')).toHaveAttribute('href', /play\.html\?.*slag=brug/);
  await page.locator('.vt-pin[data-slag=dorp]').click(); await expect(page.locator('#campaignGo')).toHaveCount(0); await expect(page.locator('.vt-wait')).toBeVisible();
  await page.evaluate(() => localStorage.setItem('nrts-veldtocht', JSON.stringify({ brug: { medals: 2, lost: .3, seconds: 200 }, dorp: { medals: 1, lost: .5, seconds: 420 }, veldslag: { medals: 3, lost: .1, seconds: 100 } })));
  await page.goto('/?veldtocht=1&land=pruisen&tegen=rusland');
  await expect(page.locator('.vt-sum')).toContainText('6 van 18'); await expect(page.locator('.vt-pin.won')).toHaveCount(3); await expect(page.locator('.vt-order')).toContainText('Russische leger');
  const href = new URL(await page.locator('#campaignGo').getAttribute('href'));
  expect(Object.fromEntries(['slag', 'scenario', 'land', 'tegen'].map(k => [k, href.searchParams.get(k)]))).toEqual({ slag: 'beleg', scenario: 'verover', land: 'pruisen', tegen: 'rusland' });
});

test('the battle waits for the order, and is won by holding the bridgehead', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await battle(page, 'slag=brug');
  await expect(page.locator('#campaignCard h2')).toHaveText('De brug');
  const still = await page.evaluate(() => { const t = elapsed; run(2); return elapsed === t; }); expect(still).toBe(true);
  await page.locator('#campaignCard button', { hasText: 'Ten aanval!' }).click(); await expect(page.locator('#campaignCard')).toBeHidden();
  const r = await page.evaluate(() => {
    const M = C.chapter.field.mark, first = C.state(), goal = __TERRITORIES__.state(), away = units.every(u => u.type !== 'worker');
    kill('britain', 4); for (const u of units) if (!u.dead && u.side === 'britain') { u.x = u.targetX = M.x + 1500; u.y = u.targetY = M.y; }
    const reg = regiments.find(q => q.side === 'france' && groupKindV06(q) === 'infantry'); regimentMembers(reg).forEach((u, i) => { u.x = u.targetX = M.x + i % 6 * 14; u.y = u.targetY = M.y + Math.floor(i / 6) * 16; });
    run(20); const half = C.state(); return { first, half, goal: goal.points.map(p => p.label), radius: goal.radius === M.r, away, kept: !document.getElementById('battleResult')?.open };
  });
  await expect(page.locator('.menu-hint')).not.toContainText('boeren'); expect(r.first.mine).toBeGreaterThan(90); expect(r.first.foes).toBeGreaterThan(60); expect(r.goal).toEqual(['Het bruggenhoofd']); expect(r.radius).toBe(true); expect(r.away).toBe(true);
  expect(r.half.held).toBeGreaterThan(10); expect(r.half.over).toBe(null);
  await page.evaluate(() => { kill('britain'); run(25); });
  await expect(page.locator('#campaignCard h2')).toHaveText('Overwinning!'); await expect(page.locator('#campaignCard .vt-medals i.won')).toHaveCount(3);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('nrts-veldtocht')).brug.medals)).toBe(3);
  await expect(page.locator('#campaignCard button', { hasText: 'Volgende slag' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('experience comes along, a lost village loses the battle, and it can be fought again', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await battle(page, 'slag=dorp', { brug: { medals: 3, lost: .1, seconds: 100 } });
  await expect(page.locator('.vt-more')).toContainText('De Garde');
  const r = await page.evaluate(() => {
    C.begin(); const M = C.chapter.field.mark, mine = regiments.filter(q => q.side === 'france' && !q.destroyed);
    const wins = mine.reduce((n, q) => n + (q.victories || 0), 0), guard = units.filter(u => u.side === 'france' && u.troop === 'guard').length, ranks = mine.some(q => q.rank > 0);
    kill('france', 10); let k = 0; for (const u of units) if (!u.dead && u.side === 'france') { u.x = u.targetX = M.x - 1500; u.y = u.targetY = M.y + k++ * 9; }
    for (const u of units) if (!u.dead && u.side === 'britain') { u.x = u.targetX = M.x + k++ % 9 * 14; u.y = u.targetY = M.y + k % 5 * 14; }
    for (let i = 0; i < 60 && !C.state().over; i++) run(1); return { wins, guard, ranks, over: C.state().over, medals: C.state().medals };
  });
  expect(r).toMatchObject({ wins: 3, guard: 24, ranks: true, over: 'verloren', medals: 0 });
  await expect(page.locator('#campaignCard h2')).toHaveText('Nederlaag'); expect(await page.evaluate(() => JSON.parse(localStorage.getItem('nrts-veldtocht')).dorp)).toBeUndefined();
  await page.locator('#campaignCard button', { hasText: 'Opnieuw' }).click();
  expect(await page.evaluate(() => { const s = C.state(); return { over: s.over, full: s.mine > 100, running: !gameOver }; })).toEqual({ over: null, full: true, running: true });
  expect(errors).toEqual([]);
});

test('the enemy attacks the village by himself, and the field battle sends its reserves', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await battle(page, 'slag=dorp');
  const near = await page.evaluate(() => { C.begin(); const M = C.chapter.field.mark, far = () => { const l = units.filter(u => !u.dead && u.side === 'britain' && u.type === 'infantry'); return Math.min(...l.map(u => Math.hypot(u.x - M.x, u.y - M.y))); }, a = far(); run(30); return { a, b: far() }; });
  expect(near.b).toBeLessThan(near.a - 350);
  await battle(page, 'slag=veldslag');
  const r = await page.evaluate(() => { C.begin(); const before = C.state(); for (const u of units) { u.x += u.side === 'france' ? -900 : 900; u.targetX = u.x; } aiMilitaryOrder = () => {}; run(172); const after = C.state(); return { mine: after.mine - before.mine, foes: after.foes - before.foes, total: before.total - before.foes }; });
  expect(r.mine).toBe(30); expect(r.foes).toBe(r.total); expect(r.foes).toBeGreaterThan(50);
  expect(errors).toEqual([]);
});

test('a chapter in the fort ends with the report of the campaign', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await battle(page, 'scenario=verover&slag=beleg', { veldslag: { medals: 1, lost: .5, seconds: 900 } });
  await expect(page.locator('#campaignCard h2')).toHaveText('Het beleg');
  const r = await page.evaluate(() => { C.begin(); kill('britain'); run(2); return { over: C.state().over, medals: C.state().medals, old: messageEl.classList.contains('hidden') }; });
  expect(r).toEqual({ over: 'gewonnen', medals: 3, old: true });
  await expect(page.locator('#campaignCard h2')).toHaveText('Overwinning!'); await expect(page.locator('#campaignCard')).toContainText('Fort Napoleon');
  expect(errors).toEqual([]);
});

test('on a phone the messages come below the bar of the battle', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await battle(page, 'slag=dorp');
  const r = await page.evaluate(() => { C.begin(); statusEl.textContent = 'Regiment 2 komt Regiment 4 te hulp.'; return new Promise(done => setTimeout(() => done({ bar: document.getElementById('campaignBar').getBoundingClientRect().bottom, said: document.getElementById('messageLine').getBoundingClientRect().top, shown: __MESSAGE_LINE_V1__.text() }), 200)); });
  const note = await page.evaluate(() => { const u = units.find(q => q.side === 'france' && q.type === 'infantry'); createUnit('britain', 'cavalry', u.x + 40, u.y); lookAtPlace(7000, 4300); __ALARM_V1__.look(); u.hp -= 5; __ALARM_V1__.look(); statusEl.textContent = 'Er komen meer Britten aan.'; return new Promise(done => setTimeout(() => { const a = document.querySelector('#alarms button')?.getBoundingClientRect(); done({ top: a?.top ?? 0, said: document.getElementById('messageLine').getBoundingClientRect().bottom }); }, 200)); });
  expect(note.top).toBeGreaterThanOrEqual(note.said);
  expect(r.shown).toContain('te hulp'); expect(r.said).toBeGreaterThanOrEqual(r.bar);
  expect(errors).toEqual([]);
});

test('regiments stand apart, runaways no longer count, and the reserve does not keep one waiting', async ({ page }) => {
  test.setTimeout(150_000);
  for (const slag of ['brug', 'dorp', 'veldslag', 'pas&kaart=bergpas']) {
    const errors = await battle(page, 'slag=' + slag);
    const near = await page.evaluate(() => { let n = 1e9; const all = regiments.map(r => regimentMembers(r)); all.forEach((a, i) => all.forEach((b, j) => { if (j < i && a[0].side === b[0].side) for (const u of a) for (const v of b) n = Math.min(n, Math.hypot(u.x - v.x, u.y - v.y)); })); return n; });
    expect(near, slag).toBeGreaterThan(9); expect(errors).toEqual([]);
  }
  await battle(page, 'slag=veldslag');
  const r = await page.evaluate(() => {
    C.begin(); aiMilitaryOrder = () => {}; const first = C.state().mine, reg = regiments.find(q => q.side === 'france' && groupKindV06(q) === 'infantry');
    for (const u of regimentMembers(reg)) { u.regimentId = null; u.x = u.targetX = 700; u.y = u.targetY = 950; } const after = C.state().mine, came = C.state().foes;
    run(21); kill('britain'); run(3); return { first, after, came, next: C.state().foes, over: C.state().over };
  });
  expect(r.first - r.after).toBeGreaterThan(25); expect(r.next).toBeGreaterThan(50); expect(r.over).toBe(null);
});
