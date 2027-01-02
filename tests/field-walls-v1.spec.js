const { test, expect } = require('@playwright/test');

// Dry stone walls in the open country: cover for whoever lies behind, slow for horses, and as good for the one army as for the other.
async function open(page, query = '') {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=walls&licht=1' + query);
  await page.waitForFunction(() => window.__TERRITORIES__ && window.__FIELDWORKS_V1__ && window.__ISO_ASSETS_READY__ === true && document.readyState === 'complete', null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0; aiMilitaryOrder = () => {}; checkVictory = () => {}; __WEATHER_V1__.set('clear', 9999);
    window.run = t => { for (let i = 0; i < t * 30; i++) RTS_SIM.step(1 / 30); };
    window.mk = (side, x, y, n = 24) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + i % 8 * 16, y + (i / 8 | 0) * 16)); return createRegiment(side, [...us, createUnit(side, 'officer', x + 30, y + 60), createUnit(side, 'drummer', x + 50, y + 60)]); };
    // `off` px from the middle of a wall, straight away from it.
    window.beside = (w, off, along = 0) => ({ x: w.x - Math.sin(w.angle) * off + Math.cos(w.angle) * along, y: w.y + Math.cos(w.angle) * off + Math.sin(w.angle) * along });
    window.across = (w, p) => (p.y - w.y) * Math.cos(w.angle) - (p.x - w.x) * Math.sin(w.angle);
  });
  return errors;
}

test('every wall has its like for the other army, and none stands on a road, in water or in a house', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const { walls, pieces } = __FIELD_WALLS_V1__, homes = ['france', 'britain'].map(s => buildings.find(b => b.type === 'towncenter' && b.side === s)), way = (w, h) => Math.hypot(w.x - h.x, w.y - h.y);
    return { n: walls.length, uneven: Math.max(...walls.filter((_, i) => i % 2 === 0).map((w, i) => Math.abs(way(w, homes[0]) - way(walls[i * 2 + 1], homes[1])))),
      bad: pieces.filter(p => roadNetworkAtV066(p.x, p.y) || waterAtV067(p.x, p.y) || !__UNIT_PLACEMENT__.clear(p, 'infantry')).map(p => p.id), gone: pieces.filter(p => p.gone).length };
  });
  expect(r.n).toBe(18); expect(r.uneven).toBeLessThan(3); expect(r.bad).toEqual([]); expect(r.gone).toBe(0); expect(errors).toEqual([]);
});

test('behind a wall a ball does less harm, whoever lies there; in front of it nothing changes', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const w = __FIELD_WALLS_V1__.walls[2], out = {};
    const hurt = (side, off, from) => {
      const at = beside(w, off), v = createUnit(side, 'infantry', at.x, at.y), hp = v.hp, src = beside(w, off + from * 20);
      projectiles.length = 0; projectiles.push({ x: src.x, y: src.y, target: v, dead: false }); applyDamage(v, 10, 0); projectiles.length = 0; v.dead = true; return +(hp - v.hp).toFixed(3);
    };
    for (const side of ['france', 'britain']) out[side] = { behind: hurt(side, 25, -1), back: hurt(side, 25, 1), other: hurt(side, -25, 1), far: hurt(side, 90, -1) };
    return out;
  });
  for (const side of ['france', 'britain']) {
    expect(r[side].behind).toBeLessThan(r[side].back * .65); expect(r[side].other).toBeCloseTo(r[side].behind, 1); expect(r[side].far).toBeCloseTo(r[side].back, 1);
  }
  expect(errors).toEqual([]);
});

test('a line sent to a wall draws up behind it on that side; a column or a line told to look away does not', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const w = __FIELD_WALLS_V1__.walls[2], from = beside(w, 260), a = mk('france', from.x, from.y), to = beside(w, 20), goal = reg => { const g = reg.finalTarget || { x: reg.targetX, y: reg.targetY }; return Math.round(across(w, g)); };
    const send = (reg, p, formation, face) => { selectedUnits.clear(); for (const u of regimentMembers(reg)) selectedUnits.add(u); reg.formation = formation; if (face === undefined) issueMove(p.x, p.y); else issueMoveWithFacingV06(p.x, p.y, face); };
    send(a, to, 'line'); run(16);
    const men = regimentMembers(a).filter(u => u.type === 'infantry').map(u => across(w, u)), out = { near: Math.min(...men), deep: Math.max(...men) };
    const b = mk('france', from.x + 300, from.y); send(b, to, 'line'); out.second = goal(b);      // the place is taken
    for (const u of regimentMembers(a)) u.dead = true; a.destroyed = true;
    const on = beside(w, 5); send(b, on, 'column'); out.column = goal(b);
    send(b, on, 'line', w.angle); out.along = goal(b);
    const far = beside(w, 200); send(b, far, 'line'); out.far = goal(b);
    orderGroupPathV06(b, to.x, to.y, 'line', null); out.unasked = goal(b);      // no player's order
    return out;
  });
  expect(r.near).toBeGreaterThan(12); expect(r.deep).toBeLessThan(60);
  expect(r.second).toBe(20); expect(r.column).toBe(5); expect(r.along).toBe(5); expect(r.far).toBe(200); expect(r.unasked).toBe(20); expect(errors).toEqual([]);
});

test('horses lose their charge on a wall and get over slowly, men on foot go quicker', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const w = __FIELD_WALLS_V1__.walls[2], over = (type, off) => {
      const a = beside(w, off), b = beside(w, -off), u = createUnit('france', type, a.x, a.y); u.targetX = b.x; u.targetY = b.y; u.chargeTimer = type === 'cavalry' ? 9 : 0;
      let slow = 0; for (let i = 0; i < 900 && across(w, u) > -20; i++) { RTS_SIM.step(1 / 30); if (__FIELD_WALLS_V1__.on(u.x, u.y)) slow++; }
      const out = { over: across(w, u) <= -20, slow, charge: u.chargeTimer > 0 }; u.dead = true; return out;
    };
    return { horse: over('cavalry', 60), foot: over('infantry', 60), broken: __FIELD_WALLS_V1__.stats().chargesBroken };
  });
  expect(r.horse).toMatchObject({ over: true, charge: false }); expect(r.foot.over).toBe(true); expect(r.broken).toBeGreaterThan(0); expect(r.horse.slow).toBeGreaterThan(10); expect(errors).toEqual([]);
});

test('a building may come on a wall: that piece is taken down, and stays down in a saved battle', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const F = __FIELD_WALLS_V1__, p = F.pieces[6], part = __SAVED_PARTS__.find(a => a[0] === 'field-walls'), b = createBuilding('france', 'house', p.x, p.y); run(2.2);
    const gone = F.pieces.filter(q => q.gone).map(q => q.id), kept = JSON.parse(JSON.stringify(part[1]())); b.dead = true; buildings.splice(buildings.indexOf(b), 1); run(2.2);
    const still = p.gone; part[2]([]); const back = !p.gone && F.on(p.x, p.y) === p; part[2](kept); return { gone: gone.includes(p.id), few: gone.length < 4, still, back, again: p.gone, on: F.on(p.x, p.y) };
  });
  expect(r).toEqual({ gone: true, few: true, still: true, back: true, again: true, on: null }); expect(errors).toEqual([]);
});

test('the walls are drawn, and the other maps have none', async ({ page }) => {
  const errors = await open(page);
  const drawn = () => page.evaluate(() => { const w = __FIELD_WALLS_V1__.walls[2]; window.isExploredV06 = () => true; lookAtPlace(w.x, w.y); __ISO_VIEW_V1__.render?.(); let n = 0; const v = { light: true, squash: .5, zoom: 1, scale: p => 22.5 / p, at: (x, y) => [x - w.x + 400, (y - w.y) * .5 + 300] };
    for (const d of __FIELD_WALLS_V1__.parts(v, 'graphics-lab/assets/iso/wild/', null, () => n++, 800, 600)) d.draw(); return n; });
  await page.evaluate(() => { const w = __FIELD_WALLS_V1__.walls[2]; const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }); __FIELD_WALLS_V1__.parts({ squash: .5, zoom: 1, scale: p => 22.5 / p, at: (x, y) => [x - w.x + 400, (y - w.y) * .5 + 300] }, 'graphics-lab/assets/iso/wild/', load, () => {}, 800, 600); });
  await expect.poll(drawn).toBeGreaterThanOrEqual(3); expect(errors).toEqual([]);
  await page.goto('/play.html?view=iso&test=walls&licht=1&kaart=bergpas'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && document.readyState === 'complete', null, { timeout: 60_000 });
  expect(await page.evaluate(() => window.__FIELD_WALLS_V1__ === undefined)).toBe(true);
});

test('a gunner whose way is barred by a standing man still gets to his gun', async ({ page }) => {
  const errors = await open(page);
  const ready = await page.evaluate(() => {
    const u = createUnit('britain', 'artillery', 4000, 1500), c = [0, 10].map(y => createUnit('britain', 'infantry', 4020, 1500 + y)), reg = createArtilleryBatteryV06('britain', u, c);
    const move = moveToward; moveToward = (m, ...a) => m === c[1] ? false : move(m, ...a);      // nothing gives way for him
    run(12); moveToward = move; return !reg.crewApproachV1.active && canArtilleryOperateV06(u);
  });
  expect(ready).toBe(true); expect(errors).toEqual([]);
});
