'use strict';
// Adaptive resolution. Nearly all of a frame is spent filling pixels (the
// ground, the scenery, the weather and light layers, the clouds), so a frame's
// cost follows the size of the canvas. The render budget fixes that size once;
// this governor watches the frame rate and draws a step less sharp when frames
// run long (below about 30 a second), and a step sharper again when there is
// room. A screen shows frames at whole ticks (17, 33, 50 ms), so one step less
// may not show in the time yet: a second one is tried before it is undone. If
// that does not make frames faster either (the simulation is what is slow), it
// goes back and leaves the resolution alone, longer each time.
// Where frames are capped at 30 a second (lichte modus) a phone that needs its
// whole time for every frame shows 30 a second all the same, and gets hot, until
// it slows itself down. Busy like that for a while, it draws a step less sharp
// too, so that it has time to rest between two frames.
// Only the canvas is scaled: CSS pixels, input and the HUD are untouched.
// Off with ?autores=0; automated test browsers keep the fixed budget unless
// they ask for it with ?autores=1.
(function installAdaptiveResolution(root) {
  const budget = root.__MOBILE_RENDER_BUDGET_V1__;
  if (!budget?.setScale || root.__ADAPTIVE_RESOLUTION_V1__) return;
  const params = new URLSearchParams(location.search);
  const enabled = params.get('autores') === '1' || (params.get('autores') !== '0' && !navigator.webdriver);
  const STEPS = [1, 0.85, 0.72, 0.6, 0.5];
  const SLOW_MS = 38, FAST_MS = 24;              // usual frame: step down above, up below
  const WINDOW_MS = 1500, UP_AFTER = 4;          // windows of frames; up only after 6 s of room
  const BUSY_MS = 28, BUSY_FOR = 40000, EASY_STEP = 2, EASY_FOR = 180000;   // capped frames without rest; how long before that counts; the lowest step for it; no sharper after it for
  const HOLD_MS = 30000, HOLD_MOST = 300000;
  const SETTLE_MS = 1200;                        // frames right after a change are not judged
  const stats = { windows: 0, down: 0, up: 0, reverted: 0, eased: 0, lastMedian: 0 };
  let step = 0, frames = [], windowStart = 0, last = 0, settleUntil = 0, goodWindows = 0;
  let trial = null;              // { from, before, least } after a step down, to check it helped
  let hold = HOLD_MS;            // how long the next hold lasts
  let easeHold = 0, easeFor = HOLD_MS * 2;   // the same for a phone that only wants some rest
  let busySince = 0;             // when frames began to take all their time
  let quick = false;             // the screen has shown frames faster than 30 a second
  let holdUntil = 0;             // no steps down before this (a lower resolution did not help)
  let upBlockedUntil = 0;        // no steps up before this (the last step up was too much)
  let lastUpAt = -Infinity;

  function setStep(next, reason) {
    step = Math.max(0, Math.min(STEPS.length - 1, next));
    budget.setScale(STEPS[step], reason);
    settleUntil = performance.now() + SETTLE_MS;
    frames = []; windowStart = 0;
  }
  function judge(median, now) {
    stats.windows++; stats.lastMedian = Math.round(median * 10) / 10;
    // Did the last step down help? Less than a tenth faster: undo it and hold.
    if (trial) {
      const helped = median < trial.before * 0.9;
      if (!helped && step < trial.least) { stats.down++; setStep(step + 1, 'adaptive-down'); return; }
      if (!helped) {
        stats.reverted++; busySince = 0;
        // Rest that could not be had is no reason to wait when frames become slow.
        if (trial.ease) { easeHold = now + easeFor; easeFor = Math.min(HOLD_MOST * 2, easeFor * 2); } else { holdUntil = now + hold; hold = Math.min(HOLD_MOST, hold * 2); }
        setStep(trial.from, 'adaptive-revert'); trial = null; return;
      }
      if (trial.ease) easeFor = HOLD_MS * 2; else hold = HOLD_MS;
      trial = null;
    }
    if (median > SLOW_MS) {
      goodWindows = 0; busySince = 0;
      // Straight after a step up: that was too sharp, stay lower for a minute.
      if (now - lastUpAt < 8000) upBlockedUntil = now + 60000;
      if (now >= holdUntil && step < STEPS.length - 1) { stats.down++; trial = { from: step, before: median, least: Math.min(STEPS.length - 1, step + 2) }; setStep(step + 1, 'adaptive-down'); }
      return;
    }
    if (median > BUSY_MS && quick && root.__NRTS_FRAME_CAP__?.()) {
      goodWindows = 0; if (!busySince) busySince = now;
      if (now - busySince >= BUSY_FOR && now >= easeHold && step < EASY_STEP) {
        stats.eased++; busySince = 0; upBlockedUntil = now + EASY_FOR; trial = { from: step, before: median, least: EASY_STEP, ease: true }; setStep(step + 1, 'adaptive-ease');
      }
      return;
    }
    busySince = 0;
    if (median < FAST_MS && step > 0 && now >= upBlockedUntil) {
      if (++goodWindows >= UP_AFTER) { goodWindows = 0; stats.up++; lastUpAt = now; setStep(step - 1, 'adaptive-up'); }
    } else goodWindows = 0;
  }
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = now - last; last = now;
    if (dt > 4 && dt < 24) quick = true;
    // A hidden tab, a stall or loading pictures says nothing about drawing.
    if (!enabled || document.hidden || dt <= 0 || dt > 400 || now < settleUntil || !root.__ISO_ASSETS_READY__) return;
    if (!windowStart) windowStart = now;
    frames.push(dt);
    if (now - windowStart >= WINDOW_MS && frames.length >= 8) {
      const sorted = frames.slice().sort((a, b) => a - b);
      // The mean without the slowest tenth: half the frames late is slow too, one hitch is not.
      const n = Math.ceil(sorted.length * 0.9); let sum = 0; for (let i = 0; i < n; i++) sum += sorted[i];
      judge(sum / n, now);
      frames = []; windowStart = now;
    }
  }
  requestAnimationFrame(t => { last = t; tick(t); });
  root.__ADAPTIVE_RESOLUTION_V1__ = Object.freeze({
    version: '1.0', enabled, steps: STEPS,
    state: () => ({ enabled, step, scale: STEPS[step], renderDpr: budget.state()?.renderDpr, holding: performance.now() < holdUntil, ...stats }),
    // For tests and the test field: judge a window of this median frame time now.
    judge: (median, now = performance.now()) => judge(median, now),
    setStep: n => setStep(n, 'manual')
  });
})(window);
