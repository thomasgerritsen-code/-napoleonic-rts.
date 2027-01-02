'use strict';
// ---------- v0.5 navigation / collision ----------
const NAV_CELL = 52;
const navBuckets = new Map();
const navColumns = new Map();
let navStats = { buckets: 0, overlapCorrections: 0 };
// Which rebuild a man was put in a bucket by, and that bucket's cell (the
// overlap pass reads these to know whom another man's neighbours held).
let navRebuilds = 0;

function navKey(x, y) {
  return `${Math.floor(x / NAV_CELL)},${Math.floor(y / NAV_CELL)}`;
}

function rebuildSpatialHash() {
  navBuckets.clear();
  navColumns.clear();
  navRebuilds++;
  for (const u of units) {
    if (u.dead) continue;
    const cx = Math.floor(u.x / NAV_CELL), cy = Math.floor(u.y / NAV_CELL);
    u.navCx = cx; u.navCy = cy; u.navRebuild = navRebuilds;
    let column = navColumns.get(cx);
    if (!column) { column = new Map(); navColumns.set(cx, column); }
    let bucket = column.get(cy);
    if (!bucket) { bucket = []; column.set(cy, bucket); navBuckets.set(`${cx},${cy}`, bucket); }
    bucket.push(u);
  }
  navStats.buckets = navBuckets.size;
  navStats.overlapCorrections = 0;
}

function nearbyNavUnits(u) {
  return nearbyNavUnitsInto(u, []);
}

// The same neighbours in the same order, written into an array the caller
// keeps and reuses: the hot loops ask this for every man every step.
function nearbyNavUnitsInto(u, result) {
  result.length = 0;
  const cx = Math.floor(u.x / NAV_CELL), cy = Math.floor(u.y / NAV_CELL);
  for (let ox = -1; ox <= 1; ox++) {
    const column = navColumns.get(cx + ox);
    if (!column) continue;
    for (let oy = -1; oy <= 1; oy++) {
      const bucket = column.get(cy + oy);
      if (bucket) for (let i = 0; i < bucket.length; i++) result.push(bucket[i]);
    }
  }
  return result;
}
const NAV_WIDEST = Math.max(...Object.values(TYPES).map(t => t.radius));
// Open map: within these last steps to his place a man goes in rather than round.
const NAV_CLOSE_IN = window.NRTS_CONFIG?.troopPhysics ? 45 : 0;

function navigationVector(u, tx, ty) {
  let dx = tx - u.x, dy = ty - u.y;
  const d = Math.hypot(dx, dy) || 1;
  let vx = dx / d, vy = dy / d;

  // Local separation: prevents large groups from collapsing into a single point.
  let sx = 0, sy = 0, taken = false; const ownRadius = TYPES[u.type].radius;
  // The same neighbours in the same order as nearbyNavUnitsInto. Most stand too far off to matter, whatever
  // they are: that is seen from the place alone.
  const ux = u.x, uy = u.y, ownReg = u.regimentId, ownReach = (ownRadius + NAV_WIDEST + 2) * 1.35 + .01, farReach = ownRadius + NAV_WIDEST + 72.01;
  const ncx = Math.floor(ux / NAV_CELL), ncy = Math.floor(uy / NAV_CELL);
  for (let cx = ncx - 1; cx <= ncx + 1; cx++) { const column = navColumns.get(cx); if (column) for (let cy = ncy - 1; cy <= ncy + 1; cy++) { const bucket = column.get(cy); if (bucket) for (let k = 0; k < bucket.length; k++) {
    const other = bucket[k], ox = ux - other.x, oy = uy - other.y;
    if (ox >= farReach || ox <= -farReach || oy >= farReach || oy <= -farReach || other === u || other.dead) continue;
    const own = ownReg && ownReg === other.regimentId;
    if (own && (ox >= ownReach || ox <= -ownReach || oy >= ownReach || oy <= -ownReach)) continue;
    const desired = ownRadius + TYPES[other.type].radius + (own ? 2 : 7);
    // Too far off to matter below: a comrade beyond the push, another man beyond the look ahead.
    const reach = own ? desired * 1.35 : desired + 65;
    if (ox >= reach || ox <= -reach || oy >= reach || oy <= -reach) continue;
    const od = Math.hypot(ox, oy);
    // Pick a shared right-hand convention BEFORE a head-on encounter. Pure
    // radial repulsion has no lateral solution on the centreline: both men stop,
    // then repeated collision impulses push them backwards into the same spot.
    if(u.side===other.side&&(!u.regimentId||u.regimentId!==other.regimentId)){
      // Another man stands on his place, and stays: beside him is near enough.
      if(NAV_CLOSE_IN&&d<desired+3&&Math.hypot(other.x-tx,other.y-ty)<12&&Math.hypot((other.targetX??other.x)-other.x,(other.targetY??other.y)-other.y)<5)taken=true;
      const oxTarget=(other.targetX??other.x)-other.x,oyTarget=(other.targetY??other.y)-other.y;
      const remaining=Math.hypot(oxTarget,oyTarget),otherSpeed=remaining>5?TYPES[other.type].speed:0;
      const rvx=(remaining?oxTarget/remaining:0)*otherSpeed-vx*TYPES[u.type].speed;
      const rvy=(remaining?oyTarget/remaining:0)*otherSpeed-vy*TYPES[u.type].speed;
      const rx=-ox,ry=-oy,relativeSpeed2=rvx*rvx+rvy*rvy;
      const time=relativeSpeed2>1?Math.max(0,Math.min(1.1,-(rx*rvx+ry*rvy)/relativeSpeed2)):0;
      const closest=Math.hypot(rx+rvx*time,ry+rvy*time),ahead=rx*vx+ry*vy;
      if(ahead>-desired*.3&&closest<desired+5&&od<desired+65){
        const weight=Math.min(1,(desired+5-closest)/(desired+5))*Math.min(1,(desired+65-od)/35);
        sx+=-vy*weight*1.65;sy+=vx*weight*1.65;
        continue;
      }
    }
    if (od > 0.01 && od < desired * 1.35) {
      const weight = (desired * 1.35 - od) / (desired * 1.35);
      sx += ox / od * weight;
      sy += oy / od * weight;
    }
  } } }

  // Separation may slow a man or send him sideways, but must not reverse his
  // intended walk every frame when several friendly neighbours are close.
  const backwards=sx*vx+sy*vy;
  if(backwards<-.65){sx-=vx*(backwards+.65);sy-=vy*(backwards+.65);}

  // The way round must not outweigh the way in, or he circles his own place for ever.
  if (d < NAV_CLOSE_IN && u.type !== 'artillery') {
    const push = Math.hypot(sx, sy), most = .3 + .9 * d / NAV_CLOSE_IN;
    if (push > most) { sx *= most / push; sy *= most / push; }
  }

  // Steer around completed buildings instead of walking through them.
  let ax = 0, ay = 0;
  // A cornfield is walked through.
  const girth = TYPES[u.type].radius;
  for (const b of window.__BUILDINGS_AROUND_V1__?.(u.x, u.y, girth + 48) || buildings) {
    if (b.dead || b.type === 'farm') continue;
    const halfW = b.w / 2 + girth + 12;
    const halfH = b.h / 2 + girth + 12;
    const bx = u.x - b.x, by = u.y - b.y;
    if (Math.abs(bx) < halfW + 35 && Math.abs(by) < halfH + 35) {
      const nx = Math.max(-1, Math.min(1, bx / halfW));
      const ny = Math.max(-1, Math.min(1, by / halfH));
      const strength = 1 - Math.min(1, Math.max(Math.abs(bx) / (halfW + 35), Math.abs(by) / (halfH + 35)));
      ax += nx * strength;
      ay += ny * strength;
    }
  }

  vx += sx * 0.78 + ax * 1.25;
  vy += sy * 0.78 + ay * 1.25;
  const len = Math.hypot(vx, vy) || 1;
  return { x: vx / len, y: vy / len, distance: d, taken };
}

// So near his place and yet no nearer for three seconds: the others stand too close
// there. He stays where he is and tries again a while later.
const navCrowded = new WeakMap();
function crowdedOut(u, tx, ty, d, taken) {
  let c = navCrowded.get(u);
  if (!c || Math.abs(c.x - tx) + Math.abs(c.y - ty) > 6 || elapsed < c.at) navCrowded.set(u, c = { x: tx, y: ty, best: d, at: elapsed });
  if (d < c.best - 1.5) { c.best = d; c.at = elapsed; }
  if (taken && elapsed - c.at <= 3) c.at = elapsed - 3.01;      // no need to find out
  const waited = elapsed - c.at;
  if (waited > 12) { c.best = d; c.at = elapsed; }
  return waited > 3;
}

// Replaces the v0.4 straight-line mover with local steering.
moveToward = function moveTowardV05(u, tx, ty, dt, speed = TYPES[u.type].speed) {
  const nav = navigationVector(u, tx, ty);
  if (nav.distance <= (NAV_CLOSE_IN && u.type === 'infantry' ? 2.9 : 2) || (u.type !== 'artillery' && nav.taken && u.type === 'worker') || (nav.distance < NAV_CLOSE_IN && u.type !== 'worker' && u.type !== 'artillery' && crowdedOut(u, tx, ty, nav.distance, nav.taken))) return true;
  const step = Math.min(nav.distance, speed * dt);
  u.x += nav.x * step;
  u.y += nav.y * step;
  if (!u.regimentId || u.routing) u.facing = Math.atan2(nav.y, nav.x);
  return nav.distance <= 4;
};

function resolveUnitOverlaps() {
  const visited = new Set();
  for (const u of units) {
    if (u.dead) continue;
    for (const other of nearbyNavUnits(u)) {
      if (other.dead || other === u) continue;
      const pair = u.id < other.id ? `${u.id}:${other.id}` : `${other.id}:${u.id}`;
      if (visited.has(pair)) continue;
      visited.add(pair);

      let dx = other.x - u.x, dy = other.y - u.y;
      let d = Math.hypot(dx, dy);
      const minD = TYPES[u.type].radius + TYPES[other.type].radius + 1.5;
      if (d >= minD) continue;
      if (d < 0.001) { dx = 1; dy = 0; d = 1; }
      const sameRegiment = u.regimentId && u.regimentId === other.regimentId;
      const correction = (minD - d) * (sameRegiment ? 0.18 : 0.42);
      const nx = dx / d, ny = dy / d;
      u.x -= nx * correction;
      u.y -= ny * correction;
      other.x += nx * correction;
      other.y += ny * correction;
      navStats.overlapCorrections++;
    }
  }
}
