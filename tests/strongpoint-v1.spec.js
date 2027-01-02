const { test, expect } = require('@playwright/test');
// A village house held as a strongpoint (strongpoint-v1).
async function open(page, extra = '') {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=strongpoint' + extra, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__STRONGPOINT_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true; aiMilitaryOrder = () => {}; elapsed = 700;
    window.P = __STRONGPOINT_V1__; window.H = P.houses.find(h => h.id === 'la-croix-v6-3');
    window.make = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + i % 12 * 14, y + (i / 12 | 0) * 16)); us.push(createUnit(side, 'officer', x, y + 40), createUnit(side, 'drummer', x + 14, y + 40)); return createRegiment(side, us); };
    window.men = r => regimentMembers(r).filter(u => !u.dead); window.choose = r => { selectedUnits.clear(); men(r).forEach(u => selectedUnits.add(u)); };
    window.run = (seconds, until) => { let t = 0; while (t < seconds && !until?.()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    window.fr = make('france', 34, H.x - 60, H.y - 220); choose(fr); issueMove(H.x + 5, H.y + 3);
  });
  return errors;
}

test('a regiment sent onto a house fills it, cuts loopholes, and comes out on another order', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const told = statusEl.textContent; run(60, () => P.state(H)?.cut >= 1); const room = P.slots(H, 0).length, within = P.inside(H), muskets = within.filter(u => u.type === 'infantry').length;
    const places = new Set(within.map(u => u.housePost.n + u.type)).size, close = within.every(u => P.houseAt(u.x, u.y) === H), apart = within.length, cut = P.state(H).cut, rest = men(fr).length - within.length;
    choose(fr); issueMove(H.x - 300, H.y - 100); run(1); const out = P.inside(H).length, stuck = men(fr).filter(u => __VILLAGE_NAVIGATION_V7__.resolveUnitPoint(u).corrected).length; run(25); const c = centroid(men(fr));
    return { told, room, muskets, places, close, apart, cut, rest, out, stuck, gone: Math.hypot(c.x - H.x, c.y - H.y) };
  });
  expect(r.told).toContain('de hoeve'); expect(r.muskets).toBe(r.room); expect(r.room).toBeLessThan(34); expect(r.places).toBe(r.apart);
  expect(r).toMatchObject({ close: true, cut: 1, out: 0, stuck: 0, rest: 34 - r.room }); expect(r.gone).toBeGreaterThan(150); expect(errors).toEqual([]);
});

test('walls and loopholes cover the men inside, who fire while the enemy is in the open', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    run(12); const u = P.inside(H).find(q => q.type === 'infantry'), free = createUnit('france', 'infantry', 3700, 2300), hurt = q => { q.hp = 100; q.morale = 100; applyDamage(q, 40, 0); return 100 - q.hp; };
    const open = hurt(free), early = hurt(u); run(40, () => P.state(H).cut >= 1); const late = hurt(u); men(fr).forEach(q => { q.hp = 100; q.morale = 100; });
    const br = make('britain', 24, H.x + 190, H.y + 60), ids = new Set(men(br).map(u => u.id)), sent = ids.size; orderGroupPathV06(br, H.x + 110, H.y + 30, 'line', Math.PI); run(60);
    return { open, early, late, holding: P.inside(H).length, before: men(br).filter(u => !u.routing && Math.hypot(u.x - H.x, u.y - H.y) < 170).length, fallen: sent - units.filter(u => ids.has(u.id) && !u.dead).length };
  });
  expect(r.early).toBeLessThan(r.open * 0.7); expect(r.late).toBeLessThan(r.early); expect(r.fallen).toBeGreaterThan(2);
  // The attackers are driven off, or at least outnumbered by those who still hold the house.
  expect(r.holding).toBeGreaterThan(8); expect(r.before).toBeLessThan(r.holding);
});

test('guns shoot the house to a burning ruin: the men come out and nobody goes back in', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    run(60, () => P.state(H)?.cut >= 1); const x = H.x + 230, g = createUnit('britain', 'artillery', x, H.y + 10); createArtilleryBatteryV06('britain', g, [createUnit('britain', 'infantry', x + 20, H.y), createUnit('britain', 'infantry', x + 20, H.y + 14)]);
    run(40, () => { for (const u of men(fr)) { u.hp = 100; u.morale = 100; } g.hp = 500; return P.stats().shells > 0; }); const shelled = P.state(H).hp < P.config.hp;
    P.batter(H, 1000); run(1); const s = P.state(H), out = P.inside(H).length; choose(fr); issueMove(H.x, H.y); run(5);
    const burning = P.burning().length, again = P.inside(H).length, said = !!fr.housePost; resetGame(); return { shelled, ruin: s.ruin, out, burning, again, said, clean: P.held().size };
  });
  expect(r).toEqual({ shelled: true, ruin: true, out: 0, burning: 1, again: 0, said: false, clean: 0 }); expect(errors).toEqual([]);
});

test('driven off the ramparts with the enemy in the yard, a regiment makes a house its second line', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    for (const u of units) u.dead = true; const X = 4900, Y = 2350, V = __FORTRESS_V1__; V.raise('france', X, Y, true); const f = V.forts()[0], home = P.yard(f);
    const reg = make('france', 24, X - 80, Y + 40); reg.fortDriven = elapsed;
    const calm = P.fallBack(make('france', 24, 3700, 2300)); run(4); const early = !!reg.housePost;
    const foes = make('britain', 12, X - 60, Y - 100); for (const u of men(foes)) { u.targetX = u.x; u.targetY = u.y; u.hp = 5000; } reg.fortDriven = elapsed;
    updateUnit = (base => (u, dt) => u.side === 'britain' ? undefined : base(u, dt))(updateUnit);
    // Another message (the river froze) may follow at once.
    const heard = new Set(); run(3, () => { heard.add(statusEl.textContent); return false; }); const went = home.some(h => h.id === reg.housePost?.id), h = P.find(reg.housePost?.id), told = [...heard].join(' | '); run(40, () => { men(reg).forEach(u => { u.hp = 100; u.morale = 100; }); return P.inside(h).length > 20; });
    return { calm, early, went, told, inside: P.inside(h).length, spots: P.inside(h).every(u => P.houseAt(u.x, u.y) === h), slots: P.slots(h, 0).length };
  });
  expect(r).toMatchObject({ calm: false, early: false, went: true, spots: true }); expect(r.told).toContain('trekt zich terug'); expect(r.inside).toBeGreaterThan(20); expect(r.slots).toBeLessThanOrEqual(36); expect(errors).toEqual([]);
});

test('"Verover het fort": the garrison holds a house in the yard; three regiments break the door in, guns bring it down', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=strongpoint&scenario=verover', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__STRONGPOINT_V1__ && window.__ISO_ASSETS_READY__ === true && window.__FORTRESS_V1__?.forts().length, null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    const P = __STRONGPOINT_V1__, F = __FIELDWORKS_V1__, f = __FORTRESS_V1__.forts()[0], run = (s, until) => { let t = 0; while (t < s && !until?.()) { __RTS_DEBUG__.tick(.1); t += .1; } return t; };
    F.works().filter(s => s.slice !== undefined && s.type === 'fieldwall' && s.x < f.x - 500 && Math.abs(s.y - f.y) < 70).forEach(s => F.batter(s, 1e5));
    run(40, () => P.stats().inside > 20); const h = P.yard(f).find(q => P.inside(q).length), held = P.inside(h).length, many = regiments.filter(q => q.side === 'britain' && q.housePost && !q.destroyed).length;
    const regs = regiments.filter(q => q.side === 'france' && !q.destroyed && (q.kind || 'infantry') === 'infantry').slice(0, 3);
    for (const u of units) if (u.side === 'britain' ? !u.housePost : u.type !== 'worker' && !regs.some(q => q.id === u.regimentId)) u.dead = true;
    regs.forEach((q, k) => { const m = regimentMembers(q), c = centroid(m); m.forEach(u => { u.x += f.x - 150 - c.x; u.y += f.y - 60 + k * 70 - c.y; u.targetX = u.x; u.targetY = u.y; u.morale = 100; }); q.path = null; });
    applyDamage = (base => (v, ...a) => v.side === 'france' ? undefined : base(v, ...a))(applyDamage); // the door is measured here, not the luck of the volleys
    selectedUnits.clear(); regs.forEach(q => regimentMembers(q).forEach(u => selectedUnits.add(u))); issueMove(h.x, h.y); const told = statusEl.textContent, bayonets = regimentMembers(regs[0]).some(u => u.attackMode === 'bayonet');
    run(40, () => { P.inside(h).forEach(u => { u.hp = 100; u.morale = 100; }); return P.stats().forced; }); run(1); const forced = P.stats().forced, after = P.inside(h).filter(u => u.side !== 'france').length, bare = regs.some(q => regimentMembers(q).some(u => u.attackMode === 'bayonet'));
    P.batter(h, 5000); return { side: f.side, many, held, told, bayonets, forced, after, bare, ruin: P.state(h).ruin };
  });
  expect(r).toMatchObject({ side: 'britain', many: 1, bayonets: true, forced: 1, after: 0, bare: false, ruin: true }); expect(r.held).toBeGreaterThan(20); expect(r.told).toContain('forceren'); expect(errors).toEqual([]);
});

test('a regiment sent across the yard goes round a house instead of sticking to its wall', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    for (const u of units) u.dead = true; const X = 4900, Y = 2350, V = __FORTRESS_V1__; V.raise('france', X, Y, true); const f = V.forts()[0], [hx, hy, hw, hh] = V.houses[1];
    const reg = make('france', 12, X + hx - hw - 60, Y + hy); men(reg).forEach((u, i) => { u.x = u.targetX = X + hx - hw - 60 + i % 4 * 8; u.y = u.targetY = Y + hy + (i >> 2) * 10; }); orderGroupPathV06(reg, X + hx + hw + 70, Y + hy, 'column', 0);
    let indoors = 0; for (let i = 0; i < 14 * 60; i++) { __RTS_DEBUG__.tick(1 / 60); for (const u of men(reg)) if (Math.abs(u.x - X - hx) < hw - 6 && Math.abs(u.y - Y - hy) < hh - 6) indoors++; } const c = centroid(men(reg));
    return { indoors, past: c.x > X + hx + hw };
  });
  expect(r).toEqual({ indoors: 0, past: true }); expect(errors).toEqual([]);
});

test('a tap on the wall or the roof counts, the button takes the outlined house, and a barred door holds three times as long', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    camera.zoom = 1; let hit = 0, asked = 0; for (const h of P.houses) { camera.x = h.x; camera.y = h.y; const s = worldToScreen(h.x, h.y); for (const up of [0, 15, 30]) { const w = screenToWorld(s.x, s.y - up); asked++; if (P.pointedAt(w.x, w.y)) hit++; } }
    // By the button.
    fr.housePost = null; fr.path = null; for (const u of men(fr)) { u.x = u.targetX = H.x + (u.id % 6) * 9 - 60; u.y = u.targetY = H.y - 120 - (u.id % 5) * 9; } choose(fr); updateHud(true);
    const aim = __HOUSE_ORDERS_V1__.aim()?.id, b = actionsEl.querySelector('[data-action="house-take"]'); b.click(); const post = fr.housePost?.id;
    const h = P.find(post); run(60, () => P.state(h)?.cut >= 1); updateHud(true);
    const bar = actionsEl.querySelector('[data-action="house-bar"]'), label = bar.innerText; bar.click(); run(30, () => P.state(h).bar >= 1); const barred = P.state(h).bar, held = P.inside(h).length;
    // How long the door stands against the same men, open and barred.
    applyDamage = () => {}; const br = make('britain', 30, h.x - 60, h.y + 60), stand = () => men(br).forEach((u, i) => { const d = P.door(h); u.x = u.targetX = d.x + (i % 6) * 5 - 12; u.y = u.targetY = d.y + (i / 6 | 0) * 4 - 8; u.morale = 100; });
    const holds = v => { P.state(h).door = 0; P.state(h).bar = v; fr.housePost.bar = v > 0; const n = P.stats().forced; let t = 0; while (t < 200 && P.stats().forced === n) { stand(); __RTS_DEBUG__.tick(.1); t += .1; if (P.state(h).door > .5) break; } return t; };
    const closed = holds(1), plain = holds(0); men(br).forEach(u => { u.dead = true; });
    // A shell knocks part of it down; leaving takes a while.
    P.state(h).bar = 1; fr.housePost.bar = true; P.batter(h, 1); const shot = P.state(h).bar; P.state(h).bar = 1; choose(fr); issueMove(h.x - 500, h.y - 300); run(1); const first = P.inside(h).length; run(9); return { share: hit / asked, same: aim === post, label, barred, held, ratio: closed / plain, shot, first, last: P.inside(h).length };
  });
  expect(r.share).toBeGreaterThan(.95); expect(r.same).toBe(true); expect(r.label).toContain('Barricaderen'); expect(r.barred).toBe(1); expect(r.held).toBeGreaterThan(8);
  expect(r.ratio).toBeGreaterThan(2.4); expect(r.shot).toBeLessThan(.9); expect(r.first).toBe(r.held); expect(r.last).toBe(0); expect(errors).toEqual([]);
});

test('the regiment that breaks the door in takes the house itself', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    for (const u of units) u.dead = true; const br = make('britain', 14, H.x + 20, H.y - 90); P.take(br, H, Math.PI); run(40, () => P.inside(H).length > 11); const before = P.inside(H).length, d = P.door(H);
    window.fr = make('france', 34, d.x + Math.cos(d.facing) * 90, d.y + Math.sin(d.facing) * 90); applyDamage = (base => (v, ...a) => v.side === 'france' ? undefined : base(v, ...a))(applyDamage);
    choose(fr); issueMove(H.x, H.y - 20); const told = statusEl.textContent; run(90, () => P.inside(H).some(u => u.side === 'france')); run(12);
    return { before, told, taken: P.stats().taken, ours: P.inside(H).filter(u => u.side === 'france').length, theirs: P.inside(H).filter(u => u.side === 'britain').length, bayonets: men(fr).some(u => u.attackMode === 'bayonet') };
  });
  expect(r.before).toBeGreaterThan(8); expect(r.told).toContain('forceren'); expect(r).toMatchObject({ taken: 1, theirs: 0, bayonets: false }); expect(r.ours).toBeGreaterThan(8); expect(errors).toEqual([]);
});

test('a held house with its muskets and barred door goes to the graphics chip as pictures, without copying the screen', async ({ page }) => {
  const errors = await open(page, '&gl=1');
  const r = await page.evaluate(async () => {
    // A house with its door on the side we see.
    const h = P.houses.filter(q => Math.sin(P.door(q).facing) > .5).sort((a, b) => Math.hypot(a.x - H.x, a.y - H.y) - Math.hypot(b.x - H.x, b.y - H.y))[0];
    for (const u of men(fr)) { u.x = u.targetX = h.x + (u.id % 6) * 9 - 30; u.y = u.targetY = h.y - 130 - (u.id % 5) * 9; } choose(fr); issueMove(h.x + 5, h.y + 3); run(60, () => P.state(h)?.cut >= 1); P.state(h).bar = 1; fr.housePost.bar = true; __WEATHER_V1__.set('clear', 9999);
    const raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = () => 0; window.isVisibleToFrance = () => true; camera.zoom = 1; lookAtPlace(h.x, h.y); let now = performance.now();
    const frames = async n => { for (let i = 0; i < n; i++) { now += 33; renderStableFrameV1(() => {}, now); await new Promise(f => raf(f)); } };
    await frames(60); const G = __ISO_GL_SCENE_V1__, a = G.stats(); await frames(20); const b = G.stats(), e = __ISO_VIEW_V1__.stats();
    return { active: b.active, inside: P.inside(h).length, inserts: b.inserts - a.inserts, uploads: b.uploads - a.uploads, loopholes: e.loopholes, barred: e.barred };
  });
  expect(r, JSON.stringify(r)).toMatchObject({ active: true, inserts: 0, uploads: 0 }); expect(r.inside).toBeGreaterThan(8); expect(r.loopholes).toBeGreaterThan(2); expect(r.barred).toBeGreaterThan(0); expect(errors).toEqual([]);
});
