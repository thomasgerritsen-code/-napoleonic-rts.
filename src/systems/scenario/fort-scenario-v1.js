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
  if (!F || !root.__FORT_POSTS_V1__ || root.__FORT_SCENARIO_V1__) return;
  const { x: X, y: Y } = cfg.at, W = cfg.half.x, H = cfg.half.y;
  const state = { wave: 0, phase: 'rust', next: 0, started: 0, start: 0, beaten: 0, held: 0, over: null };
  const say = text => { statusEl.textContent = text; };
  const inYard = u => Math.abs(u.x - X) < W - 12 && Math.abs(u.y - Y) < H - 12;
  const fighters = side => units.filter(u => !u.dead && !u.routing && u.side === side && u.type !== 'worker');

  // Nobody trains, gathers or wins the ordinary way here.
  checkVictory = function noOrdinaryVictory() {};
  if (root.__BATTLE__) root.__BATTLE__ = Object.freeze({ ...root.__BATTLE__, territoryStep() {} });
  aiDevelop = function noDevelopment() {};
  const baseTarget = aiStrategicTarget, baseChoose = aiChooseState;
  aiStrategicTarget = function aimAtTheFort() { return state.over ? baseTarget() : { x: X, y: Y, kind: 'fort', id: 'fort', score: 0 }; };

  // ---- the fort: front to the east (m = 1) or the west (-1), the gate behind ----
  function raise(side, m) {
    clearScenarioUnitsV062(); units.length = regiments.length = projectiles.length = 0; v05PeaceMode = false; gameOver = false;
    for (const q of ['france', 'britain']) Object.assign(economies[q], { food: 0, wood: 99999, iron: 99999 });
    const w = [createUnit('france', 'worker', X, Y)], P = root.__FORT_POSTS_V1__, done = () => { for (const s of F.works()) { s.complete = true; s.construction = 1; s.hp = s.maxHp; } };
    const c = [[-W, -H], [W, -H], [W, H], [-W, H]].map(([dx, dy]) => ({ x: X + m * dx, y: Y + dy }));
    for (let i = 0; i < 4; i++) F.buildWall(c[i], c[(i + 1) % 4], w); done();
    F.buildGate(X - m * W, Y, w); P.buildTower(c[1], w); done();
    root.__FORT_BASTION_V1__?.build(c[2], w); done();
    P.buildWalk({ x: X + m * (W - 22), y: Y - 60 }, { x: X + m * (W - 22), y: Y - 60 }, w); done();
    root.__FORT_YARD_V1__?.build('fieldmagazine', { x: X - m * (W - 90), y: Y - H + 80 }, w); root.__FORT_YARD_V1__?.build('fieldpost', { x: X - m * 60, y: Y - 40 }, w); done();
    units.length = 0; if (side !== 'france') for (const s of F.works()) s.side = side;
    Object.assign(economies.britain, { wood: 0, iron: 0 });
  }
  function ready(wood, iron) {
    Object.assign(economies.france, { food: 400, wood, iron });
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
    raise('france', 1);
    Object.assign(state, { wave: 0, phase: 'rust', next: elapsed + cfg.prepare, start: elapsed, beaten: 0, held: 0, over: null });
    for (let i = 0; i < cfg.workers; i++) createUnit('france', 'worker', X - W + 70 + i % 3 * 24, Y + 60 + Math.floor(i / 3) * 26);
    const regs = [makeInfantryRegimentScenarioV062('france', X + 50, Y - 90, cfg.garrison), makeInfantryRegimentScenarioV062('france', X - 90, Y + 90, cfg.garrison)];
    makeBatteryScenarioV062('france', X + 40, Y + 40); makeBatteryScenarioV062('france', X + 40, Y + 110);
    regs.forEach((reg, i) => reg && orderGroupPathV06(reg, X + (i ? -10 : 90), Y + (i ? 130 : -70), 'line', 0));
    ready(cfg.wood, cfg.iron);
    say('Houd het fort! Zet je mannen op de weergang en je kanonnen op het bastion. Je boeren kunnen bouwen en herstellen.');
  }
  function focus() { const at = rules.focus || { x: X + 40, y: Y }; camera.x = at.x; camera.y = at.y; camera.zoom = Math.max(0.5, Math.min(1.1, innerWidth / 1100)); clampCamera(); }

  // ---- the waves ----
  function launch() {
    const k = cfg.waves[state.wave]; if (!k) return;
    state.wave++; state.phase = 'aanval'; state.started = elapsed;
    const a = k.from || 0, far = cfg.distance, at = (d, side) => ({ x: X + Math.cos(a) * d - Math.sin(a) * side, y: Math.max(140, Math.min(WORLD.height - 140, Y + Math.sin(a) * d + Math.cos(a) * side)) });
    const facing = a + Math.PI, form = (reg, p) => { if (reg) orderGroupPathV06(reg, p.x, p.y, 'line', facing); };
    for (let i = 0; i < k.foot; i++) { const p = at(far + Math.floor(i / 3) * 130, (i % 3 - (Math.min(3, k.foot) - 1) / 2) * 230); form(makeInfantryRegimentScenarioV062('britain', p.x - 70, p.y - 20, k.men), p); }
    for (let i = 0; i < (k.horse || 0); i++) { const p = at(far + 60, (i % 2 ? 1 : -1) * 460); horse('britain', p.x - 45, p.y - 16, 8); }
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
      const reg = makeInfantryRegimentScenarioV062('france', X - W - 160, Y - 20, cfg.relief); if (reg) orderGroupPathV06(reg, X - 40, Y + 60, 'line', 0);
      extra = ' Een vers regiment komt door de poort.'; recalcPopCap('france');
    }
    say(`Golf ${state.beaten} afgeslagen! Bevoorrading: ${F.costText(cfg.supply)}.${extra}`); actionSignature = ''; updateHud(true);
  }
  // What is left of a beaten wave turns back; out of sight it is gone.
  function withdraw() {
    for (const u of units) if (!u.dead && u.side === 'britain' && !u.regimentId) { const d = Math.hypot(u.x - X, u.y - Y) || 1; u.targetX = X + (u.x - X) / d * cfg.distance; u.targetY = Math.max(80, Math.min(WORLD.height - 80, Y + (u.y - Y) / d * cfg.distance)); }
  }
  function finish(result) {
    state.over = result; gameOver = true; showBattleOutcome(...rules.outcome(result)); draw(); again.hidden = false;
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
  style.textContent = `#fortWaves{position:fixed;left:50%;transform:translateX(-50%);top:calc(122px + env(safe-area-inset-top));z-index:42;display:flex;gap:10px;align-items:center;padding:7px 12px;border-radius:10px;border:1px solid #c9a24d;background:#16201aee;color:#f3e6c4;font:600 14px/1.25 system-ui,sans-serif;box-shadow:0 2px 10px #0008;white-space:nowrap}
    #fortWaves button{font:inherit;min-height:34px;padding:4px 10px;border-radius:8px;border:1px solid #c9a24d;background:#7a5a1c;color:#fff3d6}#fortWaves [hidden]{display:none}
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
  const rules = mode === 'verover' ? root.__FORT_ASSAULT_RULES__({ F, X, Y, W, H, cfg, state, say, fighters, inYard, raise, ready, finish, time, horse }) : defend;
  aiChooseState = function holdOrPress(regs) { baseChoose(regs); return rules.choose(); };
  const api = Object.freeze({ version: '1.1', mode, config: cfg, launch, setup: rules.setup, look, rules, state: () => ({ ...state, foes: fighters('britain').length, defenders: fighters('france').length }) });
  root.__FORT_SCENARIO_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-scenario-v1', api, { phase: 'scenario', legacyBridge: false, responsibility: 'scenarios: hold a fort against eight growing waves, or take one' });
  rules.setup();
})(window);
