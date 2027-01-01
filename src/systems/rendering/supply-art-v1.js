'use strict';
// The ammunition carts of army-supply-v1 on the open map: each country its own, one sheet per nation from
// scripts/render-iso-supply.py (a row for each direction: a stand and four steps),
// fetched when the first cart is in sight. The driver walks at the horse's head; on the
// phone's light picture he stays at home.
(function installSupplyArtV1(root) {
  if (root.__SUPPLY_ART_V1__ || !root.NRTS_CONFIG?.supply) return;
  let set = null, loading = null; const sheets = {};
  function sheet(dir, p, loadImage) {
    loading ||= fetch(dir + 'supply.json').then(r => r.json()).then(m => { set = m; }).catch(() => {});
    if (set && !sheets[p]) { sheets[p] = {}; loadImage(dir + (set[p] || set.fr)).then(image => { sheets[p].image = image; }).catch(() => {}); }
    return sheets[p]?.image;
  }
  // v: { sx, gy, z, k, dir(facing), draw(image, ...), driver(cart, x, y), load, folder, seen(cart), t }
  function draw(list, v) {
    let n = 0;
    for (const c of [...(root.__ARMY_SUPPLY_V1__?.carts() || []), ...(root.__VILLAGE_TRADES_V1__?.carts() || []), ...(root.__CAMP_V1__?.carts() || [])]) {
      if (!v.seen(c)) continue;
      const X = v.sx(c.x), Y = v.gy(c.x, c.y), r = 110 * Math.max(.6, v.z);
      if (X < -r || X > innerWidth + r || Y < -r || Y > innerHeight + r) continue;
      const image = sheet(v.folder, (root.__NATIONS_V1__ ? root.__NATIONS_V1__.prefix(c) : (c.nativeSide || c.side) === 'france' ? 'fr' : 'br'), v.load); if (!image) continue;
      const s = set.scale * v.k, f = c.moving ? 1 + Math.floor(v.t * 6 + c.id) % set.walk : 0, row = v.dir(c.facing);
      list.push({ gpu: true, y: c.y, draw: () => v.draw(image, f * set.w, row * set.h, set.w, set.h, X - set.px * s, Y - set.py * s, set.w * s, set.h * s) });
      v.driver?.(c); n++;
    }
    return n;
  }
  root.__SUPPLY_ART_V1__ = Object.freeze({ draw, ready: () => Object.values(sheets).some(s => s.image) });
})(window);
