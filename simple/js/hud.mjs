// What is on the screen besides the field: a panel about the chosen
// regiment(s), a small map of the whole field (tap it to look there), and a
// few tips the first time.
import { WORLD } from './world.mjs';
import { FORMATIONS, KINDS } from './sim.mjs';
import { SQ } from './render.mjs';

const KIND_NAME = { inf: 'Infanterie', cav: 'Cavalerie', gun: 'Artillerie' };
const TIPS = [
  'Tik een regiment aan en tik op de kaart om te marcheren. Tik een vijand om aan te vallen.',
  'Houd je vinger even stil op de grond en sleep: zo kies je waar de linie naartoe kijkt.',
  'Bos en dorp geven dekking. Vanaf een heuvel schiet je verder.',
  'Komen er ruiters aan? Kies Formatie → Carré. Tegen kanonnen is een carré juist kwetsbaar.',
  'Twee keer tikken op een regiment kiest alle regimenten van die soort. De minikaart brengt je snel ergens heen.',
];

export function makeHud(state, $) {
  const info = $('info'), mini = $('minimap'), g = mini.getContext('2d');
  let tipIndex = 0, tipAt = 0, miniAt = 0, ground = null;
  try { tipIndex = Number(localStorage.getItem('simple-tips') || 0); } catch (_) { tipIndex = 0; }

  // The minimap's own picture of the ground, made once per battle.
  function groundThumb() {
    const c = document.createElement('canvas'); c.width = mini.width; c.height = mini.height;
    c.getContext('2d').drawImage(state.ground.canvas, 0, 0, c.width, c.height);
    return c;
  }
  function stateText(r) {
    if (r.routing) return 'vlucht!';
    if (r.melee) return 'in handgemeen';
    if (r.charging) return 'chargeert';
    if (r.moving) return r.target ? 'rukt op' : 'marcheert';
    if (r.state === 'aim') return 'legt aan';
    if (r.state === 'reload' && state.game.time - r.firedAt < 5) return 'herlaadt';
    if (r.enemy && r.kind !== 'cav') return 'houdt stand';
    return 'wacht';
  }
  function updateInfo() {
    const sel = [...state.game.selected];
    if (!sel.length) { if (!info.hidden) info.hidden = true; return; }
    let html;
    if (sel.length === 1) {
      const r = sel[0], w = state.game.world, cover = Math.round(w.coverAt(r.cx ?? r.x, r.cy ?? r.y) * 100);
      const ground = w.terrainName(r.cx ?? r.x, r.cy ?? r.y), h = w.heightAt(r.x, r.y);
      const form = r.kind === 'inf' ? FORMATIONS[r.formation].name : KIND_NAME[r.kind];
      const morale = Math.max(0, Math.round(r.morale));
      html = `<b>${r.name}</b><span>${KIND_NAME[r.kind]} · ${form}</span>` +
        `<span>${r.units.length}/${r.start} man · ${stateText(r)}</span>` +
        `<span class="meter"><i style="width:${morale}%;background:${morale > 60 ? '#7ed05a' : morale > 35 ? '#e0c24a' : '#e07a3a'}"></i></span>` +
        `<span>Moreel ${morale}% · ${ground}${cover ? ` (${cover}% dekking)` : ''}${h > 2 ? ` · ${Math.round(h)} m hoog` : ''}</span>` +
        (KINDS[r.kind].range ? `<span>Bereik ${Math.round(KINDS[r.kind].range)} m</span>` : '');
    } else {
      const men = sel.reduce((n, r) => n + r.units.length, 0);
      html = `<b>${sel.length} regimenten</b><span>${men} man</span>` +
        `<span>${['inf', 'cav', 'gun'].map(k => [k, sel.filter(r => r.kind === k).length]).filter(([, n]) => n).map(([k, n]) => `${n} ${KIND_NAME[k].toLowerCase()}`).join(', ')}</span>`;
    }
    if (info.innerHTML !== html) info.innerHTML = html;
    if (info.hidden) info.hidden = false;
  }
  function drawMini() {
    if (!ground) ground = groundThumb();
    const k = mini.width / WORLD.w, ky = mini.height / WORLD.h;
    g.drawImage(ground, 0, 0);
    for (const r of state.game.regs) {
      g.fillStyle = r.side === 'fr' ? (state.game.selected.has(r) ? '#ffe08a' : '#3f6fe0') : '#d8453a';
      for (const u of r.units) g.fillRect(u.x * k - 0.8, u.y * ky - 0.8, 1.6, 1.6);
    }
    // The part of the field in view.
    const { W, H } = state.renderer.size(), cam = state.cam;
    const vw = W / cam.zoom, vh = H / (cam.zoom * SQ);
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1;
    g.strokeRect((cam.x - vw / 2) * k, (cam.y - vh / 2) * ky, vw * k, vh * ky);
  }
  // Tap or drag on the minimap: look there.
  const look = e => {
    const rect = mini.getBoundingClientRect();
    state.cam.x = (e.clientX - rect.left) / rect.width * WORLD.w;
    state.cam.y = (e.clientY - rect.top) / rect.height * WORLD.h;
    state.onCamera?.();
  };
  mini.addEventListener('pointerdown', e => { e.stopPropagation(); look(e); mini.setPointerCapture?.(e.pointerId); });
  mini.addEventListener('pointermove', e => { if (e.buttons) look(e); });

  function nextTip(now) {
    if (tipIndex >= TIPS.length || now - tipAt < 9000) return;
    tipAt = now;
    state.show?.(TIPS[tipIndex++]);
    try { localStorage.setItem('simple-tips', String(tipIndex)); } catch (_) { /* private mode */ }
  }
  return {
    update(now) {
      updateInfo();
      if (now - miniAt > 150) { miniAt = now; drawMini(); }
      nextTip(now);
    },
    reset() { ground = null; },
    tipsLeft: () => TIPS.length - tipIndex,
  };
}
