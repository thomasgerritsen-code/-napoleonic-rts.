'use strict';
// ---------- Frame warp v1 ----------
// While the player moves over the map, the picture that was drawn last is moved along with the
// camera between two drawn frames. That costs next to nothing, so the map glides:
//   - between(): on a phone the game draws 30 frames a second; the screen's other frames, which
//     were skipped, now show the last picture in its new place. No drawing is given up for it.
//   - hold(): when drawing a frame takes long (a big battle), every other frame is a moved one.
// Only the picture moves: the simulation, the camera and what a tap lands on are untouched.
// At the edge that comes into view the old picture's own border shows for that one frame. Only
// for panning: a frame in which the zoom or the screen changed is always drawn.
// Nor by night on a computer, where one layer darkens the whole screen (its edge would show).
// Off with ?warp=0; automated browsers keep to drawn frames unless they ask with ?warp=1.
(function installFrameWarpV1(root) {
  if (root.__FRAME_WARP_V1__) return;
  const asked = new URLSearchParams(location.search).get('warp');
  const enabled = asked === '1' || (asked !== '0' && !navigator.webdriver);
  const REACH = 48;            // css px a picture is moved at most
  const SLOW_MS = 14;          // a drawn frame that takes longer is worth sparing
  const LAYERS = ['iso-gl', 'iso-fx', 'iso-top', 'iso-sky'];
  const stats = { between: 0, held: 0 };
  let drawn = null, moved = null, heldLast = false, cost = 0, layers = null;
  const game = document.getElementById('game');
  const ratio = () => game.width / Math.max(1, innerWidth);

  // After a drawn frame: where the camera stood, how long it took. Layers back in their place.
  function note(squash, place, ms, whole) {
    if (!enabled) return;
    settle(); cost = cost ? cost * 0.8 + ms * 0.2 : ms; heldLast = false; if (whole) { drawn = null; return; }
    drawn = { x: camera.x, y: camera.y, zoom: camera.zoom, w: innerWidth, h: innerHeight, pw: game.width, ph: game.height, squash, place }; moved = { x: 0, y: 0 };
  }
  function settle() { if (moved && (moved.x || moved.y)) for (const el of layers || []) el.style.transform = ''; }

  // Moves the last picture to where the camera is now; false when only a drawn frame will do.
  function shift() {
    const d = drawn; if (!enabled || !d || document.hidden || d.zoom !== camera.zoom || d.w !== innerWidth || d.h !== innerHeight || d.pw !== game.width || d.ph !== game.height) return false;
    const k = ratio(), x = Math.round((d.x - camera.x) * d.zoom * k) / k, y = Math.round((d.y - camera.y) * d.zoom * d.squash * k) / k;
    if (x === moved.x && y === moved.y || Math.abs(x) > REACH || Math.abs(y) > REACH) return false;
    // The game canvas is opaque: copied onto itself, what is uncovered keeps the old picture.
    const g = game.getContext('2d'); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = false;
    g.drawImage(game, Math.round((x - moved.x) * k), Math.round((y - moved.y) * k)); g.restore();
    layers = LAYERS.map(id => document.getElementById(id)).filter(Boolean);
    for (const el of layers) el.style.transform = x || y ? `translate(${x}px,${y}px)` : '';
    d.place?.(); moved = { x, y }; return true;
  }
  function between() { if (shift()) stats.between++; }
  function hold() { if (heldLast || cost < SLOW_MS || !shift()) return false; heldLast = true; stats.held++; return true; }

  root.__FRAME_WARP_V1__ = Object.freeze({ enabled, note, between, hold, stats: () => ({ ...stats, cost: Math.round(cost * 10) / 10, at: moved && { ...moved } }) });
})(window);
