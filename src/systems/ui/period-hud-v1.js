'use strict';
// ---------- Period HUD v1 ----------
// Dresses the screen in the look of period-hud.css: engraved icons for the
// colour emoji of the stores, and the two side panels folded away until asked
// for on a computer. Presentation only: no element is removed or renamed.
(function installPeriodHud(root) {
  if (root.__PERIOD_HUD_V1__ || new URLSearchParams(location.search).get('view') !== 'iso') return;
  document.body.classList.add('period');
  const svg = body => { const t = document.createElement('template'); t.innerHTML = `<svg class="period-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`; return t.content.firstChild; };
  const ICONS = {
    food: '<g stroke="#8a6420" stroke-width="1.1" fill="#e9c15c"><path d="M12 22V9"/><path d="M12 9c-2-2-2-5 0-7 2 2 2 5 0 7z"/><path d="M12 13c-3 0-5-2-5-5 3 0 5 2 5 5zM12 13c3 0 5-2 5-5-3 0-5 2-5 5zM12 18c-3 0-5-2-5-5 3 0 5 2 5 5zM12 18c3 0 5-2 5-5-3 0-5 2-5 5z"/></g>',
    wood: '<g stroke="#4d311a" stroke-width="1.1"><path d="M3 15l13-6 3 6-13 6z" fill="#9b6a3a"/><path d="M5 9l12-5 2 5-13 6z" fill="#b27d48"/><ellipse cx="4.6" cy="18" rx="2.6" ry="3.2" fill="#e3bd84"/><ellipse cx="4.6" cy="18" rx="1.1" ry="1.5"/><ellipse cx="5.6" cy="11.6" rx="2.3" ry="2.8" fill="#e3bd84"/><ellipse cx="5.6" cy="11.6" rx="1" ry="1.3"/></g>',
    iron: '<g stroke="#2c323b" stroke-width="1.1"><path d="M2 19l3-6h8l3 6z" fill="#8f9aa8"/><path d="M5 13l1.6-2.4h8L13 13z" fill="#c5ced8"/><path d="M13 13l1.6-2.4L18 17l-2 2z" fill="#69737f"/><path d="M9 10l2.5-5h7L22 10z" fill="#a3adba"/><path d="M11.500 5l1.300-2h7l-1.300 2z" fill="#d6dde4"/></g>',
    population: '<g stroke="#1c1a17" stroke-width="1"><path d="M7 21v-6c0-2 1.600-3.500 5-3.500s5 1.500 5 3.500v6z" fill="#3a57a4"/><path d="M10 12l2 9 2-9z" fill="#efe8d6"/><circle cx="12" cy="9" r="2.700" fill="#e8bd96"/><path d="M8.500 7.500L9.300 1.500h5.400l.8 6z" fill="#201d1a"/><path d="M8 7.700h8" stroke="#c8a45c" stroke-width="1.600"/><circle cx="12" cy="4.300" r="1" fill="#d5473a" stroke="none"/></g>'
  };
  for (const [id, body] of Object.entries(ICONS)) {
    const span = document.getElementById(id)?.parentElement; if (!span) continue;
    for (const n of [...span.childNodes]) if (n.nodeType === 3) n.remove();
    span.prepend(svg(body)); span.title = { food: 'Voedsel', wood: 'Hout', iron: 'IJzer', population: 'Bevolking' }[id];
  }
  const KEY = 'nrts-panels', read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } };
  const open = read();
  for (const [cls, closed, opened] of [['help', 'Besturing', 'Besturing verbergen'], ['objective', 'Lees het rapport', 'Vouw dicht']]) {
    const panel = document.querySelector(`.hud.${cls}`); if (!panel) continue;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'panel-fold';
    const show = () => { panel.classList.toggle('open', !!open[cls]); b.textContent = open[cls] ? opened : closed; b.setAttribute('aria-expanded', String(!!open[cls])); };
    b.addEventListener('click', () => { open[cls] = !open[cls]; try { localStorage.setItem(KEY, JSON.stringify(open)); } catch (_) {} show(); root.dispatchEvent(new Event('resize')); });
    if (cls === 'help') panel.querySelector('.game-menu-link')?.after(b); else panel.append(b);
    show();
  }
  // ---- the minimap: the staff map, country seen before in colour ----
  // The same rules as the older minimap for what may show; drawn at twice its size.
  const V = () => root.__ISO_VIEW_V1__, art = root.__CAMPAIGN_MAP_V1__;
  let base = null, land = null, seenKey = '';
  function sheets() {
    const src = V()?.mapSources?.(); if (!src?.data || !src.ground) return false;
    if (base && land.src === src.ground) return true;
    const w = minimap.width, h = minimap.height, G = src.ground;
    base = art.minimapSheet(src.data, w, h);
    land = document.createElement('canvas'); land.width = w; land.height = h; land.src = G;
    const g = land.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(G.img, 0, G.pad, G.img.width, G.img.height - G.pad, 0, 0, w, h);
    seenKey = ''; return true;
  }
  const seen = document.createElement('canvas'), seenCtx = seen.getContext('2d');
  function country() {
    // Explored cells only grow in number (or start afresh): their count tells.
    const key = exploredCells.size + ':' + minimap.width; if (key === seenKey) return seen;
    seenKey = key; const w = seen.width = minimap.width, h = seen.height = minimap.height, C = EXPLORE_CELL;
    seenCtx.beginPath(); for (const q of exploredCells) { const i = q.indexOf(','), p = miniPoint((+q.slice(0, i) + .5) * C, (+q.slice(i + 1) + .5) * C), r = C / WORLD.width * w * .85; seenCtx.moveTo(p.x + r, p.y); seenCtx.arc(p.x, p.y, r, 0, 7); }
    seenCtx.fill(); seenCtx.globalCompositeOperation = 'source-in'; seenCtx.drawImage(land, 0, 0);
    // The staff map under it: one finished picture until more is seen.
    seenCtx.globalCompositeOperation = 'destination-over'; seenCtx.drawImage(base, 0, 0); seenCtx.globalCompositeOperation = 'source-over'; return seen;
  }
  function drawPeriodMinimap(before) {
    if (!sheets()) { before(); return; }
    const g = miniCtx, m = minimap.width / 264, mark = (x, y, r, fill) => { g.fillStyle = '#1b130b'; g.fillRect(x - r - .8 * m, y - r - .8 * m, 2 * r + 1.6 * m, 2 * r + 1.6 * m); g.fillStyle = fill; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
    g.drawImage(country(), 0, 0);
    const shown = q => !q.dead && (q.side !== 'britain' || isVisibleToFrance(q));
    for (const u of units) if (shown(u)) { const p = miniPoint(u.x, u.y); g.fillStyle = u.side === 'france' ? '#1f4fc0' : '#d3281c'; g.fillRect(p.x - 1.2 * m, p.y - 1.2 * m, 2.4 * m, 2.4 * m); }
    for (const s of root.__SHIPS_V1__?.ships() || []) if (shown(s)) { const p = miniPoint(s.x, s.y); g.beginPath(); g.moveTo(p.x - 4 * m, p.y + 2 * m); g.lineTo(p.x + 4 * m, p.y + 2 * m); g.lineTo(p.x, p.y - 5 * m); g.closePath(); g.fillStyle = s.side === 'france' ? '#4f86f0' : '#ef5a48'; g.strokeStyle = '#1b130b'; g.lineWidth = m; g.fill(); g.stroke(); }
    for (const b of buildings) if (shown(b)) { const p = miniPoint(b.x, b.y); mark(p.x, p.y, 2.6 * m, b.side === 'france' ? '#4f86f0' : '#ef5a48'); }
    for (const q of root.__TERRITORIES__?.state?.().points || []) {
      const p = miniPoint(q.x, q.y); g.fillStyle = q.owner === 'france' ? '#4f86f0' : q.owner === 'britain' ? '#ef5a48' : '#f3dc92'; g.strokeStyle = '#1b130b'; g.lineWidth = 1.2 * m;
      g.beginPath(); g.moveTo(p.x, p.y - 5 * m); g.lineTo(p.x + 5 * m, p.y); g.lineTo(p.x, p.y + 5 * m); g.lineTo(p.x - 5 * m, p.y); g.closePath(); g.fill(); g.stroke();
    }
    const w = innerWidth / camera.zoom / WORLD.width * minimap.width, h = innerHeight / camera.zoom / .5 / WORLD.height * minimap.height, c = miniPoint(camera.x, screenToWorld(innerWidth / 2, innerHeight / 2).y);   // the ground in the middle of the screen, hills and all
    for (const [width, style] of [[3.4, 'rgba(27,19,11,.8)'], [1.6, '#fff0b8']]) { g.strokeStyle = style; g.lineWidth = width * m; g.strokeRect(c.x - w / 2, c.y - h / 2, w, h); }
  }
  if (art && typeof drawMinimap === 'function' && minimap) {
    minimap.width = 528; minimap.height = 330;
    const before = drawMinimap; drawMinimap = function drawMinimapOnStaffMap() { drawPeriodMinimap(before); };
  }
  root.__PERIOD_HUD_V1__ = Object.freeze({ version: '1.0', icons: Object.keys(ICONS) });
})(window);
