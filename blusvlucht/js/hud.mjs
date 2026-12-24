// Instruments, chart, markers and advice around the edge of the view.
import * as THREE from '../vendor/three.module.min.mjs';
import { SIZE, HALF, CELLS, LAKE, RUNWAY, VILLAGE, clamp } from './world.mjs';
import { TANK } from './flight.mjs';
import { SEA } from './game.mjs';

const SHOW = 7200;                      // metres of the chart in view
const $ = id => document.getElementById(id);
export const num = v => Math.round(v).toLocaleString('nl-NL');
const WHY = { trees: 'De bomen geraakt.', ground: 'De grond geraakt.', water: 'Te hard op het water.' };

export function createHud(world) {
  const map = $('map'), ctx = map.getContext('2d'), N = 150, base = document.createElement('canvas'), FINE = 4;
  base.width = base.height = N * FINE;
  // The land is Blender's picture of the island, brightened; the rest is drawn on top.
  function paint(picture, light) {
    const small = document.createElement('canvas'); small.width = small.height = N;
    const b = base.getContext('2d'), c = small.getContext('2d'), img = c.createImageData(N, N);
    for (let k = 0; k < N * N; k++) {
      const p = world.cellPos(k), s = world.surface(p.x, p.z), f = world.forest[k];
      const lit = clamp((world.height(p.x - 40, p.z + 40) - world.height(p.x + 40, p.z - 40)) / 80, -0.5, 0.5);
      const col = s.water ? (s.y ? [70, 160, 190] : [24, 92, 122]) : f > 0.3 ? [84, 112, 54] : s.y > 280 ? [178, 162, 140] : [204, 182, 118];
      for (let i = 0; i < 3; i++) img.data[k * 4 + i] = col[i] * (s.water ? 1 : 1 - lit * 0.5);
      img.data[k * 4 + 3] = picture && !s.water ? 70 : 255;
    }
    c.putImageData(img, 0, 0); b.save(); b.scale(FINE, FINE);
    if (picture) { b.drawImage(picture, 0, 0, N, N); b.globalCompositeOperation = 'soft-light'; b.drawImage(light, 0, 0, N, N); b.globalCompositeOperation = 'screen'; b.drawImage(base, 0, 0, N, N); b.globalCompositeOperation = 'source-over'; }
    b.drawImage(small, 0, 0, N, N);
    b.strokeStyle = '#fff'; b.lineWidth = 2; const at = v => (v + HALF) / SIZE * N;
    b.beginPath(); b.moveTo(at(RUNWAY.x - RUNWAY.len / 2), at(RUNWAY.z)); b.lineTo(at(RUNWAY.x + RUNWAY.len / 2), at(RUNWAY.z)); b.stroke();
    b.fillStyle = '#d8502a'; for (const h of world.houses) b.fillRect(at(h.x) - 0.8, at(h.z) - 0.8, 1.7, 1.7);
    b.restore();
  }
  paint();
  function drawMap(g) {
    const s = map.width, k0 = SHOW / SIZE * N, o = (N - k0) / 2, k = s / k0, at = v => (v + SHOW / 2) / SHOW * s; ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base, o * FINE, o * FINE, k0 * FINE, k0 * FINE, 0, 0, s, s);
    const f = g.fire;
    ctx.fillStyle = 'rgba(20,16,14,.8)'; for (let i = 0; i < CELLS * CELLS; i++) if (f.burnt[i] > 0.15) ctx.fillRect((i % CELLS - o) * k, (Math.floor(i / CELLS) - o) * k, k + 0.5, k + 0.5);
    ctx.fillStyle = Math.floor(g.time * 3) % 2 ? '#ff4a12' : '#ff8a1c'; for (const i of f.burning) ctx.fillRect((i % CELLS - o) * k - 1, (Math.floor(i / CELLS) - o) * k - 1, k + 2, k + 2);
    const p = g.plane; ctx.save(); ctx.translate(clamp(at(p.p[0]), 6, s - 6), clamp(at(p.p[2]), 6, s - 6)); ctx.rotate(p.heading); ctx.scale(s / 190, s / 190);
    ctx.fillStyle = '#ffd400'; ctx.strokeStyle = '#10222b'; ctx.lineWidth = 1.6; ctx.beginPath();
    for (const [i, [x, y]] of [[0, -9], [1.6, -3], [9, -1], [9, 1.6], [1.6, 1.6], [1.2, 6], [4, 7.5], [4, 9], [-4, 9], [-4, 7.5], [-1.2, 6], [-1.6, 1.6], [-9, 1.6], [-9, -1], [-1.6, -3]].entries()) i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
  }

  const v = new THREE.Vector3();
  function marker(el, camera, pos, plane, w, h) {
    if (!pos) { el.hidden = true; return; }
    v.set(pos.x, pos.y, pos.z).project(camera);
    const behind = v.z > 1; let x = behind ? -v.x : v.x, y = behind ? -v.y : v.y;
    const m = Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.62), off = behind || m > 1;
    if (off) { const q = Math.max(m, 0.001); x /= q; y /= q; if (behind && m < 1) y = -0.62; }
    el.hidden = false; el.classList.toggle('off', off);
    el.style.transform = `translate(${((x + 1) / 2 * w).toFixed(1)}px,${((1 - y) / 2 * h).toFixed(1)}px)`;
    const d = Math.hypot(pos.x - plane.p[0], pos.z - plane.p[2]); el.lastElementChild.textContent = (d / 1000).toFixed(1).replace('.', ',') + ' km';
  }

  // Flying by hand: what to do on the way to the water, in good time.
  function approach(g, s) {
    const W = g.mission.sea ? SEA : LAKE, d = Math.max(0, Math.hypot(s.p[0] - W.x, s.p[2] - W.z) - (g.mission.sea ? 500 : 900)), high = s.p[1] - W.level, off = Math.abs(Math.atan2(Math.sin(Math.atan2(W.x - s.p[0], s.p[2] - W.z) - s.heading), Math.cos(Math.atan2(W.x - s.p[0], s.p[2] - W.z) - s.heading)));
    if (d > 2600 || off > 0.6 || s.surface?.water && s.agl < 40 && s.speed < 46) return '';
    if (d < 500 && high > 90 + d * 0.15) return 'Te hoog voor deze aanvliegroute. Vlieg een rondje en begin 2 km eerder.';
    if (s.speed > 47) return s.flapsWanted ? 'Gas dicht en neus vlak: eerst afremmen tot 160 km/u, dan pas dalen.' : 'Gas dicht en kleppen uit (F of de knop). Rem af tot 160 km/u.';
    return high > 25 + d * 0.1 ? 'Goede snelheid. Zak nu rustig naar het water.' : 'Goede snelheid. Houd hem met een beetje gas vast.';
  }
  let slow = 0, note = '', noteUntil = 0, shownHint = '';
  const text = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
  return {
    paint,
    note(t, s = 3.5) { note = t; noteUntil = performance.now() + s * 1000; },
    frame(g, dt, ctl, camera, touch) {
      const s = g.plane, w = innerWidth, h = innerHeight;
      text('speed', num(s.speed * 3.6)); text('alt', num(s.agl));
      $('tankFill').style.transform = `scaleY(${s.water / TANK})`; text('litres', num(s.water));
      $('gasFill').style.transform = `scaleX(${s.throttle})`;
      $('horizon').style.transform = `rotate(${-s.bank}rad) translateY(${clamp(s.pitch * 60, -22, 22)}px)`;
      $('warn').hidden = !(s.stalled || g.pullUp) || !!s.crashed; text('warn', s.stalled ? 'Te langzaam: gas erbij' : 'Trek op');
      $('flapBtn').setAttribute('aria-pressed', String(!!s.flapsWanted)); $('dropBtn').classList.toggle('ready', s.water > 300 && !s.on);

      // The point the plane is really flying to, wind and slip included.
      v.set(...s.p).addScaledVector(new THREE.Vector3(...s.v), 6).project(camera);
      $('path').hidden = !!s.on || !!s.crashed || v.z > 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.9;
      $('path').style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px)`;
      const near = g.fire.nearest(s.p[0], s.p[2]), dry = s.water < 600;
      marker($('mFire'), camera, near && { x: near.x, y: world.height(near.x, near.z) + 45, z: near.z }, s, w, h);
      const W = g.mission.sea ? SEA : LAKE; marker($('mWater'), camera, dry && g.fireOutAt === null ? { x: W.x, y: W.level + 20, z: W.z } : null, s, w, h);
      marker($('mHome'), camera, g.fireOutAt !== null ? { x: RUNWAY.x, y: RUNWAY.h + 20, z: RUNWAY.z } : null, s, w, h);
      $('finishBtn').hidden = g.fireOutAt === null;

      slow -= dt; if (slow > 0) return; slow = 0.2;
      drawMap(g);
      text('burning', num(g.fire.burning.size * 0.36)); text('houses', `${g.houses.filter(x => !x.lost).length}/${g.houses.length}`); text('planes', String(g.planes));
      $('clock').hidden = g.left === null; if (g.left !== null) { text('left', `${Math.floor(g.left / 60)}:${String(Math.floor(g.left % 60)).padStart(2, '0')}`); $('left').classList.toggle('alarm', g.left < 60 && g.fireOutAt === null); }
      const threatened = g.houses.some(x => !x.lost && x.damage > 0.05); $('houses').classList.toggle('alarm', threatened);
      const wind = g.mission.wind, sp = Math.hypot(wind.x, wind.z); $('windArrow').style.transform = `rotate(${Math.atan2(wind.x, -wind.z)}rad)`; text('windSpeed', `${num(sp * 3.6)} km/u`);

      const K = touch ? { up: 'trek de stick naar boven', gas: 'Gas vol open', drop: 'Houd BLUS ingedrukt', end: 'tik Afronden' } : { up: 'trek op met de pijltjes', gas: 'Houd W ingedrukt voor vol gas', drop: 'Houd spatie ingedrukt', end: 'druk Enter' };
      let t;
      if (s.crashed) t = `${WHY[s.crashed]} ${g.planes > 0 ? 'Een nieuw toestel neemt het over.' : 'Dit was het laatste toestel.'}`;
      else if (performance.now() < noteUntil) t = note;
      else if (g.outside) t = 'Je vliegt van het eiland weg. Keer om.';
      else if (g.fireOutAt !== null) t = `Brand meester. Land op het vliegveld voor een bonus, of ${K.end}.`;
      else if (s.on === 'land') t = s.speed < 40 ? `${K.gas} en rol rechtdoor.` : `Snel genoeg: ${K.up}.`;
      else if (s.on === 'water') t = s.water >= TANK ? `Tank vol. ${K.gas} en ${K.up}.` : s.speed < 27 ? `Te langzaam om te scheppen. ${K.gas}.` : s.speed > 46 ? 'Water scheppen. Neem gas terug, dit remt hard.' : s.speed < 34 ? 'Water scheppen. Geef gas bij, de tank wordt zwaar.' : 'Water scheppen: blijf op het water.';
      else if (dry && !ctl.assist && approach(g, s)) t = approach(g, s);
      else if (dry) t = s.surface?.water && s.agl < 90 ? s.speed > 50 ? 'Neem gas terug tot ongeveer 150 km/u en zak naar het water.' : 'Zak rustig door tot je romp het water raakt.' : g.mission.sea ? 'Het meer is gesloten. Haal water uit zee: vlieg laag over de golven.' : 'Haal water: vlieg laag over het meer.';
      else if (near && near.d < 1100) t = s.agl > 75 ? 'Zak tot ongeveer 40 meter. Van hoger verwaait het water.' : `${K.drop} als de ring op de vlammen ligt.`;
      else t = 'Vlieg naar de rook en zak tot ongeveer 40 meter hoogte.';
      if (t !== shownHint) { shownHint = t; $('hint').textContent = t; }
    }
  };
}
