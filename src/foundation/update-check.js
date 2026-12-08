'use strict';
// Spel ververst zichzelf. A published copy knows the commit it was built from
// (deployment-info.js) and finds the newest one in version.json
// (scripts/stamp-version.js), which it reads now and then: shortly after
// opening, every ten minutes and when the page comes back into view.
// - Start menu: nothing to lose, so it reloads itself (once per new version).
// - In a battle: a small notice with Vernieuwen; the battle is never broken off.
// - Windows program: it compares with the published game and offers the new
//   download.
// A local copy (development, tests) has no build commit and checks nothing.
(function installUpdateCheck(root) {
  if (root.__UPDATE_CHECK__) return;
  const own = root.RTS_DEPLOYMENT_INFO?.commit || null;
  const desktop = /Electron/.test(navigator.userAgent);
  const LIVE = 'https://thomasgerritsen-code.github.io/-napoleonic-rts./version.json';
  const DOWNLOAD = 'https://github.com/thomasgerritsen-code/-napoleonic-rts./releases/tag/windows-latest';
  const FIRST_MS = 15000, EVERY_MS = 10 * 60000, VISIBLE_GAP_MS = 60000;
  const inMenu = !/play\.html$/.test(location.pathname);
  const state = { own, latest: null, checks: 0, newer: false, shown: false, reloaded: false };
  let lastCheck = 0;

  const triedReload = commit => { try { return sessionStorage.getItem('nrts-update-reload') === commit; } catch { return true; } };
  const markReload = commit => { try { sessionStorage.setItem('nrts-update-reload', commit); } catch {} };

  async function check() {
    if (!own) return { ...state };
    lastCheck = Date.now(); state.checks++;
    try {
      const url = (desktop ? LIVE : new URL('version.json', location.href).href) + '?t=' + Date.now();
      const response = await fetch(url, { cache: 'no-store' });
      if (response.ok) {
        const latest = (await response.json())?.commit;
        if (typeof latest === 'string' && /^[a-f0-9]{40}$/.test(latest)) {
          state.latest = latest;
          if (latest !== own && !state.newer) { state.newer = true; announce(latest); }
        }
      }
    } catch { /* offline or no version.json: try again later */ }
    return { ...state };
  }

  function announce(latest) {
    // A cached old page could see the new version.json again after a reload:
    // reload once per version, then show the notice instead.
    if (inMenu && !desktop && !triedReload(latest)) { markReload(latest); state.reloaded = true; location.reload(); return; }
    show();
  }

  function show() {
    if (state.shown || !document.body) return;
    state.shown = true;
    const bar = document.createElement('div');
    bar.id = 'updateNotice'; bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 10px);transform:translateX(-50%);z-index:9999;' +
      'display:flex;gap:10px;align-items:center;max-width:calc(100vw - 32px);padding:8px 10px 8px 14px;border-radius:10px;' +
      'background:rgba(24,30,20,.94);border:1px solid rgba(240,200,96,.7);color:#f3ecd6;font:14px/1.3 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4)';
    const text = document.createElement('span');
    text.textContent = desktop ? 'Er is een nieuwe Windows-versie.' : 'Er is een nieuwe versie van het spel.';
    const go = document.createElement(desktop ? 'a' : 'button');
    go.id = 'updateNow'; go.textContent = desktop ? 'Downloaden' : 'Vernieuwen';
    go.style.cssText = 'font:inherit;font-weight:600;color:#1d2418;background:#f0c860;border:0;border-radius:8px;padding:7px 12px;cursor:pointer;text-decoration:none;white-space:nowrap';
    if (desktop) { go.href = DOWNLOAD; go.target = '_blank'; go.rel = 'noopener'; }
    else go.addEventListener('click', () => location.reload());
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label', 'Later');
    close.style.cssText = 'font:inherit;font-size:18px;color:#f3ecd6;background:none;border:0;padding:2px 6px;cursor:pointer';
    close.addEventListener('click', () => bar.remove());
    bar.append(text, go, close);
    document.body.appendChild(bar);
  }

  if (own) {
    setTimeout(check, FIRST_MS);
    setInterval(check, EVERY_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck > VISIBLE_GAP_MS) check();
    });
  }
  root.__UPDATE_CHECK__ = Object.freeze({ check, state: () => ({ ...state }) });
})(window);
