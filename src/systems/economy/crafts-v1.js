'use strict';
// ---------- Crafts v1 (open map, NRTS_CONFIG.crafts) ----------
// What the land yields is only the beginning: the mill makes bread of the grain, the sawmill
// planks of the wood, the smithy steel of the ore. Fishermen and hunters bring food that is ready
// as it is, hunters and the cattle farm also leather. There is no way round it: the opening supply is
// enough for a first regiment, then every man wants bread and a musket of steel, every horseman a
// saddle, every gun and every greater building planks. The better the troops, the more of these goods,
// and the scarcer. The army eats the bread first; raw grain feeds it half as well.
// The works go on by themselves with the townsfolk (town-v1), and rest when their store is full,
// when the raw goods run low, or when the player stops them.
(function installCraftsV1(root) {
  const cfg = root.NRTS_CONFIG?.crafts;
  if (!cfg || root.__CRAFTS_V1__) return;
  // The prices of a world with crafts, before anything has read them.
  for (const [type, cost] of Object.entries(cfg.training)) if (TRAINING[type]) TRAINING[type].cost = { ...cost };
  for (const [type, cost] of Object.entries(cfg.buildings)) if (BUILDINGS[type]) BUILDINGS[type].cost = { ...cost };
  // The opening stores lie ready at once: on a slow line the battle can begin before the page has loaded.
  const stock = side => { for (const g of ['stone', 'bread', 'planks', 'steel', 'leather']) economies[side][g] = cfg.start[g] || 0; };
  if (!root.__CRAFT_STOCK__) { root.__CRAFT_STOCK__ = true; stock('france'); stock('britain'); }
  if (document.readyState !== 'complete') { addEventListener('load', () => installCraftsV1(root), { once: true }); return; }      // round the works of town-v1
  const WORKS = ['mill', 'sawmill', 'smithy'], MADE = ['bread', 'planks', 'steel', 'leather'], SIDES = ['france', 'britain'];
  const NAMES = { food: 'graan', wood: 'hout', iron: 'ijzererts', stone: 'steen', bread: 'brood', planks: 'planken', steel: 'staal', leather: 'leer', gold: 'goud' };
  const FROM = { food: 'akker', wood: 'houthakkers', iron: 'ijzermijn', stone: 'steengroeve of markt', bread: 'korenmolen, vissers of jagers', planks: 'zagerij', steel: 'smederij', leather: 'veeboerderij of jagers', gold: 'goudmijn of markt' };
  const is = b => !!b && WORKS.includes(b.type), stats = { made: { bread: 0, planks: 0, steel: 0 } };
  const works = (side, type) => buildings.filter(b => !b.dead && b.complete && b.side === side && b.type === type);
  // Why this work rests: '' while it goes on.
  const byAI = side => side === 'britain' && !root.__NRTS_HUMAN_BRITAIN__ && !root.__NRTS_SERVER__;
  function rests(b) {
    const k = byAI(b.side) ? { ...cfg[b.type], keep: cfg.ai, room: cfg.ai.room[b.type] } : cfg[b.type], e = economies[b.side], [good] = Object.keys(k.to);
    if (b.craftIdle) return 'stil';
    if ((e[good] || 0) >= k.room * works(b.side, b.type).length) return 'vol';
    const low = Object.keys(k.from).find(g => (e[g] || 0) < k.keep[g] + k.from[g]); return low ? `weinig ${NAMES[low]}` : '';
  }
  function work(dt) {
    for (const b of buildings) {
      if (!is(b) || b.dead || !b.complete || rests(b)) continue;
      const k = cfg[b.type], e = economies[b.side]; b.craftClock = (b.craftClock || 0) + dt;
      while (b.craftClock >= k.seconds) {
        b.craftClock -= k.seconds; if (rests(b)) { b.craftClock = 0; break; }
        for (const [g, n] of Object.entries(k.from)) e[g] -= n;
        for (const [g, n] of Object.entries(k.to)) { e[g] = (e[g] || 0) + n; stats.made[g] += n; }
      }
    }
  }
  let clock = 0; const warned = new Map();
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithCrafts(dt) {
    const r = baseBuildings(dt);
    if (root.__ONLINE_MATCH_V1__?.active || gameOver) return r;
    if ((clock += dt) >= 1) { work(clock); clock = 0; }
    return r;
  };
  function begin() { clock = 0; SIDES.forEach(stock); warned.clear(); }
  const baseReset = resetGame;
  resetGame = function resetGameWithCrafts(...args) { const r = baseReset.apply(this, args); begin(); return r; };
  if (!elapsed) begin(); else for (const side of SIDES) economies[side].stone = cfg.start.stone;
  // The enemy lives by the same rules: once his first barracks stand, the works come before other great buildings.
  const lots = t => { const e = economies.britain, [raw] = Object.keys(cfg[t].from), [good] = Object.keys(cfg[t].to); return e[raw] > cfg.ai.more && (e[good] || 0) < cfg.low[good]; };
  const wanting = () => cfg.needs.find(t => { if (!BUILDINGS[t]) return false; const n = buildings.filter(b => !b.dead && b.side === 'britain' && b.type === t).length; return !n || n < 2 && lots(t); }) || (elapsed > cfg.ai.ranchAt && BUILDINGS.ranch && !buildings.some(b => !b.dead && b.side === 'britain' && b.type === 'ranch') ? 'ranch' : undefined), RAW = new Set([...cfg.needs, 'ranch', 'house', 'mine', 'lumbercamp', 'farm', 'storehouse']);
  if (typeof aiBuild === 'function') {
    const base = aiBuild;
    aiBuild = function aiBuildWithCrafts(type, ...rest) {
      const first = byAI('britain') && !RAW.has(type) && works('britain', 'barracks').length ? wanting() : null;
      return base.call(this, first || type, ...rest);
    };
    const develop = aiDevelop;
    aiDevelop = function aiDevelopWithCrafts(...args) {
      // A site his builders were called away from is taken up again.
      const left = byAI('britain') && !root.__ONLINE_MATCH_V1__?.active && buildings.find(b => !b.dead && !b.complete && b.side === 'britain' && !units.some(u => !u.dead && u.buildingTarget === b));
      if (left) { const men = units.filter(u => !u.dead && u.side === 'britain' && u.type === 'worker' && u.task !== 'build' && !u.carry).sort((a, b) => Math.hypot(a.x - left.x, a.y - left.y) - Math.hypot(b.x - left.x, b.y - left.y)).slice(0, 2); for (const u of men) { u.task = 'build'; u.buildingTarget = left; u.targetX = left.x; u.targetY = left.y; } }
      const next = byAI('britain') && !gameOver && !root.__ONLINE_MATCH_V1__?.active && works('britain', 'barracks').length ? wanting() : null;
      if (next && canAfford('britain', BUILDINGS[next].cost) && !buildings.some(b => !b.dead && !b.complete && b.side === 'britain') && base('' + next)) { aiPlan = `${BUILDINGS[next].label} bouwen`; return; }
      return develop.apply(this, args);
    };
  }
  // What is short for a price, and where it comes from: '24 staal (smederij)'.
  function short(side, cost) {
    const e = economies[side], left = { ...e }, out = [];
    for (const g of ALL_GOODS) {
      if (!cost[g]) continue; let have = left[g] || 0;
      if (g === 'food') have += Math.max(0, (e.bread || 0) - (cost.bread || 0)); else if (g === 'wood' && cost.mason) have += (e.stone || 0) * 2;
      if (have < cost[g]) out.push(`${Math.ceil(cost[g] - have)} ${NAMES[g]} (${FROM[g]})`);
    }
    return out.join(', ');
  }
  function pause(b = selectedBuilding) { if (!is(b) || b.dead || !b.complete || b.side !== 'france') return false; b.craftIdle = !b.craftIdle; actionSignature = ''; return true; }
  root.__CRAFTS_V1__ = Object.freeze({ version: '1.0', config: cfg, is, rests, short, pause, names: NAMES, from: FROM, stats: () => JSON.parse(JSON.stringify(stats)) });
  if (root.__NRTS_SERVER__ || typeof renderDynamicActions !== 'function') { if (root.__NRTS_SERVER__) buttons(); return; }
  buttons();

  // ---- the player's side of it ----
  function buttons() {
    const base = renderDynamicActions;
    renderDynamicActions = function renderActionsWithCrafts(...args) {
      const r = base.apply(this, args), b = selectedBuilding, on = is(b) && !b.dead && b.complete && b.side === 'france'; let el = actionsEl.querySelector('[data-action="craft-pause"]');
      if (!on) { el?.remove(); return r; }
      if (!el) { el = makeDynamicButton('craft-pause', ''); delete el.dataset.dynamic; el.title = 'Zet het werk hier stil, bijvoorbeeld om de grondstof zelf te bewaren.'; actionsEl.appendChild(el); }
      const html = b.craftIdle ? 'Werk hervatten<br><small>nu stil</small>' : 'Werk stilleggen<br><small>grondstof sparen</small>'; if (el.innerHTML !== html) el.innerHTML = html; el.classList.toggle('active', !!b.craftIdle); return r;
    };
    actionsEl.addEventListener('click', e => {
      if (!e.target.closest('button[data-action="craft-pause"]')) return; const b = selectedBuilding, run = () => { const ok = pause(b); updateHud(true); return ok; };
      if (root.__COMMAND_GATEWAY_V1__) root.__COMMAND_GATEWAY_V1__.run('action', { action: 'craft-pause' }, run, b); else run();
    });
  }
  for (const type of ['barracks', 'house', 'farm']) { const el = actionsEl.querySelector(`[data-action="build-${type}"] small`); if (el) el.textContent = goodsText(BUILDINGS[type].cost); }
  // The made goods in the top bar, from the moment there are any.
  const bar = document.querySelector('.topbar .resources'), chips = {}, ART = {
    bread: '<g stroke="#6b3f14" stroke-width="1.1"><path d="M3 15c-1-6 6-10 11-9 5 .8 8 4 7 8-.8 3.500-5 5-10 5s-7.400-1-8-4z" fill="#d18f3f"/><path d="M8 8l2 5M12.500 7l1.500 5M17 8.500l.5 4.500" stroke="#f3cf8a" stroke-width="1.600"/></g>',
    planks: '<g stroke="#4d311a" stroke-width="1.1"><path d="M2 18l15-4 5 2-15 4z" fill="#c99a60"/><path d="M2 14l15-4 5 2-15 4z" fill="#dbb077"/><path d="M2 10l15-4 5 2-15 4z" fill="#ebc88f"/></g>',
    steel: '<g stroke="#252b33" stroke-width="1.1"><path d="M4 20L17 4l3-1-1 3.500L7 21z" fill="#dfe6ec"/><path d="M4 14l7 6M3 21l3-3" stroke="#a9772e" stroke-width="2"/></g>',
    leather: '<g stroke="#3a2212" stroke-width="1.1"><path d="M7 2h8v10l6 4v5H7z" fill="#8a5530"/><path d="M7 18.500h14V21H7z" fill="#4a2d18"/><path d="M7 5h8" stroke="#c98d56"/></g>' };
  if (bar) for (const g of MADE) {
    const span = document.createElement('span'); span.className = 'made'; span.title = { bread: 'Brood, vis en vlees: rantsoenen', planks: 'Planken', steel: 'Staal', leather: 'Leer' }[g]; span.style.display = 'none';
    span.innerHTML = `<svg class="period-ic" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke-linejoin="round">${ART[g]}</svg><strong id="${g}">0</strong>`;
    bar.insertBefore(span, document.getElementById('population')?.parentElement || null); chips[g] = span;
  }
  // In the household panel: every chain in one line, and what is still wanting for it.
  const panel = document.getElementById('householdPanel');
  if (panel) {
    const box = document.createElement('div'); box.className = 'town crafts'; panel.querySelector('.note').before(box); let shown = '';
    const LINES = [['mill', 'Graan → brood', 'rantsoen en betere troepen'], ['sawmill', 'Hout → planken', 'kanonnen, huizen, forten'], ['smithy', 'Erts → staal', 'elite, zware kanonnen, muren'], ['fishery', 'Vis → brood', 'rantsoen, het hele jaar door'], ['hunt', 'Wild → brood en leer', 'rantsoen en ransels'], ['ranch', 'Vee → voedsel en leer', 'grenadiers, garde, ruiters']];
    setInterval(() => {
      if (panel.hidden) return;
      const html = '<strong>Ambachten</strong>' + LINES.filter(([t]) => BUILDINGS[t]).map(([t, chain, use]) => {
        const list = works('france', t), why = list.length && WORKS.includes(t) ? rests(list[0]) : '';
        return `<small>${chain}: ${!list.length ? `bouw een ${BUILDINGS[t].label.toLowerCase()}` : why === 'stil' ? 'ligt stil' : why === 'vol' ? 'voorraad vol' : why || 'aan het werk'} · voor ${use}</small>`;
      }).join('');
      if (html !== shown) { shown = html; box.innerHTML = html; }
    }, 500);
  }
  // A good that runs out while nobody makes it: told once in a while, with where it comes from.
  function warn() {
    if (gameOver || elapsed < 40 || root.__FORT_SCENARIO_V1__ || root.__CAMPAIGN_V1__) return;
    for (const [g, least] of Object.entries(cfg.low)) {
      if ((economies.france[g] || 0) >= least || elapsed - (warned.get(g) ?? -1e9) < 150) continue;
      const type = cfg.needs.find(t => cfg[t].to[g]); if (buildings.some(b => !b.dead && b.side === 'france' && b.type === type)) continue;
      warned.set(g, elapsed); statusEl.textContent = `Je ${NAMES[g]} raakt op: bouw een ${BUILDINGS[type].label.toLowerCase()}, anders kun je geen ${g === 'planks' ? 'kanonnen of grote gebouwen meer maken' : 'soldaten meer opleiden'}.`; return;
    }
  }
  if (typeof statusEl !== 'undefined' && !root.__TUTORIAL_V1__) setInterval(warn, 4000);
  const baseHud = updateHud;
  updateHud = function updateHudWithCrafts(...args) {
    const r = baseHud.apply(this, args), e = economies.france;
    for (const g of Object.keys(chips)) { const n = Math.floor(e[g] || 0), el = chips[g].lastChild; if (n > 0 && chips[g].style.display) chips[g].style.display = ''; if (el.textContent !== String(n)) el.textContent = String(n); }
    const b = selectedBuilding; if (!is(b) || b.dead || !b.complete || b.side !== 'france') return r;
    const k = cfg[b.type], [good, n] = Object.entries(k.to)[0], why = rests(b), list = Object.entries(k.from).map(([g, q]) => `${q} ${NAMES[g]}`).join(' + ');
    setSelectionDetails(`${list} → ${n} ${NAMES[good]} · ${why === 'stil' ? 'het werk ligt stil' : why === 'vol' ? 'voorraad vol' : why ? `wacht: ${why}` : `${Math.round(n * 60 / k.seconds)} per minuut`} · ${Math.floor(e[good] || 0)} op voorraad`);
    return r;
  };
})(window);
