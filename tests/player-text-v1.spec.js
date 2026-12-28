const { test, expect, devices } = require('@playwright/test');
test.describe.configure({ timeout: 120000 });

// Spelerteksten (src/systems/ui/player-text-v1.js): no developer release notes
// in the status line, Dutch strategy words, and the Overzicht button clear of
// the top bar on a computer screen.
async function start(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&mode=singleplayer');
  await page.waitForFunction(() => window.__PLAYER_TEXT__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 90000 });
  return errors;
}

test('a battle starts with a tip for the player, also after Nieuwe slag', async ({ page }) => {
  const errors = await start(page);
  const tip = await page.evaluate(() => window.__PLAYER_TEXT__.START_TIP);
  await expect(page.locator('#status')).toHaveText(tip);
  await page.click('#resetBtn');
  await expect(page.locator('#status')).toHaveText(tip);
  // Messages from play itself still come through.
  await page.evaluate(() => { statusEl.textContent = 'Kazerne gebouwd.'; });
  await expect(page.locator('#status')).toHaveText('Kazerne gebouwd.');
  expect(errors).toEqual([]);
});

test('the enemy plan is shown in Dutch while the game keeps its own words', async ({ page }) => {
  await start(page);
  const r = await page.evaluate(() => {
    aiStrategyV06 = 'aggressive'; aiPlan = 'aggressive: gecombineerde aanval'; updateHud(true);
    return { shown: document.getElementById('aiPlan').textContent, strategy: aiStrategyV06, plan: aiPlan };
  });
  expect(r.shown).toContain('aanvallend');
  expect(r.shown).not.toMatch(/aggressive|balanced|defensive/);
  expect(r).toMatchObject({ strategy: 'aggressive', plan: 'aggressive: gecombineerde aanval' });
});

test('on a computer the panels and the Overzicht button leave the top bar free', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await start(page);
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  await expect.poll(async () => {
    const button = await page.locator('#isoOverviewToggle').boundingBox();
    const others = await Promise.all(['#topdown-audio-toggle', '#resetBtn', '.hud.objective'].map(s => page.locator(s).boundingBox()));
    return others.filter(Boolean).some(box => overlap(button, box));
  }).toBe(false);
  // The side panels start under the (two-row) top bar, so the wind stays readable.
  await expect.poll(async () => {
    const bar = await page.locator('header.topbar').boundingBox();
    const sides = await Promise.all(['.hud.help', '.hud.objective'].map(s => page.locator(s).boundingBox()));
    return sides.every(box => box.y >= bar.y + bar.height);
  }).toBe(true);
  await page.click('#isoOverviewToggle');
  await expect(page.locator('#isoOverviewToggle')).toHaveAttribute('aria-pressed', 'true');
});

test('on a phone the Overzicht button keeps its place', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  await start(page);
  expect(await page.locator('#isoOverviewToggle').evaluate(b => b.style.top)).toBe('58px');
  await context.close();
});

test('a grey work button says what to build first, and is plain again once it can be used', async ({ page }) => {
  const errors = await start(page);
  const work = () => page.evaluate(() => {
    const w = units.find(u => u.side === 'france' && u.type === 'worker' && !u.dead);
    selectedUnits.clear(); selectedUnits.add(w); renderDynamicActions(true);
    return Object.fromEntries(['farm-assign', 'mine-assign', 'lumber-assign'].map(a => {
      const b = actionsEl.querySelector(`[data-action="${a}"]`);
      return [a, b && { disabled: b.disabled, small: b.querySelector('small').textContent, title: b.title }];
    }));
  });
  const before = await work();
  expect(before['farm-assign']).toEqual({ disabled: true, small: 'bouw eerst een akker', title: 'Nog niet mogelijk: bouw eerst een akker' });
  expect(before['mine-assign']).toMatchObject({ disabled: true, small: 'bouw eerst een mijn' });
  expect(before['lumber-assign']).toMatchObject({ disabled: true, small: 'bouw eerst een kamp' });

  // A field going up, then finished.
  await page.evaluate(() => {
    const tc = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    window.__testFarm = createBuilding('france', 'farm', tc.x + 40, tc.y + 220, false);
  });
  expect((await work())['farm-assign']).toMatchObject({ disabled: true, small: 'akker wordt nog gebouwd' });
  await page.evaluate(() => { const f = window.__testFarm; f.complete = true; f.hp = f.maxHp || f.hp; });
  expect((await work())['farm-assign']).toEqual({ disabled: false, small: 'boeren inzetten', title: '' });
  expect(errors).toEqual([]);
});

test('placing a building on a phone: a tap hint above the panels, and a message that says what really happened', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  const errors = await start(page);
  const worker = await page.evaluate(() => {
    const w = units.find(u => u.side === 'france' && u.type === 'worker' && !u.dead);
    return worldToScreen(w.x, w.y);
  });
  await page.touchscreen.tap(worker.x, worker.y - 8);
  await expect(page.locator('#selectionTitle')).toHaveText('Boer');
  const button = page.locator('#actions button[data-action="build-barracks"]');
  await button.scrollIntoViewIfNeeded();
  await button.tap();
  const tapHint = await page.evaluate(() => window.__PLAYER_TEXT__.TAP_HINT);
  await expect(page.locator('#buildHint')).toHaveText(tapHint);
  expect(await page.locator('#buildHint').evaluate(e => getComputedStyle(e).zIndex)).toBe('46');

  // On the headquarters: not allowed, and the phone says so.
  const tc = await page.evaluate(() => { const b = buildings.find(q => q.side === 'france' && q.type === 'towncenter'); return worldToScreen(b.x, b.y); });
  await page.touchscreen.tap(tc.x, tc.y);
  await expect(page.locator('#mobileGestureHint')).toHaveText('Hier kun je niet bouwen: er staat al een gebouw.');
  expect(await page.evaluate(() => buildings.filter(b => b.side === 'france' && b.type === 'barracks').length)).toBe(0);

  // A free spot on screen: the barracks goes up, in Dutch.
  const spot = await page.evaluate(() => {
    for (let sy = 380; sy < 700; sy += 20) for (let sx = 40; sx < 370; sx += 20) {
      const w = screenToWorld(sx, sy);
      if (validBuildingSpot('barracks', w.x, w.y)) return { x: sx, y: sy };
    }
    return null;
  });
  expect(spot).not.toBe(null);
  await page.touchscreen.tap(spot.x, spot.y);
  await expect(page.locator('#mobileGestureHint')).toHaveText('Kazerne wordt gebouwd.');
  await expect(page.locator('#status')).toHaveText('Kazerne wordt gebouwd.');
  expect(await page.evaluate(() => buildings.filter(b => b.side === 'france' && b.type === 'barracks').length)).toBe(1);
  expect(errors).toEqual([]);
  await context.close();
});

test('a refused building spot says why: a building, the road, the edge', async ({ page }) => {
  const errors = await start(page);
  const r = await page.evaluate(() => {
    const w = units.find(u => u.side === 'france' && u.type === 'worker' && !u.dead);
    selectedUnits.clear(); selectedUnits.add(w);
    const tc = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    const road = window.NRTS_ROAD_NETWORK_V7.flatMap(rd => rd.points).find(p => p.x > 150 && p.y > 150 && p.x < WORLD.width - 150 && p.y < WORLD.height - 150);
    const tryAt = (x, y) => { placeBuilding('barracks', x, y); return statusEl.textContent; };
    return {
      building: tryAt(tc.x, tc.y), road: tryAt(road.x, road.y), edge: tryAt(40, 40),
      wood: economies.france.wood, barracks: buildings.filter(b => b.side === 'france' && b.type === 'barracks').length,
      gateway: placeBuilding.commandGatewayV1 === true
    };
  });
  expect(r.building).toBe('Hier kun je niet bouwen: er staat al een gebouw.');
  expect(r.road).toBe('Hier kun je niet bouwen: de weg moet vrij blijven.');
  expect(r.edge).toBe('Hier kun je niet bouwen: te dicht bij de rand van de kaart.');
  // Nothing was built or paid, and the online command layer still knows the function.
  expect(r).toMatchObject({ wood: 1100, barracks: 0, gateway: true });
  expect(errors).toEqual([]);
});

test('a phone says tap, a computer says click: gathering and the rally point', async ({ browser, page }) => {
  const read = (p) => p.evaluate(() => {
    const w = units.filter(u => u.side === 'france' && u.type === 'worker' && !u.dead);
    selectedBuilding = null; selectedUnits.clear(); w.forEach(u => selectedUnits.add(u));
    updateHud(true);
    const gather = document.getElementById('selectionDetails').textContent;
    const tc = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    selectedUnits.clear(); selectedBuilding = tc; updateHud(true);
    const rally = document.querySelector('[data-action="set-rally"]')?.innerText.replace(/\s+/g, ' ').trim();
    return { gather, rally };
  });
  const errors = await start(page);
  expect(await read(page)).toEqual({ gather: expect.stringMatching(/^\d+ boeren · rechtsklik op grondstof om te verzamelen$/), rally: '🚩 Verzamelpunt volgende klik' });
  expect(errors).toEqual([]);

  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const phone = await context.newPage();
  const phoneErrors = await start(phone);
  expect(await read(phone)).toEqual({ gather: expect.stringMatching(/^\d+ boeren · tik op een grondstof om te verzamelen$/), rally: '🚩 Verzamelpunt volgende tik' });
  expect(phoneErrors).toEqual([]);
  await context.close();
});

for (const device of ['Pixel 7 landscape', 'Galaxy Tab S4 landscape']) {
  test(`${device}: the enemy panel sits under Overzicht and Gebieden, above the bottom bar`, async ({ browser }) => {
    const context = await browser.newContext({ ...devices[device] });
    const page = await context.newPage();
    const errors = await start(page);
    const box = s => page.locator(s).boundingBox();
    await expect.poll(async () => (await box('.hud.objective'))?.y).toBeGreaterThanOrEqual(((await box('#territoriesButton')).y + (await box('#territoriesButton')).height));
    const [panel, overview, areas, bottom] = await Promise.all(['.hud.objective', '#isoOverviewToggle', '#territoriesButton', '.hud.bottombar'].map(box));
    const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    expect(apart(panel, overview)).toBe(true);
    expect(apart(panel, areas)).toBe(true);
    expect(panel.y + panel.height).toBeLessThanOrEqual(bottom.y);
    expect(overview.y).toBe(58);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('a low laptop screen: the help panel ends above the bottom bar and scrolls; larger screens are unchanged', async ({ browser }) => {
  const look = async (width, height) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    const errors = await start(page);
    await page.click('.hud.help .panel-fold');      // folded away until asked for
    await page.evaluate(() => {
      const w = units.filter(u => u.side === 'france' && u.type === 'worker' && !u.dead);
      selectedUnits.clear(); w.forEach(u => selectedUnits.add(u)); updateHud(true);
    });
    const read = () => page.evaluate(() => {
      const help = document.querySelector('.hud.help');
      return { end: help.getBoundingClientRect().bottom, bar: document.querySelector('.hud.bottombar').getBoundingClientRect().top,
        scrolls: help.scrollHeight > help.clientHeight + 1, mouse: getComputedStyle(help).pointerEvents };
    });
    await expect.poll(async () => { const r = await read(); return r.end <= r.bar; }).toBe(true);
    const result = await read();
    expect(errors).toEqual([]);
    await context.close();
    return result;
  };
  expect(await look(1024, 540)).toMatchObject({ scrolls: true, mouse: 'auto' });
  expect(await look(1366, 768)).toMatchObject({ scrolls: false, mouse: 'none' });
});
