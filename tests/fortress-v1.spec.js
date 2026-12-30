const { test, expect } = require('@playwright/test');
const fs = require('fs');
// The complete bastioned fort (fortress-v1) and its pictures (fortress-art-v1).
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=fortress', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.__ISO_ASSETS_READY__ === true && window.__FORTRESS_V1__, null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.V = __FORTRESS_V1__; window.F = __FIELDWORKS_V1__; window.X = 4900; window.Y = 2350; window.tick = t => { for (let i = 0; i < t * 10; i++) __RTS_DEBUG__.tick(.1); };
    for (let i = resources.length - 1; i >= 0; i--) if (V.inward(resources[i].x - X, resources[i].y - Y) > -190) resources.splice(i, 1);
    economies.france.wood = economies.france.iron = 5000; Object.assign(economies.france, { stone: 0, planks: 3000, steel: 3000, leather: 3000, bread: 3000 }); v05PeaceMode = true;
  });
  return errors;
}

test('the pictures cover every piece of the plan', () => {
  const m = JSON.parse(fs.readFileSync('graphics-lab/assets/iso/fortress/fortress.json', 'utf8')), src = fs.readFileSync('src/systems/combat/fortress-v1.js', 'utf8'), py = fs.readFileSync('scripts/render-iso-fortress.py', 'utf8');
  // Both sides lay the fort by the same numbers.
  const js = src.match(/const A = (\d+), B = (\d+), G = (\d+), FL = (\d+), S = (\d+), FACE = \[([\d, ]+)\]/).slice(1), model = [...py.match(/^A, B, G, FL, S = (\d+), (\d+), (\d+), (\d+), (\d+)/m).slice(1), py.match(/^FACE = \(([\d, ]+)\)/m)[1]];
  expect(js).toEqual(model); expect(m.pieces).toBe(97);
  const has = kind => Array.from({ length: m.pieces }, (_, i) => i).filter(i => !m.parts[`${kind}:${i}`]);
  expect(has('front')).toEqual([]); expect(has('ruin')).toEqual([]);
  for (const kind of ['body', 'bank', 'worn']) expect(has(kind).length).toBeLessThan(3);
  for (const s of Object.values(m.sheets)) expect(fs.existsSync('graphics-lab/assets/iso/fortress/' + s)).toBe(true);
});

test('peasants raise it where there is room, and it becomes one closed fort with a gate', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const men = Array.from({ length: 12 }, (_, i) => createUnit('france', 'worker', X - 60 + i * 10, Y)), river = V.plan({ x: 200, y: 200 }, { x: 200, y: 200 }).problem;
    const wood = economies.france.wood, made = V.build({ x: X, y: Y }, men), again = V.plan({ x: X, y: Y }, { x: X, y: Y }).problem;
    const start = { paid: wood - economies.france.wood, pieces: made.length, building: made.every(s => !s.complete), decks: F.works().filter(s => s.type === 'fieldwalk').length };
    tick(40); const done = made.filter(s => s.complete).length; for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } tick(1);
    const ends = made.flatMap(s => F.ends(s)), closed = made.every(s => F.ends(s).every(e => ends.filter(q => Math.hypot(q.x - e.x, q.y - e.y) < 3).length === 2));
    return { river, again, start, done, closed, decks: F.works().filter(s => s.type === 'fieldwalk').length, platforms: __FORT_POSTS_V1__.platforms().length, gates: made.filter(s => s.type === 'fieldgate').length };
  });
  expect(r.river).toContain('rand'); expect(r.again).toContain('al een vesting'); expect(r.start).toEqual({ paid: 900, pieces: 97, building: true, decks: 0 });
  expect(r.done).toBeGreaterThan(0); expect(r).toMatchObject({ closed: true, decks: 78, platforms: 16, gates: 1 }); expect(errors).toEqual([]);
});

test('men stand high on the rampart, low in the ditch, and a breach brings it down', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const made = V.raise('france', X, Y, true), h = (dx, dy) => Math.round(V.heightAt(X + dx, Y + dy)); tick(.5);
    const out = { yard: h(0, 0), deck: h(500, 0), slope: h(430, 0), ditch: h(580, 0), glacis: h(655, 0), far: h(900, 0), road: h(0, 400), bastion: h(610, 480) };
    const east = made.filter(s => s.type === 'fieldwall' && s.x > X + 530 && Math.abs(s.y - Y) < 40); east.forEach(s => F.batter(s, 99999)); tick(.5);
    return { ...out, hit: east.length, breach: h(500, 0), decks: F.works().filter(s => s.type === 'fieldwalk').length, parts: [...new Set(__FORTRESS_ART_V1__.shown(V.forts()[0], east[0].slice, V.gate).concat(__FORTRESS_ART_V1__.shown(V.forts()[0], east[0].slice + 2, V.gate)).map(q => q.split(':')[0]))] };
  });
  expect(r).toMatchObject({ yard: 0, deck: 61, ditch: -28, far: 0, bastion: 61, hit: 2, decks: 76 }); expect(r.slope).toBeGreaterThan(10); expect(r.slope).toBeLessThan(50); expect(r.glacis).toBeGreaterThan(5); expect(r.road).toBeLessThan(3);
  expect(r.breach).toBeLessThan(26); expect(r.parts).toContain('ruin'); expect(errors).toEqual([]);
});

test('own troops go out by the gate, man the rampart, and walk round the houses', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    V.raise('france', X, Y, true); tick(.5);
    const way = __FORT_GATES_V1__.way('france', { x: X, y: Y + 60 }, { x: X, y: Y + 1100 }) || [], round = __FORT_GATES_V1__.way('france', { x: X, y: Y }, { x: X + 1100, y: Y });
    const reg = makeInfantryRegimentScenarioV062('france', X + 330, Y + 180, 20), ok = __FORT_POSTS_V1__.post(reg, X + 516, Y); tick(30);
    const men = regimentMembers(reg).filter(u => u.type === 'infantry'), up = men.filter(u => V.heightAt(u.x, u.y) > 50).length;
    const [hx, hy, hw, hh] = V.houses[0], u = createUnit('france', 'infantry', X + hx - 10, Y + hy); tick(6);
    return { straight: way.length, round: round && round.some(p => Math.abs(p.x - X) < 40 && p.y > Y + 400), ok, up, n: men.length, out: Math.abs(u.x - X - hx) >= hw || Math.abs(u.y - Y - hy) >= hh };
  });
  expect(r.round).toBe(true); expect(r.ok).toBe(true); expect(r.up).toBeGreaterThan(r.n * .8); expect(r.out).toBe(true); expect(errors).toEqual([]);
});

test('it is drawn between the men, and its button stands with the fieldworks', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(async () => {
    V.raise('france', X, Y, true); camera.x = X; camera.y = Y; camera.zoom = .8;
    for (let i = 0; i < 100 && !__FORTRESS_ART_V1__.ready(); i++) await new Promise(q => setTimeout(q, 100));
    const view = { at: (x, y, up) => [(x - X) * .8 + 700, (y - Y) * .4 + 400], scale: k => 22.5 * .8 / k, zoom: .8 }, parts = __FORTRESS_ART_V1__.parts(V.forts()[0], view, () => {}, V.gate, 1400, 800), ys = parts.map(p => p.y - Y);
    const w = createUnit('france', 'worker', X, Y); selectedUnits.add(w); renderDynamicActions(); await new Promise(q => setTimeout(q, 600));
    return { n: parts.length, behind: ys.filter(y => y < -380).length, before: ys.filter(y => y > 400).length, button: !!document.querySelector('[data-action="build-fortress"]') };
  });
  expect(r.n).toBeGreaterThan(200); expect(r.behind).toBeGreaterThan(20); expect(r.before).toBeGreaterThan(20); expect(r.button).toBe(true); expect(errors).toEqual([]);
});
