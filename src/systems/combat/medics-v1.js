'use strict';
// Wounded, stretcher-bearers and the field hospital (open map only,
// NRTS_CONFIG.medics). Of the men who fall, a share is wounded rather than
// killed: they lie where they fell. A field hospital (an ambulance, after
// Larrey) sends out its stretcher teams - two bearers and a stretcher - to bring
// in the wounded of its own side, nearest first. At the hospital they mend, and
// once well they march back to the regiment they came from (when it still
// stands and has room), else to the nearest of their own kind that has room, or
// wait free near the hospital. With nobody left lying a team visits the wounded
// of resting regiments (field-care-v1). Wounded nobody fetches
// bleed to death after a while. The bearers do not fight and are not shot at.
(function installMedicsV1(root) {
  const cfg = root.NRTS_CONFIG?.medics;
  if (!cfg) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => installMedicsV1(root), { once: true }); return; }
  if (root.__MEDICS_V1__ || typeof BUILDINGS === 'undefined' || typeof applyDamage !== 'function') return;
  BUILDINGS.hospital = { w: cfg.hospital.w, h: cfg.hospital.h, hp: cfg.hospital.hp, label: 'Veldhospitaal', cost: { ...cfg.hospital.cost } };
  const stats = { wounded: 0, fetched: 0, healed: 0, rejoined: 0, bledOut: 0, aiBuilt: 0, rounds: 0, elsewhere: 0 };
  // Each wounded man: { id, u (the fallen unit), x, y, side, type, troop, regId, at, state:
  //   'lying' | 'carried' | 'healing' | 'healed' | 'dead', team, until, healedAs }
  const wounded = [], byId = new Map();
  // Kept in a saved battle (saved-game-v1).
  (root.__SAVED_PARTS__ ||= []).push(['wounded', () => 1, () => { byId.clear(); for (const w of wounded) byId.set(w.id, w); }]);
  const hospitals = side => buildings.filter(b => !b.dead && b.type === 'hospital' && b.complete && (!side || b.side === side));
  const costText = goodsText;

  // ---- falling: killed or wounded ----
  const baseDamage = applyDamage;
  applyDamage = function applyDamageWithWounded(victim, damage, shock) {
    const alive = victim && victim.kind === 'unit' && !victim.dead;
    const r = baseDamage.apply(this, arguments);
    if (alive && victim.dead && cfg.types.includes(victim.type) && Math.random() < cfg.woundedShare) wound(victim);
    return r;
  };
  function wound(u) {
    if(byId.has(u.id))return byId.get(u.id);
    const w = { id: u.id, u, x: u.x, y: u.y, side: u.side, type: u.type, troop: u.troop || null, regId: u.regimentId || null,
      at: elapsed, state: 'lying', team: null, until: 0 };
    wounded.push(w); byId.set(u.id, w); stats.wounded++;
    return w;
  }

  // ---- stretcher teams ----
  function teamsOf(h) {
    if (!h.medTeams) h.medTeams = Array.from({ length: cfg.teams }, (_, i) => ({ id: h.id * 10 + i, x: h.x, y: h.y + h.h / 2 + 18, state: 'idle', target: null, facing: 0, moving: false }));
    return h.medTeams;
  }
  function route(a,b){
    const goals=[];
    if(segmentCrossesBlockedWaterV067(a.x,a.y,b.x,b.y)){
      const c=nearestCrossingV067(a.x,a.y,b.x,b.y,'infantry'),side=bankSideV067(a.x,a.y)>=0?1:-1;
      goals.push(crossingPointV068(c,side*(c.length/2+35),0),crossingPointV068(c,0,0),crossingPointV068(c,-side*(c.length/2+35),0));
    }
    goals.push(b);const path=[];let previous=a;
    for(const goal of goals){
      const local=root.__STUCK_RECOVERY_V2__.localWaypoint(previous,goal);
      for(const p of [...local.waypoints,local.target]){
        if(waterAtV067(p.x,p.y)||segmentCrossesBlockedWaterV067(previous.x,previous.y,p.x,p.y)||root.__STUCK_RECOVERY_V2__.segmentBlocked(previous,p))return null;
        if(Math.hypot(p.x-previous.x,p.y-previous.y)>.1){path.push({x:p.x,y:p.y});previous=p;}
      }
    }
    return path;
  }
  function step(t, tx, ty, dt, pace) {
    if(!t.route||Math.hypot(tx-t.route.tx,ty-t.route.ty)>3){
      if(t.retryAt>elapsed){t.moving=false;return false;}
      const path=route(t,{x:tx,y:ty});t.retryAt=elapsed+2;
      if(!path){t.moving=false;return false;}t.route={tx,ty,path,index:0};
    }
    const p=t.route.path[t.route.index]||{x:tx,y:ty};
    const dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy), s = (pace || (t.state === 'carry' ? cfg.carrySpeed : cfg.teamSpeed)) * dt;
    t.moving = d > 1; if (d > 0.01) t.facing = Math.atan2(dy, dx);
    const scale=Math.min(1,s/(d||1)),next={x:t.x+dx*scale,y:t.y+dy*scale};
    if(waterAtV067(next.x,next.y)||segmentCrossesBlockedWaterV067(t.x,t.y,next.x,next.y)||root.__STUCK_RECOVERY_V2__.segmentBlocked(t,next)){t.route=null;t.moving=false;return false;}
    t.x=next.x;t.y=next.y;
    if(d<=s){t.route.index++;if(t.route.index>=t.route.path.length){t.route=null;return true;}}
    return false;
  }
  function pick(h) {
    let best = null, score = Infinity;
    for (const w of wounded) {
      if (w.state !== 'lying' || w.team || w.side !== h.side) continue;
      const d = Math.hypot(w.x - h.x, w.y - h.y);
      if(d>=cfg.reach)continue;
      const remaining=cfg.bleedOutSeconds-(elapsed-w.at);
      if(remaining<d/cfg.teamSpeed+1)continue;
      const urgency=remaining+d/cfg.teamSpeed*.4;
      if(urgency<score){
        const start={x:h.x,y:h.y+h.h/2+18},path=route(start,w);
        if(path){let length=0,p=start;for(const q of path){length+=Math.hypot(q.x-p.x,q.y-p.y);p=q;}
          if(remaining>length/cfg.teamSpeed+1){const actual=remaining+length/cfg.teamSpeed*.4;if(actual<score){best=w;score=actual;}}
        }
      }
    }
    return best;
  }
  // ---- rounds: dressing the wounds of men who can still stand ----
  function startRound(t, h) {
    t.nextRoundAt = elapsed + 1.5;
    const u = root.__FIELD_CARE_V1__?.needy(h, t); if (!u) return false;
    t.visit = u; t.state = 'round'; t.tending = false; t.route = null; t.retryAt = 0; stats.rounds++;
    return true;
  }
  function round(t, h, dt) {
    const done = () => { t.state = 'idle'; t.visit = null; t.tending = false; t.route = null; };
    if (elapsed >= (t.nextPickAt || 0)) { t.nextPickAt = elapsed + .75; const w = pick(h); if (w) { done(); w.team = t.id; t.target = w; t.state = 'out'; t.retryAt = 0; return; } }
    if (!root.__FIELD_CARE_V1__.restful(t.visit)) return done();
    if (!t.tending) { if (step(t, t.visit.x, t.visit.y + 16, dt)) t.tending = true; else if (!t.route) done(); return; }
    t.moving = false;
    if (!root.__FIELD_CARE_V1__.dress(t, h.side, dt)) done();
  }
  function updateTeams(h, dt) {
    const home = { x: h.x, y: h.y + h.h / 2 + 18 };
    for (const t of teamsOf(h)) {
      if (t.state === 'idle') {
        const w = elapsed >= (t.nextPickAt||0) ? pick(h) : null;
        if(elapsed >= (t.nextPickAt||0))t.nextPickAt=elapsed+.75;
        if (w) { w.team = t.id; t.target = w; t.state = 'out'; t.retryAt = 0; }
        else if (elapsed >= (t.nextRoundAt || 0) && startRound(t, h)) continue;
        else { const i = t.id % 10, wait = { x: home.x + (i % 2 ? 26 : -26), y: home.y + (i >> 1) * 20 }; step(t, wait.x, wait.y, dt); continue; }  // side by side before the tents
      }
      if (t.state === 'round') { round(t, h, dt); continue; }
      const w = t.target;
      if (t.state === 'out') {
        if (!w || w.state !== 'lying') { t.state = 'idle'; t.target = null; continue; }
        if (step(t, w.x, w.y, dt)) { w.state = 'carried'; t.state = 'carry'; stats.fetched++; }
      } else if (t.state === 'carry') {
        if (step(t, home.x, home.y, dt)) {
          w.state = 'healing'; w.until = elapsed + cfg.healSeconds; w.hospital = h.id; w.team = null;
          t.state = 'idle'; t.target = null;
        } else { w.x = t.x; w.y = t.y; }
      }
    }
  }
  // ---- mending and going back ----
  function regimentKind(reg) { const m = regimentMembers(reg).find(u => u.type === 'infantry'); return (m && m.troop) || ''; }
  // Men come back one by one; the player is told once for all of them, not for each.
  const back = { n: 0, names: new Set(), at: 0 };
  function tellBack() {
    if (!back.n || elapsed < back.at) return;
    const names = [...back.names].filter(Boolean), where = names.length === 1 ? ` naar ${names[0]}` : names.length ? ` naar ${names.length} regimenten` : '; zij wachten bij de tenten';
    if (typeof statusEl !== 'undefined') statusEl.textContent = `${back.n} man hersteld uit het veldhospitaal${names.length ? ', terug' : ''}${where}.`;
    back.n = 0; back.names.clear(); back.at = elapsed + 6;
  }
  function discharge(w, h) {
    // Back to his own regiment, if it still stands, is of his kind and has room.
    const max = root.NRTS_CONFIG?.regimentOrders?.maxInfantry || 36;
    const takes = reg => {
      if (!reg || reg.destroyed || reg.side !== w.side) return false; const m = regimentMembers(reg);
      if (w.type === 'officer') return officerCanLead(w.u, groupKindV06(reg)) && !m.some(q => q.type === 'officer');
      if (groupKindV06(reg) !== 'infantry') return false;
      return w.type === 'drummer' ? !m.some(q => q.type === 'drummer') : regimentKind(reg) === (w.troop || '') && m.filter(q => q.type === 'infantry').length < max;
    };
    const own = w.regId != null && typeof getRegiment === 'function' ? getRegiment(w.regId) : null;
    let reg = takes(own) ? own : null; const elsewhere = !reg;
    if (!reg) {
      // His own regiment is gone or full: the nearest of his kind with room takes him.
      let near = Infinity;
      for (const r of regiments) { if (!takes(r)) continue; const c = centroid(regimentMembers(r)), d = Math.hypot(c.x - h.x, c.y - h.y); if (d < near) { near = d; reg = r; } }
    }
    // The army is full: a man whose regiment has kept his place comes back all the same, a man without one waits.
    w.waiting = !reg && typeof populationUsed === 'function' && populationUsed(w.side) + (TYPES[w.type]?.pop || 1) > economies[w.side].popCap;
    if (w.waiting) { w.until = elapsed + 1; return false; }
    const exit=root.__UNIT_PLACEMENT__?.nearest({x:h.x,y:h.y+h.h/2+28},w.type,{reserved:true});
    if(!exit)return false;
    const u = createUnit(w.side, w.type, exit.x, exit.y);u.bandagedAt=elapsed;
    if (w.troop) root.__TROOPS_V1__?.applyTroop?.(u, w.troop);
    w.state = 'healed'; w.healedAs = u.id; stats.healed++; if (elsewhere && reg) stats.elsewhere++;
    h.healedMen = (h.healedMen || 0) + 1;
    if (reg) {
      const existing=regimentMembers(reg),c=centroid(existing);
      reg.memberIds.push(u.id); u.regimentId = reg.id; u.morale = Math.max(u.morale || 0, reg.morale || 70);
      if (w.type === 'infantry') reg.formedInfantryCount = existing.filter(m=>m.type==='infantry').length+1;
      if (w.type === 'officer') reg.officerId = u.id;
      if (w.type === 'drummer') reg.drummerId = u.id;
      // Joining one recovered man must not replace the whole regiment's order.
      u.targetX=c.x;u.targetY=c.y;
      stats.rejoined++;
    }
    if (w.side === 'france') { back.n++; back.names.add(reg?.name || ''); }
    return true;
  }

  const baseUpdateBuildings = updateBuildings;
  updateBuildings = function updateBuildingsWithMedics(dt) {
    const r = baseUpdateBuildings(dt);
    for (const h of hospitals()) updateTeams(h, dt);
    for (const w of wounded) {
      if (w.state === 'lying' && elapsed - w.at > cfg.bleedOutSeconds) { w.state = 'dead';w.team=null;stats.bledOut++; }
      else if (w.state === 'carried' || (w.state === 'lying' && w.team)) {
        // A team whose hospital fell: the man is put down where he is.
        const t = w.team != null && hospitals(w.side).flatMap(teamsOf).find(q => q.id === w.team);
        if (!t) { w.state = 'lying'; w.team = null; }
      } else if (w.state === 'healing') {
        const h = buildings.find(b => b.id === w.hospital && !b.dead);
        if (!h) {const old=buildings.find(b=>b.id===w.hospital);if(old){w.x=old.x;w.y=old.y+old.h/2+18;}w.state='lying';w.team=null;w.at=elapsed-cfg.bleedOutSeconds*.4;}
        else if (elapsed >= w.until) discharge(w, h);
      }
    }
    // Forget the long settled (the healed are units again; the dead are corpses).
    for (let i = wounded.length - 1; i >= 0; i--) if ((wounded[i].state === 'healed' || wounded[i].state === 'dead') && elapsed - wounded[i].at > cfg.bleedOutSeconds * 3) { byId.delete(wounded[i].id); wounded.splice(i, 1); }
    tellBack();
    aiHospital();
    return r;
  };

  // ---- building it ----
  function ensureButton() {
    if (typeof actionsEl === 'undefined' || actionsEl.querySelector('[data-action="build-hospital"]')) return;
    if (!actionsEl.querySelector('[data-action="build-farm"]')) return;   // the peasants' build menu
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.action = 'build-hospital';
    b.innerHTML = `Veldhospitaal<br><small>${costText(cfg.hospital.cost)}</small>`;
    b.title = 'Vier brancardteams halen gevallen mannen op en verbinden gewonden in rustende regimenten. Stuur een gehavend regiment hierheen om het volledig op te lappen.';
    const tower = actionsEl.querySelector('[data-action="build-tower"]') || actionsEl.querySelector('[data-action="build-farm"]');
    tower.after(b);
  }
  ensureButton();
  if (typeof renderDynamicActions === 'function') {
    const base = renderDynamicActions;
    renderDynamicActions = function renderDynamicActionsWithHospital(...args) { const r = base.apply(this, args); ensureButton(); return r; };
  }
  actionsEl?.addEventListener('click', e => {
    const btn = e.target.closest('button[data-action="build-hospital"]');
    if (!btn || btn.disabled) return;
    startBuild('hospital');
    if (buildMode === 'hospital') statusEl.textContent = `Plaats een veldhospitaal (${costText(cfg.hospital.cost)}): brancardiers halen de gewonden op.`;
  });
  // The British put theirs behind their town centre, away from the French.
  if (typeof findBuildLocation === 'function') {
    const base = findBuildLocation;
    findBuildLocation = function findBuildLocationWithHospital(side, type, index = 0) {
      if (type !== 'hospital') return base(side, type, index);
      const tc = livingBuildings(side).find(b => b.type === 'towncenter'); if (!tc) return null;
      const a = (sideDir(side) > 0 ? Math.PI : 0) + (index % 5 - 2) * 0.4, r = 170 + 30 * Math.floor(index / 5);
      const x = tc.x + Math.cos(a) * r, y = tc.y + Math.sin(a) * r;
      for (let ring = 0; ring <= 8; ring++) for (let k = 0; k < (ring ? 16 : 1); k++) {
        const px = x + Math.cos(k / 16 * Math.PI * 2) * ring * 24, py = y + Math.sin(k / 16 * Math.PI * 2) * ring * 24;
        if (validBuildingSpot('hospital', px, py)) return { x: px, y: py };
      }
      return { x, y };
    };
  }
  let aiCheckAt = 0;
  function aiHospital() {
    if (root.__NRTS_HUMAN_BRITAIN__ || gameOver || elapsed < cfg.aiAfter || elapsed < aiCheckAt) return;
    aiCheckAt = elapsed + 7;
    if (buildings.some(b => !b.dead && b.side === 'britain' && b.type === 'hospital')) return;
    if (economies.britain.wood < (cfg.hospital.cost.wood || 0) + 100 || economies.britain.food < (cfg.hospital.cost.food || 0) + 100) return;
    if (typeof aiBuild === 'function' && aiBuild('hospital')) stats.aiBuilt++;
  }
  if (typeof resetGame === 'function') {
    const base = resetGame;
    resetGame = function resetGameWithMedics(...args) { wounded.length = 0; byId.clear(); back.n = back.at = 0; back.names.clear(); return base(...args); };
  }

  root.__MEDICS_V1__ = Object.freeze({ version: '1.0', config: cfg, wounded: () => wounded, isWounded: id => byId.has(id), byId: id => byId.get(id) || null,
    teams: () => hospitals().flatMap(h => teamsOf(h).map(t => ({ ...t, side: h.side, hospital: h.id }))), hospitals, wound, step,
    stats: () => ({ ...stats, lying: wounded.filter(w => w.state === 'lying').length, carried: wounded.filter(w => w.state === 'carried').length,
      healing: wounded.filter(w => w.state === 'healing').length }) });
})(window);
