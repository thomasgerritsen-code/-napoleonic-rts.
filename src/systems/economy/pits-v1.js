'use strict';
// ---------- Pits v1 (open map, NRTS_CONFIG.pits) ----------
// Stone and gold. On a few fixed places in the country pale rock or gold-bearing quartz comes to the
// surface; there, and only there, a quarry or a gold mine can be opened. The work itself is that of
// larder-v1: a few hands each, who carry what they win to the store.
// - Stone pays for masonry: at walls, forts, towers and the church one stone stands for two wood (economy.js).
// - Gold is money: it buys and sells everything at the market (town-v1), and it pays the troops. An army
//   that gets its pay finds its courage back sooner, wherever it is.
// The authority chooses the places and sends them along online.
(function installPitsV1(root) {
  const cfg = root.NRTS_CONFIG?.pits;
  if (!cfg || root.__PITS_V1__ || !root.__LARDER_V1__) return;
  const KINDS = root.NRTS_CONFIG.larder.kinds, SIDES = ['france', 'britain'], NAMES = { stone: 'Steen', gold: 'Goud' };
  const goodsOf = type => KINDS[type]?.site ? KINDS[type].goods : null;
  const typeOf = goods => goods === 'stone' ? 'quarry' : 'goldmine';
  const sites = [], stats = { paid: 0, ai: 0 }, paid = { france: false, britain: false };
  let placing = false, clock = 0, askedAt = 0;

  const ORE = root.__ORE_GROUND_V1__;
  const taken = s => buildings.find(b => !b.dead && goodsOf(b.type) === s.goods && Math.hypot(b.x - s.x, b.y - s.y) <= ORE.REACH) || null;
  const untaken = goods => sites.filter(s => s.goods === goods && !taken(s));
  // Where the work will stand: in the middle, or beside what is in the way (ore-ground-v1).
  const siteAt = (type, x, y) => { const s = ORE.at(untaken(goodsOf(type)), x, y), p = s && ORE.spot(type, s); return p ? { ...p, goods: s.goods } : null; };
  for (const goods of ['stone', 'gold']) ORE.register(typeOf(goods), () => placing ? [] : untaken(goods));
  const nearest = (goods, x, y) => sites.filter(s => s.goods === goods && !taken(s)).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0] || null;

  // ---- where they lie ----
  const wet = (x, y) => typeof waterAtV067 === 'function' && waterAtV067(x, y);
  const across = (a, b) => typeof segmentCrossesBlockedWaterV067 === 'function' && segmentCrossesBlockedWaterV067(a.x, a.y, b.x, b.y);
  function open(goods, x, y) {
    if (x < 220 || y < 220 || x > WORLD.width - 220 || y > WORLD.height - 220) return false;
    if (sites.some(s => Math.hypot(s.x - x, s.y - y) < 420) || resources.some(r => !r.dead && r.amount > 0 && Math.hypot(r.x - x, r.y - y) < (r.deposit ? 260 : 95))) return false;
    for (let i = 0; i < 8; i++) if (wet(x + Math.cos(i * Math.PI / 4) * 130, y + Math.sin(i * Math.PI / 4) * 130)) return false;
    return validBuildingSpot(typeOf(goods), x, y);
  }
  function find(goods, from, near, far, needWay, turn) {
    for (let r = near; r <= far; r += 60) for (let i = 0; i < 24; i++) {
      const a = turn + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, x = Math.round(from.x + Math.cos(a) * r), y = Math.round(from.y + Math.sin(a) * r);
      if (open(goods, x, y) && !(needWay && across(from, { x, y }))) { sites.push({ goods, x, y }); return true; }
    }
    return false;
  }
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['pits', () => ({ sites, paid }), s => { sites.splice(0, sites.length, ...s.sites); Object.assign(paid, s.paid); oreCount = -1; }]);
  function choose() {
    sites.length = 0; placing = true;
    try {
      const mid = { x: WORLD.width / 2, y: WORLD.height / 2 };
      for (const { goods, near, far } of cfg.places) for (const side of SIDES) {
        const home = buildings.find(b => b.side === side && b.type === 'towncenter' && !b.dead); if (!home) continue;
        // Aside of the straight way to the enemy, so that the pits do not lie in the middle of the field.
        find(goods, home, near, far, true, Math.atan2(mid.y - home.y, mid.x - home.x) + (goods === 'stone' ? .6 : -.6));
      }
      find('gold', mid, 0, 900, false, 0);       // one to fight for
    } finally { placing = false; }
    root.__VISION_EPOCH__ = (root.__VISION_EPOCH__ || 0) + 1;
  }

  // ---- building on them ----
  const baseSpot = validBuildingSpot;
  validBuildingSpot = function validSpotWithPits(type, x, y) {
    if (placing) return baseSpot(type, x, y);
    if (goodsOf(type)) return !!siteAt(type, x, y);
    if (!baseSpot(type, x, y)) return false;
    const reach = Math.max(BUILDINGS[type]?.w || 60, BUILDINGS[type]?.h || 60) / 2 + cfg.radius * .7;
    return !sites.some(s => Math.abs(s.x - x) < reach && Math.abs(s.y - y) < reach && !taken(s));
  };
  const say = text => { if (!root.__NRTS_SERVER__ && typeof statusEl !== 'undefined') statusEl.textContent = text; };
  const baseCreate = createBuilding;
  createBuilding = function createOnPit(side, type, x, y, complete = true) { const s = goodsOf(type) && siteAt(type, x, y); return s ? baseCreate(side, type, s.x, s.y, complete) : baseCreate(side, type, x, y, complete); };
  const baseConstruct = constructBuilding;
  constructBuilding = function constructOnPit(side, type, x, y, workers) {
    if (!goodsOf(type)) return baseConstruct(side, type, x, y, workers);
    const s = siteAt(type, x, y);
    if (!s) { if (side === 'france') say(ORE.shut(type, x, y) ? 'Hieromheen is geen plek meer: er staat te veel in de weg.' : KINDS[type].hint); return null; }
    return baseConstruct(side, type, s.x, s.y, workers);
  };

  // ---- the pay ----
  const troops = side => units.reduce((n, u) => n + (!u.dead && u.side === side && u.type !== 'worker' ? 1 : 0), 0);
  const perMinute = side => troops(side) * cfg.pay.each;
  function second(dt) {
    for (const side of SIDES) {
      const e = economies[side], due = perMinute(side) * dt / 60; paid[side] = due > 0 && (e.gold || 0) >= due;
      if (paid[side]) { e.gold -= due; stats.paid += due; }
    }
    if (paid.france || paid.britain) for (const u of units) if (!u.dead && !u.routing && u.type !== 'worker' && u.morale < 100 && paid[u.side]) u.morale = Math.min(100, u.morale + cfg.pay.courage * dt);
  }
  // The British commander opens a quarry and a gold mine too, one after the other and only from what he can spare; without stone for his buildings the quarry goes before the rest.
  function steward() {
    if (root.__NRTS_SERVER__ || root.__NRTS_HUMAN_BRITAIN__ || elapsed < Math.min(cfg.aiFrom, cfg.aiStone) || elapsed < askedAt) return;
    askedAt = elapsed + 20;
    if (elapsed >= cfg.aiStone && dig('stone', cfg.aiStoneReach) || elapsed < cfg.aiFrom) return;
    dig('gold', cfg.aiReach);
  }
  // True while this one still asks for attention.
  function dig(goods, reach) {
    const type = typeOf(goods);
    const home = buildings.find(b => b.side === 'britain' && b.type === 'towncenter' && !b.dead); if (!home) return;
    const mine = buildings.find(b => b.side === 'britain' && b.type === type && !b.dead), own = livingUnits('britain').filter(u => u.type === 'worker' && u.task !== 'build');
    // Those without a trade first; when the farms and the shops have them all, two are called away from there.
    const idle = own.filter(u => !u.larderId && !u.carry), hands = [...own.filter(u => u.larderId && !u.carry && u.larderId !== mine?.id && !goodsOf(buildings.find(b => b.id === u.larderId)?.type)), ...idle].slice(-Math.max(2, idle.length));
    if (mine && !mine.complete) { if (!units.some(u => !u.dead && u.task === 'build' && u.buildingTarget === mine)) for (const u of hands.slice(-2)) Object.assign(u, { task: 'build', buildingTarget: mine, targetX: mine.x, targetY: mine.y }); return true; }
    // Stone enough: his masons go and cut wood, until it runs low again.
    if (mine && goods === 'stone' && economies.britain.stone > cfg.aiPlenty) { for (const u of root.__LARDER_V1__.handsAt(mine)) if (!u.carry) Object.assign(u, { task: null, larderId: null }); return false; }
    if (mine && goods === 'stone' && economies.britain.stone > cfg.aiPlenty / 2) return false;
    if (mine) return own.length > 5 && hands.length > 0 && root.__LARDER_V1__.handsAt(mine).length < 2 && root.__LARDER_V1__.assign(hands[hands.length - 1], mine);
    const s = nearest(goods, home.x, home.y); if (!s || own.length < 7 || hands.length < 2 || Math.hypot(s.x - home.x, s.y - home.y) > reach || !canAfford('britain', KINDS[type].cost) || economies.britain.wood < KINDS[type].cost.wood + (goods === 'stone' && economies.britain.stone < cfg.aiShort ? 0 : 200)) return false;
    for (const u of hands.slice(-2)) if (u.larderId) Object.assign(u, { task: null, larderId: null });
    if (constructBuilding('britain', type, s.x, s.y, hands.slice(-2))) { stats.ai++; return true; }
    return false;
  }
  const baseUpdate = updateBuildings;
  updateBuildings = function updateBuildingsWithPits(dt) {
    const r = baseUpdate(dt);
    if (root.__ONLINE_MATCH_V1__?.active || gameOver) return r;
    if ((clock += dt) >= 1) { const step = clock; clock = 0; second(step); steward(); }
    return r;
  };
  function begin() { for (const side of SIDES) { economies[side].stone = 0; economies[side].gold = 0; paid[side] = false; } clock = askedAt = 0; choose(); }
  const baseReset = resetGame;
  resetGame = function resetGameWithPits(...args) { const r = baseReset.apply(this, args); begin(); return r; };
  if (document.readyState === 'complete') begin(); else addEventListener('load', begin, { once: true });

  // ---- what is seen of it ----
  let items = [];
  // The iron on the map does not move and does not grow: looked up again only when the list changes.
  let oreOf = null, oreCount = -1, ores = []; const ore = () => { if (oreOf !== resources || oreCount !== resources.length) { oreOf = resources; oreCount = resources.length; ores = resources.filter(r => r.deposit); } return ores; };
  root.__PITS_V1__ = Object.freeze({ version: '1.0', config: cfg, sites: () => sites, siteAt, nearest, taken, goodsOf, perMinute, paid: side => paid[side],
    view: () => sites.map(s => ({ ...s })), receive(list) { if (Array.isArray(list)) sites.splice(0, sites.length, ...list); },
    // The bare rock, for the view: gone while something stands on it.
    items() {
      if (items.length !== sites.length || items.some((it, i) => it.x !== sites[i].x || it.y !== sites[i].y)) items = sites.map(s => ({ prop: s.goods + 'site', x: s.x, y: s.y, scale: 1, late: true, when: () => { const b = taken(s); return !b || Math.hypot(b.x - s.x, b.y - s.y) > 60; } }));
      return items;
    },
    // `over`: above the fog, and then only the places for what is being built.
    draw(ctx, { sx, gy, zoom }, over) {
      const wanted = typeof buildMode !== 'undefined' && goodsOf(buildMode); if (over ? !wanted : zoom < .5) return false;
      ctx.save(); ctx.textAlign = 'center'; ctx.font = '700 13px Georgia, serif'; ctx.lineWidth = 3;
      for (const s of sites) {
        const x = sx(s.x), y = gy(s.x, s.y); if (x < -120 || y < -80 || x > innerWidth + 120 || y > innerHeight + 80 || taken(s) || !over && typeof isExploredV06 === 'function' && !isExploredV06(s.x, s.y) || (over ? s.goods !== wanted : s.goods === wanted)) continue;
        if (wanted === s.goods) { ctx.strokeStyle = '#f0cf6a'; ctx.beginPath(); ctx.ellipse(x, y, cfg.radius * zoom, cfg.radius * zoom * .55, 0, 0, Math.PI * 2); ctx.stroke(); }
        ctx.strokeStyle = 'rgba(20,16,10,.8)'; ctx.fillStyle = s.goods === 'gold' ? '#ffdf83' : '#f1e9d3'; const t = s.goods === 'gold' ? 'Goudader' : 'Steengrond';
        ctx.strokeText(t, x, y + 34 * zoom + 12); ctx.fillText(t, x, y + 34 * zoom + 12);
      }
      // Iron ground (mining-v1) in the same hand.
      if (!over) for (const r of ore()) {
        if (r.dead) continue; const x = sx(r.x), y = gy(r.x, r.y); if (x < -120 || y < -80 || x > innerWidth + 120 || y > innerHeight + 80 || typeof isExploredV06 === 'function' && !isExploredV06(r.x, r.y) || buildings.some(b => b.type === 'mine' && !b.dead && Math.hypot(b.x - r.x, b.y - r.y) <= ORE.REACH)) continue;
        const t = r.amount > 0 ? 'IJzergrond' : 'Uitgeput'; ctx.strokeStyle = 'rgba(20,16,10,.8)'; ctx.fillStyle = '#eec0a2'; ctx.strokeText(t, x, y + 34 * zoom + 12); ctx.fillText(t, x, y + 34 * zoom + 12);
      }
      ctx.restore(); return true;
    },
    stats: () => ({ ...stats, sites: sites.length }) });
  if (root.__NRTS_SERVER__) return;

  // Choosing the button brings the nearest place into view when none is.
  actionsEl.addEventListener('click', e => {
    const a = e.target.closest('button')?.dataset.action, goods = a?.startsWith('build-') && goodsOf(a.slice(6)); if (!goods || buildMode !== a.slice(6)) return;
    const s = nearest(goods, camera.x, camera.y); if (!s) { say(`Op deze kaart is geen vrije ${goods === 'gold' ? 'goudader' : 'steengrond'} meer.`); return; }
    const p = worldToScreen(s.x, s.y); if (Math.abs(p.x - innerWidth / 2) > innerWidth * .42 || Math.abs(p.y - innerHeight / 2) > innerHeight * .25) lookAtPlace(s.x, s.y);
  });
  // The two stores in the top bar, from the moment there is something to show.
  const bar = document.querySelector('.topbar .resources'), chips = {}, ART = {
    stone: '<g stroke="#4c473b" stroke-width="1.1"><path d="M2 13h9v8H2z" fill="#b9af98"/><path d="M12 13h10v8H12z" fill="#a79d86"/><path d="M6 4h11v8H6z" fill="#d0c7b0"/></g>',
    gold: '<g stroke="#7a5510" stroke-width="1.1"><ellipse cx="9" cy="18" rx="7" ry="3.500" fill="#d9a527"/><path d="M2 14v4M16 14v4"/><ellipse cx="9" cy="14" rx="7" ry="3.500" fill="#f2c94c"/><ellipse cx="16" cy="8.500" rx="6" ry="4.500" fill="#ffdf83"/><path d="M14 8.500h4"/></g>' };
  if (bar) for (const g of ['stone', 'gold']) {
    const span = document.createElement('span'); span.title = NAMES[g]; span.style.display = 'none';
    span.innerHTML = `<svg class="period-ic" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke-linejoin="round">${ART[g]}</svg><strong id="${g}">0</strong>`;
    bar.insertBefore(span, document.getElementById('population')?.parentElement || null); chips[g] = span;
  }
  const baseHud = updateHud;
  updateHud = function updateHudWithPits(...args) {
    const r = baseHud.apply(this, args);
    for (const g of Object.keys(chips)) {
      const n = Math.floor(economies.france[g] || 0), on = n > 0 || chips[g].style.display !== 'none' || buildings.some(b => b.type === typeOf(g) && b.side === 'france' && b.complete && !b.dead), el = chips[g].lastChild;
      if (on && chips[g].style.display) chips[g].style.display = ''; if (el.textContent !== String(n)) el.textContent = String(n);
    }
    return r;
  };
})(window);
