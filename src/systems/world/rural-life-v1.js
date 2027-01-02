'use strict';
// Life on the land (open map, iso view): flocks and herds on the pastures with
// their herdsmen, hay and harvest folk on the fields, and what goes with them:
// a sheepfold, a trough, a hay cart, stooks, a scarecrow, crosses by the road.
// Drawing only. It runs on the clock of the view, not in the simulation: nobody
// can command, shoot at or bump into them, and a battle goes the same with or
// without. They do look out for themselves: cattle drift away from troops, and
// the people run home at the sight of them and come back when it is quiet.
(function installRuralLife(root) {
  let land = root.__PASTURES__;
  if (root.__RURAL_LIFE_V1__ || !land || !root.NRTS_CONFIG?.wildlife) return;
  const SHY = 110, FIRE = 260, CALM = 45, LOOK = 0.5;            // px at which troops and gunfire scare; s until they come back
  const WALK = { cow: 9, sheep: 11, man: 24 }, HURRY = { cow: 34, sheep: 44, man: 62 };
  const groups = [], items = [], stats = { frights: 0 };
  let last = 0, lookAt = 0, built = false, seed = 1809;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const beast = a => a.kind.startsWith('cow') ? 'cow' : a.kind.startsWith('sheep') ? 'sheep' : 'man';

  function place(g) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * g.r;
    return { x: g.x + Math.cos(a) * d, y: g.y + Math.sin(a) * d };
  }
  function add(g, kind, p, extra) {
    const a = { id: groups.length * 40 + g.animals.length, kind, x: p.x, y: p.y, hx: p.x, hy: p.y, tx: p.x, ty: p.y,
      facing: rnd() * Math.PI * 2, state: 'graze', until: rnd() * 9, away: false, ...extra };
    // Everyone his own pace and his own hour for going home (0 early, 1 late).
    a.pace = .82 + (a.id * 37 % 41) / 100; a.late = (a.id * 53 % 97) / 97;
    g.animals.push(a); return a;
  }
  // The nearest house door: where the people of a field or flock run to.
  function home(x, y) {
    const houses = (root.VILLAGE_SCENERY_V4 || root.__VILLAGE_SCENERY_V4_DATA__ || []).flatMap(v => v.houses || []);
    let best = null, bd = Infinity;
    const isle = root.__SEA_V1__?.islandAt;
    // Nobody runs home over the water.
    for (const h of houses) { if (isle && isle(h.x, h.y) !== isle(x, y)) continue; const d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; best = h; } }
    return best && { x: best.x, y: best.y + (best.h || 30) * 0.8 };
  }
  function build() {
    land = root.__PASTURES__;      // of this map: its own land comes in after this script (battle-maps.js)
    built = true; groups.length = items.length = 0; town.sign = null; seed = 1809;
    land.pastures.forEach(([x, y, wide], n) => {
      const sea = root.__SEA_V1__, r = sea ? Math.min(wide, sea.inland(x, y)) : wide;      // on an island the flock keeps off the beach
      const sheep = n % 2 === 0, g = { kind: sheep ? 'flock' : 'herd', x, y, r: Math.min(r * 0.72, sheep ? 105 : 130), animals: [], home: home(x, y), scared: -1e9 };
      const count = sheep ? 9 + Math.floor(rnd() * 5) : 4 + Math.floor(rnd() * 3), c = place({ x, y, r: g.r * 0.35 });
      for (let i = 0; i < count; i++) {
        const spread = Math.min(sheep ? 62 : 85, r * .55);
        add(g, sheep ? (rnd() < 0.12 ? 'sheep2' : 'sheep') : (rnd() < 0.38 ? 'cow2' : 'cow'), place({ ...c, r: spread }));
      }
      // The flock moves on round its middle; the herdsman stands a little off.
      g.cx = c.x; g.cy = c.y; g.moveAt = 20 + rnd() * 30;
      if (sheep || n % 4 === 1) add(g, 'shepherd', { x: c.x + 58, y: c.y + 26 }, { state: 'idle' });
      if (r > 150) items.push(sheep ? { prop: 'sheepfold', x: x - r * 0.45, y: y - r * 0.55, scale: 1.25 } : { prop: 'trough', x: x + r * 0.35, y: y - r * 0.5, scale: 1.45 });
      groups.push(g);
    });
    for (const [x, y] of land.crosses) items.push({ prop: 'wayside_cross', x, y, scale: 1.35 });
    const F = root.__FIELD_SITES_V1__;
    if (F) {
      let gangs = 0;
      F.sites.forEach((s, n) => {
        const at = (u, share) => { const [a, b] = F.across(s, u); return F.point(s, u, a + (b - a) * share); };
        // Reaped strips carry their stooks; the odd young field its scarecrow.
        if (s.crop === 's' && n % 2 === 0) for (const u of [-0.55, 0, 0.55]) items.push({ prop: 'stooks', ...at(u * s.half, 0.3 + (n % 5) * 0.1), scale: 1.15, site: s });
        if (s.crop === 'y' && n % 3 === 0) items.push({ prop: 'scarecrow', ...at(0, 0.5), scale: 1.5, site: s });
        if (gangs >= 9 || n % 7 !== 3 || s.crop === 'y') return;
        gangs++;
        const g = { kind: 'gang', site: s, x: s.x, y: s.y, r: s.half * 0.8, animals: [], home: home(s.x, s.y), scared: -1e9, u: -0.7 * s.half, moveAt: 25 };
        const size = 3 + (n % 2);
        for (let i = 0; i < size; i++) add(g, i % 3 === 1 ? 'reaper' : 'woman', at(g.u, (i + 0.7) / (size + 0.4)), { row: (i + 0.7) / (size + 0.4), state: 'farm' });
        g.at = at; items.push({ prop: 'haycart', ...at(0.3 * s.half, 0.82), scale: 1.5, site: s });
        groups.push(g);
      });
    }
    people();
  }

  // The people of the villages at their trade (village-trades-v1): out of the door, to the work, to the well and back.
  const WORK = { farmer: 'farm', woodcutter: 'work', smith: 'build', baker: 'idle', innkeeper: 'idle', priest: 'idle' };
  // Each dressed after the trade (render-iso-roles.py); who farms from the village wears the blue blouse of the townsfolk.
  const LOOKS = { farmer: 'craftsman', woodcutter: 'craftsman', smith: 'smith', baker: 'baker', innkeeper: 'innkeeper', priest: 'priest' };
  // The place to work: in the yard, beside the house and off the road.
  function beside(f, ux, uy) {
    const free = p => !(typeof roadNetworkAtV066 === 'function' && roadNetworkAtV066(p.x, p.y)) && !(typeof waterAtV067 === 'function' && waterAtV067(p.x, p.y));
    for (const along of [34, 14, -10, -34]) for (const out of [-34, 34, -48, 48]) { const p = { x: f.x + ux * along - uy * out, y: f.y + uy * along + ux * out + 14 }; if (free(p)) return p; }
    return { x: f.x - ux * 40, y: f.y - uy * 40 + 14 };
  }
  function people() {
    const F = root.__FIELD_SITES_V1__;
    for (const v of root.__VILLAGE_TRADES_V1__?.villages() || []) {
      const g = { kind: 'village', village: v, x: v.x, y: v.y, r: 230, animals: [], home: { x: v.x, y: v.y }, scared: -1e9, moveAt: Infinity };
      const bare = (x, y, room, first) => {
        // The nearest open spot round a place, off the road and clear of houses, crops and what stands there already.
        for (let r = first; r < first + 150; r += 22) for (let i = 0; i < 12; i++) {
          const a = (i + v.id) * Math.PI / 6, p = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * .8 };
          if (typeof roadNetworkAtV066 === 'function' && [[0, 0], [room, 0], [-room, 0], [0, room], [0, -room]].some(([dx, dy]) => roadNetworkAtV066(p.x + dx, p.y + dy) || waterAtV067(p.x + dx, p.y + dy))) continue;
          if (v.folk.some(h => Math.hypot(h.x - p.x, h.y - p.y) < room + 38) || items.some(it => Math.hypot(it.x - p.x, it.y - p.y) < room + (it.room || 14))) continue;
          if (F?.sites.some(s => F.inside(s, p.x, p.y))) continue;
          return p;
        }
        return null;
      };
      const put = (prop, x, y, room, first, scale, when) => { const p = bare(x, y, room, first); if (p) items.push({ prop, ...p, scale, room, late: true, village: v, when }); return p; };
      const yards = new Map();
      if (v.folk.some(f => f.trade === 'baker' || f.trade === 'farmer')) put('windmill', v.x, v.y, 34, 150, 1.75);
      for (const f of v.folk) if (f.trade === 'smith' || f.trade === 'woodcutter') { const p = put(f.trade === 'smith' ? 'smithy' : 'woodpile', f.x, f.y, f.trade === 'smith' ? 26 : 15, 50, f.trade === 'smith' ? 1.35 : 1.15); if (p) yards.set(f, p); }
      // The market comes when the hamlet has grown to a village, a second stall with the town.
      put('market', v.x, v.y, 14, 26, 1.2, () => v.level >= 1); put('market', v.x, v.y, 14, 40, 1.2, () => v.level >= 2);
      for (const f of v.folk) {
        const d = Math.hypot(v.x - f.x, v.y - f.y) || 1, ux = (v.x - f.x) / d, uy = (v.y - f.y) / d;
        const door = { x: f.x + ux * 20, y: f.y + uy * 20 + 12 }, yard = yards.get(f), bench = yard ? { x: yard.x + 8, y: yard.y + (f.trade === 'smith' ? 26 : 16) } : beside(f, ux, uy), well = { x: v.x + (rnd() - .5) * 60, y: v.y + 18 + rnd() * 26 };
        add(g, LOOKS[f.trade] || 'craftsman', bench, { trade: f.trade, work: WORK[f.trade], home: door, spots: [bench, bench, bench, well, door], at: 0, state: WORK[f.trade] });
        // From every other house a woman goes to market with her basket.
        if (v.folk.indexOf(f) % 2 === 0) add(g, 'townswoman', door, { trade: 'market', work: 'idle', home: door, spots: [well, { x: v.x - 30 + rnd() * 60, y: v.y + 44 + rnd() * 16 }, { x: v.x + (f.x - v.x) * .5, y: v.y + (f.y - v.y) * .5 + 16 }, well, door], at: 0, state: 'idle' });
      }
      groups.push(g);
    }
  }

  // The cows of a cattle farm (larder-v1) graze round it.
  function farms() {
    if (typeof buildings === 'undefined') return;
    for (let i = groups.length - 1; i >= 0; i--) if (groups[i].farm && (groups[i].farm.dead || !buildings.includes(groups[i].farm))) groups.splice(i, 1);
    for (const b of buildings) {
      if (b.type !== 'ranch' || b.dead || b.complete === false || groups.some(g => g.farm === b)) continue;
      const g = { kind: 'herd', farm: b, x: b.x, y: b.y + b.h * .5 + 62, r: 74, animals: [], home: null, scared: -1e9, moveAt: Infinity };
      for (let i = 0; i < 5; i++) add(g, i % 2 ? 'cow2' : 'cow', { x: g.x - 80 + i * 40, y: g.y + (i % 2) * 34 + rnd() * 14 });
      groups.push(g);
    }
  }

  // The townsfolk of the player's own settlement and the enemy's (town-v1): the miller, the smith and the priest at their
  // work, and from the houses people who go to market, to church and to the well. Never through a building that stands between.
  const TOWN = { market: 'innkeeper', mill: 'baker', smithy: 'smith', sawmill: 'woodcutter', church: 'priest' }, FOLK = 26;
  const front = (b, dx = 0) => ({ x: b.x + dx, y: b.y + b.h * .5 + 26 });
  function clear(a, b) {
    for (let i = 0; i <= 8; i++) {
      const x = a.x + (b.x - a.x) * i / 8, y = a.y + (b.y - a.y) * i / 8;
      if (waterAtV067(x, y) || buildings.some(q => !q.dead && q.type !== 'farm' && Math.abs(q.x - x) < q.w * .5 + 8 && Math.abs(q.y - y) < q.h * .5 + 14)) return false;
    }
    return true;
  }
  function town() {
    const T = root.__TOWN_V1__; if (!T || typeof buildings === 'undefined') return;
    const goals = buildings.filter(b => !b.dead && b.complete !== false && (T.is(b) || b.type === 'house' || b.type === 'towncenter' || b.type === 'storehouse'));
    const sign = goals.map(b => b.id + (b.houseLevel || '')).join(); if (sign === town.sign) return; town.sign = sign;
    for (let i = groups.length - 1; i >= 0; i--) if (groups[i].dweller && !goals.includes(groups[i].dweller)) groups.splice(i, 1);
    const count = side => groups.reduce((n, g) => n + (g.dweller?.side === side ? g.animals.length : 0), 0);
    for (const b of goals) {
      const trade = TOWN[b.type]; if (!trade && b.type !== 'house') continue;
      let g = groups.find(q => q.dweller === b); const want = trade ? 1 : b.houseLevel > 1 ? 2 : 1;
      if (!g) { g = { kind: 'village', dweller: b, x: b.x, y: b.y, r: 200, animals: [], home: front(b), scared: -1e9, moveAt: Infinity }; groups.push(g); }
      const near = goals.filter(q => q !== b && q.side === b.side && Math.hypot(q.x - b.x, q.y - b.y) < (q.type === 'house' ? 300 : 620));
      while (g.animals.length < want && count(b.side) < FOLK) {
        const n = g.animals.length, door = front(b, n * 16 - 8), bench = front(b, 26);
        add(g, LOOKS[trade] || trade || ((b.id + n) % 2 ? 'townswoman' : 'craftsman'), door, { trade: trade || 'market', work: b.type === 'smithy' || b.type === 'sawmill' ? 'build' : 'idle', home: door, door, at: 0, state: 'idle', bench: trade ? bench : door });
      }
      // Those with a trade stay mostly at it; the others are out and about.
      for (const a of g.animals) { const out = near.map(q => front(q, (a.id * 17) % 50 - 25)).filter(p => clear(a.door, p)); a.spots = trade ? [a.bench, a.bench, a.bench, a.door, a.bench] : [a.door, ...out, ...out]; if (!trade) a.back = true; }
    }
  }

  // ---- what frightens them ----
  // Only by troops the player sees himself: a flock that runs must not give a hidden enemy away.
  const known = u => u.side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance(u);
  function danger(g) {
    const reach = SHY + g.r * 0.6, fire = FIRE + g.r * 0.6;
    if (typeof units !== 'undefined') for (const u of units) {
      if (u.dead || u.type === 'worker') continue;
      const dx = u.x - g.x; if (dx > reach || dx < -reach) continue;
      if (Math.hypot(dx, u.y - g.y) < reach && known(u)) return u;
    }
    if (typeof projectiles !== 'undefined') for (const p of projectiles) if (Math.hypot(p.x - g.x, p.y - g.y) < fire && known({ side: 'wild', x: p.x, y: p.y })) return p;
    return null;
  }
  const go = (a, x, y, hurry) => { a.tx = x; a.ty = y; a.state = 'walk'; a.hurry = hurry; };
  function fright(g, from) {
    const first = g.scared + CALM < last; g.scared = last;
    if (!first) return;
    stats.frights++;
    const way = Math.atan2(g.y - from.y, g.x - from.x);
    for (const a of g.animals) {
      if (beast(a) === 'man') { const h = a.home || g.home; if (a.homeward && a.away) continue; a.away = a.homeward = false; a.talk = 0; if (h) go(a, h.x, h.y, true); continue; }
      // To the far side of their own pasture: they do not leave it for the crops.
      const to = place({ x: g.x + Math.cos(way) * g.r * 0.7, y: g.y + Math.sin(way) * g.r * 0.7, r: g.r * 0.35 });
      go(a, to.x, to.y, true);
    }
  }
  function settle(g) {
    // Quiet again: the people come back to where they were.
    for (const a of g.animals) if (beast(a) === 'man' && !a.homeward && Math.hypot(a.x - a.hx, a.y - a.hy) > 4 && (a.away || a.state !== 'walk')) { a.away = false; go(a, a.hx, a.hy, false); }
  }
  function moveOn(g) {
    if (g.kind === 'gang') {
      // On along the field, and back again from the other end.
      g.dir = g.u > 0.7 * g.site.half ? -1 : g.u < -0.7 * g.site.half ? 1 : g.dir || 1;
      g.u += g.dir * 16; g.moveAt = last + 14 + rnd() * 10;
      for (const a of g.animals) { const p = g.at(g.u, a.row); a.hx = p.x + (rnd() - 0.5) * 10; a.hy = p.y; if (!a.homeward && !g.pause) go(a, a.hx, a.hy, false); }
      return;
    }
    const c = place({ x: g.x, y: g.y, r: g.r * 0.45 }), dx = c.x - g.cx, dy = c.y - g.cy; g.cx = c.x; g.cy = c.y; g.moveAt = last + 45 + rnd() * 50;
    for (const a of g.animals) {
      a.hx = Math.max(g.x - g.r, Math.min(g.x + g.r, a.hx + dx)); a.hy = Math.max(g.y - g.r, Math.min(g.y + g.r, a.hy + dy));
      a.until = last + rnd() * 6; a.follow = true;          // one after another, not in step
    }
  }
  function rest(a) {
    if (a.pausing) { a.state = 'idle'; a.until = last + 4; return; }
    if (a.follow) { a.follow = false; go(a, a.hx, a.hy, false); return; }
    const man = beast(a) === 'man', r = rnd();
    if (a.spots) {
      // Most of the day at the work; now and then a walk to the well or home.
      // From another door the townsfolk go home first: that way they know to be free.
      const abroad = a.back && Math.hypot(a.x - a.door.x, a.y - a.door.y) > 6;
      const to = abroad ? a.door : a.spots[a.at = Math.floor(r * a.spots.length)];
      if (Math.hypot(to.x - a.x, to.y - a.y) > 6) { a.hx = to.x; a.hy = to.y; go(a, to.x, to.y, false); } else { a.state = a.at < 3 ? a.work : 'idle'; a.until = last + 6 + rnd() * 12; if (a.state === 'idle') a.facing += (rnd() - .5) * 2.4; }
      return;
    }
    if (man) { a.state = a.row === undefined || r < 0.15 ? 'idle' : 'farm'; a.until = last + 4 + rnd() * 9; return; }
    if (r < 0.62) a.state = 'graze'; else if (r < 0.82) a.state = 'idle';
    else { const d = beast(a) === 'cow' ? 26 : 15; go(a, a.hx + (rnd() - 0.5) * d * 2, a.hy + (rnd() - 0.5) * d * 2, false); return; }
    a.until = last + 5 + rnd() * 10;
  }
  function step(a, dt) {
    const kind = beast(a), dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy), s = (a.hurry ? HURRY : WALK)[kind] * (kind === 'man' ? a.pace : 1) * dt;
    // A man on a stroll does not walk along a ruler: a little to one side, a little to the other.
    const sway = kind === 'man' && !a.hurry && d > 34 ? Math.sin(d / 38 + a.id) * .28 : 0, c = Math.cos(sway), q = Math.sin(sway);
    if (d > 0.5) a.facing = Math.atan2(dy, dx) + sway;
    a.walked = (a.walked ?? a.id * .7) + Math.min(s, d) / 22.5;
    if (d > s) { a.x += (dx * c - dy * q) / d * s; a.y += (dy * c + dx * q) / d * s; return; }
    a.x = a.tx; a.y = a.ty; a.state = a.spots ? (a.at < 3 ? a.work : 'idle') : kind === 'man' && a.row !== undefined ? 'farm' : kind === 'man' ? 'idle' : 'graze'; a.until = last + 3 + rnd() * 7;
    if (a.pausing) { a.state = 'idle'; a.until = last + 5 + rnd() * 6; if (a.look) a.facing = Math.atan2(a.look.y - a.y, a.look.x - a.x); }
    if (kind === 'man' && (a.hurry || a.homeward)) a.away = true;               // indoors
    else if (kind !== 'man') { a.hx = a.tx; a.hy = a.ty; }
    a.hurry = false;
  }
  // ---- the day of the people ----
  // Home at dusk and out in the morning, each at his own moment and at a walk; in heavy rain those without
  // work under a roof stay in. At noon the folk of a field sit together by the cart for a while.
  const calm = g => last - g.scared > CALM;
  function hours(g, night, rain, hour) {
    const noon = g.kind === 'gang' && hour >= 12 && hour < 13.4 && calm(g) && rain < .5;
    if (noon !== !!g.pause) {
      g.pause = noon; const m = g.kind === 'gang' && g.at(g.u, .5);
      g.animals.forEach((a, i) => { if (a.away || a.homeward) return; a.pausing = noon; const w = i / g.animals.length * 6.28 + .5;
        if (noon) { a.look = m; go(a, m.x + Math.cos(w) * 15, m.y + Math.sin(w) * 12, false); } else go(a, a.hx, a.hy, false); });
    }
    for (const a of g.animals) {
      if (beast(a) !== 'man') continue;
      const h = a.home || g.home; if (!h) continue;
      const indoors = night > .3 + a.late * .45 || rain > .45 + a.late * .3 && (a.trade === 'market' || g.kind === 'gang' || a.late < .5);
      if (indoors && !a.homeward && !a.away) { a.homeward = true; a.pausing = false; a.talk = 0; go(a, h.x, h.y, false); }
      else if (!indoors && a.homeward && calm(g)) { a.homeward = a.away = false; go(a, a.hx, a.hy, false); }
    }
  }
  // Two who meet stop for a word, turned to each other, and then each goes on.
  function talk() {
    const out = []; for (const g of groups) if (calm(g)) for (const a of g.animals) if (!a.away && !a.homeward && !a.hurry && !a.pausing && a.row === undefined && beast(a) === 'man' && !(last < (a.met || 0))) out.push(a);
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j], dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) > 30 || Math.abs(dy) > 30 || last < (a.met || 0) || last < (b.met || 0)) continue;
      const time = 5 + rnd() * 9; stats.talks = (stats.talks || 0) + 1;
      for (const [m, s] of [[a, 1], [b, -1]]) {
        if (m.state === 'walk') m.goal = [m.tx, m.ty];
        m.state = 'idle'; m.facing = Math.atan2(dy * s, dx * s); m.until = last + time; m.talk = last + time; m.met = last + time + 40 + rnd() * 50;
      }
    }
  }
  // Called by the view with the clock of the battle; standing still when that does.
  function update(now) {
    if (!built) { build(); last = now; }
    if (now < last - 1) { build(); last = now; }                 // a new battle
    const dt = Math.min(0.1, Math.max(0, now - last)); last = now; if (!dt) return;
    const look = now >= lookAt; if (look) { lookAt = now + LOOK; farms(); town(); }
    const day = look ? root.__DAY_NIGHT_V1__?.state?.() : null, rain = look ? root.__WEATHER_V1__?.mix?.('rain') || 0 : 0;
    if (look) talk();
    for (const g of groups) {
      if (look) {
        const from = danger(g); if (from) fright(g, from);
        const quiet = calm(g);
        if (quiet && !g.quiet) settle(g);
        g.quiet = quiet; if (quiet) hours(g, day?.night || 0, rain, day?.hour ?? 10);
      }
      if (g.quiet && now >= g.moveAt) moveOn(g);
      for (const a of g.animals) {
        if (a.away) continue;
        if (a.state === 'walk') step(a, dt);
        else if (now >= a.until) { if (a.goal) { const [x, y] = a.goal; a.goal = null; go(a, x, y, false); } else rest(a); }
      }
    }
  }
  // A field somebody works or built on is no longer theirs; it shows what is there.
  // Asked for every field in sight in every frame, so looked up twice a second, and at once when there is a new building.
  const looked = new WeakMap();
  function taken(s) {
    if (!s) return false;
    const now = performance.now(), n = buildings.length; let k = looked.get(s);
    if (!k) looked.set(s, k = { until: -1, n: -1, yes: false });
    if (now >= k.until || n !== k.n) { k.yes = !root.__FIELD_SITES_V1__.free(s); k.n = n; k.until = now + 400 + Math.abs(s.x | 0) % 200; }
    return k.yes;
  }
  // [state, frame] of the sheet for one of them.
  function frame(a, now) {
    const man = beast(a) === 'man', state = a.state === 'walk' ? (man ? 'march' : 'walk') : a.state;
    if (state === 'march') return [state, Math.floor((a.walked || 0) / (/^(woman|priest|townswoman)$/.test(a.kind) ? 1.5 : a.hurry ? 2.6 : 2.2) * 6) % 6];     // his feet go with the ground; under a skirt the steps are short
    const n = state === 'march' || state === 'walk' ? 6 : state === 'farm' || state === 'work' || state === 'build' ? 4 : 2;
    const rate = state === 'march' ? (a.hurry ? 0.08 : 0.15) : state === 'walk' ? (a.hurry ? 0.09 : 0.19) : state === 'farm' || state === 'work' || state === 'build' ? 0.34 : 1.3;
    return [state, Math.floor(now / rate + a.id * 2.7) % n];
  }
  // [atlas, sheet kind] a kind is drawn from; the reaper is a peasant of the player's own country, whom the view always has.
  const SHEET = { cow: ['wcw', 'cow'], cow2: ['wcd', 'cow2'], sheep: ['wsh', 'sheep'], sheep2: ['wsd', 'sheep2'], shepherd: ['frs', 'shepherd'], woman: ['frf', 'woman'], reaper: [root.__NATIONS_V1__ ? root.__NATIONS_V1__.look(root.__NATIONS_V1__.sides.france.prefix, 'w') : 'frw'],
    smith: ['frvs', 'smith'], baker: ['frvb', 'baker'], innkeeper: ['frvi', 'innkeeper'], priest: ['frvp', 'priest'], townswoman: ['frvt', 'townswoman'], craftsman: ['frvw', 'craftsman'] };
  const sheet = (kind, light) => SHEET[light ? kind.replace('2', '') : kind];
  root.__RURAL_LIFE_V1__ = Object.freeze({ version: '1.0', groups: () => groups, items: () => { if (!built) build(); return items; }, update, frame, taken, sheet,
    stats: () => ({ ...stats, groups: groups.length, animals: groups.reduce((n, g) => n + g.animals.length, 0), items: items.length }) });
})(window);
