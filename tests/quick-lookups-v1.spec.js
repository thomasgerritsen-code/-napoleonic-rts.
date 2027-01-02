const { test, expect } = require('@playwright/test');
// The quick answers about roads, ground and water are the same as going through everything.
for (const map of ['', '&kaart=bergpas']) test(`roads and ground are the same as by the long way ${map || 'on the open map'}`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html?view=iso&test=lookups' + map, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__RTS_DEBUG__?.tick && window.NRTS_ROAD_INDEX_V2 && window.__ROAD_ROUTE_V1__, null, { timeout: 60_000 });
  const r = await page.evaluate(() => {
    let seed = 41; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, out = { road: 0, wrong: 0, ground: 0, rough: 0 };
    const spots = []; for (let i = 0; i < 6000; i++) spots.push([rnd() * (WORLD.width + 200) - 100, rnd() * (WORLD.height + 200) - 100]);
    // Close to the edges of roads, woods and hills as well.
    for (const q of NRTS_ROAD_NETWORK_V7) for (const p of q.points) for (let k = 0; k < 6; k++) spots.push([p.x + (rnd() - .5) * q.width * 1.3, p.y + (rnd() - .5) * q.width * 1.3]);
    for (const w of TERRAIN_WOODS) spots.push([w.x, w.y], [w.x + w.w, w.y + w.h], [w.x - .01, w.y], [w.x + w.w + .01, w.y + w.h]);
    for (const h of TERRAIN_HILLS) spots.push([h.x - h.rx, h.y], [h.x, h.y + h.ry], [h.x + h.rx, h.y], [h.x, h.y - h.ry]);
    const long = (x, y) => { let best = null; for (const road of NRTS_ROAD_NETWORK_V7) for (let i = 1; i < road.points.length; i++) {
      const hit = closestPointOnSegmentV066(x, y, road.points[i - 1], road.points[i]); if (hit.distance > road.width / 2) continue;
      const score = hit.distance / Math.max(1, road.width / 2) - (ROAD_CLASS_PRIORITY_V066[road.roadClass] || 0) * .08; if (!best || score < best.score) best = { ...hit, road, segmentIndex: i - 1, score };
    } return best; };
    for (const [x, y] of spots) {
      const a = roadNetworkAtV066(x, y), b = long(x, y); if (b) out.road++;
      if (!a !== !b || a && (a.road !== b.road || a.segmentIndex !== b.segmentIndex || a.x !== b.x || a.y !== b.y || a.distance !== b.distance || a.score !== b.score)) out.wrong++;
      const rough = TERRAIN_WOODS.some(w => pointInRectV06(x, y, w)) || TERRAIN_HILLS.some(h => pointInEllipseV06(x, y, h)); if (rough) out.rough++;
      if (rough && plainGroundAtV066(x, y)) out.ground++;
    }
    return out;
  });
  expect(r.wrong).toBe(0); expect(r.ground).toBe(0); expect(r.road).toBeGreaterThan(100); expect(r.rough).toBeGreaterThan(20); expect(errors).toEqual([]);
});
