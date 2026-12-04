// The computer's commander. The foot forms one line out of musket range and
// then goes in together, keeping a reserve back; a battalion threatened by
// horse forms square; the guns close to range; the horse first rides out to
// a flank and charges a broken, busy or gun target from there.
import { KINDS, orderAttack, orderCharge, orderMove, setFormation, dist } from './sim.mjs';
import { WORLD } from './world.mjs';

export function think(game, side, dt) {
  game.ai = game.ai || {};
  // Attacking or defending (the scenario says who attacks); over a river the
  // attack goes straight for the crossings.
  const defend = game.attacker && game.attacker !== side;
  const ai = game.ai[side] = game.ai[side] || { clock: 2.5, phase: defend || game.world.river ? 'attack' : 'form' };
  ai.clock -= dt;
  if (ai.clock > 0) return;
  ai.clock = 1.0;
  const dir = side === 'br' ? 1 : -1;           // +1: comes from the north (y grows towards the foe)
  const face = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  const own = game.regs.filter(r => r.side === side && !r.routing);
  const foes = game.regs.filter(r => r.side !== side);
  if (!foes.length) return;
  const steady = foes.filter(r => !r.routing);
  const nearest = (reg, list) => list.reduce((b, e) => (!b || dist(reg, e) < dist(reg, b) ? e : b), null);
  const foot = own.filter(r => r.kind === 'inf'), foeFoot = steady.filter(r => r.kind === 'inf');
  const front = foeFoot.length ? foeFoot.reduce((m, r) => dir > 0 ? Math.min(m, r.y) : Math.max(m, r.y), dir > 0 ? Infinity : -Infinity) : null;
  const line = foot.filter(r => !r.reserve);

  // Horse coming: square. Gone: back into line.
  for (const r of foot) {
    const horse = steady.filter(e => e.kind === 'cav' && dist(r, e) < (e.charging && e.target === r ? 150 : 90));
    if (horse.length && r.formation !== 'square') { r.beforeSquare = r.formation; setFormation(r, 'square'); }
    else if (!horse.length && r.formation === 'square' && !steady.some(e => e.kind === 'cav' && dist(r, e) < 170)) setFormation(r, r.beforeSquare || 'line');
  }

  // First one line out of musket range, then in together.
  if (ai.phase === 'form') {
    const ready = line.every(r => !r.dest && r.formedAt != null);
    if (front == null || game.time > 75 || (ready && line.length)) { ai.phase = 'attack'; ai.attackAt = game.time; }
    else for (const r of line) {
      if (r.dest || r.formedAt != null) continue;
      const y = front - dir * 140;
      if (Math.abs(r.y - y) < 4) { r.formedAt = game.time; continue; }
      orderMove(r, r.x, y, face);
    }
  }
  // The reserve waits behind until the line gives way somewhere (or time runs on).
  const shaken = line.some(r => r.morale < 35) || game.regs.some(r => r.side === side && r.routing) || line.length < foot.length - 1;
  if (!ai.reserveIn && (shaken || (ai.attackAt != null && game.time > ai.attackAt + 30))) ai.reserveIn = true;

  for (const reg of own) {
    if (defend) { holdGround(game, reg, foes, steady, nearest); continue; }
    if (reg.kind === 'inf') {
      if (reg.formation === 'square') { reg.target = null; reg.dest = null; continue; }
      if (reg.reserve && !ai.reserveIn) {
        if (front != null && !reg.dest && Math.abs(reg.y - (front - dir * 230)) > 6) orderMove(reg, reg.x, front - dir * 230, face);
        continue;
      }
      if (ai.phase === 'form' && !reg.reserve) continue;
      // The reserve goes for the weakest foe; the line for the nearest.
      const t = reg.reserve ? (foeFoot.slice().sort((a, b) => a.morale - b.morale)[0] || nearest(reg, steady)) : nearest(reg, steady.length ? steady : foes);
      if (!t) continue;
      // A shaken battalion holds its ground instead of walking into the fire.
      if (reg.morale < 40 && dist(reg, t) < KINDS.inf.range * 1.3) { reg.target = null; reg.dest = null; continue; }
      if (reg.target !== t) orderAttack(reg, t);
    } else if (reg.kind === 'gun') {
      const t = nearest(reg, steady.length ? steady : foes);
      if (!t) continue;
      if (dist(reg, t) > KINDS.gun.range * 0.9) {
        const a = Math.atan2(t.y - reg.y, t.x - reg.x), d = dist(reg, t) - KINDS.gun.range * 0.75;
        if (!reg.dest) orderMove(reg, reg.x + Math.cos(a) * d, reg.y + Math.sin(a) * d, a);
      }
    } else if (reg.kind === 'cav') {
      if (reg.charging) continue;
      // Back behind its own lines to recover (as far as its losses let it).
      const ceiling = 100 * (0.4 + 0.6 * reg.units.length / Math.max(1, reg.start));
      if (reg.morale < Math.min(55, ceiling - 8)) {
        const home = dir > 0 ? 70 : WORLD.h - 70;
        if (!reg.dest) orderMove(reg, reg.x, home);
        continue;
      }
      // Prey: a foe in flight, a battalion locked in a firefight (not in square), or guns.
      const prey = foes.filter(e => dist(reg, e) < 340 && e.formation !== 'square' &&
        (e.routing || e.kind === 'gun' || e.morale < 60 || (e.state !== 'ready' && e.kind === 'inf')));
      let t = nearest(reg, prey);
      const footLeft = own.some(r => r.kind === 'inf');
      if (!t && (!footLeft || game.time > 150)) t = nearest(reg, steady.filter(e => e.formation !== 'square')) || nearest(reg, steady.length ? steady : foes);
      if (t && game.time > 20) { orderCharge(reg, t, game); continue; }
      // Meanwhile out to the flank, beyond the end of the foe's line.
      if (foeFoot.length && !reg.dest) {
        const xs = foeFoot.map(r => r.x), side2 = reg.x < WORLD.w / 2 ? -1 : 1;
        const x = Math.max(30, Math.min(WORLD.w - 30, side2 < 0 ? Math.min(...xs) - 80 : Math.max(...xs) + 80));
        const y = front != null ? front - dir * 90 : reg.y;
        if (Math.hypot(reg.x - x, reg.y - y) > 20) orderMove(reg, x, y, face);
      }
    }
  }
}

// The defender stands where it was put: the foot and the guns fire at whatever
// comes into reach (they do that of themselves), a battalion threatened by
// horse is in square already, and the horse rides at a broken, busy or
// gun target that comes near.
function holdGround(game, reg, foes, steady, nearest) {
  if (reg.kind !== 'cav' || reg.charging) return;
  const ceiling = 100 * (0.4 + 0.6 * reg.units.length / Math.max(1, reg.start));
  if (reg.morale < Math.min(55, ceiling - 8)) return;
  const prey = foes.filter(e => dist(reg, e) < 230 && e.formation !== 'square' &&
    (e.routing || e.kind === 'gun' || e.morale < 60 || (e.state !== 'ready' && e.kind === 'inf')));
  const t = nearest(reg, prey);
  if (t) orderCharge(reg, t, game);
  else if (!reg.dest && reg.home && dist(reg, reg.home) > 25) orderMove(reg, reg.home.x, reg.home.y, reg.home.facing);
}
