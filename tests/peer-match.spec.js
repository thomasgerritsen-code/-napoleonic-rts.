'use strict';
const { test, expect } = require('@playwright/test');
const { PeerServer } = require('peer');
// A match between two browsers without a game server: the host's page runs it, the friend has a direct line. Only the
// broker that introduces them is ours here, in place of the public one.
let broker;
test.beforeAll(async ({}, info) => { const port = 9400 + info.parallelIndex; await new Promise(ok => { broker = PeerServer({ port, host: '127.0.0.1', path: '/' }, ok); }); broker.nrtsPort = port; });
test.afterAll(() => { broker?._server?.close?.(); broker = null; });

async function player(browser, options = {}) {
  const context = await browser.newContext(options), page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(port => { window.NRTS_PEER_OPTIONS = { host: '127.0.0.1', port, path: '/', secure: false, config: { iceServers: [] } }; }, broker.nrtsPort);
  return { context, page, errors };
}
const phase = (page, want) => page.waitForFunction(p => window.__ONLINE_MATCH_V1__?.phase === p, want, { timeout: 60000 });

test('a friend joins by the link, both play, he comes back after a reload, and hears it when the host leaves', async ({ browser }) => {
  test.setTimeout(240000);
  const a = await player(browser), b = await player(browser, { viewport: { width: 390, height: 740 }, isMobile: true, hasTouch: true });
  await a.page.goto('/play.html?view=iso&mode=multiplayer');
  await expect(a.page.locator('#onlineServer')).toBeHidden();
  await a.page.fill('#onlineName', 'Gastheer'); await a.page.click('#onlineHost');
  await expect(a.page.locator('#onlineInvite')).toHaveValue(/room=[A-Z2-9]{8}/, { timeout: 90000 });
  const link = await a.page.inputValue('#onlineInvite'); expect(link).not.toContain('server='); expect(link).not.toContain('Gastheer');
  await b.page.goto(link);
  for (const p of [a, b]) await expect(p.page.locator('#onlineReady')).toBeEnabled({ timeout: 90000 });
  await a.page.click('#onlineReady'); await b.page.click('#onlineReady');
  await phase(a.page, 'playing'); await phase(b.page, 'playing');
  expect(await b.page.evaluate(() => window.__ONLINE_MATCH_V1__.side)).toBe('britain');
  await b.page.evaluate(() => document.getElementById('onlineLobby').close());
  // The friend's peasants walk where he sends them, and the host's own clock goes with the time.
  const before = await b.page.evaluate(() => { const own = units.filter(u => u.side === 'france' && u.type === 'worker'); selectedUnits.clear(); own.forEach(u => selectedUnits.add(u)); window.at = { x: own[0].x, y: own[0].y, id: own[0].id, t: elapsed, now: performance.now() }; window.__ONLINE_MATCH_V1__.send({ type: 'move', unitIds: own.map(u => u.id), buildingId: null, data: { x: own[0].x - 260, y: own[0].y } }); return own.length; });
  expect(before).toBe(6);
  await b.page.waitForFunction(() => { const u = units.find(v => v.id === window.at.id); return u && Math.hypot(u.x - window.at.x, u.y - window.at.y) > 60; }, null, { timeout: 40000 });
  const pace = await b.page.evaluate(() => (elapsed - window.at.t) / ((performance.now() - window.at.now) / 1000)); expect(pace).toBeGreaterThan(.5);
  await b.page.reload(); await phase(a.page, 'paused'); await phase(a.page, 'playing'); await phase(b.page, 'playing');
  // A second friend finds the room taken.
  const c = await player(browser); await c.page.goto(link); await expect(c.page.locator('#onlineStatus')).toContainText('al twee spelers', { timeout: 60000 }); await c.context.close();
  await a.page.evaluate(() => { const l = document.getElementById('onlineLobby'); if (!l.open) l.showModal(); }); await a.page.click('#onlineLeave');
  await expect(b.page.locator('#onlineStatus')).toContainText('verlaten', { timeout: 40000 });
  expect(a.errors).toEqual([]); expect(b.errors).toEqual([]); await a.context.close(); await b.context.close();
});

test('a wrong code is told as such, and without the broker the player hears why', async ({ browser }) => {
  const a = await player(browser); await a.page.goto('/play.html?view=iso&mode=multiplayer&room=ABCDEFGH');
  await expect(a.page.locator('#onlineStatus')).toContainText('bestaat niet meer', { timeout: 60000 }); await a.context.close();
  const context = await browser.newContext(), page = await context.newPage(); await page.addInitScript(() => { window.NRTS_PEER_OPTIONS = { host: '127.0.0.1', port: 1, path: '/', secure: false }; });
  await page.goto('/play.html?view=iso&mode=multiplayer'); await page.click('#onlineHost'); await expect(page.locator('#onlineStatus')).toContainText('internet', { timeout: 60000 }); await context.close();
});

test('the host picks the mountain pass, and a friend with only the code gets the right ground by itself', async ({ browser }) => {
  test.setTimeout(240000);
  const a = await player(browser), b = await player(browser);
  await a.page.goto('/play.html?view=iso&mode=multiplayer');
  await a.page.selectOption('#onlineMap', 'bergpas'); await a.page.click('#onlineHost');
  await expect(a.page.locator('#onlineInvite')).toHaveValue(/kaart=bergpas&room=[A-Z2-9]{8}/, { timeout: 90000 });
  expect(a.page.url()).not.toContain('host=');
  const code = new URL(await a.page.inputValue('#onlineInvite')).searchParams.get('room');
  await b.page.goto('/play.html?view=iso&mode=multiplayer'); await b.page.fill('#onlineName', 'Vriend'); await b.page.fill('#onlineRoom', code); await b.page.click('#onlineJoin');
  await b.page.waitForURL(/kaart=bergpas/, { timeout: 60000 });
  for (const p of [a, b]) { await expect(p.page.locator('#onlineReady')).toBeEnabled({ timeout: 90000 }); await expect(p.page.locator('#onlineGround')).toHaveText('Kaart: De Bergpas'); }
  await a.page.click('#onlineReady'); await b.page.click('#onlineReady');
  await phase(a.page, 'playing'); await phase(b.page, 'playing');
  // What the match says lies in the land lies there on the friend's page too: the simulation has the same ground.
  const seen = await b.page.evaluate(() => ({ side: window.__ONLINE_MATCH_V1__.side, name: window.__ONLINE_MATCH_V1__.roomInfo.players[1].name, map: window.__BATTLE_MAP__.id, posts: window.__TERRITORIES__.state().points.every(p => Math.hypot(p.x - window.__BATTLE_MAP__.posts[p.id][0], p.y - window.__BATTLE_MAP__.posts[p.id][1]) < 40),
    wet: [...units, ...buildings, ...resources].filter(o => waterAtV067(o.x, o.y) && !crossingAtV067(o.x, o.y)).length, steep: units.filter(u => window.__MOUNTAIN_PACE_V1__.steep(u.x, u.y)).length }));
  expect(seen).toEqual({ side: 'britain', name: 'Vriend', map: 'bergpas', posts: true, wet: 0, steep: 0 });
  expect(a.errors).toEqual([]); expect(b.errors).toEqual([]); await a.context.close(); await b.context.close();
});
