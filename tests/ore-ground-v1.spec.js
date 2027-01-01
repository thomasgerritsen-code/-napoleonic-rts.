const { test, expect } = require('@playwright/test');

// Iron, stone and gold ground (ore-ground-v1): a settlement that grows round it does not shut it in.
for (const map of ['rivierdal', 'bergpas', 'eilanden']) test(`${map}: every ore keeps a place for its mine, whatever is built round it`, async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`/play.html?view=iso&test=1&licht=1&kaart=${map}`);
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__PITS_V1__?.sites().length > 0 && window.__MINES_V1__.deposits().length > 0, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    paused = true; for (const g of ['wood', 'food', 'stone', 'iron', 'gold', 'planks']) economies.france[g] = 1e6;
    const ores = [...__MINES_V1__.deposits().map(d => ['mine', d]), ...__PITS_V1__.sites().map(s => [s.goods === 'stone' ? 'quarry' : 'goldmine', s])], out = [];
    for (const [type, g] of ores) {
      const o = { type, start: validBuildingSpot(type, g.x, g.y), onTop: ['house', 'barracks', 'stable'].some(t => validBuildingSpot(t, g.x, g.y)), put: 0 };
      // Fields first, then everything that will fit, as near as it may come.
      for (const s of __FIELD_SITES_V1__.sites) if (Math.hypot(s.x - g.x, s.y - g.y) < 500 && __FIELD_SITES_V1__.free(s)) { createBuilding('france', 'farm', s.x, s.y); o.put++; }
      for (let q = 30; q < 300; q += 15) for (let i = 0; i < 24; i++) for (const t of ['house', 'barracks']) {
        const x = Math.round(g.x + Math.cos(i * Math.PI / 12) * q), y = Math.round(g.y + Math.sin(i * Math.PI / 12) * q);
        if (validBuildingSpot(t, x, y) && createBuilding('france', t, x, y)) o.put++;
      }
      const b = constructBuilding('france', type, g.x + 15, g.y - 10, livingUnits('france').slice(0, 1));
      o.built = !!b && Math.hypot(b.x - g.x, b.y - g.y) <= 120; o.apart = !!b && !buildings.some(q => q !== b && !q.dead && Math.abs(q.x - b.x) < (q.w + b.w) / 2 && Math.abs(q.y - b.y) < (q.h + b.h) / 2);
      o.again = validBuildingSpot(type, g.x, g.y); out.push(o);
    }
    return out;
  });
  console.log('ORE_GROUND', map, JSON.stringify(r));
  for (const o of r) { expect(o).toMatchObject({ start: true, onTop: false, built: true, apart: true, again: false }); expect(o.put).toBeGreaterThan(1); }
  expect(errors).toEqual([]);
});

test('with a building on the ore already the mine comes beside it, and is worked', async ({ page }) => {
  test.setTimeout(90000); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=1&licht=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__MINES_V1__.deposits().length > 0, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    paused = true; const d = __MINES_V1__.deposits()[0], ws = livingUnits('france').slice(0, 3), out = {}; economies.france.wood = 1e4; __VILLAGE_TRADES_V1__.villages().forEach(v => { v.side = null; });
    // As in a battle saved before the ore was kept free.
    const old = createBuilding('france', 'house', d.x, d.y); out.old = !!old;
    selectedUnits.clear(); ws.forEach(u => selectedUnits.add(u));
    const g = (startBuild('mine'), __BUILD_GHOST_V1__.look('mine', d.x, d.y)); out.ghost = g.ok; placeBuilding('mine', g.x, g.y);
    const b = buildings.find(q => q.type === 'mine' && !q.dead); out.aside = b && Math.hypot(b.x - d.x, b.y - d.y) > 24; out.same = b?.x === g.x && b?.y === g.y;
    const had = economies.france.iron; for (let i = 0; i < 2400 && economies.france.iron <= had; i++) RTS_SIM.step(.25);
    out.complete = b?.complete; out.iron = economies.france.iron > had; out.mined = d.amount < d.maxAmount; return out;
  });
  expect(r).toEqual({ old: true, ghost: true, aside: true, same: true, complete: true, iron: true, mined: true }); expect(errors).toEqual([]);
});
