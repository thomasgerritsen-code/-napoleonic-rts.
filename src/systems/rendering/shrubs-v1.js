'use strict';
// ---------- Shrubs v1 (iso view, display only) ----------
// Eleven more kinds of shrub, each where it would grow: reed, sallow and dogwood by the water, gorse,
// heather and juniper together on the poor ground, dog rose, elder, blackthorn and bramble in the hedges
// and at the edge of the woods. One small sheet (scripts/render-iso-shrubs.py) for all of them; four have
// a second look for after their flowers (hips, dark berries, brown heath).
(function installShrubs(root) {
  const HEDGE = [['hawthorn', 5], ['dogrose', 4], ['blackthorn', 4], ['elder', 3], ['bramble', 4], ['hazel', 3], ['bush', 3], ['roundbush', 4], ['dogwood', 1]];
  const WOOD = [['fern', 9], ['hazel', 5], ['hawthorn', 3], ['bramble', 5], ['elder', 3], ['roundbush', 2], ['blackthorn', 2]];
  const HEATH = [['heather', 8], ['gorse', 6], ['juniper', 3], ['bush', 1]];
  const FIELD = [['bush', 3], ['roundbush', 3], ['dogrose', 3], ['bramble', 3], ['gorse', 2], ['hazel', 2], ['hawthorn', 2], ['fern', 2], ['elder', 1], ['juniper', 1]];
  const WET = [['sallow', 5], ['dogwood', 4], ['reed', 5], ['elder', 1]];
  const sum = list => list.reduce((n, e) => n + e[1], 0);
  function pick(list, r) { r *= sum(list); for (const [k, w] of list) if ((r -= w) < 0) return k; return list[0][0]; }
  const noise = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  // Poor ground lies in patches of some 600 px, so heath plants stand together.
  function heath(x, y) {
    const fx = x / 620, fy = y / 620, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    return (noise(i, j) * (1 - u) + noise(i + 1, j) * u) * (1 - v) + (noise(i, j + 1) * (1 - u) + noise(i + 1, j + 1) * u) * v > .62;
  }
  // Which shrub grows here: where = hedge | wood | field | water.
  function kind(where, x, y) {
    const r = noise(Math.round(x) + 71, Math.round(y) + 13);
    if (where === 'water') return pick(WET, r);
    if (where === 'wood') return pick(WOOD, r);
    if (heath(x, y)) return pick(HEATH, r);
    return pick(where === 'hedge' ? HEDGE : FIELD, r);
  }
  // Reed in clumps along the banks: a spot every so often, then two to four plants close together.
  function banks(place) {
    let n = 0;
    const clump = (x, y, s) => { const many = 2 + Math.floor(noise(s, 5) * 3); for (let i = 0; i < many; i++) {
      const px = x + (noise(s, i * 7 + 1) - .5) * 52, py = y + (noise(s, i * 7 + 2) - .5) * 46;
      if (place(px, py, i === 0 && noise(s, 9) < .25 ? 'sallow' : 'reed', .52 + noise(s, i * 7 + 3) * .3)) n++; } };
    if (typeof riverCenterXAtYV067 === 'function') for (let y = 60; y < WORLD.height - 60; y += 120) for (const side of [-1, 1]) {
      const s = Math.round(y) * 2 + side; if (noise(s, 3) < .5) continue;
      for (let off = 40; off < 190; off += 6) { const x = riverCenterXAtYV067(y) + side * off; if (!waterAtV067(x, y)) { clump(x + side * 20, y, s); break; } }
    }
    for (const l of root.__LAKES_V1__?.lakes || []) for (let i = 0; i < l.shore.length; i += 5) {
      const [x, y] = l.shore[i], s = 9001 + i * 3 + Math.round(l.x); if (noise(s, 3) < .45) continue;
      const d = Math.hypot(x - l.x, y - l.y) || 1; clump(x + (x - l.x) / d * 16, y + (y - l.y) / d * 14, s);
    }
    return n;
  }
  async function load(dir, loadImage, props) {
    const meta = await fetch(dir + 'shrubs.json').then(r => r.json()), sheet = await loadImage(dir + meta.image);
    const cut = ([x, y, w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.snowy = true; c.getContext('2d').drawImage(sheet, x, y, w, h, 0, 0, w, h); return c; };
    for (const [k, m] of Object.entries(meta.props)) if (!k.endsWith('_late')) { const late = meta.props[k + '_late']; props[k] = { ...m, image: cut(m.src), late: late && cut(late.src) }; }
  }
  root.__SHRUBS_V1__ = Object.freeze({ kind, banks, load, heath, KINDS: ['gorse', 'bramble', 'dogrose', 'elder', 'blackthorn', 'juniper', 'heather', 'sallow', 'dogwood', 'reed', 'roundbush'] });
})(window);
