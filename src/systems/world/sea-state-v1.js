'use strict';
// ---------- Sea state v1 (sea-v1.js) ----------
// How rough the sea is, 0 (a mirror) to 1 (a gale). It follows the weather - smooth in fog, choppy under
// cloud, wild in rain - with now and then a dry blow of its own, and winter seas run higher. Worked out from
// the clock and the weather alone, so both players of an online match see the same sea. Changes no rule.
(function installSeaState(root) {
  if (!root.__SEA_V1__ || root.__SEA_STATE_V1__) return;
  const UNDER = { clear: .1, overcast: .4, rain: .92, fog: .02 }, EVERY = 520, FIRST = 260, LASTS = 110, EASE = 25;
  const clamp = v => Math.max(0, Math.min(1, v)), ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };
  // The dry blow: gets up, holds and dies down again.
  function blow(now) { const at = ((now - FIRST) % EVERY + EVERY) % EVERY; return now < FIRST ? 0 : ease(at / EASE) * ease((LASTS - at) / EASE); }
  let forced = null, seen = NaN, value = 0;
  function rough() {
    if (forced !== null) return forced; if (seen === elapsed) return value; seen = elapsed;
    const w = root.__WEATHER_V1__?.state?.(), of = k => UNDER[k] ?? .1, under = w ? of(w.from) * (1 - w.blend) + of(w.kind) * w.blend : .1, fog = w?.fog || 0, snow = root.__SEASONS_V1__?.state?.().snow || 0;
    return value = clamp(under + Math.sin(elapsed / 37) * .07 + blow(elapsed) * .6 * (1 - fog) + snow * .1 * (1 - fog));
  }
  const label = () => { const r = rough(); return r > .8 ? 'storm op zee' : r > .5 ? 'ruwe zee' : ''; };
  // hold(1) keeps it so, hold(null) lets it go again (tests, trying things out).
  root.__SEA_STATE_V1__ = Object.freeze({ version: '1.0', rough, blow, label, hold: v => { forced = v === null ? null : clamp(v); seen = NaN; } });
})(window);
