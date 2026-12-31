// A whole online match in the test: a real server, its simulation in a page of its own, and two players in it.
const { expect } = require('@playwright/test');
const { readyPlayers } = require('./online-ready');
const { createServer } = require('../../server/index');
async function startMatch(browser) {
  const contexts = [], errors = [], at = { sim: null, app: null };
  const close = async () => { await at.app?.close(); await Promise.all(contexts.map(c => c.close().catch(() => {}))); };
  const host = { healthy: () => true, close: async () => {}, create: async () => {
    const context = await browser.newContext(); contexts.push(context); await context.addInitScript(() => { window.__NRTS_SERVER__ = true; });
    const sim = at.sim = await context.newPage(); sim.on('pageerror', e => errors.push(e.message));
    await sim.goto(`http://127.0.0.1:${at.app.address.port}/play.html?view=iso&test=match-authority`); await sim.waitForFunction(() => window.__FORTRESS_V1__ && window.__ONLINE_SIM_V1__);
    return { close: () => context.close(), advance: (commands, running, snapshot, seconds, epochs) => sim.evaluate(v => JSON.parse(JSON.stringify(__ONLINE_SIM_V1__.advanceTransport(v.commands, v.running, v.snapshot, v.seconds, v.epochs))), { commands, running, snapshot, seconds, epochs }) };
  } };
  try {
    at.app = await createServer({ port: 0, bind: '127.0.0.1', simulationHost: host, allowedOrigins: 'http://127.0.0.1:4173' });
    const pages = []; for (let i = 0; i < 2; i++) { const c = await browser.newContext({ viewport: { width: 1000, height: 700 } }); contexts.push(c); const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); pages.push(p); }
    const [a, b] = pages, ws = encodeURIComponent(`ws://127.0.0.1:${at.app.address.port}/multiplayer`);
    await a.goto('/?view=iso&server=' + ws); await a.click('#startMultiplayer'); await a.click('#onlineHost'); await expect.poll(() => a.inputValue('#onlineRoom'), { timeout: 40_000 }).toMatch(/^[A-Z2-9]{8}$/);
    await b.goto(await a.inputValue('#onlineInvite')); await readyPlayers(a, b);
    for (const p of pages) { await p.waitForFunction(() => __ONLINE_MATCH_V1__.phase === 'playing'); await p.evaluate(() => document.getElementById('onlineLobby').close()); }
    return { a, b, sim: at.sim, errors, close };
  } catch (e) { await close(); throw e; }
}
module.exports = { startMatch };
