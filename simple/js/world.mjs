// The battlefield: open rolling meadow with a road through it, two woods, a
// village at the crossroads and a few fields. Laid out from a seed, so a
// battle can be played again on the same ground.
export const WORLD = { w: 640, h: 720 };   // metres

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// Options (a scenario's ground): village { fx, fy, size: 'small' | 'large' },
// river { fy } with a bridge and a ford across it, woods, hills.
export function makeWorld(seed = 1812, opts = {}) {
  const rand = rng(seed);
  const props = [];          // { kind, x, y, scale, block }
  const houses = [];         // obstacles: { x, y, r }
  const woods = [];          // { x, y, rx, ry }
  const W = WORLD.w, H = WORLD.h;
  // A river across the field (west to east), crossed by a stone bridge and a ford.
  let river = null;
  if (opts.river) {
    const base = H * opts.river.fy;
    const y = x => base + Math.sin(x / 110) * 16 + Math.sin(x / 41 + 1) * 5;
    river = { y, half: 10, crossings: [
      { kind: 'bridge', x: W * 0.52, w: 12, pace: 1 },
      { kind: 'ford', x: W * 0.17, w: 26, pace: 0.45 },
    ] };
  }
  // Roads: west to east through the middle, or (over a river) north to south over the bridge.
  const roads = [];
  let roadY;
  if (river) {
    const bx = river.crossings[0].x, road = [];
    for (let y = -20; y <= H + 20; y += 20) road.push({ x: bx + Math.sin(y / 90) * (Math.abs(y - river.y(bx)) < 40 ? 0 : 10), y });
    roads.push(road);
    roadY = () => -9999;
  } else {
    roadY = x => H * 0.5 + Math.sin(x / 140) * 28 + Math.sin(x / 53) * 6;
    const road = [];
    for (let x = -20; x <= W + 20; x += 20) road.push({ x, y: roadY(x) });
    roads.push(road);
  }
  const V = opts.village || { fx: 0.5, fy: 0.5, size: 'small' };
  const villageX = W * V.fx + (rand() - 0.5) * 40;
  const villageY = river ? H * V.fy : (V.fy === 0.5 ? roadY(villageX) : H * V.fy);
  if (!river) {
    const lane = [];
    for (let y = villageY; y >= -20; y -= 20) lane.push({ x: villageX + Math.sin(y / 70) * 14, y });
    roads.push(lane);
  }
  const roadDist = (x, y) => {
    let best = Infinity;
    for (const road of roads) for (let i = 1; i < road.length; i++) {
      const a = road[i - 1], b = road[i], vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / l2));
      best = Math.min(best, Math.hypot(x - a.x - vx * t, y - a.y - vy * t));
    }
    return best;
  };
  const wet = (x, y, m = 0) => river && Math.abs(y - river.y(x)) < river.half + m;

  // Woods on the flanks, away from the road and the water.
  for (const [fx, fy] of opts.woods || [[0.22, 0.2], [0.78, 0.8], [0.15, 0.82], [0.85, 0.18]]) {
    woods.push({ x: W * fx + (rand() - 0.5) * 50, y: H * fy + (rand() - 0.5) * 30, rx: 45 + rand() * 25, ry: 30 + rand() * 18 });
  }
  for (const w of woods) {
    const n = Math.round(w.rx * w.ry / 55);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
      const x = w.x + Math.cos(a) * r * w.rx, y = w.y + Math.sin(a) * r * w.ry;
      if (roadDist(x, y) < 12 || wet(x, y, 8)) continue;
      const pick = rand();
      const kind = pick < 0.35 ? 'oak' : pick < 0.6 ? 'beech' : pick < 0.75 ? 'birch' : pick < 0.88 ? 'pine' : 'spruce';
      props.push({ kind, x, y, scale: 0.8 + rand() * 0.35 });
      if (rand() < 0.4) props.push({ kind: rand() < 0.5 ? 'hazel' : 'fern', x: x + (rand() - 0.5) * 6, y: y + 3 + rand() * 3, scale: 0.8 + rand() * 0.4 });
    }
  }
  // Poplars along the road (willows along the river), bushes about the meadows.
  for (const road of roads) for (let i = 1; i < road.length; i++) {
    const p = road[i];
    if (Math.hypot(p.x - villageX, p.y - villageY) < 70 || rand() < 0.35 || wet(p.x, p.y, 20)) continue;
    const across = river ? { x: 9, y: 0 } : { x: 0, y: -9 };
    props.push({ kind: 'poplar', x: p.x + across.x, y: p.y + across.y, scale: 0.85 + rand() * 0.2 });
  }
  if (river) for (let x = 15; x < W; x += 26) {
    if (rand() < 0.45 || river.crossings.some(c => Math.abs(x - c.x) < c.w + 10)) continue;
    const side = rand() < 0.5 ? -1 : 1;
    props.push({ kind: 'willow', x, y: river.y(x) + side * (river.half + 5 + rand() * 4), scale: 0.8 + rand() * 0.25 });
  }
  for (let i = 0; i < 40; i++) {
    const x = rand() * W, y = rand() * H;
    if (roadDist(x, y) < 10 || wet(x, y, 6) || woods.some(w => ((x - w.x) / w.rx) ** 2 + ((y - w.y) / w.ry) ** 2 < 1.4)) continue;
    if (Math.hypot(x - villageX, y - villageY) < 70) continue;
    props.push({ kind: rand() < 0.6 ? 'bush' : 'hawthorn', x, y, scale: 0.8 + rand() * 0.5 });
  }
  // The village: cottages and farms round the square, a well, haystacks.
  const small = [[-38, -16], [-18, -18], [22, -17], [44, -15], [-30, 17], [8, 18], [36, 17], [-14, -44], [16, -46]];
  const large = small.concat([[-62, -4], [66, 2], [-52, 36], [56, 34], [-6, 44], [28, 46], [-40, -48], [44, -44]]);
  for (const [dx, dy] of V.size === 'large' ? large : small) {
    if (rand() < 0.12) continue;
    const x = villageX + dx, y = villageY + dy + (river || V.fy !== 0.5 ? 0 : roadY(villageX + dx) - villageY);
    if (wet(x, y, 8) || roadDist(x, y) < 6) continue;
    const kind = rand() < 0.6 ? 'cottage' : rand() < 0.7 ? 'farmhouse' : 'barn';
    props.push({ kind, x, y, scale: 0.75, block: true });
    houses.push({ x, y, r: kind === 'cottage' ? 5.5 : 6.5 });
  }
  props.push({ kind: 'well', x: villageX + 4, y: villageY - 6, scale: 0.8 });
  for (let i = 0; i < 3; i++) props.push({ kind: 'haystack', x: villageX + 60 + i * 7, y: villageY + 30 + rand() * 6, scale: 0.8 });
  // Fields of wheat beside the village (drawn on the ground).
  const fields = [
    { x: villageX - 150, y: villageY + 45, w: 90, h: 55, color: '#b9a35a' },
    { x: villageX + 90, y: villageY - 120, w: 80, h: 60, color: '#8e9a4b' },
  ].filter(f => !wet(f.x + f.w / 2, f.y + f.h / 2, f.h));
  props.sort((a, b) => a.y - b.y);
  // A few low hills on open ground, away from the road, the water and the village.
  const hills = [];
  for (let i = 0; i < 60 && hills.length < (opts.hills ?? 3); i++) {
    const x = 60 + rand() * (W - 120), y = 120 + rand() * (H - 240), r = 45 + rand() * 30;
    if (roadDist(x, y) < r * 0.6 || Math.hypot(x - villageX, y - villageY) < r + 60 || wet(x, y, r)) continue;
    if (hills.some(h => Math.hypot(h.x - x, h.y - y) < h.r + r)) continue;
    hills.push({ x, y, r, h: 5 + rand() * 4 });
  }
  const world = { seed, props, houses, woods, roads, fields, hills, river, village: { x: villageX, y: villageY }, roadY, roadDist };
  return Object.assign(world, terrain(world));
}

// What the ground does to men on it: cover in woods and among houses, pace on
// the road and in the woods, height on the hills.
function terrain(world) {
  const inWood = (x, y) => world.woods.some(w => ((x - w.x) / w.rx) ** 2 + ((y - w.y) / w.ry) ** 2 < 1);
  const nearHouse = (x, y) => world.houses.some(h => Math.hypot(x - h.x, y - h.y) < h.r + 9);
  const onRoad = (x, y) => world.roadDist(x, y) < 6;
  const R = world.river;
  // The crossing a point is on (bridge or ford), or null.
  const crossingAt = (x, y) => R ? R.crossings.find(c => Math.abs(x - c.x) < c.w / 2 && Math.abs(y - R.y(x)) < R.half + 6) || null : null;
  // In the water, off a crossing: no man stands there.
  const inWater = (x, y) => !!R && Math.abs(y - R.y(x)) < R.half && !crossingAt(x, y);
  // Which bank: -1 north, +1 south (0 without a river).
  const bank = (x, y) => R ? (y < R.y(x) ? -1 : 1) : 0;
  return {
    inWood, nearHouse, onRoad, crossingAt, inWater, bank,
    // Share of hits a man there is spared.
    coverAt: (x, y) => nearHouse(x, y) ? 0.45 : inWood(x, y) ? 0.4 : 0,
    // Pace there (columns gain on the road; everybody loses in the trees).
    paceAt: (x, y, column) => { const c = crossingAt(x, y); return c ? c.pace : inWood(x, y) ? 0.6 : onRoad(x, y) && column ? 1.3 : 1; },
    // Height above the plain, in metres.
    heightAt: (x, y) => world.hills.reduce((h, k) => h + k.h * Math.exp(-((x - k.x) ** 2 + (y - k.y) ** 2) / (k.r * k.r * 0.5)), 0),
    terrainName: (x, y) => {
      const c = crossingAt(x, y);
      if (c) return c.kind === 'bridge' ? 'brug' : 'doorwaadbare plaats';
      return nearHouse(x, y) ? 'dorp' : inWood(x, y) ? 'bos' : onRoad(x, y) ? 'weg'
        : world.hills.some(k => Math.hypot(x - k.x, y - k.y) < k.r * 0.6) ? 'heuvel' : 'open veld';
    },
  };
}

// The ground as one picture, in world space (2.5 px a metre), drawn under
// everything with the camera's projection: one draw a frame.
export function paintGround(world) {
  const K = 2.5, c = document.createElement('canvas');
  c.width = Math.round(WORLD.w * K); c.height = Math.round(WORLD.h * K);
  const g = c.getContext('2d'), rand = rng(world.seed + 7);
  g.fillStyle = '#5d7a3a'; g.fillRect(0, 0, c.width, c.height);
  // Soft patches of lighter and darker grass.
  for (let i = 0; i < 900; i++) {
    const x = rand() * c.width, y = rand() * c.height, r = 8 + rand() * 40;
    const light = rand() < 0.5;
    g.fillStyle = light ? `rgba(150,170,80,${0.05 + rand() * 0.08})` : `rgba(40,60,25,${0.05 + rand() * 0.1})`;
    g.beginPath(); g.ellipse(x, y, r, r * (0.6 + rand() * 0.5), rand() * 3, 0, Math.PI * 2); g.fill();
  }
  // Fields.
  for (const f of world.fields) {
    g.fillStyle = f.color; g.globalAlpha = 0.85; g.fillRect(f.x * K, f.y * K, f.w * K, f.h * K); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(80,60,30,.35)'; g.lineWidth = 1;
    for (let y = f.y * K + 3; y < (f.y + f.h) * K; y += 4) { g.beginPath(); g.moveTo(f.x * K, y); g.lineTo((f.x + f.w) * K, y); g.stroke(); }
  }
  // Hills: lit from the north-west, shaded to the south-east.
  for (const h of world.hills) {
    const cx = h.x * K, cy = h.y * K, R = h.r * K * 1.3;
    let grad = g.createRadialGradient(cx - R * 0.25, cy - R * 0.3, 0, cx, cy, R);
    grad.addColorStop(0, 'rgba(190,205,120,.35)'); grad.addColorStop(0.55, 'rgba(150,170,90,.12)'); grad.addColorStop(1, 'rgba(150,170,90,0)');
    g.fillStyle = grad; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    grad = g.createRadialGradient(cx + R * 0.3, cy + R * 0.35, 0, cx + R * 0.1, cy + R * 0.12, R * 0.9);
    grad.addColorStop(0, 'rgba(25,40,15,.32)'); grad.addColorStop(1, 'rgba(25,40,15,0)');
    g.fillStyle = grad; g.beginPath(); g.arc(cx + R * 0.1, cy + R * 0.12, R * 0.9, 0, Math.PI * 2); g.fill();
    // Contour strokes, faint, for the shape.
    g.strokeStyle = 'rgba(40,55,25,.18)'; g.lineWidth = 1.2;
    for (const f of [0.35, 0.6, 0.85]) { g.beginPath(); g.ellipse(cx, cy, R * f * 0.8, R * f * 0.8, 0, 0, Math.PI * 2); g.stroke(); }
  }
  // Wood floors: darker under the trees.
  for (const w of world.woods) {
    const grad = g.createRadialGradient(w.x * K, w.y * K, 0, w.x * K, w.y * K, Math.max(w.rx, w.ry) * K * 1.15);
    grad.addColorStop(0, 'rgba(35,50,22,.55)'); grad.addColorStop(1, 'rgba(35,50,22,0)');
    g.fillStyle = grad; g.save(); g.translate(w.x * K, w.y * K); g.scale(1, w.ry / w.rx); g.translate(-w.x * K, -w.y * K);
    g.beginPath(); g.arc(w.x * K, w.y * K, w.rx * K * 1.15, 0, Math.PI * 2); g.fill(); g.restore();
  }
  // Road and lane: a dusty verge, then the beaten track.
  const line = (pts, width, color) => {
    g.strokeStyle = color; g.lineWidth = width * K; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x * K, p.y * K) : g.moveTo(p.x * K, p.y * K)); g.stroke();
  };
  world.roads.forEach((road, i) => { line(road, i ? 7 : 11, 'rgba(120,105,70,.45)'); line(road, i ? 4.5 : 7, i ? '#9c8960' : '#a08d64'); });
  // The river: muddy banks, the water darker in its middle, a ford's shallows, a stone bridge.
  const R = world.river;
  if (R) {
    const strip = (off, width, color) => {
      g.strokeStyle = color; g.lineWidth = width * K; g.lineCap = 'butt'; g.beginPath();
      for (let x = -10; x <= WORLD.w + 10; x += 5) { const y = (R.y(x) + off) * K; x === -10 ? g.moveTo(x * K, y) : g.lineTo(x * K, y); }
      g.stroke();
    };
    strip(0, R.half * 2 + 7, '#6d5f3f'); strip(0, R.half * 2 + 2, '#5f8a9e'); strip(0, R.half * 1.3, '#4a7890'); strip(0, R.half * 0.5, '#3f6c84');
    for (const c of R.crossings) {
      const cy = R.y(c.x);
      if (c.kind === 'ford') {
        g.fillStyle = 'rgba(190,175,130,.55)'; g.beginPath(); g.ellipse(c.x * K, cy * K, c.w / 2 * K, (R.half + 3) * K, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(230,240,245,.5)'; g.lineWidth = 1;
        for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse((c.x + i * 4) * K, (cy + i * 1.5) * K, 4 * K, 1.2 * K, 0, 0, Math.PI); g.stroke(); }
      } else {
        const x0 = (c.x - c.w / 2) * K, x1 = (c.x + c.w / 2) * K, y0 = (cy - R.half - 5) * K, y1 = (cy + R.half + 5) * K;
        g.fillStyle = 'rgba(20,30,35,.35)'; g.fillRect(x0 + 3, y0 + 4, x1 - x0, y1 - y0);          // shadow on the water
        g.fillStyle = '#b8ad97'; g.fillRect(x0, y0, x1 - x0, y1 - y0);                               // the deck
        g.fillStyle = '#8c826e'; g.fillRect(x0, y0, 2.2 * K, y1 - y0); g.fillRect(x1 - 2.2 * K, y0, 2.2 * K, y1 - y0);   // parapets
        g.strokeStyle = 'rgba(90,80,65,.4)'; g.lineWidth = 1;
        for (let y = y0 + 6; y < y1; y += 6) { g.beginPath(); g.moveTo(x0 + 2.2 * K, y); g.lineTo(x1 - 2.2 * K, y); g.stroke(); }
      }
    }
  }
  // The village square.
  g.fillStyle = 'rgba(150,135,100,.55)';
  g.beginPath(); g.ellipse(world.village.x * K, world.village.y * K, 26 * K, 16 * K, 0, 0, Math.PI * 2); g.fill();
  // Fine speckle so close up the grass is not flat.
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rand() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.6; }
  g.putImageData(img, 0, 0);
  return { canvas: c, k: K };
}
