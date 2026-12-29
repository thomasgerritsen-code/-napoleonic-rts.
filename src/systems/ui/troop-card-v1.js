'use strict';
// A card for the kind of soldier you have picked: what it is good at and what is its undoing
// (config troops.kinds, and troopTraits for the plain line, horse and guns). It stays while
// the selection stays on a computer; on a phone it steps aside after a few seconds.
(function installTroopCardV1(root) {
  const cfg = root.NRTS_CONFIG, traits = cfg?.troopTraits?.kinds;
  if (!traits) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installTroopCardV1(root), { once: true }); return; }
  if (root.__TROOP_CARD_V1__ || typeof updateHud !== 'function') return;
  const HOLD = 7000, card = document.createElement('div'), title = document.createElement('strong'), pro = document.createElement('p'), con = document.createElement('p'), good = document.createElement('p'), bad = document.createElement('p'), post = document.createElement('p');
  card.id = 'troopCard'; card.hidden = true; pro.className = 'pro'; con.className = 'con'; good.className = 'versus good'; bad.className = 'versus bad'; post.className = 'versus good'; card.append(title, post, good, bad, pro, con);
  const bar = document.querySelector('.hud.bottombar'); document.body.append(card);
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const textOf = (key, side) => { const k = cfg.troops?.kinds?.[key]; return k?.pro ? { label: root.__TROOPS_V1__?.nameOf(key, side)[0] || k.label, pro: k.pro, con: k.con } : traits[key]?.pro ? traits[key] : null; };
  let shown = null, timer = 0;
  // The kind most of the picked men are of (staff and gunners do not count for themselves).
  function kindOf() {
    const counts = new Map(); let best = null, side = 'france';
    for (const u of selectedUnits) { if (u.dead || !(u.type in { infantry: 1, cavalry: 1, artillery: 1 }) && !u.troop) continue; const k = u.troop || u.type, n = (counts.get(k) || 0) + (u.type === 'artillery' ? 20 : 1); counts.set(k, n); if (!best || n > counts.get(best)) { best = k; side = u.side; } }
    return best && { key: best, side };
  }
  // Most of them up on the rampart of a fort?
  function onWall() {
    const up = root.__FIELDWORKS_V1__?.ext?.raised; if (!up || !root.__FIELDWORKS_V1__.works().length) return false;
    let n = 0, all = 0; for (const u of selectedUnits) if (!u.dead && (u.type === 'infantry' || u.type === 'artillery')) { all++; if (up(u)) n++; } return n > all / 2;
  }
  function show() {
    const k = kindOf(), nest = !!k && [...selectedUnits].some(u => u.nestUp && !u.dead), high = !!k && !nest && onWall(), id = k && k.key + k.side + (nest ? '*' : high ? '^' : ''); if (id === shown) return;
    shown = id; clearTimeout(timer); card.classList.remove('gone');
    const t = k && textOf(k.key, k.side); card.hidden = !t; if (!t) return;
    title.textContent = cap(t.label); pro.textContent = cap(t.pro) + '.'; con.textContent = cap(t.con) + '.';
    post.hidden = !high && !nest;
    if (nest) { const b = document.createElement('b'); b.textContent = 'In de toren'; post.replaceChildren(b, ` schiet ${Math.round((cfg.fieldworks.nests.range - 1) * 100)}% verder · ziet verder · moeilijk te zien en te raken`); }
    if (high) { const w = cfg.fieldworks, b = document.createElement('b'), more = n => Math.round((n - 1) * 100) + '%'; b.textContent = 'Op de wal'; post.replaceChildren(b, ` schiet ${more(Math.max(1, ...[...selectedUnits].map(u => u.dead ? 1 : root.__FORT_REACH_V1__?.factor(u) || 1)))} verder · treft ${more(w.watch.down)} harder · vangt ${Math.round((1 - w.coverRaised.damage) * 100)}% van de schade op`); }
    for (const [p, word, list] of [[good, 'Op zijn best', traits[k.key]?.good], [bad, 'Pas op voor', traits[k.key]?.bad]]) {
      p.hidden = !list; const b = document.createElement('b'); b.textContent = word; p.replaceChildren(b, ' ' + (list || []).join(' · '));
    }
    card.style.bottom = Math.round(innerHeight - (bar?.getBoundingClientRect().top ?? innerHeight) + 10) + 'px';
    if (matchMedia('(pointer: coarse)').matches) timer = setTimeout(() => card.classList.add('gone'), HOLD);
  }
  const base = updateHud;
  updateHud = function updateHudWithTroopCard(...args) { const r = base.apply(this, args); show(); return r; };
  root.__TROOP_CARD_V1__ = Object.freeze({ version: '1.0', textOf });
})(window);
