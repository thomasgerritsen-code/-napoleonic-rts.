const { test, expect } = require('@playwright/test');
const { readyPlayers } = require('./helpers/online-ready');
const { createServer } = require('../server/index');
test.use({ trace: 'off' });
// Forts in an online match: the players point, the server builds, and each sees what he may see.
test('two players build a fort, man it, and one lays his guns on the other\'s wall', async ({ browser }) => {
  test.setTimeout(150_000); let app, sim; const contexts = [], errors = [];
  const host = { healthy: () => true, close: async () => {}, create: async () => {
    const context = await browser.newContext(); contexts.push(context); await context.addInitScript(() => { window.__NRTS_SERVER__ = true; });
    sim = await context.newPage(); sim.on('pageerror', e => errors.push(e.message));
    await sim.goto(`http://127.0.0.1:${app.address.port}/play.html?view=iso&test=fort-authority`); await sim.waitForFunction(() => window.__FORT_BREACH_V1__ && window.__ONLINE_SIM_V1__);
    return { close: () => context.close(), advance: (commands, running, snapshot, seconds, epochs) => sim.evaluate(v => JSON.parse(JSON.stringify(__ONLINE_SIM_V1__.advanceTransport(v.commands, v.running, v.snapshot, v.seconds, v.epochs))), { commands, running, snapshot, seconds, epochs }) };
  } };
  try {
    app = await createServer({ port: 0, bind: '127.0.0.1', simulationHost: host, allowedOrigins: 'http://127.0.0.1:4173' });
    const ca = await browser.newContext({ viewport: { width: 1000, height: 700 } }), cb = await browser.newContext({ viewport: { width: 1000, height: 700 } }); contexts.push(ca, cb);
    const a = await ca.newPage(), b = await cb.newPage(); for (const p of [a, b]) p.on('pageerror', e => errors.push(e.message));
    const ws = encodeURIComponent(`ws://127.0.0.1:${app.address.port}/multiplayer`);
    await a.goto('/?view=iso&server=' + ws); await a.click('#startMultiplayer'); await a.click('#onlineHost'); await expect.poll(() => a.inputValue('#onlineRoom'), { timeout: 40_000 }).toMatch(/^[A-Z2-9]{8}$/);
    await b.goto(await a.inputValue('#onlineInvite')); await readyPlayers(a, b);
    for (const p of [a, b]) { await p.waitForFunction(() => __ONLINE_MATCH_V1__.phase === 'playing'); await p.evaluate(()=>document.getElementById('onlineLobby').close()); }
    // An open field in the east; both sides' peasants are there, and plenty of timber.
    await sim.evaluate(() => {
      const X = 3700, Y = 2300; for (const [side, dx] of [['france', -330], ['britain', 60]]) {
        livingUnits(side).filter(u => u.type === 'worker').slice(0, 4).forEach((u, i) => { u.x = u.targetX = X + dx + i * 14; u.y = u.targetY = Y + 70; u.task = null; }); Object.assign(economies[side], { wood: 5000, iron: 5000, stone: 0, planks: 900, steel: 400 }); }
      makeInfantryRegimentScenarioV062('britain', X + 60, Y + 40, 14);
      const gun = makeBatteryScenarioV062('france', X - 225, Y); for (const u of regimentMembers(gun)) u.hp = u.maxHp = 1e6;
    });
    for (const p of [a, b]) await expect.poll(() => p.evaluate(() => livingUnits('france').filter(u => u.type === 'worker' && Math.abs(u.x - 3600) < 420).length)).toBe(4);
    const drag = async (p, action, from, to) => {
      await p.keyboard.press('Escape');
      // Selected and pressed in one go: views keep coming in between two calls.
      await expect.poll(() => p.evaluate(action => { selectedUnits.clear(); selectedBuilding = null; for (const u of livingUnits('france')) if (u.type === 'worker' && Math.hypot(u.x - 3600, u.y - 2350) < 420) selectedUnits.add(u); camera.x = 3700; camera.y = 2300; camera.zoom = 1; if (!selectedUnits.size) return null; if (!__FIELDWORKS_V1__.mode()) { updateHud(true); document.querySelector(`[data-action="${action}"]`)?.click(); } return __FIELDWORKS_V1__.mode(); }, action)).not.toBeNull();
      return p.evaluate(([from, to]) => { const ev = (type, q) => { const s = worldToScreen(q.x, q.y); canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, clientX: s.x, clientY: s.y })); }; ev('pointerdown', from); ev('pointermove', to); ev('pointerup', to); return [statusEl.textContent, __FIELDWORKS_V1__.works().length]; }, [from, to]);
    };
    // The British player draws a wall; it is a site of his own colour on the server and in his own view.
    const said = await drag(b, 'build-fieldwall', { x: 3700, y: 2210 }, { x: 3700, y: 2390 }); expect(said).toEqual(['Bouwopdracht verstuurd.', 0]);
    await expect.poll(() => sim.evaluate(() => __FIELDWORKS_V1__.works().map(s => s.side + s.type)[0])).toBe('britainfieldwall');
    await expect.poll(() => b.evaluate(() => __FIELDWORKS_V1__.works().filter(s => s.side === 'france').length)).toBeGreaterThan(4);
    expect(await sim.evaluate(() => [economies.britain.wood < 5000, economies.france.wood])).toEqual([true, 5000]);
    // Built, with a walkway behind it, and the British regiment sent up there.
    await sim.evaluate(() => { const F = __FIELDWORKS_V1__; for (const s of F.works()) { s.construction = 1; s.complete = true; s.hp = s.maxHp; } });
    await expect.poll(() => b.evaluate(() => __FIELDWORKS_V1__.works().every(s => s.complete))).toBe(true);
    await drag(b, 'build-fieldwalk', { x: 3720, y: 2300 }, { x: 3720, y: 2300 });
    await expect.poll(() => sim.evaluate(() => __FIELDWORKS_V1__.works().filter(s => s.type === 'fieldwalk' && s.side === 'britain').length)).toBeGreaterThan(0);
    await sim.evaluate(() => { for (const s of __FIELDWORKS_V1__.works()) { s.construction = 1; s.complete = true; s.hp = s.maxHp; } });
    await expect.poll(() => b.evaluate(() => __FORT_POSTS_V1__.decks().length)).toBeGreaterThan(0);
    await b.evaluate(() => { const d = __FORT_POSTS_V1__.decks()[0], r = regiments.find(q => q.side === 'france' && regimentMembers(q).length > 10 && Math.hypot(centroid(regimentMembers(q)).x - 3760, centroid(regimentMembers(q)).y - 2340) < 200); selectedUnits.clear(); regimentMembers(r).forEach(u => selectedUnits.add(u)); issueMove(d.x, d.y); });
    await expect.poll(() => sim.evaluate(() => regiments.some(r => r.side === 'britain' && r.fortPost?.kind === 'walk'))).toBe(true);
    await expect.poll(() => b.evaluate(() => units.filter(u => u.side === 'france' && __FIELDWORKS_V1__.ext.raised(u)).length), { timeout: 30_000 }).toBeGreaterThan(5);
    // The French player sees the enemy's wall and lays his gun on it.
    await expect.poll(() => a.evaluate(() => __FIELDWORKS_V1__.works().filter(s => s.side === 'britain' && s.type === 'fieldwall').length)).toBeGreaterThan(4);
    // The regiment on the wall has done its part; its fire would drive the gunners off.
    await sim.evaluate(() => { for (const u of units) if (u.side === 'britain' && u.type === 'infantry' && Math.hypot(u.x - 3700, u.y - 2300) < 300) u.dead = true; });
    const piece = await a.evaluate(() => { const s = __FIELDWORKS_V1__.works().find(q => q.type === 'fieldwall' && Math.abs(q.y - 2240) < 20), r = regiments.find(q => q.side === 'france' && q.kind === 'artillery'); selectedUnits.clear(); regimentMembers(r).forEach(u => selectedUnits.add(u)); issueMove(s.x, s.y); return s.id; });
    await expect.poll(() => sim.evaluate(() => regiments.find(r => r.side === 'france' && r.kind === 'artillery')?.wallMark?.id)).toBe(piece);
    // Seven shots bring a whole wall down, forty seconds: this one has had four of them.
    await sim.evaluate(id => { __FIELDWORKS_V1__.works().find(s => s.id === id).hp = 120; }, piece);
    await expect.poll(() => a.evaluate(id => __FIELDWORKS_V1__.works().find(s => s.id === id)?.ruin, piece), { timeout: 45_000 }).toBe(true);
    // A British regiment bars that breach by its own button: the server lays it, in the colour of its owner.
    await sim.evaluate(() => { for (const u of units) if (u.side === 'france' && u.type === 'artillery') u.dead = true; makeInfantryRegimentScenarioV062('britain', 3790, 2250, 16); });
    await expect.poll(() => b.evaluate(() => { const r = regiments.find(q => q.side === 'france' && regimentMembers(q).filter(u => !u.dead).length > 12 && Math.hypot(centroid(regimentMembers(q)).x - 3790, centroid(regimentMembers(q)).y - 2250) < 150); if (!r) return false; selectedUnits.clear(); regimentMembers(r).forEach(u => selectedUnits.add(u)); updateHud(true); const k = document.querySelector('[data-action="fort-hold"]'); k?.click(); return !!k; })).toBe(true);
    await expect.poll(() => sim.evaluate(() => __FORT_HOLD_V1__.holds().map(h => h.side).join())).toBe('britain');
    await expect.poll(() => sim.evaluate(() => [...new Set(__FORT_HOLD_V1__.parts().map(s => s.side))].join()), { timeout: 30_000 }).toBe('britain');
    await expect.poll(() => b.evaluate(() => __FIELDWORKS_V1__.works().filter(s => s.type === 'fieldbarricade' && s.side === 'france').length)).toBeGreaterThan(0);
    // Out of sight again, the French view holds none of it.
    await sim.evaluate(() => { for (const u of units) if (u.side === 'france' && u.x > 2500) { u.x = u.targetX = 400; u.regimentId = null; } });
    await expect.poll(() => a.evaluate(() => __FIELDWORKS_V1__.works().length)).toBe(0); expect(await b.evaluate(() => __FIELDWORKS_V1__.works().length)).toBeGreaterThan(5);
    expect(errors).toEqual([]);
  } finally { await app?.close(); await Promise.all(contexts.map(c => c.close().catch(() => {}))); }
});
