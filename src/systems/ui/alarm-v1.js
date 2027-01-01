'use strict';
// ---------- Alarm v1 (NRTS_CONFIG.alarm) ----------
// A messenger for what happens out of sight: when one's men, buildings or walls are attacked
// elsewhere on the map a note comes up, with a ring on the small map; a tap takes one there.
// A fight is told once, until it has been quiet there for a while. It only looks: twice a
// second it compares strengths with those of the look before, so it works the same on the
// view of an online match, where it also tells what the server's own messages would have said.
(function installAlarmV1(root) {
  const cfg = root.NRTS_CONFIG?.alarm;
  if (!cfg || root.__NRTS_SERVER__) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installAlarmV1(root), { once: true }); return; }
  if (root.__ALARM_V1__) return;
  const stats = { raised: 0, followed: 0 }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const online = () => !!root.__ONLINE_MATCH_V1__?.active, wall = () => performance.now() / 1000;
  const labelOf = b => (b.type === 'farm' ? 'graanakker' : BUILDINGS[b.type]?.label || 'gebouw').toLowerCase();
  // What is told first when more goes on at one place.
  const RANK = { lost: 6, fire: 5, breach: 4, building: 3, workers: 2, regiment: 1, men: 0 };
  let men = new Map(), houses = new Map(), walls = new Map(), groups = new Map(), fights = [], notes = [], last = null, first = true, was = 0;

  const box = document.createElement('div'); box.id = 'alarms'; box.setAttribute('role', 'status'); document.body.append(box);
  const inSight = p => { const s = worldToScreen(p.x, p.y); return s.x > 0 && s.y > 0 && s.x < innerWidth && s.y < innerHeight; };
  const enemyNear = (p, reach) => units.some(u => !u.dead && u.side !== 'france' && Math.abs(u.x - p.x) < reach && Math.abs(u.y - p.y) < reach && isVisibleToFrance(u));

  function forget() { men.clear(); houses.clear(); walls.clear(); groups.clear(); fights = []; notes = []; last = null; first = true; draw(); }

  // ---- one look: what has been hurt since the last one ----
  function look() {
    const hits = [], now = new Map(), hit = (kind, x, y, text) => hits.push({ kind, x, y, text });
    const hurt = new Map();
    for (const u of units) {
      if (u.side !== 'france') continue; const old = men.get(u.id), hp = u.dead ? 0 : u.hp;
      if (old !== undefined && hp < old - .01) { const key = u.type === 'worker' ? 'workers' : u.regimentId || 'men'; let h = hurt.get(key); if (!h) hurt.set(key, h = { x: 0, y: 0, n: 0 }); h.x += u.x; h.y += u.y; h.n++; }
      if (!u.dead) now.set(u.id, hp);
    }
    men = now;
    for (const [key, h] of hurt) {
      const p = { x: h.x / h.n, y: h.y / h.n }; if (!enemyNear(p, cfg.reach)) continue;      // hunger and accidents are no attack
      if (key === 'workers') hit('workers', p.x, p.y, 'Je boeren worden aangevallen');
      else if (key === 'men') hit('men', p.x, p.y, 'Je soldaten worden aangevallen');
      else hit('regiment', p.x, p.y, `${getRegiment(key)?.name || 'Een regiment'} is in gevecht`);
    }
    const stand = new Map(), told = [];
    for (const b of buildings) {
      if (b.side !== 'france' || b.dead) continue;
      const old = houses.get(b.id), s = { hp: b.hp, burning: b.burning || 0, complete: b.complete, x: b.x, y: b.y, label: labelOf(b), at: old?.at ?? -99 };
      if (old) {
        if (s.burning > 0 && !(old.burning > 0)) { s.at = wall(); hit('fire', b.x, b.y, `Je ${s.label} staat in brand`); }
        else if (s.hp < old.hp - .01 && !(s.burning > 0) && enemyNear(b, cfg.reach)) { s.at = wall(); hit('building', b.x, b.y, `Je ${s.label} wordt aangevallen`); }
        else if (s.burning > 0) s.at = wall();
        if (s.complete && !old.complete) told.push(`Je ${s.label} is voltooid.`);
      }
      stand.set(b.id, s);
    }
    for (const [id, old] of houses) if (!stand.has(id) && wall() - old.at < 20) hit('lost', old.x, old.y, `Je ${old.label} is verwoest`);
    houses = stand;
    const works = new Map();
    for (const s of root.__FIELDWORKS_V1__?.works() || []) {
      const ruin = !!s.ruin; if (walls.get(s.id) === false && ruin && root.__FIELDWORKS_V1__.barrier(s)) { if (s.side === 'france') hit('breach', s.x, s.y, 'Er is een bres in je muur geschoten'); else told.push('De weg naar binnen is open!'); }
      works.set(s.id, ruin);
    }
    walls = works;
    if (online()) {
      const ranks = new Map(); for (const r of regiments) if (r.side === 'france' && !r.destroyed) { if (groups.has(r.id) && (r.rank || 0) > groups.get(r.id)) told.push(`${r.name} is bevorderd!`); ranks.set(r.id, r.rank || 0); }
      groups = ranks;
    }
    if (first) { first = false; return; }
    hits.sort((a, b) => RANK[b.kind] - RANK[a.kind]);
    for (const h of hits) report(h);
    if (online() && (told.length || hits.length)) statusEl.textContent = hits.length ? hits[0].text + '!' : told[0];
  }

  // A fight is one matter as long as blows keep falling near it; only something graver is told again.
  function report(h) {
    const t = wall(); let f = fights.find(q => dist(q, h) < cfg.near);
    if (f && t - f.at < cfg.calm && RANK[h.kind] <= RANK[f.kind]) { f.at = t; f.x += (h.x - f.x) * .2; f.y += (h.y - f.y) * .2; return; }
    const fresh = !f || t - f.at >= cfg.calm;
    if (!f) fights.push(f = {}); Object.assign(f, { kind: h.kind, x: h.x, y: h.y, at: t });
    last = { x: h.x, y: h.y };
    if (inSight(h)) return;
    notes = notes.filter(n => dist(n, h) >= cfg.near); notes.unshift({ ...h, until: t + cfg.shows, since: t }); notes.length = Math.min(notes.length, 2);
    stats.raised++; if (fresh) roll();
  }
  // A short roll of the drum, when the sound is on.
  function roll() { const A = root.__ISO_VIEW_V1__?.sound?.(); if (A?.isOn?.()) A.play('roll', { to: 'battle', gain: .6 }); }

  function go(p) {
    if (!p) return false; stats.followed++;
    lookAtPlace(p.x, p.y);
    notes = notes.filter(n => n !== p); draw(); return true;
  }
  function draw() {
    const want = notes.map(n => n.text).join('|'); if (box.dataset.shown === want) return; box.dataset.shown = want;
    box.replaceChildren(...notes.map(n => { const b = document.createElement('button'); b.type = 'button'; b.className = n.kind; b.textContent = n.text; b.title = 'Ga erheen (spatiebalk)'; b.addEventListener('click', () => go(n)); return b; }));
    document.body.classList.toggle('alarm-on', notes.length > 0);
    // Below the bar of a battle, where that is up.
    box.style.top = ''; const bar = notes.length && document.querySelector('#campaignBar, #fortWaves')?.getBoundingClientRect(), r = bar && box.getBoundingClientRect();
    if (bar?.height && r.top < bar.bottom && r.bottom > bar.top) box.style.top = `${Math.round(bar.bottom + 8)}px`;
  }
  function tick() {
    if (gameOver || elapsed < was) { forget(); was = elapsed; return; }
    was = elapsed;
    if (online() && root.__ONLINE_MATCH_V1__.phase !== 'playing') { forget(); return; }
    look(); const t = wall();
    fights = fights.filter(f => t - f.at < cfg.calm); notes = notes.filter(n => n.until > t && !inSight(n)); draw();
  }
  setInterval(tick, cfg.every * 1000);
  // The space bar goes to where it last happened.
  addEventListener('keydown', e => {
    if (e.key !== ' ' || e.repeat || !last || e.target.closest?.('input, textarea, select, button, summary, dialog, [role="button"], [contenteditable="true"]')) return;
    e.preventDefault(); go(notes[0] || last);
  });
  // The ring on the small map.
  if (typeof drawMinimap === 'function' && typeof miniPoint === 'function') {
    const base = drawMinimap;
    drawMinimap = function drawMinimapWithAlarms(...args) {
      const r = base.apply(this, args), m = minimap.width / 264, t = wall();
      for (const n of notes) {
        const p = miniPoint(n.x, n.y), beat = root.NRTS?.reduceMotion ? .5 : (t - n.since) % 1.2 / 1.2;
        for (const [w, tone] of [[4.4, `rgba(27,19,11,${.75 - beat * .5})`], [2.4, `rgba(255,92,62,${1 - beat * .6})`]]) { miniCtx.strokeStyle = tone; miniCtx.lineWidth = w * m; miniCtx.beginPath(); miniCtx.arc(p.x, p.y, (4 + beat * 12) * m, 0, 7); miniCtx.stroke(); }
      }
      return r;
    };
  }
  root.NRTS?.events?.on?.('game:reset', forget);
  const api = Object.freeze({ version: '1.0', config: cfg, notes: () => notes.map(n => ({ ...n })), look: tick, go: () => go(notes[0] || last), stats: () => ({ ...stats }) });
  root.__ALARM_V1__ = api;
  root.NRTS?.subsystems?.register?.('alarm-v1', api, { phase: 'ui', legacyBridge: false, responsibility: 'notes about attacks out of sight, and the way there' });
})(window);
