const { test, expect, devices } = require('@playwright/test');
test.describe.configure({ timeout: 150000 });

test('the start screen offers the lesson first, and it stands out for who never played', async ({ page }) => {
  await page.goto('/?view=iso'); const card = page.locator('#startLearn'); await expect(card).toBeVisible(); await expect(card).toHaveClass(/first/);
  expect(new URL(await card.getAttribute('href')).searchParams.get('leer')).toBe('1');
  expect((await card.boundingBox()).y).toBeLessThan((await page.locator('#startSingleplayer').boundingBox()).y);
  await page.evaluate(() => localStorage.setItem('nrts-geleerd', '1')); await page.reload(); await expect(card).not.toHaveClass(/first/);
});

// The whole lesson with a finger on a phone and with the mouse on a computer. The clock is the test's.
for (const [name, device] of [['a phone', devices['iPhone 13 landscape']], ['a computer', { viewport: { width: 1366, height: 768 } }]]) test(`the lesson is learned by doing, on ${name}`, async ({ browser }) => {
  const context = await browser.newContext(device), page = await context.newPage(), errors = [], phone = !!device.hasTouch; page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(15000);
  await page.goto('/play.html?view=iso&mode=singleplayer&licht=1&test=leer&leer=1');
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__TUTORIAL_V1__);
  const title = page.locator('#lesson h2'), press = q => phone ? page.locator(q).tap() : page.locator(q).click(), at = (p, o) => phone ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y, o);
  const free = p => page.evaluate(([x, y]) => document.elementFromPoint(x, y) === canvas, [p.x, p.y]);
  const flag = () => page.evaluate(() => { const f = __TUTORIAL_V1__.state().flag, s = worldToScreen(f.x, f.y); return { x: s.x, y: s.y }; });
  const man = who => page.evaluate(who => { const men = regimentMembers(getRegiment(__TUTORIAL_V1__.state()[who])).filter(u => !u.dead), c = centroid(men), u = men.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0], s = worldToScreen(u.x, u.y); return { x: s.x, y: s.y - 4 }; }, who);
  const run = async (step, seconds) => { for (let i = 0; i < seconds && await page.evaluate(s => __TUTORIAL_V1__.state().step === s && !__TUTORIAL_V1__.state().waiting, step); i += 2) { await page.evaluate(() => __RTS_DEBUG__.tick(2)); await page.waitForTimeout(210); } };

  await expect(title).toHaveText('Kijk rond'); await page.evaluate(() => { camera.x += 400; clampCamera(); });
  await expect(title).toHaveText('Dichterbij en verder weg'); await page.evaluate(() => { camera.zoom *= 1.4; clampCamera(); });
  await expect(title).toHaveText('Boeren aan het werk');
  if (phone) { await expect(page.locator('[data-go="boeren"]')).toHaveClass(/lesson-glow/); await press('[data-go="boeren"]'); await press('[data-phone-page="work"]'); } else { await press('#idleWorkers'); await press('#householdPanel [data-do="employ"]'); }
  await expect(title).toHaveText('Bouw een woning'); await expect(page.locator('#householdPanel')).toBeHidden();
  if (phone) await press('[data-go="bouwen"]'); else await page.evaluate(() => { selectedUnits.add(units.find(u => u.side === 'france' && u.type === 'worker')); updateHud(true); });
  await press('[data-action="build-house"]'); await expect(page.locator('#lesson-mark')).toBeVisible(); await page.waitForTimeout(300);
  let p = await flag(); expect(await free(p)).toBe(true); await at(p); if (phone) await page.locator('#buildGhostBar .go').tap();
  await expect(title).toHaveText('Kies je regiment'); await page.waitForTimeout(100);
  p = await man('mine'); expect(await free(p)).toBe(true); await at(p);
  await expect(title).toHaveText('Mars!'); await page.waitForTimeout(100);
  p = await flag(); expect(await free(p)).toBe(true); await at(p, { button: 'right' }); await run(5, 80);
  await expect(title).toHaveText('Een andere opstelling'); if (phone) await press('[data-phone-page="formatie"]'); await press('[data-formation="square"]');
  await expect(title).toHaveText('Terug in linie'); await press('[data-formation="line"]');
  await expect(title).toHaveText('Val aan'); await page.waitForTimeout(100);
  p = await man('foe'); expect(await free(p)).toBe(true); await at(p, { button: 'right' }); await run(8, 120);
  await expect(title).toHaveText('Je kunt spelen!');
  expect(await page.evaluate(() => [gameOver, regimentMembers(getRegiment(__TUTORIAL_V1__.state().mine)).filter(u => !u.dead).length > 18])).toEqual([false, true]);
  await press('#lesson [data-do="play"]'); await expect.poll(() => new URL(page.url()).searchParams.has('leer')).toBe(false); expect(new URL(page.url()).searchParams.get('vijand')).toBe('rustig');
  expect(errors).toEqual([]); await context.close();
});

test('every step can be skipped', async ({ page }) => {
  await page.goto('/play.html?view=iso&mode=singleplayer&licht=1&test=leer&leer=1'); await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true && window.__TUTORIAL_V1__);
  for (let i = 0; i < 9; i++) await page.locator('#lesson [data-do="skip"]').click();
  await expect(page.locator('#lesson h2')).toHaveText('Je kunt spelen!'); await page.locator('#lesson [data-do="skip"]').click(); await expect(page.locator('#lesson')).toHaveCount(0);
});
