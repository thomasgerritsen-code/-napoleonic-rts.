'use strict';
// ---------- Outposts v1 (open map only, NRTS_CONFIG.ai.outposts) ----------
// The British commander uses the village houses too (strongpoint-v1).
//   Outpost: with regiments to spare, one goes and holds a strong house on the
//   road between the two sides. It takes no part in the attack waves meanwhile.
//   Strongpoint: with a fight coming on, one regiment takes a house close by and
//   fires from it, so that the others have a fixed point beside them.
//   Rearguard: when a wave breaks off, one regiment with a house close by goes
//   in and covers the others on their way home, and follows once it is quiet.
// Against it: a regiment in a house is missing from the attack. It leaves before
// the guns bring the house down, or when its own headquarters is in danger.
(function installOutpostsV1(root) {
  const cfg = root.NRTS_CONFIG?.ai?.outposts;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installOutpostsV1(root), { once: true }); return; }
  const P = root.__STRONGPOINT_V1__;
  if (root.__OUTPOSTS_V1__ || !P || typeof aiMilitaryOrder !== 'function') return;
  const posts = new Map(), left = new Map();      // regiment -> { house, kind, since, quiet, seen }; house id -> when it was given up
  const stats = { outposts: 0, fights: 0, rearguards: 0, released: 0 };
  let lastState = null, asked = 0;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), fit = r => regimentMembers(r).filter(u => !u.dead && !u.routing), muskets = r => fit(r).filter(u => u.type === 'infantry').length;
  const steady = r => !r.destroyed && (r.kind || 'infantry') === 'infantry' && !['broken', 'withdrawing', 'regrouping', 'threatened', 'reforming'].includes(root.__BATTLE_COHESION_V1__?.state?.(r)?.phase);
  const off = () => gameOver || root.__NRTS_HUMAN_BRITAIN__ || root.__ONLINE_MATCH_V1__?.active || (typeof v05PeaceMode !== 'undefined' && v05PeaceMode) || root.__FORTRESS_V1__?.forts().length;
  // The commander counts and moves only the regiments that are not on such a post.
  const baseRegs = aiRegs;
  aiRegs = function aiRegsWithoutOutposts() { return posts.size ? baseRegs().filter(r => !posts.has(r)) : baseRegs(); };

  const free = h => { const s = P.state(h); return !(s?.ruin || s && s.hp < (h.hp || P.config.hp) * cfg.sound) && elapsed - (left.get(h.id) ?? -1e9) > cfg.again && !P.inside(h).length && !regiments.some(r => !r.destroyed && r.housePost?.id === h.id) && ![...posts.values()].some(p => p.house === h); };
  const room = h => P.slots(h, 0).length;
  const foes = () => aiCombatUnits('france');
  const nearest = (list, h) => list.reduce((m, u) => Math.min(m, dist(u, h)), Infinity);
  // On the way from one headquarters to the other, not too near home, and with room for a good part of a regiment.
  function roadHouse(home, goal, enemy) {
    const way = dist(home, goal); let best = null, least = Infinity;
    for (const h of P.houses) {
      const d = dist(h, home), round = d + dist(h, goal) - way; if (d < cfg.near || d > cfg.far || round > cfg.round || room(h) < cfg.room || !free(h) || nearest(enemy, h) < cfg.clear) continue;
      const score = round * .5 + d - room(h) * 20 + ([...posts.values()].some(p => dist(p.house, h) < 900) ? 5000 : 0);
      if (score < least) { least = score; best = h; }
    }
    return best;
  }
  function send(reg, house, kind) { posts.set(reg, { house, kind, since: elapsed, quiet: 0, seen: false }); stats[{ rear: 'rearguards', fight: 'fights' }[kind] || 'outposts']++; march(reg, true); }
  // In column to the village, then in by the door.
  function march(reg, fresh = false) {
    const p = posts.get(reg), h = p.house, c = centroid(fit(reg)), way = P.door(h);
    if (dist(c, h) < cfg.enter) { const list = foes(), e = list.length ? list.reduce((b, u) => dist(u, h) < dist(b, h) ? u : b) : aiFrenchTC(); P.take(reg, h, e ? Math.atan2(e.y - h.y, e.x - h.x) : Math.PI); return; }
    if (fresh || !reg.path) orderGroupPathV06(reg, way.x, way.y, 'column', Math.atan2(h.y - c.y, h.x - c.x));
  }
  function release(reg) {
    const p = posts.get(reg); posts.delete(reg); left.set(p.house.id, elapsed); stats.released++; if (reg.destroyed) return;
    reg.housePost = null; const tc = aiBritishTC(); if (tc) orderGroupPathV06(reg, tc.x - 200, tc.y - 200, 'column', null);
  }
  function watch(home, enemy) {
    const danger = !!home && nearest(enemy, home) < cfg.alarm;
    for (const [reg, p] of [...posts]) {
      const s = P.state(p.house), held = P.inside(p.house).filter(u => u.side === 'britain').length;
      const lost = reg.destroyed || muskets(reg) < cfg.least || !steady(reg) || s?.ruin || s && s.hp < (p.house.hp || P.config.hp) * cfg.leave || held < 1 && P.inside(p.house).length;
      // Driven out by the door: the post is lost, not taken again at once.
      const forced = p.in && !held && !reg.housePost;
      if (lost || forced || danger && p.kind === 'post') { release(reg); continue; }
      if (held) { p.in = true; if (p.kind !== 'rear' && s?.cut >= 1) P.bar(reg); } else if (elapsed - p.since > cfg.late) { release(reg); continue; }
      if (p.kind !== 'post') { p.quiet = nearest(enemy, p.house) > cfg.quiet ? p.quiet || elapsed : 0; if (p.quiet && elapsed - p.quiet > cfg.stay) { release(reg); continue; } }
      if (!reg.housePost) march(reg);
      if (held && !p.seen && typeof isVisibleToFrance === 'function' && P.inside(p.house).some(u => isVisibleToFrance(u))) {
        p.seen = true; statusEl.textContent = `Britten in ${P.nameOf(p.house)}! Beschiet ze met kanonnen of forceer de deur.`;
      }
    }
  }
  // The regiment with the nearest house, the enemy between `close` and `far` from it.
  function beside(regs, enemy, reach, close, far) {
    let best = null;
    for (const reg of regs) { const c = centroid(fit(reg)); for (const h of P.houses) { const d = dist(c, h); if (d >= reach || best && d >= best.d) continue; const e = nearest(enemy, h); if (e > close && e < far && room(h) >= cfg.small && free(h)) best = { reg, h, d }; } }
    return best;
  }
  function plan() {
    const state = AI_COMMANDER_V1.state, before = lastState; lastState = state;
    const home = aiBritishTC(), enemy = foes(); watch(home, enemy); if (!home) return;
    const regs = aiRegs().filter(r => steady(r) && !r.housePost && muskets(r) >= cfg.men), kinds = [...posts.values()].map(p => p.kind);
    if (['RETREAT', 'REGROUP'].includes(state)) {
      if (before === state || !['ATTACK', 'FLANK', 'ADVANCE', 'RETREAT'].includes(before) || kinds.some(k => k !== 'post') || aiRegs().length < 2) return;
      const best = beside(regs.filter(r => root.__BATTLE_PLAN_V1__?.spare(r) !== false), enemy, cfg.cover, cfg.close, cfg.pursuit); if (best) send(best.reg, best.h, 'rear');
      return;
    }
    if (['ATTACK', 'FLANK', 'ADVANCE'].includes(state)) {
      const f = cfg.fight; if (elapsed < asked || kinds.includes('fight') || regs.length <= f.keep) return; asked = elapsed + f.every;
      const best = beside(regs.filter(r => root.__BATTLE_PLAN_V1__?.spare(r) !== false), enemy, f.reach, f.close, f.far); if (best) send(best.reg, best.h, 'fight');
      return;
    }
    if (elapsed < cfg.after || state !== 'DEFEND' || kinds.filter(k => k === 'post').length >= cfg.most || regs.length <= cfg.keep || nearest(enemy, home) < cfg.alarm) return;
    const goal = aiFrenchTC(), h = goal && roadHouse(home, goal, enemy); if (!h) return;
    send(regs.sort((a, b) => dist(centroid(fit(a)), h) - dist(centroid(fit(b)), h))[0], h, 'post');
  }
  const baseOrder = aiMilitaryOrder;
  aiMilitaryOrder = function aiMilitaryOrderWithOutposts(...args) {
    if (off()) { for (const reg of [...posts.keys()]) if (posts.has(reg)) release(reg); return baseOrder(...args); }
    const r = baseOrder(...args); plan(); return r;
  };
  root.NRTS?.events?.on?.('game:reset', () => { posts.clear(); left.clear(); lastState = null; asked = 0; stats.outposts = stats.fights = stats.rearguards = stats.released = 0; });

  const api = Object.freeze({ version: '1.0', config: cfg, posts: () => [...posts].map(([reg, p]) => ({ reg, ...p })), stats: () => ({ ...stats }) });
  root.__OUTPOSTS_V1__ = api;
  root.NRTS?.subsystems?.register?.('outposts-v1', api, { phase: 'ai', legacyBridge: false, responsibility: 'British regiments holding village houses: outposts and rearguards' });
})(window);
