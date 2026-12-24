// Keyboard, mouse, gamepad and touch, brought down to one set of controls.
import { clamp } from './world.mjs';

export function createInput(settings, act) {
  const keys = new Set(), stick = { x: 0, y: 0, id: null }, soft = { pitch: 0, roll: 0, yaw: 0 };
  const ctl = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, drop: false, brake: false, assist: true };
  let dropTouch = false, padHeld = {};
  const mouse = { x: 0, y: 0, drop: false, seen: false };
  const ACTIONS = { KeyC: 'camera', KeyP: 'pause', Escape: 'pause', KeyF: 'flaps', Enter: 'finish', KeyM: 'sound' };
  const FLY = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyB']);
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !act.playing()) return;
    if (FLY.has(e.code)) { keys.add(e.code); e.preventDefault(); }
    else if (ACTIONS[e.code] && !e.repeat) { if (act.run(ACTIONS[e.code])) e.preventDefault(); }
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); dropTouch = mouse.drop = false; stick.x = stick.y = 0; stick.id = null; });

  const $ = id => document.getElementById(id), base = $('stick'), knob = $('knob');
  const centre = { x: 0, y: 0, R: 60 };
  const moveStick = e => {
    const { R } = centre, dx = (e.clientX - centre.x) / R, dy = (e.clientY - centre.y) / R, l = Math.max(1, Math.hypot(dx, dy));
    stick.x = dx / l; stick.y = dy / l; knob.style.transform = `translate(${stick.x * R * 0.62}px,${stick.y * R * 0.62}px)`;
  };
  // The stick comes to the thumb: it starts wherever the left hand lands.
  const zone = $('stickZone');
  zone.addEventListener('pointerdown', e => {
    if (stick.id !== null) return;
    const z = zone.getBoundingClientRect(), R = base.offsetWidth / 2;
    Object.assign(centre, { R, x: clamp(e.clientX, z.left + R + 6, z.right - R), y: clamp(e.clientY, z.top + R, z.bottom - R - 6) });
    base.style.left = `${centre.x - z.left - R}px`; base.style.top = `${centre.y - z.top - R}px`; base.style.bottom = 'auto';
    stick.id = e.pointerId; zone.setPointerCapture(e.pointerId); moveStick(e); e.preventDefault();
  });
  zone.addEventListener('pointermove', e => { if (e.pointerId === stick.id) moveStick(e); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, e => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; knob.style.transform = base.style.left = base.style.top = base.style.bottom = ''; } });
  const drop = $('dropBtn');
  drop.addEventListener('pointerdown', e => { dropTouch = true; drop.setPointerCapture(e.pointerId); e.preventDefault(); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) drop.addEventListener(t, () => { dropTouch = false; });
  const slider = $('gas');
  slider.addEventListener('input', () => { ctl.throttle = slider.value / 100; });
  for (const el of [zone, drop]) el.addEventListener('contextmenu', e => e.preventDefault());

  // Mouse: its place on the screen is the stick, the left button drops water.
  const view = $('view');
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { const R = Math.min(innerWidth, innerHeight) * 0.42; mouse.x = clamp((e.clientX - innerWidth / 2) / R, -1, 1); mouse.y = clamp((e.clientY - innerHeight / 2) / R, -1, 1); mouse.seen = true; } });
  view.addEventListener('pointerdown', e => { if (settings.mouse && e.pointerType === 'mouse' && e.button === 0 && act.playing()) mouse.drop = true; });
  addEventListener('pointerup', e => { if (e.button === 0) mouse.drop = false; });
  document.documentElement.addEventListener('pointerleave', () => { mouse.x = mouse.y = 0; });
  view.addEventListener('wheel', e => { if (act.playing()) { ctl.throttle = clamp(ctl.throttle - Math.sign(e.deltaY) * 0.05, 0, 1); e.preventDefault(); } }, { passive: false });

  return {
    ctl, keys,
    reset(throttle) { ctl.throttle = throttle; soft.pitch = soft.roll = soft.yaw = 0; keys.clear(); dropTouch = mouse.drop = false; mouse.seen = false; },
    read(dt) {
      const k = c => keys.has(c) ? 1 : 0, flip = settings.invert ? -1 : 1, sens = settings.sens;
      let pitch = (k('ArrowUp') - k('ArrowDown')) * flip, roll = k('ArrowRight') - k('ArrowLeft'), yaw = k('KeyD') - k('KeyA'), gas = k('KeyW') - k('KeyS'), rain = k('Space');
      // Keys ease in and out, so a tap is a small correction.
      // Reversing goes through the middle at once.
      for (const [n, v] of [['pitch', pitch], ['roll', roll], ['yaw', yaw]]) { const pace = dt * (v * soft[n] < 0 ? 9 : v ? 2.2 * sens : 5.5); soft[n] += clamp(v - soft[n], -pace, pace); }
      ({ pitch, roll, yaw } = soft);
      const curve = v => Math.sign(v) * Math.min(1, (Math.max(0, Math.abs(v) - 0.07) / 0.93) ** 1.6 * sens);
      if (settings.mouse && mouse.seen && !k('ArrowUp') && !k('ArrowDown') && !k('ArrowLeft') && !k('ArrowRight')) { roll = clamp(curve(mouse.x), -1, 1); pitch = clamp(curve(-mouse.y), -1, 1) * flip; }
      if (stick.id !== null) { roll = clamp(curve(stick.x), -1, 1); pitch = clamp(curve(-stick.y), -1, 1) * flip; }
      const pad = navigator.getGamepads?.().find?.(p => p?.connected);
      if (pad) {
        const [x = 0, y = 0, rx = 0] = pad.axes, b = i => pad.buttons[i]?.value || 0;
        if (Math.hypot(x, y) > 0.12) { roll = clamp(curve(x), -1, 1); pitch = clamp(curve(y), -1, 1) * flip; }
        if (Math.abs(rx) > 0.15) yaw = rx;
        gas += b(7) - b(6); rain = rain || b(0) > 0.5;
        for (const [i, name] of [[3, 'camera'], [9, 'pause'], [2, 'flaps'], [1, 'finish']]) { const on = b(i) > 0.5; if (on && !padHeld[i]) act.run(name); padHeld[i] = on; }
      }
      if (gas) { ctl.throttle = clamp(ctl.throttle + gas * dt * 0.55, 0, 1); }
      if (document.activeElement !== slider || gas) slider.value = ctl.throttle * 100;
      Object.assign(ctl, { pitch, roll, yaw, drop: !!rain || dropTouch || mouse.drop, brake: !!k('KeyB'), assist: settings.assist });
      return ctl;
    }
  };
}
