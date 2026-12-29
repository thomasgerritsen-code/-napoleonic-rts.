'use strict';
// What a fight leaves behind and lets loose (iso view, full mode). Scenery only: nothing
// here is hit, blocks a way or touches the battle, so it runs by itself on every screen.
//   - a rider shot from the saddle: the man falls, his horse bolts, runs itself tired,
//     walks on and in the end stands grazing; gunfire near it sets it off again;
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
  const CELL = 96, ROWS = { musket: 0, shako: 1, drum: 2 }; let art = null;
  function sheet() {
    if (art) return art;
    const c = art = document.createElement('canvas'); c.width = CELL * 16; c.height = CELL * 3; const g = c.getContext('2d'); g.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, X = CELL * i + CELL / 2, Y = CELL / 2;
      const line = (from, to, w, colour, dy = 0) => { g.strokeStyle = colour; g.lineWidth = w; g.beginPath(); g.moveTo(X + Math.cos(a) * from, Y + Math.sin(a) * from * .5 + dy); g.lineTo(X + Math.cos(a) * to, Y + Math.sin(a) * to * .5 + dy); g.stroke(); };
      line(-34, 40, 4, 'rgba(20,16,8,.35)', 3); line(-36, -22, 6, '#4a2d18'); line(-24, 24, 4, '#63401f'); line(-14, 34, 1.6, '#b9bcc0', -1); line(34, 43, 1.2, '#dfe3e6', -1); line(-13, -10, 4, '#c5a04a');
      // A shako on its side; even cells French (red-white-blue cockade), odd British (white tuft).
      const sx = X, sy = Y + CELL, fr = i % 2 === 0, lean = (i / 16 - .5) * 2.4;
      g.fillStyle = 'rgba(20,16,8,.35)'; g.beginPath(); g.ellipse(sx + 3, sy + 7, 12, 4.5, 0, 0, 7); g.fill();
      g.save(); g.translate(sx, sy); g.rotate(lean + Math.PI / 2); g.fillStyle = '#191716'; g.beginPath(); g.moveTo(-5.5, 8); g.lineTo(-7.5, -8); g.lineTo(7.5, -8); g.lineTo(5.5, 8); g.closePath(); g.fill();
      g.fillStyle = '#35312d'; g.beginPath(); g.ellipse(0, -8, 7.5, 3, 0, 0, 7); g.fill(); g.fillStyle = '#c9a33c'; g.fillRect(-2.5, -3, 5, 5); g.fillStyle = fr ? '#b03a2e' : '#f1ebdd'; g.fillRect(-1.5, -13, 3, 6); g.restore();
      // A drum, rolled over.
      const dx = X, dy = Y + CELL * 2; g.fillStyle = 'rgba(20,16,8,.35)'; g.beginPath(); g.ellipse(dx + 3, dy + 9, 16, 5, 0, 0, 7); g.fill();
      g.save(); g.translate(dx, dy); g.rotate((i / 16 - .5) * 1.2); g.fillStyle = '#b8862f'; g.fillRect(-11, -10, 22, 19); g.fillStyle = fr ? '#2b4590' : '#a32c2c'; g.fillRect(-7, -10, 14, 19);
      g.strokeStyle = '#efe6cf'; g.lineWidth = 1; g.beginPath(); for (let k = 0; k < 5; k++) { g.moveTo(-7, -9 + k * 4); g.lineTo(7, -7 + k * 4); } g.stroke(); g.fillStyle = '#efe6cf'; g.beginPath(); g.ellipse(11, -.5, 4, 9.5, 0, 0, 7); g.fill(); g.restore();
    }
    return c;
  }
  // Source cell of a piece on the sheet: [canvas, x, y, size].
  function cell(k) { const c = sheet(), i = k.kind === 'musket' ? k.turn : k.turn & 14 | (k.side === 'france' ? 0 : 1); return [c, i * CELL, ROWS[k.kind] * CELL, CELL]; }
  function reset() { horses.length = kit.length = 0; last = listen = 0; for (const k of Object.keys(stats)) stats[k] = 0; }
  root.__BATTLE_REMAINS_V1__ = Object.freeze({ version: '1.0', parts, bolt, flees, drop, update, frame, cell, scale: 50, horses: () => horses, kit: () => kit, reset, stats: () => ({ ...stats, horses: horses.length, kit: kit.length }) });
})(window);
