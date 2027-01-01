'use strict';
// ---------- Fort scenarios (play.html?scenario=..., NRTS_CONFIG.fortScenario) ----------
// "verdedig": a finished fort, a garrison and some peasants, and eight waves
// that grow heavier: foot, then guns, then horse. Between waves there is time
// and material to mend and build. The fort falls when the enemy holds the yard
// or nobody is left to defend it. The waves are led by the ordinary British
// commander and his siege (siege-v1); only his peacetime work stands still.
// "verover": the other way round, its rules are in fort-assault-v1.js.
// Here is also what both share: the fort itself, the banner and the end.
(function installFortScenarioV1(root) {
  const cfg = root.NRTS_CONFIG?.fortScenario;
  const mode = new URLSearchParams(location.search).get('scenario');
  if (!cfg || (mode !== 'verdedig' && mode !== 'verover')) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => setTimeout(() => installFortScenarioV1(root), 60), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || !root.__FORT_POSTS_V1__ || !root.__FORTRESS_V1__ || root.__FORT_SCENARIO_V1__) return;
  const { x: X, y: Y } = cfg.at, W = cfg.half.x, H = cfg.half.y;
  // How many men the enemy brings goes by the strength chosen in the menu.
  const force = n => Math.round(n * ({ rustig: .78, geducht: 1.18 }[root.NRTS_CONFIG.ai?.level] || 1));
  const state = { wave: 0, phase: 'rust', next: 0, started: 0, start: 0, beaten: 0, held: 0, over: null };
  const say = text => { statusEl.textContent = text; };
  const inYard = u => Math.abs(u.x - X) < W - 12 && Math.abs(u.y - Y) < H - 12;
  // Who ran from his regiment to the far end of the land has left the battle.
  const fled = u => Math.hypot(u.x - X, u.y - Y) > 1700 && !regiments.some(r => r.id === u.regimentId && !r.destroyed);
  const fighters = side => units.filter(u => !u.dead && !u.routing && u.side === side && u.type !== 'worker' && !fled(u));

  // Nobody trains, gathers or wins the ordinary way here.
  checkVictory = function noOrdinaryVictory() {};
  if (root.__BATTLE__) root.__BATTLE__ = Object.freeze({ ...root.__BATTLE__, territoryStep() {} });
  aiDevelop = function noDevelopment() {};
  const baseTarget = aiStrategicTarget, baseChoose = aiChooseState;
  aiStrategicTarget = function aimAtTheFort() { return state.over ? baseTarget() : { x: X, y: Y, kind: 'fort', id: 'fort', score: 0 }; };

  // ---- the fort: a complete one, its gate to the south (fortress-v1) ----
  function raise(side) {
    clearScenarioUnitsV062(); units.length = regiments.length = projectiles.length = 0; v05PeaceMode = false; gameOver = false;
    for (const q of ['france', 'britain']) Object.assign(economies[q], { food: 0, wood: 99999, iron: 99999 });
    // No woods or fields within its glacis.
    for (let i = resources.length - 1; i >= 0; i--) if (root.__FORTRESS_V1__.inward(resources[i].x - X, resources[i].y - Y) > -190) resources.splice(i, 1);
    root.__FORTRESS_V1__.raise(side, X, Y, true);
    Object.assign(economies.britain, { wood: 0, iron: 0 });
  }
  // Every staff has the plan of the fort: it and the land before its walls are known from the start, whoever holds it.
  function charted() { const c = EXPLORE_CELL, R = cfg.charted; for (let x = X - R; x <= X + R; x += c) for (let y = Y - R; y <= Y + R; y += c) if (Math.hypot(x - X, y - Y) <= R) exploredCells.add(exploreKeyV06(x, y)); }
  function ready(wood, iron) {
    charted();
    Object.assign(economies.france, { food: 400, wood, iron, planks: 120, steel: 80 });
    recalcPopCap('france'); recalcPopCap('britain'); root.__VISION_EPOCH__ = (root.__VISION_EPOCH__ || 0) + 1; root.__LARGE_ARMY_PERFORMANCE_V1__?.prepareFrameIndexes?.();
    focus(); actionSignature = ''; updateHud(true); draw();
  }
  // Horse follow only an officer on horseback.
  function horse(side, x, y, n) {
    const men = []; for (let i = 0; i < n; i++) men.push(createUnit(side, 'cavalry', x + (i % 4) * 30, y + Math.floor(i / 4) * 32));
    const chief = createUnit(side, 'officer', x + 45, y - 38); root.__TROOPS_V1__?.setTroop(chief, 'mounted'); men.push(chief);
    return createCavalryRegimentV06(side, men);
  }
  // ---- "verdedig": the opening ----
  function garrison() {
    raise('france');
    Object.assign(state, { wave: 0, phase: 'rust', next: elapsed + cfg.prepare, start: elapsed, beaten: 0, held: 0, over: null });
    for (let i = 0; i < cfg.workers; i++) createUnit('france', 'worker', X - 60 + i % 4 * 24, Y + 170 + Math.floor(i / 4) * 26);
    // Drawn up on the parade ground, looking the way the enemy will come.
    const spots = [[90, -90], [90, 60], [-60, 40], [-40, -110]].slice(0, cfg.regiments);
    const regs = spots.map(([dx, dy]) => makeInfantryRegimentScenarioV062('france', X + dx - 40, Y + dy - 20, cfg.garrison));
    for (let i = 0; i < cfg.guns; i++) makeBatteryScenarioV062('france', X + 200, Y + 60 + i * 44);
    regs.forEach((reg, i) => reg && orderGroupPathV06(reg, X + spots[i][0], Y + spots[i][1], 'line', 0));
    ready(cfg.wood, cfg.iron);
    say('Houd het fort! Zet je mannen op de wallen en je kanonnen achter de schietgaten van de bastions. Je boeren kunnen herstellen.');
  }
  function focus() { const at = rules.focus || { x: X + 40, y: Y + 20 }; camera.zoom = Math.max(0.45, Math.min(1, innerWidth / 1700)); lookAtPlace(at.x, at.y); }

  // ---- the waves ----
  function launch() {
    const k = cfg.waves[state.wave]; if (!k) return;
    state.wave++; state.phase = 'aanval'; state.started = elapsed;
    const a = k.from || 0, far = cfg.distance, at = (d, side) => ({ x: X + Math.cos(a) * d - Math.sin(a) * side, y: Math.max(140, Math.min(WORLD.height - 140, Y + Math.sin(a) * d + Math.cos(a) * side)) });
    const facing = a + Math.PI, form = (reg, p) => { if (reg) orderGroupPathV06(reg, p.x, p.y, 'line', facing); };
    for (let i = 0; i < k.foot; i++) { const p = at(far + Math.floor(i / 3) * 130, (i % 3 - (Math.min(3, k.foot) - 1) / 2) * 230); form(makeInfantryRegimentScenarioV062('britain', p.x - 70, p.y - 20, force(k.men)), p); }
    for (let i = 0; i < (k.horse || 0); i++) { const p = at(far + 60, (i % 2 ? 1 : -1) * 520); horse('britain', p.x - 45, p.y - 16, 8); }
    for (let i = 0; i < (k.guns || 0); i++) { const p = at(far + 260, (i - ((k.guns || 0) - 1) / 2) * 110); makeBatteryScenarioV062('britain', p.x, p.y); }
    state.size = fighters('britain').length; state.low = state.size; state.lowAt = elapsed;
    recalcPopCap('britain'); say(`Golf ${state.wave} van ${cfg.waves.length}: de Britten rukken op ${from(a)}!`); draw();
  }
  const from = a => Math.abs(a) < 0.4 ? 'uit het oosten' : a < 0 ? 'uit het noordoosten' : 'uit het zuidoosten';
  function repel() {
    state.beaten++; state.phase = 'rust'; state.next = elapsed + cfg.pause;
    if (state.beaten >= cfg.waves.length) return finish('gewonnen');
    root.__SIEGE_V1__?.lift(); withdraw(); economies.france.wood += cfg.supply.wood; economies.france.iron += cfg.supply.iron;
    let extra = '';
    if (state.beaten % 2 === 0) {
      const reg = makeInfantryRegimentScenarioV062('france', X - 20, Y + 720, cfg.relief); if (reg) orderGroupPathV06(reg, X, Y + 90, 'line', 0);
      extra = ' Een vers regiment komt door de poort.'; recalcPopCap('france');
    }
    say(`Golf ${state.beaten} afgeslagen! Bevoorrading: ${F.costText(cfg.supply)}.${extra}`); actionSignature = ''; updateHud(true);
  }
  // What is left of a beaten wave turns back; out of sight it is gone.
  function withdraw() {
    for (const u of units) if (!u.dead && u.side === 'britain' && !u.regimentId) { const d = Math.hypot(u.x - X, u.y - Y) || 1; u.targetX = X + (u.x - X) / d * cfg.distance; u.targetY = Math.max(80, Math.min(WORLD.height - 80, Y + (u.y - Y) / d * cfg.distance)); }
  }
  function finish(result) {
    state.over = result; gameOver = true; if (root.__CAMPAIGN_V1__?.over(result)) return draw();
    showBattleOutcome(...rules.outcome(result)); draw(); again.hidden = false;
  }
  const outcome = result => result === 'gewonnen' ? ['HET FORT HOUDT STAND!', `Alle ${cfg.waves.length} golven zijn afgeslagen.`] : ['HET FORT IS GEVALLEN', `Je hield het vol tot golf ${state.wave} van ${cfg.waves.length}.`];
  function siege(dt) {
    if (state.phase === 'rust') { for (const u of units) if (!u.dead && u.side === 'britain' && Math.hypot(u.x - X, u.y - Y) > cfg.gone) u.dead = true; withdraw(); if (elapsed >= state.next) launch(); return; }
    const foe = fighters('britain'), mine = fighters('france');
    const inside = foe.filter(inYard).length;
    state.held = inside >= cfg.yardMen && !mine.some(inYard) ? state.held + dt : 0;
    if (!mine.length || state.held >= cfg.yardSeconds) return finish('verloren');
    // Broken: hardly anyone left, or the rest has stood about without a fight for a while.
    if (foe.length < state.low) { state.low = foe.length; state.lowAt = elapsed; }
    if (foe.length <= state.size * cfg.broken || (foe.length <= state.size * cfg.spent && elapsed - state.lowAt > cfg.idle)) return repel();
    // A siege that drags on is joined by the next wave.
    if (elapsed - state.started > cfg.longest && state.wave < cfg.waves.length) { state.beaten++; launch(); }
  }
  // One side alone in the yard for a while has the fort.
  function look(dt) { if (!state.over) rules.look(dt); }
  let clock = 0;
  const baseUpdate = update;
  update = function updateFortScenario(dt) { const r = baseUpdate(dt); if ((clock += dt) >= 0.5) { const step = clock; clock = 0; look(step); draw(); } return r; };
  const baseReset = resetGame;
  resetGame = function resetGameToTheFort(...args) { const r = baseReset(...args); again.hidden = true; messageEl.classList.add('hidden'); rules.setup(); return r; };

  // ---- the banner ----
  const style = document.createElement('style');
  style.textContent = `#fortWaves{position:fixed;left:50%;transform:translateX(-50%);top:calc(122px + env(safe-area-inset-top));z-index:42;display:flex;gap:10px;align-items:center;padding:6px 12px;border-radius:3px;border:2px solid #8d6c33;background:linear-gradient(#1d2740,#131a2c);color:#f3ead3;font:600 15px/1.25 "Palatino Linotype",Palatino,"Book Antiqua","URW Palladio L",Georgia,serif;box-shadow:0 3px 10px #0007,inset 0 0 0 1px #0a0f1c;white-space:nowrap}
    #fortWaves button{font:inherit;min-height:34px;padding:4px 10px;border-radius:3px;border:1px solid #c8a45c;background:linear-gradient(#8a2f2a,#661f1c);color:#fff3d6;cursor:pointer}#fortWaves [hidden]{display:none}
    aside.objective,#territoriesButton{display:none!important}
    @media(max-width:700px),(max-height:520px){#fortWaves{top:calc(var(--fort-top,60px) + 6px);font-size:12px;gap:7px;padding:5px 9px}}`;
  document.head.appendChild(style);
  const bar = document.createElement('div'), text = document.createElement('span'), now = document.createElement('button'), again = document.createElement('button');
  bar.id = 'fortWaves'; bar.setAttribute('role', 'status'); now.type = again.type = 'button'; now.textContent = 'Kom maar op'; now.title = 'De volgende golf meteen'; again.textContent = 'Opnieuw'; again.hidden = true;
  bar.append(text, now, again); document.body.appendChild(bar);
  now.onclick = () => { if (state.phase === 'rust' && !state.over) { launch(); draw(); } }; again.onclick = () => resetGame();
  function wavesLine() {
    const total = cfg.waves.length, left = Math.max(0, Math.ceil(state.next - elapsed));
    return state.over ? state.over === 'gewonnen' ? 'Het fort houdt stand!' : 'Het fort is gevallen' : state.phase === 'rust' ? `Golf ${state.wave + 1}/${total} over ${time(left)}`
      : state.held > 0 ? `De vijand houdt de binnenplaats! ${Math.ceil(cfg.yardSeconds - state.held)} s` : `Golf ${state.wave}/${total} · nog ${fighters('britain').length} Britten`;
  }
  const time = left => `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  function draw() { const line = rules.line(); if (text.textContent !== line) text.textContent = line; now.hidden = mode !== 'verdedig' || state.phase !== 'rust' || !!state.over; }
  // The view frames the French base once its pictures are in; look at the fort again.
  const place = () => bar.style.setProperty('--fort-top', `${Math.round(document.querySelector('.topbar')?.getBoundingClientRect().bottom || 60)}px`);
  place(); addEventListener('resize', place);
  const busy = new MutationObserver(records => { if (records.some(r => r.target.getAttribute?.('aria-busy') === 'false')) { busy.disconnect(); focus(); } });
  busy.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] }); setTimeout(() => busy.disconnect(), 60000);

  const defend = { setup: garrison, look: siege, line: wavesLine, outcome, choose: () => state.phase === 'aanval' ? 'ATTACK' : 'DEFEND' };
  const rules = mode === 'verover' ? root.__FORT_ASSAULT_RULES__({ F, X, Y, W, H, cfg, state, say, fighters, inYard, raise, ready, finish, time, horse, force }) : defend;
  aiChooseState = function holdOrPress(regs) { baseChoose(regs); return rules.choose(); };
  const api = Object.freeze({ version: '1.1', mode, config: cfg, launch, setup: rules.setup, look, rules, state: () => ({ ...state, foes: fighters('britain').length, defenders: fighters('france').length }) });
  root.__FORT_SCENARIO_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-scenario-v1', api, { phase: 'scenario', legacyBridge: false, responsibility: 'scenarios: hold a fort against eight growing waves, or take one' });
  rules.setup();
})(window);
