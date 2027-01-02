'use strict';
// ---------- Landmarks v1 (the usual map only, NRTS_CONFIG.landmarks) ----------
// Places in the open country worth fighting for. Each is a hamlet of one building to the rest of the game (open-map-v1
// puts it among the villages: men walk round it, nothing is built on it, foot can hold it as a strongpoint) and a supply
// post besides (objectives.js: taken, contested, paid out and sent to both players as the other three).
// The mill: from its cap one sees far over the country, and it grinds bread for whoever holds it. Shot to a ruin by the
// guns it is worth nothing to anyone.
(function installLandmarksV1(root) {
  const cfg = root.NRTS_CONFIG?.landmarks;
  if (!cfg || root.__BATTLE_MAP__ || root.__LANDMARKS_V1__) return;
  const sites = cfg.sites, house = s => ({ id: 'landmark-' + s.id, kind: s.kind, x: s.x + s.house.x, y: s.y + s.house.y, w: s.house.w, h: s.house.h, hp: s.house.hp, angle: 0, side: -1, scale: s.house.scale });
  const hamlets = Object.freeze(sites.map(s => Object.freeze({ name: s.label, x: s.x, y: s.y, landmark: s.id, structureCount: 1, houses: Object.freeze([Object.freeze(house(s))]) })));
  const posts = () => sites.map(s => ({ id: s.id, label: s.label, resource: s.resource, rate: s.rate, landmark: true, x: s.x, y: s.y }));
  const post = id => root.__TERRITORIES__?.state().points.find(p => p.id === id);
  const ruined = id => { const h = hamlets.find(v => v.landmark === id)?.houses[0]; return !!h && !!root.__STRONGPOINT_V1__?.held().get(h.id)?.ruin; };
  // Held by one side alone and still standing.
  const serves = (id, side) => { const p = post(id); return !!p && p.owner === side && !p.contested && !ruined(id); };
  const eyes = new Map();
  // What a side sees from its landmarks. In an online battle a player's own side is always 'france' on his screen.
  function watch(side) {
    const match = root.__ONLINE_MATCH_V1__, own = match?.active && side === 'france' ? match.side : side, out = [];
    for (const s of sites) if (s.sight && serves(s.id, own)) { const key = s.id + side; if (!eyes.has(key)) eyes.set(key, { kind: 'landmark', id: key, side, x: s.x + s.house.x, y: s.y + s.house.y, sight: s.sight }); out.push(eyes.get(key)); }
    return out;
  }
  root.__LANDMARKS_V1__ = Object.freeze({ version: '1.0', sites, hamlets, posts, ruined, serves, watch });
  if (document.readyState === 'complete') eye(); else addEventListener('load', eye, { once: true });
  function eye() {
    const sources = frenchVisionSources, radius = visionRadius;
    frenchVisionSources = function frenchVisionFromLandmarks() { const list = sources.apply(this, arguments), own = watch('france'); return own.length ? [...list, ...own] : list; };
    visionRadius = function visionRadiusFromLandmark(e) { return e?.kind === 'landmark' ? e.sight : radius.apply(this, arguments); };
  }
  root.NRTS?.subsystems?.register?.('landmarks-v1', root.__LANDMARKS_V1__, { phase: 'world', legacyBridge: false, responsibility: 'places in the open country worth holding: the mill sees far and grinds bread' });
})(window);
