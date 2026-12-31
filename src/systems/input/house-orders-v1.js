'use strict';
// The buttons for a village house (strongpoint-v1): take the nearest one, or storm it when the enemy is
// in it; and for a regiment that holds one: bar the door, or clear it again. The house meant is outlined on the field.
(function installHouseOrdersV1(root) {
  if (!root.NRTS_CONFIG?.strongpoint) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installHouseOrdersV1(root), { once: true }); return; }
  const S = root.__STRONGPOINT_V1__; if (root.__HOUSE_ORDERS_V1__ || !S || typeof renderDynamicActions !== 'function') return;
  const off = () => gameOver || !!root.__ONLINE_MATCH_V1__?.active;
  const foot = () => off() ? [] : selectedRegiments().filter(r => r.side === 'france' && !r.destroyed && (r.kind || 'infantry') === 'infantry');
  let goal = null;
  const enemyIn = h => S.inside(h).some(u => u.side !== 'france');
  function button(action, html, title) {
    let b = actionsEl.querySelector(`[data-action="${action}"]`); if (!html) { b?.remove(); return; }
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.action = action; actionsEl.appendChild(b); }
    if (b.dataset.shown !== html) { b.innerHTML = b.dataset.shown = html; b.title = title; }
    return b;
  }
  const base = renderDynamicActions;
  renderDynamicActions = function renderHouseActions(...args) {
    const r = base.apply(this, args), regs = foot(), holding = regs.filter(q => q.housePost), free = regs.find(q => !q.housePost);
    goal = free ? S.nearestFor(free) : null;
    const storm = goal && enemyIn(goal);
    button('house-take', goal && `${storm ? 'Bestorm huis' : 'Huis innemen'}<br><small>${S.nameOf(goal)}</small>`, storm ? 'De infanterie slaat de deur in, drijft de vijand eruit en neemt het huis over.' : 'Het regiment gaat het omlijnde huis in en schiet vanuit de ramen. Je kunt ook op een huis tikken.');
    const post = holding[0]?.housePost, state = post && S.state(S.find(post.id)), done = Math.round((state?.bar || 0) * 100), on = holding.length > 0 && holding.every(q => q.housePost.bar);
    button('house-bar', post && `${on ? 'Barricade weg' : 'Barricaderen'}<br><small>${on ? done >= 100 ? 'deur zit dicht' : S.inside(S.find(post.id)).length ? `bezig: ${done}%` : 'zodra ze binnen zijn' : 'deur en ramen dicht'}</small>`, 'De deur houdt drie keer zo lang stand en de ramen dekken beter. Maar niemand kan meer naar binnen, en naar buiten gaan duurt langer. Kanonnen schieten de barricade kapot.')?.classList.toggle('active', on);
    return r;
  };
  actionsEl.addEventListener('click', e => {
    const action = e.target.closest('button[data-action^="house-"]')?.dataset.action, regs = foot(); if (!regs.length) return;
    if (action === 'house-take' && goal) {
      // Only those who are free go; a regiment that holds a house stays in it.
      const keep = [...selectedUnits], free = new Set(regs.filter(q => !q.housePost).map(q => q.id)); selectedUnits.clear(); keep.filter(u => free.has(u.regimentId)).forEach(u => selectedUnits.add(u));
      try { S.orderInto(goal.x, goal.y, goal); } finally { selectedUnits.clear(); keep.forEach(u => selectedUnits.add(u)); }
    } else if (action === 'house-bar') {
      const holding = regs.filter(q => q.housePost), on = !holding.every(q => q.housePost.bar); holding.forEach(q => S.bar(q, on));
      statusEl.textContent = on ? 'Het regiment barricadeert de deur en de ramen.' : 'De barricade wordt weggehaald.';
    } else return;
    actionSignature = ''; updateHud(true);
  });
  root.__HOUSE_ORDERS_V1__ = Object.freeze({ version: '1.0', aim: () => goal && foot().some(q => !q.housePost) ? goal : null });
})(window);
