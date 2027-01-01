const { test, expect } = require('@playwright/test');
// Hunt, fishery and cattle farm (larder-v1): food that goes on in winter.
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&test=vee', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__LARDER_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.run = t => { for (let i = 0; i < t * 10; i++) update(.1); };
    window.hall = buildings.find(b => b.type === 'towncenter' && b.side === 'france'); window.hands = units.filter(u => u.type === 'worker' && u.side === 'france');
    window.near = (type, cx, cy, from = 0) => { for (let r = from; r < 1500; r += 30) for (let i = 0; i < 24; i++) { const x = Math.round(cx + Math.cos(i * Math.PI / 12) * r), y = Math.round(cy + Math.sin(i * Math.PI / 12) * r); if (validBuildingSpot(type, x, y) && !segmentCrossesBlockedWaterV067(hall.x, hall.y, x, y)) return { x, y }; } };
    // Only what our own hands bring counts.
    __VILLAGE_TRADES_V1__.villages().forEach(v => { v.side = null; }); hands.forEach(u => stopWorkerAtCurrentPosition(u));
  });
  return errors;
}

test('cattle farm: the builders stay to work there, and it goes on in winter', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await open(page);
  const r = await page.evaluate(() => {
    economies.france.wood = 1000; economies.france.food = 500; Object.assign(economies.france, { stone: 0, planks: 200 });
    const p = near('ranch', hall.x, hall.y, 200), b = constructBuilding('france', 'ranch', p.x, p.y, hands.slice(0, 2)), paid = [1000 - economies.france.wood, 500 - economies.france.food];
    for (let i = 0; i < 900 && !b.complete; i++) run(.1); run(.3);
    const at = __LARDER_V1__.handsAt(b).length, before = __LARDER_V1__.stats().milk; run(60); const summer = __LARDER_V1__.stats().milk - before;
    const third = __LARDER_V1__.assign(hands[2], b), fourth = __LARDER_V1__.assign(hands[3], b), jobs = __HOUSEHOLD_V1__.count('france');
    selectedUnits.clear(); selectedUnits.add(hands[4]); selectedBuilding = null; updateHud(true); renderDynamicActions();
    return { built: b.complete, paid, at, summer, third, fourth, food: jobs.food, buttons: ['build-hunt', 'build-fishery', 'build-ranch', 'larder-assign'].map(a => !!document.querySelector(`[data-action="${a}"]`)), full: document.querySelector('[data-action="larder-assign"]').disabled };
  });
  expect(r).toMatchObject({ built: true, paid: [120, 0], at: 2, third: true, fourth: false, buttons: [true, true, true, true], full: true });
  expect(r.summer).toBeGreaterThan(60); expect(r.food).toBeGreaterThanOrEqual(3); expect(errors).toEqual([]);
});

test('fishermen work on the bank, hunters bring in game, and the herds grow again', async ({ page }) => {
  test.setTimeout(75_000);
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const dry = near('ranch', hall.x, hall.y, 200), inland = __LARDER_V1__.bank(dry.x, dry.y) ? null : validBuildingSpot('fishery', dry.x, dry.y);
    let shore = null; for (let y = 500; y < 1500 && !shore; y += 40) for (let x = riverCenterXAtYV067(y) - 160; x > riverCenterXAtYV067(y) - 320 && !shore; x -= 15) if (validBuildingSpot('fishery', x, y)) shore = { x, y };
    const hut = createBuilding('france', 'fishery', shore.x, shore.y, true); hands[0].x = shore.x - 60; hands[0].y = shore.y + 40; __LARDER_V1__.assign(hands[0], hut); run(45);
    const W = __WILDLIFE_V1__, deer = W.animals().filter(a => a.kind !== 'rabbit').sort((a, b) => Math.hypot(a.x - hall.x, a.y - hall.y) - Math.hypot(b.x - hall.x, b.y - hall.y))[0];
    const q = near('hunt', deer.x, deer.y, 60), lodge = createBuilding('france', 'hunt', q.x, q.y, true); hands.slice(1, 4).forEach((u, i) => { u.x = q.x + i * 20; u.y = q.y + 60; __LARDER_V1__.assign(u, lodge); });
    const herd = W.animals().map(a => a.id); run(75); const s = __LARDER_V1__.stats(), left = new Set(W.animals().map(a => a.id)); // one may be born meanwhile
    const kept = hands.slice(1, 4).every(u => u.larderId === lodge.id); hands.forEach(u => stopWorkerAtCurrentPosition(u)); hands.forEach(u => { u.larderId = null; }); const low = W.animals().length; run(75);
    return { inland, fish: s.fish, wet: waterAtV067(hands[0].x, hands[0].y), shots: s.shots, bagged: s.bagged, meat: s.meat, gone: herd.filter(id => !left.has(id)).length, kept, born: W.animals().length - low };
  });
  expect(r.inland).not.toBe(true); expect(r.fish).toBeGreaterThanOrEqual(20); expect(r.wet).toBe(false);
  expect(r.bagged).toBeGreaterThan(0); expect(r.shots).toBeGreaterThanOrEqual(r.bagged); expect(r.meat).toBeGreaterThan(0); expect(r.gone).toBeGreaterThan(0); expect(r.kept).toBe(true); expect(r.born).toBeGreaterThan(0); expect(errors).toEqual([]);
});
