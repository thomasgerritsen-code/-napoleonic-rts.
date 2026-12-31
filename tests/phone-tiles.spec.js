const { test, expect } = require('@playwright/test');
// On a phone the orders are tiles under tabs instead of one long row that hides most of them.
for (const [name, width, height] of [['upright', 390, 664], ['on its side', 750, 342]]) {
  test(`phone ${name}: tiles under tabs, everything common in view`, async ({ browser }) => {
    test.setTimeout(120_000); // many taps on a live field: 10 s on a pc, more than 30 on the test server
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    try {
      const page = await context.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto('/play.html?view=iso&test=phone-tiles');
      await page.waitForFunction(() => window.__ACTION_MENU_V1__ && window.__TROOPS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
      await page.evaluate(() => {
        const men = Array.from({ length: 24 }, (_, i) => createUnit('france', 'infantry', 3700 + i % 6 * 18, 2300 + (i / 6 | 0) * 18));
        men.push(createUnit('france', 'officer', 3700, 2280), createUnit('france', 'drummer', 3720, 2280)); createRegiment('france', men);
        const barracks = createBuilding('france', 'barracks', 3400, 2300, true);
        window.pick = what => {
          selectedUnits.clear(); selectedBuilding = what === 'barracks' ? barracks : null;
          if (what !== 'barracks') (what === 'men' ? men : units.filter(u => u.side === 'france' && u.type === 'worker').slice(0, 2)).forEach(u => selectedUnits.add(u));
          actionSignature = ''; updateHud(true);
        };
        window.look = () => {
          const area = actionsEl.getBoundingClientRect(), shown = [...actionsEl.querySelectorAll('button')].filter(b => b.offsetParent);
          return { tabs: [...actionsEl.querySelectorAll('.menu-tab')].filter(t => t.offsetParent).map(t => t.dataset.tab), names: shown.map(b => b.dataset.action || b.dataset.formation || b.dataset.phonePage),
            all: shown.every(b => { const r = b.getBoundingClientRect(); return r.left >= area.left - 1 && r.right <= area.right + 1 && r.bottom <= innerHeight; }),
            small: shown.filter(b => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length, inView: shown.filter(b => { const r = b.getBoundingClientRect(); return r.left >= area.left - 1 && r.right <= area.right + 1 && r.bottom <= innerHeight; }).map(b => b.dataset.action || b.dataset.phonePage), free: document.querySelector('.bottombar').getBoundingClientRect().top - document.querySelector('.topbar').getBoundingClientRect().bottom };
        };
      });
      const look = what => page.evaluate(w => { pick(w); return look(); }, what);
      const men = await look('men');
      expect(men.tabs).toEqual([]); expect(men.names).toEqual(expect.arrayContaining(['halt', 'bayonet', 'formatie', 'meer'])); expect(men.all).toBe(true); expect(men.small).toBe(0);
      await page.locator('[data-phone-page="formatie"]').tap(); const forms = await page.evaluate(() => look());
      expect(forms.names).toEqual(expect.arrayContaining(['line', 'column', 'square'])); expect(forms.all).toBe(true); expect(forms.small).toBe(0);
      const home = await page.evaluate(() => { pick('men'); selectedUnits.clear(); selectedBuilding = buildings.find(b => b.side === 'france' && b.type === 'towncenter'); updateHud(true); return look(); });
      expect(home.tabs).toEqual([]); expect(home.names).toEqual(expect.arrayContaining(['train-worker', 'set-rally']));
      const workers = await look('workers');
      expect(workers.tabs).toEqual(['bouwen', 'forten', 'vesting', 'werk']); expect(workers.names).toContain('build-house'); expect(workers.names).not.toContain('build-fieldwall');
      // More buildings than fit: what every player needs first stands first.
      expect(workers.inView).toEqual(expect.arrayContaining(['work', 'build-house', 'build-farm', 'build-barracks'])); expect(workers.small).toBe(0); expect(workers.free).toBeGreaterThan(height * .5);
      await page.locator('.menu-tab[data-tab="vesting"]').tap();
      expect((await page.evaluate(() => look())).names).toContain('build-fieldwall');
      // The last of the many is a swipe away, and the choice of tab stays.
      await page.locator('[data-action="build-palisade"]').scrollIntoViewIfNeeded(); await page.locator('[data-action="build-palisade"]').tap();
      expect(await page.evaluate(() => __ACTION_MENU_V1__.tab())).toBe('vesting');
      // While a wall is being drawn the field is free of tiles; the button calls it off.
      await expect(page.locator('.hud.bottombar')).toBeHidden(); await page.locator('#phoneStop').tap(); await expect(page.locator('.hud.bottombar')).toBeVisible();
      const barracks = await look('barracks');
      expect(barracks.tabs).toEqual(['aanvullen', 'opleiden']); expect(barracks.names).toEqual(expect.arrayContaining(['train-regiment', 'set-rally'])); expect(barracks.names).not.toContain('train-infantry'); expect(barracks.all).toBe(true);
      await page.evaluate(() => { economies.france.food = economies.france.wood = 900; actionSignature = ''; updateHud(true); });
      await page.locator('.menu-tab[data-tab="opleiden"]').tap();
      await page.locator('[data-action="train-infantry"]').tap();
      const queue = page.locator('#productionQueuePanel'); await expect(queue).toBeVisible();
      const [q, bar] = await Promise.all([queue.boundingBox(), page.locator('.bottombar').boundingBox()]);
      expect(q.y + q.height).toBeLessThanOrEqual(bar.y);
      await page.locator('.menu-tab[data-tab="aanvullen"]').tap();
      expect((await page.evaluate(() => look())).names).toEqual(expect.arrayContaining(['train-regiment', 'set-rally']));
      expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}

// A tablet and a low laptop have the room for every building at once: none may hide below the edge.
for (const [name, width, height, touch] of [['tablet on its side', 1180, 820, true], ['tablet upright', 820, 1180, true], ['low laptop', 1280, 640, false], ['small window', 1024, 600, false]]) {
  test(`${name}: every building is in view`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width, height }, hasTouch: touch, isMobile: touch });
    try {
      const page = await context.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto('/play.html?view=iso&test=phone-tiles');
      await page.waitForFunction(() => window.__ACTION_MENU_V1__ && window.__TROOPS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
      const r = await page.evaluate(() => {
        selectedUnits.clear(); units.filter(u => u.side === 'france' && u.type === 'worker').forEach(u => selectedUnits.add(u)); actionSignature = ''; updateHud(true);
        const area = actionsEl.getBoundingClientRect(), shown = [...actionsEl.querySelectorAll('button[data-action^="build-"]')].filter(b => b.offsetParent);
        const cut = shown.filter(b => { const q = b.getBoundingClientRect(); return q.bottom > Math.min(area.bottom, innerHeight) + 1 || q.top < area.top - 1 || q.right > innerWidth; }).map(b => b.dataset.action);
        return { count: shown.length, cut, free: actionsEl.closest('.bottombar').getBoundingClientRect().top / innerHeight };
      });
      expect(r.count).toBeGreaterThan(15); expect(r.cut).toEqual([]); expect(r.free).toBeGreaterThan(.5); expect(errors).toEqual([]);
    } finally { await context.close(); }
  });
}
