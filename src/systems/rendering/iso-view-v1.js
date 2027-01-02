'use strict';
// ---------- Iso view v1 (opt-in: ?view=iso) ----------
// Draws the running game in the Graphics Lab's 30° camera with its Blender
// sprites: soldiers, staff, horse, guns and crews in eight directions, trees and
// buildings as rendered props, the game's own terrain laid flat on the ground.
// Read-only on the simulation: no unit, order, path, combat or AI value is
// written. Input keeps working because screenToWorld/worldToScreen are swapped
// for the iso projection while the view is on (the 2D camera maths is an
// axis-aligned scale, so a screen box is still a world box).
// Without ?view=iso this file does nothing.
(function installIsoViewV1(global) {
  const params = new URLSearchParams(location.search);
  if (params.get('view') !== 'iso') return;
  if (global.__NRTS_SERVER__) { global.__ISO_ASSETS_READY__ = true; return; }
  // The iso view draws through its own ctx: the game canvas, or - with the WebGL
  // scene (iso-gl-scene-v1) - for a moment its scratch or its effects canvas.
  const mainCtx = canvas.getContext('2d');
  let ctx = mainCtx;

  const ASSETS = 'graphics-lab/assets/';
  // Scale: a line's files stand 18 px apart in the game and 0.8 m apart in the lab.
  const PPM = 22.5, SQ = 0.5, SPRITE_PPM = 128 / 3.1, LIFT = 0.866;
  const DIRS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
  // Which country stands on a side (nations-v1): its sheets and its buildings.
  const NATIONS = global.__NATIONS_V1__, NP = [...new Set([NATIONS.sides.france.prefix, NATIONS.sides.britain.prefix])], WHOLE = NP.filter(p => p === 'fr' || p === 'br');
  const presentation = global.__UNIT_PRESENTATION_V1__;
  const buildingPresentation = global.__BUILDING_PRESENTATION_V1__;
  const atmosphere = global.__BATTLEFIELD_ATMOSPHERE_V1__;
  const HD = params.has('hd');
  const MOBILE_RENDER = global.__MOBILE_RENDER_BUDGET_V1__?.state?.()?.mobile ??
    (matchMedia('(pointer:coarse)').matches || Math.min(innerWidth, innerHeight) <= 700);
  // Lichte modus (foundation/light-mode.js): fewer sheets loaded, no wild animals,
  // chimney smoke puff by puff (hearth-smoke-v1 draws one ready-made plume a chimney),
  // rain or snow particles or wet tracks drawn, less smoke and
  // fewer fallen kept. The simulation is the same.
  const LIGHT = !!global.__LIGHT_MODE__?.on;
  const MARCH_STRIDE = 1.5, DIE_FRAME = 0.17, CORPSE_MAX = LIGHT ? 160 : 320, SMOKE_MAX = LIGHT ? 130 : 300, BLOOD_SPREAD = 6;
  // Village houses in the game are about a third of real size next to its
  // soldiers; drawn at their footprint they would be shorter than a man. They are
  // drawn this much larger than the footprint (the footprint still decides where
  // men can walk).
  const VILLAGE_SCALE = 1.6;
  // Readability: scenery in front of soldiers turns see-through, and below this
  // zoom (or with Overzicht on) the small village dressing and chimney smoke go.
  const COVER_ALPHA = 0.32, THIN_ALPHA = 0.4, BEHIND_ALPHA = 0.55, OVERVIEW_ALPHA = 0.5, DETAIL_ZOOM = 0.55;
  const detailed = () => !view.overview && z() >= DETAIL_ZOOM;
  // Screen box of a sprite drawn at (X, Y) with its pivot, for the see-through test.
  const box = (X, Y, px, py, w, h, k) => [X - px * k, Y - py * k, X + (w - px) * k, Y + (h - py) * k];
  const view = { on: true, atlases: {}, props: {}, village: null, dressing: null, chimneyAt: new Map(), chimneySmoke: [], info: new Map(), missingNames: new Set(), corpses: [], smoke: [], tiles: new Map(), trenchLips: new Map(), trenchCrests: new Map(), towerFired: new Map(),
    tileTick: 0, frames: 0, lastNow: 0, regFire: new Map(), gunFire: new Map(), impacts: [], miniAt: 0, fogAt: 0,
    stats: { renderMs: 0, seeThrough: 0, flags: 0, ground: false, houses: 0, dressing: 0, chimneySmoke: 0, drawn: 0, sprites: 0, workers: 0, props: 0, tilesBaked: 0, tilesDrawn: 0, corpses: 0, smoke: 0, missing: 0 } };

  const assetState = { ready: false, completed: 0, total: 0, background: 0, failed: 0 };
  global.__ISO_ASSETS_READY__ = false;
  const gpu = global.__ISO_GPU_V1__?.active() ? global.__ISO_GPU_V1__ : null;
  // WebGL scene state for a frame (see render): mode 'scene' while the sorted
  // scene is drawn, 'fx' for the shots and smoke after it. 'hand' marks a
  // drawable that is drawn by hand altogether (clipped, procedural); its 2D
  // drawing, like any 2D drawing in the scene, lands on the scratch canvas
  // ('dirty'), and that is laid into the WebGL layer before the next sprite.
  // Each time that is a copy to the graphics chip, so hand drawings that follow
  // each other go together ('area': the part of the screen they cover).
  // From the back to the front. The things drawn are of many makes, and asking each for its depth a dozen
  // times while sorting was the dearest part: it is asked once, and cards of one make are sorted.
  const cards = [], hand = [];
  const nearer = (p, q) => p.y < q.y ? -1 : p.y > q.y ? 1 : 0;
  function byDepth(list) {
    const n = list.length; hand.length = n;
    for (let i = 0; i < n; i++) { const c = cards[i] || (cards[i] = { y: .5, d: null }); c.y = list[i].y; c.d = list[i]; hand[i] = c; }
    hand.sort(nearer);
    for (let i = 0; i < n; i++) { list[i] = hand[i].d; hand[i].d = null; }
  }
  const glFrame = { mode: '', hand: false, dirty: false, scene: null, current: null, area: null, wear: 0, dpr: 0, cut: null };
  function glSprite(image, args) {
    if (glFrame.dirty) glNote(glFrame.current);
    if (glFrame.scene.draw(image, args, ctx.globalAlpha, glBefore, glFrame.wear)) return true;
    // Not in the chip's memory (yet): by hand, and only the part it covers is copied.
    const m = ctx.getTransform(); if (m.b || m.c || m.e || m.f) return false;
    const [x, y, w, h] = args.slice(-4); glCover([x - 2, y - 2, x + w + 2, y + h + 2]);
    if (glFrame.cut) { ctx.save(); clipBelowLine(glFrame.cut); }
    ctx.drawImage(image, ...args); if (glFrame.cut) ctx.restore(); glFrame.dirty = false;
    return true;
  }
  const shape = { scaleX: 1, scaleY: 1 };                   // reused for every man drawn (army-character-v1)
  const glBefore = () => { if (glFrame.area) glInsert(); };
  function glCover(r) {
    const a = glFrame.area;
    glFrame.area = a ? [Math.min(a[0], r[0]), Math.min(a[1], r[1]), Math.max(a[2], r[2]), Math.max(a[3], r[3])] : r;
  }
  // What this drawable drew by hand waits on the scratch canvas for the next copy.
  function glNote(d) {
    let r;
    const area = d?.area || d?.box;
    if (area) { const [x0, y0, x1, y1] = area; r = [x0 - 24, y0 - 24, x1 + 24, y1 + 24]; }
    else if (d?.unit) { const e = 170 * Math.max(0.5, z()); r = [d.unit.x - e, d.unit.y - e * 1.4, d.unit.x + e, d.unit.y + e * 0.7]; }
    else { r = [0, 0, innerWidth, innerHeight]; view.stats.glWhole = (view.stats.glWhole || 0) + 1; }
    glCover(r); glFrame.dirty = false;
  }
  function glInsert() {
    const S = glFrame.scene, c = S.scratch, k = c.width / Math.max(1, innerWidth), r = glFrame.area;
    S.insert(c, r[0] * k, r[1] * k, r[2] * k, r[3] * k);
    // A clean slate for the next hand drawing.
    const g = S.scratchCtx; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.restore();
    glFrame.area = null; glFrame.dirty = false;
  }
  // Any 2D drawing on the scratch canvas marks it for laying in.
  function watchScratch(g) {
    if (g.__isoWatched) return; g.__isoWatched = true;
    for (const name of ['fill', 'stroke', 'fillRect', 'strokeRect', 'drawImage', 'fillText', 'strokeText', 'putImageData']) {
      const base = g[name];
      g[name] = function () { glFrame.dirty = true; return base.apply(g, arguments); };
    }
  }
  function drawImage(image, ...args) {
    if (glFrame.mode === 'scene' && !glFrame.hand && glSprite(image, args)) return;
    if (!gpu?.draw(ctx, image, ...args)) ctx.drawImage(image, ...args);
  }
  // Into the game canvas (through the GPU sprite path when it runs), or plainly into another canvas.
  function paint(g, image, ...args) { if (g === ctx) drawImage(image, ...args); else g.drawImage(image, ...args); }
  // Buildings, fences, hay: the picture and, in winter, the snow lying on it (snow-cover-v1).
  // How bright the windows of the building being drawn burn (lit-windows-v1); 0 for all else.
  let lamps = 0;
  function drawScenery(image, ...args) {
    layScenery(image, ...args); coverScenery(image, args);
    if (lamps <= .02) return;
    const C = global.__SNOW_COVER_V1__, lit = global.__LIT_WINDOWS_V1__.over(image, C?.source(image)); if (!lit) return;
    const alpha = ctx.globalAlpha; const at = C.args(lit, image, args);
    ctx.globalAlpha = alpha * lamps; layScenery(lit, ...at); ctx.globalAlpha = alpha; global.__LIT_WINDOWS_V1__.add(lit, at, lamps, true);
  }
  function coverScenery(image, args) {
    const snow = seasonState()?.snow || 0, C = snow > .02 && global.__SNOW_COVER_V1__, over = C && C.over(image);
    if (!over) return;
    const alpha = ctx.globalAlpha; ctx.globalAlpha = alpha * C.depth(image, snow);
    layScenery(over, ...C.args(over, image, args)); ctx.globalAlpha = alpha;
  }
  // A ship heeling in the swell: turned by 'angle' about (px, py).
  function drawHeeled(px, py, angle, image, ...args) {
    if (glFrame.mode === 'scene' && !glFrame.hand && glFrame.scene.lean) {
      glFrame.scene.lean(px, py, angle); try { drawScenery(image, ...args); } finally { glFrame.scene.lean(null); } return;
    }
    gpu?.end(); ctx.save(); ctx.translate(px, py); ctx.rotate(angle); ctx.translate(-px, -py);
    ctx.drawImage(image, ...args); ctx.restore();
  }
  // A man lying on the ground, turned over it about (px, py), where he stood (battle-remains-v1); q: how far down he is.
  function layDown(px, py, id, anim, q, draw) {
    const way = q > 0 && global.__BATTLE_REMAINS_V1__?.lies(id, anim, q); if (!way) return draw(); const [a, b, c, d] = way;
    if (glFrame.mode === 'scene' && !glFrame.hand && glFrame.scene.lay) { glFrame.scene.lay(px, py, a, b, c, d); try { return draw(); } finally { glFrame.scene.lean(null); } }
    gpu?.end(); ctx.save(); ctx.transform(a, b, c, d, px - a * px - c * py, py - b * px - d * py); const was = glFrame.mode; glFrame.mode = 'hand';
    try { return draw(); } finally { gpu?.end(); glFrame.mode = was; ctx.restore(); }
  }
  // Foam and water against a hull: a small picture, see-through by 'alpha'.
  function drawFaint(alpha, image, ...args) { const was = ctx.globalAlpha; ctx.globalAlpha = was * alpha; drawImage(image, ...args); ctx.globalAlpha = was; }
  function layScenery(image, ...args) {
    if (glFrame.mode === 'scene' && !glFrame.hand) {
      // The scaled-down copy the scenery cache keeps (sharp, and a smaller texture).
      const pick = global.__STATIC_SPRITE_CACHE_V1__?.pickArgs(ctx, image, args, glFrame.dpr);
      if (glSprite(pick ? pick.image : image, pick ? pick.args : args)) return;
    }
    if (gpu?.draw(ctx, image, ...args)) return;
    if (global.__STATIC_SPRITE_CACHE_V1__) global.__STATIC_SPRITE_CACHE_V1__.draw(ctx, image, ...args);
    else ctx.drawImage(image, ...args);
  }

  const seasonState = () => global.__SEASONS_V1__?.state();
  function plantImage(prop, kind, wx, wy) {
    const palette = global.__SEASONS_V1__?.paletteFor(kind,wx,wy,seasonState()) || 'base';
    const image = global.__BARE_TREES_V1__?.image(kind,palette) || global.__SEASONAL_PROPS_V1__?.source(prop.late&&palette!=='base'?prop.late:prop.image,palette,kind,hash(Math.round(wx),Math.round(wy))) || prop.image;
    return image;
  }
  const drawPlant = (prop, kind, wx, wy, ...args) => drawScenery(plantImage(prop, kind, wx, wy), ...args);
  function drawSeasonGround(g = ctx) {
    const season=seasonState();view.stats.seasons=season||null;view.stats.seasonGroundDraws=0;global.__BARE_TREES_V1__?.prepare(season);
    if(!season?.groundTint)return;
    const W=frameWidth||innerWidth,H=frameHeight||innerHeight;
    g.save();
    // Snow lies on the islands, not on the sea.
    if(global.__SEA_V1__){g.beginPath();for(const shore of (season.snow>0&&global.__SHORE_DETAIL_V1__?.snowline())||global.__SEA_V1__.islands.map(i=>i.shore)){shore.forEach((p,i)=>i?g.lineTo(sx(p[0]),gy(p[0],p[1])):g.moveTo(sx(p[0]),gy(p[0],p[1])));g.closePath();}g.clip();}
    // Snow takes the green and the brown out of the land before it lies white on it.
    if(season.snow>0){g.globalAlpha=Math.min(1,season.snow)*.8;g.globalCompositeOperation='saturation';g.fillStyle='#888';g.fillRect(0,0,W,H);}
    g.globalAlpha=1;g.globalCompositeOperation='source-over';g.fillStyle=season.groundTint;
    g.fillRect(0,0,W,H);g.restore();
    view.stats.ice=global.__SNOW_COVER_V1__?.ice(g,{sx,gy,zoom:z(),W,H,cover:global.__RIVER_ICE_V1__?.cover()||0})||0;view.stats.seasonGroundDraws=1;
    global.__LAKE_ART_V1__?.ice(g,(x,y)=>[sx(x),gy(x,y)],z(),global.__RIVER_ICE_V1__?.cover()||0,W,H);
  }

  const hash = (a, b) => { let h = Math.imul(a * 374761393 + b * 668265263, 1274126177) >>> 0; h ^= h >>> 13;
    return (Math.imul(h, 1103515245) >>> 0) / 4294967296; };
  // Game facing/heading (radians, y down) -> sprite direction index.
  const dirOf = a => ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;

  // ---- projection ----
  // Reading window dimensions in every projected point can repeatedly enter
  // the layout engine. A frame has one viewport; input outside a frame reads live.
  let frameWidth = 0, frameHeight = 0, frameBorder = 0;
  const z = () => camera.zoom;
  const sx = wx => (wx - camera.x) * z() + (frameWidth || innerWidth) / 2;
  const sy = wy => (wy - camera.y) * z() * SQ + (frameHeight || innerHeight) / 2;
  const spriteK = () => z() * PPM / SPRITE_PPM;
  // Seen from farther off the men are drawn a little larger than life, so a rank still reads as men.
  const menK = () => { const t = Math.max(0, Math.min(1, (1.25 - z()) / .55)); return spriteK() * (1 + .16 * t * t * (3 - 2 * t)); };
  // Relief: ground heights from the Blender ground (ground.json "relief", metres
  // on a grid in game metres, stored as cm). A point h metres up shows h*LIFT
  // higher on screen, so everything standing on the ground is lifted by it.
  function heightPx(wx, wy) {
    const h = naturalPx(wx, wy), fort = global.__FORTRESS_V1__;
    return fort && view.relief ? fort.level(wx, wy, h, naturalPx) : h;
  }
  function naturalPx(wx, wy) {
    const R = view.relief; if (!R) return 0;
    const fj = (wx / PPM - R.x0) / R.cell, fi = (wy / PPM - R.y0) / R.cell;
    const j = Math.min(Math.max(Math.floor(fj), 0), R.cols - 2), i = Math.min(Math.max(Math.floor(fi), 0), R.rows - 2);
    const u = Math.min(Math.max(fj - j, 0), 1), v = Math.min(Math.max(fi - i, 0), 1), H = R.cm, c = R.cols;
    const top = H[i * c + j] * (1 - u) + H[i * c + j + 1] * u, bottom = H[(i + 1) * c + j] * (1 - u) + H[(i + 1) * c + j + 1] * u;
    return (top * (1 - v) + bottom * v) / 100 * PPM;
  }
  const liftAt = (wx, wy) => heightPx(wx, wy) * LIFT * z();
  const gy = (wx, wy) => sy(wy) - liftAt(wx, wy);
  // Flat inverse (the ground image itself), and the inverse onto the relief: the
  // ground point whose lifted screen position is (px, py). Raised ground shows
  // higher, so that point lies south of the flat one; found by bisection.
  const flatScreenToWorld = (px, py) => ({ x: (px - (frameWidth || innerWidth) / 2) / camera.zoom + camera.x, y: (py - (frameHeight || innerHeight) / 2) / (camera.zoom * SQ) + camera.y });
  function isoScreenToWorld(px, py) {
    const p = flatScreenToWorld(px, py);
    if (!view.relief) return p;
    let lo = p.y, hi = p.y + (view.relief.maxM + 1) * PPM * LIFT / SQ;
    for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (gy(p.x, mid) < py) lo = mid; else hi = mid; }
    return { x: p.x, y: (lo + hi) / 2 };
  }
  function isoWorldToScreen(wx, wy) { return { x: sx(wx), y: gy(wx, wy) }; }

  // The home base can be relocated into its village, well west of the soldiers.
  // Fit the starting force as well as the base on a phone, rather than centring
  // on the base alone. Only boot and a new battle may change this framing;
  // streaming assets and ordinary frames must leave the player's camera alone.
  function frameStartingForce() {
    if (!global.matchMedia('(pointer:coarse),(max-width:860px)').matches) return;
    const men = units.filter(u => !u.dead && u.side === 'france');
    if (!men.length) return;
    const bounds = men.map(u => ({ x: u.x, y: u.y * SQ - heightPx(u.x, u.y) * LIFT,
      halfWidth: 28, above: u.type === 'cavalry' ? 65 : 48, below: 12 }));
    const home = buildings.find(b => !b.dead && b.side === 'france' && b.type === 'towncenter');
    if (home) bounds.push({ x: home.x, y: home.y * SQ - heightPx(home.x, home.y) * LIFT,
      halfWidth: home.w * 0.8, above: home.h * SQ + 90, below: home.h * SQ });
    const left = Math.min(...bounds.map(p => p.x - p.halfWidth));
    const right = Math.max(...bounds.map(p => p.x + p.halfWidth));
    const top = Math.min(...bounds.map(p => p.y - p.above));
    const bottom = Math.max(...bounds.map(p => p.y + p.below));
    const hudBottom = Math.max(document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0,
      document.getElementById('isoOverviewToggle')?.getBoundingClientRect().bottom || 0);
    const hudTop = document.querySelector('.bottombar')?.getBoundingClientRect().top || innerHeight;
    const screenTop = hudBottom + 20, screenBottom = Math.max(screenTop + 80, hudTop - 20);
    camera.zoom = Math.max(0.42, Math.min(0.72, (innerWidth - 48) / Math.max(1, right - left),
      (screenBottom - screenTop) / Math.max(1, bottom - top)));
    camera.x = (left + right) / 2;
    camera.y = ((top + bottom) / 2 - ((screenTop + screenBottom) / 2 - innerHeight / 2) / camera.zoom) / SQ;
    clampCamera();
  }
  // Men on a hill are drawn higher than the flat map has them: a look at them by the map's own measure left
  // them under the top bar, or off a phone's screen altogether.
  const flatLook = global.lookAtPlace;
  global.lookAtPlace = function lookAtPlaceIso(x, y) {
    if (!view.on) return flatLook(x, y);
    camera.x = x; camera.y = y - heightPx(x, y) * LIFT / SQ; clampCamera();
  };
  const topDown = { s2w: screenToWorld, w2s: worldToScreen };
  // The field is seen at a slant, so a screen reaches twice as far north and south as the game's own clamp
  // reckons with, and beside the map lay a wide strip of bare paper. Here its edge comes no further in than
  // the bars over it: far enough to bring everything on the map clear of them.
  const EDGE_TOP = 64, EDGE_FOOT = 120, flatClamp = clampCamera;
  let clampW = innerWidth, clampH = innerHeight; addEventListener('resize', () => { clampW = innerWidth; clampH = innerHeight; });
  // High ground at the north edge stands up over the edge itself; the camera may follow it there. How far,
  // per strip of the map, reckoned once from the relief.
  const STRIP = 200; let northOf = null, north = [];
  function northEdge(x) {
    if (!view.relief) return 0;
    if (northOf !== view.relief) {
      northOf = view.relief; north = [];
      for (let X = 0; X <= WORLD.width + STRIP; X += STRIP) { let top = 0; for (let Y = 0; Y < 1600; Y += 50) top = Math.min(top, Y - naturalPx(Math.min(X, WORLD.width), Y) * LIFT / SQ); north.push(top); }
    }
    const t = Math.max(0, Math.min(WORLD.width, x)) / STRIP, i = Math.floor(t); return north[i] + (north[i + 1] - north[i]) * (t - i);
  }
  global.clampCamera = function clampCameraIso() {
    if (!view.on) return flatClamp();
    const zy = camera.zoom * SQ, halfW = clampW / (2 * camera.zoom), high = WORLD.height - (clampH / 2 - EDGE_FOOT) / zy;
    camera.x = Math.max(halfW, Math.min(WORLD.width - halfW, camera.x));
    const low = (clampH / 2 - EDGE_TOP) / zy + northEdge(camera.x);
    camera.y = low > high ? (low + high) / 2 : Math.max(low, Math.min(high, camera.y));
  };

  // ---- atlases (the lab's, half resolution unless ?hd=1) ----
  const loadImage = src => new Promise((res, rej) => { const im = new Image(); im.onload = async () => { try { await im.decode(); res(im); } catch (error) { rej(error); } };
    im.onerror = () => rej(new Error('iso: ontbreekt ' + src)); im.src = src; });
  function loadSheet(prefix, kind) {
    const dir = ASSETS + 'sprites/iso/';
    return fetch(dir + prefix + '_iso_' + kind + '_atlas.json').then(r => { if (!r.ok) throw new Error('iso: atlas ' + prefix + ' ' + kind); return r.json(); })
      .then(sheet => { const half = !HD && sheet.meta.half;
        return loadImage(dir + (half ? half.image : sheet.meta.image)).then(image => ({ sheet, image, boxes: global.__ISO_SPRITE_BOXES__?.[kind], scale: half ? half.scale : 1,
          fullSrc: half ? dir + sheet.meta.image : null, halfScale: half ? half.scale : 1 })); });
  }
  // Sharp sprites where they are seen: the half-size sheets are light enough for a
  // phone, but drawn larger than they are (most of all zoomed in) they look soft.
  // A sheet that is drawn magnified gets its full-size figures in the background, cut out of the
  // empty cells around them (iso-sprite-boxes) and laid close together: that takes a third of the
  // room. A phone keeps them a little smaller, hardly more than the half-size sheet takes: sharp enough for its screen. The big picture itself is let
  // go at once. One not drawn magnified for a while (unseen, or seen from far) goes again; a budget
  // keeps them to those on screen, and who asked his browser to save data keeps the half-size ones.
  const SHARP_AT = 1.12, SHARP_IDLE_MS = 20000;
  const SHARP_BUDGET = (navigator.connection?.saveData ? 0 : MOBILE_RENDER ? 60 : 240) * 2 ** 20, SHARP_WIDTH = 1024, CLOSE = MOBILE_RENDER ? .85 : 1;
  const sharp = { parts: new Set(), bytes: 0, loading: 0, loaded: 0, dropped: 0, sweptAt: 0, now: 0 };
  // Where every motion goes: a strip of its frames beside each other, the strips in rows, the tall ones first.
  function closePlan(part) {
    if (part.plan) return part.plan;
    const at = {}, strips = Object.entries(part.sheet.animations).map(([anim, names]) => {
      const fr = part.sheet.frames[names[0]].frame, b = part.boxes?.[anim] || [0, 0, fr.w, fr.h]; const step = Math.ceil(b[2] * CLOSE) + 2; return { anim, names, b, step, w: step * names.length, h: Math.ceil(b[3] * CLOSE) + 2 };
    }).sort((a, b) => b.h - a.h || b.w - a.w);
    const width = Math.max(SHARP_WIDTH, ...strips.map(q => q.w)); let x = 0, y = 0, row = 0;
    for (const q of strips) { if (x + q.w > width) { x = 0; y += row; row = 0; } at[q.anim] = { x: x + 1, y: y + 1, b: q.b, step: q.step, names: q.names }; x += q.w; row = Math.max(row, q.h); }
    return part.plan = { at, width, height: y + row };
  }
  const bytesOf = part => { const p = closePlan(part); return p.width * p.height * 4; };
  const breathe = () => new Promise(done => setTimeout(done));
  async function layClose(part) {
    const image = await loadImage(part.fullSrc), plan = closePlan(part), c = document.createElement('canvas'); c.width = plan.width; c.height = plan.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; let t = performance.now();
    for (const q of Object.values(plan.at)) {
      q.names.forEach((name, i) => { const fr = part.sheet.frames[name].frame, b = q.b; g.drawImage(image, fr.x + b[0], fr.y + b[1], b[2], b[3], q.x + i * q.step, q.y, b[2] * CLOSE, b[3] * CLOSE); });
      if (performance.now() - t > 4) { await breathe(); t = performance.now(); }
    }
    // On the graphics chip before the first man is drawn with it.
    const S = global.__ISO_GL_SCENE_V1__; if (S?.active()) for (const next = S.warm(c); next();) await breathe();
    return c;
  }
  function sharpen(part, now) {
    if (sharp.loading >= 1 || part.noSharp || !SHARP_BUDGET) return;
    const need = bytesOf(part);
    // Make room: the sheets least recently drawn (not in the last two seconds) go back to half size.
    if (sharp.bytes + need > SHARP_BUDGET) {
      for (const q of [...sharp.parts].sort((a, b) => a.used - b.used)) {
        if (sharp.bytes + need <= SHARP_BUDGET || now - q.used < 2000) break;
        soften(q);
      }
      if (sharp.bytes + need > SHARP_BUDGET) return;
    }
    part.sharpening = true; sharp.bytes += need; sharp.loading++;
    layClose(part).then(image => { part.close = image; sharp.parts.add(part); sharp.loaded++; })
      .catch(() => { sharp.bytes -= need; part.noSharp = true; })
      .finally(() => { sharp.loading--; part.sharpening = false; });
  }
  function soften(part) {
    if (!sharp.parts.delete(part)) return;
    part.close.width = part.close.height = 0; part.close = null; sharp.bytes -= bytesOf(part); sharp.dropped++;
  }
  function sweepSharp(now) {
    if (now - sharp.sweptAt < 5000) return;
    sharp.sweptAt = now;
    for (const q of [...sharp.parts]) if (now - q.used > SHARP_IDLE_MS) soften(q);
  }
  function indexAtlas(parts) {
    const byAnim = new Map();
    for (const p of parts) for (const a of Object.keys(p.sheet.animations)) byAnim.set(a, p);
    return { ...parts[0], byAnim };
  }
  // Lichte modus: the sheets of rarer moments (horse at the gallop and in the
  // melee, a gunner's march and fall) wait until one is first drawn (lateParts).
  const LATE = new Set(['cavfight', 'gunner2']), lateParts = new Map();
  const load = (key, kinds) => {
    const now = LIGHT ? kinds.filter(k => !LATE.has(k)) : kinds, later = kinds.filter(k => !now.includes(k));
    return Promise.all(now.map(k => loadSheet(key, k))).then(indexAtlas)
      .then(a => { a.key = key; view.atlases[key] = a; if (later.length) lateParts.set(key, later); });
  };
  // Load a sheet's late parts into its atlas (once).
  function loadLate(atlas) {
    const kinds = lateParts.get(atlas.key); if (!kinds || atlas.lateLoading) return;
    atlas.lateLoading = true;
    Promise.all(kinds.map(k => loadSheet(atlas.key, k)))
      .then(parts => { for (const p of parts) for (const a of Object.keys(p.sheet.animations)) atlas.byAnim.set(a, p); lateParts.delete(atlas.key); view.stats.lateSheets = (view.stats.lateSheets || 0) + parts.length; })
      .catch(error => console.warn('iso: later blad', atlas.key, error))
      .finally(() => { atlas.lateLoading = false; });
  }
  // Until it is in: the nearest move the sheet already has.
  const STAND_IN = { gallop: 'trot', slash: 'trot', rear: 'idle', die: 'idle', diefwd: 'idle', dieside: 'idle', march: 'haul' };
  const INFANTRY = ['infantry', 'fallen', 'combat', 'morale'];
  // A gun's model (troops-v1) by its sprite suffix.
  const GUN_MODEL = { heavy12: '12', howitzer: 'h', horseart: 'l' };
  // The soldiers' sheets go to the graphics chip while the loading panel still stands; in the
  // first seconds of a battle each new move cost a hitch. In short turns, a second and a half at most.
  async function warmSheets() {
    const S = global.__ISO_GL_SCENE_V1__; if (!S?.active()) return;
    const images = new Set(); for (const atlas of Object.values(view.atlases)) for (const part of atlas.byAnim.values()) images.add(part.image);
    let turns = 0, t = performance.now(); const end = t + 1500;
    for (const image of images) for (const next = S.warm(image); next();) {
      const now = performance.now(); if (now > end) return;
      if (now - t > 12 || ++turns % 8 === 0) { await new Promise(done => setTimeout(done)); t = performance.now(); }
    }
  }
  async function loadAll() {
    const panel = document.createElement('section'); panel.id = 'isoLoading';
    panel.setAttribute('role', 'status'); panel.setAttribute('aria-live', 'polite');
    const label = document.createElement('div'), progress = document.createElement('progress');
    label.textContent = 'Slagveld voorbereiden…'; label.className = 'loading-label';
    // Something to read meanwhile: what one kind of soldier is good and bad at.
    const tip = document.createElement('p'), kinds = Object.values(global.NRTS_CONFIG?.troops?.kinds || {}).filter(k => k.pro && k.con), kind = kinds[Math.floor(performance.now()) % (kinds.length || 1)];
    if (kind) { const b = document.createElement('b'); b.textContent = kind.label; tip.className = 'loading-tip'; tip.append(b, `Sterk: ${kind.pro}.`, document.createElement('br'), `Zwak: ${kind.con}.`); }
    panel.append(label, progress, tip); document.body.appendChild(panel); canvas.setAttribute('aria-busy', 'true');
    const first = NP.map(p => () => load(p, INFANTRY));
    for (const p of NP) first.push(() => load(p + 'o', ['officer']), () => load(p + 'd', ['drummer']),
      () => load(p + 'c', ['cavalry', 'cavfight']), () => load(p + 'g', ['gun']), () => load(p + 'a', ['gunner', 'gunner2']));
    first.push(loadProps, loadVillage, loadGround, loadNationProps, ...NP.map(p => () => load(NATIONS.look(p, 'w'), ['worker'])));      // each country its own peasants
    assetState.total = first.length; progress.max = first.length; progress.value = 0;
    let index = 0;
    try {
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (index < first.length) { const job = first[index++]; await job(); assetState.completed++; progress.value = assetState.completed; }
      }));
      await warmSheets();
      assetState.ready = true; global.__ISO_ASSETS_READY__ = true; global.__POWDER_SMOKE_ART_V1__?.warm(); marks?.warm();
      global.RTS_VERSION_INFO?.finalizeBoot();
      canvas.setAttribute('aria-busy', 'false'); panel.remove(); frameStartingForce(); global.__PLAYER_TEXT__?.placeOverview();
    } catch (error) {
      assetState.failed++; label.textContent = 'Het slagveld kon niet volledig laden. Controleer je verbinding en probeer opnieuw.';
      progress.remove(); const retry = document.createElement('button'); retry.textContent = 'Opnieuw laden';
      retry.onclick = () => location.reload(); panel.appendChild(retry); console.warn('iso: laden', error); return;
    }
    // Lichte modus: no uniform or horse-colour variations (the base sheets stand
    // in for them, as they do until variations arrive), only the troop types.
    // Troop types' own sheets (grenadiers, horse, guns) come when such a unit
    // first appears on the field (want, below), not all at the start.
    const looks = LIGHT ? NP
      : NP.flatMap(p => (WHOLE.includes(p) ? ['', '2', '3', '4', '5'] : ['', '4', '5']).map(l => p + l)).concat(global.NRTS_CONFIG?.troops ? NP.flatMap(p => p === 'br' ? ['br6'] : [p + '6', p + '7']) : []);
    const horse = LIGHT ? [] : WHOLE.flatMap(p => [p + 'c2', p + 'co']).concat(global.NRTS_CONFIG?.troops ? NP.flatMap(p => p === 'br' ? ['brcg'] : [p + 'ck', p + 'cl']) : []);
    const guns = !LIGHT && global.NRTS_CONFIG?.troops ? WHOLE.flatMap(p => Object.values(GUN_MODEL).map(m => [p + 'g' + m, 'gun' + m])) : [];
    // Base digging and wildlife first; cosmetic uniform variations follow in two bounded streams.
    const extra = (LIGHT ? [] : looks).map(k => () => loadSheet(k, 'dig').then(part => { view.atlases[k + ':dig'] = indexAtlas([part]); }))
      .concat(global.NRTS_CONFIG?.wildlife && !LIGHT ? [() => load('wds', ['stag']), () => load('wdh', ['hind']), () => load('wrb', ['rabbit'])] : [])
      .concat(looks.filter(k => k.length > 2).map(k => () => load(k, INFANTRY)))
      .concat(horse.map(k => () => load(k, ['cavalry', 'cavfight'])))
      .concat(guns.map(([k, kind]) => () => load(k, [kind])));
    assetState.background = extra.length; let next = 0;
    await Promise.all([0, 1].map(async worker => {
      while (next < extra.length) {
        await new Promise(resolve => {
          if (global.__FRAME_WORK_V1__) global.__FRAME_WORK_V1__.enqueue('assets:' + worker, resolve, { maxDelayMs: 500 });
          else setTimeout(resolve, 0);
        });
        const job = extra[next++]; if (!job) break;
        try { await job(); } catch (error) { assetState.failed++; console.warn('iso: extra afbeelding', error); }
        assetState.background--;
      }
    }));
  }
  const plantKinds = new Set(['oak', 'beech', 'birch', 'poplar', 'pine', 'spruce', 'willow', 'hazel', 'bush', 'hawthorn', 'fern', 'field_bare', 'field_young', 'field_ripe', 'fascine_wall']);
  function loadProps() {
    return fetch(ASSETS + 'iso/props/props.json').then(r => r.json()).then(m => Promise.all(Object.entries(m.props)
      .map(([kind, meta]) => loadImage(ASSETS + 'iso/props/' + meta.image).then(image => { view.props[kind] = { ...meta, image }; if (!plantKinds.has(kind)) global.__SNOW_COVER_V1__?.register(image, kind); }))))
      // The other shrubs (shrubs-v1); without their sheet the plain bush stands in their place.
      .then(() => global.__SHRUBS_V1__?.load(ASSETS + 'iso/shrubs/', loadImage, view.props).catch(() => { for (const k of global.__SHRUBS_V1__.KINDS) view.props[k] = view.props.bush; }));
  }
  // The buildings of the countries in this battle (scripts/iso_nation_buildings.py); without one of them the common picture stands.
  function loadNationProps() {
    if (NP.every(p => p === 'fr')) return null;
    const dir = ASSETS + 'iso/nations/';
    return fetch(dir + 'props.json').then(r => r.json()).then(m => Promise.all(Object.entries(m.props).filter(([kind]) => NATIONS.wantsProp(kind))
      .map(([kind, meta]) => loadImage(dir + meta.image).then(image => { view.props[kind] = { ...meta, image, nation: true }; global.__SNOW_COVER_V1__?.register(image, kind); }))))
      .catch(error => console.warn('iso: gebouwen van het land', error));
  }
  // The picture of a building for whoever owns it.
  function propFor(base, owner) {
    const kind = NATIONS.building(base, owner); if (view.props[kind]) return kind;
    const other = base + '_' + NATIONS.near(owner); return view.props[other] ? other : view.props[base] ? base : kind;
  }
  // The whole battlefield rendered in Blender (scripts/render-iso-gamemap.py).
  function loadGround() {
    const dir = ASSETS + (global.__BATTLE_MAP__ ? `iso/maps/${global.__BATTLE_MAP__.id}/` : 'iso/game/');
    // Lichte modus: the same ground as WebP (scripts/make-light-assets.py), half the bytes.
    return fetch(dir + 'ground.json').then(r => { if (!r.ok) throw new Error('iso: grond ontbreekt'); return r.json(); }).then(meta => meta && loadImage(dir + (LIGHT ? 'ground-light.webp' : meta.image))
      .then(img => {
        view.ground = { ...meta, img, dir, k: meta.pxPerM / meta.gamePxPerM, pad: meta.padTop || 0 };
        const R = meta.relief;
        if (R && R.data) {
          const bytes = Uint8Array.from(atob(R.data), ch => ch.charCodeAt(0));
          view.relief = { ...R, data: null, cm: new Uint16Array(bytes.buffer, 0, R.cols * R.rows) };
          installHeightSight();
        }
        if (global.__FORT_GLACIS_V1__) view.ground.img = global.__FORT_GLACIS_V1__.ground(img, meta, (x, y) => liftAt(x, y) / z());
        view.woodTrees = null;
        // The staff map over unseen ground is drawn from the same data; without it the paper stays blank.
        return fetch(dir + 'gamemap.json').then(r => r.json()).then(data => { view.mapData = data; }).catch(e => console.warn('iso: stafkaart', e));
      }))
      ;
  }
  // Village buildings: one sheet per kind with 16 headings (scripts/render-iso-village.py).
  function loadVillage() {
    const dir = ASSETS + 'iso/village/';
    // Lichte modus: eight headings instead of sixteen (scripts/make-light-village.py), half the bytes.
    return fetch(dir + (LIGHT ? 'village-light.json' : 'village.json')).then(r => r.json()).then(m => Promise.all(Object.entries(m.kinds)
      .map(([kind, meta]) => loadImage(dir + meta.image).then(image => { global.__SNOW_COVER_V1__?.register(image, (LIGHT ? 'light-' : 'village-') + kind); return [kind, { ...meta, image }]; })))
      .then(list => { view.village = { kinds: Object.fromEntries(list), pxPerM: m.pxPerM, headings: m.headings }; }))
      ;
  }
  const villageHouses = () => (global.VILLAGE_SCENERY_V4 || global.__VILLAGE_SCENERY_V4_DATA__ || []).flatMap(v => v.houses || []);
  // The model's door side is its -y; the game's road side is local -y for side > 0
  // (+y otherwise), with y pointing down: that gives the model's heading.
  function headingOf(house, n) {
    // The front faces the house's gate on the road when the game gives one.
    let front = house.side > 0 ? -1 : 1;
    if (Number.isFinite(house.accessX)) {
      const v = -(house.accessX - house.x) * Math.sin(house.angle) + (house.accessY - house.y) * Math.cos(house.angle);
      if (Math.abs(v) > 1) front = v < 0 ? -1 : 1;
    }
    const a = front < 0 ? Math.PI - house.angle : -house.angle;
    return ((Math.round(a / (2 * Math.PI / n)) % n) + n) % n;
  }
  const strHash = text => { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  // Half the cottages are whitewashed under red tiles, some farmhouses are stone under slate.
  function kindOf(house) {
    const kinds = view.village.kinds, k = house.kind || 'cottage', r = strHash(String(house.id || house.x + ':' + house.y));
    if (k === 'cottage' && kinds.cottage2 && r < 0.5) return 'cottage2';
    if (k === 'farmhouse' && kinds.farmhouse2 && r < 0.4) return 'farmhouse2';
    return k;
  }
  // Game pixels per model metre for a house (its footprint length, enlarged).
  const houseScale = (house, meta) => house.w * VILLAGE_SCALE / meta.lengthM;
  const inHouses = new Map();   // house id -> [unit, info] of the men inside, this frame
  // A held house: at every man's place a loophole (at first a window he has
  // knocked out), his musket through it, and planks nailed across the door.
  // A house shot to pieces is blackened; drawBuildingDamage makes it burn.
  // All but the muskets stands still: it is painted once on a picture (fittings), and a musket is a picture that turns.
  // By hand each frame it was two dozen shapes and a copy of that part of the screen to the graphics chip.
  function heldHouse(house, wall, size = 1) {
    const S = global.__STRONGPOINT_V1__, s = S?.state(house); if (!s) return;
    const men = inHouses.get(house.id); if (!men || z() < .4) return;
    const px = PPM * z() * size, X = sx(house.x), Y = gy(house.x, house.y), pic = fittings(house, s, men, wall / z(), size);
    if (pic) layScenery(pic.canvas, X + pic.x * z(), Y + pic.y * z(), pic.w * z(), pic.h * z());
    for (const [u, m] of men) {
      const p = u.housePost, nx = Math.cos(p.facing), ny = Math.sin(p.facing); if (ny < .12) continue;   // the far walls are out of view
      const hx = sx(p.x + nx * 4), hy = gy(p.x + nx * 4, p.y + ny * 4) - wall;
      // The barrel follows his aim as far as the opening lets it; it kicks back when he fires, and is in while he loads.
      const turn = Math.max(-.7, Math.min(.7, Math.atan2(Math.sin(u.facing - p.facing), Math.cos(u.facing - p.facing)))), a = p.facing + turn, loading = u.reload > 0 && (TYPES[u.type].reload - u.reload) < TYPES[u.type].reload * .75;
      m.poke = (m.poke ?? 1) + ((loading ? .15 : 1) - (m.poke ?? 1)) * .15; const l = .8 * px * m.poke, ex = Math.cos(a) * l, ey = Math.sin(a) * SQ * l;
      const M = musketPicture(ex < 0), k = Math.hypot(ex, ey) / M.long, thick = Math.max(1, .085 * px) / M.wood;
      turned(hx, hy, Math.atan2(ey, ex) - (ex < 0 ? Math.PI : 0), M.canvas, hx - M.x * k, hy - M.y * thick, M.canvas.width * k, M.canvas.height * thick);
      view.stats.loopholes = (view.stats.loopholes || 0) + 1;
    }
    if (s.bar > 0 && Math.sin(S.door(house).facing) >= .12) view.stats.barred = (view.stats.barred || 0) + 1;
  }
  // A small picture turned by 'angle' about (px, py).
  function turned(px, py, angle, image, ...args) {
    if (glFrame.mode === 'scene' && !glFrame.hand && glFrame.scene.lean) {
      glFrame.scene.lean(px, py, angle); try { layScenery(image, ...args); } finally { glFrame.scene.lean(null); } return;
    }
    gpu?.end(); ctx.save(); ctx.translate(px, py); ctx.rotate(angle); ctx.translate(-px, -py); ctx.drawImage(image, ...args); ctx.restore();
  }
  // A barrel lying to the right of (x, y), or to the left of it, for the stock is always below: 'long' from there to
  // the muzzle, its stock 'wood' thick.
  const musketPics = [null, null];
  function musketPicture(left) {
    const have = musketPics[+left]; if (have) return have;
    const c = document.createElement('canvas'), g = c.getContext('2d'), x = left ? 102 : 8, way = left ? -94 : 94; c.width = 110; c.height = 20; g.lineCap = 'round';
    for (const [color, wide, far, up] of [['#4a2f1c', 10, .7, 0], ['#aab0b6', 5.6, 1, 2.4]]) { g.strokeStyle = color; g.lineWidth = wide; g.beginPath(); g.moveTo(x, 11 - up); g.lineTo(x + way * far, 11 - up); g.stroke(); }
    return musketPics[+left] = { canvas: c, x, y: 11, long: 94, wood: 10 };
  }
  // The openings and the barred door of a house, as large as the zoom asks (in steps, as the scenery cache does);
  // x, y, w, h in world px from where the house stands on the screen. Made anew when something about them changes.
  const fitted = new Map();
  function fittings(house, s, men, wall, size) {
    const door = s.bar > 0 ? global.__STRONGPOINT_V1__.door(house) : null, done = s.bar >= .6 ? 1 : Math.ceil(s.bar * 32) / 32, cut = s.cut >= 1, board = s.bar >= .5;
    const posts = []; for (const [u] of men) if (Math.sin(u.housePost.facing) >= .12) posts.push(u.housePost);
    if (!posts.length && !door) return null;
    if (door) askBars();
    const level = 2 ** (Math.ceil(Math.log2(z() * canvas.width / Math.max(1, innerWidth)) * 4) / 4);
    let key = `${level}|${cut}|${board}|${done}|${!!BAR.image}|${wall.toFixed(2)}`; for (const p of posts) key += `|${Math.round(p.x)},${Math.round(p.y)},${p.facing.toFixed(2)}`;
    const old = fitted.get(house.id); if (old?.key === key) return old;
    if (fitted.size > 40) fitted.clear();
    // World px on the screen at zoom 1, from the foot of the house.
    const px = PPM * size, up = (x, y) => heightPx(x, y) * LIFT, foot = up(house.x, house.y), at = (x, y) => [x - house.x, (y - house.y) * SQ - up(x, y) + foot];
    const holes = posts.map(p => { const nx = Math.cos(p.facing), ny = Math.sin(p.facing), [x, y] = at(p.x + nx * 4, p.y + ny * 4); return { x, y: y - wall, nx, ny, facing: p.facing }; });
    const off = house.out ? 11 : 7, d = door && Math.sin(door.facing) >= .12 ? at(door.x - Math.cos(door.facing) * (off - 3), door.y - Math.sin(door.facing) * (off - 3)) : null, room = px * 2.2;
    const xs = holes.map(h => h.x), ys = holes.map(h => h.y); if (d) { xs.push(d[0]); ys.push(d[1]); } if (!xs.length) return null;
    const x0 = Math.min(...xs) - room, y0 = Math.min(...ys) - room, w = Math.max(...xs) + room - x0, h = Math.max(...ys) + room - y0;
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.ceil(w * level); c.height = Math.ceil(h * level); g.scale(level, level); g.translate(-x0, -y0);
    for (const q of holes) {
      const ax = -q.ny, ay = q.nx * SQ, W = (cut ? .075 : .13) * px, H = (cut ? .2 : .17) * px;
      const quad = (kw, kh, color) => { g.fillStyle = color; g.beginPath(); g.moveTo(q.x - ax * W * kw, q.y - ay * W * kw - H * kh); g.lineTo(q.x + ax * W * kw, q.y + ay * W * kw - H * kh); g.lineTo(q.x + ax * W * kw, q.y + ay * W * kw + H * kh); g.lineTo(q.x - ax * W * kw, q.y - ay * W * kw + H * kh); g.closePath(); g.fill(); };
      quad(1.9, 1.3, cut ? 'rgba(188,176,150,.75)' : 'rgba(92,66,42,.95)'); quad(1, 1, 'rgba(18,14,12,.96)');
      if (board) barPicture(g, BAR.board, q.facing, q.x, q.y + .6 * .866 * px * .8, px * .8);       // a board above and one below the opening
    }
    if (d) barredDoor(g, door, d[0], d[1], done, px * .72);
    const pic = { key, canvas: c, x: x0, y: y0, w: c.width / level, h: c.height / level }; fitted.set(house.id, pic); return pic;
  }
  // What stands before a barred door, and the boards over a window: rendered with the houses' own camera and light
  // (scripts/render-iso-house-bar.py), for sixteen ways the wall can face. Fetched when the first house is barred.
  const BAR = { w: 128, h: 104, x: 64, y: 66, low: 0, full: 1, board: 2, image: null, asked: false };
  function askBars() { if (!BAR.asked) { BAR.asked = true; loadImage(ASSETS + 'iso/fieldworks/housebar.webp').then(image => { BAR.image = image; }).catch(() => {}); } }
  function barPicture(g, row, facing, x, y, px, alpha = 1) {
    if (!BAR.image) return; const k = px / SPRITE_PPM, i = Math.max(0, Math.min(15, Math.floor(Math.atan2(Math.sin(facing), Math.cos(facing)) / Math.PI * 16))), a = g.globalAlpha;
    g.globalAlpha = a * alpha; g.drawImage(BAR.image, i * BAR.w, row * BAR.h, BAR.w, BAR.h, x - BAR.x * k, y - BAR.y * k, BAR.w * k, BAR.h * k); g.globalAlpha = a;
  }
  function barredDoor(g, d, x, y, done, px) {
    const nx = Math.cos(d.facing), ny = Math.sin(d.facing);
    g.fillStyle = 'rgba(30,38,66,.26)'; g.beginPath(); g.ellipse(x + nx * .5 * px + .15 * px, y + ny * .3 * px, (.45 + .75 * Math.abs(ny)) * px, (.3 + .3 * Math.abs(nx)) * px, 0, 0, 7); g.fill();
    if (done < .6) barPicture(g, BAR.low, d.facing, x, y, px, Math.min(1, done * 4)); else barPicture(g, BAR.full, d.facing, x, y, px);
  }
  // Shot to pieces and burnt out: walls sooty, the roof fallen in between its charred rafters. Made once a house.
  const ruins = new Map();
  function ruinOf(house, meta, f, heading, share = .56, cut = 0) {
    const key = house.id + ':' + heading; if (ruins.has(key)) return ruins.get(key);
    const c = document.createElement('canvas'); c.width = Math.ceil(f.w); c.height = Math.ceil(f.h); const g = c.getContext('2d');
    g.drawImage(meta.image, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h); if (cut) g.clearRect(0, 0, c.width, c.height * cut);
    // The shadow on the ground is see-through and must stay as it is: work on the solid picture only.
    const solid = g.getImageData(0, 0, c.width, c.height), d = solid.data; let top = c.height, low = 0, left = c.width, right = 0;
    for (let i = 3, n = 0; i < d.length; i += 4, n++) if (d[i] > 200) { const y = n / c.width | 0, x = n % c.width; if (y < top) top = y; if (y > low) low = y; if (x < left) left = x; if (x > right) right = x; }
    const seed = strHash(house.id), W = right - left, H = low - top, roof = top + H * share, noise = (x, y) => Math.sin(x * .061 + seed * 40) + Math.sin(y * .083 + x * .027 + seed * 17) + .6 * Math.sin(x * .19 + y * .13 + seed * 9);
    for (let y = top; y <= low; y++) for (let x = left; x <= right; x++) {
      const i = (y * c.width + x) * 4; if (d[i + 3] < 200) continue; const n = noise(x, y), high = 1 - (y - top) / H;
      let k = .62 - high * .26 + n * .05;                                           // soot, thicker higher up
      if (y < roof && n > -.55 + Math.max(0, (y - roof + H * .12) / (H * .12)) * 1.6) { const beam = Math.abs(((x - left) + (y - top) * .18) % 15 - 7) < 1.6 || Math.abs((y - top) % 27 - 13) < 1.3; k = beam ? .3 : .09 + .03 * n; }
      const grey = (d[i] + d[i + 1] + d[i + 2]) / 3; for (let q = 0; q < 3; q++) d[i + q] = (d[i + q] * .45 + grey * .55) * k * [1.04, 1, .96][q];
    }
    g.putImageData(solid, 0, 0); ruins.set(key, c); return c;
  }
  // The houses in the yard of a fortress, drawn by fortress-art-v1: what a garrison or a fire adds to them.
  function yardHouse(f, name, image, [, x, y, w, h]) {
    const S = global.__STRONGPOINT_V1__; if (!S?.held().size) return null;
    const house = S.yard(f).find(q => q.kind === name), s = house && S.state(house); if (!s) return null;
    const held = inHouses.has(house.id); if (!held && !s.ruin) return null;
    return { held, ruin: s.ruin ? ruinOf(house, { image }, { x, y, w, h }, 0, name === 'barracks' ? .74 : .56) : null, after: held ? () => heldHouse(house, 1.25 * PPM * LIFT * z(), 1.35) : null };
  }
  // The buildings of landmarks-v1. The mill's sails turn until men have shut themselves up in it or shells have struck it.
  // `wall`: px above the ground where the loopholes are; `left`: the share of it shot away in a ruin, `burnt` how far down the fire went, `cut` the top of it that is gone (the tips of the sails).
  const LANDMARKS = { mill: { wall: 46, left: .97, burnt: .3, cut: .38 }, abbey: { wall: 19, left: .62, burnt: .62, big: 2 } };
  function landmarkDrawable(house) {
    const L = LANDMARKS[house.kind], mill = house.kind === 'mill';
    const X = sx(house.x), Y = gy(house.x, house.y), reach = (mill ? 260 : 420) * z(); if (X < -reach || X > innerWidth + reach || Y < -reach || Y > innerHeight + reach) return null;
    const hold = global.__STRONGPOINT_V1__?.state(house), hurt = hold?.hp > 0 && hold.hp < house.hp * .96, held = inHouses.has(house.id), still = held || hurt || hold?.ruin;
    const prop = mill ? view.props['windmill' + (still ? 0 : Math.floor(elapsed * 2.6) % 6)] || view.props.windmill0 : view.props[house.kind]; if (!prop) { loadTrades(); return null; }
    const k = DRESS_PPM * house.scale * z() / SPRITE_PPM, f = { x: 0, y: 0, w: prop.w, h: prop.h };
    return { gpu: true, held, solid: !held, y: house.y + 8, box: box(X, Y, prop.pivot.x, prop.pivot.y, prop.w, prop.h, k), draw: () => {
      const broken = hold?.ruin && global.__CRUMBLE_V1__?.house(house.id, strHash(house.id) * 1e6 | 0, prop.image, [0, 0, prop.w, prop.h], L.left, L.big);      // no sails left on a ruin
      const image = hold?.ruin ? ruinOf(house, { image: broken || prop.image }, broken ? { x: 0, y: 0, w: broken.width, h: broken.height } : f, 0, L.burnt, L.cut) : hurt && global.__CRUMBLE_V1__?.house(house.id, strHash(house.id) * 1e6 | 0, prop.image, [0, 0, prop.w, prop.h], (1 - hold.hp / house.hp) * (L.big ? .6 : 1), L.big) || prop.image;
      lamps = mill || hold?.ruin ? 0 : global.__LIT_WINDOWS_V1__?.strength(strHash(house.id + 'l'), true) || 0;
      drawScenery(image, X - prop.pivot.x * k, Y - prop.pivot.y * k, prop.w * k, prop.h * k); lamps = 0; view.stats.landmarks = (view.stats.landmarks || 0) + 1; heldHouse(house, L.wall * z());
    } };
  }
  function houseDrawable(house) {
    if (LANDMARKS[house.kind]) return landmarkDrawable(house);
    const V = view.village, kind = V && kindOf(house), meta = V && V.kinds[kind];
    if (!meta) return null;
    const X = sx(house.x), Y = gy(house.x, house.y), reach = house.w * VILLAGE_SCALE * z();
    if (X < -reach || X > innerWidth + reach || Y < -reach * 0.6 || Y > innerHeight + reach * 1.4) return null;
    const heading = headingOf(house, V.headings), f = meta.frames[heading];
    if (detailed() && !global.__STRONGPOINT_V1__?.state(house)?.ruin) (LIGHT ? hearthOf : chimneys)(house, kind, meta, heading);
    const k = houseScale(house, meta) * z() / V.pxPerM;
    const held = inHouses.has(house.id);
    return { gpu: true, held, solid: !held, y: house.y, box: box(X, Y, f.px, f.py, f.w, f.h, k), draw: () => {
      const hold = global.__STRONGPOINT_V1__?.state(house), ruin = hold?.ruin ? ruinOf(house, meta, f, heading) : hold?.hp > 0 ? global.__CRUMBLE_V1__?.house(house.id, strHash(house.id) * 1e6 | 0, meta.image, [f.x, f.y, f.w, f.h], 1 - hold.hp / (house.hp || NRTS_CONFIG.strongpoint?.hp || hold.hp)) : null;
      lamps = ruin ? 0 : global.__LIT_WINDOWS_V1__?.strength(strHash(house.id + 'l'), house.type === 'inn' || kind === 'inn' || !!(hold?.hp > 0)) || 0;
      drawScenery(ruin || meta.image, ruin ? 0 : f.x, ruin ? 0 : f.y, f.w, f.h, X - f.px * k, Y - f.py * k, f.w * k, f.h * k); lamps = 0;
      view.stats.houses++; heldHouse(house, 1.3 * houseScale(house, meta) * LIFT * z());
    } };
  }

  // ---- village dressing: wells, haystacks, orchard trees, fences and hedges ----
  // The game draws these flat (or not at all); here they are props placed from
  // the houses' own plots, deterministically, clear of roads, the river and walls.
  const DRESS_PPM = PPM * 0.6;   // the village's own scale: houses are drawn at about 0.6 of life size
  function clearSpot(x, y, r, houses) {
    if (typeof roadNetworkAtV066 === 'function') {
      for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (roadNetworkAtV066(x + dx, y + dy)) return false;
    }
    if (typeof riverHitV067 === 'function') {
      const hit = riverHitV067(x, y), half = typeof RIVER_NAV_HALF_WIDTH_V067 === 'number' ? RIVER_NAV_HALF_WIDTH_V067 : 72;
      if (hit && hit.distance < half + r + 10) return false;
    }
    for (const h of houses) {
      const c = Math.cos(h.angle), s = Math.sin(h.angle), dx = x - h.x, dy = y - h.y;
      const u = dx * c + dy * s, v = -dx * s + dy * c;
      if (Math.abs(u) < h.w * VILLAGE_SCALE / 2 + r && Math.abs(v) < h.h * VILLAGE_SCALE / 2 + r) return false;
    }
    return true;
  }
  function buildDressing() {
    const villages = global.VILLAGE_SCENERY_V4 || global.__VILLAGE_SCENERY_V4_DATA__ || [];
    const all = villages.flatMap(v => v.houses || []), items = [];
    for (const v of villages) {
      const seed = strHash(v.name || v.x + ':' + v.y), near = all.filter(h => Math.hypot(h.x - v.x, h.y - v.y) < 700);
      // The village well, near the middle.
      for (let i = 0; i < 16 && v.landmark !== 'abbey'; i++) {      // (the abbey has one in its garth)
        const a = seed * 6.283 + i * 0.785, d = 34 + (i >> 3) * 22, x = v.x + Math.cos(a) * d, y = v.y + Math.sin(a) * d;
        if (clearSpot(x, y, 12, near)) { items.push({ prop: 'well', x, y, scale: 0.9 }); break; }
      }
      for (const h of v.landmark === 'abbey' ? [] : v.houses || []) {
        const r = strHash(String(h.id || h.x)), c = Math.cos(h.angle), s = Math.sin(h.angle);
        const back = headingOf(h, 16) === ((Math.round((Math.PI - h.angle) / (Math.PI / 8)) % 16) + 16) % 16 ? 1 : -1;
        // Behind the house: its local +y for side > 0 (the road is in front).
        const at = (along, behind) => ({ x: h.x + c * along - s * behind * back, y: h.y + s * along + c * behind * back });
        const depth = h.h * VILLAGE_SCALE / 2, farm = h.kind === 'farmhouse' || h.kind === 'barn';
        if (farm && r < 0.8) {
          const p = at((r - 0.4) * h.w * VILLAGE_SCALE, depth + 22);
          if (clearSpot(p.x, p.y, 10, near)) items.push({ prop: 'haystack', ...p, scale: 0.85 + r * 0.3 });
        }
        if (!farm && h.kind !== 'chapel' && r > 0.6) {
          const p = at((0.5 - r) * h.w * 1.2, depth + 26);
          if (clearSpot(p.x, p.y, 12, near)) items.push({ prop: r > 0.75 ? 'poplar' : 'oak', ...p, scale: 0.42 + r * 0.12 });
        }
        // The back of the plot: a hedge behind cottages, a fence behind farms.
        if (h.kind !== 'chapel' && r > 0.5) {
          const p = at(0, depth + 42), half = 3 * DRESS_PPM;
          const a = { x: p.x - c * half, y: p.y - s * half }, b = { x: p.x + c * half, y: p.y + s * half };
          if (clearSpot(p.x, p.y, 6, near) && clearSpot(a.x, a.y, 6, near) && clearSpot(b.x, b.y, 6, near))
            items.push({ edge: farm ? 'fence' : 'hedge', ...p, angle: h.angle });
        }
      }
    }
    return items;
  }
  // What the trades of a village stand in (iso/trades: smithy, woodpile, market, windmill): fetched when the first comes into view.
  let tradesAsked = false;
  function loadTrades() {
    if (tradesAsked || !assetState.ready) return; tradesAsked = true;
    fetch(ASSETS + 'iso/trades/props.json').then(r => r.json()).then(m => { for (const [kind, meta] of Object.entries(m.props)) if (!LIGHT || global.__LANDMARKS_V1__ || !/^windmill[1-9]/.test(kind))
      loadImage(ASSETS + 'iso/trades/' + meta.image).then(image => { view.props[kind] = { ...meta, image }; global.__SNOW_COVER_V1__?.register(image, kind); }).catch(() => {}); }).catch(error => console.warn('iso: ambachten', error));
  }
  // The sails turn while the village is at peace.
  const propOf = it => it.prop !== 'windmill' ? view.props[it.prop] : view.props['windmill' + (it.village?.uneasy ? 0 : Math.floor(elapsed * 3.2 + it.x) % 6)] || view.props.windmill0;
  function dressingDrawable(it) {
    if (!detailed()) return null;
    const X = sx(it.x); if (X < -150 || X > innerWidth + 150) return null;
    const Y = gy(it.x, it.y); if (Y < -60 || Y > innerHeight + 220) return null;
    if (it.prop) {
      if (it.when && !it.when()) return null;
      const prop = propOf(it); if (!prop) { if (it.late) loadTrades(); return null; }
      const k = DRESS_PPM * it.scale * z() / SPRITE_PPM;
      return { gpu: true, y: it.y, box: box(X, Y, prop.pivot.x, prop.pivot.y, prop.w, prop.h, k), draw: () => {
        drawPlant(prop,it.prop,it.x,it.y, X - prop.pivot.x * k, Y - prop.pivot.y * k, prop.w * k, prop.h * k); view.stats.dressing++;
        if (it.prop === 'smithy') global.__HEARTH_SMOKE_V1__?.building('smithy', hash(it.x | 0, 57), X - prop.pivot.x * k, Y - prop.pivot.y * k, prop.w * k, prop.h * k, z(), coldOut()); } };
    }
    const V = view.village, meta = V && V.kinds[it.edge]; if (!meta) return null;
    const f = meta.frames[((Math.round(-it.angle / (2 * Math.PI / V.headings)) % V.headings) + V.headings) % V.headings];
    return { gpu: true, y: it.y, draw: () => { const k = DRESS_PPM * z() / V.pxPerM;
      drawScenery(meta.image, f.x, f.y, f.w, f.h, X - f.px * k, Y - f.py * k, f.w * k, f.h * k); view.stats.dressing++; } };
  }

  // ---- the game's woods: stands of oak and poplar (they slow movement in the game) ----
  // The kinds of tree a wood is made of: broadleaf, conifer, or the two mixed.
  const WOOD_MIX = {
    leaf: [['oak', 0.38], ['beech', 0.3], ['birch', 0.2], ['poplar', 0.12]],
    conifer: [['spruce', 0.55], ['pine', 0.38], ['birch', 0.07]],
    mixed: [['oak', 0.22], ['beech', 0.18], ['spruce', 0.22], ['pine', 0.18], ['birch', 0.2]]
  };
  const UNDERGROWTH = [['fern', 0.45], ['hazel', 0.3], ['hawthorn', 0.25]];
  function pickKind(table, r) { for (const [k, w] of table) { if ((r -= w) < 0) return k; } return table[table.length - 1][0]; }
  // The props this browser has: a kind not yet loaded falls back to the oak.
  const tree = k => view.props[k] ? k : 'oak';
  // Which shrub stands at a place (shrubs-v1 knows where each kind grows).
  const shrub = (where, x, y, plain) => global.__SHRUBS_V1__?.kind(where, x, y) || tree(plain);
  function buildWoodTrees() {
    const woods = typeof TERRAIN_WOODS !== 'undefined' ? TERRAIN_WOODS : [], trees = [];
    const blocked = (x, y, river = 110) => (typeof roadNetworkAtV066 === 'function' && roadNetworkAtV066(x, y)) ||
      (typeof riverHitV067 === 'function' && (h => h && h.distance < river)(riverHitV067(x, y)));
    // Nor does a wood swallow the houses of a village.
    const homes = villageHouses().filter(h => woods.some(w => h.x > w.x - 80 && h.x < w.x + w.w + 80 && h.y > w.y - 140 && h.y < w.y + w.h + 40));
    const atHome = (x, y) => homes.some(h => Math.abs(x - h.x) < 75 && y > h.y - 45 && y < h.y + 120);
    woods.forEach((w, i) => {
      const mix = ['leaf', 'mixed', 'conifer'][Math.floor(hash(i * 31 + 7, 11) * 3)];
      for (let y = w.y + 30; y < w.y + w.h - 10; y += 62) for (let x = w.x + 30; x < w.x + w.w - 10; x += 70) {
        const r = hash(Math.round(x), Math.round(y) + i), tx = x + (r - 0.5) * 50, ty = y + (hash(Math.round(y), Math.round(x)) - 0.5) * 40;
        // Undergrowth between the trees: bracken, hazel and hawthorn.
        const u = hash(Math.round(x) + 17, Math.round(y) + i), ux = x + 35 + (u - 0.5) * 20, uy = y + 20;
        if (u < 0.45 && !blocked(ux, uy) && woodGrowsAtV06(w, ux, uy)) trees.push({ x: ux, y: uy, kind: shrub('wood', ux, uy, pickKind(UNDERGROWTH, u / 0.45)), scale: 0.55 + u * 0.3 });
        if (r < 0.12) continue;   // clearings
        if (blocked(tx, ty) || atHome(tx, ty) || !woodGrowsAtV06(w, tx, ty)) continue;
        trees.push({ x: tx, y: ty, kind: tree(pickKind(WOOD_MIX[mix], hash(Math.round(tx), Math.round(ty)))), scale: 0.5 + r * 0.25, wood: true });
      }
    });
    // Avenues: poplars line both sides of the chaussees, as along Napoleon's
    // routes imperiales - a tree every 10 m or so, gaps here and there, none on
    // a road, in the river, at a bridge, in a village, a wood or by a base.
    const roads = (global.NRTS_ROAD_NETWORK_V7 || []).filter(r => r.roadClass === 'chaussee');
    const houses = villageHouses(), bridges = crossings(), inWood = (x, y) => woods.some(w => x > w.x - 30 && x < w.x + w.w + 30 && y > w.y - 30 && y < w.y + w.h + 30);
    const step = 230;
    let avenue = 0;
    roads.forEach((road, ri) => {
      const pts = road.points || [], off = (road.width || 66) / 2 + 42;
      let carry = step / 2;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y); if (!L) continue;
        const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
        for (let t = carry; t < L; t += step) {
          for (const side of [-1, 1]) {
            const r = hash(ri * 977 + i * 31 + Math.round(t), side + 7);
            if (r < 0.14) continue;   // a gap in the row
            const x = a.x + ux * t - uy * side * off, y = a.y + uy * t + ux * side * off;
            if (x < 40 || y < 40 || x > WORLD.width - 40 || y > WORLD.height - 40) continue;
            if (bridges.some(c => Math.hypot(x - c.x, y - c.y) < 230)) continue;
            if ((typeof buildings !== 'undefined' ? buildings : []).some(q => Math.hypot(x - q.x, y - q.y) < 320)) continue;
            if (inWood(x, y) || !clearSpot(x, y, 22, houses)) continue;
            trees.push({ x, y, kind: 'poplar', scale: 0.46 + r * 0.1, avenue: true }); avenue++;
          }
        }
        carry = (carry - L) % step; if (carry < 0) carry += step;
      }
    });
    view.stats.avenueTrees = avenue;
    // Willows along the river banks, a little way out from the water.
    let willows = 0, field = 0;
    if (typeof riverCenterXAtYV067 === 'function') {
      for (let y = 80; y < WORLD.height - 80; y += 150) for (const side of [-1, 1]) {
        const r = hash(Math.round(y), side + 31); if (r < 0.45) continue;
        const x = riverCenterXAtYV067(y) + side * (150 + r * 60);
        if (bridges.some(c => Math.hypot(x - c.x, y - c.y) < 260) || houses.some(h => Math.hypot(x - h.x, y - h.y) < 120) || inWood(x, y)) continue;
        if (typeof roadNetworkAtV066 === 'function' && roadNetworkAtV066(x, y)) continue;
        trees.push({ x, y, kind: tree(r > 0.8 ? 'birch' : 'willow'), scale: 0.5 + r * 0.15 }); willows++;
      }
    }
    // The open field: here and there a bush, a hazel or hawthorn, a fern patch, a lone tree -
    // never on a road, by the river, in a village or a wood, or near either side's base.
    const bases = buildings.filter(b => b.type === 'towncenter');
    for (let y = 120; y < WORLD.height - 120; y += 170) for (let x = 120; x < WORLD.width - 120; x += 170) {
      const r = hash(Math.round(x) + 5, Math.round(y) + 9); if (r > 0.13) continue;
      const px = x + (hash(Math.round(y), Math.round(x) + 3) - 0.5) * 120, py = y + (hash(Math.round(x), Math.round(y) + 4) - 0.5) * 120;
      if (blocked(px, py, 200) || inWood(px, py) || houses.some(h => Math.hypot(px - h.x, py - h.y) < 140) || bases.some(b => Math.hypot(px - b.x, py - b.y) < 420)) continue;
      const q = r / 0.13, kind = q < 0.3 ? 'bush' : q < 0.5 ? 'hazel' : q < 0.65 ? 'hawthorn' : q < 0.8 ? 'fern' : q < 0.9 ? 'birch' : 'beech';
      trees.push({ x: px, y: py, kind: q < .8 ? shrub('field', px, py, kind) : tree(kind), scale: q >= 0.8 ? 0.45 + q * 0.1 : 0.6 + q * 0.3 }); field++;
    }
    // The green strips between the fields and the scrub, as painted on the ground (greenery-data.js).
    const G = global.__GREENERY__, flags = global.__LANDMARKS_V1__?.hamlets || []; let strips = 0;      // (no tree before the flag of a landmark)
    for (const [x, y, k, s] of G?.rows || []) {
      if (blocked(x, y) || inWood(x, y) || bases.some(b => Math.hypot(x - b.x, y - b.y) < 330) || k < 3 && flags.some(v => Math.hypot(x - v.x, y - v.y) < 210)) continue;
      trees.push({ x, y, kind: k > 2 ? shrub('hedge', x, y, G.kinds[k]) : tree(G.kinds[k]), scale: s / 100, strip: true }); strips++;
    }
    // Reed and sallow in clumps along the banks.
    view.stats.bankPlants = global.__SHRUBS_V1__?.banks((x, y, kind, scale) => {
      if (waterAtV067(x, y) || roadNetworkAtV066(x, y) || bridges.some(c => Math.hypot(x - c.x, y - c.y) < 200) || houses.some(h => Math.hypot(x - h.x, y - h.y) < 110) || bases.some(b => Math.hypot(x - b.x, y - b.y) < 330)) return false;
      trees.push({ x, y, kind, scale, strip: true }); return true;
    }) || 0;
    view.stats.willows = willows; view.stats.fieldPlants = field; view.stats.greenery = strips;
    return trees;
  }
  // Plants make way for what is built: none stands on the place itself, nor so close before it that its crown hides
  // the building. Worked out again when something is built or falls.
  const BEFORE = new WeakMap();
  function hidesBuilding(o, kind, scale) {
    let m = BEFORE.get(o); if (!m) BEFORE.set(o, m = {});
    if (m.n === buildings.length && m.kind === kind) return m.hides;
    m.n = buildings.length; m.kind = kind; const prop = view.props[kind]; if (!prop) { m.n = -1; return false; }
    const k = PPM / SPRITE_PPM * scale, up = prop.pivot.y * k, half = prop.w * k * .32;
    return m.hides = buildings.some(b => {
      if (b.dead || b.type === 'farm') return false; const dx = Math.abs(b.x - o.x), dy = o.y - b.y;
      if (dx < b.w / 2 + 26 && Math.abs(dy) < b.h / 2 + 26) return true;
      return dy > 0 && dx < b.w * (WIDE[b.type] || 1.45) * .42 + half && dy * SQ - up < b.h * .3 * SQ - b.w * .4;
    });
  }
  // ---- felling ----
  // Most of a wood is scenery; the trees peasants fell (wood resources) stand
  // among it. Each scenery tree of a wood belongs to the nearest such tree and
  // falls once that tree is cut down far enough, so a wood thins out as it is
  // worked and is gone when its wood is. The tree itself falls last, at empty.
  // A falling tree tips over from its foot, lies a moment and fades away.
  const FELL = { link: 260, fall: 1.1, lie: .7, fade: .9 };
  const felled = new WeakMap();   // tree -> { at, dir } once it falls
  const woodFull = new WeakMap(); // wood resource -> the most wood it held
  const standing = new WeakSet(); // trees seen upright (game objects stay untouched)
  let fellLinks = null;
  function linkWoodTrees() {
    view.stats.fallingTrees = 0;
    const first = resources[0];
    if (fellLinks && fellLinks.trees === view.woodTrees && fellLinks.list === resources && fellLinks.first === first && fellLinks.n === resources.length) return;
    const wood = resources.filter(r => r.type === 'wood' && !r.dead && r.amount > 0), groups = new Map();
    for (const tr of view.woodTrees || []) {
      tr.fellBy = null; if (!tr.wood) continue;
      let best = null, bd = FELL.link * FELL.link;
      for (const r of wood) { const d = (r.x - tr.x) ** 2 + (r.y - tr.y) ** 2; if (d < bd) { bd = d; best = r; } }
      if (!best) continue;
      if (!groups.has(best)) groups.set(best, []);
      groups.get(best).push(tr);
    }
    // The k-th of n scenery trees falls when its tree has k/(n+1) of its wood
    // left (the nearest last, so the cutting works into the wood).
    for (const [r, list] of groups) {
      list.sort((a, b) => ((b.x - r.x) ** 2 + (b.y - r.y) ** 2) - ((a.x - r.x) ** 2 + (a.y - r.y) ** 2));
      list.forEach((tr, i) => { tr.fellBy = r; tr.fellAt = 1 - (i + 1) / (list.length + 1); });
    }
    fellLinks = { trees: view.woodTrees, list: resources, first, n: resources.length };
    view.stats.fellLinked = [...groups.values()].reduce((n, list) => n + list.length, 0);
  }
  // Seconds into its fall, or null while it stands. A tree already down when
  // first seen (a loaded game, a joined match) is simply gone.
  function fallState(tree, down, now) {
    let f = felled.get(tree);
    if (!down) { if (f) felled.delete(tree); return null; }
    if (!f) { f = { at: standing.has(tree) ? now : -Infinity, dir: hash(Math.round(tree.x), Math.round(tree.y) + 5) < .5 ? -1 : 1 }; felled.set(tree, f); }
    return f;
  }
  function fallingDrawable(prop, kind, wx, wy, k, f, now) {
    const t = (now - f.at) / 1000, end = FELL.fall + FELL.lie + FELL.fade;
    if (t >= end) return null;
    const X = sx(wx), Y = gy(wx, wy), p = Math.min(1, t / FELL.fall);
    // Slow to start, then down hard, with a small bounce on the ground.
    const angle = f.dir * (Math.PI * .46) * (p * p) + (t > FELL.fall ? f.dir * Math.sin(Math.min(1, (t - FELL.fall) / .25) * Math.PI) * .05 : 0);
    const alpha = t < FELL.fall + FELL.lie ? 1 : 1 - (t - FELL.fall - FELL.lie) / FELL.fade;
    const reach = Math.max(prop.w, prop.h) * k;
    return { gpu: true, y: wy, area: [X - reach, Y - reach, X + reach, Y + reach * .3], draw: () => {
      const palette = global.__SEASONS_V1__?.paletteFor(kind, wx, wy, seasonState()) || 'base';
      const image = global.__BARE_TREES_V1__?.image(kind, palette) || global.__SEASONAL_PROPS_V1__?.source(prop.image, palette, kind, hash(Math.round(wx), Math.round(wy))) || prop.image;
      const was = ctx.globalAlpha; ctx.globalAlpha = was * Math.max(0, alpha);
      drawHeeled(X, Y, angle, image, X - prop.pivot.x * k, Y - prop.pivot.y * k, prop.w * k, prop.h * k);
      ctx.globalAlpha = was; view.stats.props++; view.stats.fallingTrees++; } };
  }
  // A tree that burns or has burnt (burnt-land-v1): its crown going, the black trunk in it, and that trunk after.
  // Undefined when there is nothing of the kind, null when nothing is left to draw.
  function burntDrawable(r, prop, kind, wx, wy, k) {
    const B = global.__BURNT_LAND_V1__, s = B?.look(r, elapsed); if (!s) return undefined;
    const image = B.trunk(kind, prop, wx, wy); if (!image) return r.charred === undefined ? undefined : null; if (s.trunk <= 0) return null;
    const { crown, trunk } = s, X = sx(wx), Y = gy(wx, wy), at = [X - prop.pivot.x * k, Y - prop.pivot.y * k, prop.w * k, prop.h * k];
    return { gpu: true, y: wy, box: box(X, Y, prop.pivot.x, prop.pivot.y, prop.w, prop.h, k), draw: () => {
      const was = ctx.globalAlpha; ctx.globalAlpha = was * trunk; layScenery(image, ...at); if (crown > 0) { ctx.globalAlpha = was * crown; drawPlant(prop, kind, wx, wy, ...at); } ctx.globalAlpha = was; view.stats.props++; B.drew(); } };
  }
  // The trees in a grid of world cells, so a frame looks only at the cells the
  // screen can show (with woodTreeDrawable's margins and the highest relief),
  // not at every tree of the map. Rebuilt when the trees are.
  const TREE_CELL = 320;
  let treeGrid = null;
  function treesInView() {
    const trees = view.woodTrees || [];
    if (!trees.length) return trees;
    if (!treeGrid || treeGrid.trees !== trees) {
      const cells = new Map();
      for (const tr of trees) {
        const key = Math.floor(tr.x / TREE_CELL) + ',' + Math.floor(tr.y / TREE_CELL);
        let c = cells.get(key); if (!c) cells.set(key, c = []); c.push(tr);
      }
      let top = 0; const R = view.relief;
      if (R) for (const h of R.cm) if (h > top) top = h;
      treeGrid = { trees, cells, top: top / 100 * PPM, out: [] };
    }
    const W = frameWidth || innerWidth, H = frameHeight || innerHeight, zz = z(), out = treeGrid.out;
    out.length = 0;
    // woodTreeDrawable keeps X in [-150, W + 150] and Y in [-30, H + 260]; a
    // tree stands its ground height (at most `top`) higher than flat ground.
    const x0 = camera.x + (-150 - W / 2) / zz, x1 = camera.x + (W + 150 - W / 2) / zz;
    const y0 = camera.y + (-30 - H / 2) / (zz * SQ), y1 = camera.y + (H + 260 + treeGrid.top * LIFT * zz - H / 2) / (zz * SQ);
    const cx0 = Math.floor(x0 / TREE_CELL), cx1 = Math.floor(x1 / TREE_CELL), cy0 = Math.floor(y0 / TREE_CELL), cy1 = Math.floor(y1 / TREE_CELL);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const c = treeGrid.cells.get(cx + ',' + cy); if (c) for (const tr of c) out.push(tr);
    }
    view.stats.treesConsidered = out.length;
    return out;
  }
  function woodTreeDrawable(tr) {
    const X = sx(tr.x); if (X < -150 || X > innerWidth + 150) return null;
    const Y = gy(tr.x, tr.y); if (Y < -30 || Y > innerHeight + 260) return null;
    const prop = view.props[tr.kind]; if (!prop) return null;
    const k = spriteK() * tr.scale;
    if (tr.fellBy) {
      const r = tr.fellBy, full = Math.max(woodFull.get(r) || 0, r.amount);
      woodFull.set(r, full);
      const down = r.dead || r.amount <= 0 || r.amount < full * tr.fellAt, now = performance.now();
      if ((r.burning > 0 && r.amount >= full * tr.fellAt || r.charred !== undefined) && !felled.has(tr)) { const d = burntDrawable(r, prop, tr.kind, tr.x, tr.y, k); if (d !== undefined) return d; }
      const f = fallState(tr, down, now);
      if (f) return fallingDrawable(prop, tr.kind, tr.x, tr.y, k, f, now);
      standing.add(tr);
    }
    return { gpu: true, y: tr.y, box: box(X, Y, prop.pivot.x, prop.pivot.y, prop.w, prop.h, k), draw: () => {
      drawPlant(prop,tr.kind,tr.x,tr.y, X - prop.pivot.x * k, Y - prop.pivot.y * k, prop.w * k, prop.h * k); view.stats.props++; } };
  }

  // ---- bridges: Blender props at the game's crossings (scripts/render-iso-props.py) ----
  // Stone or timber, scaled to each crossing's length; men on a bridge walk on its
  // deck (flat over the water, ramps at both ends) and are drawn after it.
  // Length, deck height and ramp in metres, as BRIDGE_DECKS in the script.
  const BRIDGE_DECKS = { bridge_stone: [12.8, 1.25, 2.6], bridge_wood: [12.0, 1.0, 2.2] };
  const crossings = () => (typeof WATER_CROSSINGS_V067 !== 'undefined' ? WATER_CROSSINGS_V067 : []);
  const bridgeKind = b => b.material === 'stone' ? 'bridge_stone' : 'bridge_wood';
  // Height of the deck (game px) under a ground point, and the bridge; null off every bridge.
  function deckAt(wx, wy) {
    const all = crossings();
    for (let i = 0; i < all.length; i++) {
      const b = all[i], dx = wx - b.x, dy = wy - b.y, far = (b.length + b.width) / 2;
      if (dx > far || dx < -far || dy > far || dy < -far) continue;
      const [len, deck, ramp] = BRIDGE_DECKS[bridgeKind(b)], f = b.length / (len * PPM);
      const c = Math.cos(b.angle || 0), s = Math.sin(b.angle || 0);
      const u = Math.abs(dx * c + dy * s), v = Math.abs(-dx * s + dy * c);
      if (u < b.length / 2 && v < b.width / 2) return { b, h: deck * f * PPM * Math.min(1, (b.length / 2 - u) / (ramp * f * PPM)) };
    }
    return null;
  }
  function bridgeDrawable(b) {
    const X = sx(b.x), Y = gy(b.x, b.y);
    if (X < -400 || X > innerWidth + 400 || Y < -150 || Y > innerHeight + 200) return null;
    const kind = bridgeKind(b), prop = view.props[kind]; if (!prop) return null;
    const k = spriteK() * b.length / (BRIDGE_DECKS[kind][0] * PPM);
    return { gpu: true, y: b.y, box: box(X, Y, prop.pivot.x, prop.pivot.y, prop.w, prop.h, k), draw: () => {
      drawScenery(prop.image, X - prop.pivot.x * k, Y - prop.pivot.y * k, prop.w * k, prop.h * k); view.stats.bridges++; } };
  }

  // ---- orders as in the Graphics Lab: flags, a facing arrow, attack targets ----
  // Each selected regiment's destination gets a flag and a dashed line from where it stands.
  function drawOrders(now) {
    const regs = typeof selectedRegiments === 'function' ? selectedRegiments().filter(r => r && !r.destroyed) : [];
    view.stats.flags = 0;
    for (const reg of regs) {
      if (!Number.isFinite(reg.targetX) || !Number.isFinite(reg.targetY)) continue;
      const men = regimentMembers(reg).filter(u => !u.dead); if (!men.length) continue;
      const c = centroid(men);
      if (Math.hypot(reg.targetX - c.x, reg.targetY - c.y) < 28) continue;
      const fx = sx(reg.targetX), fy = gy(reg.targetX, reg.targetY);
      ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(245,220,112,.75)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(sx(c.x), gy(c.x, c.y)); ctx.lineTo(fx, fy); ctx.stroke(); ctx.setLineDash([]);
      const wave = Math.sin(now * 6 + reg.id) * 2, pole = 30;
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(fx, fy, 6, 3, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2b2118'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - pole); ctx.stroke();
      ctx.fillStyle = '#2c4fb8'; ctx.beginPath(); ctx.moveTo(fx, fy - pole); ctx.lineTo(fx + 15, fy - pole + 5 + wave); ctx.lineTo(fx, fy - pole + 11); ctx.fill();
      view.stats.flags++;
    }
    // Enemy picked as a target: dashed red rings for a few seconds.
    if (view.attack && now < view.attack.until) {
      ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(225,45,35,.95)'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (const u of units) {
        if (u.dead || !view.attack.ids.has(u.id)) continue;
        const r = (u.type === 'cavalry' ? 1.1 : 0.55) * PPM * z();
        ctx.moveTo(sx(u.x) + r, gy(u.x, u.y)); ctx.ellipse(sx(u.x), gy(u.x, u.y), r, r * SQ, 0, 0, 7);
      }
      ctx.stroke(); ctx.setLineDash([]);
      // And a sight over their heads, so the target stands out from the red rings.
      const foes = units.filter(u => !u.dead && view.attack.ids.has(u.id));
      if (foes.length) {
        const c = centroid(foes), X = sx(c.x), Y = gy(c.x, c.y) - 2.6 * LIFT * PPM * z(), r = 11 + Math.sin(now * 5) * 1.5;
        ctx.strokeStyle = 'rgba(235,40,30,.95)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(X, Y, r, 0, 7);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(X + dx * (r - 4), Y + dy * (r - 4)); ctx.lineTo(X + dx * (r + 6), Y + dy * (r + 6)); }
        ctx.stroke();
      }
    }
  }
  // Right-drag (the game's facing order): an arrow from the destination along the facing.
  function drawFacingArrow() {
    const d = typeof rightDragV06 !== 'undefined' ? rightDragV06 : null;
    // The facing-arrow overlay (facing-arrow-v1) draws the drag on its own layer.
    if (!d || !d.moved || global.__FACING_ARROW_V1__) return;
    const ang = Math.atan2(d.ey - d.sy, d.ex - d.sx);
    ctx.strokeStyle = 'rgba(255,236,150,.95)'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.arc(d.sx, d.sy, 10, 0, 7); ctx.moveTo(d.sx, d.sy); ctx.lineTo(d.ex, d.ey);
    ctx.moveTo(d.ex, d.ey); ctx.lineTo(d.ex - 12 * Math.cos(ang - 0.45), d.ey - 12 * Math.sin(ang - 0.45));
    ctx.moveTo(d.ex, d.ey); ctx.lineTo(d.ex - 12 * Math.cos(ang + 0.45), d.ey - 12 * Math.sin(ang + 0.45)); ctx.stroke();
  }
  // A move order on an enemy (right-click or tap) becomes an attack: the selection
  // marches to its weapon's reach of that enemy and faces it - the game's own move
  // and facing orders; the fighting itself is the game's.
  function enemyAt(wx, wy) {
    const px = sx(wx), py = gy(wx, wy), reach = Math.max(14, 26 * z());
    let best = null, bd = reach;
    for (const u of units) {
      if (u.dead || u.side !== 'britain') continue;
      if (typeof isVisibleToFrance === 'function' && !isVisibleToFrance(u)) continue;
      const lift = (u.type === 'cavalry' ? 1.6 : u.type === 'artillery' ? 0.5 : 0.9) * LIFT * PPM * z();
      const d = Math.min(Math.hypot(sx(u.x) - px, gy(u.x, u.y) - lift - py), Math.hypot(sx(u.x) - px, gy(u.x, u.y) - py));
      if (d < bd) { best = u; bd = d; }
    }
    return best;
  }
  function attackOrder(enemy) {
    const own = [...selectedUnits].filter(u => !u.dead && u.side === 'france' && u.type !== 'worker');
    if (!own.length || typeof issueMoveWithFacingV06 !== 'function') return false;
    const reg = enemy.regimentId && typeof getRegiment === 'function' ? getRegiment(enemy.regimentId) : null;
    const foes = reg ? regimentMembers(reg).filter(u => !u.dead) : [enemy];
    const E = centroid(foes), S = centroid(own), d = Math.hypot(S.x - E.x, S.y - E.y) || 1;
    const foot = own.some(u => u.type === 'infantry' || (u.type === 'officer' && u.troop !== 'mounted')), guns = own.every(u => u.type === 'artillery');
    const reach = guns ? TYPES.artillery.range * 0.8 : foot ? TYPES.infantry.range * 0.85 : 0;
    const dest = d <= reach ? S : { x: E.x + (S.x - E.x) / d * reach, y: E.y + (S.y - E.y) / d * reach };
    issueMoveWithFacingV06(dest.x, dest.y, Math.atan2(E.y - dest.y, E.x - dest.x));
    view.attack = { ids: new Set(foes.map(u => u.id)), until: view.lastNow + 8 };
    view.stats.attacks = (view.stats.attacks || 0) + 1;
    return true;
  }
  // Later scripts replace issueMove after this file runs: the hook is laid on top
  // of whatever is current, checked every frame.
  function ensureAttackHook() {
    if (typeof issueMove !== 'function' || issueMove.isoAttackV1) return;
    const baseIssueMove = issueMove;
    const hooked = function issueMoveIsoAttackV1(x, y) {
      // Guns told to batter a wall are not drawn off by the men on it; a held house is stormed as a house.
      if (view.on && !global.__FORT_BREACH_V1__?.wants(x, y) && !global.__STRONGPOINT_V1__?.wants(x, y) && !global.__SHARPSHOOTER_V1__?.wants()) { const e = enemyAt(x, y); if (e && attackOrder(e)) return; }
      return baseIssueMove(x, y);
    };
    // Carry the marks of the hooks below, so no hook wraps the chain twice.
    Object.assign(hooked, baseIssueMove);
    hooked.isoAttackV1 = true;
    issueMove = hooked;
  }

  // ---- sound: the view tells soundscape-v1 what it sees happen ----
  const SOUND = global.__SOUNDSCAPE_V1__;

  // ---- panning: the game pans in top-down distances; the iso ground is half as
  // high on screen, so vertical panning by keys or one finger is doubled here.
  const panTouches = new Set();
  canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') panTouches.add(e.pointerId); });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => panTouches.delete(e.pointerId));
  function panFix() {
    const last = view.lastCam; view.lastCam = { y: camera.y, zoom: camera.zoom };
    if (!last || last.zoom !== camera.zoom) return;
    const keyPan = typeof keys !== 'undefined' && (keys.has('w') || keys.has('s') || keys.has('arrowup') || keys.has('arrowdown'));
    const dy = camera.y - last.y;
    if (dy && (keyPan || panTouches.size === 1) && Math.abs(dy) < 300 / camera.zoom) {
      camera.y += dy; view.lastCam.y = camera.y; view.stats.panFixes = (view.stats.panFixes || 0) + 1;
    }
  }

  // ---- chimney smoke: thin, slow, drifting downwind ----
  // Chimneys on each model (metres along its length) and their tops.
  const CHIMNEYS = { cottage: [[-2.0, 7.1]], cottage2: [[2.0, 6.9]], farmhouse: [[2.6, 8.5]], farmhouse2: [[-2.8, 8.6], [2.8, 8.6]],
    inn: [[-3.6, 10.5], [3.6, 10.5]] };
  function chimneys(house, kind, meta, heading) {
    const list = CHIMNEYS[kind]; if (!list) return;
    const r = strHash(String(house.id || house.x) + 's'); if (r > 0.7) return;
    const now = view.lastNow, every = 0.55 + r * 0.5;
    const key = house.id || house.x + ':' + house.y;
    // Each chimney starts at its own moment, then puffs at its own pace.
    if (!view.chimneyAt.has(key)) { view.chimneyAt.set(key, now - r * every); return; }
    if (now - view.chimneyAt.get(key) < every) return;
    view.chimneyAt.set(key, now);
    const s = houseScale(house, meta), psi = heading * 2 * Math.PI / view.village.headings;
    for (const [cx, top] of list) {
      // Model x and y axes on the game's ground (y down).
      const wx = house.x + Math.cos(psi) * cx * s - Math.sin(psi) * 0.4 * s, wy = house.y - Math.sin(psi) * cx * s - Math.cos(psi) * 0.4 * s;
      view.chimneySmoke.push({ wx, wy, lift: top * s * LIFT, born: now, life: 5 + r * 3, size: 0.28 * s, seed: r });
    }
    if (view.chimneySmoke.length > 400) view.chimneySmoke.splice(0, view.chimneySmoke.length - 400);
  }
  // Light mode: one ready-made plume for a house (hearth-smoke-v1) instead of puffs one by one.
  const coldOut = () => (seasonState()?.snow || 0) > .1;
  function hearthOf(house, kind, meta, heading) {
    const list = CHIMNEYS[kind], art = global.__HEARTH_SMOKE_V1__; if (!list || !art) return;
    
    // (The hashes of the houses of one village lie close together: spread out, or they all smoke or none does.)
    const own = strHash(String(house.id || house.x)) * 9973 % 1; if (own > .8 && !coldOut()) return;
    const s = houseScale(house, meta), psi = heading * 2 * Math.PI / view.village.headings, [cx, top] = list[0];
    const wx = house.x + Math.cos(psi) * cx * s - Math.sin(psi) * .4 * s, wy = house.y - Math.sin(psi) * cx * s - Math.cos(psi) * .4 * s;
    art.add(sx(wx), gy(wx, wy) - top * s * LIFT * z(), z() * .9, own);
  }
  function drawChimneySmoke(now) {
    view.chimneySmoke = view.chimneySmoke.filter(p => now - p.born < p.life);
    const img = puff('m');
    for (const p of view.chimneySmoke) {
      const age = (now - p.born) / p.life, r = (p.size + age * p.size * 3) * z();
      const x = sx(p.wx + age * p.life * 6 + Math.sin(age * 5 + p.seed * 9) * 3), y = gy(p.wx, p.wy) - (p.lift + age * p.life * 9) * z();
      ctx.globalAlpha = 0.32 * (1 - age) * Math.min(1, age * 6); ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1; view.stats.chimneySmoke = view.chimneySmoke.length;
  }
  // While the terrain is baked the village roofs are cut out (their yards stay):
  // the buildings stand there instead.
  const WINGS = { farmhouse: [[-0.27, 0.53, 0.43, 0.78]], inn: [[0.2, 0.51, 0.46, 0.66]], chapel: [[0, 0, 0.34, 1.45]] };
  function withoutRoofs(fn) {
    if (!view.village || typeof drawHouseV069 !== 'function') return fn();
    const base = drawHouseV069;
    drawHouseV069 = function drawHouseYardOnlyIsoV1(house, index, village) {
      // Kinds without a rendered sheet keep their 2D roof.
      if (!view.village.kinds[kindOf(house)]) return base(house, index, village);
      ctx.save();
      ctx.beginPath(); ctx.rect(house.x - 4000, house.y - 4000, 8000, 8000);
      const c = Math.cos(house.angle), s = Math.sin(house.angle), rear = house.side > 0 ? 1 : -1;
      const hole = (cx, cy, w, h) => {
        const pts = [[-w / 2, -h / 2], [-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2]]
          .map(([u, v]) => [house.x + (cx + u) * c - (cy + v) * s, house.y + (cx + u) * s + (cy + v) * c]);
        ctx.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) ctx.lineTo(q[0], q[1]); ctx.closePath();
      };
      hole(0, 0, house.w + 2, house.h + 2);
      for (const [x, y, w, h] of WINGS[house.kind] || []) hole(x * house.w, y * rear * house.h, w * house.w + 2, h * house.h + 2);
      ctx.clip('evenodd');
      try { return base(house, index, village); } finally { ctx.restore(); }
    };
    try { return fn(); } finally { drawHouseV069 = base; }
  }
  function onChip(src, anim, f, fr, box, s, near, bring) {
    if (!near) return glFrame.scene.ready(src.image, (fr.x + box[0]) * s, (fr.y + box[1]) * s, box[2] * s, box[3] * s, bring);
    const q = src.plan.at[anim]; return glFrame.scene.ready(src.close, q.x + f * q.step, q.y, q.b[2] * CLOSE, q.b[3] * CLOSE, bring);
  }
  function drawSprite(atlas, anim, f, x, y, k, pose) {
    if (atlas && !atlas.byAnim.has(anim) && lateParts.has(atlas.key)) {
      loadLate(atlas);
      const cut = anim.lastIndexOf('_'), stand = STAND_IN[anim.slice(0, cut)] + anim.slice(cut);
      const list = atlas.byAnim.get(stand)?.sheet.animations[stand];
      if (list) { anim = stand; f = f % list.length; }
    }
    const src = atlas && atlas.byAnim.get(anim), name = src && src.sheet.animations[anim] && src.sheet.animations[anim][f];
    if (!name) { view.stats.missing++; if (view.missingNames.size < 20) view.missingNames.add((atlas ? '' : 'noatlas:') + anim); return false; }
    const fr = src.sheet.frames[name].frame, p = src.sheet.meta.pivot, s = src.scale || 1;
    // 'used': last drawn magnified (larger than its half-size image would be sharp).
    const magnified = src.fullSrc && k * (canvas.width / innerWidth) / src.halfScale > SHARP_AT;
    if (magnified) { src.used = sharp.now; if (!src.close && !src.sharpening) sharpen(src, sharp.now); }
    const kx = k * (pose?.scaleX || 1), ky = k * (pose?.scaleY || 1);
    glFrame.wear += 10;      // (MAN in iso-gl-scene-v1)
    // Only the part of the cell with the figure in it (iso-sprite-boxes): the rest is empty, and two thirds of the work.
    const box = src.boxes?.[anim];
    let near = !!(magnified && src.close);
    // Just changed from the one sheet to the other: until a move is on the chip it is drawn from the sheet that was.
    if (src.near !== near) { src.near = near; src.turned = view.frames; }
    if (src.close && box && view.frames - src.turned < 90 && glFrame.mode === 'scene' && !glFrame.hand && !onChip(src, anim, f, fr, box, s, near, true) && onChip(src, anim, f, fr, box, s, !near, false)) near = !near;
    if (near) {
      const q = src.plan.at[anim], b = q.b; drawImage(src.close, q.x + f * q.step, q.y, b[2] * CLOSE, b[3] * CLOSE, x + (b[0] - p.x) * kx, y + (b[1] - p.y) * ky, b[2] * kx, b[3] * ky);
    } else if (box) drawImage(src.image, (fr.x + box[0]) * s, (fr.y + box[1]) * s, box[2] * s, box[3] * s, x + (box[0] - p.x) * kx, y + (box[1] - p.y) * ky, box[2] * kx, box[3] * ky);
    else drawImage(src.image, fr.x * s, fr.y * s, fr.w * s, fr.h * s, x - p.x * kx, y - p.y * ky, fr.w * kx, fr.h * ky);
    glFrame.wear -= 10; return true;
  }
  let bandageStamp = null;
  function drawBandage(x,y,k){
    if(!bandageStamp){
      bandageStamp=document.createElement('canvas');bandageStamp.width=16;bandageStamp.height=10;
      const b=bandageStamp.getContext('2d');b.fillStyle='#eee7d7';b.fillRect(0,0,16,10);b.fillStyle='#963e38';b.fillRect(6,0,4,10);
    }
    // The same sprite run keeps the dressing above the body on both renderers.
    drawImage(bandageStamp,x-3*k,y,5*k,2.7*k);
  }

  // ---- terrain: the game's static terrain, baked into tiles and laid flat ----
  const groundDetail = atmosphere.createGroundCache({ mobile: MOBILE_RENDER,
    makeCanvas: (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; },
    height: (x, y) => heightPx(x, y) * LIFT,
    describe: (x, y) => {
      if (x < 0 || y < 0 || x > WORLD.width || y > WORLD.height || waterAtV067(x, y)) return {kind:'water'};
      const road = roadNetworkAtV066(x, y);
      if (road) { const a = road.road.points[road.segmentIndex], b = road.road.points[road.segmentIndex + 1];
        return {kind:'road', angle:Math.atan2(b.y-a.y,b.x-a.x)}; }
      const kind = terrainAtV06(x, y);
      if (kind === 'open' && [[24,0],[-24,0],[0,24],[0,-24]].some(([dx,dy]) => terrainAtV06(x+dx,y+dy) === 'woods')) return {kind:'fringe'};
      return {kind};
    }
  });
  let detailRelief = null;
  const marks = global.__FIELD_MARKS_V1__;
  function drawGroundDetail(g = ctx) {
    view.stats.groundDetailDraws = 0;
    if (!assetState.ready || !detailed() || z() < .85) return;
    if (detailRelief !== view.relief) { groundDetail.reset(); detailRelief = view.relief; }
    const e = 40 - frameBorder, a = isoScreenToWorld(-e, -e), b = isoScreenToWorld((frameWidth || innerWidth) + e, (frameHeight || innerHeight) + e), cell = groundDetail.cell;
    const want = [], cx = camera.x / cell, cy = camera.y / cell;
    for (let y = Math.max(0,Math.floor(a.y/cell)); y <= Math.min(Math.ceil(WORLD.height/cell)-1,Math.floor(b.y/cell)); y++)
      for (let x = Math.max(0,Math.floor(a.x/cell)); x <= Math.min(Math.ceil(WORLD.width/cell)-1,Math.floor(b.x/cell)); x++) want.push([x,y]);
    want.sort((p,q) => (p[0]-cx)**2+(p[1]-cy)**2-((q[0]-cx)**2+(q[1]-cy)**2));
    // A very large viewport must not cycle more visible tiles than fit in RAM.
    // Conservatively bound each tile by the map's full relief range. Keeping
    // the nearest set stable avoids rebuilding evicted tiles every idle frame.
    const limits=groundDetail.stats(),maxLift=(view.relief?.maxM||0)*PPM*LIFT;
    const tileBytes=Math.ceil((cell+44)*.5)*Math.ceil((cell*.5+44+maxLift)*.5)*4;
    want.length=Math.min(want.length,limits.maxTiles,Math.max(1,Math.floor(limits.maxBytes/tileBytes)));
    let budget = MOBILE_RENDER ? 2 : 3;
    g.globalAlpha = Math.min(1,(z()-.7)/.3) * (1 - (seasonState()?.snow || 0) * .95);
    for (const [x,y] of want) {
      let tile = groundDetail.get(x,y,false);
      if (!tile && budget > 0) { tile = groundDetail.get(x,y); budget--; }
      if (!tile) { view.groundIncomplete = true; continue; }
      paint(g, tile.canvas,sx(tile.x),sy(tile.y/SQ),tile.width*z(),tile.height*z());
      view.stats.groundDetailDraws++;
    }
    g.globalAlpha = 1;
  }
  const terrainSource = () => global.__MAP_AMBIENT_MOTION_V1__?.baseTerrainDraw || null;
  function tileSetup() {
    const r = z() * Math.min(devicePixelRatio || 1, 2);
    const raster = r <= 0.35 ? 0.25 : r <= 0.7 ? 0.5 : 1;
    const px = Math.min(512, 2 ** Math.floor(Math.log2(Math.max(128, Math.min(innerWidth, innerHeight)))));
    return { raster, px, world: px / raster };
  }
  function bakeTile(key, tx, ty, T) {
    const draw = terrainSource(); if (!draw) return null;
    const tile = document.createElement('canvas'); tile.width = tile.height = T.px;
    const left = tx * T.world, top = ty * T.world, old = [camera.x, camera.y, camera.zoom];
    ctx.save();
    try {
      camera.zoom = T.raster; camera.x = left + innerWidth / (2 * T.raster); camera.y = top + innerHeight / (2 * T.raster);
      if (typeof refreshWorldViewBounds === 'function') refreshWorldViewBounds();
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, T.px, T.px);
      ctx.setTransform(T.raster, 0, 0, T.raster, -left * T.raster, -top * T.raster);
      ctx.beginPath(); ctx.rect(left, top, T.world, T.world); ctx.clip();
      global.__STATIC_TERRAIN_CAPTURE_V301__ = true;
      try { withoutRoofs(draw); } finally { global.__STATIC_TERRAIN_CAPTURE_V301__ = false; }
      tile.getContext('2d').drawImage(canvas, 0, 0, T.px, T.px, 0, 0, T.px, T.px);
    } catch (err) { console.warn('iso: terrein', err); return null; }
    finally { [camera.x, camera.y, camera.zoom] = old; ctx.restore();
      if (typeof refreshWorldViewBounds === 'function') refreshWorldViewBounds(); }
    view.stats.tilesBaked++;
    return tile;
  }
  function drawGround(g = ctx) {
    if (g === ctx) { const dpr = canvas.width / Math.max(1, innerWidth); g.setTransform(dpr, 0, 0, dpr, 0, 0); }
    g.fillStyle = '#241a12'; g.fillRect(0, 0, (frameWidth || innerWidth), (frameHeight || innerHeight));
    layGround(g, view.ground.img);
  }
  // The painted map, or a smaller picture of the same map, over the frame.
  function layGround(g, img) {
    const G = view.ground, q = img.width / G.img.width;
    // Only the part on screen is copied: image pixels per game pixel are k across and
    // k/2 down; game (0, 0) at height 0 sits on image row pad (room above for the
    // raised northern edge). The image already shows the relief.
    const a = flatScreenToWorld(0, 0), b = flatScreenToWorld((frameWidth || innerWidth), (frameHeight || innerHeight)), k = G.k, h = k / 2;
    const c0 = Math.max(0, a.x * k), c1 = Math.min(G.img.width, b.x * k);
    const r0 = Math.max(0, G.pad + a.y * h), r1 = Math.min(G.img.height, G.pad + b.y * h);
    if (c1 <= c0 || r1 <= r0) return;
    g.imageSmoothingEnabled = true;
    paint(g, img, c0 * q, r0 * q, (c1 - c0) * q, (r1 - r0) * q, sx(c0 / k), sy((r0 - G.pad) / h), (c1 - c0) / k * z(), (r1 - r0) / h * z() * SQ);
  }
  function drawTerrain(g = ctx) {
    if (view.ground) { drawGround(g); view.stats.ground = true; return; }
    view.stats.ground = false;
    const T = tileSetup(), a = isoScreenToWorld(0, 0), b = isoScreenToWorld(frameWidth || innerWidth, frameHeight || innerHeight);
    const x0 = Math.max(0, Math.floor(a.x / T.world)), x1 = Math.min(Math.ceil(WORLD.width / T.world) - 1, Math.floor(b.x / T.world));
    const y0 = Math.max(0, Math.floor(a.y / T.world)), y1 = Math.min(Math.ceil(WORLD.height / T.world) - 1, Math.floor(b.y / T.world));
    let budget = 3; view.stats.tilesDrawn = 0; view.tileTick++;
    const want = [];
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) want.push([tx, ty]);
    // Nearest the centre first, so the middle of the screen fills in first.
    const cx = (a.x + b.x) / 2 / T.world, cy = (a.y + b.y) / 2 / T.world;
    want.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy));
    const tiles = [];
    for (const [tx, ty] of want) {
      const key = (view.village ? 'v' : '') + T.raster + ':' + T.px + ':' + tx + ':' + ty;
      let t = view.tiles.get(key);
      if (!t && budget > 0) { budget--; const c = bakeTile(key, tx, ty, T); if (c) { t = { c, used: 0 }; view.tiles.set(key, t); } }
      tiles.push([tx, ty, t]);
    }
    if (g === ctx) { const dpr = canvas.width / Math.max(1, innerWidth); g.setTransform(dpr, 0, 0, dpr, 0, 0); }
    g.fillStyle = '#241a12'; g.fillRect(0, 0, frameWidth || innerWidth, frameHeight || innerHeight);
    g.fillStyle = '#5f7448';
    g.fillRect(sx(0), sy(0), WORLD.width * z(), WORLD.height * z() * SQ);
    g.imageSmoothingEnabled = true;
    for (const [tx, ty, t] of tiles) {
      if (!t) { view.groundIncomplete = true; continue; }
      t.used = view.tileTick;
      const X = sx(tx * T.world), Y = sy(ty * T.world), W = T.world * z(), H = T.world * z() * SQ;
      paint(g, t.c, Math.floor(X), Math.floor(Y), Math.ceil(W + 1), Math.ceil(H + 1));
      view.stats.tilesDrawn++;
    }
    // Keep at most 96 tiles (about 100 MB at 512 px): drop the least recently used.
    if (view.tiles.size > 96) {
      [...view.tiles.entries()].sort((p, q) => p[1].used - q[1].used).slice(0, view.tiles.size - 96).forEach(([k]) => view.tiles.delete(k));
    }
  }

  // ---- per-unit animation memory ----
  function infoOf(u) {
    let m = view.info.get(u.id);
    if (!m) { m = { walk: 0, x: u.x, y: u.y, hp: u.hp, dir: dirOf(u.facing || 0), motion: presentation.create(u), firedAt: -99, reload: u.reload, meleeStrikeAt: u.meleeStrikeAt, musketShotAt: u.musketShotAt, misfiredAt: u.misfiredAt, speed: 0, alive: true, u,
      moving: undefined, pace: undefined, paceK: undefined, stand: undefined, parapet: undefined, digging: undefined, poke: undefined, fled: undefined, hides: undefined, stoodAt: undefined };
      view.info.set(u.id, m); }
    return m;
  }
  function track(u, m, now, dt, visible) {
    const d = presentation.update(m.motion, u, dt, now, elapsed, visible);
    // A real observed hit can kick up a little earth at the feet. Hidden units,
    // healing, close-combat reactions, water and bridge decks produce no dust.
    // (A man staggered by a ball, with no enemy at hand, does: troop-physics-v1.)
    if (visible && u.hp < m.hp && u.type !== 'worker' && !(u.meleeActionUntil > elapsed && units.some(e => e.side !== u.side && !e.dead && Math.abs(e.x - u.x) < 45 && Math.abs(e.y - u.y) < 45)) &&
      !global.__CHARGE_STUMBLE_V1__?.down(u) && !waterAtV067(u.x,u.y) && !deckAt(u.x,u.y)) {
      view.impacts.push({x:u.x,y:u.y,born:now,wet:(weather()?.wetness||0)>.4,seed:hash(u.id,Math.floor(elapsed*100))});
      const max = MOBILE_RENDER ? 48 : 96;
      if (view.impacts.length > max) view.impacts.splice(0,view.impacts.length-max);
    }
    m.hp = u.hp;
    if (d < 80) m.walk += d / PPM;
    m.speed = m.motion.speed; m.moving = m.motion.moving; m.dir = m.motion.dir;
    // A shot resets the reload clock upwards: that is when the man fired.
    const t = TYPES[u.type];
    const meleeStrike = u.type === 'cavalry' && Number.isFinite(u.meleeStrikeAt) && u.meleeStrikeAt !== m.meleeStrikeAt;
    const musketShot = Number.isFinite(u.musketShotAt) && u.musketShotAt !== m.musketShotAt;
    const misfire = Number.isFinite(u.misfiredAt) && u.misfiredAt !== m.misfiredAt;
    if (meleeStrike || musketShot || (!misfire && t && t.reload > 0 && u.reload > m.reload + t.reload * 0.4)) {
      m.firedAt = now; if (!m.moving) m.dir = dirOf(u.facing || 0);
      if (u.regimentId) view.regFire.set(u.regimentId, now);
      onShot(u, m, now);
    }
    m.meleeStrikeAt = u.meleeStrikeAt;
    m.musketShotAt = u.musketShotAt;m.misfiredAt = u.misfiredAt;
    m.x = u.x; m.y = u.y; m.reload = u.reload; m.u = u;
  }
  // Muzzle smoke, a little ahead of the man at shoulder height; a cloud for a gun.
  function onShot(u, m, now) {
    const a = u.facing || 0, gun = u.type === 'artillery';
    if (u.type === 'drummer' || u.type === 'worker' || u.side !== 'france' && typeof isVisibleToFrance === 'function' && !isVisibleToFrance(u)) return;
    const blade = u.type === 'cavalry' || u.attackMode === 'bayonet'; SOUND?.shot(u, blade ? 'steel' : gun ? 'cannon' : 'musket', true);
    if (blade) return;
    global.__LIGHTING_V1__?.flash(u.x, u.y, u.type, now); global.__NIGHT_FIRE_V1__?.shot(u.x, u.y, a, gun, now);
    const reach = gun ? 2.4 : 1.1, height = gun ? 0.9 : 1.45, n = gun ? 6 : 1;
    for (let i = 0; i < n; i++) {
      const s = hash(u.id + i * 7, Math.floor(now * 10));
      // One musket in three feeds the bank of smoke that hangs before a firing line; the rest is gone quickly.
      const bank = !gun && u.regimentId && (u.id + Math.floor(now / 3)) % 3 === 0;
      view.smoke.push({ wx: u.x + Math.cos(a) * (reach + i * 0.6) * PPM, wy: u.y + Math.sin(a) * (reach + i * 0.6) * PPM,
        h: height, born: now, facing:a, life: gun ? 5 + s * 1.5 : bank ? 8 + s * 5 : 2.2 + s * 1.3, size: gun ? 1.35 + s : bank ? .85 + s * .4 : .35 + s * .25, seed: s, musket: !gun, flame: gun && !i });
    }
    if (gun) view.gunFire.set(u.regimentId || u.id, now);
    if (view.smoke.length > SMOKE_MAX) view.smoke.splice(0, view.smoke.length - SMOKE_MAX);
  }

  // A man's look: grenadiers and voltigeurs (troops-v1) wear the elite
  // companies' uniforms (looks 4 and 5); on the open map the line keeps to the
  // three line looks, elsewhere a few men of each company are mixed in.
  const lookOf = u => {
    const p = NATIONS.prefix(u), h = hash(u.id, 7), kinds = !!global.__TROOPS_V1__;
    const key = !WHOLE.includes(p) ? p + (u.troop === 'grenadier' ? '4' : u.troop === 'guard' ? '6' : u.troop === 'sapper' ? '7' : u.troop === 'voltigeur' || u.troop === 'sharpshooter' || u.troop === 'rifle' ? '5' : !kinds && h < .2 ? h < .1 ? '4' : '5' : '')
      : u.troop === 'grenadier' ? p + '4' : u.troop === 'voltigeur' ? p + '5'
      : u.troop === 'sharpshooter' ? (p === 'fr' ? 'fr8' : 'br6') : p === 'fr' && u.troop === 'rifle' ? 'fr5' : p === 'br' && (u.troop === 'guard' || u.troop === 'sapper') ? 'br4'
      : u.troop === 'guard' || u.troop === 'rifle' ? p + '6' : u.troop === 'sapper' ? p + '7'
      : !kinds && h < 0.1 ? p + '4' : !kinds && h < 0.2 ? p + '5' : p + ['', '2', '3'][Math.floor(hash(u.id, 13) * 3)];
    // A troop type's uniform comes when first needed (lichte modus); the line's variations do not.
    if ((LIGHT || key === 'fr8') && u.troop && key !== p && !view.atlases[key]) want(key, INFANTRY);
    return view.atlases[key] ? key : p;
  };
  const crewIds = new Set();
  function refreshCrew() {
    crewIds.clear();
    for (const reg of regiments) {
      if (reg.destroyed) continue;
      const members = regimentMembers(reg);
      if (!members.some(u => u.type === 'artillery')) continue;
      for (const u of members) if (u.type !== 'artillery') crewIds.add(u.id);
    }
  }

  // Officers on horseback ride the cavalry officer's horse.
  // Lichte modus: a troop type's sheets load the first time one is drawn; until
  // then (as while the full mode streams them) it wears the base sheets.
  const wanted = new Set();
  function want(key, kinds) {
    if (!LIGHT && key !== 'fr8' || view.atlases[key] || wanted.has(key) || !assetState.ready) return;
    wanted.add(key); view.stats.lazySheets = wanted.size;
    load(key, kinds).catch(error => { assetState.failed++; console.warn('iso: troepensoort', key, error); });
  }
  const gunKey = (u, p) => {
    if (!WHOLE.includes(p)) return p + 'g';
    const m = GUN_MODEL[u.troop], k = p + 'g' + (m || '');
    if (m && !view.atlases[k]) want(k, ['gun' + m]);
    return view.atlases[k] ? k : p + 'g';
  };
  const mountedKey = (u, p) => {
    if (u.type !== 'officer' || u.troop !== 'mounted') return null;
    if (!WHOLE.includes(p)) return p + 'c';
    if (!view.atlases[p + 'co']) want(p + 'co', ['cavalry', 'cavfight']);
    return view.atlases[p + 'co'] ? p + 'co' : null;
  };
  function cavalryKey(u, p) {
    if (!WHOLE.includes(p)) {      // cuirassiers and lancers have their own riders, the others ride as light horse
      const k = p + 'c' + (u.type !== 'cavalry' ? '' : u.troop === 'cuirassier' ? 'k' : u.troop === 'lancer' ? 'l' : '');
      if (!view.atlases[k]) want(k, ['cavalry', 'cavfight']);
      return view.atlases[k] ? k : p + 'c';
    }
    const coat = p === 'br' && u.troop === 'cuirassier' || p === 'fr' && u.troop === 'greys' ? LIGHT ? '' : '2' : p === 'br' && u.troop === 'lancer' ? '' : u.troop === 'cuirassier' ? (view.atlases[p + 'ck'] || LIGHT ? 'k' : '2') : u.troop === 'lancer' ? 'l' : u.troop === 'greys' ? 'g'
      : u.troop === 'hussar' || LIGHT ? '' : (hash(u.id, 5) < 0.5 ? '' : '2');
    if (coat && !view.atlases[p + 'c' + coat]) want(p + 'c' + coat, ['cavalry', 'cavfight']);
    return mountedKey(u, p) || (view.atlases[p + 'c' + coat] ? p + 'c' + coat : p + 'c');
  }
  // The horse of rider `id` in the plain sheets, which paint every one of them chestnut: 0 as painted,
  // else 10 for a bay, 20 a black, 30 a grey, 40 a sorrel (iso-gl-scene-v1). His own for life, and after it.
  const PLAIN_HORSE = /^(fr|br|pr|at|ru|ot)c$/;
  const coatOf = (id, key) => { if (!PLAIN_HORSE.test(key)) return 0; const h = hash(id, 23); return h < .24 ? 0 : h < .5 ? 10 : h < .68 ? 20 : h < .78 ? 30 : 40; };
  // What a horse that stands does in turn, each in its own time: nose to the grass, a look to either side, a hoof
  // that paws; with musketry about, its head stays up. Frames of the sheet 'cavrest', fetched when horse first stands.
  const restAsked = new Set();
  function restOf(u, key, now) {
    const atlas = view.atlases[key]; if (!atlas) return -1;
    if (!atlas.byAnim.has('rest_e')) {
      if (assetState.ready && !restAsked.has(key)) { restAsked.add(key); loadSheet(key, 'cavrest').then(part => { for (const a of Object.keys(part.sheet.animations)) atlas.byAnim.set(a, part); }).catch(error => console.warn('iso: rustblad', key, error)); }
      return -1;
    }
    const turn = now / 4.6 + hash(u.id, 51) * 8, n = Math.floor(turn), at = (turn - n) * 4.6, h = hash(u.id + n * 131, 52), calm = now - (view.regFire.get(u.regimentId) ?? -99) > 9;
    if (h < .44) return -1;
    if (h < .68) return !calm ? -1 : at < .4 || at > 4.2 ? 0 : 1;
    if (h < .8) return at < 2.6 ? 2 : -1;
    if (h < .92) return at < 2.6 ? 3 : -1;
    return at < 2.4 && at % .8 < .45 ? 4 : -1;
  }
  // The march frame of one who is no unit (bearers, drivers), by the ground he has covered.
  const strides = new WeakMap();
  function footstep(o) {
    let q = strides.get(o); if (!q) strides.set(o, q = { x: o.x, y: o.y, far: hash(o.id || 1, 3) * 2 });
    const d = Math.hypot(o.x - q.x, o.y - q.y); if (d < 80) q.far += d / PPM; q.x = o.x; q.y = o.y; return Math.floor(q.far / 2.2 * 6) % 6;
  }
  // Animation for one live unit: [atlas key, animation, frame].
  function frameFor(u, m, now) {
    const p = NATIONS.prefix(u); let d = DIRS[m.dir];
    if (global.__CHARGE_STUMBLE_V1__?.down(u)) {
      const age = elapsed - u.chargeFallAt, duration = u.chargeFallUntil - u.chargeFallAt;
      const f = fallOf(u, DIRS[dirOf(u.chargeFallFacing || 0)]);
      // Fall, briefly lie down, then rise; no corpse, blood or wounded entry.
      if (f) return [f.key, f.anim, presentation.fallFrame(u.id, age, duration)];
    }
    const action = !u.routing && u.meleeActionUntil > elapsed ? u.meleeAction : null;
    const actionAge = elapsed - (u.meleeActionAt || 0), actionDir = DIRS[dirOf(u.meleeActionFacing || 0)];
    const since = now - m.firedAt, step = (_stride, n) => Math.floor(m.motion.phase * n) % n;
    if (u.type === 'cavalry' || mountedKey(u, p)) {
      // Period regiments have their own riders (troops-v1); huzaren ride the bays.
      const key = cavalryKey(u, p); if (!looseDone.has(key)) wantLoose(key);
      if (action === 'recoil' || action === 'brace') return [key, 'rear_' + actionDir, Math.min(1, Math.floor(actionAge / .2))];
      if (action === 'parry') return [key, 'slash_' + actionDir, actionAge < .12 ? 0 : 2];
      if (action === 'strike') {
        const f = presentation.strikeFrame(u, elapsed);
        return [key, 'slash_' + actionDir, u.meleeVariant ? 2 - f : f];
      }
      // A real sword blow finishes even while the horse takes a small step.
      if (since >= 0 && since < 0.54) return [key, 'slash_' + DIRS[dirOf(u.facing || 0)], Math.min(2, Math.floor(since / 0.18))];
      if (m.moving) {
        m.stoodAt = now;
        const gait = m.motion.gait;
        const stride = gait === 'gallop' ? 3.6 : gait === 'trot' ? 2.8 : 2.4;
        return [key, gait + '_' + d, step(stride, 6)];
      }
      const rest = now - (m.stoodAt ??= now) > 2 ? restOf(u, key, now) : -1;
      if (rest >= 0) { view.stats.resting++; return [key, 'rest_' + d, rest]; }
      return [key, 'idle_' + d, Math.floor(now / 0.7 + hash(u.id, 3) * 2) % 2];
    }
    if (u.type === 'worker') {
      const key = NATIONS.look(p, 'w');
      if (m.moving) return [key, 'march_' + d, step(MARCH_STRIDE, 6)];
      const builder=buildingPresentation?.worker(u,now);
      if(u.task==='build'&&buildingPresentation&&!builder)return [key,'idle_'+d,Math.floor(now/.7+hash(u.id,2))%2];
      // At work, facing what he works on, with the tool of the task: the axe on a
      // tree, the pickaxe on iron ore, the hoe on a field or a berry patch, the
      // hammer on a building going up.
      if (u.task && u.task !== 'idle' && u.task !== 'return') {
        const r = u.task === 'gather' || u.task === 'mine' ? u.resourceTarget : null, b = u.task === 'build' ? u.buildingTarget : null;
        const job = b ? 'build' : u.task === 'farm' ? 'farm' : r?.type === 'iron' || u.task === 'larder' && (u.preferredResourceType === 'stone' || u.preferredResourceType === 'gold') ? 'mine' : r?.type === 'food' ? 'farm' : 'work';
        const at = r || b, wd = at ? DIRS[dirOf(Math.atan2(at.y - u.y, at.x - u.x))] : d;
        const anim = view.atlases[key]?.byAnim.has(job + '_e') ? job : 'work';
        const f = anim==='build'&&builder?builder.frame:Math.floor(now / (anim === 'build' ? 0.22 : 0.3) + hash(u.id, 3) * 4) % 4;
        SOUND?.work(u, anim, f); return [key, anim + '_' + wd, f];
      }
      return [key, 'idle_' + d, Math.floor(now / 0.7 + hash(u.id, 2) * 2) % 2];
    }
    if (u.type === 'artillery') {
      const g = gunKey(u, p);
      if (m.moving) return [g, 'roll_' + d, step(1.2, 4)];
      if (since < 0.3) return [g, 'fire_' + d, since < 0.12 ? 0 : 1];
      return [g, 'idle_' + d, 0];
    }
    if (crewIds.has(u.id)) {
      if (m.moving) return [p + 'a', 'march_' + d, step(MARCH_STRIDE, 6)];
      const gun = view.gunFire.get(u.regimentId) ?? -99, t = now - gun;
      if (t < 2.4 && hash(u.id, 9) < 0.5 && !global.__GUN_TEAM_V1__) return [p + 'a', 'ram_' + d, Math.floor(t / 0.3) % 4];
      if (t < 2.4) return [p + 'a', 'load_' + d, Math.floor(t / 0.6) % 2];
      return [p + 'a', (hash(u.id, 11) < 0.5 ? 'ready_' : 'idle_') + d, Math.floor(now / 0.8 + hash(u.id, 2)) % 2];
    }
    if (u.type === 'officer' || u.type === 'drummer') {
      const key = p + (u.type === 'officer' ? 'o' : 'd');
      if (m.moving) return [key, 'march_' + d, step(MARCH_STRIDE, 6)];
      if (m.pace) return [key, 'march_' + DIRS[m.pace.dir], Math.floor(now / .3 + hash(u.id, 23) * 6) % 6];
      const busy = now - (view.regFire.get(u.regimentId) ?? -99) < 6;
      return [key, (busy ? 'command_' : 'idle_') + d, Math.floor(now / (busy ? 0.45 : 0.6)) % 2];
    }
    // Musketeers.
    const key = lookOf(u);
    if (action === 'strike') return [key, 'thrust_' + actionDir, presentation.strikeFrame(u, elapsed)];
    if (action === 'parry') return [key, 'aim_' + actionDir, actionAge < .12 ? 0 : 1];
    if (action === 'recoil') return [key, 'charge_' + actionDir, actionAge < .1 ? 0 : 1];
    const dk = view.atlases[key + ':dig'] ? key + ':dig' : p + ':dig';
    // Lichte modus: the digging sheet comes with the first spade (normal poses until then).
    if (LIGHT && (m.digging || m.parapet) && !view.atlases[p + ':dig'] && !wanted.has(p + ':dig') && assetState.ready) {
      wanted.add(p + ':dig');
      loadSheet(p, 'dig').then(part => { view.atlases[p + ':dig'] = indexAtlas([part]); }).catch(() => wanted.delete(p + ':dig'));
    }
    if (m.digging && !m.moving && !u.routing && view.atlases[dk]) {
      // Each man at his own pace through set, push, lever, lift, throw and back.
      return [dk, 'dig_' + DIRS[dirOf(m.digging.facing)], Math.floor(now / 0.28 + hash(u.id, 6) * 6) % 6];
    }
    if (m.parapet && view.atlases[dk]?.byAnim.has('rest_e') && (since < 0.42 || since >= 2.1)) {
      // Front rank on the parapet: musket laid on the bank, fired over it.
      const d2 = DIRS[dirOf(m.parapet.facing)];
      if (since < 0.42) return [dk, 'rfire_' + d2, Math.min(2, Math.floor(since / 0.14))];
      return [dk, 'rest_' + d2, Math.floor(now / 1.4 + hash(u.id, 2) * 2) % 2];
    }
    if (u.routing && u.injuryLevel === 2 && hurtAtlas(p)) return [p + ':hurt', (hash(u.id, 31) < .6 ? 'limp_' : 'hop_') + d, step(1.1, 6)];
    if (u.routing) return [key, 'rout_' + d, step(1.6, 6)];
    if (m.moving) return [key, (u.chargeTimer > 0 ? 'charge_' : 'march_') + d, step(MARCH_STRIDE, 6)];
    if (u.attackMode === 'bayonet') return [key, 'aim_' + d, 1];
    // In square he looks out over his own face of it; the front rank is down on one knee.
    const ranks = global.__RANK_POSES_V1__?.pose(u, now), kneel = (u.volleyRank === 0 && u.volleyRanks > 1 && !ranks?.wall) || (u.loose && !!global.__SHARPSHOOTER_V1__?.kneels(u) && !!view.atlases[key]?.byAnim.has('kaim_' + d)) || (!!ranks?.kneel && !!view.atlases[key]?.byAnim.has('kaim_' + d));
    if (Number.isFinite(ranks?.facing) && !(since < 0.42)) d = DIRS[dirOf(ranks.facing)];
    if (Number.isFinite(u.misfiredAt) && elapsed-u.misfiredAt>=0 && elapsed-u.misfiredAt<.42) return [key,'misfire_'+d,Math.min(2,Math.floor((elapsed-u.misfiredAt)/.14))];
    if (Number.isFinite(u.musketShotAt)) {
      const age=elapsed-u.musketShotAt;
      // The smoke over the bright muzzle runs on the real clock: when the battle runs slow or stands still, the pose ends with it.
      if(age>=0&&age<.42&&since<.5)return[key,(kneel?'kfire_':'fire_')+d,Math.min(2,Math.floor(age/.14))];
      if(kneel&&age>=.42&&age<.58*(u.volleyRanks-1)+.65)return[key,'kaim_'+d,0];
    }
    // Behind the wall of a fort he loads out of sight, on one knee.
    if (ranks?.wall && kneel && !m.moving) { view.stats.kneeling = (view.stats.kneeling || 0) + 1; return [key, 'kaim_' + d, 0]; }
    if (ranks?.wall && Number.isFinite(ranks.facing) && !m.moving && !(since < 0.42)) return [key, 'aim_' + d, 1];
    if(Number.isFinite(u.musketReload)&&u.reload>0){const p=Math.max(0,Math.min(1,1-u.reload/u.musketReload));
      // One man has his cartridge bitten while the next still fumbles in his pouch.
      return[key,'reload_'+d,Math.max(0,Math.min(3,Math.floor(Math.pow(p,.72+hash(u.id,51)*.7)*4+(hash(u.id,52)-.5)*.5)))];}
    if(u.volleyFireAt>=elapsed&&u.volleyFireAt-elapsed<.45)return[key,(kneel?'kaim_':'aim_')+d,1];
    if (since < 0.42) return [key, (kneel ? 'kfire_' : 'fire_') + d, Math.min(2, Math.floor(since / 0.14))];
    if (since < 2.1) return [key, 'reload_' + d, Math.min(3, Math.floor((since - 0.42) / 0.42))];
    const quiet = now - (view.regFire.get(u.regimentId) ?? -99);
    if (kneel) { view.stats.kneeling = (view.stats.kneeling || 0) + 1; return [key, 'kaim_' + d, 0]; }
    if (quiet < 6 && quiet > 1.6 && !Number.isFinite(ranks?.facing)) {
      // Between two volleys not everyone stands at the aim: some have the musket still at the shoulder or beside the foot.
      const w = (now / (3.5 + hash(u.id, 53) * 3) + hash(u.id, 54)) % 1;
      if (w < .2) return [key, 'idle_' + d, 0]; if (w < .36) return [key, 'reload_' + d, 3];
    }
    if (quiet < 6 || Number.isFinite(ranks?.facing)) return [key, 'aim_' + d, 1];
    // At rest each man keeps his own time: now and then he grounds his musket
    // beside his foot (order arms) for a few seconds, then shoulders it again,
    // and his small shifts of weight come at his own pace, not the line's.
    const h = hash(u.id, 13);
    if (quiet > 12 && (now / (6 + h * 7) + hash(u.id, 14)) % 1 < .3 + h * .25 && view.atlases[key]?.byAnim.has('reload_' + d)) {
      view.stats.orderArms++; return [key, 'reload_' + d, 3];
    }
    // Now and then he turns a little to one side to look along the line or
    // behind him, for about a second, then faces front again.
    if ((now / (7 + hash(u.id, 16) * 6) + hash(u.id, 17)) % 1 < .14) {
      view.stats.lookingRound++;
      return [key, 'idle_' + DIRS[(DIRS.indexOf(d) + (hash(u.id, 18) < .5 ? 1 : 7)) % 8], 0];
    }
    return [key, 'idle_' + d, Math.floor(now / (.8 + h * .9) + hash(u.id, 15) * 2) % 2];
  }
  // Fall: the man's own look and a fall chosen by his id; it plays once and stays.
  // The atlas and fall of a man going down facing d (null for guns and peasants).
  // Struck from the front he goes over backwards or doubles up, from behind he pitches
  // on his face, from the side he spins round; a shell throws him on his back.
  function fallWay(u) {
    const h = hash(u.id, 4), blow = u.fellV1;
    if (!Number.isFinite(blow?.dir)) return ['die', 'diefwd', 'dieside'][Math.floor(h * 3)];
    if (blow.shell) return h < .7 ? 'die' : 'dieside';
    const off = Math.abs(Math.atan2(Math.sin(blow.dir - (u.facing || 0)), Math.cos(blow.dir - (u.facing || 0))));
    return off > 2.2 ? (h < .7 ? 'die' : 'diefwd') : off < .9 ? 'diefwd' : 'dieside';
  }
  function fallOf(u, d) {
    const p = NATIONS.prefix(u), fall = fallWay(u) + '_' + d;
    if (u.type === 'cavalry') return { key: cavalryKey(u, p), anim: 'die_' + d };
    if (mountedKey(u, p)) return { key: mountedKey(u, p), anim: 'die_' + d };
    if (u.type === 'artillery' || u.type === 'worker') return null;
    if (crewIds.has(u.id)) return { key: p + 'a', anim: fall };
    return { key: u.type === 'officer' || u.type === 'drummer' ? p : lookOf(u), anim: fall };
  }
  // The sheets of a rider thrown and of a horse alone; they come when horse first ride on the field.
  const thrownKey = key => key.replace(/[2o]$/, '') + 'f';
  // His horse keeps its colour: a black for the French second coat and the cuirassiers,
  // a grey for the British one, the Scots Greys and the sipahis, a bay for everyone else.
  const looseKey = key => key === 'otck' ? 'brch2' : (WHOLE.includes(key.slice(0, 2)) ? key.slice(0, 2) : 'fr') + 'ch' + (/[2kg]$/.test(key) ? '2' : '');
  const PARTS = /^(frc[2klo]?|brc[2go]?|(pr|at|ru|ot)c[kl]?)$/;   // riders with sheets for both
  const looseWanted = new Set(), looseDone = new Set();
  function wantLoose(key) {
    if (LIGHT || !assetState.ready || assetState.background) return;
    looseDone.add(key); if (!PARTS.test(key)) return;
    for (const [k, kind] of [[thrownKey(key), 'thrown'], [looseKey(key), 'loose']]) if (!looseWanted.has(k)) { looseWanted.add(k); load(k, [kind]).catch(error => console.warn('iso: los paard', k, error)); }
  }
  function addCorpse(m, now) {
    const blow = m.u.fellV1, R = global.__BATTLE_REMAINS_V1__;
    // Thrown by a shell, he falls facing the burst.
    let way = blow?.shell && Number.isFinite(blow.dir) ? dirOf(blow.dir + Math.PI) : m.dir;
    // A horse goes down twisting to one side or the other: a troop shot down does not lie there as one row of copies.
    if (m.u.type === 'cavalry') way = (way + [0, 1, 7, 2, 6, 1, 7][Math.floor(hash(m.u.id, 31) * 7)]) % 8;
    const f = fallOf(m.u, DIRS[way]); if (!f) return;
    // A rider shot from the saddle: the man falls, the horse bolts.
    if (R && !LIGHT && PARTS.test(f.key) && !blow?.shell && R.parts(m.u)) {
      const k = thrownKey(f.key), horse = looseKey(f.key);
      if (view.atlases[k] && view.atlases[horse]) { R.bolt(m.u, m.x, m.y, m.u.facing || 0, elapsed, horse); f.key = k; f.anim = 'thrown_' + DIRS[way]; }
    }
    // A wounded man (medics-v1) lies there alive: he is drawn with the wounded, not as a corpse.
    const w = global.__MEDICS_V1__?.byId?.(m.u.id);
    if (w) { w.iso = { ...f, t0: now }; return; }
    const horse = m.u.type === 'cavalry';      // (he lies where he was seen: a squadron is drawn opened out)
    pushCorpse(m.x + (horse && m.ox || 0), m.y + (horse && m.oy || 0), f, now, m.u.id, blow);
  }
  function pushCorpse(x, y, f, t0, id = 0, blow = null) {
    // Carried on by the blow: a ball knocks him back a step, a shell flings him.
    const far = Number.isFinite(blow?.dir) ? (blow.shell ? 16 + 34 * blow.power : 5) : 0;
    view.corpses.push({ x: x + Math.cos(blow?.dir || 0) * far, y: y + Math.sin(blow?.dir || 0) * far, key: f.key, anim: f.anim, t0, id, far, dir: blow?.dir || 0, up: blow?.shell ? .5 + .9 * blow.power : 0 });
    if (view.corpses.length > CORPSE_MAX) view.corpses.splice(0, view.corpses.length - CORPSE_MAX);
  }
  // ---- the wounded and the stretcher teams (medics-v1) ----
  // A wounded man lies as he fell, bleeding, with a small white mark so he is told
  // from the dead; the bearers carry him off between them on a canvas stretcher.
  // Drawn once and copied: a hand drawing for every wounded man would be a copy to the chip each.
  // Wounded men on their way to the rear (wounded-ways-v1) have a sheet of their own; it comes with the first of them.
  function hurtAtlas(p) {
    const k = p + ':hurt'; if (view.atlases[k]) return view.atlases[k];
    if (!wanted.has(k)) { wanted.add(k); loadSheet(p, 'hurt').then(part => { view.atlases[k] = indexAtlas([part]); }).catch(error => console.warn('iso: gewonden', p, error)); }
    return null;
  }
  const HURT_STEP = { limp: 4.6, hop: 4, knees: 2.8, drag: 2 };   // px travelled per frame
  let woundStamp = null;
  function woundMark() {
    if (woundStamp) return woundStamp;
    const c = woundStamp = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 32;
    g.fillStyle = 'rgb(250,248,240)'; g.beginPath(); g.arc(16, 16, 15.5, 0, 7); g.fill();
    g.fillStyle = 'rgb(150,20,20)'; g.fillRect(13, 6, 6, 20); g.fillRect(6, 13, 20, 6);
    return c;
  }
  // The men round a gun besides the two the game knows (gun-team-v1), and the chest behind it.
  function gunTeamDrawables(list, t, k) {
    const team = global.__GUN_TEAM_V1__; view.stats.gunTeam = 0; if (!team || z() < .45 || view.overview) return; const guns = [];
    for (const reg of regiments) {
      if (reg.destroyed || reg.kind !== 'artillery') continue; const members = regimentMembers(reg), u = members.find(v => v.type === 'artillery'); if (!u || u.side !== 'france' && typeof isVisibleToFrance === 'function' && !isVisibleToFrance(u)) continue;
      const X = sx(u.x), Y = gy(u.x, u.y); if (X < -160 || X > innerWidth + 160 || Y < -120 || Y > innerHeight + 200) continue;
      const m = view.info.get(u.id); if (!m) continue;
      guns.push({ id: u.id, u, x: u.x, y: u.y, facing: u.facing || 0, moving: !!m.moving, since: t - (view.gunFire.get(reg.id) ?? -99), crew: members.length - 1, ok: !(m.stand > 1) && !u.embarked && !u.shelteredIn && !deckAt(u.x, u.y) });
    }
    const open = (x, y) => !(typeof waterAtV067 === 'function' && waterAtV067(x, y)) && !deckAt(x, y), { men, chests } = team.update(guns, t);
    for (const c of chests) { if (!open(c.x, c.y)) continue; const X = sx(c.x), Y = gy(c.x, c.y), q = z();
      list.push({ gpu: true, y: c.y, draw: () => { const was = ctx.globalAlpha; ctx.globalAlpha = was * c.alpha; drawImage(team.chestPicture(), X - 15 * q, Y - 18 * q, 30 * q, 24 * q); ctx.globalAlpha = was; } }); }
    for (const m of men) {
      if (!open(m.x, m.y)) continue; const X = sx(m.x), Y = gy(m.x, m.y), key = NATIONS.prefix(m.gun.u) + 'a', d = DIRS[dirOf(m.facing)], own = m.who * 1.7 + m.gun.id;
      const anim = m.walking ? 'march_' : m.does + '_', f = m.walking ? Math.floor(m.step / (MARCH_STRIDE * PPM / 6)) % 6 : m.does === 'ram' ? Math.floor(t / .28) % 4 : Math.floor(t / .7 + own) % 2;
      list.push({ gpu: true, y: m.y, draw: () => { const was = ctx.globalAlpha; ctx.globalAlpha = was * m.alpha; glFrame.wear = coatOf(Math.round(own * 10), key); if (drawSprite(view.atlases[key], anim + d, f, X, Y, k)) view.stats.gunTeam++; glFrame.wear = 0; ctx.globalAlpha = was; } });
    }
  }
  function medicsDrawables(list, t, k) {
    const M = global.__MEDICS_V1__; if (!M) return;
    const seen = w => w.side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance({ side: w.side, x: w.x, y: w.y });
    let lying = 0, teams = 0; const k0 = Math.max(0.6, z());
    for (const w of M.wounded()) {
      if (!w.iso) w.iso = { ...(fallOf(w.u, 'e') || { key: '', anim: '' }), t0: t - 1 };
      if (w.state === 'dead' && !w.corpse) { w.corpse = true; if (w.iso.key) pushCorpse(w.x, w.y, w.iso, w.iso.t0, w.id); continue; }
      if (w.state !== 'lying' || !seen(w)) continue;
      const X = sx(w.x), Y = gy(w.x, w.y);
      if (X < -60 || X > innerWidth + 60 || Y < -40 || Y > innerHeight + 80) continue;
      lying++;
      list.push({ gpu: true, y: w.y - 0.5, area: [X - 60 * k0, Y - 60 * k0, X + 60 * k0, Y + 30 * k0], draw: () => {
        const hurt = w.up && hurtAtlas(NATIONS.prefix(w.u?.nativeSide || w.side)), crept = w.crept || 0;
        if (!hurt || crept < 14) bloodPool(X, Y, t - w.iso.t0, hash(w.id, 7));
        if (hurt) drawSprite(hurt, w.way + '_' + DIRS[dirOf(w.facing || 0)], w.going ? Math.floor(crept / HURT_STEP[w.way] + hash(w.id, 9) * 6) % 6 : 0, X, Y, k);
        else layDown(X, Y, w.id, w.iso.anim, Math.min(1, (t - w.iso.t0) / .62), () => drawSprite(view.atlases[w.iso.key], w.iso.anim, Math.min(3, Math.floor((t - w.iso.t0) / DIE_FRAME)), X, Y, k));
        // Alive: a small white mark over him, slowly fading in and out.
        const a = 0.55 + 0.35 * Math.sin(t * 2.4 + w.id), mr = Math.max(2.2, 3 * z()), my = Y - (hurt && (w.way === 'limp' || w.way === 'hop') ? 2.05 : 0.7) * LIFT * PPM * z();
        const old = ctx.globalAlpha; ctx.globalAlpha = old * a; drawImage(woundMark(), X - mr, my - mr, mr * 2, mr * 2); ctx.globalAlpha = old;
      } });
    }
    for (const tm of M.teams()) {
      if (!seenTeam(tm)) continue;
      const X = sx(tm.x), Y = gy(tm.x, tm.y);
      if (X < -80 || X > innerWidth + 80 || Y < -60 || Y > innerHeight + 100) continue;
      teams++;
      const carried = tm.state === 'carry' && tm.target, c = Math.cos(tm.facing), sn = Math.sin(tm.facing), half = 0.95 * PPM;
      const ends = [[tm.x - c * half, tm.y - sn * half], [tm.x + c * half, tm.y + sn * half]].sort((a, b) => a[1] - b[1]);
      list.push({ gpu: true, y: tm.y, area: [X - 70 * k0, Y - 80 * k0, X + 70 * k0, Y + 40 * k0], draw: () => {
        const d = DIRS[dirOf(tm.facing)], atlas = view.atlases[NATIONS.look(NATIONS.prefix(tm), 'w')];
        const anim = (tm.moving ? 'march_' : 'idle_') + d, f = tm.moving ? footstep(tm) : Math.floor(t / 0.7 + tm.id) % 2;
        drawSprite(atlas, anim, f, sx(ends[0][0]), gy(ends[0][0], ends[0][1]), k);
        // The stretcher at the bearers' hands: two poles and the canvas between.
        const lift = 0.75 * LIFT * PPM * z(), nx = -sn * 0.3 * PPM, ny = c * 0.3 * PPM;
        const corner = (ex, ey, s) => [sx(ex + nx * s), gy(ex + nx * s, ey + ny * s) - lift];
        const a = [tm.x - c * half * 0.8, tm.y - sn * half * 0.8], b = [tm.x + c * half * 0.8, tm.y + sn * half * 0.8];
        const q = [corner(a[0], a[1], -1), corner(b[0], b[1], -1), corner(b[0], b[1], 1), corner(a[0], a[1], 1)];
        layStretcher(q);
        if (carried && tm.target.iso?.key) drawSprite(view.atlases[tm.target.iso.key], tm.target.iso.anim, 3, X, Y - lift * 0.85, k * 0.95);
        drawSprite(atlas, anim, (f + 3) % (tm.moving ? 6 : 2), sx(ends[1][0]), gy(ends[1][0], ends[1][1]), k);
      } });
    }
    st().wounded = lying; st().stretcherTeams = teams;
  }
  // Canvas between two poles, laid over the four corners q: a picture on the graphics chip, by hand elsewhere.
  const stretcherPics = new Map();
  function layStretcher(q) {
    const thick = Math.max(1, 1.6 * z()), ux = q[1][0] - q[0][0], uy = q[1][1] - q[0][1], vx = q[3][0] - q[0][0], vy = q[3][1] - q[0][1], long = Math.hypot(ux, uy), wide = Math.abs(ux * vy - uy * vx) / (long || 1);
    if (glFrame.mode === 'scene' && !glFrame.hand && glFrame.scene.lay && wide > .5) {
      // How thick a pole is beside the width between them, in sixteenths: the picture is as wide as the canvas and both poles.
      const part = Math.min(16, Math.max(1, Math.round(thick / wide * 16))), H = 16 + part; let c = stretcherPics.get(part);
      if (!c) { c = document.createElement('canvas'); c.width = 64; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#d9d1ba'; g.fillRect(0, 0, 64, H); g.fillStyle = '#5a4026'; g.fillRect(0, 0, 64, part); g.fillRect(0, 16, 64, part); stretcherPics.set(part, c); }
      const k = part / 32, h = 1 + part / 16;
      glFrame.scene.lay(q[0][0], q[0][1], ux, uy, vx, vy); try { if (glSprite(c, [q[0][0], q[0][1] - k, 1, h])) return; } finally { glFrame.scene.lean(null); }
    }
    gpu?.end();
    ctx.fillStyle = '#d9d1ba'; ctx.beginPath(); ctx.moveTo(...q[0]); for (const pt of q.slice(1)) ctx.lineTo(...pt); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5a4026'; ctx.lineWidth = thick; ctx.beginPath(); ctx.moveTo(...q[0]); ctx.lineTo(...q[1]); ctx.moveTo(...q[3]); ctx.lineTo(...q[2]); ctx.stroke();
  }
  // ---- the ammunition carts (army-supply-v1, supply-art-v1) ----
  function supplyDrawables(list, t, k) {
    const driver = LIGHT ? null : c => {
      const a = c.facing + 0.42, x = c.x + Math.cos(a) * 2.1 * PPM, y = c.y + Math.sin(a) * 2.1 * PPM, atlas = view.atlases[NATIONS.look(NATIONS.prefix(c), 'w')];
      list.push({ gpu: true, y, draw: () => drawSprite(atlas, (c.moving ? 'march_' : 'idle_') + DIRS[dirOf(c.facing)], c.moving ? footstep(c) : Math.floor(t / 0.7 + c.id) % 2, sx(x), gy(x, y), k) });
    };
    st().carts = global.__SUPPLY_ART_V1__?.draw(list, { sx, gy, z: z(), k, dir: dirOf, draw: drawImage, driver, load: loadImage, folder: ASSETS + 'iso/field/', seen: seenTeam, t }) || 0;
  }
  // ---- wildlife (wildlife-v1): deer and rabbits, seen only where France can see ----
  const WILD_KEY = { stag: 'wds', hind: 'wdh', rabbit: 'wrb' };
  function wildlifeDrawables(list, t, k) {
    const W = global.__WILDLIFE_V1__; if (!W) return;
    let n = 0;
    for (const a of W.animals()) {
      const X = sx(a.x), Y = gy(a.x, a.y);
      if (X < -60 || X > innerWidth + 60 || Y < -40 || Y > innerHeight + 60) continue;
      if (typeof isVisibleToFrance === 'function' && !isVisibleToFrance({ side: 'wild', x: a.x, y: a.y })) continue;
      const key = WILD_KEY[a.kind], atlas = view.atlases[key];
      // Lichte modus: fetched when the first one comes into view.
      if (!atlas) { if (LIGHT && assetState.ready && !ruralAsked.has(key)) { ruralAsked.add(key); load(key, [a.kind]).catch(error => console.warn('iso: blad', key, error)); } continue; }
      const rabbit = a.kind === 'rabbit', d = DIRS[dirOf(a.facing)], ph = hash(a.id, 5) * 8;
      const anim = a.state === 'run' ? (rabbit ? 'hop' : 'run') : a.state === 'walk' ? (rabbit ? 'hop' : 'walk') : a.state;
      const frames = anim === 'walk' || anim === 'run' ? 6 : anim === 'hop' ? 4 : 2;
      const rate = anim === 'run' ? 0.09 : anim === 'hop' ? (a.state === 'run' ? 0.08 : 0.13) : anim === 'walk' ? 0.16 : 0.9;
      const f = Math.floor(t / rate + ph) % frames;
      list.push({ gpu: true, y: a.y, draw: () => drawSprite(atlas, anim + '_' + d, f, X, Y, k) });
      n++;
    }
    st().wildlife = n;
  }
  // Fox, boar, pheasant, ducks and storks (wild-land-v1).
  function wildLandDrawables(list, k) {
    const L = global.__WILD_LAND_V1__; if (!L || !assetState.ready || z() < .45) return;
    const w = innerWidth / 2 / z(), h = innerHeight / 2 / (z() * SQ);
    st().wildLand = L.drawables(list, { sx, gy, z: z(), k, now: elapsed, draw: drawImage, load: loadImage, folder: ASSETS + 'iso/wild/', box: [camera.x - w, camera.y - h, camera.x + w, camera.y + h],
      seen: (x, y) => typeof isVisibleToFrance !== 'function' || isVisibleToFrance({ side: 'wild', x, y }) });
  }
  // Flocks, herds and the folk on the fields (rural-life-v1).
  // A sheet is fetched when one of its kind first comes into view; in light mode one coat of cow and sheep does.
  const ruralAsked = new Set();
  function ruralSheet(L, a) {
    const plate = L.sheet(a.kind, LIGHT); if (!plate) return null;   // no picture of him: he is left out, the rest is drawn
    const [key, kind] = plate, atlas = view.atlases[key];
    // The light mode has the battle on screen first; the villagers come out a moment later.
    if (!atlas && kind && assetState.ready && !ruralAsked.has(key) && !(LIGHT && a.trade && performance.now() < 12000)) {
      ruralAsked.add(key); load(key, [kind]).catch(error => console.warn('iso: blad', key, error));
    }
    return atlas;
  }
  // The cows of a herd in their own hides, dyed as the horses are (iso-gl-scene-v1): red as painted, brown, black, white, fawn.
  const hideOf = a => { if (a.kind !== 'cow' && !(LIGHT && a.kind === 'cow2')) return 0; const h = hash(a.id, 61); return h < .3 ? 0 : h < .5 ? 20 : h < .68 ? 30 : h < .84 ? 40 : 50; };
  function ruralDrawables(list, t, k) {
    const L = global.__RURAL_LIFE_V1__; if (!L) return;
    L.update(elapsed); let n = 0;
    for (const g of L.groups()) {
      const X0 = sx(g.x), Y0 = gy(g.x, g.y), far = (g.r + 160) * z();
      if (!g.home || !g.animals.some(a => a.hurry)) { if (X0 < -far || X0 > innerWidth + far || Y0 < -far || Y0 > innerHeight + far) continue; }
      if (L.taken(g.site)) continue;
      for (const a of g.animals) {
        if (a.away) continue;
        const X = sx(a.x), Y = gy(a.x, a.y);
        if (X < -80 || X > innerWidth + 80 || Y < -40 || Y > innerHeight + 90) continue;
        // Part of the land: shown wherever it has been explored.
        if (typeof isExploredV06 === 'function' && !isExploredV06(a.x, a.y)) continue;
        const atlas = ruralSheet(L, a); if (!atlas) continue;
        const [state, f] = L.frame(a, elapsed);
        list.push({ gpu: true, y: a.y, draw: () => { glFrame.wear = hideOf(a); drawSprite(atlas, state + '_' + DIRS[dirOf(a.facing)], f, X, Y, k); glFrame.wear = 0; } }); n++;
      }
    }
    st().rural = n;
  }
  // Horses without their riders (battle-remains-v1).
  function looseHorseDrawables(list, t, k) {
    const R = global.__BATTLE_REMAINS_V1__; if (!R) return;
    R.update(elapsed); let n = 0;
    for (const h of R.horses()) {
      const X = sx(h.x), Y = gy(h.x, h.y), atlas = view.atlases[h.sheet || (NATIONS.near(h) + 'ch')];
      if (!atlas || X < -80 || X > innerWidth + 80 || Y < -40 || Y > innerHeight + 90) continue;
      if (typeof isVisibleToFrance === 'function' && !isVisibleToFrance({ side: 'wild', x: h.x, y: h.y })) continue;
      const [anim, f] = R.frame(h, elapsed);
      list.push({ gpu: true, y: h.y, draw: () => { glFrame.wear = coatOf(h.id, /2$/.test(h.sheet) ? '' : 'frc'); drawSprite(atlas, anim + '_' + DIRS[dirOf(h.facing)], f, X, Y, k); glFrame.wear = 0; } }); n++;
    }
    st().looseHorses = n;
  }
  // Muskets, shakos and drums men threw away as they ran, flat on the grass.
  function drawKit() {
    const R = global.__BATTLE_REMAINS_V1__; if (!R || z() < .55) return;
    const k = PPM * z() / R.scale; let n = 0;
    for (const q of R.kit()) {
      const X = sx(q.x), Y = gy(q.x, q.y); if (X < -40 || X > innerWidth + 40 || Y < -40 || Y > innerHeight + 40) continue;
      if (typeof isVisibleToFrance === 'function' && !isVisibleToFrance({ side: 'wild', x: q.x, y: q.y })) continue;
      const [c, x, y, s] = R.cell(q); drawImage(c, x, y, s, s, X - s / 2 * k, Y - s / 2 * k, s * k, s * k); n++;
    }
    st().kit = n;
  }
  const seenTeam = tm => tm.side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance({ side: tm.side, x: tm.x, y: tm.y });
  const st = () => view.stats;
  // ---- hand grenades (grenades-v1): the lit grenade in its arc, the burst, the scorch ----
  const burstSeen = new WeakSet();
  function drawGrenades() {
    const G = global.__GRENADES_V1__; if (!G) return;
    for (const g of G.flying()) {
      const f = Math.min(1, (elapsed - g.t0) / g.flight), x = g.x0 + (g.x1 - g.x0) * f, y = g.y0 + (g.y1 - g.y0) * f;
      const h = (1.4 + Math.sin(f * Math.PI) * 2.6) * LIFT * PPM * z(), X = sx(x), Y = gy(x, y), r = Math.max(1.4, 1.9 * z());
      ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(X, Y, r * 1.1, r * 0.45, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#1b1a18'; ctx.beginPath(); ctx.arc(X, Y - h, r, 0, 7); ctx.fill();
      // The fuse fizzing.
      ctx.fillStyle = Math.random() < 0.5 ? '#ffd27a' : '#ff8a2a'; ctx.beginPath(); ctx.arc(X + r * 0.8, Y - h - r * 0.9, Math.max(1, r * 0.55), 0, 7); ctx.fill();
    }
    const now = performance.now() / 1000;
    for (const b of G.bursts()) {
      const age = elapsed - b.t; if (age < 0 || age > 0.5) continue;
      const X = sx(b.x), Y = gy(b.x, b.y), big = b.size || 1;
      if (!burstSeen.has(b)) {
        burstSeen.add(b);
        // Smoke from the burst, and the bang.
        for (let i = 0; i < 6; i++) { const s = hash(b.x + i, b.y); view.smoke.push({ wx: b.x + (s - 0.5) * 30 * big, wy: b.y + (hash(i, b.x) - 0.5) * 20 * big, h: (0.4 + s * 0.6) * (big * 2 - 1), born: now, life: 2.5 + s * 2, size: 0.5 + s * 0.4, seed: s }); }
        if (view.smoke.length > SMOKE_MAX) view.smoke.splice(0, view.smoke.length - SMOKE_MAX);
        SOUND?.play('cannon', { x: b.x, y: b.y, gain: .3 + .25 * big, rate: 1.5 / big, gap: .05 });
      }
      marks.fire(ctx, X, Y, PPM * z(), 5 * big, age / 0.5, hash(b.x, b.y));
    }
  }
  function drawScorches() {
    const G = global.__GRENADES_V1__; if (!G) return;
    for (const c of G.scorches()) {
      const age = elapsed - c.t; if (age < 0 || age > 60) continue;
      const X = sx(c.x), Y = gy(c.x, c.y); if (X < -40 || X > innerWidth + 40 || Y < -40 || Y > innerHeight + 40) continue;
      const r = 0.75 * PPM * z(), a = Math.min(1, (60 - age) / 20);
      marks.scorch(ctx, X, Y, r * 1.2, a, hash(c.x, c.y));
    }
  }
  // Blood seeping out under a fallen man: a dark pool that spreads over a few seconds.
  // ---- small hand-drawn pieces as sprites, for the WebGL scene ----
  // A pool of blood (field-marks-v1, at 16 turns), a berry and a rock, drawn once on one
  // sheet and laid by the graphics chip at any size and opacity. The berry and
  // the rock only in the WebGL scene; the canvas keeps its paths.
  const handSheet = (() => {
    const N = 16, S = 64, c = document.createElement('canvas'); c.width = S * N; c.height = S * 3;
    const g = c.getContext('2d');
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI;
      marks.blood(g, S * i + S / 2, S / 2, 30, a, false, i); marks.blood(g, S * i + S / 2, S * 1.5, 30, a, true, i);
    }
    g.fillStyle = '#8c1f2a'; g.beginPath(); g.arc(S / 2, S * 2.5, 30, 0, 7); g.fill();
    // A rock at s = 24 (drawRock's shapes), its foot at (S + 28, 2S + 36).
    const x = S + 28, y = S * 2 + 36, r = 24;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x + r * .2, y + r * .1, r * 1.2, r * .45, 0, 0, 7); g.fill();
    g.fillStyle = '#7c7a73'; g.beginPath(); g.moveTo(x - r, y); g.lineTo(x - r * .5, y - r * 1.1); g.lineTo(x + r * .4, y - r * 1.3);
    g.lineTo(x + r, y - r * .3); g.lineTo(x + r * .6, y + r * .2); g.closePath(); g.fill();
    g.fillStyle = '#9a978d'; g.beginPath(); g.moveTo(x - r * .5, y - r * 1.1); g.lineTo(x + r * .4, y - r * 1.3); g.lineTo(x + r * .1, y - r * .5); g.closePath(); g.fill();
    return { canvas: c, N, S };
  })();
  const glHand = () => glFrame.mode === 'scene';
  // These pieces go to the chip as sprites when the WebGL scene runs this frame.
  const glScene = () => !!global.__ISO_GL_SCENE_V1__?.active();
  // An oval of the sheet (row 0 or 1) at (cx, cy), long radius r, turned a, at this opacity.
  function sheetOval(row, cx, cy, r, a, alpha) {
    const { canvas: c, N, S } = handSheet, turn = ((a % Math.PI) + Math.PI) % Math.PI, i = Math.round(turn / Math.PI * N) % N, k = r / 30;
    const old = ctx.globalAlpha; ctx.globalAlpha = old * alpha;
    drawImage(c, S * i, S * row, S, S, cx - S / 2 * k, cy - S / 2 * k, S * k, S * k);
    ctx.globalAlpha = old;
  }
  function bloodPool(X, Y, age, seed) {
    const g = Math.min(1, Math.max(0, age) / BLOOD_SPREAD), r = (0.25 + 0.4 * g) * PPM * z() * (0.85 + seed * 0.3);
    const ox = (seed - 0.5) * 0.5 * PPM * z();
    sheetOval(0, X + ox, Y, r, seed * 2, 0.42 + 0.22 * g); if (g > 0) sheetOval(1, X + ox * 0.8, Y, r * 0.62, seed * 2, 0.5 * g);
  }

  // ---- props for buildings and resources ----
  const BUILDING_PROP = { towncenter: 'townhall', barracks: 'barracks', house: 'cottage', stable:'barn', foundry:'foundry', mine: 'mine', lumbercamp: 'woodyard', storehouse: 'store', camp: 'camp', hunt: 'lodge', fishery: 'fishery', harbour: 'harbour', ranch: 'ranch', quarry: 'quarry', goldmine: 'goldmine', market: 'markethall', mill: 'windmill0', smithy: 'smithy', sawmill: 'sawmill', church: 'church', tower: 'tower', hospital: 'hospital' };
  const WIDE = { towncenter: 2.7, mine: 2.3, lumbercamp: 2.3, storehouse: 2.5, foundry: 2.5, camp: 1.7, hunt: 1.9, fishery: 2.2, harbour: 2.3, ranch: 1.8, quarry: 2.6, goldmine: 2.6, market: 2.1, mill: 2.6, smithy: 2.1, sawmill: 2.4, church: 2.3 };      // drawn width against the footprint: these stand in a yard of their own
  const TRADE_BUILDINGS = new Set(['camp', 'hunt', 'fishery', 'harbour', 'ranch', 'quarry', 'goldmine', 'market', 'mill', 'smithy', 'sawmill', 'church']);      // in iso/trades, fetched with the first of them
  const HOUSE_PROP = { 2: 'farmhouse', 3: 'farmhouse' };
  // Two tiny cached overlays; upgraded towers still use the GPU sprite batch.
  const towerWorks = new Map();
  function towerWorksSprite(level) {
    if (towerWorks.has(level)) return towerWorks.get(level);
    const c = document.createElement('canvas'); c.width = 160; c.height = 84;
    const g = c.getContext('2d');
    for (let edge = 0; edge < 2; edge++) for (let i = 0; i < 9; i++) {
      const x = 20 + edge * 60 + i * 7.5, y = 30 + (edge ? 1 - i / 8 : i / 8) * 28;
      if (level === 2) {
        g.fillStyle = i % 2 ? '#705034' : '#8a653c';
        g.fillRect(x - 3, y - 21, 6, 23);
        g.fillStyle = '#b39462'; g.beginPath(); g.moveTo(x - 3, y - 21); g.lineTo(x, y - 26); g.lineTo(x + 3, y - 21); g.fill();
      } else {
        for (let row = 0; row < 2; row++) {
          g.fillStyle = (i + row) % 2 ? '#a99a75' : '#c0af86'; g.strokeStyle = '#75694e'; g.lineWidth = 1;
          g.beginPath(); g.ellipse(x, y - row * 7 - 3, 6, 5, edge ? -.35 : .35, 0, Math.PI * 2); g.fill(); g.stroke();
        }
      }
    }
    towerWorks.set(level, c); return c;
  }
  // How large a building's picture is laid: a tower and a hospital by true size, the others by their plan.
  const buildingScale = (b, prop) => b.type === 'tower' ? spriteK() * 0.55 : b.type === 'hospital' ? spriteK() * 0.7 : b.w * z() * (WIDE[b.type] || 1.45) * (b.houseLevel > 1 ? .95 + b.houseLevel * .15 : 1) / prop.w;
  // The picture of a building about to be placed (build-ghost-v1).
  function ghostArt(g) {
    const base = BUILDING_PROP[g.type]; if (!base) return null; const ours = buildings.find(b => b.side === 'france'), kind = propFor(base, ours || 'france');
    const prop = view.props[kind]; if (!prop) { if (TRADE_BUILDINGS.has(g.type)) loadTrades(); return null; }
    const k = buildingScale(g, prop); return { image: prop.image, x: sx(g.x) - prop.pivot.x * k, y: gy(g.x, g.y) - prop.pivot.y * k, w: prop.w * k, h: prop.h * k };
  }
  function buildingDrawable(b) {
    if (b.dead) return null;
    if (b.side === 'britain' && typeof isVisibleToFrance === 'function' && !isVisibleToFrance(b)) return null;
    const margin=Math.max(180,b.w*z()*2,b.h*z()*3),cx=sx(b.x),cy=gy(b.x,b.y);
    if(cx < -margin || cx > innerWidth+margin || cy < -margin || cy > innerHeight+margin)return null;
    const base = b.type === 'house' && b.houseLevel > 1 ? HOUSE_PROP[b.houseLevel] : BUILDING_PROP[b.type] || 'cottage', kind = propFor(base, b);
    let prop = view.props[kind]; if (!prop) { if (TRADE_BUILDINGS.has(b.type)) loadTrades(); return null; }
    const crumble = global.__CRUMBLE_V1__;
    if (b.type === 'mill' && b.complete && !(crumble?.step(b) > 0)) prop = view.props['windmill' + Math.floor(elapsed * 3.2 + b.id) % 6] || prop;      // the sails turn
    else if(z()>=.85&&!view.overview){const plain=prop;prop=buildingPresentation?.decorate(b.houseLevel>1?'house-large':b.type,b.nativeSide||b.side,prop)||prop;global.__SNOW_COVER_V1__?.link(prop.image,plain.image);}
    // Fit the rendered building to the game's footprint (a little larger: the
    // props carry their eaves and yard beyond the walls).
    // A tower stands tall over the men (a bit over half true size, like a
    // house's miniature footprint would make it a stump next to them).
    const k = buildingScale(b, prop);
    if (crumble) prop = crumble.look(b, prop, k / z());
    if (b.type === 'tower') towerSmoke(b, prop, k);
    // A site whose walls are still low hides no one behind it: no see-through yet.
    return { gpu: b.complete !== false, solid: true, y: b.y + b.h * 0.3, cover: b.complete !== false || (b.construction || 0) >= 0.6, box: box(sx(b.x), gy(b.x, b.y), prop.pivot.x, prop.pivot.y, prop.w, prop.h, k), draw: () => {
      if (b.complete === false) { drawConstruction(b, prop, k); view.stats.props++; return; }
      lamps = b.dead ? 0 : global.__LIT_WINDOWS_V1__?.strength(hash(b.id, 31), b.type !== 'house' && b.type !== 'mill' && b.type !== 'church') || 0;
      drawScenery(prop.image, sx(b.x) - prop.pivot.x * k, gy(b.x, b.y) - prop.pivot.y * k, prop.w * k, prop.h * k); lamps = 0;
      if (detailed() && !(b.hp < b.maxHp * .6) && !(b.burning > 0)) global.__HEARTH_SMOKE_V1__?.building(kind, hash(b.id, 57), sx(b.x) - prop.pivot.x * k, gy(b.x, b.y) - prop.pivot.y * k, prop.w * k, prop.h * k, z(), coldOut(), prop.tops?.length ? prop.tops : null);
      if (b.type === 'tower' && b.towerLevel >= 2) {
        const w = b.w * z() * 1.8;
        drawScenery(towerWorksSprite(b.towerLevel), sx(b.x) - w / 2, gy(b.x, b.y) - w * 30 / 160, w, w * 84 / 160);
      }
      view.stats.props++;
    } };
  }
  // What is left of a building that fell (crumble-v1): it sinks into its own dust, then the broken walls stay.
  function ruinDrawable(r) {
    const { b, prop, low = 1 } = r, X = sx(b.x), Y = gy(b.x, b.y), k = r.k * z(), left = X - prop.pivot.x * k, top = Y - prop.pivot.y * k * low, w = prop.w * k, h = prop.h * k * low;
    if (left > innerWidth || left + w < 0 || top > innerHeight || top + h < 0 || typeof isExploredV06 === 'function' && !isExploredV06(b.x, b.y)) return null;
    return { gpu: r.fall >= 1 && !r.old, y: b.y + b.h * .3, box: box(X, Y, prop.pivot.x, prop.pivot.y, prop.w, prop.h, k), draw: () => {
      const alpha = ctx.globalAlpha; ctx.globalAlpha = alpha * (1 - r.old); drawScenery(r.image, left, top, w, h); ctx.globalAlpha = alpha; view.stats.ruins = (view.stats.ruins || 0) + 1;
      if (r.whole && r.fall < 1) { const f = r.fall * r.fall, foot = Y + b.h * z() * .25; ctx.save(); ctx.beginPath(); ctx.rect(left, top - 9, w, foot - top + 9); ctx.clip(); ctx.globalAlpha = alpha * (1 - f * .7); ctx.drawImage(r.whole, left, top + h * .6 * f, w, h); ctx.restore(); }
    } };
  }
  // A building going up, in stages: first the plot pegged out with timber and
  // stone stacked by it; then the building rises from the ground, course by
  // course, a scaffold of poles and planks along the line being built and the
  // rest of it a faint outline still to come.
  // The first and last rows (0..1) of a prop's picture with anything solid in them.
  function propRows(prop) {
    if (prop.rows) return prop.rows;
    try {
      const c = document.createElement('canvas'), W = 64, H = 128; c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(prop.image, 0, 0, W, H);
      const a = g.getImageData(0, 0, W, H).data, solid = y => { for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3] > 200) return true; return false; };
      let t = 0, b = H - 1; while (t < H - 1 && !solid(t)) t++; while (b > t && !solid(b)) b--;
      prop.rows = [t / H, (b + 1) / H];
    } catch (_) { prop.rows = [0, 1]; }
    return prop.rows;
  }
  function drawConstruction(b, prop, k) {
    if(buildingPresentation){view.stats.underConstruction=(view.stats.underConstruction||0)+1;buildingPresentation.construction(ctx,b,prop,k,sx(b.x),gy(b.x,b.y),z());return;}
    const p = Math.max(0, Math.min(1, b.construction || 0)), X = sx(b.x), Y = gy(b.x, b.y);
    view.stats.underConstruction = (view.stats.underConstruction || 0) + 1;
    const left = X - prop.pivot.x * k, top = Y - prop.pivot.y * k, w = prop.w * k, h = prop.h * k;
    // The footprint on the ground: a pegged-out plot of bare earth.
    const fw = b.w * z() * 0.62, fh = fw * SQ;
    ctx.fillStyle = 'rgba(105,82,55,.55)'; ctx.beginPath(); ctx.moveTo(X - fw, Y); ctx.lineTo(X, Y - fh); ctx.lineTo(X + fw, Y); ctx.lineTo(X, Y + fh); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,52,32,.8)'; ctx.lineWidth = Math.max(1, z()); ctx.stroke();
    // Building materials beside it, used up as it rises: timber and stone.
    const left2 = Math.max(0, 1 - p * 1.2);
    if (left2 > 0) {
      for (let i = 0; i < 4; i++) {
        const mx = X + fw * 0.85 + i * 3 * z(), my = Y + fh * 0.45 - i * 2 * z(), len = 14 * z() * left2;
        ctx.fillStyle = i % 2 ? '#8a6a42' : '#9c7a4c'; ctx.fillRect(mx - len / 2, my - 2 * z() - i * 2.2 * z(), len, 2.4 * z());
      }
      ctx.fillStyle = '#a49c8c';
      for (let i = 0; i < Math.ceil(5 * left2); i++) ctx.fillRect(X - fw * 0.95 + (i % 3) * 4 * z(), Y + fh * 0.3 - Math.floor(i / 3) * 3 * z(), 3.5 * z(), 2.8 * z());
    }
    // Stage 1 (to 15%): only the plot, its corner stakes and a string line.
    if (p < 0.15) {
      ctx.strokeStyle = '#6b4e2e'; ctx.lineWidth = Math.max(1, 1.4 * z());
      for (const [cx, cy] of [[X - fw, Y], [X, Y - fh], [X + fw, Y], [X, Y + fh]]) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 6 * z()); ctx.stroke(); }
      return;
    }
    // Stage 2: the building rises from the bottom up; above the line, a faint outline.
    // The line climbs over the building itself (its opaque rows), not the empty margin of its picture.
    const rows = propRows(prop), rise = (p - 0.15) / 0.85, cut = top + h * (rows[0] + (rows[1] - rows[0]) * (1 - rise));
    ctx.save(); ctx.globalAlpha *= 0.16; drawScenery(prop.image, left, top, w, h); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(left - 2, cut, w + 4, top + h - cut + 2); ctx.clip();
    drawScenery(prop.image, left, top, w, h); ctx.restore();
    if (rise < 0.98) {
      // The scaffold: poles from the ground to just above the line, a plank walk along it.
      const pole = '#6b4e2e', poles = 5, x0 = X - fw * 0.95, x1 = X + fw * 0.95, ground = Y + fh * 0.2;
      ctx.strokeStyle = pole; ctx.lineWidth = Math.max(1, 1.5 * z());
      for (let i = 0; i < poles; i++) {
        const px = x0 + (x1 - x0) * i / (poles - 1);
        ctx.beginPath(); ctx.moveTo(px, ground - Math.abs(i - 2) * fh * 0.4); ctx.lineTo(px, Math.min(ground, cut - 5 * z())); ctx.stroke();
      }
      ctx.fillStyle = '#9a7a50'; ctx.fillRect(x0 - 2 * z(), cut - 2 * z(), x1 - x0 + 4 * z(), 2.6 * z());
      ctx.strokeStyle = 'rgba(80,60,36,.9)'; ctx.lineWidth = Math.max(1, z());
      ctx.beginPath(); ctx.moveTo(x0, cut + 8 * z()); ctx.lineTo(x1, cut - 2 * z()); ctx.moveTo(x0, cut - 2 * z()); ctx.lineTo(x1, cut + 8 * z()); ctx.stroke();
    }
  }
  // Powder smoke from the tower's firing slits when its garrison fires (watchtower-v1).
  function towerSmoke(b, prop, k) {
    if (!b.firedAt || view.towerFired.get(b.id) === b.firedAt) return;
    view.towerFired.set(b.id, b.firedAt);
    const now = performance.now() / 1000, a = b.towerFacing || 0;
    // The slits sit about 6.3 m up the model: that height on screen, in the smoke's metres.
    const h = 6.3 * SPRITE_PPM * k * 0.87 / (LIFT * PPM * z());
    for (let i = 0; i < 3; i++) {
      const s = hash(b.id + i * 5, Math.floor(now * 10));
      view.smoke.push({ wx: b.x + Math.cos(a + (i - 1) * 0.5) * b.w * 0.45, wy: b.y + Math.sin(a + (i - 1) * 0.5) * b.h * 0.45,
        h, born: now, life: 3 + s * 1.5, size: 0.35 + s * 0.25, seed: s });
    }
    view.stats.towerVolleys = (view.stats.towerVolleys || 0) + 1;
  }
  function resourceDrawable(r) {
    if(r.deposit&&!r.dead&&global.__MINING_ART_V1__){
      const rich=r.amount>0,rocks=view.props[rich?'deposit_fr':'deposit_br'];
      // The rendered rocks themselves, so that snow lies on them as on the stone and the gold.
      if(rocks){const k=r.radius*2*z()/256*250/rocks.w,x=sx(r.x),y=gy(r.x,r.y)+r.radius*z()/64;return{gpu:true,y:r.y-.01,box:box(x,y,rocks.pivot.x,rocks.pivot.y,rocks.w,rocks.h,k),draw:()=>{drawScenery(rocks.image,x-rocks.pivot.x*k,y-rocks.pivot.y*k,rocks.w*k,rocks.h*k);view.stats.props++;}};}
      const image=global.__MINING_ART_V1__.sprite(rich?'deposit':'empty','neutral',rocks),q=image.width/256,k=r.radius*2*z()/256;
      const h=buildings.some(b=>!b.dead&&b.type==='mine'&&Math.hypot(b.x-r.x,b.y-r.y)<2)?188:224;
      return {gpu:true,y:r.y-.01,box:box(sx(r.x),gy(r.x,r.y),128,144,256,h,k),draw:()=>{drawScenery(image,0,0,256*q,h*q,sx(r.x)-128*k,gy(r.x,r.y)-144*k,256*k,h*k);view.stats.props++;}};
    }
    if (r.type === 'wood') {
      const kind=tree(['oak', 'beech', 'birch', 'pine', 'spruce', 'oak', 'poplar'][Math.floor(hash(r.id, 3) * 7)]),prop=view.props[kind]; if (!prop) return null;
      const k = spriteK() * (0.55 + hash(r.id, 5) * 0.25), now = performance.now();
      if ((r.burning > 0 || r.charred !== undefined) && !felled.has(r)) { const d = burntDrawable(r, prop, kind, r.x, r.y, k); if (d !== undefined) return d; }
      const f = fallState(r, r.dead || r.amount <= 0, now);
      if (f) return fallingDrawable(prop, kind, r.x, r.y, k, f, now);
      standing.add(r);
      // (A tree that is stock stays; it lets a building behind it show through.)
      return { gpu: true, thin: hidesBuilding(r, kind, k / spriteK()), y: r.y, box: box(sx(r.x), gy(r.x, r.y), prop.pivot.x, prop.pivot.y, prop.w, prop.h, k), draw: () => {
        drawPlant(prop,kind,r.x,r.y, sx(r.x) - prop.pivot.x * k, gy(r.x, r.y) - prop.pivot.y * k, prop.w * k, prop.h * k); view.stats.props++; } };
    }
    if (r.dead || r.amount <= 0) return null;
    if (r.type === 'iron') { const x = sx(r.x), y = gy(r.x, r.y), s = 9 * z() + 2; return { gpu: glScene(), y: r.y, area: [x - s * 1.3, y - s * 1.4, x + s * 1.5, y + s * .7], draw: () => drawRock(r) }; }
    // Berry bushes: some hawthorns with their red haws among the bushes.
    const bare=!!global.__WINTER_LAND_V1__?.barren(),kind=!bare&&hash(r.id, 9) < 0.5 && view.props.hawthorn ? 'hawthorn' : hash(r.id, 4) < .5 && view.props.bramble ? 'bramble' : 'bush',prop=view.props[kind]; if (!prop) return null;
    const bk = spriteK() * 0.75;
    // area: where it is drawn by hand (the WebGL scene lays in only that).
    return { gpu: glScene(), y: r.y, area: box(sx(r.x), gy(r.x, r.y), prop.pivot.x, prop.pivot.y, prop.w, prop.h, bk), draw: () => { const k = spriteK() * 0.75;
      drawPlant(prop,kind,r.x,r.y, sx(r.x) - prop.pivot.x * k, gy(r.x, r.y) - prop.pivot.y * k, prop.w * k, prop.h * k);
      // No berries under the snow.
      if (bare) { view.stats.props++; return; }
      if (glHand()) { const { canvas: c, S } = handSheet; for (let i = 0; i < 5; i++) { const br = 1.6 * z() + .6, bx = sx(r.x) + (hash(r.id, i) - .5) * 18 * z(), by = gy(r.x, r.y) - (4 + hash(i, r.id) * 10) * z(), q = br / 30;
        drawImage(c, 0, S * 2, S, S, bx - S / 2 * q, by - S / 2 * q, S * q, S * q); } }
      else { ctx.fillStyle = '#8c1f2a'; for (let i = 0; i < 5; i++) { ctx.beginPath();
        ctx.arc(sx(r.x) + (hash(r.id, i) - .5) * 18 * z(), gy(r.x, r.y) - (4 + hash(i, r.id) * 10) * z(), 1.6 * z() + .6, 0, 7); ctx.fill(); } }
      view.stats.props++; } };
  }
  function drawRock(r) {
    const x = sx(r.x), y = gy(r.x, r.y), s = 9 * z() + 2;
    if (glHand()) { const { canvas: c, S } = handSheet, k = s / 24; drawImage(c, S, S * 2, S, S, x - 28 * k, y - 36 * k, S * k, S * k); view.stats.props++; return; }
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x + s * .2, y + s * .1, s * 1.2, s * .45, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7c7a73'; ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x - s * .5, y - s * 1.1); ctx.lineTo(x + s * .4, y - s * 1.3);
    ctx.lineTo(x + s, y - s * .3); ctx.lineTo(x + s * .6, y + s * .2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9a978d'; ctx.beginPath(); ctx.moveTo(x - s * .5, y - s * 1.1); ctx.lineTo(x + s * .4, y - s * 1.3); ctx.lineTo(x + s * .1, y - s * .5); ctx.closePath(); ctx.fill();
    view.stats.props++;
  }
  // Workers have no sprites yet: a peasant in a smock and hat, facing his way.
  function drawWorker(u, m) {
    const x = sx(u.x), y = gy(u.x, u.y), s = z() * PPM, bob = m.moving ? Math.sin(m.walk * 7) * .04 * s : 0;
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x, y, .32 * s, .14 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#4b3b2a'; ctx.fillRect(x - .16 * s, y - .8 * s * LIFT + bob, .12 * s, .8 * s * LIFT); ctx.fillRect(x + .04 * s, y - .8 * s * LIFT - bob, .12 * s, .8 * s * LIFT);
    ctx.fillStyle = u.side === 'france' ? '#c9c2a8' : '#b9b49c'; ctx.fillRect(x - .24 * s, y - 1.45 * s * LIFT, .48 * s, .72 * s * LIFT);
    ctx.fillStyle = '#d9a782'; ctx.beginPath(); ctx.arc(x, y - 1.6 * s * LIFT, .13 * s, 0, 7); ctx.fill();
    ctx.fillStyle = '#3d3022'; ctx.beginPath(); ctx.ellipse(x, y - 1.72 * s * LIFT, .22 * s, .07 * s, 0, 0, 7); ctx.fill();
    if (u.carry > 0) { ctx.fillStyle = u.carryType === 'wood' ? '#7a5532' : '#b58b4a'; ctx.fillRect(x + .2 * s, y - 1.3 * s * LIFT, .22 * s, .3 * s); }
    view.stats.workers++;
  }

  // ---- smoke, shot, fog, selection ----
  const PUFFS = {};
  function puff(kind) {
    if (PUFFS[kind]) return PUFFS[kind];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), dust = kind === 'dust' || kind === 'mud' || kind === 'hoof';
    const color = kind === 'breath' ? '246,249,252' : kind === 'soot' ? '92,88,84' : kind === 'flame' ? '255,158,52' : kind === 'mud' ? '77,66,47' : kind === 'hoof' ? '206,190,158' : dust ? '163,139,101' : '237,235,225';
    // A few soft lobes are baked once instead of redrawn for every cloud.
    for (let i = 0; i < 5; i++) {
      const x = 20 + hash(i,3)*24, y = 20 + hash(i,8)*24;
      const r = 17 + hash(i,9)*8;
      const grad = g.createRadialGradient(x,y,1,x,y,r);
      const core = kind === 'flame' ? .9 : kind === 'breath' ? .85 : kind === 'soot' ? .72 : kind === 'hoof' ? .62 : dust ? .42 : .48, mid = .18;
      grad.addColorStop(0,`rgba(${color},${core})`); grad.addColorStop(.5,`rgba(${color},${mid})`); grad.addColorStop(1,`rgba(${color},0)`);
      g.fillStyle=grad;g.fillRect(x-r,y-r,r*2,r*2);
    }
    return (PUFFS[kind] = c);
  }
  function drawSmoke(now) {
    view.smoke = view.smoke.filter(s => now - s.born < s.life);
    if(view.smoke.length>SMOKE_MAX)view.smoke.splice(0,view.smoke.length-SMOKE_MAX);
    const art = global.__POWDER_SMOKE_ART_V1__, wind = global.__MAP_AMBIENT_MOTION_V1__?.currentWind?.() || {x:.72,y:-.28,strength:1};
    const thin = view.overview ? .52 : 1;
    // Where cloud lies over cloud each is thinner: a bank before a firing line, never a wall that hides the men.
    const crowd = new Map(), spot = s => Math.floor(s.wx / 54) * 4096 + Math.floor(s.wy / 54); for (const s of view.smoke) crowd.set(spot(s), (crowd.get(spot(s)) || 0) + 1);
    const room = s => Math.min(1, 1.9 / Math.sqrt(crowd.get(spot(s))));
    let drawn = 0;
    // The tongue of fire at a gun's mouth, under its smoke.
    for (const s of view.smoke) if (s.flame && now - s.born < .16) { const fx = Math.cos(s.facing), fy = Math.sin(s.facing) * SQ; marks.flame(ctx, sx(s.wx - fx * PPM), gy(s.wx, s.wy - Math.sin(s.facing) * PPM) - s.h * LIFT * PPM * z(), fx, fy, 3.4 * PPM * z(), 1 - (now - s.born) / .2); }
    for (const s of view.smoke) {
      atmosphere.advanceSmoke(s,now,wind);
      // Smoke stays thin enough to see the men through it (thinner still in Overzicht).
      const p = atmosphere.smokeProfile(s,now), r = p.radius * PPM * z();
      const x = sx(p.x), y = gy(p.x,p.y) - p.height * LIFT * PPM * z();
      if(x+r<0||x-r>innerWidth||y+r<0||y-r>innerHeight)continue;
      // Woolly at first, torn to a veil by the air within a few seconds.
      const fresh = Math.exp(-Math.max(0, now - s.born - .5) * (s.musket ? 1.1 : .55)), w = r * p.stretch, share = room(s), a = p.opacity * thin * share * share;
      if (fresh < .97) { ctx.globalAlpha = a * (1 - fresh); ctx.drawImage(art.get('veil', s.seed), x - w * 1.12, y - r * 1.12, w * 2.24, r * 2.24); }
      if (fresh > .05) { ctx.globalAlpha = a * fresh; ctx.drawImage(art.get('billow', s.seed), x - w, y - r, w * 2, r * 2); }
      drawn++;
      // A musket shot first bursts out as a dense, woolly cloud at the muzzle
      // (it swallows the sprite's bright muzzle disc), then opens and thins
      // into the drifting powder smoke above within half a second.
      const age = now - s.born;
      if (s.musket && age < .8) {
        // Dense while the fire frames show the disc (0.42 s), then it opens.
        const k = age < .42 ? 1 - age * .35 : .85 * Math.exp(-(age - .42) * 7), R = (.4 + (1 - Math.exp(-age * 3.2)) * (.55 + s.seed * .5)) * PPM * z();
        const ahead = (.3 + age * 1.8) * PPM, fx = Math.cos(s.facing || 0), fy = Math.sin(s.facing || 0);
        const bx = sx(s.wx + fx * ahead), by = gy(s.wx + fx * ahead, s.wy + fy * ahead) - (s.h + age * .5) * LIFT * PPM * z();
        const cloud = art.get('billow', (s.seed * 7.3) % 1);
        // The stream from the barrel to the cloud, while it still pushes.
        if (age < .3) { const j = R * .55, tx = sx(s.wx), ty = gy(s.wx, s.wy) - s.h * LIFT * PPM * z(); ctx.globalAlpha = .7 * (1 - age / .3) * thin * share; ctx.drawImage(cloud, (tx + bx) / 2 - j * 1.3, (ty + by) / 2 - j, j * 2.6, j * 2); }
        ctx.globalAlpha = .84 * k * thin * share; ctx.drawImage(cloud, bx - R * 1.15, by - R, R * 2.3, R * 2);
        if (age < .12) marks.flame(ctx, sx(s.wx - fx * .35 * PPM), gy(s.wx, s.wy - fy * .35 * PPM) - s.h * LIFT * PPM * z(), fx, fy * SQ, (1.5 + s.seed * .5) * PPM * z(), (1 - age / .16) * (.4 + .6 * share));
      }
    }
    ctx.globalAlpha = 1; view.stats.smoke = view.smoke.length; view.stats.smokeDraws = drawn;
  }
  // ---- the river: light catching the current, drifting downstream ----
  // Short pale glints on the open water (the blue middle of the river, inside
  // the shallows), fastest midstream and slower by the banks, each one
  // brightening and fading as it goes. They lie on the ground under the
  // bridges, boats and men. A fixed grid moved by the clock: no state kept.
  const GLINT_LANES = [-.38, -.25, -.12, 0, .12, .25, .38], GLINT_GAP = 40;
  function drawRiverGlints(now) {
    view.stats.riverGlints = 0;
    const R = global.__RIVER_GEOMETRY_V296__, half = typeof RIVER_NAV_HALF_WIDTH_V067 === 'number' ? RIVER_NAV_HALF_WIDTH_V067 : 0;
    if (!R || !half || view.overview || z() < .5 || (global.__RIVER_ICE_V1__?.cover() || 0) > .3) return;
    const W = frameWidth || innerWidth, H = frameHeight || innerHeight, zz = z();
    const ya = camera.y + (-80 - H / 2) / (zz * SQ), yb = camera.y + (H + 160 - H / 2) / (zz * SQ);
    const mid = R.centerAt(camera.y), reachX = (W / 2 + 200) / zz + Math.abs(R.centerAt(ya) - R.centerAt(yb));
    if (Math.abs(mid - camera.x) > reachX) return;
    ctx.lineCap = 'round'; ctx.strokeStyle = '#e4f0f4'; ctx.lineWidth = Math.max(1, .06 * PPM * zz);
    GLINT_LANES.forEach((u, lane) => {
      const speed = 13 + 20 * Math.pow(1 - Math.abs(u) / .45, 1.4), run = now * speed;
      const off = hash(lane, 90) * GLINT_GAP;
      for (let k = Math.floor((ya - run - off) / GLINT_GAP); ; k++) {
        const y = k * GLINT_GAP + off + run; if (y > yb) break;
        // A glint keeps its k as it drifts, so it keeps its look.
        const h = hash(k, 91 + lane), h2 = hash(k, 92 + lane);
        if (h < .35) continue;
        const x = R.centerAt(y) + (u + (h2 - .5) * .1) * half, t = R.tangentAt(y);
        const X = sx(x), Y = gy(x, y); if (X < -30 || X > W + 30 || Y < -30 || Y > H + 30) continue;
        const a = .26 * Math.max(0, Math.sin(now * (1.1 + h * 1.3) + h2 * 9));
        if (a < .03) continue;
        // A small ripple across the flow, bowed downstream.
        const w = (.18 + h2 * .26) * PPM, bow = .1 * PPM, nx = -t.y, ny = t.x;
        const ax = x - nx * w, ay = y - ny * w, bx = x + nx * w, by = y + ny * w, cx = x + t.x * bow, cy = y + t.y * bow;
        ctx.globalAlpha = a; ctx.beginPath(); ctx.moveTo(sx(ax), gy(ax, ay)); ctx.quadraticCurveTo(sx(cx), gy(cx, cy), sx(bx), gy(bx, by)); ctx.stroke();
        view.stats.riverGlints++;
      }
    });
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }
  // ---- rain on water: rings spread where the drops land on the river and puddles ----
  // Drawing only, in light mode too (the falling streaks are not drawn there,
  // so this is how rain shows on the ground). Each ring slot lands somewhere new
  // every cycle (a hash of slot and cycle), spreads and fades within a second.
  // On the open water of the river in view and in the puddles of soaked ground
  // (the same fixed scatter the ground picture bakes); none in snow, in
  // Overzicht or far zoomed out.
  function drawRainRings(now) {
    view.stats.rainRings = 0;
    const w = weather(), snow = seasonState()?.snow || 0, rain = (w?.rain || 0) * (1 - snow);
    if (rain < .05 || view.overview || z() < .6) return;
    const zz = z(), W = frameWidth || innerWidth, H = frameHeight || innerHeight, cap = Math.round((LIGHT ? 40 : 80) * Math.min(1, rain * 1.4));
    ctx.strokeStyle = '#dfe9ef'; ctx.lineWidth = Math.max(.8, .05 * PPM * zz);
    const ring = (x, y, i, salt) => {
      const period = .8 + hash(i, salt) * .5, clock = now + hash(i, salt + 1) * period, k = Math.floor(clock / period), age = clock / period - k;
      const px = x(k), py = y(k); if (px === null) return;
      const X = sx(px), Y = gy(px, py); if (X < -20 || X > W + 20 || Y < -20 || Y > H + 20) return;
      const r = (.06 + age * .34) * PPM * zz;
      ctx.globalAlpha = .55 * (1 - age); ctx.beginPath(); ctx.ellipse(X, Y, r, r * SQ, 0, 0, Math.PI * 2); ctx.stroke();
      view.stats.rainRings++;
    };
    // The river's open water in view.
    const R = global.__RIVER_GEOMETRY_V296__, half = typeof RIVER_NAV_HALF_WIDTH_V067 === 'number' ? RIVER_NAV_HALF_WIDTH_V067 : 0;
    if (R && half) {
      const ya = camera.y + (-40 - H / 2) / (zz * SQ), yb = camera.y + (H + 40 - H / 2) / (zz * SQ), mid = R.centerAt(camera.y);
      if (Math.abs(mid - camera.x) < (W / 2 + 200) / zz + Math.abs(R.centerAt(ya) - R.centerAt(yb))) {
        const n = Math.min(cap, Math.round(cap * .7));
        for (let i = 0; i < n; i++) {
          let ry = 0;
          ring(k => { ry = ya + hash(i * 7 + 1, k) * (yb - ya); return R.centerAt(ry) + (hash(i * 7 + 2, k) - .5) * .8 * half; }, () => ry, i, 200);
        }
      }
    }
    // Puddles on soaked ground (as drawWetTint lays them out).
    const surfaceWet = (w.wetness || 0) * (1 - snow);
    if (surfaceWet > .35) {
      const cell = 150, a = flatScreenToWorld(-40, -40), b = flatScreenToWorld(W + 40, H + 40), grow = Math.min(1, (surfaceWet - .35) * 2.5);
      let slot = 0;
      for (let gx = Math.floor(a.x / cell); gx <= Math.ceil(b.x / cell) && view.stats.rainRings < cap; gx++) for (let gyy = Math.floor(a.y / cell); gyy <= Math.ceil(b.y / cell); gyy++) {
        if (hash(gx * 92821 + gyy, 7) > .22) continue;
        const cx = (gx + hash(gx, gyy)) * cell, cy = (gyy + hash(gyy, gx + 3)) * cell, pr = (8 + hash(gx + 5, gyy) * 16) * grow;
        if (pr < 4) continue;
        for (let j = 0; j < 2; j++, slot++) ring(k => cx + (hash(slot, k) - .5) * pr * 1.6, k => cy + (hash(slot + 1, k) - .5) * pr * .5, slot, 300);
      }
    }
    ctx.globalAlpha = 1;
  }
  // ---- breath in the cold: in winter men and horses breathe out little white clouds ----
  // Drawing only, for the men drawn this frame (so nothing shows through the
  // fog): each breathes out on a fixed cycle of his own (a hash of his id), a
  // small puff that drifts up and fades in about a second. Horses' puffs are
  // larger and come from the muzzle. At most 60 (30 in light mode); none
  // out of winter, in Overzicht or zoomed out.
  function drawBreath(now, men) {
    view.stats.breath = 0;
    const cold = seasonState()?.snow || 0;
    if (cold < .3 || view.overview || z() < .9) return;
    const zz = z(), m = PPM * zz, cap = LIGHT ? 30 : 60, W = frameWidth || innerWidth, H = frameHeight || innerHeight;
    const img = puff('breath');
    for (const d of men) {
      if (view.stats.breath >= cap) break;
      const u = d.unit.u; if (!u || u.dead || u.hp <= 0 || u.type === 'artillery') continue;
      const h = hash(u.id, 41), period = 2.6 + h * 1.6, age = ((now + h * 9) % period) / 1.1;
      if (age >= 1) continue;
      // From the body point the man is drawn at: his mouth .75 m above it, a
      // horse's muzzle a metre ahead of it, both drifting up as the puff fades.
      const horse = u.type === 'cavalry', f = u.facing || 0, fx = Math.cos(f), fy = Math.sin(f);
      const reach = (horse ? 1.1 : .2) + age * .25, up = (horse ? .05 : .75) + age * .3;
      const X = d.unit.x + fx * reach * m, Y = d.unit.y + fy * reach * m * SQ - up * LIFT * m;
      if (X < -10 || X > W + 10 || Y < -10 || Y > H + 10) continue;
      const r = (horse ? .24 : .16) * m * (.6 + age * 1.2);
      ctx.globalAlpha = cold * (1 - age) * Math.min(1, age * 6);
      ctx.drawImage(img, X - r * 1.7, Y - r * 1.5, r * 3.4, r * 3);
      view.stats.breath++;
    }
    ctx.globalAlpha = 1;
  }
  // ---- cloud shadows: on a fair day the shadows of a few clouds drift over the field ----
  // Drawing only. One soft, lumpy blob is baked once; each frame draws at most
  // a few of it, stretched over the ground (a fixed field of clouds that repeats
  // every CLOUD_TILE world units, carried downwind step by step: wind times the whole clock would throw
  // the field about at every shift of the wind, the wilder the longer one plays).
  // They thin out as the sky clouds over and are gone in rain, fog, Overzicht or
  // far zoomed out.
  const CLOUD_TILE = 2600, CLOUDS = [[.1, .2, 1], [.55, .05, .8], [.35, .6, 1.15], [.85, .7, .9], [.7, .4, .7]];
  const drift = { at: null, x: 0, y: 0, rain: 0 };
  function driftOn(now) {
    const dt = drift.at === null ? 0 : Math.max(0, Math.min(.25, now - drift.at)); drift.at = now; if (!dt) return;
    const wind = global.__MAP_AMBIENT_MOTION_V1__?.currentWind?.() || { x: .72, y: -.28 }, x = Math.max(-1, Math.min(1, wind.x)), y = Math.max(-1, Math.min(1, wind.y));
    drift.x += x * 2.2 * PPM * dt; drift.y += y * 2.2 * PPM * dt; drift.rain += x * 160 * dt;
  }
  let cloudBlob = null;
  function cloudShadowBlob() {
    if (cloudBlob) return cloudBlob;
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d');
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + hash(i, 61) * .6, d = i ? N * (.14 + hash(i, 62) * .1) : 0;
      const x = N / 2 + Math.cos(a) * d, y = N / 2 + Math.sin(a) * d * .8, r = N * (i ? .2 + hash(i, 63) * .08 : .3);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(26,36,58,.5)'); gr.addColorStop(.6, 'rgba(26,36,58,.32)'); gr.addColorStop(1, 'rgba(26,36,58,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    return (cloudBlob = c);
  }
  // They are so soft that an eighth of the sharpness will do: a small canvas the
  // page stretches over the scene. (Drawn full size they covered the screen two
  // or three times over, every frame.)
  const CLOUD_S = 1 / 8, sky = document.createElement('canvas'), skyCtx = sky.getContext('2d');
  sky.id = 'iso-sky'; sky.dataset.overlay = 'iso'; sky.setAttribute('aria-hidden', 'true');
  sky.style.cssText = 'position:fixed;left:0;top:0;z-index:3;pointer-events:none;display:none';
  (global.__ISO_GL_SCENE_V1__?.fx || canvas).insertAdjacentElement('afterend', sky);
  function drawCloudShadows(now) {
    view.stats.cloudShadows = 0; driftOn(now); view.stats.cloudDrift = [drift.x, drift.y];
    paintCloudShadows();
    const display = view.stats.cloudShadows ? 'block' : 'none';
    if (sky.style.display !== display) sky.style.display = display;
  }
  function paintCloudShadows() {
    const w = weather(); if (!w || view.overview || z() < .5) return;
    // By night there is no sun to throw them: gone by dark, back with the morning.
    const night = global.__DAY_NIGHT_V1__?.state()?.night || 0;
    const strength = Math.max(0, Math.min(1, 1 - w.dark * 6 - w.rain * 2 - w.fog * 3)) * Math.max(0, 1 - night * 2);
    if (strength < .05) return;
    const ox = drift.x, oy = drift.y;
    const W = frameWidth || innerWidth, H = frameHeight || innerHeight, a = flatScreenToWorld(0, 0), b = flatScreenToWorld(W, H), zz = z(), blob = cloudShadowBlob();
    const pw = Math.ceil(W * CLOUD_S), ph = Math.ceil(H * CLOUD_S);
    if (sky.width !== pw || sky.height !== ph) { sky.width = pw; sky.height = ph; sky.style.width = `${pw / CLOUD_S}px`; sky.style.height = `${ph / CLOUD_S}px`; }
    skyCtx.setTransform(1, 0, 0, 1, 0, 0); skyCtx.globalAlpha = 1; skyCtx.clearRect(0, 0, pw, ph);
    skyCtx.setTransform(CLOUD_S, 0, 0, CLOUD_S, 0, 0); skyCtx.globalAlpha = .34 * strength;
    for (const [u, v, k] of CLOUDS) {
      const R = 620 * k;
      const cx0 = u * CLOUD_TILE + ox, cy0 = v * CLOUD_TILE + oy;
      for (let tx = Math.floor((a.x - R - cx0) / CLOUD_TILE); tx * CLOUD_TILE + cx0 <= b.x + R; tx++)
        for (let ty = Math.floor((a.y - R - cy0) / CLOUD_TILE); ty * CLOUD_TILE + cy0 <= b.y + R; ty++) {
          const x = cx0 + tx * CLOUD_TILE, y = cy0 + ty * CLOUD_TILE, X = sx(x), Y = gy(x, y), rw = R * zz, rh = rw * SQ;
          if (X + rw < 0 || X - rw > W || Y + rh < 0 || Y - rh > H) continue;
          skyCtx.drawImage(blob, X - rw, Y - rh, rw * 2, rh * 2);
          view.stats.cloudShadows++;
        }
    }
  }
  // ---- birds: now and then a small flock crosses the field, its shadow on the ground ----
  // Drawing only: three flocks on their own slow cycles, each crossing the view
  // once per cycle on a heading of its own, then gone for a while. A few strokes
  // per bird, nothing cached, nothing read from the game but the camera.
  const flocks = [0, 1, 2].map(i => ({ i, cycle: -1, x: 0, y: 0, dx: 1, dy: 0 }));
  function drawBirds(now) {
    view.stats.birds = 0;
    if (view.overview || z() < .55) return;
    // Fixed on the map, whatever the zoom: 30 s from one side of a wide view to the other.
    const speed = 7 * PPM, fly = 30, reach = speed * fly / 2, s = Math.max(3, .5 * PPM * z());
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const f of flocks) {
      const clock = now + f.i * 37, period = fly + 40 + f.i * 29, cyc = Math.floor(clock / period), age = clock - cyc * period;
      if (age > fly) continue;
      if (f.cycle !== cyc) {
        const a = hash(cyc, 40 + f.i) * Math.PI * 2, side = (hash(cyc, 41 + f.i) - .5) * 50 * PPM;
        f.cycle = cyc; f.dx = Math.cos(a); f.dy = Math.sin(a);
        // From just outside the view, across it; the path then stays put on the map.
        f.x = camera.x - f.dx * reach - f.dy * side; f.y = camera.y - f.dy * reach + f.dx * side;
      }
      const go = speed * age, cx = f.x + f.dx * go, cy = f.y + f.dy * go;
      const n = 5 + Math.floor(hash(cyc, 50 + f.i) * 4), alt = 14 + hash(cyc, 51 + f.i) * 8;
      for (let k = 0; k < n; k++) {
        const back = (k * .9 + hash(k, 70 + f.i) * 4) * PPM, aside = (hash(k, 71 + f.i) - .5) * 7 * PPM;
        const bx = cx - f.dx * back - f.dy * aside, by = cy - f.dy * back + f.dx * aside;
        const X = sx(bx), G = gy(bx, by), lift = (alt + hash(k, 72 + f.i) * 3 + Math.sin(now * 1.1 + k) * .5) * LIFT * PPM * z(), Y = G - lift;
        if (X < -40 || X > innerWidth + 40 || Y < -40 || G > innerHeight + 40) continue;
        // Its shadow, cast a little down-sun on the ground below.
        ctx.globalAlpha = .16; ctx.fillStyle = "#1c2116";
        ctx.beginPath(); ctx.ellipse(X + lift * .22, G, s * .7, s * .22, 0, 0, Math.PI * 2); ctx.fill();
        // Wings: a beat now and then a glide.
        const glide = Math.sin(now * .6 + k * 1.7) > .35, beat = glide ? .15 : Math.sin(now * (8 + hash(k, 73 + f.i) * 3) + k * 2.1);
        ctx.globalAlpha = .85; ctx.strokeStyle = "#262522"; ctx.lineWidth = Math.max(1.2, .09 * PPM * z());
        ctx.beginPath(); ctx.moveTo(X - s, Y - beat * s * .5);
        ctx.quadraticCurveTo(X - s * .45, Y - s * .3 - beat * s * .2, X, Y);
        ctx.quadraticCurveTo(X + s * .45, Y - s * .3 - beat * s * .2, X + s, Y - beat * s * .5);
        ctx.stroke(); view.stats.birds++;
      }
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  }
  // ---- autumn: leaves come down from the broadleaf trees ----
  // Drawing only. In autumn (fading in and out with the season's blend) two in
  // five broadleaf trees in view lets a few leaves go: each falls from the
  // crown over a few seconds, swinging and turning, carried a little downwind,
  // in a russet, ochre or yellow of its own. A fixed cycle per leaf moved by
  // the clock: no state; capped, and none in Overzicht or far zoomed out.
  const LEAF_TREES = new Set(['oak', 'beech', 'birch', 'poplar', 'willow', 'hazel']);
  const LEAF_COLOURS = ['#f0c23c', '#e39a2c', '#d65a28', '#f5d860', '#c2402a'];
  function drawFallingLeaves(now) {
    view.stats.leaves = 0;
    const S = seasonState(); if (!S || view.overview || z() < .8) return;
    const autumn = S.key === 'autumn' ? 1 - S.blend : S.next === 'autumn' ? S.blend : 0;
    if (autumn < .05) return;
    const wind = global.__MAP_AMBIENT_MOTION_V1__?.currentWind?.() || { x: .72, y: -.28 };
    const wx = Math.max(-1, Math.min(1, wind.x)), wy = Math.max(-1, Math.min(1, wind.y)), cap = LIGHT ? 40 : 80, zz = z();
    const size = Math.max(1.4, .12 * PPM * zz);
    const fall = (x, y, kind, scale) => {
      if (view.stats.leaves >= cap || !LEAF_TREES.has(kind)) return;
      const th = hash(Math.round(x), Math.round(y));
      if (th > .4 * autumn) return;
      // The trees stand in miniature (spriteK): their crowns are 3 to 5 m up on screen.
      const crown = (2.6 + th * 2.2) * (scale || .6) / .6;
      for (let j = 0; j < 3; j++) {
        const period = 4 + hash(j, Math.round(x) + 5) * 3, age = ((now + th * 40 + j * period * .5) % period) / period;
        const drift = age * crown * 1.3 * PPM, swing = Math.sin(age * 9 + j * 2 + th * 20) * .5 * PPM;
        const lx = x + (hash(j, Math.round(y)) - .5) * 1.6 * PPM + wx * drift + wy * swing, ly = y + wy * drift * .5 - wx * swing * .3;
        const X = sx(lx), Y = gy(lx, ly) - (1 - age) * crown * LIFT * PPM * zz;
        if (X < -10 || X > innerWidth + 10 || Y < -10 || Y > innerHeight + 10) continue;
        const turn = Math.sin(now * (3 + j) + th * 30);
        ctx.globalAlpha = Math.min(1, (1 - age) * 4) * Math.min(1, age * 8) * .95;
        ctx.fillStyle = LEAF_COLOURS[Math.floor(th * 97 + j) % LEAF_COLOURS.length];
        ctx.beginPath(); ctx.ellipse(X, Y, size, size * (.25 + .45 * Math.abs(turn)), turn * 1.2, 0, Math.PI * 2); ctx.fill();
        view.stats.leaves++;
      }
    };
    // The woods, and the trees standing as wood to be cut.
    for (const tr of treesInView()) if (!felled.has(tr)) fall(tr.x, tr.y, tr.kind, tr.scale);
    for (const r of (typeof resources !== 'undefined' ? resources : [])) {
      if (r.type !== 'wood' || r.dead || r.amount <= 0 || r.deposit) continue;
      const X = sx(r.x); if (X < -150 || X > innerWidth + 150) continue;
      const Y = gy(r.x, r.y); if (Y < -30 || Y > innerHeight + 260) continue;
      fall(r.x, r.y, tree(['oak', 'beech', 'birch', 'pine', 'spruce', 'oak', 'poplar'][Math.floor(hash(r.id, 3) * 7)]), .55 + hash(r.id, 5) * .25);
    }
    ctx.globalAlpha = 1;
  }
  // ---- a building badly knocked about smokes, and near its end it burns ----
  // Drawing only, from the building's own hit points: below 60% a column of
  // dark smoke rises from the roof and drifts downwind, thicker the worse it
  // is; below 30% small flames flicker at the eaves. A fixed set of puffs a
  // building moved by the clock (no state); buildings still going up, out of
  // sight of the French, or off screen draw nothing.
  function drawBuildingDamage(now) {
    view.stats.damageSmoke = view.stats.damageFlames = 0;
    if (z() < .45) return;
    const v = fireView(), S = global.__STRONGPOINT_V1__, hit = S?.held().size ? S.burning() : [];
    for (const b of hit.length ? [...buildings, ...hit] : buildings) {
      if (b.dead || b.complete === false || !(b.maxHp > 0)) continue;
      const health = b.hp / b.maxHp; if (!(health < .6)) continue;
      if (b.side === 'britain' && typeof isVisibleToFrance === 'function' && !isVisibleToFrance(b)) continue;
      const X = sx(b.x), G = gy(b.x, b.y), roof = Math.max(b.w || 40, b.h || 40) * z() * .55;
      if (X < -200 || X > innerWidth + 200 || G < -60 || G - roof > innerHeight + 60) continue;
      const bad = Math.min(1, (.6 - health) / .45), fire = global.__FIRE_ART_V1__; if (!fire || b.burning > 0) continue;
      const was = fire.stats().smoke;
      // Near its end fire breaks out of the roof, taller the nearer it is.
      if (health < .3 && !view.overview) view.stats.damageFlames += fire.house(ctx, v, b, X, G, .25 + (.3 - health) * 1.6, now);
      else fire.column(ctx, v, X, G - roof * (1 - bad * .45), now, hash(b.id || 0, 77), bad * .6, Math.round((8 + bad * 5) * (LIGHT ? .8 : 1)), (b.w || 40) * z() * .35, false);
      view.stats.damageSmoke += fire.stats().smoke - was;
    }
    ctx.globalAlpha = 1;
  }
  // What a fire has left lies on ground the French have seen.
  const burntLooks = { at: (x, y, up) => [sx(x), gy(x, y) - up * LIFT * PPM * z()], zoom: 1, m: 1, seen: (x, y) => typeof isExploredV06 !== 'function' || isExploredV06(x, y) };
  const burntView = () => { burntLooks.zoom = z(); burntLooks.m = PPM * z(); return burntLooks; };
  // ---- what soldiers have set on fire (arson-v1, painted by fire-art-v1) ----
  function drawFires(now) {
    global.__FIRE_ART_V1__?.draw(ctx, fireView(), now);
  }
  function fireView() {
    const w = global.__MAP_AMBIENT_MOTION_V1__?.currentWind?.() || { x: .7, y: -.28 }, k = Math.hypot(w.x, w.y) || 1;
    return { at: (x, y, up) => [sx(x), gy(x, y) - up * LIFT * PPM * z()], zoom: z(), ppm: PPM, m: PPM * z(), wind: { x: w.x / k, y: w.y / k }, soot: puff('soot'), light: LIGHT, thin: view.overview ? .5 : 1,
      night: global.__DAY_NIGHT_V1__?.state?.().night || 0, seen: b => b.side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance(b) };
  }
  // ---- dust behind riders: a horse going fast over dry ground kicks up a trail ----
  // Drawing only. Each rider's pace is read from where it was a moment ago (a
  // sample every quarter second), and a moving rider leaves a soft puff of dry
  // earth behind it every so often; the puffs swell, lift a little and fade.
  // None on wet or snowy ground (that leaves hoof prints instead), on water,
  // or in Overzicht; a fixed ring of puffs, fewer in light mode.
  const hoofDust = { at: new Map(), puffs: [], next: new Map() };
  const HOOF_DUST_LIFE = 1.1;
  function drawHoofDust(now) {
    const D = hoofDust, cap = LIGHT ? 72 : 130, w = weather(), wet = Math.max(w?.wetness || 0, (seasonState()?.snow || 0) * 1.5);
    const near = !view.overview && z() >= .5, dry = wet < .3 && near, clods = z() > .8 && near ? global.__HOOF_CLODS_V1__ : null, white = (seasonState()?.snow || 0) > .35;
    if (near) for (const u of units) {
      if (u.dead || u.type !== 'cavalry') continue;
      if (u.side !== 'france' && typeof isVisibleToFrance === 'function' && !isVisibleToFrance(u)) continue;
      const X = sx(u.x); if (X < -60 || X > innerWidth + 60) continue;
      const Y = gy(u.x, u.y); if (Y < -60 || Y > innerHeight + 80) continue;
      let a = D.at.get(u.id);
      if (!a || now - a.t > .6 || now < a.t) { D.at.set(u.id, { x: u.x, y: u.y, t: now, v: 0, hx: 0, hy: 0 }); continue; }
      if (now - a.t >= .25) { const dx = u.x - a.x, dy = u.y - a.y, d = Math.hypot(dx, dy); a.v = d / (now - a.t); if (d > 1) { a.hx = dx / d; a.hy = dy / d; } a.x = u.x; a.y = u.y; a.t = now; }
      if (a.v < 45) continue;
      if (typeof riverHitV067 === 'function' && typeof RIVER_NAV_HALF_WIDTH_V067 === 'number') { const h = riverHitV067(u.x, u.y); if (h && h.distance < RIVER_NAV_HALF_WIDTH_V067) continue; }
      if (now < (D.next.get(u.id) || 0)) continue;
      // Faster riders raise more: a puff every 0.32 s at a trot, 0.16 s at a gallop.
      // At the charge the whole troop rides in its own cloud, and turf flies from the hooves.
      const wild = u.chargeTimer > 0, pace = wild ? 1 : Math.min(1, (a.v - 45) / 60), seed = hash(u.id, Math.floor(now * 7));
      D.next.set(u.id, now + .32 - pace * .16 + seed * .05);
      if (clods && (wild || pace > .5)) clods.throwUp(u.x, u.y, a.hx, a.hy, a.v, now, PPM, seed);
      if (!dry) continue;
      D.puffs.push({ big: wild ? 1 + seed * .8 : 1, thin: wild ? .5 : .95, rise: wild ? 1.3 : .5, life: wild ? 1.5 + seed * .6 : HOOF_DUST_LIFE, x: u.x - a.hx * .9 * PPM + (seed - .5) * .5 * PPM, y: u.y - a.hy * .9 * PPM, born: now, seed, k: .55 + pace * .45 });
      if (D.puffs.length > cap) D.puffs.splice(0, D.puffs.length - cap);
    }
    if (D.at.size > 400) D.at.clear();
    D.puffs = D.puffs.filter(p => now - p.born < p.life && now >= p.born);
    let drawn = 0; const img = puff('hoof');
    for (const p of D.puffs) {
      const age = (now - p.born) / p.life, r = p.big * (.6 + age * 1.4) * PPM * z() * (.85 + p.seed * .3);
      const X = sx(p.x), Y = gy(p.x, p.y) - (.15 + age * p.rise) * LIFT * PPM * z();
      if (X + r < 0 || X - r > innerWidth || Y + r < 0 || Y - r > innerHeight) continue;
      ctx.globalAlpha = Math.min(1, p.thin * p.k) * Math.sin(Math.min(1, age * 4) * Math.PI / 2) * (1 - age);
      ctx.drawImage(img, X - r, Y - r * .6, r * 2, r * 1.2); drawn++;
    }
    ctx.globalAlpha = 1; view.stats.hoofDust = drawn;
    view.stats.clods = clods ? clods.draw(ctx, now, { sx, gy, zoom: z(), ppm: PPM, lift: LIFT }, white ? 'snow' : wet > .3 ? 'wet' : 'dry') : 0;
  }
  function drawHitDust(now) {
    view.impacts = view.impacts.filter(p=>now-p.born<(p.wet ? .45 : .65));
    let drawn = 0;
    for(const p of view.impacts){
      const age=(now-p.born)/(p.wet ? .45 : .65),r=(5+age*(p.wet?9:17))*z()*(.9+p.seed*.2);
      const x=sx(p.x),y=gy(p.x,p.y)-Math.sin(age*Math.PI)*(p.wet?2:6)*z();
      if(x+r<0||x-r>innerWidth||y+r<0||y-r>innerHeight)continue;
      ctx.globalAlpha=(1-age)*.65*(view.overview ? .4 : 1);
      ctx.drawImage(puff(p.wet?'mud':'dust'),x-r,y-r*.65,r*2,r*1.3);drawn++;
    }
    ctx.globalAlpha=1;view.stats.hitDust=view.impacts.length;view.stats.hitDustDraws=drawn;
  }
  // Musket balls fly at shoulder height; round shot arcs from the muzzle to
  // its first graze (a shadow under it), then skips on along the ground.
  const shotFrom = new WeakMap();
  function drawProjectiles() {
    for (const p of projectiles) {
      if (p.dead) continue;
      if (!p.artillery) {
        // A musket ball is far too fast to see: a short, faint streak along
        // its flight reads as a passing shot (no black "flies" between lines).
        const lift = 1.2 * LIFT * PPM * z(), X = sx(p.x), Y = gy(p.x, p.y) - lift;
        const tx = p.target?.x ?? p.x, ty = p.target?.y ?? p.y, d = Math.hypot(tx - p.x, ty - p.y);
        if (d < 1) continue;
        const back = 0.85 * PPM / d, bx = p.x - (tx - p.x) * back, by = p.y - (ty - p.y) * back;
        const BX = sx(bx), BY = gy(bx, by) - lift;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(70,64,52,.14)'; ctx.lineWidth = Math.max(1, 0.8 * z());
        ctx.beginPath(); ctx.moveTo(BX, BY); ctx.lineTo(X, Y); ctx.stroke();
        ctx.strokeStyle = 'rgba(48,44,36,.38)'; ctx.lineWidth = Math.max(.8, 0.45 * z());
        ctx.beginPath(); ctx.moveTo((X * 2 + BX) / 3, (Y * 2 + BY) / 3); ctx.lineTo(X, Y); ctx.stroke();
        continue;
      }
      let from = shotFrom.get(p);
      if (!from) { from = { x: p.x, y: p.y, d: Math.max(1, Math.hypot((p.target?.x ?? p.x) - p.x, (p.target?.y ?? p.y) - p.y)) }; shotFrom.set(p, from); }
      const left = Math.hypot((p.target?.x ?? p.x) - p.x, (p.target?.y ?? p.y) - p.y), f = Math.max(0, Math.min(1, 1 - left / from.d));
      const h = (0.9 + Math.sin(f * Math.PI) * Math.min(4, from.d / PPM * 0.12)) * LIFT * PPM * z();
      const X = sx(p.x), Y = gy(p.x, p.y), r = Math.max(1.6, 2.4 * z());
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(X, Y, r * 1.2, r * 0.5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#1d1c1a'; ctx.beginPath(); ctx.arc(X, Y - h, r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(X - r * 0.35, Y - h - r * 0.35, r * 0.35, 0, 7); ctx.fill();
    }
    ctx.lineCap = 'butt';
  }
  // Where round shot fell (battle-depth-v1): a scorched crater that fades over
  // a minute and a half; fresh, a spray of earth and the ball skipping on.
  function drawCraters() {
    view.stats.splashes = 0;
    const D = global.__BATTLE_DEPTH_V1__; if (!D) return;
    let n = 0;
    for (const c of D.craters()) {
      const age = elapsed - c.t; if (age > 90 || age < 0) continue;
      const X = sx(c.x), Y = gy(c.x, c.y);
      if (X < -60 || X > innerWidth + 60 || Y < -60 || Y > innerHeight + 60) continue;
      // Into the river: no crater, a column of spray that falls back, and rings.
      if (typeof waterAtV067 === 'function' && waterAtV067(c.x, c.y) && !deckAt(c.x, c.y)) {
        if (age < 1.6) { drawSplash(c, X, Y, age); view.stats.splashes++; }
        continue;
      }
      const r = 0.9 * PPM * z(), a = Math.min(1, (90 - age) / 30);
      marks.crater(ctx, X, Y, r, a, hash(c.x, c.y));
      if (age < 0.9) {
        // Earth thrown up, and the ball skipping on along its line.
        marks.earth(ctx, X, Y, PPM * z(), 3.6, age / 0.9, hash(c.x, c.y));
        if (age < 0.6) {
          const run = age / 0.6, bx = c.x + c.dx * run * 3.5 * PPM, by = c.y + c.dy * run * 3.5 * PPM, bh = Math.sin(run * Math.PI) * 0.8 * LIFT * PPM * z();
          ctx.fillStyle = '#1d1c1a'; ctx.beginPath(); ctx.arc(sx(bx), gy(bx, by) - bh, Math.max(1.6, 2.4 * z()), 0, 7); ctx.fill();
        }
      }
      n++;
    }
    view.stats.craters = n;
    drawSprays(); drawScorches();
  }
  // Canister: the balls strike up small spurts of dust, a fan that runs out from the muzzle.
  function drawSprays() {
    view.stats.sprays = 0;
    for (const c of global.__CAVALRY_ARTILLERY_V1__?.sprays?.() || []) {
      const age = elapsed - c.t; if (age < 0 || age > 1.3) continue;
      const X = sx(c.x), Y = gy(c.x, c.y); if (X < -300 || X > innerWidth + 300 || Y < -300 || Y > innerHeight + 300) continue;
      for (let i = 0; i < 22; i++) {
        const s = hash(c.x + i * 7.3, c.y + c.t), q = hash(c.y + i * 3.1, c.x), d = 48 + s * 105, a = c.a + (q - 0.5) * 0.68, t = (age - d / 420) / 0.9;
        if (t <= 0 || t >= 1) continue;
        const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
        marks.earth(ctx, sx(x), gy(x, y), PPM * z(), 1.3 + s * 1.1, t, q);
      }
      view.stats.sprays++;
    }
  }
  // A round shot striking water: drops thrown up in a narrow column that fall
  // back over the first 0.9 s, then two rings spreading on the surface.
  function drawSplash(c, X, Y, age) {
    const m = PPM * z();
    if (age < 0.9) {
      const k = age / 0.9;
      ctx.fillStyle = `rgba(236,244,248,${0.9 * (1 - k)})`;
      for (let i = 0; i < 12; i++) {
        const ang = hash(c.t * 10 + i, 7) * 7, out = (0.15 + hash(i, c.t + 3) * 0.5) * m * k * 1.6;
        const top = (1.4 + hash(i, c.t + 5) * 1.6) * m * LIFT, h = top * 4 * k * (1 - k);
        ctx.beginPath(); ctx.arc(X + Math.cos(ang) * out, Y + Math.sin(ang) * out * SQ - h, Math.max(1, (0.06 + hash(i, 9) * 0.05) * m), 0, 7); ctx.fill();
      }
      // The white heart of the column where the ball went in.
      const ch = 1.6 * m * LIFT * Math.sin(Math.min(1, k * 1.6) * Math.PI);
      if (ch > 1) { ctx.globalAlpha = 0.55 * (1 - k); ctx.drawImage(puff('breath'), X - 0.35 * m, Y - ch - 0.3 * m, 0.7 * m, ch + 0.45 * m); ctx.globalAlpha = 1; }
    }
    ctx.strokeStyle = '#e6f0f4'; ctx.lineWidth = Math.max(1, 0.06 * m);
    for (let j = 0; j < 2; j++) {
      const k = (age - j * 0.25) / 1.35; if (k <= 0 || k >= 1) continue;
      const r = (0.3 + k * 1.6) * m;
      ctx.globalAlpha = 0.7 * (1 - k); ctx.beginPath(); ctx.ellipse(X, Y, r, r * SQ, 0, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // ---- fog of war, in three shades as in the classic RTS games ----
  // Never seen: the country in morning mist; from far off (zoomed out) the staff
  // map (campaign-map-v1) comes over it. Seen before (the game's explored cells):
  // the country in a light shade - ground, roads and villages show, men do not.
  // In sight: clear. Beyond the edge of the map there is always the staff map.
  // Edges are round (explored cells as overlapping discs, blurred; the paper's
  // edge is torn by noise) and every shape lies on the relief.
  // Both are pictures of the whole map, kept in the lifted ground plane (game x
  // across, y * SQ less the relief's lift down: the screen at zoom 1 without
  // the camera): the shade at one pixel per FOG_K game px, the map MAP_S times
  // finer. They are redrawn only when sight or explored ground changed, and only
  // round the view. They are page layers straight above the canvas: following
  // the camera and the zoom is a CSS transform the browser applies on the
  // graphics chip, so panning and zooming cost nothing.
  const VEIL = 'rgba(44,56,84,.2)';    // over ground seen before: the blue of a passing cloud
  const MIST = '#d9d6c6', MIST_THICK = .37;   // over ground never seen
  // How much of the staff map lies over unseen ground: all of it from far off, none near by.
  const PAPER_FAR = .34, PAPER_NEAR = .46;
  const paperShare = () => Math.round(Math.max(0, Math.min(1, (PAPER_NEAR - z()) / (PAPER_NEAR - PAPER_FAR))) * 4) / 4;
  const EDGE_FADE = 6;      // steps of 7 game px (so few and thin that a man there is still seen) in which the land runs out into the paper at the edge of the map
  const FOG_K = MOBILE_RENDER ? 8 : 6, FOG_PAD = MOBILE_RENDER ? 34 : 45;   // game px per fog px; fog px of paper beyond the map
  const MAP_S = MOBILE_RENDER ? 2 : 2.4;                      // map px per fog px
  const FOG_REBUILD = MOBILE_RENDER ? 330 : 220;              // ms between rebuilds
  const fogEl = document.createElement('canvas'), fogCtx2 = fogEl.getContext('2d');
  fogEl.id = 'iso-fog'; fogEl.setAttribute('aria-hidden', 'true'); fogEl.dataset.overlay = 'iso';
  fogEl.style.cssText = 'position:fixed;left:0;top:0;z-index:3;pointer-events:none;display:none;transform-origin:0 0;' +
    'will-change:transform';
  canvas.insertAdjacentElement('afterend', fogEl);
  const mapEl = document.createElement('canvas'), mapCtx = mapEl.getContext('2d');
  mapEl.id = 'iso-map'; mapEl.setAttribute('aria-hidden', 'true'); mapEl.dataset.overlay = 'iso';
  mapEl.style.cssText = fogEl.style.cssText + ';box-shadow:0 0 90px 30px rgba(0,0,0,.55)';
  fogEl.insertAdjacentElement('afterend', mapEl);
  const maskCv = document.createElement('canvas'), maskCtx = maskCv.getContext('2d');
  const paperCv = document.createElement('canvas'), paperCtx = paperCv.getContext('2d');
  const cloudCv = document.createElement('canvas'), cloudCtx = cloudCv.getContext('2d');
  const seenLayer = document.createElement('canvas'), seenCtx = seenLayer.getContext('2d');
  const sightLayer = document.createElement('canvas'), sightCtx = sightLayer.getContext('2d');
  const FOG_SOFT = 'filter' in maskCtx;
  const fogGeometry = { seen: null, sight: null };
  const fogField = { x0: 0, y0: 0, w: 0, h: 0, relief: undefined };
  // Tiling fractal noise (three octaves): the shape of the paper's torn edge.
  function tornField() {
    if (view.tornField) return view.tornField;
    const N = 256, rnd = []; for (let i = 0; i < 4096; i++) rnd.push(hash(i, 1811));
    const noise = (o, u, v, p) => { const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y,
      ax = fx * fx * (3 - 2 * fx), ay = fy * fy * (3 - 2 * fy), at = (i, j) => rnd[(o + ((j % p + p) % p) * p + ((i % p + p) % p)) % 4096];
      return (at(x, y) * (1 - ax) + at(x + 1, y) * ax) * (1 - ay) + (at(x, y + 1) * (1 - ax) + at(x + 1, y + 1) * ax) * ay; };
    const E = view.tornField = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let n = 0, amp = 0.55, p = 4;
      for (let k = 0; k < 3; k++) { n += amp * noise(7001 + k * 997, x / N * p, y / N * p, p); amp *= 0.45; p *= 2; }
      E[y * N + x] = n / 0.9;
    }
    return E;
  }
  // The mist as a tile of the same noise, thick and thin.
  function mistBanks() {
    if (view.mistBanks) return view.mistBanks;
    const N = 256, F = tornField(), c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data, rgb = [1, 3, 5].map(i => parseInt(MIST.slice(i, i + 2), 16));
    for (let i = 0; i < N * N; i++) { d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = 255 * Math.max(0, Math.min(1, MIST_THICK + (F[i] - .5) * .75)); }
    g.putImageData(img, 0, 0); return view.mistBanks = fogCtx2.createPattern(c, 'repeat');
  }
  // Phone: a soft edge without a blur filter (which a phone runs on the main
  // processor): the layer halved step by step (each step averages, so the shape
  // stays round) to about the blur's reach, then laid back smoothly.
  const softSteps = [];
  // win: the part of the layer to soften and lay back (all of it by default).
  function softDraw(f, layer, alpha, soft, win = { x: 0, y: 0, w: layer.width, h: layer.height }) {
    let src = layer, sx0 = win.x, sy0 = win.y, sw = win.w, sh = win.h, k = 1;
    for (let i = 0; k * 2 <= Math.max(2, soft); i++) {
      const c = softSteps[i] || (softSteps[i] = document.createElement('canvas')), w = Math.ceil(sw / 2), h = Math.ceil(sh / 2);
      if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
      const g = c.getContext('2d'); g.globalCompositeOperation = 'copy'; g.imageSmoothingEnabled = true;
      g.drawImage(src, sx0, sy0, sw, sh, 0, 0, w, h);
      src = c; sx0 = sy0 = 0; sw = w; sh = h; k *= 2;
    }
    f.imageSmoothingEnabled = true; f.globalAlpha = alpha; f.drawImage(src, sx0, sy0, sw, sh, win.x, win.y, sw * k, sh * k);
  }
  // The fog field: the whole map in the lifted plane, padded; resized (and all
  // geometry dropped) when the map or its relief changes.
  function fogFieldFor() {
    const lift = (view.relief ? view.relief.maxM : 0) * PPM * LIFT;
    const w = Math.ceil(WORLD.width / FOG_K) + 2 * FOG_PAD, h = Math.ceil((WORLD.height * SQ + lift) / FOG_K) + 2 * FOG_PAD;
    if (fogField.w !== w || fogField.h !== h || fogField.relief !== view.relief) {
      Object.assign(fogField, { x0: 0, y0: -lift, w, h, relief: view.relief });
      for (const c of [fogEl, maskCv, paperCv, cloudCv, seenLayer, sightLayer]) { c.width = w; c.height = h; }
      mapEl.width = Math.round(w * MAP_S); mapEl.height = Math.round(h * MAP_S); view.mapSheet = null;
      // One CSS px per fog px before the transform (page styles size canvases to the screen).
      for (const el of [fogEl, mapEl]) Object.assign(el.style, { width: `${w}px`, height: `${h}px`, maxWidth: 'none', maxHeight: 'none' });
      fogGeometry.seen = fogGeometry.sight = null; view.fogAt = 0; view.fogWin = view.fogMaskWin = view.fogWork = null;
    }
    return fogField;
  }
  // A game point (on the relief) in fog px.
  const fogX = wx => (wx - fogField.x0) / FOG_K + FOG_PAD;
  const fogY = (wx, wy) => (wy * SQ - heightPx(wx, wy) * LIFT - fogField.y0) / FOG_K + FOG_PAD;
  function fogDisc(c, x, y, r, n) {
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, wx = x + Math.cos(a) * r, wy = y + Math.sin(a) * r;
      if (i) c.lineTo(fogX(wx), fogY(wx, wy)); else c.moveTo(fogX(wx), fogY(wx, wy));
    }
    c.closePath();
  }
  // Ground seen before: a disc on every explored cell. Explored ground only
  // grows, so new cells are added to what is drawn; a cell that is gone (a new
  // battle, or the cells replaced) redraws the layer.
  function updateSeen() {
    if (typeof exploredCells === 'undefined' || typeof EXPLORE_CELL !== 'number') return false;
    let g = fogGeometry.seen;
    if (g) for (const key of g.cells) if (!exploredCells.has(key)) { g = null; break; }
    const fresh = !g;
    if (fresh) { g = fogGeometry.seen = { cells: new Set() }; seenCtx.clearRect(0, 0, fogField.w, fogField.h); }
    const C = EXPLORE_CELL; let added = 0;
    seenCtx.fillStyle = '#000'; seenCtx.beginPath();
    for (const key of exploredCells) {
      if (g.cells.has(key)) continue;
      const comma = key.indexOf(','), cx = +key.slice(0, comma), cy = +key.slice(comma + 1);
      fogDisc(seenCtx, (cx + 0.5) * C, (cy + 0.5) * C, C * 0.8, 14); g.cells.add(key); added++;
    }
    if (added) seenCtx.fill();
    if (fresh || added) { view.stats.fogSeenBuilds = (view.stats.fogSeenBuilds || 0) + 1; return true; }
    view.stats.fogGeometryReuses = (view.stats.fogGeometryReuses || 0) + 1; return false;
  }
  // The circles that make the rim. In a rank most men see what a neighbour sees too: one whose
  // circle reaches no more than NEAR beyond another's is left out (the soft edge is far wider).
  const NEAR = 30;
  function outerSights(points) {
    const rims = [];
    next: for (let i = 0; i < points.length; i += 3) {
      const x = points[i], y = points[i + 1], r = points[i + 2];
      for (let j = 0; j < rims.length; j += 3) { const d = rims[j + 2] + NEAR - r, dx = rims[j] - x, dy = rims[j + 1] - y; if (d >= 0 && dx * dx + dy * dy <= d * d) continue next; }
      rims.push(x, y, r);
    }
    return rims;
  }
  // In sight now: each source's circle, its rim lying on the relief. On a 6 px
  // grid: men shuffling in their ranks leave the (blurred) rim as it was.
  function updateSight() {
    const points = [];
    for (const src of frenchVisionSources()) {
      const r = visionRadius(src);
      if (!Number.isFinite(src.x) || !Number.isFinite(src.y) || !(r > 0)) continue;
      points.push(Math.round(src.x / 6) * 6, Math.round(src.y / 6) * 6, Math.round(r / 6) * 6);
    }
    const old = fogGeometry.sight?.points;
    if (old && old.length === points.length && old.every((v, i) => v === points[i])) {
      view.stats.fogGeometryReuses = (view.stats.fogGeometryReuses || 0) + 1; return false;
    }
    sightCtx.clearRect(0, 0, fogField.w, fogField.h); sightCtx.fillStyle = '#000'; sightCtx.beginPath();
    const rims = outerSights(points);
    for (let i = 0; i < rims.length; i += 3) fogDisc(sightCtx, rims[i], rims[i + 1], rims[i + 2], MOBILE_RENDER ? 28 : 48);
    sightCtx.fill(); view.stats.fogRims = rims.length / 3;
    fogGeometry.sight = { points };
    view.stats.fogSightBuilds = (view.stats.fogSightBuilds || 0) + 1; return true;
  }
  // The staff map in the fog field's plane, drawn once per map.
  function mapSheet() {
    const art = global.__CAMPAIGN_MAP_V1__; if (view.mapSheet || !art || !view.mapData) return view.mapSheet;
    const c = view.mapSheet = document.createElement('canvas'); c.width = mapEl.width; c.height = mapEl.height;
    const x = wx => fogX(wx) * MAP_S, y = Y => ((Y - fogField.y0) / FOG_K + FOG_PAD) * MAP_S, o = MAP_S / FOG_K;
    art.draw(c.getContext('2d'), view.mapData, { width: c.width, height: c.height, k: o, squash: SQ, at: (wx, wy) => [x(wx), fogY(wx, wy) * MAP_S], relief: view.relief ? heightPx : null,
      frame: m => [x(0) + m * o, y(fogField.y0) + m * o, x(WORLD.width) - m * o, y(WORLD.height * SQ) - m * o] });
    view.stats.mapSheets = (view.stats.mapSheets || 0) + 1;
    return c;
  }
  // The shade over ground out of sight, and the map over ground never seen.
  // Only the window around the view is rebuilt (win, fog px): the view and half
  // its size again on every side, so panning that far needs no rebuild at all.
  // Four pieces of work: the mask, its torn edge, the shade and the map. They all lie at their place
  // in the field, so with an older picture still in place they come in turn, one a frame ('spread');
  // only where nothing was drawn yet they come at once. The paper (mask, edge, map) changes where new
  // ground is seen; men walking over known ground only move the shade, the paper follows now and then.
  const PAPER_EVERY = 900;
  // Is all ground of a window (and the reach of the soft, torn edge round it) seen before? Then no
  // paper lies in it: no mask, no edge, no map, and the map's layer stays off the screen.
  function insideMap(win) {
    const m = 30, lift = view.relief ? view.relief.maxM * PPM * LIFT : 0, X = f => (f - FOG_PAD) * FOG_K + fogField.x0, Y = f => (f - FOG_PAD) * FOG_K + fogField.y0;
    return X(win.x - m) >= 0 && Y(win.y - m) >= 0 && X(win.x + win.w + m) <= WORLD.width && Y(win.y + win.h + m) / SQ <= WORLD.height;
  }
  function knownGround(win) {
    if (typeof exploredCells === 'undefined' || typeof EXPLORE_CELL !== 'number') return false;
    const m = 30, C = EXPLORE_CELL, lift = view.relief ? view.relief.maxM * PPM * LIFT : 0, X = f => (f - FOG_PAD) * FOG_K + fogField.x0, Y = f => (f - FOG_PAD) * FOG_K + fogField.y0;
    const x0 = X(win.x - m), x1 = X(win.x + win.w + m), y0 = Y(win.y - m) / SQ, y1 = (Y(win.y + win.h + m) + lift) / SQ;
    if (!insideMap(win)) return false;
    for (let cy = Math.floor(y0 / C); cy * C < Math.min(y1, WORLD.height); cy++) for (let cx = Math.floor(x0 / C); cx * C < x1; cx++) if (!exploredCells.has(`${cx},${cy}`)) return false;
    return true;
  }
  function rebuildFog(win, still = false, spread = false) {
    const seen = updateSeen(), changed = updateSight() | seen, sheet = mapSheet(), now = performance.now();
    const share = paperShare(), moved = view.fogMaskWin !== win || view.fogSheet !== sheet || view.fogShare !== share; if (changed) view.paperOld = true;
    const late = view.paperOld && now - (view.paperAt || 0) >= PAPER_EVERY;
    if (!changed && !moved && !late) return false;
    // While the view stands still and only the men move, no room is kept for panning.
    if (changed && still && view.fogMaskWin && view.fogSheet === sheet) win = view.fogWin = fogWindow(viewInFog(), 0.12);
    const paper = moved || seen || late;       // (a smaller window lies in the old one: its paper holds)
    // Nothing unknown in view: no mist. No paper either, or near by over the map's own ground: its layer stays off the screen.
    const known = knownGround(win), bare = known || !share && insideMap(win), returns = view.fogKnown && !known || view.fogBare && !bare;
    view.fogKnown = known; view.fogBare = view.stats.paperFree = bare; view.fogShare = share;
    if (paper && !known) { view.paperAt = now; view.paperOld = false; view.stats.paperBuilds = (view.stats.paperBuilds || 0) + 1; }
    view.fogMaskWin = win; view.fogSheet = sheet;
    view.stats.cloudBuilds = (view.stats.cloudBuilds || 0) + 1;
    view.stats.fogCells = fogGeometry.seen ? fogGeometry.seen.cells.size : 0;
    view.stats.fogSources = fogGeometry.sight ? fogGeometry.sight.points.length / 3 : 0;
    view.fogWork = !known && (paper || returns) ? ['mask', 'edge', 'shade', ...bare ? [] : ['map']] : ['shade'];
    if (!spread || returns) while (view.fogWork.length) fogPiece();
    return true;
  }
  function fogPiece() {
    const piece = view.fogWork.shift(), win = view.fogMaskWin, sheet = view.fogSheet;
    const { x, y, w, h } = win, soft = Math.max(2, 78 / FOG_K), S = MAP_S;
    // 'copy' and 'destination-in' reach over a whole sheet: held to the window they cost a part of it.
    const held = [[maskCtx, 1], [cloudCtx, 1], [paperCtx, 1], [fogCtx2, 1], [billowCtx, 1], [mapCtx, S]];
    if (!MOBILE_RENDER) fitBillow();
    for (const [c, k] of held) { c.save(); c.beginPath(); c.rect(Math.floor(x * k), Math.floor(y * k), Math.ceil(w * k), Math.ceil(h * k)); c.clip(); }
    const cover = (f, ...layers) => {
      f.globalCompositeOperation = 'source-over'; f.globalAlpha = 1; f.filter = 'none';
      f.clearRect(x, y, w, h); f.fillStyle = '#fff'; f.fillRect(x, y, w, h); f.globalCompositeOperation = 'destination-out';
      for (const layer of layers) {
        if (MOBILE_RENDER) { softDraw(f, layer, 1, soft, win); continue; }
        if (FOG_SOFT) f.filter = `blur(${soft}px)`;
        f.drawImage(layer, x, y, w, h, x, y, w, h);
      }
      f.filter = 'none'; f.globalAlpha = 1; f.globalCompositeOperation = 'source-over';
    };
    if (piece === 'mask') {
    cover(maskCtx, seenLayer, sightLayer);
    // The torn edge reads the mask back from the graphics chip: on a phone that
    // stalls the frame, so there the edge stays soft.
    } else if (piece === 'edge') {
    const share = view.fogShare, torn = share > 0 && !MOBILE_RENDER && tornEdges(win) || maskCv, f = paperCtx;
    f.globalCompositeOperation = 'copy'; f.globalAlpha = share; f.drawImage(torn, x, y, w, h, x, y, w, h); f.globalAlpha = 1; f.globalCompositeOperation = 'source-over';
    if (view.fogBare) { for (const [c] of held) c.restore(); return; }
    // Beyond the edge of the map there is only paper; the land runs out into it over the last stretch, step by step.
    const r = fogX(WORLD.width), b = fogField.h - FOG_PAD; f.fillStyle = '#fff';
    for (let n = EDGE_FADE; n >= 0; n--) {
      const o = n * 7 / FOG_K; f.globalAlpha = n ? .1 : 1;
      f.fillRect(0, 0, FOG_PAD + o, fogField.h); f.fillRect(r - o, 0, fogField.w - r + o, fogField.h); f.fillRect(0, b - o, fogField.w, FOG_PAD + o);
      f.beginPath(); f.moveTo(0, 0); f.lineTo(0, fogY(0, 0) + o); for (let X = 0; X <= WORLD.width; X += 100) f.lineTo(fogX(X), fogY(X, 0) + 0.5 + o); f.lineTo(fogField.w, fogY(WORLD.width, 0) + o); f.lineTo(fogField.w, 0); f.fill();
    }
    }
    const mask = paperCv;
    if (piece === 'shade') {
    cover(cloudCtx, sightLayer);
    const g = fogCtx2; g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(x, y, w, h);
    g.fillStyle = VEIL; g.fillRect(x, y, w, h);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(cloudCv, x, y, w, h, x, y, w, h);
    g.globalCompositeOperation = 'source-over';
    if (!view.fogKnown) {
      // The mist, in banks: thicker here, thinner there, fixed to the ground.
      cloudCtx.globalCompositeOperation = 'copy'; cloudCtx.fillStyle = mistBanks(); cloudCtx.fillRect(x, y, w, h);
      cloudCtx.globalCompositeOperation = 'destination-in'; cloudCtx.drawImage(maskCv, x, y, w, h, x, y, w, h);
      g.drawImage(cloudCv, x, y, w, h, x, y, w, h);
    }
    // The paper lies on the land: its shadow falls to the lower right.
    const so = 12 / FOG_K; g.globalAlpha = 0.3;
    if (!view.fogBare) for (const o of [so * 0.5, so]) { cloudCtx.globalCompositeOperation = 'copy'; cloudCtx.fillStyle = '#1a120a'; cloudCtx.fillRect(x, y, w, h); cloudCtx.globalCompositeOperation = 'destination-in'; cloudCtx.drawImage(mask, x, y, w, h, x, y, w, h); g.drawImage(cloudCv, x, y, w, h, x + o, y + o * 1.4, w, h); }
    g.globalAlpha = 1;
    } else if (piece === 'map') {
    const m = mapCtx, X = Math.floor(x * MAP_S), Y = Math.floor(y * MAP_S), W = Math.ceil(w * MAP_S), H = Math.ceil(h * MAP_S);
    m.globalCompositeOperation = 'source-over'; m.clearRect(X, Y, W, H);
    if (sheet) m.drawImage(sheet, X, Y, W, H, X, Y, W, H); else { m.fillStyle = '#dfcda3'; m.fillRect(X, Y, W, H); }
    m.globalCompositeOperation = 'destination-in'; m.imageSmoothingEnabled = true; m.drawImage(mask, x, y, w, h, x * MAP_S, y * MAP_S, w * MAP_S, h * MAP_S);
    m.globalCompositeOperation = 'source-over';
    }
    for (const [c] of held) c.restore();
  }
  function placeFog() {
    const k = FOG_K * z(), W = frameWidth || innerWidth, H = frameHeight || innerHeight;
    const tx = (fogField.x0 - FOG_PAD * FOG_K - camera.x) * z() + W / 2, ty = (fogField.y0 - FOG_PAD * FOG_K - camera.y * SQ) * z() + H / 2;
    const t = `translate(${tx.toFixed(2)}px,${ty.toFixed(2)}px) scale(${k.toFixed(5)})`;
    for (const el of [fogEl, mapEl]) { const d = el === mapEl && view.fogBare ? 'none' : 'block'; if (el.style.display !== d) el.style.display = d; if (d === 'block' && el.style.transform !== t) el.style.transform = t; }
  }
  function hideFog() { for (const el of [fogEl, mapEl]) if (el.style.display !== 'none') el.style.display = 'none'; }
  // The view in fog px, clamped to the field.
  function viewInFog() {
    const W = frameWidth || innerWidth, H = frameHeight || innerHeight, hw = W / 2 / z(), hh = H / 2 / z();
    const fx = X => Math.max(0, Math.min(fogField.w, (X - fogField.x0) / FOG_K + FOG_PAD));
    const fy = Y => Math.max(0, Math.min(fogField.h, (Y - fogField.y0) / FOG_K + FOG_PAD));
    return { x0: fx(camera.x - hw), x1: fx(camera.x + hw), y0: fy(camera.y * SQ - hh), y1: fy(camera.y * SQ + hh) };
  }
  function fogWindow(v, room = 0.5) {
    // Half the view again on each side, and room for the soft edge.
    const mx = (v.x1 - v.x0) * room + 12, my = (v.y1 - v.y0) * room + 12;
    const x = Math.max(0, Math.floor(v.x0 - mx)), y = Math.max(0, Math.floor(v.y0 - my));
    return { x, y, w: Math.min(fogField.w, Math.ceil(v.x1 + mx)) - x, h: Math.min(fogField.h, Math.ceil(v.y1 + my)) - y };
  }
  const fogCovers = (win, v) => !!win && v.x0 >= win.x && v.x1 <= win.x + win.w && v.y0 >= win.y && v.y1 <= win.y + win.h;
  function drawFog() {
    if (typeof frenchVisionSources !== 'function' || typeof visionRadius !== 'function') { hideFog(); return; }
    fogFieldFor();
    const now = performance.now(), v = viewInFog(), away = !fogCovers(view.fogWin, v), at = `${v.x0},${v.y0},${v.x1},${v.y1}`;
    if (at !== view.fogView) { view.fogView = at; view.fogPanned = now; }
    // Nearing the edge of what is ready, the next window is made in good time, piece by piece.
    const mx = (v.x1 - v.x0) * 0.1, my = (v.y1 - v.y0) * 0.1, on = (a, size) => Math.max(0, Math.min(size, a));
    const near = !away && !view.fogWork?.length && (view.fogMaskWin && paperShare() !== view.fogShare || now - view.fogPanned < 100) && !(paperShare() === view.fogShare && fogCovers(view.fogWin, { x0: on(v.x0 - mx, fogField.w), x1: on(v.x1 + mx, fogField.w), y0: on(v.y0 - my, fogField.h), y1: on(v.y1 + my, fogField.h) }));
    // Work under way is only for ground the view does not show yet, or for a small change in it.
    if (!away && view.fogWork?.length) fogPiece();
    else if (away || near || !view.fogAt || now - view.fogAt >= FOG_REBUILD) {
      const spread = !away && !!view.fogMaskWin; if (away || near) view.fogWin = fogWindow(v);
      view.fogAt = now; if (!rebuildFog(view.fogWin, !away && !near && now - view.fogPanned > 400, spread)) view.stats.cloudReuses = (view.stats.cloudReuses || 0) + 1;
    } else view.stats.cloudReuses = (view.stats.cloudReuses || 0) + 1;
    placeFog();
  }
  // The torn edge: the soft ramp of the mask is pushed in or out by noise fixed
  // to the ground, then sharpened. Shaped at half the mask's size, then laid
  // back smoothly.
  const EDGE_SPAN = 900, EDGE_PUSH = 1.0;
  const edgeCv = document.createElement('canvas'), edgeCtx = edgeCv.getContext('2d', { willReadFrequently: true });
  const billowCv = document.createElement('canvas'), billowCtx = billowCv.getContext('2d');
  function fitBillow() { const { w, h } = fogField; if (billowCv.width !== w || billowCv.height !== h) { billowCv.width = w; billowCv.height = h; } }
  function tornEdges(win) {
    const F = tornField(), bw = Math.ceil(win.w / 2), bh = Math.ceil(win.h / 2);
    if (edgeCv.width < bw || edgeCv.height < bh) { edgeCv.width = Math.max(edgeCv.width, bw); edgeCv.height = Math.max(edgeCv.height, bh); }
    edgeCtx.globalCompositeOperation = 'copy'; edgeCtx.drawImage(maskCv, win.x, win.y, win.w, win.h, 0, 0, bw, bh);
    edgeCtx.globalCompositeOperation = 'source-over';
    let img;
    try { img = edgeCtx.getImageData(0, 0, bw, bh); } catch (_) { return null; }
    const d = img.data, N = 256, step = FOG_K * 2, us = new Int32Array(bw), us2 = new Int32Array(bw);
    for (let x = 0; x < bw; x++) {
      const u = ((x + 0.25) * step + (win.x - FOG_PAD) * FOG_K + fogField.x0) / EDGE_SPAN * N;
      us[x] = ((Math.floor(u) % N) + N) % N; us2[x] = ((Math.floor(u * 3.1 + 91) % N) + N) % N;
    }
    for (let y = 0; y < bh; y++) {
      const v = ((y + 0.25) * step + (win.y - FOG_PAD) * FOG_K + fogField.y0) / SQ / EDGE_SPAN * N;
      const row = (((Math.floor(v) % N) + N) % N) * N, row2 = (((Math.floor(v * 3.1 + 37) % N) + N) % N) * N;
      for (let x = 0, i = y * bw * 4 + 3; x < bw; x++, i += 4) {
        const a = d[i] / 255; if (a <= 0.004 || a >= 0.996) continue;
        const n = 0.66 * F[row + us[x]] + 0.34 * F[row2 + us2[x]] - 0.5, e = (a + n * EDGE_PUSH - 0.5) * 4 + 0.5;
        d[i] = e <= 0 ? 0 : e >= 1 ? 255 : e * e * (3 - 2 * e) * 255;
      }
    }
    edgeCtx.putImageData(img, 0, 0);
    billowCtx.globalCompositeOperation = 'copy'; billowCtx.imageSmoothingEnabled = true;
    billowCtx.drawImage(edgeCv, 0, 0, bw, bh, win.x, win.y, win.w, win.h);
    billowCtx.globalCompositeOperation = 'source-over';
    return billowCv;
  }
  // Height gives sight: on high ground a man sees farther (up to half as far
  // again on a hilltop), on the relief of this map (iso view only).
  const HEIGHT_SIGHT = 0.035, HEIGHT_SIGHT_MAX = 0.5;
  function installHeightSight() {
    if (view.heightSight || typeof visionRadius !== 'function') return;
    const base = visionRadius;
    visionRadius = function visionRadiusOnRelief(e) {
      const r = base(e);
      return view.relief && e && Number.isFinite(e.x) ? r * (1 + Math.min(HEIGHT_SIGHT_MAX, heightPx(e.x, e.y) / PPM * HEIGHT_SIGHT)) : r;
    };
    view.heightSight = true;
  }
  // Firing reach of what is selected, on the ground: one soft field with a
  // clear edge round the whole selection (each shooter's reach merged), and
  // the reach of a selected schiettoren. Enemies inside it get shot at.
  function rangeOf(u) {
    if (u.dead || u.routing) return 0;
    const up = global.__FORT_REACH_V1__?.factor(u) || 1;      // farther from the rampart, or with a rifled barrel
    if (u.type === 'artillery') return u.artilleryMode === 'grape' ? 145 : (TYPES.artillery?.range || 0) * up;
    return u.type === 'infantry' ? (TYPES.infantry?.range || 0) * up * (global.__TROOPS_V1__?.kinds[u.troop]?.range || 1) : 0;
  }
  // What is written over the regiments in this frame (screen boxes), and the places that give way to it.
  const takenBoxes = [], placeBelow = new Map();
  const taken = (x0, y0, x1, y1) => takenBoxes.some(b => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]);
  // A place's name stands over its flag, or under the ring of its ground while regiments are
  // fighting at the flag; if they fill both it fades. It stays below for a moment after, so it does not hop to and fro.
  function placeName(g, p, X, Y, h, r) {
    const half = g.measureText(p.label).width / 2 + 3, up = Y - h - 6, down = Y + r * SQ + 16, now = performance.now();
    const over = taken(X - half, up - 13, X + half, up + 4), under = taken(X - half, down - 13, X + half, down + 4);
    if (over && !under) placeBelow.set(p.label, now); const below = !under && now - (placeBelow.get(p.label) ?? -1e9) < 1200;
    g.globalAlpha = over && under ? 0.3 : 1; view.stats.placeNames = { ...view.stats.placeNames, [p.label]: over && under ? 'faded' : below ? 'below' : 'above' };
    return below ? down : up;
  }
  function drawTerritories(g = ctx) {
    view.stats.territories = 0;
    const s = global.__TERRITORIES__?.state();
    if (!s) return;
    for (const p of s.points) {
      const X=sx(p.x),Y=gy(p.x,p.y),r=s.radius*z();
      if(X+r<0||X-r>innerWidth||Y+r<0||Y-r>innerHeight)continue;
      const color=p.owner==='france'?'#74a4ef':p.owner==='britain'?'#ef8877':'#efd88e',h=Math.max(20,28*z());
      g.save();g.strokeStyle=color;g.lineWidth=1.5;g.globalAlpha=.55;
      g.beginPath();g.ellipse(X,Y,r,r*SQ,0,0,Math.PI*2);g.stroke();
      if(p.claim){g.globalAlpha=.9;g.strokeStyle='#efb24f';g.lineWidth=3;g.beginPath();g.ellipse(X,Y,r,r*SQ,0,-Math.PI/2,-Math.PI/2+Math.PI*2*p.progress);g.stroke();}
      g.globalAlpha=1;g.strokeStyle='#ddd3b8';g.lineWidth=2;g.beginPath();g.moveTo(X,Y);g.lineTo(X,Y-h);g.stroke();
      g.fillStyle=color;g.beginPath();g.moveTo(X,Y-h);g.lineTo(X+15,Y-h+3);g.lineTo(X+13,Y-h+12);g.lineTo(X,Y-h+9);g.closePath();g.fill();
      g.font='600 13px "NRTS Icons","Palatino Linotype",Palatino,Georgia,serif';g.textAlign='center';g.lineWidth=3;g.strokeStyle='#172019';const at=placeName(g,p,X,Y,h,r);g.strokeText(p.label,X,at);g.fillStyle='#f7edcf';g.fillText(p.label,X,at);g.restore();
      view.stats.territories++;
    }
  }
  // Men stand close and reach far: only the outermost of those with the same reach shape the edge,
  // the circles of the rest lie inside theirs (to within 2 px).
  function outline(circles) {
    const groups = new Map(), keep = new Set();
    for (const c of circles) { const k = c[2]; if (!groups.has(k)) groups.set(k, new Map()); const cells = groups.get(k), at = Math.floor(c[0] / 200) * 4096 + Math.floor(c[1] / 200); if (!cells.has(at)) cells.set(at, []); cells.get(at).push(c); }
    for (const cells of groups.values()) for (const men of cells.values()) {
      // The outermost man on every side of each strip of 32 px, across and along.
      for (const [i, j] of [[0, 1], [1, 0]]) {
        const strips = new Map();
        for (const c of men) { const at = Math.floor(c[j] / 32), e = strips.get(at); if (!e) strips.set(at, [c, c]); else { if (c[i] < e[0][i]) e[0] = c; if (c[i] > e[1][i]) e[1] = c; } }
        for (const [l, h] of strips.values()) { keep.add(l); keep.add(h); }
      }
    }
    return [...keep];
  }
  // The merged field as one shape and its outer edge as arcs: of every circle only what lies in none
  // of the others. Worked out when the zoom changes or the men have moved (6 times a second at
  // most) and moved along while the camera pans; drawn straight onto the ground, no pictures between.
  function rangeField(circles, foe) {
    const zz = z(), now = performance.now(), L = view.rangeShape ||= { sum: NaN, at: 0 };
    let sum = circles.length; for (const [x, y, r] of circles) sum = (sum * 31 + Math.round(x / 2) * 7 + Math.round(y / 2) * 13 + r) % 1e12;
    if (L.zoom !== zz || L.relief !== view.relief || L.w !== innerWidth || L.h !== innerHeight || L.count !== circles.length || L.sum !== sum && !(now - L.at < 160)) {
      Object.assign(L, { x: camera.x, y: camera.y, w: innerWidth, h: innerHeight, zoom: zz, relief: view.relief, count: circles.length, sum, at: now, field: new Path2D(), rim: new Path2D(), edge: Math.max(2, 1.6 * zz) });
      const men = outline(circles).map(([x, y, r]) => [sx(x), gy(x, y) / SQ, r * zz]), full = Math.PI * 2; let arcs = 0;
      for (let i = 0; i < men.length; i++) {
        const [X, Y, r] = men[i], hid = []; let gone = false;
        for (let j = 0; j < men.length && !gone; j++) {
          if (j === i) continue; const dx = men[j][0] - X, dy = men[j][1] - Y, q = men[j][2], dd = dx * dx + dy * dy; if (dd >= (r + q) * (r + q)) continue; const d = Math.sqrt(dd);
          if (d + r <= q + 1e-6 && (d + q > r + 1e-6 || j < i)) gone = true;
          else if (d < r + q && d + q > r) { const half = Math.acos(Math.max(-1, Math.min(1, (d * d + r * r - q * q) / (2 * d * r)))), from = ((Math.atan2(dy, dx) - half) % full + full) % full; hid.push([from, from + 2 * half]); if (from + 2 * half > full) hid.push([from - full, from + 2 * half - full]); }
        }
        if (gone) continue;
        L.field.moveTo(X + r, Y * SQ); L.field.ellipse(X, Y * SQ, r, r * SQ, 0, 0, full);
        hid.sort((a, b) => a[0] - b[0]); let at = 0; const rr = Math.max(1, r - L.edge / 2);
        const arc = (a, b) => { if (b - a < 1e-3) return; arcs++; L.rim.moveTo(X + Math.cos(a) * rr, (Y + Math.sin(a) * rr) * SQ); L.rim.ellipse(X, Y * SQ, rr, rr * SQ, 0, a, b); };
        for (const [a, b] of hid) { if (a > at) arc(at, Math.min(a, full)); at = Math.max(at, b); if (at >= full) break; }
        if (at < full) arc(at, full);
      }
      view.stats.rangeBuilds = (view.stats.rangeBuilds || 0) + 1; view.stats.rangeArcs = arcs;
    }
    const colour = foe ? '#ff8a7a' : '#ffe08a';
    ctx.save(); ctx.translate((L.x - camera.x) * zz, (L.y - camera.y) * zz * SQ);
    // A breath of colour: hedges and crops lie in the ground, and under a thicker veil they paled.
    ctx.globalAlpha = 0.11; ctx.fillStyle = colour; ctx.fill(L.field);
    ctx.globalAlpha = 0.9; ctx.strokeStyle = colour; ctx.lineWidth = L.edge * 0.7; ctx.lineCap = 'round'; ctx.stroke(L.rim); ctx.restore();
  }
  // A ring at a man's feet, drawn once for every size and colour and set down as a stamp.
  const footRings = new Map();
  function footRing(X, Y, r, colour, width) {
    if (X < -r - 3 || Y < -r - 3 || X > innerWidth + r + 3 || Y > innerHeight + r + 3) return;
    const k = Math.min(3, canvas.width / Math.max(1, innerWidth)), key = `${colour},${r.toFixed(2)},${width.toFixed(2)},${k}`; let c = footRings.get(key);
    if (!c) {
      if (footRings.size > 60) footRings.clear();
      c = document.createElement('canvas'); c.hw = r + width + 1; c.hh = r * SQ + width + 1; c.width = Math.ceil(c.hw * 2 * k); c.height = Math.ceil(c.hh * 2 * k);
      const g = c.getContext('2d'); g.scale(k, k); g.strokeStyle = colour; g.lineWidth = width; g.beginPath(); g.ellipse(c.hw, c.hh, r, r * SQ, 0, 0, 7); g.stroke(); c.k = k; footRings.set(key, c);
    }
    ctx.drawImage(c, X - c.hw, Y - c.hh, c.width / c.k, c.height / c.k);
  }
  function drawRanges() {
    const circles = [];
    for (const u of selectedUnits) { const r = rangeOf(u); if (r) circles.push([u.x, u.y, r]); }
    const b = typeof selectedBuilding !== 'undefined' ? selectedBuilding : null;
    const tower = b && !b.dead && b.type === 'tower' && b.complete !== false ? global.__WATCHTOWER_V1__?.levelOf(b)?.range : 0;
    if (tower) circles.push([b.x, b.y, tower]);
    view.stats.rangeRings = circles.length;
    if (!circles.length) { view.stats.inReach = 0; return; }
    const foe = b && tower && b.side !== 'france' || [...selectedUnits].some(u => u.side !== 'france');
    rangeField(circles, foe);
    // Enemies within reach: a red mark at their feet.
    const side = b && tower ? b.side : [...selectedUnits][0]?.side;
    let marked = 0;
    // The chosen men by block of ground, with how far a block reaches: most enemies are out of reach of most blocks.
    const blocks = new Map();
    for (const c of circles) {
      const key = Math.floor(c[0] / 160) * 4096 + Math.floor(c[1] / 160), [x, y, r] = c; let k = blocks.get(key);
      if (!k) blocks.set(key, k = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, men: [] });
      k.x0 = Math.min(k.x0, x - r); k.y0 = Math.min(k.y0, y - r); k.x1 = Math.max(k.x1, x + r); k.y1 = Math.max(k.y1, y + r); k.men.push(c);
    }
    const reach = [...blocks.values()], within = (X, Y) => { for (const k of reach) if (X >= k.x0 && X <= k.x1 && Y >= k.y0 && Y <= k.y1) for (const [x, y, r] of k.men) if ((X - x) ** 2 + (Y - y) ** 2 <= r * r) return true; return false; };
    for (const e of units) {
      if (e.dead || e.side === side || !within(e.x, e.y) || (side === 'france' && typeof isVisibleToFrance === 'function' && !isVisibleToFrance(e))) continue;
      const rr = (e.type === 'cavalry' ? 1.1 : 0.55) * PPM * z();
      footRing(sx(e.x), gy(e.x, e.y), rr, 'rgba(235,60,45,.95)', Math.max(1.5, 1.4 * z())); marked++;
    }
    view.stats.inReach = marked;
  }
  function drawSelection() {
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(245,220,112,.95)'; ctx.beginPath();
    for (const u of selectedUnits) {
      if (u.dead || u.housePost) continue;
      const r = (u.type === 'cavalry' ? 1.2 : u.type === 'artillery' ? 1.4 : 0.5) * PPM * z();
      const m = view.info.get(u.id), x = u.x + (m?.ox || 0), y = u.y + (m?.oy || 0);
      footRing(sx(x), gy(x, y), r, 'rgba(245,220,112,.95)', 1.5);
    }
    for (const id of new Set([...selectedUnits].map(u => !u.dead && u.housePost?.id).filter(Boolean))) {
      const S = global.__STRONGPOINT_V1__, h = S?.find(id); if (!h) continue; const k = S.half(h);
      [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].forEach(([a, c], i) => { const p = S.world(h, a * (k.a + 5), c * (k.b + 5)); ctx[i ? 'lineTo' : 'moveTo'](sx(p.x), gy(p.x, p.y)); });
    }
    ctx.stroke();
    // The house the button Huis innemen would send them into.
    const aim = global.__HOUSE_ORDERS_V1__?.aim();
    if (aim) { const S = global.__STRONGPOINT_V1__, k = S.half(aim); ctx.save(); ctx.setLineDash([7, 5]); ctx.beginPath(); [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].forEach(([a, c], i) => { const p = S.world(aim, a * (k.a + 5), c * (k.b + 5)); ctx[i ? 'lineTo' : 'moveTo'](sx(p.x), gy(p.x, p.y)); }); ctx.stroke(); ctx.restore(); }
    const b = typeof selectedBuilding !== 'undefined' ? selectedBuilding : null;
    if (b && !b.dead) { ctx.strokeRect(sx(b.x - b.w / 2), sy(b.y - b.h / 2) - liftAt(b.x, b.y), b.w * z(), b.h * z() * SQ); }
  }
  // The drag box is a page layer above the colour grading (it keeps its
  // brightness at night), placed in CSS pixels as it was drawn.
  function drawDragBox() {
    const box = grade.layers.box;
    if (!drag.active || !drag.moved || buildMode) { if (box.style.display !== 'none') box.style.display = 'none'; return; }
    const x = Math.min(drag.startX, drag.x), y = Math.min(drag.startY, drag.y), w = Math.abs(drag.x - drag.startX), h = Math.abs(drag.y - drag.startY);
    Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, display: 'block' });
  }

  // ---- colour grading on page layers ----
  // The weather's darkening and haze and the night colour cover the whole
  // battlefield evenly. Painted into the canvas they filled every pixel once
  // more on every frame; now they are plain coloured layers over the canvas,
  // which the browser blends on the graphics chip, and the canvas is not
  // touched. A layer is only written when its colour changes (rounded to
  // 3 decimals), so a still evening costs nothing at all.
  const grade = (() => {
    const make = id => { const el = document.createElement('div'); el.id = id; el.setAttribute('aria-hidden', 'true');
      el.style.cssText = 'position:fixed;inset:0;z-index:3;pointer-events:none;display:none'; return el; };
    const layers = { dark: make('iso-grade-weather'), haze: make('iso-grade-haze'), moon: make('iso-grade-moon'), night: make('iso-grade-night'), box: make('iso-drag-box') };
    // Moonlight takes the warm colours out of what lies under it instead of laying a grey-blue pane over it.
    layers.moon.style.mixBlendMode = 'multiply';
    layers.box.style.cssText = 'position:fixed;z-index:3;pointer-events:none;display:none;box-sizing:border-box;' +
      'border:1px solid rgba(245,220,112,.9);background:rgba(245,220,112,.12)';
    // Stacked in painting order above the game canvas and its fog (and the
    // layer over the fog, which goes in straight after the fog).
    let anchor = mapEl; for (const el of Object.values(layers)) { anchor.insertAdjacentElement('afterend', el); anchor = el; }
    const shown = new Map();
    function set(el, background) {
      if (shown.get(el) === background) return; shown.set(el, background);
      if (background) { el.style.background = background; el.style.display = 'block'; } else el.style.display = 'none';
    }
    const round = text => text.replace(/\d*\.\d+/g, n => String(+(+n).toFixed(3)));
    return { layers, set, round, hide() { for (const el of [layers.dark, layers.haze, layers.moon, layers.night]) set(el, ''); layers.box.style.display = 'none'; },
      state: () => ({ weather: shown.get(layers.dark) || '', haze: shown.get(layers.haze) || '', moon: shown.get(layers.moon) || '', night: shown.get(layers.night) || '' }) };
  })();

  // ---- above the fog: one more page layer ----
  // What shows over the clouds - territory flags, rain and snow, and on the
  // desktop the night's darkness and its lights - is drawn on a transparent
  // canvas straight above the fog layer. It is cleared only after it was drawn
  // on, and hidden while there is nothing on it.
  const topLayer = (() => {
    const el = document.createElement('canvas'), g = el.getContext('2d');
    el.id = 'iso-top'; el.setAttribute('aria-hidden', 'true'); el.dataset.overlay = 'iso';
    el.style.cssText = 'position:fixed;left:0;top:0;z-index:3;pointer-events:none;display:none';
    mapEl.insertAdjacentElement('afterend', el);
    let used = false;
    return {
      el,
      begin() {
        const dpr = canvas.width / Math.max(1, innerWidth);
        if (el.width !== canvas.width || el.height !== canvas.height) { el.width = canvas.width; el.height = canvas.height; used = false; }
        const w = `${innerWidth}px`, h = `${innerHeight}px`;
        if (el.style.width !== w) el.style.width = w;
        if (el.style.height !== h) el.style.height = h;
        g.setTransform(1, 0, 0, 1, 0, 0);
        if (used) g.clearRect(0, 0, el.width, el.height);
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
        return g;
      },
      end(drawn) {
        used = !!drawn; const display = used ? 'block' : 'none';
        if (el.style.display !== display) el.style.display = display;
      },
      hide() { if (el.style.display !== 'none') el.style.display = 'none'; }
    };
  })();

  // ---- the ground, baked ----
  // The ground under everything - the terrain, its grass and stones, the
  // season's colour and soaked earth with its puddles - only changes when the
  // camera moves far, the zoom or the screen changes, or the season or the
  // wetness moves on. It is drawn once into a picture GROUND_M css px larger
  // than the screen on every side, and each frame copies that picture into the
  // canvas, shifted by however far the camera has panned since (to whole device
  // pixels, so it is copied, not resampled): one copy instead of five layers.
  // Parts whose tiles are still being made are drawn again when those are ready.
  // When the camera pans on, the picture is moved along and only the strips that
  // came in are drawn; during a pinch or a turn of the wheel it is stretched, and
  // drawn sharp again when the zoom comes to rest. Neither is done at a stroke, or the game would
  // stand still for it: strips lie out of sight when they come in and are painted piece by piece before
  // they show, and the sharp picture grows on a second canvas that takes the place of the first when it is whole.
  // A shower soaks the earth and a season colours it in many small steps, one or more a second:
  // each step is painted over the picture band by band, a band a frame, and nobody sees the seam.
  const GROUND_M = 160;
  let groundCv = document.createElement('canvas'), groundG = groundCv.getContext('2d'), spareCv = null, spareG = null, spareAt = 0;
  const groundIds = new WeakMap(); let groundIdNext = 1;
  const idOf = o => o ? (groundIds.get(o) || (groundIds.set(o, groundIdNext), groundIdNext++)) : 0;
  let groundBake = null, groundNext = null; const BANDS = 20, PIECE_MS = 3;
  const zoomRun = { z: 0, at: -1e9, on: false };
  function groundKey() {
    const w = weather(), season = seasonState(), snow = season?.snow || 0, surfaceWet = w ? w.wetness * (1 - snow) : 0;
    const wet = surfaceWet > 0.02 ? Math.round(surfaceWet * 60) / 60 : 0;
    skyNow.key = (season?.groundTint ? grade.round(season.groundTint) : '') + '|' + Math.round(snow * 50) + '|' + wet + '|' + (skyNow.litter = litterNow(season));
    skyNow.snow = snow; skyNow.wet = wet; skyNow.tint = (season?.groundTint?.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
    return [innerWidth, innerHeight, idOf(view.ground), idOf(view.relief), view.village ? 1 : 0, view.overview ? 1 : 0,
      assetState.ready ? 1 : 0, global.__SCRUB_V1__?.key() || 0, global.__CROP_DETAIL_V1__?.key() || 0, view.mapData?.roads ? 1 : 0].join('|');
  }
  // The sky's hand in it: soaked earth, snow, the colour of the season. Near: so little changed that no seam shows.
  const skyNow = { key: '', snow: 0, wet: 0, litter: 0, tint: [0, 0, 0, 0] };
  const MEADOW = [105, 112, 66], overMeadow = (t, i) => MEADOW[i] + (t[i] - MEADOW[i]) * t[3];
  // How far the land under the sky o differs from now, in levels of 255 on common ground: wet earth is darker by
  // a fifth, snow takes the colour out, a litter of leaves lies there or not.
  const skyStep = o => Math.max(...MEADOW.map((_, i) => Math.abs(overMeadow(o.tint, i) - overMeadow(skyNow.tint, i)))) + Math.abs(o.wet - skyNow.wet) * 45 + Math.abs(o.snow - skyNow.snow) * 20 + Math.abs(o.litter - skyNow.litter) * 50;
  const skyNear = o => skyStep(o) < 12;
  // Has it changed so much that it shows? The turn of a season and a shower
  // change the sky many times a second for the better part of a minute, and painting the land over each time cost
  // more than all the rest of the frame. What is left when the sky comes to rest is painted once at the end.
  const SHOWS = 4, RESTS = 900;
  const skyRun = { key: '', at: 0 };
  function skyShows(o, clock) {
    if (skyRun.key !== skyNow.key) { skyRun.key = skyNow.key; skyRun.at = clock; }
    return o.key !== skyNow.key && (skyStep(o) > SHOWS || clock - skyRun.at > RESTS);
  }
  // The ground functions draw for a frame of this (larger) size, centred on where the picture was made and at its zoom;
  // for a piece of it the frame is that piece with a border of m pixels round it, so what lies elsewhere costs nothing.
  function forPicture(B, run, p = null, m = 0) {
    const oldW = frameWidth, oldH = frameHeight, { x, y, zoom } = camera;
    frameWidth = innerWidth + 2 * GROUND_M; frameHeight = innerHeight + 2 * GROUND_M; camera.x = B.x; camera.y = B.y; camera.zoom = B.z;
    if (p) {
      camera.x += ((p.x + p.w / 2) / B.dpr - frameWidth / 2) / B.z; camera.y += ((p.y + p.h / 2) / B.dpr - frameHeight / 2) / (B.z * SQ);
      frameWidth = (p.w + 2 * m) / B.dpr; frameHeight = (p.h + 2 * m) / B.dpr; frameBorder = m / B.dpr;
    }
    try { return run(); } finally { frameWidth = oldW; frameHeight = oldH; frameBorder = 0; camera.x = x; camera.y = y; camera.zoom = zoom; }
  }
  function paintPiece(B, p) {
    const whole = !view.ground || p.w >= groundCv.width && p.h >= groundCv.height, m = whole ? 0 : Math.ceil(64 * B.dpr);
    if (!forPicture(B, () => whole ? paintPart(B.dpr, p, 0, 0) : paintGround(B.dpr, p, m), whole ? null : p, m)) { B.redo.push(p); B.frame = view.frames; }
  }
  // One band of the picture as the sky has it now.
  function freshenGround(B) {
    paintPiece(B, B.bands.shift());
    view.stats.groundFresh = (view.stats.groundFresh || 0) + 1;
  }
  // A part cut up in pieces that each take a moment only.
  function pieces(p, to) {
    const size = Math.max(160, Math.ceil(groundCv.width * groundCv.height / 16)), n = Math.max(1, Math.round(p.w * p.h / size)), upright = p.h > p.w;
    for (let i = 0; i < n; i++) { const a = Math.round((upright ? p.h : p.w) * i / n), b = Math.round((upright ? p.h : p.w) * (i + 1) / n); to.push(upright ? { x: p.x, y: p.y + a, w: p.w, h: b - a } : { x: p.x + a, y: p.y, w: b - a, h: p.h }); }
  }
  // What was still to be painted: all that shows ('seen', in the pixels of the picture; null is nothing), and a little more.
  function paintPieces(B, seen, end) {
    const shows = p => seen && p.x < seen[2] && p.y < seen[3] && p.x + p.w > seen[0] && p.y + p.h > seen[1];
    for (let i = 0; i < B.todo.length;) if (shows(B.todo[i])) paintPiece(B, B.todo.splice(i, 1)[0]); else i++;
    for (let first = true; B.todo.length && (first || performance.now() < end); first = false) { paintPiece(B, B.todo.shift()); view.stats.groundPieces = (view.stats.groundPieces || 0) + 1; }
  }
  const groundCvOf = P => P === groundNext ? spareCv : groundCv;
  // Paint on the other canvas.
  function onSpare(run) {
    const cv = groundCv, g = groundG; groundCv = spareCv; groundG = spareG; try { run(); } finally { groundCv = cv; groundG = g; }
  }
  // The sharp picture of this zoom, a little further on; at once if it must be. True when it took the place of the old one.
  function growNext(all) {
    const N = groundNext, end = performance.now() + PIECE_MS; let whole = false; spareAt = view.frames;
    onSpare(() => {
      // First its tiles, or every piece would be painted twice.
      if (!all && N.todo.length === N.pieces && ++N.waited < (zoomRun.on ? 2 : 12) && !tilesReady(N)) return;
      paintPieces(N, null, all ? Infinity : end); whole = !N.todo.length;
    });
    if (!whole) return false;
    [groundCv, groundG, spareCv, spareG] = [spareCv, spareG, groundCv, groundG]; groundBake = N; groundNext = null;
    view.stats.groundBakes = (view.stats.groundBakes || 0) + 1; return true;
  }
  // For a view that is still moving: of fewer pixels, for it lasts until the view rests; and one that
  // draws back gets a zoom a little less than now, or it would not fill the screen for long.
  function startNext(dpr, key, zoom) {
    if (!spareCv) { spareCv = document.createElement('canvas'); spareG = spareCv.getContext('2d'); }
    const bw = Math.floor((innerWidth + 2 * GROUND_M) * dpr), bh = Math.floor((innerHeight + 2 * GROUND_M) * dpr), todo = [];
    if (spareCv.width !== bw || spareCv.height !== bh) { spareCv.width = bw; spareCv.height = bh; }
    onSpare(() => pieces({ x: 0, y: 0, w: bw, h: bh }, todo));
    groundNext = { key, dpr, detail: detailed(), z: zoom, x: camera.x, y: camera.y, todo, pieces: todo.length, waited: 0, redo: [], bands: [], frame: view.frames, sky: { ...skyNow } };
  }
  // The ground in one part of the picture (device pixels). True when it is whole.
  // A browser saves up what is drawn on a canvas until that canvas is used: pieces painted straight into the picture
  // would all be worked out in the one frame that shows it. So a piece is painted on a small canvas, and laid in done.
  let pieceCv = null, pieceG = null;
  function paintGround(dpr, p, m) {
    if (!pieceCv) { pieceCv = document.createElement('canvas'); pieceG = pieceCv.getContext('2d'); }
    // As small as the piece: the browser copies the whole canvas when it is painted on again after use.
    if (pieceCv.width !== p.w || pieceCv.height !== p.h) { pieceCv.width = p.w; pieceCv.height = p.h; }
    const g = groundG; let whole; groundG = pieceG;
    try { pieceG.setTransform(1, 0, 0, 1, 0, 0); pieceG.clearRect(0, 0, pieceCv.width, pieceCv.height); whole = paintPart(dpr, { x: m, y: m, w: p.w, h: p.h }, m, m); } finally { groundG = g; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(p.x, p.y, p.w, p.h);
    g.drawImage(pieceCv, 0, 0, p.w, p.h, p.x, p.y, p.w, p.h); return whole;
  }
  // (ox, oy): the corner of the canvas it is painted on, in the frame.
  function paintPart(dpr, part, ox, oy) {
    const W = frameWidth, H = frameHeight;
    view.groundIncomplete = false;
    groundG.setTransform(dpr, 0, 0, dpr, -ox, -oy); groundG.globalAlpha = 1; groundG.globalCompositeOperation = 'source-over';
    groundG.save(); groundG.setTransform(1, 0, 0, 1, 0, 0); groundG.beginPath(); groundG.rect(part.x - ox, part.y - oy, part.w, part.h); groundG.clip(); groundG.setTransform(dpr, 0, 0, dpr, -ox, -oy);
    try {
      drawTerrain(groundG); groundG.setTransform(dpr, 0, 0, dpr, -ox, -oy);
      drawGroundDetail(groundG);
      if (view.ground && z() > .8) {
        if (view.ground.covers === undefined) view.ground.covers = marks.covers(view.ground.img);
        marks.grain(groundG, sx(0), sy(0), z(), W, H, Math.min(1, (z() - .8) / .4) * (1 - (seasonState()?.snow || 0) * .85), view.ground.covers, layGround, dpr, part);
      }
      // What grows on it, drawn sharp over the painted ground. Hills lift the land, so look a good way further south than the picture reaches.
      const ready = view.ground?.dir && assetState.ready, scrub = ready && global.__SCRUB_V1__, crops = ready && global.__CROP_DETAIL_V1__;
      const at = [part.x / dpr, part.y / dpr, (part.x + part.w) / dpr, (part.y + part.h) / dpr], wx = X => camera.x + (X - W / 2) / z(), wy = Y => camera.y + (Y - H / 2) / (z() * SQ);
      const v = { sx, gy, dpr, part: at, left: wx(at[0]), right: wx(at[2]), top: wy(at[1]) - 120, bottom: wy(at[3]) + 700 };
      if (crops && z() > .5) { crops.load(view.ground.dir + 'crops.png'); view.stats.crops = crops.draw(groundG, z(), { ...v, strength: 1 - (seasonState()?.snow || 0) }); }
      if (ready) view.stats.roadDetail = global.__ROAD_DETAIL_V1__?.draw(groundG, z(), { ...v, strength: 1 - (seasonState()?.snow || 0) }, view.mapData?.roads) || 0;
      if (ready) view.stats.shoreDetail = global.__SHORE_DETAIL_V1__?.draw(groundG, z(), { ...v, strength: 1 - (seasonState()?.snow || 0) }, view.ground) || 0;
      drawSeasonGround(groundG); if (ready && global.__SHORE_DETAIL_V1__) { const cold = { ...v, strength: seasonState()?.snow || 0 }; global.__SHORE_DETAIL_V1__.slush(groundG, z(), cold); global.__SHORE_DETAIL_V1__.draw(groundG, z(), cold, view.ground, true); }
      if (ready) drawLeafLitter(groundG, at); drawWetTint(groundG);
      if (scrub && z() > .6) { scrub.load(view.ground.dir + 'scrub.bin'); view.stats.scrub = scrub.draw(groundG, z(), { ...v, k: spriteK(), image: plantImage, props: view.props }); }
      else view.stats.scrub = 0;
    } finally { groundG.restore(); }
    return !view.groundIncomplete;
  }
  // Autumn: what came down from the trees lies under them (leaf-litter-v1).
  const litterNow = season => z() > .5 && view.woodTrees && !view.overview ? global.__LEAF_LITTER_V1__?.amount(season) || 0 : 0;
  // The room a tree has up to the nearest road (world px): feet and wheels keep the road itself clear.
  const roadRoom = new Map(); let roadRoomOf = null;
  function roomByRoad(x, y) {
    const roads = view.mapData?.roads || []; if (roadRoomOf !== roads) { if (view.mapData?.roads) roadRoomOf = roads; roadRoom.clear(); }
    const key = Math.round(x) + ',' + Math.round(y); let best = roadRoom.get(key); if (best !== undefined) return best; best = 400;
    for (const r of roads) { const P = r.points; for (let i = 1; i < P.length; i++) {
      const [ax, ay] = P[i - 1], dx = P[i][0] - ax, dy = P[i][1] - ay, q = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + dx * q - x, ay + dy * q - y) - (r.width || 40) / 2); } }
    roadRoom.set(key, best); return best;
  }
  function drawLeafLitter(g, at) {
    view.stats.litter = 0; const L = global.__LEAF_LITTER_V1__, much = litterNow(seasonState()); if (!much) return;
    const wind = Math.max(-1, Math.min(1, global.__MAP_AMBIENT_MOTION_V1__?.currentWind?.()?.x ?? .4)) < 0 ? -1 : 1, k = spriteK();
    const one = (x, y, kind, scale) => {
      const prop = view.props[kind]; if (!prop) return;
      const X = sx(x), Y = gy(x, y), w = Math.min(Math.max(prop.w * k * scale, 84 * z()), Math.max(40, roomByRoad(x, y) * 1.7) * z()); if (X + w < at[0] || X - w > at[2] || Y + w < at[1] || Y - w > at[3]) return;
      if (L.lay(g, kind, x, y, X, Y, w, much, wind)) view.stats.litter++;
    };
    for (const tr of treesInView()) one(tr.x, tr.y, tr.kind, tr.scale);
    for (const r of resources) if (r.type === 'wood' && !r.dead && r.amount > 0 && !r.deposit) one(r.x, r.y, tree(['oak', 'beech', 'birch', 'pine', 'spruce', 'oak', 'poplar'][Math.floor(hash(r.id, 3) * 7)]), .55 + hash(r.id, 5) * .25);
  }
  // Make the tiles the picture still misses, a few a frame, without drawing: into a canvas of one point.
  const nowhere = document.createElement('canvas').getContext('2d'); nowhere.canvas.width = nowhere.canvas.height = 1;
  function tilesReady(B) {
    return forPicture(B, () => { view.groundIncomplete = false; if (!view.ground) drawTerrain(nowhere); drawGroundDetail(nowhere); return !view.groundIncomplete; });
  }
  function bakeGround(dpr, key, B, dx, dy, due) {
    // Whole device pixels only: a last column half covered by the snow moves inward when the picture shifts, as a seam.
    const bw = Math.floor((innerWidth + 2 * GROUND_M) * dpr), bh = Math.floor((innerHeight + 2 * GROUND_M) * dpr);
    if (groundCv.width !== bw || groundCv.height !== bh) { groundCv.width = bw; groundCv.height = bh; B = null; }
    // Moved by whole device pixels, so what stays is copied, not resampled.
    const mx = Math.round(dx * dpr), my = Math.round(dy * dpr), strips = B && view.ground && Math.abs(mx) < bw / 2 && Math.abs(my) < bh / 2;
    // 'redo': the parts whose tiles were still being made, drawn again a little later; 'todo': not painted yet.
    const N = { key, dpr, detail: detailed(), z: z(), x: camera.x, y: camera.y, todo: [], redo: [], bands: [], frame: strips && !due ? B.frame : view.frames, sky: strips ? B.sky : { ...skyNow } };
    groundBake = N;
    if (!strips) paintPiece(N, { x: 0, y: 0, w: bw, h: bh });
    else {
      N.x = B.x - mx / (z() * dpr); N.y = B.y - my / (z() * dpr * SQ);
      if (mx || my) {
        groundG.setTransform(1, 0, 0, 1, 0, 0); groundG.globalAlpha = 1; groundG.globalCompositeOperation = 'copy'; groundG.drawImage(groundCv, mx, my);
        const x0 = Math.max(0, mx), w = bw - Math.abs(mx);
        if (mx) pieces({ x: mx > 0 ? 0 : bw + mx, y: 0, w: Math.abs(mx), h: bh }, N.todo);
        if (my) pieces({ x: x0, y: my > 0 ? 0 : bh + my, w, h: Math.abs(my) }, N.todo);
      }
      view.stats.groundStrips = (view.stats.groundStrips || 0) + 1;
      const moved = (list, to) => { for (const p of list) { const x = Math.max(0, p.x + mx), y = Math.max(0, p.y + my), q = { x, y, w: Math.min(bw, p.x + mx + p.w) - x, h: Math.min(bh, p.y + my + p.h) - y }; if (q.w > 0 && q.h > 0) to.push(q); } };
      moved(B.todo, N.todo); moved(B.redo, due ? N.todo : N.redo); moved(B.bands, N.bands);
    }
    view.stats.groundBakes = (view.stats.groundBakes || 0) + 1;
  }
  function drawBakedGround() {
    const dpr = canvas.width / Math.max(1, innerWidth), key = groundKey(), clock = performance.now(), run = zoomRun;
    if (run.z !== z()) { run.z = z(); run.at = clock; } run.on = clock - run.at < 120;
    const good = P => P?.key === key && (P.sky.key === skyNow.key || skyNear(P.sky)) ? P : null, same = P => P.z === z() && P.dpr === dpr && P.detail === detailed();
    groundNext = good(groundNext);
    if (spareCv && !groundNext && view.frames - spareAt > 600) { spareCv.width = spareCv.height = 0; spareCv = spareG = null; }      // five megabytes, for zooming only
    let B = good(groundBake);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (B && !same(B)) {
      // Where the old picture comes to lie, stretched to this zoom; null when it does not fill the screen.
      const lies = P => {
        const q = z() / P.z, w = groundCvOf(P).width / P.dpr * q, h = groundCvOf(P).height / P.dpr * q, X = innerWidth / 2 + (P.x - camera.x) * z() - (innerWidth / 2 + GROUND_M) * q, Y = innerHeight / 2 + (P.y - camera.y) * z() * SQ - (innerHeight / 2 + GROUND_M) * q;
        return q > .5 && q < 2 && X <= 0 && Y <= 0 && X + w >= innerWidth && Y + h >= innerHeight ? { q, X, Y, w, h } : null;
      };
      let at = lies(B); const q = z() / B.z;
      if (groundNext && !run.on && !same(groundNext)) groundNext = null;
      if (!groundNext && at && (!run.on || q < .93 || q > 1.6)) startNext(run.on ? dpr * .7 : dpr, key, run.on && q < 1 ? z() * .84 : z());
      if (groundNext && (at || lies(groundNext)) && growNext(!at)) { B = groundBake; at = same(B) ? null : lies(B); }
      if (at) {
        const k = B.dpr / at.q; if (B.todo.length) paintPieces(B, [-at.X * k, -at.Y * k, (innerWidth - at.X) * k, (innerHeight - at.Y) * k], 0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.drawImage(groundCv, at.X, at.Y, at.w, at.h);
        view.stats.groundStretches = (view.stats.groundStretches || 0) + 1; return;
      }
    } else if (B) groundNext = null;
    if (B && !same(B)) B = null;
    const due = B?.redo.length && (view.frames - B.frame >= 12 || tilesReady(B)), dx = B ? (B.x - camera.x) * z() : 0, dy = B ? (B.y - camera.y) * z() * SQ : 0;
    const reach = view.ground ? GROUND_M / 2 : GROUND_M - 1;
    if (!B || due || Math.abs(dx) > reach || Math.abs(dy) > reach) bakeGround(dpr, key, B, dx, dy, due);
    else if (!B.todo.length) {
      if (!B.bands.length && skyShows(B.sky, clock)) {
        const h = Math.ceil(groundCv.height / BANDS); B.sky = { ...skyNow };
        for (let y = 0; y < groundCv.height; y += h) B.bands.push({ x: 0, y, w: groundCv.width, h: Math.min(h, groundCv.height - y) });
      }
      if (B.bands.length) freshenGround(B); else view.stats.groundReuses = (view.stats.groundReuses || 0) + 1;
    }
    const ox = Math.round(((groundBake.x - camera.x) * z() - GROUND_M) * dpr), oy = Math.round(((groundBake.y - camera.y) * z() * SQ - GROUND_M) * dpr);
    if (groundBake.todo.length) paintPieces(groundBake, [-ox, -oy, canvas.width - ox, canvas.height - oy], clock + PIECE_MS);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(groundCv, ox, oy);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---- the frame ----
  function render(now) {
    global.__STATIC_SPRITE_CACHE_V1__?.beginFrame();
    global.__SEASONAL_PROPS_V1__?.beginFrame();
    gpu?.beginFrame(innerWidth, innerHeight, canvas.width / Math.max(1, innerWidth), now);
    sharp.now = performance.now(); sweepSharp(sharp.now);
    const t = now / 1000, dt = view.lastNow ? Math.max(0, Math.min(0.1, t - view.lastNow)) : 0; view.lastNow = t;
    view.frames++;
    if (view.frames % 30 === 1) refreshCrew();
    const st = view.stats; st.drawn = st.sprites = st.workers = st.props = st.houses = st.dressing = st.bridges = st.onBridge = st.stances = st.digging = st.leaning = st.gabions = st.fascines = st.underConstruction = 0;
    view.stats.fieldworks = view.stats.onWalls = view.stats.orderArms = view.stats.lookingRound = view.stats.pacing = view.stats.resting = 0;
    buildingPresentation?.prepare(units,buildings);
    panFix();
    ensureAttackHook();
    drawBakedGround();
    view.stats.trenches = 0;
    const alive = livingView(), ground = global.__LIVING_GROUND_V1__;
    st.trodden = ground?.trodden(alive, weather()?.wetness || 0, elapsed) || 0;
    if (!LIGHT) drawWetGround(t);
    st.tufts = ground && view.ground && !view.overview ? ground.grass(alive, global.NRTS?.reduceMotion ? 3 : t, global.__MAP_AMBIENT_MOTION_V1__?.currentWind?.() || { x: .8, strength: 1 }) : 0;
    drawTrenchBeds(t);
    // Cornfields in use (field-art-v1): the earth now, the corn among the men below.
    const choosing = typeof buildMode !== 'undefined' && buildMode === 'farm', fields = global.__FIELD_ART_V1__ && global.__FIELD_SITES_V1__ ? buildings.filter(b => b.type === 'farm' && !b.dead && (b.side !== 'britain' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance(b))) : [];
    if (global.__ARSON_V1__ && global.__FIELD_ART_V1__) for (const f of global.__ARSON_V1__.black()) global.__FIELD_ART_V1__.ground(ctx, f, artView());
    global.__BURNT_LAND_V1__?.ground(ctx, burntView(), elapsed);
    if (choosing || fields.length) global.__FIELD_ART_V1__?.load(ASSETS + 'iso/field/', loadImage);
    for (const f of fields) global.__FIELD_ART_V1__.ground(ctx, f, artView());
    const forts = global.__FORTRESS_ART_V1__ && global.__FORTRESS_V1__?.forts().filter(f => found(f) || f.pieces.some(found)) || [];
    if (forts.length) global.__FORTRESS_ART_V1__.load(ASSETS + 'iso/fortress/', loadImage);
    for (const f of forts) global.__FORTRESS_ART_V1__.ground(ctx, f, artView(), innerWidth, innerHeight);
    if (global.__FIELDWORKS_V1__?.works().length) { global.__FORT_RING_ART_V1__?.load(ASSETS + 'iso/fieldworks/', loadImage); global.__FORT_RING_ART_V1__?.ground(ctx, artView(), innerWidth, innerHeight); }
    const ditch = global.__FORT_DITCH_V1__, ditchRuns = ditch?.stats().pieces ? ditch.runs().filter(r => !r.pieces[0].fortress) : [];
    if (ditchRuns.length) global.__FIELDWORKS_ART_V1__?.ditches(ctx, ditchRuns, ditch.config, artView(), innerWidth, innerHeight);
    drawCraters(); drawKit();
    if (!view.overview) global.__LIVING_GROUND_V1__?.sky(alive, global.NRTS?.reduceMotion ? 3 : t);
    st.mirrors = view.overview ? 0 : global.__WATER_MIRROR_V1__?.bridges(ctx, alive, crossings().flatMap(b => { const prop = view.props[bridgeKind(b)]; return prop ? [{ prop, y: b.y, X: sx(b.x), Y: gy(b.x, b.y), k: spriteK() * b.length / (BRIDGE_DECKS[bridgeKind(b)][0] * PPM) }] : []; }), t) || 0;
    drawRiverGlints(t);
    const sea = global.__SHIP_ART_V1__;
    if (!view.overview && z() >= .4) global.__LAKE_ART_V1__?.water(ctx, artView(), t, innerWidth, innerHeight);
    if (sea) { sea.load(ASSETS + 'iso/ships/', loadImage); if (!view.overview) sea.water(ctx, artView(), t, innerWidth, innerHeight, camera); }
    drawRainRings(t);
    const k = menK(), seen = new Set(), list = [], trackWetness = Math.max(weather()?.wetness || 0,(seasonState()?.snow || 0)*.8);
    // The faint rings in the side's colour under every man, horse and gun lie on
    // the ground under everything: gathered into one path a side, filled once.
    const rings = { france: new Path2D(), britain: new Path2D() };
    const visible = u => u.side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance(u);
    // Where the front rank of each manned trench stands (across the trench).
    const frontV = new Map(), O = global.__REGIMENT_ORDERS_V1__;
    if (O?.trenches?.().length) for (const u of units) {
      if (u.dead || u.type !== 'infantry') continue;
      const tr = O.trenchAt(u.x, u.y); if (!tr) continue;
      const v = (u.x - tr.x) * Math.cos(tr.facing) + (u.y - tr.y) * Math.sin(tr.facing);
      if (v > (frontV.get(tr.id) ?? -Infinity)) frontV.set(tr.id, v);
    }
    inHouses.clear();
    // Character of each man, and the regiments' colours (army-character-v1).
    const C = global.__ARMY_CHARACTER_V1__, companies = new Map(), bearers = new Set(); C?.begin();
    for (const u of units) {
      if (u.dead) continue;
      seen.add(u.id);
      const ux = sx(u.x); let onScreen = ux >= -80 && ux <= innerWidth + 80 && visible(u);
      if (onScreen) { const uy = gy(u.x, u.y); onScreen = uy >= -40 && uy <= innerHeight + 140; }
      const m = infoOf(u); track(u, m, t, dt, onScreen);
      if (C && u.type === 'infantry' && u.regimentId) { const c = companies.get(u.regimentId); if (c) c.push(u); else companies.set(u.regimentId, [u]); }
      // Inside a house (strongpoint-v1) only his musket shows: houseDrawable draws those.
      if (u.housePost && global.__STRONGPOINT_V1__) { (inHouses.get(u.housePost.id) || inHouses.set(u.housePost.id, []).get(u.housePost.id)).push([u, m]); continue; }
      if (u.shelteredIn) continue;      // a peasant who fled indoors (folk-in-war-v1)
      // In a sentry box (sniper-nest-v1) one sees his barrel only.
      if (u.nestUp && global.__SNIPER_NEST_V1__?.hidden(u)) { m.stand = global.__SNIPER_NEST_V1__.heightOf(u); if (onScreen) { const d = boxedDrawable(u); if (d) list.push(d); } continue; }
      if (!onScreen) {
        if (!LIGHT) wetTracks.sample(u, m, trackWetness, elapsed, false); continue;
      }
      const orders = global.__REGIMENT_ORDERS_V1__, deck = deckAt(u.x, u.y);
      const sunk = !deck && (orders?.trenchAt?.(u.x, u.y) || orders?.diggingAt?.(u.x, u.y));
      const musketeer = u.type === 'infantry' && !crewIds.has(u.id);
      if (u.routing && !m.fled) { m.fled = true; global.__BATTLE_REMAINS_V1__?.flees(u, u.x, u.y); } else if (m.fled && !u.routing) m.fled = false;
      // Musketeers in a trench being dug are at work with the spade, deeper as it grows.
      // ...also while they revet or fortify a finished one (an upgrade bought for resources).
      m.digging = sunk && (sunk.progress < 1 || sunk.upgrade) && musketeer && orders?.diggingAt?.(u.x, u.y) ? sunk : null;
      if (m.digging) st.digging++;
      if (!LIGHT) wetTracks.sample(u, m, trackWetness, elapsed, !deck && !sunk);
      if (!deck && !sunk && m.moving) ground?.tread(u, heightPx);
      // The front rank of a finished trench steps up to the parapet and leans on it.
      let wx = u.x, wy = u.y;
      if (C) { C.drift(u, m, t, dt, !!deck || !!sunk || m.stand > 1 || crewIds.has(u.id)); wx += m.ox; wy += m.oy; }
      m.parapet = null;
      // An officer on foot, while his men are quiet, walks a few paces along
      // his line, stops, and walks back (drawing only: his place is unchanged).
      const pacing = u.type === 'officer' && !mountedKey(u, NATIONS.prefix(u)) && !m.moving && !u.routing && !deck && !sunk &&
        !(u.meleeActionUntil > elapsed) && t - (view.regFire.get(u.regimentId) ?? -99) >= 6;
      m.paceK = (m.paceK || 0) + ((pacing ? 1 : 0) - (m.paceK || 0)) * (1 - Math.exp(-dt / .4));
      m.pace = null;
      if (m.paceK > .01) {
        const h = hash(u.id, 21), P = 16 + h * 8, a = 2.4, L = (1.4 + h * .8) * PPM, c = ((t + hash(u.id, 22) * P) % P);
        const ease = q => q * q * (3 - 2 * q), out = c < a, back = c >= P / 2 && c < P / 2 + a;
        const along = (c < a ? ease(c / a) : c < P / 2 ? 1 : back ? 1 - ease((c - P / 2) / a) : 0) - .5;
        const f = u.facing || 0, px = -Math.sin(f), py = Math.cos(f), o = along * L * m.paceK;
        wx += px * o; wy += py * o;
        if ((out || back) && m.paceK > .5) { m.pace = { dir: dirOf(out ? Math.atan2(py, px) : Math.atan2(-py, -px)) }; st.pacing++; }
      }
      if (sunk && sunk.progress >= 1 && !m.digging && musketeer && !m.moving && !u.routing) {
        const nx = Math.cos(sunk.facing), ny = Math.sin(sunk.facing), v = (u.x - sunk.x) * nx + (u.y - sunk.y) * ny;
        // Front rank: within half a rank of the man nearest the parapet.
        if (v > (frontV.get(sunk.id) ?? v) - 8) {
          const to = sunk.width / 2 - TRENCH_LEAN_GAP - v;
          wx += nx * to; wy += ny * to; m.parapet = sunk; st.leaning++;
        }
      }
      // The front rank stands up on the fire-step, the ranks behind down on the bed.
      // Over a bank on the near side the steep view would show him to the knees
      // from the fire-step, so he stands a little lower there: chest over the crest.
      // On a scaling ladder: on its rungs, as high as he has come.
      const rung = global.__FORT_STORM_V1__?.climbing(u); if (rung) { const k = Math.min(1, rung.up * 6); wx += (rung.x - wx) * k; wy += (rung.y - wy) * k; st.onLadder = (st.onLadder || 0) + 1; }
      const step = m.parapet ? (Math.sin(sunk.facing) > 0.3 ? FIRE_STEP_NEAR : FIRE_STEP) : TRENCH_SINK;
      const X = sx(wx), depth = sunk ? step * Math.min(1, sunk.progress) : 0;
      // Up on the walkway of a fort, or on a gun platform: a step up, not a jump.
      const inDitch = (ditchRuns.length || forts.length) && !deck && !sunk ? ditch.ditchAt(u.x, u.y) : null;
      m.stand = (m.stand || 0) + ((u.nestUp ? global.__SNIPER_NEST_V1__?.heightOf(u) || 0 : inDitch && !inDitch.fortress ? -ditch.config.depth * PPM * inDitch.construction : global.__FORT_POSTS_V1__?.heightAt(u.x, u.y) || 0) - (m.stand || 0)) * (1 - Math.exp(-dt / .12));
      if (rung && rung.l.long) { const F = global.__FORTRESS_V1__, foot = F.heightAt(rung.x, rung.y), T = 2 * (rung.l.y - rung.y), S = 2 * (rung.l.x - rung.x), top = F.heightAt(rung.x + S * 1.4, rung.y + T * 1.4); m.stand = foot + (Math.max(top, foot) - foot) * Math.min(1, rung.up * 1.15); }
      if (m.stand > 1) st.onWalls++;
      const up = deck ? deck.h * LIFT * z() : sunk ? -depth * PPM * LIFT * z() : m.stand * LIFT * z(), Y = gy(wx, wy) - up;
      const lift = (u.type === 'cavalry' ? 1.6 : u.type === 'artillery' ? 0.5 : 0.9) * LIFT * PPM * z();
      if (deck) st.onBridge++;
      // Men in a trench: with the bank on the near side (enemy to the south)
      // they are drawn before it and it hides them to the chest; otherwise they
      // are drawn after it, leaning on it. Among themselves they keep their
      // order (a tiny share of their own y). The near wall hides their legs.
      const ridge = sunk && sunk.y + Math.sin(sunk.facing) * (sunk.width / 2 + 7);
      const key = deck ? Math.max(u.y, deck.b.y + deck.b.width / 2 + 1)
        : rung ? Math.max(rung.l.over, rung.y) + .6 : sunk ? ridge + (Math.sin(sunk.facing) > 0 && !m.parapet ? -0.5 : 0.5) + (u.y - sunk.y) * 0.002 + (m.parapet ? 0.001 : 0) : u.y + (m.oy || 0);
      if (sunk) st.inTrench = (st.inTrench || 0) + 1;
      // Leaning over a bank on the near side: drawn after the bank, but cut off
      // along its crest, so chest, arms and musket hang over it.
      const crest = m.parapet && Math.sin(sunk.facing) > 0 ? view.trenchCrests.get(sunk.id) : null;
      const lip = !crest && (sunk ? view.trenchLips.get(sunk.id) : inDitch && lipLine(global.__FIELDWORKS_ART_V1__.lip(inDitch, ditch.config, artView()))), line = crest || lip;
      const rr = (u.type === 'cavalry' ? 0.95 : u.type === 'artillery' ? 1.1 : 0.42) * PPM * z(), ring = rings[u.side] || rings.britain;
      // (Down in a ditch it would lie on the grass before it.)
      if (!inDitch) ring.moveTo(X + rr, Y), ring.ellipse(X, Y, rr, rr * SQ, 0, 0, Math.PI * 2);
      list.push({ gpu: (!line || u.type !== 'worker' && glScene()) && (u.type !== 'worker' || !!view.atlases[NATIONS.look(NATIONS.prefix(u), 'w')]), y: key, unit: { x: X, y: Y - lift, wy: key, u }, draw: () => {
        // The graphics chip cuts him off along the line itself; the canvas clips.
        const chip = line && glFrame.mode === 'scene' && !glFrame.hand;
        if (chip) glFrame.scene.cut(glFrame.cut = line); else if (line) { ctx.save(); clipBelowLine(line); }
        if (u.type === 'worker' && !view.atlases[NATIONS.look(NATIONS.prefix(u), 'w')]) { drawWorker(u, m); if (line) ctx.restore(); return; }
        const [key, anim, f] = frameFor(u, m, t);
        // Until its atlas has loaded a unit is simply not drawn yet.
        const buildPose=u.type==='worker'&&!m.moving?buildingPresentation?.worker(u,t):null;
        const pose = buildPose||(!anim.startsWith('die') && !m.digging && !m.parapet && u.type !== 'artillery' ? m.motion : null);
        const dx = (pose?.dx || 0) * z(), dy = (pose?.dy || 0) * z();
        // His own build and the wear of his coat; none on the canvas path: there only his build shows.
        const own = C?.traits(u);
        if (own) { shape.scaleX = own.scaleX * (pose?.scaleX || 1); shape.scaleY = own.scaleY * (pose?.scaleY || 1); glFrame.wear = own.wear; }
        glFrame.wear += coatOf(u.id, key); if (line && !m.parapet) glFrame.wear -= .7;      // in the shade down there
        const drawn = drawSprite(view.atlases[key], anim, f, X + dx, Y + dy, k, own ? shape : pose); glFrame.wear = 0;
        if (drawn) st.sprites++;
        if (bearers.has(u.id)) C.flag(drawImage, u, X + dx, Y + dy, PPM * z() * LIFT, t);
        if(buildPose?.contact){gpu?.end();buildingPresentation.drawWork(ctx,u,buildPose,X,Y,z());}
        if(u.injuryLevel||(Number.isFinite(u.bandagedAt)&&elapsed-u.bandagedAt<45)){
          const by=Y+dy-(u.type==='cavalry'?1.9:1.1)*LIFT*PPM*z()*(pose?.scaleY || 1);
          drawBandage(X+dx,by,z());
        }
        if (chip) glFrame.scene.cut(glFrame.cut = null); else if (line) ctx.restore();
      } });
      st.drawn++;
    }
    if (C) for (const [id, men] of companies) { const reg = getRegiment(id), man = reg && !reg.destroyed && C.bearerOf(reg, men); if (man) bearers.add(man.id); }
    // Men who fell (or left the list) since the last frame.
    view.info.forEach((m, id) => {
      if (seen.has(id)) return;
      if (m.alive && !m.u.embarked && visible(m.u) && (!global.__ONLINE_MATCH_V1__?.active || m.u.dead)) addCorpse(m, t);
      view.info.delete(id);
    });
    for (const c of view.corpses) {
      const age = t - c.t0, fly = c.far && age < .6 ? 1 - age / .6 : 0, back = c.far * fly * fly;
      const X = sx(c.x - Math.cos(c.dir) * back), Y = gy(c.x, c.y - Math.sin(c.dir) * back) - Math.sin(fly * Math.PI) * c.up * LIFT * PPM * z();
      if (X < -60 || X > innerWidth + 60 || Y < -40 || Y > innerHeight + 80) continue;
      list.push({ gpu: glScene(), y: c.y - 0.5, area: [X - 90 * Math.max(0.5, z()), Y - 90 * Math.max(0.5, z()), X + 90 * Math.max(0.5, z()), Y + 50 * Math.max(0.5, z())], draw: () => {
        const down = Math.min(1, age / .62), horse = c.anim.startsWith('die_') && /c[a-z0-9]*$/.test(c.key.slice(2)); if (!fly) bloodPool(X, Y, age, hash(c.x, c.y));
        glFrame.wear = coatOf(c.id, c.key); layDown(X, Y, c.id || Math.round(c.x * 7 + c.y), c.anim, horse ? 0 : down, () => drawSprite(view.atlases[c.key], c.anim, presentation.fallFrame(c.id, age), X, Y, k)); glFrame.wear = 0;
      } });
    }
    st.corpses = view.corpses.length;
    gunTeamDrawables(list, t, k);
    medicsDrawables(list, t, k); supplyDrawables(list, t, k);
    global.__CAMPFIRES_V1__?.parts(list, elapsed, { at: (x, y) => [sx(x), gy(x, y)], k: spriteK(), now: t, draw: (alpha, image, ...a) => { const was = ctx.globalAlpha; ctx.globalAlpha = was * alpha; layScenery(image, ...a); ctx.globalAlpha = was; },
      seen: (side, x, y) => side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance({ side, x, y }) });
    ruralDrawables(list, t, k);
    wildlifeDrawables(list, t, k); wildLandDrawables(list, k);
    if (!LIGHT) looseHorseDrawables(list, t, k);
    for (const f of fields) list.push(...global.__FIELD_ART_V1__.parts(f, artView(), drawScenery));
    view.stats.fields = fields.length; view.stats.props += fields.length;
    global.__CRUMBLE_V1__?.watch(elapsed, b => b.side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance(b));
    for (const b of buildings) { const d = b.type === 'farm' ? null : buildingDrawable(b); if (d) list.push(d); }
    if (global.__CRUMBLE_V1__) { view.stats.ruins = 0; const ruins = global.__CRUMBLE_V1__.fallen(); global.__BURNT_LAND_V1__?.watch(elapsed, ruins); for (const r of ruins) { const d = ruinDrawable(r); if (d) list.push(d); } }
    if (sea) list.push(...sea.parts(artView(), t, innerWidth, innerHeight, drawScenery, drawImage, drawHeeled, drawFaint));
    for (const h of villageHouses()) { const d = houseDrawable(h); if (d) list.push(d); }
    for (const b of crossings()) { const d = bridgeDrawable(b); if (d) list.push(d); }
    if (global.__FIELDWORKS_V1__?.works().length || global.__FIELDWORKS_V1__?.mode()) {
      const art = global.__FIELDWORKS_ART_V1__, seen = [];
      art?.load(ASSETS + 'iso/fieldworks/', loadImage);
      for (const s of [...global.__FIELDWORKS_V1__.works().filter(s => s.type !== 'fieldditch' && (!s.fortress || s.slice === undefined && s.type !== 'fieldwalk')), ...(ditchRuns.length ? ditch.bridges().filter(b => !b.fortress) : []), ...global.__FIELDWORKS_V1__.corners(), ...(global.__FORT_EARTH_V1__?.corners() || []), ...(global.__FORT_POSTS_V1__?.platforms() || []).filter(p => !p.battery.fortress), ...(global.__FORT_STORM_V1__?.loads() || [])]) { const d = fieldworkDrawable(s); if (d) { list.push(d); if (s.type === 'fieldlookout' && s.complete && !s.ruin) list.push(fieldworkDrawable(lookoutFront(s))); if (s.type !== 'stormload' && s.type !== 'fieldladder' && s.type !== 'fieldfascine' && s.type !== 'earthcorner') seen.push(s); } }
      art?.shadows(ctx, seen, artView());
      for (const f of forts) list.push(...global.__FORTRESS_ART_V1__.parts(f, artView(), drawScenery, global.__FORTRESS_V1__.gate, innerWidth, innerHeight, yardHouse));
    }
    if (global.__FIELD_WALLS_V1__ && view.village) list.push(...global.__FIELD_WALLS_V1__.parts(artView(), ASSETS + 'iso/wild/', loadImage, drawScenery, innerWidth, innerHeight));
    for (const tr of trenchList()) { const d = parapetDrawable(asDug(tr)); if (d) list.push(d); list.push(...revetmentDrawables(tr)); }
    if (view.village && view.props.well && !view.dressing) view.dressing = buildDressing().concat(global.__RURAL_LIFE_V1__?.items() || []);
    const own = global.__FORT_RING_V1__, ringed = own && global.__FIELDWORKS_V1__.works().length && own.lines().some(own.yard);
    const glacis = global.__FORT_GLACIS_V1__, cleared = forts.length || ringed || glacis ? (x, y) => glacis?.bare(x, y) || forts.length && global.__FORTRESS_V1__.covers(x, y) || ringed && own.covers(x, y) : null;
    for (const it of global.__PITS_V1__?.items() || []) { const d = dressingDrawable(it); if (d) list.push(d); }
    for (const it of view.dressing || []) { const d = cleared?.(it.x, it.y) || it.site && global.__RURAL_LIFE_V1__.taken(it.site) ? null : dressingDrawable(it); if (d) list.push(d); }
    if (view.props.oak && !view.woodTrees) view.woodTrees = buildWoodTrees();
    linkWoodTrees();
    for (const tr of treesInView()) { if (cleared?.(tr.x, tr.y) || hidesBuilding(tr, tr.kind, tr.scale)) continue; const d = woodTreeDrawable(tr); if (d) list.push(d); }
    const M = global.__RALLY_MAST_V1__; M?.begin();
    if (M) for (const b of buildings) {
      if (!M.stands(b) || !visible({ side: b.side, x: b.rallyX, y: b.rallyY })) continue;
      const X = sx(b.rallyX), Y = gy(b.rallyX, b.rallyY); if (X < -160 || X > innerWidth + 160 || Y < -30 || Y > innerHeight + 260) continue;
      list.push(M.drawable(b, X, Y, PPM * z(), t, drawScenery));
    }
    for (const r of resources) {
      // Beside the screen first: the height of the ground is the dear part, and most of the map lies there.
      const X = sx(r.x); if (X < -120 || X > innerWidth + 120) continue;
      const Y = gy(r.x, r.y); if (Y < -30 || Y > innerHeight + 260) continue;
      const d = resourceDrawable(r); if (d) list.push(d);
    }
    drawRanges();
    drawSelection();
    drawOrders(t);
    ctx.fillStyle = 'rgba(58,92,190,.26)'; ctx.fill(rings.france); ctx.fillStyle = 'rgba(190,52,42,.26)'; ctx.fill(rings.britain);
    byDepth(list);
    const men = list.filter(d => d.unit), covered = new Map();
    // The men by screen cell, for the see-through test: a crown or roof looks
    // only at the men in the cells its picture covers, not at every man.
    const MEN_CELL = 96, menCells = new Map();
    for (const man of men) {
      const key = Math.floor(man.unit.x / MEN_CELL) * 65536 + Math.floor(man.unit.y / MEN_CELL);
      let c = menCells.get(key); if (!c) menCells.set(key, c = []); c.push(man);
    }
    st.seeThrough = st.fadedBuildings = 0;
    // The WebGL scene layer, when it runs: sprites to the graphics chip, hand
    // drawing through the scratch canvas, in the same painter's order.
    const S = global.__ISO_GL_SCENE_V1__, glOn = !!S?.active() && S.beginFrame(innerWidth, innerHeight, canvas.width / Math.max(1, innerWidth), performance.now());
    S?.show(glOn); view.stats.glScene = glOn;
    if (glOn) { glFrame.scene = S; glFrame.mode = 'scene'; glFrame.dpr = Math.fround(canvas.width / Math.max(1, innerWidth)); ctx = S.scratchCtx; watchScratch(ctx); }
    const drawOne = d => {
      if (!d.box) { d.draw(); return; }
      // Scenery with a soldier behind it (inside its picture) turns see-through. A building stays as it is, or it would
      // be lost among the trees: the men behind it are laid over it faintly.
      const [x0, y0, x1, y1] = d.box, ix = (x1 - x0) * 0.12, iy = (y1 - y0) * 0.08;
      let a = view.overview ? OVERVIEW_ALPHA : d.thin ? THIN_ALPHA : 1;
      let covering=false;
      if (d.cover !== false && men.length) {
        const bx0 = x0 + ix, bx1 = x1 - ix, by0 = y0 + iy, by1 = y1 - iy;
        const cx0 = Math.floor(bx0 / MEN_CELL), cx1 = Math.floor(bx1 / MEN_CELL), cy0 = Math.floor(by0 / MEN_CELL), cy1 = Math.floor(by1 / MEN_CELL);
        for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) {
          const c = menCells.get(cx * 65536 + cy); if (!c) continue;
          for (const man of c) { const p=man.unit; if (p.wy < d.y && p.x > bx0 && p.x < bx1 && p.y > by0 && p.y < by1) { covering=true; covered.set(man, d.solid || !!covered.get(man)); } }
        }
      }
      if(covering){a=Math.min(a,d.solid?1:d.held?.8:COVER_ALPHA);st.seeThrough++;if(d.solid&&a<1&&!view.overview)st.fadedBuildings++;}
      ctx.globalAlpha = a; d.draw(); ctx.globalAlpha = 1;
    };
    const drawInOrder = d => {
      if (!glOn) { if (d.gpu) gpu?.begin(ctx); else gpu?.end(); drawOne(d); return; }
      glFrame.current = d; glFrame.hand = !d.gpu;
      try { drawOne(d); } finally { glFrame.hand = false; }
      if (glFrame.dirty) glNote(d);
    };
    for (const d of list) drawInOrder(d);
    // Several faded crowns can still hide a soldier. Reuse only the covered
    // visible unit drawables in depth order, including their trench clipping.
    // This adds no textures, world scans or information from outside vision.
    st.readabilityOverlays=covered.size;
    for(const man of men)if(covered.has(man)){ctx.globalAlpha=covered.get(man)?BEHIND_ALPHA:1;if(!glOn){if(man.gpu)gpu?.begin(ctx);else gpu?.end();man.draw();}else{glFrame.current=man;glFrame.hand=!man.gpu;try{man.draw();}finally{glFrame.hand=false;}if(glFrame.dirty)glNote(man);}}
    ctx.globalAlpha=1;
    if (glOn) { if (glFrame.area) glInsert(); S.flush(); glFrame.mode = 'fx'; ctx = S.fxCtx; } else gpu?.end();
    drawCloudShadows(t);
    drawProjectiles();
    drawGrenades();
    drawStances();
    drawBreath(t, men);
    if (detailed() && !LIGHT) drawChimneySmoke(t);
    if (!view.overview && z() > .35) global.__BURNT_LAND_V1__?.smoke(burntView(), elapsed, global.__HEARTH_SMOKE_V1__?.add);
    global.__HEARTH_SMOKE_V1__?.draw(ctx, t, global.__MAP_AMBIENT_MOTION_V1__?.currentWind?.(), innerWidth, innerHeight);
    st.hearths = global.__HEARTH_SMOKE_V1__?.stats().plumes || 0;
    drawSmoke(t);
    drawHitDust(t);
    drawFallingLeaves(t);
    drawBuildingDamage(t);
    if (z() > .4) view.stats.rubble = global.__CRUMBLE_V1__?.draw(ctx, { sx, gy, zoom: z(), ppm: PPM, lift: LIFT, dust: puff('dust') }) || 0;
    global.__PITS_V1__?.draw(ctx, { sx, gy, zoom: z() }, false);
    drawFires(t);
    drawHoofDust(t);
    drawBirds(t);
    // Back to the game canvas for what lies over the scene.
    glFrame.mode = ''; ctx = mainCtx; if (glOn) S.settleFx();
    drawFog();
    // Over the fog layer: territory flags, rain and snow, the night (desktop).
    const top = topLayer.begin();
    if (choosing) global.__FIELD_ART_V1__?.choose(top, artView(), t);
    drawTerritories(top); view.stats.villages = global.__VILLAGE_SIGNS_V1__?.draw(top, { sx, gy, z: z() }) || 0;
    drawWeather(t, top);
    drawDayNight(top);
    global.__NIGHT_FIRE_V1__?.draw({ at: (x, y, up) => [sx(x), gy(x, y) - up * LIFT * PPM * z()], m: PPM * z(), now: t, seen: (side, x, y) => side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance({ side, x, y }) });
    view.stats.lamps = global.__LIT_WINDOWS_V1__?.glow(frameWidth || innerWidth, frameHeight || innerHeight, grade.layers.night) || 0;
    // What the player is laying out, over the fog too: a whole fort reaches past what his peasants see.
    const laying = global.__FIELDWORKS_V1__?.preview();
    if (laying) global.__FIELDWORKS_ART_V1__?.preview(top, laying, artView());
    const pits = global.__PITS_V1__?.draw(top, { sx, gy, zoom: z() }, true), ghost = global.__BUILD_GHOST_V1__?.draw(top, { sx, gy }, ghostArt);
    topLayer.end(!!ghost || choosing || !!laying || pits || view.stats.territories > 0 || view.stats.villages > 0 || view.stats.precipitationParticles > 0 || view.stats.nightLayer);
    drawDragBox();
    drawFacingArrow();
    SOUND?.tick(t, view.info);
    if (now - view.miniAt > 200 && typeof drawMinimap === 'function') { view.miniAt = now; try { drawMinimap(); } catch (_) {} }
  }

  // ---- hooks: the game's frame calls renderStableFrameV1(draw) when it exists ----
  let inner = global.renderStableFrameV1;
  function stableFrame(drawGame, now) {
    if (!assetState.ready) return;
    if (!view.on) { grade.hide(); global.__FALLING_WEATHER_V1__?.hide(); global.__LIT_WINDOWS_V1__?.hide(); hideFog(); sky.style.display = 'none'; topLayer.hide(); global.__ISO_GL_SCENE_V1__?.show(false); return typeof inner === 'function' ? inner(drawGame, now) : drawGame(); }
    // The game is drawn in the iso view only: the 2D renderer does not run at all
    // (its effect lists are capped where they are filled; exploring is simulation).
    if (global.__FRAME_WARP_V1__?.hold()) return;
    const t0 = performance.now();
    const oldWidth = frameWidth, oldHeight = frameHeight;
    frameWidth = innerWidth; frameHeight = innerHeight;
    try { render(now); view.stats.renderMs = Math.round((view.stats.renderMs * 0.9 + (performance.now() - t0) * 0.1) * 10) / 10; }
    finally {
      glFrame.mode = ''; glFrame.hand = false; ctx = mainCtx;
      gpu?.end(); const dpr = canvas.width / Math.max(1, frameWidth); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      frameWidth = oldWidth; frameHeight = oldHeight;
    }
    global.__FRAME_WARP_V1__?.note(SQ, placeFog, performance.now() - t0, view.stats.nightLayer);
  }
  Object.defineProperty(global, 'renderStableFrameV1', { configurable: true, get: () => stableFrame, set: v => { inner = v; } });

  // A click on a man's body (above his feet) selects him, as a click on his feet would.
  function snapToBody(wx, wy) {
    if (!view.on) return null;
    const px = sx(wx), py = gy(wx, wy), reach = Math.max(14, 26 * z());
    let best = null, bd = reach;
    for (const u of units) {
      if (u.dead) continue;
      const lift = ((u.type === 'cavalry' ? 1.6 : u.type === 'artillery' ? 0.5 : 0.9) * PPM + (deckAt(u.x, u.y)?.h || view.info.get(u.id)?.stand || 0)) * LIFT * z();
      const d = Math.hypot(sx(u.x) - px, gy(u.x, u.y) - lift - py);
      if (d < bd) { best = u; bd = d; }
    }
    return best;
  }
  // A man clicked on is chosen before the building behind him: the click lands on
  // his feet, and men by a barracks door stand within its footprint.
  function selectUnitDirect(u, add) {
    if (!add) selectedUnits.clear();
    selectedBuilding = null;
    const reg = u.regimentId && typeof getRegiment === 'function' ? getRegiment(u.regimentId) : null;
    if (reg) { regimentMembers(reg).forEach(m => selectedUnits.add(m)); currentFormation = reg.formation; }
    else if (add && selectedUnits.has(u)) selectedUnits.delete(u);
    else selectedUnits.add(u);
    actionSignature = ''; updateHud(true);
  }
  if (typeof selectPoint === 'function') {
    const baseSelectPoint = selectPoint;
    selectPoint = function selectPointIsoV1(x, y, add) {
      const u = snapToBody(x, y);
      if (u && u.side === 'france') { view.stats.unitPicks = (view.stats.unitPicks || 0) + 1; return selectUnitDirect(u, add); }
      return u ? baseSelectPoint(u.x, u.y, add) : baseSelectPoint(x, y, add);
    };
  }
  // What the pointer is on, by what is drawn there: a tree's crown or a
  // building's roof counts, not only the ground under the cursor (which lies
  // behind what stands up from it).
  function pickDrawn(list, drawableOf, px, py) {
    let best = null, bd = Infinity;
    for (const o of list) {
      if (o.dead) continue;
      const X = sx(o.x), Y = gy(o.x, o.y);
      if (X < -250 || X > innerWidth + 250 || Y < -120 || Y > innerHeight + 450) continue;
      const d = drawableOf(o); if (!d) continue;
      const r = 14 + 22 * z();
      const [x0, y0, x1, y1] = d.box || [X - r, Y - r * 1.6, X + r, Y + r * 0.4];
      const ix = (x1 - x0) * 0.15;
      if (px < x0 + ix || px > x1 - ix || py < y0 + (y1 - y0) * 0.12 || py > y1) continue;
      // Of overlapping pictures, the one in front (drawn last) is what the eye sees.
      if (-o.y < bd) { bd = -o.y; best = o; }
    }
    return best;
  }
  if (typeof resourceAt === 'function') {
    const baseResourceAt = resourceAt;
    resourceAt = function resourceAtIsoV1(wx, wy) {
      if (!view.on) return baseResourceAt(wx, wy);
      const p = isoWorldToScreen(wx, wy);
      return pickDrawn(resources.filter(r => r.amount > 0), resourceDrawable, p.x, p.y) || baseResourceAt(wx, wy);
    };
  }
  if (typeof buildingAt === 'function') {
    const baseBuildingAt = buildingAt;
    buildingAt = function buildingAtIsoV1(wx, wy, side = null) {
      if (!view.on) return baseBuildingAt(wx, wy, side);
      const p = isoWorldToScreen(wx, wy);
      return pickDrawn(buildings.filter(b => !side || b.side === side), buildingDrawable, p.x, p.y) || baseBuildingAt(wx, wy, side);
    };
  }
  // ---- weather (weather-v1): wet ground darkens and gathers puddles, and
  // whatever crosses it leaves tracks - boots, hooves, wheel ruts - that fade
  // as it dries; rain falls slanting with the wind, fog and cloud veil the
  // field. ----
  const TRACK_CAPACITY = 2600;
  const wetTracks = global.__WET_TRACKS_V1__.create({ capacity: TRACK_CAPACITY, ppm: PPM });
  const weather = () => global.__WEATHER_V1__?.state?.();
  // Small reusable vector stamps, matching the sprites' eight headings. There
  // are no image uploads or per-track canvas contexts. Hooves are open-backed
  // horseshoes, boots have a separate heel, wheels keep their paired ruts.
  const trackShapes = Array.from({ length: 8 }, (_, dir) => {
    const ca = Math.cos(dir * Math.PI / 4), sa = Math.sin(dir * Math.PI / 4);
    const polygon = (path, points, along = 0, across = 0) => {
      points.forEach(([d, e], i) => {
        d += along; e += across;
        const x = ca * d - sa * e, y = (sa * d + ca * e) * SQ;
        if (i) path.lineTo(x, y); else path.moveTo(x, y);
      }); path.closePath();
    };
    const boots = [0, 1].map(step => {
      const p = new Path2D(), across = step ? 0.14 : -0.14;
      polygon(p, [[-.04,-.085],[.14,-.085],[.20,-.04],[.20,.04],[.14,.085],[-.04,.085]], 0, across);
      polygon(p, [[-.19,-.075],[-.09,-.075],[-.09,.075],[-.19,.075]], 0, across); return p;
    });
    const hoof = new Path2D(), wheel = new Path2D();
    const shoe = [[-.10,-.10],[.06,-.12],[.14,-.06],[.16,0],[.14,.06],[.06,.12],[-.10,.10],[-.10,.045],[.04,.055],[.085,0],[.04,-.055],[-.10,-.045]];
    for (const [d,e] of [[.3,.23],[.3,-.23],[-.4,.2],[-.4,-.2]]) polygon(hoof, shoe, d, e);
    for (const e of [.75,-.75]) polygon(wheel, [[-.4,-.055],[.4,-.055],[.4,.055],[-.4,.055]], 0, e);
    return { boots, hoof, wheel };
  });
  const trackBatches = Array.from({ length: 16 }, () => ({ path: null, count: 0 }));
  const trackMatrix = new DOMMatrix(), trackOpacity = new Uint8Array(TRACK_CAPACITY);
  let trackCache = null;
  function clearTrackPaths() {
    trackCache = null;
    for (const batch of trackBatches) { batch.path = null; batch.count = 0; }
  }
  // Soaked ground: the colour of wet earth and grass, and puddles in low spots.
  // Static for a given wetness, so it is baked into the ground picture.
  function drawWetTint(g = ctx) {
    const w = weather(); if (!w) return;
    const snow=seasonState()?.snow||0,surfaceWet=w.wetness*(1-snow);
    if (surfaceWet > 0.02) {
      // Soaked earth and grass: darker, a little cooler.
      g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(150,158,170,${0.55 * surfaceWet})`; g.fillRect(0, 0, (frameWidth || innerWidth), (frameHeight || innerHeight));
      g.globalCompositeOperation = 'source-over';
      global.__LIVING_GROUND_V1__?.ruts(g, livingView(g), view.mapData?.roads, surfaceWet);
      // Puddles in low spots (a fixed scatter over the map), reflecting the sky.
      if (surfaceWet > 0.35) {
        const cell = 150, x0 = flatScreenToWorld(-60, -60), x1 = flatScreenToWorld((frameWidth || innerWidth) + 60, (frameHeight || innerHeight) + 60);
        for (let gx = Math.floor(x0.x / cell); gx <= Math.ceil(x1.x / cell); gx++) for (let gyy = Math.floor(x0.y / cell); gyy <= Math.ceil(x1.y / cell); gyy++) {
          if (hash(gx * 92821 + gyy, 7) > 0.22) continue;
          const wx = (gx + hash(gx, gyy)) * cell, wy = (gyy + hash(gyy, gx + 3)) * cell, r = (8 + hash(gx + 5, gyy) * 16) * z() * Math.min(1, (surfaceWet - 0.35) * 2.5);
          const X = sx(wx), Y = gy(wx, wy);
          const grad = g.createRadialGradient(X, Y, 0, X, Y, r);
          grad.addColorStop(0, 'rgba(112,126,138,.42)'); grad.addColorStop(0.6, 'rgba(84,92,98,.34)'); grad.addColorStop(0.85, 'rgba(58,50,40,.25)'); grad.addColorStop(1, 'rgba(58,50,40,0)');
          g.fillStyle = grad; g.beginPath(); g.ellipse(X, Y, r * 1.4, r * SQ, hash(gx, gyy + 9) * 0.6, 0, 7); g.fill();
        }
      }
    }
  }
  // What living-ground-v1 needs of the camera and the map, for the frame or the larger ground picture.
  function livingView(g = ctx) {
    const G = view.ground, season = seasonState();
    return { ctx: g, sx, sy, zoom: z(), W: frameWidth || innerWidth, H: frameHeight || innerHeight, back: flatScreenToWorld, height: heightPx, mobile: MOBILE_RENDER || LIGHT, maxLift: (view.relief?.maxM || 0) * PPM * LIFT,
      k: G?.k, pad: G?.pad, cover: G?.covers?.[0], snow: season?.snow || 0, autumn: season?.key === 'autumn' };
  }
  function drawWetGround(now) {
    const w = weather(); if (!w) return;
    const snow=seasonState()?.snow||0,wet=Math.max(w.wetness,snow*.8);
    // One bounded ring, pruned even when no new unit crosses it. The existing
    // fog is drawn later and still covers unknown ground and enemy trails.
    wetTracks.prune(elapsed, wet);
    view.stats.tracks = view.stats.trackDrawCalls = 0;
    const store = wetTracks.stats();
    if (!store.count) { clearTrackPaths(); return; }
    const life = wetTracks.lifetime(wet), scale = PPM * z();
    let opacityIndex = 0;
    wetTracks.forEach(tr => {
      const alpha = Math.min(1, (1 - (elapsed - tr.t) / life) * 1.4) * (0.5 + 0.5 * Math.max(wet, 0.3));
      trackOpacity[opacityIndex++] = Math.min(15, Math.max(0, Math.round(alpha * 15)));
    });
    const C = trackCache;
    let same = C && C.emitted === store.emitted && C.count === store.count && C.x === camera.x && C.y === camera.y &&
      C.zoom === z() && C.w === innerWidth && C.h === innerHeight && C.relief === view.relief;
    if (same) for (let i = 0; i < store.count; i++) if (trackOpacity[i] !== C.opacity[i]) { same = false; break; }
    let n = same ? C.drawn : 0;
    if (same) view.stats.trackCacheReuses = (view.stats.trackCacheReuses || 0) + 1;
    else {
      clearTrackPaths();
      let index = 0;
      trackMatrix.a = trackMatrix.d = scale;
      wetTracks.forEach(tr => {
        const bucket = trackOpacity[index++];
        const X = sx(tr.x), Y = gy(tr.x, tr.y);
        if (X < -30 || X > innerWidth + 30 || Y < -30 || Y > innerHeight + 30) return;
        const batch = trackBatches[bucket];
        if (!bucket) return;
        if (!batch.path) batch.path = new Path2D();
        trackMatrix.e = X; trackMatrix.f = Y;
        const stamp = trackShapes[tr.direction];
        batch.path.addPath(tr.kind === 'boot' ? stamp.boots[tr.step] : stamp[tr.kind], trackMatrix);
        batch.count++; n++;
      });
      trackCache = { emitted: store.emitted, count: store.count, x: camera.x, y: camera.y, zoom: z(),
        w: innerWidth, h: innerHeight, relief: view.relief, opacity: trackOpacity.slice(0, store.count), drawn: n };
      view.stats.trackCacheBuilds = (view.stats.trackCacheBuilds || 0) + 1;
    }
    ctx.fillStyle = '#38291c';
    let draws = 0;
    for (let i = 1; i < trackBatches.length; i++) {
      const batch = trackBatches[i]; if (!batch.count) continue;
      ctx.globalAlpha = i / 15 * 0.72; ctx.fill(batch.path); draws++;
    }
    ctx.globalAlpha = 1; view.stats.tracks = n; view.stats.trackDrawCalls = draws;
  }

  // How low the sun stands by day: 0 at noon, near 1 in the early morning and at the end of the afternoon.
  const lowSun = light => Math.max(0, 1 - Math.sin(Math.max(0, Math.min(1, (light.hour - 6) / 12)) * Math.PI)) * light.daylight;
  function drawDayNight(top = ctx) {
    const light = global.__DAY_NIGHT_V1__?.state();
    view.stats.dayNight = light || null; view.stats.dayNightDraws = 0; view.stats.nightLayer = false;
    // Desktop: light and shade (low sun, lit windows, lanterns, muzzle flashes).
    // The phone renderer keeps its single night-colour layer.
    // The low sun blends with the battlefield in the canvas; the night's
    // darkness and its lights lie over the fog, on the layer above it (top).
    const lighting = !MOBILE_RENDER && global.__LIGHTING_V1__;
    const lit = { sx, gy, z: z(), W: frameWidth || innerWidth, H: frameHeight || innerHeight, now: view.lastNow || performance.now() / 1000 };
    if (lighting && light && lighting.draw(ctx, light, lit, 'sun')) {
      if (light.tint) { lighting.draw(top, light, lit, 'night'); view.stats.nightLayer = true; }
      grade.set(grade.layers.night, ''); grade.set(grade.layers.moon, ''); view.stats.dayNightDraws = light.tint ? 1 : 0; return;
    }
    // Grade the battlefield, fog and weather together: one colour layer over the
    // canvas. The DOM HUD and the drag/facing feedback above it keep their brightness.
    // On a phone the sun's side of the field is a little golden and the far side a little blue, most when the sun is low.
    const gold = light && MOBILE_RENDER ? Math.round(lowSun(light) * 25) / 25 : 0, east = light?.hour < 12;
    const sun = gold > .03 ? `linear-gradient(${east ? 250 : 110}deg, rgba(255,206,128,${.17 * gold}), rgba(255,226,180,${.03 * gold}) 55%, rgba(66,88,150,${.12 * gold}))` : '';
    // Night is moonlight and dusk a golden light, and light multiplies: what is white turns silver blue or gold and the
    // dark stays dark, where a pane of colour over the field made it grey. Deeper towards the edges of the view.
    const night = light?.night || 0, warm = light?.warmth || 0, haze = warm * global.NRTS_CONFIG.dayNight.twilightOpacity * .4;
    const glow = warm > .01 ? `linear-gradient(${east ? 250 : 110}deg, rgba(255,190,104,${haze * 1.8}), rgba(255,170,90,${haze * .4}) 70%)` : '';
    grade.set(grade.layers.night, sun || glow ? grade.round([sun, glow].filter(Boolean).join(', ')) : '');
    const GOLD = [255, 222, 176], under = (...c) => `rgb(${c.map((v, n) => Math.round((255 - (255 - v) * night) * (1 - (1 - GOLD[n] / 255) * warm))).join(',')})`;
    grade.set(grade.layers.moon, night > .01 || warm > .01 ? `radial-gradient(ellipse at 50% 44%, ${under(138, 168, 250)} 20%, ${under(106, 140, 232)} 65%, ${under(70, 98, 192)})` : '');
    view.stats.dayNightDraws = light?.tint ? 1 : 0;
  }
  function drawWeather(now, g = ctx) {
    const w = weather();
    if (!w) { grade.set(grade.layers.dark, ''); grade.set(grade.layers.haze, ''); return; }
    const W = innerWidth, H = innerHeight;
    // Overcast darkening and ground haze: page layers over the canvas (see grade).
    grade.set(grade.layers.dark, w.dark > 0.01 ? grade.round(`rgba(28,34,46,${0.5 * w.dark})`) : '');
    grade.set(grade.layers.haze, w.fog > 0.01 ? grade.round(`linear-gradient(rgba(214,219,224,${0.6 * w.fog}) 0%, rgba(214,219,224,${0.4 * w.fog}) 55%, rgba(214,219,224,${0.28 * w.fog}) 100%)`) : '');
    if (w.rain > 0.02 && !LIGHT) {
      // Streaks slanting with the wind, a fixed set wrapped over the screen.
      const wind = global.__MAP_AMBIENT_MOTION_V1__?.currentWind?.() || { x: 0.4, y: 0 };
      const vx = Math.max(-1, Math.min(1, wind.x)) * 160, vy = 620, len = 16, nx = vx / Math.hypot(vx, vy), ny = vy / Math.hypot(vx, vy);
      const n = Math.round((W * H / 3600) * w.rain),snow=seasonState()?.snow||0,flakes=Math.round(n*snow),drops=n-flakes;
      g.strokeStyle = 'rgba(205,214,228,.38)'; g.lineWidth = 1; g.beginPath();
      for (let i = 0; i < drops; i++) {
        const x = ((hash(i, 1) * (W + 200) + drift.rain * (0.8 + hash(i, 2) * 0.4)) % (W + 200) + (W + 200)) % (W + 200) - 100;
        const y = ((hash(i, 3) * (H + 100) + now * vy * (0.8 + hash(i, 4) * 0.4)) % (H + 100)) - 50;
        g.moveTo(x, y); g.lineTo(x - nx * len, y - ny * len);
      }
      if(drops)g.stroke();
      if(flakes){
        g.fillStyle='rgba(244,248,252,.82)';g.beginPath();
        for(let i=0;i<flakes;i++){
          const x=((hash(i,21)*(W+100)+drift.rain*.25+Math.sin(now*.7+i)*9)%(W+100)+(W+100))%(W+100)-50;
          const y=(hash(i,23)*(H+40)+now*(45+hash(i,24)*35))%(H+40)-20,r=1+hash(i,25)*1.2;
          g.moveTo(x+r,y);g.arc(x,y,r,0,Math.PI*2);
        }g.fill();
      }
      view.stats.rainDrops = drops;view.stats.snowFlakes=flakes;view.stats.precipitationParticles=n;
    } else view.stats.rainDrops = view.stats.snowFlakes = view.stats.precipitationParticles = 0;
    if (LIGHT) global.__FALLING_WEATHER_V1__?.draw({ after: topLayer.el, rain: view.overview ? 0 : w.rain, snow: seasonState()?.snow || 0, wind: global.__MAP_AMBIENT_MOTION_V1__?.currentWind?.()?.x ?? .4, now, width: W, height: H });
  }
  // ---- trenches (regiment-orders-v1): a rounded cut in the ground whose far
  // wall shows its depth, the parapet of thrown-up earth towards the enemy,
  // earth flying while it is dug. Men in it stand down on the bed (the near
  // wall hides them below the lip); the front rank leans on the parapet ----
  // CREST_OVERHANG: how far (m, on screen) below the crest a man leaning over it still
  // shows: his forearms and musket lie on the far side of the bank.
  const DITCH_FROM = 34, DITCH_TO = 50, GABION_GAP = 1.25;
  const TRENCH_SINK = 1.1, FIRE_STEP = 0.5, FIRE_STEP_NEAR = 0.9, PARAPET_H = 0.7, TRENCH_LEAN_GAP = 3, CREST_OVERHANG = 0.12;
  // What the enemy dug or built shows only on ground one has seen.
  const found = o => o.side !== 'britain' || typeof isExploredV06 !== 'function' || isExploredV06(o.x, o.y);
  const trenchList = () => (global.__REGIMENT_ORDERS_V1__?.trenches?.() || []).filter(found);
  function trenchFrame(t) {
    const ax = Math.cos(t.facing + Math.PI / 2), ay = Math.sin(t.facing + Math.PI / 2), nx = Math.cos(t.facing), ny = Math.sin(t.facing);
    const half = t.length / 2, w = t.width / 2;
    const at = (u, v, up = 0) => { const x = t.x + ax * u + nx * v, y = t.y + ay * u + ny * v; return [sx(x), gy(x, y) - up * PPM * LIFT * z()]; };
    // Half-width of the cut along its length: straight sides, round ends.
    const across = u => { const e = Math.max(0, Math.abs(u) - (half - w)) / w; return e >= 1 ? 0 : w * Math.sqrt(1 - e * e); };
    // How far the spoil runs out: it rounds off towards the ends.
    const reach = u => .3 + .7 * Math.sqrt(Math.max(0, 1 - (u / (half + 6)) ** 2));
    return { half, w, at, across, ny, nx, reach };
  }
  // Outline of the cut (or of the bed, inset and lowered), a little uneven: dug by hand.
  function trenchOutline(t, f, inset = 0, up = 0, grow = 0) {
    const n = Math.max(12, Math.round(f.half / 5)), pts = [];
    for (let side = 1; side >= -1; side -= 2) for (let i = 0; i <= n; i++) {
      const u = (side > 0 ? -1 : 1) * f.half * Math.cos(Math.PI * i / n) * (1 + grow / f.half), wob = 1 + 0.08 * (hash(t.id * 7 + i, side + 3) - 0.5);
      pts.push(f.at(u, side * Math.max(0, f.across(u / (1 + grow / f.half)) * wob - inset + grow), up));
    }
    return pts;
  }
  function smoothFill(pts, fill) {
    // Closed curve through the midpoints, so the cut has no corners.
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = pts.length;
    ctx.beginPath(); const m0 = mid(pts[n - 1], pts[0]); ctx.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
    ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function poly(pts, fill) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
  // The line of the near lip of a cut (screen space): the men standing in it
  // are hidden below ground by its near wall.
  function lipLine(lip) {
    // The near lip is the lower envelope of the outline: for each screen x the
    // lowest point of the cut there.
    let x0 = Infinity, x1 = -Infinity;
    for (const p of lip) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
    const low = [], n = 28;
    for (let k = 0; k <= n; k++) {
      const x = x0 + (x1 - x0) * Math.min(1, Math.max(0, k / n)) + (k === 0 ? 0.01 : k === n ? -0.01 : 0);
      let y = -Infinity;
      for (let i = 0; i < lip.length; i++) {
        const a = lip[i], b = lip[(i + 1) % lip.length];
        if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue;
        y = Math.max(y, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]));
      }
      if (y > -Infinity) low.push([x, y]);
    }
    return low;
  }
  // Clip away what lies below a line running left to right across the screen
  // (only between its ends).
  function clipBelowLine(low) {
    if (low.length < 2) return;
    // Only below the lip and between its ends: beside the cut (a muzzle over
    // the bank of a trench running up the screen) nothing is cut away.
    ctx.beginPath(); ctx.moveTo(-1e4, -1e4); ctx.lineTo(-1e4, 1e4); ctx.lineTo(low[0][0], 1e4);
    for (const p of low) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(low[low.length - 1][0], 1e4); ctx.lineTo(1e4, 1e4); ctx.lineTo(1e4, -1e4); ctx.closePath(); ctx.clip();
  }
  function drawTrenchBeds(now) {
    view.trenchLips.clear(); view.trenchCrests.clear();
    for (const works of trenchList()) {
      const t = asDug(works), X = sx(t.x), Y = gy(t.x, t.y);
      if (X < -400 || X > innerWidth + 400 || Y < -200 || Y > innerHeight + 200) continue;
      const earth = global.__TRENCH_ART_V1__?.ready(ASSETS + 'iso/earth/', loadImage), f = trenchFrame(t), { half, w, at } = f, p = Math.min(1, t.progress), depth = TRENCH_SINK * p;
      const lip = trenchOutline(t, f);
      view.trenchLips.set(t.id, lipLine(lip));
      const ps = parapetShape(t, f);
      view.trenchCrests.set(t.id, ps.us.map(u => at(u, ps.lipV(u) + 7, ps.lift(u))).sort((a, b) => a[0] - b[0]).map(q => [q[0], q[1] + CREST_OVERHANG * PPM * LIFT * z()]));
      const fascines = view.props.fascine_wall && p > 0.6 && ((t.level || 1) >= 2 || t.upgrade?.to === 2 && t.upgrade.progress > 0);
      if (fascines) view.stats.fascines = (view.stats.fascines || 0) + 1;
      const pic = trenchPicture(t, 'bed', X, Y, () => around([...trenchOutline(t, f, 0, 0, 7), ...ps.us.map(u => at(u * 1.04, ps.lipV(u) + DITCH_TO))], 36), () => paintTrenchBed(t, f, ps, lip, earth, p, depth, X, Y));
      if (pic) ctx.drawImage(pic.canvas, X + pic.x, Y + pic.y, pic.w, pic.h); else paintTrenchBed(t, f, ps, lip, earth, p, depth, X, Y);
      if ((t.progress < 1 || t.upgrade) && elapsed - (t.dugAt ?? -99) < 2) {
        // Earth flying from the spades towards the parapet.
        ctx.fillStyle = 'rgba(120,96,62,.9)';
        for (let i = 0; i < 9; i++) {
          const ph = (now * 1.7 + i * 0.37) % 1, u = (hash(t.id, i) * 2 - 1) * (f.half - f.w * 0.5), [px, py] = f.at(u, f.w * (0.2 + ph), 0.5 + Math.sin(ph * Math.PI) * 0.9);
          ctx.beginPath(); ctx.arc(px, py, Math.max(1.2, 2.4 * z()) * (1 - ph * 0.5), 0, 7); ctx.fill();
        }
      }
      view.stats.trenches = (view.stats.trenches || 0) + 1;
    }
  }
  // While men dig, the work is shown to have come on by a fiftieth at a time: a picture lasts a second or so.
  const asDug = t => t.progress >= 1 && !t.upgrade ? t : { ...t, progress: t.progress < 1 ? Math.max(.02, Math.floor(t.progress * 50) / 50) : t.progress, upgrade: t.upgrade && { ...t.upgrade, progress: Math.floor(t.upgrade.progress * 50) / 50 } };
  // The picture of a trench or its bank (trench-pictures-v1); null when it must be painted by hand.
  const around = (pts, room) => { const e = room * z(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0 - e, y0 - e, x1 + e, y1 + e]; };
  function trenchPicture(t, part, X, Y, box, paint) {
    if (!global.__TRENCH_PICTURES_V1__ || !global.__TRENCH_ART_V1__?.ready(ASSETS + 'iso/earth/', loadImage)) return null;
    const scale = canvas.width / Math.max(1, innerWidth), key = [scale, t.x, t.y, t.facing, t.length, t.width, t.level || 1, t.progress, t.upgrade?.to, t.upgrade?.progress, !!view.props.fascine_wall].join();
    return global.__TRENCH_PICTURES_V1__.of(t.id + part, key, z(), X, Y, scale, box, g => { const was = ctx; ctx = g; try { paint(); } finally { ctx = was; } });
  }
  function paintTrenchBed(t, f, ps, lip, earth, p, depth, X, Y) {
    const { half, w, at } = f;
    // The ditch dug in front of the parapet (enemy side): a shallow trough,
    // its far bank catching the light.
    if (p >= 0.5) {
      const dn = ps.us.map(u => u * 1.04), inner = dn.map(u => at(u, ps.lipV(u / 1.04) + DITCH_FROM * f.reach(u / 1.04))), outer = dn.map(u => at(u, ps.lipV(u / 1.04) + DITCH_TO * f.reach(u / 1.04)));
      const [gx0, gy0] = at(0, w + DITCH_FROM), [gx1, gy1] = at(0, w + DITCH_TO), dg = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
      dg.addColorStop(0, 'rgba(58,45,29,.25)'); dg.addColorStop(0.4, 'rgba(38,29,18,.6)'); dg.addColorStop(0.75, 'rgba(58,45,29,.35)'); dg.addColorStop(1, 'rgba(120,104,70,.1)');
      ctx.globalAlpha = Math.min(1, (p - 0.5) * 2); const band = [...inner, ...outer.slice().reverse()];
      if (earth?.fill(ctx, smoothFill, band, X, Y, z())) { smoothFill(band, dg); earth.edge(ctx, outer, z(), t.id + 3, 0, p); } else smoothFill(band, dg);
      ctx.globalAlpha = 1;
    }
    // Trodden, spoil-strewn ground round the cut.
    ctx.globalAlpha = 0.5 + 0.5 * p;
    smoothFill(trenchOutline(t, f, 0, 0, 7), earth ? 'rgba(104,86,58,.3)' : 'rgba(104,86,58,.55)');
    if (earth) earth.edge(ctx, trenchOutline(t, f, 0, 0, 4), z(), t.id, .35, p); else smoothFill(trenchOutline(t, f, 0, 0, 3), 'rgba(92,74,50,.8)');
    ctx.globalAlpha = 1;
    // The cut: inside the lip the far wall runs down to the bed; the bed is
    // narrower (sloped walls) and lies the depth lower on screen.
    ctx.save(); smoothFill(lip); ctx.clip();
    const dpx = depth * PPM * LIFT * z(), ys = lip.map(q => q[1]), top = Math.min(...ys), bottom = Math.max(...ys) + dpx;
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, '#7a6242'); g.addColorStop(0.45, '#4d3c28'); g.addColorStop(1, '#2a2016');
    if (earth) earth.wall(ctx, smoothFill, lip, X, Y, z(), top, bottom, f.nx); else { ctx.fillStyle = g; ctx.fillRect(-1e4, top - 2, 2e4, bottom - top + 4); }
    // Once dug, the walls are revetted with fascines (Blender brushwood
    // bundles), darker towards the bottom.
    const tile = view.props.fascine_wall;
    // Fascines come with level 2 (bought), growing in while the men put them up.
    const lvl = t.level || 1, revet = lvl >= 2 ? 1 : t.upgrade?.to === 2 ? t.upgrade.progress : 0;
    if (tile && p > 0.6 && revet > 0) {
      if (!tile.pattern) tile.pattern = ctx.createPattern(tile.image, 'repeat');
      const k = PPM * z() / tile.pxPerM;
      tile.pattern.setTransform(new DOMMatrix([k, 0, 0, k, sx(t.x), top]));
      ctx.globalAlpha = Math.min(1, (p - 0.6) / 0.4) * revet; ctx.fillStyle = tile.pattern; ctx.fillRect(-1e4, top - 2, 2e4, bottom - top + 4);
      const sh = ctx.createLinearGradient(0, top, 0, bottom);
      sh.addColorStop(0, 'rgba(20,14,8,0)'); sh.addColorStop(1, 'rgba(20,14,8,.6)');
      ctx.fillStyle = sh; ctx.fillRect(-1e4, top - 2, 2e4, bottom - top + 4); ctx.globalAlpha = 1;
    }
    // Layers of soil showing in the far wall.
    ctx.strokeStyle = 'rgba(30,22,14,.28)'; ctx.lineWidth = Math.max(0.6, 0.8 * z());
    if (!earth) for (const k of [0.3, 0.62]) { smoothFill(trenchOutline(t, f, w * 0.12 * k, -depth * k)); ctx.stroke(); }
    if (earth) earth.bed(ctx, smoothFill, trenchOutline(t, f, w * 0.18, -depth), X, Y, z(), t.id, f.nx); else smoothFill(trenchOutline(t, f, w * 0.18, -depth), '#3b2e20');
    // The fire-step along the parapet wall: a ledge the front rank stands on.
    if (p > 0.5) {
      const n = Math.max(8, Math.round(half / 6)), us = [];
      for (let i = 0; i <= n; i++) us.push(-(half - w * 0.4) * Math.cos(Math.PI * i / n));
      const step = FIRE_STEP * p, edge = us.map(u => at(u, f.across(u) * 0.5, -step)), back = us.map(u => at(u, f.across(u) * 0.97, -step));
      const riser = us.map(u => at(u, f.across(u) * 0.5, -depth));
      smoothFill([...riser, ...edge.slice().reverse()], earth ? 'rgba(46,34,22,.55)' : '#2f2419');
      if (earth) earth.fill(ctx, smoothFill, [...edge, ...back.slice().reverse()], X, Y, z()); else smoothFill([...edge, ...back.slice().reverse()], '#6a5536');
      ctx.strokeStyle = earth ? 'rgba(160,134,92,.25)' : 'rgba(160,134,92,.6)'; ctx.lineWidth = Math.max(0.8, 1.2 * z());
      ctx.beginPath(); ctx.moveTo(edge[0][0], edge[0][1]); for (const q of edge.slice(1)) ctx.lineTo(q[0], q[1]); ctx.stroke();
    }
    // Trodden duckboard line down the middle of the bed.
    if (p >= 1 && !earth) {
      ctx.strokeStyle = 'rgba(110,86,56,.55)'; ctx.lineWidth = Math.max(1, 2.2 * z());
      ctx.beginPath(); const a0 = at(-half + w, 0, -depth), a1 = at(half - w, 0, -depth); ctx.moveTo(a0[0], a0[1]); ctx.lineTo(a1[0], a1[1]); ctx.stroke();
    }
    ctx.restore();
    // A crumbly light lip.
    if (!earth) { ctx.strokeStyle = 'rgba(168,142,100,.6)'; ctx.lineWidth = Math.max(0.8, 1.1 * z()); smoothFill(lip); ctx.stroke(); }
  }
  // Crest line of the parapet along the cut: where along it (u), how high (lift).
  function parapetShape(t, f) {
    const { half, w, across } = f, h = PARAPET_H * Math.min(1, t.progress * 1.4);
    const n = Math.max(8, Math.round(half / 6)), us = [];
    for (let i = 0; i <= n; i++) us.push(-(half + 6) * Math.cos(Math.PI * i / n));
    const lift = u => { const e = Math.min(1, Math.max(0, (half + 6 - Math.abs(u)) / (w * 1.2))); return h * e * e * (3 - 2 * e) * (0.88 + 0.22 * hash(t.id * 31 + Math.round(u), 5)); };
    const lipV = u => Math.max(across(u), 2);
    return { n, us, lift, lipV };
  }
  // Screen box round a trench with its bank and baskets.
  const trenchArea = (X, Y, half, w) => { const e = (half + w + 90) * z(); return [X - e, Y - e, X + e, Y + e]; };
  function parapetDrawable(t) {
    const X = sx(t.x), Y = gy(t.x, t.y);
    if (X < -400 || X > innerWidth + 400 || Y < -200 || Y > innerHeight + 200) return null;
    const f = trenchFrame(t), { half, w, at, across } = f, h = PARAPET_H * Math.min(1, t.progress * 1.4);
    const ridgeY = t.y + Math.sin(t.facing) * (w + 7);
    // A rounded bank of thrown-up earth: a short steep face to the trench, a
    // long gentle slope out towards the enemy that greens over at its foot,
    // tapering off round the ends of the cut.
    const paint = () => {
      const { n, us, lift, lipV } = parapetShape(t, f);
      const inner = us.map(u => at(u, lipV(u))), ridge = us.map(u => at(u, lipV(u) + 7, lift(u)));
      const outer = us.map((u, i) => at(u * 1.05, lipV(u) + (30 + 8 * hash(t.id + i, 4)) * f.reach(u)));
      const earth = global.__TRENCH_ART_V1__?.ready(ASSETS + 'iso/earth/', loadImage);
      if (earth) { earth.bank(ctx, smoothFill, { inner, ridge, outer }, at(0, w + 7, h), at(0, w + 36), X, Y, z(), t.id, Math.sin(t.facing), Math.min(1, t.progress), f.nx); return; }
      // Steep inner face, darker.
      smoothFill([...inner, ...ridge.slice().reverse()], '#4a3a27');
      const [x0, y0] = at(0, w + 7, h), [x1, y1] = at(0, w + 36), g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, '#8d7652'); g.addColorStop(0.55, '#74663f'); g.addColorStop(1, 'rgba(90,107,55,0)');
      smoothFill([...ridge, ...outer.slice().reverse()], g);
      // Rounded crest catching the light.
      ctx.strokeStyle = 'rgba(184,160,116,.6)'; ctx.lineWidth = Math.max(1, 1.6 * z()); ctx.lineCap = 'round'; ctx.beginPath();
      ctx.moveTo(ridge[1][0], ridge[1][1]);
      for (let i = 1; i < ridge.length - 2; i++) { const m = [(ridge[i][0] + ridge[i + 1][0]) / 2, (ridge[i][1] + ridge[i + 1][1]) / 2]; ctx.quadraticCurveTo(ridge[i][0], ridge[i][1], m[0], m[1]); }
      ctx.stroke();
      // Clods on the slope.
      for (let i = 0; i < n * 2; i++) {
        const u = (hash(t.id, i + 40) * 2 - 1) * half * 0.95, v = lipV(u) + 9 + hash(i, t.id + 3) * 16, [px, py] = at(u, v, lift(u) * (1 - (v - lipV(u) - 7) / 27) * 0.9);
        ctx.fillStyle = i % 3 ? 'rgba(74,58,38,.55)' : 'rgba(150,128,90,.5)';
        ctx.beginPath(); ctx.ellipse(px, py, (1.5 + hash(i, 7) * 2) * z(), (1 + hash(i, 8)) * z(), 0, 0, 7); ctx.fill();
      }
    };
    const pic = trenchPicture(t, 'bank', X, Y, () => { const { us, lift, lipV } = parapetShape(t, f); return around([...us.map(u => at(u, lipV(u))), ...us.map(u => at(u, lipV(u) + 7, lift(u))), ...us.map(u => at(u * 1.05, lipV(u) + 38))], 40); }, paint);
    return { gpu: !!pic && glScene(), y: ridgeY, area: trenchArea(X, Y, half, w), draw: pic ? () => drawImage(pic.canvas, X + pic.x, Y + pic.y, pic.w, pic.h) : paint };
  }
  // Walls and gates of a fort (fieldworks-v1), drawn by fieldworks-art-v1.
  const artView = () => ({ light: LIGHT || MOBILE_RENDER, squash: SQ, rise: (wx, wy) => heightPx(wx, wy) * LIFT, scale: ppm => PPM * z() / ppm, at: (wx, wy, up) => [sx(wx), gy(wx, wy) - up * LIFT * PPM * z()], zoom: z(), hash,
    lamp: (k, image, at) => { const was = ctx.globalAlpha; ctx.globalAlpha = was * k; layScenery(image, ...at); ctx.globalAlpha = was; } });
  // The man in a sentry box: his barrel out of the loophole on the side he faces, and a ring if he is chosen.
  function boxedDrawable(u) {
    const N = global.__SNIPER_NEST_V1__, m = N.of(u); if (!m) return null;
    const c = Math.cos(u.facing || 0), n = Math.sin(u.facing || 0), up = (N.heightOf(u) + .95 * PPM) * LIFT * z(), X = sx(m.box.x) + c * .75 * PPM * z(), Y = gy(m.box.x, m.box.y) - up + n * .75 * PPM * SQ * z(), l = .62 * PPM * z(), chosen = selectedUnits.has(u);
    // (Facing away from us the box itself hides it.)
    return { y: m.box.y + (n < -.35 ? -2 : 3), draw: () => {
      ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = '#1d1712'; ctx.lineWidth = Math.max(1.4, 1.7 * z()); ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + c * l, Y + n * l * SQ); ctx.stroke();
      if (chosen) { ctx.strokeStyle = '#f3d06a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(sx(m.box.x), gy(m.box.x, m.box.y) - up, 1.05 * PPM * z(), 1.05 * PPM * z() * SQ, 0, 0, 7); ctx.stroke(); }
      ctx.restore();
    } };
  }
  // The near parapet and the roof of a look-out come over the men on it.
  const lookoutFronts = new WeakMap();
  function lookoutFront(s) {
    let f = lookoutFronts.get(s); if (!f) lookoutFronts.set(s, f = { type: 'lookoutfront', id: s.id, x: s.x, y: s.y, angle: 0, length: s.length, side: s.side, over: s.y + 2.5, complete: true });
    return f;
  }
  function fieldworkDrawable(s) {
    const X = sx(s.x), Y = gy(s.x, s.y), art = global.__FIELDWORKS_ART_V1__;
    if (!art || X < -60 || X > innerWidth + 60 || Y < -60 || Y > innerHeight + 100) return null;
    if (s.side === 'britain' && typeof isVisibleToFrance === 'function' && !isVisibleToFrance(s)) return null;
    // The smoke of a wall tower's volley, from its parapet.
    if (s.type === 'forttower' && s.firedAt) towerSmoke({ ...s, w: s.length, h: s.length }, null, 3.4 / 6.3 * PPM * z() / SPRITE_PPM);
    // A deck lies under everyone who stands on it.
    const key = s.depth ? s.y - (Math.abs(Math.cos(s.angle)) * s.depth + Math.abs(Math.sin(s.angle)) * s.length) / 2 + 1 : s.over ?? s.y + (s.type === 'forttower' ? s.length * 0.45 : 0);      // a wall ends inside its tower: what lies within the round of it goes behind
    return { gpu: true, y: key, draw: () => { if (art.draw(drawScenery, s, artView()) && s.type !== 'pier' && s.type !== 'platform' && s.type !== 'ditchbridge' && s.type !== 'lookoutfront') view.stats.fieldworks++; } };
  }
  // Gabions (wicker baskets of earth) in a row along the inside of the
  // parapet, gaps between them for the muskets; on a parapet running across
  // the screen a course of sandbags along its crest. Drawn after the leaning
  // front rank when the bank is on the camera side (they stand in front of
  // the men), before them otherwise.
  function revetmentDrawables(t) {
    const gab = view.props.gabion, bags = view.props.sandbags;
    // Gabions and sandbags come with level 3, set up one by one while the men build.
    const build = (t.level || 1) >= 3 ? 1 : t.upgrade?.to === 3 ? t.upgrade.progress : 0;
    if (!gab || t.progress < 1 || build <= 0) return [];
    const X = sx(t.x), Y = gy(t.x, t.y);
    if (X < -400 || X > innerWidth + 400 || Y < -200 || Y > innerHeight + 200) return [];
    const f = trenchFrame(t), { half, w, at } = f, { lift, lipV } = parapetShape(t, f);
    const near = Math.sin(t.facing) > 0, ridge = t.y + Math.sin(t.facing) * (w + 7);
    const step = GABION_GAP * PPM, n = Math.max(1, Math.floor((2 * half - w * 1.2) / step));
    const k = spriteK(), out = [];
    out.push({ gpu: glScene(), y: ridge + (near ? 1 : 0.2), area: trenchArea(X, Y, half, w), draw: () => {
      // Back to front on screen, so nearer baskets overlap farther ones.
      const spots = [];
      for (let i = 0; i <= n; i++) {
        if (build < 1 && hash(t.id * 7 + i, 9) > build) continue;
        const u = -n * step / 2 + i * step + (hash(t.id * 13 + i, 2) - 0.5) * 3;
        spots.push(at(u, lipV(u) + 3, Math.min(lift(u), 0.12)));
      }
      spots.sort((a, b) => a[1] - b[1]);
      const baskets = () => { for (const [x, y] of spots) drawImage(gab.image, x - gab.pivot.x * k, y - gab.pivot.y * k, gab.w * k, gab.h * k); };
      // Sandbags lie along X in their picture: only on a parapet running across
      // the screen; on the crest, so behind the baskets when the bank is far.
      const sacks = () => {
        if (!bags || build < 1 || Math.abs(Math.sin(t.facing)) <= 0.82) return;
        const bs = 1.7 * PPM, m = Math.max(1, Math.floor((2 * half - w * 1.6) / bs));
        for (let i = 0; i <= m; i++) {
          const u = -m * bs / 2 + i * bs, [x, y] = at(u, lipV(u) + 8, lift(u) * 0.95);
          drawImage(bags.image, x - bags.pivot.x * k * 0.8, y - bags.pivot.y * k * 0.8, bags.w * k * 0.8, bags.h * k * 0.8);
        }
      };
      if (near) { baskets(); sacks(); } else { sacks(); baskets(); }
      view.stats.gabions = (view.stats.gabions || 0) + spots.length;
    } });
    return out;
  }
  // A small shield before the bar of a regiment in the defensive stance: outlined
  // while it braces, filled once braced (regiment-orders-v1).
  function stanceShield(X, Y, s, side, braced) {
    ctx.beginPath(); ctx.moveTo(X - s, Y - s); ctx.lineTo(X + s, Y - s); ctx.lineTo(X + s, Y);
    ctx.quadraticCurveTo(X + s, Y + s * 0.9, X, Y + s * 1.4); ctx.quadraticCurveTo(X - s, Y + s * 0.9, X - s, Y); ctx.closePath();
    ctx.fillStyle = side === 'france' ? (braced ? '#3f61b5' : 'rgba(20,27,45,.8)') : (braced ? '#b8342a' : 'rgba(45,20,20,.8)');
    ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = '#e8cf95'; ctx.stroke();
    view.stats.stances = (view.stats.stances || 0) + 1;
  }
  // Morale over every regiment in sight (battle-depth-v1): a bar from green to
  // red, a red "!" when it wavers, a white flag when most of it runs; a small
  // drum and sword show the drummer and officer who hold it together.
  function drawMorale() {
    takenBoxes.length = 0; const D = global.__BATTLE_DEPTH_V1__; if (!D) return;
    let n = 0; const words = [], R = global.__REGIMENT_ORDERS_V1__;
    for (const reg of regiments) {
      if (reg.destroyed) continue;
      const m = regimentMembers(reg).filter(u => !u.dead); if (!m.length) continue;
      if (reg.side === 'britain' && typeof isVisibleToFrance === 'function' && !m.some(u => isVisibleToFrance(u))) continue;
      const info = D.regimentMorale(reg); if (!info) continue;
      const c = centroid(m), X = sx(c.x), Y = gy(c.x, c.y) - 2.4 * LIFT * PPM * z() - 14;
      if (X < -60 || X > innerWidth + 60 || Y < -40 || Y > innerHeight + 40) continue;
      const w = 34 + 6 * Math.min(2, z()), h = 6, f = Math.max(0, Math.min(1, info.morale / 100));
      // A steady regiment nobody is looking at keeps its bar in the background.
      ctx.globalAlpha = info.morale >= 80 && !(info.routing > 0) && !info.wavering && !m.some(u => selectedUnits.has(u)) ? .62 : 1;
      marks.plaque(ctx, X, Y, w, h, f, reg.side); takenBoxes.push([X - w / 2 - (reg.defend ? 30 : 6), Y - 4, X + w / 2 + 18, Y + h + 6]);
      if (reg.defend) stanceShield(X - w / 2 - 19 - (reg.rank ? 11 : 0), Y + h / 2 - 1, 5.5, reg.side, R?.isBraced(reg));
      ctx.font = '600 13px "NRTS Icons",Georgia,serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      if (info.routing >= 0.5) { ctx.fillStyle = '#fff'; ctx.fillText('🏳', X, Y - 2); }
      else if (info.wavering) { ctx.fillStyle = (Math.floor(performance.now() / 350) % 2) ? '#ff5a45' : '#ffd0c8'; ctx.font = '700 14px Georgia,serif'; ctx.fillText('!', X, Y - 1); }
      const cohesionLabel = global.__BATTLE_COHESION_V1__?.label(reg);
      if (cohesionLabel) {
        words.push([cohesionLabel, X, Y - 15, reg.cohesionPhase === 'ready' ? '#b8e4a7' : '#ffe0a1']);
        ctx.fillStyle = 'rgba(15,13,10,.75)';ctx.fillRect(X - w / 2, Y + h + 3, w, 3);
        ctx.fillStyle = '#d7ad64';ctx.fillRect(X - w / 2, Y + h + 3, w * Math.max(0,Math.min(1,(reg.cohesion ?? 100)/100)), 3);
      }
      // What is left in the pouches, once it runs low (army-supply-v1): a brass strip under the bar.
      if (reg.side === 'france' && reg.supply < 0.6) {
        const top = Y + h + (cohesionLabel ? 7 : 3), low = reg.supply < 0.25;
        ctx.fillStyle = 'rgba(15,13,10,.75)'; ctx.fillRect(X - w / 2 - 1, top - 1, w + 2, 5);
        ctx.fillStyle = low ? '#e2553d' : '#e0a93c'; ctx.fillRect(X - w / 2, top, w * Math.max(0.04, reg.supply), 3);
        if (low) { ctx.font = '600 11px "Palatino Linotype",Palatino,Georgia,serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.strokeStyle = 'rgba(15,13,10,.8)'; ctx.lineWidth = 3;
          const text = reg.supply < 0.04 ? 'munitie op' : 'weinig munitie'; ctx.strokeText(text, X, top + 5); ctx.fillStyle = '#ffd9a0'; ctx.fillText(text, X, top + 5); }
      }
      // Promotions won in battle (regiment-experience): a gilt chevron for each.
      const rank = Math.min(3, reg.rank || 0);
      if (rank) { ctx.lineJoin = 'miter'; for (const [w2, colour] of [[4.5, 'rgba(20,16,10,.85)'], [2, '#f0c65a']]) { ctx.lineWidth = w2; ctx.strokeStyle = colour; ctx.beginPath();
        for (let i = 0; i < rank; i++) { const cx = X - w / 2 - 10, cy = Y + h - 1 - i * 5; ctx.moveTo(cx - 5, cy + 1); ctx.lineTo(cx, cy - 3); ctx.lineTo(cx + 5, cy + 1); } ctx.stroke(); } }
      ctx.font = '11px "NRTS Icons",Georgia,serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      ctx.fillText((info.officer ? '⚔' : '') + (info.drummer ? '🥁' : ''), X + w / 2 + 4, Y + h / 2);
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
      n++;
    }
    writeWords(words); view.stats.moraleBars = n;
  }
  // What a regiment is doing, over its bar. In the thick of a fight the bars lie close together:
  // a word moves up until it stands clear of the others, edged so that it reads over smoke too.
  function writeWords(words) {
    if (!words.length) return;
    ctx.save(); ctx.globalAlpha = 1; ctx.font = '600 11px "Palatino Linotype",Palatino,Georgia,serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(20,16,10,.8)';
    for (const [text, X, Y, colour] of words.sort((a, b) => b[2] - a[2])) {
      const half = ctx.measureText(text).width / 2 + 3; let y = Y;
      for (let i = 0; i < 5 && taken(X - half, y - 12, X + half, y); i++) y -= 13;
      takenBoxes.push([X - half, y - 12, X + half, y]); ctx.strokeText(text, X, y); ctx.fillStyle = colour; ctx.fillText(text, X, y);
    }
    ctx.restore();
  }
  function drawStances() { drawMorale(); }

  // ---- switching ----
  // The 2D game's own layers; overlays drawn on top of any view (data-overlay) stay.
  const otherLayers = () => [...document.querySelectorAll('canvas')].filter(c => c !== canvas && c.id !== 'minimap' && !c.dataset.overlay);
  // The iso view is the game's only view: on for good, the 2D layers hidden
  // (there is no switch back to the 2D map).
  function setOn(on) {
    view.on = on;
    screenToWorld = on ? isoScreenToWorld : topDown.s2w;
    worldToScreen = on ? isoWorldToScreen : topDown.w2s;
    for (const c of otherLayers()) c.style.visibility = on ? 'hidden' : '';
  }
  // Overzicht: decoration dimmed and the small village detail hidden, for a clear view of the battle.
  const overview = document.createElement('button');
  overview.id = 'isoOverviewToggle'; overview.type = 'button';
  overview.style.cssText = 'position:fixed;z-index:40;top:58px;right:10px;padding:6px 10px;border-radius:8px;border:1px solid rgba(244,216,109,.55);' +
    'background:rgba(16,20,17,.86);color:#f5f1e8;font:650 13px system-ui,sans-serif;cursor:pointer';
  const setOverview = on => { view.overview = on; overview.textContent = on ? '👁 Overzicht: aan' : '👁 Overzicht: uit';
    overview.setAttribute('aria-pressed', String(on)); };
  overview.addEventListener('click', () => setOverview(!view.overview));
  document.body.appendChild(overview);
  // The phone menu opens Nieuwe slag at the top right: keep it tappable.
  const overviewStyle = document.createElement('style');
  overviewStyle.textContent = '@media (pointer:coarse),(max-width:860px){body.mobile-menu-open #isoOverviewToggle{right:auto!important;left:10px}}';
  document.head.appendChild(overviewStyle);
  setOverview(false);
  // Other layers may be created after this file runs: hide them as they appear.
  new MutationObserver(() => { if (view.on) for (const c of otherLayers()) c.style.visibility = 'hidden'; })
    .observe(document.body, { childList: true, subtree: true });
  setOn(true);
  loadAll();
  // By load, every legacy reset and the responsive HUD have finished booting.
  if (document.readyState === 'complete') frameStartingForce();
  else global.addEventListener('load', frameStartingForce, { once: true });
  global.NRTS?.events?.on?.('game:reset', () => {
    // Unit ids restart at one; no animation, corpse or shot may refer to the
    // previous battle. Keep the loaded artwork and static terrain caches.
    global.__GUN_TEAM_V1__?.reset(); global.__HOOF_CLODS_V1__?.reset(); for (const map of [view.info, view.regFire, view.gunFire, view.towerFired, view.trenchLips, view.trenchCrests]) map.clear();
    global.__BATTLE_REMAINS_V1__?.reset();
    view.corpses.length = view.smoke.length = view.impacts.length = 0;
    groundDetail.reset(); detailRelief = null;
    wetTracks.reset(); clearTrackPaths(); global.__SEASONAL_PROPS_V1__?.reset(); view.stats.tracks = view.stats.rainDrops = view.stats.trackDrawCalls = 0;
    view.attack = view.lastCam = null;
    fogGeometry.seen = fogGeometry.sight = null;
    view.lastNow = view.fogAt = 0; view.fogWin = view.fogMaskWin = view.fogWork = null; groundBake = groundNext = null;
    view.stats.corpses = view.stats.smoke = view.stats.hitDust = view.stats.hitDustDraws = view.stats.groundDetailDraws = 0;
    queueMicrotask(frameStartingForce);
  });

  global.__ISO_VIEW_V1__ = Object.freeze({
    version: 'iso-view-v1', optIn: 'view=iso',
    isOn: () => view.on, setOn, setOverview, atlasKeys: () => Object.keys(view.atlases), lookOf,
    // For tests: a figure as its sheet has it, and as it lies among the sharp ones (null until they are in).
    sharpFigure: (key, anim, f) => { const q = view.atlases[key]?.byAnim.get(anim); if (!q?.close) return null; const s = q.plan.at[anim], b = s.b, fr = q.sheet.frames[s.names[f]].frame;
      return { image: q.close, full: q.fullSrc, scale: CLOSE, mb: bytesOf(q) / 2 ** 20, wholeMB: q.sheet.meta.size.w * q.sheet.meta.size.h * 4 / 2 ** 20, at: [s.x + f * s.step, s.y, b[2] * CLOSE, b[3] * CLOSE], from: [fr.x + b[0], fr.y + b[1], b[2], b[3]], cell: fr }; },
    // The colour grading layers over the canvas (CSS backgrounds; '' when off).
    grade: () => grade.state(),
    animsOf: key => [...(view.atlases[key]?.byAnim.keys() || [])],
    // The sprite a unit is drawn with now ([atlas, anim, frame]), and the kinds of tree and bush on the map.
    frameOf: id => { const u = units.find(q => q.id === id), m = view.info.get(id); return u && m ? frameFor(u, m, performance.now() / 1000) : null; },
    corpses: () => view.corpses.map(c => ({ id: c.id, key: c.key, anim: c.anim })),
    presentationOf: id => { const p = view.info.get(id)?.motion; return p ? { ...p } : null; },
    // The plants shown within so far of a place, and none of them behind it.
    plants: (x, y, w, h) => (view.woodTrees || []).filter(tr => Math.abs(tr.x - x) < w && tr.y > y - 20 && tr.y < y + h && !hidesBuilding(tr, tr.kind, tr.scale)).length,
    plantKinds: () => (view.woodTrees || []).reduce((n, tr) => (n[tr.kind] = (n[tr.kind] || 0) + 1, n), {}),
    sound: () => SOUND,
    mapSources: () => ({ data: view.mapData, ground: view.ground }),
    hasProp: name => !!view.props[name],
    prop: kind => view.props[kind],
    stats: () => ({ ...view.stats, assets: { ...assetState }, sceneryCache: global.__STATIC_SPRITE_CACHE_V1__?.stats(), gpu: global.__ISO_GPU_V1__?.stats(), on: view.on, atlases: Object.keys(view.atlases).length, props: Object.keys(view.props).length,
      tiles: view.tiles.size, info: view.info.size, woodTrees: view.woodTrees ? view.woodTrees.length : 0,
      wetTracks: wetTracks.stats(), groundDetail:groundDetail.stats(), seasonalProps: global.__SEASONAL_PROPS_V1__?.stats(), buildingPresentation:buildingPresentation?.stats(),
      fogGeometryPoints: (fogGeometry.seen?.cells.size || 0) + (fogGeometry.sight?.points.length || 0) / 3,
      sharpSheets: sharp.parts.size, sharpMB: Math.round(sharp.bytes / 2 ** 20), sharpBudgetMB: SHARP_BUDGET / 2 ** 20, sharpLoading: sharp.loading,
      workerSprites: NP.every(p => view.atlases[NATIONS.look(p, 'w')]), digSprites: !!view.atlases['fr:dig'] && !!view.atlases['br:dig'], labAudio: !!SOUND, overview: !!view.overview, detailed: detailed(), villageKinds: view.village ? Object.keys(view.village.kinds).length : 0,
      relief: view.relief ? view.relief.maxM : 0, heightSight: !!view.heightSight, villageHouses: villageHouses().length, openMap: global.__OPEN_MAP_V1__?.after || null, dressingItems: view.dressing ? view.dressing.length : 0, ppm: PPM, zoom: camera.zoom, missingNames: [...view.missingNames] }),
    tracks: () => wetTracks.snapshot(),
    atmosphere: () => ({ smoke:view.smoke.map(s=>({...s,...atmosphere.smokeProfile(s,performance.now()/1000)})), hits:view.impacts.map(p=>({...p})) }),
    screenOf: (wx, wy) => ({ x: sx(wx), y: gy(wx, wy) }),
    // Door direction of each village house against its gate on the road (for tests).
    doorCheck: () => villageHouses().filter(h => Number.isFinite(h.accessX)).map(h => {
      const psi = headingOf(h, view.village ? view.village.headings : 16) * 2 * Math.PI / (view.village ? view.village.headings : 16);
      const fx = Math.sin(psi), fy = Math.cos(psi), gx = h.accessX - h.x, gy = h.accessY - h.y, l = Math.hypot(gx, gy) || 1;
      return (fx * gx + fy * gy) / l;
    }),
    bodyOf: u => ({ x: sx(u.x), y: gy(u.x, u.y) - ((u.type === 'cavalry' ? 1.6 : 0.9) * PPM + (deckAt(u.x, u.y)?.h || 0)) * LIFT * z() }),
    deckAt
  });
})(window);
