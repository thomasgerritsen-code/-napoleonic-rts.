'use strict';
// ---------- Build ghost v1 (iso view) ----------
// What is about to be built stands on the field as a silhouette before it is paid for: green where
// it can come, red where it cannot, with the reason. It stands where the building will really
// come: a mine on its ore, a field on its plot, and a place just off the road when that is where
// the game would shift it (free-spot-v1); the outline then stays under the pointer.
// Mouse: it follows the pointer, a click builds. Touch: a tap or a finger on it puts it down,
// "Bouw hier" or a second tap builds. Looking only: nothing in the battle changes until then.
(function installBuildGhostV1(root) {
  if (root.__NRTS_SERVER__ || root.__BUILD_GHOST_V1__) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installBuildGhostV1(root), { once: true }); return; }
  if (typeof startBuild !== 'function' || typeof validBuildingSpot !== 'function') return;
  const SPECIAL = new Set(['farm', 'mine', 'quarry', 'goldmine']), AGAIN = 400;
  const NEED = { farm: 'kies een akker die oplicht', mine: 'een mijn moet op ijzergrond', quarry: 'een steengroeve moet op steengrond', goldmine: 'een goudmijn moet op een goudader', lumbercamp: 'een houthakkerskamp moet bij het bos', fishery: 'een vishut moet aan het water', harbour: 'een haven moet aan de kust' };
  const mode = () => typeof buildMode !== 'undefined' && !gameOver && BUILDINGS[buildMode] ? buildMode : null, isTouch = () => !!root.__PHONE_CONTROLS_V1__;
  let pointer = null, put = null, laid = false, was = null, last = null, stats = { looked: 0, built: 0 };
  // Where a building told to come at (x, y) will stand, and whether it may.
  function look(type, x, y) {
    stats.looked++; const def = BUILDINGS[type]; let at = { x, y }, w = def.w, h = def.h;
    if (type === 'farm') { const s = root.__FIELD_SITES_V1__?.at(x, y); if (s) { at = s; w = s.w; h = s.h; } }
    else if (type === 'mine') at = root.__MINES_V1__?.buildSite(x, y) || at;
    else if (type === 'quarry' || type === 'goldmine') at = root.__PITS_V1__?.siteAt(type, x, y) || at;
    else { at = root.__BUILD_SNAP__?.[type]?.(x, y) || at; if (!SPECIAL.has(type) && !validBuildingSpot(type, at.x, at.y) && x > 90 && y > 90 && x < WORLD.width - 90 && y < WORLD.height - 90) at = root.__FREE_SPOT_V1__?.near('building:' + type, at.x, at.y, root.__FREE_SPOT_V1__.aside(type), (a, b) => !validBuildingSpot(type, a, b), root.__FIELDWORKS_V1__?.works().length) || at; }
    const hands = [...selectedUnits].filter(u => !u.dead && u.type === 'worker'), elsewhere = (root.__BUILD_CHECKS__ || []).map(f => f(type, at.x, at.y, hands)).find(Boolean);
    let why = null;
    if (!hands.length) why = 'er is geen boer gekozen';
    else if (elsewhere) why = elsewhere;
    else if (!validBuildingSpot(type, at.x, at.y)) why = root.__ORE_GROUND_V1__?.shut(type, x, y) ? 'rond dit erts staat te veel in de weg' : NEED[type] || (root.__PLAYER_TEXT__?.refusedWhy(type, x, y) || '').replace(/^Hier kun je niet bouwen:? ?|\.$/g, '') || 'hier past het niet';
    else if (!canAfford('france', def.cost)) why = 'niet genoeg grondstoffen';
    return { type, x: at.x, y: at.y, w, h, angle: at.angle || 0, ok: !why, why, asked: { x, y }, moved: Math.hypot(at.x - x, at.y - y), at: performance.now() };
  }
  function view() {
    const type = mode(); if (type !== was) { was = type; put = null; laid = false; last = null; }
    if (!type || root.__FIELDWORKS_V1__?.preview?.()) { bar(null); return null; }
    // Touch: it starts in the middle of the field. Mouse: under the pointer.
    if (isTouch() && !put) put = screenToWorld(innerWidth / 2, innerHeight * .42);
    const w = isTouch() ? put : pointer && screenToWorld(pointer.x, pointer.y); if (!w) return null;
    if (!last || last.type !== type || Math.abs(last.asked.x - w.x) + Math.abs(last.asked.y - w.y) > .5 || performance.now() - last.at > AGAIN) last = look(type, w.x, w.y);
    bar(last); return last;
  }
  const canvasUnder = e => e.target === canvas;
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') pointer = canvasUnder(e) ? { x: e.clientX, y: e.clientY } : null; }, { passive: true, capture: true });

  // ---- touch: put it down, look, build ----
  const inside = (g, w) => Math.abs(w.x - g.x) < g.w * .5 + 14 / camera.zoom && w.y - g.y < g.h * .5 + 14 / camera.zoom && g.y - w.y < g.h * .5 + 90;
  let held = { x: 0, y: 0 };
  const on = (x, y) => { const g = isTouch() && mode() && view(); return !!g && inside(g, screenToWorld(x, y)); };
  // Taken hold of: it keeps its place against the finger while it is drawn along.
  function grip(x, y) { if (!on(x, y)) return false; const s = worldToScreen(last.x, last.y); held = { x: s.x - x, y: s.y - y }; return true; }
  function moveTo(x, y, drawn = false) { laid = true; put = drawn ? screenToWorld(x + held.x, y + held.y) : screenToWorld(x, y); }
  function build() {
    const g = view(); if (!g) return; if (!g.ok) { statusEl.textContent = `Hier kun je niet bouwen: ${g.why}.`; return; }
    placeBuilding(g.type, g.x, g.y); stats.built++; view();
  }
  // A tap of a finger while building. True: dealt with here.
  function tap(x, y) {
    if (!isTouch() || !mode()) return false;
    // The first tap never builds, not even on the silhouette that stands there from the start.
    if (laid && on(x, y) && last.ok) build(); else { moveTo(x, y); view(); }
    return true;
  }
  let box = null;
  function bar(g) {
    if (!g || !isTouch()) { if (box && !box.hidden) box.hidden = true; return; }
    if (!box) {
      const css = document.createElement('style'); css.textContent = '#buildGhostBar{position:fixed;left:0;top:0;z-index:45;display:flex;gap:8px;touch-action:manipulation}#buildGhostBar[hidden]{display:none}#buildGhostBar button{min-height:44px;padding:0 16px;border-radius:7px;border:1px solid #a4824b;background:#22304f;color:#f7efdc;font:700 15px Georgia,serif;box-shadow:0 2px 6px #0007}#buildGhostBar .go{background:#2f6b34;border-color:#a9d48b}#buildGhostBar .go:disabled{background:#7c2f28;border-color:#e39a8c;opacity:1;color:#fff}';
      document.head.appendChild(css); box = document.createElement('div'); box.id = 'buildGhostBar'; box.innerHTML = '<button type="button" class="go"></button>'; document.body.appendChild(box);
      box.querySelector('.go').addEventListener('click', build);
    }
    if (box.hidden) box.hidden = false;
    const go = box.firstChild, text = g.ok ? 'Bouw hier' : 'Kan hier niet'; if (go.textContent !== text) { go.textContent = text; go.disabled = !g.ok; }
    const s = worldToScreen(g.x, g.y + g.h * .5), floor = actionsEl.parentElement?.getBoundingClientRect().top || innerHeight - 190, wide = box.offsetWidth || 190;
    const left = Math.round(Math.max(8, Math.min(innerWidth - wide - 8, s.x - wide / 2))), top = Math.round(Math.max(70, Math.min(floor - 58, s.y + 16))), at = `translate(${left}px,${top}px)`;
    if (box.style.transform !== at) box.style.transform = at;
  }
  // Drawn over the fog by iso-view-v1: `art(g)` gives the picture of the building ({ image, x, y, w, h }), or null while it loads.
  const tinted = new Map();
  function tint(image, ok) {
    let pair = tinted.get(image); if (!pair) { if (tinted.size > 3) tinted.clear(); tinted.set(image, pair = {}); } if (pair[ok]) return pair[ok];
    const c = document.createElement('canvas'); c.width = Math.min(512, image.width); c.height = Math.round(c.width * image.height / image.width); const g = c.getContext('2d');
    g.drawImage(image, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-atop'; g.fillStyle = ok ? 'rgba(70,205,85,.62)' : 'rgba(224,48,36,.66)'; g.fillRect(0, 0, c.width, c.height);
    return pair[ok] = c;
  }
  function draw(ctx, { sx, gy }, art) {
    const g = view(); if (!g) return null;
    const plan = (x, y) => { const c = Math.cos(g.angle), s = Math.sin(g.angle); ctx.beginPath(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => { const u = a * g.w / 2, v = b * g.h / 2, px = x + u * c - v * s, py = y + u * s + v * c; ctx[i ? 'lineTo' : 'moveTo'](sx(px), gy(px, py)); }); ctx.closePath(); };
    const line = g.ok ? '#7dff8b' : '#ff6a58';
    ctx.save(); ctx.lineWidth = 2;
    // Shifted aside: the outline at the pointer, and a line to where it comes.
    if (g.ok && g.moved > 22 && g.type !== 'farm') { ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(255,240,200,.8)'; plan(g.asked.x, g.asked.y); ctx.stroke(); ctx.beginPath(); ctx.moveTo(sx(g.asked.x), gy(g.asked.x, g.asked.y)); ctx.lineTo(sx(g.x), gy(g.x, g.y)); ctx.stroke(); ctx.setLineDash([]); }
    plan(g.x, g.y); ctx.fillStyle = g.ok ? 'rgba(70,205,85,.3)' : 'rgba(224,48,36,.32)'; ctx.fill(); ctx.strokeStyle = line; ctx.stroke();
    const a = art(g); if (a) { ctx.globalAlpha = .78; ctx.drawImage(tint(a.image, g.ok), a.x, a.y, a.w, a.h); ctx.globalAlpha = 1; }
    if (!g.ok) {
      const x = sx(g.x), y = Math.max(isTouch() ? 122 : 70, (a ? a.y : gy(g.x, g.y - g.h / 2)) - 8), text = g.why[0].toUpperCase() + g.why.slice(1); ctx.font = '700 14px Georgia, serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(30,8,4,.85)'; ctx.fillStyle = '#ffd9cf';
      const half = ctx.measureText(text).width / 2 + 8, tx = Math.max(half, Math.min(innerWidth - half, x)); ctx.strokeText(text, tx, y); ctx.fillText(text, tx, y);
    }
    ctx.restore(); return g;
  }
  root.__BUILD_GHOST_V1__ = Object.freeze({ version: '1.0', view, draw, tap, grip, moveTo, look, stats: () => ({ ...stats }) });
})(window);
