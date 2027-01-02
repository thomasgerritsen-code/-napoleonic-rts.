const { test, expect } = require('@playwright/test');

// Setting the enemy's land on fire: houses, corn and woods, and putting a fire out.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; let s = 1815; Math.random = () => { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; });
  await page.goto('/play.html?view=iso&test=arson&gpu=off&licht=1');
  await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__ARSON_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; TERRAIN_WOODS.length = 0; isVisibleToFrance = () => true;
    window.mk = (side, x, y, n = 18) => {
      const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + i % 9 * 14, y + (i / 9 | 0) * 14));
      return createRegiment(side, [...us, createUnit(side, 'officer', x, y + 40), createUnit(side, 'drummer', x + 14, y + 40)]);
    };
    window.run = t => { for (let i = 0; i < t * 30; i++) update(1 / 30); };
    window.pick = r => { selectedUnits.clear(); regimentMembers(r).forEach(u => selectedUnits.add(u)); };
  });
  return errors;
}

test('a tap on an enemy house sends the men to burn it down; walls hardly mind muskets', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const h = createBuilding('britain', 'house', 3900, 2300), t = createBuilding('britain', 'tower', 3500, 2300), a = mk('france', 3850, 2480);
    run(.5); pick(a); issueMove(3900, 2300); const told = statusEl.textContent, parties = __ARSON_V1__.parties().length;
    let lit = -1; for (let s = 0; s < 60 && lit < 0; s++) { run(1); if (h.burning > 0) lit = s; }
    const hp = h.hp; let down = -1; for (let s = 0; s < 150 && down < 0; s++) { run(1); if (h.dead) down = s; }
    const m = createBuilding('britain', 'barracks', 5000, 2300), w = m.hp; dealCombatDamage(regimentMembers(a)[0], m, 100, 0);
    return { told, parties, lit, hp, down, stone: __ARSON_V1__.canBurn(t), musket: w - m.hp };
  });
  expect(errors).toEqual([]);
  expect(r.told).toContain('woning'); expect(r.parties).toBe(1);
  expect(r.lit).toBeGreaterThan(2); expect(r.lit).toBeLessThan(45);
  expect(r.hp).toBeGreaterThan(200); expect(r.down).toBeGreaterThan(15); expect(r.stone).toBe(false);
  expect(r.musket).toBeGreaterThan(0); expect(r.musket).toBeLessThan(60);
});

test('a button says what of the enemy can be burnt near by, and sends the men to the nearest', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const far = createBuilding('britain', 'barracks', 4500, 2300), own = createBuilding('france', 'house', 3850, 2380), h = createBuilding('britain', 'house', 3900, 2100), a = mk('france', 3850, 2480);
    const button = () => { actionSignature = ''; updateHud(true); return document.querySelector('[data-action="burn-house"]'); }, out = {};
    selectedUnits.clear(); out.none = !!button(); run(.5); pick(a); const b = button(); out.text = b?.textContent; b?.click();
    out.target = __ARSON_V1__.parties()[0]?.target === h; out.told = statusEl.textContent; out.after = !!button();
    h.dead = own.dead = true; run(2); out.next = button()?.textContent; far.dead = true; run(2); out.gone = !!button();
    selectedUnits.clear(); regimentMembers(a).slice(0, 3).forEach(u => selectedUnits.add(u)); createBuilding('britain', 'house', 3900, 2100); run(2); out.few = !!button(); return out;
  });
  expect(errors).toEqual([]);
  expect(r).toEqual({ none: false, text: 'In brand stekende woning', target: true, told: 'Uw soldaten gaan de woning in brand steken.', after: false, next: 'In brand stekende kazerne', gone: false, few: false });
});

test('peasants put a fire out, but not under the eyes of the enemy', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const men = (side, x) => [0, 1, 2, 3, 4].map(i => createUnit(side, 'worker', x + i * 20, 2420));
    const safe = createBuilding('france', 'house', 3300, 2300), held = createBuilding('france', 'house', 4500, 2300), us = men('france', 3260); men('france', 4460); const guard = regimentMembers(mk('britain', 4480, 2480)).map(u => [u, u.x, u.y]);
    __ARSON_V1__.ignite(safe); __ARSON_V1__.ignite(held); let buckets = 0;
    for (let i = 0; i < 38; i++) { run(1); if (i === 2) buckets = us.filter(u => u.bucket).length; for (const [u, x, y] of guard) { u.x = x; u.y = y; } }
    const out = { buckets, safe: [safe.burning, safe.dead, safe.hp / safe.maxHp], held: held.burning, after: us.filter(u => u.bucket).length };
    return out;
  });
  expect(errors).toEqual([]); 
  expect(r.buckets).toBeGreaterThan(3); expect(r.safe[0]).toBe(0); expect(r.safe[1]).toBeFalsy(); expect(r.safe[2]).toBeGreaterThan(.6);
  expect(r.held).toBeGreaterThan(.4); expect(r.after).toBe(0);
});

test('a cornfield burns off and is lost, and a wood carries the fire on', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const s = __FIELD_SITES_V1__.sites.find(q => q.half > 100 && q.x > 3200 && q.x < 5500 && q.y > 1200 && q.y < 3800), f = createBuilding('britain', 'farm', s.x, s.y); run(.5); f.cropStock = f.cropCapacity;
    const full = f.cropStock; __ARSON_V1__.ignite(f); run(10); const some = f.cropStock / full; run(70); const field = { some, dead: f.dead, black: __ARSON_V1__.black().length };
    const trees = resources.filter(q => q.type === 'wood' && !q.dead); let best = trees[0], bn = 0;
    for (const q of trees) { const n = trees.filter(p => Math.hypot(p.x - q.x, p.y - q.y) < 130).length; if (n > bn) { bn = n; best = q; } }
    const reg = mk('france', best.x - 60, best.y + 40, 14); run(.5); pick(reg); actionSignature = ''; updateHud(true);
    const button = !!document.querySelector('[data-action="burn-wood"]'); const lit = __ARSON_V1__.burnWood(), first = __ARSON_V1__.trees().length;
    pick(reg); issueMove(best.x + 900, best.y + 700); run(60); return { field, button, lit, first, all: __ARSON_V1__.stats().trees, gone: trees.filter(q => q.dead).length };
  });
  expect(errors).toEqual([]);
  expect(r.field.some).toBeLessThan(.95); expect(r.field.some).toBeGreaterThan(.4); expect(r.field.dead).toBe(true); expect(r.field.black).toBe(1);
  expect(r.button).toBe(true); expect(r.lit).toBe(true); expect(r.first).toBe(3);
  expect(r.all).toBeGreaterThan(3); expect(r.gone).toBeGreaterThan(2); expect(r.all).toBeLessThan(41);
});

test('the fire is drawn, and costs nothing when nothing burns', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(async () => {
    const frame = () => new Promise(q => requestAnimationFrame(() => requestAnimationFrame(q))), h = createBuilding('france', 'house', 3900, 2300);
    camera.zoom = 1.4; camera.x = 3900; camera.y = 2300; clampCamera(); await frame(); const cold = __FIRE_ART_V1__.stats().flames;
    __ARSON_V1__.ignite(h, .8); for (let i = 0; i < 200 && !__FIRE_ART_V1__.ready(); i++) await new Promise(q => setTimeout(q, 50)); await frame(); return { cold, hot: __FIRE_ART_V1__.stats() };
  });
  expect(errors).toEqual([]); expect(r.cold).toBe(0); expect(r.hot.flames).toBeGreaterThan(3); expect(r.hot.smoke).toBeGreaterThan(3);
});
test('a house that burns has flames on what still stands of it, and its smoke rises from there', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=vuurbeeld&licht=1'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__FIRE_ART_V1__, null, { timeout: 90_000 });
  const r = await page.evaluate(async () => {
    const A = __FIRE_ART_V1__; A.load(); for (let i = 0; i < 200 && !A.ready(); i++) await new Promise(q => setTimeout(q, 50));
    const soot = document.createElement('canvas'); soot.width = soot.height = 33;
    // The same house, whole and in ruins: where its flames stand, and where its smoke is.
    const look = (hp, fire) => {
      const feet = [], clouds = [], g = new Proxy({ drawImage(image, ...a) { if (a.length === 8 && image.width > 2000) feet.push(a[5] + a[7]); else if (image.width === 48) clouds.push(a[1] + a[3] / 2); }, save() {}, restore() {}, translate() {}, scale() {}, fillRect() {} }, { set: () => true, get: (t, k) => t[k] });
      A.house(g, { zoom: 1, ppm: 22.5, m: 22.5, wind: { x: .9, y: -.4 }, soot, light: false, thin: 1, night: 0 }, { id: 7, w: 75, h: 67, hp, maxHp: 1 }, 300, 300, fire, 40);
      return { n: feet.length, top: 300 - Math.min(...feet), low: 300 - Math.max(...feet), puffs: clouds.length, smokeFoot: 300 - Math.max(...clouds), smokeTop: 300 - Math.min(...clouds) };
    };
    return { whole: look(1, .4), ruin: look(.15, .4), blaze: look(1, 1) };
  });
  console.log('HOUSE_FIRE', JSON.stringify(r));
  for (const q of Object.values(r)) { expect(q.low).toBeGreaterThan(0); expect(q.n).toBeGreaterThan(5); expect(q.puffs).toBeGreaterThan(8); expect(q.smokeTop).toBeGreaterThan(q.top + 60); expect(q.smokeFoot).toBeLessThan(q.top + 40); }
  expect(r.ruin.top).toBeLessThan(r.whole.top * .65); expect(r.blaze.n).toBeGreaterThan(r.whole.n); expect(errors).toEqual([]);
});

test('what has burnt stays black: trunks that stand without a crown, scorched earth and sooty walls, and a felled tree none of it', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(async () => {
    const B = __BURNT_LAND_V1__, wood = resources.filter(q => q.type === 'wood' && !q.dead), tree = wood[0];
    const felled = wood.find(q => Math.hypot(q.x - tree.x, q.y - tree.y) > 700); let now = performance.now();
    const look = (x, y) => { camera.zoom = 1; lookAtPlace(x, y); for (let i = 0; i < 3; i++) renderStableFrameV1(() => draw(), now += 33); return { ...B.stats(), ruins: __ISO_VIEW_V1__.stats().ruins }; };
    window.isExploredV06 = () => true; look(tree.x, tree.y); const before = B.look(tree, elapsed);
    __ARSON_V1__.lightWood(tree); run(3); look(tree.x, tree.y); run(8); look(tree.x, tree.y); const half = { ...B.look(tree, elapsed) };
    run(20); const after = look(tree.x, tree.y), black = { ...B.look(tree, elapsed) };
    felled.amount = 0; felled.dead = true; run(2); look(felled.x, felled.y); const cut = B.look(felled, elapsed);
    const h = createBuilding('britain', 'house', 3900, 2300); look(h.x, h.y); __ARSON_V1__.ignite(h, 1); run(1); look(h.x, h.y); h.hp = 1; run(3); look(h.x, h.y); run(2); const house = look(h.x, h.y), fallen = __CRUMBLE_V1__.fallen().map(q => q.burnt);
    const saved = __SAVED_GAME_V1__ ? JSON.stringify(__SAVED_GAME_V1__.pack()).includes('charred') : null;
    const glow = B.glowing(elapsed).length; elapsed += B.stays + 5; const gone = look(h.x, h.y), old = { ...B.look(tree, elapsed) };
    return { before, half, after, black, dead: tree.dead, cut, house, fallen, glow, gone, old, saved };
  });
  expect(errors).toEqual([]);
  expect(r.before).toBeNull(); expect(r.half.trunk).toBe(1); expect(r.half.crown).toBeGreaterThan(0); expect(r.half.crown).toBeLessThan(1);
  expect(r.dead).toBe(true); expect(r.black).toEqual({ crown: 0, trunk: 1 }); expect(r.after.spots).toBeGreaterThan(0); expect(r.after.glowing).toBeGreaterThan(0);
  expect(r.cut).toBeNull();
  expect(r.fallen).toEqual([true]); expect(r.house.ruins).toBe(1); expect(r.glow).toBeGreaterThan(0); expect(r.saved).not.toBe(false);
  expect(r.old.trunk).toBe(0); expect(r.gone.spots).toBe(0);
});
