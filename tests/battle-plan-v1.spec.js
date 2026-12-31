const { test, expect } = require('@playwright/test');
// Battle plan v1: British attacks that build up, over the battle and within one attack.
test.describe.configure({ timeout: 120_000 });

async function open(page, extra = '') {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&licht=1&test=plan' + extra, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__BATTLE_PLAN_V1__ && window.__OUTPOSTS_V1__ && document.readyState === 'complete');
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  return errors;
}

// A French line on the road between the two headquarters and a British army behind it, ready for wave `step`.
const field = (page, step, enemy) => page.evaluate(([step, enemy]) => {
  for (const u of units) u.dead = true;
  aiDevelop = () => {}; checkVictory = () => {}; elapsed = 1100;
  const F = aiFrenchTC(), B = aiBritishTC(), a = Math.atan2(B.y - F.y, B.x - F.x), X = F.x + Math.cos(a) * 700, Y = F.y + Math.sin(a) * 700;
  const make = (side, x, y, face) => {
    const us = []; for (let i = 0; i < 20; i++) us.push(createUnit(side, 'infantry', x + (i / 12 | 0) * 16, y + i % 12 * 14));
    us.push(createUnit(side, 'officer', x + 30, y + 50), createUnit(side, 'drummer', x + 30, y + 64));
    const r = createRegiment(side, us); orderGroupPathV06(r, x, y, 'line', face); return r;
  };
  for (let i = 0; i < 2; i++) make('france', X - Math.sin(a) * (i - .5) * 230, Y + Math.cos(a) * (i - .5) * 230, a);
  for (let i = 0; i < enemy; i++) make('britain', X + Math.cos(a) * 1300 - Math.sin(a) * (i - (enemy - 1) / 2) * 200, Y + Math.sin(a) * 1400 + Math.cos(a) * (i - (enemy - 1) / 2) * 200, a + Math.PI);
  if (step > 2) {
    const us = []; for (let i = 0; i < 10; i++) us.push(createUnit('britain', 'cavalry', X + Math.cos(a) * 1650 + i % 5 * 20, Y + Math.sin(a) * 1650 + (i / 5 | 0) * 20));
    const o = createUnit('britain', 'officer', X + Math.cos(a) * 1690, Y + Math.sin(a) * 1650 + 50); o.troop = 'mounted'; us.push(o); createCavalryRegimentV06('britain', us);
    for (let i = 0; i < 2; i++) { const g = createUnit('britain', 'artillery', X + Math.cos(a) * 1200, Y + Math.sin(a) * 1200 + i * 60); createArtilleryBatteryV06('britain', g, [0, 1].map(j => createUnit('britain', 'infantry', g.x + 60, g.y + j * 20))); }
  }
  __SAVED_PARTS__.find(q => q[0] === 'campaign')[2]({ waves: step - 1, nextWaveAt: 0 });
}, [step, enemy]);

test('the British army grows by the clock, never held below what the player has', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const P = __BATTLE_PLAN_V1__, at = t => { elapsed = t; return P.cap(); };
    const caps = [0, 180, 420, 720, 1080, 3000].map(at);
    elapsed = 0; livingUnits('britain').forEach(u => { if (u.type !== 'worker') u.dead = true; });
    createBuilding('britain', 'barracks', 7000, 4000, true); recalcPopCap = () => { economies.britain.popCap = 900; };
    Object.assign(economies.britain, { food: 9000, wood: 9000, iron: 9000, bread: 9000, steel: 9000, leather: 9000, planks: 9000, popCap: 900 });
    const room = aiQueue('infantry', 'barracks'); for (let i = 0; i < 8; i++) createUnit('britain', 'infantry', 6500 + i * 24, 4200);
    const full = aiQueue('infantry', 'barracks');
    for (let i = 0; i < 30; i++) createUnit('france', 'infantry', 900 + i * 20, 1300);
    return { caps, room, full, answer: P.cap() >= 30, again: aiQueue('infantry', 'barracks') };
  });
  expect(r.caps).toEqual([...r.caps].sort((a, b) => a - b));
  expect(r.caps[0]).toBeLessThanOrEqual(10);
  expect(r.caps[5]).toBeGreaterThan(r.caps[2] * 2);
  expect(r).toMatchObject({ room: true, full: false, answer: true, again: true });
  expect(errors).toEqual([]);
});

test('the first wave is one regiment that comes to look; the others keep watch at home', async ({ page }) => {
  const errors = await open(page);
  await field(page, 1, 3);
  const r = await page.evaluate(() => {
    let i = 0; while (AI_COMMANDER_V1.state !== 'ADVANCE' && i++ < 600) __RTS_DEBUG__.tick(.1);
    const p = __BATTLE_PLAN_V1__.state(), target = AI_COMMANDER_V1.target?.kind;
    while (AI_COMMANDER_V1.state !== 'DEFEND' && i++ < 3000) __RTS_DEBUG__.tick(.1);
    return { p, target, after: AI_COMMANDER_V1.state, step: __BATTLE_PLAN_V1__.state().step, regs: aiRegs().length };
  });
  expect(r.p.ids).toHaveLength(1);
  expect(r.p.guard).toBe(2);
  expect(r.target).not.toBe('towncenter');
  expect(r.after).toBe('DEFEND');       // and it goes home again
  expect(r.step).toBe(-1);
  expect(errors).toEqual([]);
});

test('a great attack: draw up, guns, then the line, last horse; and it survives saving', async ({ page }) => {
  const errors = await open(page);
  await field(page, 3, 4);
  const r = await page.evaluate(() => {
    // A line that holds out until the horse has had its turn: the order of the attack is what counts here.
    for (const u of units) if (!u.dead && u.side === 'france') u.hp = u.maxHp *= 3;
    const P = __BATTLE_PLAN_V1__, seen = [], first = {}; let kinds = null, early = null, saved = null;
    for (let i = 0; i < 2200; i++) {
      __RTS_DEBUG__.tick(.1); const p = P.state(), s = P.stats();
      if (p.phase && seen.at(-1) !== p.phase) seen.push(p.phase);
      if (p.phase === 'draw' && !kinds) { kinds = Object.values(p.roles).sort(); early = p.gone; const part = __SAVED_PARTS__.find(q => q[0] === 'battleplan'), copy = JSON.parse(JSON.stringify(part[1]())); part[2](copy); saved = P.state().phase; }
      if (p.phase === 'storm' && !first.storm) first.storm = elapsed;
      if (s.charges && !first.charge) { first.charge = elapsed; break; }
    }
    return { seen, first, kinds, early, saved, target: AI_COMMANDER_V1.target?.kind, bombarded: P.stats().bombarded };
  });
  expect(r.seen[0]).toBe('draw');
  expect(r.seen).toContain('storm');
  expect(r.early).toBe(0);
  expect(r.saved).toBe('draw');
  expect(r.kinds).toEqual(expect.arrayContaining(['flank', 'guns', 'horse', 'line']));
  expect(r.first.charge).toBeGreaterThan(r.first.storm);
  expect(errors).toEqual([]);
});

test('guns stay with the army instead of driving to the enemy alone', async ({ page }) => {
  const errors = await open(page);
  const away = await page.evaluate(() => {
    for (const u of units) u.dead = true; aiDevelop = () => {}; checkVictory = () => {}; elapsed = 100;
    const B = aiBritishTC(), g = createUnit('britain', 'artillery', B.x - 300, B.y);
    createArtilleryBatteryV06('britain', g, [0, 1].map(j => createUnit('britain', 'infantry', B.x - 240, B.y + j * 20)));
    for (let i = 0; i < 700; i++) __RTS_DEBUG__.tick(.1);
    return Math.hypot(g.x - B.x, g.y - B.y);
  });
  expect(away).toBeLessThan(450);
  expect(errors).toEqual([]);
});
