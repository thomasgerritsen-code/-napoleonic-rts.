const { test, expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path');
// Of every cell only the box with the figure is drawn (iso-sprite-boxes.js). Nobody may lose a foot or a plume by it.
const DIR = 'graphics-lab/assets/sprites/iso/';
test('every figure in every sheet lies inside the box that is drawn', async ({ page }) => {
  test.setTimeout(240_000);
  const names = fs.readdirSync(path.join(__dirname, '..', DIR)).filter(f => f.endsWith('_atlas.json'));
  await page.goto('/index.html');
  await page.addScriptTag({ url: '/src/systems/rendering/iso-sprite-boxes.js' });
  let outside = [], frames = 0, share = 0;
  for (let i = 0; i < names.length; i += 12) {
    const r = await page.evaluate(async ({ dir, names }) => {
      const out = []; let frames = 0, share = 0;
      for (const name of names) {
        const sheet = await (await fetch('/' + dir + name)).json(), kind = /_iso_(.+)_atlas\.json$/.exec(name)[1], half = sheet.meta.half;
        const im = new Image(); im.src = '/' + dir + (half ? half.image : sheet.meta.image); await im.decode();
        const s = half ? half.scale : 1, c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0);
        // What is drawn is taken away; what is left over was missed.
        for (const [motion, list] of Object.entries(sheet.animations)) for (const n of list) {
          const f = sheet.frames[n].frame, b = window.__ISO_SPRITE_BOXES__[kind]?.[motion]; frames++;
          if (!b) { out.push(`${name} ${motion}: no box`); continue; }
          share += b[2] * b[3] / (f.w * f.h); g.clearRect((f.x + b[0]) * s, (f.y + b[1]) * s, b[2] * s, b[3] * s);
        }
        const d = g.getImageData(0, 0, c.width, c.height).data; let left = 0;
        for (let k = 3; k < d.length; k += 4) if (d[k] > 12) left++;
        if (left) out.push(`${name}: ${left} pixels outside`);
      }
      return { out, frames, share };
    }, { dir: DIR, names: names.slice(i, i + 12) });
    outside = outside.concat(r.out); frames += r.frames; share += r.share;
  }
  console.log('SPRITE_BOXES', names.length, 'sheets', frames, 'figures, drawn part of a cell', (share / frames).toFixed(2));
  expect(outside).toEqual([]); expect(share / frames).toBeLessThan(.45);
});
