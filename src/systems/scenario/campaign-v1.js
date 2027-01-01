'use strict';
// ---------- De veldtocht: a battle of it (play.html?slag=<id>, chapters-v1.js) ----------
// Lays out both armies, leads the enemy, says who has won and keeps the medals. The two chapters
// in the fort are played by fort-scenario-v1; here they get their briefing, the men they bring
// along and the same report at the end. In the open field nobody builds or trains: what stands
// there, and what the chapter sends later, is all there is.
(function installCampaignV1(root) {
  const K = root.__CAMPAIGN_CHAPTERS__, chapter = K?.get(new URLSearchParams(location.search).get('slag'));
  if (!chapter || root.__CAMPAIGN_V1__) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => setTimeout(() => installCampaignV1(root), 90), { once: true }); return; }
  const F = chapter.field || null, M = F?.mark || null, fort = F ? null : root.__FORT_SCENARIO_V1__;
  if (!F && !fort) { setTimeout(() => installCampaignV1(root), 120); return; }
  // How many men the enemy brings, by the strength chosen in the menu.
  const FORCE = { rustig: .78, gewoon: 1, geducht: 1.18 }[root.NRTS_CONFIG?.ai?.level] || 1;
  const LOOK = .5, NEAR = 430, LEAST = 5, FEW = 3, CHARTED = 1500;
  const FELL_BACK = new Set(['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming']);
  const S = { begun: false, over: null, start: 0, held: 0, taken: 0, came: 0, total: 0, medals: 0, lost: 0, time: 0 };
  const seen = new Set();
  const say = text => { statusEl.textContent = text; };
  // Who ran from his regiment and far off the field has left the battle, though he got his breath back there.
  const heart = F && (F.mark || { x: F.look[0] + 450, y: F.look[1] }), FLED = 1300;
  const fled = u => heart && Math.hypot(u.x - heart.x, u.y - heart.y) > FLED && !regiments.some(r => r.id === u.regimentId && !r.destroyed);
  const fighters = side => units.filter(u => !u.dead && !u.routing && u.side === side && u.type !== 'worker' && !fled(u));
  const inMark = u => Math.hypot(u.x - M.x, u.y - M.y) <= M.r;
  const time = n => `${Math.floor(Math.max(0, n) / 60)}:${String(Math.floor(Math.max(0, n)) % 60).padStart(2, '0')}`;
  const coming = () => waiting('britain').reduce((n, l) => n + l.troops.reduce((m, t) => m + (t[0] === 'guns' ? 3 : strength('britain', t[0], t[3]) + (t[0] === 'horse' ? 1 : 2)), 0), 0);
  const waiting = side => F ? F.later?.filter((l, i) => i >= S.came && l.side === side) || [] : [];

  // ---- the two armies ----
  const strength = (side, kind, men) => side === 'britain' ? Math.max(kind === 'horse' ? 6 : 12, Math.min(34, Math.round((men || 0) * FORCE))) : men;
  function raise(side, [kind, x, y, men, troop]) {
    const facing = side === 'france' ? 0 : Math.PI, n = strength(side, kind, men);
    let reg = null;
    if (kind === 'guns') reg = makeBatteryScenarioV062(side, x, y);
    else if (kind === 'horse') {
      const list = []; for (let i = 0; i < n; i++) list.push(createUnit(side, 'cavalry', x + (i % 4) * 30, y + Math.floor(i / 4) * 32));
      const chief = createUnit(side, 'officer', x + 45, y - 38); root.__TROOPS_V1__?.setTroop(chief, 'mounted'); list.push(chief);
      reg = createCavalryRegimentV06(side, list);
    } else {
      reg = makeInfantryRegimentScenarioV062(side, x - 70, y - 20, n);
      if (reg && troop) { for (const u of regimentMembers(reg)) if (u.type === 'infantry') root.__TROOPS_V1__?.setTroop(u, troop); reg.troop = troop; }
    }
    if (!reg) return null;
    // Drawn up as they stand: nobody has to find his place first. In line where a place is held, else in
    // column: a line is twice as wide as the room between two regiments on the march.
    const drawn = (side === 'britain' ? F?.foes === 'guard' : F?.win === 'last') ? 'line' : 'column';
    if (kind === 'foot') { reg.facing = facing; arrangeRegiment(reg, x, y, drawn); for (const u of regimentMembers(reg)) { u.x = u.targetX; u.y = u.targetY; u.facing = facing; } }
    else for (const u of regimentMembers(reg)) u.facing = facing;
    reg.facing = facing; if (side === 'britain') reg.campaignPost = { x, y };
    return reg;
  }
  // Experience from the battles before, a victory at a time over the regiments of foot and horse.
  function honours(regs) {
    const { victories } = K.carried(chapter.id), line = regs.filter(r => r && groupKindV06(r) !== 'artillery'), ranks = root.NRTS_CONFIG?.regimentExperience?.ranks || [];
    for (let i = 0; i < victories && line.length; i++) { const r = line[i % line.length]; r.victories = (r.victories || 0) + 1; }
    for (const r of line) r.rank = ranks.reduce((at, k, i) => (r.victories || 0) >= k.victories ? i : at, 0);
  }
  function setup() {
    Object.assign(S, { begun: S.begun, over: null, start: elapsed, held: 0, taken: 0, came: 0, medals: 0, lost: 0, time: 0 }); seen.clear();
    const guard = K.carried(chapter.id).guard;
    if (F) {
      clearScenarioUnitsV062(); units.length = regiments.length = projectiles.length = 0; gameOver = false; v05PeaceMode = false;
      for (const side of ['france', 'britain']) Object.assign(economies[side], { food: 9000, bread: 9000, wood: 0, iron: 0 });
      const own = F.own.map(t => raise('france', t)); for (const t of F.foe) raise('britain', t);
      if (guard) own.push(raise('france', ['foot', F.own[0][1] - 190, F.own[0][2] + 60, 24, 'guard']));
      honours(own);
      const c = EXPLORE_CELL, at = M || { x: F.look[0] + 450, y: F.look[1] };
      for (let x = at.x - CHARTED; x <= at.x + CHARTED; x += c) for (let y = at.y - CHARTED; y <= at.y + CHARTED; y += c) if (Math.hypot(x - at.x, y - at.y) <= CHARTED) exploredCells.add(exploreKeyV06(x, y));
      recalcPopCap('france'); recalcPopCap('britain'); root.__VISION_EPOCH__ = (root.__VISION_EPOCH__ || 0) + 1; root.__LARGE_ARMY_PERFORMANCE_V1__?.prepareFrameIndexes?.();
      stage(); focus(); actionSignature = ''; updateHud(true); say(chapter.task);
    } else {
      const mine = regiments.filter(r => r.side === 'france' && !r.destroyed);
      if (guard) { const near = mine.find(r => groupKindV06(r) === 'infantry'), c = near && centroid(regimentMembers(near)); if (c) mine.push(raise('france', ['foot', c.x - 120, c.y + 30, 24, 'guard'])); }
      honours(mine); actionSignature = ''; updateHud(true);
    }
    S.total = fighters('britain').length + coming();
    count(); draw();
  }
  function focus() { if (!F) return; camera.zoom = Math.max(.5, Math.min(.95, innerWidth / 1600)); lookAtPlace(F.look[0], F.look[1]); }
  // Everybody who ever stood in the player's ranks, so that it can be told who is missing.
  function count() { for (const u of units) if (!u.dead && u.side === 'france' && u.type !== 'worker') seen.add(u.id); }
  const lost = () => seen.size ? 1 - units.filter(u => !u.dead && u.side === 'france' && u.type !== 'worker').length / seen.size : 0;

  // ---- the goal on the field: a flag and its circle ----
  function stage() {
    if (!F) return;
    const mine = S.held > 0 || F.win === 'last' && !S.taken;
    root.__TERRITORIES__?.stage({ radius: M?.r || 0, points: M ? [{ id: 'doel', label: M.name[0].toUpperCase() + M.name.slice(1), x: M.x, y: M.y, owner: S.over === 'gewonnen' || mine ? 'france' : 'britain',
      claim: S.held > 0 || S.taken > 0 ? 'x' : null, progress: F.win === 'last' ? S.taken / F.taken : S.held / (F.hold || 1) }] : [] });
  }

  // ---- the enemy ----
  const alive = reg => reg && !reg.destroyed && regimentMembers(reg).some(u => !u.dead && !u.routing);
  const middle = reg => centroid(regimentMembers(reg).filter(u => !u.dead && !u.routing));
  const shaken = reg => FELL_BACK.has(root.__BATTLE_COHESION_V1__?.state?.(reg)?.phase);
  function order(reg, x, y, formation, facing) {
    const last = reg.campaignOrder; if (last && last.formation === formation && Math.hypot(last.x - x, last.y - y) < 45) return;
    reg.campaignOrder = { x, y, formation }; orderGroupPathV06(reg, x, y, formation, facing);
  }
  // A guard: every regiment keeps its post, steps towards whoever comes near it, and goes back. Is the
  // goal itself lost, then all who are near go for it, one beside the other.
  function guard() {
    const foes = fighters('france'); if (!foes.length) return;
    const regs = regiments.filter(r => r.side === 'britain' && alive(r)), inside = foes.filter(inMark), ours = fighters('britain').some(inMark);
    regs.forEach((reg, i) => {
      if (shaken(reg)) { reg.campaignOrder = null; return; }
      const kind = groupKindV06(reg), c = middle(reg), post = reg.campaignPost;
      let foe = null, near = Infinity; for (const f of foes) { const d = Math.hypot(f.x - c.x, f.y - c.y); if (d < near) { near = d; foe = f; } }
      const a = Math.atan2(foe.y - c.y, foe.x - c.x);
      if (kind === 'artillery') { order(reg, post.x, post.y, 'line', a); return; }
      if (inside.length >= LEAST && !ours) { const k = (i - (regs.length - 1) / 2) * 90; order(reg, M.x + 40 - Math.sin(a) * k, M.y + Math.cos(a) * k, 'column', a); return; }
      // Horse strikes at who stands within reach; foot goes no further than its front.
      const far = Math.hypot(foe.x - post.x, foe.y - post.y), reach = kind === 'cavalry' ? NEAR * 1.5 : NEAR;
      if (far < reach) { const step = kind === 'cavalry' ? far : Math.min(90, Math.max(0, far - 150)), b = Math.atan2(foe.y - post.y, foe.x - post.x); order(reg, post.x + Math.cos(b) * step, post.y + Math.sin(b) * step, kind === 'cavalry' ? 'column' : 'line', b); }
      else order(reg, post.x, post.y, 'line', Math.PI);
    });
  }
  function arrive() {
    const l = F.later?.[S.came], now = elapsed - S.start; if (!l) return;
    // In the open field the next ones do not keep him waiting once the first line has been beaten.
    if (now < l.at && !(F.win === 'break' && now > 20 && fighters('britain').length <= 3)) return; S.came++;
    const c = l.troops.reduce((s, t) => ({ x: s.x + t[1] / l.troops.length, y: s.y + t[2] / l.troops.length }), { x: 0, y: 0 });
    for (const t of l.troops) {
      const reg = raise(l.side, t); if (!reg) continue;
      const to = l.to || (F.foes === 'guard' && M ? [M.x + 180, M.y] : null); if (!to) continue;
      const x = to[0] + t[1] - c.x, y = to[1] + t[2] - c.y; if (reg.campaignPost) reg.campaignPost = { x, y }; orderGroupPathV06(reg, x, y, 'line', l.side === 'france' ? 0 : Math.PI);
    }
    recalcPopCap(l.side); root.__VISION_EPOCH__ = (root.__VISION_EPOCH__ || 0) + 1; say(l.say); actionSignature = ''; updateHud(true);
  }
  if (F) {
    document.body.classList.add('veldtocht');
    // Nobody trains, gathers or wins the ordinary way here.
    checkVictory = function noOrdinaryVictory() {}; aiDevelop = function noDevelopment() {};
    if (root.__BATTLE__) root.__BATTLE__ = Object.freeze({ ...root.__BATTLE__, territoryStep() {} });
    // The commander of the field counts from behind his own men, not from a headquarters far away.
    const baseTC = aiBritishTC, rear = F.foe.reduce((s, t) => ({ x: s.x + t[1] / F.foe.length, y: s.y + t[2] / F.foe.length }), { x: 0, y: 0 });
    aiBritishTC = function aiCampOfTheField() { const tc = baseTC(); return tc ? Object.assign(Object.create(tc), { x: rear.x + 260, y: rear.y }) : tc; };
    const baseTarget = aiStrategicTarget, baseChoose = aiChooseState, baseMilitary = aiMilitaryOrder;
    aiStrategicTarget = function aimAtTheGoal() {
      if (S.over) return baseTarget();
      if (M) return { x: M.x, y: M.y, kind: 'fort', id: 'doel', score: 0 };
      // No goal but the army itself: the nearest regiment of it.
      let best = null, near = Infinity; for (const r of regiments) { if (r.side !== 'france' || !alive(r)) continue; const c = middle(r), d = Math.hypot(c.x - rear.x, c.y - rear.y); if (d < near) { near = d; best = { x: c.x, y: c.y, kind: 'regiment', id: r.id, score: d }; } }
      return best || baseTarget();
    };
    aiChooseState = function pressOn(regs) { baseChoose(regs); return 'ATTACK'; };
    aiMilitaryOrder = function aiMilitaryOrderInCampaign(...args) { if (S.over || !S.begun) return; if (F.foes === 'guard') guard(); else baseMilitary.apply(this, args); };
  }

  // ---- who wins ----
  function look(dt) {
    count(); if (!F || S.over) return;
    arrive();
    const mine = fighters('france'), foe = fighters('britain'), now = elapsed - S.start;
    if (mine.length <= Math.max(FEW, seen.size * .08) && !waiting('france').length) return over('verloren');
    if (!foe.length && !waiting('britain').length) return over('gewonnen');
    if (F.win === 'break') { if (!waiting('britain').length && foe.length <= S.total * F.broken) over('gewonnen'); return; }
    const inside = mine.filter(inMark).length, theirs = foe.filter(inMark).length;
    if (F.win === 'hold') {
      S.held = inside >= LEAST && !theirs ? S.held + dt : Math.max(0, S.held - dt * 2); stage();
      if (S.held >= F.hold) over('gewonnen');
    } else {
      S.taken = theirs >= LEAST && !inside ? S.taken + dt : Math.max(0, S.taken - dt * 2); stage();
      if (S.taken >= F.taken) over('verloren'); else if (now >= F.until) over('gewonnen');
    }
  }
  function line() {
    if (!F) return ''; const now = elapsed - S.start;
    if (S.over) return S.over === 'gewonnen' ? 'Gewonnen!' : 'Verloren';
    if (F.win === 'break') return `Versla nog ${Math.max(0, Math.ceil(fighters('britain').length + coming() - S.total * F.broken))} Britten · ${time(now)}`;
    if (F.win === 'last') return S.taken > 0 ? `De vijand houdt ${M.name}! Nog ${Math.ceil(F.taken - S.taken)} s` : `Houd ${M.name} nog ${time(F.until - now)}`;
    return S.held > 0 ? `Je houdt ${M.name}: nog ${Math.ceil(F.hold - S.held)} s` : `Neem ${M.name} in · ${time(now)}`;
  }
  // The end, also of a battle in the fort: true when the report has been given here.
  function over(result) {
    if (S.over) return true;
    count(); S.over = result; gameOver = true; S.time = elapsed - S.start; S.lost = Math.max(0, lost());
    S.medals = result === 'gewonnen' ? K.won(chapter.id, S.lost, S.time) : 0;
    stage(); draw(); report(result); return true;
  }

  // ---- what is said: the order before the battle, the report after it ----
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  // A white cross with a gilt heart on a red ribbon.
  const MEDAL = '<svg viewBox="0 0 32 40" aria-hidden="true"><path class="lint" d="M9 1h14l-4.5 13h-5z"/><path class="kruis" d="M11.5 12h9l-2.6 9.4 9.6-2.9v9l-9.6-2.6 2.6 9.6h-9l2.6-9.6-9.6 2.6v-9l9.6 2.9z"/><circle class="hart" cx="16" cy="23" r="4"/></svg>';
  function medals(n) { const box = el('span', 'vt-medals'); box.setAttribute('role', 'img'); box.setAttribute('aria-label', `${n} van 3 medailles`); for (let i = 0; i < 3; i++) { const m = el('i', i < n ? 'won' : ''); m.innerHTML = MEDAL; box.append(m); } return box; }
  const card = document.createElement('dialog'); card.id = 'campaignCard'; card.setAttribute('aria-labelledby', 'campaignTitle');
  card.addEventListener('cancel', e => e.preventDefault()); document.body.append(card);
  const button = (text, go, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = go; return b; };
  const mapHref = () => { const u = new URL('./', location.href); for (const k of ['land', 'tegen', 'vijand']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); } u.searchParams.set('veldtocht', '1'); return u.href; };
  function open(title, over1, parts, buttons) {
    const head = el('h2', '', title), foot = el('footer'); head.id = 'campaignTitle'; foot.append(...buttons);
    card.replaceChildren(el('p', 'vt-over', over1), head, ...parts, foot); if (!card.open) card.showModal(); buttons.at(-1).focus({ preventScroll: true });
  }
  const number = K.CHAPTERS.indexOf(chapter) + 1, title = () => `De veldtocht · slag ${number} van ${K.CHAPTERS.length}`;
  function brief() {
    const list = el('ul', 'vt-aims'); for (const a of K.aims(chapter)) list.append(el('li', '', a));
    const parts = [el('p', '', chapter.story), list, el('p', 'vt-tip', chapter.tip)], { victories, guard } = K.carried(chapter.id);
    if (victories) parts.push(el('p', 'vt-more', `Je leger heeft ervaring opgedaan: ${victories} ${victories === 1 ? 'medaille telt' : 'medailles tellen'} mee.${guard ? ' De Garde sluit zich bij je aan!' : ''}`));
    open(chapter.name, title(), parts, [button('Terug naar de kaart', () => { location.href = mapHref(); }, 'vt-quiet'), button('Ten aanval!', () => { card.close(); S.begun = true; S.start = elapsed; draw(); })]);
  }
  function report(result) {
    const won = result === 'gewonnen', next = K.after(chapter.id), share = Math.round(S.lost * 100);
    const facts = el('dl', 'vt-facts'); for (const [k, v] of [['Duur', time(S.time)], ['Eigen verliezen', `${share}%`], ['Vijand over', String(fighters('britain').length)]]) { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); facts.append(d); }
    const aims = el('ul', 'vt-aims'), met = won ? [true, S.lost <= chapter.lost, K.weigh(chapter, S.lost, S.time) - 1 - (S.lost <= chapter.lost) > 0] : [false, false, false];
    K.aims(chapter).forEach((a, i) => aims.append(el('li', met[i] ? 'met' : 'missed', a)));
    const parts = won ? [medals(S.medals), el('p', '', next ? `De weg naar ${next.place} ligt open.` : 'De oorlog is voorbij. Het land is van jou, en je leger trekt met muziek de stad binnen.'), facts, aims]
      : [el('p', '', 'De slag is verloren, maar de veldtocht niet. Verzamel je leger en probeer het opnieuw.'), facts, el('p', 'vt-tip', chapter.tip)];
    const again = button('Opnieuw', () => { card.close(); resetGame(); }, won ? 'vt-quiet' : ''), chart = button('Naar de kaart', () => { location.href = mapHref(); }, won && !next ? '' : 'vt-quiet');
    const on = won && next ? [chart, again, button('Volgende slag', () => { location.href = K.address(next.id); })] : won ? [again, chart] : [chart, again];
    setTimeout(() => open(won ? (next ? 'Overwinning!' : 'De veldtocht is gewonnen!') : 'Nederlaag', title(), parts, on), won ? 900 : 500);
  }

  // ---- the line above the field ----
  const bar = el('div'); bar.id = 'campaignBar'; bar.setAttribute('role', 'status'); if (F) document.body.append(bar);
  function draw() { const t = line(); if (F && bar.textContent !== t) bar.textContent = t; }
  const place = () => bar.style.setProperty('--veld-top', `${Math.round(document.querySelector('.topbar')?.getBoundingClientRect().bottom || 60)}px`);
  place(); addEventListener('resize', place);
  const busy = new MutationObserver(records => { if (records.some(r => r.target.getAttribute?.('aria-busy') === 'false')) { busy.disconnect(); focus(); } });
  if (F) { busy.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] }); setTimeout(() => busy.disconnect(), 60000); }

  // ---- time: it stands still while the order is read ----
  let clock = 0;
  const baseUpdate = update;
  update = function updateCampaign(dt) {
    if (!S.begun) return; const r = baseUpdate(dt);
    if ((clock += dt) >= LOOK) { const step = clock; clock = 0; if (!S.over) look(step); draw(); } return r;
  };
  const baseReset = resetGame;
  resetGame = function resetCampaignBattle(...args) { if (card.open) card.close(); const r = baseReset(...args); messageEl.classList.add('hidden'); setup(); S.start = elapsed; return r; };
  const api = Object.freeze({ version: '1.0', chapter, state: () => ({ ...S, mine: fighters('france').length, foes: fighters('britain').length, lost: S.over ? S.lost : lost() }), over, begin: () => { if (card.open) card.close(); S.begun = true; S.start = elapsed; } });
  root.__CAMPAIGN_V1__ = api;
  root.NRTS?.subsystems?.register?.('campaign-v1', api, { phase: 'scenario', legacyBridge: false, responsibility: 'the battles of the campaign: both armies, the enemy, the goal, medals and report' });
  setup(); brief();
})(window);
