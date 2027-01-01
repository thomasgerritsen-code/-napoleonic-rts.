'use strict';
// ---------- Saved game v1 (NRTS_CONFIG.savedGame) ----------
// The battle is written down by itself: every so often, when the page goes to the background and
// when one leaves for the menu. "Verder spelen" (start-menu.js) opens it with ?hervat=<id>.
// What is kept: the lists of the world (men, buildings, supplies, regiments, works, ...), the
// clocks, the land seen, and what a module adds for itself with
//   (root.__SAVED_PARTS__ ||= []).push([name, save, load]);
// Things that point at one another do so by list and place. Routes are not kept: whoever was on
// the march gets his order again. An online match, a scenario or a lesson is not saved.
(function installSavedGameV1(root) {
  const cfg = root.NRTS_CONFIG?.savedGame, shelf = root.NRTS_SAVED_GAMES;
  if (!cfg || !shelf || root.__NRTS_SERVER__) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installSavedGameV1(root), { once: true }); return; }
  if (root.__SAVED_GAME_V1__) return;
  const FORMAT = 1, query = new URLSearchParams(location.search), stats = { saved: 0, bytes: 0, ms: 0, loaded: 0, failed: 0 };
  const parts = () => root.__SAVED_PARTS__ || [];
  const lists = () => ({ units, buildings, resources, projectiles, regiments, works: root.__FIELDWORKS_V1__?.works() || [], trenches: root.__REGIMENT_ORDERS_V1__?.trenches() || [],
    wounded: root.__MEDICS_V1__?.wounded() || [], ships: root.__SHIPS_V1__?.ships() || [] });
  // Of regiments and men: found again by whoever needs them.
  const PASSING = new Set(['path', 'pathIndex', 'routePlanV065', 'routeRoadsV066', 'routeCrossingsV067', 'crossingTrafficV068', 'crossingClearedV068', 'navigationV2', 'villageNavigationV7', 'localAvoidanceV2', 'fortHold', 'fortWatch']);

  // ---- writing ----
  function writer(all) {
    const place = new Map(), way = new Set();
    for (const [name, list] of Object.entries(all)) list.forEach((e, i) => place.set(e, [name, i]));
    function plain(o, leave) { const out = {}; for (const k of Object.keys(o)) { if (leave?.has(k)) continue; const v = write(o[k]); if (v !== undefined) out[k] = v; } return out; }
    function write(v) {
      if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
      if (typeof v === 'number') return Number.isFinite(v) ? v : { $: 'n', v: String(v) };
      if (typeof v !== 'object') return undefined;
      const at = place.get(v); if (at) return { $: 'e', l: at[0], i: at[1] };
      if (way.has(v)) return null;          // a ring that runs through none of the lists: nobody has one
      way.add(v);
      try {
        if (Array.isArray(v)) return v.map(q => write(q) ?? null);
        if (v instanceof Map) return { $: 'm', v: [...v].map(([k, q]) => [write(k) ?? null, write(q) ?? null]) };
        if (v instanceof Set) return { $: 's', v: [...v].map(q => write(q) ?? null) };
        const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null ? plain(v) : undefined;
      } finally { way.delete(v); }
    }
    return { write, plain };
  }
  function pack() {
    const all = lists(), w = writer(all), out = { format: FORMAT, map: root.__BATTLE_MAP__?.id || 'rivierdal', lists: {}, parts: {} };
    for (const [name, list] of Object.entries(all)) out.lists[name] = list.map(e => w.plain(e, name === 'regiments' || name === 'units' ? PASSING : null));
    out.world = { economies: w.plain(economies), elapsed, nextId, nextRegimentId, aiPlan, aiDecisionClock, aiAttackClock, volleyClock, aiStrategyV06, aiWaveNumberV063, aiLastWaveAtV063, camera: { ...camera }, seen: [...exploredCells], commander: w.plain(AI_COMMANDER_V1) };
    out.marching = regiments.map((r, i) => r.path && r.finalTarget && !r.destroyed ? i : -1).filter(i => i >= 0);
    for (const [name, save] of parts()) out.parts[name] = w.write(save());
    return out;
  }

  // ---- reading ----
  function unpack(data) {
    if (data?.format !== FORMAT) throw Error('een andere versie');
    const all = lists(), fresh = {}, old = new Map(resources.map(r => [r.id, r]));
    for (const name of Object.keys(all)) fresh[name] = (data.lists[name] || []).map(row => name === 'resources' && old.get(row.id) || (name === 'units' ? blankUnit() : name === 'regiments' ? blankRegiment() : {}));
    function read(v) {
      if (v === null || typeof v !== 'object') return v;
      if (Array.isArray(v)) return v.map(read);
      if (v.$ === 'e') return fresh[v.l]?.[v.i] ?? null;
      if (v.$ === 'n') return Number(v.v);
      if (v.$ === 'm') return new Map(v.v.map(([k, q]) => [read(k), read(q)]));
      if (v.$ === 's') return new Set(v.v.map(read));
      const out = {}; for (const k of Object.keys(v)) out[k] = read(v[k]); return out;
    }
    for (const name of Object.keys(all)) (data.lists[name] || []).forEach((row, i) => { const e = fresh[name][i]; for (const k of Object.keys(e)) if (!(k in row)) { if (name === 'units' || name === 'regiments') e[k] = undefined; else delete e[k]; } for (const k of Object.keys(row)) e[k] = read(row[k]); });
    for (const b of fresh.buildings) if (!BUILDINGS[b.type]) throw Error('een onbekend gebouw');
    return { fresh, all, world: read(data.world), parts: Object.fromEntries(Object.entries(data.parts).map(([k, v]) => [k, read(v)])), marching: data.marching || [] };
  }
  function restore(data) {
    const { fresh, all, world: w, parts: kept, marching } = unpack(data);      // read whole before anything is replaced
    selectedUnits.clear(); selectedBuilding = null; particles.length = 0;
    for (const [name, list] of Object.entries(all)) { list.length = 0; for (const e of fresh[name]) list.push(e); }
    for (const side of ['france', 'britain']) Object.assign(economies[side], w.economies[side]);
    elapsed = w.elapsed; nextId = w.nextId; nextRegimentId = w.nextRegimentId; aiPlan = w.aiPlan; aiDecisionClock = w.aiDecisionClock; aiAttackClock = w.aiAttackClock; volleyClock = w.volleyClock;
    aiStrategyV06 = w.aiStrategyV06; aiWaveNumberV063 = w.aiWaveNumberV063; aiLastWaveAtV063 = w.aiLastWaveAtV063;
    for (const k of Object.keys(AI_COMMANDER_V1)) delete AI_COMMANDER_V1[k]; Object.assign(AI_COMMANDER_V1, w.commander);
    exploredCells.clear(); for (const c of w.seen) exploredCells.add(c);
    root.__VISION_EPOCH__ = (root.__VISION_EPOCH__ || 0) + 1;
    root.__LARGE_ARMY_PERFORMANCE_V1__?.prepareFrameIndexes?.();
    for (const [name, , load] of parts()) if (name in kept) load(kept[name]);
    recalcPopCap('france'); recalcPopCap('britain');
    // The marching get their order again; whatever else they were about stays as it was.
    for (const i of marching) {
      const reg = regiments[i], before = { ...reg }; if (!regimentMembers(reg).length) continue;
      orderGroupPathV06(reg, reg.finalTarget.x, reg.finalTarget.y, reg.formation, reg.finalFacing ?? null);
      for (const k of Object.keys(before)) if (!PASSING.has(k) && !k.startsWith('final')) reg[k] = before[k];
    }
    Object.assign(camera, w.camera); clampCamera(); actionSignature = ''; updateHud(true); stats.loaded++;
  }

  // ---- when ----
  // Only a battle of one's own against the computer; a test asks for it with &bewaar=1.
  const kind = () => !gameOver && !root.__ONLINE_MATCH_V1__?.active && !root.__FORT_SCENARIO_V1__?.active?.() && !['leer', 'lab', 'scenario', 'slag', 'room'].some(k => query.has(k)) && query.get('mode') !== 'multiplayer' && (!query.has('test') || query.has('bewaar'));
  // The address names the battle, so that reloading the page, or a phone that dropped it, goes on with it.
  const address = name => { const u = new URL(location.href); if (u.searchParams.get('hervat') === name) return; if (name) u.searchParams.set('hervat', name); else u.searchParams.delete('hervat'); try { history.replaceState(history.state, '', u); } catch { /* a page without an address of its own */ } };
  let id = null, at = 0, last = 0, busy = null, ended = false;
  const newId = () => `slag-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  function about() {
    return { id: id ||= newId(), at: Date.now(), map: root.__BATTLE_MAP__?.id || 'rivierdal', foe: root.NRTS_CONFIG?.ai?.level || 'gewoon', ...(root.__NATIONS_V1__ && !root.__NATIONS_V1__.usual ? { land: root.__NATIONS_V1__.sides.france.id, tegen: root.__NATIONS_V1__.sides.britain.id } : {}), elapsed: Math.round(elapsed), regiments: regiments.filter(r => r.side === 'france' && !r.destroyed).length };
  }
  function save(force = false) {
    if (busy || !kind() || !force && elapsed < cfg.after || elapsed === last) return busy || Promise.resolve(false);
    const t = performance.now(); let text; try { text = JSON.stringify(pack()); } catch (e) { stats.failed++; console.error('Bewaren mislukt', e); return Promise.resolve(false); }
    stats.ms = performance.now() - t; stats.bytes = text.length; last = elapsed; at = performance.now();
    busy = shelf.put(about(), text).then(() => { stats.saved++; address(id); return true; }, e => { stats.failed++; console.warn('Bewaren mislukt', e); return false; }).finally(() => { busy = null; });
    return busy;
  }
  setInterval(() => {
    if (gameOver && id && !ended) { ended = true; address(null); shelf.drop(id).catch(() => {}); }        // it has been decided
    if (!document.hidden && performance.now() - at > cfg.every * 1000) save();
  }, 2000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('pagehide', () => { save(); });
  // To the menu: first the last few lines, then the door.
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a.game-menu-link, a[href="./"]'); if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || !kind() || elapsed < cfg.after) return;
    e.preventDefault(); const go = () => { location.href = a.href; }, late = setTimeout(go, 1500); save().then(() => { clearTimeout(late); go(); });
  });
  // A new battle is another one; the old one stays on the shelf.
  root.NRTS?.events?.on?.('game:reset', () => { if (id) address(null); id = null; last = 0; ended = false; at = performance.now(); });

  async function resume(which) {
    try {
      const text = await shelf.get(which); if (!text) throw Error('niet gevonden');
      restore(JSON.parse(text)); id = which; last = elapsed; at = performance.now(); statusEl.textContent = 'Je slag gaat verder waar je was gebleven.'; return true;
    } catch (e) { stats.failed++; console.warn('Verder spelen mislukt', e); address(null); resetGame(); statusEl.textContent = 'Die slag kon niet worden geopend; dit is een nieuwe.'; return false; }
  }
  at = performance.now();
  const wanted = query.get('hervat'), ready = wanted ? new Promise(ok => setTimeout(ok, 0)).then(() => resume(wanted)) : Promise.resolve(false);
  const api = Object.freeze({ version: '1.0', config: cfg, pack, restore, save, resume, ready, id: () => id, stats: () => ({ ...stats }) });
  root.__SAVED_GAME_V1__ = api;
  root.NRTS?.subsystems?.register?.('saved-game-v1', api, { phase: 'scenario', legacyBridge: false, responsibility: 'keeps the battle on this device and opens it again' });
})(window);
