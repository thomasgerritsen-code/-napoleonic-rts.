'use strict';
// What a fight leaves behind and lets loose (iso view, full mode). Scenery only: nothing
// here is hit, blocks a way or touches the battle, so it runs by itself on every screen.
//   - a rider shot from the saddle: the man falls, his horse bolts, runs itself tired,
//     walks on and in the end stands grazing; gunfire near it sets it off again;
//   - the fallen lie this way and that: the sheets lay every man straight across the screen;
//   - muskets, shakos and drums thrown away by men in flight, lying where they dropped them.
(function installBattleRemainsV1(root) {
  if (root.__BATTLE_REMAINS_V1__ || typeof document === 'undefined') return;
  const HORSES = 14, KIT = 220, RUN = 150, WALK = 34, STAY = 150;
  const horses = [], kit = [], stats = { bolted: 0, dropped: 0, startled: 0 };
  const hash = (a, b) => { let n = Math.imul((a | 0) ^ Math.imul(b | 0, 0x9e3779b1), 0x85ebca6b); n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const barred = (x, y) => x < 30 || y < 30 || x > WORLD.width - 30 || y > WORLD.height - 30 || (typeof waterAtV067 === 'function' && waterAtV067(x, y)) ||
    buildings.some(b => !b.dead && Math.abs(b.x - x) < b.w / 2 + 14 && Math.abs(b.y - y) < b.h / 2 + 14);
  // Whether this rider parts from his horse (else they go down together).
  const parts = u => hash(u.id, 41) < .6;

  function bolt(u, x, y, facing, now, sheet = '') {
    // Away from where the blow came from, else on the way it was going.
    const away = Number.isFinite(u.fellV1?.dir) ? u.fellV1.dir : facing;
    horses.push({ id: u.id, side: u.nativeSide || u.side, sheet, x, y, facing, way: away + (hash(u.id, 42) - .5) * 1.4, state: 'run', until: now + 3.5 + hash(u.id, 43) * 4, born: now, n: 0, stride: 0 });
    if (horses.length > HORSES) horses.shift();
    stats.bolted++;
  }
  function startle(h, from, now) {
    h.way = Math.atan2(h.y - from.y, h.x - from.x) + (hash(h.id, ++h.n) - .5); h.state = 'run'; h.until = now + 2.5 + hash(h.id, h.n + 9) * 3; stats.startled++;
  }
  let last = 0, listen = 0;
  function update(now) {
    const dt = Math.min(.1, Math.max(0, now - last)); last = now;
    if (!horses.length || !dt) return;
    const hark = now >= listen; if (hark) listen = now + .4;
    for (let i = horses.length - 1; i >= 0; i--) {
      const h = horses[i]; if (now - h.born > STAY) { horses.splice(i, 1); continue; }
      if (hark && h.state !== 'run') { const shot = projectiles.find(p => Math.abs(p.x - h.x) < 110 && Math.abs(p.y - h.y) < 110); if (shot) startle(h, shot, now); }
      if (h.state === 'run' || h.state === 'walk') {
        const run = h.state === 'run', turn = Math.atan2(Math.sin(h.way - h.facing), Math.cos(h.way - h.facing));
        h.facing += Math.max(-3.2 * dt, Math.min(3.2 * dt, turn)); h.way += Math.sin(now * .9 + h.id) * .35 * dt;
        const v = (run ? RUN * Math.min(1, .45 + (now - h.born) * .5) * (h.until - now < 1 ? .6 : 1) : WALK) * dt, x = h.x + Math.cos(h.facing) * v, y = h.y + Math.sin(h.facing) * v;
        // Shies at water, walls and the edge of the field.
        if (barred(x, y)) { h.way = h.facing + (hash(h.id, ++h.n) < .5 ? 1.7 : -1.7); h.facing = h.way; if (h.n > 40) h.state = 'graze'; } else { h.x = x; h.y = y; h.stride += v; }
      }
      if (now >= h.until) {
        const r = hash(h.id, ++h.n);
        h.state = h.state === 'run' ? 'walk' : r < .55 ? 'graze' : r < .8 ? 'idle' : 'walk';
        h.until = now + (h.state === 'walk' ? 2 + r * 3 : 4 + r * 9); if (h.state === 'walk') h.way = h.facing + (hash(h.id, h.n + 5) - .5) * 1.6;
      }
    }
  }
  // Animation and frame of a loose horse.
  const frame = (h, now) => h.state === 'run' ? ['gallop', Math.floor(h.stride / 81 * 6) % 6] : h.state === 'walk' ? ['walk', Math.floor(h.stride / 54 * 6) % 6]
    : [h.state, Math.floor(now / (h.state === 'graze' ? .9 : 1.7) + hash(h.id, 3) * 2) % 2];

  // ---- how the fallen lie ----
  // Each man has a way of his own to lie, and turns into it as he goes down (q: 0 on his feet, 1 down). Gives where
  // the x and the y of his picture go, (a, b) and (c, d), for a turn over the ground; null when he lies as drawn.
  // SLOPE: how far each fall slopes on the sheets already (degrees on the screen, for the eight ways he faced; measured).
  const WAYS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'], FLAT = .5;
  const SLOPE = { die: [-10, 4, -13, -6, 9, -1, 6, -1], diefwd: [6, -4, 3, 2, 17, 6, -16, -9], dieside: [17, 10, 28, 15, -4, 3, -6, 8] };
  function lies(id, anim, q) {
    const cut = anim.lastIndexOf('_'), slope = SLOPE[anim.slice(0, cut)]?.[WAYS.indexOf(anim.slice(cut + 1))]; if (slope === undefined) return null;
    const h = hash(id, 61) * 2 - 1, want = Math.sign(h) * Math.abs(h) ** .8 * .95 - Math.atan(Math.tan(slope * Math.PI / 180) / FLAT), turn = Math.max(-1.1, Math.min(1.1, want)) * q * q;
    if (Math.abs(turn) < .02) return null;
    // The ground is half as deep as wide; he has some height, so he leans less than a flat thing would.
    return [Math.cos(turn), Math.sin(turn) * FLAT, -Math.sin(turn) * .95, Math.cos(turn) * .9 + .1];
  }

  // ---- thrown away ----
  function drop(kind, x, y, seed, side) { kit.push({ kind, x, y, turn: hash(seed, 71) * 16 | 0, side }); if (kit.length > KIT) kit.shift(); stats.dropped++; }
  // A man breaks and runs.
  function flees(u, x, y) {
    if (u.type === 'drummer') { drop('drum', x + 6, y + 3, u.id, u.side); return; }
    if (u.type !== 'infantry') return;
    if (hash(u.id, 61) < .5) drop('musket', x + (hash(u.id, 62) - .5) * 14, y + (hash(u.id, 63) - .5) * 14, u.id, u.side);
    if (hash(u.id, 64) < .3) drop('shako', x + (hash(u.id, 65) - .5) * 20, y + (hash(u.id, 66) - .5) * 20, u.id, u.nativeSide || u.side);
  }
  // Drawn once, 16 turns of a musket and a few hats and drums; 2 px a cm-and-a-bit (50 px a metre).
  const CELL = 96, ROWS = { musket: 0, shako: 1, drum: 2 }, TAU = Math.PI * 2; let art = null;
  function sheet() {
    if (art) return art;
    const c = art = document.createElement('canvas'); c.width = CELL * 16; c.height = CELL * 3; const g = c.getContext('2d'); g.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, X = CELL * i + CELL / 2, Y = CELL / 2;
      // A musket: a stock that swells to the butt, the steel of the barrel along it, brass bands, its bayonet.
      const ca = Math.cos(a), sa = Math.sin(a), at = (u, v) => [X + ca * u - sa * v, Y + (sa * u + ca * v) * .5];
      const shape = (points, colour, dx = 0, dy = 0) => { g.fillStyle = colour; g.beginPath(); points.forEach(([u, v], n) => { const [x, y] = at(u, v); n ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy); }); g.closePath(); g.fill(); };
      const line = (from, to, v, w, colour, up = 0) => { const p = at(from, v), q = at(to, v); g.strokeStyle = colour; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1] - up); g.lineTo(q[0], q[1] - up); g.stroke(); };
      const stock = [[-36, -3.4], [-35, 3.6], [-22, 2.6], [-15, 1.2], [-6, 2], [24, 1.3], [24, -1.3], [-6, -1.8], [-15, -1.4], [-24, -2.2]];
      shape(stock, 'rgba(18,16,8,.38)', 1.5, 2.6); line(20, 42, 0, 1.6, 'rgba(18,16,8,.28)', -2.4);
      shape(stock, '#3a2414', 0, .7); shape(stock, '#6d4626', 0, -.6); line(-33, 20, -.9, .7, 'rgba(214,160,104,.55)', .9);
      line(-9, 31, 0, 1.7, '#6f7478', .9); line(-9, 31, -.5, .7, '#d4d9dc', 1.3); line(31, 43, 1, 1.1, '#c9d0d4', .9);
      for (const u of [2, 13, 23]) line(u, u + 1.6, 0, 2.9, '#b08a3c', .7); line(-13, -9, 1, 2.2, '#55595c', .8);
      // A shako on its side; even cells French (red plume), odd British (white tuft).
      const sx = X, sy = Y + CELL, fr = i % 2 === 0, lean = (i / 16 - .5) * 2.4;
      const soft = g.createRadialGradient(0, 0, 0, 0, 0, 12); soft.addColorStop(0, 'rgba(18,16,8,.5)'); soft.addColorStop(1, 'rgba(18,16,8,0)');
      g.save(); g.translate(sx + 2, sy + 4.5); g.scale(1, .45); g.fillStyle = soft; g.fillRect(-12, -12, 24, 24); g.restore();
      g.save(); g.translate(sx, sy); g.rotate(lean + Math.PI / 2); g.scale(.82, .82);
      const felt = g.createLinearGradient(-7, 0, 7, 0); felt.addColorStop(0, '#4b4640'); felt.addColorStop(.35, '#2b2724'); felt.addColorStop(1, '#100e0d');
      g.fillStyle = '#0e0c0b'; g.beginPath(); g.ellipse(0, 7.6, 6.4, 3.4, 0, 0, Math.PI); g.fill();
      g.fillStyle = felt; g.beginPath(); g.moveTo(-5.4, 7); g.quadraticCurveTo(-5.6, 0, -7, -7); g.quadraticCurveTo(0, -4.6, 7, -7); g.quadraticCurveTo(5.6, 0, 5.4, 7); g.quadraticCurveTo(0, 9.6, -5.4, 7); g.fill();
      g.fillStyle = '#57514a'; g.beginPath(); g.ellipse(0, -7, 7, 2.5, 0, 0, TAU); g.fill(); g.fillStyle = '#26221f'; g.beginPath(); g.ellipse(0, -7, 5.9, 1.8, 0, 0, TAU); g.fill();
      g.strokeStyle = '#e8dfc8'; g.lineWidth = .9; g.beginPath(); g.moveTo(-6.3, -4.4); g.quadraticCurveTo(0, 2.4, 6.3, -4.4); g.stroke();
      g.fillStyle = '#b8923c'; g.beginPath(); g.ellipse(0, 2.6, 1.9, 2.3, 0, 0, TAU); g.fill(); g.fillStyle = fr ? '#a8342a' : '#eae3d2'; g.beginPath(); g.ellipse(.4, -9.6, 1.5, 3.1, .12, 0, TAU); g.fill(); g.restore();
      // A drum, rolled over: a round shell in the colours, two hoops, cords, and the pale skin at its end.
      const dx = X, dy = Y + CELL * 2; g.save(); g.translate(dx + 3, dy + 8); g.scale(1.5, .5); g.fillStyle = soft; g.fillRect(-12, -12, 24, 24); g.restore();
      g.save(); g.translate(dx, dy); g.rotate((i / 16 - .5) * 1.2); g.scale(.9, .9);
      const shell = g.createLinearGradient(0, -10, 0, 10), shade = ['rgba(255,244,214,.24)', 'rgba(255,244,214,.05)', 'rgba(8,6,4,.55)']; shade.forEach((q, n) => shell.addColorStop([0, .4, 1][n], q));
      const round = (x0, x1) => { g.beginPath(); g.moveTo(x0, -9.5); g.lineTo(x1, -9.5); g.ellipse(x1, 0, 3.6, 9.5, 0, -Math.PI / 2, Math.PI / 2); g.lineTo(x0, 9.5); g.ellipse(x0, 0, 3.6, 9.5, 0, Math.PI / 2, Math.PI * 1.5); g.fill(); };
      g.fillStyle = '#9a7430'; round(-11, 11); g.fillStyle = fr ? '#2b4590' : '#98291f'; round(-7.5, 7.5); g.strokeStyle = '#e6dcc2'; g.lineWidth = .8; g.beginPath(); for (let k = 0; k < 4; k++) { const y = -8.4 + k * 4; g.moveTo(-9, y); g.lineTo(9, y + 2); g.lineTo(-9, y + 4); } g.stroke();
      g.fillStyle = shell; round(-11, 11); g.fillStyle = '#7d5c26'; g.beginPath(); g.ellipse(11, 0, 3.9, 9.8, 0, 0, TAU); g.fill(); g.fillStyle = '#e4dac0'; g.beginPath(); g.ellipse(11.3, 0, 3, 8.5, 0, 0, TAU); g.fill(); g.restore();
    }
    return c;
  }
  // Source cell of a piece on the sheet: [canvas, x, y, size].
  function cell(k) { const c = sheet(), i = k.kind === 'musket' ? k.turn : k.turn & 14 | (k.side === 'france' ? 0 : 1); return [c, i * CELL, ROWS[k.kind] * CELL, CELL]; }
  function reset() { horses.length = kit.length = 0; last = listen = 0; for (const k of Object.keys(stats)) stats[k] = 0; }
  root.__BATTLE_REMAINS_V1__ = Object.freeze({ version: '1.0', parts, lies, bolt, flees, drop, update, frame, cell, scale: 50, horses: () => horses, kit: () => kit, reset, stats: () => ({ ...stats, horses: horses.length, kit: kit.length }) });
})(window);
