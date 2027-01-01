'use strict';
// At dusk the windows light up. The glowing panes (scripts/render-iso-lit.py) have
// the frame of the building's own picture and the name of its snow picture, so the
// view lays them over it the same way. Each house lights its lamps at its own time;
// after eleven most houses go to bed, a barracks or a headquarters never does.
// Fetched at the first dusk. Drawing only.
(function installLitWindows(root) {
  const D = root.__DAY_NIGHT_V1__;
  if (!D || root.__NRTS_SERVER__ || root.__LIT_WINDOWS_V1__) return;
  const DIR = 'graphics-lab/assets/iso/lit/', REV = '?v=1', files = new Map(), masks = new WeakMap(), HAVE = new Set(('barn_at barn_br barn_pr barracks_at barracks_ot barracks_pr barracks_ru church_at church_br church_ot church_pr church_ru cottage_at cottage_br cottage_ot cottage_pr cottage_ru farmhouse_at farmhouse_br farmhouse_ot farmhouse_pr farmhouse_ru foundry_at foundry_ot foundry_pr foundry_ru mine_at mine_ot mine_pr mine_ru store_at store_ot store_pr store_ru tower_ot tower_pr townhall_at townhall_ot townhall_pr townhall_ru woodyard_at woodyard_ot woodyard_pr woodyard_ru barracks_br barracks_fr church cottage farmhouse fishery foundry_br foundry_fr harbour light-chapel light-cottage light-cottage2 light-farmhouse light-farmhouse2 light-inn lodge mine_br mine_fr smithy store_br store_fr townhall_br townhall_fr village-chapel village-cottage village-cottage2 village-farmhouse village-farmhouse2 village-inn windmill0 windmill1 windmill2 windmill3 windmill4 windmill5 woodyard_br woodyard_fr').split(' '));
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let loads = 0, draws = 0;
  function file(name) {
    let f = files.get(name);
    if (!f) {
      files.set(name, f = { image: null }); loads++; const im = new Image(); im.decoding = 'async';
      im.onload = () => { f.image = im; }; im.onerror = () => { f.failed = true; }; im.src = DIR + name + '.webp' + REV;
    }
    return f.image;
  }
  // How bright (0..1) the lamps of a building burn; `own` (0..1) is its habit, `watch`: someone is always up.
  function strength(own, watch, light = D.state()) {
    if (!light || light.night < .12) return 0;
    const from = .15 + own * .45, on = smooth(from, from + .18, light.night), h = light.hour;
    if (watch || own < .3 || h > 12 && h < 23) return on;
    const bed = 23 + (own - .3) / .7 * 2.5, late = h < 12 ? h + 24 : h;
    return on * (1 - smooth(bed, bed + .15, late)) || (h < 12 ? on * smooth(4 + own, 4.3 + own, h) : 0);
  }
  // The glowing picture for `image`, whose snow picture is `known`; null while there is none.
  function over(image, known) {
    if (typeof known === 'string') { if (!HAVE.has(known)) return null; const f = file(known); if (f) draws++; return f; }
    // A battered copy: only the windows that are still there.
    if (!known?.of) return null;
    const made = masks.get(image); if (made) { draws++; return made; }
    const name = root.__SNOW_COVER_V1__?.source(known.of), lit = typeof name === 'string' && HAVE.has(name) && file(name); if (!lit) return null;
    const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = c.getContext('2d');
    g.drawImage(lit, 0, 0, c.width, c.height); g.globalCompositeOperation = 'destination-in'; g.drawImage(image, 0, 0); masks.set(image, c); return c;
  }
  // The night is a coloured page layer over the whole field and dulls the panes with it. So what burns in this
  // frame is drawn once more above that layer, at a third of the size: small and soft, a glow round every window.
  const LOW = 3, lamps = []; let el = null, g = null, was = '', shown = false;
  const add = (picture, args, k, house = false) => { lamps.push([picture, args, k, house]); };
  // The light that falls out of the windows on the walls and the ground before the house: one soft round, used for all.
  let pool = null;
  function spill() {
    if (pool) return pool; pool = document.createElement('canvas'); pool.width = pool.height = 64; const p = pool.getContext('2d'), q = p.createRadialGradient(32, 32, 0, 32, 32, 32);
    q.addColorStop(0, 'rgba(255,176,88,.5)'); q.addColorStop(.45, 'rgba(255,164,76,.2)'); q.addColorStop(1, 'rgba(255,160,70,0)'); p.fillStyle = q; p.fillRect(0, 0, 64, 64); return pool;
  }
  function glow(W, H, above) {
    if (!lamps.length) { hide(); return 0; }
    if (!el) {
      el = document.createElement('canvas'); g = el.getContext('2d'); el.id = 'iso-lamps'; el.setAttribute('aria-hidden', 'true'); el.dataset.overlay = 'iso';
      el.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:3;pointer-events:none;display:none'; above.insertAdjacentElement('afterend', el);
    }
    const w = Math.ceil(W / LOW), h = Math.ceil(H / LOW), n = lamps.length;
    let now = w + ',' + h; for (const [, a, k] of lamps) now += '|' + a[a.length - 4].toFixed(1) + ',' + a[a.length - 3].toFixed(1) + ',' + a[a.length - 2].toFixed(1) + ',' + k.toFixed(2);
    if (now !== was || !shown) {
      was = now; if (el.width !== w || el.height !== h) { el.width = w; el.height = h; } else g.clearRect(0, 0, w, h);
      for (const [, a, k, house] of lamps) if (house) {
        const o = a.length - 4, r = a[o + 2] * .62 / LOW, x = (a[o] + a[o + 2] / 2) / LOW, y = (a[o + 1] + a[o + 3] * .68) / LOW; g.globalAlpha = k * .5; g.drawImage(spill(), x - r, y - r * .7, r * 2, r * 1.4);
      }
      for (const [picture, a, k] of lamps) {
        g.globalAlpha = k * .62;
        if (a.length === 8) g.drawImage(picture, a[0], a[1], a[2], a[3], a[4] / LOW, a[5] / LOW, a[6] / LOW, a[7] / LOW); else g.drawImage(picture, a[0] / LOW, a[1] / LOW, a[2] / LOW, a[3] / LOW);
      }
    }
    if (!shown) { shown = true; el.style.display = 'block'; }
    lamps.length = 0; return n;
  }
  function hide() { lamps.length = 0; if (shown) { shown = false; el.style.display = 'none'; } }
  root.__LIT_WINDOWS_V1__ = Object.freeze({ strength, over, add, glow, hide, names: () => [...HAVE], stats: () => ({ loads, draws, ready: [...files.values()].filter(f => f.image).length }) });
})(window);
