const { test, expect } = require('@playwright/test');
const { startMatch } = require('./helpers/online-match');
test.use({ trace: 'off' });
// Buttons and taps that once worked on the local field only: in an online match the server carries them out.
test('online the British player digs in his camp, sends his wounded to hospital and burns a French house', async ({ browser }) => {
  test.setTimeout(150_000); const { a, b, sim, errors, close } = await startMatch(browser);
  try {
    const X = 3700, Y = 2300;
    await sim.evaluate(([X, Y]) => {
      for (let i = resources.length - 1; i >= 0; i--) if (Math.hypot(resources[i].x - X, resources[i].y - Y) < 700) resources.splice(i, 1);
      Object.assign(economies.britain, { wood: 5000, iron: 5000, stone: 900, planks: 900, steel: 900 });
      const camp = createBuilding('britain', 'camp', X, Y, true), tent = createBuilding('britain', 'hospital', X + 420, Y - 260, true), house = createBuilding('france', 'house', X - 420, Y + 330, true);
      livingUnits('britain').filter(u => u.type === 'worker').slice(0, 5).forEach((u, i) => { u.x = u.targetX = X + 90 + i * 14; u.y = u.targetY = Y + 150; u.task = null; });
      const hurt = makeInfantryRegimentScenarioV062('britain', X + 150, Y - 330, 18), torch = makeInfantryRegimentScenarioV062('britain', X - 300, Y + 210, 18);
      for (const u of regimentMembers(hurt).slice(0, 8)) { u.hp = u.maxHp * .5; u.injuryLevel = 1; }
      window.probe = { camp: camp.id, tent: tent.id, house: house.id, hurt: hurt.id, torch: torch.id };
    }, [X, Y]);
    const ids = await sim.evaluate(() => probe);
    await expect.poll(() => b.evaluate(i => !!buildings.find(q => q.id === i.camp) && regiments.some(r => r.id === i.torch), ids)).toBe(true);
    const press = (action, pick) => expect.poll(() => b.evaluate(([action, pick, ids]) => {
      selectedUnits.clear(); selectedBuilding = null; if (pick === 'camp') selectedBuilding = buildings.find(q => q.id === ids.camp); else for (const u of regimentMembers(regiments.find(r => r.id === ids[pick]))) selectedUnits.add(u);
      updateHud(true); const k = document.querySelector(`[data-action="${action}"]`); if (!k || k.disabled) return k ? k.title : 'geen knop'; k.click(); return 'gedrukt';
    }, [action, pick, ids]), { timeout: 10_000 }).toBe('gedrukt');
    await press('camp-fort', 'camp');
    await expect.poll(() => sim.evaluate(() => [...new Set(__FIELDWORKS_V1__.works().map(s => s.side + s.type))].join())).toContain('britainfieldearth');
    await expect.poll(() => b.evaluate(() => __FIELDWORKS_V1__.works().filter(s => s.side === 'france').length)).toBeGreaterThan(3);
    await press('to-hospital', 'hurt');
    await expect.poll(() => sim.evaluate(() => __HOSPITAL_ORDERS_V1__.stats().sent)).toBe(1); // 'careAt' itself is over as soon as they are there and whole
    // A tap on the enemy's house, as in an ordinary game.
    await b.evaluate(ids => { const h = buildings.find(q => q.id === ids.house); selectedBuilding = null; selectedUnits.clear(); for (const u of regimentMembers(regiments.find(r => r.id === ids.torch))) selectedUnits.add(u); issueMove(h.x, h.y); }, ids);
    await expect.poll(() => sim.evaluate(() => buildings.find(q => q.id === probe.house)?.burning > 0), { timeout: 50_000 }).toBe(true);
    await expect.poll(() => b.evaluate(ids => buildings.find(q => q.id === ids.house)?.burning > 0, ids)).toBe(true);
    // The French player looks elsewhere, and is told.
    await expect.poll(() => a.evaluate(() => [...__ALARM_V1__.notes().map(n => n.text), statusEl.textContent].join()), { timeout: 10_000 }).toContain('woning');
    expect(errors).toEqual([]);
  } finally { await close(); }
});
