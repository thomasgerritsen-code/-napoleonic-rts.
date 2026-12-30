'use strict';
const { test, expect } = require('@playwright/test');
const { readyPlayers } = require('./helpers/online-ready');
const { createServer } = require('../server/index');
test.use({ trace: 'off' });
// The islands in an online match: the authority sails the ships, both players order their own and see what they may.
test('a player builds a harbour and a ship, sends a regiment over the sea, and the other sees her only when near', async ({ browser }) => {
  test.setTimeout(200_000); let app, sim; const contexts = [], errors = [];
  const host = { healthy: () => true, close: async () => {}, create: async map => {
    const context = await browser.newContext(); contexts.push(context); await context.addInitScript(() => { window.__NRTS_SERVER__ = true; window.__NRTS_HUMAN_BRITAIN__ = true; });
    sim = await context.newPage(); sim.on('pageerror', e => errors.push(e.message));
    await sim.goto(`http://127.0.0.1:${app.address.port}/play.html?view=iso&test=net&gpu=off&kaart=${map}`); await sim.waitForFunction(() => window.__SHIPS_V1__ && window.__ONLINE_SIM_V1__);
    return { close: () => context.close(), advance: (commands, running, snapshot, seconds, epochs) => sim.evaluate(v => JSON.parse(JSON.stringify(__ONLINE_SIM_V1__.advanceTransport(v.commands, v.running, v.snapshot, v.seconds, v.epochs))), { commands, running, snapshot, seconds, epochs }) };
  } };
  try {
    app = await createServer({ port: 0, bind: '127.0.0.1', simulationHost: host, allowedOrigins: 'http://127.0.0.1:4173' });
    const ca = await browser.newContext({ viewport: { width: 1000, height: 700 } }), cb = await browser.newContext({ viewport: { width: 1000, height: 700 } }); contexts.push(ca, cb);
    const a = await ca.newPage(), b = await cb.newPage(); for (const p of [a, b]) p.on('pageerror', e => errors.push(e.message));
    const ws = encodeURIComponent(`ws://127.0.0.1:${app.address.port}/multiplayer`);
    await a.goto(`/play.html?view=iso&mode=multiplayer&kaart=eilanden&server=${ws}`); await a.click('#onlineHost'); await expect.poll(() => a.inputValue('#onlineInvite'), { timeout: 60_000 }).toContain('kaart=eilanden');
    await b.goto(await a.inputValue('#onlineInvite')); await readyPlayers(a, b);
    for (const p of [a, b]) { await p.waitForFunction(() => __ONLINE_MATCH_V1__.phase === 'playing'); await p.evaluate(() => document.getElementById('onlineLobby').close()); }

    // The British player: a harbour on his own coast, by his own peasants, in his own view the "French" ones.
    await sim.evaluate(() => { for (const side of ['france', 'britain']) Object.assign(economies[side], { wood: 6000, food: 6000, iron: 3000, stone: 3000, planks: 900, steel: 400, popCap: 200 }); });
    await expect.poll(() => b.evaluate(() => economies.france.wood)).toBeGreaterThan(5000);
    const asked = await b.evaluate(() => {
      const F = __SHIPS_V1__, home = buildings.find(q => q.side === 'france' && q.type === 'towncenter'), beach = F.beachNear(F.nearestIsle(home.x, home.y), home), spot = F.site(beach.x, beach.y);
      selectedUnits.clear(); for (const u of livingUnits('france')) if (u.type === 'worker') selectedUnits.add(u); updateHud(true);
      const button = !!actionsEl.querySelector('[data-action="build-harbour"]'); startBuild('harbour'); placeBuilding('harbour', spot.x, spot.y); return button;
    });
    expect(asked).toBe(true);
    await expect.poll(() => sim.evaluate(() => buildings.filter(q => q.type === 'harbour' && q.side === 'britain').length)).toBe(1);
    await sim.evaluate(() => { const q = buildings.find(v => v.type === 'harbour'); q.construction = 1; q.complete = true; q.hp = q.maxHp; });
    await expect.poll(() => b.evaluate(() => !!buildings.find(q => q.type === 'harbour' && q.side === 'france')?.complete)).toBe(true);
    // Her keel is laid there, and she takes the water.
    await b.evaluate(() => { selectedUnits.clear(); selectedBuilding = buildings.find(q => q.type === 'harbour'); updateHud(true); actionsEl.querySelector('[data-action="train-transport"]').click(); });
    await expect.poll(() => b.evaluate(() => buildings.find(q => q.type === 'harbour').yard?.length)).toBe(1);
    await sim.evaluate(() => { buildings.find(v => v.type === 'harbour').yard[0].left = .1; });
    await expect.poll(() => b.evaluate(() => __SHIPS_V1__.ships().map(s => [s.side, s.nativeSide, s.type, s.job]))).toEqual([['france', 'britain', 'transport', 'idle']]);
    expect(await a.evaluate(() => __SHIPS_V1__.ships().length)).toBe(0);

    // She sails where he points; the French player cannot order her.
    const id = await b.evaluate(() => { const F = __SHIPS_V1__, s = F.ships()[0]; F.choose(s); window.from = { x: s.x, y: s.y }; issueMove(s.x - 260, s.y); return s.id; });
    await expect.poll(() => b.evaluate(() => { const s = __SHIPS_V1__.ships()[0]; return Math.hypot(s.x - from.x, s.y - from.y) > 40 && __SHIPS_V1__.chosen() === s; }), { timeout: 30_000 }).toBe(true);
    await a.evaluate(id => { window.at = __ONLINE_MATCH_V1__.stats().seq; __ONLINE_MATCH_V1__.send({ type: 'ship', unitIds: [], buildingId: null, data: { order: 'halt', ship: id } }); }, id);
    await expect.poll(() => a.evaluate(() => statusEl.textContent)).toContain('kan nu niet');
    expect(await sim.evaluate(() => __SHIPS_V1__.ships()[0].way.length)).toBeGreaterThan(0);

    // A British regiment by the beach goes over to another island on one order; aboard it is off the field and still counts.
    await sim.evaluate(() => {
      const F = __SHIPS_V1__, s = F.ships()[0], isle = F.nearestIsle(s.x, s.y), q = F.beachNear(isle, s), men = Array.from({ length: 14 }, (_, i) => createUnit('britain', 'infantry', q.x + q.in.x * 60 + (i % 7) * 16, q.y + q.in.y * 60 + Math.floor(i / 7) * 16));
      createRegiment('britain', [...men, createUnit('britain', 'officer', q.x + q.in.x * 60, q.y + q.in.y * 60 + 40), createUnit('britain', 'drummer', q.x + q.in.x * 60 + 20, q.y + q.in.y * 60 + 40)]);
      s.x = q.anchor.x; s.y = q.anchor.y; s.way = []; s.job = 'idle';
    });
    await expect.poll(() => b.evaluate(() => regiments.filter(r => r.side === 'france').length)).toBe(1);
    const people = await b.evaluate(() => { const r = regiments.find(q => q.side === 'france'); selectedUnits.clear(); regimentMembers(r).forEach(u => selectedUnits.add(u)); selectedBuilding = null; const n = populationUsed('france'); issueMove(4000, 2400); return n; });
    await expect.poll(() => sim.evaluate(() => __SHIPS_V1__.passages().map(p => p.side).join() || __SHIPS_V1__.ships()[0].job)).toMatch(/britain|load|carry/);
    await expect.poll(() => b.evaluate(() => __SHIPS_V1__.ships()[0].job), { timeout: 60_000 }).toBe('carry');
    expect(await b.evaluate(() => [regiments.filter(r => r.side === 'france').length, populationUsed('france'), __SHIPS_V1__.ships()[0].cargo.men.length])).toEqual([0, people, 16]);
    // Near the French she comes into their sight, with nothing told about whom she carries.
    await sim.evaluate(() => { const s = __SHIPS_V1__.ships()[0]; window.lookout = createUnit('france', 'infantry', s.beach.x, s.beach.y); lookout.hp = lookout.maxHp = 1e6; s.x = s.beach.anchor.x; s.y = s.beach.anchor.y; s.way = []; });
    await expect.poll(() => a.evaluate(() => __SHIPS_V1__.ships().map(s => [s.side, s.cargo?.men.length || 0]))).toEqual([['britain', 0]]);
    await sim.evaluate(() => { lookout.dead = true; });
    await expect.poll(() => b.evaluate(() => regiments.filter(r => r.side === 'france').length), { timeout: 60_000 }).toBe(1);
    expect(await sim.evaluate(() => regiments.filter(r => r.side === 'britain').map(r => [__SHIPS_V1__.nearestIsle(centroid(regimentMembers(r)).x, centroid(regimentMembers(r)).y) === __SHIPS_V1__.nearestIsle(4000, 2400), regimentMembers(r).every(u => u.side === 'britain')]))).toEqual([[true, true]]);
    expect(errors).toEqual([]);
  } finally { await app?.close?.(); for (const c of contexts) await c.close().catch(() => {}); }
});
