'use strict';
// ---------- Message line v1 (NRTS_CONFIG.messageLine) ----------
// The game answers in #status: "Niet genoeg hout", "Kazerne gebouwd". In the top bar only the first
// letters of it fitted, and on a phone it was not shown at all. Here the same words stand
// for a moment on a strip of paper below the bar. The text itself stays in #status.
(function installMessageLineV1(root) {
  const cfg = root.NRTS_CONFIG?.messageLine;
  if (!cfg || root.__MESSAGE_LINE_V1__ || root.__NRTS_SERVER__ || typeof statusEl === 'undefined' || !statusEl) return;
  const box = document.createElement('div'); box.id = 'messageLine'; box.setAttribute('role', 'status'); box.hidden = true;
  document.body.append(box); document.body.classList.add('message-line');
  let text = '', set = -99, timer = 0; const stats = { shown: 0 };
  const now = () => performance.now() / 1000;
  function hide() { box.hidden = true; document.body.classList.remove('message-on'); }
  function look() {
    const said = statusEl.textContent.trim(), t = now(), again = said === text && t - set < cfg.again;
    text = said; set = t;
    if (!said) return hide();
    if (again) return;                 // said over and over by a clock: once is enough
    box.textContent = said; box.hidden = false; box.style.animation = 'none'; void box.offsetWidth; box.style.animation = '';
    // Below the card of the lesson and the bar of a battle, where those are up.
    box.style.top = '';
    for (const id of ['campaignBar', 'fortWaves', 'lesson']) {
      const card = document.getElementById(id)?.getBoundingClientRect(), r = box.getBoundingClientRect();
      if (card?.height && r.top < card.bottom && r.bottom > card.top && r.left < card.right && r.right > card.left) box.style.top = `${Math.round(card.bottom + 8)}px`;
    }
    document.body.classList.add('message-on'); stats.shown++;
    clearTimeout(timer); timer = setTimeout(hide, Math.min(cfg.most, Math.max(cfg.least, 1.8 + said.length * cfg.perLetter)) * 1000);
  }
  // player-text-v1 tidies the text in its own observer, which was there first.
  new MutationObserver(look).observe(statusEl, { childList: true, characterData: true, subtree: true });
  look();
  const api = Object.freeze({ version: '1.0', config: cfg, text: () => box.hidden ? '' : box.textContent, stats: () => ({ ...stats }) });
  root.__MESSAGE_LINE_V1__ = api;
  root.NRTS?.subsystems?.register?.('message-line-v1', api, { phase: 'ui', legacyBridge: false, responsibility: 'the answers of the game, readable on every screen' });
})(window);
