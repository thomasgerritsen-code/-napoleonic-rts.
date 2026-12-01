// The computer's commander: the line goes forward to musket range and fires,
// the guns find a target, the horse waits for a broken or busy foe to charge.
import { KINDS, orderAttack, orderCharge, orderMove, dist } from './sim.mjs';
import { WORLD } from './world.mjs';

export function think(game, side, dt) {
  game.aiClock -= dt;
  if (game.aiClock > 0) return;
  game.aiClock = 1.2;
  const own = game.regs.filter(r => r.side === side && !r.routing);
  const foes = game.regs.filter(r => r.side !== side);
  if (!foes.length) return;
  const steady = foes.filter(r => !r.routing);
  const nearest = (reg, list) => list.reduce((b, e) => (!b || dist(reg, e) < dist(reg, b) ? e : b), null);
  // First the foot forms one line out of musket range, then it goes in together.
  const foot = own.filter(r => r.kind === 'inf'), foeFoot = steady.filter(r => r.kind === 'inf');
  if (!game.aiPhase) game.aiPhase = 'form';
  if (game.aiPhase === 'form') {
    const front = foeFoot.length ? foeFoot.reduce((m, r) => side === 'br' ? Math.min(m, r.y) : Math.max(m, r.y), side === 'br' ? Infinity : -Infinity) : null;
    const ready = foot.every(r => !r.dest && r.formedAt != null);
    if (front == null || game.time > 75 || (ready && foot.length)) game.aiPhase = 'attack';
    else for (const r of foot) {
      if (r.formedAt != null || r.dest) { if (!r.dest && r.formedAt == null) r.formedAt = game.time; continue; }
      const y = front + (side === 'br' ? -140 : 140);
      if (Math.abs(r.y - y) < 4) { r.formedAt = game.time; continue; }
      orderMove(r, r.x, y, side === 'br' ? Math.PI / 2 : -Math.PI / 2);
    }
  }
  for (const reg of own) {
    if (reg.kind === 'inf') {
      if (game.aiPhase === 'form') continue;
      const t = nearest(reg, steady.length ? steady : foes);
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
        const home = side === 'br' ? 70 : WORLD.h - 70;
        if (!reg.dest) orderMove(reg, reg.x, home);
        continue;
      }
      // Prey: a foe in flight, a battalion locked in a firefight, or guns.
      const prey = foes.filter(e => dist(reg, e) < 340 && (e.routing || e.kind === 'gun' || e.morale < 60 || (e.state !== 'ready' && e.kind === 'inf')));
      let t = nearest(reg, prey);
      // With its own foot gone (or after a long wait) the horse goes in at whatever is nearest.
      const footLeft = own.some(r => r.kind === 'inf');
      if (!t && (!footLeft || game.time > 150)) t = nearest(reg, steady.length ? steady : foes);
      if (t && game.time > 20) orderCharge(reg, t);
    }
  }
}
