const { test, expect } = require('@playwright/test');
const { startMatch } = require('./helpers/online-match');
test.use({ trace: 'off' });
// A complete fortress in an online match: one a side, whole in both views, and known to the enemy once he has seen it.
test('a player raises a fortress online, mans it, and the enemy finds it standing there', async ({ browser }) => {
  test.setTimeout(170_000); const { a, b, sim, errors, close } = await startMatch(browser);
  try {
    const X = 4900, Y = 2350;
    await sim.evaluate(([X, Y]) => {
      const V = __FORTRESS_V1__; for (let i = resources.length - 1; i >= 0; i--) if (V.inward(resources[i].x - X, resources[i].y - Y) > -190) resources.splice(i, 1);
      livingUnits('britain').filter(u => u.type === 'worker').slice(0, 5).forEach((u, i) => { u.x = u.targetX = X + i * 14; u.y = u.targetY = Y; u.task = null; });
      for (const s of ['france', 'britain']) Object.assign(economies[s], { wood: 5000, iron: 5000, stone: 3000, planks: 900, steel: 900 });
      makeInfantryRegimentScenarioV062('britain', X, Y + 90, 18);
    }, [X, Y]);
    await expect.poll(() => b.evaluate(X => livingUnits('france').filter(u => u.type === 'worker' && Math.abs(u.x - X) < 300).length, X)).toBe(5);
    await b.waitForTimeout(500); // the view glides men to where the server put them
    // By the button and a tap on the field; the ghost shows where it goes, and that spot is what is asked for.
    const lay = () => b.evaluate(([X, Y]) => {
      selectedBuilding = null; selectedUnits.clear(); for (const u of livingUnits('france')) if (u.type === 'worker' && Math.abs(u.x - X) < 700) selectedUnits.add(u);
      camera.x = X; camera.y = Y; camera.zoom = .7; updateHud(true); const k = document.querySelector('[data-action="build-fortress"]'); if (!k || k.disabled) return 'geen knop'; k.click();
      const ev = type => { const s = worldToScreen(X, Y); canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, clientX: s.x, clientY: s.y })); }; ev('pointerdown'); ev('pointerup'); return statusEl.textContent;
    }, [X, Y]);
    expect(await lay()).toBe('Bouwopdracht verstuurd.');
    await expect.poll(() => sim.evaluate(() => __FORTRESS_V1__.forts().map(f => [f.side, f.pieces.length].join())), { timeout: 15_000 }).toEqual(['britain,97']);
    expect(await sim.evaluate(() => [economies.britain.planks, economies.britain.steel, economies.france.planks])).toEqual([750, 820, 900]);
    await expect.poll(() => b.evaluate(() => __FORTRESS_V1__.forts().map(f => [f.side, f.pieces.filter(Boolean).length].join()))).toEqual(['france,97']);
    expect(await b.evaluate(() => { const V = __FORTRESS_V1__, f = V.forts()[0]; return V.plan(f, f).problem; })).toContain('al een vesting');
    // The peasants work on it.
    await expect.poll(() => sim.evaluate(() => __FORTRESS_V1__.forts()[0].pieces.some(s => s.construction > .05 && s.hp > s.maxHp * .06)), { timeout: 30_000 }).toBe(true);
    await sim.evaluate(() => { for (const s of __FIELDWORKS_V1__.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } });
    // Its rampart is a walkway in his view too, as high as on the server.
    await expect.poll(() => b.evaluate(() => __FIELDWORKS_V1__.works().filter(s => s.type === 'fieldwalk').length), { timeout: 15_000 }).toBe(78);
    const heights = p => p.evaluate(() => { const V = __FORTRESS_V1__, f = V.forts()[0]; return [[0, 0], [500, 0], [580, 0], [0, 400], [610, 480]].map(([x, y]) => Math.round(V.heightAt(f.x + x, f.y + y))); });
    expect(await heights(b)).toEqual(await heights(sim)); expect((await heights(b))[1]).toBeGreaterThan(50);
    // The regiment goes up on the rampart by an ordinary order.
    await b.evaluate(() => { const V = __FORTRESS_V1__, f = V.forts()[0], d = __FORT_POSTS_V1__.decks().reduce((p, q) => Math.hypot(q.x - f.x, q.y - f.y - V.size.B) < Math.hypot(p.x - f.x, p.y - f.y - V.size.B) ? q : p), r = regiments.find(q => q.side === 'france' && regimentMembers(q).length > 12); selectedUnits.clear(); regimentMembers(r).forEach(u => selectedUnits.add(u)); issueMove(d.x, d.y); });
    await expect.poll(() => b.evaluate(() => units.filter(u => u.side === 'france' && __FIELDWORKS_V1__.ext.raised(u)).length), { timeout: 40_000 }).toBeGreaterThan(5);
    // The French know nothing of it until a scout sees a corner; then the whole fort stands in their view, without the men in the yard.
    expect(await a.evaluate(() => __FIELDWORKS_V1__.works().length)).toBe(0);
    await sim.evaluate(([X, Y]) => { v05PeaceMode = true; const u = createUnit('france', 'cavalry', X - 900, Y - 560); u.x = u.targetX = X - 900; u.y = u.targetY = Y - 560; window.scout = u; }, [X, Y]);
    await expect.poll(() => a.evaluate(() => __FORTRESS_V1__.forts().map(f => [f.side, f.pieces.filter(Boolean).length].join())), { timeout: 15_000 }).toEqual(['britain,97']);
    expect(await a.evaluate(([X, Y]) => units.filter(u => u.side === 'britain' && Math.hypot(u.x - X, u.y - Y) < 200).length, [X, Y])).toBe(0);
    expect(await heights(a)).toEqual(await heights(sim));
    // Seen from one corner it is drawn whole, in the colours of its real owner.
    expect(await a.evaluate(() => { const f = __FORTRESS_V1__.forts()[0]; return [isExploredV06(f.x, f.y), f.pieces.some(s => isExploredV06(s.x, s.y)), f.pieces[0].nativeSide]; })).toEqual([false, true, 'britain']);
    // It stays on his map when the scout is gone, and does not keep him from a fort of his own.
    await sim.evaluate(() => { scout.x = scout.targetX = 700; scout.y = scout.targetY = 900; }); await a.waitForTimeout(700);
    expect(await a.evaluate(() => [__FORTRESS_V1__.forts().length, __FORTRESS_V1__.plan({ x: 2600, y: 3600 }, { x: 2600, y: 3600 }).problem || ''])).toEqual([1, expect.not.stringContaining('al een vesting')]);
    expect(errors).toEqual([]);
  } finally { await close(); }
});
