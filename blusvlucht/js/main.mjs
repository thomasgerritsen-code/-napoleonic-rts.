// Blusvlucht: the page. Menu, loop and camera; the rules live in game.mjs.
import * as THREE from '../vendor/three.module.min.mjs';
import { createWorld, clamp } from './world.mjs';
import { loadArt } from './assets.mjs';
import { createGame, MISSIONS } from './game.mjs';
import { createBot } from './bot.mjs';
import { createScene, SUN, HAZE } from './scene.mjs';
import { createPost } from './post.mjs';
import { chooseLook } from './quality.mjs';
import { createPlaneModel } from './plane-model.mjs';
import { createEffects } from './effects.mjs';
import { createHud, num } from './hud.mjs';
import { createInput } from './input.mjs';
import { createAudio } from './audio.mjs';

const $ = id => document.getElementById(id), store = 'blusvlucht';
const saved = (() => { try { return JSON.parse(localStorage.getItem(store)) || {}; } catch { return {}; } })();
const settings = { assist: true, invert: false, mouse: false, sens: 1, sound: true, look: 'auto', ...saved.settings }, best = saved.best || {};
const save = () => { try { localStorage.setItem(store, JSON.stringify({ settings, best })); } catch { /* private window */ } };
const touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: settings.look === 'laag' && !touch, powerPreference: 'high-performance' }); }
catch { $('loading').textContent = 'Dit apparaat kan geen 3D (WebGL) tonen.'; throw new Error('WebGL is not available'); }
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.8;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let ratio = Math.min(devicePixelRatio || 1, touch ? 1.5 : 2);

const world = createWorld(), look3d = chooseLook(settings.look, renderer, touch);
const art = loadArt(p => { $('loading').textContent = `Het eiland wordt opgebouwd… ${Math.round(p * 100)}%`; }, look3d.fine);
const view = createScene(world, art.tex, { ...look3d, models: look3d.fine ? (await import('../assets/trees-fine.mjs')).default : undefined });
const { scene, sun } = view;
sun.castShadow = true; sun.shadow.mapSize.set(look3d.shadow, look3d.shadow); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 2600 });
let post = look3d.post ? createPost(renderer, SUN, HAZE, view.shared.uTint, { samples: look3d.samples }) : null, mirrored = look3d.mirror;
const model = createPlaneModel(art.tex, post ? 0.74 : 1, view.shared.uTint); scene.add(model.root);
const fx = createEffects(scene, view.time, art.tex, { tint: view.shared.uTint, ...look3d.effects, glow: post ? 1.7 : 1 });
const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 30000);
const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide, fog: false }));
ring.renderOrder = 8; scene.add(ring);

for (const [id, m] of Object.entries(MISSIONS)) {
  const b = document.createElement('button'), part = (tag, t = '') => Object.assign(document.createElement(tag), { textContent: t }), stars = part('small'); stars.className = 'best';
  b.id = `go-${id}`; b.dataset.mission = id; b.append(part('b', m.name), part('span', m.brief), stars); $('missions').append(b);
}
const hud = createHud(world), audio = createAudio(settings);
let envPower = 0; let game, bot = null, mode = 'menu', cam = 'chase', look = { x: 0, y: 0 }, chosen = 'oefening', orbit = 0, snap = true, lateral = 0;
const dir = new THREE.Vector3(0, 0, -1), eye = new THREE.Vector3(), aimAt = new THREE.Vector3(), up = new THREE.Vector3(), shake = { v: 0 };

const input = createInput(settings, { playing: () => mode === 'play' || mode === 'pause', run });
function run(name) {
  if (name === 'pause') { if (mode === 'play') show('pause'); else if (mode === 'pause') show('play'); return true; }
  if (name === 'sound') { settings.sound = !settings.sound; sync(); return true; }
  if (mode !== 'play') return false;
  if (name === 'camera') { cam = { chase: 'cockpit', cockpit: 'top', top: 'chase' }[cam]; snap = true; }
  if (name === 'flaps' && !settings.assist) { const s = game.plane; s.flapsWanted = s.flapsWanted ? 0 : 1; hud.note(s.flapsWanted ? 'Kleppen uit.' : 'Kleppen in.', 1.5); }
  if (name === 'finish') { if (game.fireOutAt === null) return false; game.finish(); }
  return true;
}
function load(id, demo) {
  game = createGame(id, { world, seed: demo ? 11 : 1 + Math.floor(Math.random() * 1e6) });
  bot = demo ? createBot(game) : null; fx.clear(); fx.setWind(game.mission.wind); mood(game.mission.sky); input.reset(game.plane.throttle || (game.mission.air ? 0.45 : 0));
  cam = 'chase'; look = { x: 0, y: 0 }; snap = true;
}
function show(next) {
  mode = next; document.body.dataset.mode = next;
  $('menu').hidden = next !== 'menu'; $('hud').hidden = next === 'menu' || next === 'over'; $('pause').hidden = next !== 'pause'; $('over').hidden = next !== 'over';
  audio.level(next === 'menu' || next === 'pause'); resize();
  if (next === 'pause') $('resume').focus();
}
// Day, dusk, night or storm: the same island in another light.
function mood(name) {
  const m = view.setMood(name); scene.environmentIntensity = envPower * m.env; renderer.toneMappingExposure = 0.8 * m.exposure;
  if (post) post.film.uExposure.value = 0.62 * m.exposure;
}
function start(id) { chosen = id; audio.unlock(); load(id, false); show('play'); document.activeElement?.blur(); }
function menu() { load('oefening', true); show('menu'); stars(); }

function stars() {
  for (const b of document.querySelectorAll('[data-mission]')) {
    const r = best[b.dataset.mission], e = b.querySelector('.best');
    e.textContent = r ? `${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)} ${num(r.score)}` : 'Nog niet gevlogen';
  }
}
function sync() {
  for (const e of document.querySelectorAll('[data-set]')) e.checked = settings[e.dataset.set];
  $('look').value = settings.look;
  for (const e of document.querySelectorAll('[data-sens]')) e.value = settings.sens;
  document.body.classList.toggle('mouse', settings.mouse); $('flapBtn').hidden = settings.assist;
  audio.level(mode === 'menu' || mode === 'pause'); save();
}
for (const e of document.querySelectorAll('[data-set]')) e.addEventListener('change', () => { settings[e.dataset.set] = e.checked; sync(); });
for (const e of document.querySelectorAll('[data-sens]')) e.addEventListener('input', () => { settings.sens = +e.value; sync(); });
// Another look needs other pictures, so the page starts afresh.
$('look').addEventListener('change', e => { settings.look = e.target.value; save(); location.reload(); });
for (const b of document.querySelectorAll('[data-mission]')) b.addEventListener('click', () => start(b.dataset.mission));
$('resume').addEventListener('click', () => show('play')); $('restart').addEventListener('click', () => start(chosen)); $('again').addEventListener('click', () => start(chosen));
for (const id of ['toMenu', 'toMenu2']) $(id).addEventListener('click', menu);
$('pauseBtn').addEventListener('click', () => run('pause')); $('flapBtn').addEventListener('click', () => run('flaps')); $('camBtn').addEventListener('click', () => run('camera')); $('finishBtn').addEventListener('click', () => run('finish'));
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') show('pause'); });
// Drag the view to look around (with the right button when the mouse steers).
$('view').addEventListener('contextmenu', e => e.preventDefault());
let drag = null;
$('view').addEventListener('pointerdown', e => { if (mode === 'play' && (!settings.mouse || e.button === 2 || e.pointerType !== 'mouse')) { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; $('view').setPointerCapture(e.pointerId); } });
$('view').addEventListener('pointermove', e => { if (drag?.id === e.pointerId) { look.x = clamp(look.x - (e.clientX - drag.x) * 0.005, -3.1, 3.1); look.y = clamp(look.y + (e.clientY - drag.y) * 0.004, -0.5, 1.1); drag.x = e.clientX; drag.y = e.clientY; } });
for (const t of ['pointerup', 'pointercancel']) $('view').addEventListener(t, () => { drag = null; });

const ENDS = { uit: 'Brand meester', geland: 'Brand meester en veilig geland', planes: 'Alle toestellen verloren', dorp: 'Het dorp is verloren', tijd: 'De tijd is om', bos: 'Het bos is verloren' };
function finished() {
  const r = game.result, old = best[game.id];
  const record = r.won && (!old || r.score > old.score);
  if (record) { best[game.id] = { stars: Math.max(r.stars, old?.stars || 0), score: r.score }; save(); }
  $('overTitle').textContent = ENDS[r.why]; $('overStars').textContent = r.won ? '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : '';
  $('overStars').setAttribute('aria-label', `${r.stars} van 3 sterren`);
  $('overScore').textContent = r.won ? `${num(r.score)} punten${record ? ', je beste vlucht' : ''}` : 'Probeer het nog eens: schep water en blus van de rand naar binnen.';
  const row = [['Bos gered', `${(100 - r.lostShare * 100).toFixed(1).replace('.', ',')}%`], ['Huizen gered', `${r.houses - r.lostHouses} van ${r.houses}`], ['Water op het vuur', `${Math.round(r.aim * 100)}%`], ['Tijd', `${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`]];
  $('overRows').replaceChildren(...row.flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; }));
  show('over'); $('again').focus();
}

function events() {
  for (const e of game.events.splice(0)) {
    if (mode === 'play') audio.event(e);
    if (e.type === 'land') fx.splash(e);
    if (e.type === 'crash') { fx.crash(game.plane); shake.v = 1; }
    if (e.type === 'respawn') { snap = true; input.ctl.throttle = game.plane.throttle; look = { x: 0, y: 0 }; }
    if (e.type === 'full') hud.note('Tank vol: 6.000 liter. Trek op.');
    if (e.type === 'new') hud.note('Nieuwe brand gemeld! Kijk op de kaart.', 5);
    if (e.type === 'closed') hud.note('Dit meer is gesloten. Schep op zee.');
    if (e.type === 'house') hud.note('Een huis is afgebrand. Bescherm het dorp.');
    if (e.type === 'over' && mode === 'play') setTimeout(() => { if (game.result && mode === 'play') finished(); }, game.result.won ? 500 : 1200);
  }
}

function moveCamera(dt) {
  const s = game.plane, P = eye.set(...s.p).clone(), q = new THREE.Quaternion(...s.q), nose = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const k = snap ? 1 : 1 - Math.exp(-dt * 3.2);
  if (!s.crashed) { // Follow the flight path more than the nose, so you see the plane pitch and slip.
    const fast = Math.hypot(...s.v), want = fast > 15 ? new THREE.Vector3(...s.v).divideScalar(fast).lerp(nose, 0.35) : nose.clone(); want.y *= 0.8; dir.lerp(want, k).normalize(); lateral += (s.bank - lateral) * k; }
  up.set(0, 1, 0); const wide = innerWidth < innerHeight;
  if (mode === 'menu') {
    orbit += dt * 0.07; const a = Math.atan2(dir.x, -dir.z) + 2.6 + Math.sin(orbit) * 0.7, r = wide ? 40 : 34;
    camera.position.set(P.x + Math.sin(a) * r, P.y + 7 + Math.sin(orbit * 1.7) * 5, P.z - Math.cos(a) * r); aimAt.copy(P);
  } else if (cam === 'cockpit' && !s.crashed) {
    camera.position.copy(new THREE.Vector3(0, 1.35, -7.1).applyQuaternion(q).add(P)); up.set(0, 1, 0).applyQuaternion(q);
    aimAt.copy(new THREE.Vector3(-Math.sin(look.x), -0.06 - look.y * 0.6, -Math.cos(look.x)).applyQuaternion(q).add(camera.position));
  } else if (cam === 'top' && !s.crashed) {
    const flat = new THREE.Vector3(dir.x, 0, dir.z).normalize();
    camera.position.copy(P).addScaledVector(flat, -14); camera.position.y += 62; aimAt.copy(P).addScaledVector(flat, 32); aimAt.y -= 20;
  } else {
    const back = dir.clone().negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), look.x), d = (wide ? 44 : 33) + s.speed * 0.05;
    camera.position.copy(P).addScaledVector(back, d); camera.position.y += 11.5 + look.y * 30; aimAt.copy(P).addScaledVector(back, -16); aimAt.y -= 1.5;
    up.applyAxisAngle(dir, lateral * 0.28);
  }
  if (!drag) { const f = Math.exp(-dt * 1.3); look.x *= f; look.y *= f; }
  const ground = world.surface(camera.position.x, camera.position.z).y + 2.5; if (camera.position.y < ground) camera.position.y = ground;
  shake.v = Math.max(0, shake.v - dt); const tremble = mode === 'play' ? shake.v * 1.5 + (s.on === 'water' ? Math.min(0.12, s.speed / 500) : 0) + (game.hot || 0) * 0.05 + (s.on || s.crashed ? 0 : clamp((s.alpha - 0.2) / 0.07, 0, 1) * (0.08 + 0.12 * s.flaps)) : 0;
  if (tremble) camera.position.add(new THREE.Vector3(fx.rnd(tremble), fx.rnd(tremble), fx.rnd(tremble)));
  camera.up.copy(up); camera.lookAt(aimAt); camera.updateMatrixWorld(); snap = false;
}

function resize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 74 : 60;
  // In the menu the plane flies in the open part of the screen.
  if (mode === 'menu') w > 820 ? camera.setViewOffset(w, h, -w * 0.2, 0, w, h) : camera.setViewOffset(w, h, 0, h * 0.27, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const idle = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, assist: true, drop: false };
let last = 0, slowFrames = 0, frames = 0, wet = 0;
// A device that cannot keep up loses the dearest things first, never the speed of flying.
const relief = [
  () => mirrored && !(mirrored = false),
  () => ratio > 1 && (ratio = Math.max(1, ratio * 0.75), true),
  () => view.uOwn.value > 0 && !(view.uOwn.value = 0),
  () => view.grass?.on && !(view.grass.on = false),
  () => view.thin(),
  () => ratio > 0.75 && (ratio = Math.max(0.75, ratio * 0.8), true)
];
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(0.1, (now - last) / 1000 || 0.016); last = now;
  if (mode === 'play' && ++frames > 90) { slowFrames = slowFrames * 0.97 + (real > 0.027 ? 0.03 : 0); if (slowFrames > 0.55 && relief.some(step => step())) { slowFrames = 0; frames = 0; resize(); } }
  const run = mode === 'play' || mode === 'menu', dt = run ? real : 0;
  let ctl = idle;
  if (run) {
    const n = Math.ceil(dt * 61), h = dt / n;
    for (let i = 0; i < n; i++) { ctl = bot ? bot() : input.read(h); game.step(h, ctl); }
    if (mode === 'menu' && (game.fireOutAt !== null || game.state === 'over' || game.planes < 3)) load('oefening', true);
    events();
    view.time.value += dt;
  }
  const s = game.plane, now2 = now / 1000;
  s.nearRunway = world.onRunway(s.p[0], s.p[2], 900);
  // Terrain warning: what is the ground doing five seconds ahead?
  game.pullUp = false;
  if (!s.on && !s.crashed) for (let t = 1; t <= 4.5; t += 0.5) { const f = world.surface(s.p[0] + s.v[0] * t, s.p[2] + s.v[2] * t); if (!f.water && !world.onRunway(s.p[0] + s.v[0] * t, s.p[2] + s.v[2] * t, 100) && s.p[1] + s.v[1] * t < f.y + 14) game.pullUp = true; }

  moveCamera(real);
  model.update(real, s, cam === 'cockpit' && mode !== 'menu');
  if (dt) {
    if (game.dropping) fx.water(s, dt);
    if (s.on === 'water' && s.speed > 5) fx.wake(s, s.surface.y);
    fx.step(dt);
  }
  fx.fire(game.fire, world, game.houses, camera.position); view.updateFire(game.fire);
  const alt = s.p[1] - (s.surface?.y || 0), sh = view.shadow.value, S = sun.position;
  if (s.surface?.water && !s.crashed) { const f = 0.42; sh.set(s.p[0] + 0.62 / f * alt, s.p[2] - 0.66 / f * alt, s.heading, clamp(1.1 - alt / 260, 0, 1)); } else sh.w = 0;
  view.update(camera, model.root.position); camera.updateMatrixWorld(); fx.light(camera, SUN);

  const aim = mode === 'play' && s.water > 200 && !s.on && !s.crashed ? game.aim() : null;
  ring.visible = !!aim && !aim.water;
  if (ring.visible) { const k = world.cellAt(aim.x, aim.z), hot = k >= 0 && game.fire.heat[k] > 0.05; ring.position.set(aim.x, aim.y + 4, aim.z); ring.scale.setScalar(46 + aim.fall * 0.08); ring.material.color.set(hot ? '#ff3b14' : '#ffffff'); }

  if (mode === 'play') { hud.frame(game, dt, ctl, camera, touch); audio.frame(game, now2); }
  if (post) {
    // Spray on the lens after scooping or flying through your own water.
    wet = Math.max(0, Math.min(1, wet + (s.on === 'water' && s.speed > 25 ? real * 0.5 : -real * 0.22))); post.film.uWet.value = cam === 'top' || mode === 'menu' ? 0 : wet;
    view.mirror(renderer, camera, mirrored); post.render(scene, camera, view.time.value, fx.hotspots);
  } else renderer.render(scene, camera);
}

const query = new URLSearchParams(location.search).get('missie');
sync(); menu();
// Start when the pictures are in; the sky then doubles as the reflection on the plane.
art.done.then(() => requestAnimationFrame(t => {
  const pmrem = new THREE.PMREMGenerator(renderer), studio = new THREE.Scene(), dome = view.sky.clone(); dome.position.set(0, 0, 0); dome.scale.setScalar(0.004); studio.add(dome);
  scene.environment = pmrem.fromScene(studio, 0, 0.1, 100).texture; envPower = post ? 0.8 : 1.05; mood(game.mission.sky); pmrem.dispose();
  if (art.tex.ground.image?.width && art.tex.light.image?.width) hud.paint(art.tex.ground.image, art.tex.light.image);
  last = t; frame(t); $('loading').hidden = true; if (MISSIONS[query]) start(query);
}));
window.__BLUS__ = { view, post, fx, look: look3d.name, get game() { return game; }, get mode() { return mode; }, settings, input, world, renderer, camera, start, show, autopilot() { bot = createBot(game); }, setCamera(c) { cam = c; snap = true; } };
