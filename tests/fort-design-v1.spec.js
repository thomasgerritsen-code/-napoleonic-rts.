const { test, expect } = require('@playwright/test');
// Whole forts in one go (fort-design-v1) and manning them in one order (fort-garrison-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-design', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_DESIGN_V1__ && window.__FORT_GARRISON_V1__, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.D = __FORT_DESIGN_V1__; window.X = 2850; window.Y = 2100; economies.france.wood = economies.france.iron = 9000; Object.assign(economies.france, { stone: 0, planks: 3000, steel: 3000, leather: 3000, bread: 3000 });
    window.tick = t => { for (let i = 0; i < t * 10; i++) { if (i % 10 === 0) for (const u of units) if (u.side === 'britain') u.dead = true; __RTS_DEBUG__.tick(.1); } };
    window.finish = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } tick(1.2); };
    window.w = [createUnit('france', 'worker', X, Y + 330)]; window.of = t => F.works().filter(s => s.type === t);
    window.lay = (kind, dx = 0, dy = -100) => D.build(kind, { x: X, y: Y }, { x: X + dx, y: Y + dy }, w);
    window.foot = (i, n = 24) => { const m = []; for (let k = 0; k < n; k++) m.push(createUnit('france', 'infantry', X - 200 + i * 90 + k % 6 * 12, Y + 360 + (k / 6 | 0) * 12)); m.push(createUnit('france', 'officer', X - 200 + i * 90, Y + 420), createUnit('france', 'drummer', X - 185 + i * 90, Y + 420)); return createRegiment('france', m); };
    window.choose = regs => { selectedUnits.clear(); for (const r of regs) for (const u of regimentMembers(r)) selectedUnits.add(u); selectedBuilding = null; actionSignature = ''; updateHud(true); };
  });
  return errors;
}

for (const [kind, guns, towers, extra] of [['fort', 4, 4, []], ['starfort', 8, 0, ['fieldmagazine']]]) test(`${kind}: one tap lays out a closed fort with its gate at the back`, async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(kind => {
    const n = lay(kind), paid = 9000 - economies.france.wood, first = w[0].buildingTarget?.type; finish(); const line = __FORT_RING_V1__.lines()[0], gate = of('fieldgate')[0];
    return { ok: n > 20, paid, first, closed: line.closed, rings: __FORT_RING_V1__.lines().length, back: gate.y > Y + 100 && Math.abs(gate.x - X) < 2, guns: of('fieldbattery').length, towers: of('forttower').length, post: of('fieldpost').length, walks: of('fieldwalk').length === of('fieldwall').length,
      ditch: of('fieldditch').length === n && of('fieldditch').every(d => !__FORT_RING_V1__.inside(line, d.x, d.y)), bridges: __FORT_DITCH_V1__.bridges().length, yard: [...of('fieldpost'), ...of('fieldmagazine')].every(s => __FORT_RING_V1__.inside(line, s.x, s.y)), kinds: [...new Set(F.works().map(s => s.type))] };
  }, kind);
  expect(r).toMatchObject({ ok: true, paid: kind === 'fort' ? 460 : 700, closed: true, rings: 1, back: true, guns, towers, post: 1, walks: true, ditch: true, bridges: 1, yard: true });
  expect(r.first).toMatch(/fieldwall|fieldgate|fieldbattery/); expect(r.kinds).toEqual(expect.arrayContaining(extra)); expect(errors).toEqual([]);
});

test('it turns with the drag, slides to free ground where something stands, and the walls come before the ditch', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const p = D.plan('fort', { x: X, y: Y }, { x: X + 100, y: Y }), gate = p.works.find(s => s.type === 'fieldgate'), home = buildings.find(b => b.side === 'france' && b.type === 'towncenter');
    const s = D.plan('starfort', { x: home.x, y: home.y }), no = !s.problem && Math.hypot(s.x - home.x, s.y - home.y); economies.france.wood = 10; const poor = D.plan('fort', { x: X, y: Y }).problem; economies.france.wood = 9000;
    for (let i = 0; i < 7; i++) w.push(createUnit('france', 'worker', X + i * 12, Y + 330)); lay('fort'); const q = D.plan('fort', { x: X + 100, y: Y }), twice = !q.problem && Math.hypot(q.x - X, q.y - Y);
    let early = 0; for (let i = 0; i < 80 && of('fieldwall').some(s => !s.complete); i++) { tick(1); if (of('fieldwall').filter(s => !s.complete).length > 8) early += of('fieldditch').filter(s => s.complete).length; }
    return { west: gate.x < X - 100 && Math.abs(gate.y - Y) < 2, no, poor, twice, walls: of('fieldwall').every(s => s.complete), early };
  });
  expect(r).toMatchObject({ west: true, walls: true, early: 0 }); expect(r.no).toBeGreaterThan(150); expect(r.twice).toBeGreaterThan(300); expect(r.poor).toContain('niet genoeg'); expect(errors).toEqual([]);
});

test('"Bezet fort" spreads regiments and guns over it, and nobody is left outside', async ({ page }) => {
  test.setTimeout(120_000); const errors = await open(page);
  const r = await page.evaluate(() => {
    lay('starfort'); finish(); const regs = [0, 1, 2, 3, 4].map(i => foot(i)), guns = [0, 1, 2].map(i => makeBatteryScenarioV062('france', X - 150 + i * 80, Y + 480)); choose([...regs, ...guns]);
    const b = document.querySelector('[data-action="fort-man"]'); b?.click(); const said = statusEl.textContent; tick(90); const line = __FORT_RING_V1__.lines()[0];
    const all = [...regs, ...guns].flatMap(q => regimentMembers(q)).filter(u => !u.dead);
    return { button: !!b, said, posts: regs.filter(q => q.fortPost?.kind === 'walk').length, up: regs.map(q => regimentMembers(q).filter(u => u.type === 'infantry' && F.ext.raised(u)).length).sort((a, b) => b - a), guns: guns.map(q => { const g = regimentMembers(q).find(u => u.type === 'artillery'); return q.fortPost ? Math.hypot(g.x - q.fortPost.x, g.y - q.fortPost.y) | 0 : -1; }), sides: new Set(regs.filter(q => q.fortPost).map(q => q.fortPost.deck)).size, outside: all.filter(u => !__FORT_RING_V1__.inside(line, u.x, u.y)).length };
  });
  expect(r).toMatchObject({ button: true, posts: 4, sides: 4, guns: [0, 0, 0] }); expect(r.said).toContain('4 regimenten op de wallen, 3 kanonnen'); expect(r.said).toContain('1 in reserve');
  expect(Math.min(...r.up.slice(0, 4))).toBeGreaterThan(19); expect(r.outside).toBeLessThan(4); expect(errors).toEqual([]);
});

test('the threatened side is manned first; without a fort near there is no button', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const reg = foot(0); choose([reg]); const none = !document.querySelector('[data-action="fort-man"]'); lay('fort'); finish(); tick(.5);
    const G = __FORT_GARRISON_V1__, out = {}; for (const [k, dx, dy] of [['north', 0, -320], ['west', -320, 0]]) { const foes = [0, 1, 2, 3].map(i => createUnit('britain', 'infantry', X + dx + i * 9, Y + dy)); choose([reg]); reg.fortPost = null; G.order(); out[k] = [Math.sign(Math.round((reg.fortPost.x - X) / 90)), Math.sign(Math.round((reg.fortPost.y - Y) / 90))]; foes.forEach(u => { u.dead = true; }); }
    choose([reg]); return { none, some: !!document.querySelector('[data-action="fort-man"]'), ...out };
  });
  expect(r).toMatchObject({ none: true, some: true }); expect(r.north[1]).toBe(-1); expect(r.west[0]).toBe(-1); expect(errors).toEqual([]);
});

test('both go through as commands, as the server of an online match gives them', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const G = __COMMAND_GATEWAY_V1__, cmd = (seq, type, us, data) => ({ v: G.version, seq, type, unitIds: us.map(u => u.id), buildingId: null, data });
    selectedUnits.clear(); const built = G.dispatch(cmd(1, 'fieldwork', w, { tool: 'starfort', ax: X, ay: Y, bx: X, by: Y - 100 })); finish();
    const reg = foot(0), manned = G.dispatch(cmd(2, 'action', regimentMembers(reg), { action: 'fort-man' }));
    return { built: built.ok, rings: __FORT_RING_V1__.stats().closed, manned: manned.ok, post: reg.fortPost?.kind };
  });
  expect(r).toEqual({ built: true, rings: 1, manned: true, post: 'walk' }); expect(errors).toEqual([]);
});
