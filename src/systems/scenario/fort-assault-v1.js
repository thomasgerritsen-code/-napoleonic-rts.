'use strict';
// ---------- "Verover het fort" (play.html?scenario=verover, fortScenario.assault) ----------
// The other way round: a British garrison holds the fort, the player has foot,
// horse and guns before it. The front with bastion, tower and walkway looks at
// him; the gate is behind. Part of the garrison mans the walls, the rest waits
// in the yard and closes in on whoever comes through a breach. After a while
// relief marches up. The fort is taken when the French have the yard to
// themselves. Everything both scenarios share is in fort-scenario-v1.js.
window.__FORT_ASSAULT_RULES__ = function fortAssaultRules({ F, X, Y, W, H, cfg, state, say, fighters, inYard, raise, ready, finish, time, horse, force }) {
  const A = cfg.assault, P = window.__FORT_POSTS_V1__, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let posts = [], reserve = [], relief = [], clock = 0, told = false, bars = 0;
  const alive = reg => reg && !reg.destroyed && regimentMembers(reg).some(u => !u.dead && !u.routing);
  const middle = reg => centroid(regimentMembers(reg).filter(u => !u.dead && !u.routing));
  const FELL_BACK = new Set(['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming']), shaken = reg => FELL_BACK.has(window.__BATTLE_COHESION_V1__?.state?.(reg)?.phase);
  function order(reg, x, y, formation, facing) {
    const last = reg.fortOrder; if (last && last.formation === formation && Math.hypot(last.x - x, last.y - y) < 40) return;
    reg.fortOrder = { x, y, formation }; orderGroupPathV06(reg, x, y, formation, facing);
  }

  // Twelve-pounders outreach the garrison's guns, though those stand high.
  function battery(side, kind, x, y) {
    const reg = makeBatteryScenarioV062(side, x, y); if (!reg) return reg;
    for (const u of regimentMembers(reg)) if (u.type === 'artillery') window.__TROOPS_V1__?.setTroop(u, kind);
    reg.troop = kind || null; reg.name = `${side === 'france' ? 'Franse 12-ponder' : 'Britse 6-ponder'} ${reg.id}`; return reg;
  }

  function setup() {
    raise('britain'); posts = []; reserve = []; relief = []; clock = 0; told = false; bars = 0;
    Object.assign(state, { wave: 0, phase: 'beleg', next: elapsed + A.relief, start: elapsed, held: 0, over: null });
    const foot = (side, x, y, n) => makeInfantryRegimentScenarioV062(side, x, y, n);
    const west = X - 540 + 24;      // the rampart that looks at him
    for (const y of [-120, 110]) posts.push([foot('britain', X - W + 40, Y + y, force(A.garrison)), west, Y + y]);
    for (const p of P.platforms().slice().sort((a, b) => a.x - b.x).slice(0, A.guns)) posts.push([battery('britain', '', X - 200, Y - 40 + posts.length * 34), p.x, p.y]);
    for (let i = 0; i < A.reserve; i++) { const reg = foot('britain', X + 60, Y - 90 + i * 130, force(A.garrison)); if (reg) { reserve.push(reg); order(reg, X + 80, Y - 60 + i * 130, 'line', Math.PI); } }
    for (const [reg, x, y] of posts) if (reg) P.post(reg, x, y);
    const back = X - A.distance;
    for (let i = 0; i < A.foot; i++) { const y = Y + (i - (A.foot - 1) / 2) * 190, reg = foot('france', back - 80, y - 20, A.men); if (reg) orderGroupPathV06(reg, back, y, 'line', 0); }
    for (let i = 0; i < A.battery; i++) battery('france', 'heavy12', back - 150, Y + (i - (A.battery - 1) / 2) * 120);
    horse('france', back - 120, Y + A.foot * 95 + 60, 10);
    for (let i = 0; i < 4; i++) createUnit('france', 'worker', back - 210, Y - 40 + i * 26);
    ready(A.wood, A.iron);
    say('Neem het fort! Selecteer een kanon en tik op een muurstuk of de poort om een bres te schieten. Storm er dan met je infanterie doorheen.');
  }
  // Where the wall is open, or will be soon.
  const breaches = () => F.works().filter(s => s.side === 'britain' && s.ruin && F.barrier(s) && s.type !== 'fieldearth');
  // While nobody comes through, one regiment of the reserve bars the breach (fort-hold-v1) and
  // then steps back out of the line of the guns, to receive whoever climbs over it.
  function bar(holes, inside) {
    const Hold = window.__FORT_HOLD_V1__; if (!Hold) return;
    const parts = Hold.parts(), open = holes.filter(s => { const own = parts.filter(p => p.wall === s.id); return !own.length || own.some(p => p.ruin || !p.complete); });
    for (const reg of reserve) if (reg.fortHold && (inside.length || !open.length)) { Hold.release(reg); reg.fortOrder = null; }
    if (inside.length || !open.length || bars >= A.bars || reserve.some(r => alive(r) && r.fortHold)) return;
    const reg = reserve.filter(r => alive(r) && !shaken(r) && !r.housePost && regimentMembers(r).filter(u => !u.dead && !u.routing).length >= A.barMen).sort((a, b) => dist(middle(a), open[0]) - dist(middle(b), open[0]))[0]; if (!reg) return;
    const hole = open.slice().sort((a, b) => dist(a, middle(reg)) - dist(b, middle(reg)))[0], group = Hold.breachAt('britain', hole.x, hole.y, 30);
    if (group && Hold.hold([reg], group)) { bars++; reg.fortOrder = null; say('De Britten versperren de bres! Storm nu, of schiet de versperring met je kanonnen weg.'); }
  }
  function command() {
    const foes = fighters('france'), inside = foes.filter(inYard);
    for (const [reg, x, y] of posts) if (alive(reg) && !reg.housePost && !reg.fortPost && !reg.fortLost && !shaken(reg) && !(reg.fortTry > elapsed)) {
      reg.fortTry = elapsed + 12; if (!P.post(reg, x, y) && !reserve.includes(reg) && (reg.kind || 'infantry') === 'infantry') reserve.push(reg);
    }
    const holes = breaches(), near = (p, list) => list.slice().sort((a, b) => dist(a, p) - dist(b, p))[0];
    reserve.filter(alive).forEach((reg, i) => {
      if (shaken(reg)) { reg.fortOrder = null; return; }
      if (reg.housePost || reg.fortHold && !inside.length) return;
      const c = middle(reg), foe = near(c, inside), S = globalThis.__STRONGPOINT_V1__;
      // As soon as the wall is open, one regiment makes the houses of the yard its second line.
      if (holes.length && !inside.length && S && !reserve.some(r => r.housePost && !r.destroyed) && S.fallBack(reg)) { reg.fortOrder = null; say('Een Brits regiment verschanst zich op de binnenplaats! Bestorm het gebouw, of schiet het met je kanonnen in brand.'); return; }
      if (foe) { const d = dist(foe, c) || 1, k = Math.min(90, d); order(reg, foe.x + (c.x - foe.x) / d * k, foe.y + (c.y - foe.y) / d * k, 'line', Math.atan2(foe.y - c.y, foe.x - c.x)); return; }
      const hole = near(foes.length ? near(c, foes) : c, holes); if (!hole) return;
      // Behind the breach, out of the line of the guns that made it.
      const nx = -Math.sin(hole.angle), ny = Math.cos(hole.angle), side = (X - hole.x) * nx + (Y - hole.y) * ny < 0 ? -1 : 1;
      order(reg, hole.x + nx * side * (190 + i * 45), hole.y + ny * side * (190 + i * 45), 'line', Math.atan2(-ny * side, -nx * side));
    });
    bar(holes, inside);
    if (elapsed >= state.next) {
      state.next = elapsed + A.again; state.wave++;
      for (let i = 0; i < A.reliefFoot; i++) relief.push(foot2(X + 1500, Y + (i - (A.reliefFoot - 1) / 2) * 220));
      relief.push(horse('britain', X + 1560, Y + 420, 8)); recalcPopCap('britain'); say('Een Brits ontzettingsleger nadert uit het oosten!');
    }
    for (const reg of relief.filter(alive)) { if (shaken(reg)) { reg.fortOrder = null; continue; } const c = middle(reg), foe = near(c, foes); if (foe) { const d = dist(foe, c) || 1, k = Math.min(110, d); order(reg, foe.x + (c.x - foe.x) / d * k, foe.y + (c.y - foe.y) / d * k, d > 500 ? 'column' : 'line', Math.atan2(foe.y - c.y, foe.x - c.x)); } }
    if (!told && holes.length) { told = true; say('Er is een bres! Stuur je infanterie erdoorheen.'); }
  }
  const foot2 = (x, y) => makeInfantryRegimentScenarioV062('britain', x, y, force(A.garrison));
  function look(dt) {
    const mine = fighters('france'), foe = fighters('britain'), stormers = mine.filter(inYard), inside = stormers.length;
    // Whoever is over the wall keeps his nerve: a panic behind him does not carry him off,
    // and nobody turns back once the garrison is as good as beaten.
    for (const u of mine.length >= foe.length * A.beaten ? mine : stormers) if (u.morale < A.nerve) u.morale = A.nerve;
    state.held = inside >= cfg.yardMen && !foe.some(inYard) ? state.held + dt : 0;
    if (!mine.length) return finish('verloren');
    if (state.held >= cfg.yardSeconds || !foe.length) return finish('gewonnen');
    if ((clock += dt) >= 2) { clock = 0; command(); }
  }
  // Only those in a house still hold out: then that is where he must go, and not about the yard.
  function lastHouse() {
    const left = fighters('britain').filter(inYard); if (!left.length || !fighters('france').some(inYard)) return null;
    const post = getRegiment(left[0].regimentId)?.housePost; return post && left.every(u => getRegiment(u.regimentId)?.housePost) ? { post, n: left.length } : null;
  }
  const stand = () => { const h = lastHouse(); return h ? `De laatste ${h.n} Britten zitten in ${(house => house ? window.__STRONGPOINT_V1__.nameOf(house) : 'een gebouw')(window.__STRONGPOINT_V1__?.find(h.post.id))}: bestorm dat gebouw!` : ''; };
  const line = () => state.over ? state.over === 'gewonnen' ? 'Het fort is van jou!' : 'De aanval is mislukt'
    : state.held > 0 ? `De binnenplaats is van jou! Nog ${Math.ceil(cfg.yardSeconds - state.held)} s` : stand() || `${fighters('britain').filter(inYard).length} Britten in het fort · ontzet over ${time(Math.max(0, Math.ceil(state.next - elapsed)))}`;
  const outcome = result => result === 'gewonnen' ? ['HET FORT IS VEROVERD!', `Ingenomen in ${time(Math.round(elapsed - state.start))}.`] : ['DE AANVAL IS MISLUKT', 'Je hebt geen troepen meer over.'];
  // Scouts keep the fort in sight, so that there is something to aim at.
  const scout = { kind: 'fort-scout', side: 'france', x: X, y: Y }, baseSources = frenchVisionSources, baseRadius = visionRadius;
  frenchVisionSources = function visionWithScout(...args) { return state.over ? baseSources(...args) : [...baseSources(...args), scout]; };
  visionRadius = function visionOfScout(e) { return e === scout ? A.sight : baseRadius(e); };
  // The garrison has its orders; the field commander has none to give.
  const baseMilitary = aiMilitaryOrder; aiMilitaryOrder = function garrisonHolds() { if (state.over) baseMilitary(); };
  return { setup, look, line, outcome, choose: () => 'DEFEND', focus: { x: X - W - 330, y: Y }, command, parts: () => ({ posts: posts.map(p => p[0]), reserve, relief }) };
};
