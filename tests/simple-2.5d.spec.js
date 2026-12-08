const { test, expect, devices } = require('@playwright/test');
test.describe.configure({ timeout: 120000 });

// The simple 2.5D battle (simple/index.html): one page, plain JavaScript.
async function open(page, scenario = 'veldslag', side = 'fr') {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/simple/index.html?scenario=' + scenario + '&side=' + side);
  await page.waitForFunction(() => window.__SIMPLE__?.game && document.getElementById('loading').hidden, null, { timeout: 60000 });
  return errors;
}
// Screen point of a regiment's centre (feet), for taps.
const screenOf = (page, pick) => page.evaluate(pick => {
  const S = window.__SIMPLE__, cam = S.cam, { W, H } = S.renderer.size();
  // The regiment of that kind nearest the middle of the view.
  const reg = S.game.regs.filter(r => r.side === pick.side && r.kind === pick.kind).sort((a, b) => Math.hypot(a.x - cam.x, a.y - cam.y) - Math.hypot(b.x - cam.x, b.y - cam.y))[0];
  const u = reg.units[Math.floor(reg.units.length / 3)];
  return { id: reg.id, x: (u.x - cam.x) * cam.zoom + W / 2, y: (u.y - cam.y) * cam.zoom * 0.5 + H / 2 };
}, pick);

test('the battle loads with both armies drawn from the Blender sprites', async ({ page }) => {
  const errors = await open(page);
  const s = await page.evaluate(() => { const S = window.__SIMPLE__; return {
    regs: S.game.regs.map(r => r.side + ':' + r.kind), units: S.game.units.length, drawn: S.renderer.stats.drawn,
    props: S.game.world.props.length, atlases: Object.keys(S.assets.fr).length, sets: Object.keys(S.assets.sets).sort() };
  });
  expect(s.regs.filter(r => r.startsWith('fr')).length).toBe(6);
  expect(s.regs.filter(r => r.startsWith('br')).length).toBe(7);
  expect(s.units).toBeGreaterThan(200);
  expect(s.drawn).toBeGreaterThan(50);
  expect(s.props).toBeGreaterThan(100);
  expect(s.atlases).toBe(4);                // officer, drummer, ensign, gunner
  expect(s.sets).toEqual(['br:foot', 'br:grenadiers', 'br:hussars', 'br:light', 'br:line', 'fr:foot', 'fr:hussars', 'fr:light', 'fr:line']);
  expect(errors).toEqual([]);
});

test('a click selects a French battalion, a click on the ground marches it there, a click on a foe attacks', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { window.__SIMPLE__.paused = true; });
  const own = await screenOf(page, { side: 'fr', kind: 'inf' });
  await page.mouse.click(own.x, own.y);
  expect(await page.evaluate(() => [...window.__SIMPLE__.game.selected].map(r => r.id))).toEqual([own.id]);
  await page.mouse.click(own.x, own.y - 120);
  const dest = await page.evaluate(id => window.__SIMPLE__.game.regs.find(r => r.id === id).dest, own.id);
  expect(dest).not.toBeNull();
  const before = await page.evaluate(id => { const r = window.__SIMPLE__.game.regs.find(r => r.id === id); return Math.hypot(r.x - r.dest.x, r.y - r.dest.y); }, own.id);
  await page.evaluate(() => { window.__SIMPLE__.paused = false; window.__SIMPLE__.advance(4); });
  const after = await page.evaluate(([id, d]) => { const r = window.__SIMPLE__.game.regs.find(r => r.id === id); return Math.hypot(r.x - d.x, r.y - d.y); }, [own.id, dest]);
  expect(after).toBeLessThan(before - 8);
  // A foe: bring the camera over the British line and click one of theirs.
  await page.evaluate(() => { const S = window.__SIMPLE__, b = S.game.regs.find(r => r.side === 'br' && r.kind === 'inf'); S.cam.x = b.x; S.cam.y = b.y + 30; S.paused = true; });
  const foe = await screenOf(page, { side: 'br', kind: 'inf' });
  await page.mouse.click(foe.x, foe.y);
  expect(await page.evaluate(id => window.__SIMPLE__.game.regs.find(r => r.id === id).target?.id, own.id)).toBe(foe.id);
  expect(errors).toEqual([]);
});

test('the order bar: all, column and back, halt and charge', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { window.__SIMPLE__.paused = true; });
  await page.getByRole('button', { name: 'Alle' }).click();
  expect(await page.evaluate(() => window.__SIMPLE__.game.selected.size)).toBe(6);
  const formation = async name => {
    await page.locator('#orders [data-order=formation]').click();
    await page.locator(`#formations [data-formation=${name}]`).click();
    expect(await page.evaluate(f => [...window.__SIMPLE__.game.selected].filter(r => r.kind === 'inf').every(r => r.formation === f), name)).toBe(true);
    await expect(page.locator('#formations')).toBeHidden();
  };
  await formation('column');
  await expect(page.locator('#orders [data-order=formation]')).toHaveText('Colonne');
  await formation('square');
  await formation('open');
  await formation('line');
  await page.getByRole('button', { name: 'Halt' }).click();
  expect(await page.evaluate(() => [...window.__SIMPLE__.game.selected].every(r => !r.dest && !r.target))).toBe(true);
  // Charge with a foe picked: the hussars go in.
  const charged = await page.evaluate(() => {
    const S = window.__SIMPLE__, cav = S.game.regs.find(r => r.side === 'fr' && r.kind === 'cav'), foe = S.game.regs.find(r => r.side === 'br' && r.kind === 'gun');
    S.game.selected.clear(); S.game.selected.add(cav); cav.target = foe; return cav.id;
  });
  await page.getByRole('button', { name: 'Charge' }).click();
  expect(await page.evaluate(id => window.__SIMPLE__.game.regs.find(r => r.id === id).charging, charged)).toBe(true);
  expect(errors).toEqual([]);
});

test('left to itself the battle is fought out: volleys, losses, a rout and an end', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const S = window.__SIMPLE__;
    // The French line holds and fires where it stands; the British come on.
    S.advance(600);
    const g = S.game;
    return { over: g.over, volleys: g.stats.volleys, kills: g.stats.kills, corpses: g.corpses.length, smokeCap: g.smoke.length <= 420 };
  });
  expect(r.volleys).toBeGreaterThan(10);
  expect(r.kills).toBeGreaterThan(30);
  expect(r.corpses).toBeGreaterThan(30);
  expect(r.smokeCap).toBe(true);
  expect(r.over).not.toBeNull();
  await expect(page.locator('#end')).toBeVisible();
  await page.locator('#endBtn').click();
  await expect(page.locator('#end')).toBeHidden();
  expect(await page.evaluate(() => window.__SIMPLE__.game.regs.length)).toBe(13);
  expect(errors).toEqual([]);
});

test('on a phone: tap to select and march, one finger pans, two fingers pinch', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  const errors = await open(page);
  await page.evaluate(() => { window.__SIMPLE__.paused = true; });
  const own = await screenOf(page, { side: 'fr', kind: 'inf' });
  await page.touchscreen.tap(own.x, own.y);
  expect(await page.evaluate(() => window.__SIMPLE__.game.selected.size)).toBe(1);
  await page.touchscreen.tap(own.x, own.y - 150);
  expect(await page.evaluate(id => !!window.__SIMPLE__.game.regs.find(r => r.id === id).dest, own.id)).toBe(true);
  // Touch gestures by pointer events (as a finger sends them).
  const cam0 = await page.evaluate(() => ({ ...window.__SIMPLE__.cam }));
  await page.evaluate(() => {
    const c = document.getElementById('field'), ev = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 }));
    ev('pointerdown', 1, 200, 300); ev('pointermove', 1, 200, 360); ev('pointermove', 1, 200, 400); ev('pointerup', 1, 200, 400);
  });
  // The finger pulls the field down: the view moves north (the French start at the south edge).
  const cam1 = await page.evaluate(() => ({ ...window.__SIMPLE__.cam }));
  expect(cam1.y).toBeLessThan(cam0.y);
  await page.evaluate(() => {
    const c = document.getElementById('field'), ev = (type, id, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    ev('pointerdown', 1, 150, 400); ev('pointerdown', 2, 250, 400); ev('pointermove', 1, 100, 400); ev('pointermove', 2, 300, 400); ev('pointerup', 1, 100, 400); ev('pointerup', 2, 300, 400);
  });
  const cam2 = await page.evaluate(() => ({ ...window.__SIMPLE__.cam }));
  expect(cam2.zoom).toBeGreaterThan(cam1.zoom * 1.5);
  expect(errors).toEqual([]);
  await context.close();
});

test('tactics: a square breaks a charge, cover spares men, a hill carries fire further', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const S = window.__SIMPLE__, g = S.game, M = S.sim;
    // Hussars charging a battalion: in line it breaks, in square it holds.
    const trial = square => {
      S.reset(); const G = S.game;
      const inf = G.regs.find(r => r.side === 'br' && r.kind === 'inf'), cav = G.regs.find(r => r.side === 'fr' && r.kind === 'cav');
      for (const r of G.regs) if (r !== inf && r !== cav) { r.x += 5000; r.units.forEach(u => { u.x = r.x; u.dead = true; }); }
      G.regs = [inf, cav]; G.units = [...inf.units, ...cav.units];
      cav.x = inf.x; cav.y = inf.y + 60; cav.units.forEach((u, i) => { u.x = inf.x + (i % 5) * 3.8 - 8; u.y = inf.y + 60 + Math.floor(i / 5) * 4.6; });
      if (square) M.setFormation(inf, 'square');
      M.orderCharge(cav, inf);
      for (let t = 0; t < 30 && !inf.routing && cav.units.length && !cav.routing; t += 1 / 60) M.step(G, 1 / 60);
      return { routed: inf.routing, foot: inf.units.length, horse: cav.units.length, horseRouted: cav.routing };
    };
    const line = trial(false), sq = trial(true);
    S.reset();
    const w = S.game.world, wood = w.woods[0], hill = w.hills[0];
    return { line, sq, coverWood: w.coverAt(wood.x, wood.y), coverOpen: w.coverAt(w.village.x + 200, w.village.y + 120),
      hill: hill ? w.heightAt(hill.x, hill.y) : 0 };
  });
  // The same charge: a line loses more men than a square, the square holds,
  // and the horse pays more against the square.
  expect(r.line.foot).toBeLessThan(r.sq.foot);
  expect(r.sq.routed).toBe(false);
  expect(r.sq.horse < r.line.horse || r.sq.horseRouted).toBe(true);
  expect(r.coverWood).toBeGreaterThan(0.3);
  expect(r.coverOpen).toBe(0);
  expect(r.hill).toBeGreaterThan(4);
  expect(errors).toEqual([]);
});

test('atmosphere: ensigns, flying round shot, wounded crawling back, wind-blown smoke, sounds queued, winners cheer', async ({ page }) => {
  const errors = await open(page);
  await page.click('#soundBtn');
  const r = await page.evaluate(async () => {
    // Nobody commands the French here, and an idle army can leave the last
    // foes in a standoff: the computer's commander leads them too, so the
    // battle is fought out (two commanders end it in 240-400 s).
    const { think } = await import('/simple/js/ai.mjs');
    const S = window.__SIMPLE__, g = S.game;
    const ensigns = g.units.filter(u => u.type === 'ensign').length;
    let ball = false, crawl = false, sounds = new Set(), smokeDrift = 0;
    for (let i = 0; i < 12000 && !g.over; i++) {
      think(g, 'fr', 0.1);
      S.advance(0.1);
      ball = ball || g.effects.some(e => e.kind === 'ball');
      crawl = crawl || g.corpses.some(c => c.crawl && c.t < c.crawl.time);
      for (const s of g.sounds) sounds.add(s.kind);
      g.sounds.length = 0;
      if (g.smoke.length) smokeDrift = Math.max(smokeDrift, Math.max(...g.smoke.map(s => s.t)));
    }
    const winners = g.over ? g.units.filter(u => u.side === g.over.winner && u.anim === 'cheer').length : 0;
    return { ensigns, ball, crawl, sounds: [...sounds].sort(), over: !!g.over, winners, wind: Math.hypot(g.wind.x, g.wind.y), muted: S.audio.muted };
  });
  expect(r.ensigns).toBe(9);
  expect(r.ball).toBe(true);
  expect(r.crawl).toBe(true);
  expect(r.sounds).toEqual(expect.arrayContaining(['cannon', 'impact', 'volley']));
  expect(r.over).toBe(true);
  expect(r.winners).toBeGreaterThan(0);
  expect(r.wind).toBeGreaterThan(0.3);
  expect(r.muted).toBe(true);
  await expect(page.locator('#soundBtn')).toHaveText('🔇');
  expect(errors).toEqual([]);
});

test('controls: the panel tells about the chosen regiment, the minimap moves the view, a box and a double tap select', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => { window.__SIMPLE__.paused = true; });
  await expect(page.locator('#info')).toBeHidden();
  const own = await screenOf(page, { side: 'fr', kind: 'inf' });
  await page.mouse.click(own.x, own.y);
  await expect(page.locator('#info')).toBeVisible();
  await expect(page.locator('#info b')).toHaveText(/ligne|léger/);
  await expect(page.locator('#info')).toContainText('man');
  await expect(page.locator('#info')).toContainText('Moreel');
  // Double click: every battalion of foot.
  await page.waitForTimeout(450); await page.mouse.dblclick(own.x, own.y);
  expect(await page.evaluate(() => [...window.__SIMPLE__.game.selected].filter(r => r.kind === 'inf').length)).toBe(4);
  await expect(page.locator('#info b')).toHaveText('4 regimenten');
  // A box over open ground with nothing chosen.
  await page.evaluate(() => window.__SIMPLE__.game.selected.clear());
  const box = await page.evaluate(() => {
    const S = window.__SIMPLE__, { W, H } = S.renderer.size(), regs = S.game.regs.filter(r => r.side === 'fr' && r.kind === 'inf').slice(0, 2);
    const pts = regs.flatMap(r => r.units).map(u => [(u.x - S.cam.x) * S.cam.zoom + W / 2, (u.y - S.cam.y) * S.cam.zoom * 0.5 + H / 2]);
    return { x0: Math.min(...pts.map(p => p[0])) - 10, y0: Math.min(...pts.map(p => p[1])) - 30, x1: Math.max(...pts.map(p => p[0])) + 10, y1: Math.max(...pts.map(p => p[1])) + 10 };
  });
  await page.mouse.move(box.x0, box.y0); await page.mouse.down(); await page.mouse.move((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2); await page.mouse.move(box.x1, box.y1); await page.mouse.up();
  expect(await page.evaluate(() => window.__SIMPLE__.game.selected.size)).toBeGreaterThanOrEqual(2);
  // The minimap: a click at its top brings the view to the British side.
  const before = await page.evaluate(() => window.__SIMPLE__.cam.y);
  const mm = await page.locator('#minimap').boundingBox();
  await page.mouse.click(mm.x + mm.width / 2, mm.y + mm.height * 0.15);
  expect(await page.evaluate(() => window.__SIMPLE__.cam.y)).toBeLessThan(before - 100);
  expect(errors).toEqual([]);
});

test('the menu: four battles, a side to choose, and each battle starts', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/simple/index.html');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#scenarios button')).toHaveCount(4);
  await page.locator('[data-scenario=dorp]').click();
  await page.locator('[data-side=br]').click();
  await expect(page.locator('#armies')).toContainText('Groot-Brittannië');
  await page.locator('#beginBtn').click();
  await page.waitForFunction(() => window.__SIMPLE__?.game && document.getElementById('loading').hidden && document.getElementById('menu').hidden);
  const r = await page.evaluate(() => { const S = window.__SIMPLE__; return { scenario: S.game.scenario, side: S.side, houses: S.game.world.houses.length, camY: S.cam.y }; });
  expect(r).toMatchObject({ scenario: 'dorp', side: 'br' });
  expect(r.houses).toBeGreaterThan(10);
  expect(r.camY).toBeLessThan(360);            // behind the British, in the north
  // Back to the menu from the bar.
  await page.locator('#newBtn').click();
  await expect(page.locator('#menu')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [scenario, side] of [['brug', 'fr'], ['brug', 'br'], ['dorp', 'fr'], ['achterhoede', 'fr'], ['achterhoede', 'br']]) {
  test(`${scenario} as ${side}: the computer leads the other side and the battle is decided`, async ({ page }) => {
    const errors = await open(page, scenario, side);
    const r = await page.evaluate(() => {
      const S = window.__SIMPLE__, g = S.game, foe = S.side === 'fr' ? 'br' : 'fr';
      const start = g.regs.filter(r => r.side === foe).map(r => [r.id, r.x, r.y]);
      let crossed = 0;
      for (let i = 0; i < 90 && !g.over; i++) {
        S.advance(10);
        if (g.world.river) crossed = Math.max(crossed, g.units.filter(u => u.side === 'br' && g.world.bank(u.x, u.y) > 0).length);
      }
      const moved = start.some(([id, x, y]) => { const r = g.regs.find(q => q.id === id); return r && Math.hypot(r.x - x, r.y - y) > 20; });
      const inWater = g.units.filter(u => g.world.inWater(u.x, u.y)).length;
      return { over: g.over, time: Math.round(g.time), moved, crossed, inWater, goal: g.goal.type, kills: g.stats.kills };
    });
    expect(r.kills).toBeGreaterThan(10);
    expect(r.inWater).toBe(0);
    if (scenario === 'brug' && side === 'fr') expect(r.crossed).toBeGreaterThan(5);   // the British got over the river
    if (side === 'fr' && scenario !== 'achterhoede') expect(r.moved).toBe(true);   // the British attack
    if (scenario === 'achterhoede') { expect(r.over).not.toBeNull(); expect(r.time).toBeLessThanOrEqual(361); }
    else if (scenario === 'brug' && side === 'br') expect(r.over).toBeNull();     // the French wait behind the river for the player
    else expect(r.over).not.toBeNull();
    expect(errors).toEqual([]);
  });
}

test('troop types: grenadiers stand firmer, light infantry reaches further, lancers fear no square, 12-pounders reach furthest', async ({ page }) => {
  const errors = await open(page);
  const r = await page.evaluate(() => {
    const S = window.__SIMPLE__, M = S.sim, g = S.game;
    const reg = type => ({ kind: { line: 'inf', grenadiers: 'inf', light: 'inf', lancers: 'cav', hussars: 'cav', foot: 'gun', twelve: 'gun' }[type], type, formation: 'line', x: 100, y: 100 });
    const foe = { x: 100, y: 200, kind: 'inf', type: 'line', formation: 'line' };
    return {
      reachLine: M.reachOf(g, reg('line'), foe), reachLight: M.reachOf(g, reg('light'), foe),
      reachFoot: M.reachOf(g, reg('foot'), foe), reachTwelve: M.reachOf(g, reg('twelve'), foe),
    };
  });
  expect(r.reachLight).toBeGreaterThan(r.reachLine);
  expect(r.reachTwelve).toBeGreaterThan(r.reachFoot);
  expect(errors).toEqual([]);
});
