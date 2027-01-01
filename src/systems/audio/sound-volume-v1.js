'use strict';
// ---------- Sound volume v1 ----------
// Three sliders: everything, the battle, the land. On a computer they drop down under the sound button; on a
// phone they stand in the menu. The choice is kept on this device. soundscape-v1 does the rest.
(function installSoundVolumeV1(root) {
  const S = root.__SOUNDSCAPE_V1__, button = document.getElementById('topdown-audio-toggle'); if (!S?.supported || !button) return;
  const KEY = 'nrts-volume', ROWS = [['all', 'Alles'], ['battle', 'Gevecht'], ['land', 'Omgeving']], MIDDLE = 60, sets = [];
  let now = { all: MIDDLE, battle: MIDDLE, land: MIDDLE }; try { const kept = JSON.parse(localStorage.getItem(KEY)) || {}; for (const k in now) if (kept[k] >= 0 && kept[k] <= 100) now[k] = +kept[k]; } catch (_) { /* as it was */ }
  // Loudness grows faster than the slider, as the ear wants it; the middle is how the sounds were mixed.
  const apply = () => S.volume(Object.fromEntries(ROWS.map(([k]) => [k, (now[k] / MIDDLE) ** 1.6])));
  function rows() {
    const box = document.createElement('div'); box.className = 'sound-volume';
    for (const [k, name] of ROWS) {
      const l = document.createElement('label'), t = document.createElement('span'), r = document.createElement('input'); t.textContent = name; Object.assign(r, { type: 'range', min: 0, max: 100, step: 5, value: now[k] }); r.dataset.volume = k; r.setAttribute('aria-label', `Volume: ${name.toLowerCase()}`); l.append(t, r); box.append(l);
      r.addEventListener('input', () => { now[k] = +r.value; for (const s of sets) s.querySelector(`[data-volume=${k}]`).value = r.value; apply(); try { localStorage.setItem(KEY, JSON.stringify(now)); } catch (_) { /* private window */ } });
      r.addEventListener('change', () => { r.blur(); if (k !== 'land') S.play('musket', { gain: .4 }); });     // hear it; the arrow keys go back to the map
    }
    sets.push(box); return box;
  }
  const css = document.createElement('style'); css.textContent = `.sound-volume{display:grid;gap:8px;color:#f0e6cd;font:600 14px/1.2 Georgia,serif}.sound-volume label{display:grid;grid-template-columns:78px 1fr;align-items:center;gap:8px}
    .sound-volume input{width:100%;min-width:0;height:26px;margin:0;accent-color:#c9a25a;cursor:pointer;touch-action:pan-y}#soundPanel{position:fixed;z-index:60;width:236px;padding:12px 14px;background:linear-gradient(#22304f,#172238);border:1px solid #8d7443;border-radius:4px;box-shadow:0 6px 18px rgba(0,0,0,.4)}#soundPanel[hidden]{display:none}
    #phoneMenu .sound-volume{padding:10px 6px 2px;gap:2px;color:#3c2a19}#phoneMenu .sound-volume::before{content:'Volume';margin-top:2px;padding-top:8px;border-top:1px solid rgba(91,69,39,.4);font-style:italic}#phoneMenu .sound-volume input{accent-color:#8d6c33}#phoneMenu .sound-volume input{height:34px}`; document.head.append(css);
  const panel = document.createElement('div'); panel.id = 'soundPanel'; panel.hidden = true; panel.append(rows()); document.body.append(panel);
  let away = 0; const phone = () => document.body.classList.contains('phone-ui');
  function open() { clearTimeout(away); if (phone()) return; const b = button.getBoundingClientRect(); panel.style.top = b.bottom + 6 + 'px'; panel.style.left = Math.max(6, Math.min(innerWidth - 244, b.right - 236)) + 'px'; panel.hidden = false; }
  const close = (wait = 350) => { clearTimeout(away); away = setTimeout(() => { panel.hidden = true; }, wait); };
  button.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') open(); }); button.addEventListener('focus', () => { if (button.matches(':focus-visible')) open(); });
  // A tap on a tablet switches the sound on and shows them too.
  button.addEventListener('click', () => { if (panel.hidden) { open(); close(5000); } });
  button.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') close(); }); panel.addEventListener('pointerenter', () => clearTimeout(away)); panel.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') close(); });
  document.addEventListener('pointerdown', e => { if (!panel.hidden && !panel.contains(e.target) && e.target !== button) close(0); }, true);
  const sheet = document.getElementById('phoneMenu'); sheet?.append(rows());
  apply(); root.__SOUND_VOLUME_V1__ = Object.freeze({ values: () => ({ ...now }) });
})(window);
