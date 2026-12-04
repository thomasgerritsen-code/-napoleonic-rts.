// Mouse and touch. Tap a regiment to select it, tap the ground to march there,
// tap a foe to attack it. Drag to look around, pinch or wheel to zoom.
// To choose where a line faces: drag from the spot (mouse), or hold a finger
// still a moment on the ground, then drag (touch).
import { toWorld, toScreen, clampCamera, MEN, SQ } from './render.mjs';
import { orderMove, orderAttack, dist } from './sim.mjs';

export function installInput(canvas, state) {
  const pointers = new Map();
  let gesture = null;               // { kind: 'tap'|'pan'|'face'|'pinch', ... }
  const LONG_MS = 320, MOVE_PX = 10;
  const size = () => state.renderer.size();

  // The regiment of the man under a screen point (feet or body), or null.
  function hitRegiment(px, py) {
    const { W, H } = size(), cam = state.cam, game = state.game;
    let best = null, bd = Infinity;
    const reach = Math.max(20, 1.2 * cam.zoom * MEN);
    for (const u of game.units) {
      const [X, Y] = toScreen(cam, W, H, u.x, u.y);
      const body = Y - 0.9 * MEN * cam.zoom * 0.866;
      const d = Math.min(Math.hypot(px - X, py - Y), Math.hypot(px - X, py - body));
      if (d < reach && d < bd) { bd = d; best = u.reg; }
    }
    return best;
  }
  const local = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const world = p => { const { W, H } = size(); return toWorld(state.cam, W, H, p.x, p.y); };

  function select(reg, add) {
    const sel = state.game.selected;
    if (!add) sel.clear();
    if (add && sel.has(reg)) sel.delete(reg); else sel.add(reg);
    state.onSelect?.();
  }
  // March the selected regiments to a point, side by side across the way they go.
  function marchTo(at, facing = null) {
    const regs = [...state.game.selected].filter(r => !r.routing);
    if (!regs.length) return;
    let cx = 0, cy = 0; for (const r of regs) { cx += r.x; cy += r.y; } cx /= regs.length; cy /= regs.length;
    const face = facing ?? Math.atan2(at.y - cy, at.x - cx);
    const rx = -Math.sin(face), ry = Math.cos(face);
    regs.sort((a, b) => (a.x * rx + a.y * ry) - (b.x * rx + b.y * ry));
    const widths = regs.map(r => r.kind === 'gun' ? 34 : r.kind === 'cav' ? 26 : r.formation === 'column' ? 16 : 30);
    const total = widths.reduce((s, w) => s + w, 0) + (regs.length - 1) * 6;
    let off = -total / 2;
    regs.forEach((r, i) => {
      const lat = off + widths[i] / 2; off += widths[i] + 6;
      orderMove(r, at.x + rx * lat, at.y + ry * lat, regs.length > 1 || facing != null ? face : null);
    });
    state.onOrder?.('march', at);
  }
  let lastTap = { at: 0, reg: null };
  function tap(p, e) {
    const reg = hitRegiment(p.x, p.y), game = state.game;
    if (reg && reg.side === state.side) {
      // Two taps on a regiment: every regiment of its kind.
      const now = performance.now();
      if (lastTap.reg === reg && now - lastTap.at < 380) {
        game.selected.clear();
        for (const r of game.regs) if (r.side === state.side && r.kind === reg.kind && !r.routing) game.selected.add(r);
        state.onSelect?.(); lastTap = { at: 0, reg: null }; return;
      }
      lastTap = { at: now, reg };
      select(reg, e.shiftKey || e.ctrlKey || e.metaKey); return;
    }
    if (reg && game.selected.size) {
      for (const own of game.selected) orderAttack(own, reg);
      state.onOrder?.('attack', reg);
      return;
    }
    if (game.selected.size) marchTo(world(p));
  }

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* a pointer the browser no longer tracks */ }
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, zoom: state.cam.zoom };
      state.ui.drag = null;
      return;
    }
    if (pointers.size > 2) return;
    const mouse = e.pointerType === 'mouse';
    gesture = { kind: 'tap', start: p, last: p, at: performance.now(), mouse, button: e.button, onUnit: !!hitRegiment(p.x, p.y) };
    if (!mouse) gesture.timer = setTimeout(() => {
      // Held still on open ground with regiments selected: drag out the new front.
      if (gesture && gesture.kind === 'tap' && !gesture.onUnit && state.game.selected.size) {
        gesture.kind = 'face'; gesture.a = world(gesture.start); state.ui.drag = { a: gesture.a, b: gesture.a };
        navigator.vibrate?.(15);
      }
    }, LONG_MS);
  });
  canvas.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (!gesture) return;
    const cam = state.cam, { W, H } = size();
    if (gesture.kind === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const before = toWorld(cam, W, H, gesture.mid.x, gesture.mid.y);
      cam.zoom = gesture.zoom * d / Math.max(1, gesture.d); clampCamera(cam, W, H);
      const after = toWorld(cam, W, H, mid.x, mid.y);
      cam.x += before.x - after.x; cam.y += before.y - after.y; clampCamera(cam, W, H);
      gesture.mid = mid; gesture.zoom = cam.zoom; gesture.d = d;
      return;
    }
    const moved = Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y);
    if (gesture.kind === 'tap' && moved > MOVE_PX) {
      clearTimeout(gesture.timer);
      // Mouse: a left drag from open ground with regiments selected sets their front; else the map moves.
      if (gesture.mouse && gesture.button === 0 && !gesture.onUnit && state.game.selected.size && !e.shiftKey) {
        gesture.kind = 'face'; gesture.a = world(gesture.start);
      } else if (gesture.mouse && gesture.button === 0 && !gesture.onUnit) {
        // Left drag over open ground with nothing chosen (or with Shift): a box round regiments.
        gesture.kind = 'box'; gesture.add = e.shiftKey;
      } else gesture.kind = 'pan';
    }
    if (gesture.kind === 'pan') {
      cam.x -= (p.x - gesture.last.x) / cam.zoom; cam.y -= (p.y - gesture.last.y) / (cam.zoom * SQ); clampCamera(cam, W, H);
    } else if (gesture.kind === 'face') {
      state.ui.drag = { a: gesture.a, b: world(p) };
    } else if (gesture.kind === 'box') {
      state.ui.box = { x0: gesture.start.x, y0: gesture.start.y, x1: p.x, y1: p.y };
    }
    gesture.last = p;
  });
  const end = e => {
    if (!pointers.has(e.pointerId)) return;
    const p = local(e);
    pointers.delete(e.pointerId);
    if (!gesture) return;
    clearTimeout(gesture.timer);
    if (gesture.kind === 'pinch') { if (!pointers.size) gesture = null; return; }
    if (gesture.kind === 'tap' && e.type === 'pointerup' && !(gesture.mouse && gesture.button === 2)) tap(p, e);
    else if (gesture.kind === 'tap' && gesture.mouse && gesture.button === 2 && state.game.selected.size) {
      // Right click: march / attack, as many RTS games do.
      const reg = hitRegiment(p.x, p.y);
      if (reg && reg.side !== state.side) { for (const own of state.game.selected) orderAttack(own, reg); } else marchTo(world(p));
    } else if (gesture.kind === 'box') {
      const { W, H } = size(), cam = state.cam, game = state.game;
      const x0 = Math.min(gesture.start.x, p.x), x1 = Math.max(gesture.start.x, p.x), y0 = Math.min(gesture.start.y, p.y), y1 = Math.max(gesture.start.y, p.y);
      if (!gesture.add) game.selected.clear();
      for (const r of game.regs) {
        if (r.side !== state.side || r.routing) continue;
        if (r.units.some(u => { const [X, Y] = toScreen(cam, W, H, u.x, u.y); return X >= x0 && X <= x1 && Y >= y0 && Y <= y1; })) game.selected.add(r);
      }
      state.ui.box = null; state.onSelect?.();
    } else if (gesture.kind === 'face') {
      const a = gesture.a, b = world(p);
      if (dist(a, b) > 3) marchTo(a, Math.atan2(b.y - a.y, b.x - a.x)); else marchTo(a);
      state.ui.drag = null;
    }
    gesture = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const cam = state.cam, { W, H } = size(), p = local(e), before = toWorld(cam, W, H, p.x, p.y);
    cam.zoom *= Math.exp(-e.deltaY * 0.0015); clampCamera(cam, W, H);
    const after = toWorld(cam, W, H, p.x, p.y);
    cam.x += before.x - after.x; cam.y += before.y - after.y; clampCamera(cam, W, H);
  }, { passive: false });
  addEventListener('keydown', e => {
    const step = 40 / state.cam.zoom * 4, cam = state.cam, { W, H } = size();
    if (e.key === 'ArrowLeft' || e.key === 'a') cam.x -= step;
    else if (e.key === 'ArrowRight' || e.key === 'd') cam.x += step;
    else if (e.key === 'ArrowUp' || e.key === 'w') cam.y -= step * 2;
    else if (e.key === 'ArrowDown' || e.key === 's') cam.y += step * 2;
    else if (e.key === ' ') state.togglePause?.();
    else return;
    clampCamera(cam, W, H);
  });
  return { marchTo, hitRegiment };
}
