// A simple 2.5D Napoleonic battle in plain JavaScript: one page, no build
// step. France (blue) against Britain (red); the computer leads the British.
import { loadAssets } from './assets.mjs';
import { makeWorld, paintGround } from './world.mjs';
import { newGame, step, orderHalt, orderCharge, toggleFormation } from './sim.mjs';
import { think } from './ai.mjs';
import { makeRenderer, makeCamera, clampCamera } from './render.mjs';
import { installInput } from './input.mjs';

const $ = id => document.getElementById(id);
const canvas = $('field');
const params = new URLSearchParams(location.search);
const STEP = 1 / 60;

const state = { side: 'fr', paused: false, ui: { selected: new Set(), drag: null }, seed: Number(params.get('seed')) || 1812 };

async function start() {
  const assets = await loadAssets((done, all) => { $('loading').textContent = `Laden… ${Math.round(done / all * 100)}%`; });
  state.assets = assets;
  newBattle(state.seed);
  installInput(canvas, state);
  $('loading').hidden = true;
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!state.paused && !state.game.over) {
      acc += dt * state.game.speed;
      let steps = 0;
      while (acc >= STEP && steps < 8) { step(state.game, STEP); think(state.game, 'br', STEP); acc -= STEP; steps++; }
      if (steps === 8) acc = 0;
    }
    state.ui.selected = state.game.selected;
    state.renderer.draw(state.game, state.cam, state.ui);
    hud();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function newBattle(seed) {
  const world = makeWorld(seed);
  const ground = paintGround(world);
  const game = newGame(world, seed);
  game.assets = state.assets;
  state.game = game;
  state.renderer = makeRenderer(canvas, state.assets, ground);
  const { W, H } = state.renderer.size();
  state.cam = game.cam = makeCamera(W, H);
  clampCamera(state.cam, W, H);
  $('end').hidden = true;
  state.lastMessage = 0;
  show('Tik een regiment aan en tik op de kaart om te marcheren. Tik een vijand om aan te vallen.');
}

// ---- the bar, the order buttons, messages and the end ----
let shownUntil = 0;
function show(text) { const s = $('status'); s.textContent = text; s.classList.add('show'); shownUntil = performance.now() + 3500; }
function hud() {
  const game = state.game;
  for (const side of ['fr', 'br']) {
    const regs = game.regs.filter(r => r.side === side), men = regs.reduce((n, r) => n + r.units.length, 0);
    const start = game.start?.[side] || (game.start = game.start || {}, game.start[side] = men);
    $(side + 'Men').textContent = men;
    $(side + 'Bar').firstElementChild.style.width = `${Math.round(men / Math.max(1, start) * 100)}%`;
  }
  while (state.lastMessage < game.messages.length) show(game.messages[state.lastMessage++].text);
  if (performance.now() > shownUntil) $('status').classList.remove('show');
  const sel = [...game.selected];
  $('orders').querySelector('[data-order=formation]').textContent = sel.some(r => r.kind === 'inf' && r.formation === 'line') || !sel.length ? 'Colonne' : 'Linie';
  for (const b of $('orders').querySelectorAll('button')) if (b.dataset.order !== 'all') b.disabled = !sel.length;
  if (game.over && $('end').hidden) {
    const won = game.over.winner === state.side;
    $('endTitle').textContent = won ? 'Overwinning!' : 'Nederlaag';
    $('endText').textContent = won ? 'Het Britse leger is gebroken en vlucht van het veld.' : 'Uw regimenten zijn gebroken. Probeer het nog eens.';
    $('end').hidden = false;
  }
}

$('orders').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const game = state.game, sel = [...game.selected];
  switch (b.dataset.order) {
    case 'all': game.selected.clear(); for (const r of game.regs) if (r.side === state.side && !r.routing) game.selected.add(r); break;
    case 'formation': sel.forEach(toggleFormation); break;
    case 'halt': sel.forEach(orderHalt); break;
    case 'charge': {
      let any = false; for (const r of sel) any = orderCharge(r) || any;
      show(any ? 'Charge!' : 'Geen vijand om aan te vallen: tik eerst een vijand aan.');
      break;
    }
  }
});
state.togglePause = () => { state.paused = !state.paused; $('pauseBtn').classList.toggle('on', state.paused); $('pauseBtn').textContent = state.paused ? '▶' : '❚❚'; };
$('pauseBtn').addEventListener('click', state.togglePause);
$('speedBtn').addEventListener('click', () => { const g = state.game; g.speed = g.speed === 1 ? 2 : g.speed === 2 ? 3 : 1; $('speedBtn').textContent = g.speed + '×'; });
$('newBtn').addEventListener('click', () => newBattle(++state.seed));
$('endBtn').addEventListener('click', () => newBattle(++state.seed));
addEventListener('resize', () => { if (!state.renderer) return; state.renderer.resize(); const { W, H } = state.renderer.size(); clampCamera(state.cam, W, H); });

// Tests: run the battle ahead without drawing.
state.advance = seconds => { for (let t = 0; t < seconds && !state.game.over; t += STEP) { step(state.game, STEP); think(state.game, 'br', STEP); } };
// For tests and curious players: window.__SIMPLE__.
window.__SIMPLE__ = state;
start().catch(err => { $('loading').textContent = 'Kon het spel niet laden: ' + err.message; console.error(err); });
