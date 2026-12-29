'use strict';
// Sending a battered regiment to the field hospital (medics-v1, field-care-v1).
// A right click on one's own hospital, or the button "Naar het hospitaal", lays
// the selected regiments beside the tents, where the walking wounded are treated;
// the player hears when a regiment is whole again. A selected hospital tells
// what goes on in it. Each regiment gets an ordinary marching order, so this
// works in an online match as well.
(function installHospitalOrders(root) {
  if (!root.NRTS_CONFIG?.medics) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installHospitalOrders(root), { once: true }); return; }
  if (root.__HOSPITAL_ORDERS_V1__ || !root.__MEDICS_V1__ || typeof actionsEl === 'undefined') return;
  const cfg = root.NRTS_CONFIG.medics, stats = { sent: 0, mended: 0 };
  const say = text => { if (typeof statusEl !== 'undefined') statusEl.textContent = text; };
  const own = side => buildings.filter(b => !b.dead && b.complete && b.type === 'hospital' && b.side === side);
  const alive = reg => regimentMembers(reg).filter(u => !u.dead);
  const hurtIn = reg => alive(reg).filter(u => u.injuryLevel).length;
  const treatable = reg => reg && !reg.destroyed && groupKindV06(reg) !== 'artillery';
  const chosen = () => selectedRegiments().filter(treatable);
  const hospitalAt = (x, y, side) => own(side).find(b => Math.abs(x - b.x) <= b.w / 2 + 14 && Math.abs(y - b.y) <= b.h / 2 + 14) || null;
  const nearest = (reg, list) => { const c = centroid(alive(reg)); return list.slice().sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]; };

  // Beside the tents, on the side they come from; the next regiment a quarter turn further.
  const spots = [0, 1.25, -1.25, 2.5, -2.5];
  function placeAt(h, reg, taken) {
    const c = centroid(alive(reg)), a = Math.atan2(c.y - h.y, c.x - h.x), away = cfg.care.reach * 0.55;
    for (const turn of spots) {
      const p = { x: h.x + Math.cos(a + turn) * away, y: h.y + Math.sin(a + turn) * away };
      if (p.x < 60 || p.y < 60 || p.x > WORLD.width - 60 || p.y > WORLD.height - 60 || waterAtV067(p.x, p.y) || taken.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 60)) continue;
      if (root.__STUCK_RECOVERY_V2__?.segmentBlocked(p, { x: p.x + 1, y: p.y })) continue;
      return p;
    }
    return { x: h.x, y: h.y + h.h / 2 + 60 };
  }
  function send(regs, hospital, order) {
    if (!regs.length) return false;
    const keep = [...selectedUnits], taken = []; let sent = 0;
    try {
      for (const reg of regs) {
        const h = hospital || nearest(reg, own(reg.side)); if (!h) continue;
        const p = placeAt(h, reg, taken); taken.push(p); selectedUnits.clear(); for (const u of alive(reg)) selectedUnits.add(u);
        order(p.x, p.y); reg.careAt = h.id; sent++; stats.sent++;
      }
    } finally { selectedUnits.clear(); for (const u of keep) if (!u.dead) selectedUnits.add(u); }
    if (sent && regs[0].side === 'france') say(sent === 1 ? `${regs[0].name} gaat naar het veldhospitaal. Daar worden de gewonden verzorgd zolang het rustig is.` : `${sent} regimenten gaan naar het veldhospitaal.`);
    return sent > 0;
  }

  function ensureHook() {
    if (typeof issueMove !== 'function' || issueMove.hospitalOrdersV1) return;
    const base = issueMove, hooked = function issueMoveToHospital(x, y) {
      const regs = gameOver ? [] : chosen(), h = regs.length ? hospitalAt(x, y, regs[0].side) : null;
      if (h && regs.length === selectedRegiments().length && [...selectedUnits].every(u => u.regimentId) && send(regs, h, base)) return;
      for (const reg of regs) reg.careAt = null;
      return base(x, y);
    };
    Object.assign(hooked, base); hooked.hospitalOrdersV1 = true; issueMove = hooked;
  }
  ensureHook(); setInterval(ensureHook, 1000);
  const baseFacing = issueMoveWithFacingV06;
  issueMoveWithFacingV06 = Object.assign(function issueFacingLeavesHospital(...args) { for (const reg of selectedRegiments()) reg.careAt = null; return baseFacing(...args); }, baseFacing);

  // ---- "whole again" ----
  let clock = 0;
  const baseBuildings = updateBuildings;
  updateBuildings = function updateHospitalOrders(dt) {
    const r = baseBuildings(dt); if ((clock += dt) < 1) return r; clock = 0;
    for (const reg of regiments) {
      if (!reg.careAt || reg.destroyed) continue;
      const h = buildings.find(b => b.id === reg.careAt && !b.dead); if (!h) { reg.careAt = null; continue; }
      const men = alive(reg), c = centroid(men); if (Math.hypot(c.x - h.x, c.y - h.y) > cfg.care.reach || men.some(u => u.hp < u.maxHp * 0.995 && root.__FIELD_CARE_V1__.hurt(u))) continue;
      reg.careAt = null; stats.mended++; if (reg.side === 'france') say(`${reg.name} is verzorgd en weer inzetbaar.`);
    }
    return r;
  };

  // ---- the button and what the hospital tells ----
  function ensureButton() {
    let b = actionsEl.querySelector('[data-action="to-hospital"]');
    const regs = gameOver ? [] : chosen().filter(r => r.side === 'france'), hurt = regs.reduce((n, r) => n + hurtIn(r), 0);
    if (!hurt || !own('france').length) { b?.remove(); return; }
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.dataset.action = 'to-hospital';
      b.title = 'Laat het regiment bij het dichtstbijzijnde veldhospitaal verzorgen. Gewonden lopen en laden trager; daar worden ze helemaal opgelapt.';
      actionsEl.appendChild(b);
    }
    const html = `Naar hospitaal<br><small>${hurt} gewond</small>`; if (b.innerHTML !== html) b.innerHTML = html;
  }
  if (typeof renderDynamicActions === 'function') {
    const base = renderDynamicActions;
    renderDynamicActions = function renderHospitalOrder(...args) { const r = base.apply(this, args); ensureButton(); return r; };
  }
  actionsEl.addEventListener('click', e => {
    if (!e.target.closest('button[data-action="to-hospital"]')) return;
    send(chosen().filter(r => hurtIn(r)), null, (x, y) => issueMove(x, y));
    actionSignature = ''; updateHud(true);
  });
  function report(h) {
    const mine = root.__MEDICS_V1__.wounded().filter(w => w.side === h.side), n = s => mine.filter(w => w.state === s).length;
    const inside = mine.filter(w => w.state === 'healing' && w.hospital === h.id), waiting = inside.filter(w => w.waiting).length;
    const beside = units.filter(u => !u.dead && u.side === h.side && u.careUntil > elapsed && Math.hypot(u.x - h.x, u.y - h.y) < cfg.care.reach).length;
    return { inside: inside.length, waiting, beside, field: n('lying') + n('carried'), back: h.healedMen || 0,
      rounds: root.__MEDICS_V1__.teams().filter(t => t.hospital === h.id && t.state === 'round').length };
  }
  // A card in the style of the troop card: the line in the bar is too short for it all.
  const card = document.createElement('div'), title = document.createElement('strong'), list = document.createElement('dl');
  card.id = 'hospitalCard'; card.hidden = true; title.textContent = 'Veldhospitaal'; card.append(title, list); document.body.append(card);
  let shown = '';
  function showCard(q) {
    const text = !q ? '' : [['In de tenten', q.inside], ['Verzorgd bij de tenten', q.beside], ['Nog op het veld', q.field], ['Teams bij regimenten', q.rounds], ['Terug in dienst', q.back],
      ...(q.waiting ? [['Wachten op plaats (bouw een huis)', q.waiting]] : [])].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    if (text === shown) return; shown = text; card.hidden = !text; list.innerHTML = text; if (!text) return;
    card.style.bottom = Math.round(innerHeight - (document.querySelector('.hud.bottombar')?.getBoundingClientRect().top ?? innerHeight) + 10) + 'px';
  }
  const baseHud = updateHud;
  updateHud = function hospitalHud(...args) {
    const r = baseHud(...args), b = selectedBuilding;
    const q = b?.type === 'hospital' && b.complete && !b.dead && b.side === 'france' ? report(b) : null;
    if (q) setSelectionDetails(`${q.inside + q.beside} in behandeling`); else ensureButton();
    showCard(q);
    return r;
  };
  root.__HOSPITAL_ORDERS_V1__ = Object.freeze({ version: '1.0', send, report, hospitalAt, stats: () => ({ ...stats }) });
})(window);
