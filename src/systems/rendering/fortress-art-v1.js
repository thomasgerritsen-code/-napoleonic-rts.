'use strict';
// Drawing of the fortress (combat/fortress-v1.js) in the 2.5D view. Its pictures
// are one Blender model cut along the pieces of the wall (scripts/render-iso-
// fortress.py, cut-iso-fortress.py): the ground, and per piece the rampart, its
// front, the same when worn, the breach, the bank under construction and the
// cross-section beside a gap. Each part is drawn between the men before and
// behind it. `v` is the view of fieldworks-art-v1: at(), scale(), zoom.
(function installFortressArt(root) {
  const REV = '?build=turf2', LIT = '?v=1';      // places and sheets belong together: never an old one from the cache beside a new one
  let set = null, loading = null, lit = null, images = null;
  // Lit windows and the lamps at the gate (scripts/render-iso-fortress-lit.py), fetched at the first dusk.
  function lamps(dir) {
    if (lit || !images) return; lit = {};
    Promise.all([fetch(dir + 'fortress.json' + LIT).then(r => r.json()), images(dir + 'fortress.webp' + LIT)]).then(([where, image]) => { lit = { where, image }; }).catch(e => { console.warn('fortress lit', e); setTimeout(() => { lit = null; }, 5000); });
  }
  function load(dir, loadImage) {
    images = loadImage; if ((root.__DAY_NIGHT_V1__?.state().night || 0) > .1) lamps(dir.replace('fortress/', 'lit/'));
    return loading ||= fetch(dir + 'fortress.json' + REV).then(r => r.json()).then(async m => {
      const [ground, ...sheets] = await Promise.all([m.ground.image, ...Object.values(m.sheets)].map(q => loadImage(dir + q + REV)));
      const snow = root.__SNOW_COVER_V1__; snow?.frost(ground, { ground: true }); Object.keys(m.sheets).forEach((k, i) => snow?.frost(sheets[i], k === 'body' ? { earth: true, cap: 0 } : { tiles: k === 'yard', join: k !== 'yard', roofs: m.roofs?.[k] })); m.ground.image = ground; Object.keys(m.sheets).forEach((k, i) => { m.sheets[k] = sheets[i]; }); set = m;
    }).catch(e => { console.warn('fortress', e); setTimeout(() => { loading = null; }, 5000); });
  }
  // The French and the British flag are in the model; that of another country is painted here, as large and with the same wave in it.
  const flags = new Map();
  function colours(name) {
    const p = name.slice(5, 7); let c = flags.get(p); if (c) return c;
    const N = root.__NATIONS_V1__, like = set.parts[name.replace(/^flag_../, 'flag_fr')], side = ['france', 'britain'].find(s => N.prefix(s) === p); if (!like || !side) return null;
    const w = like[3] - 10, h = like[4] - 14, flat = document.createElement('canvas'), K = 3; flat.width = w * K; flat.height = h * K; N.flag(flat.getContext('2d'), side, 0, 0, w * K, h * K);
    c = document.createElement('canvas'); c.width = like[3]; c.height = like[4]; const g = c.getContext('2d');
    for (let x = 0; x < w; x++) {
      const u = x / w, y = 5 + u * u * 3.8 - Math.sin(u * 7 + 1) * .8; g.drawImage(flat, x * K, 0, K, h * K, 5 + x, y, 1, h);
      const shade = Math.cos(u * 7) * .2 * Math.min(1, u * 4); g.fillStyle = shade > 0 ? `rgba(20,18,30,${shade})` : `rgba(255,246,220,${-shade * .6})`; g.fillRect(5 + x, y, 1, h);
    }
    flags.set(p, c); return c;
  }
  // Which parts of piece i show in its present state.
  function shown(f, i, gate) {
    const s = f.pieces[i], n = f.pieces.length; if (!s) return [];
    if (s.ruin) return [`ruin:${i}`];
    if (!s.complete && s.construction < 0.5) return [`bank:${i}`];
    const out = [`body:${i}`], low = q => q && (q.ruin || !q.complete && q.construction < 0.5);
    if (low(f.pieces[(i + 1) % n]) || low(f.pieces[(i + n - 1) % n])) out.push(`cut:${i}`);
    if (i === gate) { out.push(`front:${i}`, `${s.open ? 'open' : 'shut'}:${i}`); if (s.complete) out.push(`flag_${(root.__NATIONS_V1__ ? root.__NATIONS_V1__.prefix(s) : (s.nativeSide || s.side) === 'france' ? 'fr' : 'br')}:${i}`); }
    else if (s.complete) out.push(`${s.hp < s.maxHp * 0.6 ? 'worn' : 'front'}:${i}`);
    return out;
  }
  function ground(g, f, v, w, h) {
    if (!set) return;
    const k = v.scale(set.pxPerM), [x, y] = v.at(f.x, f.y, 0), q = set.ground, X = x + q.x * k, Y = y + q.y * k, W = q.w * q.scale * k, H = q.h * q.scale * k;
    if (X < w && Y < h && X + W > 0 && Y + H > 0) { g.drawImage(q.image, X, Y, W, H); root.__SNOW_COVER_V1__?.lay(g, q.image, X, Y, W, H); }
  }
  // { y, draw } for whatever of the fort is on the screen.
  function parts(f, v, paint, gate, w, h, house = null) {
    const out = []; if (!set) return out;
    const L = root.__LIT_WINDOWS_V1__, own = f.pieces[gate], burns = own?.complete && !own.ruin && lit?.image && L?.strength(.1, true) || 0;
    const k = v.scale(set.pxPerM), [x, y] = v.at(f.x, f.y, 0);
    const add = name => {
      const p = set.parts[name];
      if (!p && name.startsWith('flag_')) {
        const flag = colours(name), q = set.parts[name.replace(/^flag_../, 'flag_fr')]; if (!flag) return;
        out.push({ gpu: true, y: f.y + q[7], draw: () => paint(flag, 0, 0, q[3], q[4], x + q[5] * k, y + q[6] * k, q[3] * k, q[4] * k) });
      }
      if (!p) return;
      const [sheet, sx, sy, sw, sh, dx, dy, key] = p, X = x + dx * k, Y = y + dy * k; if (X > w || Y > h || X + sw * k < 0 || Y + sh * k < 0) return;
      const q = burns > .02 && lit.where[name], glow = !q ? null : () => { const at = [q[0], q[1], q[2], q[3], x + q[4] * k, y + q[5] * k, q[2] * 2 * k, q[3] * 2 * k]; v.lamp(burns, lit.image, at); L.add(lit.image, at, burns); };
      // A house of the yard that is held or burnt out: the view adds to it (strongpoint-v1).
      const more = sheet === 'yard' && house?.(f, name.slice(0, -2), set.sheets[sheet], p);
      if (more) { out.push({ gpu: !more.held, y: f.y + key, draw: () => { more.ruin ? paint(more.ruin, 0, 0, sw, sh, X, Y, sw * k, sh * k) : paint(set.sheets[sheet], sx, sy, sw, sh, X, Y, sw * k, sh * k); if (!more.ruin) glow?.(); more.after?.(); } }); return; }
      out.push({ gpu: true, y: f.y + key, draw: () => { paint(set.sheets[sheet], sx, sy, sw, sh, X, Y, sw * k, sh * k); glow?.(); } });
    };
    for (let i = 0; i < f.pieces.length; i++) for (const name of shown(f, i, gate)) add(name);
    for (const name of Object.keys(set.parts)) if (set.parts[name][0] === 'yard') add(name);
    return out;
  }
  root.__FORTRESS_ART_V1__ = Object.freeze({ load, ready: () => !!set, ground, parts, shown, meta: () => set, lit: () => lit?.where || null });
})(window);
