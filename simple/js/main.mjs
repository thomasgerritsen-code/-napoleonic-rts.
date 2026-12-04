// A simple 2.5D Napoleonic battle in plain JavaScript: one page, no build
// step. France (blue) against Britain (red); the computer leads the British.
import { loadAssets } from './assets.mjs';
import { makeWorld, paintGround } from './world.mjs';
import * as sim from './sim.mjs';
import { newGame, step, orderHalt, orderCharge, setFormation, FORMATIONS } from './sim.mjs';
import { think } from './ai.mjs';
import { makeRenderer, makeCamera, clampCamera } from './render.mjs';
import { installInput } from './input.mjs';
import { makeAudio } from './audio.mjs';
import { makeHud } from './hud.mjs';

const $ = id => document.getElementById(id);
const canvas = $('field');
const params = new URLSearchParams(location.search);
const STEP = 1 / 60;

const audio = makeAudio();
const state = { side: 'fr', paused: false, audio, ui: { selected: new Set(), drag: null }, seed: Number(params.get('seed')) || 1812 };

async function start() {
  const assets = await loadAssets((done, all) => { $('loading').textContent = `Laden… ${Math.round(done / all * 100)}%`; });
  state.assets = assets;
  newBattle(state.seed);
  installInput(canvas, state);
  state.hud = makeHud(state, $);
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
    // After the battle the winners go on cheering.
    if (state.game.over) for (const u of state.game.units) u.animT += dt;
    state.ui.selected = state.game.selected;
    state.renderer.draw(state.game, state.cam, state.ui);
    const { W, H } = state.renderer.size();
    audio.play(state.game, state.cam, W, H, state.side);
    state.hud?.update(now);
    hud();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function newBattle(seed) {
  const world = makeWorld(seed);
  const ground = paintGround(world);
  state.ground = ground;
  state.hud?.reset();
  const game = newGame(world, seed);
  game.assets = state.assets;
  state.game = game;
  state.renderer = makeRenderer(canvas, state.assets, ground);
  const { W, H } = state.renderer.size();
  state.cam = game.cam = makeCamera(W, H);
  clampCamera(state.cam, W, H);
  $('end').hidden = true;
  state.lastMessage = 0;
  if (!state.hud || !state.hud.tipsLeft()) show('Tik een regiment aan en tik op de kaart om te marcheren. Tik een vijand om aan te vallen.');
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
$('newBtn').addEventListener('click', () => newBattle(++state.seed));
$('endBtn').addEventListener('click', () => newBattle(++state.seed));
addEventListener('resize', () => { if (!state.renderer) return; state.renderer.resize(); const { W, H } = state.renderer.size(); clampCamera(state.cam, W, H); });

// Tests: run the battle ahead without drawing.
state.advance = seconds => { for (let t = 0; t < seconds && !state.game.over; t += STEP) { step(state.game, STEP); think(state.game, 'br', STEP); } };
state.sim = sim;
state.show = text => show(text);
state.onCamera = () => { const { W, H } = state.renderer.size(); clampCamera(state.cam, W, H); };
state.reset = () => newBattle(state.seed);
// For tests and curious players: window.__SIMPLE__.
window.__SIMPLE__ = state;
start().catch(err => { $('loading').textContent = 'Kon het spel niet laden: ' + err.message; console.error(err); });
