'use strict';
// Rain and snow coming down in light mode. The full mode draws every drop anew on each picture;
// here two small see-through sheets are painted once (a near one, a far one) and only shifted by
// the browser, so a shower costs the canvas nothing. Display only.
(function installFallingWeather(root) {
  if (root.__FALLING_WEATHER_V1__ || typeof document === 'undefined') return;
  const TILE = 256, LEAN = 6;      // the slant in sixths: a sheet is painted again only when the wind really turns
  const SHEETS = [
    { rain: { n: 34, len: 24, speed: 760, ink: 'rgba(222,230,242,.42)', w: 1.2 }, snow: { n: 26, r: 1.9, speed: 62, sway: 10 } },
    { rain: { n: 52, len: 13, speed: 540, ink: 'rgba(205,214,228,.26)', w: 1 }, snow: { n: 48, r: 1.1, speed: 38, sway: 6 } }
  ];
  const stats = { painted: 0, moved: 0, showing: '' };
  let sheets = null, last = null;
  // A fixed scatter of its own: the battle's chance is left alone.
  const spread = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  function make(after) {
    let anchor = after;
    return sheets = SHEETS.map((_, i) => {
      const el = document.createElement('canvas'); el.id = `iso-falling-${i}`; el.setAttribute('aria-hidden', 'true'); el.dataset.overlay = 'iso';
      el.style.cssText = `position:fixed;left:-${TILE}px;top:-${TILE}px;z-index:3;pointer-events:none;display:none;will-change:transform`;
      anchor.insertAdjacentElement('afterend', el); anchor = el; return { el, key: '', x: 0, y: 0 };
    });
  }
  // One square that fits on to itself on every side, laid over the whole sheet.
  function paint(sheet, look, kind, lean, W, H) {
    const key = [kind, lean, W, H].join(); if (sheet.key === key) return; sheet.key = key; stats.painted++;
    const tile = document.createElement('canvas'); tile.width = tile.height = TILE; const t = tile.getContext('2d'), o = look[kind];
    const nine = draw => { for (const a of [-TILE, 0, TILE]) for (const b of [-TILE, 0, TILE]) draw(a, b); };
    t.beginPath();
    for (let i = 0; i < o.n; i++) {
      const x = spread(i, 1) * TILE, y = spread(i, 2) * TILE, size = .7 + spread(i, 3) * .6;
      if (kind === 'rain') nine((a, b) => { t.moveTo(x + a, y + b); t.lineTo(x + a - lean / LEAN * o.len * size, y + b - o.len * size); });
      else nine((a, b) => { t.moveTo(x + a + o.r * size, y + b); t.arc(x + a, y + b, o.r * size, 0, Math.PI * 2); });
    }
    if (kind === 'rain') { t.strokeStyle = o.ink; t.lineWidth = o.w; t.stroke(); } else { t.fillStyle = 'rgba(247,250,253,.85)'; t.fill(); }
    const el = sheet.el; el.width = W + TILE; el.height = H + TILE; el.style.width = `${W + TILE}px`; el.style.height = `${H + TILE}px`;
    const g = el.getContext('2d'); g.fillStyle = g.createPattern(tile, 'repeat'); g.fillRect(0, 0, el.width, el.height);
  }
  const wrap = v => ((v % TILE) + TILE) % TILE;
  function hide() { if (sheets) for (const s of sheets) if (s.el.style.display !== 'none') s.el.style.display = 'none'; stats.showing = ''; last = null; }
  // rain 0..1 how hard it falls, snow 0..1 how much of it is snow, wind -1..1 across the view.
  function draw({ after, rain, snow, wind, now, width, height }) {
    if (!(rain > .02)) { if (stats.showing) hide(); return; }
    if (!sheets) make(after);
    const kind = snow > .5 ? 'snow' : 'rain', dt = last == null ? 0 : Math.max(0, Math.min(.1, now - last)); last = now; stats.showing = kind;
    const across = Math.max(-1, Math.min(1, wind || 0)), lean = Math.round(across * .3 * LEAN), strength = Math.min(1, rain * 1.15).toFixed(2);
    sheets.forEach((s, i) => {
      const o = SHEETS[i][kind]; paint(s, SHEETS[i], kind, lean, width, height);
      s.y = wrap(s.y + o.speed * dt); s.x = wrap(s.x + (kind === 'rain' ? o.speed * lean / LEAN : across * 26) * dt);
      const x = kind === 'snow' ? wrap(s.x + Math.sin(now * .8 + i * 2) * o.sway) : s.x;
      s.el.style.transform = `translate(${x.toFixed(1)}px,${s.y.toFixed(1)}px)`; if (s.el.style.opacity !== strength) s.el.style.opacity = strength;
      if (s.el.style.display !== 'block') s.el.style.display = 'block'; stats.moved++;
    });
  }
  root.__FALLING_WEATHER_V1__ = Object.freeze({ version: '1.0', draw, hide, stats: () => ({ ...stats }) });
})(window);
