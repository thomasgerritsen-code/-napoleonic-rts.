'use strict';
// A regiment that has stood still for a while when night falls lights its fires behind the line: a hearth
// with a kettle (scripts/render-iso-campfire.py), flames (the sheet of fire-art-v1) and a warm light on the grass. When the regiment moves off, the fire burns down and goes out. No fires while it fights,
// on a fort's walk or aboard ship. Drawing only: nothing here is read by the game.
(function installCampfires(root) {
  const D = root.__DAY_NIGHT_V1__;
  if (!D || root.__NRTS_SERVER__ || root.__CAMPFIRES_V1__) return;
  const REST = 14, MOVED = 14, LOOK = 1, FOLDER = 'graphics-lab/assets/iso/fire/', HEARTH = { w: 183, h: 113, x: 61, y: 68 };
  const N = 24, W = 112, H = 144, camps = new Map(), stats = { fires: 0, camps: 0 };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  let looked = -9, hearth = null, flames = null, glow = null, asked = false;
  function load() {
    if (asked) return; asked = true;
    for (const [name, take] of [['campfire.webp?v=1', im => { hearth = im; }], ['flames.webp?build=vuur2', im => { flames = im; }]]) { const im = new Image(); im.onload = () => take(im); im.src = FOLDER + name; }
    glow = document.createElement('canvas'); glow.width = glow.height = 128; const g = glow.getContext('2d'), r = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    r.addColorStop(0, 'rgba(255,190,96,.75)'); r.addColorStop(.35, 'rgba(255,142,48,.34)'); r.addColorStop(1, 'rgba(255,110,24,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  }
  const free = (x, y) => !(typeof waterAtV067 === 'function' && waterAtV067(x, y)) && !buildings.some(b => !b.dead && Math.abs(b.x - x) < b.w / 2 + 14 && Math.abs(b.y - y) < b.h / 2 + 14);
  // Once a second: who stands, since when, and where his fires are. `t` is the battle's clock.
  function look(t, night) {
    looked = t; const here = new Set();
    for (const reg of regiments) {
      if (reg.destroyed) continue; let x = 0, y = 0, n = 0, busy = false;
      for (const u of regimentMembers(reg)) { if (u.dead || u.routing) continue; x += u.x; y += u.y; n++; if (u.embarked || u.attackTarget && !u.attackTarget.dead || u.reload > 0) busy = true; }
      if (n < 6) continue; x /= n; y /= n; here.add(reg.id);
      let c = camps.get(reg.id); if (!c) camps.set(reg.id, c = { x, y, since: t, fires: [], lit: 0, out: 0 });
      if (busy || reg.fortPost || Math.hypot(x - c.x, y - c.y) > MOVED) { c.x = x; c.y = y; c.since = t; if (c.fires.length && !c.out) c.out = t; continue; }
      if (night > .45 && t - c.since >= REST && (!c.fires.length || c.out)) {
        const f = Number.isFinite(reg.facing) ? reg.facing : Math.PI / 2, many = n > 40 ? 3 : n > 16 ? 2 : 1, fires = [];
        for (let i = 0; i < many; i++) {
          const along = (i - (many - 1) / 2) * 74 + (hash(reg.id, i) - .5) * 26, back = 50 + hash(reg.id, i + 9) * 14, px = x - Math.cos(f) * back - Math.sin(f) * along, py = y - Math.sin(f) * back + Math.cos(f) * along;
          if (free(px, py)) fires.push({ x: px, y: py, seed: hash(reg.id, i + 20) });
        }
        c.fires = fires; c.lit = t; c.out = 0; c.side = reg.side;
      } else if (night < .25 && c.fires.length && !c.out) c.out = t;
    }
    for (const [id, c] of camps) if (!here.has(id)) { if (c.fires.length && !c.out) c.out = t; if (!c.fires.length || t - c.out > 6) camps.delete(id); }
  }
  // v: {at(x, y) -> [X, Y], k: scale of the men's pictures, zoom, now (seconds of the screen), draw(image, ...), seen(side, x, y)}
  function parts(list, t, v) {
    const light = D.state(), night = light?.night || 0; stats.fires = stats.camps = 0;
    if (night < .1 && !camps.size) return;
    if (t < looked) { camps.clear(); looked = -9; }
    if (t - looked >= LOOK) look(t, night);
    for (const c of camps.values()) {
      if (!c.fires.length) continue; if (c.out && t - c.out > 6) { c.fires = []; continue; }
      const life = Math.min(1, (t - c.lit) / 4) * (c.out ? Math.max(0, 1 - (t - c.out) / 4) : 1), there = c.out ? Math.max(0, 1 - Math.max(0, t - c.out - 3) / 3) : 1; load(); if (!hearth) continue; stats.camps++;
      for (const f of c.fires) {
        const [X, Y] = v.at(f.x, f.y), k = v.k; if (X < -160 || X > innerWidth + 160 || Y < -120 || Y > innerHeight + 160 || !v.seen(c.side, f.x, f.y)) continue;
        const beat = .86 + .14 * Math.sin(v.now * 8.3 + f.seed * 40) * Math.sin(v.now * 3.7 + f.seed * 9), r = 150 * k * (.75 + .25 * beat); stats.fires++;
        root.__LIT_WINDOWS_V1__?.add(glow, [X - r, Y - r * .56, r * 2, r * 1.12], Math.max(.01, life * beat * Math.min(1, night * 1.2)));
        list.push({ gpu: true, y: f.y, draw: () => {
          v.draw(life * beat * .7, glow, X - r * .8, Y - r * .45, r * 1.6, r * .9);
          v.draw(there, hearth, X - HEARTH.x * k, Y - HEARTH.y * k, HEARTH.w * k, HEARTH.h * k);
          if (flames && life > .02) for (let i = 0; i < 2; i++) {
            const size = (i ? 36 : 48) * k * (.35 + .65 * life), w = size * W / H, frame = Math.floor(v.now * (12 + 3 * i) + f.seed * N + i * 9) % N;
            v.draw(life, flames, frame * W, (i ? 1 : 0) * H, W, H, X - w / 2 + (i - .5) * 12 * k, Y - size * .93, w, size);
          }
        } });
      }
    }
  }
  const reset = () => { camps.clear(); looked = -9; };
  root.NRTS?.events?.on?.('game:reset', reset);
  root.__CAMPFIRES_V1__ = Object.freeze({ parts, reset, stats: () => ({ ...stats }), camps: () => [...camps].map(([id, c]) => ({ id, fires: c.fires.length, out: c.out })) });
})(window);
