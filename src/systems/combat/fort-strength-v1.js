'use strict';
// ---------- Fort strength v1 (open map only, NRTS_CONFIG.fieldworks.strength) ----------
// A fort grows with the means at hand, as the separate towers do
// (watchtower-v1): stakes make way for stone, a stone wall gets a sloping foot
// and a second skin, a wall tower more loopholes. It holds and fires on while
// the work goes on. A piece shot to ruins has to begin again.
(function installFortStrengthV1(root) {
  const all = root.NRTS_CONFIG?.fieldworks, cfg = all?.strength;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installFortStrengthV1(root), { once: true }); return; }
  const F = root.__FIELDWORKS_V1__;
  if (!F || root.__FORT_STRENGTH_V1__) return;
  const stats = { started: 0, done: 0 }, say = text => { statusEl.textContent = text; };
  const busy = new Set();
  // What the next step of this piece is, if any.
  const next = s => s.palisade ? cfg.stone : (s.type === 'forttower' ? cfg.tower : s.type === 'fieldwall' ? cfg.wall : [])[(s.level || 1) + 1] || null;
  const mine = () => F.works().filter(s => s.side === 'france' && (s.type === 'fieldwall' || s.type === 'forttower') && !s.ruin);
  const turn = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
  const touch = (a, b) => F.ends(a).some(p => F.ends(b).some(q => Math.hypot(p.x - q.x, p.y - q.y) < 12));

  // One tap: that tower, or the whole straight stretch of wall. Dragged: all along it.
  function chosen(a, b) {
    const list = mine(), near = (x, y) => { let s = null, bd = cfg.reach; for (const q of list) { const d = F.distanceTo(q, x, y) - (q.type === 'forttower' ? 8 : 0); if (d < bd) { bd = d; s = q; } } return s; };
    const d = Math.hypot(b.x - a.x, b.y - a.y), out = new Set();
    if (d >= 14) { const n = Math.ceil(d / 12); for (let i = 0; i <= n; i++) { const s = near(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n); if (s) out.add(s); } return [...out]; }
    const first = near(b.x, b.y); if (!first) return [];
    out.add(first);
    if (first.type === 'fieldwall') for (const s of out) for (const q of list) if (q.type === 'fieldwall' && turn(q.angle, first.angle) < 0.2 && touch(s, q)) out.add(q);
    return [...out];
  }
  function plan(a, b) {
    const picked = chosen(a, b), able = picked.filter(s => s.complete && !s.upgrade && next(s)), cost = {};
    for (const s of able) for (const [k, v] of Object.entries(next(s).cost)) cost[k] = (cost[k] || 0) + v;
    const problem = !picked.length ? 'wijs een muur of muurtoren aan' : !able.length ? picked.some(s => s.upgrade) ? 'hier wordt al versterkt' : picked.some(s => !s.complete) ? 'eerst afbouwen' : 'dit is al zo sterk als het kan'
      : canAfford('france', cost) ? null : `niet genoeg grondstoffen, ${F.costText(cost)} nodig`;
    const pieces = able.map(s => ({ x: s.x, y: s.y, angle: s.angle, length: s.length, depth: s.type === 'forttower' ? s.length : undefined }));
    return { pieces, of: able, cost, problem, name: able.length === 1 ? next(able[0]).label : `Versterken ${able.length} ×` };
  }
  function strengthen(a, b = a) {
    if (F.online() || gameOver) return 0;
    const p = plan(a, b); if (p.problem) { say(`Versterken kan niet: ${p.problem}.`); return 0; }
    pay('france', p.cost);
    for (const s of p.of) { s.upgrade = 1e-6; busy.add(s); }
    stats.started += p.of.length; updateHud(true); say(`${p.name} (${F.costText(p.cost)}): gereed over ${Math.max(...p.of.map(s => next(s).seconds))} s.`);
    return p.of.length;
  }
  function finish(s) {
    const to = next(s); s.upgrade = 0;
    // The share of damage stays: this is no free repair.
    s.hp = Math.min(to.hp, s.hp / s.maxHp * to.hp); s.maxHp = to.hp;
    if (s.palisade) s.palisade = false; else s.level = (s.level || 1) + 1;
    stats.done++; return to;
  }
  const baseBuildings = updateBuildings;
  updateBuildings = function updateBuildingsStrengthening(dt) {
    baseBuildings(dt); if (!busy.size) return;
    let last = null; const there = new Set(F.works());
    for (const s of busy) {
      if (!there.has(s) || s.ruin) { s.upgrade = 0; busy.delete(s); continue; }
      s.upgrade += dt / next(s).seconds;
      if (s.upgrade >= 1) { busy.delete(s); last = finish(s); }
    }
    if (last) say(`${last.label} gereed.`);
  };
  root.NRTS?.events?.on?.('game:reset', () => busy.clear());

  F.addTool('strengthen', { action: 'fort-strengthen', html: `Versterken<br><small>vanaf ${F.costText(cfg.stone.cost)}</small>`, cost: cfg.stone.cost, able: () => mine().some(s => s.complete && !s.upgrade && next(s)), plan, place: (a, b) => { strengthen(a, b); return false; },
    title: 'Palissade wordt steen, steen wordt een zware muur, een muurtoren krijgt meer schutters. Alles blijft intussen staan en schieten.',
    hint: 'Tik op een muurtoren of recht stuk muur, of sleep erlangs', intro: 'Tik op een muurtoren of een recht stuk muur, of sleep erlangs: elk stuk gaat een stap omhoog.' });
  const api = Object.freeze({ version: '1.0', config: cfg, plan, strengthen, next, levelOf: s => s.type === 'forttower' ? cfg.tower[s.level || 1] : cfg.wall[s.level || 1], stats: () => ({ ...stats, busy: busy.size }) });
  root.__FORT_STRENGTH_V1__ = api;
  root.NRTS?.subsystems?.register?.('fort-strength-v1', api, { phase: 'combat', legacyBridge: false, responsibility: 'strengthening palisades, walls and wall towers in steps' });
})(window);
