const { test, expect } = require('@playwright/test');
// Walls that close into a ring are one fort (fort-ring-v1), and look like one (fort-ring-art-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-ring', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_RING_V1__ && window.__ISO_ASSETS_READY__ === true, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) if (u.type !== 'worker' || u.side === 'britain') u.dead = true;
    window.F = __FIELDWORKS_V1__; window.R = __FORT_RING_V1__; window.X = 3700; window.Y = 2300; economies.france.wood = economies.france.iron = 9000;
    window.tick = t => { for (let i = 0; i < t * 10; i++) __RTS_DEBUG__.tick(.1); };
    window.finish = () => { for (const s of F.works()) if (!s.ruin) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } tick(1.2); };
    window.w = [createUnit('france', 'worker', X, Y - 40)]; window.of = t => F.works().filter(s => s.type === t);
    window.c = [[-150, -120], [150, -120], [150, 120], [-150, 120]].map(([x, y]) => ({ x: X + x, y: Y + y }));
    window.lay = (i, stakes) => F.buildWall(c[i], c[(i + 1) % 4], w, stakes);
  });
  return errors;
}

test('closing the ring heaps earth behind every wall, on the inside', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    for (let i = 0; i < 3; i++) lay(i); finish(); const before = [R.stats().closed, of('fieldwalk').length]; lay(3); tick(.6);
    const during = of('fieldwalk').length, sound = of('fieldwall').filter(s => s.complete).length; finish();
    const walls = of('fieldwall'), walks = of('fieldwalk'), closer = walks.every(d => { const s = walls.find(q => q.id === d.wall); return Math.hypot(d.x - X, d.y - Y) < Math.hypot(s.x - X, s.y - Y); });
    return { before, closed: R.stats().closed, during, sound, walls: walls.length, walks: walks.length, closer, up: __FORT_POSTS_V1__.heightAt(X, Y - 100) > 0, yard: __FORT_POSTS_V1__.heightAt(X, Y), text: statusEl.textContent, inside: [R.covers(X, Y), R.covers(X + 200, Y)] };
  });
  expect(r.before).toEqual([0, 0]); expect(r.closed).toBe(1); expect(r.during).toBe(r.sound); expect(r.walks).toBe(r.walls); expect(r).toMatchObject({ closer: true, up: true, yard: 0, inside: [true, false] });
  expect(r.text).toContain('één fort'); expect(errors).toEqual([]);
});

test('a gate keeps the ring closed; a breach takes its earth along and mending brings it back', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    for (let i = 0; i < 4; i++) lay(i); finish(); const all = of('fieldwalk').length;
    F.buildGate(X, Y + 120, w); finish(); const gate = [R.stats().closed, all - of('fieldwalk').length];
    const wall = of('fieldwall')[2]; F.batter(wall, 9999); tick(1.2); const hit = [R.stats().closed, of('fieldwalk').some(d => d.wall === wall.id)];
    wall.ruin = false; finish(); return { gate, hit, back: of('fieldwalk').some(d => d.wall === wall.id) };
  });
  expect(r).toEqual({ gate: [1, 2], hit: [1, false], back: true }); expect(errors).toEqual([]);
});

test('a regiment sent to one wall of a closed fort stands on that wall, not round the corner', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    for (let i = 0; i < 4; i++) lay(i); finish(); const m = []; for (let i = 0; i < 24; i++) m.push(createUnit('france', 'infantry', X - 40 + i % 12 * 12, Y + (i / 12 | 0) * 14)); m.push(createUnit('france', 'officer', X, Y + 40), createUnit('france', 'drummer', X + 14, Y + 40));
    const reg = createRegiment('france', m); selectedUnits.clear(); m.forEach(u => selectedUnits.add(u)); issueMove(X + 126, Y); tick(18);
    return { post: reg.fortPost?.kind, east: m.slice(0, 24).filter(u => u.x > X + 100 && __FORT_POSTS_V1__.deckAt(u.x, u.y)).length };
  });
  expect(r).toEqual({ post: 'walk', east: 24 }); expect(errors).toEqual([]);
});

test('stakes close a ring without earth; stone brings it', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    for (let i = 0; i < 4; i++) lay(i, true); finish(); const stakes = [R.stats().closed, of('fieldwalk').length];
    for (const s of of('fieldwall')) s.palisade = false; tick(1.2); return { stakes, stone: of('fieldwalk').length === of('fieldwall').length };
  });
  expect(r).toEqual({ stakes: [1, 0], stone: true }); expect(errors).toEqual([]);
});

test('its walls and its yard are drawn once and then kept', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { for (let i = 0; i < 4; i++) lay(i); finish(); F.buildGate(X, Y + 120, w); finish(); camera.x = X; camera.y = Y; camera.zoom = 1; });
  await page.waitForFunction(() => __FORT_RING_ART_V1__.ready() && __FORT_RING_ART_V1__.stats().sheets > 0 && __FORT_RING_ART_V1__.stats().walls > 20);
  await page.waitForTimeout(400); const a = await page.evaluate(() => __FORT_RING_ART_V1__.stats());
  await page.evaluate(() => { camera.zoom = 1.6; camera.x += 30; }); await page.waitForTimeout(400);
  expect(await page.evaluate(() => __FORT_RING_ART_V1__.stats())).toEqual(a); expect(errors).toEqual([]);
});
