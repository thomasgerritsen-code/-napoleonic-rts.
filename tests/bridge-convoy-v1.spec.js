'use strict';
const { test, expect } = require('@playwright/test');

async function open(page, map) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`/play.html?view=iso&test=konvooi&kaart=${map}`);
  await page.waitForFunction(() => window.__BRIDGE_CONVOY_V1__ && window.__TERRITORIES__?.state()?.points?.length === 3, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__NRTS_HUMAN_BRITAIN__ = true; for (const u of units) if (u.side === 'britain') u.dead = true;
    window.bridge = WATER_CROSSINGS_V067[1];
    // One regiment on the bank `side`, and the place on the other bank it is sent to.
    window.send = (side, file, row) => {
      const off = (file - 1) * 130, d = bridge.length / 2 + 260 + row * 170, at = (i, j) => crossingPointV068(bridge, side * (d + j * 15), off + (i - 3.5) * 14);
      const men = Array.from({ length: 24 }, (_, i) => { const p = at(i % 8, i >> 3); return createUnit('france', 'infantry', p.x, p.y); }), q = at(4, 4);
      const reg = createRegiment('france', [...men, createUnit('france', 'officer', q.x, q.y), createUnit('france', 'drummer', q.x + 14, q.y)]);
      const goal = crossingPointV068(bridge, -side * (bridge.length / 2 + 420), off); orderGroupPathV06(reg, goal.x, goal.y, 'line');
      return { reg, side, goal, over: 0 };
    };
    window.march = (group, limit, each) => {
      let wet = 0, together = 0, mixed = 0, t = 0; const state = CROSSING_TRAFFIC_V068.get(bridge.id);
      while (t < limit && group.some(g => !g.over)) {
        for (let i = 0; i < 5; i++) update(.1); t += .5; each?.(t); together = Math.max(together, state.holderIds.length);
        if (new Set(state.holderIds.map(id => getRegiment(id).crossingTrafficV068?.initialSide)).size > 1) mixed++;
        for (const g of group) { const men = regimentMembers(g.reg).filter(u => !u.dead); if (men.some(u => waterAtV067(u.x, u.y))) wet++;
          if (!g.over && men.every(u => crossingLocalV068(bridge, u.x, u.y).along * -g.side > bridge.length / 2 + 20)) g.over = t; }
      }
      return { wet, together, mixed, over: group.map(g => g.over) };
    };
  });
  return errors;
}

test('six regiments going the same way follow each other over the bridge', async ({ page }) => {
  const errors = await open(page, 'rivierdal');
  const r = await page.evaluate(() => march(Array.from({ length: 6 }, (_, i) => send(-1, i % 3, Math.floor(i / 3))), 200));
  expect(r).toMatchObject({ wet: 0, mixed: 0 }); expect(r.together).toBeGreaterThan(1);
  expect(Math.min(...r.over)).toBeGreaterThan(0); expect(Math.max(...r.over)).toBeLessThan(100); expect(errors).toEqual([]);
});

test('from both banks they take turns, never two ways at once', async ({ page }) => {
  const errors = await open(page, 'bergpas');
  const r = await page.evaluate(() => {
    const group = [0, 1, 2, 3, 4].map(i => send(-1, i % 3, Math.floor(i / 3))); group.push(send(1, 1, 0)); const out = march(group, 220);
    return { ...out, before: out.over.slice(0, 5).filter(t => t < out.over[5]).length };
  });
  expect(r).toMatchObject({ wet: 0, mixed: 0 }); expect(Math.min(...r.over)).toBeGreaterThan(0); expect(Math.max(...r.over)).toBeLessThan(150);
  expect(r.before).toBeLessThanOrEqual(3); expect(errors).toEqual([]);
});

test('called back halfway over, the first regiment does not block those behind it', async ({ page }) => {
  await open(page, 'rivierdal');
  const r = await page.evaluate(() => {
    const group = [0, 1, 2].map(i => send(-1, i, 0)), first = () => group.map(g => g.reg).find(reg => CROSSING_TRAFFIC_V068.get(bridge.id).holderIds[0] === reg.id); let back = null;
    march(group, 60, t => { if (back || CROSSING_TRAFFIC_V068.get(bridge.id).holderIds.length < 2) return; back = first(); const home = crossingPointV068(bridge, -(bridge.length / 2 + 520), -260); orderGroupPathV06(back, home.x, home.y, 'line'); });
    const rest = group.filter(g => g.reg !== back), out = march(rest, 200), home = centroid(regimentMembers(back)); for (let i = 0; i < 600; i++) update(.1); const c = centroid(regimentMembers(back));
    return { called: !!back, over: rest.map(g => g.over > 0), wet: out.wet, home: crossingLocalV068(bridge, c.x, c.y).along < -bridge.length / 2 };
  });
  expect(r).toEqual({ called: true, over: [true, true], wet: 0, home: true });
});
