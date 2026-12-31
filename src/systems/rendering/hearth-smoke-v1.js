'use strict';
// Smoke from the chimneys of the houses people live and work in. The plume is painted once: a loop of
// FRAMES pictures side by side, wood smoke above and coal smoke (foundry, smithy) below. A chimney then costs
// one picture a frame, whatever the plume looks like, so light mode has it too. Drawing only.
(function installHearthSmoke(root) {
  if (root.__NRTS_SERVER__ || root.__HEARTH_SMOKE_V1__) return;
  const FRAMES = 32, W = 64, H = 96, PUFFS = 14, FPS = 20, FOOT = { x: W / 2, y: H - 5 }, MAX = 24;
  // The chimney tops in the pictures of the buildings (0..1 of width and height; iso/props and iso/trades).
  const TOPS = { townhall_fr: [[.257, .235], [.524, .13]], townhall_br: [[.30, .12], [.565, .23]], cottage: [[.277, .05]], farmhouse: [[.55, .045]],
    barracks_fr: [[.235, .155], [.576, .02]], barracks_br: [[.254, .02], [.595, .155]], foundry_fr: [[.609, .02]], foundry_br: [[.643, .02]], smithy: [[.49, .03]] };
  const COAL = new Set(['fr', 'br', 'pr', 'at', 'ru', 'ot'].map(p => 'foundry_' + p).concat('smithy'));
  let sheet = null, lean = 0, painted = -99, n = 0; const list = [], stats = { plumes: 0, paints: 0 };
  function blob(rgb) {
    const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d');
    for (const [x, y, r, a] of [[20, 26, 20, .6], [29, 21, 18, .5], [27, 31, 17, .45]]) {
      const s = g.createRadialGradient(x, y, 1, x, y, r); s.addColorStop(0, `rgba(${rgb},${a})`); s.addColorStop(.55, `rgba(${rgb},${a * .45})`); s.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = s; g.fillRect(0, 0, 48, 48);
    }
    return c;
  }
  function paint(wind) {
    sheet ||= document.createElement('canvas'); sheet.width = W * FRAMES; sheet.height = H * 2; const g = sheet.getContext('2d'); lean = wind; stats.paints++;
    [['232,230,222', .8], ['138,132,127', 1]].forEach(([rgb, strong], row) => {
      const puff = blob(rgb);
      for (let f = 0; f < FRAMES; f++) for (let j = 0; j < PUFFS; j++) {
        // In one loop every puff moves up two places, so the big and the small ones keep their turns.
        const age = ((j + f * 2 / FRAMES) / PUFFS) % 1, rise = Math.pow(age, .82), r = (4.6 + age * 15) * (j % 2 ? .8 : 1);
        const x = FOOT.x + wind * age * age * 16 + Math.sin(age * 7 + j % 2 * 2) * 1.6 * age, y = FOOT.y - rise * (H - 26);
        g.globalAlpha = strong * Math.min(1, age * 9) * Math.pow(1 - age, .8);
        g.save(); g.beginPath(); g.rect(f * W, row * H, W, H); g.clip(); g.drawImage(puff, f * W + x - r, row * H + y - r, r * 2, r * 2); g.restore();
      }
    });
    g.globalAlpha = 1;
  }
  // A chimney whose top is at (x, y) on the screen; `size`: pixels of the screen to a pixel of the plume.
  function add(x, y, size, own, coal = false) { if (list.length < MAX) list.push([x, y, size, own, coal]); }
  // The chimneys of a building's picture as it is laid on the screen. In the warm half of the year not every hearth burns.
  function building(kind, own, left, top, w, h, zoom, cold, theirs) {
    const tops = theirs || TOPS[kind] || (/^foundry/.test(kind) ? TOPS.foundry_fr : null); if (!tops || (!cold && !COAL.has(kind) && own > .8)) return;
    tops.forEach(([x, y], i) => { if (i === 0 || cold || own < .4) add(left + x * w, top + y * h, zoom * (COAL.has(kind) ? 1.2 : .95), (own + i * .37) % 1, COAL.has(kind)); });
  }
  function draw(ctx, now, wind, W0, H0) {
    n = 0; if (!list.length) { stats.plumes = 0; return; }
    const x = Math.max(-1, Math.min(1, wind?.x || 0));
    if (!sheet || (Math.abs(x - lean) > .5 && Math.abs(now - painted) > 5)) { paint(x); painted = now; }
    const alpha = ctx.globalAlpha;
    for (const [X, Y, size, own, coal] of list) {
      const w = W * size * (.9 + own * .25), h = H * size * (.9 + own * .25); if (X < -w || X > W0 + w || Y < 0 || Y - h > H0) continue;
      const f = Math.floor(now * FPS * (.85 + own * .3) + own * FRAMES) % FRAMES;
      ctx.globalAlpha = alpha * (.8 + own * .2); ctx.drawImage(sheet, f * W, coal ? H : 0, W, H, X - w * FOOT.x / W, Y - h * FOOT.y / H, w, h); n++;
    }
    ctx.globalAlpha = alpha; list.length = 0; stats.plumes = n;
  }
  root.__HEARTH_SMOKE_V1__ = Object.freeze({ add, building, draw, clear: () => { list.length = 0; stats.plumes = 0; }, names: () => Object.keys(TOPS), max: MAX, stats: () => ({ ...stats }) });
})(window);
