// The snow of a building lies on the building, not on a square of ground round it
// (scripts/render-iso-snow.py), and the grass seen from close by is a full sward (field-marks-v1).
const { test, expect } = require('@playwright/test');

test('no snow picture covers ground that the art leaves open', async ({ page }) => {
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  const out = await page.evaluate(async () => {
    const A = '/graphics-lab/assets/iso/', wide = []; let seen = 0;
    const picture = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
    for (const dir of ['props', 'trades', 'nations']) {
      const { props } = await (await fetch(A + dir + '/props.json')).json();
      for (const [kind, m] of Object.entries(props)) {
        if (!/^(townhall|store|mine|foundry|lumbercamp|woodyard|barracks|sawmill|hospital)_/.test(kind)) continue;
        const [snow, art] = await Promise.all([picture(A + 'snow/' + kind + '.webp'), picture(A + dir + '/' + m.image)]); if (!snow || !art) continue;
        const w = snow.width, h = snow.height, alpha = i => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
        const s = alpha(snow), a = alpha(art); let beside = 0; for (let i = 3; i < s.length; i += 4) if (s[i] > 60 && a[i] < 20) beside++;
        seen++; if (beside / (w * h) > .01) wide.push([kind, +(beside / (w * h)).toFixed(3)]);
      }
    }
    return { seen, wide };
  });
  expect(out.seen).toBeGreaterThan(40);
  expect(out.wide).toEqual([]);
});

test('the grass close by is a full sward and quickly made', async ({ page }) => {
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  const out = await page.evaluate(async () => {
    const own = {}; new Function('window', 'globalThis', await (await fetch('/src/systems/rendering/field-marks-v1.js')).text()).call(own, own, own);
    const N = 512, full = document.createElement('canvas'); full.width = full.height = N; const f = full.getContext('2d'); f.fillStyle = '#fff'; f.fillRect(0, 0, N, N);
    const none = document.createElement('canvas'); none.width = none.height = N;
    const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }), t = performance.now();
    own.__FIELD_MARKS_V1__.grain(g, 0, 0, 1, N, N, 1, [full, none], s => s.drawImage(full, 0, 0), 1, { x: 0, y: 0, w: N, h: N });
    const d = g.getImageData(0, 0, N, N).data, ms = performance.now() - t; let cover = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 12) cover++;
    return { ms, cover: cover / N / N };
  });
  expect(out.cover).toBeGreaterThan(.3);
  expect(out.ms).toBeLessThan(1500);
});

test('the grass keeps its size when the camera comes closer', async ({ page }) => {
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  const size = await page.evaluate(async () => {
    const own = {}; new Function('window', 'globalThis', await (await fetch('/src/systems/rendering/field-marks-v1.js')).text()).call(own, own, own);
    const full = document.createElement('canvas'); full.width = full.height = 64; const g = document.createElement('canvas').getContext('2d'), out = [], real = CanvasPattern.prototype.setTransform;
    CanvasPattern.prototype.setTransform = function (m) { out.push(m.a); return real.call(this, m); };
    for (const zoom of [.7, 1, 1.5, 2]) own.__FIELD_MARKS_V1__.grain(g, 0, 0, zoom, 64, 64, 1, [full], () => {}, 1, { x: 0, y: 0, w: 64, h: 64 });
    CanvasPattern.prototype.setTransform = real; return out;
  });
  expect(size[1]).toBeGreaterThan(size[0]); expect(size[2]).toBe(size[3]); expect(size[3]).toBeLessThan(.9);
});
