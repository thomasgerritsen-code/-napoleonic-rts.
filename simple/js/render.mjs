// The 2.5D picture: the ground seen from about 30 degrees above (a metre north
// to south shows half as long as west to east), everything standing on it
// drawn back to front with the Blender sprites.
import { DIRS, SPRITE_PPM } from './assets.mjs';
import { WORLD } from './world.mjs';
import { KINDS } from './sim.mjs';

export const SQ = 0.5;          // north-south foreshortening
const LIFT = 0.866;             // a metre up shows this many metres higher on screen
export const MEN = 2.0;         // figures are drawn this much larger than life, to be read
const PROP_SCALE = { cottage: 1.6, farmhouse: 1.6, barn: 1.6, well: 1.6, haystack: 1.5, fence: 1.5 };
const FPS = { cheer: 6, crawl: 5, idle: 2, march: 10, aim: 2, fire: 9, reload: 5, charge: 12, thrust: 9, rout: 11, command: 3,
  walk: 8, trot: 12, gallop: 14, slash: 9, roll: 8, load: 4, ram: 5, touch: 4, ready: 2, haul: 8 };
const ONCE = new Set(['fire', 'thrust', 'slash']);
const dirOf = a => ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;

export function makeCamera(w, h) {
  const zoom = Math.max(3.2, Math.min(8.5, w / 170));
  // Behind the French line, looking north at the British.
  return { x: WORLD.w / 2, y: WORLD.h - 190, zoom, min: 1.2, max: 16 };
}
export const toScreen = (cam, W, H, x, y) => [(x - cam.x) * cam.zoom + W / 2, (y - cam.y) * cam.zoom * SQ + H / 2];
export const toWorld = (cam, W, H, px, py) => ({ x: (px - W / 2) / cam.zoom + cam.x, y: (py - H / 2) / (cam.zoom * SQ) + cam.y });
export function clampCamera(cam, W, H) {
  cam.zoom = Math.max(Math.max(cam.min, W / (WORLD.w + 80)), Math.min(cam.max, cam.zoom));
  const hw = W / 2 / cam.zoom, hh = H / 2 / (cam.zoom * SQ);
  cam.x = hw * 2 >= WORLD.w ? WORLD.w / 2 : Math.max(hw - 20, Math.min(WORLD.w - hw + 20, cam.x));
  cam.y = hh * 2 >= WORLD.h ? WORLD.h / 2 : Math.max(hh - 30, Math.min(WORLD.h - hh + 40, cam.y));
}

// A soft round puff of powder smoke, drawn once and laid at every puff.
function puffSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(236,233,224,.95)'); grad.addColorStop(0.55, 'rgba(214,210,200,.55)'); grad.addColorStop(1, 'rgba(200,196,188,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return c;
}

export function makeRenderer(canvas, assets, ground) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const puff = puffSprite();
  const stats = { drawn: 0, ms: 0 };
  let W = 0, H = 0, dpr = 1;

  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    // Phones draw at most 2 pixels a point: sharp enough, and a third of 3x the work.
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }

  function frameOf(atlas, anim, dir, t) {
    const list = atlas && (atlas.anims[anim + '_' + DIRS[dir]] || atlas.anims['idle_' + DIRS[dir]]);
    if (!list || !list.length) return null;
    const n = Math.floor(t * (FPS[anim] || 6));
    return list[ONCE.has(anim) ? Math.min(list.length - 1, n) : n % list.length];
  }
  // The smallest prepared copy still at least as large as it is drawn
  // (screen pixels, so the canvas's own pixel ratio counts).
  const levelFor = (levels, s) => Math.max(0, Math.min(levels.length - 1, Math.floor(Math.log2(1 / Math.max(1e-6, s * dpr)))));
  function sprite(atlas, f, X, Y, scale, alpha = 1) {
    if (!f) return;
    const s = scale / atlas.scale, L = levelFor(atlas.levels, s), m = 1 / (1 << L);
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(atlas.levels[L], f.x * m, f.y * m, f.w * m, f.h * m, X - f.px * s, Y - f.py * s, f.w * s, f.h * s);
    if (alpha !== 1) ctx.globalAlpha = 1;
    stats.drawn++;
  }
  // A side's role sheets with a troop type's sheets, merged once.
  const merged = new Map();
  function sheets(side, type) {
    const key = side + ':' + type, set = assets.sets[key];
    let m = merged.get(key);
    if (!m || m.set !== set) { m = { set, A: { ...assets[side], ...set } }; merged.set(key, m); }
    return m.A;
  }
  // The atlas and animation a man is drawn with.
  function look(side, u) {
    // Roles (officer, drummer, ensign) per side; the men by their troop type.
    const A = sheets(side, u.reg.type);
    switch (u.type) {
      case 'officer': return [A.officer, u.anim === 'march' ? 'march' : u.anim === 'command' ? 'command' : 'idle'];
      case 'drummer': return [A.drummer, u.anim === 'march' ? 'march' : u.anim === 'command' ? 'command' : 'idle'];
      case 'ensign': return [A.ensign, u.anim === 'march' ? 'march' : u.anim === 'command' ? 'command' : 'idle'];
      case 'cav': return u.anim === 'gallop' || u.anim === 'slash' ? [A.cavfight, u.anim] : [A.cav, u.anim];
      case 'gun': return [A.gun, u.anim === 'fire' ? 'fire' : u.anim === 'roll' ? 'roll' : 'idle'];
      default:
        if (u.anim === 'charge' || u.anim === 'thrust') return [A.combat, u.anim];
        if (u.anim === 'rout' || u.anim === 'cheer') return [A.morale, u.anim];
        return [A.inf, u.anim];
    }
  }

  function draw(game, cam, ui) {
    const t0 = performance.now();
    stats.drawn = 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = '#34452a'; ctx.fillRect(0, 0, W, H);
    const [gx, gy] = toScreen(cam, W, H, 0, 0);
    ctx.drawImage(ground.canvas, gx, gy, WORLD.w * cam.zoom, WORLD.h * cam.zoom * SQ);
    const k = cam.zoom / SPRITE_PPM, men = k * MEN, lift = cam.zoom * LIFT;
    const onScreen = (X, Y, r) => X > -r && X < W + r && Y > -r * 0.5 && Y < H + r * 1.6;

    // Rings under each army's men, then selection marks.
    const rings = { fr: new Path2D(), br: new Path2D() };
    for (const u of game.units) {
      const [X, Y] = toScreen(cam, W, H, u.x, u.y);
      if (!onScreen(X, Y, 40)) continue;
      const r = (u.type === 'cav' ? 1.6 : u.type === 'gun' ? 2.2 : 0.7) * cam.zoom;
      rings[u.side].moveTo(X + r, Y); rings[u.side].ellipse(X, Y, r, r * SQ, 0, 0, Math.PI * 2);
    }
    ctx.fillStyle = 'rgba(70,110,235,.35)'; ctx.fill(rings.fr);
    ctx.fillStyle = 'rgba(230,60,50,.35)'; ctx.fill(rings.br);
    for (const reg of ui.selected) drawSelection(game, cam, reg);

    // Everything standing, back to front.
    const list = [];
    for (const p of game.world.props) {
      const [X, Y] = toScreen(cam, W, H, p.x, p.y);
      if (!onScreen(X, Y, 260)) continue;
      list.push({ y: p.y, X, Y, p });
    }
    for (const c of game.corpses) {
      const [X, Y] = toScreen(cam, W, H, c.x, c.y);
      if (!onScreen(X, Y, 60)) continue;
      list.push({ y: c.y - 0.5, X, Y, c });
    }
    for (const u of game.units) {
      const [X, Y] = toScreen(cam, W, H, u.x, u.y);
      if (!onScreen(X, Y, 80)) continue;
      list.push({ y: u.y, X, Y, u });
    }
    list.sort((a, b) => a.y - b.y);
    for (const d of list) {
      if (d.p) {
        const prop = game.assets.props[d.p.kind]; if (!prop) continue;
        const s = cam.zoom / prop.ppm * d.p.scale * (PROP_SCALE[d.p.kind] || 1.3);
        ctx.drawImage(prop.levels[levelFor(prop.levels, s)], d.X - prop.px * s, d.Y - prop.py * s, prop.w * s, prop.h * s); stats.drawn++;
      } else if (d.c) drawCorpse(d.c, d.X, d.Y, men);
      else drawMan(game, d.u, d.X, d.Y, men);
    }

    // Shots, smoke and dust over the scene.
    for (const e of game.effects) {
      if (e.kind === 'ball') {
        // A round shot: a dark ball on a shallow arc, with a faint streak behind.
        const p = e.t / e.life, x = e.x0 + (e.x1 - e.x0) * p, y = e.y0 + (e.y1 - e.y0) * p, h = 2 + Math.sin(p * Math.PI) * 6;
        const [X, Y0] = toScreen(cam, W, H, x, y), Y = Y0 - h * lift;
        const q = Math.max(0, p - 0.12), [TX, TY0] = toScreen(cam, W, H, e.x0 + (e.x1 - e.x0) * q, e.y0 + (e.y1 - e.y0) * q);
        const TY = TY0 - (2 + Math.sin(q * Math.PI) * 6) * lift;
        ctx.strokeStyle = 'rgba(60,55,50,.35)'; ctx.lineWidth = Math.max(1, cam.zoom * 0.18);
        ctx.beginPath(); ctx.moveTo(TX, TY); ctx.lineTo(X, Y); ctx.stroke();
        ctx.fillStyle = '#1e1c1a'; ctx.beginPath(); ctx.arc(X, Y, Math.max(1.5, cam.zoom * 0.22), 0, 7); ctx.fill();
        continue;
      }
      if (e.kind !== 'dirt' || e.t < 0) continue;
      const [X, Y] = toScreen(cam, W, H, e.x, e.y), p = e.t / e.life;
      ctx.globalAlpha = (1 - p) * 0.8; ctx.fillStyle = '#6b5638';
      for (let i = 0; i < 5; i++) { const a = i * 1.26; ctx.beginPath(); ctx.arc(X + Math.cos(a) * p * 9, Y - p * 14 - Math.sin(a) * p * 5, (2 + p * 6) * cam.zoom / 5, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    for (const s of game.smoke) {
      const [X, Y0] = toScreen(cam, W, H, s.x, s.y), Y = Y0 - (s.z + s.t * 0.6) * lift;
      if (!onScreen(X, Y, 80)) continue;
      const p = s.t / s.life, r = s.r * cam.zoom;
      if (s.flash && s.t < 0.08) {
        const f = Math.max(2.5, r * 0.4), grad = ctx.createRadialGradient(X, Y, 0, X, Y, f);
        grad.addColorStop(0, 'rgba(255,250,210,1)'); grad.addColorStop(0.4, 'rgba(255,190,80,.9)'); grad.addColorStop(1, 'rgba(255,120,30,0)');
        ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(X, Y, f, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = Math.max(0, (1 - p) * 0.55);
      ctx.drawImage(puff, X - r, Y - r * 0.8, r * 2, r * 1.6);
      ctx.globalAlpha = 1;
    }
    for (const reg of game.regs) drawBanner(game, cam, reg, ui.selected.has(reg));
    if (ui.drag) drawDrag(cam, ui.drag);
    if (ui.box) {
      const b = ui.box; ctx.strokeStyle = 'rgba(255,225,120,.9)'; ctx.fillStyle = 'rgba(255,225,120,.12)'; ctx.lineWidth = 1.5;
      ctx.fillRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      ctx.strokeRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
    }
    stats.ms = stats.ms * 0.9 + (performance.now() - t0) * 0.1;
  }

  function drawMan(game, u, X, Y, men) {
    const side = u.side, [atlas, anim] = look(side, u), dir = dirOf(u.facing);
    if (u.type === 'gun') {
      sprite(atlas, frameOf(atlas, anim, dir, u.animT), X, Y, men * 0.9);
      // Two gunners at the gun's trail.
      const reg = u.reg, A = assets[side].gunner, fx = Math.cos(u.facing), fy = Math.sin(u.facing);
      const job = reg.moving ? ['haul', 'haul'] : reg.state === 'reload' ? ['load', 'ram'] : reg.state === 'aim' ? ['ready', 'touch'] : ['idle', 'idle'];
      [[-1, 1], [-1, -1]].forEach(([back, side2], i) => {
        const wx = u.x + fx * back * 2.6 - fy * side2 * 1.6, wy = u.y + fy * back * 2.6 + fx * side2 * 1.6;
        const [GX, GY] = toScreen(game.cam, W, H, wx, wy);
        sprite(A, frameOf(A, job[i], dir, u.animT + i * 0.3), GX, GY, men);
      });
      return;
    }
    sprite(atlas, frameOf(atlas, anim, dir, u.animT + u.seed), X, Y, men);
  }
  function drawCorpse(c, X, Y, men) {
    const A = sheets(c.side, c.unitType), dir = dirOf(c.facing);
    if (c.type === 'officer' || c.type === 'drummer' || c.type === 'ensign') {
      const F = assets.sets[c.side + ':line']?.fallen || Object.values(assets.sets).find(x => x.fallen && x.fallen)?.fallen;
      if (F) { const list = F.anims['die_' + DIRS[dir]]; sprite(F, list[Math.min(list.length - 1, Math.floor(c.t * 7))], X, Y, men); }
      return;
    }
    if (c.type === 'gun') { sprite(A.gun, frameOf(A.gun, 'idle', dir, 0), X, Y, men * 0.9, 0.55); return; }
    if (c.type === 'cav') { sprite(A.cavfight, frameOf(A.cavfight, 'die', dir, Math.min(c.t, 0.5)), X, Y, men); return; }
    // Still crawling back: the wounded man on his elbows.
    if (c.crawl && c.t < c.crawl.time) { sprite(A.morale, frameOf(A.morale, 'crawl', dir, c.t), X, Y, men); return; }
    const kind = ['die', 'diefwd', 'dieside'][c.variant % 3];
    const list = A.fallen.anims[kind + '_' + DIRS[dir]] || A.fallen.anims['die_' + DIRS[dir]];
    const f = list[Math.min(list.length - 1, Math.floor((c.crawl ? c.t - c.crawl.time + 1 : c.t) * 7))];
    sprite(A.fallen, f, X, Y, men);
  }
  function drawSelection(game, cam, reg) {
    ctx.strokeStyle = 'rgba(255,225,120,.95)'; ctx.lineWidth = 1.5;
    for (const u of reg.units) {
      const [X, Y] = toScreen(cam, W, H, u.x, u.y), r = (u.type === 'cav' ? 1.9 : u.type === 'gun' ? 2.6 : 0.95) * cam.zoom;
      ctx.beginPath(); ctx.ellipse(X, Y, r, r * SQ, 0, 0, Math.PI * 2); ctx.stroke();
    }
    const goal = reg.dest || (reg.target && { x: reg.target.x, y: reg.target.y, attack: true });
    if (!goal) return;
    const [ax, ay] = toScreen(cam, W, H, reg.cx ?? reg.x, reg.cy ?? reg.y), [bx, by] = toScreen(cam, W, H, goal.x, goal.y);
    ctx.setLineDash([6, 5]); ctx.strokeStyle = goal.attack ? 'rgba(235,70,55,.9)' : 'rgba(245,220,112,.85)';
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
    if (!goal.attack) {
      ctx.strokeStyle = '#2b2118'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - 26); ctx.stroke();
      ctx.fillStyle = '#2c4fb8'; ctx.beginPath(); ctx.moveTo(bx, by - 26); ctx.lineTo(bx + 14, by - 21); ctx.lineTo(bx, by - 16); ctx.fill();
    }
  }
  // Over each regiment: its strength and morale, in its side's colour.
  function drawBanner(game, cam, reg, selected) {
    const [X, Y0] = toScreen(cam, W, H, reg.cx ?? reg.x, reg.cy ?? reg.y);
    const Y = Y0 - 3.2 * MEN * cam.zoom * LIFT - 6;
    if (X < -60 || X > W + 60 || Y < -20 || Y > H + 20) return;
    const w = 42, h = 5, strength = reg.units.length / reg.start;
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(X - w / 2 - 1, Y - 1, w + 2, h * 2 + 3);
    ctx.fillStyle = reg.side === 'fr' ? '#4a7af0' : '#e0473b'; ctx.fillRect(X - w / 2, Y, w * strength, h);
    ctx.fillStyle = reg.routing ? '#e8e0d0' : reg.morale > 60 ? '#7ed05a' : reg.morale > 35 ? '#e0c24a' : '#e07a3a';
    ctx.fillRect(X - w / 2, Y + h + 1, w * Math.max(0, reg.morale) / 100, h);
    if (selected || cam.zoom > 4) {
      ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = selected ? '#ffe08a' : 'rgba(255,255,255,.85)';
      ctx.fillText(reg.routing ? reg.name + ' — vlucht!' : reg.name, X, Y - 4);
    }
  }
  function drawDrag(cam, drag) {
    const [ax, ay] = toScreen(cam, W, H, drag.a.x, drag.a.y), [bx, by] = toScreen(cam, W, H, drag.b.x, drag.b.y);
    ctx.strokeStyle = 'rgba(255,225,120,.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    const a = Math.atan2(by - ay, bx - ax); ctx.fillStyle = 'rgba(255,225,120,.9)'; ctx.beginPath(); ctx.moveTo(bx, by);
    ctx.lineTo(bx - Math.cos(a - 0.4) * 12, by - Math.sin(a - 0.4) * 12); ctx.lineTo(bx - Math.cos(a + 0.4) * 12, by - Math.sin(a + 0.4) * 12); ctx.fill();
  }

  resize();
  return { draw, resize, stats, size: () => ({ W, H }) };
}

export { KINDS };
