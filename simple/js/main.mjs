// A simple 2.5D Napoleonic battle in plain JavaScript: one page, no build
// step. France (blue) against Britain (red): choose a battle and a side in the
// menu (or ?scenario=…&side=fr|br), the computer leads the other side.
import { loadAssets } from './assets.mjs';
import { makeWorld, paintGround } from './world.mjs';
import * as sim from './sim.mjs';
import { newGame, step, orderHalt, orderCharge, setFormation, FORMATIONS } from './sim.mjs';
import { think } from './ai.mjs';
import { makeRenderer, makeCamera, clampCamera } from './render.mjs';
import { installInput } from './input.mjs';
import { makeAudio } from './audio.mjs';
import { makeHud } from './hud.mjs';
import { SCENARIOS, TYPES } from './scenarios.mjs';

const $ = id => document.getElementById(id);
const canvas = $('field');
const params = new URLSearchParams(location.search);
const STEP = 1 / 60;

const audio = makeAudio();
const state = { side: 'fr', scenario: 'veldslag', paused: false, audio, ui: { selected: new Set(), drag: null }, seed: Number(params.get('seed')) || 1812 };
const foe = () => state.side === 'fr' ? 'br' : 'fr';

async function start() {
  const assets = await loadAssets((done, all) => { $('loading').textContent = `Laden… ${Math.round(done / all * 100)}%`; });
  state.assets = assets;
  installInput(canvas, state);
  state.hud = makeHud(state, $);
  menuSetup();
  // ?scenario=… starts that battle at once (links, tests); otherwise the menu.
  if (params.get('scenario') && SCENARIOS[params.get('scenario')]) await begin(params.get('scenario'), params.get('side') === 'br' ? 'br' : 'fr');
  else { $('loading').hidden = true; $('menu').hidden = false; }
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    requestAnimationFrame(frame);
    if (!state.game) return;
    if (!state.paused && !state.game.over) {
      acc += dt * state.game.speed;
      let steps = 0;
      while (acc >= STEP && steps < 8) { step(state.game, STEP); think(state.game, foe(), STEP); acc -= STEP; steps++; }
      if (steps === 8) acc = 0;
    }
    // After the battle the winners go on cheering.
    if (state.game.over) for (const u of state.game.units) u.animT += dt;
    state.ui.selected = state.game.selected;
    state.renderer.draw(state.game, state.cam, state.ui);
    const { W, H } = state.renderer.size();
    audio.play(state.game, state.cam, W, H, state.side);
    state.hud?.update(now);
    hud();
  }
  requestAnimationFrame(frame);
}

// Load the sheets the battle's troops need, then start it.
async function begin(scenario, side) {
  state.scenario = scenario; state.side = side;
  $('menu').hidden = true; $('loading').hidden = false; $('loading').textContent = 'Laden…';
  const pairs = [];
  for (const s of ['fr', 'br']) for (const [, type] of SCENARIOS[scenario].armies[s]) pairs.push([s, type]);
  await state.assets.need(pairs, (done, all) => { $('loading').textContent = `Laden… ${Math.round(done / all * 100)}%`; });
  newBattle(state.seed);
  $('loading').hidden = true;
}

function newBattle(seed) {
  const sc = SCENARIOS[state.scenario];
  const world = makeWorld(seed, sc.world);
  const ground = paintGround(world);
  state.ground = ground;
  state.hud?.reset();
  const game = newGame(world, seed, state.scenario);
  game.assets = state.assets;
  state.game = game;
  state.renderer = makeRenderer(canvas, state.assets, ground);
  const { W, H } = state.renderer.size();
  state.cam = game.cam = makeCamera(W, H);
  // Behind one's own line, looking at the foe.
  const own = game.regs.filter(r => r.side === state.side);
  const xs = own.map(r => r.x), ys = own.map(r => r.y);
  state.cam.x = (Math.min(...xs) + Math.max(...xs)) / 2;
  state.cam.y = (Math.min(...ys) + Math.max(...ys)) / 2 + (state.side === 'fr' ? -40 : 40);
  // The whole army in view (wider armies: a little further out).
  state.cam.zoom = Math.max(2.4, Math.min(state.cam.zoom, (W - 40) / (Math.max(...xs) - Math.min(...xs) + 70)));
  clampCamera(state.cam, W, H);
  $('speedBtn').textContent = '1×';
  if (state.paused) state.togglePause();
  $('end').hidden = true;
  state.lastMessage = 0;
  show(`${sc.name}: ${sc.desc}`);
}

// ---- the bar, the order buttons, messages and the end ----
let shownUntil = 0;
function show(text, kind = 'info') { const s = $('status'); s.textContent = text; s.classList.add('show'); s.classList.toggle('warn', kind === 'warn'); shownUntil = performance.now() + (kind === 'warn' ? 5000 : 3500); }
function hud() {
  const game = state.game;
  for (const side of ['fr', 'br']) {
    const regs = game.regs.filter(r => r.side === side), men = regs.reduce((n, r) => n + r.units.length, 0);
    const start = game.start?.[side] || (game.start = game.start || {}, game.start[side] = men);
    $(side + 'Men').textContent = men;
    $(side + 'Bar').firstElementChild.style.width = `${Math.round(men / Math.max(1, start) * 100)}%`;
  }
  while (state.lastMessage < game.messages.length) {
    const m = game.messages[state.lastMessage++];
    // Warnings only about one's own men; other news as it comes.
    if (m.kind !== 'warn' || m.side === state.side) show(m.text, m.kind);
  }
  if (performance.now() > shownUntil) $('status').classList.remove('show');
  const sel = [...game.selected];
  const foot = sel.filter(r => r.kind === 'inf');
  const shown = foot.length && foot.every(r => r.formation === foot[0].formation) ? FORMATIONS[foot[0].formation].name : 'Formatie';
  const fb = $('orders').querySelector('[data-order=formation]');
  if (fb.textContent !== shown) fb.textContent = shown;
  for (const b of $('orders').querySelectorAll('button')) if (b.dataset.order !== 'all') b.disabled = !sel.length || (b.dataset.order === 'formation' && !foot.length);
  if (!foot.length && !$('formations').hidden) { $('formations').hidden = true; fb.setAttribute('aria-expanded', 'false'); }
  for (const b of $('formations').querySelectorAll('button')) b.classList.toggle('on', foot.length > 0 && foot.every(r => r.formation === b.dataset.formation));
  // Holding out: the time left.
  const goal = game.goal, clock = $('clock');
  if (goal?.type === 'hold' && !game.over) {
    const left = Math.max(0, Math.ceil(goal.seconds - game.time)), text = `${goal.side === state.side ? 'Houd stand' : 'Breek ze'}: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (clock.textContent !== text) clock.textContent = text;
    clock.hidden = false;
  } else if (!clock.hidden) clock.hidden = true;
  if (game.over && $('end').hidden) {
    const won = game.over.winner === state.side, held = goal?.type === 'hold' && game.time >= goal.seconds;
    const enemy = state.side === 'fr' ? 'Britse' : 'Franse';
    $('endTitle').textContent = won ? 'Overwinning!' : 'Nederlaag';
    $('endText').textContent = won ? (held ? 'De achterhoede heeft standgehouden: het leger is veilig.' : `Het ${enemy} leger is gebroken en vlucht van het veld.`)
      : (held ? 'De achterhoede heeft standgehouden: de vijand is ontkomen.' : 'Uw regimenten zijn gebroken. Probeer het nog eens.');
    $('end').hidden = false;
  }
}

$('orders').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const game = state.game, sel = [...game.selected];
  switch (b.dataset.order) {
    case 'all': game.selected.clear(); for (const r of game.regs) if (r.side === state.side && !r.routing) game.selected.add(r); break;
    case 'formation': { const f = $('formations'); f.hidden = !f.hidden; b.setAttribute('aria-expanded', String(!f.hidden)); break; }
    case 'halt': sel.forEach(orderHalt); break;
    case 'charge': {
      let any = false; for (const r of sel) any = orderCharge(r, null, game) || any;
      show(any ? 'Charge!' : 'Geen vijand om aan te vallen: tik eerst een vijand aan.');
      break;
    }
  }
});
 $('formations').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  for (const r of state.game.selected) setFormation(r, b.dataset.formation);
  $('formations').hidden = true; $('orders').querySelector('[data-order=formation]').setAttribute('aria-expanded', 'false');
  show({ line: 'In linie: alle musketten vuren.', column: 'In colonne: sneller (over de weg nog sneller), maar een groot doelwit.', square: 'Carré: ruiters breken erop stuk, maar kanonnen maaien erin.', open: 'Open orde: moeilijk te raken, maar ruiters rijden ze omver.' }[b.dataset.formation]);
});
state.togglePause = () => { state.paused = !state.paused; $('pauseBtn').classList.toggle('on', state.paused); $('pauseBtn').textContent = state.paused ? '▶' : '❚❚'; };
$('pauseBtn').addEventListener('click', state.togglePause);
$('soundBtn').addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.muted); $('soundBtn').textContent = audio.muted ? '🔇' : '🔊'; $('soundBtn').classList.toggle('on', audio.muted); });
$('speedBtn').addEventListener('click', () => { const g = state.game; g.speed = g.speed === 1 ? 2 : g.speed === 2 ? 3 : 1; $('speedBtn').textContent = g.speed + '×'; });
$('newBtn').addEventListener('click', () => { $('end').hidden = true; $('menu').hidden = false; if (!state.paused) state.togglePause(); });
$('endBtn').addEventListener('click', () => { state.seed++; newBattle(state.seed); });
$('menuBtn').addEventListener('click', () => { $('end').hidden = true; $('menu').hidden = false; });

// ---- the menu: a battle and a side ----
function menuSetup() {
  const list = $('scenarios');
  list.innerHTML = Object.entries(SCENARIOS).map(([id, sc]) => `<button type="button" data-scenario="${id}" class="${id === state.scenario ? 'on' : ''}"><b>${sc.name}</b><span>${sc.desc}</span></button>`).join('');
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-scenario]'); if (!b) return;
    state.scenario = b.dataset.scenario;
    for (const x of list.children) x.classList.toggle('on', x === b);
    describeArmies();
  });
  $('sides').addEventListener('click', e => {
    const b = e.target.closest('[data-side]'); if (!b) return;
    state.side = b.dataset.side;
    for (const x of $('sides').children) x.classList.toggle('on', x === b);
    describeArmies();
  });
  $('beginBtn').addEventListener('click', () => { state.seed++; begin(state.scenario, state.side).then(() => { if (state.paused) state.togglePause(); }); });
  describeArmies();
}
// Under the choice: what each side brings.
function describeArmies() {
  const sc = SCENARIOS[state.scenario], line = side => {
    const n = {}; for (const [, type] of sc.armies[side]) n[TYPES[type].label] = (n[TYPES[type].label] || 0) + 1;
    return Object.entries(n).map(([k, v]) => `${v}× ${k.toLowerCase()}`).join(', ');
  };
  $('armies').innerHTML = `<p><b>Jij (${state.side === 'fr' ? 'Frankrijk' : 'Groot-Brittannië'}):</b> ${line(state.side)}</p><p><b>Vijand:</b> ${line(foe())}</p>`;
}
addEventListener('resize', () => { if (!state.renderer) return; state.renderer.resize(); const { W, H } = state.renderer.size(); clampCamera(state.cam, W, H); });

// Tests: run the battle ahead without drawing.
state.advance = seconds => { for (let t = 0; t < seconds && !state.game.over; t += STEP) { step(state.game, STEP); think(state.game, foe(), STEP); } };
state.sim = sim;
state.show = text => show(text);
state.onCamera = () => { const { W, H } = state.renderer.size(); clampCamera(state.cam, W, H); };
state.reset = () => newBattle(state.seed);
state.begin = begin;
// For tests and curious players: window.__SIMPLE__.
window.__SIMPLE__ = state;
start().catch(err => { $('loading').textContent = 'Kon het spel niet laden: ' + err.message; console.error(err); });
