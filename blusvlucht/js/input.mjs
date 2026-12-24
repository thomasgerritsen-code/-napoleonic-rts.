// Keyboard, gamepad and touch, brought down to one set of controls.
import { clamp } from './world.mjs';

export function createInput(settings, act) {
  const keys = new Set(), stick = { x: 0, y: 0, id: null }, soft = { pitch: 0, roll: 0, yaw: 0 };
  const ctl = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, drop: false, brake: false, assist: true };
  let dropTouch = false, padHeld = {};
  const ACTIONS = { KeyC: 'camera', KeyP: 'pause', Escape: 'pause', KeyF: 'flaps', Enter: 'finish', KeyM: 'sound' };
  const FLY = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyB']);
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !act.playing()) return;
    if (FLY.has(e.code)) { keys.add(e.code); e.preventDefault(); }
    else if (ACTIONS[e.code] && !e.repeat) { if (act.run(ACTIONS[e.code])) e.preventDefault(); }
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); dropTouch = false; stick.x = stick.y = 0; stick.id = null; });

  const $ = id => document.getElementById(id), base = $('stick'), knob = $('knob');
  const moveStick = e => {
    const r = base.getBoundingClientRect(), R = r.width / 2, dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R, l = Math.max(1, Math.hypot(dx, dy));
    stick.x = dx / l; stick.y = dy / l; knob.style.transform = `translate(${stick.x * R * 0.62}px,${stick.y * R * 0.62}px)`;
  };
  base.addEventListener('pointerdown', e => { stick.id = e.pointerId; base.setPointerCapture(e.pointerId); moveStick(e); e.preventDefault(); });
  base.addEventListener('pointermove', e => { if (e.pointerId === stick.id) moveStick(e); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) base.addEventListener(t, e => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; } });
  const drop = $('dropBtn');
  drop.addEventListener('pointerdown', e => { dropTouch = true; drop.setPointerCapture(e.pointerId); e.preventDefault(); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) drop.addEventListener(t, () => { dropTouch = false; });
  const slider = $('gas');
  slider.addEventListener('input', () => { ctl.throttle = slider.value / 100; });
  for (const el of [base, drop]) el.addEventListener('contextmenu', e => e.preventDefault());

  return {
    ctl, keys,
    reset(throttle) { ctl.throttle = throttle; soft.pitch = soft.roll = soft.yaw = 0; keys.clear(); dropTouch = false; },
    read(dt) {
      const k = c => keys.has(c) ? 1 : 0, flip = settings.invert ? -1 : 1;
      let pitch = (k('ArrowUp') - k('ArrowDown')) * flip, roll = k('ArrowRight') - k('ArrowLeft'), yaw = k('KeyD') - k('KeyA'), gas = k('KeyW') - k('KeyS'), rain = k('Space');
      // Keys ease in and out, so a tap is a small correction.
      for (const [n, v] of [['pitch', pitch], ['roll', roll], ['yaw', yaw]]) soft[n] += clamp(v - soft[n], -dt * (v ? 3 : 5), dt * (v ? 3 : 5));
      ({ pitch, roll, yaw } = soft);
      const curve = v => Math.sign(v) * Math.max(0, Math.abs(v) - 0.08) ** 1.4 * 1.12;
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
      Object.assign(ctl, { pitch, roll, yaw, drop: !!rain || dropTouch, brake: !!k('KeyB'), assist: settings.assist });
      return ctl;
    }
  };
}
