'use strict';
// Drawing of the fortress (combat/fortress-v1.js) in the 2.5D view. Its pictures
// are one Blender model cut along the pieces of the wall (scripts/render-iso-
// fortress.py, cut-iso-fortress.py): the ground, and per piece the rampart, its
// front, the same when worn, the breach, the bank under construction and the
// cross-section beside a gap. Each part is drawn between the men before and
// behind it. `v` is the view of fieldworks-art-v1: at(), scale(), zoom.
(function installFortressArt(root) {
  const REV = '?build=ring1';      // places and sheets belong together: never an old one from the cache beside a new one
  let set = null, loading = null;
  function load(dir, loadImage) {
    return loading ||= fetch(dir + 'fortress.json' + REV).then(r => r.json()).then(async m => {
      const [ground, ...sheets] = await Promise.all([m.ground.image, ...Object.values(m.sheets)].map(q => loadImage(dir + q + REV)));
      const snow = root.__SNOW_COVER_V1__; snow?.frost(ground, { ground: true }); Object.keys(m.sheets).forEach((k, i) => snow?.frost(sheets[i], k === 'body' ? { earth: true, cap: 0 } : { tiles: k === 'yard' })); m.ground.image = ground; Object.keys(m.sheets).forEach((k, i) => { m.sheets[k] = sheets[i]; }); set = m;
    }).catch(e => { console.warn('fortress', e); setTimeout(() => { loading = null; }, 5000); });
  }
  // Which parts of piece i show in its present state.
  function shown(f, i, gate) {
    const s = f.pieces[i], n = f.pieces.length; if (!s) return [];
    if (s.ruin) return [`ruin:${i}`];
    if (!s.complete && s.construction < 0.5) return [`bank:${i}`];
    const out = [`body:${i}`], low = q => q && (q.ruin || !q.complete && q.construction < 0.5);
    if (low(f.pieces[(i + 1) % n]) || low(f.pieces[(i + n - 1) % n])) out.push(`cut:${i}`);
    if (i === gate) { out.push(`front:${i}`, `${s.open ? 'open' : 'shut'}:${i}`); if (s.complete) out.push(`${s.side === 'france' ? 'flag_fr' : 'flag_br'}:${i}`); }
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
    const k = v.scale(set.pxPerM), [x, y] = v.at(f.x, f.y, 0);
    const add = name => {
      const p = set.parts[name]; if (!p) return;
      const [sheet, sx, sy, sw, sh, dx, dy, key] = p, X = x + dx * k, Y = y + dy * k; if (X > w || Y > h || X + sw * k < 0 || Y + sh * k < 0) return;
      // A house of the yard that is held or burnt out: the view adds to it (strongpoint-v1).
      const more = sheet === 'yard' && house?.(f, name.slice(0, -2), set.sheets[sheet], p);
      if (more) { out.push({ gpu: !more.held, y: f.y + key, draw: () => { more.ruin ? paint(more.ruin, 0, 0, sw, sh, X, Y, sw * k, sh * k) : paint(set.sheets[sheet], sx, sy, sw, sh, X, Y, sw * k, sh * k); more.after?.(); } }); return; }
      out.push({ gpu: true, y: f.y + key, draw: () => paint(set.sheets[sheet], sx, sy, sw, sh, X, Y, sw * k, sh * k) });
    };
    for (let i = 0; i < f.pieces.length; i++) for (const name of shown(f, i, gate)) add(name);
    for (const name of Object.keys(set.parts)) if (set.parts[name][0] === 'yard') add(name);
    return out;
  }
  root.__FORTRESS_ART_V1__ = Object.freeze({ load, ready: () => !!set, ground, parts, shown, meta: () => set });
})(window);
