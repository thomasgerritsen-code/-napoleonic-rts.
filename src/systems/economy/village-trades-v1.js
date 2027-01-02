'use strict';
// ---------- Village trades v1 (open map, NRTS_CONFIG.villages) ----------
// The people of the villages work for their living, and for the side that holds their village:
// the farmer and the baker for bread, the woodcutter for timber, the smith for iron. What they
// make goes by cart to the nearest store of that side; a cart without guard falls to the enemy
// who reaches it. Troops at rest in their own village get their pouches filled by the smith and
// their courage back at the inn or with the priest. A village left in peace grows, from hamlet
// to village to market town, and yields more. With the enemy at the door all work stands still.
// It is held by the side whose soldiers were last in it alone.
(function installVillageTradesV1(root) {
  const cfg = root.NRTS_CONFIG?.villages;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installVillageTradesV1(root), { once: true }); return; }
  const scenery = (root.VILLAGE_SCENERY_V4 || root.__VILLAGE_SCENERY_V4_DATA__)?.filter(v => !v.landmark);
  if (root.__VILLAGE_TRADES_V1__ || !scenery?.length || !root.__MEDICS_V1__?.step || typeof updateBuildings !== 'function') return;
  const GOODS = ['food', 'wood', 'iron'], SIDES = ['france', 'britain'], stats = { trips: 0, delivered: 0, robbed: 0, taken: 0 };
  const online = () => !!root.__ONLINE_MATCH_V1__?.active;
  let villages = [], clock = 0;

  // Who lives where: the farm houses farm, the cottages take a trade in turn.
  const COTTAGE = ['woodcutter', 'smith', 'baker'];
  function tradesOf(v) {
    let n = 0;
    return v.houses.map(h => ({ x: h.x, y: h.y, h: h.h || 30, trade: h.kind === 'chapel' ? 'priest' : h.kind === 'inn' ? 'innkeeper' : h.kind === 'cottage' ? COTTAGE[n++ % 3] : 'farmer' }));
  }
  const hall = side => buildings.find(b => b.type === 'towncenter' && b.side === side && !b.dead);
  function found() {
    villages = scenery.map((v, id) => ({ id, name: v.name, x: Math.round(v.x), y: Math.round(v.y), side: null, claim: null, progress: 0, uneasy: false, peace: 0, level: 0,
      store: { food: 0, wood: 0, iron: 0 }, cart: null, cartAt: 0, folk: tradesOf(v) }));
    // Each side has the village nearest to its town hall from the start.
    for (const side of root.__FORT_SCENARIO_V1__ || root.__CAMPAIGN_V1__ ? [] : SIDES) {
      const h = hall(side); if (!h) continue;
      const free = villages.filter(v => !v.side).sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
      if (free && Math.hypot(free.x - h.x, free.y - h.y) < cfg.homeReach) free.side = side;
    }
  }
  // What a village makes in a minute, of each kind.
  function yieldOf(v) {
    const out = { food: 0, wood: 0, iron: 0 }, land = root.__WINTER_LAND_V1__?.growth?.() ?? 1, grown = cfg.levels[v.level].yield;
    for (const f of v.folk) { const t = cfg.trades[f.trade]; if (t?.goods) out[t.goods] += t.rate * grown * (f.trade === 'farmer' ? land : 1); }
    return out;
  }
  const tell = (side, text) => { if (side === 'france' && typeof statusEl !== 'undefined' && !root.__NRTS_SERVER__) statusEl.textContent = text; };
  const other = side => side === 'france' ? 'britain' : 'france';

  function hold(v, here, dt) {
    const f = here.france > 0, b = here.britain > 0;
    v.uneasy = v.side ? here[other(v.side)] > 0 : f || b;
    if (f === b) { v.claim = null; v.progress = 0; return; }            // nobody, or both: it stays as it is
    const side = f ? 'france' : 'britain';
    if (v.side === side) { v.claim = null; v.progress = 0; return; }
    if (v.claim !== side) { v.claim = side; v.progress = 0; }
    v.progress = Math.min(1, v.progress + dt / cfg.holdSeconds);
    if (v.progress < 1) return;
    const was = v.side; Object.assign(v, { side, claim: null, progress: 0, uneasy: false, peace: 0, store: { food: 0, wood: 0, iron: 0 } }); stats.taken++;
    tell(side, `${v.name} werkt nu voor ons: karren met brood, hout en ijzer gaan naar onze opslag.`);
    if (was) tell(was, `${v.name} is in handen van de vijand gevallen.`);
  }
  const storeFor = (side, x, y) => { const b = nearestTownCenter(side, x, y); return b && { x: b.x, y: b.y + b.h / 2 + 34 }; };
  function send(v) {
    const sum = GOODS.reduce((n, g) => n + v.store[g], 0); if (sum < cfg.load || v.cart || elapsed < v.cartAt || !storeFor(v.side, v.x, v.y)) return;
    const goods = {}; for (const g of GOODS) { goods[g] = Math.floor(v.store[g]); v.store[g] -= goods[g]; }
    v.cart = { id: 900 + v.id, side: v.side, x: v.x, y: v.y + 26, facing: 0, moving: false, state: 'out', goods, village: v.id }; stats.trips++;
  }
  function robbed(v) {
    const c = v.cart, near = (side, r) => { for (const u of units) if (u.side === side && !u.dead && !u.routing && u.type !== 'worker' && Math.abs(u.x - c.x) < r && Math.hypot(u.x - c.x, u.y - c.y) < r) return true; return false; };
    if (c.state !== 'out' || !near(other(c.side), cfg.capture) || near(c.side, cfg.guard)) return;
    for (const g of GOODS) economies[other(c.side)][g] += c.goods[g];
    tell(c.side, `Een kar uit ${v.name} is door de vijand geplunderd.`); tell(other(c.side), `Een vijandelijke kar uit ${v.name} is buitgemaakt.`);
    v.cart = null; v.cartAt = elapsed + cfg.replaceSeconds; stats.robbed++;
  }
  function drive(v, dt) {
    const c = v.cart, out = c.state === 'out';
    if (!c.goal || out && elapsed >= c.lookAt) { c.goal = out ? storeFor(c.side, c.x, c.y) : { x: v.x, y: v.y + 26 }; c.lookAt = elapsed + 5; }
    if (!c.goal) { c.moving = false; return; }
    if (!root.__MEDICS_V1__.step(c, c.goal.x, c.goal.y, dt, cfg.speed) && Math.hypot(c.x - c.goal.x, c.y - c.goal.y) > 10) return;
    c.goal = null; c.moving = false;
    if (!out) { v.cart = null; return; }
    for (const g of GOODS) { economies[c.side][g] += c.goods[g]; stats.delivered += c.goods[g]; }
    v.brought = (v.brought || 0) + 1; c.goods = null; c.state = 'back';
  }
  function second(dt) {
    const here = villages.map(() => ({ france: 0, britain: 0 })), resting = villages.map(() => []);
    for (const u of units) {
      if (u.dead || u.routing || u.type === 'worker' || !(u.side in here[0])) continue;
      for (let i = 0; i < villages.length; i++) { const v = villages[i], dx = u.x - v.x; if (dx > cfg.radius || dx < -cfg.radius || Math.hypot(dx, u.y - v.y) > cfg.radius) continue; here[i][u.side]++; resting[i].push(u); break; }
    }
    villages.forEach((v, i) => {
      hold(v, here[i], dt); if (v.cart) robbed(v);
      if (!v.side || v.uneasy) return;
      for (const u of resting[i]) if (u.side === v.side && u.morale < 100) u.morale = Math.min(100, u.morale + cfg.rest * dt);
      const make = yieldOf(v); for (const g of GOODS) v.store[g] = Math.min(cfg.keep, v.store[g] + make[g] * dt / 60);
      v.peace += dt;
      if (v.level < cfg.levels.length - 1 && v.peace >= cfg.levels[v.level + 1].after) { v.level++; tell(v.side, `${v.name} is uitgegroeid tot ${cfg.levels[v.level].label} en brengt meer op.`); }
      send(v);
    });
  }
  const baseUpdate = updateBuildings;
  updateBuildings = function updateBuildingsWithVillages(dt) {
    // The battles for a fort (fort-scenario-v1) have their own supplies: there the villages take no side.
    const r = baseUpdate(dt); if (online() || gameOver || root.__FORT_SCENARIO_V1__ || root.__CAMPAIGN_V1__) return r;
    if (!villages.length) found();
    for (const v of villages) if (v.cart) drive(v, dt);
    if ((clock += dt) < 1) return r;
    const step = clock; clock = 0; second(step);
    return r;
  };
  if (typeof resetGame === 'function') { const base = resetGame; resetGame = function resetGameWithVillages(...args) { villages = []; clock = 0; return base(...args); }; }

  // For the smith: a place where pouches fill up (army-supply-v1).
  const depots = side => villages.filter(v => v.side === side && !v.uneasy && v.folk.some(f => f.trade === 'smith')).map(v => ({ x: v.x, y: v.y + 30, cx: v.x, cy: v.y, r: cfg.radius }));
  // Online: the server's view of them for one side, and what the client does with it.
  const swap = s => s && other(s);
  const view = (side, seen) => villages.map(v => ({ id: v.id, side: side === 'britain' ? swap(v.side) : v.side, level: v.level, uneasy: v.uneasy, claim: side === 'britain' ? swap(v.claim) : v.claim, progress: v.progress,
    cart: v.cart && seen(v.cart) ? { id: v.cart.id, side: side === 'britain' ? swap(v.cart.side) : v.cart.side, x: v.cart.x, y: v.cart.y, facing: v.cart.facing, moving: v.cart.moving, state: v.cart.state } : null }));
  function receive(list) { if (!villages.length) found(); for (const s of list || []) if (villages[s.id]) Object.assign(villages[s.id], s); }
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['villages', () => villages, list => { villages = list; }]);
  root.__VILLAGE_TRADES_V1__ = Object.freeze({ version: '1.0', config: cfg, villages: () => { if (!villages.length) found(); return villages; }, carts: () => villages.flatMap(v => v.cart ? [v.cart] : []), yieldOf, depots, view, receive, stats: () => ({ ...stats }) });
  if (root.__NRTS_SERVER__) return;

  // ---- in the household panel: which villages work for us, and what they bring ----
  const panel = document.getElementById('householdPanel'); if (!panel) return;
  const box = document.createElement('div'); box.className = 'villages'; panel.querySelector('.note').before(box);
  const NAMES = { food: 'voedsel', wood: 'hout', iron: 'ijzer' };
  let shown = '';
  function draw() {
    if (panel.hidden || !villages.length) return;
    const own = villages.filter(v => v.side === 'france'), sum = { food: 0, wood: 0, iron: 0 };
    const rows = own.map(v => { const y = yieldOf(v); if (!v.uneasy) for (const g of GOODS) sum[g] += y[g]; return `<button type="button" data-village="${v.id}"><b>${v.name}</b><small>${cfg.levels[v.level].label}${v.uneasy ? ' · werk ligt stil: vijand!' : ` · ${GOODS.filter(g => y[g] >= .5).map(g => `+${Math.round(y[g])} ${NAMES[g]}`).join(', ')}`}</small></button>`; });
    const html = `<strong>Dorpen die voor ons werken: ${own.length} van ${villages.length}</strong>${rows.join('')}<small>Per minuut, met de kar naar je opslag. Bezet een dorp met soldaten om het voor je te laten werken; ze rusten er uit en krijgen er patronen.</small>`;
    if (html !== shown) { shown = html; box.innerHTML = html; }
  }
  box.addEventListener('click', e => { const b = e.target.closest('[data-village]'); if (!b) return; e.stopPropagation(); const v = villages[+b.dataset.village]; lookAtPlace(v.x, v.y); });
  setInterval(draw, 500);
})(window);
