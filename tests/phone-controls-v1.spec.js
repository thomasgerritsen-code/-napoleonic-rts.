const { test, expect } = require('@playwright/test');
test.describe.configure({ timeout: 120000 });

// The phone's own controls: one finger moves the map, a finger from chosen troops draws them to
// a place, pressing long gives the older gestures, and the field stays free of buttons.
async function open(browser, size = { width: 844, height: 390 }) {
  const context = await browser.newContext({ viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=phone&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__PHONE_CONTROLS_V1__ && window.__TROOPS_V1__);
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker') u.dead = true;
    TERRAIN_WOODS.length = 0;
    window.mk = (side, x, y) => { const d = side === 'france' ? -1 : 1, us = []; for (let i = 0; i < 24; i++) us.push(createUnit(side, 'infantry', x + d * (i / 12 | 0) * 16, y + (i % 12 - 6) * 13)); us.push(createUnit(side, 'officer', x + d * 30, y), createUnit(side, 'drummer', x + d * 30, y + 20)); return createRegiment(side, us); };
    window.R = [mk('france', 3600, 2300), mk('france', 3600, 2560)];
    window.pick = r => { selectedBuilding = null; selectedUnits.clear(); if (r) for (const u of regimentMembers(r)) selectedUnits.add(u); actionSignature = ''; updateHud(true); };
    window.spot = r => { const c = centroid(regimentMembers(r)), u = regimentMembers(r).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0], s = worldToScreen(u.x, u.y); return { x: s.x, y: s.y - 4 }; };
    window.goal = r => ({ x: Math.round(r.finalTarget?.x ?? r.targetX ?? 0), y: Math.round(r.finalTarget?.y ?? r.targetY ?? 0) });
    camera.zoom = .8; camera.x = 3700; camera.y = 2370; clampCamera(); pick(null);
  });
  const cdp = await context.newCDPSession(page), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const drag = async (a, b, { hold = 0, steps = 6 } = {}) => {
    await send('touchStart', [a]); if (hold) await page.waitForTimeout(hold);
    for (let i = 1; i <= steps; i++) { await send('touchMove', [{ x: a.x + (b.x - a.x) * i / steps, y: a.y + (b.y - a.y) * i / steps }]); await page.waitForTimeout(16); }
    await page.waitForTimeout(90); await send('touchEnd', []);
  };
  const cam = () => page.evaluate(() => ({ x: camera.x, y: camera.y, zoom: camera.zoom }));
  return { context, page, errors, send, drag, cam, twice: p => {     // a tenth of a second apart by the finger's own clock, however busy the page is
    const now = Date.now() / 1000; return Promise.all([['touchStart', 0], ['touchEnd', .04], ['touchStart', .12], ['touchEnd', .16]].map(([type, dt]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchStart' ? [p] : [], timestamp: now + dt })));
  }, tap: async p => { await send('touchStart', [p]); await send('touchEnd', []); } };
}

test('one finger moves the map and gives no order, two fingers zoom', async ({ browser }) => {
  const t = await open(browser);
  await t.page.evaluate(() => pick(R[0]));
  const before = await t.cam(), at = await t.page.evaluate(() => { const w = screenToWorld(650, 120); return { x: w.x, y: w.y }; }), goal = await t.page.evaluate(() => goal(R[0]));
  await t.drag({ x: 650, y: 120 }, { x: 450, y: 220 });
  const after = await t.cam(), under = await t.page.evaluate(() => { const w = screenToWorld(450, 220); return { x: w.x, y: w.y }; });
  expect(after.x).toBeGreaterThan(before.x + 150); expect(after.y).toBeLessThan(before.y - 100);
  // The spot that was under the finger still is.
  expect(Math.hypot(under.x - at.x, under.y - at.y)).toBeLessThan(25);
  expect(await t.page.evaluate(() => goal(R[0]))).toEqual(goal);
  await t.send('touchStart', [{ x: 400, y: 150, id: 1 }]); await t.send('touchStart', [{ x: 400, y: 150, id: 1 }, { x: 480, y: 150, id: 2 }]);
  for (const d of [20, 40, 60]) await t.send('touchMove', [{ x: 400 - d, y: 150, id: 1 }, { x: 480 + d, y: 150, id: 2 }]);
  await t.send('touchEnd', []);
  expect((await t.cam()).zoom).toBeGreaterThan(after.zoom * 1.3);
  expect(await t.page.evaluate(() => [goal(R[0]), __PLAYABILITY_CONTROLS_V1__.mobile.state().activePointers])).toEqual([goal, 0]);
  expect(t.errors).toEqual([]); await t.context.close();
});

test('tap a regiment, draw it to a place, two taps take them all, a long press draws a box or a front', async ({ browser }) => {
  const t = await open(browser), chosen = () => t.page.evaluate(() => selectedRegiments().map(r => R.indexOf(r)).sort());
  const p = await t.page.evaluate(() => spot(R[0]));
  await t.tap(p); expect(await chosen()).toEqual([0]);
  const cam = await t.cam(); await t.drag(p, { x: p.x + 180, y: p.y - 30 });
  const r = await t.page.evaluate(([x, y]) => { const w = screenToWorld(x, y), g = goal(R[0]); return Math.hypot(g.x - w.x, g.y - w.y); }, [p.x + 180, p.y - 30]);
  expect(r).toBeLessThan(90); expect(await t.cam()).toEqual(cam);
  await expect(t.page.locator('#phone-hand-layer')).toBeHidden();   // the arrow goes with the finger
  // Let go where it began: nothing is ordered.
  const goal = await t.page.evaluate(() => goal(R[0])); await t.send('touchStart', [p]); for (const d of [20, 40, 20, 5]) await t.send('touchMove', [{ x: p.x + d, y: p.y }]); await t.send('touchEnd', []);
  expect(await t.page.evaluate(() => goal(R[0]))).toEqual(goal);
  await t.page.waitForTimeout(400); await t.twice(p); expect(await chosen()).toEqual([0, 1]);
  // Let go of them all with the cross, then draw a box round one.
  await t.page.locator('#phoneClose').tap(); expect(await chosen()).toEqual([]);
  const q = await t.page.evaluate(() => { const s = regimentMembers(R[1]).map(u => worldToScreen(u.x, u.y)); return { a: { x: Math.min(...s.map(v => v.x)) - 30, y: Math.min(...s.map(v => v.y)) - 14 }, b: { x: Math.max(...s.map(v => v.x)) + 30, y: Math.max(...s.map(v => v.y)) + 20 } }; });
  await t.drag(q.a, q.b, { hold: 420 }); expect(await chosen()).toEqual([1]);
  const facing = await t.page.evaluate(() => __PLAYABILITY_CONTROLS_V1__.mobile.state().facingOrders);
  await t.drag({ x: 640, y: 200 }, { x: 640, y: 110 }, { hold: 420 });
  expect(await t.page.evaluate(() => __PLAYABILITY_CONTROLS_V1__.mobile.state().facingOrders)).toBe(facing + 1);
  expect(t.errors).toEqual([]); await t.context.close();
});

test('the hint after a tap says what the tap did', async ({ browser }) => {
  const t = await open(browser), chosen = () => t.page.evaluate(() => selectedRegiments().length), said = () => t.page.locator('#mobileGestureHint').textContent();
  // Round about the regiment: the touch test and the choice do not reach equally far, the words must follow the choice.
  const at = await t.page.evaluate(() => { camera.y = 2300; clampCamera(); const s = regimentMembers(R[0]).map(u => worldToScreen(u.x, u.y)), x = s.reduce((n, v) => n + v.x, 0) / s.length, right = Math.max(...s.map(v => v.x)), top = Math.min(...s.map(v => v.y)); return [6, 12, 18, 24, 30, 60].map(d => ({ x: right + d, y: s[0].y })).concat([10, 20, 30].map(d => ({ x, y: top - d }))).filter(p => document.elementFromPoint(p.x, p.y)?.tagName === 'CANVAS'); });
  let hits = 0; expect(at.length).toBeGreaterThan(5);
  for (const p of at) { await t.page.evaluate(() => pick(null)); await t.page.waitForTimeout(350); await t.tap(p); const n = await chosen(), text = await said(); if (n) hits++; expect(/^Tik op een Franse eenheid/.test(text), JSON.stringify([p, n, text])).toBe(n === 0); }
  expect(hits).toBeGreaterThan(0); expect(t.errors).toEqual([]); await t.context.close();
});

test('placing a building: a tap puts the silhouette down, the button builds, and the rally flag is dragged with one finger', async ({ browser }) => {
  const t = await open(browser);
  const at = await t.page.evaluate(() => {
    pick(null); for (const u of units) if (u.side === 'france' && u.type === 'worker') selectedUnits.add(u); updateHud(true); economies.france.wood = 900;
    for (let i = 0; i < 400; i++) { const x = 3300 + i % 20 * 45, y = 2000 + (i / 20 | 0) * 45; if (!validBuildingSpot('house', x, y)) continue; camera.x = x; camera.y = y; clampCamera(); const s = worldToScreen(x, y); if (s.y > 80 && s.y < 280) return { x: s.x, y: s.y }; }
  });
  await t.page.evaluate(() => startBuild('house')); await expect(t.page.locator('#phoneStop')).toBeVisible();
  await t.drag({ x: 500, y: 200 }, { x: 540, y: 200 }); expect(await t.page.evaluate(() => buildMode)).toBe('house');
  await t.tap({ x: at.x + 40, y: at.y }); expect(await t.page.evaluate(() => buildMode)).toBe('house'); await t.page.locator('#buildGhostBar .go').tap(); await expect(t.page.locator('#phoneStop')).toBeHidden(); expect(await t.page.evaluate(() => [buildMode, buildings.filter(b => b.side === 'france' && b.type === 'house' && !b.complete).length])).toEqual([null, 1]);
  const flag = await t.page.evaluate(() => { const b = createBuilding('france', 'barracks', 3700, 2350, true); b.rallyX = 3850; b.rallyY = 2350; selectedUnits.clear(); selectedBuilding = b; window.B = b; camera.x = 3850; camera.y = 2350; clampCamera(); updateHud(true); const s = worldToScreen(3850, 2350); return { x: s.x, y: s.y - 3 }; });
  const cam = await t.cam(); await t.drag(flag, { x: flag.x + 120, y: flag.y - 40 });
  expect(await t.page.evaluate(() => B.rallyX)).toBeGreaterThan(3930); expect(await t.cam()).toEqual(cam);
  expect(t.errors).toEqual([]); await t.context.close();
});

for (const [name, size] of [['lying', { width: 844, height: 390 }], ['standing', { width: 390, height: 844 }]]) test(`a calm screen, ${name}: few buttons, all of them large and in view`, async ({ browser }) => {
  const t = await open(browser, size), W = size.width, H = size.height;
  const seen = () => t.page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && b.getBoundingClientRect().width).map(b => { const r = b.getBoundingClientRect(); return { row: !!b.closest('#actions'), name: b.id || b.dataset.go || b.dataset.phonePage || b.dataset.formation || b.dataset.action || b.dataset.for, x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height }; }));
  const names = async () => (await seen()).map(b => b.name).sort(), sound = async () => { for (const b of await seen()) { expect(b.w, b.name).toBeGreaterThanOrEqual(44); expect(b.h, b.name).toBeGreaterThanOrEqual(44); expect(b.x, b.name).toBeGreaterThanOrEqual(0); if (!b.row) expect(b.r, b.name).toBeLessThanOrEqual(W); if (!b.row) expect(b.b, b.name).toBeLessThanOrEqual(H); } };
  expect(await names()).toEqual(['boeren', 'bouwen', 'dorp', 'leger', 'mobileMapBtn', 'mobileMenuBtn']); await sound();
  await t.page.locator('[data-go="leger"]').tap();
  expect(await names()).toEqual(['bayonet', 'formatie', 'halt', 'meer', 'mobileMapBtn', 'mobileMenuBtn', 'phoneClose']); await sound();
  // The formations are one tap away, and choosing one works.
  await t.page.locator('[data-phone-page="formatie"]').tap(); expect(await names()).toEqual(expect.arrayContaining(['line', 'column', 'square'])); await sound();
  await t.page.locator('[data-formation="column"]').tap(); expect(await t.page.evaluate(() => selectedRegiments()[0].formation)).toBe('column');
  await t.page.locator('#phoneClose').tap(); expect(await names()).toContain('meer');
  await t.page.locator('[data-phone-page="meer"]').tap(); expect(await names()).toEqual(expect.arrayContaining(['defend-stance', 'info']));
  await t.page.locator('#phoneClose').tap(); await t.page.locator('#phoneClose').tap(); expect(await names()).toContain('dorp');
  // Building: a farmer, his tiles, a place picked or called off.
  await t.page.locator('[data-go="bouwen"]').tap(); expect(await names()).toEqual(expect.arrayContaining(['build-house', 'phoneClose'])); await sound();
  await t.page.locator('[data-action="build-house"]').tap(); expect(await names()).toEqual(['mobileMapBtn', 'mobileMenuBtn', 'phoneStop']);
  await t.page.locator('#phoneStop').tap(); expect(await t.page.evaluate(() => buildMode)).toBe(null);
  // The map opens large with nobody chosen, and a tap on it goes there.
  await t.page.locator('#phoneClose').tap({ timeout: 500 }).catch(() => {}); await t.page.locator('#mobileMapBtn').tap(); const m = await t.page.locator('#minimap').boundingBox();
  expect(m.width).toBeGreaterThan(Math.min(W * .9, 480)); expect(m.x).toBeGreaterThanOrEqual(0); expect(m.y + m.height).toBeLessThanOrEqual(H);
  await t.page.touchscreen.tap(m.x + m.width * .5, m.y + m.height * .5); await expect(t.page.locator('#minimap')).toBeHidden();
  const over = await t.cam(); expect(Math.abs(over.x - 4000)).toBeLessThan(500); expect(Math.abs(over.y - 2500)).toBeLessThan(500);
  // The menu holds what stood round the edges.
  await t.page.locator('#mobileMenuBtn').tap(); await expect(t.page.locator('#phoneMenu')).toBeVisible(); await sound();
  await t.page.locator('#phoneMenu [data-for="isoOverviewToggle"]').tap(); expect(await t.page.evaluate(() => document.getElementById('isoOverviewToggle').getAttribute('aria-pressed'))).toBe('true');
  await expect(t.page.locator('#phoneMenu')).toBeHidden();
  expect(t.errors).toEqual([]); await t.context.close();
});
