'use strict';
const { test, expect } = require('@playwright/test');

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=schepen&kaart=eilanden');
  await page.waitForFunction(() => window.__SHIPS_V1__ && window.__TERRITORIES__?.state()?.points?.length === 3, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__NRTS_HUMAN_BRITAIN__ = true;
    window.F = window.__SHIPS_V1__;
    window.go = (seconds, until) => { for (let i = 0; i < seconds * 10; i++) { update(.1); if (until?.()) return i / 10; } return seconds; };
    window.regiment = (side, x, y) => {
      const men = Array.from({ length: 18 }, (_, i) => createUnit(side, 'infantry', x + i % 6 * 18, y + Math.floor(i / 6) * 18));
      return createRegiment(side, [...men, createUnit(side, 'officer', x, y + 60), createUnit(side, 'drummer', x + 20, y + 60)]);
    };
  });
  return errors;
}

test('an order to another island is carried out by ship', async ({ page }) => {
  const errors = await open(page);
  const out = await page.evaluate(() => {
    const reg = regiment('france', 2100, 1500), ship = F.launch('france', 'transport', 3000, 1500), before = populationUsed('france');
    orderGroupPathV06(reg, 4000, 2400, 'line', 0);
    go(60, () => ship.job === 'carry'); const aboard = { men: ship.cargo?.men.length, onField: regiments.includes(reg), counted: populationUsed('france') === before };
    go(120, () => !ship.cargo); go(25);
    const men = regimentMembers(reg), c = centroid(men);
    return { aboard, landed: men.length, there: Math.hypot(c.x - 4000, c.y - 2400) < 60, formation: reg.formation, back: regiments.filter(r => r === reg).length, wet: men.filter(u => __SEA_V1__.wet(u.x, u.y)).length };
  });
  expect(out).toEqual({ aboard: { men: 20, onField: false, counted: true }, landed: 20, there: true, formation: 'line', back: 1, wet: 0 });
  expect(errors).toEqual([]);
});

test('without a ship the regiment waits on its own shore', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    const reg = regiment('france', 2100, 1500); orderGroupPathV06(reg, 4000, 2400, 'line', 0); const said = statusEl.textContent; go(40);
    const c = centroid(regimentMembers(reg)); const waiting = F.passages().length; orderGroupPathV06(reg, 1900, 1500, 'line', 0);
    return { said, isle: F.nearestIsle(c.x, c.y), waiting, after: F.passages().length };
  });
  expect(out.said).toContain('haven'); expect(out).toMatchObject({ isle: 1, waiting: 1, after: 0 });
});

test('peasants build a harbour on the coast and the harbour builds ships', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    economies.france.wood = economies.france.food = 3000;
    selectedUnits.clear(); units.filter(u => u.side === 'france' && u.type === 'worker').slice(0, 3).forEach(u => selectedUnits.add(u)); updateHud(true);
    const button = !!actionsEl.querySelector('[data-action="build-harbour"]');
    startBuild('harbour'); placeBuilding('harbour', 2500, 1300);
    const port = buildings.find(b => b.type === 'harbour'); go(120, () => port?.complete);
    selectedUnits.clear(); selectedBuilding = port; updateHud(true); actionsEl.querySelector('[data-action="train-transport"]').click(); go(40);
    const ship = F.ships()[0];
    return { button, complete: port.complete, shore: __SEA_V1__.inland(port.x, port.y) < 130, inland: validBuildingSpot('harbour', 1500, 2000), house: validBuildingSpot('house', port.x + 400, port.y), type: ship?.type, afloat: __SEA_V1__.inland(ship.x, ship.y) < -90 };
  });
  expect(out).toEqual({ button: true, complete: true, shore: true, inland: false, house: false, type: 'transport', afloat: true });
});

test('a tap on a ship chooses it, the next one sails it; frigates fight and what sinks is lost', async ({ page }) => {
  await open(page);
  const out = await page.evaluate(() => {
    const ship = F.launch('france', 'transport', 3000, 1900); selectPoint(3000, 1900, false); const chosen = F.chosen() === ship, title = selectionTitleEl.textContent;
    issueMove(3200, 2600); go(40); const sailed = Math.hypot(ship.x - 3200, ship.y - 2600) < 40;
    const ours = F.launch('france', 'frigate', 5000, 700), theirs = F.launch('britain', 'transport', 5200, 900); go(90, () => theirs.dead);
    const man = createUnit('france', 'infantry', 100, 100); units.splice(units.indexOf(man), 1); ship.cargo = { reg: null, waiting: [], men: [man], to: null }; const aboard = F.aboard('france').length; F.hurt(ship, 9999);
    return { chosen, title, sailed, sunk: theirs.dead, ours: ours.hp === ours.maxHp, aboard, drowned: man.dead, left: F.aboard().length };
  });
  expect(out).toEqual({ chosen: true, title: 'Transportschip', sailed: true, sunk: true, ours: true, aboard: 1, drowned: true, left: 0 });
});

test('the British build a fleet and come over the sea', async ({ page }) => {
  test.setTimeout(150000);
  await open(page);
  const out = await page.evaluate(async () => {
    window.__NRTS_HUMAN_BRITAIN__ = false;
    for (let i = 0; i < 24 && !F.stats().landed; i++) { go(20); await new Promise(r => setTimeout(r)); }
    return { harbour: buildings.some(b => b.type === 'harbour' && b.side === 'britain'), ...F.stats() };
  });
  expect(out.harbour).toBe(true); expect(out.landed).toBeGreaterThan(0);
});

test('other maps have no sea and fetch no ships', async ({ page }) => {
  const asked = []; page.on('request', r => { if (r.url().includes('/iso/ships/')) asked.push(r.url()); });
  await page.goto('/play.html?view=iso&test=schepen');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  expect(await page.evaluate(() => [window.__SEA_V1__, window.__SHIPS_V1__, window.__SHIP_ART_V1__, BUILDINGS.harbour].map(x => x === undefined))).toEqual([true, true, true, true]);
  expect(asked).toEqual([]);
});
