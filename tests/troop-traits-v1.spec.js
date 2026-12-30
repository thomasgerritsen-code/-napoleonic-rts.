const { test, expect } = require('@playwright/test');
// What sets each kind of soldier apart (troop-traits-v1) and the weight of men and horses (troop-physics-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&gpu=off&test=traits', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__TROOP_TRAITS_V1__ && window.__TROOP_PHYSICS_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.T = __TROOP_TRAITS_V1__; window.v05 = v05PeaceMode = true; window.tick = t => { for (let i = 0; i < t * 20; i++) RTS_SIM.step(.05); };
    window.man = (side, type, troop, x, y) => { const u = createUnit(side, type, x, y); if (troop) __TROOPS_V1__.applyTroop(u, troop); u.hp = u.maxHp = 1e5; u.morale = 100; u.targetX = x; u.targetY = y; return u; };
    // Mean damage of one blow by a against b.
    window.blow = (a, b, n = 60) => { const h = b.hp; for (let i = 0; i < n; i++) { a.reload = 0; b.morale = 100; b.meleeActionUntil = a.meleeActionUntil = 0; fire(a, b); } const d = (h - b.hp) / n; b.hp = h; return d; };
  });
  return errors;
}

test('every kind has something of its own, for and against', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => { const K = __TROOPS_V1__.kinds; return { missing: Object.keys(K).filter(k => !T.kinds[k]), same: new Set(Object.values(T.kinds).map(v => JSON.stringify(v))).size, n: Object.keys(T.kinds).length, text: Object.values(K).every(k => k.pro.length > 20 && k.con.length > 15) }; });
  expect(r.missing).toEqual([]); expect(r.same).toBe(r.n); expect(r.text).toBe(true); expect(errors).toEqual([]);
});

test('horse against horse, against guns, against men in flight and against a steady line', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const X = 3700, Y = 2300, foe = man('britain', 'cavalry', null, X + 14, Y), gun = man('britain', 'artillery', null, X + 14, Y + 300), flee = man('britain', 'infantry', null, X + 14, Y + 600); flee.routing = true;
    const out = {}; for (const k of ['hussar', 'cuirassier', 'lancer']) { const a = man('france', 'cavalry', k, X, Y); out[k] = { horse: blow(a, foe) }; a.y = Y + 300; out[k].gun = blow(a, gun); a.y = Y + 600; out[k].flee = blow(a, flee); a.dead = true; }
    return { ...out, squares: ['lancer', 'cuirassier'].map(k => T.squareHold({ kind: 'unit', type: 'cavalry', troop: k }, { troop: null })), light: T.squareHold({ kind: 'unit', type: 'cavalry' }, { troop: 'voltigeur' }) };
  });
  expect(r.cuirassier.horse).toBeGreaterThan(r.lancer.horse * 1.4); expect(r.hussar.gun).toBeGreaterThan(r.cuirassier.gun * .85); expect(r.hussar.flee).toBeGreaterThan(r.cuirassier.flee);
  expect(r.squares).toEqual([expect.closeTo(.54, 5), expect.closeTo(1.08, 5)]); expect(r.light).toBeLessThan(.5); expect(errors).toEqual([]);
});

test('the greys are out of hand after their charge, and riflemen pick the officer', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const g = man('britain', 'cavalry', 'greys', 3700, 2300); g.chargeTimer = .3; g.targetX = 4000; tick(.6); const spent = T.spent(g); tick(11); const after = T.spent(g);
    const rifle = man('britain', 'infantry', 'rifle', 3700, 2700), near = man('france', 'infantry', null, 3850, 2700), chief = man('france', 'officer', null, 3870, 2730); tick(.05);
    const n = projectiles.length; rifle.reload = 0; tick(.05); projectiles.length = 0; rifle.reload = 0; for (let i = 0; i < 8 && !projectiles.length; i++) { rifle.reload = 0; fire(rifle, near); }
    return { spent, after, at: projectiles[0]?.target === chief };
  }).catch(e => String(e));
  expect(r).toEqual({ spent: true, after: false, at: true }); expect(errors).toEqual([]);
});

test('a howitzer cannot hit what stands under its arc, and a twelve-pounder needs time to be laid', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const shots = (troop, d, since) => { const reg = makeBatteryScenarioV062('france', 3700, 2300), a = regimentMembers(reg).find(u => u.type === 'artillery'); __TROOPS_V1__.setTroop(a, troop); tick(1.5); a.targetX = a.x; a.targetY = a.y; const e = man('britain', 'infantry', null, a.x + d, a.y); a.standsSinceV1 = since; let n = 0; for (let i = 0; i < 6; i++) { projectiles.length = 0; a.reload = 0; fire(a, e); n += projectiles.length; } regimentMembers(reg).concat(e).forEach(u => { u.dead = true; }); projectiles.length = 0; return n > 0; };
    return [shots('howitzer', 80, null), shots('howitzer', 200, null), shots('heavy12', 200, elapsed), shots('heavy12', 200, elapsed - 6), shots('horseart', 200, elapsed - 1)];
  });
  expect(r).toEqual([false, true, false, true, true]); expect(errors).toEqual([]);
});

test('sappers hew a wall down with the axe; the line cannot', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const F = __FIELDWORKS_V1__; economies.france.wood = 5000; const w = createUnit('france', 'worker', 3700, 2300); selectedUnits.add(w); F.buildWall({ x: 3700, y: 2200 }, { x: 3700, y: 2230 }); w.dead = true;
    const s = F.works()[0]; s.side = 'britain'; s.complete = true; s.construction = 1; s.hp = s.maxHp = 60;
    const gang = troop => { s.hp = 60; const men = Array.from({ length: 6 }, (_, i) => man('france', 'infantry', troop, s.x - 16, s.y - 10 + i * 4)); tick(4); const hp = s.hp; men.forEach(u => { u.dead = true; }); return hp; };
    return { n: F.works().length, line: gang(null), sapper: gang('sapper') };
  });
  expect(r.n).toBe(1); expect(r.line).toBe(60); expect(r.sapper).toBeLessThan(25); expect(errors).toEqual([]);
});

test('the Guard heartens its neighbours, and its flight dismays them', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const G = makeInfantryRegimentScenarioV062('france', 3700, 2300, 16); for (const u of regimentMembers(G)) if (u.type === 'infantry') __TROOPS_V1__.applyTroop(u, 'guard'); G.troop = 'guard';
    const by = man('france', 'infantry', null, 3850, 2400), far = man('france', 'infantry', null, 5200, 2400); tick(1.2); const heart = [T.heartOf(by), T.heartOf(far)];
    by.morale = far.morale = 90; man('britain', 'infantry', null, 3860, 2260); for (const u of regimentMembers(G)) u.morale = 5; tick(.6); return { heart, by: by.morale, far: far.morale, dismay: T.stats().dismay };
  });
  expect(r.heart).toEqual([.7, 1]); expect(r.dismay).toBe(1); expect(r.by).toBeLessThan(70); expect(r.far).toBeGreaterThan(85); expect(errors).toEqual([]);
});

test('a horse needs room to get under way, and a shell throws men aside', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const run = (type, troop) => { const u = man('france', type, troop, 3700, 2300); u.targetX = 4500; const at = []; let x = u.x; for (let i = 0; i < 8; i++) { tick(.5); at.push(Math.round(u.x - x)); x = u.x; } u.dead = true; return at; };
    const horse = run('cavalry'), heavy = run('cavalry', 'cuirassier'), foot = run('infantry');
    const men = Array.from({ length: 12 }, (_, i) => man('britain', 'infantry', null, 4000 + (i % 4) * 16, 2700 + Math.floor(i / 4) * 16)), was = men.map(u => [u.x, u.y]); tick(.1);
    const shot = { x: 3900, y: 2700, target: men[5], side: 'france', source: null, damage: 80, speed: 700, artillery: true, dead: false }; projectiles.push(shot); tick(.8);
    return { horse, heavy, foot, moved: men.filter((u, i) => Math.hypot(u.x - was[i][0], u.y - was[i][1]) > 2).length, ...__TROOP_PHYSICS_V1__.stats() };
  });
  expect(r.horse[0]).toBeLessThan(r.horse[7] * .7); expect(r.heavy[0] / r.heavy[7]).toBeLessThan(r.horse[0] / r.horse[7]); expect(r.foot[0] / r.foot[7]).toBeGreaterThan(r.horse[0] / r.horse[7]);
  expect(r.thrown).toBeGreaterThan(3); expect(r.moved).toBeGreaterThan(3); expect(errors).toEqual([]);
});

test('a man falls the way he is struck, a shell flings him, and men in flight throw their arms away', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const X = 3700, Y = 2300, mk = (x, y, facing) => { const u = man('britain', 'infantry', null, x, y); u.facing = facing; u.hp = 1; return u; };
    const shot = mk(X, Y, Math.PI), shelled = mk(X, Y + 300, 0), aim = man('britain', 'infantry', null, X - 20, Y + 300);
    dealCombatDamage({ side: 'france', x: X - 100, y: Y }, shot, 50);
    projectiles.push({ x: aim.x, y: aim.y, target: aim, side: 'france', artillery: true, damage: 0, speed: 1, dead: false });
    dealCombatDamage({ side: 'france', x: X - 900, y: Y + 300 }, shelled, 90); projectiles.length = 0;
    const R = __BATTLE_REMAINS_V1__; for (let i = 0; i < 20; i++) R.flees({ id: 100 + i, type: 'infantry', side: 'britain' }, X, Y);
    return { shot: shot.fellV1, shelled: shelled.fellV1, kit: R.kit().length };
  });
  expect(r.shot.dir).toBeCloseTo(0); expect(r.shot.shell).toBe(false); expect(r.shelled).toEqual({ dir: 0, shell: true, power: 1 }); expect(r.kit).toBeGreaterThan(8);
  expect(errors).toEqual([]);
});

test('a horse whose rider is shot bolts away from the blow, tires and stands grazing; gunfire sets it off again', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const R = __BATTLE_REMAINS_V1__, X = 3700, Y = 2300; R.reset(); R.update(100);
    R.bolt({ id: 7, side: 'france', fellV1: { dir: 0 } }, X, Y, Math.PI, 100);
    let t = 100; const go = s => { for (const end = t + s; t < end; t += .05) R.update(t); }, h = R.horses()[0];
    go(3); const away = Math.hypot(h.x - X, h.y - Y), run = h.state; const seen = new Set(); for (let i = 0; i < 60; i++) { go(1); seen.add(h.state); }
    h.state = 'graze'; h.until = t + 50; projectiles.push({ x: h.x + 30, y: h.y, dead: false }); go(1); projectiles.length = 0; const startled = h.state; go(120);
    return { away, run, seen: [...seen].sort(), startled, left: R.horses().length };
  });
  expect(r.run).toBe('run'); expect(r.away).toBeGreaterThan(200); expect(r.seen).toEqual(expect.arrayContaining(['graze', 'walk'])); expect(r.startled).toBe('run'); expect(r.left).toBe(0);
  expect(errors).toEqual([]);
});

test('a man staggered by a ball still kicks up dust; one struck hand to hand does not', async ({ page }) => {
  const errors = await open(page);
  const dust = async foe => page.evaluate(async foe => {
    units.length = 0; const u = man('france', 'infantry', null, 3700, 2300); if (foe) man('britain', 'infantry', null, 3714, 2300); camera.x = 3700; camera.y = 2300; camera.zoom = 1.5;
    const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await new Promise(r => setTimeout(r, 900)); await frame();
    u.meleeAction = 'recoil'; u.meleeActionAt = elapsed; u.meleeActionUntil = elapsed + 9; u.hp -= 20; await frame(); return __ISO_VIEW_V1__.atmosphere().hits.length;
  }, foe);
  expect(await dust(false)).toBe(1); expect(await dust(true)).toBe(0); expect(errors).toEqual([]);
});

test('a horse without its rider keeps its colour: black for a cuirassier, bay for a lancer, grey for a Scots Grey', async ({ page }) => {
  const seen = []; page.on('response', q => seen.push(q.url()));
  const errors = await open(page);
  await page.evaluate(async () => {
    const R = __BATTLE_REMAINS_V1__;
    units.length = 0; R.reset(); camera.x = 3700; camera.y = 2300; camera.zoom = .8; paused = true;
    const kinds = { cuirassier: 'france', lancer: 'france', greys: 'britain' }, riders = Object.entries(kinds).map(([k, side], i) => [k, Array.from({ length: 6 }, (_, j) => man(side, 'cavalry', k, 3560 + j * 40, 2220 + i * 60))]);
    window.riders = riders;
  });
  // Their sheets come once they are in sight.
  const want = ['frch2_iso_loose', 'frckf_iso_thrown', 'frch_iso_loose', 'frclf_iso_thrown', 'brch2_iso_loose', 'brcgf_iso_thrown'];
  await expect.poll(() => want.filter(w => !seen.some(u => u.includes(w) && u.includes('.webp'))), { timeout: 60_000 }).toEqual([]);
  await page.waitForTimeout(500);
  const r = await page.evaluate(async () => {
    const R = __BATTLE_REMAINS_V1__, frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
    const out = {}; for (const [k, list] of riders) { for (const u of list) { u.hp = 0; u.dead = true; } await frames(3); const ids = new Set(list.map(u => u.id)); out[k] = [...new Set(R.horses().filter(h => ids.has(h.id)).map(h => h.sheet))]; }
    return { out, drawn: __ISO_VIEW_V1__.stats().looseHorses };
  });
  expect(r.out).toEqual({ cuirassier: ['frch2'], lancer: ['frch'], greys: ['brch2'] }); expect(r.drawn).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
