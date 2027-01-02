const { test, expect } = require('@playwright/test');

// The mill on the heath: taken like a supply post, held like a house, and worth its view and its bread.
async function open(page, query = '') {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=landmarks&licht=1' + query);
  await page.waitForFunction(() => window.__TERRITORIES__ && window.__STRONGPOINT_V1__ && window.__VISIBILITY_CACHE_V1__ && window.__ISO_ASSETS_READY__ === true && document.readyState === 'complete', null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0; aiMilitaryOrder = () => {}; checkVictory = () => {}; __WEATHER_V1__.set('clear', 9999);
    window.run = t => { for (let i = 0; i < t * 10; i++) RTS_SIM.step(.1); };
    window.mk = (side, x, y, n = 12) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + i % 6 * 14, y + (i / 6 | 0) * 14)); return createRegiment(side, [...us, createUnit(side, 'officer', x + 30, y + 40), createUnit(side, 'drummer', x + 50, y + 40)]); };
    window.mill = () => __TERRITORIES__.state().points.find(p => p.id === 'mill');
  });
  return errors;
}

test('the mill lies as far from the one side as from the other, and nobody walks or builds through it', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const p = mill(), h = __LANDMARKS_V1__.hamlets[0].houses[0], homes = ['france', 'britain'].map(s => buildings.find(b => b.type === 'towncenter' && b.side === s));
    const way = homes.map(b => Math.hypot(b.x - p.x, b.y - p.y));
    return { way, inside: __STUCK_RECOVERY_V2__.segmentBlocked({ x: h.x - 80, y: h.y }, { x: h.x + 80, y: h.y }), flag: __UNIT_PLACEMENT__.clear(p, 'cavalry'), trades: __VILLAGE_TRADES_V1__.villages().some(v => /molen/.test(v.name)), posts: __TERRITORIES__.state().points.length };
  });
  expect(Math.abs(r.way[0] - r.way[1])).toBeLessThan(10);
  expect(r).toMatchObject({ inside: true, flag: true, trades: false, posts: 5 }); expect(errors).toEqual([]);
});

test('who takes the mill sees far from it and gets its bread; shot to a ruin it is worth nothing', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const p = mill(), far = { kind: 'unit', side: 'britain', x: p.x + 700, y: p.y }, out = { before: isVisibleToFrance({ ...far }) };
    mk('france', p.x - 40, p.y + 10); run(16); out.owner = mill().owner; out.after = isVisibleToFrance({ ...far }); out.edge = isVisibleToFrance({ ...far, x: p.x + 1100 });
    for (const u of units) if (u.side === 'france' && u.type === 'worker') u.dead = true;
    const eaten = () => { const b = economies.france.bread; run(5); return economies.france.bread - b; };
    const whole = eaten(); const h = __LANDMARKS_V1__.hamlets[0].houses[0]; for (let i = 0; i < 40 && !__STRONGPOINT_V1__.state(h)?.ruin; i++) __STRONGPOINT_V1__.batter(h, 40, { x: h.x + 300, y: h.y }); const broken = eaten();
    out.gain = Math.round(whole - broken); out.blind = isVisibleToFrance({ ...far }); return out;
  });
  expect(r).toMatchObject({ before: false, owner: 'france', after: true, edge: false, blind: false }); expect(r.gain).toBeGreaterThan(3); expect(errors).toEqual([]);
});

test('foot holds the mill as a strongpoint; its sails stand still meanwhile', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const p = mill(), h = __LANDMARKS_V1__.hamlets[0].houses[0], reg = mk('france', p.x - 40, p.y + 10, 24); run(2);
    __STRONGPOINT_V1__.take(reg, h); run(30); camera.zoom = 1; lookAtPlace(h.x, h.y); draw();
    return { inside: units.filter(u => u.housePost?.id === h.id).length, name: __STRONGPOINT_V1__.nameOf(h), drawn: __ISO_VIEW_V1__.stats().landmarks > 0 || null };
  });
  expect(r.inside).toBeGreaterThan(8); expect(r.name).toBe('de molen'); expect(errors).toEqual([]);
});

test('the abbey shelters a whole regiment behind its walls, and nobody walks through them', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const p = __TERRITORIES__.state().points.find(q => q.id === 'abbey'), h = __LANDMARKS_V1__.hamlets[1].houses[0], S = __STRONGPOINT_V1__, door = S.door(h);
    const way = ['france', 'britain'].map(s => buildings.find(b => b.type === 'towncenter' && b.side === s)).map(b => Math.hypot(b.x - p.x, b.y - p.y));
    const out = { fair: Math.abs(way[0] - way[1]) < 10, flag: __UNIT_PLACEMENT__.clear(p, 'cavalry'), front: door.y > h.y && Math.hypot(door.x - p.x, door.y - p.y) < 150, trees: resources.filter(t => t.type === 'wood' && !t.dead && Math.hypot(t.x - h.x, t.y - h.y) < 190).length, tower: S.pointedAt(h.x - 120, h.y - 220)?.id };
    const walker = createUnit('france', 'infantry', h.x - 260, h.y); Object.assign(walker, { targetX: h.x + 260, targetY: h.y }); let inside = 0; const c = Math.cos(h.angle), s = Math.sin(h.angle);
    for (let i = 0; i < 400; i++) { RTS_SIM.step(.1); const dx = walker.x - h.x, dy = walker.y - h.y; if (Math.abs(dx * c + dy * s) < 125 && Math.abs(-dx * s + dy * c) < 85) inside++; }
    out.through = inside; out.round = Math.round(Math.hypot(walker.x - h.x - 260, walker.y - h.y)) < 40; walker.dead = true;
    const reg = mk('france', p.x - 40, p.y + 20, 30); run(2); S.take(reg, h); run(45); out.men = units.filter(u => u.housePost?.id === h.id).length; out.name = S.nameOf(h); return out;
  });
  expect(r.men).toBeGreaterThan(24); delete r.men;
  expect(r).toEqual({ fair: true, flag: true, front: true, trees: 0, tower: 'landmark-abbey', through: 0, round: true, name: 'het klooster' }); expect(errors).toEqual([]);
});

test('the monks see to the wounded of whoever holds the abbey, but not under fire', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const p = __TERRITORIES__.state().points.find(q => q.id === 'abbey'), L = __LANDMARKS_V1__, hurt = () => { for (const u of reg) { u.hp = u.maxHp * .4; u.morale = 50; } }, mean = k => reg.reduce((n, u) => n + u[k] / (k === 'hp' ? u.maxHp : 1), 0) / reg.length;
    const regiment = mk('france', p.x - 40, p.y + 10), reg = units.filter(u => u.regimentId === regiment.id), away = createUnit('france', 'infantry', p.x + 900, p.y); away.hp = away.maxHp * .4;
    hurt(); run(3); const early = L.stats.healed; run(14); hurt(); run(20); const out = { early, owner: __TERRITORIES__.state().points[4].owner, hp: mean('hp'), morale: mean('morale'), away: away.hp / away.maxHp };
    const foe = createUnit('britain', 'infantry', p.x - 91, p.y - 224 - 360); foe.reload = 1e6; foe.hp = foe.maxHp = 1e6; for (const u of reg) u.reload = 1e6; hurt(); const was = L.stats.healed; for (let i = 0; i < 20; i++) { Object.assign(foe, { x: p.x - 91, y: p.y - 584, targetX: p.x - 91, targetY: p.y - 584 }); RTS_SIM.step(.1); } out.alarmed = L.stats.healed - was; return out;
  });
  expect(r).toMatchObject({ early: 0, owner: 'france', alarmed: 0 }); expect(r.hp).toBeGreaterThan(.5); expect(r.away).toBeLessThan(.45); expect(errors).toEqual([]);
});

test('the other maps have no mill and no abbey', async ({ page }) => {
  const errors = await open(page, '&kaart=bergpas');
  expect(await page.evaluate(() => [!!window.__LANDMARKS_V1__, __TERRITORIES__.state().points.length])).toEqual([false, 3]); expect(errors).toEqual([]);
});
