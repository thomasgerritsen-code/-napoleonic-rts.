// The battlefield: open rolling meadow with a road through it, two woods, a
// village at the crossroads and a few fields. Laid out from a seed, so a
// battle can be played again on the same ground.
export const WORLD = { w: 640, h: 720 };   // metres

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export function makeWorld(seed = 1812) {
  const rand = rng(seed);
  const props = [];          // { kind, x, y, scale, block }
  const houses = [];         // obstacles: { x, y, r }
  const woods = [];          // { x, y, rx, ry }
  // The road: west to east, gently bending, and a lane north to the village.
  const road = [];
  for (let x = -20; x <= WORLD.w + 20; x += 20) road.push({ x, y: WORLD.h * 0.5 + Math.sin(x / 140) * 28 + Math.sin(x / 53) * 6 });
  const roadY = x => WORLD.h * 0.5 + Math.sin(x / 140) * 28 + Math.sin(x / 53) * 6;
  const villageX = WORLD.w * 0.5 + (rand() - 0.5) * 60, villageY = roadY(villageX);
  const lane = [];
  for (let y = villageY; y >= -20; y -= 20) lane.push({ x: villageX + Math.sin(y / 70) * 14, y });

  // Woods on the flanks, away from the road.
  for (const [fx, fy] of [[0.22, 0.2], [0.78, 0.8], [0.15, 0.82], [0.85, 0.18]]) {
    woods.push({ x: WORLD.w * fx + (rand() - 0.5) * 50, y: WORLD.h * fy + (rand() - 0.5) * 30, rx: 45 + rand() * 25, ry: 30 + rand() * 18 });
  }
  const nearRoad = (x, y, m) => Math.abs(y - roadY(x)) < m;
  for (const w of woods) {
    const n = Math.round(w.rx * w.ry / 55);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
      const x = w.x + Math.cos(a) * r * w.rx, y = w.y + Math.sin(a) * r * w.ry;
      if (nearRoad(x, y, 12)) continue;
      const pick = rand();
      const kind = pick < 0.35 ? 'oak' : pick < 0.6 ? 'beech' : pick < 0.75 ? 'birch' : pick < 0.88 ? 'pine' : 'spruce';
      props.push({ kind, x, y, scale: 0.8 + rand() * 0.35 });
      if (rand() < 0.4) props.push({ kind: rand() < 0.5 ? 'hazel' : 'fern', x: x + (rand() - 0.5) * 6, y: y + 3 + rand() * 3, scale: 0.8 + rand() * 0.4 });
    }
  }
  // Poplars along the road, bushes and hedges about the meadows.
  for (let x = 10; x < WORLD.w; x += 22) {
    if (Math.abs(x - villageX) < 70 || rand() < 0.3) continue;
    props.push({ kind: 'poplar', x, y: roadY(x) - 9, scale: 0.85 + rand() * 0.2 });
  }
  for (let i = 0; i < 40; i++) {
    const x = rand() * WORLD.w, y = rand() * WORLD.h;
    if (nearRoad(x, y, 10) || woods.some(w => ((x - w.x) / w.rx) ** 2 + ((y - w.y) / w.ry) ** 2 < 1.4)) continue;
    if (Math.hypot(x - villageX, y - villageY) < 70) continue;
    props.push({ kind: rand() < 0.6 ? 'bush' : 'hawthorn', x, y, scale: 0.8 + rand() * 0.5 });
  }
  // The village: cottages and farms along the road and the lane, a well, haystacks.
  const spots = [[-38, -16], [-18, -18], [22, -17], [44, -15], [-30, 17], [8, 18], [36, 17], [-14, -44], [16, -46]];
  for (const [dx, dy] of spots) {
    if (rand() < 0.15) continue;
    const x = villageX + dx, y = (dy < -30 ? villageY : roadY(villageX + dx)) + dy;
    const kind = rand() < 0.6 ? 'cottage' : rand() < 0.7 ? 'farmhouse' : 'barn';
    props.push({ kind, x, y, scale: 0.75, block: true });
    houses.push({ x, y, r: kind === 'cottage' ? 5.5 : 6.5 });
  }
  props.push({ kind: 'well', x: villageX + 4, y: villageY - 6, scale: 0.8 });
  for (let i = 0; i < 3; i++) props.push({ kind: 'haystack', x: villageX + 60 + i * 7, y: villageY + 30 + rand() * 6, scale: 0.8 });
  // Fields of wheat south-west and north-east of the village (drawn on the ground).
  const fields = [
    { x: villageX - 150, y: villageY + 45, w: 90, h: 55, color: '#b9a35a' },
    { x: villageX + 90, y: villageY - 120, w: 80, h: 60, color: '#8e9a4b' },
  ];
  props.sort((a, b) => a.y - b.y);
  // Two or three low hills on open ground, away from the road and village.
  const hills = [];
  for (let i = 0; i < 40 && hills.length < 3; i++) {
    const x = 60 + rand() * (WORLD.w - 120), y = 120 + rand() * (WORLD.h - 240), r = 45 + rand() * 30;
    if (Math.abs(y - roadY(x)) < r * 0.6 || Math.hypot(x - villageX, y - villageY) < r + 60) continue;
    if (hills.some(h => Math.hypot(h.x - x, h.y - y) < h.r + r)) continue;
    hills.push({ x, y, r, h: 5 + rand() * 4 });
  }
  const world = { seed, props, houses, woods, road, lane, fields, hills, village: { x: villageX, y: villageY }, roadY };
  return Object.assign(world, terrain(world));
}

// What the ground does to men on it: cover in woods and among houses, pace on
// the road and in the woods, height on the hills.
function terrain(world) {
  const inWood = (x, y) => world.woods.some(w => ((x - w.x) / w.rx) ** 2 + ((y - w.y) / w.ry) ** 2 < 1);
  const nearHouse = (x, y) => world.houses.some(h => Math.hypot(x - h.x, y - h.y) < h.r + 9);
  const onRoad = (x, y) => Math.abs(y - world.roadY(x)) < 6 ||
    world.lane.some((p, i) => i && Math.abs(x - p.x) < 5 && y <= world.lane[i - 1].y && y >= p.y);
  return {
    inWood, nearHouse, onRoad,
    // Share of hits a man there is spared.
    coverAt: (x, y) => nearHouse(x, y) ? 0.45 : inWood(x, y) ? 0.4 : 0,
    // Pace there (columns gain on the road; everybody loses in the trees).
    paceAt: (x, y, column) => inWood(x, y) ? 0.6 : onRoad(x, y) && column ? 1.3 : 1,
    // Height above the plain, in metres.
    heightAt: (x, y) => world.hills.reduce((h, k) => h + k.h * Math.exp(-((x - k.x) ** 2 + (y - k.y) ** 2) / (k.r * k.r * 0.5)), 0),
    terrainName: (x, y) => nearHouse(x, y) ? 'dorp' : inWood(x, y) ? 'bos' : onRoad(x, y) ? 'weg' : world.hills.some(k => Math.hypot(x - k.x, y - k.y) < k.r * 0.6) ? 'heuvel' : 'open veld',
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
  line(world.road, 11, 'rgba(120,105,70,.45)'); line(world.road, 7, '#a08d64');
  line(world.lane, 7, 'rgba(120,105,70,.45)'); line(world.lane, 4.5, '#9c8960');
  // The village square.
  g.fillStyle = 'rgba(150,135,100,.55)';
  g.beginPath(); g.ellipse(world.village.x * K, world.village.y * K, 26 * K, 16 * K, 0, 0, Math.PI * 2); g.fill();
  // Fine speckle so close up the grass is not flat.
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rand() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.6; }
  g.putImageData(img, 0, 0);
  return { canvas: c, k: K };
}
