'use strict';
// A cornfield is not built on the open map: peasants take one of the fields that
// already lie in the landscape into use (field-sites-data.js, read back from the
// painting of the map). It is still a building of type "farm" for orders, snapshots
// and the opponent, laid exactly on that field. It is reaped from the end nearest
// home, so the men move along with the edge of the standing corn.
(function installFieldSites(root) {
  const rows = root.__FIELD_SITES__;
  if (root.__FIELD_SITES_V1__ || !rows || !root.NRTS_CONFIG?.economy) return;
  // Only where the painted land is shown; the old view from above keeps its plots.
  if (new URLSearchParams(location.search).get('view') !== 'iso') return;
  const RIPE = { r: 240, w: 160 }, REACH = 40, FAR = 1500;      // corn standing on a rye or wheat field when it is taken; tap reach; how far the opponent looks
  const make = (x, y, angle, half, crop, sides) => {
    const s = { x, y, angle, half, crop, sides, c: Math.cos(angle), s: Math.sin(angle) }, xs = [], ys = [];
    for (let i = 0; i < sides.length; i++) { const p = point(s, -half + 2 * half * (i >> 1) / (sides.length / 2 - 1), sides[i]); xs.push(p.x); ys.push(p.y); }
    s.w = 2 * Math.max(...xs.map(q => Math.abs(q - x))); s.h = 2 * Math.max(...ys.map(q => Math.abs(q - y)));
    return s;
  };
  // Along the field (u) and across it (v) to a place on the map, and back.
  const point = (s, u, v) => ({ x: s.x + u * s.c - v * s.s, y: s.y + u * s.s + v * s.c });
  const local = (s, x, y) => [(x - s.x) * s.c + (y - s.y) * s.s, (y - s.y) * s.c - (x - s.x) * s.s];
  function across(s, u) {
    const n = s.sides.length / 2 - 1, t = Math.max(0, Math.min(n, (u + s.half) / (2 * s.half) * n)), i = Math.min(n - 1, Math.floor(t)), f = t - i, e = s.sides;
    return [e[i * 2] * (1 - f) + e[i * 2 + 2] * f, e[i * 2 + 1] * (1 - f) + e[i * 2 + 3] * f];
  }
  const sites = rows.map(r => make(...r)), byPlace = new Map(sites.map(s => [s.x + ',' + s.y, s]));
  const inside = (s, x, y, reach = 0) => {
    const [u, v] = local(s, x, y); if (Math.abs(u) > s.half + reach) return false;
    const [a, b] = across(s, u); return v > a - reach && v < b + reach;
  };
  // Free: nothing stands on it, and a mine keeps its place at the ore beside it.
  const free = s => !buildings.some(b => !b.dead && Math.abs(b.x - s.x) < (b.w + s.w) * 0.45 && Math.abs(b.y - s.y) < (b.h + s.h) * 0.45) && (root.__ORE_GROUND_V1__?.keeps('farm', s.x, s.y, s.w * .85, s.h * .85, true) ?? true);
  function at(x, y, reach = REACH) {
    const near = sites.filter(s => inside(s, x, y, reach) && free(s));
    return near.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).sort((a, b) => inside(b, x, y) - inside(a, x, y))[0] || null;
  }
  const nearest = (x, y, far = FAR) => sites.filter(s => Math.hypot(s.x - x, s.y - y) < far && free(s)).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0] || null;
  const of = b => byPlace.get(b.x + ',' + b.y) || null;

  // ---- reaping ----
  // Which end is nearest home: the corn at the other end stands longest.
  const homeEnd = new WeakMap();
  function endOf(b, s) {
    if (!homeEnd.has(b)) { const tc = nearestTownCenter(b.side, s.x, s.y); homeEnd.set(b, tc && local(s, tc.x, tc.y)[0] < 0 ? -1 : 1); }
    return homeEnd.get(b);
  }
  const fill = b => Math.max(0, Math.min(1, (b.cropStock || 0) / (b.cropCapacity || 1)));
  // How ripe it stands at `u`: 0 stubble .. 1 ripe.
  const ripeness = (b, s, u) => Math.max(0, Math.min(1, (1.2 * fill(b) - (1 + u * endOf(b, s) / s.half) / 2) * 5));
  function workSpot(u, b) {
    const s = of(b); if (!s) return null;
    const p = Math.max(0.05, Math.min(0.95, 1.2 * fill(b) - 0.17)), along = (2 * p - 1) * s.half * endOf(b, s), [v0, v1] = across(s, along);
    return point(s, along, v0 + (v1 - v0) * (0.14 + 0.18 * (u.id % 5)));
  }

  // ---- taking a field into use ----
  const baseValid = validBuildingSpot;
  validBuildingSpot = function validSpotOrField(type, x, y) { return type === 'farm' ? !!at(x, y) : baseValid(type, x, y); };
  const baseConstruct = constructBuilding;
  constructBuilding = function constructOnField(side, type, x, y, workers) {
    const s = type === 'farm' ? at(x, y) : null;
    return baseConstruct(side, type, s ? s.x : x, s ? s.y : y, workers);
  };
  const baseCreate = createBuilding;
  createBuilding = function createOnField(side, type, x, y, complete = true) {
    const s = type === 'farm' ? byPlace.get(x + ',' + y) : null, b = baseCreate(side, type, x, y, complete);
    if (b && s) { b.x = s.x; b.y = s.y; b.w = Math.round(s.w * 0.85); b.h = Math.round(s.h * 0.85); if (complete) sow(b, s); }
    return b;
  };
  const sow = (b, s) => { b.cropStock = Math.max(b.cropStock || 0, RIPE[s.crop] || 0); };
  const baseFind = findBuildLocation;
  findBuildLocation = function findFieldLocation(side, type, index = 0) {
    if (type !== 'farm') return baseFind(side, type, index);
    const tc = livingBuildings(side).find(b => b.type === 'towncenter'), s = tc && nearest(tc.x, tc.y); return s ? { x: s.x, y: s.y } : null;
  };
  const rules = root.__BUILD_PLACEMENT_V2__;
  if (rules) root.__BUILD_PLACEMENT_V2__ = Object.freeze({ ...rules, blocker: (type, x, y) => type === 'farm' ? 'field' : rules.blocker(type, x, y) });
  // Choosing one: when none lies in view, the map goes to the nearest.
  const baseStart = startBuild, HINT = buildHintEl.textContent;
  startBuild = function startBuildOrField(type) {
    const r = baseStart(type); buildHintEl.textContent = type === 'farm' ? 'Kies een akker die oplicht' + (matchMedia('(pointer: coarse)').matches ? '' : ' · Esc om te annuleren') : HINT;
    if (type !== 'farm' || buildMode !== 'farm') return r;
    const u = [...selectedUnits].find(q => q.type === 'worker' && !q.dead), s = u && nearest(u.x, u.y, Infinity), w = innerWidth / 2 / camera.zoom - 60, h = innerHeight / camera.zoom - 200;
    if (s && !sites.some(q => Math.abs(q.x - camera.x) < w && Math.abs(q.y - camera.y) < h && free(q))) { camera.x = s.x; camera.y = s.y; if (typeof clampCamera === 'function') clampCamera(); }
    return r;
  };

  root.__FIELD_SITES_V1__ = Object.freeze({ version: '1.0', sites, of, at, free, nearest, point, across, inside, ripeness, fill, workSpot, sow });
})(window);
