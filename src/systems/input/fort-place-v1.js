'use strict';
// ---------- Fort places v1 (open map only, NRTS_CONFIG.fieldworks.place) ----------
// Troops are dragged to where they must stand in a fort: press on a chosen regiment or gun
// (a finger, or the left button) and draw it over the rampart. The walls and embrasures light
// up, and dots show exactly where each man will stand; let go and they go there. Let go in the
// yard and they find the best places themselves (fort-garrison-v1): the side of the enemy, no
// wall crowded, guns at the embrasures. Letting go gives the very order a tap there would give,
// so it works in an online game too. Away from a fort a drag means what it always meant.
(function installFortPlaceV1(root) {
  const cfg = root.NRTS_CONFIG?.fieldworks?.place;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortPlaceV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__, P = root.__FORT_POSTS_V1__, M = root.__FORT_GARRISON_V1__;
  if (!F || !P || !M || root.__FORT_PLACE_V1__ || typeof canvas === 'undefined') return;
  const stats = { drags: 0, walls: 0, guns: 0, nests: 0, yard: 0 }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const layer = document.createElement('canvas'); layer.id = 'fort-place-layer'; layer.dataset.overlay = 'fort-place';
  layer.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:auto;display:none'; canvas.after(layer);      // over the field, under every panel
  const g = layer.getContext('2d'), touches = new Set(); let carry = null, swallow = 0;

  const troops = () => [...selectedUnits].filter(u => !u.dead && !u.routing && u.side === 'france' && (u.type === 'infantry' || u.type === 'artillery' || u.type === 'officer' || u.type === 'drummer'));
  const nearFort = p => M.forts('france').filter(f => dist(f, p) < cfg.reach);
  // One of the chosen under the finger?
  const grip = (x, y) => { const r = cfg.grip; return troops().some(u => { const s = shown(u.x, u.y); return Math.abs(s.x - x) < r && y - s.y < r && s.y - y < r * 1.8; }); };
  const gunsChosen = () => selectedRegiments().some(r => r.kind === 'artillery');
  const footChosen = () => selectedRegiments().some(r => (r.kind || 'infantry') === 'infantry') || troops().some(u => u.type === 'infantry' && !u.regimentId);

  const riflemen = () => { const t = troops(); return root.__SNIPER_NEST_V1__ && t.length && t.every(u => u.loose) ? t : null; };
  // On the screen a rampart lies as much higher as it is tall: pixels above the ground at this place.
  const lift = (x, y) => root.__ISO_VIEW_V1__?.isOn() ? P.heightAt(x, y) * .866 * camera.zoom : 0;
  const shown = (x, y) => { const s = worldToScreen(x, y); s.y -= lift(x, y); return s; };
  // Where it would come to stand if let go here (screen px): { kind, x, y, slots }.
  function target(px, py) {
    const w = screenToWorld(px, py), under = d => { const h = lift(d.x, d.y); return h ? screenToWorld(px, py + h) : w; };
    const decks = P.decks().filter(d => d.side === 'france'), nearest = (kind, reach) => decks.filter(d => (d.type === 'platform') === (kind === 'gun')).map(d => { const q = under(d); return { d, e: P.away(d, q.x, q.y) }; }).filter(q => q.e < reach).sort((a, b) => a.e - b.e)[0]?.d;
    const m = riflemen() && root.__SNIPER_NEST_V1__.at(w.x, w.y, 'france', cfg.snap); if (m) return { kind: 'nest', x: m.box.x, y: m.box.y, nest: m, slots: [m.box] };
    const gun = gunsChosen() && nearest('gun', cfg.snap); if (gun) return { kind: 'gun', x: gun.x, y: gun.y, deck: gun, slots: [{ x: gun.x, y: gun.y }] };
    if (footChosen()) {
      const wall = nearest('wall', cfg.snap);
      if (wall) { const at = under(wall), q = P.onto(wall, at.x, at.y); return { kind: 'wall', ...q, deck: wall, slots: P.preview(wall, troops().filter(u => u.type === 'infantry').length, q) }; }
    }
    const f = nearFort(w).find(q => q.walls.some(d => dist(d, q) > dist(w, q) + 20)); if (f && root.__FORT_WATCH_V1__?.within(f, w)) return { kind: 'yard', x: w.x, y: w.y, fort: f, slots: [] };
    return null;
  }

  // ---- the hand ----
  const mine = e => e.target === canvas || carry?.id === e.pointerId;
  const eat = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') touches.add(e.pointerId);
    if (carry && touches.size > 1) { drop(false); return; }
    if (e.target !== canvas || carry || touches.size > 1 || e.pointerType !== 'touch' && e.button !== 0) return;
    if (buildMode || gameOver || typeof rallyPlacementBuilding !== 'undefined' && rallyPlacementBuilding || !selectedUnits.size || !F.works().length) return;
    const w = screenToWorld(e.clientX, e.clientY); if (!nearFort(w).length || !grip(e.clientX, e.clientY)) return;
    carry = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, live: false, to: null, at: 0 };
  }, true);
  addEventListener('pointermove', e => {
    if (!carry || e.pointerId !== carry.id) return;
    carry.x = e.clientX; carry.y = e.clientY;
    if (!carry.live) {
      if (Math.hypot(carry.x - carry.sx, carry.y - carry.sy) < cfg.dragPx) return;
      carry.live = true; stats.drags++;
      // The other hands on this pointer let go: it is no box and no arrow.
      canvas.dispatchEvent(new PointerEvent('pointercancel', { pointerId: e.pointerId, pointerType: e.pointerType, bubbles: false }));
      if (typeof drag !== 'undefined') drag.active = drag.moved = false;
    }
    eat(e); const now = performance.now(); if (now - carry.at > 40) { carry.at = now; carry.to = target(carry.x, carry.y); paint(); }
  }, true);
  function drop(done) {
    const c = carry; carry = null; if (!c) return; if (c.live) { swallow = performance.now() + 400; paint(); }
    if (!done || !c.live) return;
    const to = target(c.x, c.y);
    if (!to) { statusEl.textContent = 'Laat los op een muur, een schietgat of de binnenplaats van het fort.'; return; }
    if (to.kind === 'yard') {
      stats.yard++; const run = () => !!M.order();
      if (root.__COMMAND_GATEWAY_V1__) root.__COMMAND_GATEWAY_V1__.run('action', { action: 'fort-man' }, run); else run();
    } else { stats[to.kind === 'gun' ? 'guns' : to.kind === 'nest' ? 'nests' : 'walls']++; issueMove(to.x, to.y); }
    actionSignature = '';
  }
  addEventListener('pointerup', e => {
    if (e.pointerType === 'touch') touches.delete(e.pointerId);
    if (!carry || e.pointerId !== carry.id) return;
    if (carry.live) { carry.x = e.clientX; carry.y = e.clientY; eat(e); } drop(true);
  }, true);
  addEventListener('pointercancel', e => { if (e.pointerType === 'touch' && e.isTrusted) touches.delete(e.pointerId); if (e.isTrusted && carry?.id === e.pointerId) drop(false); }, true);
  for (const type of ['mousemove', 'mouseup', 'click']) addEventListener(type, e => { if (e.target === canvas && (carry?.live || performance.now() < swallow)) eat(e); }, true);

  // ---- what one sees while dragging ----
  // Out of the page while there is nothing on it: a phone lays every full-screen layer over the field, empty or not.
  function paint() {
    layer.style.display = carry?.live ? 'block' : 'none'; if (!carry?.live) { layer.width = layer.height = 1; return; }
    const r = devicePixelRatio || 1, w = innerWidth, h = innerHeight;
    if (layer.width !== Math.round(w * r) || layer.height !== Math.round(h * r)) { layer.width = Math.round(w * r); layer.height = Math.round(h * r); layer.style.width = w + 'px'; layer.style.height = h + 'px'; }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    const guns = gunsChosen(), foot = footChosen(), to = carry.to;
    for (const d of P.decks()) {
      if (d.side !== 'france' || !(d.type === 'platform' ? guns : foot)) continue;
      const on = to && (to.deck === d || to.kind === 'yard'), a = d.length / 2 - 2, b = d.depth / 2 - 2, up = lift(d.x, d.y);
      g.beginPath(); [[-a, -b], [a, -b], [a, b], [-a, b]].forEach(([u, v], i) => { const c = Math.cos(d.angle), n = Math.sin(d.angle), s = worldToScreen(d.x + c * u - n * v, d.y + n * u + c * v); s.y -= up; i ? g.lineTo(s.x, s.y) : g.moveTo(s.x, s.y); }); g.closePath();
      g.fillStyle = on ? 'rgba(240,196,92,.42)' : 'rgba(240,226,180,.20)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = on ? 'rgba(255,224,140,.95)' : 'rgba(250,240,205,.45)'; g.stroke();
    }
    if (riflemen()) for (const m of root.__SNIPER_NEST_V1__.list()) if (m.side === 'france') { const q = shown(m.box.x, m.box.y); g.beginPath(); g.arc(q.x, q.y - 26 * camera.zoom, Math.max(9, 24 * camera.zoom), 0, 7); g.fillStyle = to?.nest === m ? 'rgba(240,196,92,.42)' : 'rgba(240,226,180,.20)'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(255,224,140,.9)'; g.stroke(); }
    for (const s of to?.slots || []) { const p = shown(s.x, s.y); g.beginPath(); g.ellipse(p.x, p.y, 5, 3.2, 0, 0, Math.PI * 2); g.fillStyle = '#ffe39a'; g.fill(); g.strokeStyle = 'rgba(30,20,8,.8)'; g.stroke(); }
    const word = !to ? 'Sleep naar een muur of schietgat' : to.kind === 'gun' ? 'Kanon hier opstellen' : to.kind === 'nest' ? `Scherpschutter in ${to.nest.k.name}` : to.kind === 'wall' ? `${to.slots.length} man achter deze muur` : 'Zelf de beste plekken laten kiezen';
    g.font = '600 14px "Palatino Linotype",Palatino,Georgia,serif'; const tw = g.measureText(word).width + 20, tx = Math.max(6, Math.min(w - tw - 6, carry.x - tw / 2)), ty = carry.y < 170 ? carry.y + 34 : carry.y - 62;
    g.fillStyle = 'rgba(28,22,14,.88)'; g.beginPath(); g.roundRect(tx, ty, tw, 26, 5); g.fill(); g.strokeStyle = to ? '#e8c25e' : '#8d7f61'; g.stroke(); g.fillStyle = '#f6ead0'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(word, tx + tw / 2, ty + 14);
  }
  const api = Object.freeze({ version: '1.0', target, carrying: () => carry && { ...carry }, stats: () => ({ ...stats }) });
  root.__FORT_PLACE_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-place-v1', api, { phase: 'input', legacyBridge: false, responsibility: 'dragging regiments and guns to the walls and embrasures of a fort' });
})(window);
