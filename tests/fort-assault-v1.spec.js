const { test, expect } = require('@playwright/test');
// "Verover het fort" (fort-assault-v1) and guns laid on a chosen piece of wall (fort-breach-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-assault&scenario=verover', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__ISO_ASSETS_READY__ === true && window.__FORT_SCENARIO_V1__ && issueMove.fortBreachV1, null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.S = __FORT_SCENARIO_V1__; window.F = __FIELDWORKS_V1__; window.tick = t => { for (let i = 0; i < t * 10; i++) __RTS_DEBUG__.tick(.1); };
    window.regs = (side, kind) => regiments.filter(r => r.side === side && !r.destroyed && (r.kind || 'infantry') === kind); window.of = side => units.filter(u => !u.dead && u.side === side);
    window.go = (list, x, y) => { selectedUnits.clear(); for (const r of list) regimentMembers(r).forEach(u => selectedUnits.add(u)); issueMove(x, y); const say = statusEl.textContent; selectedUnits.clear(); return say; };
    window.front = () => F.works().filter(s => s.type === 'fieldwall' && Math.abs(s.angle % Math.PI) > 1.4 && s.x < S.config.at.x - 500 && Math.abs(s.y - S.config.at.y) < 310).sort((a, b) => a.y - b.y);
  });
  return errors;
}

test('a manned British fort with its front to the French army, in sight', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => { const W = F.works(), at = t => W.find(s => s.type === t), out = { british: W.every(s => s.side === 'britain' && s.complete), gate: at('fieldgate').y > S.config.at.y + 300, guns_: W.filter(s => s.type === 'fieldbattery').length, seen: isVisibleToFrance(front()[4]), guns: regs('france', 'artillery').map(g => regimentMembers(g).find(u => u.type === 'artillery').troop), foot: regs('france', 'infantry').length, horse: regs('france', 'cavalry').length };
    tick(12); out.posts = regs('britain', 'infantry').concat(regs('britain', 'artillery')).filter(q => q.fortPost).length; out.over = S.state().over; return out; });
  expect(r).toMatchObject({ british: true, gate: true, guns_: 16, seen: true, guns: Array(5).fill('heavy12'), foot: 7, horse: 1, posts: 4, over: null });
  await expect(page.locator('#fortWaves')).toContainText('ontzet over'); expect(errors).toEqual([]);
});

test('guns told to batter a wall do so although men stand on it, and take the next piece too', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const s = front()[2], guns = regs('france', 'artillery'); for (const u of of('britain')) if (u.type === 'artillery' || u.troop === 'rifle') u.dead = true; // riflemen reach the gunners, and pick them out
    for (const g of guns) for (const u of regimentMembers(g)) u.hp = u.maxHp = 1e6; // the garrison's fire is not what is tested here
    const said = go(guns, s.x, s.y), marked = guns.every(g => g.wallMark?.id === s.id); let t = 0; while (t < 140 && F.works().filter(q => q.ruin).length < 2) {
      tick(1); t++;
      // Skirmishers who sally out drive the gunners off; that is another matter.
      for (const u of of('britain')) if (u.x < S.config.at.x - 640) u.dead = true;
    }
    const down = F.works().filter(q => q.ruin); return { said, marked, first: s.ruin, down: down.length, near: down.every(q => Math.hypot(q.x - s.x, q.y - s.y) < 70), held: guns.every(g => { const u = regimentMembers(g).find(u => u.type === 'artillery'); const d = Math.hypot(u.x - s.x, u.y - s.y); return d > 280 && d < 400; }) };
  });
  expect(r.said).toContain('5 kanonnen beschieten de muur'); expect(r.marked).toBe(true); expect(r.first).toBe(true); expect(r.down).toBe(2); expect(r.near).toBe(true);
  expect(r.held).toBe(true); // none shoved to within musket shot by the battery beside it, or run off
  const other = await page.evaluate(() => { const g = regs('france', 'artillery').slice(0, 1), s = front()[7]; go(g, s.x, s.y); const on = !!g[0].wallMark; go(g, 3500, 2300); tick(1); return [on, g[0].wallMark]; });
  expect(other).toEqual([true, null]); expect(errors).toEqual([]);
});

test('foot sent into the fort goes in by the breach', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    for (const u of of('britain')) u.dead = true; S.state(); const hole = front().slice(3, 5); hole.forEach(s => F.takeOut ? F.batter(s, 99999) : 0); tick(.5);
    const G = __FORT_GATES_V1__, way = G.way('france', { x: S.config.at.x - 1000, y: S.config.at.y }, { x: S.config.at.x - 100, y: S.config.at.y }, true), own = G.way('france', { x: S.config.at.x - 1000, y: S.config.at.y }, { x: S.config.at.x - 100, y: S.config.at.y });
    return { ruin: hole.map(s => s.ruin), y: hole.map(s => s.y), way, own };
  });
  expect(r.ruin).toEqual([true, true]); expect(r.own).toBeNull(); expect(r.way.length).toBeGreaterThan(0);
  expect(r.way.some(p => p.y > r.y[0] - 40 && p.y < r.y[1] + 40)).toBe(true); expect(errors).toEqual([]);
});

test('the yard to themselves is a victory, no army left a defeat, and relief comes in time', async ({ page }) => {
  const errors = await open(page);
  const won = await page.evaluate(() => { const c = S.config.at, far = of('britain').slice(0, 3); for (const u of of('britain')) if (!far.includes(u)) u.dead = true; far.forEach(u => { u.x = u.targetX = 6900; u.regimentId = null; }); of('france').filter(u => u.type === 'infantry').slice(0, 9).forEach((u, i) => { u.x = u.targetX = c.x + i * 9; u.y = u.targetY = c.y; }); for (let i = 0; i < 25 && !S.state().over; i++) S.look(.5); return [S.state().over, messageEl.textContent]; });
  expect(won[0]).toBe('gewonnen'); expect(won[1]).toContain('VEROVERD');
  await page.locator('#fortWaves button', { hasText: 'Opnieuw' }).click();
  const relief = await page.evaluate(() => { const n = of('britain').length; for (const u of of('france')) if (u.type !== 'worker') { u.x = u.targetX = 2600; } S.rules.command(); const before = of('britain').length; elapsed += S.config.assault.relief; S.rules.command(); return [n, before, of('britain').length, S.state().over]; });
  expect(relief[1]).toBe(relief[0]); expect(relief[2]).toBeGreaterThan(relief[0] + 40); expect(relief[3]).toBeNull();
  const lost = await page.evaluate(() => { for (const u of of('france')) if (u.type !== 'worker') u.dead = true; S.look(.5); return S.state().over; }); expect(lost).toBe('verloren'); expect(errors).toEqual([]);
});

test('the start menu opens it', async ({ page }) => {
  await page.goto('/'); await expect(page.locator('#startAssault')).toHaveAttribute('href', /play\.html\?.*scenario=verover/);
});

test('the garrison bars a breach when it is left alone, and steps back; your guns can clear it', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const H = __FORT_HOLD_V1__, hole = front().slice(3, 5); for (const u of of('france')) if (u.type !== 'worker') { u.x = u.targetX = u.x - 700; } for (const g of regs('france', 'infantry').concat(regs('france', 'artillery'), regs('france', 'cavalry'))) { g.path = null; }
    hole.forEach(s => F.batter(s, 99999)); let t = 0; while (t < 90 && !(H.parts().length && H.parts().every(s => s.complete))) { tick(1); t++; }
    const parts = H.parts(), held = H.holds().length; tick(8);
    const out = { t, held, sides: [...new Set(parts.map(s => s.side))], n: parts.length, after: H.holds().length, away: S.rules.parts().reserve.filter(q => !q.destroyed && !q.housePost).map(q => Math.hypot(centroid(regimentMembers(q)).x - hole[0].x, centroid(regimentMembers(q)).y - hole[0].y)) };
    const g = regs('france', 'artillery').slice(0, 1); out.said = go(g, parts[0].x, parts[0].y); out.mark = g[0].wallMark?.id === parts[0].id; return out;
  });
  expect(r).toMatchObject({ held: 1, sides: ['britain'], after: 0, mark: true }); expect(r.n).toBeGreaterThanOrEqual(2); expect(r.t).toBeLessThan(80);
  expect(r.said).toContain('beschiet de versperring'); for (const d of r.away) expect(d).toBeGreaterThan(110); expect(errors).toEqual([]);
});

test('nobody starves before the fort, and the last men in a house are pointed out', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    economies.france.food = economies.france.bread = 0; for (const u of of('france')) u.morale = 100; for (const reg of regiments) if (reg.side === 'britain') for (const u of regimentMembers(reg)) u.x += 1e-6;
    tick(40); const heart = regs('france', 'cavalry').flatMap(g => regimentMembers(g)).filter(u => !u.dead).map(u => u.morale);
    const P = __STRONGPOINT_V1__, house = P.fallBack, last = regs('britain', 'infantry')[0]; for (const u of of('britain')) if (u.regimentId !== last.id) { u.hp = 0; u.dead = true; }
    const c = S.config.at, men = of('france').filter(u => u.type === 'infantry').slice(0, 9); men.forEach((u, i) => { u.x = u.targetX = c.x + i * 9; u.y = u.targetY = c.y; });
    last.fortPost = null; for (const u of regimentMembers(last)) { u.fortPost = undefined; u.x = u.targetX = c.x + 200; u.y = u.targetY = c.y; } const in_ = house(last); return { heart: Math.min(...heart), in_: !!in_, line: S.rules.line() };
  });
  expect(r.heart).toBeGreaterThan(95); expect(r.in_).toBe(true); expect(r.line).toMatch(/^De laatste \d+ Britten zitten in (de|het) .+: bestorm dat gebouw!$/); expect(errors).toEqual([]);
});
