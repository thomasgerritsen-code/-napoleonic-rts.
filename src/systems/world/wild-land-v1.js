'use strict';
// ---------- Wild land v1 (iso view, display only) ----------
// The smaller wildlife: a fox on his round, wild boar rooting with their striped young at the edge of a
// wood, pheasants in the scrub, mallards on the lakes and the river, storks along the banks in spring and
// summer. Drawing only: it runs on the clock of the view, touches no game object and no game dice.
// Only animals near the screen live and look out; the rest of the map stands still and costs nothing.
// (The deer and rabbits that hunters shoot are wildlife-v1.)
(function installWildLand(root) {
  if (root.__WILD_LAND_V1__ || !root.NRTS_CONFIG?.wildlife) return;
  const KIND = {
    // px a second walking and fleeing; how near a man may come; how far it goes; how far it roams.
    fox: { walk: 26, flee: 105, shy: 190, far: 420, roam: 420 },
    boar: { walk: 11, flee: 88, shy: 120, far: 330, roam: 130 },
    piglet: { walk: 13, flee: 88, shy: 120, far: 330, roam: 130 },
    pheasant: { walk: 9, flee: 118, shy: 95, far: 330, roam: 90, wings: 34 },
    stork: { walk: 8, flee: 82, shy: 140, far: 620, roam: 170, wings: 120 },
    drake: { walk: 6, flee: 112, shy: 120, far: 520, roam: 90, wings: 60, water: true },
    duck: { walk: 6, flee: 112, shy: 120, far: 520, roam: 90, wings: 60, water: true }
  };
  const FIRE = 420, LOOK = .4, NEAR = 260;
  const animals = [], stats = { frights: 0 };
  let last = 0, lookAt = 0, built = false, seed = 4711, art = null, asked = false;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const wet = (x, y) => typeof waterAtV067 === 'function' && !!waterAtV067(x, y);
  const inside = (x, y) => x > 40 && y > 40 && x < WORLD.width - 40 && y < WORLD.height - 40;
  const houses = () => (root.VILLAGE_SCENERY_V4 || root.__VILLAGE_SCENERY_V4_DATA__ || []).flatMap(v => v.houses || []);
  // Ground this animal can stand on: land or water, not in a building.
  const fits = (k, x, y) => inside(x, y) && wet(x, y) === !!KIND[k].water && !buildings.some(b => !b.dead && Math.abs(b.x - x) < b.w / 2 + 14 && Math.abs(b.y - y) < b.h / 2 + 14);
  const clear = (k, x0, y0, x1, y1) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 26); for (let i = 1; i <= n; i++) if (!fits(k, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false; return true; };
  function near(k, x, y, r, tries = 14) {
    for (let i = 0; i < tries; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; if (fits(k, px, py)) return { x: px, y: py }; }
    return null;
  }
  function add(kind, p, group) {
    animals.push({ id: animals.length, kind, group, x: p.x, y: p.y, hx: p.x, hy: p.y, tx: p.x, ty: p.y, up: 0, state: 'stand', until: rnd() * 5, facing: rnd() * 6.283, phase: rnd() * 9 });
  }
  function build() {
    built = true; animals.length = 0; seed = 4711;
    const woods = typeof TERRAIN_WOODS !== 'undefined' ? TERRAIN_WOODS : [], homes = houses(), bases = buildings.filter(b => b.type === 'towncenter');
    const quiet = p => p && !homes.some(h => Math.hypot(h.x - p.x, h.y - p.y) < 210) && !bases.some(b => Math.hypot(b.x - p.x, b.y - p.y) < 450);
    let group = 0;
    // Out in the open just off the trees, where they can be seen: the first quiet spot round the wood.
    const trees = resources.filter(r => r.type === 'wood' && !r.dead);
    const open = p => p && !trees.some(r => Math.abs(r.x - p.x) < 90 && r.y - p.y < 170 && p.y - r.y < 60) && !woods.some(w => p.x > w.x - 15 && p.x < w.x + w.w + 15 && p.y > w.y - 15 && p.y < w.y + w.h + 15) && !(typeof roadNetworkAtV066 === 'function' && roadNetworkAtV066(p.x, p.y));
    woods.forEach((w, i) => {
      const edge = (kind, s) => {
        for (let n = 0; n < 8; n++) { const a = (i * 2.4 + s + n * .8) % 6.283, c = Math.cos(a), q = Math.sin(a), m = 1 / Math.max(Math.abs(c), Math.abs(q));
          const p = near(kind, w.x + w.w / 2 + c * m * (w.w / 2 + 75), w.y + w.h / 2 + q * m * (w.h / 2 + 75), 50); if (open(p) && quiet(p)) return p; }
        return null;
      };
      if (i % 2 === 0 || woods.length < 4) { const p = edge('fox', 1); if (p) add('fox', p, group++); }
      if (i % 2 === 1 || woods.length < 4) { const p = edge('boar', 3); if (p) {
        for (let n = 0, many = 4 + Math.floor(rnd() * 3); n < many; n++) add(n < 1 || n === 5 ? 'boar' : 'piglet', near('piglet', p.x, p.y, 46) || p, group); group++; } }
    });
    // Pheasants where the scrub is: every so many hedge shrubs, a cock now and then with a second.
    (root.__GREENERY__?.rows || []).forEach(([x, y, k], i) => { if (k > 2 && i % 23 === 5) { const p = near('pheasant', x, y, 60); if (quiet(p)) { add('pheasant', p, group); if (i % 2) add('pheasant', near('pheasant', p.x, p.y, 50) || p, group); group++; } } });
    const flock = (x, y, r, n) => { const p = near('duck', x, y, r, 30); if (!p) return; for (let i = 0; i < n; i++) add(i % 2 ? 'duck' : 'drake', near('duck', p.x, p.y, 50) || p, group); group++; };
    const wader = (x, y) => { const p = near('stork', x, y, 190, 30); if (p && quiet(p)) add('stork', p, group++); };
    for (const l of root.__LAKES_V1__?.lakes || []) { flock(l.x, l.y, 150, 5); flock(l.x + 40, l.y - 20, 170, 3); wader(l.x + 290, l.y + 90); wader(l.x - 200, l.y + 200); }
    if (typeof riverCenterXAtYV067 === 'function') for (let y = 520; y < WORLD.height - 300; y += 830) { const x = riverCenterXAtYV067(y); flock(x, y, 40, 2 + Math.floor(rnd() * 3)); wader(x + (rnd() < .5 ? -1 : 1) * 210, y + 200); }
  }
  // Away over the winter: storks go south at the end of summer, the ducks leave once the water freezes.
  function gone(a) {
    const s = root.__SEASONS_V1__?.state(); if (!s) return false;
    if (a.kind === 'stork') return s.key === 'autumn' || s.key === 'winter';
    return !!KIND[a.kind].water && (root.__RIVER_ICE_V1__?.cover?.() || 0) > .25;
  }
  function fright(a, from) {
    stats.frights++;
    for (const m of animals) {
      if (m.group !== a.group || m.state === 'flee' || Math.hypot(m.x - a.x, m.y - a.y) > 320) continue;
      const K = KIND[m.kind], away = Math.atan2(m.y - from.y, m.x - from.x) + (rnd() - .5) * .5;
      let to = null;
      for (const turn of [0, .5, -.5, 1, -1, 1.5, -1.5, 2.2, -2.2]) for (const len of [1, .6]) {
        if (to) break;
        const x = m.x + Math.cos(away + turn) * K.far * len, y = m.y + Math.sin(away + turn) * K.far * len;
        if (K.wings ? fits(m.kind, x, y) : clear(m.kind, m.x, m.y, x, y)) to = { x, y };
      }
      // Ducks with no other water near wheel round and come down on their own again.
      if (!to) { if (!K.wings) continue; to = { x: m.hx, y: m.hy }; m.wheel = true; } else m.wheel = false;
      Object.assign(m, { state: 'flee', tx: to.x, ty: to.y, sx: m.x, sy: m.y, since: 0, delay: rnd() * .35 });
      if (!m.wheel) { m.hx = to.x; m.hy = to.y; }
    }
  }
  function lookOut(list) {
    for (const a of list) {
      if (a.state === 'flee') continue;
      const K = KIND[a.kind]; let from = null, best = K.shy;
      for (const u of units) { if (u.dead) continue; const dx = u.x - a.x; if (dx > best || dx < -best) continue; const d = Math.hypot(dx, u.y - a.y); if (d < best) { best = d; from = u; } }
      if (!from) for (const p of projectiles) if (Math.abs(p.x - a.x) < FIRE && Math.hypot(p.x - a.x, p.y - a.y) < FIRE) { from = p; break; }
      if (from) fright(a, from);
    }
  }
  function think(a) {
    const K = KIND[a.kind], r = rnd();
    if (r < .42) { a.state = 'eat'; a.until = 3 + rnd() * 6; return; }
    if (r < .58) { a.state = 'stand'; a.until = 1.5 + rnd() * 4; return; }
    // The young keep to the sow, the others of a group near one another.
    const lead = animals.find(m => m.group === a.group), c = lead !== a && lead.group === a.group ? { x: lead.x, y: lead.y, r: 58 } : { x: a.hx, y: a.hy, r: K.roam };
    const p = near(a.kind, c.x, c.y, c.r, 5);
    if (p && clear(a.kind, a.x, a.y, p.x, p.y)) { a.state = 'walk'; a.tx = p.x; a.ty = p.y; } else { a.state = 'eat'; a.until = 3; }
  }
  function live(a, dt) {
    const K = KIND[a.kind];
    if (a.state === 'flee' && a.delay > 0) { a.delay -= dt; return; }
    if (a.state === 'walk' || a.state === 'flee') {
      if (a.state === 'flee' && a.wheel) {
        // Once round in the air, then down on the water again.
        a.since += dt; const u = Math.min(1, a.since / 7), w = u * 6.283, R = 170, bx = a.sx + (a.tx - a.sx) * u, by = a.sy + (a.ty - a.sy) * u;
        const x = bx + Math.sin(w) * R, y = by + (1 - Math.cos(w)) * R * .8; if (dt) a.facing = Math.atan2(y - a.y, x - a.x); a.x = x; a.y = y;
        a.up = K.wings * Math.sin(Math.PI * u); if (u >= 1) { a.up = 0; a.state = 'stand'; a.until = 2; } return;
      }
      const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy), s = (a.state === 'flee' ? K.flee : K.walk) * dt;
      if (d > .5) a.facing = Math.atan2(dy, dx);
      if (d <= s) { a.x = a.tx; a.y = a.ty; a.up = 0; a.state = 'stand'; a.until = 1 + rnd() * 3; return; }
      a.x += dx / d * s; a.y += dy / d * s;
      if (a.state === 'flee' && K.wings) { const all = Math.hypot(a.tx - a.sx, a.ty - a.sy) || 1, u = 1 - d / all; a.up = K.wings * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** .7; }
      return;
    }
    if ((a.until -= dt) <= 0) think(a);
  }
  // Every frame of the view: only what is near the screen lives. box = the world on the screen.
  function update(now, box) {
    if (!built) { if (!units.length) return []; build(); }
    const dt = Math.min(.1, Math.max(0, now - last)); last = now;
    const list = animals.filter(a => a.x > box[0] - NEAR && a.x < box[2] + NEAR && a.y > box[1] - NEAR && a.y < box[3] + NEAR && !gone(a));
    if (dt > 0) {
      if (now >= lookAt || lookAt > now + 1) { lookAt = now + LOOK; lookOut(list); }
      for (const a of list) live(a, dt);
    }
    return list;
  }
  function frame(a, now) {
    const K = KIND[a.kind], t = now + a.phase;
    if (a.state === 'flee' && !(a.delay > 0)) return K.wings ? ['fly', Math.floor(t * (a.kind === 'stork' ? 5 : 13)) % 4] : ['run', Math.floor(t * 11) % 4];
    if (K.water) return [a.state === 'eat' && t % 5 < 2.4 ? 'dabble' : 'swim', 0];
    if (a.state === 'walk') return a.kind === 'pheasant' ? ['walk', Math.floor(t * 5) % 2] : ['walk', Math.floor(t * (a.kind === 'stork' ? 3 : 7)) % 4];
    // Eating with the head up now and then.
    if (a.state === 'eat' && t % 6 < 4.2) return ['eat', a.kind === 'pheasant' ? 0 : Math.floor(t * 2) % 2];
    return ['stand', 0];
  }
  const dir = f => ((Math.round(f / (Math.PI / 4)) % 8) + 8) % 8;
  // v: { sx, gy, z, k, draw, load, folder, seen, box, now, lift }
  function drawables(list, v) {
    const here = update(v.now, v.box).filter(a => v.seen(a.x, a.y));
    if (here.length && !asked) {
      asked = true;
      fetch(v.folder + 'wild.json').then(r => r.json()).then(m => v.load(v.folder + m.image).then(image => { art = { image, scale: m.scale, kinds: m.kinds }; })).catch(error => console.warn('iso: wild', error));
    }
    if (!art) return 0;
    for (const a of here) {
      const [state, f] = frame(a, v.now), c = art.kinds[a.kind][state][dir(a.facing)][f], q = v.k / art.scale;
      const x = v.sx(a.x) + c[4] * v.k, y = v.gy(a.x, a.y) - a.up * v.z + c[5] * v.k, w = c[2] * q, h = c[3] * q;
      list.push({ gpu: true, y: a.y + a.up, draw: () => v.draw(art.image, c[0], c[1], c[2], c[3], x, y, w, h) });
    }
    return here.length;
  }
  root.__WILD_LAND_V1__ = Object.freeze({ KIND, animals: () => animals, build, update, frame, gone, drawables, stats: () => ({ ...stats, animals: animals.length }) });
  addEventListener('load', () => { if (typeof resetGame === 'function') { const base = resetGame; resetGame = function resetGameWithWildLand(...args) { built = false; return base(...args); }; } });
})(window);
