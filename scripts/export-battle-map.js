#!/usr/bin/env node
'use strict';
// Read a map of src/maps/battle-maps.js back from the running game, as the painting of the ground
// needs it (gamemap.json): the roads, the smoothed river, and the houses where the game puts them.
//   PW_CHROMIUM=/opt/pw-browsers/chromium node scripts/export-battle-map.js bergpas http://127.0.0.1:4191
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
(async () => {
  const [id, base] = process.argv.slice(2);
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), page = await browser.newPage();
  await page.goto(`${base}/play.html?view=iso&test=export&kaart=${id}`); await page.waitForFunction(() => window.__OPEN_MAP_V1__ && document.readyState === 'complete');
  const data = await page.evaluate(() => {
    const pt = p => [Math.round(p.x), Math.round(p.y)], M = window.__BATTLE_MAP__;
    const lakes = window.__LAKES_V1__ ? { lakes: window.__LAKES_V1__.lakes.map(({ name, shore }) => ({ name, shore })) } : {};
    if (!M) return lakes;      // the first map: only its lakes come from here
    const villages = window.VILLAGE_SCENERY_V4;
    return { map: M.id, rocky: !!M.rocky, ...(M.seed ? { seed: M.seed } : {}), world: { w: WORLD.width, h: WORLD.height },
      roads: NRTS_ROAD_NETWORK_V7.map(r => ({ cls: r.roadClass, width: r.width, points: r.points.map(pt) })),
      ...lakes, ...(window.__SEA_V1__ ? { sea: { islands: window.__SEA_V1__.islands } } : {}),
      river: { width: RIVER_VISUAL_WIDTH_V067, points: RIVER_SMOOTH_POINTS_V296.map(pt) },
      bridges: window.__SEA_V1__ ? [] : WATER_CROSSINGS_V067.map(({ id, material, x, y, angle, length, width }) => ({ id, material, x, y, angle, length, width })),
      woods: TERRAIN_WOODS, hills: TERRAIN_HILLS,
      houses: villages.flatMap(v => v.houses.map(h => ({ kind: h.kind, x: h.x, y: h.y, w: h.w, h: h.h, angle: h.angle, ax: h.accessX ?? h.ax ?? null, ay: h.accessY ?? h.ay ?? null }))),
      villages: villages.map(v => ({ name: v.name, x: v.x, y: v.y, archetype: v.archetype })), sample: villages[0].houses[0] };
  });
  if (!data.map) {
    if (id !== 'rivierdal') throw Error('no such map');
    const file = path.join(__dirname, '..', 'graphics-lab/assets/iso/game/gamemap.json'); fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...data }) + '\n'); console.log(data.lakes.length, 'lakes'); await browser.close(); return;
  }
  console.log(data.villages.length, 'villages', data.houses.length, 'houses', Object.keys(data.sample).join(' ')); delete data.sample;
  const dir = path.join(__dirname, '..', 'graphics-lab/assets/iso/maps', id); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'gamemap.json'), JSON.stringify(data) + '\n'); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
