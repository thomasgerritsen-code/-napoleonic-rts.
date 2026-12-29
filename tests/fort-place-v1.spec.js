const { test, expect } = require('@playwright/test');
// Troops are dragged onto the walls and embrasures of a fort (fort-place-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { window.__NRTS_HUMAN_BRITAIN__ = true; });
  await page.goto('/play.html?view=iso&test=fort-place'); await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__FORT_PLACE_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; const V = __FORTRESS_V1__; let s = null;
    for (let y = 1100; y < 4200 && !s; y += 100) for (let x = 2600; x < 6500; x += 100) { const q = V.plan({ x, y }, { x, y }); if (!q.problem || /grondstof/.test(q.problem)) { s = { x: q.x, y: q.y }; break; } }
    window.SPOT = s; V.raise('france', s.x, s.y, true);
    window.mk = (side, n, x, y) => { const us = []; for (let i = 0; i < n; i++) us.push(createUnit(side, 'infantry', x + (i % 6) * 15, y + (i / 6 | 0) * 15)); return createRegiment(side, [...us, createUnit(side, 'officer', x - 15, y), createUnit(side, 'drummer', x - 15, y + 15)]); };
    window.run = (sec, stop) => { for (let t = 0; t < sec; t += .1) { __RTS_DEBUG__.tick(.1); if (stop?.()) return t; } return null; }; window.men = r => regimentMembers(r).filter(u => !u.dead);
    camera.x = s.x; camera.y = s.y; camera.zoom = .62; clampCamera(); run(1);
  });
  return errors;
}
const at = (page, x, y) => page.evaluate(([x, y]) => { const p = worldToScreen(x, y); return [p.x, p.y - __FORT_POSTS_V1__.heightAt(x, y) * .866 * camera.zoom]; }, [x, y]);
async function pull(page, from, to, peek) {
  const a = await at(page, ...from), b = await at(page, ...to);
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.waitForTimeout(60); await page.mouse.move(...b, { steps: 3 }); await page.waitForTimeout(60); await page.mouse.move(b[0] + 1, b[1]);
  const seen = peek ? await page.evaluate(peek) : null; if (process.env.SHOT && peek) await page.screenshot({ path: process.env.SHOT }); await page.mouse.up(); return seen;
}
test('a regiment dragged onto a wall leaves its line and takes cover along it, where the dots were', async ({ page }) => {
  const errors = await open(page);
  const s = await page.evaluate(() => { window.A = mk('france', 18, SPOT.x - 40, SPOT.y + 20); run(1); selectedUnits.clear(); selectWholeRegiment(A); const u = men(A)[8], w = __FORT_POSTS_V1__.decks().filter(d => d.type === 'fieldwalk' && Math.abs(d.x - SPOT.x) < 120).sort((a, b) => a.y - b.y)[0]; return { u: [u.x, u.y], w: [w.x, w.y] }; });
  const seen = await pull(page, s.u, s.w, () => { const t = __FORT_PLACE_V1__.carrying()?.to; return t && { kind: t.kind, slots: t.slots.map(q => [q.x, q.y]) }; });
  expect(seen.kind).toBe('wall'); expect(seen.slots).toHaveLength(18);
  const r = await page.evaluate(slots => { const chosen = selectedUnits.size, post = !!A.fortPost; run(60, () => A.fortPost?.reached && men(A).every(u => Math.hypot(u.x - u.targetX, u.y - u.targetY) < 5)); run(2);
    const inf = men(A).filter(u => u.type === 'infantry'); return { chosen, post, dots: inf.filter(u => slots.some(q => Math.hypot(q[0] - u.x, q[1] - u.y) < 9)).length, down: inf.filter(u => __RANK_POSES_V1__.pose(u, performance.now() / 1000 + 5).kneel).length, up: inf.filter(u => __FORT_REACH_V1__.factor(u) > 1).length }; }, seen.slots);
  // With the enemy before it they rise to fire over the parapet, and go down again to load.
  const f = await page.evaluate(() => { isVisibleToFrance = () => true; TERRAIN_WOODS.length = 0; const e = createUnit('britain', 'infantry', A.fortPost.x, A.fortPost.y - 230); e.hp = e.maxHp = 1e6; e.reload = 1e6; const inf = men(A).filter(u => u.type === 'infantry'), n = { fired: 0, firedDown: 0, loading: 0, loadingUp: 0 };
    for (let i = 0; i < 120; i++) { __RTS_DEBUG__.tick(.1); for (const u of inf) { const p = __RANK_POSES_V1__.pose(u, performance.now() / 1000 + i + 10), age = elapsed - (u.musketShotAt ?? -99); if (age >= 0 && age < .3) { n.fired++; if (p.kneel) n.firedDown++; } else if (age > 1 && u.reload > .6) { n.loading++; if (!p.kneel) n.loadingUp++; } } } return n; });
  expect(f.fired).toBeGreaterThan(5); expect(f.firedDown).toBe(0); expect(f.loading).toBeGreaterThan(20); expect(f.loadingUp).toBeLessThan(f.loading * .1);
  expect(r.chosen).toBe(20); expect(r.post).toBe(true); expect(r.dots).toBeGreaterThan(14); expect(r.down).toBeGreaterThan(11); expect(r.up).toBeGreaterThan(14); expect(errors).toEqual([]);
});
test('a gun is dragged to an embrasure; let go in the yard they spread over the walls themselves; away from a fort nothing changes', async ({ page }) => {
  const errors = await open(page);
  const s = await page.evaluate(() => { const g = createUnit('france', 'artillery', SPOT.x, SPOT.y + 40); window.B = createArtilleryBatteryV06('france', g, [createUnit('france', 'infantry', SPOT.x + 20, SPOT.y + 40), createUnit('france', 'infantry', SPOT.x - 20, SPOT.y + 40)]); run(1); selectedUnits.clear(); selectWholeRegiment(B); const p = __FORT_POSTS_V1__.platforms()[0]; return { u: [g.x, g.y], p: [p.x, p.y] }; });
  expect(await pull(page, s.u, s.p, () => __FORT_PLACE_V1__.carrying()?.to?.kind)).toBe('gun'); expect(await page.evaluate(() => B.fortPost?.kind)).toBe('gun');
  const y = await page.evaluate(() => { selectedUnits.clear(); window.R = [0, 1].map(i => mk('france', 18, SPOT.x - 100 + i * 130, SPOT.y - 30)); run(1); for (const r of R) for (const u of men(r)) selectedUnits.add(u); const u = men(R[0])[7]; return [u.x, u.y]; });
  await pull(page, y, [s.u[0] + 10, s.u[1] - 20], () => __FORT_PLACE_V1__.carrying()?.to?.kind);
  const r = await page.evaluate(() => ({ on: R.filter(q => q.fortPost?.kind === 'walk').length, apart: Math.hypot(R[0].fortPost?.x - R[1].fortPost?.x, R[0].fortPost?.y - R[1].fortPost?.y), gun: !!B.fortPost, stats: __FORT_PLACE_V1__.stats() }));
  expect(r.on).toBe(2); expect(r.apart).toBeGreaterThan(150); expect(r.gun).toBe(true); expect(r.stats).toMatchObject({ guns: 1, yard: 1 }); expect(errors).toEqual([]);
});
test.describe('with a finger', () => {
  test.use({ hasTouch: true });
  test('a drag from the regiment to the wall posts it, and the map stays where it is', async ({ page }) => {
    const errors = await open(page);
    const s = await page.evaluate(() => { window.A = mk('france', 18, SPOT.x - 40, SPOT.y + 20); run(1); selectedUnits.clear(); selectWholeRegiment(A); const u = men(A)[8], w = __FORT_POSTS_V1__.decks().filter(d => d.type === 'fieldwalk' && Math.abs(d.x - SPOT.x) < 120).sort((a, b) => a.y - b.y)[0]; return { u: [u.x, u.y], w: [w.x, w.y], cam: [camera.x, camera.y, camera.zoom] }; });
    const a = await at(page, ...s.u), b = await at(page, ...s.w), cdp = await page.context().newCDPSession(page), send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [] });
    await send('touchStart', a); for (let i = 1; i <= 8; i++) { await send('touchMove', [a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8]); await page.waitForTimeout(25); } await page.waitForTimeout(60); await send('touchMove', [b[0] + 1, b[1]]); await send('touchEnd');
    const r = await page.evaluate(() => ({ post: A.fortPost?.kind, chosen: selectedUnits.size, cam: [camera.x, camera.y, camera.zoom] }));
    expect(r.post).toBe('walk'); expect(r.chosen).toBe(20); expect(r.cam).toEqual(s.cam); expect(errors).toEqual([]);
  });
});
