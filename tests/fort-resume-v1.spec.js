const { test, expect } = require('@playwright/test');
// A peasant called away from an unfinished wall can be put back to it (fort-resume-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fort-resume', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__FORT_RESUME_V1__ && issueMove.fortResumeV1, null, { timeout: 60_000 });
  await page.evaluate(() => {
    for (const u of units) u.dead = true; window.F = __FIELDWORKS_V1__; window.X = 2850; window.Y = 2100; economies.france.wood = 5000; economies.france.iron = 500;
    window.tick = t => { for (let i = 0; i < t * 10; i++) __RTS_DEBUG__.tick(.1); }; window.w = [0, 1].map(i => createUnit('france', 'worker', X + i * 14, Y + 60));
    window.choose = us => { selectedUnits.clear(); us.forEach(u => selectedUnits.add(u)); selectedBuilding = null; actionSignature = ''; updateHud(true); };
    choose(w); F.buildWall({ x: X - 150, y: Y }, { x: X + 150, y: Y }, w); tick(3);
  });
  return errors;
}

for (const how of ['walk', 'gather']) test(`after another task (${how}) a tap on the unfinished wall puts them back to it, and they finish it`, async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(how => {
    if (how === 'walk') { issueMove(X, Y + 260); tick(9); } else { const tree = resources.filter(r => r.type === 'wood').sort((a, b) => Math.hypot(a.x - X, a.y - Y) - Math.hypot(b.x - X, b.y - Y))[0]; for (const u of w) { u.task = 'gather'; u.fieldworker = false; u.buildingTarget = null; u.resourceTarget = tree; u.preferredResourceType = 'wood'; } tick(2); }
    const away = w.every(u => u.task !== 'build'), left = F.works().filter(s => !s.complete), wood = economies.france.wood, s = left[left.length - 1]; choose(w); issueMove(s.x, s.y + 4);
    const back = w.every(u => u.task === 'build' && u.buildingTarget?.kind === 'fieldwork'), first = w.some(u => u.buildingTarget === s), paid = wood - economies.france.wood, said = statusEl.textContent; tick(100);
    return { away, left: left.length > 3, back, first, paid, said, done: F.works().every(s => s.complete), forgot: w.every(u => !u.preferredResourceType) };
  }, how);
  expect(r).toMatchObject({ away: true, left: true, back: true, first: true, paid: 0, done: true, forgot: true }); expect(r.said).toContain('2 boeren bouwen verder'); expect(errors).toEqual([]);
});

test('the button is there while works lie unfinished and hands are free; it works by command too', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const has = () => !!document.querySelector('[data-action="fieldwork-resume"]'), G = __COMMAND_GATEWAY_V1__, busy = has(); issueMove(X, Y + 260); tick(6); choose(w); const free = has();
    document.querySelector('[data-action="fieldwork-resume"]').click(); const back = w.every(u => u.task === 'build'); issueMove(X, Y + 260); tick(6);
    const by = G.dispatch({ v: G.version, seq: 9999, type: 'fieldwork', unitIds: w.map(u => u.id), buildingId: null, data: { tool: 'resume', ax: X, ay: Y, bx: X, by: Y } }), again = w.every(u => u.task === 'build');
    for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } tick(1); choose(w); return { busy, free, back, ok: by.ok, again, after: has() };
  });
  expect(r).toEqual({ busy: false, free: true, back: true, ok: true, again: true, after: false }); expect(errors).toEqual([]);
});
