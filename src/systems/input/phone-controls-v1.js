'use strict';
// ---------- Phone controls v1 (iso view on a touch screen) ----------
// The field under one hand. One finger moves the map, as on every map a player knows; a tap
// chooses or gives the order; a finger that starts on chosen troops draws them to a place;
// pressing long and drawing gives the older gestures (a box when nobody is chosen, the way a
// regiment faces when one is). Two taps on a regiment take every regiment in sight.
// The gestures sit in front of the game's own touch handlers and hand on to them, so every
// order still goes the way it always went (also in an online battle).
// The screen: the stores and one Menu button above; below, four large buttons when nobody is
// chosen, else the few orders that matter, with the formations and the rest one tap away.
(function installPhoneControlsV1(root) {
  const coarse = root.matchMedia?.('(pointer: coarse)');
  if (root.__PHONE_CONTROLS_V1__ || !coarse?.matches || new URLSearchParams(location.search).get('view') !== 'iso' || typeof canvas === 'undefined') return;
  const DRAG = 12, HOLD = 340, GRIP = 30, DOUBLE = 380, body = document.body;
  const stats = { pans: 0, carries: 0, holds: 0, taps: 0, all: 0 };
  body.classList.add('phone-ui');

  // ---- the hand ----
  // one: the finger that has not been given away yet: { id, down, sx, sy, x, y, kind }.
  // kind: wait (nothing decided), pan, carry; when it becomes something else it is handed on.
  let one = null, timer = 0, lastTap = null, glide = 0;
  const own = u => u && !u.dead && !u.routing && u.side === 'france';
  const chosen = () => [...selectedUnits].filter(own);
  const drawing = () => typeof rallyPlacementBuilding !== 'undefined' && !!rallyPlacementBuilding || !buildMode && !buildHintEl.classList.contains('hidden');
  const shown = u => { const s = worldToScreen(u.x, u.y); return { x: s.x, y: s.y - 10 * camera.zoom }; };
  const near = (x, y, r = GRIP) => chosen().some(u => { const s = shown(u); return Math.abs(s.x - x) < r && Math.abs(s.y - y) < r; });
  // What a finger at this point would have done before: the same event, sent on to the game.
  const sent = new WeakSet();
  function send(type, x, y) {
    const e = new PointerEvent(type, { pointerId: one.id, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 });
    sent.add(e); canvas.dispatchEvent(e);
  }
  const giveAway = (x, y) => { send('pointerdown', x, y); clearTimeout(timer); one = null; ring(null); };
  const eat = e => { e.preventDefault(); e.stopImmediatePropagation(); };

  function pan(x, y) {
    const a = one.anchor, w = screenToWorld(x, y);
    camera.x += a.x - w.x; camera.y += a.y - w.y; clampCamera();
    const now = performance.now(), dt = Math.max(1, now - one.at), k = Math.min(1, dt / 60);
    one.vx += ((x - one.x) / dt - one.vx) * k; one.vy += ((y - one.y) / dt - one.vy) * k; one.at = now;
  }
  // A flick carries on a moment.
  function letGlide(vx, vy) {
    let t = performance.now(); if (Math.hypot(vx, vy) < .25) return;
    const step = now => {
      const dt = Math.min(50, now - t); t = now; vx *= Math.exp(-dt / 170); vy *= Math.exp(-dt / 170);
      const a = screenToWorld(innerWidth / 2, innerHeight / 2), b = screenToWorld(innerWidth / 2 - vx * dt, innerHeight / 2 - vy * dt);
      camera.x += b.x - a.x; camera.y += b.y - a.y; clampCamera();
      glide = Math.hypot(vx, vy) > .03 ? requestAnimationFrame(step) : 0;
    };
    glide = requestAnimationFrame(step);
  }

  addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !e.isTrusted || sent.has(e)) return;
    cancelAnimationFrame(glide); glide = 0;
    if (one) {                                    // a second finger: the pinch of the game itself
      if (e.target === canvas) giveAway(one.x, one.y); else cancel();
      return;
    }
    if (e.target !== canvas || !e.isPrimary || drawing() || !buildMode && root.__PLAYABILITY_CONTROLS_V1__?.rallyAt?.(e.clientX, e.clientY)) return;   // the rally flag is dragged as before
    eat(e); if (document.activeElement !== body) document.activeElement?.blur?.();
    menu(false); map(false);
    one = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, kind: 'wait', ghost: !!buildMode && !!root.__BUILD_GHOST_V1__?.grip(e.clientX, e.clientY), grip: !buildMode && near(e.clientX, e.clientY), anchor: screenToWorld(e.clientX, e.clientY), vx: 0, vy: 0, at: performance.now() };
    clearTimeout(timer);
    if (!buildMode) timer = setTimeout(() => {
      if (one?.kind !== 'wait') return;
      stats.holds++; navigator.vibrate?.(18); say(chosen().length ? 'Sleep: die kant kijken ze op' : 'Sleep een vak om je troepen');
      giveAway(one.sx, one.sy);
    }, HOLD);
  }, true);
  addEventListener('pointermove', e => {
    if (!one || e.pointerId !== one.id || sent.has(e)) return;
    eat(e);
    if (one.kind === 'wait') {
      if (Math.hypot(e.clientX - one.sx, e.clientY - one.sy) < DRAG) return;
      clearTimeout(timer);
      // Near a fort the walls and embrasures light up under the finger (fort-place-v1).
      if (one.grip && root.__FORT_PLACE_V1__ && nearFort()) { const { sx, sy } = one; giveAway(sx, sy); return; }
      // The silhouette of what is being built comes along with the finger.
      if (one.ghost) one.kind = 'ghost'; else
      one.kind = one.grip ? 'carry' : 'pan'; stats[one.grip ? 'carries' : 'pans']++;
      if (one.kind === 'carry') navigator.vibrate?.(10);
    }
    if (one.kind === 'pan') pan(e.clientX, e.clientY);
    if (one.kind === 'ghost') root.__BUILD_GHOST_V1__.moveTo(e.clientX, e.clientY, true);
    one.x = e.clientX; one.y = e.clientY;
    if (one.kind === 'carry') ring(one);
  }, true);
  addEventListener('pointerup', e => {
    if (!one || e.pointerId !== one.id || sent.has(e)) return;
    eat(e); clearTimeout(timer); const { kind, vx, vy, at, sx, sy } = one, x = e.clientX, y = e.clientY;
    if (kind === 'wait') tap(sx, sy, e.timeStamp);
    else if (kind === 'pan') { if (performance.now() - at < 60) letGlide(vx, vy); }
    else if (kind === 'carry' && Math.hypot(x - sx, y - sy) > GRIP) order(x, y);
    one = null; ring(null);
  }, true);
  function cancel() { clearTimeout(timer); one = null; ring(null); }
  addEventListener('pointercancel', e => { if (one && e.pointerId === one.id && !sent.has(e)) { eat(e); cancel(); } }, true);

  const nearFort = () => { const f = root.__FIELDWORKS_V1__?.works?.() || []; const c = centroid(chosen()); return f.some(w => w.side === 'france' && Math.hypot(w.x - c.x, w.y - c.y) < 700); };
  function tap(x, y, now) {
    stats.taps++; if (buildMode && root.__BUILD_GHOST_V1__?.tap(x, y)) return; const w = screenToWorld(x, y), hit = !buildMode && unitAt(w.x, w.y, 'france');
    if (hit?.regimentId && lastTap?.reg && now - lastTap.at < DOUBLE && Math.hypot(x - lastTap.x, y - lastTap.y) < 34) { lastTap = null; allInSight(); return; }
    lastTap = { at: now, x, y, reg: hit?.regimentId };
    send('pointerdown', x, y); send('pointerup', x, y);
  }
  function order(x, y) {
    const w = screenToWorld(x, y), r = resourceAt(w.x, w.y);
    if (r && assignGather(r)) { say('Aan het werk'); return; }
    issueMove(w.x, w.y); say('Marsorder gegeven');
  }
  function choose(list, building = null) {
    selectedUnits.clear(); for (const u of list) selectedUnits.add(u); selectedBuilding = building; actionSignature = ''; page = ''; updateHud(true);
  }
  function allInSight() {
    const regs = activeRegiments('france').filter(r => regimentMembers(r).some(u => { const s = worldToScreen(u.x, u.y); return !u.dead && s.x > 0 && s.y > 0 && s.x < innerWidth && s.y < innerHeight; }));
    choose(regs.flatMap(r => regimentMembers(r).filter(u => !u.dead))); stats.all++; navigator.vibrate?.(18);
    say(regs.length > 1 ? `${regs.length} regimenten gekozen` : 'Regiment gekozen');
  }
  let sayTimer = 0;
  function say(text) { const el = document.getElementById('mobileGestureHint'); if (!el) return; el.textContent = text; el.classList.add('visible'); clearTimeout(sayTimer); sayTimer = setTimeout(() => el.classList.remove('visible'), 1800); }

  // While troops are drawn along: a line from them to the finger, and where they will come.
  const layer = document.createElement('canvas'); layer.id = 'phone-hand-layer'; layer.dataset.overlay = 'phone-hand';
  layer.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:5;display:none'; body.append(layer);
  function ring(c) {
    layer.style.display = c ? 'block' : 'none'; if (!c) return;   // style.css shows every canvas, hidden or not
    const g = layer.getContext('2d'), r = devicePixelRatio || 1, w = innerWidth, h = innerHeight;
    if (layer.width !== Math.round(w * r) || layer.height !== Math.round(h * r)) { layer.width = Math.round(w * r); layer.height = Math.round(h * r); layer.style.width = w + 'px'; layer.style.height = h + 'px'; }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    const m = centroid(chosen()), from = worldToScreen(m.x, m.y), p = screenToWorld(c.x, c.y), foe = unitAt(p.x, p.y, 'britain') || buildingAt(p.x, p.y, 'britain'), colour = foe ? '#ff7a5c' : '#ffd65a';
    g.lineCap = 'round'; const a = Math.atan2(c.y - from.y, c.x - from.x), on = Math.hypot(c.x - c.sx, c.y - c.sy) > GRIP;
    for (const [style, wide] of [['rgba(20,14,8,.8)', 7], [colour, 3.5]]) {
      g.strokeStyle = style; g.lineWidth = wide; g.globalAlpha = on ? 1 : .45;
      g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(c.x - Math.cos(a) * 24, c.y - Math.sin(a) * 24); g.stroke();
      g.beginPath(); g.ellipse(c.x, c.y, 26, 15, 0, 0, 7); g.stroke();
    }
    // The word stands above the finger, which covers what lies under it.
    const word = !on ? 'Terug: laat los' : foe ? 'Val aan' : 'Hierheen'; g.globalAlpha = 1; g.font = '600 15px Georgia,serif'; g.textAlign = 'center';
    const tw = g.measureText(word).width + 22, tx = Math.max(tw / 2 + 4, Math.min(w - tw / 2 - 4, c.x)), ty = c.y > 110 ? c.y - 66 : c.y + 58;
    g.fillStyle = 'rgba(28,22,14,.9)'; g.beginPath(); g.roundRect(tx - tw / 2, ty - 15, tw, 28, 6); g.fill(); g.fillStyle = '#f6ead0'; g.fillText(word, tx, ty + 4);
  }

  // ---- the screen ----
  const icon = p => `<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const make = (tag, props, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
  const dock = make('nav', { id: 'phoneDock' }); dock.setAttribute('aria-label', 'Snel naar');
  const DOCK = [
    ['leger', 'Leger', '<path d="M9 28V5l14 4-14 5M23 28v-9M19 28v-6M27 28v-6"/>', army],
    ['boeren', 'Boeren', '<circle cx="16" cy="9" r="4"/><path d="M9 28c0-8 2-12 7-12s7 4 7 12M10 8c3-5 9-5 12 0"/>', farmers],
    ['bouwen', 'Bouwen', '<path d="M7 27L20 12M16 6l10 9-4 4-10-9zM5 29h22"/>', () => { if (farmers()) root.__ACTION_MENU_V1__?.openTab('bouwen'); }],
    ['dorp', 'Dorp', '<path d="M4 16L16 6l12 10M8 14v13h16V14M14 27v-7h4v7"/>', village]
  ];
  for (const [id, label, art, go] of DOCK) {
    const b = make('button', { type: 'button', innerHTML: `${icon(art)}<span>${label}</span><i hidden></i>` }); b.dataset.go = id; b.addEventListener('click', go); dock.append(b);
  }
  const look = (x, y) => { camera.x = x; camera.y = y; clampCamera(); };
  function army() {
    if (activeRegiments('france').length) { root.__PLAYABILITY_CONTROLS_V1__.cyclePlayerRegiment(); page = ''; menuPages(); return; }
    const men = units.filter(u => own(u) && u.type !== 'worker' && !u.regimentId);
    if (men.length) { choose(men); const c = centroid(men); look(c.x, c.y); } else say('Nog geen soldaten: bouw een kazerne en leid ze op');
  }
  function farmers() {
    const all = units.filter(u => own(u) && u.type === 'worker'), idle = root.__HOUSEHOLD_V1__?.idle?.() || [];
    if (!all.length) { say('Geen boeren meer: leid er op in het dorpshuis'); return false; }
    if (idle.length) choose(idle);
    else { const hq = home() || all[0]; choose([all.sort((a, b) => Math.hypot(a.x - hq.x, a.y - hq.y) - Math.hypot(b.x - hq.x, b.y - hq.y))[0]]); }
    const c = centroid(chosen()); look(c.x, c.y); return true;
  }
  const home = () => buildings.find(b => !b.dead && b.side === 'france' && b.type === 'towncenter');
  function village() { const b = home() || buildings.find(q => !q.dead && q.side === 'france'); if (!b) return; choose([], b); look(b.x, b.y); }
  body.append(dock);

  // Letting go: a cross on the bar. While a place is being picked it calls that off.
  const bar = document.querySelector('.hud.bottombar'), close = make('button', { id: 'phoneClose', type: 'button', textContent: '✕' }); close.setAttribute('aria-label', 'Loslaten'); bar.append(close);
  function stopPlacing() { dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' })); if (typeof rallyPlacementBuilding !== 'undefined') rallyPlacementBuilding = null; buildHintEl.classList.add('hidden'); actionSignature = ''; updateHud(true); }
  close.addEventListener('click', () => { if (page) { page = ''; menuPages(); } else choose([]); });
  const stop = make('button', { id: 'phoneStop', type: 'button', textContent: '✕ Stoppen' }); stop.addEventListener('click', stopPlacing); body.append(stop);
  new MutationObserver(() => body.classList.toggle('phone-placing', !buildHintEl.classList.contains('hidden'))).observe(buildHintEl, { attributes: true, attributeFilter: ['class'] });

  // Soldiers: the orders that matter at once, the formations and the finer orders each on a page.
  const FIRST = /^(halt|bayonet|charge|artillery-mode|create-regiment|create-cavalry-regiment|create-battery|crew-gun|select-nearby-infantry|assign-officer|reinforce-regiment|fort-hold|house-take|house-bar|fort-man|burn-wood|ship-\w+)$/;
  let page = '', pickedKey = '';
  const actions = actionsEl, open = {};
  for (const [id, label, rank] of [['formatie', 'Opstelling', 99000], ['meer', 'Meer', 99900]]) {
    const b = open[id] = make('button', { type: 'button', innerHTML: `${label}<br><small></small>` }); b.dataset.phonePage = id; b.style.order = String(rank); b.className = 'phone-page';
    b.addEventListener('click', e => { e.stopPropagation(); page = id; menuPages(); });
  }
  const info = make('button', { type: 'button', innerHTML: 'Sterk en zwak<br><small>van dit soort</small>', className: 'phone-info' }); info.dataset.phonePage = 'info'; info.style.order = '99800';
  info.addEventListener('click', e => { e.stopPropagation(); body.classList.toggle('phone-card'); });
  const work = make('button', { type: 'button', innerHTML: 'Aan het werk<br><small>ze kiezen zelf</small>', className: 'phone-work' }); work.dataset.phonePage = 'work'; work.style.order = '-1';
  work.addEventListener('click', e => { e.stopPropagation(); const n = root.__HOUSEHOLD_V1__.idle().length; root.__HOUSEHOLD_V1__.employ(); say(n === 1 ? 'De boer gaat aan het werk' : `${n} boeren gaan aan het werk`); choose([]); });
  function menuPages() {
    const men = chosen(), soldiers = men.length > 0 && !men.some(u => u.type === 'worker') && !selectedBuilding, key = men.map(u => u.regimentId || u.id).join();
    if (key !== pickedKey) { pickedKey = key; page = ''; body.classList.remove('phone-card'); }
    if (!soldiers) page = '';
    body.classList.toggle('phone-idle', !men.length && !selectedBuilding); body.classList.toggle('phone-soldiers', soldiers); body.dataset.phonePage = page;
    const menuOf = root.__ACTION_MENU_V1__?.groupOf;
    if (soldiers && menuOf) {
      for (const b of [open.formatie, open.meer, info]) if (b.parentNode !== actions) actions.append(b);
      let forms = 0, more = 0;
      for (const b of actions.querySelectorAll(':scope > button')) {
        if (b.dataset.phonePage || b.classList.contains('menu-hidden')) continue;
        const at = b.dataset.formation || menuOf(b) === 'formatie' ? 'formatie' : FIRST.test(b.dataset.action || '') ? '' : 'meer';
        if (at === 'formatie') forms++; else if (at) more++;
        b.classList.toggle('phone-off', at !== page);
      }
      open.formatie.classList.toggle('phone-off', !!page || !forms); open.meer.classList.toggle('phone-off', !!page); info.classList.toggle('phone-off', page !== 'meer');
      for (const b of [open.formatie, open.meer, info]) b.classList.remove('menu-hidden', 'menu-off-tab');
      const reg = selectedRegiments()[0], word = open.formatie.querySelector('small'), now = reg ? formationLabel(reg.formation || 'line').split(' ')[0] : 'kies'; if (word.textContent !== now) word.textContent = now;
      const rest = open.meer.querySelector('small'), words = `${more + 1} opties`; if (rest.textContent !== words) rest.textContent = words;
    } else {
      for (const b of [open.formatie, open.meer, info]) b.remove();
      for (const b of actions.querySelectorAll(':scope > .phone-off')) b.classList.remove('phone-off');
    }
    const n = root.__HOUSEHOLD_V1__?.idle?.().length || 0, badge = dock.querySelector('[data-go="boeren"] i');
    if (n && !page && !selectedBuilding && men.length && men.every(u => u.type === 'worker')) { if (work.parentNode !== actions) actions.append(work); work.classList.remove('menu-hidden', 'menu-off-tab'); } else work.remove();
    if (men.length > 1 && men.every(u => u.type === 'worker')) selectionTitleEl.textContent = `${men.length} boeren`;
    close.textContent = page ? '‹' : '✕'; close.setAttribute('aria-label', page ? 'Terug' : 'Loslaten');
    if (badge.hidden !== !n) badge.hidden = !n; if (badge.textContent !== String(n)) badge.textContent = String(n);
  }
  // Ten thousand and more in short (12k): the strip has room for four figures each, and the last in it is the size of the army.
  const strip = document.querySelector('.topbar .resources');
  const inShort = () => { if (body.classList.contains('phone-ui')) for (const s of strip.querySelectorAll('strong')) if (/^\d{5,}$/.test(s.textContent)) s.textContent = Math.floor(s.textContent / 1000) + 'k'; };
  if (strip) new MutationObserver(inShort).observe(strip, { childList: true, characterData: true, subtree: true });   // several modules write in it
  const base = updateHud; updateHud = function updateHudOnPhone(...args) { const r = base.apply(this, args); menuPages(); return r; };

  // What stood round the edges is in one menu; the old buttons do the work.
  const sheet = make('div', { id: 'phoneMenu', hidden: true }), clock = make('p', { className: 'phone-clock' }), list = make('div', { className: 'phone-list' }); sheet.append(clock, list);
  const ITEMS = [['isoOverviewToggle', 'Overzicht'], ['territoriesButton', 'Gebieden'], ['householdPanel', 'Huishouding'], ['topdown-audio-toggle', 'Geluid'], ['multiplayerButton', 'Online kamer'], ['resetBtn', 'Nieuwe slag'], ['mainMenuButton', 'Hoofdmenu']];
  for (const [id, label] of ITEMS) {
    const b = make('button', { type: 'button', textContent: label }); b.dataset.for = id;
    b.addEventListener('click', () => {
      // Asked first (input.js): the menu stays open for the answer.
      if (id === 'resetBtn') { const own = document.getElementById(id); own?.click(); if (own?.classList.contains('sure')) { b.textContent = own.textContent; setTimeout(() => { b.textContent = label; }, 4000); } else { b.textContent = label; menu(false); } return; }
      menu(false); if (id === 'householdPanel') root.__HOUSEHOLD_V1__.open(); else document.getElementById(id)?.click(); }); list.append(b);
  }
  body.append(sheet);
  function menu(on) {
    if (sheet.hidden === !on) return; sheet.hidden = !on; menuButton?.setAttribute('aria-expanded', String(on)); if (!on) return;
    const text = id => (document.getElementById(id)?.getAttribute('aria-label') || document.getElementById(id)?.textContent || '').replace(/\s+/g, ' ').trim();
    clock.textContent = [document.getElementById('day-night-indicator')?.innerText.replace(/\s*\n\s*/g, ' · '), text('weather-indicator')].filter(Boolean).join(' · ');
    for (const b of list.children) {
      const from = document.getElementById(b.dataset.for), at = b.dataset.for; b.hidden = !from; if (!from) continue;
      if (at === 'territoriesButton') b.textContent = from.textContent.trim() || 'Gebieden';
      if (at === 'topdown-audio-toggle') b.textContent = /aan$/i.test(from.title || text(at)) ? 'Geluid uitzetten' : 'Geluid aanzetten';
      if (at === 'isoOverviewToggle') b.textContent = from.getAttribute('aria-pressed') === 'true' ? 'Overzicht uit' : 'Overzicht aan';
    }
  }
  const menuButton = document.getElementById('mobileMenuBtn');
  menuButton?.addEventListener('click', e => { e.stopImmediatePropagation(); menu(sheet.hidden); }, true);
  // The map: the finger shows where to, lifting it goes there; a tap on the field puts it away too.
  function map(on) { if (body.classList.contains('mobile-map-open') !== on) document.getElementById('mobileMapBtn')?.click(); }
  document.getElementById('minimap')?.addEventListener('pointerup', e => { if (e.pointerType === 'touch') setTimeout(() => map(false), 160); });
  addEventListener('load', () => { menuPages(); updateHud(true); }, { once: true });
  menuPages();

  root.__PHONE_CONTROLS_V1__ = Object.freeze({ version: '1.0', stats: () => ({ ...stats }), page: () => page, menu, allInSight, state: () => one && { kind: one.kind } });
})(window);
