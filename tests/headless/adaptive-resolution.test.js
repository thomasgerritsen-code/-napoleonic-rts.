'use strict';
// The governor of the resolution on model phones: what a frame costs is a fixed part and a part
// that goes with the number of pixels, and a frame is shown at the next tick of the screen.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../src/systems/performance/adaptive-resolution-v1.js'), 'utf8');

function phone({ fixed, pixels, hz = 60, seconds = 60, heat = 0, cap = 30 }) {
  let now = 0, scale = 1, callbacks = [], changes = 0, warm = 0; const steps = [], shown = [];
  const root = { __ISO_ASSETS_READY__: false, __NRTS_FRAME_CAP__: () => cap, location: { search: '' }, navigator: {}, document: { hidden: false }, performance: { now: () => now }, URLSearchParams,
    requestAnimationFrame: f => callbacks.push(f), __MOBILE_RENDER_BUDGET_V1__: { setScale(k) { if (k !== scale) { scale = k; changes++; steps.push([Math.round(now / 1000), k]); } }, state: () => ({}) } };
  root.window = root; vm.runInNewContext(source, root);
  const tick = 1000 / hz; let drawn = -1e9;
  while (now < seconds * 1000) {
    const list = callbacks; callbacks = []; for (const f of list) f(now);
    let cost = 1; if (now > 1000) root.__ISO_ASSETS_READY__ = true;      // first the loading screen
    if (now > 1000 && (!cap || now - drawn >= 1000 / cap - 4)) { shown.push([now, now - drawn]); drawn = now; cost = (fixed + pixels * scale * scale) * (1 + warm); }
    const next = Math.ceil((now + cost) / tick - 1e-6) * tick, at = Math.max(next, now + tick);
    // Without rest it warms up, with rest it cools down; warm it is slower.
    if (heat) warm = Math.max(0, Math.min(heat, warm + (cost / (at - now) > .8 ? 1 : -1) * (at - now) / 120000 * heat));
    now = at;
  }
  const late = shown.filter(s => s[0] > seconds * 500).map(s => s[1]), mean = late.reduce((a, b) => a + b, 0) / late.length;
  return { scale, changes, steps, mean, stats: root.__ADAPTIVE_RESOLUTION_V1__.state() };
}

test('a graphics chip that is too slow gets fewer pixels, also when one step does not show yet', () => {
  for (const pixels of [30, 34, 38, 42, 46]) { const r = phone({ fixed: 8, pixels, seconds: 40 }); assert.ok(r.mean < 36, `${pixels}: ${r.mean} ${JSON.stringify(r.steps)}`); assert.equal(r.stats.reverted, 0); }
});
test('a phone with time to spare keeps its full sharpness', () => {
  const r = phone({ fixed: 5, pixels: 7, seconds: 600 }); assert.equal(r.scale, 1); assert.equal(r.changes, 0);
});
test('a phone that is busy all the time gets some rest before it is too hot', () => {
  const r = phone({ fixed: 7, pixels: 18, seconds: 900, heat: .8 }); assert.ok(r.stats.eased >= 1); assert.ok(r.mean < 34, `${r.mean}`); assert.ok(r.scale >= .72 && r.scale < 1, `${r.scale}`); assert.ok(r.changes <= 8, JSON.stringify(r.steps));
});
test('where the computing is what is slow the picture stays sharp, and is not tried over and over', () => {
  const r = phone({ fixed: 46, pixels: 1, seconds: 900 }); assert.equal(r.scale, 1); assert.ok(r.changes <= 18, JSON.stringify(r.steps));
});
test('a screen of 30 frames a second is not taken for a busy phone', () => {
  const r = phone({ fixed: 5, pixels: 7, hz: 30, seconds: 300 }); assert.equal(r.changes, 0);
});
