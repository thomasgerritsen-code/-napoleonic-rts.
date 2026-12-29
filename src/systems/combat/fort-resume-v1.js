'use strict';
// Back to the works: a peasant who was given something else to do in between goes on
// with an unfinished wall, ditch or tower when the player taps it with him chosen, or
// presses "Bouw verder". Nothing is paid again; when his piece is done he goes to the next.
(function installFortResumeV1(root) {
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortResumeV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__; if (!F || root.__FORT_RESUME_V1__) return;
  const say = text => { statusEl.textContent = text; }, stats = { resumed: 0 }, TAP = 16;
  const open = () => F.works().filter(s => s.side === 'france' && !s.ruin && !s.complete);
  const idle = us => us.filter(u => !(u.task === 'build' && u.buildingTarget && !u.buildingTarget.complete));
  function pick(x, y) { let best = null, bd = TAP / Math.max(.42, Math.min(1, camera.zoom)); for (const s of open()) { const d = F.distanceTo(s, x, y); if (d < bd) { bd = d; best = s; } } return best; }
  // Everyone to the pieces around the one pointed at; without one, to what each has nearest.
  function resume(workers, s = null) {
    if (!workers.length || gameOver || !open().length) return 0;
    for (const u of workers) { u.task = u.buildingTarget = u.preferredResourceType = u.resourceTarget = u.returnResource = u.farmId = u.lumberCampId = null; u.resourceExhaustedStop = false; u.gatherClock = 0; u.arrivedAtTarget = false; }
    F.assign(workers);
    if (s) { const near = open().sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y)), first = near.filter(q => (q.later || 0) <= (s.later || 0)); workers.forEach((u, i) => { const q = first[i % Math.min(first.length, workers.length)]; u.buildingTarget = q; u.targetX = q.x; u.targetY = q.y; }); }
    stats.resumed += workers.length; actionSignature = ''; updateHud(true);
    say(`${workers.length} ${workers.length === 1 ? 'boer bouwt' : 'boeren bouwen'} verder aan de verdedigingswerken.`);
    return workers.length;
  }
  // By command: the server of an online match, for the side it has made the local one.
  const at = (x, y) => resume(F.chosenWorkers(), pick(x, y));
  function ask(s) {
    const us = F.chosenWorkers(); if (!us.length) return 0;
    if (!F.online()) return resume(us, s);
    const p = s || { x: us[0].x, y: us[0].y }; if (!root.__ONLINE_MATCH_V1__.send({ type: 'fieldwork', unitIds: us.map(u => u.id), buildingId: null, data: { tool: 'resume', ax: p.x, ay: p.y, bx: p.x, by: p.y } })) return 0;
    say('Boeren bouwen verder aan de verdedigingswerken.'); return us.length;
  }
  // A tap or right click on an unfinished piece; soldiers chosen with them go where they were sent.
  function ensureHook() {
    if (typeof issueMove !== 'function' || issueMove.fortResumeV1) return;
    const base = issueMove, hooked = function issueMoveOrBuildOn(x, y) {
      const us = gameOver ? [] : F.chosenWorkers(), s = us.length && pick(x, y); if (!s || !ask(s)) return base(x, y);
      const keep = [...selectedUnits], rest = keep.filter(u => !us.includes(u)); if (!rest.length) return;
      const told = statusEl.textContent; selectedUnits.clear(); rest.forEach(u => selectedUnits.add(u)); try { base(x, y); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); } say(told);
    };
    Object.assign(hooked, base); hooked.fortResumeV1 = true; issueMove = hooked;
  }
  ensureHook(); setInterval(ensureHook, 1000);

  function refresh() {
    let b = actionsEl.querySelector('[data-action="fieldwork-resume"]');
    const us = F.chosenWorkers(), n = us.length && idle(us).length ? open().length : 0;
    if (!n) { b?.remove(); return; }
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.action = 'fieldwork-resume'; b.title = 'Boeren gaan verder met de verdedigingswerken die nog niet af zijn. U kunt ook een onafgebouwd stuk aantikken.'; actionsEl.appendChild(b); }
    const html = `Bouw verder<br><small>${n} ${n === 1 ? 'stuk' : 'stukken'}</small>`; if (b.innerHTML !== html) b.innerHTML = html;
  }
  if (typeof renderDynamicActions === 'function') { const base = renderDynamicActions; renderDynamicActions = function renderFortResume(...args) { const r = base.apply(this, args); refresh(); return r; }; }
  actionsEl.addEventListener('click', e => { if (e.target.closest('button[data-action="fieldwork-resume"]')) ask(null); });
  const api = Object.freeze({ version: '1.0', pick, resume, at, stats: () => ({ ...stats }) });
  root.__FORT_RESUME_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-resume-v1', api, { phase: 'economy', legacyBridge: false, responsibility: 'peasants go on with unfinished fort parts after another task' });
})(window);
