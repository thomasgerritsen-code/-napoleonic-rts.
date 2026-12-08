'use strict';
// Lichte modus (light mode): the same battle, drawn and loaded with less.
// On by default for players; off in automated test browsers (so the full
// presentation stays covered), unless they ask for ?licht=1. ?licht=0 / 1
// overrides for one visit; the start menu's switch is remembered on the device.
// It changes only what is loaded and drawn, never the simulation, so players
// with and without it play the same battle together online.
(function installLightMode(root) {
  const params = new URLSearchParams(root.location?.search || '');
  const KEY = 'nrts-licht';
  let stored = null;
  try { stored = root.localStorage?.getItem(KEY); } catch (_) { stored = null; }
  const asked = params.get('licht');
  const automated = !!root.navigator?.webdriver;
  const on = asked === '1' ? true : asked === '0' ? false : stored === '1' ? true : stored === '0' ? false : !automated;
  const reason = asked != null ? 'url' : stored != null ? 'saved' : automated ? 'test-browser' : 'default';
  root.__LIGHT_MODE__ = Object.freeze({
    on, reason,
    // Remembered for the next battle (the start menu's switch).
    save(value) { try { root.localStorage?.setItem(KEY, value ? '1' : '0'); } catch (_) { /* private mode */ } },
    saved() { return stored === '1' ? true : stored === '0' ? false : null; },
  });
})(typeof window !== 'undefined' ? window : globalThis);
